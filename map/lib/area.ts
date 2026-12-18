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
 *  up, leaving the area drawn before, if there was one. Once drawn, each
 *  corner can be dragged. Redraw starts again, Clear takes it away.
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
  /** Boundaries to pick from, ready drawn: the biosphere region, the Squamish
   *  Estuary, the District of Squamish. */
  boundaries: { id: string; name: string; folder?: string; shape: Shape }[];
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
  let drawing = false, done = false, open = false;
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
  /** Once drawn: a handle on each corner, dragged to move it. */
  function placeHandles() {
    handles.forEach((h) => h.remove());
    handles = done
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
  function start() {
    o.opening();
    before = done ? pts.slice() : before;
    if (fixed) (fixedBefore = fixed), (fixed = null);
    pts = [];
    done = false;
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
    stop();
    before = null;
    fixedBefore = null;
    fixed = null;
    pts = [];
    done = false;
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
  function render() {
    const s = shape();
    let html = '<p class="pop-title">Area report <span class="area-beta" title="Still being tested: check the numbers before relying on them">Beta</span></p>';
    if (drawing) {
      html +=
        `<p class="area-note">${pts.length ? `${pts.length} corner${pts.length === 1 ? '' : 's'}. ` : ''}Click the map for each corner; click the first again, or Finish, to close it. Backspace takes one back.</p>` +
        `<div class="area-row"><button type="button" data-area="finish"${pts.length < 3 ? ' disabled' : ''}>Finish</button><button type="button" data-area="cancel">Cancel</button></div>`;
    } else if (s) {
      const ha = hectares(s);
      if (fixed) html += `<p class="area-name">${esc(fixed.name)}</p>`;
      const all = pointsIn([s], o.grid), inside = pointsIn([s, o.study], o.grid);
      // Too small to hold many sample points: the study area's share of it
      // from its corners alone (all in, or not).
      const share = all >= 20 ? inside / all : pointsIn([o.study], { ...o.grid, ...middleOf(s) }) ? 1 : 0;
      html +=
        `<p class="area-size"><b>${size(ha)}</b><span>${pct((ha * share) / studyHa)} of the study area</span></p>` +
        // Most often the sea: the study area stops at the shore.
        (share > 0 && share < 0.995 ? `<p class="area-note">${pct(share)} of it is in the study area, which stops at the shoreline; the report counts only that part.</p>` : '') +
        (share === 0 ? '<p class="area-note">It lies outside the study area, so there is nothing to report on.</p>' : '') +
        (overlapping(s) ? '<p class="area-note">Some of its parts lie over each other: the ground they share is counted once.</p>' : '') +
        (fixed ? '' : '<p class="area-note">Drag a corner to move it.</p>') +
        `<button type="button" class="area-go" data-area="report"${share === 0 ? ' disabled' : ''}>Make the report<small>Read it here, and save it as a PDF</small></button>` +
        `<div class="area-row"><button type="button" data-area="start">${fixed ? 'Draw' : 'Redraw'}</button><button type="button" data-area="upload">Upload</button><button type="button" data-area="clear">Clear</button></div>`;
    } else {
      html +=
        '<p class="area-note">Draw an area on the map -- a site, a watershed, anywhere in the study area -- or upload one, for a report on what EcoScapes knows about it. It stays in your browser.</p>' +
        '<button type="button" class="area-go" data-area="start">Draw an area</button>' +
        '<button type="button" class="area-up" data-area="upload">Upload a shape<small>GeoJSON, KML or KMZ, or a zipped shapefile</small></button>' +
        (o.boundaries.length ? `<p class="area-or">Or a boundary</p>${o.boundaries.map((b, k) => (b.folder && b.folder !== o.boundaries[k - 1]?.folder ? `<p class="area-folder">${esc(b.folder)}</p>` : '') + `<button type="button" class="area-pick" data-area="pick" data-id="${esc(b.id)}">${esc(b.name)}</button>`).join('')}` : '');
    }
    menu.innerHTML = html;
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
    const what = b.dataset.area;
    if (what === 'start') start();
    else if (what === 'finish') finish();
    else if (what === 'clear') clear();
    else if (what === 'cancel') cancel();
    else if (what === 'report') open && o.report(param(), fixed?.name ?? '');
    else if (what === 'upload') file.click();
    else if (what === 'pick') {
      const pick = o.boundaries.find((x) => x.id === b.dataset.id);
      if (pick) put(pick.shape, pick.name);
    }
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
      put(s, name);
    } catch (e) {
      o.say(String((e as Error).message ?? e));
    }
  });
  /** An area uploaded or picked, in place of any drawn: on the map, framed. */
  function put(s: Shape, name: string, frame = true) {
    stop();
    pts = [];
    done = false;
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
  function show(on: boolean) {
    open = on;
    menu.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    if (on) {
      o.opening();
      render();
    } else if (drawing) cancel();
  }
  btn.addEventListener('click', () => show(!open));
  // Escape: drawing given up, or else the panel put away.
  addEventListener('keydown', (e: KeyboardEvent) => e.key === 'Escape' && (drawing ? cancel() : open && show(false)));

  // ---- The address -----------------------------------------------------------
  /** From a link: the area it carries, drawn and shown; one with a name, or
   *  of more than one ring, as uploaded. */
  function load(param: string | null, name: string | null = null) {
    const s = param ? decodeShape(param) : [];
    if (!s.length) return;
    if (name || s.length > 1 || s[0].length > 1) {
      put(s, name || 'The area uploaded', false);
      if (map.loaded()) show(true);
      else map.once('load', () => show(true));
      return;
    }
    pts = s[0][0].slice(0, -1) as LngLat[];
    done = true;
    const go = () => (addLayers(), redraw(), placeHandles(), show(true));
    if (map.loaded()) go();
    else map.once('load', go);
  }
  if (map.loaded()) addLayers();
  else map.once('load', addLayers);

  return {
    /** For the address: the area's corners, encoded; '' with none. */
    param,
    /** The area's name, for the address: '' for one drawn. */
    name: () => fixed?.name ?? '',
    load,
    /** A boundary picked by its id, as if from the menu: false if there's none. */
    pick: (id: string) => {
      const b = o.boundaries.find((x) => x.id === id);
      if (b) put(b.shape, b.name);
      return !!b;
    },
    shape,
    /** Put away, as the map's other menus are when one opens. */
    close: () => open && show(false),
  };
}
