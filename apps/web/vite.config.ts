import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const core = fileURLToPath(new URL('../../core/', import.meta.url));

/**
 * Every package in `core`, from its source and not its `dist`, so nothing has to be
 * built first and an edit to one shows at once.
 */
function fromSource() {
  type Exports = Record<string, string | { import: string }>;
  return readdirSync(core)
    .filter(name => existsSync(`${core}${name}/package.json`))
    .flatMap(folder => {
      const { name, exports = {} } = JSON.parse(
        readFileSync(`${core}${folder}/package.json`, 'utf8')
      ) as { name: string; exports?: Exports };
      return Object.entries(exports).map(([path, to]) => {
        const built = `${core}${folder}/${(typeof to === 'string' ? to : to.import).slice(2)}`;
        const source = built.replace('/dist/', '/src/').replace(/\.js$/, '.ts');
        return {
          find: new RegExp(`^${name}${path.slice(1).replaceAll('.', '\\.')}$`),
          replacement: existsSync(source) ? source : built,
        };
      });
    });
}

/**
 * Runs the Chronicle server inside the dev server, from source: one command, one
 * address, and an edit to the server or to `core` applies on the next request.
 */
function chronicleServer(): Plugin {
  type Server = typeof import('@chronicle.app/server');
  let running: { from: Server; server: ReturnType<Server['createServer']> } | undefined;
  return {
    name: 'chronicle-server',
    apply: 'serve',
    async configureServer(vite) {
      const { logger } = vite.config;
      const { findStore } = (await vite.ssrLoadModule(
        '/server/store.ts'
      )) as typeof import('./server/store.js');
      const path = await findStore(words => logger.info(`\n  ${words}`));
      const current = async () => {
        const from = (await vite.ssrLoadModule('@chronicle.app/server')) as Server;
        if (running?.from !== from) {
          running?.server.close();
          running = { from, server: from.createServer(path) };
        }
        return running.server;
      };
      const { store } = await current();
      logger.info(`\n  Archive: ${store} (read only)`);
      vite.httpServer?.once('close', () => running?.server.close());
      vite.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        current().then(server => server.handle(req, res), next);
      });
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), chronicleServer()],
  resolve: { alias: fromSource() },
  build: { outDir: 'build/site', copyPublicDir: !isSsrBuild },
  server: { port: 5336, fs: { allow: ['../..'] } },
  ssr: { noExternal: true },
}));
