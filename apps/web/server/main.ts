import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer as listen } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '@chronicle.app/server';
import { findStore } from './store.js';

/** The built app and its archive from one address: what `chronicle serve` would do. */

const PORT = Number(process.env.PORT ?? 5337);
/** Built, this file is beside the pages. */
const DIST = fileURLToPath(new URL('site', import.meta.url));
const say = (words: string) => process.stdout.write(`${words}\n`);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
};

const server = createServer(await findStore(say));
listen((req, res) => {
  if (req.url?.startsWith('/api/')) return server.handle(req, res);
  const file = resolve(join(DIST, new URL(req.url ?? '/', 'http://localhost').pathname));
  const found = file.startsWith(DIST + sep) && existsSync(file) && statSync(file).isFile();
  // Any other address is a page in the app.
  const path = found ? file : join(DIST, 'index.html');
  res.writeHead(200, {
    'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
    'cache-control': found ? 'max-age=31536000, immutable' : 'no-cache',
  });
  res.end(readFileSync(path));
}).listen(PORT, '127.0.0.1', () => {
  say(`Chronicle is on http://localhost:${PORT}\nArchive: ${server.store} (read only)`);
});
