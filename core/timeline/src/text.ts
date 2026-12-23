/** Measures, cuts and wraps text for a canvas, and remembers the answers: measuring is the slow part. */
export class TextFit {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly widths = new Map<string, number>();
  private readonly cuts = new Map<string, string>();
  private readonly wraps = new Map<string, string[]>();

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }

  /** The fonts have changed. */
  clear(): void {
    this.widths.clear();
    this.cuts.clear();
    this.wraps.clear();
  }

  measure(text: string, font: string): number {
    const key = font + text;
    let w = this.widths.get(key);
    if (w === undefined) {
      if (this.widths.size > 20_000) this.widths.clear();
      this.ctx.font = font;
      w = this.ctx.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }

  /** The text, or as much of it as fits. */
  cut(text: string, font: string, room: number): string {
    if (room <= 0) return '';
    if (this.measure(text, font) <= room) return text;
    const key = `${font}${Math.floor(room / 8)}${text}`;
    let short = this.cuts.get(key);
    if (short === undefined) {
      const most = Math.floor(room / 8) * 8;
      this.ctx.font = font;
      let n = 0;
      let over = text.length;
      while (over - n > 1) {
        const mid = (n + over) >> 1;
        if (this.ctx.measureText(`${text.slice(0, mid)}…`).width <= most) n = mid;
        else over = mid;
      }
      short = n ? `${text.slice(0, n).trimEnd()}…` : '';
      if (this.cuts.size > 5000) this.cuts.clear();
      this.cuts.set(key, short);
    }
    return short;
  }

  /** The text in lines no wider than the room. */
  wrap(text: string, font: string, room: number): string[] {
    const key = `${font}${Math.round(room)}${text}`;
    let lines = this.wraps.get(key);
    if (!lines) {
      lines = [];
      let line = '';
      for (const word of text.split(/\s+/).filter(Boolean)) {
        const longer = line ? `${line} ${word}` : word;
        if (line && this.measure(longer, font) > room) {
          lines.push(line);
          line = word;
        } else line = longer;
      }
      if (line) lines.push(this.cut(line, font, room));
      if (this.wraps.size > 2000) this.wraps.clear();
      this.wraps.set(key, lines);
    }
    return lines;
  }
}
