import type { Action, Entity, Ref, Relation, Tally } from '@chronicle.app/client';
import { lineage } from './classes.js';

/** How each class is put in words. As with icons, a class without its own takes its parent's. */

/** What you did, and which role it was done to. */
const DID: Record<string, [verb: string, role: 'object' | 'result' | 'recipient']> = {
  AddAction: ['Added', 'object'],
  AnnotateAction: ['Annotated', 'object'],
  BookmarkAction: ['Bookmarked', 'object'],
  CallAction: ['Called', 'recipient'],
  CancelAction: ['Cancelled', 'object'],
  CheckInAction: ['Checked in at', 'object'],
  CompleteAction: ['Finished', 'object'],
  CreateAction: ['Wrote', 'result'],
  DeleteAction: ['Deleted', 'object'],
  DrinkAction: ['Drank', 'object'],
  EatAction: ['Ate', 'object'],
  ExecuteAction: ['Ran', 'object'],
  ExperienceAction: ['', 'result'],
  FindAction: ['Looked for', 'object'],
  FollowAction: ['Followed', 'object'],
  JoinAction: ['Joined', 'object'],
  LeaveAction: ['Left', 'object'],
  LikeAction: ['Liked', 'object'],
  ListenAction: ['Listened to', 'object'],
  MeasureAction: ['Measured', 'result'],
  MessageAction: ['Wrote', 'result'],
  PayAction: ['Paid', 'result'],
  PhotographAction: ['Took a photo of', 'result'],
  PlanAction: ['Planned', 'object'],
  PublishAction: ['Published', 'result'],
  ReadAction: ['Read', 'object'],
  RecordAction: ['Recorded', 'result'],
  ScreenshotAction: ['Took a screenshot of', 'result'],
  SleepAction: ['Slept', 'object'],
  TravelAction: ['Travelled', 'result'],
  UpdateAction: ['Changed', 'object'],
  ViewAction: ['Looked at', 'object'],
  VisitAction: ['Visited', 'object'],
  WatchAction: ['Watched', 'object'],
};

/** `MusicRecording` as "music recording", and `isPartOf` as "is part of". */
export const plain = (name: string) =>
  (name === 'url' ? 'link' : name)
    .replace(/(?<=.)Action$/, '')
    .replaceAll(/([a-z])([A-Z])/g, '$1 $2')
    .replaceAll(/ [A-Z](?=[a-z])/g, s => s.toLowerCase());

/** What a property says, from the thing that has it and from the thing it's about. */
const SAYS: Record<string, [out: string, into: string]> = {
  about: ['About', 'Has about it'],
  artist: ['By', 'Made'],
  author: ['By', 'Wrote'],
  creator: ['By', 'Made'],
  depicts: ['Shows', 'Shown in'],
  inAlbum: ['On the album', 'Tracks'],
  inReplyTo: ['In reply to', 'Replies'],
  isPartOf: ['Part of', 'Contains'],
  member: ['Members', 'Member of'],
  memberOf: ['Member of', 'Members'],
  mentions: ['Mentions', 'Mentioned in'],
  publisher: ['Published by', 'Published'],
  recipient: ['To', 'Received'],
};
export const relationOf = ({ property, direction }: Pick<Relation, 'property' | 'direction'>) =>
  direction === 'out'
    ? (SAYS[property]?.[0] ?? plain(property))
    : (SAYS[property]?.[1] ?? `${plain(property)} of`);

/** "1 message", and "53 messages". */
export function manyOf(total: number, type: string): string {
  const one = plain(type).toLowerCase();
  const many =
    one === 'person'
      ? 'people'
      : /[^aeiou]y$/.test(one)
        ? one.replace(/y$/, 'ies')
        : /(s|x|ch|sh)$/.test(one)
          ? `${one}es`
          : `${one}s`;
  return `${total.toLocaleString()} ${total === 1 ? one : many}`;
}

/** "Listened to 166 times". */
export function tallyOf({ type, total }: Tally): string {
  const verb = lineage(type).flatMap(t => DID[t]?.[0] || [])[0] ?? plain(type);
  // "Took a photo of" needs the thing after it, and here there isn't one.
  const said = verb.replace(/^Took a (.+) of$/, total === 1 ? 'Took the $1' : 'Took a $1');
  return total === 1 && said !== verb
    ? said
    : `${said} ${total === 1 ? 'once' : total === 2 ? 'twice' : `${total.toLocaleString()} times`}`;
}

/** What goes under a thing's name: who made it, or else what sort of thing it is. */
export function underOf(entity: Ref | Entity, relations: Relation[] = []): string {
  const values = 'values' in entity ? entity.values : {};
  const by = relations.filter(r => r.direction === 'out');
  const maker = by.find(r => ['artist', 'author', 'creator'].includes(r.property));
  const to = by.find(r => ['recipient', 'memberOf', 'isPartOf'].includes(r.property));
  const names = (r: Relation) => r.entities.map(titleOf).join(', ');
  if (maker) return names(maker);
  if (to) return `${relationOf(to)} ${names(to)}`;
  const site = text(values.url)?.replace(/^https?:\/\/([^/]+).*$/, '$1');
  const sort = text(values.category);
  return (sort && sort[0].toUpperCase() + sort.slice(1)) ?? site ?? plain(entity.type);
}

const text = (value: unknown): string | undefined => {
  const [first] = [value].flat();
  return typeof first === 'string' && first.trim() ? first.trim() : undefined;
};

export function titleOf(entity: Ref | Entity): string {
  const values = 'values' in entity ? entity.values : {};
  return (
    entity.name ??
    text(values.caption) ??
    text(values.body) ??
    text(values.handle) ??
    text(values.url)?.replace(/^https?:\/\//, '') ??
    plain(entity.type)
  );
}

export const roleOf = (action: Action, role: string) =>
  action.roles.filter(r => r.role === role).map(r => r.entity);

/** The thing it was about, if it was about one. */
export function mainOf(action: Action): Entity | undefined {
  const role = lineage(action.type).flatMap(t => DID[t]?.[1] ?? [])[0];
  return (
    (role && roleOf(action, role)[0]) ?? roleOf(action, 'object')[0] ?? roleOf(action, 'result')[0]
  );
}

export const verbOf = (action: Action) =>
  lineage(action.type).flatMap(t => DID[t]?.[0] ?? [])[0] ??
  plain(action.type.replace(/Action$/, ''));

/** An action in a line, for where there's no room for more than text. */
export function lineOf(action: Action): string {
  const main = mainOf(action);
  if (!main) return verbOf(action) || plain(action.type);
  const title = titleOf(main);
  // A message says enough by itself.
  return lineage(main.type).includes('Message') ? title : `${verbOf(action)} ${title}`.trim();
}
