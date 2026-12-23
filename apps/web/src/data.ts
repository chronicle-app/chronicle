import { useQuery } from '@tanstack/react-query';
import { createClient } from '@chronicle.app/client';
import type { Action } from '@chronicle.app/client';
import { fromClock } from '@chronicle.app/timeline';
import type { Ground } from '@chronicle.app/ui';
import type { Source } from '@chronicle.app/timeline';

/** The app's one client, and a hook for each thing it asks. Only the app has these. */
export const client = createClient();

export const useStatus = () => useQuery({ queryKey: ['status'], queryFn: client.status });
export const useCql = (q: string, limit = 100) =>
  useQuery({ queryKey: ['query', q, limit], queryFn: () => client.query(q, { limit }) });
export const useCount = (q: string, by: string) =>
  useQuery({ queryKey: ['count', q, by], queryFn: () => client.count(q, by) });
export const useThing = (id: string) =>
  useQuery({ queryKey: ['thing', id], queryFn: () => client.thing(id) });

export const iso = (clock: number) => new Date(fromClock(clock)).toISOString();

/**
 * Everything you did. An archive also knows when a song or a book came out, and
 * that isn't your life, so of what was published it's only what you published.
 */
export const yourLife = (when = '') =>
  `type:Action -type:PublishAction ${when} | type:PublishAction agent:@me ${when}`;

/** The timeline's things, a stretch at a time. */
export const life: Source = {
  async load(from, to) {
    const found: Action[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.query(
        yourLife(`timestamp:>="${iso(from)}" timestamp:<"${iso(to)}"`),
        { limit: 2000, cursor }
      );
      found.push(...page.actions);
      cursor = page.next;
    } while (cursor);
    return found;
  },
};

/** Stand-ins, for the made-up archive only: the server doesn't serve pictures or maps yet. */
export const PICTURES: Record<string, string> = {
  'Fog over the harbour': '/sample/harbour.jpg',
  'Dinner at the long table': '/sample/dinner.jpg',
  'Maya on the ridge': '/sample/ridge.jpg',
  'The new kitchen': '/sample/kitchen.jpg',
};
export const useGround = () =>
  useQuery({
    queryKey: ['ground'],
    queryFn: async (): Promise<Ground> => (await fetch('/sample/streets.json')).json(),
    staleTime: Number.POSITIVE_INFINITY,
  }).data;
