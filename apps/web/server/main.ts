import { fileURLToPath } from 'node:url';
import { serve } from '@chronicle.app/server';
import { findStore } from './store.js';

/** The built app with the made-up archive, or the one in CHRONICLE_DB. */

const say = (words: string) => process.stdout.write(`${words}\n`);
const store = await findStore(say);
const { url } = await serve({
  store,
  port: Number(process.env.PORT ?? 5338),
  // Built, this file is beside the pages.
  site: fileURLToPath(new URL('site', import.meta.url)),
});
say(`Chronicle is at ${url}\nArchive: ${store} (read only)`);
