import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { InputNotFound } from '@chronicle.app/etl';

export interface ICloudReadOptions {
  /**
   * Other files to download if this one hasn't been, such as the files a run
   * reads next, so they download alongside it rather than one at a time.
   */
  alsoDownload?: string[];
  /** How long to wait for iCloud Drive to download the file. Default 2 minutes. */
  timeoutMs?: number;
  platform?: string;
  read?: (path: string) => Promise<Buffer>;
  run?: (command: string, args: string[]) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Whether a read failed because the file is in iCloud Drive but not on this
 * Mac. macOS keeps a placeholder for a file iCloud Drive optimized away, and a
 * command-line process reading one gets EDEADLK ("Resource deadlock avoided")
 * rather than the download a Finder open starts. Node doesn't name the errno
 * on macOS, so it reports `Unknown system error -11`.
 */
export function isNotDownloaded(error: unknown): boolean {
  const e = error as NodeJS.ErrnoException | undefined;
  return e?.code === 'EDEADLK' || e?.errno === -11;
}

/**
 * Ask iCloud Drive to download files to this Mac. Returns once it has asked,
 * before the files arrive. Does nothing off macOS.
 */
export async function downloadICloudFiles(
  paths: string[],
  options: Pick<ICloudReadOptions, 'platform' | 'run'> = {}
): Promise<void> {
  if (paths.length === 0 || (options.platform ?? process.platform) !== 'darwin') return;
  const run = options.run ?? runFile;
  await run('/usr/bin/brctl', ['download', ...paths]);
}

/**
 * Read a file in iCloud Drive, downloading it first when it isn't on this
 * Mac yet.
 */
export async function readICloudFile(
  path: string,
  options: ICloudReadOptions = {}
): Promise<Buffer> {
  const read = options.read ?? (p => readFile(p));
  const sleep = options.sleep ?? (ms => wait(ms));
  try {
    return await read(path);
  } catch (error) {
    if (!isNotDownloaded(error) || (options.platform ?? process.platform) !== 'darwin') {
      throw error;
    }
  }

  await downloadICloudFiles([path, ...(options.alsoDownload ?? [])], options);
  const timeoutMs = options.timeoutMs ?? 120_000;
  let waited = 0;
  let delay = 100;
  let lastError: unknown;
  while (waited < timeoutMs) {
    await sleep(delay);
    waited += delay;
    delay = Math.min(delay * 2, 2000);
    try {
      return await read(path);
    } catch (error) {
      if (!isNotDownloaded(error)) throw error;
      lastError = error;
    }
  }
  throw new InputNotFound("iCloud Drive didn't download the file", {
    path,
    cause: lastError,
    hint: 'Check that this Mac is online and signed in to iCloud, then run the command again.',
  });
}

function runFile(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(command, args, error => (error ? reject(error) : resolve()));
  });
}
