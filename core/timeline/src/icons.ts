import { iconFor, SIGNS, type Sign } from '@chronicle.app/ui/schema';
import { KINDS, type Kind as RecordKind } from './data/types.js';
import type { Kind } from './lanes.js';

/** What an icon is of: a class in the schema, or one of the few things that aren't one. */
export type Icon = Sign | (string & {});

/** What's in the lanes. */
const LANE: Record<Kind, Icon> = {
  home: 'home',
  work: 'Tenure',
  relationship: 'Relationship',
  away: 'trip',
  pursuit: 'pursuit',
  trip: 'trip',
  topic: 'Thread',
  story: 'story',
  building: 'Place',
  place: 'Place',
  activity: 'doing',
  company: 'Person',
  conversation: 'Message',
  session: 'Session',
};
export const iconOfLane = (kind: Kind) => LANE[kind];

/** Each kind of record, for a few of them together. One alone has its own class. */
const RECORD: Record<RecordKind, Icon> = {
  did: 'doing',
  photo: 'StillImage',
  message: 'Message',
  call: 'CallSession',
  email: 'email',
  song: 'MusicRecording',
  page: 'Article',
  note: 'Note',
  code: 'Changeset',
  bought: 'FinancialTransaction',
  location: 'Place',
  heart: 'MeasureAction',
};
export const iconOfKind = (kind: number): Icon => RECORD[KINDS[kind]];

const paths = new Map<Icon, Path2D>();
function pathOf(icon: Icon): Path2D {
  let path = paths.get(icon);
  if (!path) {
    path = new Path2D();
    const shape = icon in SIGNS ? SIGNS[icon as Sign] : iconFor(icon);
    for (const [, { d }] of shape) if (d) path.addPath(new Path2D(String(d)));
    paths.set(icon, path);
  }
  return path;
}

/** Draws one, `size` across, with its top left at x and y. */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  icon: Icon,
  x: number,
  y: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(pathOf(icon));
  ctx.restore();
}
