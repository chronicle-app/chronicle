import { inferQueryTarget, parse } from '@chronicle.app/cql';
import {
  compileActionWhere,
  lowerQuery,
  queryCountBy,
  queryEntityActionIds,
  queryPage,
  serializeRows,
} from '@chronicle.app/persistence';
import { openDatabase } from '@chronicle.app/persistence/node';
import { CLASS_PARENTS } from '@chronicle.app/schema';
import type {
  Action,
  Entity,
  Groups,
  Page,
  Ref,
  Relation,
  Status,
  Thing,
} from '../src/client/types.ts';

/** A CQL query, as matches or counted, and one thing by its id. Read only. */

export class NotFound extends Error {}

const MOST = 2000;
/** The store's own grouping stops at days. */
const HOUR = 3_600_000;

const depth = (type: string): number => 1 + Math.max(0, ...(CLASS_PARENTS[type] ?? []).map(depth));
/** A thing merged from several sources can have several types. The closest one says most. */
const closest = (types: unknown): string =>
  [types]
    .flat()
    .filter(t => typeof t === 'string')
    .sort((a, b) => depth(b) - depth(a))[0] ?? 'Entity';
const isRef = (value: unknown) =>
  [value]
    .flat()
    .some(v => typeof v === 'object' && v !== null && '@type' in v && v['@type'] !== 'Location');
const inList = (ids: number[]) => ids.map(Number).join(',') || 'NULL';

/**
 * The same connection, but a query between two dates finds them by date. `type:Action`
 * is a list of fifty types to SQLite, and it would go through every action by its type
 * instead. A `+` before a column keeps its index out of it. This belongs in the store.
 */
function byDate(sqlite: ReturnType<typeof openDatabase>['sqlite']): typeof sqlite {
  const steer = (sql: string) =>
    sql.includes('a.occurred_at >= ?') && sql.includes('a.occurred_at < ?')
      ? sql.replace(/(?<![+\w])a\.(type|cached_\w+_entity_id) (=|IN) /g, '+a.$1 $2 ')
      : sql;
  return new Proxy(sqlite, {
    get(of, name) {
      if (name === 'prepare') return (sql: string) => of.prepare(steer(sql));
      const value = Reflect.get(of, name);
      return typeof value === 'function' ? value.bind(of) : value;
    },
  });
}

export function createApi(path: string) {
  const store = openDatabase({ path, readonly: true });
  const { db } = store;
  const sqlite = byDate(store.sqlite);
  const all = <T>(sql: string, ...params: (string | number)[]) =>
    sqlite.prepare(sql).all(...params) as T[];

  /** An id is the hash of the key its source gave it, so it survives a rebuild. */
  const entityKeys = (ids: number[]) =>
    new Map(
      all<{ id: number; key: string }>(
        `SELECT entity_id AS id, MIN(key) AS key FROM sourced_entities
         WHERE entity_id IN (${inList(ids)}) GROUP BY 1`
      ).map(r => [r.id, r.key])
    );

  function entities(ids: number[]): Entity[] {
    const keys = entityKeys(ids);
    return serializeRows(db, 'entities', ids).map(({ '@type': types, name, ...rest }, i) => ({
      id: keys.get(ids[i]) ?? '',
      type: closest(types),
      ...(typeof name === 'string' && { name }),
      values: Object.fromEntries(Object.entries(rest).filter(([, value]) => !isRef(value))),
    }));
  }

  function actions(ids: number[]): Action[] {
    const rows = new Map(
      all<{
        id: number;
        key: string;
        type: string;
        source: string;
        start: number;
        end: number | null;
        vague: number;
      }>(
        `SELECT id, key, type, source, COALESCE(start_time, occurred_at) AS start, end_time AS end,
           (time_latest > time_earliest) IS TRUE AS vague
         FROM actions WHERE id IN (${inList(ids)})`
      ).map(r => [r.id, r])
    );
    const edges = all<{ action: number; role: string; entity: number }>(
      `SELECT DISTINCT action_id AS action, role, cached_entity_id AS entity
       FROM action_role_edges WHERE action_id IN (${inList(ids)}) ORDER BY role, id`
    );
    // Who a message or a call was to is known of the message, but it's part of what happened.
    const to = all<{ action: number; role: string; entity: number }>(
      `SELECT DISTINCT e.action_id AS action, 'recipient' AS role, p.cached_object_entity_id AS entity
       FROM action_role_edges e JOIN properties p ON p.cached_entity_id = e.cached_entity_id
       WHERE e.action_id IN (${inList(ids)}) AND e.role = 'result' AND p.predicate = 'recipient'
         AND p.cached_object_entity_id IS NOT NULL AND p.cached_period_to IS NULL`
    );
    const had = new Set(edges.map(e => `${e.action} ${e.role} ${e.entity}`));
    edges.push(...to.filter(e => !had.has(`${e.action} ${e.role} ${e.entity}`)));
    const edgesOf = Map.groupBy(edges, e => e.action);
    const unique = [...new Set(edges.map(e => e.entity))];
    const known = new Map(entities(unique).map((e, i) => [unique[i], e]));
    return ids.map(id => {
      const { key, type, source, start, end, vague } = rows.get(id)!;
      return {
        id: key,
        type,
        source,
        start: new Date(start).toISOString(),
        ...(end !== null && end > start && { end: new Date(end).toISOString() }),
        ...(vague === 1 && { vague: true as const }),
        roles: (edgesOf.get(id) ?? []).map(e => ({ role: e.role, entity: known.get(e.entity)! })),
      };
    });
  }

  /** The entities it points at, and the ones that point at it. */
  function relations(id: number): Relation[] {
    const open = 'cached_period_to IS NULL AND agent_sourced_id IS NULL';
    const rows = all<{ property: string; direction: 'out' | 'in'; entity: number }>(
      `SELECT DISTINCT predicate AS property, 'out' AS direction, cached_object_entity_id AS entity
         FROM properties WHERE cached_entity_id = ? AND cached_object_entity_id IS NOT NULL AND ${open}
       UNION ALL
       SELECT * FROM (SELECT DISTINCT predicate, 'in', cached_entity_id
         FROM properties WHERE cached_object_entity_id = ? AND ${open}
         ORDER BY cached_entity_id DESC LIMIT 60)`,
      id,
      id
    );
    const found = entities(rows.map(r => r.entity));
    const ref = ({ id: key, type, name, values }: Entity): Ref => {
      const words = name ?? values.caption ?? values.body;
      return { id: key, type, ...(typeof words === 'string' && { name: words }) };
    };
    return rows.map(({ property, direction }, i) => ({
      property,
      direction,
      entity: ref(found[i]),
    }));
  }

  return {
    status(): Omit<Status, 'store'> {
      const [{ n }] = all<{ n: number }>('SELECT COUNT(*) AS n FROM actions');
      return { actions: n };
    },

    query(q: string, options: { limit?: number; cursor?: string }): Page {
      const page = queryPage(sqlite, parse(q), {
        limit: Math.min(options.limit ?? 100, MOST),
        cursor: options.cursor,
      });
      return {
        target: page.target,
        actions: page.target === 'actions' ? actions(page.ids) : [],
        entities: page.target === 'entities' ? entities(page.ids) : [],
        ...(page.nextCursor && { next: page.nextCursor }),
      };
    },

    count(q: string, by: string): { groups: Groups } {
      const ast = parse(q);
      if (by !== 'timestamp:hour')
        return { groups: queryCountBy(sqlite, ast, by).buckets.map(b => [b.key, b.count]) };
      const lowered = lowerQuery(ast);
      if (inferQueryTarget(lowered) !== 'actions')
        throw new Error(`Only actions happen at a time, and "${q}" asks for entities.`);
      const { where, params } = compileActionWhere(sqlite, lowered);
      const rows = all<{ at: number; n: number }>(
        `SELECT CAST(FLOOR(a.occurred_at / ${HOUR}.0) AS INTEGER) AS at, COUNT(*) AS n
         FROM actions a WHERE ${where} GROUP BY 1 ORDER BY 1`,
        ...(params as (string | number)[])
      );
      return { groups: rows.map(r => [new Date(r.at * HOUR).toISOString(), r.n]) };
    },

    thing(key: string): Thing {
      const [action] = all<{ id: number }>('SELECT id FROM actions WHERE key = ?', key);
      if (action) return { kind: 'action', action: actions([action.id])[0] };
      const [entity] = all<{ id: number }>(
        'SELECT entity_id AS id FROM sourced_entities WHERE key = ?',
        key
      );
      if (!entity) throw new NotFound('Nothing in this archive has that id.');
      return {
        kind: 'entity',
        entity: entities([entity.id])[0],
        relations: relations(entity.id),
        actions: actions(queryEntityActionIds(store, entity.id, { limit: 50 }).ids),
      };
    },

    close: () => sqlite.close(),
  };
}
