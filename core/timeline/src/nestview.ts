import { verbOf } from './data/verbs.js';
import type { Label, Tag } from './blocks.js';
import type { Item, Overview } from './data/types.js';
import {
  DAYS_OPEN,
  DAY_OPENS,
  FOOT,
  HEAD,
  HEAD_AT,
  isCalendar,
  isSpell,
  ramp,
  type Box,
  type Nest,
  type Node,
  type Span,
} from './nest.js';
import type { Column } from './blocks.js';
import { drawIcon, iconOfKind, type Icon } from './icons.js';
import { LANES, LANE_GAP, LANE_WIDE, MOST, lastAt } from './lanes.js';
import { look } from './look.js';
import { hasPicture, pictureOf } from './pictures.js';
import type { TextFit } from './text.js';
import { DAY, MONTHS, howLong, timeOf } from './time.js';

/** Draws the one line: a column of cards beside a line with the dates on it. */

export interface NestScene {
  ctx: CanvasRenderingContext2D;
  text: TextFit;
  width: number;
  height: number;
  /** How far everything is still drawn from where it's going. */
  slide: number;
  dpr: number;
  o: Overview;
  colors: { ground: string; ink: string; accent: string; card: string };
  nest: Nest;
  on: Node | null;
  /** How far it has been picked out. */
  onBy?: number;
  /** How far each card has lit up for the pointer, by its id. */
  warm?: Map<string, number>;
  /** How it stands out, and the colour it does in. */
  mark?: string;
  /** Where something in a lane starts or ends, in that lane's colour. */
  ends?: { y: number; line: string; pin: string; words: string; tag?: Tag; t: number }[];
  /** The colour of the lane for places. */
  place?: string;
  kindName(kind: number): string;
  yAt(t: number): number;
  /** A picture has come, so there's something to draw. */
  came(): void;
}

const smallFont = () => `500 12px ${look.family}`;
const subFont = () => `400 14px ${look.family}`;
const PAD = 18;
const INDENT = 14;
/** The map, the lanes, the dates, then the line with the cards hanging off it. */
const WIDE = {
  map: 100,
  lanes: { from: 130 },
  dates: 126,
  stem: 30,
  cards: 680,
};
/** The same on a phone, where a lane is only a colour. */
const SMALL_WIDE = {
  map: 38,
  lanes: { from: 46 },
  dates: 78,
  stem: 16,
  cards: 1100,
};
/** Narrower than this counts as one. */
export const PHONE = 820;
const EDGE = 28;
/** A year, a month and a day at the top of what's in it: the size of its name, and its rule. */
const HEADS = {
  year: { size: 24, rule: 0.45, thick: 3 },
  month: { size: 20, rule: 0.3, thick: 2 },
  day: { size: 15, rule: 0.12, thick: 1 },
};
/** From the dates to the line. */
export const DATE_GAP = 20;
/** A heading's rule stops this far either side of its name. */
const LABEL_ROOM = 8;
const dateFont = (size: number, on = false) =>
  `${size >= 17 ? 760 : size >= 14 || on ? 680 : 500} ${size}px ${look.family}`;
/** A picture goes from the side of a card to across the top between Decade and Year, so neither stops halfway. */
const ACROSS = [4.5 * DAY, 1.6 * DAY] as const;
const onLane = () => `rgb(${look.onLane.join(',')})`;
/** The square for a place, on the line: its size, its corners and its icon. */
const PIN = { size: 32, corner: 9, icon: 18 };
/** How big the square with an icon on the line is, by how much the thing matters. */
const ICON = { most: 36, card: 30, minor: 26 };
/** The icon of the one you're on, and the halo around it. */
const FOCUS = 46;
const HALO = 10;
/** The date something in a lane runs into: half its height, and the room before it. */
const TAG = { half: 10, pad: 11 };
/** How much bigger the icon beside the card under the pointer gets. */
const GROWS = 0.16;

/** Which icon says what a thing is. */
function iconFor(n: Node): Icon | null {
  if (n.icon) return n.icon;
  if (n.nest === 'trip' || n.nest === 'story') return n.nest;
  if (n.nest === 'talk') return 'Message';
  if (n.nest === 'moment' || n.nest === 'record') return n.type ?? iconOfKind(n.kind);
  if (n.nest === 'event') return n.kind >= 0 ? iconOfKind(n.kind) : 'event';
  return n.kind >= 0 ? iconOfKind(n.kind) : null;
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const titleSize = (n: Node) =>
  n.size ??
  (n.nest === 'event' && n.level === 1
    ? 21
    : n.nest === 'year' || n.nest === 'story'
      ? 19
      : n.nest === 'trip' || n.nest === 'event' || n.nest === 'month'
        ? 17.5
        : n.height < 50
          ? 14
          : n.nest === 'record'
            ? 15
            : 16);
const titleWeight = (n: Node) => (n.height < 50 || n.nest === 'record' ? 600 : 650);
const NONE: Item[] = [];
const dayAndMonth = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
};

export class NestView {
  private scene!: NestScene;
  /** The times written beside the line, on the screen. */
  labels: Label[] = [];
  /** The icons on the line, on the screen, by their middles and half their sizes. */
  marks: { y: number; half: number }[] = [];
  private spine = 0;
  /** The icon of the one you're on, drawn last so nothing covers it. */
  private focused: { icon: Icon | null; y: number; alpha: number } | null = null;
  /** Where the dates start. */
  private from = 0;
  private left = 0;
  private width = 0;
  /** Where the lanes go, and where the map beside them ends. */
  beside = { map: 0, x: 0, wide: 0, step: 0 };
  /** Each lane, as far as it's there at this zoom. */
  columns: Column[] = [];
  /** The right end of the room for the lanes. */
  lanesEnd = 0;
  /** Left end of everything. */
  start = 0;

  /**
   * The map, the lanes, the dates, the line and the cards. None of them ever
   * moves, but the row of lanes slides along under its room as you zoom.
   */
  fit(width: number, lanes: boolean, zoom: number): void {
    const to = width < PHONE ? SMALL_WIDE : WIDE;
    const phone = width < PHONE;
    const { from } = to.lanes;
    const wide = LANE_WIDE[phone ? 1 : 0];
    const gap = LANE_GAP[phone ? 1 : 0];
    const step = wide + gap;
    const before = (lanes ? from + step * MOST - gap : to.map) + to.dates + to.stem;
    const edge = width < PHONE ? 12 : EDGE;
    this.width = Math.min(to.cards, width - before - edge);
    // On a wide screen all of it moves in together.
    const left = Math.round((width - before - edge - this.width) / 2);
    this.start = left;
    this.beside = { map: left + to.map, x: left + from, wide: lanes ? wide : 0, step };
    this.lanesEnd = left + from + step * MOST - gap;
    // The lane by the line at this zoom is up against the dates.
    const last = lastAt(zoom);
    this.columns = LANES.map((_, i) => ({
      x: this.lanesEnd - wide - (last - i) * step,
      wide: lanes ? wide : 0,
    }));
    this.left = left + before;
    this.spine = this.left - to.stem;
    this.from = this.spine - to.dates;
  }

  /** The lanes for the whole life, spread over the room for them, and the rest out of it. */
  spread(left: number, right: number, shown: number[]): Column[] {
    const n = shown.filter(f => f > 0).length;
    const gap = LANE_GAP[0];
    const wide = Math.min(LANE_WIDE[0] * 2, (right - left - gap * (n - 1)) / Math.max(1, n));
    let k = 0;
    return shown.map(f => (f > 0 ? { x: left + k++ * (wide + gap), wide } : { x: right, wide: 0 }));
  }

  /** The dates and the cards, for marking something on them. */
  get column(): { spine: number; left: number; width: number; dates: number } {
    return {
      spine: this.spine,
      left: this.left,
      width: this.width,
      dates: this.from,
    };
  }

  /** A part of the line, dashed where there's no life yet or none any more. */
  spineIn(ctx: CanvasRenderingContext2D, from: number, to: number, solid: boolean): void {
    const x = this.spine - look.line / 2;
    if (solid) ctx.fillRect(x, from, look.line, to - from);
    else for (let y = to - 6; y > from; y -= 12) ctx.fillRect(x, y, look.line, 5);
  }

  draw(scene: NestScene): void {
    this.scene = scene;
    this.labels = [];
    this.marks = [];
    const { ctx, nest, colors, o, yAt } = scene;
    // The screen's own edges, from where things are drawn.
    const above = -scene.slide;
    const height = above + scene.height;

    // The line, dashed before you were born and after now.
    const { spine } = this;
    const ends = [clamp(yAt(o.born), above, height), clamp(yAt(o.now), above, height)];
    const born = Math.min(...ends);
    const now = Math.max(...ends);
    ctx.fillStyle = colors.ink;
    const x = spine - look.line / 2;
    ctx.globalAlpha = 1;
    ctx.fillRect(x, born, look.line, now - born);
    ctx.globalAlpha = 0.35;
    for (let y = born - 10; y > above - 8; y -= 12) ctx.fillRect(x, y, look.line, 5);
    for (let y = now + 6; y < height; y += 12) ctx.fillRect(x, y, look.line, 5);

    for (const f of nest.frames) {
      if (f.top > above - HEAD && f.top < height) this.heading(f.node, f.top, 1);
    }
    ctx.font = smallFont();
    ctx.fillStyle = colors.ink;
    for (const { y, ms } of nest.quiet) {
      if (y < above - 20 || y > height + 20) continue;
      ctx.globalAlpha = 0.5;
      ctx.fillText(`Nothing for ${howLong(ms)}`, this.left, y);
    }
    for (const e of scene.ends ?? []) {
      // Where something in a lane starts or ends. A card there has its own on top of it.
      ctx.globalAlpha = 1;
      ctx.fillStyle = e.pin;
      ctx.beginPath();
      ctx.arc(spine, e.y, 8, 0, 7);
      ctx.fill();
      this.marks.push({ y: e.y + scene.slide, half: 8 });
    }
    this.focused = null;
    for (const box of nest.boxes) this.box(box, 1);
    // An end with nothing else on the line for it says when it was itself.
    for (const e of scene.ends ?? []) {
      const at = e.y + scene.slide;
      if (!e.tag || this.labels.some(l => Math.abs(l.y - at) < 14)) continue;
      const words = nest.zoomed < DAY_OPENS[0] ? timeOf(e.t) : '';
      this.tick(words || dayAndMonth(e.t), e.y, 12.5, 1);
    }
    if (yAt(o.now) > above - 20 && yAt(o.now) < height + 20) this.now(yAt(o.now));
    // The one you're on is over everything else on the line.
    if (this.focused) this.focus(this.focused);
    ctx.globalAlpha = 1;
  }

  private heading(n: Node, top: number, alpha: number): void {
    const { ctx, colors, nest } = this.scene;
    if (!isCalendar(n)) return;
    // A time goes beside the line like every other, the bigger the longer it lasted.
    const year = n.nest === 'year';
    const shown = year
      ? clamp(nest.headed * 1.8 - 0.8, 0, 1)
      : alpha * (n.heads ? nest.named(n) : 1);
    const phone = this.scene.width < PHONE && n.nest === 'day';
    const title = year ? n.title : phone ? n.heads?.replace(/ \D+$/, '') : n.heads;
    if (!shown || !title) return;
    const head = HEADS[year ? 'year' : n.nest === 'day' ? 'day' : 'month'];
    const y = top + (year ? 26 * nest.headed : n.heads ? HEAD_AT : 20);
    // Over now there's only the top of the page, which says it.
    if (y < this.scene.yAt(this.scene.o.now)) return;
    // Across the dates and the cards, so going fast it's still there to see, but around its name.
    const { from, left, width, spine } = this;
    ctx.font = dateFont(head.size);
    const words = ctx.measureText(title).width;
    const gap = {
      left: spine - DATE_GAP - words - LABEL_ROOM,
      right: spine - DATE_GAP + LABEL_ROOM,
    };
    ctx.fillStyle = colors.ink;
    ctx.globalAlpha = shown * head.rule;
    if (gap.left - from > 12) ctx.fillRect(from, y - head.thick / 2, gap.left - from, head.thick);
    ctx.fillRect(gap.right, y - head.thick / 2, left + width - gap.right, head.thick);
    this.tick(title, y, head.size, shown);
  }

  /** A time on the line. What happened has a dot, and a time has a tick. */
  private tick(name: string, y: number, size: number, alpha: number, on = false): void {
    const { ctx, colors, o, yAt, ends } = this.scene;
    // Now says it better.
    if (Math.abs(y - yAt(o.now)) < 16) return;
    const bold = size >= 14;
    ctx.fillStyle = on ? colors.accent : colors.ink;
    ctx.globalAlpha = alpha * (bold || on || this.tagAt(y) ? 1 : 0.5);
    ctx.font = dateFont(size, on);
    this.date(name, y, DATE_GAP, size);
    // Where something in a lane starts or ends there's a dot already, over its date.
    const end = ends?.findLast(e => Math.abs(e.y - y) < 1.5);
    if (end) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = end.pin;
      ctx.beginPath();
      ctx.arc(this.spine, y, 8, 0, 7);
      ctx.fill();
      return;
    }
    const wide = size >= 17 ? 30 : bold ? 24 : 18;
    const thick = size >= 17 ? 6 : 3;
    ctx.globalAlpha = alpha;
    ctx.fillRect(this.spine - wide / 2, y - thick / 2, wide, thick);
  }

  /** The lane that comes in to a date, if one does. */
  private tagAt(y: number): Tag | undefined {
    return this.scene.ends?.findLast(e => e.tag && Math.abs(e.y - y) < 1.5)?.tag;
  }

  /** Up against the line, on the other side from the cards. What crosses there goes around it. */
  private date(name: string, y: number, aside: number, size = 14): void {
    if (!name) return;
    const { ctx, slide } = this.scene;
    const x = this.spine - aside;
    const from = x - ctx.measureText(name).width;
    const tag = this.tagAt(y);
    if (tag) {
      // What lasted runs into its date, which is a piece of it, and out to the marker.
      const said = ctx.globalAlpha;
      const left = from - TAG.pad;
      const half = Math.max(TAG.half, size / 2 + 3);
      ctx.globalAlpha = said * tag.alpha;
      ctx.fillStyle = tag.fill;
      ctx.beginPath();
      ctx.roundRect(left, y - half, this.spine - look.line / 2 - left, half * 2, [
        half,
        0,
        0,
        half,
      ]);
      ctx.fill();
      ctx.globalAlpha = said;
      ctx.fillStyle = tag.words;
      this.labels.push({ y: y + slide, half, left, right: this.spine, tag: true });
    } else this.labels.push({ y: y + slide, half: size / 2, left: from, right: x });
    ctx.textAlign = 'right';
    ctx.fillText(name, x, y + 0.5);
    ctx.textAlign = 'left';
  }

  private when(n: Node, y: number, tall: number, alpha: number): void {
    const { nest, on, o, yAt, ends, onBy = 1 } = this.scene;
    const { ctx, colors } = this.hot(n.id === on?.id);
    const end = ends?.findLast(e => Math.abs(e.y - y) < 1.5);
    const isOn = n.id === on?.id && onBy > 0.5;
    // Clear of the label for now, when that's here too.
    const minor = n.nest === 'record' || tall < 50;
    const icon = iconFor(n);
    const fits = Math.min(ICON[n.level === 1 ? 'most' : minor ? 'minor' : 'card'], tall - 2);
    const side = icon && fits >= ICON.minor - 2 ? fits : 0;
    const warm = this.warmth(n);
    const grown = 1 + GROWS * warm;
    const focus = isOn;
    const aside =
      Math.abs(y - yAt(o.now)) < 18
        ? 30
        : focus
          ? FOCUS / 2 + HALO + 4
          : n.nest === 'visit'
            ? PIN.size / 2 + 8
            : Math.max(DATE_GAP, side / 2 + 8);
    const big = n.nest === 'year';
    const size = big ? 17 : !n.date && (n.nest === 'record' || tall < 50) ? 12.5 : 14;
    const font = `${big || isOn ? 650 : 500} ${focus ? Math.max(size, 15) : size}px ${look.family}`;
    ctx.font = font;
    ctx.fillStyle = isOn ? colors.accent : (end?.words ?? colors.ink);
    ctx.globalAlpha = alpha * (end?.tag ? 1 : isOn || big || end ? 0.95 : 0.65 + 0.3 * warm);
    // Everything says when it was, by its day if that's all there is.
    // The only thing on its day has the day there and not the time, as quiet as any other date.
    const day = n.date && nest.named(n.parent!) < 0.5 ? n.date : '';
    const when =
      (this.scene.width < PHONE ? day.replace(/ \D+$/, '') : day) ||
      nest.when(n) ||
      n.when ||
      dayAndMonth(n.t);
    this.date(when, y, aside);
    // What crosses to the line stops short of the icon too.
    if (when && !end?.tag) {
      const label = this.labels.at(-1)!;
      if (focus) label.right = this.spine + FOCUS / 2 + HALO;
      else if (side || n.nest === 'visit') label.right = this.spine;
    }
    // Each card hangs off the line, and what mattered more has a bigger dot.
    ctx.fillStyle = end?.line ?? colors.ink;
    ctx.globalAlpha = alpha * (end || isOn ? 1 : 0.28 + 0.72 * warm);
    ctx.fillRect(this.spine, y - 1, this.left - this.spine, 2);
    if (focus) {
      ctx.fillStyle = colors.accent;
      ctx.fillRect(this.spine, y - 1.5, this.left - this.spine, 3);
      this.focused = { icon: n.nest === 'visit' ? 'Place' : icon, y, alpha };
      return;
    }
    const r = Math.min(n.level === 1 ? 11 : minor ? 8 : 9.5, tall / 2 - 1);
    if (r < 1) return;
    if (n.nest === 'visit') {
      this.pin(y, alpha, grown);
      return;
    }
    if (side) {
      this.badge(icon!, y, side * grown, alpha, end?.pin ?? (isOn ? colors.accent : undefined));
      return;
    }
    ctx.beginPath();
    ctx.arc(this.spine, y, r * grown, 0, 7);
    ctx.globalAlpha = alpha;
    const dot = end?.pin ?? (isOn ? colors.accent : undefined);
    ctx.fillStyle = dot ?? colors.ground;
    ctx.fill();
    ctx.strokeStyle = dot ?? colors.ink;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  /**
   * What a thing is, on the line beside it: its icon on a small square. Where
   * something in a lane starts or ends, or it's what you're on, the square takes
   * that colour.
   */
  private badge(icon: Icon, y: number, size: number, alpha: number, fill?: string): void {
    const { ctx, colors } = this.scene;
    const x = this.spine - size / 2;
    if (alpha > 0.3) this.marks.push({ y: y + this.scene.slide, half: size / 2 });
    ctx.globalAlpha = alpha;
    // Solid, so it's part of the line and not something laid over it.
    ctx.fillStyle = fill ?? colors.ink;
    ctx.beginPath();
    ctx.roundRect(x, y - size / 2, size, size, size / 3.4);
    ctx.fill();
    const inner = Math.round(size * 0.6);
    const { spine } = this;
    drawIcon(ctx, icon, spine - inner / 2, y - inner / 2, inner, fill ? onLane() : colors.ground);
  }

  /** The one you're on: its icon, large, in the colour that marks it, with a halo. */
  private focus({ icon, y, alpha }: { icon: Icon | null; y: number; alpha: number }): void {
    const { ctx, colors, mark = colors.ink } = this.scene;
    const { spine } = this;
    ctx.save();
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillStyle = mark;
    ctx.beginPath();
    const halo = FOCUS + HALO * 2;
    if (alpha > 0.3) this.marks.push({ y: y + this.scene.slide, half: halo / 2 });
    ctx.roundRect(spine - halo / 2, y - halo / 2, halo, halo, halo / 3.2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = look.shadow;
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.roundRect(spine - FOCUS / 2, y - FOCUS / 2, FOCUS, FOCUS, FOCUS / 4);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = alpha;
    if (icon) {
      const inner = Math.round(FOCUS * 0.6);
      drawIcon(ctx, icon, spine - inner / 2, y - inner / 2, inner, look.onAccent);
    } else {
      ctx.fillStyle = look.onAccent;
      ctx.beginPath();
      ctx.arc(spine, y, 6, 0, 7);
      ctx.fill();
    }
  }

  /** A place has a pin on the line instead of a dot, as it does in its lane. */
  private pin(y: number, alpha: number, grown = 1): void {
    const { ctx, colors, place = colors.ink } = this.scene;
    const { corner, icon } = PIN;
    const size = PIN.size * grown;
    const x = this.spine - size / 2;
    if (alpha > 0.3) this.marks.push({ y: y + this.scene.slide, half: size / 2 });
    ctx.globalAlpha = alpha;
    ctx.fillStyle = place;
    ctx.beginPath();
    ctx.roundRect(x, y - size / 2, size, size, corner);
    ctx.fill();
    drawIcon(ctx, 'Place', this.spine - icon / 2, y - icon / 2, icon, onLane());
  }

  private now(y: number): void {
    const { ctx, colors } = this.scene;
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.accent;
    ctx.beginPath();
    ctx.roundRect(this.spine - 23, y - 11, 46, 22, 11);
    ctx.fill();
    ctx.fillStyle = colors.card;
    ctx.font = `650 11.5px ${look.family}`;
    ctx.textAlign = 'center';
    ctx.fillText('Now', this.spine, y + 0.5);
    ctx.textAlign = 'left';
  }

  private box(box: Box, alpha: number): void {
    const { ctx, height, slide, nest } = this.scene;
    const top = box.y - box.height / 2;
    const seen = top + slide;
    if (seen > height + 10 || seen + box.height < -10 || alpha < 0.02) return;
    if (box.kids.length === 0 && box.here === 1) {
      const seen = alpha * clamp(box.there * 1.5 - 0.5, 0, 1);
      // Until there's a card for it, where something starts or ends is a row.
      const { edge } = box.node;
      if (edge && !nest.whole)
        this.row(
          nest.when(box.node),
          edge,
          top,
          box.height,
          alpha * clamp(1 - box.there * 3, 0, 1)
        );
      const { far } = box.node;
      const near = far ? ramp(nest.zoomed, ...DAYS_OPEN) : 1;
      // What it says changes in place.
      if (far && near < 0.5)
        this.card({ ...box.node, ...far }, top, box.height, seen, Math.max(0, 1 - near * 2));
      else this.card(box.node, top, box.height, seen, far ? near * 2 - 1 : 1);
      return;
    }
    if (isSpell(box.node)) {
      this.opened(box, alpha);
      return;
    }
    // Half open: the card gives way to a frame, and what's inside fans out of it.
    const { left: x, width: w } = this;
    const shown = clamp((box.open - 0.04) / 0.36, 0, 1);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, x + w + 2, box.height);
    ctx.clip();
    for (const kid of box.kids) this.box(kid, alpha * shown * box.here);
    if (box.here < 1) this.waiting(box, x, top, w, alpha * shown * (1 - box.here));
    ctx.restore();
    const face = clamp(1 - box.open * 2.6, 0, 1);
    if (face > 0) this.card(box.node, top, box.height, alpha * face);
    if (box.open > 0.4 && (box.node.heads || box.height > HEAD + FOOT))
      this.heading(box.node, top, alpha * clamp((box.open - 0.4) / 0.3, 0, 1));
  }

  /** A card on its way to being open. It leaves for its lane, and what's in it takes its place. */
  private opened(box: Box, alpha: number): void {
    const { ctx } = this.scene;
    const { node, kids, open } = box;
    const top = box.y - box.height / 2;
    const face = clamp(1 - open * 5, 0, 1);
    if (face) this.card(node, box.y - box.closed / 2, box.closed, alpha * face);
    const shown = clamp((open - 0.08) / 0.3, 0, 1);
    if (!shown) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top - 2, this.left + this.width + 8, box.height + 4);
    ctx.clip();
    for (const kid of kids) this.box(kid, alpha * shown);
    ctx.restore();
  }

  /** Blank cards where a day's own will be. */
  private waiting(box: Box, x: number, top: number, w: number, alpha: number): void {
    const { ctx, colors } = this.scene;
    ctx.fillStyle = colors.card;
    ctx.globalAlpha = alpha * 0.5;
    for (let y = top + HEAD; y + 80 < top + box.height; y += 92) {
      ctx.beginPath();
      ctx.roundRect(x + INDENT, y, w - INDENT * 1.7, 80, 11);
      ctx.fill();
    }
  }

  /** A time, and what started or ended then in a few quiet words. */
  private row(
    when: string,
    says: string,
    top: number,
    tall: number,
    alpha: number,
    isOn = false,
    warm = 0
  ) {
    const fits = clamp((tall - 9) / 7, 0, 1);
    if (!fits || alpha < 0.02) return;
    const { ctx, colors } = this.scene;
    const y = top + tall / 2;
    this.tick(when, y, 12.5, alpha * fits, isOn);
    ctx.font = smallFont();
    ctx.fillStyle = isOn ? colors.accent : colors.ink;
    ctx.globalAlpha = alpha * fits * (0.6 + 0.4 * warm);
    ctx.fillText(says, this.left + 4, y + 0.5);
  }

  /** The scene's colours, with the one you're on in the colour that marks it. */
  private hot(isOn: boolean): NestScene {
    const { mark, colors } = this.scene;
    if (!isOn || !mark) return this.scene;
    return { ...this.scene, colors: { ...colors, accent: mark } };
  }

  /** How far the pointer has lit it up. The one you're on stands out already. */
  private warmth(n: Node): number {
    const { on, warm } = this.scene;
    return n.id === on?.id ? 0 : (warm?.get(n.id) ?? 0);
  }

  private card(n: Node, top: number, tall: number, alpha: number, said = 1): void {
    const { ctx, colors, dpr, nest, on, onBy = 1 } = this.scene;
    const lit = n.id === on?.id ? onBy : 0;
    const isOn = lit > 0;
    if (n.turn) {
      this.row(n.when, n.title, top, tall, alpha, isOn, this.warmth(n));
      return;
    }
    if (n.mark) {
      // No room for it while there's only a thin line for it.
      const fits = clamp((tall - 9) / 7, 0, 1);
      if (n.when && fits) this.tick(n.when, top + tall / 2, 12.5, alpha * fits, isOn);
      return;
    }
    const { left: x, width: w } = this;
    const y = Math.round(top * dpr) / dpr;
    const h = Math.round(tall * dpr) / dpr;
    const radius = Math.min(look.radius, h / 3.5);
    const plain = n.height < 50;
    const fits = clamp((h - 10) / 6, 0, 1);
    if (fits) this.when(n, y + h / 2, h, alpha * fits);
    if (alpha < 0.02) return;
    // One kind of card for everything. Only the one you're on is lifted off the page.
    if (isOn) {
      ctx.globalAlpha = alpha * 0.1 * lit;
      ctx.fillStyle = colors.ink;
      ctx.beginPath();
      ctx.roundRect(x, y + Math.min(h / 12, 3), w, h, radius + 1);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colors.card;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
    const warm = this.warmth(n);
    if (warm) {
      ctx.globalAlpha = alpha * 0.07 * warm;
      ctx.fillStyle = colors.ink;
      ctx.fill();
    }
    ctx.save();
    ctx.clip();

    // One picture down the left side, the rest as small ones on the right.
    const strip = n.nest === 'run';
    const words = n.nest === 'record' && n.kind !== 1;
    const photos = words ? NONE : n.pictures.filter(hasPicture);
    const [cover, ...others] = photos;
    let from = x;
    // With the height for it, what mattered most has its picture across the top.
    const hero = cover && !strip ? clamp((h - 150) / 24, 0, 1) * ramp(nest.zoomed, ...ACROSS) : 0;
    if (cover && !strip) {
      const wide = Math.min(h, 116, w * 0.3);
      // The first has twice the room of the others beside it.
      const beside = w > 480 ? others.slice(0, 3) : [];
      const each = w / (beside.length + 2);
      const all = beside.length > 0 ? each * 2 - 3 : w;
      this.picture(cover, x, y, wide + (all - wide) * hero, h - 80 * hero, alpha);
      if (hero)
        beside.forEach((p, i) =>
          this.picture(
            p,
            x + each * (i + 2),
            y,
            each - (i < beside.length - 1 ? 3 : 0),
            h - 80 * hero,
            alpha * hero
          )
        );
      from += wide + (all - wide) * hero;
    }
    let to = x + w - PAD;
    const small = strip ? photos : others.slice(0, 3);
    const seen = alpha * clamp((h - 52) / 12, 0, 1) * (1 - hero);
    if (small.length > 0 && !plain && w > 480 && seen) {
      const size = Math.min(62, h - 24);
      for (let i = small.length - 1; i >= 0; i--) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(to - size, y + (h - size) / 2, size, size, 6);
        ctx.clip();
        this.picture(small[i], to - size, y + (h - size) / 2, size, size, seen);
        ctx.restore();
        to -= size + 6;
      }
      to -= 10;
    }
    if (n.span && fits) to -= this.lasted(n.span, y, h, to, w, alpha * said * fits * (1 - hero));
    const under = (h - 80) * hero;
    // Beside the picture, and then under it, but never over it.
    const beside = clamp(1 - hero * 2, 0, 1);
    const shown = alpha * said * fits;
    if (words) this.line(n, y, h, alpha * fits);
    else if (fits && beside) this.words(n, from + PAD, y, h, to - from - PAD, shown * beside);
    if (fits && hero > 0.5)
      this.words(n, x + PAD, y + under, h - under, to - x - PAD, shown * (hero * 2 - 1));
    ctx.restore();

    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    // Where you are, its edge only gets firmer.
    ctx.globalAlpha = alpha * (isOn ? 0.12 + 0.48 * lit : 0.12 + 0.1 * warm);
    ctx.strokeStyle = isOn ? colors.accent : colors.ink;
    ctx.lineWidth = isOn ? 1.5 : 1;
    ctx.stroke();
  }

  /** How long it lasted, at the right of its card, and from when to when. Gives back the room it took. */
  private lasted(
    { long, dates }: Span,
    y: number,
    h: number,
    right: number,
    wide: number,
    alpha: number
  ): number {
    const { ctx, colors, text } = this.scene;
    const middle = y + h / 2 + 0.5;
    const two = h >= 58;
    const all = wide > 520;
    const bold = `650 ${two ? 17 : 14}px ${look.family}`;
    const longs = text.measure(long, bold);
    const says = all ? text.measure(dates, smallFont()) : 0;
    ctx.textAlign = 'right';
    ctx.fillStyle = colors.ink;
    ctx.font = bold;
    ctx.globalAlpha = alpha;
    ctx.fillText(long, right, two && all ? middle - 9 : middle);
    if (all) {
      ctx.font = smallFont();
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillText(dates, two ? right : right - longs - 12, two ? middle + 11 : middle);
    }
    ctx.textAlign = 'left';
    return (two ? Math.max(longs, says) : longs + (all ? says + 12 : 0)) + 20;
  }

  /** Something recorded that's only words: what it is, then whose. A message is what was said, then who said it. */
  private line(n: Node, y: number, h: number, alpha: number): void {
    const { ctx, colors, text, kindName } = this.scene;
    let x = this.left + PAD;
    const size = Math.min(32, h - 12);
    if (n.item?.picture && size > 12) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y + (h - size) / 2, size, size, 4);
      ctx.clip();
      this.picture(n.item, x, y + (h - size) / 2, size, size, alpha);
      ctx.restore();
      x += size + 12;
    }
    const middle = y + h / 2 + 0.5;
    const room = this.left + this.width - PAD - x;
    const said = n.kind === 2;
    const font = `${said ? 450 : 600} ${clamp(h * 0.34, 11, 15)}px ${look.family}`;
    const title = text.cut(n.title, font, room * 0.7);
    ctx.font = font;
    ctx.fillStyle = colors.ink;
    ctx.globalAlpha = alpha;
    ctx.fillText(title, x, middle);
    const after = text.measure(title, font) + 12;
    const kind = verbOf(n.kind) ?? sentence(kindName(n.kind));
    const { sub = '' } = n;
    const says = said
      ? sub.startsWith('to ')
        ? 'You'
        : sub.replace(/^from /, '')
      : n.kind === 5
        ? sub
        : n.kind === 4
          ? `${kind} ${fromWhom(sub)}`
          : sub
            ? `${kind}, ${sub}`
            : kind;
    ctx.font = subFont();
    ctx.fillStyle = colors.ink;
    ctx.globalAlpha = alpha * 0.6;
    ctx.fillText(text.cut(says, subFont(), room - after), x + after, middle);
  }

  private words(n: Node, x: number, y: number, tall: number, room: number, alpha: number): void {
    const { ctx, colors, text, kindName } = this.scene;
    // A card that's still a line has a title to match. In half sizes, as measuring new ones is slow.
    const size = Math.min(
      titleSize(n),
      Math.max(tall < 18 ? 12 : 14, Math.round(tall * 0.5) / 2 + 7)
    );
    const font = `${titleWeight(n)} ${size}px ${look.family}`;
    let { small } = n;
    if (n.nest === 'record') {
      small = verbOf(n.kind) ?? sentence(kindName(n.kind));
      if (n.sub) small += n.kind === 2 || n.kind === 4 ? ` ${fromWhom(n.sub)}` : `, ${n.sub}`;
    }
    ctx.fillStyle = colors.ink;
    if (n.height < 50) {
      ctx.font = font;
      ctx.globalAlpha = alpha;
      const title = text.cut(n.title, font, room);
      ctx.fillText(title, x, y + tall / 2 + 0.5);
      if (n.small) {
        ctx.font = smallFont();
        ctx.globalAlpha = alpha * 0.5;
        const after = text.measure(title, font) + 12;
        ctx.fillText(text.cut(n.small, smallFont(), room - after), x + after, y + tall / 2 + 0.5);
      }
      return;
    }
    const sub = n.nest === 'record' ? (tall < 46 ? small : '') : (n.sub ?? '');
    if (tall < 46) {
      // One line: what it was, and what it was like.
      const title = text.cut(n.title, font, room);
      ctx.font = font;
      ctx.globalAlpha = alpha;
      ctx.fillText(title, x, y + tall / 2 + 0.5);
      const after = text.measure(title, font) + 12;
      if (room - after < 40) return;
      ctx.font = `400 13px ${look.family}`;
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillText(text.cut(sub, ctx.font, room - after), x + after, y + tall / 2 + 1);
      return;
    }
    const line = size * 1.28;
    let third = n.more ?? '';
    let used = (small ? 18 : 0) + line + (sub ? 20 : 0) + (third ? 19 : 0);
    // A short card keeps its title and one line, with the dates beside the title.
    let beside = '';
    if (used > tall - 10) {
      beside = small;
      small = '';
      third = '';
      used = line + (sub ? 20 : 0);
    }
    let at = y + (tall - used) / 2;
    if (small) {
      ctx.font = smallFont();
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillText(text.cut(small, smallFont(), room), x, at + 8);
      at += 18;
    }
    ctx.font = font;
    ctx.globalAlpha = alpha;
    const title = text.cut(n.title, font, room);
    ctx.fillText(title, x, at + line / 2);
    at += line;
    if (beside) {
      const after = text.measure(title, font) + 14;
      ctx.font = smallFont();
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillText(text.cut(beside, smallFont(), room - after), x + after, at - line / 2 + 1.5);
    }
    if (sub) {
      ctx.font = subFont();
      ctx.globalAlpha = alpha * 0.72;
      ctx.fillText(text.cut(sub, subFont(), room), x, at + 10);
      at += 20;
    }
    if (third) {
      ctx.font = `400 13px ${look.family}`;
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillText(text.cut(third, ctx.font, room), x, at + 9);
    }
  }

  /** Fills a box with a picture, keeping its shape. */
  private picture(item: Item, x: number, y: number, w: number, h: number, alpha: number): void {
    const { ctx, colors } = this.scene;
    const picture = pictureOf(item, this.scene.came);
    if (!picture) {
      ctx.globalAlpha = alpha * 0.1;
      ctx.fillStyle = colors.ink;
      ctx.fillRect(x, y, w, h);
      return;
    }
    const by = Math.max(w / picture.naturalWidth, h / picture.naturalHeight);
    const wide = w / by;
    const tall = h / by;
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      picture,
      (picture.naturalWidth - wide) / 2,
      (picture.naturalHeight - tall) / 2,
      wide,
      tall,
      x,
      y,
      w,
      h
    );
  }
}

const fromWhom = (sub: string) => (sub.startsWith('to ') ? sub : `from ${sub}`);
