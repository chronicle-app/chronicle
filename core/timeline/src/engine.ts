import type { Tokens } from '@chronicle.app/ui/theme';
import { Blocks, type BlockScene, type Column, type LaneColors } from './blocks.js';
import { strands, type Strand } from './context.js';
import type { Item, Overview, TimelineSource } from './data/types.js';
import { HEADER, LANES, LIFELONG, laneOf, presence, setHeader } from './lanes.js';
import { LifeBar, type LifeScene } from './lifebar.js';
import { rgb, setTokens } from './look.js';
import { DAY_OPENS, isNode, Nest, ramp, type Node } from './nest.js';
import { DATE_GAP, NestView, PHONE } from './nestview.js';
import { Store, firstFrom } from './store.js';
import { TextFit } from './text.js';
import { DAY, HOUR, MIN, SEC, YEAR, dayOf, utc } from './time.js';

/**
 * The timeline itself: one camera (a moment and a scale), drawn whole each
 * frame on one canvas. It knows nothing of React and never waits: each frame
 * draws the best it holds and asks the store for better.
 *
 * Time runs down the screen. The reading line sits still; time moves under it.
 */

export const LEVELS = [
  { name: 'Life', span: 48 * YEAR },
  { name: 'Decade', span: 11 * YEAR },
  { name: 'Year', span: 372 * DAY },
  { name: 'Month', span: 32 * DAY },
  { name: 'Day', span: 25 * HOUR },
  { name: 'Hour', span: 75 * MIN },
  { name: 'Moment', span: 4 * MIN },
] as const;
export type LevelName = (typeof LEVELS)[number]['name'];

/** Held, a zoom key goes a level further each time this many ms are up. A pinch waits as long. */
const STEP = 340;
/** How much of a pinch is one level. */
const PINCH = 0.25;

/** Where you are is this far under the top, which has room for half of the tallest card there before days open and after. */
const NEAR_TOP = [124, 78] as const;
/** How long after the last scroll it comes to rest on the nearest thing. */
const SNAP_AFTER = 140;
/** How far down the top of the page its date is, which the line runs up to. */
const headAt = () => Math.min(30, Math.round(HEADER / 2));
/** Later is further up. */
const FLOW = -1;
/** Below this many ms per pixel, records come in with their words. */
const WORDS = 4 * MIN;
/** As close as it goes: the parts of a conversation, and then each message. */
const CLOSEST = 1.2 * SEC;
const WIDEST = (400 * YEAR) / 900;

/** What one record of each kind is called, in the order of KINDS. */
const KIND_ONE = [
  '',
  'photo',
  'message',
  'call',
  'email',
  'song',
  'page',
  'note',
  'commit',
  'bought',
  '',
  '',
];

export interface Place {
  t: number;
  /** ms per pixel */
  scale: number;
}
export interface View extends Place {
  level: LevelName;
  /** Where you are between the zoom levels: 0 is Life and 6 is Moment. */
  zoom: number;
  selected: Item | null;
  moving: boolean;
  /** What the top of the page says, and where what's under it is. */
  top: {
    /** What the dates are all in, with the year under it. */
    title: string[];
    t: number;
    /** The right edge of the dates, and the left of the cards. */
    dates: number;
    cards: number;
    /** What the lanes that are gone at this zoom have where you are. */
    beyond: string;
  };
}

interface Colors {
  ground: string;
  ink: string;
  accent: string;
  card: string;
  lanes: LaneColors[];
}

interface Drawn {
  item: Item;
  y: number;
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export class TimelineEngine {
  /** Home, work and so on, beside the stories. */
  lanes = true;
  store: Store | null = null;
  onView: (view: View) => void = () => {};

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private colors: Colors = {
    ground: 'white',
    ink: 'black',
    accent: 'red',
    card: 'white',
    lanes: [],
  };

  private width = 0;
  private height = 0;
  private dpr = 1;

  private focus = 0;
  private scale = 1;
  private panLeft = 0;
  private zoomLeft = 0;
  private holdPan = { dir: 0, since: 0, fast: false };
  private holdZoom: { dir: 0 | 1 | -1; since: number } = { dir: 0, since: 0 };
  private pinched = { by: 0, at: 0, stepped: 0 };
  /** Which way to go on to, if things are still half open when the zoom stops. */
  private settling: 0 | 1 | -1 = 0;
  private slide = 0;
  private locked: Item | null = null;
  /** What you're on. */
  selected: Item | null = null;
  private pending: { day: number; dir: 1 | -1 } | null = null;

  private back: (Place & { item: Item | null })[] = [];
  private ahead: (Place & { item: Item | null })[] = [];

  /** Time isn't even on the screen: these pairs say which moment is drawn where. */
  private knotT: number[] = [];
  private knotY: number[] = [];

  private drawn: Drawn[] = [];
  private raf = 0;
  private last = 0;
  private fading = false;
  private readonly text: TextFit;
  private nest: Nest | null = null;
  private readonly nestView = new NestView();
  private lifeBar: LifeBar | null = null;
  private readonly blocks = new Blocks();
  /** The thing in a lane that the pointer is on, how far down, and how far it has lit up. */
  private lit: { strand: Strand; y: number } | null = null;
  private litBy = 0;
  private pointing = false;
  /** The card the pointer is on. */
  private over: Node | null = null;
  /** How far each card has lit up for the pointer, by its id, as it comes and goes. */
  private readonly warm = new Map<string, number>();
  /** How far the card you're on has lit up, and when you last moved without keys. */
  private onBy = 1;
  /** Where you are on the screen. Lower when that's what it takes to fill it. */
  private lineAt = HEADER + NEAR_TOP[0];
  private moved = 0;
  /** Scrolled off what it was on, and not yet come to rest on another. */
  private drifted = false;
  /** Where you were when the scrubber opened. */
  private before: { place: Place; item: Item | null; since: number; moved: boolean } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.text = new TextFit(this.ctx);
  }

  load(o: Overview, source: TimelineSource, place?: Place): void {
    this.store = new Store(o, source, this.wake);
    this.nest = new Nest(this.store);
    this.lifeBar = new LifeBar(this.nest);
    this.focus = Math.min(place?.t ?? o.now, o.now);
    this.scale = place?.scale ?? this.levelScale(0);
    this.wake();
  }

  dispose(): void {
    this.store?.close();
    cancelAnimationFrame(this.raf);
  }

  resize(width: number, height: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = width;
    this.height = height;
    setHeader(width < PHONE);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    // Draw now: a resized canvas is blank until it is drawn.
    if (this.store) this.draw();
    else this.blank();
  }

  /** Where you are between the zoom levels: 0 is Life and 6 is Moment. */
  private get zoomAt(): number {
    const log = Math.log(this.scale);
    for (let i = 0; i < LEVELS.length - 1; i++) {
      const a = Math.log(this.levelScale(i));
      const b = Math.log(this.levelScale(i + 1));
      if (log >= b) return i + clamp((a - log) / (a - b), 0, 1);
    }
    return LEVELS.length - 1;
  }

  /** How far each lane is there at this zoom. */
  private get shown(): number[] {
    const z = this.zoomAt;
    return LANES.map(l => presence(l, z));
  }

  /** The lanes as they are for the whole life, spread over their room. */
  private get lifeLanes(): { shown: number[]; columns: Column[] } {
    const shown = LANES.map(l => presence(l, 0));
    const { beside, lanesEnd } = this.nestView;
    return { shown, columns: this.nestView.spread(beside.map + 8, lanesEnd, shown) };
  }

  /** What's around where you are in the lanes gone at this zoom, so it's still said. */
  private beyond(): string {
    const t = this.tAt(this.line);
    const { shown } = this;
    const out: string[] = [];
    LANES.forEach((lane, i) => {
      if (shown[i] > 0.5) return;
      // A trip is a chapter too, of the kind away.
      const c = this.store!.o.chapters.find(
        c =>
          (lane.holds.includes(c.kind) || (c.kind === 'away' && lane.holds.includes('trip'))) &&
          c.t <= t &&
          t < (c.end ?? Number.POSITIVE_INFINITY)
      );
      if (c && !out.includes(c.title)) out.push(c.title);
    });
    return out.join(', ');
  }

  setTokens(tokens: Tokens): void {
    setTokens(tokens);
    this.text.clear();
    const { ground, ink, accent } = tokens;
    const of = (color: string, part: number, rest: string) =>
      rgb(`color-mix(in srgb, ${color} ${part}%, ${rest})`);
    const card = `rgb(${rgb(tokens.card).join(',')})`;
    this.colors = {
      ground,
      ink,
      accent,
      card,
      lanes: LANES.map(l => tokens.lanes[l.hue]).map(c => ({
        fill: of(c, 12, card),
        words: `rgb(${of(c, 35, ink).join(',')})`,
        line: `rgb(${of(c, 62, ground).join(',')})`,
        lit: `rgb(${of(c, 88, ink).join(',')})`,
        far: `rgb(${of(c, 30, ground).join(',')})`,
        pin: c,
        solid: of(c, 100, ink),
        tint: of(c, 40, ground),
        ink: of(c, 30, ink),
      })),
    };
    this.wake();
  }

  // ---- Where things are -----------------------------------------------------

  private get line(): number {
    return this.lineAt;
  }

  private levelScale(i: number): number {
    return clamp(LEVELS[i].span / Math.max(300, this.height), CLOSEST, WIDEST);
  }

  /** Where to scroll to for a thing. That isn't always when it happened. */
  private anchor(item: Item): number {
    return Math.min(this.nest!.keyOf(item), this.latest);
  }

  /** As late as you can go. The past has no end, but now is where the page stops. */
  private get latest(): number {
    return this.store?.o.now ?? utc(9998);
  }

  private yAt(t: number): number {
    const { knotT, knotY, scale } = this;
    const n = knotT.length;
    if (n === 0) return this.line + ((t - this.focus) / scale) * FLOW + this.slide;
    if (t <= knotT[0]) return (knotY[0] + (t - knotT[0]) / scale) * FLOW + this.slide;
    if (t >= knotT[n - 1]) return (knotY[n - 1] + (t - knotT[n - 1]) / scale) * FLOW + this.slide;
    const i = below(knotT, t);
    const f = (t - knotT[i]) / (knotT[i + 1] - knotT[i]);
    return (knotY[i] + (knotY[i + 1] - knotY[i]) * f) * FLOW + this.slide;
  }

  private tAt(y: number): number {
    const { knotT, knotY, scale } = this;
    const at = (y - this.slide) * FLOW;
    const n = knotT.length;
    if (n === 0) return this.focus + (at - this.line * FLOW) * scale;
    if (at <= knotY[0]) return knotT[0] + (at - knotY[0]) * scale;
    if (at >= knotY[n - 1]) return knotT[n - 1] + (at - knotY[n - 1]) * scale;
    const i = below(knotY, at);
    const f = (at - knotY[i]) / (knotY[i + 1] - knotY[i]);
    return knotT[i] + (knotT[i + 1] - knotT[i]) * f;
  }

  // ---- What the keys do -----------------------------------------------------

  /** A tap moves a little; holding glides, faster the longer it's held. */
  glide(dir: 1 | -1, fast = false): void {
    this.letGo();
    this.panLeft += dir * (fast ? 320 : 90);
    this.holdPan = { dir, since: performance.now(), fast };
    this.wake();
  }

  stopGlide(): void {
    const { dir, since } = this.holdPan;
    if (dir !== 0) this.panLeft += this.glideSpeed(performance.now()) * dir * (since ? 30 : 0);
    this.holdPan = { dir: 0, since: 0, fast: false };
    this.wake();
  }

  private glideSpeed(now: number): number {
    const held = now - this.holdPan.since - 170;
    return held <= 0 ? 0 : Math.min(3.6, 0.7 + held / 600) * (this.holdPan.fast ? 4 : 1);
  }

  scrollBy(px: number): void {
    this.letGo();
    this.moveBy(px);
    this.wake();
  }

  /** Let go of while dragging, it goes on a little. */
  fling(pxPerMs: number): void {
    this.panLeft += clamp(pxPerMs, -6, 6) * 220;
    this.wake();
  }

  screenful(dir: 1 | -1): void {
    this.letGo();
    this.panLeft += dir * this.height * 0.85;
    this.wake();
  }

  /** One key press is one level. Held, it goes on to the next. */
  zoom(dir: 1 | -1): void {
    this.hold();
    this.step(dir);
    this.holdZoom = { dir, since: performance.now() };
    this.wake();
  }

  /** To the next level in or out, from wherever it's on its way to. */
  private step(dir: 1 | -1): void {
    const now = Math.log(this.scale) + this.zoomLeft;
    const scales = LEVELS.map((_, i) => Math.log(this.levelScale(i)));
    const next = dir > 0 ? scales.find(s => s < now - 0.05) : scales.findLast(s => s > now + 0.05);
    if (next === undefined) return;
    this.zoomLeft = next - Math.log(this.scale);
    this.settling = dir;
  }

  /** The same, for a button. */
  zoomOnce(dir: 1 | -1): void {
    this.zoom(dir);
    this.stopZoom();
  }

  stopZoom(): void {
    this.holdZoom = { dir: 0, since: 0 };
  }

  /** Two fingers on a trackpad. A level at a time too, however far they go. */
  pinch(amount: number): void {
    const now = performance.now();
    const { pinched } = this;
    if (now - pinched.at > 200 || pinched.by * amount < 0) pinched.by = 0;
    pinched.by += amount;
    pinched.at = now;
    if (Math.abs(pinched.by) < PINCH || now - pinched.stepped < STEP) return;
    this.hold();
    this.step(pinched.by > 0 ? -1 : 1);
    pinched.by = 0;
    pinched.stepped = now;
    this.wake();
  }

  level(i: number): void {
    this.hold();
    this.zoomLeft = Math.log(this.levelScale(i) / this.scale);
    this.settling = 0;
    this.wake();
  }

  wholeLife(remember = true): void {
    const { o } = this.store!;
    const scale = ((o.now - o.born) * 1.12) / this.height;
    this.jump({ t: o.now, scale }, null, remember);
  }

  /** Lands at once. The little slide only says which way it went. */
  jump(to: Place, onto: Item | null = null, remember = true): void {
    if (remember) this.remember();
    this.stop();
    const t = Math.min(to.t, this.latest);
    const item = onto && onto.t > this.latest ? null : onto;
    const dir = Math.sign(t - this.focus) * FLOW;
    this.focus = t;
    this.scale = clamp(to.scale, CLOSEST, WIDEST);
    this.locked = item;
    // What was on the line is no longer; a key pressed before the next frame mustn't hold on to it.
    this.selected = item;
    this.slide = dir * 28;
    // Moving is worked out from the layout, so a key pressed before the next frame needs the new one.
    if (this.store) {
      this.bend();
    }
    this.wake();
  }

  private remember(): void {
    this.back.push({ t: this.focus, scale: this.scale, item: this.locked });
    if (this.back.length > 200) this.back.shift();
    this.ahead = [];
  }

  /** Puts the camera somewhere without remembering it, for trying a place while typing. */
  peek(to: Place, item: Item | null = null): void {
    this.jump(to, item, false);
  }

  /** The day itself. */
  dayAt(t: number): Item | null {
    return this.nest!.dayNode(dayOf(t));
  }

  retrace(dir: 1 | -1): void {
    const from = dir < 0 ? this.back : this.ahead;
    const onto = dir < 0 ? this.ahead : this.back;
    const to = from.pop();
    if (!to) return;
    onto.push({ t: this.focus, scale: this.scale, item: this.locked });
    this.jump(to, to.item, false);
  }

  /** Goes in as far as it takes to see what's inside. False when there's nothing more in it. */
  open(): boolean {
    const item = this.selected;
    if (!isNode(item)) return false;
    const scale = this.nest!.opensAt(item, this.height);
    if (!scale || scale >= this.scale) return false;
    this.jump({ t: this.anchor(item), scale }, item);
    return true;
  }

  now(): void {
    const { now } = this.store!.o;
    this.jump({ t: now, scale: this.scale });
  }

  /** The same moment some years away, for "this day, last year". */
  yearsAway(n: number): void {
    const d = new Date(this.focus);
    d.setUTCFullYear(d.getUTCFullYear() + n);
    this.jump({ t: d.getTime(), scale: this.scale });
  }

  /** The next thing at this zoom. Crosses empty years in one press. */
  next(dir: 1 | -1): void {
    if (!this.store) return;
    this.finishZoom();
    this.nextStop(dir);
  }

  /** The next card down or up, whatever is open. */
  private nextStop(down: 1 | -1): void {
    this.bend();
    const dir = (down * FLOW) as 1 | -1;
    const stops = this.nest!.stops();
    const here = stops.findIndex(b => b.node === this.boxOn()?.node);
    // From between two things, the nearer one that way. There may be months of neither.
    const { line } = this;
    const ahead = (b: (typeof stops)[number]) => (b.y - line) * down > 0;
    const i =
      here >= 0 ? here + dir : dir > 0 ? stops.findIndex(ahead) : stops.findLastIndex(ahead);
    const next = stops[i]?.node ?? this.nest!.beyond(dir);
    if (!next) return;
    this.goTo(next);
    // A day that isn't here yet: take its first or last card once it is.
    if (
      this.locked === next &&
      next.day !== undefined &&
      this.scale < WORDS &&
      !this.store!.day(next.day)
    )
      this.pending = { day: next.day, dir };
  }

  /** The card you're on: the one holding what you chose, or the nearest to the line. */
  private boxOn() {
    const stops = this.nest!.stops();
    if (this.locked) {
      // Nearest won't do while things are half open.
      const p = this.anchor(this.locked);
      const holds = stops.find(b => b.node.p0 <= p && p < b.node.p1);
      if (holds) return holds;
    }
    const on = this.locked ? this.yAt(this.anchor(this.locked)) - this.slide : this.line;
    let best = stops[0];
    const off = (b: (typeof stops)[number]) =>
      Math.max(0, Math.abs(b.y - on) - b.height / 2) + Math.abs(b.y - on) / 1000;
    for (const b of stops) if (off(b) < off(best)) best = b;
    // Something is always where you are: the nearest, however far.
    return best ?? null;
  }

  /** The next thing that mattered, down or up, at any zoom. */
  nextLifeEvent(down: 1 | -1): void {
    const dir = down * FLOW;
    this.finishZoom();
    const { events } = this.store!.o;
    const item = this.locked ?? this.selected;
    const from = item && !(isNode(item) && item.nest !== 'event') ? item.t : this.focus;
    const start = firstFrom(events, dir > 0 ? from + 1 : from);
    for (let i = dir > 0 ? start : start - 1; events[i]; i += dir) {
      if (events[i].level === 1) {
        this.goTo(events[i]);
        return;
      }
    }
  }

  /** The next time you moved, changed job or met someone, at any zoom. */
  nextChange(down: 1 | -1): void {
    const dir = down * FLOW;
    this.finishZoom();
    const { chapters, events } = this.store!.o;
    const here = this.locked ? this.anchor(this.locked) : this.focus;
    let best: { item: Item; at: number } | null = null;
    for (const c of chapters) {
      if (!LIFELONG.includes(c.kind)) continue;
      // The event that tells it, or else just the day.
      const day = dayOf(c.t);
      const item = events.find(e => e.kind < 0 && !e.end && dayOf(e.t) === day) ?? this.dayAt(c.t);
      if (!item) continue;
      const at = this.anchor(item);
      if ((at - here) * dir > SEC && (!best || (best.at - at) * dir > 0)) best = { item, at };
    }
    if (best) this.goTo(best.item);
  }

  /** To where something in a lane started or, from there, to where it ended. */
  visit({ first, last }: Strand): void {
    this.finishZoom();
    const here = this.locked ?? this.selected;
    const to = first && here?.id !== first.id ? first : (last ?? first);
    if (!to || here?.id === to.id) return;
    this.remember();
    this.goTo(to);
  }

  /**
   * Lights up what's under the pointer. Something in a lane shows how much of
   * your life it was, and a card what was going on then. False over neither.
   */
  hover(x: number, y: number): boolean {
    const { strand, node } = this.under(x, y);
    if (strand || this.pointing || node !== this.over) this.wake();
    if (strand) this.lit = { strand, y };
    this.pointing = Boolean(strand);
    this.over = node;
    return Boolean(strand) || Boolean(node);
  }

  private under(x: number, y: number): { strand: Strand | null; node: Node | null } {
    if (x < 0) return { strand: null, node: null };
    const strand = this.lanes ? this.blocks.under(x, y) : null;
    const { dates, left, width } = this.nestView.column;
    const inside = !strand && y > HEADER && x > dates && x < left + width;
    const box = inside
      ? this.nest!.stops().find(b => Math.abs(b.y + this.slide - y) <= b.height / 2)
      : undefined;
    return { strand, node: box?.node ?? null };
  }

  /** To what's under the pointer, and into it if you're there. False when that's as far in as it goes. */
  press(x: number, y: number): boolean {
    const { strand, node } = this.under(x, y);
    if (strand) this.visit(strand);
    else if (node && node.id === (this.locked ?? this.selected)?.id) return this.open();
    else if (node) {
      this.finishZoom();
      this.goTo(node);
    }
    return true;
  }

  toggleLanes(): void {
    this.hold();
    this.lanes = !this.lanes;
    this.wake();
  }

  // ---- The scrubber -----------------------------------------------------------

  get scrubbing(): boolean {
    return Boolean(this.lifeBar?.open);
  }

  /** The page follows as you go. Nothing is kept until you land. */
  scrub(): void {
    if (!this.store || this.scrubbing) return;
    this.finishZoom();
    this.hold();
    const since = performance.now();
    this.before = { place: this.place, item: this.locked, since, moved: false };
    this.lifeBar!.start(this.focus);
    this.wake();
  }

  /** Letting go of the key lands, but a tap leaves it open. */
  endScrub(): void {
    const { before } = this;
    if (before && (before.moved || performance.now() - before.since > 280)) this.land();
  }

  land(): void {
    const { before } = this;
    this.lifeBar!.stop();
    this.before = null;
    if (before?.moved) {
      this.back.push({ ...before.place, item: before.item });
      this.ahead = [];
    }
    this.wake();
  }

  cancelScrub(): void {
    const { before } = this;
    this.lifeBar!.stop();
    this.before = null;
    if (before) this.jump(before.place, before.item, false);
    this.wake();
  }

  scrubStep(dir: 1 | -1): void {
    this.goAlong(this.lifeBar!.step(dir, this.focus));
  }

  /** A year down or up, for the years nothing stands out in. */
  scrubYear(down: 1 | -1): void {
    const d = new Date(this.focus);
    d.setUTCFullYear(d.getUTCFullYear() + down * FLOW);
    this.lifeBar!.chosen = null;
    this.goAlong(d.getTime());
  }

  /** The page goes there and keeps its zoom, as a page under a scroll bar does. */
  private goAlong(to: Node | number | null): void {
    if (to === null || !this.before) return;
    this.before.moved = true;
    const node = typeof to === 'number' ? null : to;
    const t = typeof to === 'number' ? to : this.anchor(to);
    this.jump({ t, scale: this.scale }, node, false);
  }

  /** The bar always has the whole life, so in and out are for the page. */
  private scrubZoom(dir: 1 | -1): void {
    this.hold();
    this.step(dir);
    this.wake();
  }

  scrubInto(): void {
    this.scrubZoom(1);
  }

  scrubOut(): void {
    this.scrubZoom(-1);
  }

  /** Pressing goes to the thing that's there. Dragging goes through all the time between. */
  scrubTo(y: number, dragging = false): void {
    const bar = this.lifeBar!;
    bar.chosen = dragging ? null : bar.under(y);
    this.goAlong(bar.chosen ?? bar.tAt(y));
    if (dragging) this.slide = 0;
  }

  /** Whether the pointer is over the scrubber, which opens for it. */
  scrubHover(x: number, y = 0): boolean {
    const bar = this.lifeBar;
    if (!bar) return false;
    const over = x >= 0 && bar.covers(x);
    const now = over ? y : null;
    if (now !== bar.hover) {
      bar.hover = now;
      this.wake();
    }
    return over;
  }

  private goTo(item: Item): void {
    if (item.t > this.latest) {
      this.jump({ t: this.latest, scale: this.scale }, null, false);
      return;
    }
    const t = this.anchor(item);
    const far = Math.abs(this.yAt(t) - this.line) > this.height * 1.2;
    if (far) this.jump({ t, scale: this.scale }, item, false);
    else {
      // Land on it now and let the screen catch up, so things at the same minute still take a step.
      const y = this.yAt(t);
      this.stop();
      this.focus = t;
      this.locked = item;
      this.selected = item;
      this.bend();
      this.slide = y - this.line;
      this.wake();
    }
  }

  /** Any time in your life, each year as likely as the next, at the nearest day with something on it. */
  random(): void {
    const { events, now, born, firstDay, days, dayCounts } = this.store!.o;
    const kinds = dayCounts.length / days;
    const lived = new Set<number>();
    for (let d = 0; d < days; d++)
      if (dayCounts.subarray(d * kinds, (d + 1) * kinds).some(n => n > 0)) lived.add(firstDay + d);
    for (const e of events) if (e.t < now) lived.add(dayOf(e.t));
    const all = [...lived].sort((a, b) => a - b);
    if (all.length === 0) return;
    const pick = dayOf(born + Math.random() * (now - born));
    let lo = 0;
    for (let hi = all.length - 1; lo < hi;) {
      const mid = (lo + hi) >> 1;
      if (all[mid] < pick) lo = mid + 1;
      else hi = mid;
    }
    const day = lo && pick - all[lo - 1] < all[lo] - pick ? all[lo - 1] : all[lo];
    // On what that day is known for, or else the day.
    const on = events.filter(e => dayOf(e.t) === day && e.t < now);
    const best = on.sort((a, b) => a.level - b.level)[0];
    const whole = this.dayAt(day * DAY);
    const item = best ?? (whole && dayOf(whole.t) === day ? whole : null);
    // At the closest zoom step it fits in whole, and never closer than a day: a trip at Month, a dinner at Day.
    const lasted = item?.end ? item.end - item.t : 0;
    const fits = LEVELS.findLast(l => l.span >= (lasted > DAY ? lasted * 1.2 : 0)) ?? LEVELS[0];
    const at = LEVELS.indexOf(fits) > 4 ? LEVELS[4] : fits;
    const scale = Math.max(at.span / this.height, CLOSEST);
    this.jump({ t: item?.t ?? day * DAY + 12 * HOUR, scale }, item);
  }

  get place(): Place {
    return { t: this.focus, scale: this.scale };
  }

  fit(span: number): number {
    return span / this.height;
  }

  /** Keep hold of what's on the line, so a change of zoom leaves it where it is. */
  private hold(): void {
    // Right at now there may be nothing for months, and now is what you want to keep.
    if (this.focus !== this.store?.o.now) this.locked ??= this.selected;
    this.panLeft = 0;
  }

  private letGo(): void {
    this.locked = null;
    this.pending = null;
  }

  /** A key pressed while still zooming acts as if the zoom had arrived. */
  private finishZoom(): void {
    if (this.zoomLeft) this.setScale(this.scale * Math.exp(this.zoomLeft));
    this.zoomLeft = 0;
  }

  private stop(): void {
    this.panLeft = 0;
    this.zoomLeft = 0;
    this.pending = null;
  }

  private moveBy(px: number): void {
    this.moved = performance.now();
    this.drifted = true;
    this.focus = this.tAt(this.line + px + this.slide);
    if (this.focus <= this.latest) return;
    this.focus = this.latest;
    this.panLeft = 0;
  }

  private setScale(scale: number): void {
    this.scale = clamp(scale, CLOSEST, WIDEST);
  }

  // ---- The frame loop: runs only while something moves ------------------------

  readonly wake = (): void => {
    if (this.raf === 0) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.frame);
    }
  };

  private readonly frame = (now: number): void => {
    const dt = this.last ? Math.min(50, now - this.last) : 16;
    this.last = now;
    const moving = this.advance(dt, now);
    if (this.store) this.draw();
    else this.blank();
    this.raf = moving || this.fading ? requestAnimationFrame(this.frame) : 0;
  };

  private advance(dt: number, now: number): boolean {
    let moving = false;
    if (this.lifeBar?.advance(dt)) moving = true;
    const ease = (ms: number) => 1 - Math.exp(-dt / ms);
    const off = (this.pointing ? 1 : 0) - this.litBy;
    if (Math.abs(off) > 0.01) {
      this.litBy += off * ease(40);
      moving = true;
    } else {
      this.litBy += off;
      if (!this.pointing) this.lit = null;
    }
    const { over, warm } = this;
    if (over && !warm.has(over.id)) warm.set(over.id, 0);
    for (const [id, by] of warm) {
      const to = id === over?.id ? 1 : 0;
      const next = by + (to - by) * ease(35);
      if (Math.abs(to - next) > 0.01) {
        warm.set(id, next);
        moving = true;
      } else if (to) warm.set(id, 1);
      else warm.delete(id);
    }

    let px = 0;
    if (this.holdPan.dir) {
      px += this.holdPan.dir * this.glideSpeed(now) * dt;
      moving = true;
    }
    if (Math.abs(this.panLeft) > 0.2) {
      const part = this.panLeft * ease(42);
      px += part;
      this.panLeft -= part;
      moving = true;
    } else this.panLeft = 0;
    if (px) this.moveBy(px);

    let z = 0;
    if (this.holdZoom.dir) {
      if (now - this.holdZoom.since > STEP) {
        this.step(this.holdZoom.dir);
        this.holdZoom.since = now;
      }
      moving = true;
    }
    if (Math.abs(this.zoomLeft) > 0.001) {
      const part = this.zoomLeft * ease(60);
      z += part;
      this.zoomLeft -= part;
      moving = true;
    } else this.zoomLeft = 0;
    if (this.settling && !this.holdZoom.dir && !this.zoomLeft) {
      const to = this.nest!.clear(this.settling, this.height, this.slide);
      if (to) this.zoomLeft = Math.log(clamp(to, CLOSEST, WIDEST) / this.scale);
      else this.settling = 0;
      moving = true;
    }
    if (z) this.setScale(this.scale * Math.exp(z));

    if (this.locked) {
      const to = this.anchor(this.locked);
      const off = to - this.focus;
      const away = this.yAt(to) - this.line - this.slide;
      if (Math.abs(away) > 0.05) {
        this.focus += off * ease(50);
        moving = true;
      } else this.focus = to;
    }
    if (Math.abs(this.slide) > 0.3) {
      this.slide *= Math.exp(-dt / 45);
      moving = true;
    } else this.slide = 0;
    this.focus = clamp(this.focus, utc(1), this.latest);
    if (this.lights(now)) moving = true;
    return moving;
  }

  /**
   * Where you are never moves on the screen, and there's always one thing there: the
   * nearest, even as cards go by. Once you stop, it comes to rest on that one, never
   * between two. At now it stays at now.
   */
  private lights(now: number): boolean {
    this.onBy = 1;
    if (this.locked || !this.nest || !this.drifted) return false;
    const wait = now - this.moved < SNAP_AFTER;
    const still =
      !this.holdPan.dir &&
      Math.abs(this.panLeft) < 0.2 &&
      !this.holdZoom.dir &&
      !this.zoomLeft &&
      !this.settling &&
      !this.scrubbing;
    if (wait || !still || this.focus >= this.latest) return wait;
    const on = this.boxOn();
    if (!on) return false;
    this.locked = on.node;
    this.drifted = false;
    return true;
  }

  // ---- Drawing ----------------------------------------------------------------

  /** Stopped, or held on one thing. */
  private get settled(): boolean {
    return this.locked !== null || (this.holdPan.dir === 0 && Math.abs(this.panLeft) < 4);
  }

  /** Until there's something to draw, as a canvas starts out black. */
  private blank(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = this.colors.ground;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private draw(): void {
    const store = this.store!;
    const { ctx, width, height, colors } = this;
    store.startWishing();
    this.fading = false;
    this.drawn = [];
    this.bend();
    this.landPending();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = colors.ground;
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = 'middle';
    this.drawNest();
    this.drawScrubber();
    this.drawTop();

    // Ask for the days either side too, once the screen itself is in hand.
    if (this.scale < WORDS) {
      const days = store.fullDays;
      const i = below(days, dayOf(this.focus));
      for (const n of [1, -1, 2, -2]) if (days[i + n] !== undefined) store.day(days[i + n]);
    }
    store.fetch();

    const visible = this.drawn.some(d => d.y > 0 && d.y < height);
    const node = isNode(this.selected) ? this.selected : null;
    this.onView({
      ...this.place,
      // Close in, or once you've stopped, the date is the card's own.
      ...(node && visible && this.scale < WORDS * 4
        ? { t: node.t }
        : node && visible && this.settled && { t: this.anchor(node) }),
      level: this.levelName(),
      zoom: this.zoomAt,
      selected: this.selected,
      moving: this.holdPan.dir !== 0 || Math.abs(this.panLeft) > 4,
      top: this.top(),
    });
  }

  private top(): View['top'] {
    const at = this.line;
    const level = this.levelName();
    const time = (y: number) => clamp(this.tAt(y), this.store!.o.born, this.store!.o.now);
    const { says, t } = this.nest!.dated(at - 1 - this.slide, level, time(at));
    const year = (y: number) => new Date(time(y)).getUTCFullYear();
    const years = [...new Set([year(this.height), year(0)])];
    const open = this.lifeBar!.wide > 0.5;
    return {
      title:
        level === 'Life'
          ? ['Your life']
          : this.nest!.headed < 0.5 && (level === 'Decade' || level === 'Year')
            ? [String(years.at(-1)), ...years.slice(0, -1).map(y => `to ${y}`)]
            : says.filter(Boolean),
      t,
      dates: this.nestView.column.spine - DATE_GAP,
      cards: this.nestView.column.left,
      beyond: this.lanes && !open ? this.beyond() : '',
    };
  }

  private levelName(): LevelName {
    const off = LEVELS.map((_, i) => Math.abs(Math.log(this.levelScale(i) / this.scale)));
    return LEVELS[off.indexOf(Math.min(...off))].name;
  }

  private landPending(): void {
    if (!this.pending) return;
    const day = this.store!.day(this.pending.day);
    if (!day) return;
    // The card it was going to, from inside the day.
    const { dir } = this.pending;
    this.pending = null;
    if (!isNode(this.locked) || this.locked.day === undefined) return;
    const inside = this.nest!.kids(this.locked).filter(n => this.nest!.there(n) > 0.5);
    const first = dir > 0 ? inside[0] : inside.at(-1);
    if (first) this.locked = first;
  }

  private bend(): void {
    this.nestView.fit(this.width, this.lanes, this.zoomAt);
    this.pin();
    this.knotT = this.nest!.knotP;
    this.knotY = this.nest!.knotY;
  }

  /** Lays it out with where you are near the top. At either end it's the page that stops, and you go on along it. */
  private pin(): void {
    const { height } = this;
    const nest = this.nest!;
    const near =
      NEAR_TOP[0] + (NEAR_TOP[1] - NEAR_TOP[0]) * ramp((this.scale * height) / 810, ...DAY_OPENS);
    const at = HEADER + Math.round(Math.min(near, height * 0.18));
    nest.lay(this.focus, this.scale, at, height);
    const empty = height - 26 - nest.oldest;
    const top = HEADER + 16;
    const above = top - nest.newest(this.latest);
    // The same at the near end, where the newest card goes no lower than the top.
    const by =
      above < 0 ? Math.max(above, top - at) : Math.min(Math.max(0, empty), above, height - 40 - at);
    if (by) nest.shift(by);
    this.lineAt = at + by;
  }

  private drawNest(): void {
    const nest = this.nest!;
    const box = this.boxOn();
    const on: Node | null = box?.node ?? null;
    this.selected = on;
    for (const b of nest.stops()) this.drawn.push({ item: b.node, y: b.y + this.slide });
    const { ctx } = this;
    ctx.save();
    ctx.translate(0, this.slide);
    if (this.lanes) {
      ctx.restore();
      const all = strands(
        nest,
        this.store!.o,
        -this.slide - 40,
        this.height - this.slide + 40,
        this.shown
      );
      // What the pointer was on went as you zoomed.
      if (!all.some(s => s.key === this.lit?.strand.key)) {
        this.lit = null;
        this.pointing = false;
      }
      // Under the pointer, the map has the lanes' room for the whole life.
      const away = 1 - this.lifeBar!.wide;
      for (const s of all) {
        s.top += this.slide;
        s.bottom += this.slide;
        // What's still going on goes up to now, and not only to the day it's in.
        if (s.now) s.top = Math.min(s.top, this.yAt(this.store!.o.now));
        s.alpha *= away;
        // It moves and changes as you go, under a pointer that doesn't.
        if (s.key === this.lit?.strand.key) this.lit.strand = s;
      }
      const scene = this.blockScene();
      this.lifeBar!.lens(this.lifeScene(), this.nestView.beside.x);
      this.blocks.draw(scene, all);
      const { lit } = this;
      if (lit) {
        // The same stretch of the line, around it.
        const top = Math.max(0, lit.strand.top);
        const tall = Math.min(this.height, lit.strand.bottom) - top;
        ctx.globalAlpha = this.litBy;
        ctx.fillStyle = this.colors.lanes[lit.strand.lane].line;
        ctx.fillRect(scene.spine - 7, top, 14, tall);
        ctx.globalAlpha = 1;
      }
      ctx.save();
      ctx.translate(0, this.slide);
    }
    this.nestView.draw({
      ctx,
      text: this.text,
      width: this.width,
      height: this.height,
      slide: this.slide,
      dpr: this.dpr,
      o: this.store!.o,
      colors: this.tones,
      nest,
      on,
      onBy: this.onBy,
      warm: this.warm,
      mark: this.colors.accent,
      ends:
        this.lanes && this.lifeBar!.wide < 0.5
          ? this.blocks.ends.map(e => ({
              ...this.colors.lanes[e.lane],
              y: e.y - this.slide,
              tag: e.tag,
              t: e.t,
            }))
          : [],
      place: this.colors.lanes[laneOf('building')]?.pin,
      kindName: k => KIND_ONE[k] ?? '',
      yAt: t => this.yAt(t) - this.slide,
      came: this.wake,
    });
    ctx.restore();
    if (this.lanes) {
      this.blocks.rims(this.nestView.labels, this.nestView.marks);
    }
    if (nest.opening) this.fading = true;
    this.drawPointed();
  }

  /** The colours for one line, where nothing is red. */
  private get tones(): Colors {
    return { ...this.colors, accent: this.colors.ink };
  }

  /** The cards outside what the pointer is on in a lane fade back. */
  private drawPointed(): void {
    const { ctx, colors, height, slide } = this;
    const { left, width, spine } = this.nestView.column;
    if (this.lit && this.lanes) {
      let { top, bottom } = this.lit.strand;
      // The cards it started and ended with are part of it.
      for (const b of this.nest!.stops()) {
        const y = b.y + slide;
        const half = b.height / 2 + 5;
        if (Math.abs(y - top) < half) top = y - half;
        if (Math.abs(y - bottom) < half) bottom = y + half;
      }
      const x = spine + 12;
      const w = left + width + 3 - x;
      ctx.fillStyle = colors.ground;
      ctx.globalAlpha = 0.66 * this.litBy;
      if (top > 0) ctx.fillRect(x, 0, w, Math.min(top, height));
      if (bottom < height) ctx.fillRect(x, Math.max(0, bottom), w, height);
    }
    ctx.globalAlpha = 1;
  }

  private blockScene(): BlockScene {
    const { ink, card, lanes } = this.colors;
    const { left, width, spine } = this.nestView.column;
    return {
      ctx: this.ctx,
      text: this.text,
      height: this.height,
      ink,
      ground: card,
      lanes,
      columns: this.nestView.columns,
      held: true,
      ends: 'rounded',
      room: { left: this.nestView.beside.x, right: this.nestView.lanesEnd },
      cards: { left, width },
      spine,
      at: this.line,
      lit: this.lit?.strand ?? null,
      litBy: this.litBy,
    };
  }

  private lifeScene(): LifeScene {
    const { before, over, selected } = this;
    return {
      ctx: this.ctx,
      text: this.text,
      width: this.width,
      height: this.height,
      left: this.nestView.start,
      right: this.nestView.beside.map,
      lanes: this.colors.lanes,
      dpr: this.dpr,
      o: this.store!.o,
      colors: this.tones,
      reach: this.nestView.lanesEnd,
      ...this.lifeLanes,
      top: this.tAt(HEADER),
      at: this.tAt(this.line),
      bottom: this.tAt(this.height),
      from: before?.moved ? before.place.t : null,
      lit: this.lanes && this.lit ? this.lit.strand : null,
      litBy: this.lanes ? this.litBy : 0,
      over: over && over !== selected ? this.anchor(over) : null,
      kindName: k => KIND_ONE[k] ?? '',
    };
  }

  private drawScrubber(): void {
    this.lifeBar!.draw(this.lifeScene());
    const { lit } = this;
    if (lit && this.lanes) this.blocks.tip(this.blockScene(), lit.strand, lit.y);
  }

  /**
   * The top of the page, over the cards but behind what's in the lanes, so each of
   * those runs up to its name. The line runs up to the date, like any other on it.
   */
  private drawTop(): void {
    const { ctx, colors, width } = this;
    const { dates, spine } = this.nestView.column;
    const open = this.lifeBar!.wide > 0.1;
    const from = open || !this.lanes || width < PHONE ? 0 : dates;
    ctx.fillStyle = colors.ground;
    ctx.fillRect(from, 0, width - from, HEADER);
    ctx.fillStyle = colors.ink;
    ctx.globalAlpha = 0.16;
    ctx.fillRect(open ? 0 : spine, HEADER - 1, width, 1);
    ctx.globalAlpha = 1;
    if (open) return;
    const { born, now } = this.store!.o;
    this.nestView.spineIn(ctx, headAt(), HEADER, this.yAt(now) < HEADER && this.yAt(born) > HEADER);
    ctx.beginPath();
    ctx.arc(spine, headAt(), HEADER < 50 ? 6 : 8, 0, 7);
    ctx.fill();
  }
}

/** Last index whose value is at or below x, or 0. */
function below(list: number[], x: number): number {
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
