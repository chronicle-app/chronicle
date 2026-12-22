import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error plain JS, shared with the checks
import { readClasses } from './scripts/classes.mjs';

const core = (path: string) => fileURLToPath(new URL(`../../core/${path}`, import.meta.url));

/** `virtual:schema-classes`: every class in the schema, with its parents. */
function schemaClasses(): Plugin {
  const id = 'virtual:schema-classes';
  return {
    name: 'schema-classes',
    resolveId: name => (name === id ? `\0${id}` : null),
    load: name => (name === `\0${id}` ? `export default ${JSON.stringify(readClasses())}` : null),
  };
}

/**
 * Runs the Chronicle server inside the dev server, from source: one command, one
 * address, and an edit to the server or to `core` applies on the next request.
 */
function chronicleServer(): Plugin {
  type Server = typeof import('./server/server.ts');
  let running: { from: Server; server: ReturnType<Server['createServer']> } | undefined;
  return {
    name: 'chronicle-server',
    apply: 'serve',
    async configureServer(vite) {
      const load = () => vite.ssrLoadModule('/server/server.ts') as Promise<Server>;
      const current = async () => {
        const from = await load();
        if (running?.from !== from) {
          running?.server.close();
          running = { from, server: from.createServer(await from.findStore()) };
        }
        return running.server;
      };
      const { store } = await current();
      vite.config.logger.info(`\n  Archive: ${store} (read only)`);
      vite.httpServer?.once('close', () => running?.server.close());
      vite.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        current().then(server => server.handle(req, res), next);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), schemaClasses(), chronicleServer()],
  resolve: {
    alias: [
      { find: '@chronicle.app/persistence/node', replacement: core('persistence/src/node.ts') },
      { find: '@chronicle.app/persistence', replacement: core('persistence/src/index.ts') },
      { find: '@chronicle.app/schema', replacement: core('schema/src/index.ts') },
      { find: '@chronicle.app/cql', replacement: core('cql/src/index.ts') },
      { find: '@chronicle.app/design', replacement: core('design') },
    ],
  },
  server: { port: 5336, fs: { allow: ['../..'] } },
  ssr: { noExternal: true },
});
