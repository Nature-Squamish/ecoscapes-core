// In short: A streamed layer in the browser (docs/LAYER-SPEC.md, "A streamed
// layer"): its source and map layer for each format -- GeoJSON shapes, WMS or
// picture tiles, vector tiles -- its strength and parts shown, and which of
// its parts a point is in.
import type { FilterSpecification, Map as MlMap, SourceSpecification, LayerSpecification } from 'maplibre-gl';

export type StreamPart = { id: string; label: string; colour: string };
/** `pmtiles`: a vector layer's own tiles (shared/tools/vector.py). */
export type StreamFormat = 'geojson' | 'wms' | 'xyz' | 'mvt' | 'pmtiles';
/** What a page has of a streamed layer: how to draw it (its `tiles`
 *  address, for a tiled format; a GeoJSON one's is the layer's `src`), its
 *  parts (its kinds, bottom first), and its makers' link and words to show
 *  with it. */
export type StreamInfo = {
  format: StreamFormat;
  tiles?: string;
  /** Vector tiles: the layer in them. */
  layer?: string;
  /** Vector tiles: the property naming each part (GeoJSON's is `part`,
   *  named so by the site). */
  field?: string;
  geometry?: 'polygon' | 'line' | 'point';
  /** Polygons drawn as their edges alone. */
  outline?: boolean;
  /** Where the service draws, its least and most zoom. */
  zoom?: [number, number];
  tileSize?: number;
  /** Its parts always show together: none can be picked out alone (together: true in its .stream.json). */
  together?: boolean;
  parts: StreamPart[];
  link?: string;
  note?: string;
};
type Ring = [number, number][];
type Shape = { type: 'Feature'; properties: { part: string; name?: string }; geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] } | { type: string; coordinates: unknown } };
export type StreamShapes = { type: 'FeatureCollection'; features: Shape[] };
/** A layer that is streamed: its address (a GeoJSON one's shapes) and how. */
type Streamed = { src: string; stream: StreamInfo };

/** How much of a layer's strength a filled shape gets: its edges take the rest. */
export const STREAM_FILL = 0.45;
/** Drawn as pictures (the service colours them), not as shapes we colour. */
export const isPicture = (s: StreamInfo) => s.format === 'wms' || s.format === 'xyz';
/** Drawn as filled shapes, with edges. */
export const isFilled = (s: StreamInfo) => !isPicture(s) && !s.outline && (s.geometry ?? 'polygon') === 'polygon';
/** Vector tiles, a service's or our own. */
const isTiled = (s: StreamInfo) => s.format === 'mvt' || s.format === 'pmtiles';
const full = (u: string) => (/^https?:/.test(u) ? u : location.origin + u);

const got = new Map<string, Promise<StreamShapes>>();
/** A GeoJSON stream's shapes, fetched once a page (a failure is asked again next time). */
export function streamShapes(url: string) {
  url = full(url);
  let p = got.get(url);
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? (r.json() as Promise<StreamShapes>) : Promise.reject(new Error(`${url}: ${r.status}`))));
    p.catch(() => got.delete(url));
    got.set(url, p);
  }
  return p;
}

/** The property its parts are told apart by. */
const fieldOf = (s: StreamInfo) => (s.format === 'geojson' ? 'part' : s.field ?? 'part');
/** Each part's colour, as a MapLibre expression; a kind not in its key isn't drawn. */
export const partColour = (s: StreamInfo) =>
  ['match', ['to-string', ['get', fieldOf(s)]], ...s.parts.flatMap((p) => [p.id, p.colour]), 'rgba(0,0,0,0)'] as unknown as string;

/** Only these parts shown (by id), or every one (null). Pictures can't be
 *  narrowed: the service draws them whole. */
export const partFilter = (s: StreamInfo, ids: string[] | null): FilterSpecification | null =>
  ids && !isPicture(s) ? (['in', ['to-string', ['get', fieldOf(s)]], ['literal', ids]] as FilterSpecification) : null;

/** Its source, for a map. */
export function streamSource(l: Streamed): SourceSpecification {
  const s = l.stream, z = s.zoom ? { minzoom: s.zoom[0], maxzoom: s.zoom[1] } : {};
  if (s.format === 'geojson') return { type: 'geojson', data: full(l.src) };
  if (s.format === 'pmtiles') return { type: 'vector', url: `pmtiles://${full(l.src)}` };
  if (s.format === 'mvt') return { type: 'vector', tiles: [full(s.tiles!)], ...z };
  return { type: 'raster', tiles: [full(s.tiles!)], tileSize: s.tileSize ?? 256, ...z };
}

/** Its one map layer, of id `id`, at `opacity` (a fill's share of it). */
function mainLayer(id: string, l: Streamed, opacity: number, edged: boolean): LayerSpecification {
  const s = l.stream, colour = partColour(s), on = { source: id, ...(isTiled(s) ? { 'source-layer': s.layer! } : {}) };
  if (isPicture(s)) return { id, type: 'raster', source: id, paint: { 'raster-opacity': opacity, 'raster-fade-duration': 150 } };
  const g = s.outline ? 'line' : s.geometry ?? 'polygon';
  if (g === 'line') return { id, type: 'line', ...on, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1, 14, 2.5], 'line-opacity': opacity } };
  // Our own points come by the thousand: smaller, with a thinner edge.
  const own = s.format === 'pmtiles';
  if (g === 'point') return { id, type: 'circle', ...on, paint: { 'circle-color': colour, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, own ? 1.6 : 2.5, 14, own ? 4.5 : 5], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': own ? 0.3 : 0.6, 'circle-opacity': opacity, 'circle-stroke-opacity': opacity } };
  return { id, type: 'fill', ...on, paint: { 'fill-color': colour, ...(edged ? { 'fill-outline-color': colour } : {}), 'fill-opacity': opacity * STREAM_FILL } };
}

/** A streamed layer onto a map (/map, its compare panes) as one layer of
 *  id `id` (its source the same id): whatever shows, hides, fades or moves
 *  a layer by its id does this one too. */
export function addStream(map: MlMap, id: string, l: Streamed, opacity: number, before?: string, visible = true) {
  if (!map.getSource(id)) map.addSource(id, streamSource(l));
  const layer = mainLayer(id, l, opacity, true);
  map.addLayer({ ...layer, layout: { ...('layout' in layer ? layer.layout : {}), visibility: visible ? 'visible' : 'none' } } as LayerSpecification, before);
}

/** A streamed layer onto a story's map, unseen until faded in: `lid` its
 *  main layer (its edges, for filled shapes, with `${lid}-fill` under them),
 *  pictures under the light (`picturesBefore`), shapes over it (`shapesBefore`). */
export function addStoryStream(map: MlMap, lid: string, l: Streamed, picturesBefore?: string, shapesBefore?: string) {
  const s = l.stream, colour = partColour(s);
  map.addSource(lid, streamSource(l));
  const still = { duration: 0, delay: 0 };
  if (isPicture(s)) {
    map.addLayer({ id: lid, type: 'raster', source: lid, paint: { 'raster-opacity': 0, 'raster-opacity-transition': still, 'raster-fade-duration': 0 } }, picturesBefore);
    return;
  }
  const on = { source: lid, ...(isTiled(s) ? { 'source-layer': s.layer! } : {}) };
  if (isFilled(s)) {
    map.addLayer({ id: `${lid}-fill`, type: 'fill', ...on, paint: { 'fill-color': colour, 'fill-opacity': 0, 'fill-opacity-transition': still } }, shapesBefore);
    map.addLayer({ id: lid, type: 'line', ...on, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1, 12, 2.4], 'line-opacity': 0, 'line-opacity-transition': still } }, shapesBefore);
    return;
  }
  const layer = mainLayer(lid, l, 0, false) as LayerSpecification & { paint: Record<string, unknown> };
  for (const k of Object.keys(layer.paint)) if (k.endsWith('-opacity')) layer.paint[`${k}-transition`] = still;
  map.addLayer(layer, shapesBefore);
}

/** The paint property a drawn layer's strength is. */
export const opacityKey = (type: string | undefined) =>
  type === 'fill' ? 'fill-opacity' : type === 'line' ? 'line-opacity' : type === 'circle' ? 'circle-opacity' : 'raster-opacity';

/** A drawn layer's strength set: a picture's, or a streamed layer's
 *  shapes (a fill a share of it). */
export function setStrength(map: MlMap, id: string, opacity: number, fade = 0) {
  const type = map.getLayer(id)?.type, k = opacityKey(type);
  const v = type === 'fill' ? opacity * STREAM_FILL : opacity;
  map.setPaintProperty(id, `${k}-transition` as 'raster-opacity-transition', { duration: fade, delay: 0 });
  map.setPaintProperty(id, k as 'raster-opacity', v);
  if (type === 'circle') map.setPaintProperty(id, 'circle-stroke-opacity', v);
}

// ---- Which parts are here -------------------------------------------------------
const inRing = (r: Ring, x: number, y: number) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const inPolygon = (rings: Ring[], x: number, y: number) => inRing(rings[0], x, y) && !rings.slice(1).some((h) => inRing(h, x, y));
/** Whether a shape holds a point (lines and points hold none). */
export const holds = (f: Shape, x: number, y: number) =>
  f.geometry.type === 'Polygon' ? inPolygon(f.geometry.coordinates as Ring[], x, y)
  : f.geometry.type === 'MultiPolygon' ? (f.geometry.coordinates as Ring[][]).some((p) => inPolygon(p, x, y))
  : false;

/** The parts a point is in, top of the drawing first. */
export const partsAt = (shapes: StreamShapes, lng: number, lat: number) =>
  shapes.features.filter((f) => holds(f, lng, lat)).map((f) => f.properties.part).reverse();

/** The parts of a streamed or vector layer at a point, top first, as its
 *  parts in its key: GeoJSON from its shapes; our own polygons from the tiles
 *  the map holds, outlined or filled, each with its name; other vector tiles
 *  from what the map has drawn there (`ids`, its layers on `map`); null for
 *  pictures, which only the service could answer for. */
export async function partsHere(map: MlMap, ids: string[], l: Streamed, [lng, lat]: [number, number]): Promise<(StreamPart & { name?: string })[] | null> {
  const s = l.stream;
  if (isPicture(s)) return null;
  let found: { part: string; name?: string }[];
  const on = ids.filter((id) => map.getLayer(id));
  if (s.format === 'geojson') found = partsAt(await streamShapes(l.src), lng, lat).map((part) => ({ part }));
  else if (!on.length) found = [];
  else {
    let hits: { properties: Record<string, unknown> | null }[];
    if (s.format === 'pmtiles' && (s.geometry ?? 'polygon') === 'polygon') {
      const source = (map.getLayer(on[0]) as { source: string }).source;
      hits = map.querySourceFeatures(source, { sourceLayer: s.layer! }).filter((f) => holds(f as unknown as Shape, lng, lat));
    } else {
      // Lines and points: within a few pixels of the point.
      const p = map.project([lng, lat]), r = s.format === 'pmtiles' ? 6 : 0;
      hits = map.queryRenderedFeatures(r ? [[p.x - r, p.y - r], [p.x + r, p.y + r]] : p, { layers: on });
    }
    found = hits.map((f) => ({ part: String(f.properties?.[fieldOf(s)]), name: s.format === 'pmtiles' ? String(f.properties?.name ?? '') : '' }));
  }
  // A shape cut by a tile's edge comes once from each tile.
  const each = [...new Map(found.map((f) => [`${f.part}|${f.name ?? ''}`, f])).values()].slice(0, 4);
  return each.flatMap((f) => {
    const p = s.parts.find((x) => x.id === f.part);
    return p ? [f.name ? { ...p, name: f.name } : p] : [];
  });
}
