import { SegmentedControl } from '@mantine/core';
import { useState } from 'react';
import type { Entity } from '@chronicle.app/client';
import { titleOf } from '@chronicle.app/ui/schema';
import { EntityCard, EntityDetails, EntityHead } from '@chronicle.app/ui';
import { Asked } from './Asked.js';
import { PICTURES, useCql, useGround, useThing } from './data.js';

/** One of each broad sort of entity, from the archive. */

const SORTS = [
  { type: 'Person', label: 'Person', q: 'type:Person -name:"Sam Rivers"' },
  { type: 'Book', label: 'Book', q: 'type:Book' },
  { type: 'MusicRecording', label: 'Song', q: 'type:MusicRecording' },
  { type: 'MusicAlbum', label: 'Album', q: 'type:MusicAlbum' },
  { type: 'MovingImage', label: 'Film', q: 'type:MovingImage' },
  { type: 'Venue', label: 'Place', q: 'type:Venue' },
  { type: 'StillImage', label: 'Photo', q: 'type:StillImage' },
  { type: 'Article', label: 'Article', q: 'type:Article' },
  { type: 'Message', label: 'Message', q: 'type:Message' },
  { type: 'Repository', label: 'Repository', q: 'type:Repository' },
];

/** The one of its sort with the most to show. */
const best = (entities: Entity[]) =>
  entities.toSorted((a, b) => Object.keys(b.values).length - Object.keys(a.values).length)[0];

export function CardSizes() {
  return SORTS.map(sort => <Sizes key={sort.type} {...sort} />);
}

function Sizes({ label, q }: (typeof SORTS)[number]) {
  const found = best(useCql(q, 20).data?.entities ?? []);
  return found && <InSizes label={label} entity={found} />;
}

function InSizes({ label, entity }: { label: string; entity: Entity }) {
  const ground = useGround();
  const { data } = useThing(entity.id);
  const known = data?.kind === 'entity' ? data : { relations: [], history: [] };
  const given = {
    entity,
    ground,
    picture: PICTURES[titleOf(entity)],
    relations: known.relations,
    history: known.history,
  };
  return (
    <>
      <h3 className="subheading">{label}</h3>
      <div className="sizes">
        <EntityCard {...given} size="s" />
        <EntityCard {...given} size="m" />
        <EntityCard {...given} size="l" />
      </div>
    </>
  );
}

const DETAILED = SORTS.filter(({ type }) =>
  ['Person', 'Book', 'MusicRecording', 'Venue', 'Repository'].includes(type)
);

export function DetailsOf() {
  const [type, setType] = useState('MusicRecording');
  const { q } = DETAILED.find(sort => sort.type === type)!;
  return (
    <>
      <SegmentedControl
        aria-label="What to show"
        value={type}
        onChange={setType}
        data={DETAILED.map(sort => ({ value: sort.type, label: sort.label }))}
      />
      <Asked query={useCql(q, 20)}>
        {({ entities }) => entities.length > 0 && <Known key={type} id={best(entities).id} />}
      </Asked>
    </>
  );
}

function Known({ id }: { id: string }) {
  const ground = useGround();
  return (
    <Asked query={useThing(id)}>
      {thing =>
        thing.kind === 'entity' && (
          <>
            <EntityHead entity={thing.entity} />
            <EntityDetails {...thing} ground={ground} />
          </>
        )
      }
    </Asked>
  );
}
