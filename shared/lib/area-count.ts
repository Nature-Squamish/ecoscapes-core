// In short: Works out how much ground each of a layer's values covers inside
// an area -- the whole study area, what's on screen, a shape someone drew --
// in hectares, for the story's charts (and, later, the area reports).
/** Counting a layer's ground, in the browser, from its area sample.
 *
 *  A layer's sample (<id>.sample.webp, made by shared/tools/layer.py)
 *  is its full-detail values at every 8th z12 pixel, on one grid every layer
 *  shares: a byte a point, 0 no data. Counted, it matches a count of every
 *  z12 pixel to about a tenth of a percentage point. The map's own tiles
 *  can't stand in for it below z12: a layer of classes or categories keeps
 *  the commonest of each 2x2 there, which grows its commonest class and
 *  spreads its edges (habitat cores come out a half again too big at z7).
 *
 *  Each point stands for its share of the ground, which on the web map's
 *  grid shrinks northward: by cos² of its latitude, and a little less for
 *  the earth not being a sphere (groundScale). Counts come back in
 *  hectares, so they're true areas, not pixel counts: checked against the
 *  layers' own GeoTIFFs (shared/tools/layer.py verify).
 *
 *  An area is any number of shapes (GeoJSON MultiPolygon coordinates, in
 *  longitude and latitude); a point counts where it lies inside all of them
 *  -- the study area and what's on screen, say. Inside a shape is inside any
 *  of its polygons: two that overlap count their shared ground once. */
import { grey, readsAsBuilt, sampleCheck } from './grey';
import { latAt, pixel } from './mercator';

export { grey, sampleCheck };

/** The sample's grid: its first point's z12 pixel, its size, every how many
 *  pixels a point, at which zoom. */
export type Grid = { x0: number; y0: number; w: number; h: number; step: number; z: number };
/** `check`: what its bytes should add up to (sampleCheck of the build's own
 *  count of them), so a copy that isn't the one built is not counted from. */
export type Sample = Grid & { src: string; check?: number };
/** Polygons, each an outer ring then any holes, as GeoJSON has them. */
export type Shape = [number, number][][][];
/** The hectares inside the area at each byte (0: no data there), all the
 *  hectares the area covers, and how many points that was counted from. */
export type Counts = { ha: Float64Array; area: number; n: number };

const EARTH = 40075016.686;
/** The earth's flattening, squared eccentricity (WGS84). */
const E2 = 0.00669437999014;
/** How much ground a square of the web map's grid covers at a latitude
 *  (radians), against one at the equator: cos² of the latitude on a sphere,
 *  and the ellipsoid's correction to that (0.12% more ground at 50°N). With
 *  it the counts match the GeoTIFFs' own areas; without, they ran 0.12% low. */
export const groundScale = (lat: number) => (Math.cos(lat) ** 2 * (1 - E2)) / (1 - E2 * Math.sin(lat) ** 2) ** 2;



/** The sample's bytes, fetched once each. */
const bytes = new Map<string, Promise<Uint8Array>>();
function bytesOf(s: Sample) {
  let p = bytes.get(s.src);
  if (!p) {
    p = fetch(s.src)
      .then((r) => {
        if (!r.ok) throw new Error(`${s.src}: ${r.status}`);
        return r.blob();
      })
      .then(grey)
      .then((data) => {
        // Not the bytes that were built (grey.ts readsAsBuilt): not counted from.
        if (!readsAsBuilt(data, s.check)) throw new Error(`${s.src}: its values don't read back as they were built`);
        return data;
      });
    p.catch(() => bytes.delete(s.src));
    bytes.set(s.src, p);
  }
  return p;
}

/** Two rows of spans as one: everything in either. */
function either(a: number[], b: number[]) {
  if (!a.length) return b;
  if (!b.length) return a;
  const out: number[] = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    const fromA = j >= b.length || (i < a.length && a[i] <= b[j]);
    const lo = fromA ? a[i] : b[j], hi = fromA ? a[i + 1] : b[j + 1];
    if (fromA) i += 2;
    else j += 2;
    if (out.length && lo <= out[out.length - 1]) out[out.length - 1] = Math.max(out[out.length - 1], hi);
    else out.push(lo, hi);
  }
  return out;
}

/** Where a shape crosses each row of the grid: for row r, pairs of columns,
 *  from (taken) to (not), of the points inside it, at the middle of each
 *  point's pixel. Inside a polygon is even-odd over its rings (so its holes
 *  are out); inside the shape is inside any of its polygons, so two that
 *  overlap count once, not cancel. Kept for each shape and grid. */
const spanCache = new WeakMap<Shape, Map<string, number[][]>>();
export function spans(shape: Shape, g: Grid): number[][] {
  const key = `${g.x0},${g.y0},${g.w},${g.h},${g.step},${g.z}`;
  let byGrid = spanCache.get(shape);
  const hit = byGrid?.get(key);
  if (hit) return hit;
  const n = 2 ** g.z * 256;
  // Each polygon's every edge, in pixels, and the rows it reaches.
  const polys = shape.map((poly) => {
    const edges: number[] = [];
    let top = Infinity, foot = -Infinity;
    for (const ring of poly)
      for (let k = 0; k < ring.length; k++) {
        const a = pixel(ring[k][0], ring[k][1], n), b = pixel(ring[(k + 1) % ring.length][0], ring[(k + 1) % ring.length][1], n);
        if (a[1] !== b[1]) edges.push(a[0], a[1], b[0], b[1]);
        (top = Math.min(top, a[1], b[1])), (foot = Math.max(foot, a[1], b[1]));
      }
    return { edges, top, foot };
  });
  const out: number[][] = [];
  const xs: number[] = [];
  for (let r = 0; r < g.h; r++) {
    const y = g.y0 + r * g.step + 0.5;
    let row: number[] = [];
    for (const { edges, top, foot } of polys) {
      if (y < top || y > foot) continue;
      xs.length = 0;
      for (let e = 0; e < edges.length; e += 4) {
        const y1 = edges[e + 1], y2 = edges[e + 3];
        if (y1 <= y !== y2 <= y) xs.push(edges[e] + ((y - y1) * (edges[e + 2] - edges[e])) / (y2 - y1));
      }
      xs.sort((a, b) => a - b);
      const part: number[] = [];
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - g.x0 - 0.5) / g.step));
        const c1 = Math.min(g.w, Math.ceil((xs[k + 1] - g.x0 - 0.5) / g.step));
        if (c1 > c0) part.push(c0, c1);
      }
      row = either(row, part);
    }
    out.push(row);
  }
  if (!byGrid) spanCache.set(shape, (byGrid = new Map()));
  byGrid.set(key, out);
  return out;
}

/** Where two rows of spans overlap. */
function both(a: number[], b: number[]) {
  const out: number[] = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    const lo = Math.max(a[i], b[j]), hi = Math.min(a[i + 1], b[j + 1]);
    if (hi > lo) out.push(lo, hi);
    if (a[i + 1] < b[j + 1]) i += 2;
    else j += 2;
  }
  return out;
}

/** A layer's hectares at each byte inside every one of `within`. */
export async function count(s: Sample, within: Shape[]): Promise<Counts> {
  const data = await bytesOf(s);
  const n = 2 ** s.z * 256;
  const rows = within.map((sh) => spans(sh, s));
  const ha = new Float64Array(256);
  let area = 0, points = 0;
  // A point's ground at the equator, in hectares.
  const cell = ((s.step * EARTH) / n) ** 2 / 1e4;
  for (let r = 0; r < s.h; r++) {
    let row = rows[0]?.[r] ?? [0, s.w];
    for (let k = 1; k < rows.length && row.length; k++) row = both(row, rows[k][r]);
    if (!row.length) continue;
    const w = cell * groundScale(latAt(s.y0 + r * s.step + 0.5, n));
    const at = r * s.w;
    for (let k = 0; k < row.length; k += 2) {
      for (let c = row[k]; c < row[k + 1]; c++) ha[data[at + c]] += w;
      area += w * (row[k + 1] - row[k]);
      points += row[k + 1] - row[k];
    }
  }
  return { ha, area, n: points };
}


/** A shape with fewer points: each ring's points no further than `tol`
 *  (degrees) off the line kept, rounded to 5 places (about a metre). The
 *  study area, small enough to send with a page, and still far finer than
 *  the sample's points. A ring smaller than `tol` thins to nothing and is
 *  dropped -- unless `keepAll`, which leaves it a triangle of its three
 *  furthest-apart corners: an uploaded area keeps every part and every hole,
 *  however coarsely it has to be thinned. */
export function simplify(shape: Shape, tol: number, keepAll = false): Shape {
  const ring = (pts: [number, number][]) => {
    const keep = new Uint8Array(pts.length);
    // A ring ends where it starts, so first split it at its point furthest
    // from there: from a point to itself, nothing is off the line.
    let m = 0;
    pts.forEach(([x, y], k) => Math.hypot(x - pts[0][0], y - pts[0][1]) > Math.hypot(pts[m][0] - pts[0][0], pts[m][1] - pts[0][1]) && (m = k));
    keep[0] = keep[m] = keep[pts.length - 1] = 1;
    const todo: [number, number][] = [[0, m], [m, pts.length - 1]];
    while (todo.length) {
      const [a, b] = todo.pop()!;
      const [ax, ay] = pts[a], [bx, by] = pts[b];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      let far = -1, most = tol;
      for (let k = a + 1; k < b; k++) {
        const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / len;
        if (d > most) (most = d), (far = k);
      }
      if (far >= 0) (keep[far] = 1), todo.push([a, far], [far, b]);
    }
    if (keepAll && pts.length >= 4 && keep.reduce((a, b) => a + b, 0) < 4) {
      // Down to its start and its furthest point: the corner furthest off
      // the line between them makes it a triangle again.
      const [ax, ay] = pts[0], [bx, by] = pts[m];
      let far = -1, most = 0;
      for (let k = 1; k < pts.length - 1; k++) {
        if (k === m) continue;
        const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay));
        if (d > most) (most = d), (far = k);
      }
      if (far >= 0) keep[far] = 1;
    }
    return pts.filter((_, k) => keep[k]).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5] as [number, number]);
  };
  // A ring thinned to less than a triangle is gone; a polygon whose outline
  // went (a small island) goes with it, holes and all, rather than be left
  // empty, or its first hole taken for its outline.
  return shape.flatMap((poly) => {
    const rings = poly.map(ring);
    return rings[0]?.length >= 4 ? [rings.filter((r) => r.length >= 4)] : [];
  });
}

const RAD = Math.PI / 180;
/** Whether a point is inside a polygon: even-odd over its rings. */
function insidePoly([x, y]: [number, number], poly: [number, number][][]) {
  let n = false;
  for (const r of poly)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) n = !n;
  return n;
}
/** Whether any two of a shape's polygons lie over each other: their edges
 *  cross, or one is wholly inside the other (or is the other, twice). Ones
 *  that only touch -- watersheds, parcels side by side -- do not. Kept for
 *  each shape. */
const overlapCache = new WeakMap<Shape, boolean>();
export function overlapping(shape: Shape) {
  const kept = overlapCache.get(shape);
  if (kept !== undefined) return kept;
  const boxes = shape.map((p) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of p[0]) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
    return [x0, y0, x1, y1];
  });
  const side = (a: number[], b: number[], c: number[]) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const cross = (p: [number, number][], q: [number, number][]) => {
    for (let i = 0; i + 1 < p.length; i++)
      for (let j = 0; j + 1 < q.length; j++)
        if (side(p[i], p[i + 1], q[j]) * side(p[i], p[i + 1], q[j + 1]) < 0 && side(q[j], q[j + 1], p[i]) * side(q[j], q[j + 1], p[i + 1]) < 0) return true;
    return false;
  };
  const same = (p: [number, number][], q: [number, number][]) => p.length === q.length && p.every((c) => q.some((d) => d[0] === c[0] && d[1] === c[1]));
  let hit = false;
  for (let a = 0; a < shape.length && !hit; a++)
    for (let b = a + 1; b < shape.length && !hit; b++) {
      const [A, B] = [boxes[a], boxes[b]];
      if (A[0] > B[2] || B[0] > A[2] || A[1] > B[3] || B[1] > A[3]) continue;
      const [p, q] = [shape[a][0], shape[b][0]];
      hit = cross(p, q) || same(p, q) || p.every((c) => insidePoly(c, shape[b])) || q.every((c) => insidePoly(c, shape[a]));
    }
  overlapCache.set(shape, hit);
  return hit;
}

/** A shape's area in hectares, worked out from its corners on the globe
 *  (outer rings less their holes), so exact however small: a site of a few
 *  hectares holds only a point or two of the sample. Where its polygons
 *  overlap, the ground they share is counted once, as the counts above take
 *  it: measured then in fine strips across the shape, to about a twentieth of
 *  a percent. */
const haCache = new WeakMap<Shape, number>();
export function hectares(shape: Shape) {
  const kept = haCache.get(shape);
  if (kept !== undefined) return kept;
  const R = 6378137;
  let ha: number;
  if (!overlapping(shape)) {
    const ring = (pts: [number, number][]) => {
      let a = 0, lat = 0;
      for (let k = 0; k < pts.length; k++) {
        const [x0, y0] = pts[k], [x1, y1] = pts[(k + 1) % pts.length];
        a += (x1 - x0) * RAD * (2 + Math.sin(y0 * RAD) + Math.sin(y1 * RAD));
        lat += y0;
      }
      // On a sphere, then the ellipsoid's correction at the ring's own
      // latitude (as groundScale's): 0.12% at 50°N.
      const s2 = Math.sin((lat / (pts.length || 1)) * RAD) ** 2;
      return (Math.abs((a * R * R) / 2) * (1 - E2)) / (1 - E2 * s2) ** 2;
    };
    ha = shape.reduce((sum, poly) => sum + poly.reduce((s, r, k) => s + (k ? -1 : 1) * ring(r), 0), 0) / 1e4;
  } else {
    // Strips of latitude: in each, how far across the shape reaches (inside
    // any of its polygons), times the strip's ground.
    let y0 = Infinity, y1 = -Infinity;
    for (const p of shape) for (const [, y] of p[0]) (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
    const STRIPS = 8192, dy = (y1 - y0) / STRIPS;
    let m2 = 0;
    for (let k = 0; k < STRIPS; k++) {
      const y = y0 + (k + 0.5) * dy;
      let row: number[] = [];
      for (const poly of shape) {
        const xs: number[] = [];
        for (const r of poly)
          for (let i = 0, j = r.length - 1; i < r.length; j = i++)
            if (r[i][1] > y !== r[j][1] > y) xs.push(r[i][0] + ((y - r[i][1]) * (r[j][0] - r[i][0])) / (r[j][1] - r[i][1]));
        xs.sort((a, b) => a - b);
        row = either(row, xs.length % 2 ? xs.slice(0, -1) : xs);
      }
      let across = 0;
      for (let i = 0; i < row.length; i += 2) across += row[i + 1] - row[i];
      const lat = y * RAD, s2 = Math.sin(lat) ** 2;
      m2 += (across * RAD * dy * RAD * R * R * Math.cos(lat) * (1 - E2)) / (1 - E2 * s2) ** 2;
    }
    ha = m2 / 1e4;
  }
  haCache.set(shape, ha);
  return ha;
}

/** How many of the grid's points lie inside every one of `within`. */
export function pointsIn(within: Shape[], g: Grid) {
  const rows = within.map((sh) => spans(sh, g));
  let n = 0;
  for (let r = 0; r < g.h; r++) {
    let row = rows[0]?.[r] ?? [0, g.w];
    for (let k = 1; k < rows.length && row.length; k++) row = both(row, rows[k][r]);
    for (let k = 0; k < row.length; k += 2) n += row[k + 1] - row[k];
  }
  return n;
}

/** A layer to count: its sample, and, for an area small enough to count
 *  every pixel of, a way to its full-detail (z12) tiles -- the tile's WebP,
 *  or null where it has none. */
export type Source = { sample: Sample; tile?: (x: number, y: number) => Promise<ArrayBuffer | null> };
/** Counts of one layer (`ha` at each byte) or two together (`ha` at
 *  a * 256 + b), how much ground they cover, and whether every pixel was
 *  counted or the sample. */
export type Joint = Counts & { fine: boolean };

/** A source's full-detail tiles, decoded, kept while the source is: a report
 *  counts one layer many times over (alone, and against each of the others),
 *  and each tile is fetched and decoded for the first of them only. */
const tileCache = new WeakMap<Source, Map<string, Promise<Uint8Array | null>>>();
function tileBytes(s: Source, x: number, y: number) {
  let kept = tileCache.get(s);
  if (!kept) tileCache.set(s, (kept = new Map()));
  const key = `${x}/${y}`;
  let p = kept.get(key);
  if (!p) {
    p = s.tile!(x, y).then((buf) => (buf && buf.byteLength ? grey(new Blob([buf], { type: 'image/webp' })) : null));
    p.catch(() => kept!.delete(key));
    kept.set(key, p);
  }
  return p;
}

/** Most z12 tiles an area is counted from pixel by pixel; past it, from the
 *  sample. About 400 km² of tiles, where the sample has some 10,000 points. */
export const FINE_TILES = 36;

/** The z12 tiles under a shape's corners. */
function tilesUnder(shape: Shape) {
  const n = 2 ** 12;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of shape)
    for (const [lng, lat] of poly[0]) {
      const [x, y] = pixel(lng, lat, n);
      (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
    }
  return { x0: Math.floor(x0), y0: Math.floor(y0), x1: Math.floor(x1), y1: Math.floor(y1) };
}

/** One layer, or two together, inside every one of `within`: from every
 *  pixel where the last shape (the area asked about) is small and each layer
 *  has its tiles to hand, else from the samples. Two layers are counted
 *  point by point together -- the samples share one grid, and the tiles one
 *  pixel grid -- so "how much of this class lies in a protected area" is
 *  only a matter of reading both. */
export async function countAll(srcs: Source[], within: Shape[]): Promise<Joint> {
  const two = srcs.length > 1;
  const ha = new Float64Array(two ? 65536 : 256);
  let area = 0, points = 0;
  const t = within.length ? tilesUnder(within.at(-1)!) : null;
  const fine = !!t && srcs.every((s) => s.tile) && (t.x1 - t.x0 + 1) * (t.y1 - t.y0 + 1) <= FINE_TILES;
  /** The points of one grid inside every shape, each with its layers' bytes. */
  const tally = (g: Grid, data: (Uint8Array | null)[]) => {
    const n = 2 ** g.z * 256, cell = ((g.step * EARTH) / n) ** 2 / 1e4;
    const rows = within.map((sh) => spans(sh, g));
    const [a, b] = data;
    for (let r = 0; r < g.h; r++) {
      let row = rows[0]?.[r] ?? [0, g.w];
      for (let k = 1; k < rows.length && row.length; k++) row = both(row, rows[k][r]);
      if (!row.length) continue;
      const w = cell * groundScale(latAt(g.y0 + r * g.step + 0.5, n)), at = r * g.w;
      for (let k = 0; k < row.length; k += 2) {
        area += w * (row[k + 1] - row[k]);
        points += row[k + 1] - row[k];
        if (!a && !(two && b)) continue;
        for (let c = row[k]; c < row[k + 1]; c++) {
          const i = (a ? a[at + c] : 0) * (two ? 256 : 1) + (two && b ? b[at + c] : 0);
          ha[i] += w;
        }
      }
    }
  };
  if (fine) {
    // Every tile asked for at once (a few dozen at most), then counted.
    const n12 = 2 ** 12;
    const tiles: Promise<{ g: Grid; data: (Uint8Array | null)[] }>[] = [];
    for (let ty = t!.y0; ty <= t!.y1; ty++)
      for (let tx = t!.x0; tx <= t!.x1; tx++) {
        if (ty < 0 || ty >= n12) continue;
        const g = { x0: tx * 256, y0: ty * 256, w: 256, h: 256, step: 1, z: 12 };
        tiles.push(Promise.all(srcs.map((s) => tileBytes(s, tx, ty))).then((data) => ({ g, data })));
      }
    for (const { g, data } of await Promise.all(tiles)) tally(g, data);
  } else tally(srcs[0].sample, await Promise.all(srcs.map((s) => bytesOf(s.sample))));
  return { ha, area, n: points, fine };
}
