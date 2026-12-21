/* eslint-disable unicorn/consistent-function-scoping -- helpers close over each seed's rng */
import { describe, expect, it } from 'vitest';
import { processEventBatch } from '../process.js';
import { serializeSnapshot } from '../serialize/snapshot.js';
import { generateClaimCID } from '../cid/assertionCid.js';
import { mulberry32, shuffle } from '../testing/rng.js';
import { makeTestDb } from '../testing/testDb.js';
import { rebuildDerived } from './fold.js';
import type { FoldTrace } from './trace.js';

const node = (type: string, sourceId: string, rest: object = {}) => ({
  '@type': type,
  '@key': ['@type', 'source', 'sourceId'],
  source: 'test',
  sourceId,
  ...rest,
});

/** Something done in an app at a minute, with what was known of the project then. */
const use = (id: number, minute: number, app: object, project: object) => {
  const at = new Date(Date.UTC(2024, 0, 1, 0, minute)).toISOString();
  return node('ExecuteAction', `a${id}`, {
    startTime: at,
    '@assertedAt': at,
    object: node('SoftwareApplication', 'app', app),
    result: node('DeviceSession', `s${id}`, { isPartOf: [node('Project', 'p', project)] }),
  });
};

/** Import events in batches, as `chronicle import` does; the chain paths each fold took. */
async function importBatches(events: unknown[], batchSize: number) {
  const store = makeTestDb();
  const paths: string[] = [];
  const onTrace = (event: FoldTrace) => {
    if (event.phase === 'chain') paths.push(event.path);
  };
  await processEventBatch(store.db, events, { batchSize, onTrace });
  return { ...store, paths };
}

describe('folding in batches', () => {
  it('lands on what a full rebuild does, in any order and batch size', async () => {
    const taken = new Set<string>();
    // The last three split a run at the placement that opens it.
    const seeds = [...Array.from({ length: 150 }, (_, i) => i + 1), 10_095, 20_529, 40_197];
    for (const seed of seeds) {
      const rng = mulberry32(seed);
      const pick = (n: number) => Math.floor(rng() * n);
      // From steady histories to ones that change at every turn.
      const steady = rng();
      const change = (values: number) => (rng() < steady ? 0 : pick(values));
      const minutes = 4 + pick(40);
      const events: any[] = Array.from({ length: 30 }, (_, i) =>
        use(
          i,
          pick(minutes),
          { name: `App ${change(3)}` },
          {
            name: 'Project',
            ...(rng() < 0.7 && { '@asserts': ['isPartOf'] }),
            ...(change(2) === 0 && { isPartOf: [node('Project', `parent${change(3)}`)] }),
          }
        )
      );
      for (const event of events.slice(0, seed % 3 === 0 ? 5 : 0)) {
        events.push({
          '@kind': 'confirm',
          source: 'test',
          claim: generateClaimCID(event),
          '@assertedAt': new Date(Date.UTC(2024, 0, 1, 0, pick(60))).toISOString(),
        });
      }
      // Newest first, as sources are read, or in no order at all.
      const time = (e: any) => Date.parse(e['@assertedAt']);
      const ordered =
        seed % 2 ? events.sort((a, b) => time(b) - time(a)) : shuffle<unknown>(events, rng);

      const { db, paths, close } = await importBatches(ordered, 1 + pick(8));
      try {
        const got = serializeSnapshot(db);
        rebuildDerived(db, { fastPath: false });
        expect(got, `seed ${seed}`).toBe(serializeSnapshot(db));
        for (const path of paths) taken.add(path);
      } finally {
        close();
      }
    }
    expect([...taken].sort()).toEqual(['fast', 'full', 'local']);
  }, 60_000);

  // A source is read newest first. When each batch re-read all the rows the
  // batches before it left, a large import slowed to a stop.
  it('never re-reads a whole chain for an import read newest first', async () => {
    const count = 2500; // More than a page of a chain's rows, for the rebuild.
    const events = Array.from({ length: count }, (_, i) =>
      use(
        i,
        // Two at each minute, so batches also meet inside one.
        Math.floor((count - i) / 2),
        { name: 'App' },
        { name: 'Project', '@asserts': ['isPartOf'], isPartOf: [node('Project', 'parent')] }
      )
    );
    const { db, paths, close } = await importBatches(events, 199);
    try {
      // Every chain is new in its first batch; the shared ones never again.
      const chains = 3 + count; // Two names, a parent, and each session's project.
      expect(paths.filter(path => path === 'full')).toHaveLength(chains);
      const got = serializeSnapshot(db);
      rebuildDerived(db, { fastPath: false });
      expect(got === serializeSnapshot(db)).toBe(true);
    } finally {
      close();
    }
  }, 60_000);
});
