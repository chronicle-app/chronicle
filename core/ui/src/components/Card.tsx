import type { Entity, Ref, Relation, Tally } from '@chronicle.app/client';
import { lineage } from '../schema/classes.js';
import { manyOf, plain, tallyOf, titleOf, underOf } from '../schema/words.js';
import { TypeIcon } from './Icon.js';
import { Open } from './Open.js';
import { PlaceMap, whereIs, type Ground } from './PlaceMap.js';
import { Value } from './Value.js';
import { dateOf } from './When.js';

/** `s` is a line, `m` a small card with a picture, and `l` a wide one that says more. */
export type CardSize = 's' | 'm' | 'l';

/** What a thing looks like, for each broad sort of thing. Any other shows its icon. */
const LOOKS = {
  Person: 'face',
  Organization: 'face',
  MusicGroup: 'face',
  Book: 'book',
  MusicRecording: 'square',
  MusicAlbum: 'square',
  PodcastSeries: 'square',
  MovingImage: 'poster',
  Place: 'map',
  StillImage: 'photo',
  Message: 'words',
  Note: 'words',
  Article: 'words',
} as const;
const lookOf = (type: string) =>
  lineage(type)
    .map(t => LOOKS[t as keyof typeof LOOKS])
    .find(Boolean);

function hashOf(name: string) {
  let hash = 7;
  for (const letter of name) hash = (hash * 31 + letter.codePointAt(0)!) >>> 0;
  return hash;
}

/** A cover for something that has none: the same shapes each time, from its name. */
export function Cover({ name, tall }: { name: string; tall?: boolean }) {
  const hash = hashOf(name);
  const [a, b] = [hash % 4, (hash >> 3) % 4];
  const high = tall ? 6 : 4;
  return (
    <svg className="cover" viewBox={`0 0 4 ${high}`} data-tone={(hash >> 6) % 3} aria-hidden>
      <rect className="cover-back" width={4} height={high} />
      <circle className="cover-one" cx={a} cy={high - b} r={2.2} />
      <path
        className="cover-two"
        d={b % 2 ? `M0 ${high}L4 ${high - 4}V${high}Z` : `M2 0H4V${high}H2Z`}
      />
      <circle className="cover-three" cx={3 - (a % 3)} cy={1 + (b % 3)} r={0.7} />
    </svg>
  );
}

/** The letters a name starts with. */
export const Initials = ({ name }: { name: string }) => (
  <span className="initials" aria-hidden>
    {name
      .split(/\s+/)
      .map(word => word[0])
      .slice(0, 2)
      .join('')}
  </span>
);

interface Pictured {
  entity: Entity | Ref;
  /** Where a picture of it is, if there's one. */
  picture?: string;
  ground?: Ground;
}

/** The picture on a card. */
function Figure({ entity, picture, ground, size }: Pictured & { size: CardSize }) {
  const look = lookOf(entity.type);
  const name = titleOf(entity);
  const inside = () => {
    if (picture) return <img className="figure-photo" src={picture} alt="" />;
    if (look === 'face') return <Initials name={name} />;
    if (look === 'square') return <Cover name={name} />;
    if (look === 'poster') return <Cover name={name} tall />;
    if (look === 'book')
      return (
        <span className="book" data-tone={hashOf(name) % 3}>
          {size !== 's' && name}
        </span>
      );
    if (look === 'map' && size !== 's' && 'values' in entity && whereIs(entity))
      return (
        <PlaceMap ground={ground} spots={[{ entity }]} still wide={size === 'l' ? 500 : 600} />
      );
    return <TypeIcon type={entity.type} size={size === 's' ? 'm' : 'l'} />;
  };
  return (
    <span className="figure" data-look={picture ? 'photo' : (look ?? 'icon')}>
      {inside()}
    </span>
  );
}

/** Said by the card some other way, or too long for it. */
const NOT_FACTS = new Set(['name', 'body', 'caption', 'description', 'location', 'category']);

/**
 * An entity as a card, in three sizes. The bigger ones say more if they're given what
 * it's connected to and what was done with it.
 */
export function EntityCard({
  entity,
  size = 's',
  picture,
  ground,
  relations = [],
  history = [],
}: Pictured & { size?: CardSize; relations?: Relation[]; history?: Tally[] }) {
  const values = 'values' in entity ? entity.values : {};
  const facts = Object.entries(values).filter(([key]) => !NOT_FACTS.has(key));
  const about = values.description ?? (entity.name ? values.body : undefined);
  const spoken = lookOf(entity.type) === 'words' && !entity.name;
  const [most] = history;
  const held = relations.find(r => r.direction === 'in');
  return (
    <Open id={entity.id} className="entity-card" data-size={size}>
      <Figure entity={entity} size={size} picture={picture} ground={ground} />
      <span className="entity-card-words">
        <span className={spoken && size !== 's' ? 'quote' : 'entity-card-title'}>
          {titleOf(entity)}
        </span>
        <span className="note">{underOf(entity, relations)}</span>
        {size === 'l' && typeof about === 'string' && <span className="about">{about}</span>}
        {size === 'l' && facts.length > 0 && (
          <span className="card-facts">
            {facts.slice(0, 3).map(([key, value]) => (
              <span key={key} className="card-fact">
                <span className="tile-label">{plain(key)}</span>
                <span className="card-value">
                  {typeof value === 'string' && value.includes('://') ? (
                    value.replace(/^https?:\/\//, '')
                  ) : (
                    <Value value={value} />
                  )}
                </span>
              </span>
            ))}
          </span>
        )}
        {size !== 's' && !most && held && (
          <span className="card-foot">
            <TypeIcon type={held.entities[0].type} />
            {manyOf(held.total, held.entities[0].type)}
          </span>
        )}
        {size !== 's' && most && (
          <span className="card-foot">
            <TypeIcon type={most.type} />
            {tallyOf(most)}
            {size === 'l' &&
              `${most.total > 1 ? ', last' : ''} on ${dateOf({ start: most.last }, 'short')}`}
          </span>
        )}
      </span>
    </Open>
  );
}
