/** Small charts. Every colour and size is the theme's. */

const DAY = 86_400_000;

/** How much, over and over: one bar for each, the newest on the right. */
export function Bars({ values, label }: { values: number[]; label: string }) {
  const most = Math.max(1, ...values);
  return (
    <svg
      className="bars"
      viewBox={`0 0 ${values.length} 1`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      {values.map((n, i) => (
        <rect key={i} x={i + 0.15} y={1 - n / most} width={0.7} height={n / most} />
      ))}
    </svg>
  );
}

/** Kinds of thing by how many, the most first. */
export function Ranks({ ranks }: { ranks: [label: string, n: number][] }) {
  const most = Math.max(1, ...ranks.map(([, n]) => n));
  return (
    <ul className="ranks">
      {ranks.map(([label, n]) => (
        <li key={label} className="rank">
          <span>{label}</span>
          <span className="rank-count">{n.toLocaleString()}</span>
          <svg className="rank-bar" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden>
            <rect width={(n / most) * 100} height={1} />
          </svg>
        </li>
      ))}
    </ul>
  );
}

/** Half a year of days, a week to a column, each as dark as it was busy. */
export function Calendar({ days, weeks = 26 }: { days: Map<string, number>; weeks?: number }) {
  const today = new Date();
  // Noon, so no clock change can move a day.
  const noon = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  const last = noon + ((7 - new Date(noon).getUTCDay()) % 7) * DAY;
  const most = Math.max(1, ...days.values());
  return (
    <svg
      className="calendar"
      viewBox={`0 0 ${weeks} 7`}
      role="img"
      aria-label="How busy each day was"
    >
      {Array.from({ length: weeks * 7 }, (_, i) => {
        const at = last - (weeks * 7 - 1 - i) * DAY;
        if (at > noon) return null;
        const date = new Date(at).toISOString().slice(0, 10);
        const n = days.get(date) ?? 0;
        return (
          <rect
            key={date}
            className="calendar-day"
            data-level={n && Math.ceil((n / most) * 4)}
            x={Math.floor(i / 7) + 0.08}
            y={(i % 7) + 0.08}
            width={0.84}
            height={0.84}
          >
            <title>{`${date}: ${n}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}
