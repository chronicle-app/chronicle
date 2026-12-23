import { useState } from 'react';
import type { Entity, Ref, Relation, Tally } from '@chronicle.app/client';
import { manyOf, plain, relationOf, tallyOf, titleOf } from '../schema/words.js';
import { TypeIcon, TypeName } from './Icon.js';
import { Facts, type Fact } from './Facts.js';
import { Open } from './Open.js';
import { PlaceMap, whereIs, type Ground } from './PlaceMap.js';
import { Value } from './Value.js';
import { dateOf } from './When.js';

/** An entity in a line of text. */
export const EntityChip = ({ entity }: { entity: Ref | Entity }) => (
  <Open id={entity.id} className="chip">
    <TypeIcon type={entity.type} />
    <span className="chip-name">{titleOf(entity)}</span>
  </Open>
);

/** The top of an entity's own page. */
export const EntityHead = ({ entity }: { entity: Ref | Entity }) => (
  <header className="entity-head">
    <TypeIcon type={entity.type} size="l" />
    <div>
      <h1 className="entity-title">{titleOf(entity)}</h1>
      <TypeName type={entity.type} icon={false} />
    </div>
  </header>
);

/** What's known about it, but for the other entities. A place comes with its map. */
export function Properties({ entity, ground }: { entity: Entity; ground?: Ground }) {
  const facts = Object.entries(entity.values).map(([key, value]): Fact => [
    plain(key),
    <Value value={value} />,
  ]);
  return (
    <>
      <Facts facts={facts} />
      {ground && whereIs(entity) && <PlaceMap ground={ground} spots={[{ entity }]} />}
    </>
  );
}

/** How many of a kind are listed before you ask for the rest. */
const FEW = 5;

/** Everything on the other end of one property. */
function RelationGroup({ relation }: { relation: Relation }) {
  const [all, setAll] = useState(false);
  const { entities, total } = relation;
  const shown = all ? entities : entities.slice(0, FEW);
  return (
    <section className="relation">
      <h4 className="relation-name">
        {relationOf(relation)}
        {total > 1 && <span className="relation-count">{manyOf(total, entities[0].type)}</span>}
      </h4>
      <ul className="relation-list">
        {shown.map((entity, i) => (
          <li key={`${entity.id}${i}`}>
            <Open id={entity.id} className="relation-row">
              <TypeIcon type={entity.type} />
              <span className="action-words">{titleOf(entity)}</span>
            </Open>
          </li>
        ))}
      </ul>
      {entities.length > FEW && (
        <button type="button" className="more" onClick={() => setAll(!all)}>
          {all
            ? 'Show fewer'
            : total > entities.length
              ? `Show the newest ${entities.length}`
              : `Show all ${total}`}
        </button>
      )}
    </section>
  );
}

/** How it's connected to other entities, a property at a time. */
export const Relationships = ({ relations }: { relations: Relation[] }) =>
  relations.length > 0 && (
    <div className="relations">
      {relations.map(relation => (
        <RelationGroup
          key={`${relation.direction} ${relation.property} ${relation.entities[0].type}`}
          relation={relation}
        />
      ))}
    </div>
  );

/** What was done with it, and since when. */
export const History = ({ history }: { history: Tally[] }) =>
  history.length > 0 && (
    <ul className="relation-list">
      {history.map(tally => (
        <li key={`${tally.type} ${tally.role}`} className="relation-row">
          <TypeIcon type={tally.type} />
          <span className="action-words">{tallyOf(tally)}</span>
          <span className="source">
            {tally.total > 1 && `${dateOf({ start: tally.first }, 'short')} to `}
            {dateOf({ start: tally.last }, 'short')}
          </span>
        </li>
      ))}
    </ul>
  );

/**
 * The same as a picture: it in the middle, what points at it on the left, what it points
 * at on the right. More than one on an end is a single box that says how many.
 */
export function Connections({
  entity,
  relations,
  history,
}: {
  entity: Entity | Ref;
  relations: Relation[];
  history: Tally[];
}) {
  const box = (relation: Relation) => {
    const { entities, total } = relation;
    const alone = total === 1 ? entities[0] : undefined;
    return (
      <Open
        key={`${relation.direction} ${relation.property} ${entities[0].type}`}
        id={alone?.id ?? ''}
        className="node"
      >
        <TypeIcon type={entities[0].type} size="m" />
        <span className="card-words">
          <span className="note">{relationOf(relation)}</span>
          <span className="node-name">
            {alone ? titleOf(alone) : manyOf(total, entities[0].type)}
          </span>
        </span>
      </Open>
    );
  };
  const left = [
    ...history.slice(0, 3).map(tally => (
      <span key={`${tally.type} ${tally.role}`} className="node">
        <TypeIcon type={tally.type} size="m" />
        <span className="card-words">
          <span className="note">History</span>
          <span className="node-name">{tallyOf(tally)}</span>
        </span>
      </span>
    )),
    ...relations.filter(r => r.direction === 'in').map(box),
  ];
  const right = relations.filter(r => r.direction === 'out').map(box);
  if (left.length === 0 && right.length === 0) return null;
  return (
    <div className="connections" data-sides={left.length > 0 && right.length > 0 ? 2 : 1}>
      {left.length > 0 && <div className="connections-side">{left}</div>}
      {left.length > 0 && <Lines many={left.length} />}
      <div className="node" data-middle>
        <TypeIcon type={entity.type} size="l" />
        <span className="node-name">{titleOf(entity)}</span>
      </div>
      {right.length > 0 && <Lines many={right.length} flip />}
      {right.length > 0 && <div className="connections-side">{right}</div>}
    </div>
  );
}

/** From the middle to each of so many boxes, which share the height equally. */
const Lines = ({ many, flip }: { many: number; flip?: boolean }) => (
  <svg className="connections-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
    {Array.from({ length: many }, (_, i) => {
      const y = ((i + 0.5) / many) * 100;
      const [near, far] = flip ? [0, 100] : [100, 0];
      return <path key={i} d={`M${near} 50C50 50 50 ${y} ${far} ${y}`} />;
    })}
  </svg>
);

/** All that's known of an entity: the picture, then its properties and relationships. */
export function EntityDetails({
  entity,
  relations,
  history,
  ground,
}: {
  entity: Entity;
  relations: Relation[];
  history: Tally[];
  ground?: Ground;
}) {
  const known = Object.keys(entity.values).length > 0;
  return (
    <div className="details">
      <Connections entity={entity} relations={relations} history={history} />
      <div className="details-columns">
        <section className="stack">
          {known && <h3 className="subheading">Properties</h3>}
          <Properties entity={entity} ground={ground} />
          {history.length > 0 && <h3 className="subheading">History</h3>}
          <History history={history} />
        </section>
        {relations.length > 0 && (
          <section className="stack">
            <h3 className="subheading">Relationships</h3>
            <Relationships relations={relations} />
          </section>
        )}
      </div>
    </div>
  );
}
