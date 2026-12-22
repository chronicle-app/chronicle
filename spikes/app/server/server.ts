import { existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, resolve } from 'node:path';
import { createApi, NotFound } from './api.ts';
import { makeSample } from './sample.ts';

const SAMPLE = '.data/sample.db';

/** The archive in CHRONICLE_DB, or a made-up one, which is made the first time. */
export async function findStore(): Promise<string> {
  const given = process.env.CHRONICLE_DB;
  if (given) {
    const path = resolve(process.env.INIT_CWD ?? '.', given);
    if (!existsSync(path)) throw new Error(`Can't find an archive at ${path}.`);
    return path;
  }
  if (!existsSync(SAMPLE)) await makeSample(SAMPLE);
  return SAMPLE;
}

/** Only this machine may ask, and only a page from this same address. */
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
const allowed = ({ headers: { host = '', origin } }: IncomingMessage) =>
  LOCAL.test(host) && (!origin || origin === `http://${host}`);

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
    throw new NotFound('There is only status, query and things/<id>.');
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
