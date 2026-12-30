// In short: How each layer is coloured: its own colours, a theme, fewer colours, or one class alone.
/** The Map's page, part 2 of 19: how each layer is coloured.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { config, type Layer, type LngLat, protocol } from './setup';
import * as maplibregl from 'maplibre-gl';
import { PMTiles } from 'pmtiles';
import { abs } from '../../shared/lib/save';
import { PALETTES, COLOUR_SETS, splitLook } from '../../shared/lib/palettes';
import { type Smoothing, smoothingOf } from '../../shared/lib/smooth';
import { type Key, type Spec as ValueSpec, rgba as hexRgba, rampAt, toHex, ownColour, entryOf, valueProtocol } from '../../shared/lib/value-tiles';
import { map } from './address';
import { heldOpacity, onOrder, state } from './layers';
import { renderLegend } from './legend';
import { panes } from './compare';
import { hereAgain } from './under-you';
import { partFilter } from '../../shared/lib/streams';
import type { SheetBoundary } from '../../shared/lib/map-sheet';

// ---- How each layer is coloured ------------------------------------------
// Plain version: The data files only hold numbers. This is where those numbers
// get turned into colours, as the tiles arrive.
// A layer's file holds values, never colours, which the map colours as its
// tiles come in (shared/lib/value-tiles.ts): in the layer's own colours, as
// its makers drew it; in its fewer colours (`groups`), its classes gathered
// into a few; or in a theme the viewer picks from its legend.
/** The colour themes a viewer can choose: for a layer with an order, the
 *  Data Sandbox's ramps, low to high; for categories, sets of colours that
 *  tell apart, the first Okabe and Ito's, kind to colour-blind eyes. */
const RAMPS = PALETTES;
const SETS = COLOUR_SETS;
export const themesFor = (l: Layer) => (l.kind === 'categories' ? SETS : RAMPS);
/** Each layer's theme, while it is not in its own colours. */
export const looks = new Map<string, string>();
/** The layers showing fewer colours. */
export const fewer = new Set<string>();
/** The categories a layer shows alone, picked in its legend, by label (a
 *  group's while it shows fewer colours); the rest drawn clear. */
export const only = new Map<string, Set<string>>();
export const groupsOf = (id: string) => config.fewerColours[id];
/** A legend in its groups: each group where its first class was, the
 *  classes in no group as they are. */
const groupedKey = (id: string, legend: Key) => {
  const gs = groupsOf(id);
  if (!gs || !fewer.has(id)) return legend;
  const out: Key = [];
  for (const k of legend) {
    const g = gs.find((x) => x.of.includes(k.label));
    if (!g) out.push(k);
    else if (!out.some((o) => o.label === g.label)) out.push({ colour: g.colour, label: g.label });
  }
  return out;
};
/** A class as its group, while the layer shows its groups. */
export const groupedClass = (id: string, c: { label: string; colour: string }) => {
  const g = fewer.has(id) ? groupsOf(id)?.find((x) => x.of.includes(c.label)) : undefined;
  return g ? { label: g.label, colour: g.colour } : c;
};
/** What a file is, and whose. */
type Spec = ValueSpec & { id: string; kind: Layer['kind'] };
export const specOf = (id: string, year: boolean): Spec => {
  const l = config.layers.find((x) => x.id === id)!;
  if (!year) return { id, kind: l.kind, legend: l.legend, enc: l.enc, colours: l.colours, labels: l.labels };
  const s = config.series.find((x) => x.layer === id)!;
  // Years keyed as the layer is are coloured as it is.
  if (!s.index) return { id, kind: l.kind, legend: l.legend, enc: l.enc, colours: l.colours, labels: l.labels };
  return { id, kind: l.kind, legend: s.legend, enc: { lo: 1, hi: 255, index: true } };
};
/** A theme's colour for the k-th of n keys -- or, for a continuous layer
 *  in its every value, at its byte's place along the range. */
const themeColour = (s: Spec, look: string, k: number, n: number, b?: number) => {
  // Inverted (a story's "glacier-inverted"): the scheme run the other way.
  const { id: theme, inverted } = splitLook(look);
  // A set by its name, whatever the layer (a story can draw an ordered
  // layer in one, and categories along a ramp); else a ramp.
  const set = SETS.find((x) => x.id === theme) ?? (s.kind === 'categories' && !RAMPS.some((x) => x.id === theme) ? SETS[0] : undefined);
  if (set) {
    const j = Math.max(0, k) % set.colours.length;
    return hexRgba(set.colours[inverted ? set.colours.length - 1 - j : j]);
  }
  const r = RAMPS.find((x) => x.id === theme) ?? RAMPS[0];
  const smooth = b !== undefined && s.kind === 'continuous' && !s.enc.index && !fewer.has(s.id);
  const t = smooth ? (b! - 1) / 254 : n > 1 ? k / (n - 1) : 1;
  return rampAt(r.stops, inverted ? 1 - t : t);
};
/** Only the entries showing, where some were picked in the legend: for
 *  what is saved, which keys only what it draws. */
export const pickedKey = (id: string, legend: Key) => {
  const picked = only.get(id);
  return picked ? legend.filter((k) => picked.has(k.label)) : legend;
};
/** The legend as the layer looks now: grouped if it shows fewer colours,
 *  in its theme's colours if it has one. */
export const shownKey = (id: string, legend: Key) => {
  const keys = groupedKey(id, legend);
  const theme = looks.get(id);
  if (!theme) return keys;
  const s = { ...specOf(id, false), legend };
  return keys.map((k, i) => ({ ...k, colour: toHex(themeColour(s, theme, i, keys.length)) }));
};
/** The look's name in a source URL. */
const lookOf = (id: string) =>
  `${looks.get(id) ?? 'own'}${smoothOn ? '-smooth' : ''}${fewer.has(id) ? '-fewer' : ''}${only.has(id) ? `-only-${[...only.get(id)!].sort().map(encodeURIComponent).join('|')}` : ''}`;
/** Each file's colours, by `<file>#<look>`, as tables of 256 RGBA. */
const tables = new Map<string, Uint8ClampedArray>();
function table(s: Spec) {
  const theme = looks.get(s.id);
  const keys = groupedKey(s.id, s.legend);
  const alone = only.get(s.id);
  const t = new Uint8ClampedArray(256 * 4);
  for (let b = 1; b < 256; b++) {
    const own = ownColour(s, b);
    // Drawn clear by its makers (a "no change", a class left out), clear in
    // every look.
    if (!own[3]) continue;
    const e = entryOf(s, b, own);
    let c = own;
    if (alone && !(e >= 0 && s.legend[e] && alone.has(groupedClass(s.id, s.legend[e]).label))) continue;
    if (e >= 0 && s.legend[e]) {
      const g = groupedClass(s.id, s.legend[e]);
      const k = keys.findIndex((x) => x.label === g.label);
      if (theme) c = themeColour(s, theme, k, keys.length, b);
      else if (g.label !== s.legend[e].label) c = hexRgba(g.colour);
    } else if (theme) c = themeColour(s, theme, 0, 1, b);
    t.set([c[0], c[1], c[2], own[3]], b * 4);
  }
  return t;
}
/** A layer's file as a source URL in the look it has now. */
export const tileUrl = (id: string, src: string, year = false) => {
  const file = abs(src);
  const key = `${file}#${lookOf(id)}`;
  if (!tables.has(key)) {
    const s = specOf(id, year);
    tables.set(key, table(s));
    if (smoothOn) smoothings.set(key, smoothingOf(s.kind, s.enc.index));
  }
  return `pmvalue://${key}`;
};
/** How each file's bytes are smoothed, zoomed right in (shared/lib/smooth.ts),
 *  for the looks drawn smoothed. */
const smoothings = new Map<string, Smoothing>();
/** Smooth edges (S): zoomed right in, the layers' square pixels rounded off.
 *  Off to start with, and remembered in this browser. */
const SMOOTH_KEY = 'ecoscapes-smooth';
export let smoothOn = (() => {
  try {
    return localStorage.getItem(SMOOTH_KEY) === '1';
  } catch {
    return false;
  }
})();
maplibregl.addProtocol('pmvalue', valueProtocol(protocol, (key) => tables.get(key), (key) => smoothings.get(key)) as unknown as maplibregl.AddProtocolAction);
/** Smooth edges on or off: every layer drawn again. */
export function setSmooth(on: boolean) {
  smoothOn = on;
  try {
    localStorage.setItem(SMOOTH_KEY, on ? '1' : '0');
  } catch {}
  // Each map's sources read once for them all, not once a layer.
  const sources = new Map([map, ...panes.map((p) => p.map)].flatMap((m) => {
    const ids = m && drawn(m);
    return ids ? [[m!, ids] as const] : [];
  }));
  for (const l of config.layers) repoint(l.id, sources);
}
/** A layer's look changed: its maps pointed again, and what shows it. */
export function relook(id: string) {
  repoint(id);
  renderLegend();
  hereAgain();
  saveAddress();
}
/** What a map draws, by id: a layer's source has its layer's id (a year's,
 *  id@year), so its layers' ids name them -- read without the deep copy of
 *  the whole style getStyle() makes. Null while its style isn't in. */
const drawn = (m: maplibregl.Map) => {
  try {
    return m.getLayersOrder();
  } catch {
    return null;
  }
};
/** Every map drawing a layer -- its own and its years, here and in the
 *  compare -- pointed again at its file in the look it has now. */
function repoint(id: string, known?: Map<maplibregl.Map, string[]>) {
  const l = config.layers.find((x) => x.id === id)!;
  // A streamed layer has no file to point: only the parts picked in the
  // legend shown, by its shapes' filter.
  if (l.stream) {
    const picked = only.get(id);
    const ids = picked ? l.stream.parts.filter((p) => picked.has(p.label)).map((p) => p.id) : null;
    for (const m of [map, ...panes.map((p) => p.map)]) if (m?.getLayer(id)) m.setFilter(id, partFilter(l.stream, ids));
    return;
  }
  const s = config.series.find((x) => x.layer === id);
  for (const m of [map, ...panes.map((p) => p.map)]) {
    // A map whose style isn't in yet (a pane just opened, the base map
    // changing) has nothing to point: it's made in the look it has now.
    if (!m) continue;
    const sids = known ? known.get(m) : drawn(m);
    if (!sids) continue;
    for (const sid of sids) {
      if (!m.getSource(sid)) continue;
      const year = sid.startsWith(`${id}@`) ? sid.slice(id.length + 1) : sid === id ? '' : null;
      if (year === null) continue;
      const src = year && s ? s.src.replace('{year}', year) : l.src;
      (m.getSource(sid) as maplibregl.RasterTileSource).setUrl(tileUrl(id, src, !!(year && s)));
    }
  }
}
/** A layer put into its groups or back to its every class. */
export function setFewer(id: string, on: boolean) {
  if (on) fewer.add(id);
  else fewer.delete(id);
  // Its classes and its groups are named apart: whatever showed alone, all again.
  only.delete(id);
  relook(id);
}
/** A category clicked in the legend: with every one showing, it alone;
 *  else it put in or taken out of those showing, and with none left, all. */
export function toggleOnly(id: string, label: string) {
  // A streamed layer whose parts show together (together: true): none picked alone, whatever asks (a link's only= too).
  if (config.layers.find((x) => x.id === id)?.stream?.together) return;
  const set = only.get(id);
  if (!set) only.set(id, new Set([label]));
  else if (!set.delete(label)) set.add(label);
  if (only.get(id)?.size === 0) only.delete(id);
  relook(id);
}
/** A layer in a theme, or (none) in its own colours. */
export function setLook(id: string, theme: string | null) {
  if (theme) looks.set(id, theme);
  else looks.delete(id);
  relook(id);
}
/** The address brought up to date with the map (see The address, below),
 *  a moment after the last change rather than on every step of a drag. The
 *  query is kept for what else it carries, less the old ?layers, which the
 *  address now says. */
let addressTimer = 0;
/** An area drawn for a report, for the address; and its panel put away
 *  when another menu opens (The area, below, sets both). */
/** The boundaries added from the Map view panel (page/boundaries.ts), the top one last, kept in the address in that order (boundaries=). */
export const boundaryOn = new Set<string>();
/** The boundary the map is focused on: everything outside it dimmed (page/boundaries.ts), kept in the address (focus=). */
export const boundaryFocus = { id: '' };
/** The colours picked for boundaries (#rrggbb by id), kept in the address (bcolor=). */
export const boundaryColour = new Map<string, string>();
/** The edge widths (pixels) and dashes picked for boundaries, by id, kept in the address (bline=). */
export const boundaryLine = new Map<string, { width: number; dashed: boolean }>();
/** The boundaries on the map as a key names them, the top one first (boundaries.ts fills it in). */
export const boundaryKeys: { list: () => SheetBoundary[] } = { list: () => [] };
/** The fills picked for boundaries (#rrggbb and 0 to 1, by id), kept in the address (bfill=). */
export const boundaryFill = new Map<string, { colour: string; opacity: number }>();
export let areaParam = () => '';
export let areaName = () => '';
export let areaClose = () => {};
/** The ruler's finished lines, for the address (The ruler, below). */
export let measureParam = () => '';
/** The Summary while it's open: its area, indicators, chart and Focus, for the address (page/area.ts). */
export let summaryParam = () => '';
export function saveAddress() {
  clearTimeout(addressTimer);
  addressTimer = window.setTimeout(writeAddress, 300);
}
export function writeAddress() {
  clearTimeout(addressTimer);
  const on = onOrder.filter((id) => state.get(id)?.on).map((id) => ({ id }));
  const strength = (id: string) => heldOpacity.get(id) ?? state.get(id)!.opacity;
  const moved = config.layers.filter((l) => strength(l.id) !== l.opacity);
  const c = map.getCenter();
  const view = [c.lng.toFixed(5), c.lat.toFixed(5), map.getZoom().toFixed(2)];
  if (map.getBearing() || map.getPitch()) view.push(map.getBearing().toFixed(1), map.getPitch().toFixed(1));
  const parts = [
    on.length ? `layers=${on.map((l) => l.id).join(',')}` : '',
    moved.length ? `opacity=${moved.map((l) => `${l.id}:${+strength(l.id).toFixed(2)}`).join(',')}` : '',
    fewer.size ? `fewer=${[...fewer].join(',')}` : '',
    only.size ? `only=${encodeURIComponent([...only].map(([id, ls]) => `${id}:${[...ls].map(encodeURIComponent).join('|')}`).join(','))}` : '',
    looks.size ? `look=${[...looks].map(([id, theme]) => `${id}:${theme}`).join(',')}` : '',
    `view=${view.join(',')}`,
    boundaryOn.size ? `boundaries=${[...boundaryOn].join(',')}` : '',
    boundaryFocus.id ? `focus=${boundaryFocus.id}` : '',
    boundaryColour.size ? `bcolor=${[...boundaryColour].map(([id, c]) => `${id}:${c.slice(1)}`).join(',')}` : '',
    boundaryLine.size ? `bline=${[...boundaryLine].map(([id, l]) => `${id}:${l.width}:${l.dashed ? 1 : 0}`).join(',')}` : '',
    boundaryFill.size ? `bfill=${[...boundaryFill].map(([id, f]) => `${id}:${f.colour.slice(1)}:${+f.opacity.toFixed(2)}`).join(',')}` : '',
    areaParam() ? `area=${encodeURIComponent(areaParam())}` : '',
    measureParam() ? `measure=${encodeURIComponent(measureParam())}` : '',
    areaParam() && areaName() ? `name=${encodeURIComponent(areaName())}` : '',
    summaryParam(),
  ].filter(Boolean);
  const q = new URLSearchParams(location.search);
  q.delete('layers');
  const search = q.size ? `?${q}` : '';
  history.replaceState(history.state, '', `${location.pathname}${search}#${parts.join('&')}`);
}
// Every layer's file, opened once and shared with the map, so asking what
// is under you reads the tiles the map has already fetched. Opening one
// fetches nothing until it is read.
export const archives = new Map(
  config.layers.filter((l) => !l.stream).map((l) => {
    const pm = new PMTiles(abs(l.src));
    protocol.add(pm);
    return [l.id, pm] as const;
  }),
);

// The edge of the map's area. A pan limit on its own puts that edge on the
// edge of the screen, where it looks like the map has failed to load; so the
// map pans a little past it (about 7 km), and the style (study-style.ts)
// draws the edge as a line and darkens what lies beyond -- plainly a
// boundary, not a gap.
const [[w, s], [e, n]] = config.limit;
export const panLimit: [LngLat, LngLat] = [[w - 0.1, s - 0.06], [e + 0.1, n + 0.06]];

// Set from other modules (an import can be read, not written to).
export const setAreaName = (v: typeof areaName) => (areaName = v);
export const setAreaParam = (v: typeof areaParam) => (areaParam = v);
export const setAreaClose = (v: typeof areaClose) => (areaClose = v);
export const setSummaryParam = (v: typeof summaryParam) => (summaryParam = v);
export const setMeasureParam = (v: typeof measureParam) => (measureParam = v);
