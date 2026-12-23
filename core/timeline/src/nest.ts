import { iconOfKind, iconOfLane, type Icon } from './icons.js';
import {
  FIRST_SENSOR,
  KINDS,
  type Chapter,
  type Item,
  type Moment,
  type Run,
  type Story,
  type Topic,
  type Visit,
} from './data/types.js';
import { HEADER, laneOf } from './lanes.js';
import { hasPicture } from './pictures.js';
import { firstFrom, type DayRecords, type Store } from './store.js';
import {
  DAY,
  HOUR,
  MIN,
  MONTHS,
  SEC,
  WEEKDAYS,
  ageAt,
  clock,
  dayOf,
  howLong,
  timeOf,
} from './time.js';
import { count, did, together } from './data/verbs.js';

/**
 * The life in one column. How tall a thing is comes from what's in it, not from
 * how long it took, so there is always something on the screen.
 *
 * It runs from now at the top down into the past. It's worked out from the
 * oldest up and turned over at the end, so everything here is in order of time.
 * Every card is something that happened. Years, months and days are only marks
 * beside the line, and never cards. What mattered most shows at any zoom, and the
 * rest joins in between as you get closer. Anything with more in it is a card until
 * you're in it. Then what it's made of takes its place, and it goes to the lanes.
 */

export type NodeKind =
  | Story['kind']
  | 'day'
  | 'talk'
  | 'moment'
  | 'run'
  /** Somewhere you were, from when you got there. */
  | 'visit'
  | 'event'
  | 'record';

/** A thing in the tree. It's an Item too, so the rest of the timeline can hold on to it. */
export interface Node extends Item {
  nest: NodeKind;
  /** Its share of the scroll. Siblings' shares meet and never overlap. */
  p0: number;
  p1: number;
  parent: Node | null;
  index: number;
  depth: number;
  /** Before you were born, or still to come. */
  outside?: boolean;
  /** What it's called once it's open, when its title is the best thing in it. */
  name?: string;
  /** In the gutter beside it. */
  when: string;
  /** Above the title. */
  small: string;
  /** Below the second line. */
  more?: string;
  inside: Node[];
  /** Which child says what this is about. Zooming in goes there. */
  main: number;
  /** Records at the bottom, for leaving room between the shares. */
  leaves: number;
  height: number;
  pictures: Item[];
  /** The event or record itself, for its picture. */
  item?: Item;
  day?: number;
  /** When what it's named for happened, if not at the start. */
  named?: number;
  /** Size of its title, if not the usual for its kind. */
  size?: number;
  /** Where in a day its best event is, until the day is here. */
  hint?: number;
  /** Only a time, so it's a mark beside the line and not a card. Nothing to say if `when` is empty. */
  mark?: boolean;
  /** Where something in a lane starts or ends with no card of its own: left home, the end of work. */
  turn?: boolean;
  /** The trip or story this row ends, which ends here even when another row has the same time. */
  endOf?: string;
  /** What started or ended with it, for a row on the line until there's a card for it. */
  edge?: string;
  /** Something in a lane starts or ends at it, so it always says when. */
  ends?: boolean;
  /** Beside the line at the top of it, once it's open. */
  heads?: string;
  /** The only thing on its day, so it has the date itself and there's no heading. */
  date?: string;
  /** How long it lasted, and from when to when. */
  span?: Span;
  /** The same day as the card above it, which says so already. */
  repeat?: boolean;
  /** Something recorded between one thing and the next. Only a line until you're close. */
  trace?: boolean;
  /** The topic it's part of. */
  about?: string;
  /** Its title only says what and how many. */
  counted?: boolean;
  /** Its icon on the line, when its kind doesn't say. */
  icon?: Icon;
  /** What it says from further out. */
  far?: { title: string; small: string; sub: string };
  /** When it opens, if not when its kind does. */
  opensAt?: readonly [from: number, to: number];
  /** When it joins in, if it's later than its kind does. */
  joins?: readonly [from: number, to: number];
}

export interface Span {
  long: string;
  dates: string;
}

export const isNode = (item: Item | null): item is Node => item !== null && 'nest' in item;

/**
 * When each kind opens, in ms per pixel on a screen 810 tall: it starts at the
 * first and is fully open at the second. These line up with the level keys.
 */
const OPEN: Partial<Record<NodeKind, [from: number, to: number]>> = {
  year: [3 * DAY, 12.5 * HOUR],
  story: [5 * HOUR, 2.2 * HOUR],
  trip: [2.6 * HOUR, 1.06 * HOUR],
  month: [2.6 * HOUR, 1.06 * HOUR],
  day: [16 * MIN, 2.2 * MIN],
  moment: [75 * SEC, 22 * SEC],
  run: [14 * SEC, 8 * SEC],
};
export const DAY_OPENS = OPEN.day!;
/** A topic is one card until the days it came up on are. Then it's a card for each. */
export const DAYS_OPEN = [2.6 * HOUR, 1.06 * HOUR] as const;
const FAR = 1e5;
const TALK_GOES = [14 * MIN, 5 * MIN] as const;
const USUAL = 810;

const HEIGHT: Record<NodeKind, number> = {
  year: 112,
  story: 116,
  trip: 104,
  month: 92,
  topic: 80,
  talk: 80,
  day: 88,
  moment: 80,
  run: 88,
  visit: 60,
  event: 108,
  record: 46,
};
/** A row where something starts or ends, and how close two have to be to share it. */
const TURN = 30;
const TURNS = 3 * MIN;
/** Words alone are a line, and a photo is a card. */
const PHOTO = 84;
export const HEAD = 50;
/** How far down it the name of a day or a month is. */
export const HEAD_AT = 28;
export const FOOT = 12;
const GAP = 12;
/** When each kind joins in, in ms per pixel: it starts to at the first and is all there at the second. */
const JOINS = {
  turning: [16 * DAY, 6.5 * DAY],
  trip: [4.2 * DAY, 1.4 * DAY],
  rest: [1.1 * DAY, 12.5 * HOUR],
  notable: [2.6 * HOUR, 1.06 * HOUR],
  traces: [75 * SEC, 22 * SEC],
} as const;
/** The least a card is, all the way out. */
const LIFE_CARD = 66;
/** Cards grow from lines to their full height between these. */
const GROWS = [18 * DAY, 1.6 * DAY] as const;
/** Years get a heading of their own, once their things no longer fit in a glance. */
const HEADED = [3.2 * DAY, 1.1 * DAY] as const;
const YEAR_HEAD = 44;
/** Room for the name of a month or a day at the top of it. */
const MARK_HEAD = 48;
/** A record or a few of them, in a day that has more to say. */
const TRACE = 44;
/** How many of them show between one thing and the next, before the rest join in. */
const TRACES = 2;
const MANY = 5;
const LINE_GAP = 4;
/** About as tall as an open day, to hold its place until it comes. */
const WAITING = 640;
const QUIET = 34;
/** A silence this long between two things gets said. */
const SILENCE: Partial<Record<NodeKind, number>> = {
  month: 45 * DAY,
  story: 45 * DAY,
  trip: 45 * DAY,
  day: 6 * DAY,
  moment: 2.5 * HOUR,
  run: 2.5 * HOUR,
  visit: 2.5 * HOUR,
  record: 2.5 * HOUR,
};
/** The least share of the scroll for each record, in ms. Much less and numbers this big can't tell them apart. */
const ROOM = 40;

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, f: number) => a + (b - a) * f;

/** A node as laid out this frame. */
export interface Box {
  node: Node;
  /** How far open, 0 to 1. */
  open: number;
  /** How far it has joined in, 0 to 1. */
  there: number;
  height: number;
  /** Height when closed. */
  closed: number;
  /** Its middle on the screen. */
  y: number;
  kids: Box[];
  /** Middles of the kids from the top, when fully open, and the height then. */
  at: number[];
  full: number;
  /** How much of what's inside has come, 0 to 1. Only days have to wait. */
  here: number;
}

/** A thing that has opened, so it's in a lane beside what's in it and no longer a card. */
export interface Spell {
  node: Node;
  top: number;
  bottom: number;
  /** How far open, 0 to 1. */
  open: number;
}

/** A node so far open that it's only a frame around what's in it. */
export interface Frame {
  node: Node;
  top: number;
  bottom: number;
}

export class Nest {
  readonly roots: Node[];
  boxes: Box[] = [];
  frames: Frame[] = [];
  quiet: { y: number; ms: number }[] = [];
  /** Moments and how far along they're drawn, in order. Along is up the screen. */
  knotP: number[] = [];
  knotY: number[] = [];
  /** True while a day that just came is still opening. */
  opening = false;

  private readonly store: Store;
  private readonly events: Map<string, Item>;
  private readonly made = new WeakMap<DayRecords, Map<string, Node[]>>();
  private scale = 1;
  private raw = 1;
  /** How tall a card is when the whole life is on the screen. */
  private row = 24;
  private readonly lasting: number = 0;
  /** The first thing that mattered, or just the first there is. */
  readonly first: Node;
  /** How far cards have grown from lines, and how far years have their headings. */
  private grow = 1;
  headed = 1;

  /** What each home, job or person began and ended with, if something says so. */
  readonly edges = new Map<Chapter, { start?: Node; end?: Node }>();
  /** The same for each stage of one, and the first and last conversation about each topic. */
  readonly starts = new Map<NonNullable<Chapter['parts']>[number], Node | undefined>();
  readonly talks = new Map<Topic, Node[]>();
  /** The home, job or person that each entry about one is about. */
  private readonly lasts = new Map<string, NonNullable<Item['of']>>();

  constructor(store: Store, roots?: Node[]) {
    this.store = store;
    this.events = new Map(store.o.events.map(e => [e.id, e]));
    const { years } = store.o;
    for (const e of store.o.events) {
      // The day you move is the end of one home and the start of another, and its entry is about one.
      const about = (c: Chapter) =>
        c.kind !== 'away' && e.title.toLowerCase().includes(c.title.toLowerCase());
      const on = (t?: number) => t !== undefined && dayOf(t) === dayOf(e.t);
      const of =
        e.of ??
        (e.level <= 2 && e.kind < 0
          ? (store.o.chapters.find(c => on(c.t) && about(c)) ??
            store.o.chapters.find(c => on(c.end) && about(c)))
          : undefined);
      if (of) this.lasts.set(e.id, of);
    }
    this.roots = roots ?? years.map(s => this.fromYear(s));
    if (!roots) adopt(this.roots, null, this.roots[0].t, (years.at(-1)!.to + 1) * DAY);
    for (const n of this.roots) n.outside = n.p1 <= store.o.born || n.t > store.o.now;
    const most = this.roots.flatMap(y => y.inside).filter(n => n.level === 1);
    this.lasting = most.length;
    this.first = most[0] ?? this.roots[0].inside[0] ?? this.roots[0];
    const within = (n: Node): Node[] => [n, ...n.inside.flatMap(within)];
    const said = this.roots
      .flatMap(y => y.inside)
      .flatMap(within)
      .filter(n => n.level <= 2 && !n.mark && n.nest !== 'talk' && n.nest !== 'trip');
    const on = (t?: number, title?: string) => {
      const day = t === undefined ? null : Math.floor(t / DAY);
      const then = said.filter(n => Math.floor((n.named ?? n.hint ?? n.t) / DAY) === day);
      // One job can end the day the next one starts, and each has its own.
      return then.find(n => n.title === title) ?? then[0];
    };
    const says = (n: Node | undefined, words: string, title: string) => {
      // What mattered most has a card however far out, and what's in a story has the story's.
      if (roots || !n || n.level === 1 || n.parent?.nest !== 'year' || isSpell(n)) return;
      const said = n.title === title ? `${words} ${title}` : n.title;
      if (!n.edge) n.edge = said;
      else if (n.edge !== said) n.edge += `, ${said[0].toLowerCase()}${said.slice(1)}`;
    };
    for (const c of store.o.chapters) {
      const edge = { start: on(c.t, c.title), end: on(c.end, c.title) };
      this.edges.set(c, edge);
      if (laneOf(c.kind) >= 0) {
        for (const n of [edge.start, edge.end]) {
          if (!n) continue;
          n.ends = true;
        }
        says(edge.end, 'End of', c.title);
        says(edge.start, 'Start of', c.title);
      }
      for (const part of c.parts ?? []) this.starts.set(part, on(part.t));
    }
    const talks = new Map(
      this.roots
        .flatMap(within)
        .filter(n => n.nest === 'talk')
        .map(n => [n.id, n])
    );
    for (const topic of store.o.topics) {
      const all = topic.talks.map(t => talks.get(`talk-${t.id}`)!).filter(Boolean);
      this.talks.set(topic, all);
      for (const n of [all[0], all.at(-1)]) if (n) n.ends = true;
    }
  }

  /** What an entry that starts or ends a home, a job or someone says about it: its icon, and how long it was. */
  private about(e: Item): Partial<Node> {
    const of = this.lasts.get(e.id);
    if (!of) return {};
    const { kind, t, end } = of;
    return {
      icon: iconOfLane(kind),
      span: {
        long: howLong((end ?? this.store.o.now) - t),
        dates: end ? `${monthAndYear(t)} to ${monthAndYear(end)}` : `Since ${monthAndYear(t)}`,
      },
    };
  }

  /** The same life laid out a second time, for showing it at two zooms at once. */
  again(): Nest {
    return new Nest(this.store, this.roots);
  }

  /** Every line short enough that the whole of it fits on one screen, as on the map. */
  whole = false;

  // ---- The tree --------------------------------------------------------------

  /** A year with everything in it side by side. Nothing stands for anything else. */
  private fromYear(s: Story): Node {
    const { born, ageless } = this.store.o;
    const t = s.from * DAY;
    const end = (s.to + 1) * DAY;
    const inside = s.inside.flatMap(x => this.fromPart(x));
    return node({
      id: s.id,
      nest: 'year',
      t,
      end,
      level: 2,
      kind: -1,
      title: s.title,
      when: s.title,
      small: [!ageless && t >= born && ageAt(end - DAY, born), this.count(s.from, s.to)]
        .filter(Boolean)
        .join(', '),
      sub: inside
        .filter(n => n.level === 1)
        .map(n => n.title)
        .join(', '),
      inside,
      main: 0,
      height: 0,
      pictures: s.best.slice(0, 1).map(id => this.events.get(id)!),
    });
  }

  private fromPart(s: Story): Node[] {
    if (s.kind === 'topic') {
      // The first conversation about it. Far out, that's the topic.
      const topic = this.store.o.topics.find(t => t.id === s.id)!;
      const [talk] = topic.talks;
      const first: Node = {
        ...this.fromTalk(topic, talk, s.from),
        level: 2,
        when: shortDate(talk.t),
        ...SIZE.trip,
        joins: JOINS.trip,
        repeat: false,
        far: {
          title: topic.title,
          small: `${howLong(topic.end - topic.t)}, on and off`,
          sub: topic.sub ?? '',
        },
      };
      const days = this.fromDays(s.from)
        .filter(n => n.nest !== 'talk')
        .map(n => ({
          ...n,
          when: shortDate(n.t),
          joins: n.mark ? JOINS.rest : JOINS.notable,
        }));
      return [first, ...days];
    }
    if (s.kind === 'event') {
      const item = this.events.get(s.best[0])!;
      return this.fromDays(s.from).map(n => {
        const when = shortDate(n.t);
        // A dinner on the same day waits for the other dinners.
        if (n.title !== item.title) return { ...n, when, joins: JOINS.notable };
        return {
          ...n,
          when,
          repeat: false,
          ...SIZE[n.level === 1 ? 'most' : 'turning'],
          pictures: hasPicture(item) ? [item] : [],
        };
      });
    }
    const n = this.fromStory(s);
    if (s.kind === 'month') {
      if (n.nest !== 'month')
        return [{ ...n, when: shortDate(n.t), joins: n.mark ? JOINS.rest : JOINS.notable }];
      // Nothing to show for it until it opens, so until then it isn't there.
      const title = MONTHS[new Date(s.to * DAY).getUTCMonth()];
      return [{ ...n, title, name: title, when: '', pictures: [], height: 0, mark: true }];
    }
    const [best, ...others] = s.best.map(id => this.events.get(id)!);
    const counts = this.count(s.from, s.to);
    if (s.kind === 'trip')
      return [
        {
          ...n,
          level: best?.level ?? 2,
          small: counts,
          span: days(n.t, n.end!),
          sub: s.sub ?? '',
          ...SIZE.trip,
        },
        this.ending(n, `Back from ${s.title.split(',')[0]}`),
      ];
    // Named for what it was about, and then for itself once it's open. A dinner that
    // happened to be in the same weeks isn't part of it.
    const also = others.filter(e => e.level <= 2);
    const named = {
      ...n,
      level: best.level,
      title: best.title,
      name: s.title,
      named: best.t,
      when: shortDate(best.t),
      small: counts,
      ...(n.nest === 'story' && { span: days(n.t, n.end!) }),
      sub: s.sub ?? best.sub ?? '',
      more: also.map(e => e.title).join(', '),
      pictures: [best, ...also].filter(hasPicture),
      ...SIZE[best.level === 1 ? 'most' : 'turning'],
    };
    return n.nest === 'story' ? [named, this.ending(n, `End of ${s.title}`)] : [named];
  }

  /** A row for when a trip or a story ended, as its card is at its start. */
  private ending(n: Node, title: string): Node {
    return { ...turnRow(n.end!, title, shortDate(n.end! - 1), JOINS.trip), endOf: n.id };
  }

  private fromStory(s: Story): Node {
    const { store } = this;
    const best = s.best.map(id => this.events.get(id)!);
    const [top] = best;
    const t = s.from * DAY;
    const end = (s.to + 1) * DAY;
    let inside: Node[];
    if (s.inside.length > 0) inside = s.inside.flatMap(x => this.fromPart(x));
    else {
      const days = store.fullDays.slice(
        firstIndex(store.fullDays, s.from),
        firstIndex(store.fullDays, s.to + 1)
      );
      inside = days.flatMap(day => this.fromDays(day));
      // With no heading over them, the last day of each month says which it is.
      if (s.kind !== 'month') {
        const month = (n?: Node) => n && new Date(n.t).getUTCMonth();
        let after: number | undefined;
        for (const n of inside.toReversed()) {
          if (!n.heads || n.mark) continue;
          if (month(n) !== after) n.when = n.heads;
          after = month(n);
        }
      }
    }
    // A frame around one thing says nothing.
    if (inside.filter(n => !n.turn).length === 1 && s.kind !== 'trip' && s.kind !== 'story')
      return inside[0];
    if (s.kind === 'trip' && inside.every(n => n.day !== undefined && !store.hasRecords(n.day)))
      inside = [];

    const counts = this.count(s.from, s.to);
    const names = [...new Set(best.map(e => e.title))];
    const { action } = this.events.get(s.id) ?? {};
    const base = {
      id: s.id,
      ...(action && { action }),
      nest: s.kind as NodeKind,
      t,
      end,
      level: 2 as const,
      kind: -1,
      inside,
      main: 0,
      height: HEIGHT[s.kind],
      pictures: [...new Map(best.map(e => [e.title, e])).values()].slice(0, 4),
    };
    const size = howLong(end - t);
    // Open, it keeps its card, at its start and above its days, as it was further out.
    if (inside.length > 0 && (s.kind === 'trip' || s.kind === 'story'))
      inside.unshift(
        node({
          ...base,
          id: `${s.id}-card`,
          nest: 'event',
          level: top && top.level < 2 ? top.level : 2,
          title: s.title,
          when: shortDate(t),
          icon: s.kind,
          small: counts,
          span: days(t, end),
          sub: s.sub ?? '',
          inside: [],
          pictures: base.pictures.filter(hasPicture).slice(0, 1),
          ...SIZE.trip,
        })
      );
    switch (s.kind) {
      case 'story':
      case 'trip':
        return node({
          ...base,
          title: s.title,
          when: shortDate(t),
          small: [s.kind === 'trip' ? 'Trip' : 'Story', counts].filter(Boolean).join(', '),
          span: days(t, end),
          sub:
            s.sub ??
            names
              .filter(n => n !== s.title)
              .slice(0, 2)
              .join(', '),
          ...(s.sub && {
            more: names
              .filter(n => n !== s.title)
              .slice(0, 2)
              .join(', '),
          }),
        });
      default: {
        const named = top && top.level <= 2;
        return node({
          ...base,
          title: named ? top.title : s.title,
          name: s.title,
          when: shortDate(t),
          small: [named && s.title, size, counts].filter(Boolean).join(', '),
          sub: names.slice(named ? 1 : 0, named ? 4 : 3).join(', '),
          pictures: named && !top.end ? base.pictures : [],
        });
      }
    }
  }

  /**
   * A day's things, side by side: each has the day from when it began to when the
   * next one did. With nothing to say for itself, the day is only a mark.
   */
  private fromDays(day: number): Node[] {
    const { store } = this;
    const talks = store.o.topics.flatMap(topic =>
      topic.talks
        .filter(talk => Math.floor(talk.t / DAY) === day)
        .map(talk => this.fromTalk(topic, talk, day))
    );
    if (talks.length > 0) {
      const days = this.daysOf(day);
      // The day is named once, by the last thing in it.
      if (days[0].mark) Object.assign(days[0], { when: '', height: 0 });
      else for (const n of talks) n.repeat = true;
      return [...talks, ...days];
    }
    return this.daysOf(day);
  }

  /** A conversation that's part of something longer, which is worth a card before its day opens. */
  private fromTalk(topic: Topic, talk: Item, day: number): Node {
    const d = new Date(talk.t);
    return node({
      ...talk,
      id: `talk-${talk.id}`,
      t: day * DAY,
      end: day * DAY + 1,
      named: talk.t,
      nest: 'talk',
      level: 3,
      kind: -1,
      title: talk.title,
      when: `${WEEKDAYS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()}`,
      small: talk.sub ?? '',
      sub: topic.title,
      about: topic.id,
      joins: DAYS_OPEN,
      inside: [],
      main: 0,
      height: HEIGHT.talk,
      pictures: [],
    });
  }

  private daysOf(day: number): Node[] {
    const { store } = this;
    const t = day * DAY;
    const { events } = store.o;
    const mine: Item[] = [];
    for (let i = firstFrom(events, t); events[i] && events[i].t < t + DAY; i++)
      if (!isTrip(events[i])) mine.push(events[i]);
    if (mine.length > 0 && !store.hasRecords(day))
      return mine.map((e, i) => ({
        ...this.fromEvent(e, shortDate(t)),
        repeat: i < mine.length - 1,
      }));
    const n = this.fromDay(day);
    const d = new Date(t);
    const heads = `${n.when} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
    // Nothing to show for it until it opens, so until then it isn't there.
    if (mine.length === 0) return [{ ...n, mark: true, height: 0, heads }];
    const best = mine.reduce((a, b) => (b.level < a.level ? b : a));
    return mine.map((e, i) => {
      const last = i === mine.length - 1;
      return {
        ...n,
        id: e === best ? n.id : `${n.id}-${i}`,
        t: i ? e.t : t,
        end: last ? t + DAY : mine[i + 1].t,
        ...(e.action && { action: e.action }),
        level: e.level,
        title: e.title,
        small: '',
        ...(e.end && e.end - e.t >= MIN && { span: hours(e.t, e.end) }),
        ...this.about(e),
        sub: e.sub ?? '',
        hint: e.t,
        pictures: e === best ? n.pictures : [],
        repeat: !last,
        ...(last && { heads }),
      };
    });
  }

  private fromDay(day: number): Node {
    const { store } = this;
    const t = day * DAY;
    const { events } = store.o;
    const mine: Item[] = [];
    for (let i = firstFrom(events, t); events[i] && events[i].t < t + DAY; i++)
      if (!isTrip(events[i])) mine.push(events[i]);
    mine.sort((a, b) => a.level - b.level || a.t - b.t);
    const [best] = mine;
    if (best && !store.hasRecords(day)) return this.fromEvent(best, shortDate(t));
    const d = new Date(t);
    const counts = this.count(day, day) || this.things(day);
    const weekday = WEEKDAYS[d.getUTCDay()];
    return node({
      id: `day-${day}`,
      nest: 'day',
      day,
      t,
      end: t + DAY,
      level: best ? (best.level as 2 | 3) : 4,
      kind: -1,
      title: best ? best.title : counts,
      name: `${weekday} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`,
      when: `${weekday.slice(0, 3)} ${d.getUTCDate()}`,
      small: best ? counts : '',
      sub: mine
        .slice(1, 4)
        .map(e => e.title)
        .join(', '),
      inside: [],
      main: 0,
      height: best ? HEIGHT.day : 44,
      pictures: [],
      ...(best && { hint: best.t }),
      icon: best ? (best.kind >= 0 ? iconOfKind(best.kind) : 'event') : 'Event',
    });
  }

  private fromEvent(item: Item, when: string): Node {
    const d = new Date(item.t);
    return node({
      ...item,
      nest: 'event',
      item,
      when,
      small: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
      inside: [],
      main: 0,
      height: item.level === 1 ? HEIGHT.event : HEIGHT.event - 14,
      pictures: hasPicture(item) ? [item] : [],
      ...this.about(item),
    });
  }

  /** What was done and recorded on a day, once it's here. */
  private ofDay(parent: Node): Node[] {
    const { store } = this;
    const held = store.day(parent.day!);
    if (!held) return [];
    let all = this.made.get(held);
    if (!all) this.made.set(held, (all = new Map()));
    const had = all.get(parent.id);
    if (had) return had;
    const byId = new Map(held.items.map(i => [i.id, i]));
    let nodes = held.items
      .filter(i => i.kind < 0 && !isTrip(i))
      .map(i => this.fromEvent(i, timeOf(i.t)));
    const busy = held.moments.some(m => !m.between);
    for (const m of held.moments) {
      const runs = m.runs.map(r => this.fromRun(r, byId));
      // Being in the same gap between two things is no reason to belong together either.
      if (m.between) {
        const top = new Set([...runs].sort((a, b) => b.leaves - a.leaves).slice(0, TRACES));
        for (const n of runs) {
          const shows = !busy || (top.has(n) && n.leaves >= MANY);
          nodes.push({ ...n, trace: true, ...(!shows && { joins: JOINS.traces }) });
        }
      } else nodes.push(this.fromMoment(m, runs));
    }
    // What you did somewhere can say where it was, and a stop of a minute or two is only a row.
    // Any other place has a card of its own.
    const places = held.visits.filter(
      v =>
        !v.moving &&
        !isStop(v) &&
        !held.moments.some(m => !m.between && Math.abs(m.t - v.t) < TURNS)
    );
    const turns = this.turns(held.moments, held.visits, places);
    // Partway through what you were doing, either is in it, where it happened.
    for (const turn of [...turns, ...places.map(v => this.fromVisit(v))]) {
      const of = nodes.find(
        n => n.nest === 'moment' && turn.t > n.t + TURNS && turn.t < n.end! - TURNS
      );
      if (of) {
        of.inside = [...of.inside, turn].sort((a, b) => a.t - b.t);
      } else {
        nodes.push(turn);
      }
    }
    // A turn goes before what starts then, as it's what came first.
    const order = (n: Node) => (n.turn ? 0 : n.nest === 'visit' ? 1 : 2);
    nodes.sort((a, b) => a.t - b.t || order(a) - order(b) || a.level - b.level);
    nodes = nodes.filter(n => n.t >= parent.t && n.t < parent.end!);
    const best = nodes.findIndex(n => n.level === parent.level && n.t === parent.hint);
    // One thing on its own needs no heading over it, until more of the day shows.
    const shown = nodes.flatMap((n, i) => (n.joins ? [] : [i]));
    if (parent.heads && shown.length === 1)
      nodes[shown[0]] = { ...nodes[shown[0]], date: parent.heads };
    parent.main = Math.max(0, best < 0 ? nodes.findIndex(n => !n.joins) : best);
    adopt(nodes, parent, parent.p0, parent.p1);
    all.set(parent.id, nodes);
    return nodes;
  }

  /**
   * Where a building or what you were doing starts or ends, a row on the line
   * saying so, the ones a minute or two apart as one. Where what you were doing
   * starts, its card says so until it opens, so a row that says only that waits.
   * `places` have a card, and whatever ended as you got there ends at it.
   */
  private turns(moments: Moment[], visits: Visit[], places: Visit[]): Node[] {
    const said: { t: number; words: string; waits?: boolean }[] = [];
    const there = (t: number) => places.some(p => Math.abs(p.t - t) < TURNS);
    for (const v of visits) {
      if (isStop(v)) {
        if (!there(v.t)) said.push({ t: v.t, words: `Stopped at ${v.name}` });
        continue;
      }
      if (!places.includes(v)) said.push({ t: v.t, words: v.moving ? v.name : `At ${v.name}` });
      if (v.end && !v.moving && !there(v.end)) said.push({ t: v.end, words: `Left ${v.name}` });
    }
    for (const m of moments) {
      // Over as it began, its card says all there is.
      if (m.between || m.end - m.t < SEC) continue;
      said.push({ t: m.t, words: `Start of ${m.title}`, waits: true });
      if (!there(m.end)) said.push({ t: m.end, words: `End of ${m.title}` });
    }
    said.sort((a, b) => a.t - b.t);
    const out: Node[] = [];
    for (const s of said) {
      const last = out.at(-1);
      if (last && s.t - last.t < TURNS) {
        last.title = `${last.title}, ${s.words[0].toLowerCase()}${s.words.slice(1)}`;
        if (!s.waits) delete last.joins;
        continue;
      }
      out.push(turnRow(s.t, s.words, clock(s.t), s.waits ? OPEN.moment : undefined));
    }
    return out;
  }

  private fromVisit(v: Visit): Node {
    return node({
      id: v.id,
      ...(v.action && { action: v.action }),
      nest: 'visit',
      t: v.t,
      ...(v.end && { end: v.end }),
      level: 5,
      kind: KINDS.indexOf('location'),
      title: v.name,
      when: clock(v.t),
      small: v.end ? '' : 'Here now',
      ...(v.end && { span: hours(v.t, v.end) }),
      ...(v.what && { sub: v.what }),
      inside: [],
      main: 0,
      height: HEIGHT.visit + (v.what ? 18 : 0),
      pictures: [],
    });
  }

  private fromMoment(m: Moment, runs: Node[]): Node {
    const photos = runs.filter(r => r.kind === 1).flatMap(r => r.pictures);
    const plain = runs.length === 0 && m.level > 3;
    return node({
      id: m.id,
      ...(m.action && { action: m.action }),
      ...(m.type && { type: m.type }),
      nest: 'moment',
      t: m.t,
      end: m.end,
      level: m.level,
      kind: 0,
      title: m.title,
      ...(m.place && { place: m.place }),
      ...(m.who && { who: m.who }),
      when: m.end > m.t ? clock(m.t) : timeOf(m.t),
      small: m.sub ?? '',
      ...(m.end - m.t >= MIN && { span: hours(m.t, m.end) }),
      // What else went on at the time isn't what it was.
      sub: '',
      inside: runs,
      main: 0,
      height: plain ? 48 : HEIGHT.moment,
      pictures: photos.slice(0, 4),
    });
  }

  private fromRun(r: Run, byId: Map<string, Item>, deep = 0): Node {
    const records = r.records.map(id => this.fromRecord(byId.get(id)!));
    const known = { ...(r.about && { about: r.about }), ...(r.who && { who: r.who }) };
    if (records.length === 1) return { ...records[0], ...known };
    const [first] = records;
    const closer = 2.6 ** deep;
    const inside = r.inside?.map(x => this.fromRun(x, byId, deep + 1)) ?? [...records];
    return node({
      id: r.id,
      nest: 'run',
      t: first.t,
      end: records.at(-1)!.t,
      level: 5,
      kind: r.kind,
      title: r.title,
      when: timeOf(first.t),
      small: r.who ? count(r.kind, records.length) : '',
      ...(records.at(-1)!.t - first.t >= MIN && { span: hours(first.t, records.at(-1)!.t) }),
      ...(r.sub && { sub: r.sub }),
      ...known,
      ...(r.counted && { counted: true }),
      ...(deep && { opensAt: [(14 * SEC) / closer, (8 * SEC) / closer] as const }),
      inside,
      main: 0,
      height: r.kind === 1 ? HEIGHT.run : HEIGHT.run - 8,
      pictures: r.kind === 1 ? records.slice(0, 5).map(n => n.item!) : [],
    });
  }

  private fromRecord(item: Item): Node {
    return node({
      ...item,
      nest: 'record',
      item,
      when: timeOf(item.t),
      small: '',
      inside: [],
      main: 0,
      height: item.kind === 1 ? PHOTO : HEIGHT.record,
      pictures: item.kind === 1 ? [item] : [],
    });
  }

  /** For a day with nothing better to call it by. */
  private things(day: number): string {
    let n = 0;
    for (let k = 0; k < FIRST_SENSOR; k++) n += this.store.countIn(day, day, k);
    return n ? `${n} ${n === 1 ? 'thing' : 'things'} recorded` : 'Only where you were';
  }

  private count(from: number, to: number): string {
    const n = (k: number) => this.store.countIn(from, to, k);
    return together([1, 2].map(k => (n(k) ? did(k, n(k)) : '')));
  }

  kids(n: Node): Node[] {
    return n.day === undefined ? n.inside : this.ofDay(n);
  }

  dayNode(day: number): Node | null {
    let list = this.roots;
    while (list.length > 0) {
      const n = list[holding(list, day * DAY + SEC)];
      if (n.day !== undefined) return n.day === day ? n : null;
      list = n.inside;
    }
    return null;
  }

  // ---- Finding things ----------------------------------------------------------

  /** Where to scroll to for a node: its most important part, all the way down. */
  key(n: Node): number {
    if (n.nest === 'talk' && this.scale < TALK_GOES[0] * 0.9) {
      const said = this.saidOn(n);
      if (said) return this.key(said);
    }
    const loaded = n.day === undefined ? n.inside : this.held(n);
    if (loaded.length > 0) return this.key(loaded[n.main]);
    // Just after it began, so the date is right even when nothing follows for months.
    const edge = Math.min(0.03 * (n.p1 - n.p0), 5 * MIN);
    return clamp(n.hint ?? n.p0, n.p0 + edge, n.p1 - edge);
  }

  /** The conversation itself, once its day is here. */
  private saidOn(talk: Node): Node | null {
    const day = Math.floor(talk.named! / DAY);
    const find = (list: Node[]): Node | null => {
      for (const n of list) {
        if (`talk-${n.id}` === talk.id) return n;
        const found = n.nest === 'moment' && find(n.inside);
        if (found) return found;
      }
      return null;
    };
    const siblings = talk.parent!.inside;
    for (let i = talk.index + 1; siblings[i]; i++) {
      if (siblings[i].nest === 'talk') continue;
      if (siblings[i].day !== day) break;
      const found = find(this.held(siblings[i]));
      if (found) return found;
    }
    return null;
  }

  /** Where the card for something is, or the card it's in until that opens. */
  middle(n: Node): number {
    let y = this.yAt(this.key(n));
    for (let at = n.parent; at; at = at.parent) {
      if (at.nest !== 'story' && at.nest !== 'trip') continue;
      const box = this.boxes.find(b => b.node === at);
      if (box) y = mix(box.y, y, box.open);
    }
    return y;
  }

  private held(n: Node): Node[] {
    const day = this.store.days.get(n.day!);
    return (day && this.made.get(day)?.get(n.id)) ?? [];
  }

  /** The same, for an event from a search or a thing from another look. */
  keyOf(item: Item): number {
    if (isNode(item)) return this.key(item);
    let list = this.roots;
    for (;;) {
      const same = list.find(n => n.id === item.id);
      if (same) return this.key(same);
      const n = list[holding(list, item.t)];
      if (n.day !== undefined && this.held(n).length === 0)
        return n.hint === item.t ? this.key(n) : clamp(item.t, n.p0 + 1, n.p1 - 1);
      const inside = n.day === undefined ? n.inside : this.held(n);
      if (inside.length === 0) return item.t;
      list = inside;
    }
  }

  /** What to call when something was: far out the year will do, once for all that's in it. */
  when(n: Node): string {
    if (n.repeat && !n.ends) return '';
    if (n.parent?.nest !== 'year' || this.headed > 0.5) return n.when;
    const d = new Date(n.named ?? n.t);
    const y = String(d.getUTCFullYear());
    // Between cards that only say the year, a row says which part of it.
    if (n.edge && this.there(n) < 0.5) return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${y}`;
    if (this.scale < GROWS[0] * 0.6) return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${y}`;
    if (n.parent.inside.findLast(x => x.level === 1) === n || n.level > 1) return y;
    return n.ends ? `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${y}` : '';
  }

  /** Scale at which a node has just opened. */
  opensAt(n: Node, height: number): number | null {
    const range = n.opensAt ?? OPEN[n.nest];
    return range && (n.inside.length > 0 || n.day !== undefined)
      ? (range[1] * USUAL) / height
      : null;
  }

  /** The nearest scale that way where nothing on the screen is only half open. Null if nothing is. */
  clear(dir: 1 | -1, height: number, slide: number): number | null {
    let best = dir > 0 ? Number.POSITIVE_INFINITY : 0;
    const go = (range: readonly [number, number]) => {
      best = dir > 0 ? Math.min(best, range[1] * 0.995) : Math.max(best, range[0] * 1.005);
    };
    const look = (box: Box) => {
      const { node, open, y } = box;
      if (y + box.height / 2 + slide < HEADER || y - box.height / 2 + slide > height) return;
      const range = node.opensAt ?? OPEN[node.nest];
      if (range && this.scale < range[0] && this.scale > range[1] && open > 0) go(range);
      box.kids.forEach(look);
    };
    this.boxes.forEach(look);
    if (this.scale < DAYS_OPEN[0] && this.scale > DAYS_OPEN[1]) go(DAYS_OPEN);
    return best > 0 && best < Number.POSITIVE_INFINITY ? (best * USUAL) / height : null;
  }

  /** What's open around a point on the screen, outermost first. */
  trail(y: number): Node[] {
    return this.frames
      .filter(f => f.top < y && f.bottom > y)
      .sort((a, b) => a.node.depth - b.node.depth)
      .map(f => f.node);
  }

  /**
   * What the dates beside the cards leave out, for the first of them from `y`
   * down: the day for times, the month for days, the year for the rest. Zoomed to
   * months or to days it always names one, by `otherwise` where there's nothing there.
   */
  dated(y: number, level: string, otherwise: number): { says: [string, string]; t: number } {
    const within = (list: Box[]): Box | undefined => {
      let first: Box | undefined;
      for (const b of list)
        if (b.there > 0.5 && b.y + b.height / 2 > y && (!first || b.y < first.y)) first = b;
      return first && first.open > 0.5 && first.kids.length > 0
        ? (within(first.kids) ?? first)
        : first;
    };
    const first = within(this.boxes)?.node;
    const inside = this.trail(y);
    const days = level === 'Day' || level === 'Hour' || level === 'Moment';
    const months = level === 'Month';
    if (!first && !days && !months) return { says: ['', ''], t: 0 };
    const t = first
      ? first.nest === 'month'
        ? first.end! - 1
        : (first.named ?? first.hint ?? first.t)
      : otherwise;
    // Above the next day's name it's still the one before.
    const day = inside.findLast(n => n.nest === 'day');
    const d = new Date(day ? day.day! * DAY : t);
    const year = inside.find(n => n.nest === 'year')?.title ?? String(d.getUTCFullYear());
    if (!days && !months && (first!.parent?.nest === 'year' || (this.headed < 0.5 && !day)))
      return { says: [year, ''], t };
    const month = MONTHS[d.getUTCMonth()];
    if (months || (!days && !day && this.scale > OPEN.day![0])) return { says: [month, year], t };
    const weekday = WEEKDAYS[d.getUTCDay()].slice(0, 3);
    return { says: [`${weekday} ${d.getUTCDate()} ${month.slice(0, 3)}`, year], t: d.getTime() };
  }

  /** As if on a screen of the usual height. */
  get zoomed(): number {
    return this.scale;
  }

  /** Where you were on each day that's open, each place once. */
  visits(): Visit[] {
    const seen = new Map<string, Visit>();
    const add = (n: Node) => {
      for (const v of (n.day !== undefined && this.store.days.get(n.day)?.visits) || [])
        seen.set(v.id, v);
    };
    const look = (box: Box) => {
      if (box.open > 0) add(box.node);
      box.kids.forEach(look);
    };
    this.frames.forEach(f => add(f.node));
    this.boxes.forEach(look);
    return [...seen.values()].sort((a, b) => a.t - b.t);
  }

  /** Everything that's open, outermost first. */
  spells(): Spell[] {
    // What runs off both ends of the screen has no end here, so it's given a far one.
    const out: Spell[] = this.frames
      .filter(f => isSpell(f.node))
      .map(f => ({
        node: f.node,
        top: Math.max(f.top, -FAR),
        bottom: Math.min(f.bottom, FAR),
        open: 1,
      }));
    const add = (box: Box) => {
      const { node, y, height, open } = box;
      if (box.kids.length === 0) {
        // With nothing recorded in it, it stays a card. It's in the lanes once the others are.
        const inLanes = node.nest === 'moment' ? ramp(this.scale, ...OPEN.moment!) : 0;
        if (inLanes) out.push({ node, top: y - height / 2, bottom: y + height / 2, open: inLanes });
        return;
      }
      if (isSpell(node)) out.push({ node, top: y - height / 2, bottom: y + height / 2, open });
      box.kids.forEach(add);
    };
    this.boxes.forEach(add);
    return out;
  }

  /** Everything that can be stopped at, in order. */
  stops(boxes = this.boxes): Box[] {
    const out: Box[] = [];
    const add = (box: Box) => {
      if (box.open > 0.5 && box.kids.length > 0) box.kids.forEach(add);
      // A time isn't one, unless it's a day whose things are still on their way.
      else if (box.there > 0.5 && (!box.node.mark || box.open > 0.5)) out.push(box);
    };
    boxes.forEach(add);
    return out;
  }

  /** The first thing to stop at past what's laid out, however far that is. */
  beyond(dir: 1 | -1): Node | null {
    let at = (dir > 0 ? this.boxes.at(-1) : this.boxes[0])?.node;
    while (at) {
      const siblings = at.parent ? this.kids(at.parent) : this.roots;
      let next = siblings[at.index + dir];
      if (!next) {
        at = at.parent ?? undefined;
        continue;
      }
      while (this.isFrame(next)) next = this.kids(next).at(dir > 0 ? 0 : -1)!;
      const found = this.stops([this.measure(next, 1)]).at(dir > 0 ? 0 : -1);
      if (found) return found.node;
      at = next;
    }
    return null;
  }

  // ---- Laying it out -------------------------------------------------------------

  /** How far a thing has joined in. Once a year has its heading, only what's in it can be missing. */
  there(n: Node): number {
    // Once its day is open, the conversation itself is there.
    if (n.nest === 'talk')
      return ramp(this.scale, ...n.joins!) * (1 - ramp(this.scale, ...TALK_GOES));
    if (n.joins) return ramp(this.scale, ...n.joins);
    if (n.parent?.nest !== 'year' || n.level === 1) return 1;
    const [from, to] =
      JOINS[n.nest === 'month' || n.level > 2 ? 'rest' : n.nest === 'trip' ? 'trip' : 'turning'];
    return ramp(this.scale, from, to);
  }

  /** How much of its room it has. Where something in a lane starts or ends, there's always a row. */
  private roomFor(n: Node): number {
    return n.edge && !this.whole ? 1 : this.there(n);
  }

  private tall(n: Node): number {
    if (n.edge && !this.whole) return mix(TURN, mix(this.row, n.height, this.grow), this.there(n));
    if (n.mark) return n.height;
    if (n.trace) return mix(TRACE, n.height, ramp(this.scale, ...JOINS.traces));
    return n.parent?.nest === 'year' ? mix(this.row, n.height, this.grow) : n.height;
  }

  private headOf(n: Node): number {
    if (n.nest === 'year') return YEAR_HEAD * this.headed;
    return MARK_HEAD * this.named(n);
  }

  /**
   * How far its name is over what's in it, once it's open, 0 to 1. The only thing
   * on a day has the date beside it, until it opens or the rest of the day joins it.
   */
  named(n: Node): number {
    if (!n.heads) return 0;
    const inside = n.day === undefined ? [] : this.held(n);
    const only = inside.find(x => x.date);
    if (!only) return 1;
    const rest = inside.length > 1 ? ramp(this.scale, ...JOINS.traces) : 0;
    return Math.max(rest, this.openness(only, 1));
  }

  private footOf(n: Node): number {
    return n.nest === 'run' ? FOOT : 0;
  }

  /** Room beside the first thing in a year, which has no heading when far out. */
  private lead(n: Node): number {
    return n.parent?.nest === 'year' && !n.index ? this.between(null, n) : 0;
  }

  private openness(n: Node, allowed: number): number {
    if (n.nest === 'year') return allowed && 1;
    const range = n.opensAt ?? OPEN[n.nest];
    if (!range || allowed <= 0 || (n.day === undefined && n.inside.length === 0)) return 0;
    const f = clamp(Math.log(range[0] / this.scale) / Math.log(range[0] / range[1]), 0, 1);
    return f * f * (3 - 2 * f) * allowed;
  }

  /** How much of a day has come. It fades in over a moment. */
  private arrived(n: Node): number {
    if (n.day === undefined) return 1;
    if (this.ofDay(n).length === 0) return this.store.days.has(n.day) ? 1 : 0;
    const age = (performance.now() - this.store.days.get(n.day)!.came) / 130;
    if (age < 1) this.opening = true;
    return clamp(age, 0, 1);
  }

  /** Nothing but a frame around what's in it. */
  private isFrame(n: Node): boolean {
    return this.openness(n, 1) === 1 && this.arrived(n) === 1 && this.kids(n).length > 0;
  }

  private measure(n: Node, allowed: number): Box {
    const there = this.there(n);
    const closed = this.tall(n) * this.roomFor(n);
    const open = this.openness(n, allowed);
    const here = open > 0 ? this.arrived(n) : 1;
    const box: Box = {
      node: n,
      open,
      there,
      height: closed,
      closed,
      y: 0,
      kids: [],
      at: [],
      full: 0,
      here,
    };
    if (open > 0 && this.kids(n).length > 0) {
      // What's inside waits until this is nearly open.
      const next = clamp((open - 0.8) / 0.2, 0, 1);
      let y = this.footOf(n);
      this.kids(n).forEach((kid, i, all) => {
        if (i) y += this.between(all[i - 1], kid);
        const k = this.measure(kid, next);
        box.kids.push(k);
        box.at.push(y + k.height / 2);
        y += k.height;
      });
      const full = y + this.headOf(n);
      box.at = box.at.map(at => full - at);
      box.full = full;
      box.height = mix(closed, full, open);
    }
    if (here < 1) box.height = mix(mix(closed, WAITING, open), box.height, here);
    return box;
  }

  private between(a: Node | null, b: Node): number {
    // A day with nothing to show has no room before it either, until it opens.
    const room = this.gap(a, b);
    return b.mark && !b.height ? room * this.openness(b, 1) : room;
  }

  private gap(a: Node | null, b: Node): number {
    if (b.nest === 'year') return 0;
    const quiet = a && this.silent(a, b) ? QUIET : 0;
    if (b.parent?.nest !== 'year') {
      const apart = a?.mark && b.mark ? mix(4, GAP, this.openness(b, 1)) : GAP;
      return apart * this.roomFor(b) + quiet;
    }
    // Each brings its own room with it as it joins in.
    const rest = ramp(this.scale, ...JOINS.rest);
    return mix(LINE_GAP, GAP, this.grow) * this.roomFor(b) + quiet * rest;
  }

  private silent(a: Node, b: Node): boolean {
    return b.t - (a.end ?? a.t) > (SILENCE[b.nest] ?? Number.POSITIVE_INFINITY);
  }

  /**
   * Lays out enough to fill the screen, outwards from what's at `focus`, which
   * lands on the line.
   */
  lay(focus: number, scale: number, line: number, height: number): void {
    this.raw = scale;
    this.scale = (scale * height) / USUAL;
    this.opening = false;
    this.quiet = [];
    const frames = new Map<Node, Frame>();
    const frame = (n: Node) => {
      let f = frames.get(n);
      if (!f)
        frames.set(
          n,
          (f = { node: n, top: Number.NEGATIVE_INFINITY, bottom: Number.POSITIVE_INFINITY })
        );
      return f;
    };
    // What mattered most is a card even this far out, as it is closer in. On a
    // screen tall enough, it all fits.
    const fits = (height - HEADER - 52) / this.lasting - LINE_GAP;
    this.row = this.whole ? clamp(fits, 15, 60) : clamp(fits, LIFE_CARD, 92);
    this.grow = ramp(this.scale, ...GROWS);
    this.headed = ramp(this.scale, ...HEADED);

    let list = this.roots;
    let here = list[holding(list, focus)];
    while (this.isFrame(here)) {
      frame(here);
      list = this.kids(here);
      here = list[holding(list, focus)];
    }
    const first = this.measure(here, 1);
    const boxes = first.there || first.height ? [first] : [];
    const reach = height + first.height + 300;

    let y = first.height / 2;
    let at = here;
    let ended = false;
    while (y < reach) {
      const siblings = at.parent ? this.kids(at.parent) : this.roots;
      let next = siblings[at.index + 1];
      if (next) {
        const gap = this.between(at, next);
        if (gap > QUIET) this.quiet.push({ y: y + gap / 2, ms: next.t - (at.end ?? at.t) });
        y += gap;
        while (this.isFrame(next)) {
          frame(next).top = y;
          y += this.footOf(next);
          [next] = this.kids(next);
          y += this.lead(next);
        }
        const box = this.measure(next, 1);
        box.y = y + box.height / 2;
        y += box.height;
        if (box.there || box.height) boxes.push(box);
        at = next;
      } else if (at.parent) {
        y += this.headOf(at.parent);
        frame(at.parent).bottom = y;
        at = at.parent;
      } else {
        ended = true;
        break;
      }
    }
    y = -first.height / 2;
    at = here;
    while (y > -reach) {
      const siblings = at.parent ? this.kids(at.parent) : this.roots;
      let next = siblings[at.index - 1];
      if (next) {
        const gap = this.between(next, at);
        if (gap > QUIET) this.quiet.push({ y: y - gap / 2, ms: at.t - (next.end ?? next.t) });
        y -= gap;
        while (this.isFrame(next)) {
          frame(next).bottom = y;
          y -= this.headOf(next);
          next = this.kids(next).at(-1)!;
        }
        const box = this.measure(next, 1);
        box.y = y - box.height / 2;
        y -= box.height;
        if (box.there || box.height) boxes.unshift(box);
        at = next;
      } else if (at.parent) {
        y -= this.lead(at) + this.footOf(at.parent);
        frame(at.parent).top = y;
        at = at.parent;
      } else break;
    }

    // Over, so now is at the top.
    for (const box of boxes) box.y = -box.y;
    for (const q of this.quiet) q.y = -q.y;
    for (const f of frames.values()) [f.top, f.bottom] = [-f.bottom, -f.top];
    this.knotP = [];
    this.knotY = [];
    for (const box of boxes) {
      this.settle(box);
      this.tie(box, 1);
    }
    if (ended && boxes.length > 0) this.upToNow(boxes.at(-1)!);
    this.boxes = boxes;
    this.frames = [...frames.values()].sort((a, b) => a.node.depth - b.node.depth);
    this.shift(line - this.yAt(focus));
  }

  /** After the last thing there is, now is close by however long ago that was. */
  private upToNow({ node, y, height }: Box): void {
    const { now } = this.store.o;
    const last = this.knotP.at(-1)!;
    if (last >= now) return;
    const top = Math.max(height / 2 - y, this.knotY.at(-1)!);
    const room = Math.min((now - last) / this.raw, QUIET * 2);
    this.knotP.push(now);
    this.knotY.push(top + room);
    const ms = now - (node.end ?? node.t);
    if (room > QUIET && ms > (SILENCE[node.nest] ?? DAY))
      this.quiet.push({ y: -(top + room / 2), ms });
  }

  /** Moves all of it down the screen. */
  shift(by: number): void {
    const move = (box: Box) => {
      box.y += by;
      box.kids.forEach(move);
    };
    this.boxes.forEach(move);
    this.knotY = this.knotY.map(k => k - by);
    for (const f of this.frames) {
      f.top += by;
      f.bottom += by;
    }
    for (const q of this.quiet) q.y += by;
  }

  /** The first thing that mattered, at the far end of the line. */
  get oldest(): number {
    return this.yAt(this.key(this.first));
  }

  /** The top of the last thing up to now, or now itself where that's higher. */
  newest(now: number): number {
    const last = this.boxes.findLast(b => b.node.t <= now);
    const y = this.yAt(now);
    return last ? Math.min(y, last.y - last.height / 2) : y;
  }

  /**
   * Where a time falls beside the cards: evenly down the card it's in. The
   * scroll gathers around each card's best part instead, which would squash
   * anything lasting into slivers.
   */
  beside(at: number): number {
    const { boxes } = this;
    // Until days open, what began on one has the whole of that day.
    const t = this.scale > OPEN.day![0] ? Math.floor(at / DAY) * DAY : at;
    const [first] = boxes;
    const last = boxes.at(-1)!;
    // On past what's there, as the line itself does.
    if (t < first.node.p0) return Math.max(this.yAt(t), first.y + first.height / 2);
    if (t >= last.node.p1) return Math.min(this.yAt(t), last.y - last.height / 2);
    const within = (list: Box[]): number => {
      // Where something starts or ends that has a row of its own, or a place its card, it's that.
      const turn = list.findLast(
        b =>
          (b.node.turn || b.node.nest === 'visit') &&
          b.there > 0.5 &&
          t >= b.node.t &&
          t - b.node.t < TURNS
      );
      if (turn) return turn.y;
      const box = list.findLast(b => b.node.p0 <= t) ?? list[0];
      const { p1 } = box.node;
      // A card is from when it began to when it ended. Before and after are the gaps beside it,
      // as the first thing in a day has the start of the day too.
      const { node } = box;
      const p0 = box.kids.length > 0 ? node.p0 : clamp(node.t, node.p0, p1 - 1);
      const to = box.kids.length === 0 && node.end && node.end > p0 ? Math.min(node.end, p1) : p1;
      const along = clamp(t - p0, 0, to - p0) / (to - p0);
      const even = box.y - box.height * (along - 0.5);
      return box.kids.length > 0 ? mix(even, within(box.kids), box.open) : even;
    };
    return within(boxes);
  }

  /** Where a closed box has each moment inside it: the best part in the middle. */
  private within(box: Box, spread = 1): [number, number][] {
    const { p0, p1 } = box.node;
    const key = this.key(box.node);
    const share = 0.02 * (p1 - p0);
    const out = (box.closed / 4) * spread;
    return [
      [Math.min(p0 + share, (p0 + key) / 2), box.y + out],
      [key, box.y],
      [Math.max(p1 - share, (p1 + key) / 2), box.y - out],
    ];
  }

  /**
   * What's inside takes up whatever room there is between the top and the bottom
   * of the card, from thin lines to whole cards, and never overlaps.
   */
  private settle(box: Box): void {
    const { kids, node, height, full, open } = box;
    if (kids.length === 0) return;
    const closed = this.within(box);
    const top = box.y - height / 2;
    const head = this.headOf(node);
    const foot = this.footOf(node);
    const by = clamp((height - head - foot) / Math.max(1, full - head - foot), 0, 1);
    const out = clamp(open * 4, 0, 1);
    kids.forEach((kid, i) => {
      kid.height *= by;
      kid.closed *= by;
      kid.y = mix(along(closed, this.key(kid.node)), top + head + (box.at[i] - head) * by, out);
      this.settle(kid);
    });
  }

  private tie(box: Box, spread: number): void {
    if (box.kids.length > 0) {
      for (const kid of box.kids) this.tie(kid, spread * box.open);
      return;
    }
    for (const [p, y] of this.within(box, spread)) {
      const lastP = this.knotP.at(-1) ?? Number.NEGATIVE_INFINITY;
      const lastY = this.knotY.at(-1) ?? Number.NEGATIVE_INFINITY;
      if (p <= lastP) continue;
      this.knotP.push(p);
      this.knotY.push(Math.max(-y, lastY + 0.001));
    }
  }

  /** Where a place in the scroll is on the screen. */
  yAt(p: number): number {
    const { knotP, knotY } = this;
    const n = knotP.length;
    const along = () => {
      if (p <= knotP[0]) return knotY[0] + (p - knotP[0]) / this.raw;
      if (p >= knotP[n - 1]) return knotY[n - 1] + (p - knotP[n - 1]) / this.raw;
      const i = holdingAt(knotP, p);
      return mix(knotY[i], knotY[i + 1], (p - knotP[i]) / (knotP[i + 1] - knotP[i]));
    };
    return -along();
  }

  /** And what's at a place on the screen. */
  tAt(y: number): number {
    const { knotP, knotY } = this;
    const n = knotP.length;
    const at = -y;
    if (at <= knotY[0]) return knotP[0] + (at - knotY[0]) * this.raw;
    if (at >= knotY[n - 1]) return knotP[n - 1] + (at - knotY[n - 1]) * this.raw;
    const i = holdingAt(knotY, at);
    return mix(knotP[i], knotP[i + 1], (at - knotY[i]) / (knotY[i + 1] - knotY[i]));
  }
}

/** What opens goes to the lanes, and is never a box around what it's made of. */
export const isSpell = (n: Node) =>
  n.nest === 'story' || n.nest === 'trip' || n.nest === 'moment' || n.nest === 'run';

/** Only headings: being in the same month is no reason to belong together. */
export const isCalendar = (n: Node) => n.nest === 'year' || n.nest === 'month' || n.nest === 'day';

/** Heights and sizes in a year, by how much a thing matters. */
const SIZE = {
  most: { height: 116, size: 24 },
  turning: { height: 92, size: 17.5 },
  trip: { height: 80, size: 16 },
};

/** 0 to 1 between two zooms, gently at both ends. */
export const ramp = (scale: number, from: number, to: number) => {
  const f = clamp(Math.log(from / scale) / Math.log(from / to), 0, 1);
  return f * f * (3 - 2 * f);
};

const isStop = (v: Visit) => !v.moving && v.end !== undefined && v.end - v.t < TURNS;
const isTrip = (item: Item) => item.id.startsWith('trip');
const shortDate = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
};

const monthAndYear = (t: number) => {
  const d = new Date(t);
  return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
};
/** How long, for what's counted in days and for what's counted in hours. */
const days = (t: number, end: number): Span => ({
  long: howLong(end - t),
  dates: end - t > DAY ? `${shortDate(t)} to ${shortDate(end - 1)}` : shortDate(t),
});
const hours = (t: number, end: number): Span => ({
  long: howLong(end - t),
  dates: `${clock(t)} to ${clock(end)}`,
});

const node = (n: Omit<Node, 'p0' | 'p1' | 'parent' | 'index' | 'depth' | 'leaves'>): Node => ({
  ...n,
  p0: 0,
  p1: 0,
  parent: null,
  index: 0,
  depth: 0,
  leaves: Math.max(
    1,
    n.inside.reduce((sum, kid) => sum + kid.leaves, 0)
  ),
});

/** A row on the line that only says what started or ended then. */
const turnRow = (
  t: number,
  title: string,
  when: string,
  joins?: readonly [from: number, to: number]
): Node =>
  node({
    id: `turn-${t}-${title}`,
    nest: 'record',
    t,
    level: 5,
    kind: 0,
    title,
    when,
    small: '',
    mark: true,
    turn: true,
    ...(joins && { joins }),
    inside: [],
    main: 0,
    height: TURN,
    pictures: [],
  });

/**
 * Gives each child its share of the parent's scroll: from when it began to when
 * the next one did, but always enough for what's inside it. Runs side by side
 * in time, like photos taken during a conversation, end up one after another.
 */
function adopt(nodes: Node[], parent: Node | null, p0: number, p1: number): void {
  if (nodes.length === 0) return;
  const n = nodes.length;
  const starts: number[] = [];
  nodes.forEach((kid, i) => {
    starts.push(i ? Math.max(kid.t, starts[i - 1] + nodes[i - 1].leaves * ROOM) : p0);
  });
  for (let i = n - 1; i > 0; i--)
    starts[i] = Math.min(starts[i], (i + 1 < n ? starts[i + 1] : p1) - nodes[i].leaves * ROOM);
  nodes.forEach((kid, i) => {
    kid.parent = parent;
    kid.index = i;
    kid.depth = parent ? parent.depth + 1 : 0;
    kid.p0 = starts[i];
    kid.p1 = i + 1 < n ? starts[i + 1] : p1;
    adopt(kid.inside, kid, kid.p0, kid.p1);
    if (parent?.day === undefined && kid.inside.length > 0) kid.main = mainOf(kid);
  });
}

/** The child that has the best event in it. */
function mainOf(n: Node): number {
  if (n.nest === 'moment' || n.nest === 'run') return 0;
  const best = n.pictures[0];
  if (!best) {
    const levels = n.inside.map((i): number => (i.mark ? 9 : i.level));
    return levels.indexOf(Math.min(...levels));
  }
  return holding(n.inside, best.t);
}

/** The last one that has begun by p, or the first. */
function holding(nodes: Node[], p: number): number {
  let lo = 0;
  let hi = nodes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (nodes[mid].p0 <= p) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function holdingAt(list: number[], p: number): number {
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid] <= p) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function firstIndex(days: number[], day: number): number {
  const i = days.findIndex(d => d >= day);
  return i < 0 ? days.length : i;
}

function along(points: [number, number][], p: number): number {
  if (p <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [p1, y1] = points[i];
    const [p0, y0] = points[i - 1];
    if (p <= p1) return mix(y0, y1, (p - p0) / (p1 - p0 || 1));
  }
  return points.at(-1)![1];
}
