import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** The archive in CHRONICLE_DB. Without one there's nothing to show, so it stops and says so. */
export function findStore(): string {
  const given = process.env.CHRONICLE_DB;
  // From where the command was typed, as npm runs it in this folder.
  const path = given && resolve(process.env.INIT_CWD ?? '.', given);
  if (path && existsSync(path)) return path;
  throw new Error(
    `${path ? `No archive at ${path}` : 'No archive given'}. ` +
      'Put its path before the command: `CHRONICLE_DB=/path/to/chronicle.db npm run web`. ' +
      'To make one, run `chronicle import <source> --db /path/to/chronicle.db`.'
  );
}
