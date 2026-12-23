import type { Groups, Page, Status, Thing } from './types.js';

/**
 * Everything the app can ask a server. The address is given when the app starts,
 * never when it's built.
 */
export function createClient(base = '') {
  const ask = async <T>(path: string, params: Record<string, string | undefined> = {}) => {
    const given = Object.entries(params).filter((p): p is [string, string] => p[1] !== undefined);
    const response = await fetch(`${base}/api/${path}?${new URLSearchParams(given)}`);
    const body = await response.json().catch(() => {
      throw new Error("Can't reach the Chronicle server.");
    });
    if (!response.ok) throw new Error(body.error);
    return body as T;
  };
  return {
    status: () => ask<Status>('status'),
    query: (q: string, { limit = 100, cursor }: { limit?: number; cursor?: string } = {}) =>
      ask<Page>('query', { q, limit: String(limit), cursor }),
    count: async (q: string, by: string) =>
      (await ask<{ groups: Groups }>('query', { q, by })).groups,
    thing: (id: string) => ask<Thing>(`things/${encodeURIComponent(id)}`),
  };
}
export type Client = ReturnType<typeof createClient>;
