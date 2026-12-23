import { useState, type ReactNode } from 'react';

/** One value of a property, shown for what it is: a date, a link, a length of time, a place. */

const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });
const MOMENT = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeStyle: 'short' });
/** Longer than this starts out cut short. */
const LONG = 220;

function Words({ text }: { text: string }) {
  const [all, setAll] = useState(text.length <= LONG);
  return (
    <span>
      {all ? text : `${text.slice(0, LONG).trimEnd()}… `}
      {!all && (
        <button type="button" className="more" onClick={() => setAll(true)}>
          Show it all
        </button>
      )}
    </span>
  );
}

const lengthOf = (iso: string) => {
  const [, h, m, s] = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(iso)!;
  const two = (n?: string) => String(Math.round(Number(n ?? 0))).padStart(2, '0');
  return h ? `${h} h ${Number(m ?? 0)} min` : `${m ?? 0}:${two(s)}`;
};

export function Value({ value }: { value: unknown }): ReactNode {
  if (Array.isArray(value))
    return value.map((one, i) =>
      typeof one === 'string' && one.length < 40 && !one.includes('://') ? (
        <span key={i} className="tag">
          {one}
        </span>
      ) : (
        <Value key={i} value={one} />
      )
    );
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString();
  if (typeof value === 'string') {
    if (/^https?:\/\//.test(value))
      return (
        <a className="link" href={value} target="_blank" rel="noreferrer">
          {value.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
        </a>
      );
    if (/^\d{4}-\d\d-\d\d(T00:00:00(\.0+)?Z)?$/.test(value)) return DAY.format(new Date(value));
    if (/^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)$/.test(value))
      return MOMENT.format(new Date(value));
    if (/^PT(?=\d)(\d+H)?(\d+M)?([\d.]+S)?$/.test(value)) return lengthOf(value);
    return <Words text={value} />;
  }
  if (typeof value !== 'object' || value === null) return String(value);
  const { latitude, longitude, ...rest } = value as Record<string, unknown>;
  if (typeof latitude === 'number' && typeof longitude === 'number')
    return (
      <>
        <span>{`${latitude.toFixed(4)}, ${longitude.toFixed(4)}`}</span>
        {Object.keys(rest).length > 0 && <Value value={rest} />}
      </>
    );
  return Object.entries(value)
    .filter(([key]) => !key.startsWith('@'))
    .map(([key, one]) => (
      <span key={key}>
        <Value value={one} />
      </span>
    ));
}
