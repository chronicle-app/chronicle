import { KINDS, type Kind } from './types.js';

/**
 * What each kind of record is, said as what you did: "Read 8 pages", "Took a
 * photo", "Spoke with Mara". A title leads with the verb, never with a number.
 */
const DID: Partial<Record<Kind, [one: string, many: (n: string) => string]>> = {
  photo: ['Took a photo', n => `Took ${n} photos`],
  message: ['Sent a message', n => `Exchanged ${n} messages`],
  call: ['Had a call', n => `Had ${n} calls`],
  email: ['Sent an email', n => `Exchanged ${n} emails`],
  song: ['Listened to a song', n => `Listened to ${n} songs`],
  page: ['Read a page', n => `Read ${n} pages`],
  note: ['Wrote a note', n => `Wrote ${n} notes`],
  code: ['Made a commit', n => `Made ${n} commits`],
  bought: ['Bought something', n => `Bought ${n} things`],
};

/** The same, with someone. */
const WITH: Partial<Record<Kind, string>> = {
  message: 'Messaged with',
  call: 'Spoke with',
  email: 'Emailed with',
};

/** Only the thing, for a count under a title that already has the verb. */
const MANY: Partial<Record<Kind, string>> = {
  photo: 'photos',
  message: 'messages',
  call: 'calls',
  email: 'emails',
  song: 'songs',
  page: 'pages',
  note: 'notes',
  code: 'commits',
  bought: 'things',
};

const kindOf = (kind: Kind | number): Kind => (typeof kind === 'number' ? KINDS[kind] : kind);

/** What you did, n times. */
export function did(kind: Kind | number, n: number): string {
  const said = DID[kindOf(kind)];
  if (!said) return '';
  return n === 1 ? said[0] : said[1](n.toLocaleString('en'));
}

/** What you did with someone: "Spoke with Mara". */
export function didWith(kind: Kind | number, who: string): string {
  const verb = WITH[kindOf(kind)];
  return verb ? `${verb} ${who}` : did(kind, 2);
}

/** Who a call or a conversation was with, from its title. */
export const calledWith = (title: string) => title.replace(/^(Messaged|Spoke|Emailed) with /, '');

export const LISTENED = 'Listened to ';

/** Beside one record's title, what you did with it: "Lenses you can stand inside  Read". */
const ONE: Partial<Record<Kind, string>> = {
  page: 'Read',
  note: 'Wrote',
  code: 'Committed',
  bought: 'Bought',
};
export const verbOf = (kind: Kind | number): string | undefined => ONE[kindOf(kind)];

/** "12 messages". */
export function count(kind: Kind | number, n: number): string {
  const noun = MANY[kindOf(kind)];
  return noun ? `${n.toLocaleString('en')} ${n === 1 ? noun.replace(/s$/, '') : noun}` : '';
}

/** Several things done, as one sentence: "Took 12 photos, exchanged 40 messages". */
export const together = (said: string[]) =>
  said
    .filter(Boolean)
    .map((s, i) => (i ? s[0].toLowerCase() + s.slice(1) : s))
    .join(', ');
