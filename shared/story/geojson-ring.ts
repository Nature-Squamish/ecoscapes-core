// In short: Reads a GeoJSON file into the outlines a story card's area: line
// holds: every polygon's outer ring and its holes, as longitude, latitude
// pairs, the biggest first, rounded to about 1 m and thinned to a few hundred
// corners in all. The fill goes in and out at each ring, so a ring inside
// another is a hole and one apart from it is a second part. Properties are
// left, and said so. Plain text in, plain data out, so it runs in the director
// and in a test.
type P = [number, number];
export type RingRead = { rings: P[][]; notes: string[] } | { error: string };

/** Biggest a file may be, and the most corners kept (in all its outlines). */
export const MAX_BYTES = 200_000;
export const MAX_CORNERS = 400;

const r5 = (x: number) => Number(x.toFixed(5));
/** Outlines as an area: line writes them: each ring's corners as longitude, latitude with ; between, the rings with | between. */
export const areaText = (pts: P[], also: P[][] = []) => [pts, ...also].map((r) => r.map((p) => `${r5(p[0])}, ${r5(p[1])}`).join('; ')).join(' | ');
/** A ring's area in degrees squared (shoelace), for telling which part is biggest. */
const sizeOf = (r: P[]) => Math.abs(r.reduce((s, p, i) => s + (r[(i + 1) % r.length][0] - p[0]) * (r[(i + 1) % r.length][1] + p[1]), 0)) / 2;

/** Every polygon in a GeoJSON value, each as its rings (outer first). */
function polygonsOf(g: any, out: unknown[][] = []): unknown[][] {
  if (!g || typeof g !== 'object') return out;
  if (g.type === 'FeatureCollection') (g.features ?? []).forEach((f: unknown) => polygonsOf(f, out));
  else if (g.type === 'Feature') polygonsOf(g.geometry, out);
  else if (g.type === 'GeometryCollection') (g.geometries ?? []).forEach((f: unknown) => polygonsOf(f, out));
  else if (g.type === 'Polygon' && Array.isArray(g.coordinates)) out.push(g.coordinates);
  else if (g.type === 'MultiPolygon' && Array.isArray(g.coordinates)) out.push(...g.coordinates);
  return out;
}
const isPoint = (p: unknown): p is number[] => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** Distance from p to the line a-b (flat degrees, near enough for a park). */
function away(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
/** Douglas-Peucker on an open run of points, keeping its ends. */
function thin(pts: P[], tol: number): P[] {
  if (pts.length < 3) return pts;
  let at = 0, far = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = away(pts[i], pts[0], pts[pts.length - 1]);
    if (d > far) (far = d, at = i);
  }
  if (far <= tol) return [pts[0], pts[pts.length - 1]];
  return [...thin(pts.slice(0, at + 1), tol).slice(0, -1), ...thin(pts.slice(at), tol)];
}
/** An open ring thinned at `tol` degrees, closed again. */
const cut = (ring: P[], tol: number): P[] => thin([...ring, ring[0]], tol).slice(0, -1);
/** Rings with at most `max` corners in all, thinned by a growing tolerance (about 2 m to begin); one that shrinks to a line is dropped. */
export function thinRings(rings: P[][], max = MAX_CORNERS): P[][] {
  let tol = 0.00002, r = rings;
  while (r.reduce((s, q) => s + q.length, 0) > max && tol < 1) {
    r = rings.map((q) => cut(q, tol)).filter((q) => q.length >= 3);
    tol *= 1.6;
  }
  return r;
}
const clean = (pts: number[][]): P[] => {
  let ring = pts.map((p): P => [r5(p[0]), r5(p[1])]);
  if (ring.length > 1 && ring[0][0] === ring.at(-1)![0] && ring[0][1] === ring.at(-1)![1]) ring = ring.slice(0, -1);
  return ring.filter((p, i) => i === 0 || p[0] !== ring[i - 1][0] || p[1] !== ring[i - 1][1]);
};

/** `max`: the most corners kept; `bytes`: the biggest file taken. A file kept beside the story is read whole, up to the bigger limits of FILE_LIMITS. */
export const FILE_LIMITS = { max: 5000, bytes: 1_000_000 };
export function ringFromGeoJSON(text: string, o: { max?: number; bytes?: number } = {}): RingRead {
  const bytes = o.bytes ?? MAX_BYTES;
  if (text.length > bytes) return { error: `That file is ${Math.round(text.length / 1000)} KB. An outline should be a small one (under ${Math.round(bytes / 1000)} KB): try simplifying it in QGIS first.` };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { error: 'That file isn\'t GeoJSON: it couldn\'t be read.' };
  }
  const polys = polygonsOf(json);
  if (!polys.length) return { error: 'There is no area (a polygon) in that file. Points and lines can\'t be used here.' };
  // Each polygon: its outer ring, then its holes; the polygons biggest first.
  const parts = polys
    .map((p) => p.filter((r): r is number[][] => Array.isArray(r) && r.every(isPoint)).map((r) => r.map((q): P => [q[0], q[1]])))
    .filter((p) => p.length && p[0].length)
    .sort((a, b) => sizeOf(b[0]) - sizeOf(a[0]));
  if (!parts.length) return { error: 'The outline in that file couldn\'t be read.' };
  if (parts.some((p) => p.some((r) => r.some(([x, y]) => Math.abs(x) > 180 || Math.abs(y) > 90)))) return { error: 'Those numbers don\'t look like longitude and latitude. The file needs to be in WGS 84 (EPSG:4326): save it that way from QGIS.' };
  const all = parts.flatMap((p) => p.map(clean)).filter((r) => r.length >= 3);
  if (!all.length) return { error: 'That outline has fewer than three corners.' };
  const holes = parts.reduce((s, p) => s + p.length - 1, 0);
  const was = all.reduce((s, r) => s + r.length, 0);
  const rings = thinRings(all, o.max ?? MAX_CORNERS);
  const now = rings.reduce((s, r) => s + r.length, 0);
  const notes: string[] = [];
  if (parts.length > 1) notes.push(`${parts.length} areas`);
  if (holes) notes.push(holes === 1 ? '1 hole' : `${holes} holes`);
  if (now < was) notes.push(`thinned from ${was} corners`);
  return { rings, notes };
}
