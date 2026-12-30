// In short: Drawing an area on the map -- a site, a watershed, anywhere -- for
// a report on what EcoScapes knows about it; or uploading one from a file,
// or picking a boundary EcoScapes has (the whole study area, the biosphere
// region, the Squamish Estuary, the District of Squamish). Its corners placed one click at a
// time, dragged to adjust, its size and how much of it is in the study area
// shown beside its button, and the shape kept in the map's address.
/** The area tool, under its button in the map's column.
 *
 *  Click the button, then the map: each click a corner, a line following the
 *  pointer to the next. Clicking the first corner again (or Finish, or Enter)
 *  closes it; Backspace takes back the last corner; Escape (or Cancel) gives
 *  up, leaving the area drawn before, if there was one. Once drawn, only its
 *  outline shows; the Summary's Edit button brings the corners back to drag. Redraw starts again, Clear takes it away.
 *
 *  Its size is worked out from its corners, so it is exact however small;
 *  how much of it lies in the study area, from the share of the layers'
 *  sample points inside it that are inside the study area too (the reports
 *  count only that part). Nothing about it leaves the browser: it is kept in
 *  the address (`area=`, its corners as an encoded polyline; `name=` for one
 *  uploaded or picked), so a link opens it again.
 *
 *  An area uploaded (lib/area-file.ts) or picked can have many parts and
 *  holes, so it isn't edited corner by corner: it's drawn on the map and
 *  counted as it is, until it's drawn over, replaced or cleared. */
import * as maplibregl from 'maplibre-gl';
import type { Feature } from 'geojson';
import { hectares, overlapping, pointsIn, type Grid, type Shape } from '../../shared/lib/area-count';
import { readAreaFile } from './area-file';
import { pixel } from '../../shared/lib/mercator';
import { outlineOf, type Outlined } from './outlines';

type LngLat = [number, number];
export type AreaOpts = {
  /** The study area, which the reports count inside. */
  study: Shape;
  /** The layers' shared sample grid. */
  grid: Grid;
  /** A line in the map's toast. */
  say: (text: string) => void;
  /** The area changed: the address wants writing. */
  changed: () => void;
  /** The panel opening: the map's other menus, and the inspector, put away. */
  opening: () => void;
  /** The report on an area: opened beside the map, with the area's corners
   *  (encoded, as for the address) and its name, if it has one. */
  report: (area: string, name: string) => void;
  /** An area just drawn or uploaded: the dialog comes back, for Generate report (or the Summary, if it was drawn for that). */
  ready: () => void;
  /** Boundaries to pick from, ready drawn: the biosphere region, the Squamish
   *  Estuary, the District of Squamish. */
  boundaries: (Outlined & { name: string; folder?: string })[];
  /** The button pressed: opens the Reports dialog. */
  empty: () => void;
};

const SRC = 'area';
/** How near the first corner, in pixels, a click closes the shape. */
const CLOSE = 12;

/** Corners as a polyline string (Google's encoding, 5 places): short enough
 *  for an address. */
export function encode(pts: LngLat[]) {
  let out = '', plat = 0, plng = 0;
  const one = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) (out += String.fromCharCode((0x20 | (n & 0x1f)) + 63)), (n >>= 5);
    out += String.fromCharCode(n + 63);
  };
  for (const [lng, lat] of pts) {
    const a = Math.round(lat * 1e5), o = Math.round(lng * 1e5);
    one(a - plat), one(o - plng);
    (plat = a), (plng = o);
  }
  return out;
}
export function decode(s: string): LngLat[] {
  const pts: LngLat[] = [];
  let i = 0, lat = 0, lng = 0;
  const one = () => {
    let shift = 0, n = 0, b: number;
    do {
      if (i >= s.length) return NaN;
      b = s.charCodeAt(i++) - 63;
      n |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return n & 1 ? ~(n >> 1) : n >> 1;
  };
  while (i < s.length) {
    const a = one(), o = one();
    if (!Number.isFinite(a) || !Number.isFinite(o)) break;
    (lat += a), (lng += o);
    pts.push([lng / 1e5, lat / 1e5]);
  }
  return pts;
}

/** A shape of any number of parts and holes for the address: each ring
 *  encoded (not closed), a part's rings joined by commas, the parts by
 *  semicolons -- neither is a character the encoding uses. One ring alone
 *  is just its encoding, as a drawn area always was. */
export const encodeShape = (s: Shape) => s.map((p) => p.map((r) => encode(r.slice(0, -1) as LngLat[])).join(',')).join(';');
/** And back, each ring closed. */
export function decodeShape(str: string): Shape {
  return str
    .split(';')
    .map((p) =>
      p
        .split(',')
        .map(decode)
        .filter((r) => r.length >= 3)
        .map((r) => [...r, r[0]]),
    )
    .filter((p) => p.length);
}

export const size = (ha: number) => (ha >= 100 ? `${Math.round(ha / 100).toLocaleString('en-CA')} km²` : `${ha < 10 ? ha.toFixed(1) : Math.round(ha).toLocaleString('en-CA')} ha`);
const pct = (x: number) => (x >= 0.995 ? '100%' : x <= 0 ? '0%' : x < 0.001 ? '<0.1%' : x < 0.1 ? `${(x * 100).toFixed(1)}%` : `${Math.round(x * 100)}%`);

export function areaTool(map: maplibregl.Map, btn: HTMLElement, menu: HTMLElement, o: AreaOpts) {
  /** The corners, in order; closed once `done`. */
  let pts: LngLat[] = [];
  /** An area uploaded or picked, in place of corners drawn. */
  let fixed: { shape: Shape; name: string } | null = null;
  let drawing = false, done = false;
  /** Its corners shown, to drag (the Summary's Edit). */
  let editing = false;
  /** What the reader called an area drawn, or uploaded (over its file's own name). */
  let given = '';
  let pointer: LngLat | null = null;
  let handles: maplibregl.Marker[] = [];
  let sizing = 0;
  const studyHa = hectares(o.study);

  const shape = (): Shape | null => fixed?.shape ?? (done && pts.length >= 3 ? [[[...pts, pts[0]]]] : null);

  // ---- On the map --------------------------------------------------------
  const ready = () => !!map.getSource(SRC);
  function addLayers() {
    if (ready()) return;
    map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'area-fill', type: 'fill', source: SRC, filter: ['==', ['get', 'part'], 'shape'], paint: { 'fill-color': '#7fd1a6', 'fill-opacity': 0.12 } });
    map.addLayer({ id: 'area-edge', type: 'line', source: SRC, filter: ['in', ['get', 'part'], ['literal', ['shape', 'path']]], paint: { 'line-color': '#7fd1a6', 'line-width': 2.5 }, layout: { 'line-join': 'round', 'line-cap': 'round' } });
    map.addLayer({ id: 'area-next', type: 'line', source: SRC, filter: ['==', ['get', 'part'], 'next'], paint: { 'line-color': '#7fd1a6', 'line-width': 1.5, 'line-dasharray': [2, 2] } });
    map.addLayer({
      id: 'area-corner', type: 'circle', source: SRC, filter: ['==', ['get', 'part'], 'corner'],
      paint: { 'circle-radius': ['case', ['get', 'first'], 7, 4.5], 'circle-color': '#0d1210', 'circle-stroke-color': '#7fd1a6', 'circle-stroke-width': 2 },
    });
  }
  function redraw() {
    if (!ready()) return;
    const f: Feature[] = [];
    if (fixed) f.push({ type: 'Feature', properties: { part: 'shape' }, geometry: { type: 'MultiPolygon', coordinates: fixed.shape } });
    else if (done && pts.length >= 3) f.push({ type: 'Feature', properties: { part: 'shape' }, geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] } });
    else if (pts.length) {
      if (pts.length > 1) f.push({ type: 'Feature', properties: { part: 'path' }, geometry: { type: 'LineString', coordinates: pts } });
      if (pointer) f.push({ type: 'Feature', properties: { part: 'next' }, geometry: { type: 'LineString', coordinates: [pts.at(-1)!, pointer] } });
      pts.forEach((p, k) => f.push({ type: 'Feature', properties: { part: 'corner', first: k === 0 && pts.length >= 3 }, geometry: { type: 'Point', coordinates: p } }));
    }
    (map.getSource(SRC) as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: f });
  }
  /** While it's edited: a handle on each corner, dragged to move it. */
  function placeHandles() {
    handles.forEach((h) => h.remove());
    handles = done && editing
      ? pts.map((p, k) => {
          const el = document.createElement('div');
          el.className = 'area-handle';
          el.setAttribute('aria-label', `Corner ${k + 1}: drag to move it`);
          const h = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(p).addTo(map);
          // Its size kept up as it goes, not only once let go: let go over
          // the panel, the map never hears it.
          h.on('drag', () => {
            const { lng, lat } = h.getLngLat();
            pts[k] = [lng, lat];
            redrawSoon();
            cancelAnimationFrame(sizing);
            sizing = requestAnimationFrame(render);
            o.changed();
          });
          return h;
        })
      : [];
  }

  // ---- Drawing -----------------------------------------------------------
  /** The area there before a redraw, back if the redraw is given up. */
  let before: LngLat[] | null = null;
  let fixedBefore: { shape: Shape; name: string } | null = null;
  /** Counts what's been started, so a boundary still being fetched gives way to it. */
  let turn = 0;
  function start() {
    turn++;
    o.opening();
    before = done ? pts.slice() : before;
    if (fixed) (fixedBefore = fixed), (fixed = null);
    pts = [];
    done = false;
    editing = false;
    drawing = true;
    pointer = null;
    placeHandles();
    map.doubleClickZoom.disable();
    map.getCanvas().style.cursor = 'crosshair';
    redraw();
    render();
    o.changed();
  }
  function finish() {
    if (pts.length < 3) return o.say('An area needs at least three corners.');
    before = null;
    fixedBefore = null;
    drawing = false;
    done = true;
    pointer = null;
    map.doubleClickZoom.enable();
    map.getCanvas().style.cursor = '';
    redraw();
    placeHandles();
    render();
    o.changed();
    o.ready();
  }
  /** Drawing given up: the area there before, if any. */
  function cancel() {
    const back = before, backFixed = fixedBefore;
    clear();
    if (backFixed) put(backFixed.shape, backFixed.name, false);
    else if (back) {
      pts = back;
      done = true;
      redraw();
      placeHandles();
      render();
      o.changed();
    }
  }
  function stop() {
    drawing = false;
    pointer = null;
    map.doubleClickZoom.enable();
    map.getCanvas().style.cursor = '';
  }
  function clear() {
    turn++;
    stop();
    before = null;
    fixedBefore = null;
    fixed = null;
    pts = [];
    done = false;
    editing = false;
    given = '';
    placeHandles();
    redraw();
    render();
    o.changed();
  }
  map.on('click', (e) => {
    if (!drawing) return;
    // On the first corner again: closed.
    if (pts.length >= 3) {
      const a = map.project(pts[0]);
      if (Math.hypot(a.x - e.point.x, a.y - e.point.y) <= CLOSE) return finish();
    }
    pts.push([e.lngLat.lng, e.lngLat.lat]);
    redraw();
    render();
  });
  /** Drawn again once a frame at most: a mouse sends moves faster than the
   *  screen shows them, and each draw re-tiles the lines. */
  let redrawing = 0;
  const redrawSoon = () => (redrawing ||= requestAnimationFrame(() => ((redrawing = 0), redraw())));
  map.on('mousemove', (e) => {
    if (!drawing || !pts.length) return;
    pointer = [e.lngLat.lng, e.lngLat.lat];
    redrawSoon();
  });
  addEventListener('keydown', (e: KeyboardEvent) => {
    if (!drawing || (e.target as Element)?.closest?.('input, textarea')) return;
    if (e.key === 'Enter') (e.preventDefault(), finish());
    else if (e.key === 'Backspace') {
      e.preventDefault();
      pts.pop();
      redraw();
      render();
    }
  });

  // ---- The panel -----------------------------------------------------------
  /** The share of a shape that lies in the study area (0 to 1). */
  function shareOf(s: Shape) {
    const all = pointsIn([s], o.grid), inside = pointsIn([s, o.study], o.grid);
    // Too small to hold many sample points: the study area's share of it
    // from its corners alone (all in, or not).
    return all >= 20 ? inside / all : pointsIn([o.study], { ...o.grid, ...middleOf(s) }) ? 1 : 0;
  }
  /** The report on the area now there is one; or why there isn't. */
  function reportNow() {
    const s = shape();
    if (!s) return;
    if (shareOf(s) === 0) return o.say('That area lies outside the study area, so there is nothing to report on.');
    o.report(param(), fixed?.name || given);
  }
  /** While drawing: a small hint with Finish and Cancel. Otherwise nothing: the dialog does the rest. */
  function render() {
    menu.hidden = !drawing;
    btn.setAttribute('aria-expanded', String(drawing));
    if (!drawing) return void (menu.innerHTML = '');
    menu.innerHTML =
      `<p class="area-note">${pts.length ? `${pts.length} corner${pts.length === 1 ? '' : 's'}. ` : ''}Click the map for each corner; click the first again, or Finish, to close it. Backspace takes one back.</p>` +
      `<div class="area-row"><button type="button" data-area="finish"${pts.length < 3 ? ' disabled' : ''}>Finish</button><button type="button" data-area="cancel">Cancel</button></div>`;
  }
  /** A grid of one point at a shape's middle, for a shape too small for the
   *  sample to say whether it's in the study area. */
  function middleOf(s: Shape): Partial<Grid> {
    const ring = s[0][0];
    const lng = ring.reduce((a, p) => a + p[0], 0) / ring.length, lat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    const [x, y] = pixel(lng, lat, 2 ** o.grid.z * 256);
    return { x0: Math.floor(x - 0.5), y0: Math.floor(y - 0.5), w: 1, h: 1 };
  }
  menu.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-area]');
    if (!b || b.disabled) return;
    if (b.dataset.area === 'finish') finish();
    else if (b.dataset.area === 'cancel') cancel();
  });

  // ---- Uploaded or picked ------------------------------------------------------
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.geojson,.json,.kml,.kmz,.zip';
  file.hidden = true;
  menu.after(file);
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      const { shape: s, name } = await readAreaFile(f);
      put(s, given || name);
      o.ready();
    } catch (e) {
      o.say(String((e as Error).message ?? e));
    }
  });
  /** An area uploaded or picked, in place of any drawn: on the map, framed. */
  function put(s: Shape, name: string, frame = true) {
    turn++;
    stop();
    pts = [];
    done = false;
    editing = false;
    fixed = { shape: s, name };
    placeHandles();
    const run = () => {
      addLayers();
      redraw();
      if (frame) {
        const all = s.flatMap((p) => p[0]);
        const b = new maplibregl.LngLatBounds(all[0], all[0]);
        for (const q of all) b.extend(q);
        map.fitBounds(b, { padding: 60, duration: 700 });
      }
    };
    // Not map.loaded(): that is false whenever tiles are loading, long after
    // the one 'load' there will ever be. Ours on, it can be drawn now.
    if (ready() || map.isStyleLoaded()) run();
    else map.once('load', run);
    render();
    o.changed();
  }
  const param = () => (fixed ? encodeShape(fixed.shape) : done && pts.length >= 3 ? encode(pts) : '');
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&${({ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' } as Record<string, string>)[c]};`);
  /** The button: drawing is given up; otherwise the dialog opens (o.empty). */
  btn.addEventListener('click', () => (drawing ? cancel() : o.empty()));
  // Escape: drawing given up.
  addEventListener('keydown', (e: KeyboardEvent) => e.key === 'Escape' && drawing && cancel());

  // ---- The address -----------------------------------------------------------
  /** From a link: the area it carries, drawn and shown; one with a name, or
   *  of more than one ring, as uploaded. */
  function load(param: string | null, name: string | null = null) {
    const s = param ? decodeShape(param) : [];
    if (!s.length) return;
    // A name on one plain ring that is no boundary's: an area drawn and named.
    const drawnNamed = !!name && s.length === 1 && s[0].length === 1 && !o.boundaries.some((b) => b.name === name);
    if (!drawnNamed && (name || s.length > 1 || s[0].length > 1)) {
      put(s, name || 'The area uploaded', false);
      return;
    }
    given = drawnNamed ? name! : '';
    pts = s[0][0].slice(0, -1) as LngLat[];
    done = true;
    const go = () => (addLayers(), redraw(), placeHandles());
    if (map.loaded()) go();
    else map.once('load', go);
  }
  if (map.loaded()) addLayers();
  else map.once('load', addLayers);

  return {
    /** For the address: the area's corners, encoded; '' with none. */
    param,
    /** The area's name, for the address: '' for one drawn. */
    name: () => fixed?.name || given,
    /** What to call an area drawn or uploaded (a report's heading); '' for no name. */
    setName: (n: string) => ((given = n), o.changed()),
    load,
    /** A boundary picked by its id, as if from the menu, once its outline has
     *  come: false if there's none, or something else was started meanwhile. */
    pick: async (id: string) => {
      const b = o.boundaries.find((x) => x.id === id);
      if (!b) return false;
      const mine = ++turn;
      const s = await outlineOf(b).catch(() => null);
      if (mine !== turn) return false;
      if (s) put(s, b.name);
      else o.say(`Couldn't load ${b.name}. Check your connection and try again.`);
      return !!s;
    },
    /** The area taken off the map. */
    clear,
    /** Start drawing. */
    draw: start,
    /** Its corners shown to drag, or put away. */
    edit: (on: boolean) => ((editing = on && done), placeHandles()),
    /** Whether they are; null where there are none to drag (none drawn, or one uploaded or picked). */
    editing: () => (done && !fixed ? editing : null),
    /** Whether one is being drawn. */
    drawing: () => drawing,
    /** The report on the area now there is (the dialog's Generate report). */
    reportNow,
    /** Ask for a file (from a click). */
    upload: () => file.click(),
    shape,
    /** Put away, as the map's other menus are when one opens. */
    close: () => drawing && cancel(),
  };
}
