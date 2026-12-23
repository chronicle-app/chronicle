import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Flags } from '@oclif/core';
import { EXIT_CODES } from '@chronicle.app/logging';
import { BaseCommand } from '../baseCommand.js';
import { relativePath } from '../output/index.js';

/** The web app's pages: beside `dist` in the package, or where the workspace builds them. */
const SITES = ['../../site', '../../../web/build/site'].map(path =>
  fileURLToPath(new URL(path, import.meta.url))
);

/**
 * `chronicle serve` — the web app and its API on one local address, until
 * it's stopped. It only reads the store, so imports and queries run beside it.
 */
export default class Serve extends BaseCommand<typeof Serve> {
  static override hidden = true;

  static override summary = 'Open your store to a browser, apps and agents on this computer';

  static override description =
    'Serves the web app, and an API under `/api/`, until you press Ctrl+C. Both only read your ' +
    "store, and only this computer can reach them. There's no sign-in, so any program on this " +
    'computer can read your store while it runs.';

  static override examples = ['chronicle serve', 'chronicle serve --no-web --port 8080'];

  static override flags = {
    ...BaseCommand.baseFlags,
    db: Flags.string({
      helpValue: '<path>',
      summary: 'The store to serve. The default is in your Chronicle data folder.',
    }),
    port: Flags.integer({
      default: 5337,
      helpValue: '<n>',
      max: 65_535,
      min: 0,
      summary: 'The port to use, or 0 for any free one',
    }),
    web: Flags.boolean({
      allowNo: true,
      default: true,
      summary: 'Serve the web app as well as the API',
    }),
  };

  async run(): Promise<void> {
    const { flags } = this;
    const { resolveDbPath } = await import('../persistence/store.js');
    const store = resolveDbPath(flags.db);
    if (!existsSync(store)) {
      this.fail(`No store at ${relativePath(store)}`, {
        exitCode: EXIT_CODES.input,
        hint: 'Run `chronicle import <source>` to make one.',
      });
    }
    const site = flags.web ? SITES.find(path => existsSync(path)) : undefined;
    if (flags.web && !site) {
      this.fail("The web app isn't built", {
        hint: 'Run `npm run web:build` to build it, or use `--no-web` for the API alone.',
      });
    }

    const { serve } = await import('@chronicle.app/server');
    const { port } = flags;
    const server = await serve({ store, port, ...(site && { site }) }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== 'EADDRINUSE') this.failFrom(error, "Couldn't serve the store");
        return this.fail(`Port ${port} is in use`, {
          hint: `Use \`--port ${port === 65_535 ? 0 : port + 1}\` for another.`,
        });
      }
    );
    const stopped = new Promise<void>(resolve => {
      for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => resolve());
    });
    this.logger.emit({
      level: 'info',
      kind: 'summary',
      message: `Chronicle is at ${server.url}${flags.web ? '' : '/api/'}`,
      fields: { store: relativePath(store) },
    });
    this.hint('Press Ctrl+C to stop.');
    await stopped;
    await server.close();
  }
}
