import { Fragment, type ReactNode } from 'react';

export type Fact = [label: string, value: ReactNode];

/** Labels down the left, and what each one is. Nothing at all when there are none. */
export const Facts = ({ facts }: { facts: Fact[] }) =>
  facts.length > 0 && (
    <dl className="facts">
      {facts.map(([label, value]) => (
        <Fragment key={label}>
          <dt className="facts-label">{label}</dt>
          <dd className="facts-value">{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
