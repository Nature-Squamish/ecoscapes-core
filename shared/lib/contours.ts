// In short: Contour lines on the map, switched on in the Map view panel.
//
// Drawn in the browser from the same elevation file as the relief
// (Mapterhorn, shared/lib/terrain.ts), for what's on screen.
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { PMTiles } from 'pmtiles';
import { contourLines } from './contour-lines';
import { TERRAIN_ATTRIBUTION } from './terrain';

const KEPT = 'ecoscapes-contours';
/** Pixels a tile is read at: half its own, which is plenty for a line. */
const SIZE = 256;
/** Lines every `step` metres from this zoom, every fifth one heavier and
 *  numbered; further out than the last, none. */
const STEPS = [
  { from: 13.5, step: 20 },
  { from: 12.5, step: 50 },
  { from: 11.5, step: 100 },
  { from: 10, step: 200 },
];
/** At most this many tiles each way, round the middle of the view: a tilted
 *  one reaches the horizon. */
const MOST = 5;

export const contoursOn = () => {
  try {
    return localStorage.getItem(KEPT) === '1';
  } catch {
    return false;
  }
};

const tileX = (lng: number, n: number) => ((lng + 180) / 360) * n;
const tileY = (lat: number, n: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
const lngOf = (x: number, n: number) => (x / n) * 360 - 180;
const latOf = (y: number, n: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;

/** Contour lines on `map`, from the elevation file at `url`; `light`: the
 *  base map is the light one. */
export function contours(map: MlMap, url: string, light: () => boolean) {
  let on = contoursOn(), asked = 0, drawn = '', file: PMTiles | null = null, waiting = 0, wasDay = light();
  const tiles = new Map<string, Promise<Float32Array | null>>();

  const heights = (z: number, x: number, y: number) => {
    const key = `${z}/${x}/${y}`;
    let got = tiles.get(key);
    if (!got) {
      if (tiles.size > 120) tiles.clear();
      tiles.set(key, (got = (async () => {
        const t = await (file ??= new PMTiles(url)).getZxy(z, x, y);
        if (!t) return null;
        const bitmap = await createImageBitmap(new Blob([t.data]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const canvas = new OffscreenCanvas(SIZE, SIZE);
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        // Smoothed, the encoded bytes would blend into wrong heights.
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bitmap, 0, 0, SIZE, SIZE);
        const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
        const out = new Float32Array(SIZE * SIZE);
        for (let i = 0; i < out.length; i++) out[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
        return out;
      })().catch(() => {
        tiles.delete(key);
        return null;
      })));
    }
    return got;
  };

  const layers = () => {
    if (!map.getSource('contours')) {
      map.addSource('contours', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: TERRAIN_ATTRIBUTION });
      drawn = '';
    }
    // Under the names and roads' labels, over every data layer.
    const names = () => map.getLayersOrder().find((id) => map.getLayer(id)!.type === 'symbol' && id !== 'contour-labels');
    if (!map.getLayer('contour-lines')) {
      map.addLayer({ id: 'contour-lines', type: 'line', source: 'contours', paint: { 'line-width': ['case', ['get', 'major'], 1.2, 0.6] } }, names());
      map.addLayer({
        id: 'contour-labels', type: 'symbol', source: 'contours', filter: ['get', 'major'],
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 10, 'symbol-spacing': 320 },
        paint: { 'text-halo-width': 1.2 },
      }, names());
    }
    const day = (wasDay = light());
    map.setPaintProperty('contour-lines', 'line-color', day ? 'rgba(92, 72, 44, 0.55)' : 'rgba(255, 244, 222, 0.42)');
    map.setPaintProperty('contour-labels', 'text-color', day ? '#4d3c22' : '#f4ead4');
    map.setPaintProperty('contour-labels', 'text-halo-color', day ? 'rgba(255, 255, 255, 0.9)' : 'rgba(8, 14, 12, 0.9)');
  };

  const draw = async () => {
    const ask = ++asked;
    // Not before the base map is there.
    if (!on || !map.getLayer('water')) return;
    layers();
    const zoom = map.getZoom();
    const step = STEPS.find((s) => zoom >= s.from)?.step;
    const source = map.getSource('contours') as GeoJSONSource;
    if (!step) return void ((drawn = ''), source.setData({ type: 'FeatureCollection', features: [] }));
    // A failed read isn't kept: the reader is made again the next time.
    const header = await (file ??= new PMTiles(url)).getHeader().catch(() => ((file = null), null));
    if (!header || ask !== asked) return;
    const z = Math.min(Math.floor(zoom), header.maxZoom);
    const n = 2 ** z, b = map.getBounds(), c = map.getCenter();
    const range = (lo: number, hi: number, mid: number): [number, number] => [
      Math.max(Math.floor(lo), Math.floor(mid) - Math.floor(MOST / 2)),
      Math.min(Math.floor(hi), Math.floor(mid) + Math.floor(MOST / 2)),
    ];
    const [x0, x1] = range(tileX(b.getWest(), n), tileX(b.getEast(), n), tileX(c.lng, n));
    const [y0, y1] = range(tileY(b.getNorth(), n), tileY(b.getSouth(), n), tileY(c.lat, n));
    const key = `${z}/${x0}-${x1}/${y0}-${y1}/${step}`;
    if (key === drawn) return;
    const cols = x1 - x0 + 1, rows = y1 - y0 + 1, w = cols * SIZE, h = rows * SIZE;
    const grid = new Float32Array(w * h).fill(NaN);
    let whole = true;
    await Promise.all(
      Array.from({ length: cols * rows }, async (_, i) => {
        const tx = i % cols, ty = Math.floor(i / cols);
        const got = await heights(z, x0 + tx, y0 + ty);
        if (!got) whole = false;
        if (got) for (let row = 0; row < SIZE; row++) grid.set(got.subarray(row * SIZE, (row + 1) * SIZE), (ty * SIZE + row) * w + tx * SIZE);
      }),
    );
    if (ask !== asked || !on) return;
    // With a tile missing, drawn again at the next move.
    drawn = whole ? key : '';
    source.setData({
      type: 'FeatureCollection',
      features: contourLines(grid, w, h, step).map(({ height, points }) => ({
        type: 'Feature',
        properties: { major: height % (step * 5) === 0, label: `${height} m` },
        // A pixel's height is at its middle.
        geometry: { type: 'LineString', coordinates: points.map(([px, py]) => [lngOf(x0 + (px + 0.5) / SIZE, n), latOf(y0 + (py + 0.5) / SIZE, n)]) },
      })),
    });
  };

  // Not for every frame of a turning view.
  map.on('moveend', () => void (waiting ||= window.setTimeout(() => ((waiting = 0), void draw()), 200)));
  // A new base map takes the lines with it, or changes what they're drawn on.
  map.on('idle', () => {
    if (!on) return;
    if (!map.getLayer('contour-lines')) void draw();
    else if (wasDay !== light()) layers();
  });

  return {
    get on() {
      return on;
    },
    set(next: boolean) {
      on = next;
      try {
        localStorage.setItem(KEPT, next ? '1' : '0');
      } catch {}
      if (next) return void draw();
      for (const id of ['contour-labels', 'contour-lines']) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource('contours')) map.removeSource('contours');
      drawn = '';
    },
  };
}
