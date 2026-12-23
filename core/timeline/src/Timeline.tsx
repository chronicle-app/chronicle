import { useComputedColorScheme } from '@mantine/core';
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import type { Action } from '@chronicle.app/client';
import { readTokens } from '@chronicle.app/ui/theme';
import { TimelineEngine, type Source, type Span, type View } from './engine.js';

export interface TimelineHandle {
  show(span: Span): void;
}
interface TimelineProps {
  ref?: Ref<TimelineHandle>;
  source: Source;
  /** How many actions in each hour that had any. */
  counts: [iso: string, n: number][];
  start?: View;
  onSelect: (action: Action | null) => void;
  onView: (view: View, span: number) => void;
  onOpen: () => void;
  /** One among other things on a page, which keeps the page's keys and scrolling for itself. */
  still?: boolean;
}

/** The canvas, its size, its keys and its colours. What to draw is the engine's. */
export function Timeline({
  ref,
  source,
  counts,
  start,
  onSelect,
  onView,
  onOpen,
  still,
}: TimelineProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<TimelineEngine>(null);
  useImperativeHandle(ref, () => ({ show: span => engine.current?.show(span) }), []);
  const latest = useRef({ onSelect, onView, onOpen });
  latest.current = { onSelect, onView, onOpen };
  const first = useRef(start);
  const scheme = useComputedColorScheme();

  useEffect(() => {
    const element = canvas.current!;
    const made = new TimelineEngine(
      element,
      source,
      counts,
      readTokens(element),
      {
        select: action => latest.current.onSelect(action),
        view: (view, span) => latest.current.onView(view, span),
      },
      first.current
    );
    engine.current = made;
    const watch = new ResizeObserver(([entry]) => {
      made.setTokens(readTokens(element));
      made.resize(entry.contentRect.width, entry.contentRect.height);
    });
    watch.observe(element);

    /**
     * Keys work anywhere on the page but in a field or an open menu. A link or button
     * keeps only Enter and Space, as it's still the one focused after it's clicked.
     */
    const busy = (e: KeyboardEvent) =>
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      Boolean(
        (e.target as Element).closest?.(
          'input:not([type=radio]), textarea, [role=menu], [role=dialog]'
        )
      ) ||
      ((e.key === 'Enter' || e.key === ' ') &&
        Boolean((e.target as Element).closest?.('button, a')));
    const down = (e: KeyboardEvent) => {
      if (busy(e)) return;
      if (e.key === 'Enter') latest.current.onOpen();
      else if (made.key(e.key)) {
        e.preventDefault();
        // So Enter then opens what you're on, not the link or button clicked before.
        element.focus({ preventScroll: true });
      }
    };
    const up = (e: KeyboardEvent) => made.keyUp(e.key);
    const away = () => {
      made.keyUp('ArrowDown');
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      // A pinch comes as a wheel with Control held.
      if (e.ctrlKey || e.metaKey) made.zoom(Math.exp(e.deltaY * 0.01), e.offsetY);
      else made.pan(e.deltaY);
    };
    /** `chronicle-theme` is said by core/design when the theme changes. */
    const recolour = () => made.setTokens(readTokens(element));
    document.addEventListener('chronicle-theme', recolour);
    if (still)
      return () => {
        made.destroy();
        watch.disconnect();
        document.removeEventListener('chronicle-theme', recolour);
      };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', away);
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      made.destroy();
      watch.disconnect();
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', away);
      document.removeEventListener('chronicle-theme', recolour);
      element.removeEventListener('wheel', wheel);
    };
  }, [source, counts, still]);

  useEffect(() => engine.current?.setTokens(readTokens(canvas.current!)), [scheme]);

  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  return (
    <canvas
      ref={canvas}
      className="timeline-canvas"
      tabIndex={0}
      aria-label="Timeline. Use the arrow keys to move and zoom, and J and K for the next and last thing."
      onPointerDown={e => {
        drag.current = { y: e.clientY, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const from = drag.current;
        if (!from || (!from.moved && Math.abs(e.clientY - from.y) < 4)) return;
        engine.current?.pan(from.y - e.clientY);
        drag.current = { y: e.clientY, moved: true };
      }}
      onPointerUp={e => {
        if (drag.current && !drag.current.moved) engine.current?.click(e.nativeEvent.offsetY);
        drag.current = null;
      }}
      onPointerCancel={() => (drag.current = null)}
    />
  );
}
