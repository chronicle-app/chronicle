export const SEC = 1000;
export const MIN = 60 * SEC;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const YEAR = 365.2425 * DAY;
export const MONTH = YEAR / 12;

export const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' '
  );
export const WEEKDAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');

export const dayOf = (t: number) => Math.floor(t / DAY);
const two = (n: number) => String(n).padStart(2, '0');

/** Date.UTC, without its special case for years 0 to 99. */
export function utc(y: number, m = 0, d = 1): number {
  const date = new Date(0);
  date.setUTCFullYear(y, m, d);
  return date.getTime();
}

export function clock(t: number, seconds = false): string {
  const d = new Date(t);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}${seconds ? `:${two(d.getUTCSeconds())}` : ''}`;
}

export function ageAt(t: number, born: number): string {
  if (t < born) return 'before you were born';
  const a = new Date(born);
  const b = new Date(t);
  let years = b.getUTCFullYear() - a.getUTCFullYear();
  if (utc(b.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()) > t) years--;
  if (years >= 2) return `${years} years old`;
  const months = Math.floor((t - born) / MONTH);
  return months < 1 ? 'newborn' : `${months} months old`;
}

export function howLong(ms: number): string {
  const say = (n: number, unit: string) =>
    `${Math.round(n)} ${unit}${Math.round(n) === 1 ? '' : 's'}`;
  if (ms < 90 * SEC) return say(ms / SEC, 'second');
  if (ms < 90 * MIN) return say(ms / MIN, 'minute');
  if (ms < 36 * HOUR) return say(ms / HOUR, 'hour');
  if (ms < 60 * DAY) return say(ms / DAY, 'day');
  if (ms < 1.6 * YEAR) return say(ms / MONTH, 'month');
  return say(ms / YEAR, 'year');
}

/** When in a day. A record with only a date is at midnight, and that isn't a time. */
export const timeOf = (t: number) => (t % DAY === 0 ? '' : clock(t));

export interface Target {
  t: number;
  /** How much time the date names: a year for "2009", a day for "12 jun 2011". */
  span: number;
  label: string;
}

const monthOf = (word: string) =>
  word.length >= 3 ? MONTHS.findIndex(m => m.toLowerCase().startsWith(word)) : -1;

/** Reads a date the way people type one. */
export function parseDate(text: string, now: number, born: number): Target | null {
  let s = text.trim().toLowerCase().replaceAll(',', ' ').replaceAll(/\s+/g, ' ');
  if (!s) return null;
  const today = dayOf(now) * DAY;
  if (s === 'now') return { t: now, span: HOUR, label: 'Now' };
  if (s === 'today') return dayTarget(today);
  if (s === 'yesterday') return dayTarget(today - DAY);

  let m = /^(?:age|aged|when i was|i was) (\d{1,3})$/.exec(s);
  if (m) {
    const b = new Date(born);
    const t = utc(b.getUTCFullYear() + Number(m[1]), b.getUTCMonth(), b.getUTCDate());
    return { t: t + YEAR / 2, span: YEAR, label: `${m[1]} years old` };
  }
  m = /^(in )?(\d+) (day|week|month|year)s?( ago)?$/.exec(s);
  if (m && (m[1] || m[4])) {
    const d = new Date(now);
    const n = Number(m[2]) * (m[4] ? -1 : 1);
    switch (m[3]) {
      case 'day': {
        d.setUTCDate(d.getUTCDate() + n);
        break;
      }
      case 'week': {
        d.setUTCDate(d.getUTCDate() + 7 * n);
        break;
      }
      case 'month': {
        d.setUTCMonth(d.getUTCMonth() + n);
        break;
      }
      default:
        d.setUTCFullYear(d.getUTCFullYear() + n);
    }
    return dayTarget(dayOf(d.getTime()) * DAY);
  }
  m = /^(?:the )?(\d{4}|\d{2})s$/.exec(s);
  if (m) {
    const y = m[1].length === 2 ? Number(m[1]) + (Number(m[1]) > 30 ? 1900 : 2000) : Number(m[1]);
    return { t: utc(y + 5), span: 10 * YEAR, label: `${y}s` };
  }

  let time: number | null = null;
  m = /(?:^| )(?:at )?(\d{1,2}):(\d{2})$/.exec(s);
  if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
    time = Number(m[1]) * HOUR + Number(m[2]) * MIN;
    s = s.slice(0, m.index).trim();
  }
  let y: number | null = null;
  let mo: number | null = null;
  let d: number | null = null;
  m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(s);
  if (m) {
    y = Number(m[1]);
    mo = Number(m[2]) - 1;
    if (m[3]) d = Number(m[3]);
  } else {
    if (s.startsWith('christmas')) s = s.replace(/^christmas(?: day)?/, '25 december').trim();
    for (const word of s ? s.split(' ') : []) {
      if (/^\d{4}$/.test(word) && y === null) y = Number(word);
      else if (/^\d{1,2}(st|nd|rd|th)?$/.test(word) && d === null) d = Number.parseInt(word, 10);
      else if (monthOf(word) >= 0 && mo === null) mo = monthOf(word);
      else return null;
    }
  }
  if (d !== null && mo === null) return null;
  if (mo !== null && y === null) {
    // No year: the latest one that has been.
    y = new Date(now).getUTCFullYear();
    if (utc(y, mo, d ?? 1) > now) y--;
  }
  if (y === null)
    return time === null ? null : { t: today + time, span: HOUR, label: `Today, ${clock(time)}` };
  if (mo === null) return { t: utc(y) + YEAR / 2, span: YEAR, label: String(y) };
  if (mo > 11) return null;
  if (d === null) return { t: utc(y, mo) + MONTH / 2, span: MONTH, label: `${MONTHS[mo]} ${y}` };
  const start = utc(y, mo, d);
  if (new Date(start).getUTCDate() !== d) return null;
  if (time !== null)
    return { t: start + time, span: HOUR, label: `${d} ${MONTHS[mo]} ${y}, ${clock(time)}` };
  return dayTarget(start);
}

function dayTarget(start: number): Target {
  const d = new Date(start);
  return {
    t: start + 13 * HOUR,
    span: DAY,
    label: `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
  };
}
