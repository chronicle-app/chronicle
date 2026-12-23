import { createContext, useContext, type ReactNode } from 'react';

/**
 * How a component links to a thing. The app says how, once, so the components
 * know nothing of its addresses. With no app around them they aren't links.
 */
export interface LinkProps {
  id: string;
  className: string;
  children: ReactNode;
  'data-on'?: boolean;
  'data-size'?: string;
}
export const LinkContext = createContext<((props: LinkProps) => ReactNode) | null>(null);

export function Open({ id, ...rest }: LinkProps) {
  const Link = useContext(LinkContext);
  return Link && id ? <Link id={id} {...rest} /> : <span {...rest} />;
}
