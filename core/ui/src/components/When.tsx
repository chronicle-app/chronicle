import type { Action } from '@chronicle.app/client';

const TIME = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const DATE = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
/** A date with no time to it is the same date everywhere, so it's never moved to this zone. */
const VAGUE = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export const timeOf = (iso: string) => TIME.format(new Date(iso));
const SHORT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export const dateOf = ({ start, vague }: Dated, how: 'long' | 'short' = 'long') =>
  (how === 'short' ? SHORT : vague ? VAGUE : DATE).format(new Date(start));

function lasted(start: string, end: string): string {
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / 60_000);
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (minutes < 60) return say(Math.max(1, minutes), 'minute');
  if (minutes < 48 * 60) {
    const [h, m] = [Math.floor(minutes / 60), minutes % 60];
    return m ? `${say(h, 'hour')} ${m} min` : say(h, 'hour');
  }
  return say(Math.round(minutes / 1440), 'day');
}

type Dated = Pick<Action, 'start' | 'end' | 'vague'>;

/** When something happened: the time in a list, or all of it. */
export function When({ at, full = false }: { at: Dated; full?: boolean }) {
  const { start, end, vague } = at;
  const words = vague
    ? full
      ? dateOf(at)
      : ''
    : full
      ? `${dateOf(at)}, ${timeOf(start)}${end ? ` for ${lasted(start, end)}` : ''}`
      : timeOf(start);
  return (
    <time className="when" dateTime={start}>
      {words}
    </time>
  );
}
