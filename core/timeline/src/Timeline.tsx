import { ActionIcon, Button, Kbd, Modal } from '@mantine/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readTokens } from '@chronicle.app/ui/theme';
import { commandFor, COMMANDS, scrubKey, type Ui } from './commands.js';
import type { Overview, TimelineSource } from './data/types.js';
import { LEVELS, TimelineEngine, type LevelName, type Place, type View } from './engine.js';
import { JumpBox } from './JumpBox.js';
import { isNode, type Node } from './nest.js';
import { ageAt } from './time.js';

interface TimelineProps {
  /** Where it gets everything. A new one starts it again. */
  source: TimelineSource;
  /** Where to begin. The whole life, unless it's given. */
  start?: Place;
  /** What you're on, once you've stopped or slowed down. */
  onSelect?: (node: Node | null) => void;
  /** Where you are, once you've stopped, for keeping. */
  onView?: (place: Place) => void;
  /** Enter, or a second click, on something with nothing more inside it. */
  onOpen?: (node: Node) => void;
  /** One among other things on a page, which keeps the page's keys and scrolling for itself. */
  still?: boolean;
}

/** Further than this and it's a drag, not a click. */
const MOVED = 4;
/** Told where it is this long after it stops. */
const REST = 300;

/** Nothing is typed there and no menu is open, so a key is for the timeline. */
const isFree = ({ target, key, metaKey, ctrlKey, altKey }: KeyboardEvent) => {
  const inside = (selector: string) => target instanceof Element && target.closest(selector);
  if (metaKey || ctrlKey || altKey) return false;
  if (inside('input:not([type=radio]), textarea, [role=menu], [role=dialog]')) return false;
  // A link or button is still the one focused after it's clicked, and keeps only these two.
  return !((key === 'Enter' || key === ' ') && inside('button, a'));
};
const write = (element: HTMLElement | null, words: string) => {
  if (element && element.textContent !== words) element.textContent = words;
};

/** The timeline and the frame around it: where you are, how far in, and the jump box. */
export function Timeline({ source, start, onSelect, onView, onOpen, still }: TimelineProps) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLElement>(null);
  const date = useRef<HTMLSpanElement>(null);
  const year = useRef<HTMLSpanElement>(null);
  const beyond = useRef<HTMLSpanElement>(null);
  const engine = useRef<TimelineEngine>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [failed, setFailed] = useState('');
  const [tries, setTries] = useState(0);
  const [level, setLevel] = useState<LevelName>('Life');
  const [jumping, setJumping] = useState(false);
  const [help, setHelp] = useState(false);
  const latest = useRef({ onSelect, onView, onOpen });
  latest.current = { onSelect, onView, onOpen };
  const first = useRef(start);

  // The engine, and what it tells the frame. Words that change every frame are written
  // straight to the page. React hears only about what you're on and the zoom.
  useLayoutEffect(() => {
    const element = canvas.current!;
    const box = stage.current!;
    const made = new TimelineEngine(element);
    engine.current = made;
    let gone = false;
    let life: Overview | null = null;
    let shown: Node | null = null;
    let telling = 0;
    let keeping = 0;
    const tell = () => {
      telling = 0;
      latest.current.onSelect?.(shown);
    };
    made.onView = ({ top, level: now, selected, moving }: View) => {
      write(date.current, top.title[0] ?? '');
      write(year.current, top.title[1] ?? '');
      const age = life && !life.ageless ? ageAt(top.t, life.born) : '';
      write(beyond.current, [age, top.beyond].filter(Boolean).join(', '));
      // Over the dates and the cards they name.
      head.current!.style.setProperty('--dates', `${top.dates}px`);
      head.current!.style.setProperty('--cards', `${top.cards}px`);
      setLevel(now);
      const on = isNode(selected) ? selected : null;
      if (on?.id !== shown?.id) {
        shown = on;
        if (!telling) telling = window.setTimeout(tell, moving ? 90 : 0);
      }
      clearTimeout(keeping);
      keeping = window.setTimeout(() => latest.current.onView?.(made.place), REST);
    };
    const recolour = () => made.setTokens(readTokens(element));
    recolour();
    const fit = () => made.resize(box.clientWidth, box.clientHeight);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    /** Said by core/design when the theme changes. Mantine says light and dark on the page itself. */
    document.addEventListener('chronicle-theme', recolour);
    const scheme = new MutationObserver(recolour);
    scheme.observe(document.documentElement, {
      attributeFilter: ['data-mantine-color-scheme', 'data-look'],
    });

    setOverview(null);
    setFailed('');
    source.overview().then(
      answer => {
        if (gone) return;
        life = answer;
        made.load(answer, source, first.current);
        if (!first.current) made.wholeLife(false);
        setOverview(answer);
      },
      (error: Error) => {
        if (!gone) setFailed(error.message);
      }
    );
    return () => {
      gone = true;
      // So it starts again from here, if it does.
      if (made.store) first.current = made.place;
      watch.disconnect();
      scheme.disconnect();
      document.removeEventListener('chronicle-theme', recolour);
      clearTimeout(telling);
      clearTimeout(keeping);
      made.dispose();
    };
  }, [source, tries]);

  useEffect(() => {
    if (still) return;
    const e = engine.current!;
    const openFully = () => {
      if (isNode(e.selected)) latest.current.onOpen?.(e.selected);
    };
    const ui: Ui = {
      openJump: () => setJumping(true),
      toggleHelp: () => setHelp(h => !h),
      openFully,
    };
    const held = new Map<string, () => void>();
    const down = (event: KeyboardEvent) => {
      if (!e.store || !isFree(event)) return;
      if (e.scrubbing) {
        event.preventDefault();
        scrubKey(e, event);
        return;
      }
      const command = commandFor(event);
      if (!command) return;
      event.preventDefault();
      if (event.repeat && !command.repeats) return;
      // So Enter then goes into what you're on, not the link or button clicked before.
      canvas.current!.focus({ preventScroll: true });
      // A pointer left lying there isn't pointing at anything.
      e.hover(-1, 0);
      if (command.release) held.set(event.code, () => command.release!(e));
      command.run(e, ui, event);
    };
    const up = (event: KeyboardEvent) => {
      held.get(event.code)?.();
      held.delete(event.code);
    };
    const letGo = () => {
      for (const release of held.values()) release();
      held.clear();
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!e.store) return;
      // What's under the pointer is going by, not pointed at.
      e.hover(-1, 0);
      // A pinch comes as a wheel with Control held.
      if (event.ctrlKey) e.pinch(event.deltaY * 0.01);
      else e.scrollBy(event.deltaY);
    };

    const target = canvas.current!;
    /** What's being dragged, from where, and how fast it's going. */
    let drag: { map: boolean; from: number; y: number; at: number; speed: number } | null = null;
    let moved = false;
    const press = (event: PointerEvent) => {
      if (!e.store || event.button !== 0 || drag) return;
      const { offsetX, offsetY: y, timeStamp: at, pointerId } = event;
      const map = e.scrubHover(offsetX, y);
      drag = { map, from: y, y, at, speed: 0 };
      moved = false;
      target.setPointerCapture(pointerId);
      if (map) {
        e.scrub();
        e.scrubTo(y);
      }
    };
    const move = (event: PointerEvent) => {
      if (!e.store) return;
      const { offsetX, offsetY: y, timeStamp: at } = event;
      if (!drag) {
        const map = e.scrubHover(offsetX, y);
        const found = e.hover(map ? -1 : offsetX, y);
        target.classList.toggle('pointing', map || found);
        return;
      }
      if (!moved && Math.abs(y - drag.from) < MOVED) return;
      moved = true;
      if (drag.map) e.scrubTo(y, true);
      else {
        e.hover(-1, 0);
        e.scrollBy(drag.y - y);
        if (at > drag.at) drag.speed = (drag.y - y) / (at - drag.at);
      }
      Object.assign(drag, { y, at });
    };
    const lift = (event: PointerEvent) => {
      if (!drag) return;
      const { map, at, speed } = drag;
      drag = null;
      const { type, pointerType, offsetX, offsetY, timeStamp } = event;
      if (map) {
        if (type === 'pointercancel') e.cancelScrub();
        else e.land();
        e.scrubHover(pointerType === 'mouse' ? offsetX : -1, offsetY);
      } else if (moved) {
        if (timeStamp - at < 60) e.fling(speed);
      } else if (type === 'pointerup' && !e.press(offsetX, offsetY)) openFully();
    };
    const leave = () => {
      if (drag) return;
      e.scrubHover(-1);
      e.hover(-1, 0);
    };
    const quiet = new AbortController();
    const { signal } = quiet;
    target.addEventListener('pointerdown', press, { signal });
    target.addEventListener('pointermove', move, { signal });
    target.addEventListener('pointerup', lift, { signal });
    target.addEventListener('pointercancel', lift, { signal });
    target.addEventListener('pointerleave', leave, { signal });
    target.addEventListener('wheel', wheel, { passive: false, signal });
    window.addEventListener('keydown', down, { signal });
    window.addEventListener('keyup', up, { signal });
    window.addEventListener('blur', letGo, { signal });
    return () => quiet.abort();
  }, [source, tries, still]);

  const closeJump = useCallback(() => setJumping(false), []);
  return (
    <div className="timeline-stage" ref={stage}>
      <canvas
        ref={canvas}
        className="timeline-canvas"
        tabIndex={still ? -1 : 0}
        aria-label="Timeline. Up and down move, left and right zoom, J and K go to the next and last thing, and question mark lists every key."
      />
      <header className="timeline-head" ref={head}>
        <p className="timeline-date" aria-live="polite">
          <span ref={date} />
          <span className="timeline-year" ref={year} />
        </p>
        <span className="timeline-beyond" ref={beyond} />
        {!still && overview && (
          <div className="timeline-levels" role="group" aria-label="Zoom">
            <ActionIcon
              className="timeline-step"
              aria-label="Zoom out"
              onClick={() => engine.current!.zoomOnce(-1)}
            >
              −
            </ActionIcon>
            {LEVELS.map(({ name }, i) => (
              <Button
                key={name}
                size="compact-xs"
                variant={name === level ? 'filled' : 'subtle'}
                aria-pressed={name === level}
                onClick={() => engine.current!.level(i)}
              >
                {name}
              </Button>
            ))}
            <ActionIcon
              className="timeline-step"
              aria-label="Zoom in"
              onClick={() => engine.current!.zoomOnce(1)}
            >
              +
            </ActionIcon>
            <ActionIcon aria-label="Go to a date or a name" onClick={() => setJumping(true)}>
              <Kbd>/</Kbd>
            </ActionIcon>
            <ActionIcon className="timeline-by-key" aria-label="Keys" onClick={() => setHelp(true)}>
              <Kbd>?</Kbd>
            </ActionIcon>
          </div>
        )}
      </header>
      {!overview && (
        <div className="timeline-opening" role="status">
          {failed || 'Opening your life…'}
          {failed && <Button onClick={() => setTries(n => n + 1)}>Try again</Button>}
        </div>
      )}
      {jumping && overview && (
        <JumpBox engine={engine.current!} overview={overview} onClose={closeJump} />
      )}
      <Modal opened={help} onClose={() => setHelp(false)} title="Keys" size="xl">
        <div className="timeline-keys">
          {[...new Set(COMMANDS.map(c => c.group))].map(group => (
            <section key={group}>
              <h3 className="heading">{group}</h3>
              <div className="keys">
                {COMMANDS.filter(c => c.group === group).map(c => (
                  <div key={c.name} className="key-line">
                    <Kbd>{c.shown}</Kbd>
                    <span className="note">{c.says}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </Modal>
    </div>
  );
}
