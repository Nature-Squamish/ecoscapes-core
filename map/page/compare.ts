// In short: Comparing layers side by side: the swipe line, the pizza of three or more, the filter's dial and rim, and the opacity sweep.
/** The Map's page, part 11 of 19: comparing layers: the swipe, the dial, the filter.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { roleColour } from './start';
import * as maplibregl from 'maplibre-gl';
import { studyStyle } from '../../shared/lib/study-style';
import { addRelief, addSky } from '../../shared/lib/terrain';
import { snapOpacity, whenDrawn } from '../lib/lens';
import { esc, abs } from '../../shared/lib/save';
import { config } from './setup';
import { tileUrl } from './colours';
import { map } from './address';
import { cutOn, lowestOf, setCutOn, shownOpacity, state, styled } from './layers';
import { base, lightChanged, setLightChanged } from './light';
import { legendBody, setOpacity, years } from './legend';
import { say } from './here';
import { hereAgain } from './under-you';
import { addStream, setStrength } from '../../shared/lib/streams';

// ---- Compare ---------------------------------------------------------------
// Plain version: Two maps on at once, and the bar along the bottom that sets
// one against the other (filter, swipe, or opacity).
// Two maps on, however they got there -- the search, the network, the web:
// the lower is the focus, the one on top the connection. The bar along the
// foot sets one against the other: a filter, a circle dragged about that
// shows the focus under the connection; a swipe, the focus left of a line
// and the connection right of it; or the connection's opacity. The first
// two draw the focus alone in a second map cut to the shape, following the
// first's every move (as the lens did), tilt and 3D ground included.
//
// Three or more on (stacked up from the search): the first put on is home,
// the rest after it in the order they were put on. The map shows home, and
// the filter's circle the second -- its rim turned for the third and on.
// The swipe cuts the screen into a slice for each, spokes from a hub that
// is dragged about as the middle of a cut pizza would be. Opacity goes: it
// has no sense for more than two.
const cmpRoot = document.getElementById('cmp')!;
const cmpBar = document.getElementById('cmp-bar')!;
const cmpMapEl = cmpRoot.querySelector<HTMLElement>('.cmp-map')!;
const cmpHub = cmpRoot.querySelector<SVGCircleElement>('.cmp-hub')!;
const cmpSlices = cmpRoot.querySelector<HTMLElement>('.cmp-slices')!;
const cmpNames = cmpBar.querySelector<HTMLElement>('.cmp-names')!;
const cmpOpacityBtn = cmpBar.querySelector<HTMLElement>('[data-mode="opacity"]')!;
const cmpCircle = cmpRoot.querySelector<HTMLElement>('.cmp-circle')!;
const cmpSize = cmpRoot.querySelector<HTMLElement>('.cmp-size')!;
const cmpKnob = cmpRoot.querySelector<HTMLElement>('.cmp-knob')!;
const cmpPathEl = cmpRoot.querySelector<SVGPathElement>('.cmp-path')!;
const cmpHit = cmpRoot.querySelector<SVGPathElement>('.cmp-hit')!;
const cmpNodes = cmpRoot.querySelector<SVGGElement>('.cmp-nodes')!;
const cmpBend = cmpBar.querySelector<HTMLElement>('.cmp-bend')!;
const cmpHint = cmpBar.querySelector<HTMLElement>('.cmp-hint')!;
const cmpOpacity = cmpBar.querySelector<HTMLInputElement>('.cmp-opacity')!;
let cmpMode: 'filter' | 'swipe' | 'opacity' = 'opacity';
/** [focus, connection], or null when not exactly two are on. */
let cmpPair: [string, string] | null = null;
/** Three or more on: home first, then the rest in the order put on. */
export let cmpMulti: string[] | null = null;
/** The maps on, in the order they were put on (for cmpMulti). */
let cmpOrder: string[] = [];
/** Which of the others the filter's circle shows, three or more on. */
let ringIdx = 0;
/** The most slices the swipe cuts: each is a map of its own drawing. */
export const SLICES = 6;
/** The extra maps: the second, and with the pizza one per slice past the
 *  first. Each follows the page's map, and holds one layer. */
type Pane = { el: HTMLElement; map: maplibregl.Map | null; styled: boolean; road?: string; shown?: string; want?: string };
export const panes: Pane[] = [{ el: cmpMapEl, map: null, styled: false }];
// The circle's middle and size in px.
let cmpX = 0;
let cmpY = 0;
let cmpR = 0;
// The swipe's line: through a point, at an angle (0 upright, the focus to
// its left), in px. Bent, it runs from one far end to the other through
// the visitor's own points instead, the side kept from the angle it had.
type Pt = { x: number; y: number };
let swC: Pt | null = null;
let swA = 0;
let swNodes: Pt[] | null = null;
let swEnds: [Pt, Pt] = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
/** Far enough past any screen's edge to be the line's ends. */
const FAR = 8000;
const nameOf = (id: string) => config.layers.find((l) => l.id === id)!.name;

export function cmpUpdate() {
  const on = config.layers.filter((l) => state.get(l.id)!.on).map((l) => l.id);
  // Put on since last time: to the end, in the list's order when several
  // came at once; taken off: out.
  cmpOrder = [...cmpOrder.filter((id) => on.includes(id)), ...on.filter((id) => !cmpOrder.includes(id))];
  cmpPair = null;
  const wasMulti = cmpMulti?.join();
  cmpMulti = on.length >= 3 ? [...cmpOrder] : null;
  // The callout over your dot names each compared map, in this order: told
  // again when the line-up changes (it may have read before this did).
  if (cmpMulti?.join() !== wasMulti) hereAgain();
  if (on.length === 2) {
    // Which is on top is the map's own order (the network moves the one it
    // lays over to the top), else the list's, lowest first.
    // Where each is drawn: going through time, its year's copy (lowestOf).
    const order = styled ? map.getLayersOrder() : [];
    const [a, b] = on;
    const at = (id: string) => (styled ? order.indexOf(lowestOf(id)) : -1);
    cmpPair = at(a) > at(b) && at(b) >= 0 ? [b, a] : [a, b];
  }
  cmpBar.hidden = !cmpPair && !cmpMulti;
  const dot = (id: string) => `<i style="background:${roleColour.get(id) ?? 'var(--ink-dim)'}"></i>`;
  if (cmpPair) {
    const [f, c] = cmpPair;
    cmpNames.innerHTML = `${dot(f)}<span>${esc(nameOf(f))}</span><span class="cmp-and">under</span>${dot(c)}<span>${esc(nameOf(c))}</span>`;
    if (document.activeElement !== cmpOpacity) cmpOpacity.value = String(state.get(c)!.opacity);
    cmpRoot.querySelector('.cmp-tag-l')!.textContent = nameOf(f);
    cmpRoot.querySelector('.cmp-tag-r')!.textContent = nameOf(c);
  }
  if (cmpMulti) {
    const [home, ...rest] = cmpMulti;
    cmpNames.innerHTML =
      `<span class="cmp-and">Home</span>${dot(home)}<span>${esc(nameOf(home))}</span>` +
      `<span class="cmp-and">then</span>${rest.map((id) => `${dot(id)}<span>${esc(nameOf(id))}</span>`).join('<span class="cmp-and">·</span>')}`;
    ringIdx %= cmpMulti.length - 1;
  }
  cmpRender();
}

let paneDropTimer: ReturnType<typeof setTimeout> | undefined;
/** How many extra maps compare uses as it is now (set by cmpRender). */
let wantCount = 0;
function cmpRender() {
  cmpBar.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === cmpMode)));
  // Three or more: no slider, and the first choice is None (every map showing as it is); the rest cut through.
  cmpOpacity.hidden = cmpMode !== 'opacity' || !!cmpMulti;
  cmpOpacityBtn.textContent = cmpMulti ? 'None' : 'Opacity';
  // Three or more, the swipe is a pizza, and called one.
  cmpBar.querySelector('[data-mode="swipe"]')!.textContent = cmpMulti ? 'Pizza' : 'Swipe';
  cmpRoot.classList.toggle('cmp-multi', !!cmpMulti);
  cmpBend.hidden = cmpMode !== 'swipe' || !!cmpMulti;
  // A few words on how, or the slider: the bar the same height in each.
  cmpHint.hidden = cmpMode === 'opacity';
  cmpBend.setAttribute('aria-pressed', String(!!swNodes));
  cmpBend.setAttribute('aria-label', swNodes ? 'Straighten the line again' : 'Bend the line');
  cmpBend.title = swNodes ? 'Reset: straighten the line again' : 'Bend the line: points to drag it by';
  cmpRoot.classList.toggle('cmp-bent', !!swNodes);
  cmpHint.textContent = cmpMulti
    ? cmpMode === 'swipe'
      ? 'Drag the middle to size the slices'
      : 'Turn the rim for the next map'
    : cmpMode === 'filter'
      ? 'Drag the circle to move it · its handle to resize'
      : swNodes
      ? 'Drag a point · tap the line to add one · double-click to remove'
      : 'Drag to slide · turn it from either end';
  const cut = (!!cmpPair || !!cmpMulti) && cmpMode !== 'opacity';
  cmpRoot.hidden = !cut;
  // Cut through, or not any more: every layer's strength again.
  if (cut !== cutOn) {
    setCutOn(cut);
    for (const l of config.layers) {
      if (!state.get(l.id)!.on) continue;
      if (map.getLayer(l.id)) snapOpacity(map, l.id, shownOpacity(l.id));
      years.opacity(l.id);
    }
  }
  cmpRoot.dataset.mode = cmpMode;
  // What each extra map holds: two on, the focus; three or more, the
  // circle's map, or a slice's each.
  const want: string[] = !cut
    ? []
    : cmpPair
      ? [cmpPair[0]]
      : cmpMode === 'filter'
        ? [cmpMulti![1 + ringIdx]]
        : cmpMulti!.slice(1, SLICES);
  // Three or more, the page's map shows home alone under them.
  mainOnly(cut && cmpMulti ? cmpMulti[0] : null);
  panes.forEach((p, i) => i >= want.length && (p.el.hidden = true));
  wantCount = want.length;
  // Compare closed a while: the extra maps let go (their GL contexts and
  // tiles), made again the next time they are wanted. Not at once, so a
  // layer switched off and straight back on finds them still there.
  // Also the panes not used by the way it compares now (Swipe back to
  // Opacity, six slices down to Filter's one): each a GL context and tiles.
  clearTimeout(paneDropTimer);
  paneDropTimer = setTimeout(() => {
    panes.forEach((p, i) => p.el.hidden && i >= wantCount && paneDrop(p));
  }, 30000);
  if (!cut) return;
  want.forEach((id, i) => paneShow(i, id));
  cmpPlace();
  if (cmpMulti && cmpMode === 'filter') {
    const n = cmpMulti.length;
    cmpRoot.querySelector('.cmp-circle-tag')!.textContent = `${nameOf(cmpMulti[1 + ringIdx])} · ${ringIdx + 2} of ${n}`;
    dialDraw();
  } else if (cmpPair) cmpRoot.querySelector('.cmp-circle-tag')!.textContent = nameOf(cmpPair[0]);
}

/** The page's map with only `home` showing of the layers on (null: all of
 *  them, as they are) -- the others hidden from it, not switched off. */
let mainHid: string[] = [];
function mainOnly(home: string | null) {
  for (const id of mainHid) if (state.get(id)?.on && map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
  mainHid = [];
  if (!home) return;
  for (const l of config.layers)
    if (l.id !== home && state.get(l.id)!.on && map.getLayer(l.id)) {
      map.setLayoutProperty(l.id, 'visibility', 'none');
      mainHid.push(l.id);
    }
}

// Each extra map is seen from where the page's map is, tilt and all, on
// the same ground: the two pictures line up pixel for pixel, so the cut
// through them holds in 3D as it does flat.
// In 3D the camera stands on the ground at the centre, and each map would
// find that height from its own elevation tiles, loaded at their own pace:
// the page's map's height is handed over instead (the panes are made not
// to find their own), and each drawn in the same frame, not the next.
const cmpCamera = () => ({
  center: map.getCenter(),
  zoom: map.getZoom(),
  bearing: map.getBearing(),
  pitch: map.getPitch(),
  roll: map.getRoll(),
  elevation: map.getCenterElevation(),
});
const cmpSync = () => {
  if (cmpRoot.hidden) return;
  for (const p of panes)
    if (p.map && !p.el.hidden) {
      p.map.jumpTo(cmpCamera());
      if (p.styled) p.map.redraw();
    }
};
map.on('move', cmpSync);
/** A pane's ground raised or laid flat as the page's map has it. */
function paneGround(p: Pane) {
  if (!p.map || !p.styled) return;
  const t = map.getTerrain();
  if (!t) return void (p.map.getTerrain() && p.map.setTerrain(null));
  if (p.map.getTerrain()) return;
  // The terrain's source as the main map has it: only that one, not a deep
  // copy of the whole style.
  if (!p.map.getSource(t.source)) p.map.addSource(t.source, map.getSource(t.source)!.serialize() as maplibregl.SourceSpecification);
  p.map.setTerrain(t);
}
// The ground goes up as the map leaves level and down as it gets back
// (terrain.ts): the panes with it, in the same frame.
map.on('terrain', () => panes.forEach(paneGround));
function paneDrop(p: Pane) {
  if (!p.map) return;
  p.map.remove();
  p.map = null;
  p.styled = false;
  p.road = undefined;
  p.shown = undefined;
}
/** A pane lit as the page's map is: the relief under everything, and the
 *  light over its layer, so the ground has its shape there too -- as the
 *  sun has them, if it is out. */
const LIT = ['hillshade-method', 'hillshade-exaggeration', 'hillshade-illumination-direction', 'hillshade-illumination-anchor', 'hillshade-illumination-altitude', 'hillshade-shadow-color', 'hillshade-highlight-color', 'hillshade-accent-color'] as const;
function paneLight(p: Pane) {
  if (!p.map || !p.styled || !map.getLayer('light')) return;
  const m = p.map;
  if (!m.getLayer('light')) m.addLayer({ id: 'light', type: 'hillshade', source: 'relief' }, p.road);
  for (const id of ['relief', 'light'])
    for (const k of LIT) {
      const v = map.getPaintProperty(id, k);
      if (v !== undefined) m.setPaintProperty(id, k, v);
    }
  m.setLayoutProperty('light', 'visibility', map.getLayoutProperty('light', 'visibility') ?? 'visible');
}
setLightChanged(() => panes.forEach(paneLight));
/** Extra map `i` shown, holding `id` and nothing else; made the first time
 *  it is wanted. */
function paneShow(i: number, id: string) {
  let p = panes[i];
  if (!p) {
    const el = document.createElement('div');
    el.className = 'cmp-map';
    panes[i - 1].el.after(el);
    p = panes[i] = { el, map: null, styled: false };
  }
  p.want = id;
  p.el.hidden = false;
  if (!p.map) {
    const pane = p;
    const m = new maplibregl.Map({
      container: p.el,
      style: studyStyle({ basemap: abs(config.basemap), glyphs: abs(config.glyphs), limit: config.limit, base }),
      ...cmpCamera(),
      centerClampedToGround: false,
      maxPitch: map.getMaxPitch(),
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      // As the main map (address.ts): up to six of these draw every frame.
      pixelRatio: Math.min(devicePixelRatio, 2),
      maxTileCacheSize: 64,
    });
    p.map = m;
    m.on('load', () => {
      if (pane.map !== m) return;
      addRelief(m, abs(config.terrain));
      addSky(m);
      pane.road = m.getLayersOrder().find((l) => l.startsWith('roads_tunnels'));
      pane.styled = true;
      paneLight(pane);
      paneGround(pane);
      m.jumpTo(cmpCamera());
      paneLoad(pane);
    });
  } else {
    // No resize here: this runs on every compare update (each slider frame,
    // each year played), and a resize reallocates the pane's whole drawing
    // buffer. MapLibre's own watch on its box resizes a pane unhidden.
    paneGround(p);
    p.map.jumpTo(cmpCamera());
  }
  paneLoad(p);
}
/** The layer the pane holds -- going through time, the year the map
 *  shows (its file and its own id, id@year), followed as the year moves. */
function paneLoad(p: Pane) {
  if (!p.map || !p.styled || !p.want) return;
  const m = p.map;
  const l = config.layers.find((x) => x.id === p.want)!;
  // A streamed layer: its shapes, as on the page's map (no years).
  if (l.stream) {
    if (!m.getLayer(l.id)) addStream(m, l.id, { src: l.src, stream: l.stream }, shownOpacity(l.id), m.getLayer('light') ? 'light' : p.road);
    else setStrength(m, l.id, shownOpacity(l.id));
    const old = p.shown;
    p.shown = l.id;
    if (old && old !== l.id && m.getLayer(old))
      whenDrawn(m, () => {
        if (p.map !== m || !m.getLayer(old) || p.shown === old) return;
        m.removeLayer(old);
        m.removeSource(old);
      });
    return;
  }
  const now = years.active();
  const year = now?.series.layer === l.id ? now.year : undefined;
  const id = year ? `${l.id}@${year}` : l.id;
  const src = year ? now!.series.src.replace('{year}', String(year)) : l.src;
  const resampling = year ? now!.series.resampling : l.resampling;
  if (p.shown === id) {
    setStrength(m, id, shownOpacity(l.id));
    return;
  }
  const old = p.shown;
  if (m.getLayer(id)) {
    // Still on, waiting to be let go (turned away and straight back): taken
    // up again where it is rather than added twice, which MapLibre refuses.
    m.moveLayer(id, m.getLayer('light') ? 'light' : p.road);
    m.setPaintProperty(id, 'raster-opacity', shownOpacity(l.id));
  } else {
    if (m.getSource(id)) m.removeSource(id);
    m.addSource(id, { type: 'raster', url: tileUrl(l.id, src, !!year), tileSize: 256 });
    m.addLayer(
      { id, type: 'raster', source: id, paint: { 'raster-opacity': shownOpacity(l.id), 'raster-resampling': resampling, 'raster-fade-duration': 150 } },
      m.getLayer('light') ? 'light' : p.road,
    );
  }
  p.shown = id;
  // The one before let go once the new one is drawn over it, so a year
  // moving on doesn't flash the ground between them.
  if (old && m.getLayer(old))
    whenDrawn(m, () => {
      if (p.map !== m || !m.getLayer(old) || p.shown === old) return;
      m.removeLayer(old);
      m.removeSource(old);
    });
}

function cmpPlace() {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  if (!cmpR) {
    cmpR = Math.round(Math.min(200, Math.max(90, 0.28 * Math.min(w, h))));
    cmpX = w / 2;
    cmpY = h / 2;
  }
  cmpR = Math.min(cmpR, Math.floor(Math.min(w, h) / 2) - 8);
  cmpX = Math.min(Math.max(cmpX, 0), w);
  cmpY = Math.min(Math.max(cmpY, 0), h);
  cmpRoot.style.setProperty('--x', `${cmpX}px`);
  cmpRoot.style.setProperty('--y', `${cmpY}px`);
  cmpRoot.style.setProperty('--r', `${cmpR}px`);
  if (cmpMulti && cmpMode === 'swipe') pizzaPlace(w, h);
  else {
    for (const p of panes.slice(1)) p.el.style.clipPath = '';
    swPlace(w, h);
  }
}

// ---- The pizza: three or more on, the swipe ------------------------------
// Plain version: When three or more maps are compared, the screen is cut into
// slices, one map to each slice.
// A slice each, spokes from the hub out to the screen's edge. The spokes'
// ends stay put, where they cut the edge evenly round from its middle;
// moving the hub makes some slices bigger and some smaller. Home is the
// first slice clockwise from the top: the page's map, under the rest.
let hub: Pt | null = null;
function pizzaPlace(w: number, h: number) {
  if (!hub) hub = { x: w / 2, y: h / 2 };
  hub = { x: Math.min(Math.max(hub.x, 20), w - 20), y: Math.min(Math.max(hub.y, 20), h - 20) };
  const ids = cmpMulti!.slice(0, SLICES);
  const k = ids.length;
  const mid = { x: w / 2, y: h / 2 };
  /** Where a ray from the middle at `deg` (clockwise from up) leaves the screen. */
  const edge = (deg: number): Pt => {
    const t = ((deg - 90) * Math.PI) / 180;
    const dx = Math.cos(t);
    const dy = Math.sin(t);
    const s = Math.min(dx ? (dx > 0 ? w - mid.x : -mid.x) / dx : Infinity, dy ? (dy > 0 ? h - mid.y : -mid.y) / dy : Infinity);
    return { x: mid.x + dx * s, y: mid.y + dy * s };
  };
  const degOf = (p: Pt) => ((Math.atan2(p.y - mid.y, p.x - mid.x) * 180) / Math.PI + 90 + 360) % 360;
  const corners = [{ x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }, { x: 0, y: 0 }].map((p) => ({ p, deg: degOf(p) }));
  const angles = ids.map((_, i) => (i * 360) / k);
  const ends = angles.map(edge);
  const slice = (i: number): Pt[] => {
    const a0 = angles[i];
    const a1 = i + 1 < k ? angles[i + 1] : 360;
    const between = corners.filter((c) => c.deg > a0 && c.deg < a1).sort((x, y) => x.deg - y.deg).map((c) => c.p);
    return [hub!, ends[i], ...between, ends[(i + 1) % k]];
  };
  ids.forEach((_, i) => {
    if (!i) return;
    const p = panes[i - 1];
    if (p) p.el.style.clipPath = `polygon(${slice(i).map((q) => `${q.x.toFixed(1)}px ${q.y.toFixed(1)}px`).join(', ')})`;
  });
  cmpPathEl.setAttribute('d', ends.map((e) => `M${hub!.x.toFixed(1)} ${hub!.y.toFixed(1)} L${e.x.toFixed(1)} ${e.y.toFixed(1)}`).join(' '));
  cmpHit.setAttribute('d', '');
  cmpNodes.innerHTML = '';
  cmpHub.setAttribute('cx', hub.x.toFixed(1));
  cmpHub.setAttribute('cy', hub.y.toFixed(1));
  // A name in each slice: towards the middle of its corners from the hub,
  // not all the way, where the legend or the bar may be over it.
  cmpSlices.innerHTML = ids
    .map((id, i) => {
      const pts = slice(i);
      const m = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length }), { x: 0, y: 0 });
      const c = { x: hub!.x + (m.x - hub!.x) * 0.5, y: hub!.y + (m.y - hub!.y) * 0.5 };
      return `<span style="left:${c.x.toFixed(0)}px;top:${c.y.toFixed(0)}px"><i style="background:${roleColour.get(id) ?? 'var(--ink-dim)'}"></i>${esc(nameOf(id))}${i ? '' : ' · home'}</span>`;
    })
    .join('');
}
cmpHub.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const b = cmpRoot.getBoundingClientRect();
  const move = (ev: PointerEvent) => {
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    hub = { x: ev.clientX - b.left, y: ev.clientY - b.top };
    // Near the screen's middle, it settles there: even slices again.
    if (Math.hypot(hub.x - w / 2, hub.y - h / 2) < 28) hub = { x: w / 2, y: h / 2 };
    pizzaPlace(w, h);
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
});

// ---- The filter's dial: three or more on ----------------------------------
// Plain version: The dial for stepping between maps in the filter when there
// are three or more.
// Down the left third of the rim: a notch for each map after home, evenly,
// the first at the top, and a node dragged along between them that
// settles in the nearest.
const dialTicks = cmpRoot.querySelector<HTMLElement>('.cmp-dial-ticks')!;
const dialNode = cmpRoot.querySelector<HTMLElement>('.cmp-dial-node')!;
const ARC = 120;
/** Notch k of m, in degrees clockwise from the right (left is 180): from
 *  the upper left down to the lower left. */
const TOP = 180 + ARC / 2;
const notch = (k: number, m: number) => TOP - (m > 1 ? (ARC * k) / (m - 1) : ARC / 2);
const placeAt = (el: HTMLElement, deg: number) => {
  el.style.setProperty('--c', String(Math.cos((deg * Math.PI) / 180)));
  el.style.setProperty('--s', String(Math.sin((deg * Math.PI) / 180)));
};
let dialDragging = false;
function dialDraw() {
  const others = cmpMulti!.slice(1);
  const m = others.length;
  if (dialTicks.childElementCount !== m) {
    dialTicks.innerHTML = others.map((_, k) => `<button type="button" class="cmp-tick" tabindex="-1" data-k="${k}"></button>`).join('');
  }
  [...dialTicks.children].forEach((t, k) => {
    const el = t as HTMLElement;
    placeAt(el, notch(k, m));
    el.title = nameOf(others[k]);
    el.classList.toggle('on', k === ringIdx);
  });
  if (!dialDragging) placeAt(dialNode, notch(ringIdx, m));
}
const dialTo = (k: number) => {
  if (k === ringIdx) return;
  ringIdx = k;
  cmpRender();
};
dialTicks.addEventListener('pointerdown', (e) => e.stopPropagation(), true);
dialTicks.addEventListener('click', (e) => {
  const t = (e.target as Element).closest<HTMLElement>('[data-k]');
  if (t) dialTo(Number(t.dataset.k));
});
dialNode.addEventListener('pointerdown', (e) => {
  if (!cmpMulti || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const m = cmpMulti.length - 1;
  const b = cmpRoot.getBoundingClientRect();
  dialDragging = true;
  dialNode.classList.add('dragging');
  const move = (ev: PointerEvent) => {
    // Round from the right, 0 to 360, so the left side is all one run:
    // held to the arc, the right half going to whichever end is nearer.
    let deg = (Math.atan2(ev.clientY - b.top - cmpY, ev.clientX - b.left - cmpX) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    deg = Math.min(TOP, Math.max(TOP - ARC, deg));
    placeAt(dialNode, deg);
    const k = Math.round(((TOP - deg) / ARC) * (m - 1));
    dialTo(Math.min(m - 1, Math.max(0, k)));
  };
  const up = () => {
    dialDragging = false;
    dialNode.classList.remove('dragging');
    placeAt(dialNode, notch(ringIdx, m));
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
});

// ---- The filter's rim: three or more on ----------------------------------
// Plain version: The ring around the filter circle. Turn it to move on to the
// next map.
// Turned, it steps the circle on to the next map (and round), a step a
// sixth of a turn; the dashed band goes round with it.
const RIM = 22;
const STEP_DEG = 50;
let rimRot = 0;
const onRim = (e: PointerEvent) => {
  const b = cmpRoot.getBoundingClientRect();
  return Math.hypot(e.clientX - b.left - cmpX, e.clientY - b.top - cmpY) > cmpR - RIM;
};
cmpCircle.addEventListener('pointermove', (e) => cmpCircle.classList.toggle('turn', !!cmpMulti && onRim(e)));
cmpCircle.addEventListener(
  'pointerdown',
  (e) => {
    if (!cmpMulti || e.button !== 0 || !onRim(e) || (e.target as Element).closest('.cmp-size, .cmp-dial-node, .cmp-tick')) return;
    // Handled here: not on to the circle's own move.
    e.stopImmediatePropagation();
    e.preventDefault();
    const b = cmpRoot.getBoundingClientRect();
    const ang = (ev: PointerEvent) => (Math.atan2(ev.clientY - b.top - cmpY, ev.clientX - b.left - cmpX) * 180) / Math.PI;
    let last = ang(e);
    let turned = 0;
    const start = ringIdx;
    cmpCircle.classList.add('turning');
    const move = (ev: PointerEvent) => {
      const a = ang(ev);
      let d = a - last;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      last = a;
      turned += d;
      rimRot += d;
      cmpCircle.style.setProperty('--rot', `${rimRot}deg`);
      const n = cmpMulti!.length - 1;
      const idx = (((start + Math.trunc(turned / STEP_DEG)) % n) + n) % n;
      if (idx !== ringIdx) {
        ringIdx = idx;
        cmpRender();
      }
    };
    const up = () => {
      cmpCircle.classList.remove('turning');
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  },
  true,
);

// ---- The swipe's line --------------------------------------------------
// Plain version: The line you drag across the screen: one map on one side, the
// other on the other.
const swDir = (): Pt => ({ x: -Math.sin(swA), y: Math.cos(swA) });
/** The side the focus is on, square to the line. */
const swLeft = (): Pt => {
  const d = swDir();
  return { x: -d.y, y: d.x };
};
const swPoints = (): Pt[] => {
  if (swNodes) return [swEnds[0], ...swNodes, swEnds[1]];
  const d = swDir();
  return [{ x: swC!.x - d.x * FAR, y: swC!.y - d.y * FAR }, { x: swC!.x + d.x * FAR, y: swC!.y + d.y * FAR }];
};
/** Where the straight line crosses the screen, as distances along it from
 *  its point: its visible stretch, for telling its thirds apart. */
const swSpan = (w: number, h: number): [number, number] => {
  const d = swDir();
  let t0 = -Infinity;
  let t1 = Infinity;
  for (const [c, v, max] of [[swC!.x, d.x, w], [swC!.y, d.y, h]] as const) {
    if (Math.abs(v) < 1e-9) continue;
    const a = (0 - c) / v;
    const b = (max - c) / v;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return [t0, t1];
};
/** The line as drawn: bent, a smooth curve through its points (centripetal
 *  Catmull-Rom, which never loops or overshoots however unequal the
 *  stretches -- and those to the far ends are very long), walked in short
 *  steps; `seg` says which stretch between points each step is on. */
const swCurve = (): { pts: Pt[]; seg: number[] } => {
  const P = swPoints();
  if (!swNodes) return { pts: P, seg: [0, 0] };
  const out: Pt[] = [P[0]];
  const seg: number[] = [0];
  const knot = (a: Pt, b: Pt) => Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)) || 1e-3;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] ?? P[i];
    const p1 = P[i];
    const p2 = P[i + 1];
    const p3 = P[i + 2] ?? p2;
    const t1 = knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    const lerp = (a: Pt, b: Pt, ta: number, tb: number, t: number): Pt => {
      const f = tb === ta ? 0 : (t - ta) / (tb - ta);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    };
    const n = Math.min(600, Math.max(8, Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 6)));
    for (let k = 1; k <= n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const a1 = lerp(p0, p1, 0, t1, t);
      const a2 = lerp(p1, p2, t1, t2, t);
      const a3 = lerp(p2, p3, t2, t3, t);
      const b1 = lerp(a1, a2, 0, t2, t);
      const b2 = lerp(a2, a3, t1, t3, t);
      out.push(lerp(b1, b2, t1, t2, t));
      seg.push(i);
    }
  }
  return { pts: out, seg };
};
function swPlace(w: number, h: number) {
  // The knob low on the line to begin with, clear of your dot, which the
  // map keeps in the middle.
  if (!swC) swC = { x: w / 2, y: Math.round((h * 2) / 3) };
  swC = { x: Math.min(Math.max(swC.x, 0), w), y: Math.min(Math.max(swC.y, 0), h) };
  const pts = swCurve().pts;
  const L = swLeft();
  // The focus's side: the line, then round the far side of it.
  const side = [...pts, { x: pts.at(-1)!.x + L.x * FAR, y: pts.at(-1)!.y + L.y * FAR }, { x: pts[0].x + L.x * FAR, y: pts[0].y + L.y * FAR }];
  cmpMapEl.style.clipPath = cmpMode === 'swipe' ? `polygon(${side.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(', ')})` : '';
  // Drawn, and taking the pointer, only where it is on the screen (and a
  // little past): the full curve runs thousands of px off it, and Safari
  // took the hollow of a bend that size as the line's own, swallowing
  // the map's scroll-to-zoom there.
  const m = 60;
  const on = (p: Pt) => p.x > -m && p.x < w + m && p.y > -m && p.y < h + m;
  const shown = pts.filter((p, i) => on(p) || (pts[i - 1] && on(pts[i - 1])) || (pts[i + 1] && on(pts[i + 1])));
  const d = (shown.length > 1 ? shown : pts).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  cmpPathEl.setAttribute('d', d);
  cmpHit.setAttribute('d', d);
  // The points: made afresh only when there are more or fewer, so the one
  // being dragged is not swapped out from under the pointer.
  const nodes = swNodes ?? [];
  if (cmpNodes.childElementCount !== nodes.length) {
    cmpNodes.innerHTML = nodes.map((_, i) => `<circle r="7" data-i="${i}" />`).join('');
  }
  nodes.forEach((p, i) => {
    const c = cmpNodes.children[i] as SVGCircleElement;
    c.setAttribute('cx', p.x.toFixed(1));
    c.setAttribute('cy', p.y.toFixed(1));
  });
  cmpRoot.style.setProperty('--kx', `${swC.x}px`);
  cmpRoot.style.setProperty('--ky', `${swC.y}px`);
  cmpRoot.style.setProperty('--ka', `${swA}rad`);
  swTags(pts, L, w);
}

/** The two names along the top, either side of where the line crosses it:
 *  the focus on the side the focus is (left of the way the line runs, as
 *  its cut is drawn), the connection on the other. Where the line doesn't
 *  reach the top, either side of the knob or the middle point instead. */
const tagF = cmpRoot.querySelector<HTMLElement>('.cmp-tag-l')!;
const tagC = cmpRoot.querySelector<HTMLElement>('.cmp-tag-r')!;
function swTags(pts: Pt[], L: Pt, w: number) {
  // Along the top as the sheet puts it (under a phone's notch): measured
  // there, the height the line is crossed at.
  tagF.style.top = tagC.style.top = '';
  const y0 = tagF.offsetTop + tagF.offsetHeight / 2;
  let cross: { x: number; left: boolean } | null = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if ((a.y - y0) * (b.y - y0) > 0 || a.y === b.y) continue;
    const x = a.x + ((y0 - a.y) / (b.y - a.y)) * (b.x - a.x);
    if (x < 0 || x > w || (cross && x > cross.x)) continue;
    // Left of the way the line runs is the focus's side: square to it,
    // across the screen, that is -dy.
    cross = { x, left: -(b.y - a.y) < 0 };
  }
  const put = (el: HTMLElement, x: number, y: number | null, align: 'l' | 'r' | 'c', room: number) => {
    el.style.left = `${x}px`;
    if (y !== null) el.style.top = `${y}px`;
    el.style.maxWidth = `${Math.max(80, Math.min(224, room))}px`;
    el.style.transform = `translate(${align === 'l' ? '-100%' : align === 'r' ? '0' : '-50%'}, ${y === null ? '0' : '-50%'})`;
  };
  if (cross) {
    const gap = 12;
    const [l, r] = cross.left ? [tagF, tagC] : [tagC, tagF];
    put(l, cross.x - gap, null, 'l', cross.x - gap - 12);
    put(r, cross.x + gap, null, 'r', w - cross.x - gap - 12);
  } else {
    const at = swNodes ? swNodes[Math.floor(swNodes.length / 2)] : swC!;
    put(tagF, at.x + L.x * 100, at.y + L.y * 100, 'c', 224);
    put(tagC, at.x - L.x * 100, at.y - L.y * 100, 'c', 224);
  }
}

const swAt = (e: PointerEvent): Pt => {
  const b = cmpRoot.getBoundingClientRect();
  return { x: e.clientX - b.left, y: e.clientY - b.top };
};
/** In the straight line's top or bottom third, where a drag turns it. */
const swTurning = (p: Pt) => {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const [t0, t1] = swSpan(w, h);
  const d = swDir();
  const t = (p.x - swC!.x) * d.x + (p.y - swC!.y) * d.y;
  const f = (t - t0) / (t1 - t0);
  return f < 1 / 3 || f > 2 / 3;
};
/** A drag from `e`, `move` told each place the pointer goes. */
const swDrag = (e: PointerEvent, move: (p: Pt) => void) => {
  e.preventDefault();
  e.stopPropagation();
  const onMove = (ev: PointerEvent) => {
    move(swAt(ev));
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    swPlace(w, h);
  };
  const onUp = () => {
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
  };
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
};
/** Slid square to itself, as a slider slides: the knob keeps its place
 *  along the line (low down, to begin with). */
const swMove = (e: PointerEvent) => {
  const from = swAt(e);
  const c0 = { ...swC! };
  const L = swLeft();
  swDrag(e, (p) => {
    const k = (p.x - from.x) * L.x + (p.y - from.y) * L.y;
    swC = { x: c0.x + L.x * k, y: c0.y + L.y * k };
  });
};
cmpKnob.addEventListener('pointerdown', (e) => e.button === 0 && swMove(e));
// A scroll on the line, a point, the knob or the filter's circle is the
// map's: handed on to it, to zoom as anywhere else.
for (const el of [cmpHit, cmpNodes, cmpKnob, cmpCircle] as Element[])
  el.addEventListener(
    'wheel',
    (e) => {
      const w = e as WheelEvent;
      w.preventDefault();
      map.getCanvas().dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaX: w.deltaX,
          deltaY: w.deltaY,
          deltaZ: w.deltaZ,
          deltaMode: w.deltaMode,
          clientX: w.clientX,
          clientY: w.clientY,
          screenX: w.screenX,
          screenY: w.screenY,
          ctrlKey: w.ctrlKey,
          shiftKey: w.shiftKey,
          altKey: w.altKey,
          metaKey: w.metaKey,
        }),
      );
    },
    { passive: false },
  );
cmpHit.addEventListener('pointermove', (e) => cmpHit.classList.toggle('turn', !swNodes && swTurning(swAt(e))));
cmpHit.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const p = swAt(e);
  if (swNodes) {
    // Bent: a new point where the curve was touched, between the two
    // points of the stretch nearest, and dragged from there at once.
    const { pts, seg } = swCurve();
    let best = 0;
    let bestD = Infinity;
    pts.forEach((q, i) => {
      const dd = Math.hypot(q.x - p.x, q.y - p.y);
      if (dd < bestD) {
        bestD = dd;
        best = seg[i];
      }
    });
    const node = { ...p };
    swNodes.splice(best, 0, node);
    swDrag(e, (q) => Object.assign(node, q));
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    swPlace(w, h);
  } else if (swTurning(p)) {
    // Turned about its point, and upright or level when near either.
    const c = swC!;
    const a0 = swA - Math.atan2(p.y - c.y, p.x - c.x);
    swDrag(e, (q) => {
      const a = a0 + Math.atan2(q.y - c.y, q.x - c.x);
      const quarter = Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
      swA = Math.abs(a - quarter) < 0.05 ? quarter : a;
    });
  } else swMove(e);
});
cmpNodes.addEventListener('pointerdown', (e) => {
  const c = (e.target as Element).closest<SVGCircleElement>('circle');
  if (!c || !swNodes || e.button !== 0) return;
  const node = swNodes[Number(c.dataset.i)];
  swDrag(e, (q) => Object.assign(node, q));
});
// A point double-clicked goes, down to the last one.
cmpNodes.addEventListener('dblclick', (e) => {
  const c = (e.target as Element).closest<SVGCircleElement>('circle');
  if (!c || !swNodes || swNodes.length < 2) return;
  swNodes.splice(Number(c.dataset.i), 1);
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  swPlace(w, h);
});
/** Bent through points to drag, or straight again. Bent, it starts with
 *  three points along the stretch that is on the screen. */
cmpBend.addEventListener('click', () => {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  if (swNodes) swNodes = null;
  else {
    const d = swDir();
    const c = swC!;
    const [t0, t1] = swSpan(w, h);
    swEnds = [{ x: c.x - d.x * FAR, y: c.y - d.y * FAR }, { x: c.x + d.x * FAR, y: c.y + d.y * FAR }];
    swNodes = [0.25, 0.5, 0.75].map((f) => {
      const t = t0 + (t1 - t0) * f;
      return { x: c.x + d.x * t, y: c.y + d.y * t };
    });
  }
  cmpRender();
});

/** A pointer dragged on `el`, `move` told where it is on the map. */
const cmpDrag = (el: HTMLElement, move: (x: number, y: number, start: { x: number; y: number; cx: number; cy: number }) => void) => {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const b = cmpRoot.getBoundingClientRect();
    const start = { x: e.clientX - b.left, y: e.clientY - b.top, cx: cmpX, cy: cmpY };
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
    const onMove = (ev: PointerEvent) => {
      move(ev.clientX - b.left, ev.clientY - b.top, start);
      cmpPlace();
    };
    const onUp = () => {
      el.classList.remove('dragging');
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  });
};
cmpDrag(cmpCircle, (x, y, s) => {
  cmpX = s.cx + x - s.x;
  cmpY = s.cy + y - s.y;
});
cmpDrag(cmpSize, (x, y) => {
  cmpR = Math.max(50, Math.round(Math.hypot(x - cmpX, y - cmpY)));
});

cmpBar.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-mode]');
  if (!b) return;
  cmpMode = b.dataset.mode as typeof cmpMode;
  cmpRender();
});
cmpOpacity.addEventListener('input', () => {
  if (!cmpPair) return;
  const c = cmpPair[1];
  const v = Number(cmpOpacity.value);
  sweep(0);
  setOpacity(c, v);
});

// ---- P: the opacity swept, for demos ---------------------------------------
// Plain version: A demo shortcut. Press P and the top map fades in and out on
// its own.
// The map on top -- the upper of two compared, or the one on -- faded from
// clear to solid and back, over and over. Each P goes faster (0.5x, 1x, 2x,
// 5x), the next off; a hand on either slider stops it. At 1x one way takes
// two seconds, eased at each end so it lingers there.
const SWEEPS = [0.5, 1, 2, 5];
let sweepAt = -1;
let sweepId: string | undefined;
let sweepPhase = 0;
let sweepFrame = 0;
let sweepLast = 0;
const sweepTarget = () => {
  if (cmpPair) return cmpPair[1];
  const on = config.layers.filter((l) => state.get(l.id)!.on);
  return on.length === 1 ? on[0].id : undefined;
};
/** Speed `n` of SWEEPS (1-based), or 0 for off. */
export function sweep(n: number) {
  if (!n) {
    if (sweepAt < 0) return;
    sweepAt = -1;
    cancelAnimationFrame(sweepFrame);
    sweepId = undefined;
    return;
  }
  const id = sweepTarget();
  if (!id) return say('Put a map on to sweep its opacity.');
  // Picked up from where the opacity is, not jumped to clear.
  if (id !== sweepId) sweepPhase = Math.acos(1 - 2 * state.get(id)!.opacity);
  sweepId = id;
  if (sweepAt < 0) {
    sweepLast = performance.now();
    sweepFrame = requestAnimationFrame(sweepStep);
  }
  sweepAt = n - 1;
}
function sweepStep(now: number) {
  const id = sweepId;
  if (!id || !state.get(id)!.on || id !== sweepTarget()) return sweep(0);
  // Half a turn of the phase is one way, two seconds at 1x.
  sweepPhase += ((now - sweepLast) / 2000) * Math.PI * SWEEPS[sweepAt];
  sweepLast = now;
  const v = Math.round((0.5 - 0.5 * Math.cos(sweepPhase)) * 1000) / 1000;
  setOpacity(id, v);
  // The sliders follow it.
  if (cmpPair?.[1] === id) cmpOpacity.value = String(v);
  const r = legendBody.querySelector<HTMLInputElement>(`[data-fade="${CSS.escape(id)}"]`);
  if (r) r.value = String(v);
  sweepFrame = requestAnimationFrame(sweepStep);
}
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || t.closest('input:not([type="range"]), textarea, select, [contenteditable]')) return;
  if (e.key !== 'p' && e.key !== 'P') return;
  const next = sweepAt + 2 > SWEEPS.length ? 0 : sweepAt + 2;
  sweep(next);
  if (sweepAt >= 0) say(`Opacity sweep ${SWEEPS[sweepAt]}x · P for faster`);
  else if (!next) say('Opacity sweep off');
});
addEventListener('resize', () => !cmpRoot.hidden && cmpPlace());
