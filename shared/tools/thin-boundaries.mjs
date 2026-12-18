// In short: Thins <portal>/boundaries.geojson as the story pages import it, so
// each page's script carries the outlines it draws, not the whole file.
// shared/story/boundaries.ts imports the file as '?raw&thin' and thins it to
// what a screen shows. A portal's file is the full detail (Nature Squamish's
// is 170 KB), and all of it was in the script every story page and Home
// download, then parsed and thinned at every visit. Here, in the build, only
// the boundaries a story can name are kept (shared/story/boundary-names.ts),
// thinned a little finer than boundaries.ts thins them (so what's drawn is
// the same), their numbers rounded to about a metre and their properties cut
// to the two the page reads. The page then thins what's left, as before.
// Only that import: the map and the counting (shared/lib/study-area.ts) read
// the file as it is.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { mergedBoundaries } from './boundary-folders.mjs';

/** The ids a story can name: the keys of BOUNDARY_NAMES, read from its file
 *  (TypeScript, so not imported here). */
const named = () => {
  const text = readFileSync(new URL('../story/boundary-names.ts', import.meta.url), 'utf8');
  const body = text.slice(text.indexOf('BOUNDARY_NAMES'));
  return new Set([...body.slice(0, body.indexOf('};')).matchAll(/^\s*'([\w-]+)'\s*:/gm)].map((m) => m[1]));
};

/** Douglas-Peucker on one ring, as shared/lib/area-count.ts simplify() does
 *  it: split at the point furthest from the start, then each half kept to
 *  within `tol` degrees. */
function thinRing(pts, tol) {
  if (pts.length < 5) return pts;
  const keep = new Uint8Array(pts.length);
  let m = 0;
  pts.forEach(([x, y], k) => Math.hypot(x - pts[0][0], y - pts[0][1]) > Math.hypot(pts[m][0] - pts[0][0], pts[m][1] - pts[0][1]) && (m = k));
  keep[0] = keep[m] = keep[pts.length - 1] = 1;
  const todo = [[0, m], [m, pts.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let far = -1, most = tol;
    for (let k = a + 1; k < b; k++) {
      const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / len;
      if (d > most) (most = d), (far = k);
    }
    if (far >= 0) (keep[far] = 1), todo.push([a, far], [far, b]);
  }
  const out = pts.filter((_, k) => keep[k]);
  // Never less than a triangle: too few points and it's no shape at all.
  return out.length >= 4 ? out : pts;
}

const round = (n) => Math.round(n * 1e5) / 1e5;
/** The file, thinned: the named features with only their id and label_at,
 *  each ring to half the tolerance boundaries.ts uses for it. */
export function thinBoundaries(text, ids = named()) {
  const fc = JSON.parse(text);
  const features = (fc.features ?? []).map((f) => {
    const id = f.properties?.id;
    if (!ids.has(id)) return null;
    const tol = (id === 'study-area' ? 0.004 : 0.001) / 2;
    const polys = f.geometry?.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates : null;
    if (!polys) return null;
    const coordinates = polys.map((poly) => poly.map((ring) => thinRing(ring, tol).map(([x, y]) => [round(x), round(y)])));
    const properties = { id, ...(f.properties?.label_at ? { label_at: f.properties.label_at } : {}) };
    return { type: 'Feature', properties, geometry: { type: 'MultiPolygon', coordinates } };
  });
  return JSON.stringify({ type: 'FeatureCollection', features: features.filter(Boolean) });
}

/** The Vite plugin: the file asked for as '?raw&thin' answered thinned. */
export default function thinBoundariesPlugin() {
  return {
    name: 'ecoscapes:thin-boundaries',
    enforce: 'pre',
    load(id) {
      const [file, query = ''] = id.split('?');
      if (!query.split('&').includes('thin') || !file.endsWith('boundaries.geojson')) return null;
      this.addWatchFile?.(file);
      // With the boundaries/ folder's files, which a story can name too.
      const { text, read } = mergedBoundaries(readFileSync(file, 'utf8'), path.dirname(file));
      read.forEach((f) => this.addWatchFile?.(f));
      return `export default ${JSON.stringify(thinBoundaries(text))};`;
    },
  };
}
