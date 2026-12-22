import type { Action, Entity, Ref } from '../client/types.ts';
import { lineage } from './classes.ts';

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
  name
    .replace(/(?<=.)Action$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/ [A-Z](?=[a-z])/g, s => s.toLowerCase());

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
