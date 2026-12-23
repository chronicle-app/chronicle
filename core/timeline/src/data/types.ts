/** What the timeline asks for, and what it gets. Times are clock times: see zone.ts. */

/** Kinds of record, in the order their columns are drawn. The last two are sensors. */
export const KINDS = [
  'did',
  'photo',
  'message',
  'call',
  'email',
  'song',
  'page',
  'note',
  'code',
  'bought',
  'location',
  'heart',
] as const;
export type Kind = (typeof KINDS)[number];
export const K = KINDS.length;
/** Kinds below this index are things with words; the rest are sensor readings. */
export const FIRST_SENSOR = 10;

/** How much a thing matters: 1 a life event, 2 a trip or turning point, 3 a day's highlight, 4 part of a day, 5 a trace. */
export type Level = 1 | 2 | 3 | 4 | 5;

export interface Item {
  id: string;
  /** The action it is, for finding out more. Gathered things have none. */
  action?: string;
  /** That action's class. */
  type?: string;
  t: number;
  end?: number;
  level: Level;
  /** Index into KINDS, or -1 for a life event. */
  kind: number;
  title: string;
  /** Who, where or by whom, in a few words. */
  sub?: string;
  /** Where it was, if that's known and isn't home. */
  place?: string;
  /** Who you were with. */
  who?: string;
  /** The address of a picture of it. */
  picture?: string;
  /** The home, job or person it starts, ends or changes, and all of how long that was. */
  of?: { kind: ChapterKind; t: number; end?: number };
}

/** What can be true for a long time, side by side. Two of a kind never overlap. */
export const CHAPTER_KINDS = ['home', 'work', 'relationship', 'away', 'pursuit'] as const;
export type ChapterKind = (typeof CHAPTER_KINDS)[number];
export const CHAPTER_NAMES: Record<ChapterKind, string> = {
  home: 'Home',
  work: 'Work',
  relationship: 'With',
  away: 'Away',
  pursuit: 'Also',
};

export interface Chapter {
  kind: ChapterKind;
  t: number;
  end?: number;
  title: string;
  /** What it was like, in a few words. */
  sub?: string;
  /** Stages it went through, one after another, when its name alone says too little. */
  parts?: { t: number; title: string; sub?: string }[];
}

/**
 * A stretch of days that belongs together, with smaller ones inside it.
 * Siblings never overlap, so a life reads straight down.
 */
export interface Story {
  id: string;
  /** An 'event' is the one day something happened on, and a 'topic' the day it first came up. */
  kind: 'year' | 'story' | 'trip' | 'month' | 'event' | 'topic';
  /** First and last day. */
  from: number;
  to: number;
  title: string;
  /** What it was, in a sentence. Only for those someone wrote. */
  sub?: string;
  /** Events inside it, the one that matters most first. */
  best: string[];
  inside: Story[];
}

/**
 * Records that belong together: a burst of photos, a conversation, an hour of
 * looking something up. It can hold smaller ones, as deep as anything finds.
 */
export interface Run {
  id: string;
  kind: number;
  title: string;
  sub?: string;
  /** Oldest first, with everything in the smaller ones too. A run of one is just the record. */
  records: string[];
  inside?: Run[];
  /** The topic it's part of. */
  about?: string;
  /** Who it was with. */
  who?: string;
  /** Its title only says what and how many, as it has no name. */
  counted?: boolean;
}

/** What you kept coming back to for weeks, on and off. These overlap with everything, and each other. */
export interface Topic {
  id: string;
  title: string;
  sub?: string;
  t: number;
  end: number;
  /** Each conversation about it, oldest first, with the ids they have among their days' records. */
  talks: Item[];
}

/** Something you did, and what was recorded while you did it. */
export interface Moment {
  id: string;
  action?: string;
  type?: string;
  t: number;
  end: number;
  title: string;
  sub?: string;
  level: Level;
  /** Where it was, if that's known and isn't home. */
  place?: string;
  /** Who you were with. */
  who?: string;
  /** Nothing is known about what you were doing, only what was recorded. */
  between?: boolean;
  runs: Run[];
}

/** Everything needed to draw any zoom from a whole life down to a day. Loaded once. */
export interface Overview {
  now: number;
  /** When you were born, or the first record if that isn't known. */
  born: number;
  /** Not known, so there are no ages. */
  ageless?: boolean;
  /** Day number (days since 1970) of the first row of `dayCounts`. */
  firstDay: number;
  days: number;
  /** days × K counts, one row per day. */
  dayCounts: Uint32Array;
  chapters: Chapter[];
  /** Levels 1 to 3, oldest first. */
  events: Item[];
  /** The life by the calendar, one year after another. Only a story or a trip gathers things up. */
  years: Story[];
  topics: Topic[];
}

/** Somewhere you were, or how you got from one place to the next, as a location app has it. */
export interface Visit {
  id: string;
  action?: string;
  t: number;
  /** None while you're still there. */
  end?: number;
  /** The building, or how you went: walking, cycling. */
  name: string;
  /** What it is, or where it was. */
  what?: string;
  moving?: boolean;
}

export interface DayAnswer {
  /** Records with words, oldest first. */
  items: Item[];
  /** The same, gathered into what you were doing. */
  moments: Moment[];
  /** Where you were, all day, from when that's known. Each one whole, even past midnight. */
  visits: Visit[];
}

/** Everything the timeline ever asks for. */
export interface TimelineSource {
  overview(): Promise<Overview>;
  records(day: number): Promise<DayAnswer>;
}
