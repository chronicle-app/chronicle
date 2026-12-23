// Runs on prepack: builds the web app and copies its pages in, for `chronicle serve`.
// The made-up archive's photos and map stay behind.
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { basename } from 'node:path';

const web = '../web';
// `npm pack --json` prints on stdout, so the build's own words go to stderr.
const { status, error } = spawnSync('npm', ['run', 'build'], {
  cwd: web,
  stdio: ['ignore', 2, 2],
});
if (error) throw error;
if (status !== 0) throw new Error("Couldn't build the web app.");
rmSync('site', { recursive: true, force: true });
cpSync(`${web}/build/site`, 'site', {
  recursive: true,
  filter: path => basename(path) !== 'sample',
});
