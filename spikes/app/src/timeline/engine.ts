import type { Action } from '../client/types.ts';
import { iconFor } from '../schema/icons.ts';
import { lineOf } from '../schema/words.ts';
import type { Tokens } from '../theme/theme.ts';
import {
  clockTime,
  DAY,
  HOUR,
  longDay,
  longMonth,
  longYear,
  MIN,
  ticks,
  toClock,
  YEAR,
} from './clock.ts';

/**
 * A camera over a whole life, and one canvas. Now is at the top and the past goes
 * down. Far out it's how much there was; from a few days in it's each thing that
 * happened. It draws what it has and asks for the rest, so no key waits.
 *
 * It knows nothing of React, the server or the theme: it's handed all three.
 */

export interface Source {
  /** The actions that began between two clock times, oldest first. */
  load(from: number, to: number): Promise<Action[]>;
}
export interface View {
  at: number;
  msPerPx: number;
}
interface Listener {
  select(action: Action | null): void;
  view(view: View): void;
}
interface Item {
  c: number;
  end: number;
  action: Action;
  line: string;
}

/** Each thing is drawn when this much or less is on the screen. */
const CLOSE = 8 * DAY;
/** The steps `←` and `→` go between, as how much is on the screen. */
const LEVELS = [2 * HOUR, DAY, 7 * DAY, (60 * YEAR) / 365, YEAR, 10 * YEAR];
/** Where on the page the time you're at is. */
const FOCUS = 0.33;
const BINS = [HOUR, 6 * HOUR, DAY, 7 * DAY, 28 * DAY, 84 * DAY];

export class TimelineEngine {
  private readonly context: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private at: number;
  private msPerPx = 0;
  private toAt: number;
  private toMsPerPx = 0;
  private glide = 0;
  private frame = 0;
  private last = 0;
  private readonly now = toClock(Date.now());
  private readonly first: number;
  private readonly hours: [c: number, n: number][];
  private readonly days = new Map<number, Item[] | 'asked' | 'failed'>();
  private readonly paths = new Map<string, Path2D>();
  private readonly bins = new Map<number, Map<number, number>>();
  private selected: Item | null = null;
  private shown: { item: Item; y: number }[] = [];
  private closed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly source: Source,
    counts: [iso: string, n: number][],
    private tokens: Tokens,
    private readonly listener: Listener,
    start?: View
  ) {
    this.context = canvas.getContext('2d')!;
    this.hours = counts.map(([iso, n]) => [toClock(Date.parse(iso)), n]);
    this.first = this.hours[0]?.[0] ?? this.now - YEAR;
    this.at = this.toAt = start?.at ?? this.now;
    this.msPerPx = this.toMsPerPx = start?.msPerPx ?? 0;
  }

  // ---- What the page does to it -----------------------------------------------

  resize(width: number, height: number) {
    const ratio = devicePixelRatio;
    this.canvas.width = width * ratio;
    this.canvas.height = height * ratio;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.width = width;
    this.height = height;
    if (!this.msPerPx) this.msPerPx = this.toMsPerPx = this.whole();
    this.wake();
  }
  setTokens(tokens: Tokens) {
    this.tokens = tokens;
    this.wake();
  }
  destroy() {
    this.closed = true;
    cancelAnimationFrame(this.frame);
  }

  /** True if the key was one of its own. */
  key(key: string): boolean {
    const does: Record<string, () => void> = {
      ArrowRight: () => this.level(-1),
      ArrowLeft: () => this.level(1),
      ArrowDown: () => (this.glide = -1),
      ArrowUp: () => (this.glide = 1),
      j: () => this.step(1),
      k: () => this.step(-1),
      0: () => this.showAll(),
      t: () => this.go(this.now),
      Escape: () => this.select(null),
    };
    if (!does[key]) return false;
    does[key]();
    this.wake();
    return true;
  }
  keyUp(key: string) {
    if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
    this.glide = 0;
    this.wake();
  }
  pan(px: number) {
    this.at = this.toAt = this.moved(this.at, px);
    this.wake();
  }
  /** Zooms about a point on the page, which stays where it is. */
  zoom(by: number, y: number) {
    const c = this.timeAt(y);
    this.msPerPx = this.toMsPerPx = this.zoomWithin(this.msPerPx * by);
    this.at = this.toAt = this.within(c + (y - this.height * FOCUS) * this.msPerPx);
    this.wake();
  }
  click(y: number) {
    if (this.isClose) {
      const near = this.shown
        .map(s => ({ ...s, off: Math.abs(s.y - y) }))
        .sort((a, b) => a.off - b.off)[0];
      this.select(near && near.off < this.tokens.row ? near.item : null);
    } else {
      this.toAt = this.within(this.timeAt(y));
      this.level(-1);
    }
    this.wake();
  }
  showAll() {
    this.toMsPerPx = this.whole();
    this.toAt = this.now;
  }
  go(c: number) {
    this.toAt = this.within(c);
  }

  // ---- Where things are ---------------------------------------------------------

  /** Where the time you're at is. The page stops at now, so near it this moves up instead. */
  private get focus() {
    return Math.min(this.height * FOCUS, this.top + (this.now - this.at) / this.msPerPx);
  }
  private get top() {
    return this.head + this.tokens.row * 0.7;
  }
  /** Moving the page from now starts it moving at once, not when you're a third of the way down. */
  private moved(from: number, px: number) {
    const edge = this.now - (this.height * FOCUS - this.top) * this.msPerPx;
    return this.within((px > 0 ? Math.min(from, edge) : from) - px * this.msPerPx);
  }
  private get isClose() {
    return this.msPerPx * this.height <= CLOSE;
  }
  private yOf = (c: number) => this.focus + (this.at - c) / this.msPerPx;
  private timeAt = (y: number) => this.at - (y - this.focus) * this.msPerPx;
  private within = (c: number) => Math.min(this.now, Math.max(this.first, c));
  /** From now down to the first thing there is, with a little room under it. */
  private whole = () => ((this.now - this.first) * 1.05) / Math.max(1, this.height - this.top);
  private zoomWithin = (msPerPx: number) =>
    Math.min(
      Math.max(this.whole(), (LEVELS[1] * 1.1) / this.height),
      Math.max((20 * MIN) / this.height, msPerPx)
    );

  private level(by: 1 | -1) {
    const span = this.toMsPerPx * this.height;
    const to =
      by < 0
        ? LEVELS.findLast(level => level < span * 0.95)
        : LEVELS.find(level => level > span * 1.05);
    this.toMsPerPx = this.zoomWithin(to ? to / this.height : by > 0 ? this.whole() : 0);
  }

  /** The next thing, down into the past or up. Far out there's nothing to step to, so it goes in. */
  private step(by: 1 | -1) {
    if (!this.isClose) {
      this.toMsPerPx = this.zoomWithin(DAY / this.height);
      return;
    }
    const items = this.loaded();
    const from = this.selected?.c ?? this.at;
    const index = this.selected ? items.indexOf(this.selected) : -1;
    const next =
      index >= 0
        ? items[index + by]
        : by > 0
          ? items.find(i => i.c <= Math.max(from, this.first + HOUR))
          : items.findLast(i => i.c >= from);
    if (next) this.select(next);
    // Past the edge of what's here: go to where the next ones are.
    else this.toAt = this.within(this.toAt - by * DAY);
  }
  /** Everything held for the days around here, newest first. */
  private loaded(): Item[] {
    const today = Math.floor(this.toAt / DAY);
    const items: Item[] = [];
    for (let day = today + 8; day >= today - 8; day--) {
      const held = this.days.get(day);
      if (Array.isArray(held)) items.push(...held.toReversed());
    }
    return items;
  }
  private select(item: Item | null) {
    this.selected = item;
    if (item) this.toAt = this.within(item.c);
    this.listener.select(item?.action ?? null);
  }

  // ---- Asking for more ----------------------------------------------------------

  private want(from: number, to: number) {
    for (let day = Math.floor(from / DAY) - 1; day <= Math.floor(to / DAY) + 1; day++) {
      if (this.days.has(day) || day * DAY > this.now) continue;
      this.days.set(day, 'asked');
      this.source.load(day * DAY, (day + 1) * DAY).then(
        actions => {
          const items = actions.map(action => {
            // A date with no time to it is the same date in every zone.
            const read = (iso: string) =>
              action.vague ? Date.parse(iso) : toClock(Date.parse(iso));
            const c = read(action.start);
            const end = action.end ? read(action.end) : c;
            return { c, end, action, line: lineOf(action) };
          });
          this.days.set(
            day,
            items.sort((a, b) => a.c - b.c)
          );
          this.wake();
        },
        () => {
          // Asked for again the next time it's gone to.
          this.days.set(day, 'failed');
          this.wake();
        }
      );
    }
  }
  /** Counts in even stretches, made from the hours once for each size. */
  private binned(size: number): Map<number, number> {
    const had = this.bins.get(size);
    if (had) return had;
    const bins = new Map<number, number>();
    for (const [c, n] of this.hours) {
      const bin = Math.floor(c / size);
      bins.set(bin, (bins.get(bin) ?? 0) + n);
    }
    this.bins.set(size, bins);
    return bins;
  }

  private countOf(from: number, to: number): number {
    let sum = 0;
    for (const [c, n] of this.hours) if (c >= from && c < to) sum += n;
    return sum;
  }

  // ---- The frame loop: runs only while something moves ----------------------------

  private wake() {
    if (!this.frame && !this.closed) this.frame = requestAnimationFrame(this.tick);
  }
  private readonly tick = (time: number) => {
    const dt = this.last ? Math.min(50, time - this.last) : 16;
    this.frame = 0;
    const moving = this.advance(dt);
    this.last = moving ? time : 0;
    this.draw();
    if (moving) this.wake();
    else this.listener.view({ at: this.at, msPerPx: this.msPerPx });
  };
  private advance(dt: number): boolean {
    const ease = 1 - Math.exp(-dt / 70);
    if (this.glide) this.toAt = this.moved(this.toAt, -this.glide * dt * 0.6);
    const zoom = Math.log(this.toMsPerPx / this.msPerPx);
    const pan = this.toAt - this.at;
    const zooming = Math.abs(zoom) > 0.002;
    const panning = Math.abs(pan / this.msPerPx) > 0.2;
    this.msPerPx = zooming ? this.msPerPx * Math.exp(zoom * ease) : this.toMsPerPx;
    this.at = panning ? this.at + pan * ease : this.toAt;
    return zooming || panning || this.glide !== 0;
  }

  /** How tall the title's strip is. */
  private get head() {
    return Math.max(this.tokens.row * 1.3, this.tokens.title * 1.7);
  }

  // ---- Drawing ------------------------------------------------------------------

  private draw() {
    const { context: g, tokens: k, width, height } = this;
    if (!width || !height) return;
    g.fillStyle = k.ground;
    g.fillRect(0, 0, width, height);
    g.fillStyle = k.spine;
    g.fillRect(0, 0, k.dates, height);
    g.textBaseline = 'middle';
    const top = Math.max(0, this.yOf(this.now));

    // The line runs from now to the first thing there is.
    g.fillStyle = k.spineRule;
    g.fillRect(k.dates - k.line / 2, top, k.line, Math.min(height, this.yOf(this.first)) - top);

    if (this.isClose) this.drawItems();
    else this.drawBars();
    this.drawDates();
  }

  private drawDates() {
    const { context: g, tokens: k, width, height } = this;
    // Its name is at the top for as long as you're in it.
    const span = this.msPerPx * height;
    const name = span < 3 * DAY ? longDay : span < YEAR ? longMonth : longYear;
    const edge = k.dates - k.gap - k.marker / 2;
    const marks = ticks(
      this.timeAt(height),
      Math.min(this.now, this.timeAt(0)),
      this.msPerPx,
      k.row * 1.6
    );
    // The figure for a date is for all of it, up to the next one or to now.
    const upTo = new Map(
      [...marks].sort((a, b) => a.c - b.c).map(({ c }, i, all) => [c, all[i + 1]?.c])
    );
    for (const { c, label, major } of marks) {
      const y = this.yOf(c);
      if (y < this.head + k.row / 2) continue;
      const strong = major || (k.figures && !this.isClose);
      g.textAlign = k.labels;
      g.font = strong ? k.fontMajor : k.fontSmall;
      g.fillStyle = strong ? k.onSpine : k.onSpineSoft;
      g.fillText(label, k.labels === 'left' ? k.gap : edge, y);
      if (k.figures && !this.isClose) {
        g.textAlign = 'right';
        g.font = k.fontSmall;
        g.fillText(this.countOf(c, upTo.get(c) ?? this.now + HOUR).toLocaleString(), edge, y);
      }
      if (this.isClose && this.shown.some(p => Math.abs(p.y - y) <= k.marker / 2)) continue;
      g.fillStyle = k.spineRule;
      g.fillRect(k.dates - k.gap / 2, y, k.gap / 2, 1);
    }
    g.fillStyle = k.ground;
    g.fillRect(0, 0, width, this.head);
    g.fillStyle = k.spine;
    g.fillRect(0, 0, k.dates, this.head);
    g.textAlign = 'left';
    g.font = k.fontTitle;
    g.fillStyle = k.ink;
    const title = name(this.at);
    g.fillText(k.caps ? title.toUpperCase() : title, k.gap, this.head * 0.54);
    g.fillStyle = k.rule;
    g.fillRect(0, this.head, width, 1);
  }

  /** Far out: how much there was, in stretches tall enough to see. */
  private drawBars() {
    const { context: g, tokens: k, width, height } = this;
    this.shown = [];
    const size = BINS.find(bin => bin / this.msPerPx >= 4) ?? BINS[BINS.length - 1];
    const bins = this.binned(size);
    let most = 1;
    for (const n of bins.values()) most = Math.max(most, n);
    const room = Math.min(k.bars, width - k.dates - k.gap * 2);
    const tall = Math.max(1, size / this.msPerPx - k.barGap);
    g.fillStyle = k.bar;
    for (let bin = Math.floor(this.timeAt(height) / size); bin <= this.timeAt(0) / size; bin++) {
      const n = bins.get(bin);
      // By its root, so a quiet stretch can still be seen beside a busy one.
      if (!n) continue;
      const wide = Math.sqrt(n / most) * room;
      g.beginPath();
      const round = Math.min(k.barRadius, tall / 2, wide / 2);
      g.roundRect(k.dates + k.gap / 2, this.yOf((bin + 1) * size), wide, tall, [
        0,
        round,
        round,
        0,
      ]);
      g.fill();
    }
  }

  /** Close in: each thing, with as many in words as there's room for. */
  private drawItems() {
    const { context: g, tokens: k, width, height } = this;
    const [from, to] = [this.timeAt(height), this.timeAt(0)];
    this.want(from, to);
    const items: Item[] = [];
    let waiting = false;
    for (let day = Math.floor(to / DAY) + 1; day >= Math.floor(from / DAY) - 1; day--) {
      const held = this.days.get(day);
      if (Array.isArray(held)) items.push(...held.toReversed());
      else if (held) waiting = true;
    }
    // The one you're on always has its words, and the others fit round it.
    const placed: { item: Item; y: number }[] = [];
    const fits = (y: number) => placed.every(p => Math.abs(p.y - y) >= k.row);
    const inView = items
      .map(item => ({ item, y: this.yOf(item.c) }))
      .filter(({ y }) => y > k.row && y < height + k.row);
    const on = inView.find(p => p.item === this.selected);
    for (const p of on ? [on, ...inView.filter(q => q !== on)] : inView)
      if (fits(p.y)) placed.push(p);
    this.shown = placed;

    for (const { item, y } of inView) {
      // How long it lasted, along the line.
      if (item.end - item.c > this.msPerPx * 4 && item.end - item.c < 2 * DAY) {
        const end = Math.max(k.row, this.yOf(item.end));
        g.fillStyle = item === this.selected ? k.chosenMarker : k.bar;
        g.fillRect(k.dates - k.line, end, k.line * 2, y - end);
      }
      g.fillStyle = k.faint;
      g.fillRect(k.dates, y, k.gap / 2, 1);
    }
    for (const { item, y } of placed) {
      const chosen = item === this.selected;
      const left = k.dates + k.marker / 2 + k.gap;
      if (chosen) {
        g.fillStyle = k.chosen;
        g.beginPath();
        g.roundRect(
          left - k.gap / 2,
          y - k.row / 2 + 1,
          width - left - k.gap / 2,
          k.row - 2,
          k.radius
        );
        g.fill();
      }
      g.fillStyle = chosen ? k.chosenMarker : k.markerFill;
      g.strokeStyle = chosen ? k.chosenMarker : k.markerEdge;
      g.lineWidth = 1;
      g.beginPath();
      const round = Math.min(k.markerRadius, k.marker / 2);
      g.roundRect(k.dates - k.marker / 2, y - k.marker / 2, k.marker, k.marker, round);
      g.fill();
      g.stroke();
      this.icon(item.action.type, k.dates, y, chosen ? k.onChosenMarker : k.onMarker);

      g.textAlign = 'left';
      g.font = k.fontSmall;
      g.fillStyle = chosen ? k.onChosenSoft : k.soft;
      const time = item.action.vague ? '' : clockTime(item.c);
      g.fillText(time, left, y);
      const words = left + g.measureText('00:00').width + k.gap;
      g.font = chosen ? k.fontStrong : k.font;
      g.fillStyle = chosen ? k.onChosen : k.ink;
      g.fillText(this.fit(item.line, width - words - k.gap), words, y);
    }
    if (!inView.length) {
      g.textAlign = 'left';
      g.font = k.font;
      g.fillStyle = k.faint;
      const held = [...this.days.values()].includes('failed')
        ? "Can't reach the server"
        : 'Nothing here';
      g.fillText(waiting ? 'Loading' : held, k.dates + k.marker / 2 + k.gap, this.focus);
    }
  }

  private icon(type: string, x: number, y: number, colour: string) {
    const { context: g, tokens: k } = this;
    let path = this.paths.get(type);
    if (!path) {
      path = new Path2D();
      for (const [, { d }] of iconFor(type)) path.addPath(new Path2D(String(d)));
      this.paths.set(type, path);
    }
    const scale = k.icon / 24;
    g.save();
    g.translate(x - k.icon / 2, y - k.icon / 2);
    g.scale(scale, scale);
    g.strokeStyle = colour;
    g.lineWidth = k.stroke;
    g.lineCap = g.lineJoin = 'round';
    g.stroke(path);
    g.restore();
  }
  private fit(words: string, room: number): string {
    const { context: g } = this;
    if (g.measureText(words).width <= room) return words;
    let [low, high] = [0, words.length];
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (g.measureText(`${words.slice(0, middle)}…`).width <= room) low = middle;
      else high = middle - 1;
    }
    return `${words.slice(0, low).trimEnd()}…`;
  }
}
