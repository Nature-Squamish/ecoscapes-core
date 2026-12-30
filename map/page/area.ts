// In short: Drawing or uploading an area and opening its report beside the map.
/** The Map's page, part 18 of 19: an area, and its report.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { mapPage, setClassesIn, showSave } from './save';
import { quietly, track } from '../../shared/lib/track';
import * as maplibregl from 'maplibre-gl';
import { decodeShape, areaTool } from '../lib/area';
import { config } from './setup';
import { areaClose, areaName, areaParam, saveAddress, setAreaClose, setAreaName, setAreaParam, setSummaryParam } from './colours';
import { setPaneShape } from './compare';
import { map } from './address';
import { onOrder, state } from './layers';
import { setLayer } from './lens';
import { setOpacity, showDocs } from './legend';
import { search } from './landing';
import { say } from './here';
import { comment, inspect, inspecting, ruler } from './tools';
import { classTable, ground } from '../../shared/story/chart';
import { exportCharts } from '../lib/dashboard-png';
import { chooserHtml, dashboardHtml, type DashArea, type DashLayer, type DashView } from '../lib/dashboard';
import { openReportsDialog, PRESETS, type ReportChoice } from '../lib/reports-dialog';
import { openAreaDialog } from '../lib/area-dialog';
import { countAll, type Shape, type Source } from '../../shared/lib/area-count';
import { boundaryStats, groundStats } from '../lib/area-stats';
import { forgetReader, readerFor } from '../../shared/lib/pmtiles';
import { abs } from '../../shared/lib/save';
import { keepUnder, outlineOf } from '../lib/outlines';
import { only, relook, shownKey, specOf, toggleOnly } from './colours';
import { protocol, type Layer } from './setup';
import { splitProtocol, splits } from '../../ecoprofile/lib/split';
import type { SplitAsk } from '../../ecoprofile/lib/render';

// ---- Analysing an area ------------------------------------------------------
// Plain version: Make the report docks the analysis at the right of the
// screen and moves the map over. Opening one of its sections shows that
// section's layers on the map (the layers that were on put by, and back
// when it closes), framed on the area. Moving a corner of the area counts
// it again. Its targets, if the reader changes them, stay with it.
const analysis = document.getElementById('analysis')!;
const reportFrame = document.getElementById('report-frame') as HTMLIFrameElement;
let reportFor = '';
let reportName = '';
/** The reader's targets, from the panel: kept when the area changes. */
let reportTargets = '';
/** The layers on before the analysis showed its own, to put back. */
let beforeReport: string[] | null = null;
let reportShown: string[] = [];
let reportOpacity = new Map<string, number>();
/** The report on show: the portal's own (30x30), or Everything We Know (/ecoprofile/everything/), cut to some of its layers and named. */
type Variant = { layers: string[]; title: string } | null;
let reportVariant: Variant = null;
const variantKey = () => (reportVariant ? `${reportVariant.title}|${reportVariant.layers.join(',')}` : '');
const reportSrc = (area: string, name: string) =>
  `${reportVariant ? `${config.report.replace(/\/?$/, '/')}everything/` : config.report}#area=${encodeURIComponent(area)}${name ? `&name=${encodeURIComponent(name)}` : ''}` +
  (reportVariant ? `${reportVariant.layers.length ? `&layers=${reportVariant.layers.join(',')}` : ''}&title=${encodeURIComponent(reportVariant.title)}` : reportTargets ? `&t=${encodeURIComponent(reportTargets)}` : '') +
  '&embed=1';
// ---- Focus: the map faded to dark outside the area ---------------------------------
// While a report is open, everything outside its area is veiled (as the Boundaries
// dialog's Focus does for a boundary), for contrast. The report's Focus button turns
// it off and on (kept in this browser).
const VEIL = 'area-veil';
const FOCUS_KEY = 'ecoscapes:report-focus';
const focusOn = () => {
  try { return localStorage.getItem(FOCUS_KEY) !== 'off'; } catch { return true; }
};
const WORLD = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
/** The report's veil: over all but `area` (an encoded shape); none for '' or with Focus off. */
const veil = (area: string) => veilOver(area && focusOn() ? decodeShape(area) : null);
/** The veil over all but `shape`, on the page's map and the compare's; none for null. */
function veilOver(shape: Shape | null) {
  quietly(() => {
    if (!shape || !shape.length) {
      setPaneShape('area-veil', null);
      if (map.getLayer(VEIL)) map.removeLayer(VEIL);
      if (map.getSource(VEIL)) map.removeSource(VEIL);
      return;
    }
    // The area's outer edges are the holes; an island in it is a veil again.
    const coordinates = [[WORLD, ...shape.map((p) => p[0])], ...shape.flatMap((p) => p.slice(1)).map((h) => [h])];
    setPaneShape('area-veil', coordinates);
    const data = { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates } } as GeoJSON.Feature;
    const src = map.getSource(VEIL) as maplibregl.GeoJSONSource | undefined;
    if (src) return src.setData(data);
    map.addSource(VEIL, { type: 'geojson', data });
    map.addLayer({ id: VEIL, type: 'fill', source: VEIL, paint: { 'fill-color': '#02070b', 'fill-opacity': 0.78 } }, map.getLayer('area-fill') ? 'area-fill' : undefined);
  });
}
// A layer switched on later goes above it; put it back under the area's own outline.
map.on('styledata', () => {
  if (map.getLayer(VEIL)) keepUnder(map, VEIL, map.getLayer('area-fill') ? 'area-fill' : undefined);
});
/** The map's frame round the area, in the room the panel leaves. */
function fitArea(area: string) {
  const pts = decodeShape(area).flatMap((p) => p[0]);
  if (pts.length < 3) return;
  const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
  for (const p of pts) b.extend(p);
  // To the area's own edges: a parcel fills the room the panel leaves (a whole district still stops at its size).
  map.fitBounds(b, { padding: { top: 50, bottom: 50, left: 50, right: 50 }, duration: 700, maxZoom: 18 });
}
/** A report asked for and not yet counted, for how it ends. */
let counting = false;
const reportEnded = (result: 'finished' | 'failed' | 'closed while loading') => {
  if (!counting) return;
  counting = false;
  track('map_report', { result });
};
function openReport(area: string, name: string, variant: Variant = null) {
  const was = variantKey();
  reportVariant = variant;
  if (area + name !== reportFor + reportName || variantKey() !== was) {
    reportFor = area;
    reportName = name;
    reportFrame.src = reportSrc(area, name);
    track('map_report_made');
    counting = true;
  }
  veil(area);
  areaClose();
  search.close();
  if (analysis.hidden) {
    analysis.hidden = false;
    mapPage.classList.add('analysing');
    map.resize();
  }
  fitArea(area);
  reportFrame.focus();
  showAreaClear();
}
// ---- The dashboard ---------------------------------------------------------------
// The Summary button: a small box of figures for what's on screen, a
// boundary or an area drawn for it -- the ground there and, for the maps on,
// their biggest classes -- counted from the layers' area samples (as a
// story's chart is), again as the map moves or the maps change. Not the
// report: that is the long form.
const dash = document.getElementById('dash');
const dashBtn = document.getElementById('summary-btn');
const dashSources = new Map<string, Source>();
const dashSource = (l: Layer): Source => {
  let s = dashSources.get(l.id);
  if (!s) {
    const pm = readerFor(protocol, abs(l.src));
    const made: Source = {
      sample: (l as unknown as { sample: Source['sample'] }).sample,
      tile: async (x, y) => {
        try {
          return (await pm.getZxy(12, x, y))?.data ?? null;
        } catch (err) {
          if (dashSources.get(l.id) === made) dashSources.delete(l.id);
          forgetReader(protocol, pm);
          throw err;
        }
      },
    };
    dashSources.set(l.id, (s = made));
  }
  return s;
};
/** What's on screen, as a shape: the map's edges on the ground. */
const onScreen = (): Shape => {
  const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight;
  const pts = [[0, 0], [w / 2, 0], [w, 0], [w, h / 2], [w, h], [w / 2, h], [0, h], [0, h / 2]].map(([x, y]) => map.unproject([x, y]).toArray() as [number, number]);
  return [[[...pts, pts[0]]]];
};
let dashOpen = false;
let dashAsk = 0;
let dashWas = '';
let dashChoosing = false;
/** What the dashboard last counted, for Export as PNG. */
let dashNow: { layers: DashLayer[]; area: number } = { layers: [], area: 0 };
/** Bars or a pie, as the reader last had it. */
let dashView: DashView = (() => { try { return localStorage.getItem('ecoscapes:dashboard-view') === 'pie' ? 'pie' : 'bars'; } catch { return 'bars'; } })();
const DASH = 'ecoscapes:dashboard';
/** The most indicators at once: each ticked is a map on too. */
const MOST = 12;
/** Indicators the reader chose, kept; none chosen yet, the maps that are on. */
let dashChosen: string[] | null = (() => {
  try { return JSON.parse(localStorage.getItem(DASH) ?? 'null'); } catch { return null; }
})();
const countable = (l: Layer) => (l.kind === 'classes' || l.kind === 'categories') && !!(l as unknown as { sample?: unknown }).sample && !l.stream;
/** What a report can count besides: a continuous map too, by its legend's bands. */
const reportable = (l: Layer) => countable(l) || (l.kind === 'continuous' && !!(l as unknown as { sample?: unknown }).sample && !l.stream);
const dashLayers = () => {
  const ids = dashChosen ?? onOrder.filter((id) => state.get(id)?.on).slice(-MOST).reverse();
  return ids.map((id) => config.layers.find((l) => l.id === id)!).filter((l) => l && countable(l));
};
/** The area: this view, a preset boundary, or the one drawn. */
let dashAt = 'view';
const areaOptions = (): DashArea[] => [
  { value: 'view', label: 'This view' },
  ...config.boundaries.map((b) => ({ value: `b:${b.id}`, label: b.name, group: b.folder })),
  ...(areaParam() ? [{ value: 'drawn', label: areaName() || 'Area I drew' }] : []),
  { value: 'draw', label: 'Draw an area…' },
];
const dashShape = async (): Promise<Shape> => {
  if (dashAt === 'drawn' && areaParam()) return decodeShape(areaParam());
  const b = config.boundaries.find((x) => `b:${x.id}` === dashAt);
  return b ? outlineOf(b) : onScreen();
};
/** The Summary's area measured as Boundary stats does (page/boundary-stats.ts), for its PDF: none for the view, which has
 *  no boundary. Without its elevations if they can't be read in 20 seconds. */
async function dashStats(shape: Shape) {
  if (dashAt === 'view') return undefined;
  const of = config.boundaries.find((b) => `b:${b.id}` === dashAt)?.stats ?? boundaryStats(shape);
  const file = readerFor(protocol, abs(config.terrain));
  try {
    return { of, heights: (await groundStats(shape, file, AbortSignal.timeout(20000))) ?? ('none' as const) };
  } catch (err) {
    console.warn('Elevations not read:', err);
    forgetReader(protocol, file);
    return { of, heights: 'failed' as const };
  }
}
/** The area outlined on the map while it isn't the view. */
const OUTLINE = 'dash-area';
function outline(shape: Shape | null) {
  setPaneShape('dash-area', shape);
  const data = { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: shape ?? [] } } as GeoJSON.Feature;
  const src = map.getSource(OUTLINE) as maplibregl.GeoJSONSource | undefined;
  if (src) return src.setData(data);
  if (!shape) return;
  map.addSource(OUTLINE, { type: 'geojson', data });
  map.addLayer({ id: OUTLINE, type: 'line', source: OUTLINE, paint: { 'line-color': '#fdd205', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
}
/** Focus: the map darkened outside the Summary's area, as the report's does. Off until asked for. */
let dashFocus = false;
/** For its button: null while there's no area to focus on. */
const dashFocusNow = () => (dashAt === 'view' || (dashAt === 'drawn' && !areaParam()) ? null : dashFocus);
/** For its Edit button: null but for an area drawn by its corners. */
const dashEditNow = () => (dashAt === 'drawn' ? (mapArea?.editing() ?? null) : null);
async function dashVeil() {
  // A report open has the veil as it wants it.
  if (!analysis.hidden) return;
  if (!dashOpen || !dashFocusNow()) return veilOver(null);
  const at = dashAt;
  const shape = await dashShape().catch(() => null);
  if (at === dashAt && dashOpen && dashFocusNow() && analysis.hidden) veilOver(shape);
}
/** The Summary for the address, so a link opens it as it is: summary=drawn (or view, or b:<a boundary's id>), and
 *  what was chosen in it. Without indicators=, they are the maps that are on. */
const summaryAddress = () =>
  !dashOpen
    ? ''
    : [`summary=${encodeURIComponent(dashAt)}`, dashChosen ? `indicators=${dashLayers().map((l) => l.id).join(',')}` : '', dashView === 'pie' ? 'charts=pie' : '', dashFocus ? 'dim=1' : ''].filter(Boolean).join('&');
setSummaryParam(summaryAddress);
async function drawDash() {
  if (!dash || !dashOpen || dashChoosing) return;
  const ask = ++dashAsk;
  const ls = dashLayers();
  dashWas = dashSig();
  saveAddress();
  try {
    const shape = await dashShape();
    if (ask !== dashAsk) return;
    const within = [config.study, shape];
    const done: DashLayer[] = [];
    let area = 0;
    for (const l of ls) {
      const counts = await countAll([dashSource(l)], within);
      area = counts.area;
      done.push({ id: l.id, layer: { ...specOf(l.id, false), name: l.name, kind: l.kind, source: l.source }, key: shownKey(l.id, l.legend), counts, picked: only.get(l.id) ?? new Set(), doc: config.docs.ids.includes(l.id) });
    }
    // No maps to count: the ground alone, on any countable map's grid (they share one).
    const any = ls.length ? undefined : config.layers.find(countable);
    if (any) area = (await countAll([dashSource(any)], within)).area;
    if (ask !== dashAsk) return;
    dashNow = { layers: done, area };
    dash.innerHTML = dashboardHtml(areaOptions(), dashAt, area, done, dashChosen ? 'None of those can be counted here.' : 'Choose some indicators to measure.', dashView, dashFocusNow(), dashEditNow());
  } catch (err) {
    console.warn('Dashboard not counted:', err);
    if (ask === dashAsk) dash.innerHTML = dashboardHtml(areaOptions(), dashAt, 0, [], "Couldn't count this just now.", dashView, dashFocusNow(), dashEditNow());
  }
}
// For a saved picture of each layer (page/save.ts): the classes on its map, or only in the area when it's in Focus.
const dashFocused = () => dashOpen && !!dashFocusNow() && !!analysis.hidden;
setClassesIn({
  focused: dashFocused,
  of: async (id, box) => {
    const l = config.layers.find((x) => x.id === id);
    if (!l || !countable(l)) return null;
    const { ha } = await countAll([dashSource(l)], dashFocused() ? [box, await dashShape()] : [box]);
    const row = classTable({ ...specOf(id, false), name: l.name, kind: l.kind });
    const key = shownKey(id, l.legend);
    const there = new Set<string>();
    for (let b = 1; b < 256; b++) if (ha[b] > 0 && row[b] >= 0) there.add(key[row[b]].label);
    return there;
  },
});
/** What the dashboard was counted from, to see when it should count again. */
const dashSig = () => `${dashAt}|${areaParam()}|` + dashLayers().map((l) => `${l.id}:${shownKey(l.id, l.legend).map((k) => k.colour).join('')}`).join('|');
/** A phone: the dashboard is a page under a Map | Dashboard tab. */
const phone = matchMedia('(max-width: 56.24rem)');
const viewTabs = document.getElementById('view-tabs');
/** The Summary shrunk to its first line, its figures kept; not on a phone, where it's a page. */
const shrinkDash = (on: boolean) => dash?.classList.toggle('mini', on && !phone.matches);
// Another tool of the column's opened: the Summary shrinks to leave it room (not for the zoom and the like, which open nothing).
document.getElementById('map-side')?.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button[aria-controls], button[aria-haspopup], .pair-out button');
  if (b && dashOpen && b.id !== 'summary-btn') shrinkDash(true);
});
const setDash = (on: boolean) => {
  dashOpen = on;
  shrinkDash(false);
  viewTabs?.querySelectorAll<HTMLElement>('[data-tab="map"], [data-tab="dash"]').forEach((t) => t.setAttribute('aria-selected', String((t.dataset.tab === 'dash') === on)));
  if (!on) document.querySelector<HTMLElement>('.dash-tip')!.hidden = true;
  dashChoosing = false;
  if (dash) dash.hidden = !on;
  dashBtn?.setAttribute('aria-pressed', String(on));
  if (!on) {
    outline(null);
    mapArea?.edit(false);
  }
  if (on) {
    track('map_summary');
    dash!.innerHTML = dashboardHtml(areaOptions(), dashAt, 0, [], 'Counting…', dashView, dashFocusNow(), dashEditNow());
    drawDash();
  }
  void dashVeil();
  saveAddress();
};
/** Drawing for the Summary: once drawn, its figures, not the report's dialog. */
let forSummary = false;
/** The area drawn for the Summary: the dashboard on it (opened again on a phone, where it was put away to draw). */
function summariseDrawn() {
  forSummary = false;
  dashAt = 'drawn';
  if (!dashOpen) dashBtn?.click();
  void chooseDashArea('drawn');
}
/** The area chosen: the map framed on a boundary, outlined; Draw starts drawing one, for the Summary alone. */
async function chooseDashArea(v: string, frame = true) {
  if (v === 'draw') {
    // A phone: back to the map to draw on it.
    if (phone.matches) setDash(false);
    // A report still open is put away: its area is about to be drawn over.
    closeReport();
    mapArea?.setName('');
    mapArea?.draw();
    forSummary = true;
    return void drawDash();
  }
  if (v !== 'drawn') mapArea?.edit(false);
  dashAt = v;
  void drawDash();
  void dashVeil();
  // None if its outline doesn't come: the dashboard says so.
  const shape = v === 'view' ? null : await dashShape().catch(() => null);
  // Another area chosen, or the dashboard closed, while it was coming.
  if (dashAt !== v || !dashOpen) return;
  // One drawn has its own outline, which follows its corners as they're dragged.
  outline(v === 'drawn' ? null : shape);
  if (shape && frame) {
    const pts = shape.flatMap((p) => p[0]);
    const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
    for (const p of pts) b.extend(p);
    map.fitBounds(b, { padding: { top: 80, bottom: 80, left: 90, right: 380 }, duration: 700 });
  }
}
function openChooser() {
  dashChoosing = true;
  const chosen = new Set(dashChosen ?? dashLayers().map((l) => l.id));
  const name = (id: string) => config.themes.find((t) => t.id === id)?.name ?? 'Other';
  dash!.innerHTML = chooserHtml(
    config.layers.filter(countable).map((l) => ({ id: l.id, name: l.name, group: name(l.theme) })),
    chosen,
    MOST,
  );
}
let dashTimer = 0;
map.on('moveend', () => {
  if (!dashOpen) return;
  clearTimeout(dashTimer);
  dashTimer = window.setTimeout(drawDash, 300);
});
// The maps on changed (no event for it): looked for now and then while it's open.
setInterval(() => dashOpen && dashSig() !== dashWas && drawDash(), 800);
// A phone: Summary opens the Dashboard tab, as pressing the tab does (the other tabs step aside for it); back to the Map tab if it's open.
dashBtn?.addEventListener('click', () => {
  const tab = phone.matches ? viewTabs?.querySelector<HTMLElement>(`[data-tab="${dashOpen ? 'map' : 'dash'}"]`) : null;
  if (tab) tab.click();
  // Shrunk: opened out again, not closed.
  else if (dashOpen && dash?.classList.contains('mini')) shrinkDash(false);
  else setDash(!dashOpen);
});
viewTabs?.addEventListener('click', (e) => {
  const t = (e.target as Element).closest<HTMLElement>('[data-tab]');
  // Learn is landing.ts's; the dashboard page only steps aside for it.
  if (t) setDash(t.dataset.tab === 'dash');
});
/** Focus put on by the pizza, not by the reader: off again when they leave it. */
let pizzaFocus = false;
// Pizza chosen: Focus comes on with it, if the Summary has an area to focus on; its button still turns it off.
// Caught on the way down, before compare.ts has marked the new mode.
document.getElementById('cmp-bar')?.addEventListener(
  'click',
  (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-mode]');
    if (!b || b.getAttribute('aria-pressed') === 'true') return;
    const pizza = b.dataset.mode === 'swipe' && !!b.closest('.cmp-bar.multi');
    if (pizza ? !dashOpen || dashFocusNow() !== false : !pizzaFocus) return;
    dashFocus = pizzaFocus = pizza;
    void dashVeil();
    void drawDash();
  },
  true,
);
dash?.addEventListener('click', (e) => {
  const t = e.target as Element;
  if (t.closest('[data-dash-x]')) return setDash(false);
  if (t.closest('[data-dash-mini]')) return void shrinkDash(!dash.classList.contains('mini'));
  // Shrunk, a click on the bar itself opens it.
  if (dash.classList.contains('mini') && !t.closest('select, button')) return void shrinkDash(false);
  const gone = t.closest<HTMLElement>('[data-dash-remove]');
  if (gone) {
    // Off the dashboard only: the map itself stays as it is.
    dashChosen = (dashChosen ?? dashLayers().map((l) => l.id)).filter((id) => id !== gone.dataset.dashRemove);
    try { localStorage.setItem(DASH, JSON.stringify(dashChosen)); } catch { /* private mode */ }
    return void drawDash();
  }
  const paper = t.closest<HTMLButtonElement>('[data-dash-pdf]');
  if (paper && dashNow.layers.length) {
    paper.disabled = true;
    const was = paper.textContent;
    paper.textContent = 'Making the PDF…';
    const where = dashAt === 'view' ? 'The view on the map' : areaOptions().find((a) => a.value === dashAt)?.label ?? 'The view on the map';
    const { layers, area } = dashNow;
    Promise.all([import('../lib/summary-pdf'), dashShape().then(async (shape) => ({ shape, stats: await dashStats(shape) }))])
      .then(([{ summaryPdf }, { shape, stats }]) => summaryPdf(layers.map((l) => ({ ...l, about: config.layers.find((x) => x.id === l.id)?.about })), { where, area, view: dashView, logo: config.logo, shape, stats, edge: dashAt !== 'view', map: { basemap: abs(config.basemap), glyphs: abs(config.glyphs), terrain: abs(config.terrain), limit: config.limit } }))
      .catch((err) => {
        console.warn('Summary PDF not made:', err);
        say("Couldn't make the PDF just now. Try again.");
      })
      .finally(() => ((paper.disabled = false), (paper.textContent = was)));
    track('map_summary_pdf');
    return;
  }
  const out = t.closest<HTMLButtonElement>('[data-dash-export]');
  if (out && dashNow.layers.length) {
    out.disabled = true;
    const was = out.textContent;
    out.textContent = 'Saving…';
    const where = areaOptions().find((a) => a.value === dashAt)?.label ?? 'This view';
    const bg = `rgb(${getComputedStyle(dash!).getPropertyValue('--glass').trim() || '8, 18, 28'})`;
    exportCharts(dashNow.layers, { where, size: `${ground(dashNow.area)} of ground`, view: dashView, logo: config.logo, bg })
      .catch((err) => console.warn('Dashboard not exported:', err))
      .finally(() => ((out.disabled = false), (out.textContent = was)));
    track('map_dashboard_export');
    return;
  }
  const about = t.closest<HTMLElement>('[data-doc]');
  if (about) return void showDocs(about.dataset.doc!, about.dataset.name ?? '');
  const v = t.closest<HTMLElement>('[data-dash-view]');
  if (v) {
    dashView = v.dataset.dashView === 'pie' ? 'pie' : 'bars';
    try { localStorage.setItem('ecoscapes:dashboard-view', dashView); } catch { /* private mode */ }
    return void drawDash();
  }
  if (t.closest('[data-dash-focus]')) {
    dashFocus = !dashFocus;
    pizzaFocus = false;
    void dashVeil();
    return void drawDash();
  }
  if (t.closest('[data-dash-edit]')) {
    mapArea?.edit(!mapArea.editing());
    return void drawDash();
  }
  if (t.closest('[data-dash-choose]')) return openChooser();
  if (t.closest('[data-dash-done]')) {
    dashChoosing = false;
    return void drawDash();
  }
  // A bar: that class picked out on the map (its map put on if it isn't).
  const bar = t.closest<HTMLElement>('button.dash-bar, path.dash-arc[data-label]');
  if (bar) {
    const id = bar.closest<HTMLElement>('[data-layer]')!.dataset.layer!;
    if (!state.get(id)?.on) setLayer(id, true);
    toggleOnly(id, bar.dataset.label!);
    const picked = only.get(id);
    bar.closest('.dash-map')!.classList.toggle('has-pick', !!picked?.size);
    bar.blur();
    bar.closest('.dash-map')!.querySelectorAll<HTMLElement>('button.dash-bar, path.dash-arc[data-label]').forEach((b) => b.setAttribute('aria-pressed', String(!!picked?.has(b.dataset.label!))));
  }
});
// A pie slice named when it's pointed at: a small tip by the pointer.
const tip = document.createElement('div');
tip.className = 'dash-tip';
tip.hidden = true;
document.body.append(tip);
dash?.addEventListener('pointermove', (e) => {
  const arc = (e.target as Element).closest<SVGElement>('.dash-arc');
  tip.hidden = !arc;
  if (!arc) return;
  tip.textContent = arc.getAttribute('data-tell') ?? '';
  tip.style.left = `${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)}px`;
  tip.style.top = `${e.clientY + 16}px`;
});
dash?.addEventListener('pointerleave', () => (tip.hidden = true));
dash?.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.matches('[data-dash-area]')) return chooseDashArea((t as unknown as HTMLSelectElement).value);
  if (!t.matches('.dash-pick input')) return;
  // Those that can still be counted: one kept from before that has gone takes no place.
  const now = new Set(dashLayers().map((l) => l.id));
  if (t.checked) now.add(t.value);
  else now.delete(t.value);
  if (now.size > MOST) {
    t.checked = false;
    now.delete(t.value);
    return say(`That's ${MOST}, the most at once. Untick one to add another.`);
  }
  dashChosen = [...now];
  // Ticked, its map is put on too; unticked, taken off. (Remove, on its card, leaves the map as it is.)
  if (!!state.get(t.value)?.on !== t.checked) setLayer(t.value, t.checked);
  try { localStorage.setItem(DASH, JSON.stringify(dashChosen)); } catch { /* private mode */ }
});
addEventListener('keydown', (e: KeyboardEvent) => e.key === 'Escape' && dashOpen && !(e.target as Element).closest?.('input, textarea, [contenteditable]') && setDash(false));
function closeReport() {
  reportEnded('closed while loading');
  if (analysis.hidden) return;
  analysis.hidden = true;
  // An export still being made in the report is given up: its area is gone.
  reportFrame.contentWindow?.postMessage({ ecoscapesCancel: true }, location.origin);
  mapPage.classList.remove('analysing');
  map.resize();
  veil('');
  void dashVeil();
  showForReport(null);
  showAreaClear();
}
/** The analysis's layers on the map, bottom first, the one `over` them at
 *  half strength to see through; null puts back what was on before. */
type ReportShow = { layers: string[]; over: string[]; part?: SplitAsk & { file: string; byFile: string } };
function showForReport(ask: ReportShow | null) {
  quietly(() => showForReportQuietly(ask));
  showPart(ask?.part);
}
/** The ground behind one figure of the report, alone: what its button asks for. */
let partSet = false;
function showPart(part?: ReportShow['part']) {
  if (map.getLayer('report-part')) map.removeLayer('report-part');
  if (map.getSource('report-part')) map.removeSource('report-part');
  if (!part) return;
  if (!partSet) maplibregl.addProtocol('pmsplit', splitProtocol(protocol) as unknown as maplibregl.AddProtocolAction);
  partSet = true;
  // A number of its own each time, so the map doesn't keep the last one's tiles.
  map.addSource('report-part', { type: 'raster', tiles: [`pmsplit://${splits.push(part) - 1}/{z}/{x}/{y}`], tileSize: 256, minzoom: 6, maxzoom: 12 });
  const names = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  map.addLayer({ id: 'report-part', type: 'raster', source: 'report-part', paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, names);
}
/** A report's bar pressed: the picks a layer had before, to put back. */
const reportPicks = new Map<string, Set<string> | undefined>();
/** Those classes of a layer alone (none: all of it), put on if it isn't. */
function pickForReport(id: string, labels: string[]) {
  if (!state.has(id) || config.layers.find((l) => l.id === id)?.stream?.together) return;
  if (!state.get(id)!.on) showForReport({ layers: [id], over: [] });
  if (!reportPicks.has(id)) reportPicks.set(id, only.has(id) ? new Set(only.get(id)) : undefined);
  if (labels.length) only.set(id, new Set(labels));
  else only.delete(id);
  relook(id);
}
function showForReportQuietly(ask: ReportShow | null) {
  const known = (id: string) => state.has(id);
  for (const [id, had] of reportPicks) {
    if (had) only.set(id, had);
    else only.delete(id);
    relook(id);
  }
  reportPicks.clear();
  for (const id of reportShown) if (state.get(id)!.on) setLayer(id, false);
  for (const [id, o] of reportOpacity) setOpacity(id, o);
  reportShown = [];
  reportOpacity = new Map();
  if (!ask) {
    for (const id of beforeReport ?? []) setLayer(id, true);
    beforeReport = null;
    return;
  }
  if (!beforeReport) {
    beforeReport = [...onOrder];
    for (const id of beforeReport) setLayer(id, false);
  }
  // Two at most: three or more on and the map compares them in its circle,
  // which isn't what's asked. Protected areas first of those `over`: each
  // section's question is how much of its layer they cover.
  const over = ask.over.filter(known).sort((a, b) => Number(b === __PROTECTED_LAYER__) - Number(a === __PROTECTED_LAYER__));
  const shown = [...ask.layers.filter(known), ...over].slice(0, 2);
  for (const id of shown) {
    setLayer(id, true);
    reportShown.push(id);
  }
  for (const id of over.filter((id) => shown.includes(id))) {
    reportOpacity.set(id, state.get(id)!.opacity);
    setOpacity(id, 0.5);
  }
  if (reportFor) fitArea(reportFor);
}
addEventListener('message', (e) => {
  if (e.origin !== location.origin || e.source !== reportFrame.contentWindow || !e.data?.ecoscapesReport) return;
  const d = e.data;
  if (d.counted !== undefined) reportEnded(d.counted ? 'finished' : 'failed');
  // The X takes the area off the map with it; Escape only closes.
  if (d.close) (d.remove ? removeReport : closeReport)();
  if (d.show) showForReport(d.show);
  if (d.info) showDocs(d.info.id, d.info.name);
  if (d.changeReport) changeReport();
  if (d.pick) pickForReport(d.pick.id, d.pick.labels);
  if (typeof d.targets === 'string') reportTargets = d.targets;
  if (typeof d.focus === 'boolean') veil(d.focus ? reportFor : '');
});
// The report's X and Change report, heard here as well: the frame is the site's own page, so
// its clicks can be listened to directly. Messages alone weren't always
// heard (reported from Safari).
reportFrame.addEventListener('load', () => {
  try {
    reportFrame.contentDocument?.addEventListener('click', (e) => {
      if ((e.target as Element).closest?.('#r-close')) removeReport();
      if ((e.target as Element).closest?.('#r-change')) changeReport();
    });
  } catch {
    // Not the site's own page (it can't be): the message does it.
  }
});
addEventListener('keydown', (e: KeyboardEvent) => e.key === 'Escape' && !analysis.hidden && !(e.target as Element).closest?.('input, textarea, [contenteditable]') && closeReport());
/** The area moved while it's being analysed: counted again, a moment
 *  after the last change. */
let recount = 0;
/** The Delete area button: there while an area is on the map. */
const areaClearBtn = document.getElementById('area-clear-btn');
const showAreaClear = () => {
  if (areaClearBtn) areaClearBtn.hidden = !areaParam();
};
/** The area tool, and who else hears its area change: for the tools after this one (page/boundary-stats.ts). None where the portal has no reports. */
export let mapArea: ReturnType<typeof areaTool> | null = null;
export const areaHeard = new Set<() => void>();
function areaChanged() {
  areaHeard.forEach((hear) => hear());
  setPaneShape('area-edge', areaParam() ? decodeShape(areaParam()) : null);
  void dashVeil();
  saveAddress();
  showAreaClear();
  if (analysis.hidden) return;
  clearTimeout(recount);
  recount = window.setTimeout(() => {
    const now = areaParam(), name = areaName();
    if (!now) return closeReport();
    if (now + name !== reportFor + reportName) {
      reportFor = now;
      reportName = name;
      reportFrame.src = reportSrc(now, name);
    }
    veil(now);
  }, 600);
}

/** The report the Area report dialog chose, for when its area is ready: the portal's 30x30 report, or a report
 *  from the layers' template (Everything We Know: all of it, a preset's layers or the custom ones). The dashboard
 *  is the quick look; these are the detailed reports. */
let pending: ReportChoice = { kind: 'preset', id: '30x30' };
/** The report panel's Change report: the reports again, for the area it's on. */
let changeReport = () => {};
/** The report panel's X: the report closed and its area taken off the map. */
let removeReport = () => {};
function makeReport(area: string, name: string) {
  const what = pending;
  pending = { kind: 'preset', id: '30x30' };
  if (what.kind === 'preset' && what.id === '30x30') return openReport(area, name);
  const preset = what.kind === 'preset' ? PRESETS.find((p) => p.id === what.id) : null;
  const can = config.layers.filter(reportable).map((l) => l.id);
  // An empty list is all of them.
  const layers = what.kind === 'custom' ? what.layers : preset?.all ? [] : (preset?.ids ?? []).filter((id) => can.includes(id));
  if (!layers.length && !preset?.all) return say("This portal doesn't have the layers for that report.");
  openReport(area, name, { layers, title: preset?.name ?? 'Custom report' });
}

// ---- The area -------------------------------------------------------------
// Plain version: Draw an area on the map for a report on it (lib/area.ts).
// Opening it puts the other menus and the inspector away; the area is kept
// in the address, so a link opens it again.
if (config.grid && config.report) {
  const indicators = () => config.layers.filter(reportable).map((l) => ({ id: l.id, name: l.name, about: l.about, doc: config.docs.ids.includes(l.id), group: config.themes.find((t) => t.id === l.theme)?.name ?? 'Other' }));
  /** The Area report button: the reports to pick from, then (the first put away) where. */
  const chooseReport = () =>
    openReportsDialog({
      indicators: indicators(),
      onInfo: showDocs,
      returnFocus: document.getElementById('area-btn'),
      choose: (report) => {
        pending = report;
        chooseArea();
      },
    });
  changeReport = () => {
    // Asked twice for one press (the click and the frame's message): opened once.
    if (document.getElementById('rd-title')) return;
    openReportsDialog({
      indicators: indicators(),
      onInfo: showDocs,
      action: 'Show report',
      choose: (report) => {
        pending = report;
        makeReport(reportFor, reportName);
      },
    });
  };
  /** Where the report is: a place to draw or upload, or one already there. */
  const chooseArea = () =>
    openAreaDialog({
      boundaries: config.boundaries,
      drawn: areaParam() ? areaName() || 'The area I drew' : undefined,
      named: areaName() || undefined,
      returnFocus: document.getElementById('area-btn'),
      back: chooseReport,
      choose: (at) => {
        if (at.at === 'draw' || at.at === 'upload') {
          // A report still open is put away: the new area's is made from the dialog.
          closeReport();
          forSummary = false;
          area.setName(at.name ?? '');
          return at.at === 'draw' ? area.draw() : area.upload();
        }
        if (at.at === 'boundary') return void area.pick(at.id).then((ok) => ok && area.reportNow());
        area.setName(at.name ?? '');
        area.reportNow();
      },
    });
  // On the landing's search, a chip beside its way straight in: the reports.
  document.querySelector('#explore .ex-ways')?.insertAdjacentHTML('beforeend', '<button class="ex-skip ex-reports" type="button" aria-haspopup="dialog">Reports</button>');
  document.querySelector('#explore .ex-reports')?.addEventListener('click', () => {
    search.close();
    chooseReport();
  });
  const area = areaTool(map, document.getElementById('area-btn')!, document.getElementById('area-menu')!, {
    study: config.study,
    grid: config.grid,
    say,
    changed: areaChanged,
    report: (a, n) => makeReport(a, n),
    ready: () => (forSummary ? summariseDrawn() : chooseArea()),
    boundaries: config.boundaries,
    // No area yet: the Area report button opens a dialog to pick or start one.
    empty: () => chooseReport(),
    opening: () => {
      search.close();
      showSave(false);
      if (inspecting) inspect(false);
      comment(false);
      ruler.stop();
    },
  });
  mapArea = area;
  setAreaParam(area.param);
  setAreaName(area.name);
  setAreaClose(area.close);
  removeReport = () => {
    area.clear();
    closeReport();
  };
  areaClearBtn?.addEventListener('click', removeReport);
  const h = new URLSearchParams(location.hash.slice(1));
  area.load(h.get('area'), h.get('name'));
  setPaneShape('area-edge', areaParam() ? decodeShape(areaParam()) : null);
  // A link with the Summary open: opened as it was, the map left where the link has it. What it
  // shows is the link's, not kept as this reader's own choice.
  const summary = h.get('summary');
  if (summary) {
    dashChosen = h.has('indicators') ? h.get('indicators')!.split(',').filter(Boolean).slice(0, MOST) : null;
    dashView = h.get('charts') === 'pie' ? 'pie' : 'bars';
    dashFocus = h.get('dim') === '1';
    dashAt = areaOptions().some((a) => a.value === summary && a.value !== 'draw') ? summary : 'view';
    const open = () => {
      if (dashOpen) return;
      search.close();
      dashBtn?.click();
      if (dashAt !== 'view') void chooseDashArea(dashAt, false);
    };
    if (map.loaded()) open();
    else map.once('load', open);
  }
  showAreaClear();
  // A link to a boundary's report (#pick=squamish-estuary&report), as a
  // story's last card gives: the boundary picked and its report opened.
  const picked = h.get('pick');
  if (picked) {
    // Heard now: 'load' comes once, and may have by the time the outline has.
    const loaded = new Promise<void>((r) => (map.loaded() ? r() : map.once('load', () => r())));
    void Promise.all([area.pick(picked), loaded]).then(([ok]) => ok && h.has('report') && openReport(areaParam(), areaName()));
  }
} else document.getElementById('area-wrap')!.hidden = true;
