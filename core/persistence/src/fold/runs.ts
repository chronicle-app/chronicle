import { sql } from '../db/sql.js';
import type { Tx } from '../db/driver.js';
import type { Sql } from '../db/sql.js';
import { getPredicateAnnotation } from '../annotations/ontology.js';
import { GRADE_ORIGIN, isOccurrenceType } from '../annotations/actionTypes.js';
import type { DirtyChain, FoldContext } from './context.js';

interface ChainMeta {
  cardinality: 'one' | 'many';
}

interface JournalRow {
  validAt: number;
  observedAt: number;
  /** interned literal; NULL for entity-ranged values and absence markers */
  valueId: number | null;
  /** referenced sourced entity; NULL for literals and absence markers */
  valueSourcedId: number | null;
  /** interned location value; NULL for literals, entities, and markers */
  valueLocationId: number | null;
  actionId: number;
  grade: number;
  actionKey: string;
  /** the anchoring action's type — an occurrence opener becomes the run's originator */
  actionType: string;
  /** the anchoring action's current occurrence lower bound (`time_earliest`) */
  actionEarliest: number | null;
  valueKey: string;
  objectEntityId: number | null;
  /** latest confirm of the carrying Assertion's claim; NULL for none (see `journal`) */
  confirmedAt: number | null;
}

interface ValueCols {
  valueId: number | null;
  valueSourcedId: number | null;
  valueLocationId: number | null;
}

/** Absence sentinel / snapshot marker: a observation row carrying no value. */
const isMarker = (r: ValueCols): boolean =>
  r.valueId === null && r.valueSourcedId === null && r.valueLocationId === null;

/**
 * Local value identity of a row/run: the literal id, sourced-entity id, or
 * location-value id, disambiguated by column ('' for markers). Used for
 * grouping and positional matching within one chain — never as a cross-peer
 * ordering tiebreak (that is what the content `valueKey` is for).
 */
const valueIdent = (r: ValueCols): string => {
  if (r.valueId !== null) return `v${r.valueId}`;
  if (r.valueSourcedId !== null) return `s${r.valueSourcedId}`;
  if (r.valueLocationId !== null) return `l${r.valueLocationId}`;
  return '';
};

/** An observation reference: the three columns an anchor stores. */
interface Anchor {
  validAt: number;
  observedAt: number;
  actionId: number;
}

/** One desired run, computed in memory before reconciliation. */
export interface Run {
  valueId: number | null;
  valueSourcedId: number | null;
  valueLocationId: number | null;
  objectEntityId: number | null;
  first: Anchor;
  last: Anchor;
  closing: Anchor | null;
  periodFrom: number | null;
  periodTo: number | null;
  /** the opening action when it is an occurrence; else NULL */
  originatorActionId: number | null;
  grade: number;
  /**
   * Transient (not persisted): the latest confirm time among this run's rows'
   * claims, accumulated during the walk. After the walk, `last.observedAt` is
   * raised to it — recency advances, placement (`valid_at`/`action_id`) does not
   * (decision A). Never read by reconciliation.
   */
  confirmedObservedAt: number;
}

/** The chain a set of runs belongs to (agent dimension only for specials). */
export interface ChainScope {
  sourcedEntityId: number;
  predicate: string;
  agentSourcedId: number | null;
  agentEntityId: number | null;
}

const anchor = (r: { validAt: number; observedAt: number; actionId: number }): Anchor => ({
  validAt: r.validAt,
  observedAt: r.observedAt,
  actionId: r.actionId,
});

/**
 * Whether a run that BEGINS a chain/timeline has a known start: origin-grade
 * first evidence, or an asserted valid time (placement differs from sighting).
 * Otherwise the start is unknown (cached_period_from NULL) — first sighting is the
 * error bar, not the bound.
 */
function initialStartKnown(first: JournalRow): boolean {
  return first.grade === GRADE_ORIGIN || first.validAt !== first.observedAt;
}

/**
 * Whether an opening run's start is known. A run begun by `row` has a known
 * start when it is NOT the timeline's first run (`priorRuns > 0` — a reappearance
 * interlocked with its predecessor's close), when it carries origin/valid-time
 * evidence, OR when a completeness marker at an EARLIER placement proved the
 * value was absent then — so it began after that marker (`firstMarker < row`).
 * Only the last clause is new: a first appearance preceded by an excluding
 * snapshot marker is an *inferred* start, not an *unknown* one.
 */
function startKnown(row: JournalRow, priorRuns: number, firstMarker: number | null): boolean {
  return (
    priorRuns > 0 || initialStartKnown(row) || (firstMarker !== null && firstMarker < row.validAt)
  );
}

function chainMeta(predicate: string): ChainMeta {
  return { cardinality: getPredicateAnnotation(predicate)?.cardinality ?? 'one' };
}

function subjectEntityId(tx: Tx, sourcedEntityId: number): number {
  const row = tx.all<{ entityId: number }>(
    sql`SELECT entity_id AS entityId FROM sourced_entities WHERE id = ${sourcedEntityId}`
  )[0];
  if (!row) throw new Error(`No sourced entity ${sourcedEntityId}`);
  return row.entityId;
}

/** The latest confirm of assertion `a`'s claim, when `a` is an assert. */
const confirmedAtSql = (a: Sql): Sql => sql`(
  SELECT MAX(c.asserted_at) FROM assertions c
  WHERE ${a}.kind = 'assert' AND c.claim_cid = ${a}.claim_cid AND c.kind = 'confirm'
)`;

/**
 * A chain's observation rows with their content keys (the deterministic
 * tiebreaks) and the referenced entity cache for entity-ranged values. A
 * chain can have millions of rows, so say which: `rest` narrows them.
 *
 * Each row carries the latest confirm of its claim. Decision B (the origin
 * re-import rule): only confirms of a `kind='assert'` assertion count — a
 * confirm is testimony that the WORLD still looks this way, and the store
 * re-quoting itself (a `restated` claim) is not. Decision A: a confirm only
 * advances a run's `observed_at`; `valid_at` and `action_id` stay pinned to
 * the confirmed observation row (see {@link computeRuns}).
 */
function journal(tx: Tx, subjectId: number, predicate: string, rest: Sql): JournalRow[] {
  return tx.all<JournalRow>(sql`
    SELECT
      o.valid_at         AS validAt,
      o.observed_at      AS observedAt,
      o.value_id          AS valueId,
      o.value_sourced_id  AS valueSourcedId,
      o.value_location_id AS valueLocationId,
      o.action_id         AS actionId,
      o.grade             AS grade,
      a.key               AS actionKey,
      a.type              AS actionType,
      a.time_earliest     AS actionEarliest,
      COALESCE(v.key, vse.key, lv.key, ' absence') AS valueKey,
      vse.entity_id       AS objectEntityId,
      ${confirmedAtSql(sql`ja`)} AS confirmedAt
    FROM observations o
    JOIN actions a ON a.id = o.action_id
    JOIN assertions ja ON ja.id = o.assertion_id
    LEFT JOIN vals v ON v.id = o.value_id
    LEFT JOIN sourced_entities vse ON vse.id = o.value_sourced_id
    LEFT JOIN location_values lv ON lv.id = o.value_location_id
    WHERE o.subject_id = ${subjectId} AND o.predicate = ${predicate} ${rest}
  `);
}

/** Rows read at a time when a whole chain is walked, so none is ever held whole. */
const JOURNAL_PAGE = 2000;

/** Rows in placement order, split where the placement changes. */
function byPlacement(rows: JournalRow[]): JournalRow[][] {
  const groups: JournalRow[][] = [];
  for (const row of rows) {
    const group = groups.at(-1);
    if (group && group[0].validAt === row.validAt) group.push(row);
    else groups.push([row]);
  }
  return groups;
}

/** A whole chain, one placement's rows at a time, read in pages. */
function* placements(tx: Tx, subjectId: number, predicate: string): Generator<JournalRow[]> {
  let after = sql``;
  for (;;) {
    const rows = journal(
      tx,
      subjectId,
      predicate,
      sql`${after} ORDER BY o.valid_at LIMIT ${JOURNAL_PAGE}`
    );
    const groups = byPlacement(rows);
    if (rows.length === JOURNAL_PAGE) {
      // The page may have cut its last placement short: read that one whole.
      const { validAt } = groups.pop()![0];
      yield* groups;
      yield journal(tx, subjectId, predicate, sql`AND o.valid_at = ${validAt}`);
      after = sql`AND o.valid_at > ${validAt}`;
    } else {
      yield* groups;
      return;
    }
  }
}

/**
 * Deterministic chain order: placement, then content tiebreaks (action key,
 * value key — never local ids). Markers sort before values at equal placement
 * so a sighted value always beats a same-placement snapshot marker.
 */
function sortRows(rows: JournalRow[]): JournalRow[] {
  return [...rows].sort(
    (a, b) =>
      a.validAt - b.validAt ||
      a.observedAt - b.observedAt ||
      Number(isMarker(b)) - Number(isMarker(a)) ||
      (a.actionKey < b.actionKey ? -1 : a.actionKey > b.actionKey ? 1 : 0) ||
      (a.valueKey < b.valueKey ? -1 : a.valueKey > b.valueKey ? 1 : 0)
  );
}

/** The occurrence lower bound of one Action — the fast path's boundary source. */
function registerLower(tx: Tx, actionId: number): number | null {
  return (
    tx.all<{ earliest: number | null }>(
      sql`SELECT time_earliest AS earliest FROM actions WHERE id = ${actionId}`
    )[0]?.earliest ?? null
  );
}

/**
 * A chain's runs, from its rows one placement at a time. A single-valued
 * chain has one timeline, where a competing value or a marker closes the open
 * run. A many-valued one has an independent timeline per value, each sharing
 * every marker. A marker spares a run whose value is confirmed at the marker's
 * own placement (the snapshot still shows it).
 */
function computeRuns(groups: Iterable<JournalRow[]>, cardinality: 'one' | 'many'): Run[] {
  const runs: Run[] = [];
  const open = new Map<string, Run>();
  /** How many runs each timeline has had. */
  const counts = new Map<string, number>();
  let firstMarker: number | null = null;

  const close = (ident: string, row: JournalRow): void => {
    closeRun(open.get(ident)!, row);
    open.delete(ident);
  };

  for (const group of groups) {
    const confirmed = new Set(group.filter(r => !isMarker(r)).map(r => valueIdent(r)));
    for (const row of sortRows(group)) {
      if (isMarker(row)) {
        firstMarker ??= row.validAt;
        for (const ident of open.keys()) if (!confirmed.has(ident)) close(ident, row);
        continue;
      }
      const ident = valueIdent(row);
      const current = open.get(ident);
      if (current) {
        extendRun(current, row);
        continue;
      }
      if (cardinality === 'one') for (const other of open.keys()) close(other, row);
      const timeline = cardinality === 'one' ? '' : ident;
      const prior = counts.get(timeline) ?? 0;
      counts.set(timeline, prior + 1);
      const run = openRun(row, startKnown(row, prior, firstMarker));
      open.set(ident, run);
      runs.push(run);
    }
  }

  // Confirmation extension (decision A): a confirm advances only recency. Each
  // run's `observed_at` rises to the latest confirm of any claim it carries;
  // `valid_at`/`action_id` keep pointing at the confirmed observation row.
  for (const run of runs) {
    if (run.confirmedObservedAt > run.last.observedAt)
      run.last.observedAt = run.confirmedObservedAt;
  }
  return runs;
}

/**
 * Where a boundary at `row` falls: an occurrence contributes its Action's
 * CURRENT register (`time_earliest`), not the frozen `valid_at` snapshot the
 * row carried at its own shred.
 */
const boundary = (row: JournalRow): number =>
  isOccurrenceType(row.actionType) ? (row.actionEarliest ?? row.validAt) : row.validAt;

function openRun(row: JournalRow, knownStart: boolean): Run {
  return {
    valueId: row.valueId,
    valueSourcedId: row.valueSourcedId,
    valueLocationId: row.valueLocationId,
    objectEntityId: row.objectEntityId,
    first: anchor(row),
    last: anchor(row),
    closing: null,
    // cached_period_from is the run's start by convention; NULL = unknown (the first
    // sighting on the anchor is then the error bar). See startKnown().
    periodFrom: knownStart ? boundary(row) : null,
    periodTo: null,
    // A run opened by an agentless lifecycle occurrence (a birthPlace routed off
    // a BirthAction) records it as its originator — the explicit graph-view link.
    originatorActionId: isOccurrenceType(row.actionType) ? row.actionId : null,
    grade: row.grade,
    confirmedObservedAt: row.confirmedAt ?? 0,
  };
}

function extendRun(run: Run, row: JournalRow): void {
  run.last = anchor(row);
  run.grade = Math.max(run.grade, row.grade);
  run.confirmedObservedAt = Math.max(run.confirmedObservedAt, row.confirmedAt ?? 0);
}

function closeRun(run: Run, row: JournalRow): void {
  run.closing = anchor(row);
  run.periodTo = boundary(row);
}

// ---------------------------------------------------------------------------
// Reconciliation: rebuild-then-diff with positional matching
// ---------------------------------------------------------------------------

interface ExistingRow {
  id: number;
  entityId: number;
  valueId: number | null;
  valueSourcedId: number | null;
  valueLocationId: number | null;
  agentEntityId: number | null;
  objectEntityId: number | null;
  firstObservedValidAt: number;
  firstObservedObservedAt: number;
  firstObservedActionId: number;
  lastConfirmedValidAt: number;
  lastConfirmedObservedAt: number;
  lastConfirmedActionId: number;
  closingValidAt: number | null;
  closingObservedAt: number | null;
  closingActionId: number | null;
  periodFrom: number | null;
  periodTo: number | null;
  originatorActionId: number | null;
  grade: number;
}

/** A chain's run rows, in placement order. */
function loadRuns(tx: Tx, scope: ChainScope): ExistingRow[] {
  const agentFilter =
    scope.agentSourcedId === null
      ? sql`agent_sourced_id IS NULL`
      : sql`agent_sourced_id = ${scope.agentSourcedId}`;
  return tx.all<ExistingRow>(sql`
    SELECT id, cached_entity_id AS entityId, value_id AS valueId,
           value_sourced_id AS valueSourcedId, value_location_id AS valueLocationId,
           cached_agent_entity_id AS agentEntityId, cached_object_entity_id AS objectEntityId,
           first_observed_valid_at AS firstObservedValidAt,
           first_observed_observed_at AS firstObservedObservedAt,
           first_observed_action_id AS firstObservedActionId,
           last_confirmed_valid_at AS lastConfirmedValidAt,
           last_confirmed_observed_at AS lastConfirmedObservedAt,
           last_confirmed_action_id AS lastConfirmedActionId,
           closing_valid_at AS closingValidAt,
           closing_observed_at AS closingObservedAt,
           closing_action_id AS closingActionId,
           cached_period_from AS periodFrom, cached_period_to AS periodTo,
           originator_action_id AS originatorActionId, grade AS grade
    FROM properties
    WHERE sourced_entity_id = ${scope.sourcedEntityId}
      AND predicate = ${scope.predicate} AND ${agentFilter}
    ORDER BY first_observed_valid_at, first_observed_observed_at, id
  `);
}

/**
 * Reconcile a chain's desired runs against its existing rows by positional
 * matching: (value identity, ordinal among same-value runs in placement
 * order). Survives boundary shifts and A→B→A; row ids are best-effort stable,
 * never contractual. UPDATE on match, INSERT new, DELETE vanished.
 */
export function diffRuns(tx: Tx, scope: ChainScope, entityId: number, desired: Run[]): void {
  const existing = loadRuns(tx, scope);

  // Positional keys: ordinal among same-value runs in placement order.
  const existingByKey = new Map<string, ExistingRow>();
  const existingOrdinals = new Map<string, number>();
  for (const row of existing) {
    const ident = valueIdent(row);
    const ordinal = existingOrdinals.get(ident) ?? 0;
    existingOrdinals.set(ident, ordinal + 1);
    existingByKey.set(`${ident}|${ordinal}`, row);
  }

  const desiredSorted = [...desired].sort(
    (a, b) => a.first.validAt - b.first.validAt || a.first.observedAt - b.first.observedAt
  );
  const desiredOrdinals = new Map<string, number>();
  const matchedIds = new Set<number>();

  for (const run of desiredSorted) {
    const ident = valueIdent(run);
    const ordinal = desiredOrdinals.get(ident) ?? 0;
    desiredOrdinals.set(ident, ordinal + 1);
    const match = existingByKey.get(`${ident}|${ordinal}`);
    if (match) {
      matchedIds.add(match.id);
      if (!runEqualsRow(run, match, entityId, scope.agentEntityId)) {
        updateRun(tx, scope, entityId, match.id, run);
      }
    } else {
      insertRun(tx, scope, entityId, run);
    }
  }

  for (const row of existing) {
    if (!matchedIds.has(row.id)) {
      tx.run(sql`DELETE FROM properties WHERE id = ${row.id}`);
    }
  }
}

function updateRun(tx: Tx, scope: ChainScope, entityId: number, id: number, run: Run): void {
  tx.run(sql`
    UPDATE properties SET
      cached_entity_id = ${entityId},
      cached_agent_entity_id = ${scope.agentEntityId},
      cached_object_entity_id = ${run.objectEntityId},
      first_observed_valid_at = ${run.first.validAt},
      first_observed_observed_at = ${run.first.observedAt},
      first_observed_action_id = ${run.first.actionId},
      last_confirmed_valid_at = ${run.last.validAt},
      last_confirmed_observed_at = ${run.last.observedAt},
      last_confirmed_action_id = ${run.last.actionId},
      closing_valid_at = ${run.closing?.validAt ?? null},
      closing_observed_at = ${run.closing?.observedAt ?? null},
      closing_action_id = ${run.closing?.actionId ?? null},
      cached_period_from = ${run.periodFrom},
      cached_period_to = ${run.periodTo},
      originator_action_id = ${run.originatorActionId},
      grade = ${run.grade}
    WHERE id = ${id}
  `);
}

function insertRun(tx: Tx, scope: ChainScope, entityId: number, run: Run): void {
  tx.run(sql`
    INSERT INTO properties (
      sourced_entity_id, cached_entity_id, predicate, value_id, value_sourced_id, value_location_id,
      agent_sourced_id, cached_agent_entity_id, cached_object_entity_id,
      first_observed_valid_at, first_observed_observed_at, first_observed_action_id,
      last_confirmed_valid_at, last_confirmed_observed_at, last_confirmed_action_id,
      closing_valid_at, closing_observed_at, closing_action_id,
      cached_period_from, cached_period_to, originator_action_id, grade
    ) VALUES (
      ${scope.sourcedEntityId}, ${entityId}, ${scope.predicate}, ${run.valueId}, ${run.valueSourcedId}, ${run.valueLocationId},
      ${scope.agentSourcedId}, ${scope.agentEntityId}, ${run.objectEntityId},
      ${run.first.validAt}, ${run.first.observedAt}, ${run.first.actionId},
      ${run.last.validAt}, ${run.last.observedAt}, ${run.last.actionId},
      ${run.closing?.validAt ?? null}, ${run.closing?.observedAt ?? null}, ${run.closing?.actionId ?? null},
      ${run.periodFrom}, ${run.periodTo}, ${run.originatorActionId}, ${run.grade}
    )
  `);
}

function runEqualsRow(
  run: Run,
  row: ExistingRow,
  entityId: number,
  agentEntityId: number | null
): boolean {
  return (
    row.entityId === entityId &&
    row.agentEntityId === agentEntityId &&
    row.objectEntityId === run.objectEntityId &&
    row.firstObservedValidAt === run.first.validAt &&
    row.firstObservedObservedAt === run.first.observedAt &&
    row.firstObservedActionId === run.first.actionId &&
    row.lastConfirmedValidAt === run.last.validAt &&
    row.lastConfirmedObservedAt === run.last.observedAt &&
    row.lastConfirmedActionId === run.last.actionId &&
    row.closingValidAt === (run.closing?.validAt ?? null) &&
    row.closingObservedAt === (run.closing?.observedAt ?? null) &&
    row.closingActionId === (run.closing?.actionId ?? null) &&
    row.periodFrom === run.periodFrom &&
    row.periodTo === run.periodTo &&
    row.originatorActionId === run.originatorActionId &&
    row.grade === run.grade
  );
}

// ---------------------------------------------------------------------------
// Chain maintenance entry points
// ---------------------------------------------------------------------------

/** Full rebuild-then-diff for one ordinary chain. */
export function rebuildChain(tx: Tx, subjectId: number, predicate: string): void {
  diffRuns(
    tx,
    chainScope(subjectId, predicate),
    subjectEntityId(tx, subjectId),
    computeRuns(placements(tx, subjectId, predicate), chainMeta(predicate).cardinality)
  );
}

const chainScope = (sourcedEntityId: number, predicate: string): ChainScope => ({
  sourcedEntityId,
  predicate,
  agentSourcedId: null,
  agentEntityId: null,
});

/**
 * Maintain one dirty chain by the cheapest path that lands on the rows a full
 * rebuild would — the interleaving tests assert it:
 *
 *   fast  — every new row landed after all the chain had
 *   local — every new row landed before the chain's first run, or inside a run
 *           that already says what it says
 *   full  — anything else: read the whole chain again
 *
 * A source read newest first, as most are, is all `local` after its first
 * batch. Without that each batch would read every row its predecessors left.
 */
export function recomputeChain(tx: Tx, ctx: FoldContext, chain: DirtyChain): void {
  const meta = chainMeta(chain.predicate);
  const traceChain = (path: 'unchanged' | 'fast' | 'local' | 'full'): void => {
    if (!ctx.tracing) return;
    ctx.trace({
      phase: 'chain',
      subject: chain.subjectId,
      predicate: chain.predicate,
      path,
      newRows: chain.newRows.length,
      confirms: countConfirmedClaims(tx, chain),
      invalidated: chain.invalidated,
    });
  };
  // Truly unchanged only when nothing landed, no claim was confirmed, AND no
  // anchor register narrowed.
  if (chain.newRows.length === 0 && !chain.confirmed && !chain.invalidated) {
    traceChain('unchanged');
    return;
  }
  // A register narrowing re-derives boundaries the shorter paths would never
  // touch, and a confirm re-dates a row they never read, so either always takes
  // the full path. (Earlier confirms are already in the runs' observed axis.)
  if (ctx.fastPath && !chain.confirmed && !chain.invalidated && chain.preMax !== null) {
    if (chain.inOrder) {
      applyInOrder(tx, chain, meta);
      traceChain('fast');
      return;
    }
    if (applyLocally(tx, chain, meta)) {
      traceChain('local');
      return;
    }
  }
  traceChain('full');
  rebuildChain(tx, chain.subjectId, chain.predicate);
}

/** How many of a chain's claims have confirms, for its trace. */
function countConfirmedClaims(tx: Tx, chain: DirtyChain): number {
  return tx.get<{ n: number }>(sql`
    SELECT COUNT(DISTINCT a.claim_cid) AS n
    FROM observations o
    JOIN assertions a ON a.id = o.assertion_id
    WHERE o.subject_id = ${chain.subjectId} AND o.predicate = ${chain.predicate}
      AND ${confirmedAtSql(sql`a`)} IS NOT NULL
  `)!.n;
}

/** A run row as the run it holds, to change and write back. */
const runOf = (row: ExistingRow): Run => ({
  valueId: row.valueId,
  valueSourcedId: row.valueSourcedId,
  valueLocationId: row.valueLocationId,
  objectEntityId: row.objectEntityId,
  first: {
    validAt: row.firstObservedValidAt,
    observedAt: row.firstObservedObservedAt,
    actionId: row.firstObservedActionId,
  },
  last: {
    validAt: row.lastConfirmedValidAt,
    observedAt: row.lastConfirmedObservedAt,
    actionId: row.lastConfirmedActionId,
  },
  closing:
    row.closingValidAt === null
      ? null
      : {
          validAt: row.closingValidAt,
          observedAt: row.closingObservedAt!,
          actionId: row.closingActionId!,
        },
  periodFrom: row.periodFrom,
  periodTo: row.periodTo,
  originatorActionId: row.originatorActionId,
  grade: row.grade,
  confirmedObservedAt: 0,
});

/** The most rows read before a chain's first run; past it, the whole chain is walked in pages. */
const HEAD_LIMIT = 10_000;

/**
 * Fold new rows into the runs around them, reading only the chain's head.
 * Returns false, having written nothing, when a row could change more than
 * that: the caller then rebuilds the chain.
 *
 * A row between a run's first and last evidence, of that run's value, changes
 * nothing but its grade and recency; so does a marker there whose placement
 * also confirms the value. Rows at or before the first run's start are walked
 * with that placement's own rows. When the walk ends with the same runs open
 * that opened there, everything after is as it was, so they become one run.
 */
function applyLocally(tx: Tx, chain: DirtyChain, meta: ChainMeta): boolean {
  const { subjectId, predicate } = chain;
  const scope = chainScope(subjectId, predicate);
  const existing = loadRuns(tx, scope).map(row => ({ row, run: runOf(row) }));
  // Markers with no run to close or to date: still no runs.
  if (existing.length === 0) return chain.newRows.every(row => isMarker(row));

  const start = Math.min(...existing.map(({ run }) => run.first.validAt));
  const older = chain.newRows.filter(row => row.validAt <= start);
  const added: Run[] = [];

  for (const row of chain.newRows) {
    const at = row.validAt;
    if (at <= start) continue;
    if (!isMarker(row)) {
      const around = existing.find(
        ({ run }) =>
          valueIdent(run) === valueIdent(row) && run.first.validAt < at && at < run.last.validAt
      );
      if (!around) return false;
      const { run } = around;
      run.grade = Math.max(run.grade, row.grade);
      run.last.observedAt = Math.max(run.last.observedAt, confirmedAt(tx, row.assertionId));
      continue;
    }
    for (const { run } of existing) {
      if (run.first.validAt > at) {
        // An earlier marker dates a start that wasn't known.
        if (run.periodFrom === null) return false;
      } else if (run.closing === null || run.closing.validAt >= at) {
        const inside = run.first.validAt < at && at < run.last.validAt;
        if (!inside || !isSightedAt(tx, chain, run, at)) return false;
      }
    }
  }

  if (older.length > 0) {
    // An earlier marker dates the unknown start of a run past the head, too.
    const unknownLater = existing.some(
      ({ run }) => run.first.validAt > start && run.periodFrom === null
    );
    if (unknownLater && older.some(row => isMarker(row))) return false;

    const head = journal(
      tx,
      subjectId,
      predicate,
      sql`AND o.valid_at <= ${start} ORDER BY o.valid_at LIMIT ${HEAD_LIMIT + 1}`
    );
    if (head.length > HEAD_LIMIT) return false;
    const walked = computeRuns(byPlacement(head), meta.cardinality);
    // The last run of each timeline is the one that has to carry on.
    const ends = new Map(
      walked.map(run => [meta.cardinality === 'one' ? '' : valueIdent(run), run])
    );
    const opened = existing.filter(({ run }) => run.first.validAt === start);
    if (opened.length !== ends.size) return false;
    for (const end of ends.values()) {
      const match = opened.find(({ run }) => valueIdent(run) === valueIdent(end));
      if (!match || end.closing !== null || match.run.closing?.validAt === start) return false;
      // A tie split the run that opened there: its grade and recency may be
      // the evidence of the part before the split.
      const isSplit = walked.some(
        run => run !== end && run.last.validAt === start && valueIdent(run) === valueIdent(end)
      );
      if (isSplit) return false;
      const { run } = match;
      const last = run.last.validAt === start ? end.last : run.last;
      const observedAt = Math.max(run.last.observedAt, last.observedAt, end.confirmedObservedAt);
      run.first = end.first;
      run.last = { ...last, observedAt };
      run.periodFrom = end.periodFrom;
      run.originatorActionId = end.originatorActionId;
      run.grade = Math.max(run.grade, end.grade);
    }
    const carried = new Set(ends.values());
    added.push(...walked.filter(run => !carried.has(run)));
  }

  const entityId = subjectEntityId(tx, subjectId);
  for (const { row, run } of existing) {
    if (!runEqualsRow(run, row, entityId, null)) updateRun(tx, scope, entityId, row.id, run);
  }
  for (const run of added) insertRun(tx, scope, entityId, run);
  return true;
}

/** The latest confirm of an assertion's claim, or 0 (see `journal`, decision B). */
function confirmedAt(tx: Tx, assertionId: number): number {
  return (
    tx.get<{ t: number | null }>(
      sql`SELECT ${confirmedAtSql(sql`a`)} AS t FROM assertions a WHERE a.id = ${assertionId}`
    )?.t ?? 0
  );
}

/** Whether the chain has a row of `value` at a placement. */
function isSightedAt(tx: Tx, chain: DirtyChain, value: ValueCols, validAt: number): boolean {
  return (
    tx.get(sql`
      SELECT 1 FROM observations
      WHERE subject_id = ${chain.subjectId} AND predicate = ${chain.predicate}
        AND valid_at = ${validAt} AND value_id IS ${value.valueId}
        AND value_sourced_id IS ${value.valueSourcedId}
        AND value_location_id IS ${value.valueLocationId}
      LIMIT 1
    `) !== undefined
  );
}

interface OpenRunRow {
  id: number;
  valueId: number | null;
  valueSourcedId: number | null;
  valueLocationId: number | null;
  lastConfirmedValidAt: number;
  grade: number;
}

/** A row's sighting, or its claim's latest confirm: a confirm advances only recency. */
const observedAt = (row: JournalRow): number => Math.max(row.observedAt, row.confirmedAt ?? 0);

/**
 * The in-order fast path. Preconditions (`DirtyChain.inOrder`): the chain was
 * non-empty and every new row has a strictly greater valid_at than the previous
 * maximum and each other — so no equal-placement tie semantics apply and each
 * new row either extends the open run (bump last_confirmed), closes it, or
 * opens a new one.
 */
function applyInOrder(tx: Tx, chain: DirtyChain, meta: ChainMeta): void {
  const newRows = sortRows(
    journal(tx, chain.subjectId, chain.predicate, sql`AND o.valid_at > ${chain.preMax!.validAt}`)
  );
  const entityId = subjectEntityId(tx, chain.subjectId);

  const openRuns = (): OpenRunRow[] =>
    tx.all<OpenRunRow>(sql`
      SELECT id, value_id AS valueId, value_sourced_id AS valueSourcedId,
             value_location_id AS valueLocationId,
             last_confirmed_valid_at AS lastConfirmedValidAt, grade AS grade
      FROM properties
      WHERE sourced_entity_id = ${chain.subjectId} AND predicate = ${chain.predicate}
        AND agent_sourced_id IS NULL AND cached_period_to IS NULL
    `);
  // value identity → open run row; maintained across the batch's rows.
  const open = new Map<string, OpenRunRow>();
  for (const r of openRuns()) open.set(valueIdent(r), r);

  const hasAnyRun = (ident?: string): boolean => {
    const valueFilter =
      ident === undefined
        ? sql``
        : ident.startsWith('v')
          ? sql`AND value_id = ${Number(ident.slice(1))}`
          : ident.startsWith('s')
            ? sql`AND value_sourced_id = ${Number(ident.slice(1))}`
            : sql`AND value_location_id = ${Number(ident.slice(1))}`;
    return (
      tx.all<{ one: number }>(sql`
        SELECT 1 AS one FROM properties
        WHERE sourced_entity_id = ${chain.subjectId} AND predicate = ${chain.predicate}
          AND agent_sourced_id IS NULL ${valueFilter} LIMIT 1
      `).length > 0
    );
  };

  const close = (run: OpenRunRow, row: JournalRow): void => {
    // The closing anchor (closing_valid_at) is the frozen snapshot — truth. The
    // period bound derives through it: an occurrence closer contributes its
    // current register lower, not that snapshot. Reads the register
    // live, so a same-batch narrowing is already reflected.
    const periodTo = isOccurrenceType(row.actionType)
      ? (registerLower(tx, row.actionId) ?? row.validAt)
      : row.validAt;
    tx.run(sql`
      UPDATE properties SET closing_valid_at = ${row.validAt},
        closing_observed_at = ${row.observedAt}, closing_action_id = ${row.actionId},
        cached_period_to = ${periodTo}
      WHERE id = ${run.id}
    `);
    open.delete(valueIdent(run));
  };

  const bump = (run: OpenRunRow, row: JournalRow): void => {
    tx.run(sql`
      UPDATE properties SET last_confirmed_valid_at = ${row.validAt},
        last_confirmed_observed_at = MAX(last_confirmed_observed_at, ${observedAt(row)}),
        last_confirmed_action_id = ${row.actionId},
        grade = MAX(grade, ${row.grade})
      WHERE id = ${run.id}
    `);
    run.lastConfirmedValidAt = row.validAt;
    run.grade = Math.max(run.grade, row.grade);
  };

  // An absence/snapshot marker on this chain at an earlier placement — proof the
  // value was absent before, so a first appearance after it has a known start.
  // The full-rebuild path reads this off the in-memory timeline (startKnown);
  // the fast path queries the store so the two agree.
  const markerBefore = (validAt: number): boolean =>
    tx.all<{ one: number }>(sql`
      SELECT 1 AS one FROM observations
      WHERE subject_id = ${chain.subjectId} AND predicate = ${chain.predicate}
        AND value_id IS NULL AND value_sourced_id IS NULL AND value_location_id IS NULL
        AND valid_at < ${validAt}
      LIMIT 1
    `).length > 0;

  const insert = (row: JournalRow, isInitial: boolean): void => {
    const knownStart = !isInitial || initialStartKnown(row) || markerBefore(row.validAt);
    // A known opening derives through the anchor: an occurrence opener contributes
    // its current register lower, not the frozen valid_at snapshot.
    let periodFrom: number | null = null;
    if (knownStart) {
      periodFrom = isOccurrenceType(row.actionType)
        ? (registerLower(tx, row.actionId) ?? row.validAt)
        : row.validAt;
    }
    // RETURNING id, not lastInsertRowid: the portable SqliteDriver run result
    // omits lastInsertRowid (expo-sqlite's sync bindings don't expose it), and
    // SQLite RETURNING is supported by both node:sqlite and expo bindings.
    const inserted = tx.get<{ id: number }>(sql`
      INSERT INTO properties (
        sourced_entity_id, cached_entity_id, predicate, value_id, value_sourced_id, value_location_id,
        agent_sourced_id, cached_agent_entity_id, cached_object_entity_id,
        first_observed_valid_at, first_observed_observed_at, first_observed_action_id,
        last_confirmed_valid_at, last_confirmed_observed_at, last_confirmed_action_id,
        closing_valid_at, closing_observed_at, closing_action_id,
        cached_period_from, cached_period_to, originator_action_id, grade
      ) VALUES (
        ${chain.subjectId}, ${entityId}, ${chain.predicate}, ${row.valueId}, ${row.valueSourcedId}, ${row.valueLocationId},
        NULL, NULL, ${row.objectEntityId},
        ${row.validAt}, ${row.observedAt}, ${row.actionId},
        ${row.validAt}, ${observedAt(row)}, ${row.actionId},
        NULL, NULL, NULL,
        ${periodFrom}, NULL, ${isOccurrenceType(row.actionType) ? row.actionId : null}, ${row.grade}
      )
      RETURNING id
    `)!;
    open.set(valueIdent(row), {
      id: inserted.id,
      valueId: row.valueId,
      valueSourcedId: row.valueSourcedId,
      valueLocationId: row.valueLocationId,
      lastConfirmedValidAt: row.validAt,
      grade: row.grade,
    });
  };

  for (const row of newRows) {
    if (meta.cardinality === 'one') {
      const current = [...open.values()][0];
      if (isMarker(row)) {
        if (current) close(current, row);
      } else if (current && valueIdent(current) === valueIdent(row)) {
        bump(current, row);
      } else {
        const isInitial = !current && !hasAnyRun();
        if (current) close(current, row);
        insert(row, isInitial);
      }
    } else if (isMarker(row)) {
      // Snapshot marker: closes every timeline lacking a confirmation at
      // this placement; strictly-increasing valid_at guarantees none has one.
      for (const run of open.values()) close(run, row);
    } else {
      const current = open.get(valueIdent(row));
      if (current) {
        bump(current, row);
      } else {
        insert(row, !hasAnyRun(valueIdent(row)));
      }
    }
  }
}
