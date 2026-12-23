import {
  FIRST_SENSOR,
  K,
  type DayAnswer,
  type Item,
  type Moment,
  type Overview,
  type TimelineSource,
  type Visit,
} from './data/types.js';
import { DAY, dayOf } from './time.js';

/** Requests in flight at once. */
const SLOTS = 8;
/** Days kept, the ones used longest ago going first. */
const MOST = 400;
/** After a request fails, how long until it's asked again. It doubles each time. */
const AGAIN = 1000;
const LONGEST = 30_000;

export interface DayRecords {
  /** Records and life events of the day, oldest first. */
  items: Item[];
  /** When it came, for fading it in. */
  came: number;
  moments: Moment[];
  visits: Visit[];
}

/** First index whose time is at or after t. */
export function firstFrom(items: { t: number }[], t: number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * What the timeline holds, and what it asks for next. Drawing never waits on
 * this: each frame says what it wished it had, and whatever is still wished
 * for when a slot comes free is fetched, nearest first.
 */
export class Store {
  readonly o: Overview;
  /** (days + 1) × K running totals, so any stretch of days sums in one subtraction. */
  private readonly running: Float64Array;
  /** Days with anything in them, in order. */
  readonly fullDays: number[];
  readonly days = new Map<number, DayRecords>();

  private readonly source: TimelineSource;
  private readonly changed: () => void;
  private wished: number[] = [];
  private readonly inFlight = new Set<number>();
  /** Days that failed: how many times, and when to ask again. */
  private readonly failed = new Map<number, { times: number; again: number }>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(o: Overview, source: TimelineSource, changed: () => void) {
    this.o = o;
    this.source = source;
    this.changed = changed;
    this.running = new Float64Array((o.days + 1) * K);
    const full = new Set(o.events.map(e => dayOf(e.t)));
    for (let d = 0; d < o.days; d++) {
      let things = 0;
      for (let k = 0; k < K; k++) {
        const n = o.dayCounts[d * K + k];
        this.running[(d + 1) * K + k] = this.running[d * K + k] + n;
        if (k < FIRST_SENSOR) things += n;
      }
      if (things > 0) full.add(o.firstDay + d);
    }
    this.fullDays = [...full].sort((a, b) => a - b);
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
  }

  countIn(from: number, to: number, k: number): number {
    const { firstDay, days } = this.o;
    const at = (day: number) => Math.max(0, Math.min(days, day - firstDay)) * K + k;
    return this.running[at(to + 1)] - this.running[at(from)];
  }

  hasRecords(day: number): boolean {
    const i = day - this.o.firstDay;
    if (i < 0 || i >= this.o.days) return false;
    for (let k = 0; k < K; k++) if (this.o.dayCounts[i * K + k]) return true;
    return false;
  }

  startWishing(): void {
    this.wished = [];
  }

  /** A day's records if they're here. If not, they're wished for. */
  day(day: number): DayRecords | undefined {
    const have = this.days.get(day);
    if (have) {
      // Used now, so it's the last to go.
      this.days.delete(day);
      this.days.set(day, have);
      return have;
    }
    if (!this.hasRecords(day)) {
      // Nothing to ask for: an empty day, or one with only a life event.
      return this.keep(day, { items: [], moments: [], visits: [] }, Number.NEGATIVE_INFINITY);
    }
    if (!this.inFlight.has(day) && !this.wished.includes(day)) this.wished.push(day);
    return undefined;
  }

  private keep(day: number, { items: records, moments, visits }: DayAnswer, came: number) {
    const { events } = this.o;
    const items = [...records];
    for (let i = firstFrom(events, day * DAY); events[i]?.t < (day + 1) * DAY; i++)
      if (events[i].kind < 0) items.push(events[i]);
    items.sort((a, b) => a.t - b.t || a.level - b.level);
    // Records at the very same moment go a millisecond apart, so each has its own place.
    for (let i = 1; i < items.length; i++) {
      if (items[i].level > 3 && items[i].t <= items[i - 1].t)
        items[i] = { ...items[i], t: items[i - 1].t + 1 };
    }
    const held = { items, moments, visits, came };
    this.days.set(day, held);
    if (this.days.size > MOST) this.days.delete(this.days.keys().next().value!);
    return held;
  }

  fetch(): void {
    if (this.closed) return;
    const now = performance.now();
    const ready = this.wished.filter(day => (this.failed.get(day)?.again ?? 0) <= now);
    while (this.inFlight.size < SLOTS && ready.length > 0) this.ask(ready.shift()!);
    this.wished = this.wished.filter(day => !this.inFlight.has(day));
    // Nothing else may move by then, so what failed asks for a frame itself.
    const waits = this.wished.map(day => this.failed.get(day)?.again ?? 0).filter(at => at > now);
    clearTimeout(this.timer);
    if (waits.length > 0) this.timer = setTimeout(this.changed, Math.min(...waits) - now + 1);
  }

  private async ask(day: number): Promise<void> {
    this.inFlight.add(day);
    try {
      const answer = await this.source.records(day);
      this.failed.delete(day);
      this.keep(day, answer, performance.now());
    } catch {
      const times = (this.failed.get(day)?.times ?? 0) + 1;
      const wait = Math.min(LONGEST, AGAIN * 2 ** (times - 1));
      this.failed.set(day, { times, again: performance.now() + wait });
    }
    this.inFlight.delete(day);
    if (this.closed) return;
    this.changed();
    this.fetch();
  }
}
