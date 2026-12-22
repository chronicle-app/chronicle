import { Kbd } from '@mantine/core';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Action } from '../client/types.ts';
import { fromClock, toClock } from '../timeline/clock.ts';
import type { Source, View } from '../timeline/engine.ts';
import { Timeline } from '../timeline/Timeline.tsx';
import { ActionDetails } from '../ui/index.ts';
import { Asked } from './Asked.tsx';
import { client, useCount } from './data.ts';

const iso = (clock: number) => new Date(fromClock(clock)).toISOString();

/**
 * Everything you did. An archive also knows when a song or a book came out, and
 * that isn't your life, so of what was published it's only what you published.
 */
const yourLife = (when = '') =>
  `type:Action -type:PublishAction ${when} | type:PublishAction agent:@me ${when}`;

const source: Source = {
  async load(from, to) {
    const found: Action[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.query(
        yourLife(`timestamp:>="${iso(from)}" timestamp:<"${iso(to)}"`),
        { limit: 2000, cursor }
      );
      found.push(...page.actions);
      cursor = page.next;
    } while (cursor);
    return found;
  },
};

/** Where you are is kept in the address, so a reload or Back comes to the same place. */
function readView(): View | undefined {
  const query = new URLSearchParams(location.search);
  const at = Date.parse(query.get('at') ?? '');
  const msPerPx = Number(query.get('zoom'));
  return at && msPerPx > 0 ? { at: toClock(at), msPerPx } : undefined;
}
function keepView({ at, msPerPx }: View) {
  history.replaceState(history.state, '', `/?at=${iso(at)}&zoom=${Math.round(msPerPx)}`);
}

const KEYS: [keys: string[], does: string][] = [
  [['→', '←'], 'Zoom in and out'],
  [['↓', '↑'], 'Move into the past, or back'],
  [['J', 'K'], 'Next thing down, or up'],
  [['Enter'], "Open what you're on"],
  [['T'], 'Go to now'],
  [['0'], 'Everything'],
];

export function TimelinePage() {
  const counts = useCount(yourLife(), 'timestamp:hour');
  const [selected, setSelected] = useState<Action | null>(null);
  const start = useMemo(readView, []);
  const navigate = useNavigate();
  const on = useRef(selected);
  on.current = selected;
  return (
    <Asked query={counts}>
      {hours => (
        <div className="timeline">
          <div className="timeline-stage">
            <Timeline
              source={source}
              counts={hours}
              start={start}
              onSelect={setSelected}
              onView={keepView}
              onOpen={() => on.current && navigate(`/things/${on.current.id}`)}
            />
          </div>
          <aside className="timeline-panel">
            {selected ? (
              <ActionDetails action={selected} />
            ) : (
              <div className="keys">
                {KEYS.map(([keys, does]) => (
                  <KeyLine key={does} keys={keys} does={does} />
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </Asked>
  );
}

const KeyLine = ({ keys, does }: { keys: string[]; does: string }) => (
  <>
    <span className="cluster">
      {keys.map(key => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </span>
    <span className="note">{does}</span>
  </>
);
