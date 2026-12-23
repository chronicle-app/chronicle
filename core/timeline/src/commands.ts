import { LEVELS, type TimelineEngine } from './engine.js';

/** What the frame around the timeline can do, for the commands that aren't about moving. */
export interface Ui {
  openJump(): void;
  toggleHelp(): void;
  /** There's nothing more inside what you're on, so it's for the app to open. */
  openFully(): void;
}

export interface Command {
  name: string;
  /** Values of KeyboardEvent.key. */
  keys: string[];
  /** As shown in the help. */
  shown: string;
  says: string;
  group: 'Move' | 'Zoom' | 'Jump' | 'Show';
  run(engine: TimelineEngine, ui: Ui, event: KeyboardEvent): void;
  /** Set when holding the key means something; the keyboard's own repeats are then ignored. */
  release?(engine: TimelineEngine): void;
  /** Whether the keyboard's repeats run it again. */
  repeats?: boolean;
}

/** Every key goes through one of these. */
export const COMMANDS: Command[] = [
  {
    name: 'down',
    keys: ['ArrowDown'],
    shown: '↓',
    says: 'Down. Hold to glide, with Shift to go faster',
    group: 'Move',
    run: (e, _, k) => e.glide(1, k.shiftKey),
    release: e => e.stopGlide(),
  },
  {
    name: 'up',
    keys: ['ArrowUp'],
    shown: '↑',
    says: 'Up',
    group: 'Move',
    run: (e, _, k) => e.glide(-1, k.shiftKey),
    release: e => e.stopGlide(),
  },
  {
    name: 'next',
    keys: ['j'],
    shown: 'j',
    says: 'Next thing',
    group: 'Move',
    run: e => e.next(1),
    repeats: true,
  },
  {
    name: 'previous',
    keys: ['k'],
    shown: 'k',
    says: 'Previous thing',
    group: 'Move',
    run: e => e.next(-1),
    repeats: true,
  },
  {
    name: 'next-life-event',
    keys: ['J', ']'],
    shown: 'J',
    says: 'Next life event',
    group: 'Move',
    run: e => e.nextLifeEvent(1),
    repeats: true,
  },
  {
    name: 'previous-life-event',
    keys: ['K', '['],
    shown: 'K',
    says: 'Previous life event',
    group: 'Move',
    run: e => e.nextLifeEvent(-1),
    repeats: true,
  },
  {
    name: 'next-change',
    keys: ['.'],
    shown: '.',
    says: 'Next move, job or person',
    group: 'Move',
    run: e => e.nextChange(1),
    repeats: true,
  },
  {
    name: 'previous-change',
    keys: [','],
    shown: ',',
    says: 'Previous move, job or person',
    group: 'Move',
    run: e => e.nextChange(-1),
    repeats: true,
  },
  {
    name: 'screen-down',
    keys: [' ', 'PageDown'],
    shown: 'Space',
    says: 'One screen down, or up with Shift',
    group: 'Move',
    run: (e, _, k) => e.screenful(k.shiftKey ? -1 : 1),
    repeats: true,
  },
  {
    name: 'screen-up',
    keys: ['PageUp'],
    shown: 'Page up',
    says: 'One screen up',
    group: 'Move',
    run: e => e.screenful(-1),
    repeats: true,
  },

  {
    name: 'zoom-in',
    keys: ['ArrowRight', '=', '+', 'l'],
    shown: '→',
    says: 'Zoom in a level. Hold to keep going',
    group: 'Zoom',
    run: e => e.zoom(1),
    release: e => e.stopZoom(),
  },
  {
    name: 'zoom-out',
    keys: ['ArrowLeft', '-', '_', 'h'],
    shown: '←',
    says: 'Zoom out a level',
    group: 'Zoom',
    run: e => e.zoom(-1),
    release: e => e.stopZoom(),
  },
  {
    name: 'open',
    keys: ['Enter'],
    shown: 'Enter',
    says: 'Into the thing you’re on, and then its own page',
    group: 'Zoom',
    run(e, ui) {
      if (!e.open()) ui.openFully();
    },
  },
  {
    name: 'whole-life',
    keys: ['0'],
    shown: '0',
    says: 'Whole life',
    group: 'Zoom',
    run: e => e.wholeLife(),
  },
  ...LEVELS.slice(1).map((level, i): Command => ({
    name: `level-${level.name.toLowerCase()}`,
    keys: [String(i + 1)],
    shown: String(i + 1),
    says: level.name,
    group: 'Zoom',
    run: e => e.level(i + 1),
  })),

  {
    name: 'jump',
    keys: ['/', 'g'],
    shown: '/',
    says: 'Jump to a date or a name',
    group: 'Jump',
    run: (_, ui) => ui.openJump(),
  },
  { name: 'now', keys: ['n'], shown: 'n', says: 'Now', group: 'Jump', run: e => e.now() },
  {
    name: 'scrub',
    keys: ['a'],
    shown: 'a',
    says: 'Your whole life on one bar. Hold it, go anywhere, let go',
    group: 'Jump',
    run: e => e.scrub(),
    release: e => e.endScrub(),
  },
  {
    name: 'year-back',
    keys: ['y'],
    shown: 'y',
    says: 'Same day, a year earlier',
    group: 'Jump',
    run: e => e.yearsAway(-1),
    repeats: true,
  },
  {
    name: 'year-on',
    keys: ['Y'],
    shown: 'Y',
    says: 'Same day, a year later',
    group: 'Jump',
    run: e => e.yearsAway(1),
    repeats: true,
  },
  {
    name: 'random',
    keys: ['r'],
    shown: 'r',
    says: 'Somewhere at random',
    group: 'Jump',
    run: e => e.random(),
  },
  {
    name: 'back',
    keys: ['b', 'Backspace', 'Escape'],
    shown: 'b',
    says: 'Back to where you were',
    group: 'Jump',
    run: e => e.retrace(-1),
  },
  {
    name: 'forward',
    keys: ['f'],
    shown: 'f',
    says: 'Forward again',
    group: 'Jump',
    run: e => e.retrace(1),
  },

  {
    name: 'lanes',
    keys: ['x'],
    shown: 'x',
    says: 'The lanes: where, doing, with and also',
    group: 'Show',
    run: e => e.toggleLanes(),
  },
  {
    name: 'help',
    keys: ['?'],
    shown: '?',
    says: 'These keys',
    group: 'Show',
    run: (_, ui) => ui.toggleHelp(),
  },
];

const byKey = new Map(COMMANDS.flatMap(c => c.keys.map(key => [key, c] as const)));
export const commandFor = (event: KeyboardEvent) => byKey.get(event.key);

/** While the scrubber is open the usual keys move along it instead. False for a key that does nothing there. */
export function scrubKey(engine: TimelineEngine, event: KeyboardEvent): boolean {
  const along: Record<string, () => void> = {
    j: () => engine.scrubStep(1),
    k: () => engine.scrubStep(-1),
    l: () => engine.scrubInto(),
    h: () => engine.scrubOut(),
    ArrowDown: () => engine.scrubYear(1),
    ArrowUp: () => engine.scrubYear(-1),
    ArrowRight: () => engine.scrubInto(),
    ArrowLeft: () => engine.scrubOut(),
  };
  const once: Record<string, () => void> = {
    a: () => engine.land(),
    Enter: () => engine.land(),
    Escape: () => engine.cancelScrub(),
  };
  const run = along[event.key] ?? (event.repeat ? undefined : once[event.key]);
  run?.();
  return run !== undefined;
}
