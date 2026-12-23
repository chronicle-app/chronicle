import { writeFileSync } from 'node:fs';

/**
 * Makes public/sample/streets.json: the streets, water and parks of the town the
 * made-up life is in, from OpenStreetMap. It's kept in the repository, so a map asks
 * nobody anything when it's looked at. `node scripts/streets.js` makes it again.
 */
const [south, west, north, east] = [46.93, 7.385, 46.966, 7.51];
const origin = [(south + north) / 2, (west + east) / 2];
const query = `[out:json][timeout:40][bbox:${south},${west},${north},${east}];
(way[highway~"^(motorway|trunk|primary|secondary|tertiary|residential|pedestrian|living_street|unclassified)$"];
way[railway=rail][!service];nwr[natural=water];nwr[leisure=park];nwr[landuse=forest];nwr[natural=wood];);out geom;`;

const response = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  headers: { 'user-agent': 'map-sample/1.0' },
  body: new URLSearchParams({ data: query }),
});
if (!response.ok) throw new Error(`OpenStreetMap answered ${response.status}`);
const { elements } = await response.json();

/** Metres east and south of the middle, which is what PlaceMap in core/ui draws in. */
const metres = ({ lat, lon }) => [
  (lon - origin[1]) * 111_320 * Math.cos((origin[0] * Math.PI) / 180),
  (origin[0] - lat) * 111_320,
];
const [left, top] = metres({ lat: north, lon: west });
const [right, bottom] = metres({ lat: south, lon: east });

/** Drops the points that a line would hardly miss. */
function simple(points, within) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0;
  let at = 0;
  points.forEach(([x, y], i) => {
    const off = long
      ? Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / long
      : Math.hypot(x - a[0], y - a[1]);
    if (off > far) [far, at] = [off, i];
  });
  if (far <= within) return [a, b];
  return [
    ...simple(points.slice(0, at + 1), within).slice(0, -1),
    ...simple(points.slice(at), within),
  ];
}
/** The part of an area that's in the box. */
function clip(points) {
  const sides = [
    [0, left, 1],
    [0, right, -1],
    [1, top, 1],
    [1, bottom, -1],
  ];
  return sides.reduce((ring, [axis, edge, way]) => {
    const inside = p => (p[axis] - edge) * way >= 0;
    return ring.flatMap((p, i) => {
      const from = ring.at(i - 1);
      const t = (edge - from[axis]) / (p[axis] - from[axis]);
      const cross = [from[0] + (p[0] - from[0]) * t, from[1] + (p[1] - from[1]) * t];
      return [...(inside(p) === inside(from) ? [] : [cross]), ...(inside(p) ? [p] : [])];
    });
  }, points);
}
/** An area's edge comes in pieces, in any order and either way round. */
function rings(ways) {
  const left = ways.map(way => way.map(metres));
  const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
  const made = [];
  while (left.length > 0) {
    const ring = left.pop();
    while (!same(ring[0], ring.at(-1))) {
      const i = left.findIndex(w => same(w[0], ring.at(-1)) || same(w.at(-1), ring.at(-1)));
      if (i < 0) break;
      const [next] = left.splice(i, 1);
      ring.push(...(same(next[0], ring.at(-1)) ? next : next.toReversed()).slice(1));
    }
    made.push(ring);
  }
  return made;
}
const path = (points, close) =>
  points.length < 2
    ? ''
    : `M${points.map(p => p.map(Math.round).join(' ')).join('L')}${close ? 'Z' : ''}`;

const layers = { green: '', water: '', rail: '', minor: '', major: '' };
for (const { type, tags, geometry, members } of elements) {
  const area = tags.natural === 'water' ? 'water' : tags.leisure || tags.landuse || tags.natural;
  if (area) {
    const ways = type === 'way' ? [geometry] : (members ?? []).map(m => m.geometry).filter(Boolean);
    for (const ring of rings(ways)) {
      const points = simple(clip(ring), 3);
      if (points.length > 3) layers[area === 'water' ? 'water' : 'green'] += path(points, true);
    }
  } else if (geometry) {
    const kind = tags.railway
      ? 'rail'
      : /motorway|trunk|primary|secondary/.test(tags.highway)
        ? 'major'
        : 'minor';
    layers[kind] += path(simple(geometry.map(metres), 2), false);
  }
}
writeFileSync(
  'public/sample/streets.json',
  JSON.stringify({ origin, credit: '© OpenStreetMap contributors', layers })
);
console.log(
  Object.entries(layers)
    .map(([name, d]) => `${name} ${d.length}`)
    .join(', ')
);
