import type { Overview } from './data/types.js';
import { Blocks, type Column, type LaneColors } from './blocks.js';
import { strands, type Strand } from './context.js';
import { HEADER, LANES, LIFELONG } from './lanes.js';
import { Nest, type Box, type Node } from './nest.js';
import { look } from './look.js';
import type { TextFit } from './text.js';
import { DAY, YEAR, utc } from './time.js';

/**
 * The map of your whole life, down the left edge: the same four lanes as beside
 * the cards, in small, with a block for what's on the screen. Under the pointer,
 * or while its key is held, the zoomed out timeline slides out of it: the same
 * one, drawn by the same code, always showing the whole life.
 *
 * It's laid out once for each height, so everything on it stays where it is.
 */

export interface LifeScene {
  ctx: CanvasRenderingContext2D;
  text: TextFit;
  width: number;
  height: number;
  /** Where it goes across the screen, and the right end of the lanes it opens into. */
  left: number;
  right: number;
  reach: number;
  /** The lanes at the zoom of the whole life, and where each goes when it's open. */
  shown: number[];
  columns: Column[];
  lanes: LaneColors[];
  dpr: number;
  o: Overview;
  colors: { ground: string; ink: string; accent: string; card: string };
  /** What's on the screen: its top, where you are, and its bottom. */
  top: number;
  at: number;
  bottom: number;
  /** Where you were before you started, once you've left. */
  from: number | null;
  /** What the pointer is on beside the map, and how far it has lit up. */
  lit: Strand | null;
  litBy: number;
  /** The card under the pointer. */
  over: number | null;
  kindName(kind: number): string;
}

/** Far enough out that only what mattered most is left, on a screen 810 tall. */
const OUT = 22 * DAY;
/** Each lane: how wide it is, and how far to the next. */
const LANE = 8;
const EACH = 11;
/** The same on a phone, with no room for the years. */
const SLIM = { lane: 5, each: 7 };
/** How dark the ground is under what's on the screen. */
const LENS = 0.045;
const yearsFont = () => `400 12px ${look.family}`;

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export class LifeBar {
  /** Open because it's in use. */
  open = false;
  /** Open because the pointer is over it, at this height. */
  hover: number | null = null;
  chosen: Node | null = null;

  private readonly nest: Nest;
  private readonly blocks = new Blocks();
  wide = 0;
  private laid = 0;
  private left = 0;
  private right = 0;
  private full = 0;

  constructor(main: Nest) {
    this.nest = main.again();
    this.nest.whole = true;
  }

  start(t: number): void {
    this.open = true;
    this.chosen = this.nest.stops().find(b => b.node.p0 <= t && t < b.node.p1)?.node ?? null;
  }

  stop(): void {
    this.open = false;
    this.chosen = null;
  }

  covers(x: number): boolean {
    return x >= this.left - 12 && x < this.right + 4 + this.full * this.wide;
  }

  /** The next thing that mattered, down or up, from what's chosen or from a time between two. */
  step(down: 1 | -1, t: number): Node | null {
    const dir = -down;
    const all = this.nest.stops().map(b => b.node);
    const here = this.chosen ? all.indexOf(this.chosen) : -1;
    const to =
      here >= 0
        ? all[here + dir]
        : dir > 0
          ? all.find(n => n.p0 > t)
          : all.findLast(n => n.p1 <= t);
    if (to) this.chosen = to;
    return to ?? null;
  }

  /** What's drawn at a height, if anything is. */
  under(y: number): Node | null {
    return this.boxAt(y)?.node ?? null;
  }

  private boxAt(y: number): Box | undefined {
    return this.nest.stops().find(b => Math.abs(b.y - y) <= b.height / 2 + 2);
  }

  /** The time at a height, evenly between one thing and the next. */
  tAt(y: number): number {
    return this.nest.tAt(y);
  }

  private yAt(t: number): number {
    return clamp(this.nest.yAt(t), HEADER + 2, this.laid - 8);
  }

  /** True while it's moving. */
  advance(dt: number): boolean {
    const to = this.open || this.hover !== null ? 1 : 0;
    const next = to + (this.wide - to) * Math.exp(-dt / 42);
    const moving = Math.abs(next - to) > 0.003;
    this.wide = moving ? next : to;
    return moving;
  }

  private lay(height: number, now: number): void {
    if (this.laid === height) return;
    this.laid = height;
    const scale = (OUT * 810) / height;
    const at = this.nest.key(this.nest.first);
    this.nest.lay(at, scale, 0, height);
    // From now, at the top.
    this.nest.lay(at, scale, HEADER + 16 - this.nest.yAt(now), height);
  }

  /** The part of the map that's on the screen. */
  private frame({ height, o, left, right, top, at, bottom }: LifeScene) {
    this.lay(height, o.now);
    const slim = right - left < 60;
    // A strip for each lane with something lifelong in it.
    const n = LANES.filter(l => l.holds.some(k => LIFELONG.includes(k))).length;
    const { lane, each } = slim ? SLIM : { lane: LANE, each: EACH };
    const wide = each * n - (each - lane);
    const x = right - 10 - wide;
    const here = this.yAt(at);
    const y0 = Math.max(HEADER, Math.min(this.yAt(top), here - 5));
    const y1 = Math.min(Math.max(this.yAt(bottom), here + 5), height - 2);
    return { slim, lane, each, wide, x, here, y0, y1 };
  }

  /**
   * Opens out what's on the screen from the map into the lanes, as they're the
   * same thing closer up. It's gone by the time it gets there, so they're on the
   * same page as the cards.
   */
  lens(scene: LifeScene, to: number): void {
    const { ctx, colors, height } = scene;
    const { x, wide, y0, y1 } = this.frame(scene);
    const from = x + wide + 4;
    const half = (from + to) / 2;
    ctx.beginPath();
    ctx.moveTo(from, y0);
    ctx.bezierCurveTo(half, y0, half, HEADER, to, HEADER);
    ctx.lineTo(to, height);
    ctx.bezierCurveTo(half, height, half, y1, from, y1);
    const fade = ctx.createLinearGradient(half, 0, to, 0);
    fade.addColorStop(0, colors.ink);
    fade.addColorStop(1, `color-mix(in srgb, ${colors.ink} 0%, transparent)`);
    ctx.fillStyle = fade;
    ctx.globalAlpha = LENS * (1 - this.wide);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(scene: LifeScene): void {
    const { ctx, height } = scene;
    this.lay(height, scene.o.now);
    this.left = scene.left;
    this.right = scene.right;
    this.full = scene.reach - scene.right;
    if (this.wide > 0.01) this.lanes(scene);
    this.map(scene);
    ctx.globalAlpha = 1;
  }

  /**
   * The lanes, for the whole life, in their own room beside the map. Nothing
   * goes over the cards: it's the same lanes, further out, for as long as the
   * pointer is on them.
   */
  private lanes(scene: LifeScene): void {
    const { ctx, text, height, o, colors, lanes, columns, shown, reach } = scene;
    const { right, wide: f } = this;
    const across = reach - right + 4;
    ctx.globalAlpha = f;
    ctx.fillStyle = colors.ground;
    ctx.fillRect(right, 0, across, height);
    const { here, y0, y1 } = this.frame(scene);
    ctx.fillStyle = colors.ink;
    ctx.globalAlpha = LENS * f;
    ctx.fillRect(right, y0, across, y1 - y0);
    const all = strands(this.nest, o, 0, height, shown).map(s => ({ ...s, alpha: s.alpha * f }));
    this.blocks.draw(
      {
        ctx,
        text,
        height,
        ink: colors.ink,
        ground: colors.card,
        lanes,
        columns,
        held: false,
        ends: 'boxes',
        room: { left: right, right: reach },
        cards: { left: right, width: 0 },
        spine: reach,
        at: here,
        lit: null,
        litBy: 0,
      },
      all
    );
    this.blocks.rims([]);
    // Where you are, what's chosen, and where the pointer is.
    const line = (y: number, alpha: number) => {
      ctx.globalAlpha = alpha * f;
      ctx.fillRect(right, y - 0.75, across, 1.5);
    };
    ctx.fillStyle = colors.ink;
    line(here, 0.55);
    const chosen = this.nest.stops().find(b => b.node === this.chosen);
    if (chosen) line(chosen.y, 0.35);
    if (this.hover !== null && !this.open) line(this.hover, 0.3);
    ctx.globalAlpha = 1;
  }

  private map(scene: LifeScene): void {
    const { ctx, height, o, colors, lanes, lit, litBy, over } = scene;
    const { nest } = this;
    const { slim, lane, each, wide, x, here, y0, y1 } = this.frame(scene);

    // The part that's on the screen, in the same shade as the lanes it opens into.
    ctx.beginPath();
    ctx.roundRect(x - 4, y0, wide + 8, y1 - y0, [4, 0, 0, 4]);
    ctx.fillStyle = colors.ink;
    ctx.globalAlpha = LENS;
    ctx.fill();

    const all = strands(nest, o, 0, height).filter(s => LIFELONG.includes(s.kind));
    const paths = all.map(s => {
      const top = Math.max(HEADER, s.top + 1);
      const path = new Path2D();
      path.roundRect(x + s.lane * each, top, lane, Math.max(2, s.bottom - 1 - top), 2);
      return path;
    });
    const paint = (color: 'far' | 'line') =>
      all.forEach((s, i) => {
        ctx.fillStyle = lanes[s.lane][color];
        ctx.fill(paths[i]);
      });
    // While one thing is lit the rest give way to it.
    ctx.globalAlpha = 1 - 0.45 * litBy;
    paint('far');
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 4, y0, wide + 8, y1 - y0);
    ctx.clip();
    paint('line');
    ctx.restore();
    if (lit) {
      // A stage or a trip is somewhere in the thing it's part of.
      const whole = all.find(s => lit.key === s.key);
      const top = whole ? whole.top + 1 : this.yAt(lit.to);
      const bottom = whole ? whole.bottom - 1 : this.yAt(lit.from);
      const tall = Math.max(4, bottom - top);
      ctx.globalAlpha = litBy;
      ctx.fillStyle = lanes[lit.lane].lit;
      ctx.beginPath();
      ctx.roundRect(x + lit.lane * each - 1, (top + bottom - tall) / 2, lane + 2, tall, 2.5);
      ctx.fill();
    }

    if (!slim) {
      ctx.fillStyle = colors.ink;
      ctx.font = yearsFont();
      ctx.textAlign = 'right';
      ctx.globalAlpha = 0.5;
      // Years with little in them are short here, so only those with room say so.
      let last = this.yAt(o.now);
      ctx.fillText('Now', x - 10, last);
      const born = new Date(o.born).getUTCFullYear();
      for (let y = new Date(o.now - YEAR).getUTCFullYear(); y >= born; y--) {
        const at = this.yAt(utc(y));
        if (at - last < 30 || at > height - 8) continue;
        ctx.fillText(String(y), x - 10, at);
        last = at;
      }
      ctx.textAlign = 'left';
    }
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = colors.ink;
    if (over !== null) ctx.fillRect(x - 4, this.yAt(over) - 0.5, wide + 8, 1);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.roundRect(x - 4, here - 3, wide + 8, 6, 3);
    ctx.fillStyle = colors.card;
    ctx.fill();
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.4;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
