import { skipToken, useQuery } from '@tanstack/react-query';
import { createClient } from '@chronicle.app/client';
import { createArchive } from '@chronicle.app/timeline';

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

/** Everything the timeline asks for. The server doesn't send pictures yet. */
export const archive = createArchive(client);
