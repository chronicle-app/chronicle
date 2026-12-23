import { KINDS, type Kind } from './types.js';

/**
 * Which records in a store are which of the timeline's kinds, as CQL and as a
 * test on a record. Every action is one kind and no more, but for a job's start and end. A type here means
 * itself and the types under it, as it does in CQL, less the ones in `not`.
 */

interface Rule {
  types: string[];
  /** Types under those that are another kind. */
  not?: string[];
  /** All the types it comes to, when that's more than `types`. */
  all?: string[];
}

/** What these recorded is code, whatever was done with it. */
const CODE = ['github', 'claude-code', 'shell'];
const EMAIL = ['gmail', 'email'];

const RULES: Partial<Record<Kind, Rule>> = {
  photo: { types: ['PhotographAction', 'ScreenshotAction', 'RecordAction'] },
  message: { types: ['MessageAction'] },
  call: { types: ['CallAction'] },
  song: { types: ['ListenAction'] },
  page: {
    types: [
      'ViewAction',
      'ReadAction',
      'FindAction',
      'MoveAction',
      'OrganizeAction',
      'ReactAction',
      'FollowAction',
    ],
    all: [
      'ViewAction',
      'ReadAction',
      'FindAction',
      'MoveAction',
      'NavigateAction',
      'OrganizeAction',
      'BookmarkAction',
      'ReactAction',
      'LikeAction',
      'UnlikeAction',
      'FollowAction',
    ],
  },
  note: {
    types: ['CreateAction', 'UpdateAction', 'DeleteAction'],
    not: ['PhotographAction', 'ScreenshotAction', 'RecordAction'],
    all: [
      'CreateAction',
      'AnnotateAction',
      'PublishAction',
      'QuoteAction',
      'UpdateAction',
      'AddAction',
      'DeleteAction',
    ],
  },
  code: { types: ['ExecuteAction'] },
  bought: { types: ['TradeAction'], all: ['TradeAction', 'PayAction'] },
  location: { types: ['VisitAction', 'TravelAction'] },
  heart: { types: ['MeasureAction'] },
};

const KIND_OF = new Map(
  (Object.entries(RULES) as [Kind, Rule][]).flatMap(([kind, r]) =>
    (r.all ?? r.types).map(type => [type, kind] as const)
  )
);

export function kindOf(type: string, source: string): Kind {
  if (type === 'MessageAction') return EMAIL.includes(source) ? 'email' : 'message';
  const kind = KIND_OF.get(type);
  if (kind === 'location' || kind === 'heart') return kind;
  if (CODE.includes(source)) return 'code';
  return kind ?? 'did';
}

/** Starting and leaving a job or a school, which is a lane and not something you did that day. */
export const TURNS = 'result:{ type:Tenure,Enrollment }';
/** Where you lived, and when you were away: a stretch of life each, and lanes too. */
export const HOMES = 'result:{ type:Session category:residence }';
export const TRIPS = 'result:{ type:Session category:trip }';
/** Who you were with, a lane of its own. */
export const PARTNERS = 'result:{ type:Relationship }';
/** What mattered, as a store has it: a milestone, a moment you kept, an event you went to. */
export const LIFE_CATEGORIES = { milestone: 1, moment: 2, concert: 2 } as const;
export const LIFE = `result:{ type:Session category:${Object.keys(LIFE_CATEGORIES).join(',')} }`;
/** Leaves out all of those, which are each said once and not again among a day's records. */
export const NO_LANES = `-${TURNS} -${HOMES} -${TRIPS} -${PARTNERS} -${LIFE}`;

const SENSED = 'type:VisitAction,TravelAction,MeasureAction';
const not = (list: string[] = []) => (list.length > 0 ? ` -type:${list.join(',')}` : '');
const from = (sources: string[]) => `source:${sources.join(',')}`;

const OUT = 'type:PublishAction';
/**
 * A store also has when a song or a book came out, and what others published.
 * None of that is your life, so of what was published only yours counts.
 */
const yours = (q: string) => `${q} -${OUT} | ${OUT} agent:@me`;

/** What a day's records are, all but the sensors. */
export const RECORDS = yours(`type:Action -${SENSED} ${NO_LANES}`);

/** Each kind as a query. */
export const QUERY = Object.fromEntries(
  KINDS.map((kind): [Kind, string] => {
    const rule = RULES[kind];
    const plain = rule && `type:${rule.types.join(',')}${not(rule.not)}`;
    if (kind === 'location' || kind === 'heart') return [kind, plain!];
    if (kind === 'email') return [kind, `type:MessageAction ${from(EMAIL)}`];
    if (kind === 'message') return [kind, `type:MessageAction -${from(EMAIL)}`];
    if (kind === 'code')
      return [
        kind,
        `type:ExecuteAction | ${yours(`type:Action ${from(CODE)} -type:ExecuteAction -type:MessageAction -${SENSED}`)} ${from(CODE)}`,
      ];
    if (kind === 'did')
      return [
        kind,
        `type:Action${not([...KIND_OF.keys(), 'MessageAction'])} -${from(CODE)} ${NO_LANES}`,
      ];
    if (kind === 'note') return [kind, `${yours(`${plain} -${from(CODE)}`)} -${from(CODE)}`];
    return [kind, `${plain} -${from(CODE)}`];
  })
) as Record<Kind, string>;
