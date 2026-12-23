import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as listen } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createClient } from '@chronicle.app/client';
import { processEventBatch } from '@chronicle.app/persistence';
import { openDatabase } from '@chronicle.app/persistence/node';
import { createServer } from '@chronicle.app/server';
import { createArchive } from '../dist/data/archive.js';
import { zoneOf } from '../dist/data/zone.js';
import { Nest } from '../dist/nest.js';
import { Store } from '../dist/store.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const HEIGHT = 810;

const person = (name, more) => ({ '@type': 'Person', '@key': ['@type', 'name'], name, ...more });
const me = person('Sam Rivers', { sameAs: ['@me'] });
let made = 0;
const thing = (type, name, more) => ({
  '@type': type,
  '@key': ['@type', 'source', 'sourceId'],
  source: 'test',
  sourceId: name ?? `${made++}`,
  ...(name && { name }),
  ...more,
});
/** Puts records in a new store, as an import does. */
async function store(path, records) {
  const { db, close } = openDatabase({ path });
  await processEventBatch(db, records, {
    onOutcome(o) {
      if (!o.ok) throw o.error;
    },
  });
  close();
}

const daysAgo = n => Date.now() - n * DAY;
const dateOf = n => new Date(daysAgo(n)).toISOString().slice(0, 10);
const act = (type, t, more) =>
  thing(type, undefined, { timestamp: new Date(t).toISOString(), agent: me, ...more });
const lasted = (category, name, from, to) =>
  thing('ExperienceAction', undefined, {
    agent: me,
    startTime: dateOf(from),
    ...(to !== undefined && { endTime: dateOf(to) }),
    ...(category === 'residence' && { location: thing('Venue', name) }),
    result:
      category === 'relationship'
        ? thing('Relationship', name)
        : thing('Session', name, { category: [category] }),
  });
const job = (type, name, ago) =>
  thing(type, undefined, {
    agent: me,
    timestamp: dateOf(ago),
    object: thing('Organization', name),
    result: thing('Tenure', name, { role: 'Developer' }),
  });
/** Songs, messages and a page, through a day that's over. */
const day = ago => {
  const morning = Date.parse(dateOf(ago)) + 14 * HOUR;
  return [
    ...[0, 4, 8].map(min =>
      act('ListenAction', morning + min * 60_000, { object: thing('MusicRecording', 'Slow Tide') })
    ),
    ...[60, 62, 65].map(min =>
      act('MessageAction', morning + min * 60_000, {
        result: thing('Message', undefined, { body: 'Hello', recipient: [person('Tom Okafor')] }),
      })
    ),
    act('ViewAction', morning + 3 * HOUR, { object: thing('Article', 'How tides work') }),
  ];
};
/** Four years with two homes and jobs, a partner and a trip, and every day of the last month. */
const records = [
  lasted('residence', 'Quay Street', 1460, 700),
  lasted('residence', 'Harbour Terrace', 700),
  job('JoinAction', 'Port Authority', 1400),
  job('LeaveAction', 'Port Authority', 800),
  job('JoinAction', 'Tide Studio', 790),
  lasted('relationship', 'Maya Chen', 900),
  lasted('trip', 'Kyoto', 400, 387),
  lasted('milestone', 'Got engaged', 200),
  ...Array.from({ length: 14 }, (_, i) => day(400 - i)).flat(),
  ...Array.from({ length: 30 }, (_, i) => day(i + 1)).flat(),
];

// A small archive, from a server, as the app has it.
const directory = mkdtempSync(join(tmpdir(), 'chronicle-timeline-'));
let server;
let http;
let archive;
let overview;
before(async () => {
  const path = join(directory, 'test.db');
  await store(path, records);
  server = createServer(path);
  http = listen(server.handle);
  await new Promise(resolve => {
    http.listen(0, '127.0.0.1', resolve);
  });
  archive = createArchive(createClient(`http://127.0.0.1:${http.address().port}`));
  overview = await archive.overview();
});
after(() => {
  http?.close();
  server?.close();
  rmSync(directory, { recursive: true, force: true });
});

const until = async (done, what) => {
  for (let i = 0; i < 200; i++) {
    if (done()) return;
    await new Promise(resolve => {
      setTimeout(resolve, 10);
    });
  }
  assert.fail(`Never happened: ${what}`);
};

test('a whole life comes with its homes, work, people, trips and what mattered', () => {
  const titles = kind => overview.chapters.filter(c => c.kind === kind).map(c => c.title);
  assert.deepEqual(titles('home'), ['Quay Street', 'Harbour Terrace']);
  assert.deepEqual(titles('work'), ['Port Authority', 'Tide Studio']);
  assert.deepEqual(titles('relationship'), ['Maya Chen']);
  const event = title => overview.events.find(e => e.title === title);
  assert.ok(event('Kyoto').end - event('Kyoto').t > 12 * DAY);
  assert.equal(event('Got engaged').level, 1);
  assert.equal(overview.years.at(-1).title, String(new Date(overview.now).getUTCFullYear()));
});

test("a day has everything it's counted as having, in order, and gathered once", async () => {
  const day = Math.floor(overview.now / DAY) - 3;
  const { items, moments } = await archive.records(day);
  const row = (day - overview.firstDay) * 12;
  const counted = overview.dayCounts.subarray(row, row + 10).reduce((a, b) => a + b, 0);
  assert.equal(items.length, counted);
  assert.ok(items.every((item, i) => i === 0 || item.t >= items[i - 1].t));
  const gathered = moments.flatMap(m => [
    ...(m.between ? [] : [m.id]),
    ...m.runs.flatMap(r => r.records),
  ]);
  assert.deepEqual(gathered.sort(), items.map(i => i.id).sort());
});

test('there is always something on the screen, however far in', async () => {
  const store = new Store(overview, archive, () => {});
  const nest = new Nest(store);
  const t = overview.events.find(e => e.title === 'Kyoto').t + 3 * DAY;
  for (const span of [4000 * DAY, 372 * DAY, 32 * DAY, 25 * HOUR, 75 * 60_000]) {
    const lay = () => {
      store.startWishing();
      nest.lay(t, span / HEIGHT, 150, HEIGHT);
      store.fetch();
      return nest.stops().filter(b => b.y > -b.height && b.y < HEIGHT + b.height).length;
    };
    assert.ok(lay() > 0, `${span / DAY} days, at once`);
    await until(() => lay() > 1, `${span / DAY} days, once it's here`);
  }
  store.close();
});

test('now is just past the last record, however long ago that was', async () => {
  const later = { ...overview, now: overview.now + 40 * DAY };
  const store = new Store(later, archive, () => {});
  const nest = new Nest(store);
  for (const span of [32 * DAY, 25 * HOUR, 75 * 60_000]) {
    const seen = () => {
      store.startWishing();
      nest.lay(later.now, span / HEIGHT, 150, HEIGHT);
      store.fetch();
      return nest.stops().filter(b => b.y > 0 && b.y < HEIGHT).length;
    };
    await until(() => seen() > 1, `${span / DAY} days`);
  }
  store.close();
});

test('asks for a few days at a time, only the ones still wanted, and again after a failure', async () => {
  const days = Array.from({ length: 30 }, (_, i) => i);
  const asked = [];
  const waiting = new Map();
  let changes = 0;
  const store = new Store(
    { ...overview, firstDay: 0, days: 30, dayCounts: new Uint32Array(30 * 12).fill(1), events: [] },
    {
      records(day) {
        asked.push(day);
        return new Promise((resolve, reject) => {
          waiting.set(day, { resolve, reject });
        });
      },
    },
    () => changes++
  );
  const answer = { items: [], moments: [], visits: [] };
  const wish = wanted => {
    store.startWishing();
    for (const day of wanted) store.day(day);
    store.fetch();
  };
  wish(days);
  assert.deepEqual(asked, days.slice(0, 8));
  // You've moved on: what was wished for before is forgotten.
  wish([20, 21]);
  waiting.get(0).resolve(answer);
  waiting.get(1).reject(new Error('no'));
  await until(() => asked.length === 10, 'the next two');
  assert.deepEqual(asked.slice(8), [20, 21]);
  assert.ok(store.day(0));
  waiting.get(2).resolve(answer);
  await until(() => store.days.has(2), 'room for one more');
  const before = changes;
  wish([1]);
  assert.equal(asked.length, 10);
  await until(() => changes > before, 'another go');
  wish([1]);
  assert.equal(asked.at(-1), 1);
  store.close();
});

test('a day is 24 hours of clock time, whatever the clocks did', () => {
  // New York's clocks went forward on 8 March 2026 and back on 1 November.
  const zone = zoneOf('America/New_York');
  for (const [day, hours] of [
    ['2026-03-08', 23],
    ['2026-11-01', 25],
    ['2026-06-10', 24],
  ]) {
    const start = Date.parse(day);
    assert.equal(zone.instant(start + DAY) - zone.instant(start), hours * HOUR, day);
    assert.equal(zone.clock(zone.instant(start)), start, day);
  }
});
