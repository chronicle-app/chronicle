import { useDebouncedValue } from '@mantine/hooks';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { HERE, Timeline, zoneOf, type Node, type Place } from '@chronicle.app/timeline';
import { ActionDetails } from '@chronicle.app/ui';
import { archive, useThingIf } from './data.js';

const zone = zoneOf(HERE);

/** Where you are is kept in the address, so a reload or Back comes to the same place. */
function readPlace(): Place | undefined {
  const query = new URLSearchParams(location.search);
  const at = Date.parse(query.get('at') ?? '');
  const scale = Number(query.get('zoom'));
  return at && scale > 0 ? { t: zone.clock(at), scale } : undefined;
}
function keepPlace({ t, scale }: Place) {
  const at = new Date(zone.instant(t)).toISOString();
  history.replaceState(history.state, '', `/?at=${at}&zoom=${Math.round(scale)}`);
}

export function TimelinePage() {
  const [on, setOn] = useState<Node | null>(null);
  const start = useMemo(readPlace, []);
  const navigate = useNavigate();
  return (
    <div className="timeline">
      <Timeline
        source={archive}
        start={start}
        onSelect={setOn}
        onView={keepPlace}
        onOpen={({ action }) => action && navigate(`/things/${action}`)}
      />
      <aside className="timeline-panel">{on && <Selected node={on} />}</aside>
    </div>
  );
}

/** The record itself, once you've stopped on one. Anything else says what it gathers up. */
function Selected({ node }: { node: Node }) {
  const [id] = useDebouncedValue(node.action, 120);
  const { data } = useThingIf(id);
  if (node.action) return data?.kind === 'action' ? <ActionDetails action={data.action} /> : null;
  return (
    <div className="stack">
      <p className="note">{[node.when, node.span?.dates].filter(Boolean).join(', ')}</p>
      <h2 className="heading">{node.title}</h2>
      {[node.sub, node.small, node.more].filter(Boolean).map(words => (
        <p key={words}>{words}</p>
      ))}
    </div>
  );
}
