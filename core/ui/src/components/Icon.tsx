import { createElement } from 'react';
import { iconFor } from '../schema/icons.js';
import { plain } from '../schema/words.js';

/** The icon for a class in the schema. There's no other way to show one. */
export function TypeIcon({ type, size = 's' }: { type: string; size?: 's' | 'm' | 'l' }) {
  return (
    <svg className="icon" data-size={size} viewBox="0 0 24 24" aria-hidden>
      {iconFor(type).map(([tag, attributes]) => createElement(tag, attributes))}
    </svg>
  );
}

/** A class by name, with its icon: "music recording". */
export const TypeName = ({ type, icon = true }: { type: string; icon?: boolean }) => (
  <span className="type">
    {icon && <TypeIcon type={type} />}
    {plain(type)}
  </span>
);
