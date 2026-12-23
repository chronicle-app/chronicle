import type { Chapter, ChapterKind } from './data/types.js';

/**
 * What goes in the lanes beside the line, and in which. Everything there is one
 * of these kinds. A lane holds some of them, from the longest to the shortest,
 * and the shorter is in front: a trip in front of home, the cafe in front of the
 * trip. Where a lane is across the page is only its place in its order.
 */
export type Kind =
  | ChapterKind
  | 'trip'
  | 'topic'
  | 'story'
  /** A building you were in, from a location app. */
  | 'building'
  /** The place a moment says it was in, where there's no location app. */
  | 'place'
  /** Something you did: lunch, a run. */
  | 'activity'
  /** Who you did it with. */
  | 'company'
  /** Who you were messaging. */
  | 'conversation'
  /** An hour of looking something up, an album, a conversation with a name. */
  | 'session';

/** The four colours there are, which the theme has. A lane takes one, as what's in it is one of these. */
export type Hue = 'where' | 'doing' | 'with' | 'also';

/** The zoom levels, widest first. */
export const ZOOMS = ['Life', 'Decade', 'Year', 'Month', 'Day', 'Hour', 'Moment'] as const;
export type Zoom = (typeof ZOOMS)[number];

export interface Lane {
  name: string;
  hue: Hue;
  /** Longest first. */
  holds: Kind[];
  /** The zoom levels it's in view at. At any other, what's in it is in the top bar. */
  zooms: Zoom[];
}

/**
 * The lanes, in one row, from what lasts longest on the left to what's
 * shortest by the line. Each is in view only at the zooms where what's in it
 * is a size to see, so the row slides as you zoom: in, and home, work and who
 * you lived with go out of view on the left while trips, the building you were
 * in and what you were doing come in by the line. No lane ever holds both a
 * home and a coffee shop. At each zoom the lanes in view are next to each other.
 */
export const LANES: Lane[] = [
  { name: 'Home', hue: 'where', holds: ['home'], zooms: ['Life', 'Decade', 'Year'] },
  {
    name: 'With',
    hue: 'with',
    holds: ['relationship'],
    zooms: ['Life', 'Decade', 'Year', 'Month'],
  },
  { name: 'Work', hue: 'doing', holds: ['work'], zooms: ['Life', 'Decade', 'Year', 'Month'] },
  { name: 'Also', hue: 'also', holds: ['pursuit'], zooms: ['Life', 'Decade', 'Year', 'Month'] },
  { name: 'Away', hue: 'where', holds: ['trip'], zooms: ['Year', 'Month', 'Day'] },
  { name: 'Story', hue: 'also', holds: ['topic', 'story'], zooms: ['Year', 'Month', 'Day'] },
  { name: 'Here', hue: 'where', holds: ['place', 'building'], zooms: ['Day', 'Hour', 'Moment'] },
  { name: 'Doing', hue: 'doing', holds: ['activity'], zooms: ['Day', 'Hour', 'Moment'] },
  {
    name: 'With',
    hue: 'with',
    holds: ['company', 'conversation', 'session'],
    zooms: ['Day', 'Hour', 'Moment'],
  },
];

/** How wide each lane is and the room between them, on a big screen and a phone. */
export const LANE_WIDE = [34, 9];
export const LANE_GAP = [4, 3];

const at = (lane: Lane) => lane.zooms.map(z => ZOOMS.indexOf(z));

/**
 * How far a lane is there, 0 to 1, at a zoom between levels: 0 is Life, 6 is
 * Moment. It comes and goes over half a level beyond its own.
 */
export function presence(lane: Lane, zoom: number): number {
  const off = Math.max(0, Math.min(...at(lane)) - zoom, zoom - Math.max(...at(lane)));
  return Math.max(0, 1 - off * 2);
}

/** The most lanes in view at once, which the room for them is made for. */
export const MOST = Math.max(...ZOOMS.map((_, z) => LANES.filter(l => at(l).includes(z)).length));

/** Which lane is by the line at a zoom between levels, as far along the row as that is. */
export function lastAt(zoom: number): number {
  const last = (z: number) => LANES.findLastIndex(l => at(l).includes(z));
  const a = Math.floor(zoom);
  const b = Math.min(ZOOMS.length - 1, a + 1);
  return last(a) + (last(b) - last(a)) * (zoom - a);
}

/** The lane a kind is in, by its place across the page, or -1 where none has it. */
export const laneOf = (kind: Kind) => LANES.findIndex(l => l.holds.includes(kind));

/** The lifelong kinds, which the map shows. */
export const LIFELONG: Kind[] = ['home', 'work', 'relationship', 'pursuit'];

/**
 * The top of the page, which stays put. It's the head of the timeline itself: the
 * line runs up to the date in it, and what's in the lanes stops under it.
 */
export let HEADER = 58;
export const setHeader = (phone: boolean) => {
  HEADER = phone ? 86 : 58;
};

const year = (t: number) => new Date(t).getUTCFullYear();
export const lasted = (c: Chapter) => {
  if (!c.end) return `Since ${year(c.t)}`;
  return year(c.t) === year(c.end) ? String(year(c.t)) : `${year(c.t)} to ${year(c.end)}`;
};
