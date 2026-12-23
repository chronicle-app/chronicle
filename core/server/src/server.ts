import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename } from 'node:path';
import { createApi, NotFound } from './api.js';

/**
 * Only this machine may ask, and only a page from this same address. Any name under
 * `localhost` is this machine too, as when a local proxy gives each app its own.
 */
const LOCAL = /^(([\da-z-]+\.)*localhost|127\.0\.0\.1)(:\d+)?$/;
const allowed = ({ headers: { host = '', origin } }: IncomingMessage) =>
  LOCAL.test(host) && (!origin || origin === `http://${host}`);

/** Answers `/api/` for one archive. Whoever listens hands it each request. */
export function createServer(store: string) {
  const api = createApi(store);

  function answer(url: URL): unknown {
    const get = (name: string) => url.searchParams.get(name) ?? undefined;
    const path = url.pathname.replace(/^\/api\//, '');
    if (path === 'status') return { store: basename(store), ...api.status() };
    if (path === 'query') {
      const q = get('q');
      const by = get('by');
      if (!q) throw new Error('Pass a CQL query as `q`.');
      return by
        ? api.count(q, by)
        : api.query(q, { limit: Number(get('limit')) || undefined, cursor: get('cursor') });
    }
    const thing = /^things\/([^/]+)$/.exec(path);
    if (thing) return api.thing(decodeURIComponent(thing[1]));
    throw new NotFound('There is only /api/status, /api/query and /api/things/<id>.');
  }

  return {
    store,
    close: api.close,
    handle(req: IncomingMessage, res: ServerResponse) {
      const began = performance.now();
      const send = (status: number, body: unknown) => {
        res.writeHead(status, {
          'content-type': 'application/json',
          'cache-control': 'no-store',
          'server-timing': `all;dur=${(performance.now() - began).toFixed(1)}`,
        });
        res.end(JSON.stringify(body));
      };
      if (!allowed(req)) return send(403, { error: 'Only this machine can read this archive.' });
      if (req.method !== 'GET') return send(405, { error: 'This only reads. Use GET.' });
      try {
        send(200, answer(new URL(req.url ?? '/', 'http://localhost')));
      } catch (error) {
        send(error instanceof NotFound ? 404 : 400, { error: (error as Error).message });
      }
    },
  };
}
