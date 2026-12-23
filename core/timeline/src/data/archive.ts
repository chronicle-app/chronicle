import type { Action, Client, Entity, Groups } from '@chronicle.app/client';
import { lineOf } from '@chronicle.app/ui/schema';
import { DAY, HOUR, MIN, dayOf } from '../time.js';
import {
  HOMES,
  kindOf,
  LIFE,
  LIFE_CATEGORIES,
  PARTNERS,
  QUERY,
  RECORDS,
  TRIPS,
  TURNS,
} from './kinds.js';
import { momentsOf, storiesOf } from './stories.js';
import {
  FIRST_SENSOR,
  K,
  KINDS,
  type Chapter,
  type Item,
  type Kind,
  type TimelineSource,
  type Visit,
} from './types.js';
import { did, didWith } from './verbs.js';
import { HERE, zoneOf, type Zone } from './zone.js';

/**
 * The timeline's two requests, answered by a Chronicle server. All it asks for is CQL
 * queries, counted or not. Everything comes in UTC and becomes clock time here.
 */

/** Before this a date is a mistake: nobody's life starts there. */
const EARLIEST = Date.UTC(1900, 0, 1);

const text = (value: unknown): string => {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first.trim() : typeof first === 'number' ? String(first) : '';
};
const inRole = (action: Action, role: string): Entity[] =>
  action.roles.filter(r => r.role === role).map(r => r.entity);
const nameOf = (entity?: Entity) =>
  entity
    ? (entity.name?.trim() ?? '') ||
      text(entity.values.alternateName) ||
      text(entity.values.handle) ||
      text(entity.values.url).replace(/^https?:\/\//, '')
    : '';
const names = (action: Action, role: string) => inRole(action, role).map(nameOf).filter(Boolean);
const said = (entity: Entity | undefined, property: string) => text(entity?.values[property]);
const quoted = (t: number) => `"${new Date(t).toISOString()}"`;
/** A record's first line, as a title. */
const line = (s: string) => {
  const [first] = s.split('\n');
  return first.length > 200 ? `${first.slice(0, 199)}…` : first;
};

export interface ArchiveOptions {
  /** The time zone days are in. Where you are, unless it's given. */
  zone?: string;
  /** The address of a picture of something, for its card. */
  picture?: (action: Action) => string | undefined;
}

/** Everything the timeline needs, from a Chronicle server. */
export function createArchive(
  client: Pick<Client, 'query' | 'count'>,
  { zone: name = HERE, picture }: ArchiveOptions = {}
): TimelineSource {
  const zone: Zone = zoneOf(name);
  const actions = async (q: string): Promise<Action[]> => {
    const found: Action[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.query(q, { limit: 2000, cursor });
      found.push(...page.actions);
      cursor = page.next;
    } while (cursor);
    return found;
  };

  /** A date with no time to it is the same date wherever you are. */
  const clockIn = (row: Action, t: string) =>
    row.vague ? Date.parse(t) : zone.clock(Date.parse(t));
  const startOf = (row: Action) => clockIn(row, row.start);
  const endOf = (row: Action) => (row.end ? clockIn(row, row.end) : undefined);

  /** Your own ids, to tell what you sent from what you got. */
  let mine: Promise<Set<string>> | undefined;
  const me = () =>
    (mine ??= client.query('type:Action agent:@me', { limit: 50 }).then(
      page => new Set(page.actions.flatMap(a => inRole(a, 'agent').map(e => e.id))),
      () => {
        // Asked for again with the next day.
        mine = undefined;
        return new Set<string>();
      }
    ));

  const itemOf = (row: Action, my: Set<string>): Item => {
    const kind = KINDS.indexOf(kindOf(row.type, row.source));
    const t = startOf(row);
    const end = endOf(row);
    const shows = picture?.(row);
    return {
      id: row.id,
      action: row.id,
      type: row.type,
      t,
      ...(end !== undefined && end > t && { end }),
      level: kind === 0 ? 4 : 5,
      kind,
      ...(shows && { picture: shows }),
      ...wordsFor(row, KINDS[kind], my, end === undefined ? 0 : end - t),
    };
  };

  return {
    async overview() {
      const now = zone.clock(Date.now());
      const [counted, { jobs, turns }, homes, trips, partners, life] = await Promise.all([
        Promise.all(KINDS.map(kind => client.count(QUERY[kind], 'timestamp:hour'))),
        chaptersOf(),
        homesOf(),
        tripsOf(),
        partnersOf(),
        lifeOf(),
      ]);
      const chapters = [...homes, ...jobs, ...partners];
      const hours = counted.map((groups: Groups) =>
        groups.map(([key, n]) => [clockOf(key), n] as const)
      );
      const real = (t: number) => t >= EARLIEST && t <= now;
      let first = Number.POSITIVE_INFINITY;
      for (const kind of hours) for (const [t] of kind) if (real(t) && t < first) first = t;
      for (const c of [...chapters, ...trips, ...life]) first = Math.min(first, c.t);
      if (first === Number.POSITIVE_INFINITY) throw new Error('This archive is empty.');

      const firstDay = dayOf(first);
      const days = dayOf(now) - firstDay + 1;
      const dayCounts = new Uint32Array(days * K);
      for (const [k, kind] of hours.entries())
        for (const [t, n] of kind) if (real(t)) dayCounts[(dayOf(t) - firstDay) * K + k] += n;
      const events = [
        ...eventsOf(homes, turns, partners),
        ...trips,
        ...life,
        ...standouts(dayCounts, firstDay, days),
      ].sort((a, b) => a.t - b.t);
      const eventful = new Set(events.map(e => dayOf(e.t)));
      return {
        now,
        born: first,
        ageless: true,
        firstDay,
        days,
        dayCounts,
        chapters,
        events,
        topics: [],
        years: storiesOf(
          events,
          trips.map(t => ({ from: dayOf(t.t), to: dayOf(t.end!), place: t.title })),
          day => {
            const i = (day - firstDay) * K;
            return eventful.has(day) || dayCounts.subarray(i, i + K).some(n => n > 0);
          },
          { from: firstDay, to: dayOf(now) }
        ),
      };
    },

    async records(day) {
      const from = day * DAY;
      const [found, places, my] = await Promise.all([
        actions(all(RECORDS, between(from, from + DAY))),
        // Whole, so also the ones that began the day before.
        actions(
          `type:VisitAction,TravelAction startTime:<${quoted(zone.instant(from + DAY))} endTime:>${quoted(zone.instant(from))}`
        ),
        me(),
      ]);
      const items = found
        .map(row => itemOf(row, my))
        .filter(i => dayOf(i.t) === day && i.kind < FIRST_SENSOR)
        .sort((a, b) => a.t - b.t);
      return {
        items,
        moments: momentsOf(items),
        visits: places.map(visitOf).sort((a, b) => a.t - b.t),
      };
    },
  };

  /** Actions that began between two clock times, and maybe a few either side. */
  function between(from: number, to: number): string {
    // A date with no time is at midnight UTC, which can be hours outside the day here.
    const lo = Math.min(zone.instant(from), from);
    const hi = Math.max(zone.instant(to), to);
    return `timestamp:>=${quoted(lo)} timestamp:<${quoted(hi)}`;
  }

  /** The clock time of a group's key. */
  function clockOf(key: string): number {
    return key.length === 10 ? Date.parse(key) : zone.clock(Date.parse(key));
  }

  /** Jobs and schools, from joining to leaving. Two at once go side by side, as far as there's room. */
  async function chaptersOf(): Promise<{ jobs: Chapter[]; turns: Turn[] }> {
    const records = await actions(`type:JoinAction,LeaveAction ${TURNS}`);
    const open = new Map<string, Action>();
    const spells: { row: Action; end?: Action }[] = [];
    const key = (row: Action) => {
      const [result] = inRole(row, 'result');
      return [names(row, 'object')[0], said(result, 'role'), said(result, 'degree')].join('|');
    };
    for (const row of records.sort(
      (a, b) => startOf(a) - startOf(b) || (a.type < b.type ? -1 : 1)
    )) {
      if (row.type === 'JoinAction') {
        open.set(key(row), row);
        spells.push({ row });
      } else {
        const spell = spells.findLast(s => s.row === open.get(key(row)) && !s.end);
        if (spell) spell.end = row;
      }
    }
    // Roles at one place are one stretch there, in stages as they change.
    const places: {
      title: string;
      t: number;
      end: number;
      roles: { t: number; end: number; role: string }[];
    }[] = [];
    for (const { row, end } of spells) {
      const t = startOf(row);
      const to = end ? startOf(end) : Number.POSITIVE_INFINITY;
      if (to <= t) continue;
      const title = names(row, 'object')[0] ?? 'Somewhere';
      const [result] = inRole(row, 'result');
      const role = said(result, 'role') || said(result, 'degree');
      const place = places.find(p => p.title === title && p.t <= to && t <= p.end);
      if (place) {
        place.t = Math.min(place.t, t);
        place.end = Math.max(place.end, to);
        place.roles.push({ t, end: to, role });
      } else places.push({ title, t, end: to, roles: [{ t, end: to, role }] });
    }
    // A job is a job, however many at once: they share the lane, named together.
    type Place = (typeof places)[number];
    places.sort((a, b) => a.t - b.t);
    const held = (all: Place[], at: number) => ({
      title: all
        .filter(p => p.t <= at && at < p.end)
        .map(p => p.title)
        .join(', '),
      sub: all
        .flatMap(p => p.roles)
        .filter(r => r.t <= at && at < r.end && r.role)
        .map(r => r.role)
        .join(', '),
    });
    // What overlaps is cut where anything starts or ends, and each piece is named for all of it then.
    const jobs: Chapter[] = [];
    const runs: Place[][] = [];
    for (const place of places) {
      const run = runs.at(-1);
      if (run && place.t < Math.max(...run.map(p => p.end))) run.push(place);
      else runs.push([place]);
    }
    for (const run of runs) {
      const end = Math.max(...run.map(p => p.end));
      const pieces: { t: number; title: string; sub: string }[] = [];
      const times = run.flatMap(p => [p.t, p.end, ...p.roles.flatMap(r => [r.t, r.end])]);
      for (const at of [...new Set(times)].sort((a, b) => a - b)) {
        const piece = held(run, at);
        const last = pieces.at(-1);
        if (at >= end || !piece.title || (piece.title === last?.title && piece.sub === last.sub))
          continue;
        pieces.push({ t: at, ...piece });
      }
      pieces.forEach(({ t, title, sub }, i) => {
        const to = pieces[i + 1]?.t ?? end;
        jobs.push({
          kind: 'work',
          t,
          ...(to < Number.POSITIVE_INFINITY && { end: to }),
          title,
          ...(sub && { sub }),
        });
      });
    }
    // On the line, each place's start and end, and each change of role there.
    const turns: Turn[] = places.flatMap(place => {
      const at = (t: number) => held([place], t).sub;
      const of = lasting({ ...place, kind: 'work' });
      const changes = [...new Set(place.roles.map(r => r.t))]
        .filter(t => t > place.t)
        .sort((a, b) => a - b);
      return [
        { t: place.t, title: place.title, sub: at(place.t) || 'Starts', level: 1 as const, of },
        ...changes.map(t => ({ t, title: place.title, sub: at(t), level: 2 as const, of })),
        // A role that stops while the place goes on is a change too, so its cut has a row.
        ...[
          ...new Set(
            place.roles.map(r => r.end).filter(t => t < place.end && !changes.includes(t))
          ),
        ].map(t => ({
          t,
          title: place.title,
          sub: `${
            place.roles
              .filter(r => r.end === t && r.role)
              .map(r => r.role)
              .join(', ') || 'A role'
          } ends`,
          level: 2 as const,
          of,
        })),
        ...(place.end < Number.POSITIVE_INFINITY
          ? [{ t: place.end, title: place.title, sub: 'ends', level: 2 as const, of }]
          : []),
      ];
    });
    return { jobs, turns };
  }

  /** The first day of a stretch and the day after its last, which is in it if it's only a date. */
  function spanOf(row: Action): { t: number; end?: number } {
    const end = endOf(row);
    return {
      t: dayOf(startOf(row)) * DAY,
      ...(end !== undefined && { end: (dayOf(end) + 1) * DAY }),
    };
  }

  /** Homes, or people you were with, each until the next, as two of a kind never overlap. */
  async function stretchesOf(
    kind: 'home' | 'relationship',
    q: string,
    title: (row: Action) => string
  ): Promise<Chapter[]> {
    const found = (await actions(`type:ExperienceAction ${q}`))
      .map(row => ({ kind, ...spanOf(row), title: title(row) }))
      .sort((a, b) => a.t - b.t);
    // You can move out and in on one day, and it's the new one's.
    return found.flatMap(({ end = Number.POSITIVE_INFINITY, ...stretch }, i) => {
      const to = Math.min(end, found[i + 1]?.t ?? Number.POSITIVE_INFINITY);
      if (to <= stretch.t) return [];
      return [{ ...stretch, ...(to < Number.POSITIVE_INFINITY && { end: to }) }];
    });
  }
  function homesOf() {
    return stretchesOf(
      'home',
      HOMES,
      row => names(row, 'location')[0] ?? names(row, 'result')[0] ?? 'Somewhere'
    );
  }
  function partnersOf() {
    return stretchesOf('relationship', PARTNERS, row => names(row, 'result')[0] ?? 'Someone');
  }

  /** Milestones, moments and events you went to, each an entry of its own. A plain date is that morning. */
  async function lifeOf(): Promise<Item[]> {
    return (await actions(`type:ExperienceAction ${LIFE}`)).map(row => {
      const [session] = inRole(row, 'result');
      const category = said(session, 'category') as keyof typeof LIFE_CATEGORIES;
      const t = row.vague ? dayOf(startOf(row)) * DAY + 9 * HOUR : startOf(row);
      const end = row.vague ? undefined : endOf(row);
      const sub = line(said(session, 'description'));
      const shows = picture?.(row);
      return {
        id: `life-${row.id}`,
        action: row.id,
        t,
        ...(end !== undefined && end > t && { end }),
        level: LIFE_CATEGORIES[category] ?? 2,
        kind: -1,
        title: nameOf(session) || sentence(category || 'something'),
        ...(sub && { sub }),
        ...(shows && { picture: shows }),
      };
    });
  }

  /** Each trip as an entry over its days. One that starts during another is part of that one. */
  async function tripsOf(): Promise<Item[]> {
    const found = (await actions(`type:ExperienceAction ${TRIPS}`))
      .map(row => ({ row, ...spanOf(row) }))
      .sort((a, b) => a.t - b.t);
    const out: Item[] = [];
    for (const { row, t, end = t + DAY } of found) {
      if (out.length > 0 && dayOf(out.at(-1)!.end!) * DAY >= t) continue;
      const [trip] = inRole(row, 'result');
      const sub = line(said(trip, 'description'));
      out.push({
        id: `trip-${out.length}`,
        action: row.id,
        t: t + 9 * HOUR,
        end: end - 4 * HOUR,
        level: 2,
        kind: -1,
        title: nameOf(trip) || 'Away',
        ...(sub && { sub }),
      });
    }
    return out;
  }

  function visitOf(row: Action): Visit {
    const moving = row.type === 'TravelAction';
    const [place] = inRole(row, 'object');
    const end = endOf(row);
    const how = said(inRole(row, 'result')[0], 'travelMode');
    const what = said(place, 'category').replaceAll('_', ' ');
    return {
      id: row.id,
      action: row.id,
      t: startOf(row),
      ...(end !== undefined && { end }),
      name: moving ? sentence(how || 'moving') : nameOf(place) || 'Somewhere',
      ...(what && { what: sentence(what) }),
      ...(moving && { moving }),
    };
  }
}

/** Both queries at once, when one of them may be either of two things. */
const all = (q: string, more: string) =>
  q
    .split(' | ')
    .map(part => `${part} ${more}`)
    .join(' | ');

/** Starting or leaving somewhere, or a new role there. */
interface Turn {
  t: number;
  title: string;
  sub: string;
  level: 1 | 2;
  of: Item['of'];
}

/** When something that lasts was, with no end if it hasn't. */
const lasting = ({ kind, t, end }: Pick<Chapter, 'kind' | 't' | 'end'>): Item['of'] => ({
  kind,
  t,
  ...(end !== undefined && end < Number.POSITIVE_INFINITY && { end }),
});

function eventsOf(homes: Chapter[], jobs: Turn[], partners: Chapter[]): Item[] {
  const at = (
    id: string,
    t: number,
    title: string,
    sub: string,
    level: 1 | 2,
    of: Item['of']
  ): Item => ({
    id,
    t: dayOf(t) * DAY + 9 * HOUR,
    level,
    kind: -1,
    title,
    sub,
    of,
  });
  const moves = homes.flatMap((c, i) => [
    at(`turn-home-${i}`, c.t, i ? `Moves to ${c.title}` : c.title, i ? '' : 'Home', 1, lasting(c)),
    ...(c.end && c.end !== homes[i + 1]?.t
      ? [at(`turn-home-${i}-end`, c.end, `Leaves ${c.title}`, '', 2, lasting(c))]
      : []),
  ]);
  const jobTurns = jobs.map((j, i) => at(`turn-${i}`, j.t, j.title, j.sub, j.level, j.of));
  const together = partners.flatMap((c, i) => [
    at(`turn-with-${i}`, c.t, c.title, 'Together', 1, lasting(c)),
    ...(c.end ? [at(`turn-with-${i}-end`, c.end, c.title, 'ends', 2, lasting(c))] : []),
  ]);
  return [...moves, ...jobTurns, ...together];
}

const LEAST_TO_STAND_OUT = 10;
/** What a day can stand out for. */
const STANDS_OUT = new Set<Kind>(['photo', 'message', 'call', 'song', 'note', 'bought']);

/**
 * The few days in each month with far more of something than that month's
 * others. It's all the counts can say about which days were worth remembering.
 */
function standouts(counts: Uint32Array, firstDay: number, days: number): Item[] {
  // A lot for you, over your whole life: one of your busiest tenth of days for it, and never a handful.
  const alot = KINDS.map((_, k) => {
    const busy: number[] = [];
    for (let d = 0; d < days; d++) if (counts[d * K + k]) busy.push(counts[d * K + k]);
    busy.sort((a, b) => a - b);
    return Math.max(
      LEAST_TO_STAND_OUT,
      busy[Math.floor(busy.length * 0.9)] ?? Number.POSITIVE_INFINITY
    );
  });
  const out: Item[] = [];
  let from = 0;
  while (from < days) {
    const first = new Date((firstDay + from) * DAY);
    const next = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1) / DAY;
    const to = Math.min(days, next - firstDay);
    const found: { d: number; k: number; n: number; much: number }[] = [];
    for (let d = from; d < to; d++) {
      let best: (typeof found)[number] | null = null;
      KINDS.forEach((kind, k) => {
        const n = counts[d * K + k];
        if (!STANDS_OUT.has(kind) || n < alot[k]) return;
        let all = 0;
        for (let x = from; x < to; x++) all += counts[x * K + k];
        const much = n / (all / (to - from) + 2);
        if (much > 1.6 && (!best || much > best.much)) best = { d, k, n, much };
      });
      if (best) found.push(best);
    }
    for (const { d, k, n } of found.sort((a, b) => b.much - a.much).slice(0, 5)) {
      const t = (firstDay + d) * DAY + 12 * HOUR;
      const title = did(k, n);
      out.push({ id: `turn-most-${firstDay + d}`, t, level: 3, kind: k, title });
    }
    from = to;
  }
  return out;
}

const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A record in a few words. */
function wordsFor(
  row: Action,
  kind: Kind,
  my: Set<string>,
  lasted: number
): Pick<Item, 'title' | 'sub' | 'place'> {
  const [object] = inRole(row, 'object');
  const [result] = inRole(row, 'result');
  const made = result ?? object;
  const name = nameOf(made) || nameOf(object);
  const body = said(made, 'body') || said(made, 'caption') || said(made, 'description');
  const [agent] = inRole(row, 'agent');
  const sent = agent !== undefined && my.has(agent.id);
  const others = inRole(row, 'recipient')
    .filter(e => !my.has(e.id))
    .map(nameOf)
    .filter(Boolean);
  const person = sent ? others.join(', ') : nameOf(agent);
  const [place] = names(row, 'location');
  const where = place && { place };
  switch (kind) {
    case 'message':
    case 'email': {
      const title = (kind === 'email' && made?.name) || line(body) || name || 'A message';
      return { title, sub: sent && person ? `to ${person}` : person || 'someone' };
    }
    case 'call':
      return {
        title: didWith('call', person || 'someone'),
        sub: `${Math.max(1, Math.round(lasted / MIN))} min`,
      };
    case 'song': {
      const by = (object?.links?.artist ?? object?.links?.series ?? []).join(', ');
      return { title: name || 'A song', ...(by && { sub: by }) };
    }
    case 'photo':
      return { title: line(body) || name || 'A photo', ...where };
    case 'code': {
      const repo = made?.links?.isPartOf?.[0];
      return { title: name || line(body) || 'Code', ...(repo && { sub: repo }) };
    }
    case 'bought': {
      const { value, currency } = (result?.values.amount ?? {}) as {
        value?: number;
        currency?: string;
      };
      const title =
        value === undefined
          ? 'Something bought'
          : currency
            ? new Intl.NumberFormat('en', { style: 'currency', currency }).format(value)
            : String(value);
      return { title, ...(others.length > 0 && { sub: others[0] }) };
    }
    case 'page':
    case 'note':
      return { title: name || line(body) || sentence(kind) };
    default:
      return { title: sentence(lineOf(row)), ...where };
  }
}
