import { useQuery } from '@tanstack/react-query';
import { createClient } from '../client/client.ts';

/** The app's one client, and a hook for each thing it asks. Only the app has these. */
export const client = createClient();

export const useStatus = () => useQuery({ queryKey: ['status'], queryFn: client.status });
export const useCql = (q: string, limit = 100) =>
  useQuery({ queryKey: ['query', q, limit], queryFn: () => client.query(q, { limit }) });
export const useCount = (q: string, by: string) =>
  useQuery({ queryKey: ['count', q, by], queryFn: () => client.count(q, by) });
export const useThing = (id: string) =>
  useQuery({ queryKey: ['thing', id], queryFn: () => client.thing(id) });
