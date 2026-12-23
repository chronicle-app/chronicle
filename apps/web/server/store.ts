import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeSample } from '@chronicle.app/server/sample';

const SAMPLE = '.data/sample.db';

/** The archive in CHRONICLE_DB, or a made-up one, which is made the first time. */
export async function findStore(say: (words: string) => void): Promise<string> {
  const given = process.env.CHRONICLE_DB;
  if (given) {
    const path = resolve(process.env.INIT_CWD ?? '.', given);
    if (!existsSync(path)) throw new Error(`Can't find an archive at ${path}.`);
    return path;
  }
  if (!existsSync(SAMPLE)) {
    say('Making a sample archive, this once…');
    await makeSample(SAMPLE);
  }
  return SAMPLE;
}
