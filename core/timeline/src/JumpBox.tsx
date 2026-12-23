import { Modal, TextInput } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { Item, Overview } from './data/types.js';
import type { Place, TimelineEngine } from './engine.js';
import { DAY, parseDate } from './time.js';

interface Choice {
  key: string;
  title: string;
  sub: string;
  place: Place;
  item: Item | null;
}

/** Type a date or a name. The timeline is already there as you type; Escape takes you back. */
export function JumpBox({
  engine,
  overview,
  onClose,
}: {
  engine: TimelineEngine;
  overview: Overview;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const [from] = useState<Place>(() => engine.place);
  const choices = useMemo(() => find(text, engine, overview), [text, engine, overview]);
  const chosen = choices[Math.min(at, choices.length - 1)];

  const look = (choice: Choice | undefined) =>
    engine.peek(choice?.place ?? from, choice?.item ?? null);
  const go = (choice: Choice) => {
    engine.peek(from);
    engine.jump(choice.place, choice.item);
    onClose();
  };
  const move = (by: number) => {
    const next = Math.max(0, Math.min(choices.length - 1, at + by));
    setAt(next);
    look(choices[next]);
  };

  const close = () => {
    engine.peek(from);
    onClose();
  };
  return (
    <Modal opened onClose={close} withCloseButton={false} withOverlay={false} padding={0}>
      <TextInput
        data-autofocus
        size="md"
        variant="unstyled"
        className="jump-field"
        value={text}
        aria-label="Go to a date or a name"
        placeholder="2019, 12 jun 2024, 3 years ago, Kyoto"
        spellCheck={false}
        onChange={event => {
          const typed = event.currentTarget.value;
          setText(typed);
          setAt(0);
          look(find(typed, engine, overview)[0]);
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            // Remember where this began, not the places tried on the way.
            if (chosen) go(chosen);
            else close();
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            move(event.key === 'ArrowDown' ? 1 : -1);
          }
        }}
      />
      {choices.map(choice => (
        <button
          key={choice.key}
          type="button"
          tabIndex={-1}
          className={choice === chosen ? 'jump-choice on' : 'jump-choice'}
          onClick={() => go(choice)}
        >
          <span>{choice.title}</span>
          <span className="note">{choice.sub}</span>
        </button>
      ))}
      {text.trim() && choices.length === 0 && (
        <p className="jump-choice note">No date or event by that name.</p>
      )}
    </Modal>
  );
}

function find(text: string, engine: TimelineEngine, o: Overview): Choice[] {
  const out: Choice[] = [];
  const date = parseDate(text, o.now, o.born);
  if (date) {
    out.push({
      key: 'date',
      title: date.label,
      sub: '',
      place: { t: date.t, scale: engine.fit(date.span * 1.08) },
      item: date.span === DAY ? engine.dayAt(date.t) : null,
    });
  }
  const words = text.trim().toLowerCase();
  if (words.length < 2) return out;
  const found: { item: Item; score: number }[] = [];
  for (const item of o.events) {
    const title = item.title.toLowerCase();
    const where = title.indexOf(words);
    const inSub =
      where < 0 && item.level <= 2 && ` ${item.sub?.toLowerCase()}`.includes(` ${words}`);
    if (where < 0 && !inSub) continue;
    found.push({
      item,
      score: item.level * 10 + (where === 0 ? 0 : where > 0 && title[where - 1] === ' ' ? 2 : 15),
    });
  }
  found.sort((a, b) => a.score - b.score || b.item.t - a.item.t);
  for (const { item } of found.slice(0, 8 - out.length)) {
    const length = item.end ? item.end - item.t : 0;
    const span = length > DAY ? length * 2.5 : item.level <= 2 ? 25 * DAY : 1.1 * DAY;
    out.push({
      key: item.id,
      title: item.title,
      sub: new Date(item.t).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
      place: { t: item.t, scale: engine.fit(span) },
      item,
    });
  }
  return out;
}
