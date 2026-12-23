import type { Overview, Topic } from './data/types.js';
import { LISTENED } from './data/verbs.js';
import type { Icon } from './icons.js';
import { LANES, lasted, laneOf, type Kind } from './lanes.js';
import {
  DAYS_OPEN,
  DAY_OPENS,
  HEAD_AT,
  isSpell,
  ramp,
  type Box,
  type Nest,
  type Node,
  type Spell,
} from './nest.js';
import { DAY, HOUR, MONTHS, clock, howLong } from './time.js';

/**
 * What you were in the middle of, beside the line. Which lane each kind of thing
 * is in, and what's in front, is in lanes.ts.
 */

export interface Strand {
  key: string;
  kind: Kind;
  /** What it is, when that says more than its kind. */
  icon?: Icon;
  /** Its lane's place across the page. */
  lane: number;
  /** Its place in what its lane holds: the deeper one is shorter, and in front. */
  depth: number;
  name: string;
  /** More about it, the one that says most first. */
  says: string[];
  top: number;
  bottom: number;
  /** How far it has turned from a card into this, 0 to 1. */
  grown: number;
  alpha: number;
  /** It was a card, and this is the lane that card goes to. */
  wasCard: boolean;
  /** When it was. */
  from: number;
  to: number;
  /** It's still going on. */
  now?: boolean;
  /** Where it started and ended, to go to. */
  first: Node | null;
  last: Node | null;
  /** Left or right half, where two of a kind run at once. */
  half?: 0 | 1;
}

/** The stages of something show between these, in ms per pixel. */
const STAGES = [1.3 * DAY, 15 * HOUR] as const;

const day = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
};
const list = (...says: (string | undefined | false)[]) => says.filter(Boolean) as string[];

/** The first day of a trip or a story, whether or not it has a card. */
function firstDay(n: Node): Node {
  const [first] = n.inside;
  return first.nest === 'month' && first.inside.length > 0 ? firstDay(first) : first;
}

/** Whether one is somewhere inside the other. */
function within(n: Node, of: Node): boolean {
  for (let at = n.parent; at; at = at.parent) if (at === of) return true;
  return false;
}

/** The first that's a card, as a quiet day is only a mark. */
function cardIn(node: Node, inside: Node[]): Node {
  for (const n of inside) {
    if (!n.mark) return n;
    if (n.nest !== 'month') continue;
    const found = cardIn(n, inside[0].t > inside.at(-1)!.t ? [...n.inside].reverse() : n.inside);
    if (found !== n) return found;
  }
  return node;
}

/** The least there is between two things on the line, from middle to middle. */
const MARGIN = 28;

/** How far down everything on the line is, from the top. */
function markers(nest: Nest): number[] {
  const out: number[] = [];
  const named = (n: Node, top: number) => {
    if (n.heads && (n.nest === 'day' || n.nest === 'month') && nest.named(n) > 0.5)
      out.push(top + HEAD_AT);
  };
  const add = (box: Box) => {
    if (box.there <= 0.5) return;
    if (box.open > 0.5 && box.kids.length > 0) {
      named(box.node, box.y - box.height / 2);
      box.kids.forEach(add);
      // A quiet day has nothing to see there.
    } else if (!box.node.mark || (box.node.when && box.height > 16)) out.push(box.y);
  };
  nest.frames.forEach(f => named(f.node, f.top));
  nest.boxes.forEach(add);
  return out.sort((a, b) => a - b);
}

/** Everything in the lanes between two heights, from where it's laid out this frame. */
export function strands(
  nest: Nest,
  o: Overview,
  above: number,
  below: number,
  /** How far each lane is there at this zoom. */
  shown: number[] = []
): Strand[] {
  const out: Strand[] = [];
  type Given = 'key' | 'kind' | 'name' | 'top' | 'bottom' | 'from' | 'to';
  const add = (s: Partial<Strand> & Pick<Strand, Given>) => {
    const lane = laneOf(s.kind);
    if (lane < 0) return;
    const there = shown[lane] ?? 1;
    const { top, bottom } = s;
    if (!there || bottom < above || top > below) return;
    const depth = LANES[lane].holds.indexOf(s.kind);
    out.push({
      says: [],
      grown: 1,
      wasCard: false,
      first: null,
      last: null,
      ...s,
      alpha: (s.alpha ?? 1) * there,
      lane,
      depth,
    });
  };
  const { zoomed } = nest;

  const staged = ramp(zoomed, ...STAGES);
  for (const c of o.chapters) {
    const { kind } = c;
    const lane = laneOf(kind);
    if (lane < 0) continue;
    const { start, end } = nest.edges.get(c)!;
    const top = end ? nest.middle(end) : nest.beside(c.end ?? o.now);
    const bottom = start ? nest.middle(start) : nest.beside(c.t);
    if (bottom < above || top > below) continue;
    const shown = c.parts ? Math.max(0, 1 - staged * 2) : 1;
    if (shown)
      add({
        key: `${kind}-${c.t}`,
        kind,
        name: c.title,
        says: list(c.sub && `${c.sub}. ${lasted(c)}`, c.sub, lasted(c)),
        top,
        bottom,
        alpha: shown,
        from: c.t,
        to: c.end ?? o.now,
        now: !c.end,
        first: start ?? null,
        last: end ?? null,
      });
    if (shown === 1) continue;
    c.parts!.forEach((part, i, all) => {
      const next = all[i + 1];
      const at = (p: typeof part) => {
        const on = nest.starts.get(p);
        return on ? nest.middle(on) : nest.beside(p.t);
      };
      const since = `Since ${day(part.t)} ${new Date(part.t).getUTCFullYear()}`;
      add({
        key: `${kind}-${c.t}-${i}`,
        kind,
        name: part.title,
        says: list(part.sub && `${part.sub}. ${since}`, part.sub, since),
        top: next ? at(next) : top,
        bottom: i ? at(part) : bottom,
        alpha: Math.max(0, staged * 2 - 1),
        from: part.t,
        to: next?.t ?? c.end ?? o.now,
        now: !next && !c.end,
        first: nest.starts.get(part) ?? null,
        last: (next ? nest.starts.get(next) : end) ?? null,
      });
    });
  }

  const came = ramp(zoomed, ...DAYS_OPEN);
  if (came)
    for (const topic of o.topics) {
      const all = nest.talks.get(topic)!;
      const [first] = all;
      const last = all.at(-1);
      if (!last) continue;
      const beside = o.topics.filter(
        x => x !== topic && x.t < topic.end && topic.t < x.end
      ) as Topic[];
      add({
        key: topic.id,
        kind: 'topic',
        name: topic.title,
        says: list(topic.sub, `${day(topic.t)} to ${day(topic.end)}`),
        top: nest.middle(last),
        bottom: nest.middle(first),
        grown: came,
        from: topic.t,
        to: topic.end,
        first,
        last,
        ...(beside.length > 0 && { half: beside.some(x => x.t < topic.t) ? 1 : 0 }),
      });
    }

  // Close in, which building you were in, from a location app, in front of home or the trip.
  const near = ramp(zoomed, ...DAY_OPENS);
  const visits = near ? nest.visits() : [];
  if (visits.length > 0) {
    const stops = nest.stops().map(b => b.node);
    for (const v of visits) {
      const to = v.end ?? o.now;
      const mine = stops.filter(n => n.t >= v.t && n.t < to);
      const times = `${clock(v.t)} to ${v.end ? clock(v.end) : 'now'}`;
      const long = howLong(to - v.t);
      add({
        key: v.id,
        kind: 'building',
        name: v.name,
        says: v.moving
          ? list(v.what && `${long} ${v.what}`, long)
          : list(v.what && `${v.what}, ${times}`, times),
        top: nest.beside(to),
        bottom: nest.beside(v.t),
        grown: near,
        from: v.t,
        to,
        now: !v.end,
        first: mine[0] ?? null,
        last: mine.at(-1) ?? null,
      });
    }
  }

  const cards = nest.stops().map(b => b.node);
  // Once open, what you did runs to the rows that say where it started and ended,
  // and a conversation from its first message to its last.
  for (const spell of nest.spells()) {
    const { node, open } = spell;
    const to = (from: number, y: number) => from + (y - from) * open;
    if (node.nest === 'moment')
      opened({
        ...spell,
        top: to(spell.top, nest.beside(node.end!)),
        bottom: to(spell.bottom, nest.beside(node.t)),
      });
    else if (node.nest === 'run') {
      // What's on the line from it, however far open it is.
      const mine = cards.filter(n => within(n, node));
      const first = mine[0] ?? cardIn(node, node.inside);
      const last = mine.at(-1) ?? cardIn(node, [...node.inside].reverse());
      opened({
        ...spell,
        top: to(spell.top, nest.middle(last)),
        bottom: to(spell.bottom, nest.middle(first)),
      });
    } else {
      // Its own row for its end, which another at the same time mustn't take.
      const close = nest.boxes.find(b => b.node.endOf === node.id && b.there > 0.5);
      opened({
        ...spell,
        top: to(spell.top, close ? close.y : nest.beside(node.end!)),
        bottom: to(spell.bottom, nest.middle(firstDay(node))),
      });
    }
  }

  // Every card that lasts has its bar too, from its dot to where it ended, and
  // the bar is still the card's: it doesn't move or grow out of it.
  const had = new Set(out.map(s => s.key));
  for (const box of nest.stops()) {
    const { node } = box;
    if (!isSpell(node) || !node.end || node.end <= node.t || had.has(node.id)) continue;
    const from = out.length;
    opened({ node, top: nest.beside(node.end), bottom: box.y, open: 1 });
    for (const s of out.slice(from)) s.wasCard = false;
  }

  // An end with nothing on the line for it goes to what's nearest, or has room of its own.
  const marks = markers(nest);
  const placed: number[] = [];
  const place = (y: number) => {
    const taken = placed.find(at => Math.abs(at - y) < MARGIN);
    const [over, under] = [
      Math.max(...marks.filter(m => m <= y + 1)),
      Math.min(...marks.filter(m => m > y + 1)),
    ];
    if (y - over < 1.5) return over;
    if (under - over < MARGIN * 2) return y - over < under - y ? over : under;
    if (taken !== undefined) return taken;
    const at = Math.min(Math.max(y, over + MARGIN), under - MARGIN);
    placed.push(at);
    return at;
  };
  for (const s of out) {
    // What's opening goes there as it opens.
    const by = s.wasCard ? s.grown : 1;
    if (!s.now) s.top += (place(s.top) - s.top) * by;
    s.bottom += (place(s.bottom) - s.bottom) * by;
  }

  return out.sort((a, b) => a.depth - b.depth);

  function opened({ node, top, bottom, open }: Spell): void {
    const { nest: kind, inside } = node;
    const base = {
      top,
      bottom,
      grown: open,
      from: node.t,
      to: node.end!,
      first: cardIn(node, inside),
      last: cardIn(node, [...inside].reverse()),
    };
    const name = node.name ?? node.title;
    const long = howLong(node.end! - node.t);
    switch (kind) {
      case 'story': {
        const says = list(node.sub && `${node.sub}. ${long}`, node.sub, long);
        add({ ...base, key: node.id, kind, name, says, wasCard: true });

        break;
      }
      case 'trip': {
        const dates = `${day(node.t)} to ${day(node.end! - 1)}`;
        const says = list(node.sub && `${node.sub}, ${dates}`, dates, long);
        add({ ...base, key: node.id, kind, name, says, wasCard: true });

        break;
      }
      case 'moment': {
        const { place, who, small } = node;
        const times = `${clock(node.t)} to ${clock(node.end!)}`;
        // With no lane for who you were with, it's part of what you did.
        const alone = laneOf('company') < 0;
        const says = list(alone && who && `With ${who}, ${small ?? long}`, small, long);
        add({
          ...base,
          key: node.id,
          kind: 'activity',
          icon: node.type,
          name,
          says,
          wasCard: true,
        });
        if (place && visits.length === 0)
          add({
            ...base,
            key: `${node.id}-at`,
            kind: 'place',
            name: place,
            says: [times],
          });
        if (who)
          add({
            ...base,
            key: `${node.id}-with`,
            kind: 'company',
            name: who,
            says: [name],
          });

        break;
      }
      default:
        if (node.parent?.nest !== 'run') {
          const { kind: of, who } = node;
          const how = of === 2 ? 'By message' : of === 4 ? 'By email' : '';
          const music = of === 5 && name.startsWith(LISTENED);
          const named = !node.counted || music;
          // Where who it's with and what it's about share a lane, one with a name says both.
          const both = named && laneOf('conversation') === laneOf('session');
          const talk = who && how ? `${how} with ${who}` : '';
          if (who && how && !both)
            add({
              ...base,
              key: `${node.id}-with`,
              kind: 'conversation',
              name: who,
              says: list(node.end! - node.t > 60_000 && `${how}, for ${long}`, how),
              wasCard: Boolean(node.counted),
            });
          if (!named) return;
          const parts = inside
            .filter(x => x.nest === 'run')
            .map(x => x.title)
            .join(', ');
          add({
            ...base,
            key: node.id,
            kind: 'session',
            name: music ? 'Music' : name,
            says: music ? [name.slice(LISTENED.length)] : list(both && talk, parts, node.sub),
            wasCard: true,
          });
        }
    }
  }
}
