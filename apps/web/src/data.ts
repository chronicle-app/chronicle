import { skipToken, useQuery } from '@tanstack/react-query';
import { createClient } from '@chronicle.app/client';
import { createArchive } from '@chronicle.app/timeline';
import type { Ground } from '@chronicle.app/ui';

/** The app's one client, and a hook for each thing it asks. Only the app has these. */
export const client = createClient();

export const useStatus = () => useQuery({ queryKey: ['status'], queryFn: client.status });
export const useCql = (q: string, limit = 100) =>
  useQuery({ queryKey: ['query', q, limit], queryFn: () => client.query(q, { limit }) });
export const useCount = (q: string, by: string) =>
  useQuery({ queryKey: ['count', q, by], queryFn: () => client.count(q, by) });
const thing = (id: string) => ({ queryKey: ['thing', id], queryFn: () => client.thing(id) });
export const useThing = (id: string) => useQuery(thing(id));
/** What was asked for before stays until the next comes, so going along nothing flickers. */
export const useThingIf = (id?: string) =>
  useQuery({
    ...(id === undefined ? { queryKey: ['thing'], queryFn: skipToken } : thing(id)),
    placeholderData: before => before,
  });

/**
 * Everything you did. An archive also knows when a song or a book came out, and
 * that isn't your life, so of what was published it's only what you published.
 */
export const YOUR_LIFE = 'type:Action -type:PublishAction | type:PublishAction agent:@me';

/** Stand-ins, for the made-up archive only: the server doesn't serve pictures or maps yet. */
export const PICTURES: Record<string, string> = {
  'Fog over the harbour': '/sample/harbour.jpg',
  'Dinner at the long table': '/sample/dinner.jpg',
  'Maya on the ridge': '/sample/ridge.jpg',
  'The new kitchen': '/sample/kitchen.jpg',
};
/** Everything the timeline asks for. */
export const archive = createArchive(client, {
  picture: ({ type, roles }) =>
    type === 'PhotographAction'
      ? PICTURES[String(roles.find(r => r.role === 'result')?.entity.values.caption)]
      : undefined,
});
export const useGround = () =>
  useQuery({
    queryKey: ['ground'],
    queryFn: async (): Promise<Ground> => (await fetch('/sample/streets.json')).json(),
    staleTime: Number.POSITIVE_INFINITY,
  }).data;
