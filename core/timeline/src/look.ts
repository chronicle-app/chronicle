import type { Tokens } from '@chronicle.app/ui/theme';

/**
 * The theme, as the canvas uses it now. There's one theme on a page, so there's one of
 * these, and every font and shape on the canvas comes from it.
 */
export const look = {
  family: 'sans-serif',
  /** How thick the line down the page is. */
  line: 8,
  /** The most a card's corners are rounded. */
  radius: 10,
  shadow: 'transparent',
  onAccent: 'white',
  /** On a lane's own colour, as red, green and blue. */
  onLane: [255, 255, 255],
};

let probe: CanvasRenderingContext2D | null = null;
/** Any colour CSS can say, as red, green and blue. */
export function rgb(colour: string): number[] {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = colour;
  probe.fillRect(0, 0, 1, 1);
  return Array.from(probe.getImageData(0, 0, 1, 1).data.subarray(0, 3));
}

export function setTokens(tokens: Tokens): void {
  look.family = tokens.family;
  look.line = tokens.line;
  look.radius = tokens.radius;
  look.shadow = tokens.shadow;
  look.onAccent = tokens.onAccent;
  look.onLane = rgb(tokens.onLane);
}
