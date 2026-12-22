import type { Entity, Ref, Relation } from '../client/types.ts';
import { plain, titleOf } from '../schema/words.ts';
import { TypeIcon, TypeName } from './Icon.tsx';
import { Facts, type Fact } from './Facts.tsx';
import { Open } from './Open.tsx';

/** An entity in a line of text. */
export const EntityChip = ({ entity }: { entity: Ref | Entity }) => (
  <Open id={entity.id} className="chip">
    <TypeIcon type={entity.type} />
    <span className="chip-name">{titleOf(entity)}</span>
  </Open>
);

/** An entity among others. */
export const EntityCard = ({ entity }: { entity: Ref | Entity }) => (
  <Open id={entity.id} className="card">
    <TypeIcon type={entity.type} size="m" />
    <span className="card-words">
      <div className="card-title">{titleOf(entity)}</div>
      <TypeName type={entity.type} icon={false} />
    </span>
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

const show = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(show).join(', ');
  if (typeof value !== 'object' || value === null) return String(value);
  return Object.entries(value)
    .filter(([key]) => !key.startsWith('@'))
    .map(([, v]) => show(v))
    .join(' ');
};

/** What's known about it, but for the other entities. */
export const Values = ({ entity }: { entity: Entity }) => (
  <Facts facts={Object.entries(entity.values).map(([key, value]) => [plain(key), show(value)])} />
);

/**
 * How it's connected: each property once, with everything on the other end. One said
 * by the other thing reads the other way: "author of", not "author".
 */
export function Relations({ relations }: { relations: Relation[] }) {
  const groups = new Map<string, Ref[]>();
  for (const { property, direction, entity } of relations) {
    const label = direction === 'out' ? plain(property) : `${plain(property)} of`;
    groups.set(label, [...(groups.get(label) ?? []), entity]);
  }
  const facts: Fact[] = [...groups].map(([label, entities]) => [
    label,
    entities.map((entity, i) => <EntityChip key={`${entity.id}${i}`} entity={entity} />),
  ]);
  return <Facts facts={facts} />;
}
