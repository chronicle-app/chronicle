import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { processEventBatch } from '@chronicle.app/persistence';
import { openDatabase } from '@chronicle.app/persistence/node';

/**
 * A small made-up life, so the app has something to show with no setup: twelve
 * years, thin at first, and every day of the last two months. It goes through the
 * store's own import, in the shapes the plugins make.
 */

type Node = Record<string, unknown>;
const DAY = 86_400_000;
const HOUR = DAY / 24;

/** The same life every time, from a seed. */
let seed = 20_241;
const random = () => {
  seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return seed / 4_294_967_296;
};
const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
const chance = (of: number) => random() < of;

const PEOPLE = ['Maya Chen', 'Tom Okafor', 'Priya Nair', 'Jonas Weber', 'Ana Souza', 'Mum'];
const PLACES = [
  ['Harbour Coffee', 'cafe', 46.9462, 7.4551],
  ['The Lighthouse', 'restaurant', 46.9424, 7.4489],
  ['Riverside Park', 'park', 46.9522, 7.4602],
  ['Tide Studio', 'office', 46.9524, 7.4336],
  ['Central Library', 'library', 46.9478, 7.4492],
  ['Northside Climbing', 'gym', 46.9583, 7.4508],
] as const;
const SONGS = [
  ['Slow Tide', 'The Lanterns', 'Night Ferry', 'PT4M12S', 'folk', '2019-03-08'],
  ['Paper Boats', 'The Lanterns', 'Night Ferry', 'PT3M5S', 'folk', '2019-03-08'],
  ['Copper Wire', 'Ines Vale', 'Conductors', 'PT5M48S', 'electronic', '2022-10-14'],
  ['Long Division', 'Ines Vale', 'Conductors', 'PT7M21S', 'electronic', '2022-10-14'],
  ['Winter Light', 'Field Notes', 'Field Notes', 'PT2M54S', 'ambient', '2016-01-22'],
] as const;
const BOOKS = [
  [
    'The Salt Road',
    'Elena Marsh',
    412,
    '2018-05-03',
    ['fiction', 'historical'],
    'Two sisters carry salt over the mountains in the last winter before the railway comes, and each keeps a different account of the journey.',
  ],
  [
    'Small Machines',
    'Elena Marsh',
    238,
    '2021-09-16',
    ['fiction', 'short stories'],
    'Eleven stories about people who mend things.',
  ],
  [
    'A History of Fog',
    'Peter Lund',
    304,
    '2015-02-19',
    ['history', 'weather'],
    'How ports, painters and pilots learned to live with not being able to see.',
  ],
] satisfies [string, string, number, string, string[], string][];
const FILMS = [
  ['The Last Ferry', 'Ruth Adeyemi', '2014-11-07', ['drama']],
  ['Two Winters', 'Karl Voss', '2009-02-20', ['drama', 'romance']],
  ['Signal Hill', 'Ruth Adeyemi', '2023-06-30', ['thriller']],
] as const;
const MESSAGES = [
  'Are you still up for Saturday?',
  'Running ten minutes late, sorry',
  'Did you see the photos from the lake?',
  'That was so good. Same again next week?',
  'Can you send me the address?',
  'Happy birthday!',
];
const PAGES = [
  'How tides work',
  'Sourdough for beginners',
  'Ferry timetable',
  'A brief history of maps',
];
const NOTES = ['Ideas for the garden', 'Trip packing list', 'Things to ask the landlord'];
const TASKS = ['Renew passport', 'Fix the bike', 'Book the dentist', 'Water the plants'];
const COMMITS = [
  'Fix the tide table for leap years',
  'Add a map of the harbour',
  'Tidy the settings page',
];
const PHOTOS = [
  'Fog over the harbour',
  'Dinner at the long table',
  'Maya on the ridge',
  'The new kitchen',
];
const TRIPS = ['Lisbon', 'Kyoto', 'The Highlands', 'Montréal', 'Oaxaca'];

const thing = (type: string, source: string, sourceId: string, more: Node = {}): Node => ({
  '@type': type,
  '@key': ['@type', 'source', 'sourceId'],
  source,
  sourceId,
  ...more,
});
const named = (type: string, source: string, name: string, more: Node = {}): Node => ({
  '@type': type,
  // A person is the same one whichever app they turn up in.
  '@key': type === 'Person' ? ['@type', 'name'] : ['@type', 'source', 'name'],
  source,
  name,
  ...more,
});
const me = (source: string): Node => ({
  ...named('Person', source, 'Sam Rivers'),
  sameAs: ['@me'],
});

const iso = (t: number) => new Date(t).toISOString();
let made = 0;
function action(type: string, source: string, t: number, more: Node, minutes?: number): Node {
  return {
    '@type': type,
    '@key': ['@type', 'source', 'sourceId'],
    '@assertedAt': iso(t),
    source,
    sourceId: `${source}-${made++}`,
    agent: me(source),
    ...(minutes
      ? { startTime: iso(t), endTime: iso(t + minutes * 60_000) }
      : { timestamp: iso(t) }),
    ...more,
  };
}

const person = (source: string, name: string) =>
  named('Person', source, name, {
    ...(PEOPLE.includes(name) &&
      name !== 'Mum' && { handle: `${name.split(' ')[0].toLowerCase()}@example.com` }),
    ...(['Jonas Weber', 'Priya Nair'].includes(name) && {
      memberOf: [named('Organization', 'contacts', 'Tide Studio')],
    }),
  });
const song = ([name, artist, album, duration, genre, datePublished]: (typeof SONGS)[number]) =>
  thing('MusicRecording', 'spotify', name, {
    name,
    duration,
    genre: [genre],
    artist: [named('MusicGroup', 'spotify', artist)],
    inAlbum: named('MusicAlbum', 'spotify', album, {
      datePublished,
      artist: [named('MusicGroup', 'spotify', artist)],
    }),
  });
const venue = ([name, category, latitude, longitude]: (typeof PLACES)[number]) =>
  thing('Venue', 'arc', name, {
    name,
    category: [category],
    location: { '@type': 'Location', latitude, longitude },
  });
const book = ([
  name,
  author,
  pageCount,
  datePublished,
  genre,
  description,
]: (typeof BOOKS)[number]) =>
  thing('Book', 'goodreads', name, {
    name,
    pageCount,
    datePublished,
    genre,
    description,
    author: [named('Person', 'goodreads', author)],
  });
const film = ([name, creator, datePublished, genre]: (typeof FILMS)[number]) =>
  thing('MovingImage', 'letterboxd', name, {
    name,
    datePublished,
    genre,
    creator: [named('Person', 'letterboxd', creator)],
  });

/** One ordinary day. `midnight` is where it starts, on this machine's clock. */
function day(midnight: number): Node[] {
  const at = (hour: number) => midnight + (hour + random()) * HOUR;
  const some = (most: number, make: (i: number) => Node) =>
    Array.from({ length: Math.floor(random() * (most + 1)) }, (_, i) => make(i));
  const message = (t: number) => {
    const other = person('imessage', pick(PEOPLE));
    const mine = chance(0.5);
    return action('MessageAction', 'imessage', t, {
      agent: mine ? me('imessage') : other,
      result: thing('Message', 'imessage', `m${made}`, {
        body: pick(MESSAGES),
        recipient: [mine ? other : me('imessage')],
      }),
    });
  };
  return [
    action('SleepAction', 'apple-health', midnight - (0.5 + random()) * HOUR, {}, 440),
    action('EatAction', 'foodnoms', at(8), {
      object: thing('Meal', 'foodnoms', `b${made}`, {
        name: pick(['Porridge', 'Eggs on toast', 'Yoghurt']),
      }),
    }),
    action('VisitAction', 'arc', at(9), { object: venue(pick(PLACES)) }, 60 + random() * 200),
    ...some(8, () => message(at(8 + random() * 14))),
    ...some(6, i =>
      action('ListenAction', 'spotify', at(10) + i * 4 * 60_000, { object: song(pick(SONGS)) })
    ),
    ...some(4, () => {
      const name = pick(PAGES);
      return action('ViewAction', 'chrome', at(11 + random() * 9), {
        object: thing('Article', 'chrome', name, {
          name,
          url: `https://example.com/${name.toLowerCase().replaceAll(' ', '-')}`,
        }),
      });
    }),
    ...some(2, () =>
      action('PublishAction', 'github', at(14), {
        result: thing('Changeset', 'github', `c${made}`, {
          name: pick(COMMITS),
          isPartOf: [
            named('Repository', 'github', 'sam/tides', {
              url: 'https://example.com/sam/tides',
              description: 'Tide tables for small harbours',
            }),
          ],
        }),
      })
    ),
    ...some(2, () =>
      action('PhotographAction', 'apple-photos', at(17), {
        result: thing('StillImage', 'apple-photos', `p${made}`, { caption: pick(PHOTOS) }),
      })
    ),
    ...some(1, () => action('ReadAction', 'goodreads', at(21), { object: book(pick(BOOKS)) }, 40)),
    ...some(1, () =>
      action('WatchAction', 'letterboxd', at(20), { object: film(pick(FILMS)) }, 110)
    ),
    ...some(1, () =>
      action(
        'CallAction',
        'apple-call-history',
        at(19),
        {
          result: thing('CallSession', 'apple-call-history', `k${made}`, {
            recipient: [person('apple-call-history', pick(PEOPLE))],
          }),
        },
        5 + random() * 40
      )
    ),
    ...some(1, () =>
      action('CreateAction', 'apple-notes', at(16), {
        result: thing('Note', 'apple-notes', `n${made}`, { name: pick(NOTES) }),
      })
    ),
    ...some(1, () =>
      action('CompleteAction', 'things-todo', at(12), {
        object: thing('Task', 'things-todo', `t${made}`, { name: pick(TASKS) }),
      })
    ),
  ];
}

const trip = (name: string, midnight: number, days: number): Node =>
  action(
    'TravelAction',
    'arc',
    midnight + 9 * HOUR,
    {
      result: thing('Journey', 'arc', `j-${name}`, { name: `Trip to ${name}` }),
    },
    days * 24 * 60
  );

export async function makeSample(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  // Made beside it and moved when whole, so stopping halfway leaves nothing broken.
  const making = `${path}.part.db`;
  const leftovers = () => {
    for (const file of [making, making.replace(/\.db$/, '.ops.db')])
      for (const end of ['', '-shm', '-wal']) rmSync(file + end, { force: true });
  };
  leftovers();
  const { db, sqlite } = openDatabase({ path: making });
  const today = new Date().setHours(0, 0, 0, 0);
  const records: Node[] = [];
  for (let ago = 12 * 365; ago >= 1; ago--) {
    // By the calendar, so a day starts at midnight on both sides of a clock change.
    const midnight = new Date(today).setDate(new Date(today).getDate() - ago);
    if (ago <= 60 || chance(0.02 + 0.06 * (1 - ago / 4380))) records.push(...day(midnight));
    if (ago % 850 === 400)
      records.push(trip(TRIPS[Math.floor(ago / 850) % TRIPS.length], midnight, 9));
  }
  console.log(`\n  Making a sample archive of ${records.length} records, this once…`);
  let refused = 0;
  await processEventBatch(db, records, {
    onOutcome: o => {
      if (!o.ok && refused++ === 0) console.error(o.error);
    },
  });
  if (refused) throw new Error(`${refused} sample records were refused.`);
  sqlite.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  sqlite.close();
  // The store keeps a second file beside it. The archive goes last, as it's what's looked for.
  const beside = (db: string) => db.replace(/\.db$/, '.ops.db');
  renameSync(beside(making), beside(path));
  renameSync(making, path);
  leftovers();
}
