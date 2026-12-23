// In short: Reads an area from a file someone uploads -- GeoJSON, KML or KMZ,
// or a zipped shapefile -- into the shape the area reports count inside, in
// longitude and latitude whatever projection it came in, thinned if it has
// more corners than a link can carry. All in the browser.
/** An uploaded area, read.
 *
 *  Every polygon in the file is kept, holes and all; points and lines are
 *  passed over. A shapefile's .prj says its projection (BC Albers, UTM...),
 *  and proj4 brings it to longitude and latitude; GeoJSON is longitude and
 *  latitude unless its `crs` names one of the projections BC data comes in.
 *
 *  Polygons that overlap each other count once where they overlap: a point
 *  is inside the area where it's inside any of them (area-count.ts), and the
 *  area's size is measured the same way. */
import proj4 from 'proj4';
import { unzipSync, strFromU8 } from 'fflate';
import { simplify, type Shape } from '../../shared/lib/area-count';
import { BC_ALBERS } from './area-stats';

type LngLat = [number, number];
type Ring = LngLat[];

/** Most corners an area keeps: enough for a coastline at about 10 m, few
 *  enough for its link (some 4 characters a corner). */
const MOST = 4000;

// The projections BC data comes in, for a GeoJSON that names one.
proj4.defs('EPSG:3005', BC_ALBERS);
for (const z of [9, 10, 11]) {
  proj4.defs(`EPSG:269${String(z).padStart(2, '0')}`, `+proj=utm +zone=${z} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`);
  proj4.defs(`EPSG:326${String(z).padStart(2, '0')}`, `+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs`);
}

/** The biggest file read as an area (50 MB). */
const MAX_BYTES = 50e6;
/** The area in a file, and a name for it (the file's, without its ending);
 *  `full`: with every corner it has, for one that won't go in a link. */
export async function readAreaFile(file: File, full = false): Promise<{ shape: Shape; name: string }> {
  const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'The area uploaded';
  const ext = file.name.toLowerCase().split('.').pop();
  // An area's outline is kilobytes, or a few megabytes at most: a file far
  // past that is something else, and would hold up the page reading it.
  if (file.size > MAX_BYTES) throw new Error(`That file is ${Math.round(file.size / 1e6)} MB: an area's outline should be well under ${MAX_BYTES / 1e6} MB. Simplify it first.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let polys: Ring[][];
  if (ext === 'zip' || ext === 'kmz') {
    // Only the files an area can be in, and none unpacking past the cap.
    let unpacked = 0;
    const files = unzipSync(bytes, {
      filter: (f) => /\.(shp|prj|kml|geojson|json)$/i.test(f.name) && (unpacked += f.originalSize) <= MAX_BYTES * 4,
    });
    if (unpacked > MAX_BYTES * 4) throw new Error('The zip unpacks to far more than an area needs.');
    const find = (end: string) => Object.keys(files).find((k) => k.toLowerCase().endsWith(end) && !k.startsWith('__MACOSX'));
    const kml = find('.kml'), shp = find('.shp'), json = find('.geojson') ?? find('.json');
    if (shp) {
      const prj = find('.prj');
      polys = fromShp(files[shp], prj ? strFromU8(files[prj]) : null);
    } else if (kml) polys = fromKml(strFromU8(files[kml]));
    else if (json) polys = fromGeoJson(JSON.parse(strFromU8(files[json])));
    else throw new Error('The zip has no shapefile (.shp), KML or GeoJSON in it.');
  } else if (ext === 'kml') polys = fromKml(strFromU8(bytes));
  else if (ext === 'geojson' || ext === 'json') polys = fromGeoJson(JSON.parse(strFromU8(bytes)));
  else if (ext === 'shp') throw new Error('A shapefile needs its other files with it: zip the .shp, .shx, .dbf and .prj together and upload the zip.');
  else throw new Error('Upload a GeoJSON, a KML or KMZ, or a zipped shapefile.');

  // A polygon whose outer ring is too short to be one goes, holes and all: a
  // hole kept on its own would become an outline.
  const shape: Shape = polys
    .map((p) => p.map(close))
    .filter((p) => p.length && p[0].length >= 4)
    .map((p) => [p[0], ...p.slice(1).filter((r) => r.length >= 4)]);
  if (!shape.length) throw new Error('No polygons in the file: an area needs at least one.');
  const all = shape.flat(2);
  if (all.some(([x, y]) => !(Math.abs(x) <= 180 && Math.abs(y) <= 90)))
    throw new Error("Its coordinates aren't longitude and latitude, and the file doesn't say what they are (a shapefile needs its .prj).");
  return { shape: full ? shape : thin(shape), name };
}

const close = (r: Ring): Ring => (r.length && (r[0][0] !== r.at(-1)![0] || r[0][1] !== r.at(-1)![1]) ? [...r, r[0]] : r);
const corners = (s: Shape) => s.reduce((n, p) => n + p.reduce((m, r) => m + r.length, 0), 0);

/** Thinned until it has no more than MOST corners: each step about twice as
 *  far as the last that a corner may be off the line, from about a metre.
 *  Every part and every hole is kept, the smallest as triangles (simplify's
 *  keepAll): none is dropped for being finer than the thinning. A file of
 *  more parts than that leaves room for (over a thousand) stops at a tenth
 *  of a degree and is kept as it then is. */
function thin(s: Shape): Shape {
  let out = s;
  for (let tol = 0.00001; corners(out) > MOST && tol < 0.1; tol *= 2) out = simplify(s, tol, true);
  return out;
}

// ---- GeoJSON ---------------------------------------------------------------
type Geo = { type: string; coordinates?: unknown; geometries?: Geo[]; geometry?: Geo | null; features?: Geo[]; crs?: { properties?: { name?: string } } };
function fromGeoJson(g: Geo): Ring[][] {
  const crs = g.crs?.properties?.name?.match(/EPSG:+(\d+)/)?.[1];
  const to = crs && crs !== '4326' && crs !== '4269' ? reprojector(`EPSG:${crs}`) : null;
  const out: Ring[][] = [];
  const walk = (x: Geo | null | undefined) => {
    if (!x) return;
    if (x.type === 'FeatureCollection') x.features?.forEach(walk);
    else if (x.type === 'Feature') walk(x.geometry);
    else if (x.type === 'GeometryCollection') x.geometries?.forEach(walk);
    else if (x.type === 'Polygon') out.push(x.coordinates as Ring[]);
    else if (x.type === 'MultiPolygon') out.push(...(x.coordinates as Ring[][]));
  };
  walk(g);
  const flat = out.map((p) => p.map((r) => r.map((c) => [c[0], c[1]] as LngLat)));
  return to ? flat.map((p) => p.map((r) => r.map(to))) : flat;
}
function reprojector(code: string) {
  if (!proj4.defs(code)) throw new Error(`The GeoJSON is in ${code}, which isn't one this knows: save it in longitude and latitude (EPSG:4326).`);
  const p = proj4(code, 'EPSG:4326');
  return (c: LngLat) => p.forward(c) as LngLat;
}

// ---- KML ---------------------------------------------------------------------
function fromKml(text: string): Ring[][] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error("The KML doesn't read.");
  const ring = (el: Element | null): Ring =>
    (el?.querySelector('coordinates')?.textContent ?? '')
      .trim()
      // "lon, lat" (a space after the comma) is one point, not two halves.
      .replace(/\s*,\s*/g, ',')
      .split(/\s+/)
      .map((t) => t.split(',').map(Number))
      .filter((c) => c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]))
      .map((c) => [c[0], c[1]] as LngLat);
  return [...doc.getElementsByTagName('Polygon')].map((p) => [
    ring(p.getElementsByTagName('outerBoundaryIs')[0] ?? null),
    ...[...p.getElementsByTagName('innerBoundaryIs')].map(ring),
  ]);
}

// ---- Shapefile ---------------------------------------------------------------
/** A shapefile's polygons (types 5, 15 and 25: plain, with heights, with
 *  measures), its rings grouped as the format has them: clockwise an outer
 *  ring, anticlockwise a hole in the outer ring round it. */
function fromShp(bytes: Uint8Array, prj: string | null): Ring[][] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getInt32(0, false) !== 9994) throw new Error("The .shp doesn't read as a shapefile.");
  const kind = v.getInt32(32, true);
  if (![5, 15, 25].includes(kind)) throw new Error('The shapefile holds points or lines, not polygons.');
  const to = prj ? proj4(prj, 'EPSG:4326') : null;
  const rings: Ring[] = [];
  const groups: Ring[][] = [];
  for (let at = 100; at + 8 <= bytes.byteLength; ) {
    const len = v.getInt32(at + 4, false) * 2;
    const c = at + 8;
    at = c + len;
    // A file cut short, or a record that doesn't add up: said plainly.
    if (len < 4 || at > bytes.byteLength) throw new Error('The shapefile is cut short or damaged.');
    if (v.getInt32(c, true) === 0) continue; // a null shape
    const parts = v.getInt32(c + 36, true), points = v.getInt32(c + 40, true);
    if (parts < 0 || points < 0 || 44 + parts * 4 + points * 16 > len) throw new Error('The shapefile is cut short or damaged.');
    const starts = Array.from({ length: parts }, (_, k) => v.getInt32(c + 44 + k * 4, true));
    const xy = c + 44 + parts * 4;
    const feature: Ring[] = [];
    for (let k = 0; k < parts; k++) {
      const r: Ring = [];
      for (let i = starts[k]; i < (k + 1 < parts ? starts[k + 1] : points); i++) {
        const p: LngLat = [v.getFloat64(xy + i * 16, true), v.getFloat64(xy + i * 16 + 8, true)];
        r.push(to ? (to.forward(p) as LngLat) : p);
      }
      feature.push(r);
    }
    rings.push(...feature);
    // Outer rings (clockwise) start polygons; holes go in the one round them.
    const outer: Ring[][] = [];
    for (const r of feature) {
      if (signed(r) < 0 || !outer.length) outer.push([r]);
      else (outer.find((p) => inside(r[0], p[0])) ?? outer[outer.length - 1]).push(r);
    }
    groups.push(...outer);
  }
  return groups;
}
/** Twice a ring's signed area: below 0, clockwise. */
const signed = (r: Ring) => r.reduce((a, p, k) => a + p[0] * r[(k + 1) % r.length][1] - r[(k + 1) % r.length][0] * p[1], 0);
function inside([x, y]: LngLat, r: Ring) {
  let n = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) n = !n;
  return n;
}
