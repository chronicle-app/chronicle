import type { ReactNode } from 'react';
import type { Action, Entity, Ref } from '../client/types.ts';
import { lineOf, plain, titleOf } from '../schema/words.ts';
import { Bars } from './Chart.tsx';
import { TypeIcon } from './Icon.tsx';
import { Open } from './Open.tsx';
import { When } from './When.tsx';

/** Bigger cards, for a page that shows a few things well. */

/** A card with a heading and anything in it. */
export const Tile = ({
  title,
  wide,
  children,
}: {
  title?: string;
  wide?: boolean;
  children: ReactNode;
}) => (
  <section className="tile" data-wide={wide || undefined}>
    <div className="tile-words">
      {title && <h3 className="tile-label">{title}</h3>}
      {children}
    </div>
  </section>
);

/** One number, and how it's been going. */
export const Stat = ({
  label,
  value,
  note,
  series,
}: {
  label: string;
  value: number;
  note?: string;
  series?: number[];
}) => (
  <Tile title={label}>
    <div className="stat">{value.toLocaleString()}</div>
    {series && <Bars values={series} label={`${label}, over time`} />}
    {note && <p className="note">{note}</p>}
  </Tile>
);

/** A picture, and what it's of. */
export const PhotoCard = ({ action, src }: { action: Action; src?: string }) => (
  <Open id={action.id} className="tile">
    {src ? (
      <img className="photo" src={src} alt="" />
    ) : (
      <span className="photo" data-empty>
        <TypeIcon type={action.type} size="l" />
      </span>
    )}
    <span className="tile-words">
      <span className="tile-title">{lineOf(action).replace(/^Took a photo of /, '')}</span>
      <When at={action} full />
    </span>
  </Open>
);

/** Something someone said. */
export const QuoteCard = ({ action }: { action: Action }) => {
  const who = action.roles.find(r => r.role === 'agent')?.entity;
  const said = action.roles.find(r => r.role === 'result')?.entity;
  return (
    <Open id={action.id} className="tile">
      <span className="tile-words">
        <span className="tile-label">{who ? titleOf(who) : plain(action.type)}</span>
        <span className="quote">{said ? titleOf(said) : lineOf(action)}</span>
        <When at={action} full />
      </span>
    </Open>
  );
};

/** A person, or anyone else with a name to take letters from. */
export const PersonCard = ({ entity, note }: { entity: Entity; note?: string }) => (
  <Open id={entity.id} className="person">
    <span className="initials" aria-hidden>
      {titleOf(entity)
        .split(' ')
        .map(word => word[0])
        .slice(0, 2)
        .join('')}
    </span>
    <span className="card-words">
      <span className="card-title">{titleOf(entity)}</span>
      {note && <span className="note">{note}</span>}
    </span>
  </Open>
);

/** A cover for something that has none: the same shapes each time, from its name. */
export function Cover({ name }: { name: string }) {
  let hash = 7;
  for (const letter of name) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  const [a, b, c] = [hash % 4, (hash >> 3) % 4, (hash >> 6) % 3];
  return (
    <svg className="cover" viewBox="0 0 4 4" data-tone={c} aria-hidden>
      <rect className="cover-back" width={4} height={4} />
      <circle className="cover-one" cx={a} cy={4 - b} r={2.2} />
      <path className="cover-two" d={b % 2 ? 'M0 4L4 0V4Z' : 'M2 0H4V4H2Z'} />
      <circle className="cover-three" cx={3 - (a % 3)} cy={1 + (b % 3)} r={0.7} />
    </svg>
  );
}

/** A song, a film, a book: its cover, its name and who made it. */
export const MediaRow = ({
  entity,
  by,
  note,
}: {
  entity: Entity | Ref;
  by?: string;
  note?: string;
}) => (
  <Open id={entity.id} className="person">
    <Cover name={titleOf(entity)} />
    <span className="card-words">
      <span className="card-title">{titleOf(entity)}</span>
      {by && <span className="note">{by}</span>}
    </span>
    {note && <span className="source">{note}</span>}
  </Open>
);
