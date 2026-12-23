import type { Strand } from './context.js';
import { drawIcon, iconOfLane } from './icons.js';
import { HEADER } from './lanes.js';
import { look } from './look.js';
import type { TextFit } from './text.js';

/**
 * Draws what you were in the middle of, on the other side of the line from the
 * cards. Each is a card too, as tall as it was long, and held to the line where
 * it started and where it ended. Names read down them from the top.
 */

export interface LaneColors {
  /** A box, as red, green and blue: a card with a little of the lane's colour. */
  fill: number[];
  words: string;
  line: string;
  /** On the map, under the pointer and away from where you are. */
  lit: string;
  far: string;
  /** On the line, strong enough to hold its own there. */
  pin: string;
  /** Its bar while you're in it and while you aren't, and the words on that. */
  solid: number[];
  tint: number[];
  ink: number[];
}

/**
 * How what's in a lane meets the line at its start and end: a box all the way out to
 * it, or a lane that bends round at both ends and runs to its markers.
 */
export type Ends = 'boxes' | 'rounded';

export interface BlockScene {
  ctx: CanvasRenderingContext2D;
  text: TextFit;
  height: number;
  ink: string;
  ground: string;
  lanes: LaneColors[];
  /** Where each lane is across, and how wide, which is none where it's gone at this zoom. */
  columns: Column[];
  /** What's in them starts and ends on the line, so it's held to it there. */
  held: boolean;
  /** How it's held there. */
  ends: Ends;
  /** The room for the lanes, which the row slides along under. */
  room: { left: number; right: number };
  /** The cards, which a block comes from when it opens. */
  cards: { left: number; width: number };
  /** The line with the dates on it. */
  spine: number;
  /** Where you are. */
  at: number;
  /** The one the pointer is on, and how far it has lit up. */
  lit: Strand | null;
  litBy: number;
}

export interface Column {
  x: number;
  wide: number;
}

/** A time written beside the line, and where it is. */
export interface Label {
  y: number;
  /** Half as tall as its words. */
  half: number;
  left: number;
  right: number;
  /** Something in a lane runs into it. */
  tag?: boolean;
}

/** How a date looks when something in a lane runs into it. */
export interface Tag {
  fill: string;
  words: string;
  alpha: number;
}

/** An icon on the line, by its middle and half its size. */
export interface Mark {
  y: number;
  half: number;
}

interface Piece {
  /** From where it ended and where it started to its bar. */
  gaps: [top: number, bottom: number];
  strand: Strand;
  /** Where its box went, once it's drawn. */
  shape?: {
    top: number;
    bottom: number;
    right: number;
    up: boolean;
    down: boolean;
    r: number;
    alpha: number;
    by: number;
  };
  x: number;
  wide: number;
  top: number;
  bottom: number;
  /** Where it starts and ends this frame, all of it, as far as it has grown. */
  whole: [top: number, bottom: number];
}

const saysFont = () => `400 14px ${look.family}`;
/** Between two blocks in one lane. */
const GAP = 2.5;
const PAD = 10;
/**
 * A box is part way to a card, so one inside another is nearer the cards,
 * and nearer still under the pointer. Its edge is fainter than the line.
 */
const WASH = 0.45;
const WASH_LIT = 0.9;
const RIM = 0.5;
const ROUND = 7;
/**
 * Where a lane bends to its marker: how thick it is there, as it comes in to the
 * middle of it, how far either side of the middle two are when one thing follows
 * another, the bend on its outside and its inside, and the room around whatever
 * it goes behind.
 */
const SPLIT = 3;
const ARM = 5;
const OUTSIDE = 24;
const INSIDE = 22;
const APART = 4;
/** Half as thick as the line, which it runs up to. */
const LINE = 4;
/** An edge stops this far from the line, at the dot there, and this far either side of a time it meets. */
const DOT = 7;
const LABEL = 8;
const LABEL_GAP = 5;
/** How big the icon at the top of each is, and the room under it. */
const ICON = 15;
const ICON_GAP = 7;
/** Narrower than this there's no room for a name. */
const NAMED = 18;
/** A bar gets its full colour over this far, as it comes to where you are. */
const NEARS = 36;
const blend = (a: number[], b: number[], f: number) =>
  `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * f)).join(',')})`;

/** How far it has got into its lane. */
const there = (s: Strand) => clamp((s.grown - 0.6) / 0.4, 0, 1);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, f: number) => a + (b - a) * f;

export class Blocks {
  private pieces: Piece[] = [];
  private last: BlockScene | null = null;
  /** Where each name is, for the checks. */
  names: { key: string; lane: number; top: number; bottom: number; named: boolean }[] = [];
  /** What starts or ends on the screen, and how far down that is. */
  ends: { y: number; lane: number; t: number; tag?: Tag }[] = [];

  /** The thing at a point on the screen. */
  under(x: number, y: number): Strand | null {
    const found = this.pieces.findLast(
      p => x >= p.x - 1 && x <= p.x + p.wide + 1 && y >= p.top - GAP && y <= p.bottom + GAP
    );
    return found?.strand ?? null;
  }

  draw(scene: BlockScene, strands: Strand[]): void {
    this.last = scene;
    this.pieces = this.cut(scene, strands);
    const { ctx, room, height } = scene;
    ctx.save();
    ctx.beginPath();
    ctx.rect(room.left, HEADER, scene.spine - room.left, height + 20);
    ctx.clip();
    // Outer first, so what's inside it is over it.
    const outer = [...this.pieces].sort((a, b) => a.strand.lane - b.strand.lane);
    for (const p of outer) this.block(scene, p);
    this.names = [];
    for (const p of this.pieces) this.name(scene, p);
    ctx.restore();
    this.joins(scene);
  }

  /** What's in front hides what's behind it, so a trip leaves two ends of home showing. */
  private cut({ columns, cards, height, room, ends }: BlockScene, strands: Strand[]): Piece[] {
    const out: Piece[] = [];
    /** A card keeps its height on the way. Anything else opens out from its middle. */
    const tall = (s: Strand, by: number): [number, number] => {
      const half = ((s.bottom - s.top) / 2) * by;
      const middle = (s.top + s.bottom) / 2;
      return [middle - half, middle + half];
    };
    // Where one thing ends as another starts.
    const starts = strands.map(s => tall(s, s.wasCard ? 1 : there(s))[1]);
    const stops = strands.map(s => (s.now ? Number.NaN : tall(s, s.wasCard ? 1 : there(s))[0]));
    const shared = (y: number) =>
      starts.some(t => Math.abs(t - y) < 1.5) && stops.some(t => Math.abs(t - y) < 1.5);
    for (const s of strands) {
      const [top, bottom] = tall(s, s.wasCard ? 1 : there(s));
      // Its bend comes in to the middle of the marker, or beside the next thing's.
      const gaps: Piece['gaps'] =
        ends === 'rounded'
          ? [shared(top) ? SPLIT : -ARM / 2, shared(bottom) ? SPLIT : -ARM / 2]
          : [GAP, GAP];
      const by = ends === 'rounded' ? APART : GAP;
      let left: [number, number][] = [[top + gaps[0], bottom - gaps[1]]];
      for (const over of strands) {
        if (over.lane !== s.lane || over.depth <= s.depth || over.alpha < 1) continue;
        // It makes room for what's coming once that's nearly there.
        const [a, b] = tall(over, there(over));
        if (b - a < 4) continue;
        left = left.flatMap(([from, to]): [number, number][] =>
          b + by <= from || a - by >= to
            ? [[from, to]]
            : [
                [from, a - by],
                [b + by, to],
              ]
        );
      }
      const { x, wide } = columns[s.lane];
      // Out of the room the row of lanes has slid along under.
      if (wide < 1 || x + wide <= room.left || x >= room.right) continue;
      let mine = x;
      let across = wide;
      if (s.half !== undefined) {
        across = (wide - 3) / 2;
        mine += s.half * (across + 3);
      }
      if (s.wasCard && s.grown < 1) {
        // A card on its way to its lane.
        const f = 1 - (1 - s.grown) ** 3;
        mine = mix(cards.left, mine, f);
        across = mix(cards.width, across, f);
      }
      for (const [from, to] of left)
        if (to - from > 1.5 && to > HEADER + 4 && from < height + 20)
          out.push({
            strand: s,
            gaps,
            x: mine,
            wide: across,
            top: from,
            bottom: to,
            whole: [top, bottom],
          });
    }
    // What's on its way goes behind what's there already.
    const coming = (p: Piece) => (p.strand.wasCard && p.strand.grown < 1 ? 0 : 1);
    return out.sort((a, b) => coming(a) - coming(b));
  }

  /** Which of its ends are on the line, and not only where something in front of it or the screen cuts it off. */
  private endsOf(
    { height }: BlockScene,
    { strand: s, top, bottom, whole, gaps }: Piece
  ): { up: boolean; down: boolean } {
    // Held at both ends always, even on its way in or out, wherever its ends are then.
    const on = (y: number) => y > HEADER && y < height + 20;
    const [first, last] = whole;
    return {
      up: !s.now && Math.abs(top - first - gaps[0]) < 1 && on(first),
      down: Math.abs(bottom - last + gaps[1]) < 1 && on(last),
    };
  }

  /**
   * The edge of each thing runs on from its ends to the line, so it's held there
   * at both, as a card is at its one. The line has a dot for each.
   */
  private joins(scene: BlockScene): void {
    this.ends = [];
    if (!scene.held) return;
    // Last, as the marker is for what starts there when something else ends there too.
    const starts: typeof this.ends = [];
    for (const p of this.pieces) {
      const { up, down } = this.endsOf(scene, p);
      const { lane } = p.strand;
      const near = Math.max(p.shape?.by ?? 0, this.nearness(p));
      const { tint, solid, ink } = scene.lanes[lane];
      const tag =
        scene.ends === 'rounded'
          ? {
              fill: blend(tint, solid, near),
              words: blend(ink, look.onLane, near),
              alpha: p.strand.alpha,
            }
          : undefined;
      if (up) this.ends.push({ y: p.whole[0], lane, t: p.strand.to, tag });
      if (down) starts.push({ y: p.whole[1], lane, t: p.strand.from, tag });
    }
    this.ends.push(...starts);
  }

  /** Along at one height, but never through a time or another bar. */
  private line(from: number, to: number, y: number, dates: Label[]): void {
    const { ctx } = this.last!;
    const words = [
      ...dates.filter(d => Math.abs(d.y - y) < LABEL),
      ...this.pieces
        .filter(p => p.x > from && p.whole[0] + 2 < y && y < p.whole[1] - 2)
        .map(p => ({ left: p.x + LABEL_GAP, right: p.x + p.wide - LABEL_GAP })),
    ].sort((a, b) => a.left - b.left);
    const draw = (end: number) => {
      ctx.moveTo(from, y);
      ctx.lineTo(end, y);
    };
    for (const { left, right } of words) {
      if (right <= from || left >= to) continue;
      if (left - LABEL_GAP > from) draw(left - LABEL_GAP);
      from = Math.max(from, right + LABEL_GAP);
    }
    if (to > from) draw(to);
  }

  /**
   * A box from its lane to the line, from where it started to where it ended,
   * so what's to the right of it, and was going on in it, is inside it. Where
   * an end isn't on the screen, or something in front of it cuts it off, it
   * has no edge there. Under the pointer, it's washed deeper.
   */
  private block(scene: BlockScene, p: Piece): void {
    const { ctx, lanes, lit, litBy, spine, cards, ends } = scene;
    const { strand: s, x } = p;
    // Out to the line, or in its lane with only its arms or its rail there.
    const reach = ends === 'boxes' ? spine : x + p.wide;
    const { up, down } = this.endsOf(scene, p);
    const by = lit?.key === s.key ? litBy : 0;
    const bent = ends === 'rounded';
    const top = up && !bent ? p.whole[0] : p.top;
    const bottom = down && !bent ? p.whole[1] : p.bottom;
    const alpha = s.alpha * (s.wasCard ? mix(0.25, 1, s.grown) * clamp(s.grown * 8, 0, 1) : 1);
    // A card on its way to its lane has its right edge on the way from the card's.
    const f = s.wasCard && s.grown < 1 ? 1 - (1 - s.grown) ** 3 : 1;
    const right = mix(cards.left + cards.width, reach, f);
    const wide = right - x;
    const tall = bottom - top;
    if (wide < 1 || tall < 1) return;
    const r = Math.min(ROUND, tall / 2, wide / 2);
    p.shape = { top, bottom, right, up, down, r, alpha, by };
    // A lane that bends is all one colour, and has no box around it.
    ctx.globalAlpha = bent ? 0 : alpha * mix(WASH, WASH_LIT, by);
    ctx.fillStyle = `rgb(${lanes[s.lane].fill.join(',')})`;
    ctx.beginPath();
    // Its corners by the line are round, unless its top and bottom go on to the line.
    const inLane = ends !== 'boxes';
    ctx.roundRect(x, top, wide, tall, [
      up ? r : 0,
      inLane && up ? r : 0,
      inLane && down ? r : 0,
      down ? r : 0,
    ]);
    ctx.fill();
    // The thing itself, solid in its lane from when it started to when it ended.
    ctx.globalAlpha = alpha * (s.wasCard ? clamp(s.grown * 3 - 2, 0, 1) : 1);
    ctx.fillStyle = blend(lanes[s.lane].tint, lanes[s.lane].solid, Math.max(by, this.nearness(p)));
    ctx.beginPath();
    const from = up && !bent ? top + 1 : top;
    const round = Math.min(ROUND, tall / 2, p.wide / 2);
    // It turns towards the line, so only its far side is round.
    const turn = Math.min(OUTSIDE, tall / 2, p.wide - 4);
    const cut = Math.min(4, round);
    ctx.roundRect(x, from, p.wide, Math.max(1, (down && !bent ? bottom - 1 : bottom) - from), [
      ...(bent
        ? s.wasCard && s.grown < 1
          ? [round]
          : [up ? turn : cut, up ? 0 : cut, down ? 0 : cut, down ? turn : cut]
        : [up ? round : 0, up ? round : 0, down ? round : 0, down ? round : 0]),
    ]);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** How far you're in it, 0 to 1. */
  private nearness({ top, bottom }: Piece): number {
    const { at } = this.last!;
    return clamp(1 - Math.max(top - at, at - bottom, 0) / NEARS, 0, 1);
  }

  /**
   * The edges of the boxes, after the dates, so an edge stops either side of
   * the time it ends at, and at the dot on the line for it. It's open at the
   * line and wherever it doesn't end.
   */
  rims(dates: Label[], marks: Mark[] = []): void {
    if (!this.last) return;
    const { ctx, lanes, height, room, spine, ends } = this.last;
    if (ends === 'rounded') {
      this.bends(dates, marks);
      for (const p of this.pieces) this.beside(p, dates);
      ctx.globalAlpha = 1;
      return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(room.left, HEADER, spine - room.left, height);
    ctx.clip();
    ctx.lineWidth = 1;
    for (const { strand: s, x, shape } of this.pieces) {
      if (!shape) continue;
      const { top, bottom, right, up, down, r, alpha, by } = shape;
      ctx.strokeStyle = lanes[s.lane].line;
      ctx.globalAlpha = alpha * mix(RIM, 1, by);
      const l = x + 0.5;
      ctx.beginPath();
      if (up) {
        ctx.moveTo(l + r, top + 0.5);
        ctx.arcTo(l, top + 0.5, l, top + r, r);
      } else ctx.moveTo(l, top);
      ctx.lineTo(l, down ? bottom - r : bottom);
      if (down) ctx.arcTo(l, bottom - 0.5, l + r, bottom - 0.5, r);
      const end = Math.min(right, spine - DOT);
      if (up) this.line(l + r, end, top + 0.5, dates);
      if (down) this.line(l + r, end, bottom - 0.5, dates);
      ctx.stroke();
    }
    ctx.restore();
    for (const p of this.pieces) this.beside(p, dates);
    ctx.globalAlpha = 1;
  }

  /**
   * Each end of a lane bends round and runs to the middle of its marker on the
   * line, by way of the date for it. Where one thing follows another, the two come in
   * side by side with a little room between. It goes behind the lanes nearer the line.
   */
  private bends(dates: Label[], marks: Mark[]): void {
    const { ctx, lanes, room, spine, height } = this.last!;
    const inner = [...this.pieces].sort((a, b) => a.strand.lane - b.strand.lane);
    for (const p of inner) {
      const { shape, x, wide, strand: s } = p;
      if (!shape || (s.wasCard && s.grown < 1)) continue;
      const { top, bottom, up, down, alpha, by } = shape;
      if (!up && !down) continue;
      const side = x + wide;
      const thick = Math.min(ARM, (bottom - top) / 3);
      const most = Math.min(INSIDE, (bottom - top) / (up && down ? 2 : 1) - thick, spine - side);
      for (const [has, y, into] of [
        [up, top, 1],
        [down, bottom, -1],
      ] as const) {
        if (!has || spine - side < 4) continue;
        // It has only the room there is before the next lane.
        const next = this.pieces.filter(
          q => q.x > x && q.top - APART < y + INSIDE && y - INSIDE < q.bottom + APART
        );
        const round = clamp(Math.min(...next.map(q => q.x - APART - side)), 0, most);
        const [from, to] = into > 0 ? [y, y + thick + round] : [y - thick - round, y];
        const near = (a: number, b: number) => a < to && from < b;
        ctx.save();
        ctx.beginPath();
        ctx.rect(room.left, HEADER, spine - room.left, height);
        ctx.clip();
        for (const q of this.pieces)
          if (q.x > x && near(q.top - APART, q.bottom + APART))
            this.without(
              q.x - APART,
              q.top - APART,
              q.wide + APART * 2,
              q.bottom - q.top + APART * 2
            );
        for (const d of dates)
          if (d.right > side && near(d.y - d.half, d.y + d.half))
            this.without(
              d.left - (d.tag ? 0 : LABEL_GAP),
              d.y - d.half,
              d.right - d.left + (d.tag ? 0 : LABEL_GAP * 2),
              d.half * 2,
              d.tag ? d.half : ROUND
            );
        const end = spine - LINE;
        for (const m of marks)
          if (near(m.y - m.half, m.y + m.half))
            this.without(
              spine - m.half,
              m.y - m.half,
              m.half * 2,
              m.half * 2,
              m.half > 8 ? m.half / 1.7 : 8
            );
        ctx.globalAlpha = alpha;
        ctx.fillStyle = blend(
          lanes[s.lane].tint,
          lanes[s.lane].solid,
          Math.max(by, this.nearness(p))
        );
        ctx.beginPath();
        ctx.moveTo(side - 0.5, y);
        ctx.lineTo(end, y);
        ctx.lineTo(end, y + into * thick);
        ctx.lineTo(side + round, y + into * thick);
        ctx.quadraticCurveTo(side, y + into * thick, side, y + into * (thick + round));
        ctx.lineTo(side - 0.5, y + into * (thick + round));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Nothing is drawn in there until the next restore. */
  private without(x: number, y: number, wide: number, tall: number, r = ROUND): void {
    const { ctx, spine, height } = this.last!;
    ctx.beginPath();
    ctx.rect(0, -200, spine + 60, height + 400);
    ctx.roundRect(x, y, wide, tall, Math.min(r, tall / 2));
    ctx.clip('evenodd');
  }

  /** The name of one too short to have it down its bar, next to the bar, where there's nothing else. */
  private beside(p: Piece, dates: Label[]): void {
    const { ctx, text, lanes, spine, height } = this.last!;
    const { strand: s, x, wide, top, bottom } = p;
    if (wide < NAMED || s.grown < 1 || bottom - top < 12) return;
    if (this.names.some(n => n.key === s.key && n.named)) return;
    const y = (Math.max(top, HEADER) + Math.min(bottom, height)) / 2;
    if (y - 9 < HEADER || y > height) return;
    // Between the bends at its ends, when it has them.
    const bent = this.last!.ends === 'rounded';
    if (bent && bottom - top < 16 + ARM * 2) return;
    const left = x + wide + (bent ? 14 : 9);
    const near = (from: number, to: number) => from < y + 9 && y - 9 < to;
    // Nor where another one's bend goes by.
    const crossed = ({ shape, x: at }: Piece) =>
      shape &&
      at <= x &&
      ((shape.up && near(shape.top, shape.top + ARM)) ||
        (shape.down && near(shape.bottom - ARM, shape.bottom)));
    if (bent && this.pieces.some(q => q !== p && crossed(q))) return;
    const right = Math.min(
      spine - 24,
      ...dates.filter(d => near(d.y - 8, d.y + 8)).map(d => d.left - 8),
      ...this.pieces.filter(q => q.x > x + 1 && near(q.top, q.bottom)).map(q => q.x - 6)
    );
    const font = `600 13px ${look.family}`;
    if (right - left < Math.min(44, text.measure(s.name, font))) return;
    ctx.font = font;
    ctx.fillStyle = lanes[s.lane].words;
    ctx.globalAlpha = s.alpha;
    ctx.fillText(text.cut(s.name, font, right - left), left, y + 0.5);
  }

  /**
   * Its icon and its name, always at the top of it, or of the screen while the
   * top is off it. With no room for the name, the icon alone.
   */
  private name(scene: BlockScene, p: Piece): void {
    const { ctx, text, lanes, height, lit, litBy } = scene;
    const { strand: s, x, wide, top, bottom } = p;
    const shown = s.alpha * clamp(s.grown * 4 - 3, 0, 1);
    if (!shown || wide < NAMED) return;
    let icon = Math.min(ICON, wide - 10);
    let head = icon ? icon + ICON_GAP : 0;
    // Clear of the bend at the foot of it.
    const foot = scene.ends === 'rounded' ? 4 : 0;
    let fit = fitted(text, s, bottom - top - 8 - foot - head, wide);
    if (!fit && icon) {
      // Its name says more than its icon, where there's only room for one.
      fit = fitted(text, s, bottom - top - 14, wide);
      if (fit) icon = head = 0;
    }
    if (!fit && bottom - top < icon + 10) return;
    const { lines, size, long } = fit ?? { lines: [], size: 0, long: -ICON_GAP };
    const whole = head + long;

    // Only what there's room to say in the part that's on the screen.
    const first = Math.max(top, HEADER) + (fit ? PAD - 2 : (bottom - top - icon) / 2);
    const last = Math.min(bottom, height) - PAD + 2;
    const room = last - first;
    const say = fit && s.says.find(x => whole + 10 + text.measure(x, saysFont()) <= room);
    const more = say ? text.measure(say, saysFont()) + 10 : 0;
    // Going off the top it goes with its block.
    const from = room < whole && top < HEADER ? last - whole : first;
    if (from > height + 10 || from + whole + more < -10) return;
    this.names.push({
      key: s.key,
      lane: s.lane,
      top: from,
      bottom: from + whole + more,
      named: Boolean(fit),
    });
    ctx.save();
    ctx.beginPath();
    const clear = Math.max(top, HEADER);
    ctx.rect(x, clear, wide, bottom - clear);
    ctx.clip();
    ctx.globalAlpha = shown;
    const near = Math.max(this.nearness(p), lit?.key === s.key ? litBy : 0);
    const words = blend(lanes[s.lane].ink, look.onLane, near);
    if (icon) drawIcon(ctx, s.icon ?? iconOfLane(s.kind), x + (wide - icon) / 2, from, icon, words);
    ctx.translate(x + wide / 2 - 0.5, from + head);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = 'left';
    ctx.font = `600 ${size}px ${look.family}`;
    ctx.fillStyle = words;
    const apart = size + 2;
    lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * apart));
    if (say) {
      ctx.font = saysFont();
      ctx.globalAlpha = shown * 0.85;
      ctx.fillText(say, long + 10, 0);
    }
    ctx.restore();
  }

  /** All of what it says, the right way up, for a short block or anyone who'd rather. */
  tip(scene: BlockScene, strand: Strand, y: number): void {
    const { ctx, text, lanes, columns, height, ground, ink, litBy } = scene;
    const bold = `650 15px ${look.family}`;
    const most = 250;
    const name = text.wrap(strand.name, bold, most);
    const says = strand.says[0] ? text.wrap(strand.says[0], saysFont(), most) : [];
    const widest = Math.max(
      ...name.map(l => text.measure(l, bold)),
      ...says.map(l => text.measure(l, saysFont()))
    );
    const w = widest + 28;
    const h = name.length * 20 + says.length * 19 + 20;
    const left = columns[strand.lane].x + columns[strand.lane].wide + 8;
    const top = clamp(y - h / 2, 8, height - h - 8);
    ctx.save();
    ctx.globalAlpha = litBy;
    ctx.shadowColor = look.shadow;
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = ground;
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, 9);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = litBy;
    ctx.textAlign = 'left';
    ctx.font = bold;
    ctx.fillStyle = lanes[strand.lane].words;
    name.forEach((l, i) => ctx.fillText(l, left + 14, top + 20 + i * 20));
    ctx.font = saysFont();
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.8 * litBy;
    says.forEach((l, i) => ctx.fillText(l, left + 14, top + 20 + name.length * 20 + i * 19));
    ctx.globalAlpha = 1;
  }
}

/** The name as big as it fits, over two lines if that's what it takes, or the first part of it. */
function fitted(
  text: TextFit,
  { name, kind }: Strand,
  room: number,
  wide: number
): { lines: string[]; size: number; long: number } | null {
  // As if it were bold, so it keeps its place when it gets to be.
  const long = (lines: string[], size: number) =>
    Math.max(...lines.map(l => text.measure(l, `680 ${size}px ${look.family}`)));
  const sizes = wide < 30 ? [13, 12] : [15.5, 14, 13, 12];
  // Jobs at the same time share a bar, so a short one says how many it leaves out.
  const [first, ...rest] = name.split(', ');
  const short =
    kind === 'work' && rest.length > 0 ? `${first} +${rest.length}` : name.split(',')[0];
  for (const one of new Set([name, short])) {
    const lines = [one];
    for (const size of sizes) {
      const l = long(lines, size);
      if (l <= room) return { lines, size, long: l };
    }
    const two = halves(one);
    if (wide < 34 || two.length < 2) continue;
    for (const size of [13.5, 12]) {
      const l = long(two, size);
      if (l <= room) return { lines: two, size, long: l };
    }
  }
  return null;
}

/** The second line is nearer the left, as it reads down the page. */
function halves(name: string): string[] {
  const words = name.split(' ');
  let best = [name];
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    if (Math.max(...two.map(t => t.length)) < Math.max(...best.map(t => t.length))) best = two;
  }
  return best;
}
