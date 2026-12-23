// In short: The report's maps: each drawn once on a hidden map -- the light
// base map, the layer in its makers' colours, everything outside the area
// faded, the area outlined -- and kept as a picture, sharp enough to print.
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Protocol } from 'pmtiles';
import { pmtilesAction, pmtilesProtocol } from '../../shared/lib/pmtiles';
import { studyStyle } from '../../shared/lib/study-style';
import { ownTable, valueProtocol } from '../../shared/lib/value-tiles';
import type { Shape } from '../../shared/lib/area-count';
import { grey } from '../../shared/lib/area-count';
import { abs } from '../../shared/lib/save';
import type { MapAsk, ReportLayer } from './render';
import { splitProtocol, splits } from './split';

type LngLat = [number, number];
export type ShotOpts = { layers: Record<string, ReportLayer>; basemap: string; glyphs: string; limit: [LngLat, LngLat]; study: Shape; area: Shape };

const NAVY = [11, 69, 119], GREEN = [31, 92, 52];
const PROTECTED = __PROTECTED_LAYER__;
/** The closest a layer map is drawn: the data's pixels are 30 m, so closer shows the same blocks, larger, from many times the tiles (a small area drawn 58 times took minutes). */
const LAYER_ZOOM = 13;

/** A layer drawn over another as lines only: protected areas hatched, as the
 *  poster has them, anything else edged. pmline://<file>#hatch|edge/z/x/y
 *  Its tiles read through the page's mended map-file reader, so a file whose
 *  header failed to arrive once is asked for again next time (pmtiles.ts). */
function lineProtocol(protocol: Protocol) {
  return async (params: { url: string }, ac?: AbortController) => {
    const m = params.url.match(/^pmline:\/\/(.+?)#(hatch|edge)\/(\d+)\/(\d+)\/(\d+)$/);
    if (!m) throw new Error(`not a line layer: ${params.url}`);
    const [, file, how, z, x, y] = m;
    const t = await protocol.tilev4({ url: `pmtiles://${file}/${z}/${x}/${y}`, type: 'arrayBuffer' } as Parameters<Protocol['tilev4']>[0], ac ?? new AbortController());
    const data = t.data as ArrayBuffer | Uint8Array | null;
    if (!data?.byteLength) return { data: null };
    const v = await grey(new Blob([data as BlobPart], { type: 'image/webp' }));
    const S = Math.round(Math.sqrt(v.length)), px = new Uint8ClampedArray(S * S * 4);
    const [r, g, b] = how === 'hatch' ? NAVY : GREEN;
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const k = j * S + i;
        if (!v[k]) continue;
        const edge = (i > 0 && !v[k - 1]) || (i < S - 1 && !v[k + 1]) || (j > 0 && !v[k - S]) || (j < S - 1 && !v[k + S]);
        const line = how === 'hatch' && (i + j) % 9 < 1.5;
        if (edge || line) px.set([r, g, b, edge ? 235 : 170], k * 4);
      }
    return { data: await createImageBitmap(new ImageData(px, S, S)) };
  };
}

/** A shape's corners' box. */
const boxOf = (s: Shape): [LngLat, LngLat] => {
  const pts = s.flatMap((p) => p[0]);
  return [
    [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))],
    [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))],
  ];
};
/** Twice a ring's signed area: its winding. */
const wind = (r: LngLat[]) => r.reduce((a, p, k) => a + (r[(k + 1) % r.length][0] - p[0]) * (r[(k + 1) % r.length][1] + p[1]), 0);
/** The world with the area cut out of it, for fading all but the area: every
 *  part's outer ring a hole, wound the other way from the world, as a hole
 *  must be. (A part's own holes stay faded with the world.) */
function maskOf(area: Shape): LngLat[][] {
  const world: LngLat[] = [[-179, -85], [179, -85], [179, 85], [-179, 85], [-179, -85]];
  const holes = area.map((p) => p[0] as LngLat[]).map((r) => (wind(r) > 0 ? r : [...r].reverse()));
  return [wind(world) > 0 ? [...world].reverse() : world, ...holes];
}

/** MapLibre's worker and the map files' protocols, once for every map here.
 *  Made once for the page, not once for each set of maps: the layer painter
 *  (valueProtocol) starts two workers of its own, each keeping up to 64 MB of
 *  tiles, and was started afresh -- and never stopped -- every time the
 *  report drew its maps. Its colour tables are kept here with it, one a
 *  layer, so a layer drawn again is sent nothing new. */
let protocol: Protocol | undefined;
const tables = new Map<string, Uint8ClampedArray>();
function setUp() {
  if (protocol) return protocol;
  maplibregl.setWorkerUrl(workerUrl);
  protocol = pmtilesProtocol();
  maplibregl.addProtocol('pmtiles', pmtilesAction(protocol));
  maplibregl.addProtocol('pmvalue', valueProtocol(protocol, (key) => tables.get(key)) as unknown as maplibregl.AddProtocolAction);
  maplibregl.addProtocol('pmline', lineProtocol(protocol) as unknown as maplibregl.AddProtocolAction);
  maplibregl.addProtocol('pmsplit', splitProtocol(protocol) as unknown as maplibregl.AddProtocolAction);
  return protocol;
}

/** The map's style in, or given up on after a while: a style that fails
 *  (the base map unreachable) never fires 'load', and the report would wait
 *  on "Drawing..." for ever. */
const loaded = (map: maplibregl.Map) =>
  new Promise<void>((ok, no) => {
    const late = setTimeout(() => no(new Error('The map took too long to load')), 30000);
    map.once('load', () => (clearTimeout(late), ok()));
  });

/** The cover's picture: the area from the air, tilted so the mountains stand
 *  up -- the Sentinel-2 cloudless picture of the year over the 3D ground, on
 *  the dark base map, the world round the area darkened and its edge drawn.
 *  Upright, to fill the top of the page. */
export const COVER_CREDIT = 'Sentinel-2 cloudless 2024 by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2024)';
export async function coverShot(o: ShotOpts & { terrain: string }): Promise<string> {
  setUp();
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-10000px;top:0;width:850px;height:780px';
  document.body.append(box);
  let made: maplibregl.Map | undefined;
  try {
    const map = (made = new maplibregl.Map({
      container: box,
      style: studyStyle({ basemap: o.basemap, glyphs: o.glyphs, limit: o.limit }),
      interactive: false,
      attributionControl: false,
      pixelRatio: 2,
      fadeDuration: 0,
      maxPitch: 80,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    }));
    await loaded(map);
    const dem = { type: 'raster-dem', url: `pmtiles://${o.terrain}`, encoding: 'terrarium', tileSize: 512 } as const;
    map.addSource('terrain', dem);
    map.addSource('relief', dem);
    // The picture just over the base map's water, under its roads; the
    // relief's shading over the picture, softly, so the slopes read.
    const order = map.getLayersOrder();
    const over = order[order.indexOf('water') + 1];
    map.addSource('r-sat', { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 14 });
    map.addLayer({ id: 'r-sat', type: 'raster', source: 'r-sat', paint: { 'raster-brightness-min': 0.08, 'raster-contrast': 0.08, 'raster-saturation': 0.25, 'raster-fade-duration': 0 } }, over);
    map.addLayer({ id: 'r-relief', type: 'hillshade', source: 'relief', paint: { 'hillshade-method': 'igor', 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': 'rgba(0, 0, 0, 0.5)', 'hillshade-highlight-color': 'rgba(255, 255, 255, 0.12)' } }, over);
    map.setTerrain({ source: 'terrain', exaggeration: 1.5 });
    map.setSky({ 'sky-color': '#0b100e', 'horizon-color': '#1f2b25', 'fog-color': '#0b100e', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.35, 'atmosphere-blend': 0 });
    map.addSource('r-area', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: o.area } } });
    map.addSource('r-mask', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: maskOf(o.area) } } });
    map.addLayer({ id: 'r-mask-fill', type: 'fill', source: 'r-mask', paint: { 'fill-color': '#06090a', 'fill-opacity': 0.45 } });
    map.addLayer({ id: 'r-edge', type: 'line', source: 'r-area', paint: { 'line-color': '#ffd200', 'line-width': 2, 'line-opacity': 0.9 } });
    // Framed flat, then tilted and stood back a little, so the whole area
    // stays in the picture with the land beyond it behind.
    map.fitBounds(boxOf(o.area), { padding: 60, duration: 0, maxZoom: 13.5 });
    map.jumpTo({ pitch: 55, bearing: -12, zoom: map.getZoom() - 0.35 });
    await new Promise<void>((r) => {
      const done = () => (clearTimeout(late), r());
      const late = setTimeout(done, 30000);
      map.once('idle', done);
    });
    return map.getCanvas().toDataURL('image/jpeg', 0.9);
  } finally {
    made?.remove();
    box.remove();
  }
}

/** Each map asked for, drawn in turn, its picture handed to `put` as it's
 *  ready. */
/** The locator's call-out: the area close up, and where its box sits on the
 *  study-area picture (fractions of its width and height, left, top, right,
 *  bottom). */
export type Callout = { zoom: string; box: [number, number, number, number] };
/** The locator's size, drawn: as tall as a page's map can be. */
const LOCATOR = { w: 900, h: 1050 };
/** A map added at the report's end: a page of its own, square, so the first
 *  fits under its section's heading with its key. */
const PAGE = { w: 900, h: 900 };
/** A two-colour map's size, drawn: square, and small enough that its names still read in half a page's width. */
const SPLIT_SIDE = 640;
/** The maps drawn at once, each on a hidden map of its own taking asks from one shared queue: a few at a time
 *  (the waits are for tiles, not the processor), no more than a phone's graphics can hold. A report of dozens
 *  of maps (Everything We Know) took as long as each one waiting for the last. */
const WORKERS = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) >> 1));
export async function snapshots(asks: MapAsk[], o: ShotOpts, put: (k: number, url: string, callout?: Callout) => void) {
  if (!asks.length) return;
  setUp();
  const queue = asks.entries();
  // All of them seen out before any failure is told, so no map arrives after it.
  const ran = await Promise.allSettled(Array.from({ length: Math.min(WORKERS, asks.length) }, () => shoot(queue, o, put)));
  const bad = ran.find((r) => r.status === 'rejected');
  if (bad) throw bad.reason;
}
async function shoot(queue: IterableIterator<[number, MapAsk]>, o: ShotOpts, put: (k: number, url: string, callout?: Callout) => void) {
  const valueUrl = (l: ReportLayer) => {
    const key = `${abs(l.src)}#own`;
    if (!tables.has(key)) tables.set(key, ownTable(l));
    return `pmvalue://${key}`;
  };

  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-10000px;top:0;width:960px;height:640px';
  document.body.append(box);
  let made: maplibregl.Map | undefined;
  // Taken down however it ends: a failure part-way would otherwise leave a
  // WebGL map (and its canvas) behind for each try.
  try {
    const map = (made = new maplibregl.Map({
      container: box,
      style: studyStyle({ basemap: o.basemap, glyphs: o.glyphs, limit: o.limit, base: 'ecoscapes-light' }),
      interactive: false,
      attributionControl: false,
      pixelRatio: 2,
      fadeDuration: 0,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    }));
    await loaded(map);
    const settle = () => new Promise<void>((r) => {
      const done = () => (clearTimeout(late), r());
      const late = setTimeout(done, 20000);
      map.once('idle', done);
    });

    // The area: everything outside it faded, its edge drawn. The world as one
    // ring, the area cut out of it (maskOf).
    map.addSource('r-area', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: o.area } } });
    map.addSource('r-mask', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: maskOf(o.area) } } });
    map.addSource('r-study', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: o.study } } });
    const drawn: string[] = [];
    const clear = () => {
      for (const id of drawn.splice(0)) {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(id)) map.removeSource(id);
      }
      for (const id of ['r-mask-fill', 'r-edge', 'r-study-line', 'r-area-fill']) if (map.getLayer(id)) map.removeLayer(id);
    };

    for (const [k, a] of queue) {
      clear();
      if (a.locator) {
        // The whole study area, large, the area in it; then the area close up.
        box.style.width = `${LOCATOR.w}px`;
        box.style.height = `${LOCATOR.h}px`;
        map.resize();
        map.addLayer({ id: 'r-study-line', type: 'line', source: 'r-study', paint: { 'line-color': '#0b4577', 'line-width': 1.6 } });
        map.addLayer({ id: 'r-area-fill', type: 'fill', source: 'r-area', paint: { 'fill-color': '#e8a400', 'fill-opacity': 0.45 } });
        map.addLayer({ id: 'r-edge', type: 'line', source: 'r-area', paint: { 'line-color': '#b37d00', 'line-width': 2 } });
        map.fitBounds(boxOf(o.study), { padding: 30, duration: 0 });
        await settle();
        const whole = map.getCanvas().toDataURL('image/jpeg', 0.9);
        const [sw, ne] = boxOf(o.area);
        const a0 = map.project(sw), a1 = map.project(ne);
        const pad = 6;
        const bx: [number, number, number, number] = [
          Math.max(0, (Math.min(a0.x, a1.x) - pad) / LOCATOR.w),
          Math.max(0, (Math.min(a0.y, a1.y) - pad) / LOCATOR.h),
          Math.min(1, (Math.max(a0.x, a1.x) + pad) / LOCATOR.w),
          Math.min(1, (Math.max(a0.y, a1.y) + pad) / LOCATOR.h),
        ];
        clear();
        map.addLayer({ id: 'r-mask-fill', type: 'fill', source: 'r-mask', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.55 } });
        map.addLayer({ id: 'r-edge', type: 'line', source: 'r-area', paint: { 'line-color': '#b37d00', 'line-width': 3 } });
        map.fitBounds(boxOf(o.area), { padding: 60, duration: 0, maxZoom: 14 });
        await settle();
        put(k, whole, { zoom: map.getCanvas().toDataURL('image/jpeg', 0.9), box: bx });
        box.style.width = '960px';
        box.style.height = '640px';
        map.resize();
        continue;
      }
      if (a.inset) {
        map.addLayer({ id: 'r-study-line', type: 'line', source: 'r-study', paint: { 'line-color': '#0b4577', 'line-width': 1.2 } });
        map.addLayer({ id: 'r-area-fill', type: 'fill', source: 'r-area', paint: { 'fill-color': '#1f75a6', 'fill-opacity': 0.55 } });
        map.addLayer({ id: 'r-edge', type: 'line', source: 'r-area', paint: { 'line-color': '#0b4577', 'line-width': 2 } });
        map.fitBounds(boxOf(o.study), { padding: 24, duration: 0 });
      } else if (a.split) {
        // Under the base map's names, so the reader can tell where they're looking.
        const names = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
        const s = a.split, sid = `r-split-${splits.length}`;
        splits.push({ ...s, file: abs(o.layers[s.layer].src), byFile: abs(o.layers[s.by].src) });
        box.style.width = box.style.height = `${SPLIT_SIDE}px`;
        map.resize();
        map.addSource(sid, { type: 'raster', tiles: [`pmsplit://${splits.length - 1}/{z}/{x}/{y}`], tileSize: 256, minzoom: 6, maxzoom: 12 });
        map.addLayer({ id: sid, type: 'raster', source: sid, paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, names);
        drawn.push(sid);
        map.addLayer({ id: 'r-mask-fill', type: 'fill', source: 'r-mask', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.6 } }, names);
        map.addLayer({ id: 'r-edge', type: 'line', source: 'r-area', paint: { 'line-color': '#0b4577', 'line-width': 2 } }, names);
        map.fitBounds(boxOf(o.area), { padding: 28, duration: 0, maxZoom: LAYER_ZOOM });
      } else {
        for (const id of a.layers) {
          const l = o.layers[id], sid = `r-${id}`;
          map.addSource(sid, { type: 'raster', url: valueUrl(l), tileSize: 256 });
          map.addLayer({ id: sid, type: 'raster', source: sid, paint: { 'raster-resampling': 'nearest', 'raster-opacity': 0.9, 'raster-fade-duration': 0 } });
          drawn.push(sid);
        }
        if (a.page) {
          box.style.width = `${PAGE.w}px`;
          box.style.height = `${PAGE.h}px`;
          map.resize();
        }
        for (const id of a.over) {
          const l = o.layers[id], sid = `r-over-${id}`;
          map.addSource(sid, { type: 'raster', tiles: [`pmline://${abs(l.src)}#${id === PROTECTED ? 'hatch' : 'edge'}/{z}/{x}/{y}`], tileSize: 256, minzoom: 6, maxzoom: 12 });
          map.addLayer({ id: sid, type: 'raster', source: sid, paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } });
          drawn.push(sid);
        }
        // A page map: the land around left as it is, barely faded, and the
        // area's edge drawn clear (a white halo under a dark line), not filled.
        map.addLayer({ id: 'r-mask-fill', type: 'fill', source: 'r-mask', paint: { 'fill-color': '#ffffff', 'fill-opacity': a.page ? 0.25 : 0.72 } });
        if (a.page) map.addLayer({ id: 'r-halo', type: 'line', source: 'r-area', paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.9 } });
        map.addLayer({ id: 'r-edge', type: 'line', source: 'r-area', paint: { 'line-color': '#0b4577', 'line-width': a.page ? 2.6 : 2.5 } });
        map.fitBounds(boxOf(o.area), { padding: a.page ? 70 : 40, duration: 0, maxZoom: LAYER_ZOOM });
      }
      await settle();
      put(k, map.getCanvas().toDataURL('image/jpeg', 0.9));
      if (a.page || a.split) {
        if (map.getLayer('r-halo')) map.removeLayer('r-halo');
        box.style.width = '960px';
        box.style.height = '640px';
        map.resize();
      }
    }
  } finally {
    made?.remove();
    box.remove();
  }
}
