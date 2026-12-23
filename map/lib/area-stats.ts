// In short: The figures for any boundary: its northernmost, easternmost,
// southernmost and westernmost points and its centre in BC Albers, its area,
// perimeter and how far it reaches north to south and east to west; and, read
// from the terrain file, its elevations and slope.
/** Boundary stats, worked out from a shape's own corners (boundaryStats) and
 *  from the ground inside it (groundStats).
 *
 *  A portal's boundaries are measured in the build, from their full detail
 *  (map/MapPage.astro): the outlines the page carries are thinned, which would
 *  move a northernmost point by up to 30 m. An area drawn or uploaded is
 *  measured in the browser.
 *
 *  North, east, south and west are the projection's own (the biggest northing,
 *  the biggest easting...), as a GIS gives a layer's extent. Away from the
 *  projection's middle line its north leans a little from true north, so on a
 *  flat edge the point furthest south on the grid needn't be the one with the
 *  lowest latitude. */
import decodeWebp from '@jsquash/webp/decode';
import proj4 from 'proj4';
import type { PMTiles } from 'pmtiles';
import { hectares, overlapping, spans, type Shape } from '../../shared/lib/area-count';
import { latAt, latDegAt, lngAt, mercX, mercY } from '../../shared/lib/mercator';

type LngLat = [number, number];
/** A place, in the projection's metres and in longitude and latitude. */
export type Spot = { x: number; y: number; at: LngLat };
export type BoundaryStats = {
  /** The projection the metres are in. */
  crs: { code: string; name: string };
  north: Spot;
  east: Spot;
  south: Spot;
  west: Spot;
  /** The centroid: the balance point of the ground the shape covers. */
  centre: Spot & { inside: boolean };
  ha: number;
  /** In metres, holes' edges included: round the ground the shape covers, so
   *  an edge between two polygons that touch or overlap isn't counted. */
  perimeter: number;
  /** In metres, on the grid. */
  northSouth: number;
  eastWest: number;
};

export const BC_ALBERS = '+proj=aea +lat_0=45 +lon_0=-126 +lat_1=50 +lat_2=58.5 +x_0=1000000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
/** Where BC Albers is meant for (EPSG's area of use): west, south, east, north. */
const BC = [-139.04, 48.25, -114.08, 60.01];

/** BC Albers in BC; anywhere else, the UTM zone the place is in. */
function projectionAt([lng, lat]: LngLat) {
  if (lng >= BC[0] && lng <= BC[2] && lat >= BC[1] && lat <= BC[3]) return { code: 'EPSG:3005', name: 'BC Albers', def: BC_ALBERS };
  const zone = Math.min(60, Math.floor((lng + 180) / 6) + 1), south = lat < 0;
  return {
    code: `EPSG:${south ? 327 : 326}${String(zone).padStart(2, '0')}`,
    name: `UTM zone ${zone}${south ? 'S' : 'N'}`,
    def: `+proj=utm +zone=${zone}${south ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`,
  };
}

const RAD = Math.PI / 180;
/** The distance between two corners in metres, on the ellipsoid: from the
 *  earth's curve each way at their middle latitude, good to a few parts in a
 *  million over an edge of tens of kilometres. */
function metres([lng1, lat1]: LngLat, [lng2, lat2]: LngLat) {
  const A = 6378137, E2 = 0.00669437999014;
  const mid = ((lat1 + lat2) / 2) * RAD, w = 1 - E2 * Math.sin(mid) ** 2;
  return Math.hypot(((lat2 - lat1) * RAD * A * (1 - E2)) / w ** 1.5, ((lng2 - lng1) * RAD * A * Math.cos(mid)) / Math.sqrt(w));
}

/** How near two polygons' edges are taken as the same line, in the projection's
 *  metres: neighbours digitised together often miss by a hair. */
const TOUCH = 0.01;
type Flat = {
  rings: LngLat[][];
  box: [number, number, number, number];
  /** Its edges (as x1, y1, x2, y2), by the band of y they reach into. */
  bands: number[][];
  tall: number;
};
function banded(rings: LngLat[][]): Flat {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity, edges = 0;
  for (const r of rings) for (const [x, y] of r) (w = Math.min(w, x)), (e = Math.max(e, x)), (s = Math.min(s, y)), (n = Math.max(n, y)), edges++;
  const count = Math.max(1, Math.ceil(edges / 4)), tall = (n - s) / count || 1;
  const bands: number[][] = Array.from({ length: count + 1 }, () => []);
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [x1, y1] = r[j], [x2, y2] = r[i];
      if (x1 === x2 && y1 === y2) continue;
      for (let b = Math.floor((Math.min(y1, y2) - s) / tall); b <= Math.floor((Math.max(y1, y2) - s) / tall); b++) bands[Math.min(count, b)].push(x1, y1, x2, y2);
    }
  return { rings, box: [w, s, e, n], bands, tall };
}
/** Whether a point is inside one polygon: even-odd over its rings. */
function within(p: Flat, x: number, y: number) {
  const [w, s, e, n] = p.box;
  if (x < w || x > e || y < s || y > n) return false;
  const band = p.bands[Math.floor((y - s) / p.tall)];
  let hit = false;
  for (let k = 0; k < band.length; k += 4) {
    const y1 = band[k + 1], y2 = band[k + 3];
    if (y1 > y !== y2 > y && x < ((band[k + 2] - band[k]) * (y - y1)) / (y2 - y1) + band[k]) hit = !hit;
  }
  return hit;
}

/** The length of the outline round all of a shape's polygons together, in
 *  metres (`flat`: the same polygons in the projection).
 *
 *  Each edge is looked at a hair to either side. Where the ground outside it is
 *  in another polygon, it is inside the whole and isn't counted. Where another
 *  polygon has the same edge with its ground on the same side (two that
 *  overlap, up to a line they share), it's counted once between them. An edge
 *  is cut wherever another polygon starts or stops being beside it. */
function outline(shape: Shape, polys: Flat[]) {
  // Which polygons have ground in each square of a grid over them all.
  const size = Math.max(1, polys.reduce((sum, { box }) => sum + Math.max(box[2] - box[0], box[3] - box[1]), 0) / polys.length);
  const squares = new Map<string, number[]>();
  const each = (w: number, s: number, e: number, n: number, run: (key: string) => void) => {
    for (let gx = Math.floor((w - TOUCH) / size); gx <= Math.floor((e + TOUCH) / size); gx++)
      for (let gy = Math.floor((s - TOUCH) / size); gy <= Math.floor((n + TOUCH) / size); gy++) run(`${gx},${gy}`);
  };
  polys.forEach(({ box }, k) => each(...box, (key) => squares.get(key)?.push(k) ?? squares.set(key, [k])));

  let length = 0;
  polys.forEach((own, k) => {
    own.rings.forEach((ring, hole) => {
      let turn = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) turn += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      // Which side is out: right of an edge going anticlockwise; a hole's is its inside.
      const out = (turn > 0 ? 1 : -1) * (hole ? -1 : 1);
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[j], [x2, y2] = ring[i];
        const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
        if (!len) continue;
        const whole = metres(shape[k][hole][j], shape[k][hole][i]);
        const w = Math.min(x1, x2), s = Math.min(y1, y2), e = Math.max(x1, x2), n = Math.max(y1, y2);
        const near = new Set<number>();
        each(w, s, e, n, (key) => squares.get(key)?.forEach((o) => {
          const b = polys[o].box;
          if (o !== k && b[0] <= e + TOUCH && b[2] >= w - TOUCH && b[1] <= n + TOUCH && b[3] >= s - TOUCH) near.add(o);
        }));
        if (!near.size) {
          length += whole;
          continue;
        }
        const ox = ((out * dy) / len) * TOUCH, oy = ((-out * dx) / len) * TOUCH;
        // Where a line a hair to either side crosses the others' edges.
        const cuts = [0, 1], beside: number[] = [];
        let covered = false;
        for (const o of near) {
          let close = false;
          const { bands, box, tall } = polys[o];
          const last = Math.min(bands.length - 1, Math.floor((n + TOUCH - box[1]) / tall));
          for (let b = Math.max(0, Math.floor((s - TOUCH - box[1]) / tall)); b <= last; b++) {
            const band = bands[b];
            for (let q = 0; q < band.length; q += 4) {
              if (Math.min(band[q], band[q + 2]) > e + TOUCH || Math.max(band[q], band[q + 2]) < w - TOUCH) continue;
              if (Math.min(band[q + 1], band[q + 3]) > n + TOUCH || Math.max(band[q + 1], band[q + 3]) < s - TOUCH) continue;
              close = true;
              const ex = band[q + 2] - band[q], ey = band[q + 3] - band[q + 1], d = dx * ey - dy * ex;
              if (!d) continue;
              for (const side of [1, -1]) {
                const px = band[q] - x1 - side * ox, py = band[q + 1] - y1 - side * oy;
                const t = (px * ey - py * ex) / d, u = (px * dy - py * dx) / d;
                if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
              }
            }
          }
          // None of its edges are near: this edge is wholly in it, or wholly out.
          if (close) beside.push(o);
          else if ((covered = within(polys[o], (x1 + x2) / 2, (y1 + y2) / 2))) break;
        }
        if (covered) continue;
        cuts.sort((a, b) => a - b);
        for (let c = 1; c < cuts.length; c++) {
          const part = cuts[c] - cuts[c - 1];
          if (!part) continue;
          const t = (cuts[c] + cuts[c - 1]) / 2, x = x1 + t * dx, y = y1 + t * dy;
          let sharing = 1, inside = false;
          for (const o of beside) {
            if ((inside = within(polys[o], x + ox, y + oy))) break;
            if (within(polys[o], x - ox, y - oy)) sharing++;
          }
          if (!inside) length += (part * whole) / sharing;
        }
      }
    });
  });
  return length;
}

/** The balance point of the ground a shape covers, in the projection. Where
 *  its polygons overlap, the ground they share weighs once: summed then in
 *  fine strips across the shape, as hectares() measures it. */
function balance(shape: Shape, polys: Flat[]): LngLat {
  let area = 0, mx = 0, my = 0;
  if (!overlapping(shape))
    for (const { rings } of polys)
      rings.forEach((ring, hole) => {
        let a = 0, x = 0, y = 0;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const cross = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
          a += cross / 2;
          x += ((ring[j][0] + ring[i][0]) * cross) / 6;
          y += ((ring[j][1] + ring[i][1]) * cross) / 6;
        }
        // Whichever way round it's drawn: a hole takes away.
        const sign = (a < 0 ? -1 : 1) * (hole ? -1 : 1);
        (area += sign * a), (mx += sign * x), (my += sign * y);
      });
  else {
    const foot = Math.min(...polys.map((p) => p.box[1])), top = Math.max(...polys.map((p) => p.box[3]));
    const STRIPS = 8192, tall = (top - foot) / STRIPS;
    for (let k = 0; k < STRIPS; k++) {
      const y = foot + (k + 0.5) * tall;
      const row: LngLat[] = [];
      for (const { box, bands, tall: high } of polys) {
        if (y < box[1] || y > box[3]) continue;
        const band = bands[Math.floor((y - box[1]) / high)], xs: number[] = [];
        for (let q = 0; q < band.length; q += 4)
          if (band[q + 1] > y !== band[q + 3] > y) xs.push(band[q] + ((y - band[q + 1]) * (band[q + 2] - band[q])) / (band[q + 3] - band[q + 1]));
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) row.push([xs[i], xs[i + 1]]);
      }
      row.sort((a, b) => a[0] - b[0]);
      let reach = -Infinity;
      for (const [from, to] of row) {
        const left = Math.max(from, reach);
        if (to <= left) continue;
        area += to - left;
        mx += (to ** 2 - left ** 2) / 2;
        my += (to - left) * y;
        reach = to;
      }
    }
  }
  return area ? [mx / area, my / area] : [0, 0];
}

export function boundaryStats(shape: Shape): BoundaryStats {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of shape) for (const [x, y] of p[0]) (w = Math.min(w, x)), (e = Math.max(e, x)), (s = Math.min(s, y)), (n = Math.max(n, y));
  const { code, name, def } = projectionAt([(w + e) / 2, (s + n) / 2]);
  const to = proj4('EPSG:4326', def);

  const first: LngLat = shape[0][0][0], [fx, fy] = to.forward(first);
  let north: Spot = { x: fx, y: fy, at: first }, east = north, south = north, west = north;
  const flat = shape.map((poly) =>
    poly.map((ring, hole) => {
      // Measured from the first corner, so the sums below keep their figures.
      return ring.map((at) => {
        const [x, y] = to.forward(at) as LngLat;
        if (!hole) {
          if (y > north.y) north = { x, y, at };
          if (x > east.x) east = { x, y, at };
          if (y < south.y) south = { x, y, at };
          if (x < west.x) west = { x, y, at };
        }
        return [x - fx, y - fy] as LngLat;
      });
    }),
  );
  const polys = flat.map(banded), [cx, cy] = balance(shape, polys);
  const inside = polys.some((p) => within(p, cx, cy));
  const x = cx + fx, y = cy + fy;
  return {
    crs: { code, name },
    north, east, south, west,
    centre: { x, y, at: to.inverse([x, y]) as LngLat, inside },
    ha: hectares(shape),
    perimeter: outline(shape, polys),
    northSouth: north.y - south.y,
    eastWest: east.x - west.x,
  };
}

// ---- The ground inside it ----------------------------------------------------
export type GroundStats = {
  /** Metres above sea level. */
  low: number;
  high: number;
  median: number;
  /** Where the highest ground is. */
  highAt: LngLat;
  /** The mean slope, in degrees. */
  slope: number;
  /** How far apart the heights were read, in metres. */
  cell: number;
  /** The share of the boundary the terrain file has heights for (0 to 1). */
  covered: number;
};

/** The terrain file's tiles, in pixels a side (shared/lib/terrain.ts). */
const TILE = 512;
/** Most tiles read for one boundary (each some 100 to 200 KB). A bigger one is
 *  read a zoom further out, where each height stands for more ground. */
const MOST = 80;
const EARTH = 40075016.686;

/** The elevations inside a shape, from the terrain file; null if it is too
 *  small to hold a height, or none of it is in the file. */
export async function groundStats(shape: Shape, file: PMTiles, signal?: AbortSignal): Promise<GroundStats | null> {
  const header = await file.getHeader();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of shape)
    for (const [lng, lat] of p[0]) {
      const x = mercX(lng), y = mercY(lat);
      (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
    }
  // The shape in rows of the file's own pixels, at the closest zoom that
  // takes no more than MOST tiles.
  let z = header.maxZoom;
  let rows: number[][] = [], left = 0, top = 0;
  let tiles = new Map<string, [number, number]>();
  for (; ; z--) {
    const n = 2 ** z * TILE;
    (left = Math.floor(x0 * n)), (top = Math.floor(y0 * n));
    const w = Math.ceil(x1 * n) - left, h = Math.ceil(y1 * n) - top;
    // Too many even for its box to be worth laying out in pixels.
    if (z > header.minZoom && (w * h) / TILE ** 2 > MOST * 8) continue;
    // spans() counts in 256-pixel tiles: a zoom further in, its pixels are these.
    rows = spans(shape, { x0: left, y0: top, w, h, step: 1, z: z + 1 });
    tiles = new Map();
    rows.forEach((row, r) => {
      const ty = Math.floor((top + r) / TILE);
      for (let k = 0; k < row.length; k += 2)
        for (let tx = Math.floor((left + row[k]) / TILE); tx <= Math.floor((left + row[k + 1] - 1) / TILE); tx++) tiles.set(`${tx}/${ty}`, [tx, ty]);
    });
    if (tiles.size <= MOST || z <= header.minZoom) break;
  }
  const n = 2 ** z * TILE;

  // Heights are kept in half metres, so the median needs no sorting.
  const FLOOR = -500, bins = new Float64Array(20000);
  let low = Infinity, high = -Infinity, highAt: LngLat = [0, 0], ground = 0, steep = 0, all = 0;
  rows.forEach((row, r) => {
    const share = Math.cos(latAt(top + r + 0.5, n)) ** 2;
    for (let k = 0; k < row.length; k += 2) all += (row[k + 1] - row[k]) * share;
  });
  const read = async ([tx, ty]: [number, number]) => {
    const got = await file.getZxy(z, tx, ty, signal);
    if (!got) return;
    const m = await heights(got.data);
    const ox = tx * TILE, oy = ty * TILE;
    for (let py = Math.max(0, top - oy); py < TILE && oy + py - top < rows.length; py++) {
      const row = rows[oy + py - top];
      if (!row.length) continue;
      const cos = Math.cos(latAt(oy + py + 0.5, n)), share = cos ** 2, cell = (EARTH / n) * cos;
      const up = Math.max(0, py - 1) * TILE, down = Math.min(TILE - 1, py + 1) * TILE, tall = (down - up) / TILE;
      for (let k = 0; k < row.length; k += 2)
        for (let px = Math.max(0, left + row[k] - ox), end = Math.min(TILE, left + row[k + 1] - ox); px < end; px++) {
          const v = m[py * TILE + px];
          if (v < low) low = v;
          if (v > high) (high = v), (highAt = [lngAt(ox + px + 0.5, n), latDegAt(oy + py + 0.5, n)]);
          bins[Math.max(0, Math.min(bins.length - 1, Math.floor((v - FLOOR) * 2)))] += share;
          // How fast the ground rises, from the heights either side (at a
          // tile's edge, from the one side).
          const a = Math.max(0, px - 1), b = Math.min(TILE - 1, px + 1);
          const dx = (m[py * TILE + b] - m[py * TILE + a]) / (b - a), dy = (m[down + px] - m[up + px]) / tall;
          steep += Math.atan(Math.hypot(dx, dy) / cell) * share;
          ground += share;
        }
    }
  };
  // A few at a time, so a big boundary doesn't hold the map's own tiles up.
  const todo = [...tiles.values()];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let t = todo.pop(); t; t = todo.pop()) {
      signal?.throwIfAborted();
      await read(t);
    }
  }));
  if (!ground) return null;
  let k = 0;
  for (let sum = bins[0]; sum < ground / 2; sum += bins[k]) k++;
  return { low, high, median: FLOOR + (k + 0.5) / 2, highAt, slope: steep / ground / RAD, cell: (EARTH / n) * Math.cos(latAt(((y0 + y1) / 2) * n, n)), covered: ground / all };
}

/** A terrain tile's heights in metres (Terrarium encoding). Decoded in code,
 *  not through a canvas, which some browsers put noise into
 *  (shared/lib/grey.ts): one step of red is 256 m. */
async function heights(data: ArrayBuffer) {
  const img = await decodeWebp(data);
  if (img.width !== TILE || img.height !== TILE) throw new Error(`A terrain tile is ${img.width} pixels across, not ${TILE}`);
  const out = new Float32Array(TILE * TILE);
  for (let i = 0; i < out.length; i++) out[i] = img.data[i * 4] * 256 + img.data[i * 4 + 1] + img.data[i * 4 + 2] / 256 - 32768;
  return out;
}
