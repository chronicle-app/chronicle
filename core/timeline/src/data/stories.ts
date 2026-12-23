import { DAY, MIN, MONTHS, dayOf } from '../time.js';
import type { Item, Moment, Run, Story } from './types.js';
import { calledWith, did, didWith, LISTENED, together } from './verbs.js';

/** Gathers a life into years and months, and a day into moments. All of it is by rule. */

const ymd = (day: number) => {
  const d = new Date(day * DAY);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
};
const dayAt = (y: number, m = 0, d = 1) => dayOf(Date.UTC(y, m, d));

interface Trip {
  from: number;
  to: number;
  place: string;
}

/**
 * The years, one after another. `full` says whether a day has anything in it, and
 * stretches with nothing are left out. The nth trip is the event `trip-n`.
 */
export function storiesOf(
  events: Item[],
  trips: Trip[],
  full: (day: number) => boolean,
  { from, to }: { from: number; to: number }
): Story[] {
  // Trips with someone's name on them count for a little more.
  const weight = (e: Item) => e.level + (e.id.startsWith('trip') && !e.sub ? 0.5 : 0);
  const bestIn = (first: number, last: number): string[] => {
    const inside = events.filter(e => dayOf(e.t) >= first && dayOf(e.t) <= last);
    return inside
      .sort((a, b) => weight(a) - weight(b) || a.t - b.t)
      .slice(0, 6)
      .map(e => e.id);
  };
  const story = (
    kind: Story['kind'],
    id: string,
    first: number,
    last: number,
    title: string,
    sub?: string,
    inside: Story[] = []
  ): Story => ({
    id,
    kind,
    from: first,
    to: last,
    title,
    ...(sub && { sub }),
    best: bestIn(first, last),
    inside,
  });

  const gathered = trips
    .map((trip, i) => {
      const item = events.find(e => e.id === `trip-${i}`)!;
      return story('trip', item.id, trip.from, trip.to, trip.place, item.sub);
    })
    .sort((a, b) => a.from - b.from);

  /** Puts months in the days no story has. */
  function fill(from: number, to: number, stories: Story[], within: string): Story[] {
    const out: Story[] = [];
    let day = from;
    let scrap = 0;
    for (const next of [...stories, null]) {
      const until = next ? next.from - 1 : to;
      while (day <= until) {
        const { y, m, d } = ymd(day);
        const last = Math.min(until, dayAt(y, m + 1) - 1);
        // A few days at the end of a month go with the next one.
        if (last - day < 6 && last < until) {
          scrap = last - day + 1;
          day = last + 1;
          continue;
        }
        const whole = d === 1 && last === dayAt(y, m + 1) - 1;
        const part = d < 10 ? 'Early' : d < 20 ? 'Mid' : 'Late';
        out.push(
          story(
            'month',
            `month-${within}-${day}`,
            day - scrap,
            last,
            whole || last - day > 20 ? MONTHS[m] : `${part} ${MONTHS[m]}`
          )
        );
        day = last + 1;
        scrap = 0;
      }
      if (next) {
        out.push(next);
        day = next.to + 1;
      }
    }
    return out;
  }

  /** Years one after another, and where the last one ends. */
  function yearsIn(start: number, to: number, from: Story[], within: string): [Story[], number] {
    const out: Story[] = [];
    while (start <= to) {
      const { y } = ymd(start);
      const end = Math.min(to, dayAt(y + 1) - 1);
      const mine = from.filter(s => s.from >= start && s.from <= end);
      // A story that runs past New Year stays whole, in the year it began.
      const last = Math.max(end, ...mine.map(s => s.to));
      const id = `${within}${y}`;
      const inside = fill(start, last, mine, id);
      out.push(story('year', `year-${id}`, start, last, String(y), undefined, inside));
      start = last + 1;
    }
    return [out, start];
  }

  const prune = (list: Story[]): Story[] =>
    list
      .map(s => ({ ...s, inside: prune(s.inside) }))
      .filter(s => {
        if (s.kind === 'trip' || s.inside.length > 0) return true;
        for (let day = s.from; day <= s.to; day++) if (full(day)) return true;
        return false;
      });

  // By the calendar, what mattered stands by itself unless it's part of a story or a trip.
  const alone = new Map(
    events
      .filter(e => e.level <= 2 && !e.end)
      .map(e => [dayOf(e.t), e] as const)
      .filter(([day]) => !gathered.some(s => s.from <= day && day <= s.to))
  );
  const all = [
    ...gathered,
    ...[...alone].map(([day, e]) => story('event', `on-${day}`, day, day, e.title)),
  ].sort((a, b) => a.from - b.from);
  const [years] = yearsIn(from, to, all, '');
  return prune(years);
}

// ---- A day -------------------------------------------------------------------

/** Two records of a kind this far apart are in separate runs. */
const APART = 30 * MIN;

export function momentsOf(items: Item[]): Moment[] {
  const done = items.filter(i => i.kind === 0);
  // Photos are of what you were doing. Everything else went on whatever you were doing, so
  // a conversation that outlasts lunch stays whole.
  const runs = runsOf(
    items.filter(i => i.kind !== 0),
    done
  );
  const out: Moment[] = [];
  let at = 0;
  const take = (until: number) => {
    const from = at;
    while (at < runs.length && runs[at].t < until) at++;
    return runs.slice(from, at).map(r => r.run);
  };
  const between = (until: number) => {
    const [first] = runs.slice(at);
    const loose = take(until);
    if (loose.length === 0) return;
    out.push({
      id: `between-${loose[0].records[0]}`,
      t: first.t,
      end: runs[at - 1].t,
      title: mostly(loose),
      level: 5,
      between: true,
      runs: loose,
    });
  };
  for (const d of done) {
    between(d.t);
    const end = d.end ?? d.t;
    out.push({
      id: d.id,
      ...(d.action && { action: d.action }),
      ...(d.type && { type: d.type }),
      t: d.t,
      end,
      title: d.title,
      ...(d.sub && { sub: d.sub }),
      ...(d.place && { place: d.place }),
      ...(d.who && { who: d.who }),
      level: d.level,
      runs: take(end),
    });
  }
  between(Number.POSITIVE_INFINITY);
  return out;
}

/** What was most of it: "Took 12 photos, messaged with Mara". */
const mostly = (runs: Run[]) =>
  together(
    [...runs]
      .sort((a, b) => b.records.length - a.records.length)
      .slice(0, 2)
      .map(r => r.title)
  );

/** A conversation with itself, photos with the others from the same thing, and songs with songs. */
function runsOf(records: Item[], done: Item[]): { t: number; run: Run }[] {
  const open = new Map<string, { last: number; items: Item[] }>();
  const runs: Item[][] = [];
  for (const item of records) {
    const during =
      item.kind === 1 ? done.findLast(d => d.t <= item.t && item.t < (d.end ?? d.t)) : null;
    const key =
      item.kind === 4 || item.kind === 2
        ? `${item.kind} ${who(item)}`
        : `${item.kind} ${during?.id ?? ''}`;
    const run = open.get(key);
    if (run && item.t - run.last < APART) {
      run.items.push(item);
      run.last = item.t;
    } else {
      const items = [item];
      open.set(key, { last: item.t, items });
      runs.push(items);
    }
  }
  return runs.map(run => ({ t: run[0].t, run: runOf(run) }));
}

function runOf(run: Item[]): Run {
  const [first] = run;
  const records = run.map(r => r.id);
  const { kind } = first;
  const talk = kind === 2 || kind === 4;
  const person = talk ? who(first) : kind === 3 ? calledWith(first.title) : '';
  const withWhom = person && { who: person };
  if (run.length === 1) return { id: first.id, kind, title: first.title, records, ...withWhom };
  const size = talk ? didWith(kind, person) : did(kind, run.length);
  const song = kind === 5;
  const some = [...new Set(run.map(r => (song ? (r.sub ?? r.title) : r.title)))];
  return {
    id: `run-${first.id}`,
    kind,
    title: song ? `${LISTENED}${some.slice(0, 2).join(' and ')}` : size,
    ...(kind !== 1 && { sub: song ? size : some.slice(0, 3).join(talk ? '  /  ' : ', ') }),
    ...(!song && { counted: true }),
    records,
    ...withWhom,
  };
}

const who = (item: Item) => (item.sub ?? '').replace(/^to /, '');
