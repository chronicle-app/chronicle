/**
 * The timeline works in clock time: a number whose UTC parts are what a clock on the
 * wall here said. So a day is always 24 hours tall and starts at midnight.
 */
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const YEAR = 365.2425 * DAY;

export const toClock = (t: number) => t - new Date(t).getTimezoneOffset() * MIN;
export function fromClock(c: number): number {
  const d = new Date(c);
  return new Date(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds()
  ).getTime();
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' });
  return (c: number) => f.format(c);
};
const hour = format({ hour: '2-digit', minute: '2-digit', hour12: false });
const weekday = format({ weekday: 'short' });
const month = format({ month: 'short' });
const day = (c: number) => `${weekday(c)} ${new Date(c).getUTCDate()}`;
const year = format({ year: 'numeric' });
export const longDay = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const longMonth = format({ month: 'long', year: 'numeric' });
export { hour as clockTime, year as longYear };

export interface Tick {
  c: number;
  label: string;
  /** The start of something bigger, such as a year among months. */
  major: boolean;
}

/** The start of the month `n` months from the one `c` is in. */
const monthsFrom = (c: number, n: number) => {
  const d = new Date(c);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1);
};

/** The dates to mark between two times, as many as there's room for. */
export function ticks(from: number, to: number, msPerPx: number, room: number): Tick[] {
  const out: Tick[] = [];
  const needs = msPerPx * room;
  const even = [5 * MIN, 15 * MIN, HOUR, 3 * HOUR, 6 * HOUR, DAY].find(step => step >= needs);
  if (even) {
    for (let c = Math.floor(from / even) * even; c <= to; c += even) {
      const midnight = c % DAY === 0;
      out.push({ c, label: midnight ? `${day(c)} ${month(c)}` : hour(c), major: midnight });
    }
    return out;
  }
  if (needs < 7 * DAY) {
    // Mondays, but not one that crowds the first of a month.
    for (let c = Math.floor(from / DAY) * DAY; c <= to; c += DAY) {
      const d = new Date(c);
      const date = d.getUTCDate();
      if (date === 1) out.push({ c, label: `${month(c)} ${year(c)}`, major: true });
      else if (d.getUTCDay() === 1 && date > 4 && date < 28)
        out.push({ c, label: day(c), major: false });
    }
    return out;
  }
  const months = [1, 3, 6, 12, 24, 60, 120].find(n => (n * YEAR) / 12 >= needs) ?? 120;
  const first = new Date(from);
  const at = first.getUTCFullYear() * 12 + first.getUTCMonth();
  for (let c = monthsFrom(from, -(at % months)); c <= to; c = monthsFrom(c, months)) {
    const january = new Date(c).getUTCMonth() === 0;
    out.push({ c, label: january ? year(c) : month(c), major: january && months < 12 });
  }
  return out;
}
