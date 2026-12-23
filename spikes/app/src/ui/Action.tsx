import type { Action, Entity } from '../client/types.ts';
import { lineOf, mainOf, plain } from '../schema/words.ts';
import { EntityChip, Properties } from './Entity.tsx';
import { Facts, type Fact } from './Facts.tsx';
import { TypeIcon, TypeName } from './Icon.tsx';
import { Open } from './Open.tsx';
import { dateOf, When } from './When.tsx';

/** An action in a list. */
export const ActionRow = ({ action, on }: { action: Action; on?: boolean }) => (
  <Open id={action.id} className="action" data-on={on || undefined}>
    <span className="action-time">
      <When at={action} />
    </span>
    <TypeIcon type={action.type} />
    <span className="action-words">{lineOf(action)}</span>
    <span className="source">{action.source}</span>
  </Open>
);

/** Everything about an action: what, when, and who and what was in it. */
export function ActionDetails({ action }: { action: Action }) {
  const roles = new Map<string, Entity[]>();
  for (const { role, entity } of action.roles)
    roles.set(role, [...(roles.get(role) ?? []), entity]);
  const facts: Fact[] = [
    ...[...roles].map(([role, entities]): Fact => [
      plain(role),
      entities.map(entity => <EntityChip key={entity.id} entity={entity} />),
    ]),
    ['source', action.source],
  ];
  const main = mainOf(action);
  return (
    <article className="stack">
      <header className="action-head">
        <TypeName type={action.type} />
        <h2 className="heading">{lineOf(action)}</h2>
        <When at={action} full />
      </header>
      <Facts facts={facts} />
      {main && <Properties entity={main} />}
    </article>
  );
}

/** Actions under the day each was on, in the order they're given. */
export function Days({ actions }: { actions: Action[] }) {
  const days = new Map<string, Action[]>();
  for (const action of actions) {
    const date = dateOf(action);
    days.set(date, [...(days.get(date) ?? []), action]);
  }
  return (
    <div className="stack">
      {[...days].map(([date, list]) => (
        <section key={date}>
          <h3 className="day-date">{date}</h3>
          <div className="day-rows">
            {list.map(action => (
              <ActionRow key={action.id} action={action} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
