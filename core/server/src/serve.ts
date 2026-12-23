import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer as listen, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, sep } from 'node:path';
import { createServer } from './server.js';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

/** Answers with a file of the built web app, or its one page for any other address. */
function sendPage(site: string, { url = '/' }: IncomingMessage, res: ServerResponse): void {
  // `join` settles any `..`, so what's outside the folder no longer starts with it.
  const file = join(site, url.split(/[#?]/)[0]);
  const found = file.startsWith(site + sep) && existsSync(file) && statSync(file).isFile();
  if (!found && extname(file)) {
    res.writeHead(404).end();
    return;
  }
  const path = found ? file : join(site, 'index.html');
  // The build names what's in `assets` after its contents, so those never change.
  const kept = found && file.startsWith(join(site, 'assets') + sep);
  res.writeHead(200, {
    'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
    'cache-control': kept ? 'max-age=31536000, immutable' : 'no-cache',
  });
  res.end(readFileSync(path));
}

export interface ServeOptions {
  /** The archive's file. */
  store: string;
  /** 0 is any free one. */
  port: number;
  /** The built web app's folder. Without it there's only the API. */
  site?: string;
}

/** One archive on one address, for this machine only: the API under `/api/`, and the web app. */
export async function serve({ store, port, site }: ServeOptions) {
  const server = createServer(store);
  const http = listen((req, res) => {
    if (site === undefined || req.url?.startsWith('/api/')) server.handle(req, res);
    else sendPage(join(site), req, res);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      http.once('error', reject).listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    server.close();
    throw error;
  }
  return {
    url: `http://localhost:${(http.address() as AddressInfo).port}`,
    async close(): Promise<void> {
      await new Promise(resolve => {
        http.close(resolve);
        http.closeAllConnections();
      });
      server.close();
    },
  };
}
