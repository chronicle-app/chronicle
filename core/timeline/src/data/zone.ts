/**
 * The store keeps instants, in UTC. The timeline draws clock time, as if every
 * place were on UTC. This goes between them for one time zone.
 */
export interface Zone {
  name: string;
  /** What a clock there said at an instant. */
  clock(instant: number): number;
  /** When a clock there said that. */
  instant(clock: number): number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function zoneOf(name: string): Zone {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: name,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    era: 'short',
  });
  const measure = (t: number): number => {
    const at: Record<string, string> = {};
    for (const p of parts.formatToParts(t)) at[p.type] = p.value;
    const year = at.era?.startsWith('B') ? 1 - Number(at.year) : Number(at.year);
    const said = Date.UTC(
      year,
      Number(at.month) - 1,
      Number(at.day),
      Number(at.hour),
      Number(at.minute),
      Number(at.second)
    );
    return said - Math.floor(t / 1000) * 1000;
  };
  // Asking is slow, and it's the same all day on all but two days a year.
  const known = new Map<number, number>();
  const at = (t: number): number => {
    const have = known.get(t);
    if (have !== undefined) return have;
    const fresh = measure(t);
    known.set(t, fresh);
    return fresh;
  };
  const offset = (t: number): number => {
    const day = Math.floor(t / DAY) * DAY;
    const before = at(day);
    if (before === at(day + DAY)) return before;
    const hour = Math.floor(t / HOUR) * HOUR;
    return at(hour) === at(hour + HOUR) ? at(hour) : measure(t);
  };
  return {
    name,
    clock: t => t + offset(t),
    instant: c => c - offset(c - offset(c)),
  };
}
