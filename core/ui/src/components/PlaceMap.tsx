import { useMemo, useRef, useState } from 'react';
import type { Entity } from '@chronicle.app/client';
import { titleOf } from '../schema/words.js';
import { Open } from './Open.js';

/** What's under the places: shapes in metres east and south of `origin`. */
export interface Ground {
  origin: [latitude: number, longitude: number];
  credit: string;
  layers: Record<'green' | 'water' | 'rail' | 'minor' | 'major', string>;
}
export interface Spot {
  entity: Entity;
  /** How much it counts for, against the others. */
  weight?: number;
}

/** Where a thing is, if that's known. */
export function whereIs({ values }: Entity): [number, number] | null {
  const at = values.location as { latitude?: number; longitude?: number } | undefined;
  return at?.latitude === undefined || at.longitude === undefined
    ? null
    : [at.latitude, at.longitude];
}

const LAYERS = ['green', 'water', 'rail', 'minor', 'major'] as const;
const DEGREE = 111_320;
/** Its own units, which are pixels when it's as wide as this. */
const TALL = 400;
/** How many metres across, at the least, so one place alone has streets round it. */
const LEAST = 900;

/**
 * Places on a map. It's drawn from what it's given and asks no map service for anything,
 * so nobody learns where you've been. Drag to move it, and use the buttons to zoom.
 */
export function PlaceMap({
  ground,
  spots,
  route,
  still,
  wide = 800,
}: {
  ground?: Ground;
  spots: Spot[];
  /** Joins the places, in the order they're given. */
  route?: boolean;
  /** Only a picture: no moving, no buttons and no names. */
  still?: boolean;
  wide?: number;
}) {
  const places = useMemo(() => {
    const first = spots.map(s => whereIs(s.entity)).find(Boolean);
    const [lat, lon] = ground?.origin ?? first ?? [0, 0];
    return spots.flatMap(spot => {
      const at = whereIs(spot.entity);
      if (!at) return [];
      const x = (at[1] - lon) * DEGREE * Math.cos((lat * Math.PI) / 180);
      return [{ ...spot, x, y: (lat - at[0]) * DEGREE }];
    });
  }, [ground, spots]);

  const fitted = useMemo(() => {
    const [xs, ys] = [places.map(p => p.x), places.map(p => p.y)];
    const [l, r] = [Math.min(...xs), Math.max(...xs)];
    const [t, b] = [Math.min(...ys), Math.max(...ys)];
    return {
      x: (l + r) / 2,
      y: (t + b) / 2,
      perUnit: Math.max((r - l) / (wide * 0.7), (b - t) / (TALL * 0.64), LEAST / wide),
    };
  }, [places, wide]);
  const [moved, setMoved] = useState<typeof fitted | null>(null);
  const view = moved ?? fitted;
  const drag = useRef<{ x: number; y: number; from: typeof fitted } | null>(null);
  if (places.length === 0) return null;

  const zoom = (by: number) => setMoved({ ...view, perUnit: view.perUnit * by });
  const on = (p: { x: number; y: number }) => ({
    x: wide / 2 + (p.x - view.x) / view.perUnit,
    y: TALL / 2 + (p.y - view.y) / view.perUnit,
  });
  const most = Math.max(...places.map(p => p.weight ?? 1));
  return (
    <div className="map" data-still={still || undefined}>
      <svg
        className="map-drawing"
        viewBox={`0 0 ${wide} ${TALL}`}
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-label={`Map of ${places.map(p => titleOf(p.entity)).join(', ')}`}
        onPointerDown={e => {
          if (still || (e.target as Element).closest('a')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, from: view };
        }}
        onPointerMove={e => {
          if (!drag.current) return;
          const { x, y, from } = drag.current;
          const box = e.currentTarget.getBoundingClientRect();
          const metres = from.perUnit / Math.max(box.width / wide, box.height / TALL);
          setMoved({
            ...from,
            x: from.x - (e.clientX - x) * metres,
            y: from.y - (e.clientY - y) * metres,
          });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {ground && (
          <g
            transform={`translate(${wide / 2} ${TALL / 2}) scale(${1 / view.perUnit}) translate(${-view.x} ${-view.y})`}
          >
            {LAYERS.map(layer => (
              <path key={layer} className="map-layer" data-layer={layer} d={ground.layers[layer]} />
            ))}
          </g>
        )}
        {route && (
          <polyline
            className="map-route"
            points={places.map(p => `${on(p).x},${on(p).y}`).join(' ')}
          />
        )}
        {places.map(({ entity, weight = 1, ...p }) => {
          const { x, y } = on(p);
          const size = 5 + 7 * Math.sqrt(weight / most);
          return (
            <g key={entity.id} transform={`translate(${x} ${y})`}>
              <circle className="map-spot" r={still ? 9 : size} />
              {!still && (
                <text className="map-name" x={size + 6} dominantBaseline="central">
                  {titleOf(entity)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {!still && (
        <div className="map-zoom">
          <button type="button" aria-label="Zoom in" onClick={() => zoom(1 / 1.6)}>
            +
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => zoom(1.6)}>
            −
          </button>
        </div>
      )}
      {ground && !still && <small className="map-credit">{ground.credit}</small>}
    </div>
  );
}

/** A place, with where it is above its name. */
export const PlaceCard = ({
  entity,
  ground,
  note,
}: {
  entity: Entity;
  ground?: Ground;
  note?: string;
}) => (
  <Open id={entity.id} className="tile">
    <PlaceMap ground={ground} spots={[{ entity }]} still wide={600} />
    <span className="tile-words">
      <span className="tile-title">{titleOf(entity)}</span>
      {note && <span className="note">{note}</span>}
    </span>
  </Open>
);
