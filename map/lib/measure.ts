// In short: Measuring a distance on the map: click points along a route, and
// the length of the line through them is shown at its end. Finished, a line
// stays on the map with its length, in saved pictures and links too.
/** The ruler, behind its button in the map's column.
 *
 *  On, each click on the map adds a point, a dashed line following the
 *  pointer to the next with how far it would make it. Each point can be
 *  dragged; Backspace takes back the last. A double-click, Enter, a click on
 *  the last point, or putting the ruler away finishes the line: it stays,
 *  its length written by its end, drawn into the map (so it is in a saved
 *  picture or video) and kept in the address (`measure=`, each line an
 *  encoded polyline). Escape gives up the line being drawn, or, with none,
 *  puts the ruler away. While the ruler is on, each finished line has a ×
 *  to take it off; the map's Clear takes them all.
 *
 *  Distances are along the ground's curve between the points (great circles),
 *  flat: in 3D a line over a ridge is not the longer for its climb. */
import * as maplibregl from 'maplibre-gl';
import type { Feature } from 'geojson';
import { decode, encode } from './area';

type LngLat = [number, number];
export type MeasureOpts = {
  /** A line in the map's toast; '' puts it away. */
  say: (text: string) => void;
  /** The ruler going on: the inspector, the area tool and menus put away. */
  opening: () => void;
  /** The finished lines changed: the address wants writing. */
  changed: () => void;
};

const SRC = 'measure';
const COLOUR = '#ffd166';
/** How near the last point, in pixels, a click finishes the line. */
const NEAR = 10;

/** Great-circle distance in km. */
export const km = ([lng1, lat1]: LngLat, [lng2, lat2]: LngLat) => {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
};
/** A distance to read: metres under a kilometre, then km. */
export const distance = (d: number) =>
  d < 1 ? `${Math.round(d * 1000)} m` : `${d < 100 ? d.toFixed(d < 10 ? 2 : 1) : Math.round(d).toLocaleString('en-CA')} km`;
const length = (pts: LngLat[]) => pts.reduce((sum, p, i) => (i ? sum + km(pts[i - 1], p) : 0), 0);

export function measureTool(map: maplibregl.Map, btn: HTMLElement, o: MeasureOpts) {
  let on = false;
  /** The line being drawn. */
  let pts: LngLat[] = [];
  /** The lines finished, kept on the map. */
  let kept: LngLat[][] = [];
  let pointer: LngLat | null = null;
  let handles: maplibregl.Marker[] = [];
  let removers: maplibregl.Marker[] = [];
  const tagEl = document.createElement('div');
  tagEl.className = 'measure-tag';
  const tag = new maplibregl.Marker({ element: tagEl, anchor: 'bottom-left', offset: [10, -8] });

  const ready = () => !!map.getSource(SRC);
  let waiting = false;
  /** The lines' layers on the map; if it is not ready for them yet, tried
   *  again once it has settled. */
  function addLayers() {
    if (ready()) return;
    try {
      map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    } catch {
      if (!waiting) (waiting = true), map.once('idle', () => ((waiting = false), redraw()));
      return;
    }
    add();
  }
  function add() {
    const lines = ['in', ['get', 'part'], ['literal', ['path', 'kept']]] as maplibregl.FilterSpecification;
    map.addLayer({ id: 'measure-casing', type: 'line', source: SRC, filter: lines, paint: { 'line-color': '#0d1210', 'line-width': 5, 'line-opacity': 0.6 }, layout: { 'line-join': 'round', 'line-cap': 'round' } });
    map.addLayer({ id: 'measure-path', type: 'line', source: SRC, filter: lines, paint: { 'line-color': COLOUR, 'line-width': 2.5 }, layout: { 'line-join': 'round', 'line-cap': 'round' } });
    map.addLayer({ id: 'measure-next', type: 'line', source: SRC, filter: ['==', ['get', 'part'], 'next'], paint: { 'line-color': COLOUR, 'line-width': 1.5, 'line-dasharray': [2, 2] } });
    map.addLayer({
      id: 'measure-ends', type: 'circle', source: SRC, filter: ['==', ['get', 'part'], 'end'],
      paint: { 'circle-radius': 4, 'circle-color': '#0d1210', 'circle-stroke-color': COLOUR, 'circle-stroke-width': 2 },
    });
    // Its length by a finished line's end, in the map itself, so a saved
    // picture or video has it.
    map.addLayer({
      id: 'measure-label', type: 'symbol', source: SRC, filter: ['==', ['get', 'part'], 'label'],
      layout: {
        'text-field': ['get', 'text'], 'text-font': ['Noto Sans Medium'], 'text-size': 14,
        'text-anchor': 'left', 'text-offset': [0.8, 0], 'text-allow-overlap': true, 'text-ignore-placement': true,
      },
      paint: { 'text-color': COLOUR, 'text-halo-color': '#0d1210', 'text-halo-width': 2 },
    });
  }

  function redraw() {
    addLayers();
    if (ready()) {
      const f: Feature[] = [];
      for (const line of kept) {
        f.push({ type: 'Feature', properties: { part: 'kept' }, geometry: { type: 'LineString', coordinates: line } });
        for (const p of [line[0], line.at(-1)!]) f.push({ type: 'Feature', properties: { part: 'end' }, geometry: { type: 'Point', coordinates: p } });
        f.push({ type: 'Feature', properties: { part: 'label', text: distance(length(line)) }, geometry: { type: 'Point', coordinates: line.at(-1)! } });
      }
      if (pts.length > 1) f.push({ type: 'Feature', properties: { part: 'path' }, geometry: { type: 'LineString', coordinates: pts } });
      if (pointer && pts.length) f.push({ type: 'Feature', properties: { part: 'next' }, geometry: { type: 'LineString', coordinates: [pts.at(-1)!, pointer] } });
      (map.getSource(SRC) as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: f });
    }
    // The line being drawn: its total by its last point; while the pointer
    // is out, by it, with how far the next point would make it.
    if (!pts.length) return void tag.remove();
    const total = length(pts);
    const ahead = pointer ? total + km(pts.at(-1)!, pointer) : null;
    const words =
      ahead !== null
        ? `<b>${distance(ahead)}</b>${pts.length > 1 ? `<span>${distance(total)} placed</span>` : ''}`
        : `<b>${distance(total)}</b><span>${pts.length < 2 ? 'Click the next point' : 'Double-click or Enter to finish'}</span>`;
    if (tagEl.innerHTML !== words) tagEl.innerHTML = words;
    // Moved, and only put on the map when it isn't: adding it again each
    // frame takes it off and back, its listeners and all.
    tag.setLngLat(pointer ?? pts.at(-1)!);
    if (!tagEl.isConnected) tag.addTo(map);
  }
  /** A handle on each point of the line being drawn, dragged to move it. */
  function placeHandles() {
    handles.forEach((h) => h.remove());
    handles = pts.map((p, k) => {
      const el = document.createElement('div');
      el.className = 'measure-handle';
      el.setAttribute('aria-label', `Point ${k + 1}: drag to move it`);
      const h = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(p).addTo(map);
      h.on('drag', () => {
        const { lng, lat } = h.getLngLat();
        pts[k] = [lng, lat];
        pointer = null;
        redrawSoon();
      });
      // The last point clicked again: finished.
      if (k === pts.length - 1) el.addEventListener('click', (e) => (e.stopPropagation(), finish()));
      return h;
    });
  }
  /** While the ruler is on, a × by each finished line's length. */
  function placeRemovers() {
    removers.forEach((r) => r.remove());
    removers = on
      ? kept.map((line) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'measure-x';
          b.setAttribute('aria-label', `Remove the ${distance(length(line))} line`);
          b.title = 'Remove this line';
          b.textContent = '×';
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            kept = kept.filter((x) => x !== line);
            changed();
          });
          return new maplibregl.Marker({ element: b, anchor: 'bottom', offset: [0, -10] }).setLngLat(line.at(-1)!).addTo(map);
        })
      : [];
  }
  function changed() {
    redraw();
    placeRemovers();
    o.changed();
  }

  /** The line being drawn kept, if it is a line. */
  function finish() {
    if (pts.length > 1) kept.push(pts);
    pts = [];
    pointer = null;
    placeHandles();
    changed();
  }
  /** The line being drawn given up. */
  function discard() {
    pts = [];
    pointer = null;
    placeHandles();
    redraw();
  }

  function set(next: boolean) {
    if (next === on) return;
    on = next;
    btn.setAttribute('aria-pressed', String(on));
    map.getCanvas().style.cursor = on ? 'crosshair' : '';
    if (on) {
      o.opening();
      map.doubleClickZoom.disable();
      o.say('Click the map to measure. Double-click or Enter to finish; Backspace takes a point back.');
      placeRemovers();
    } else {
      map.doubleClickZoom.enable();
      o.say('');
      finish();
    }
  }

  btn.addEventListener('click', () => set(!on));
  map.on('click', (e) => {
    if (!on) return;
    o.say('');
    // On the last point again: finished.
    if (pts.length > 1) {
      const a = map.project(pts.at(-1)!);
      if (Math.hypot(a.x - e.point.x, a.y - e.point.y) <= NEAR) return finish();
    }
    pts.push([e.lngLat.lng, e.lngLat.lat]);
    placeHandles();
    redraw();
  });
  // A double-click's two clicks have put the same point down twice: the
  // second taken back, and the line finished.
  map.on('dblclick', (e) => {
    if (!on) return;
    e.preventDefault();
    if (pts.length > 1) {
      const [a, b] = [map.project(pts.at(-1)!), map.project(pts.at(-2)!)];
      if (Math.hypot(a.x - b.x, a.y - b.y) <= NEAR) pts.pop();
    }
    finish();
  });
  /** Drawn again once a frame at most: a mouse sends moves faster than the
   *  screen shows them, and each draw re-tiles the lines. */
  let redrawing = 0;
  const redrawSoon = () => (redrawing ||= requestAnimationFrame(() => ((redrawing = 0), redraw())));
  map.on('mousemove', (e) => {
    if (!on || !pts.length) return;
    pointer = [e.lngLat.lng, e.lngLat.lat];
    redrawSoon();
  });
  // Off the map (over a panel): the line stops at its last point.
  map.getCanvasContainer().addEventListener('mouseleave', () => {
    if (!on || !pointer) return;
    pointer = null;
    redraw();
  });
  addEventListener('keydown', (e: KeyboardEvent) => {
    if (!on || (e.target as Element)?.closest?.('input, textarea, select')) return;
    if (e.key === 'Escape') pts.length ? discard() : set(false);
    else if (e.key === 'Enter') (e.preventDefault(), finish());
    else if (e.key === 'Backspace' && pts.length) {
      e.preventDefault();
      pts.pop();
      placeHandles();
      redraw();
    }
  });

  /** From a link: the lines it carries, drawn. */
  function load(param: string | null) {
    kept = (param ?? '').split(',').filter(Boolean).map(decode).filter((l) => l.length > 1);
    if (kept.length) redraw();
  }

  return {
    /** Put away, as the map's other tools are when one opens. */
    stop: () => set(false),
    active: () => on,
    /** Every line taken off, as the map's Clear does. */
    clear: () => {
      discard();
      kept = [];
      changed();
    },
    /** For the address: the finished lines, encoded; '' with none. */
    param: () => kept.map(encode).join(','),
    load,
  };
}
