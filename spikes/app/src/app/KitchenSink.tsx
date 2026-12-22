import { Alert, Button, Kbd, Skeleton, TextInput } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import type { Entity } from '../client/types.ts';
import { CLASSES, isAction } from '../schema/classes.ts';
import { iconClass } from '../schema/icons.ts';
import {
  ActionDetails,
  ActionRow,
  Days,
  EntityCard,
  EntityChip,
  EntityHead,
  Relations,
  TypeName,
  Values,
  When,
} from '../ui/index.ts';
import { Asked } from './Asked.tsx';
import { useCount, useCql, useThing } from './data.ts';

/** Every part of the theme and every component, with whatever the archive has in it. */

const COLOURS = [
  'ground',
  'surface',
  'surface-lit',
  'rule',
  'bar',
  'ink-faint',
  'ink-soft',
  'ink',
  'accent-soft',
  'accent',
];
const SIZES = ['s', 'm', 'l', 'xl'];

export function KitchenSink() {
  return (
    <div className="page">
      <h1 className="entity-title">Kitchen sink</h1>

      <Section
        title="Colours"
        note="Named for what they're for. Change the theme at the top right."
      >
        <div className="tiles">
          {COLOURS.map(token => (
            <div key={token}>
              <div className="swatch" data-token={token} />
              <span className="code">--{token}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Text">
        {SIZES.map(size => (
          <div key={size} className="sample" data-text={size}>
            Fog over the harbour <span className="code">--text-{size}</span>
          </div>
        ))}
      </Section>

      <Section title="Controls" note="Mantine, in Chronicle's colours.">
        <div className="cluster">
          <Button>Default</Button>
          <Button variant="filled">Filled</Button>
          <Button variant="light">Light</Button>
          <Button variant="subtle">Subtle</Button>
          <Button disabled>Disabled</Button>
          <Kbd>K</Kbd>
        </div>
        <TextInput label="A field" placeholder="Type here" />
        <Alert title="Something to know">What happened, and what to do about it.</Alert>
        <Skeleton height="var(--space-l)" />
      </Section>

      <Newest />
      <Entities />
      <AskAnything />
      <Icons />
    </div>
  );
}

function Section({
  title,
  note,
  q,
  children,
}: {
  title: string;
  note?: string;
  q?: string;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <div>
        <h2 className="heading">{title}</h2>
        {note && <p className="note">{note}</p>}
        {q && <code className="code">{q}</code>}
      </div>
      {children}
    </section>
  );
}

/** The newest actions, each way there is to show one. */
function Newest() {
  const q = 'type:Action';
  return (
    <Section title="Actions" q={q}>
      <Asked query={useCql(q, 12)}>
        {({ actions }) =>
          actions.length > 0 && (
            <>
              <h3 className="subheading">When</h3>
              <div className="cluster">
                <When at={actions[0]} />
                <When at={actions[0]} full />
              </div>
              <h3 className="subheading">Row</h3>
              <div>
                {actions.slice(0, 3).map((action, i) => (
                  <ActionRow key={action.id} action={action} on={i === 1} />
                ))}
              </div>
              <h3 className="subheading">Details</h3>
              <ActionDetails action={actions[0]} />
              <h3 className="subheading">Days</h3>
              <Days actions={actions} />
            </>
          )
        }
      </Asked>
    </Section>
  );
}

/** One of each type the archive has most of, as chips and cards, and one in full. */
function Entities() {
  const q = 'type:Entity';
  return (
    <Section title="Entities" q={q}>
      <Asked query={useCql(q, 400)}>
        {({ entities }) => {
          const each = [...new Map(entities.map(e => [e.type, e])).values()].slice(0, 12);
          const full = each.find(e => e.type === 'MusicRecording') ?? each[0];
          return (
            <>
              <h3 className="subheading">Chip</h3>
              <div className="cluster">
                {each.map(e => (
                  <EntityChip key={e.id} entity={e} />
                ))}
              </div>
              <h3 className="subheading">Card</h3>
              <div className="tiles">
                {each.map(e => (
                  <EntityCard key={e.id} entity={e} />
                ))}
              </div>
              {full && <InFull entity={full} />}
            </>
          );
        }}
      </Asked>
    </Section>
  );
}

const InFull = ({ entity }: { entity: Entity }) => (
  <Asked query={useThing(entity.id)}>
    {thing =>
      thing.kind === 'entity' && (
        <>
          <h3 className="subheading">Heading, values and relationships</h3>
          <EntityHead entity={thing.entity} />
          <Values entity={thing.entity} />
          <Relations relations={thing.relations} />
        </>
      )
    }
  </Asked>
);

function AskAnything() {
  const [text, setText] = useState('type:Person');
  const [q, setQ] = useState(text);
  return (
    <Section title="Ask the archive" note="Any CQL query, shown with the same components.">
      <form
        onSubmit={e => {
          e.preventDefault();
          if (text.trim()) setQ(text.trim());
        }}
      >
        <TextInput
          aria-label="CQL query"
          value={text}
          onChange={e => setText(e.currentTarget.value)}
          description="Press Enter to run it"
        />
      </form>
      <Asked query={useCql(q, 24)}>
        {({ target, actions, entities }) =>
          target === 'actions' ? (
            <Days actions={actions} />
          ) : (
            <div className="tiles">
              {entities.map(e => (
                <EntityCard key={e.id} entity={e} />
              ))}
            </div>
          )
        }
      </Asked>
    </Section>
  );
}

/** Every class in the schema, under how many the archive has. */
function Icons() {
  const counts = useCount('type:Action', 'type');
  const classes = Object.keys(CLASSES).sort();
  const had = new Map(counts.data);
  const list = (types: string[]) => (
    <div className="tiles">
      {types.map(type => (
        <div key={type}>
          <TypeName type={type} />{' '}
          <span className="code">
            {had.get(type)?.toLocaleString() ??
              (iconClass(type) === type ? '' : `as ${iconClass(type)}`)}
          </span>
        </div>
      ))}
    </div>
  );
  return (
    <Section
      title="Icons"
      note="One for every class in the schema. A class without its own takes its parent's. Actions in this archive have a count."
    >
      <h3 className="subheading">Actions</h3>
      {list(classes.filter(isAction))}
      <h3 className="subheading">Everything else</h3>
      {list(classes.filter(c => !isAction(c)))}
    </Section>
  );
}
