// In short: Boundary stats, beside Inspect: pick a boundary, or draw or upload
// one, for its furthest points and centre in BC Albers, its area, perimeter,
// extents, elevations and slope, marked on the map and copied as a table.
/** The Map's page, its last part: the figures for a boundary.
 *
 *  The sums are lib/area-stats.ts's. A portal's own boundaries come measured
 *  from the build (config.boundaries' `stats`, from their full detail); an area
 *  drawn or uploaded is measured here. Elevations are always read here, from
 *  the terrain file the relief is drawn from, and come in a moment later. */
// Runs after this one: keep it the first import (see ./index.ts).
import './boundaries';
import * as maplibregl from 'maplibre-gl';
import { map } from './address';
import { boundaryFocus, boundaryOn } from './colours';
import { config, protocol } from './setup';
import { say } from './here';
import { areaHeard, mapArea } from './area';
import { readAreaFile } from '../lib/area-file';
import { boundaryStats, groundStats, type BoundaryStats, type GroundStats, type Spot } from '../lib/area-stats';
import { distance } from '../lib/measure';
import { outlineOf } from '../lib/outlines';
import type { Shape } from '../../shared/lib/area-count';
import { forgetReader, readerFor } from '../../shared/lib/pmtiles';
import { abs, esc } from '../../shared/lib/save';

const button = document.getElementById('stats-btn')!;
const panel = document.getElementById('stats-menu')!;

/** Its shape not there yet for a boundary whose outline is still to come: its figures show first. */
type Subject = { name: string; shape?: Shape; stats: BoundaryStats };
/** What's picked: '' for nothing yet, `b:<id>`, 'drawn' or 'file'. */
let picked = '';
let uploaded: Subject | null = null;
let now: Subject | null = null;
/** Its elevations: being read, or not to be had. */
type Heights = GroundStats | 'reading' | 'none' | 'failed';
let heights: Heights = 'reading';
/** Drawing an area for this card: it opens again once the area is closed. */
let waiting = false;

const whole = (v: number) => Math.round(v).toLocaleString('en-CA');
const metres = (v: number) => `${whole(v)} m`;
const areaText = (ha: number) => (ha < 100 ? `${ha.toFixed(ha < 10 ? 2 : 1)} ha` : `${(ha / 100).toLocaleString('en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km²`);
const lngLat = ([lng, lat]: [number, number]) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

const subject = (): Subject | null => {
  if (picked === 'file') return uploaded;
  if (picked === 'drawn') {
    const shape = mapArea?.shape();
    return shape ? { name: mapArea!.name() || 'Area on the map', shape, stats: boundaryStats(shape) } : null;
  }
  return config.boundaries.find((b) => `b:${b.id}` === picked) ?? null;
};

// ---- What it says --------------------------------------------------------------
/** The figures, as rows of a name and a value: for the card and for Copy. */
const figures = ({ stats: s }: Subject): [string, string][] => [
  ['Area', areaText(s.ha)],
  ['Perimeter', distance(s.perimeter / 1000)],
  ['North to south', distance(s.northSouth / 1000)],
  ['East to west', distance(s.eastWest / 1000)],
  ...(typeof heights === 'object'
    ? ([
        ['Elevation', `${whole(heights.low)} to ${metres(heights.high)}`],
        ['Median elevation', metres(heights.median)],
        ['Mean slope', `${heights.slope.toFixed(1)}°`],
      ] as [string, string][])
    : []),
];
const spots = ({ stats: s }: Subject): { mark: string; name: string; spot: Spot }[] => [
  { mark: 'N', name: 'Northernmost', spot: s.north },
  { mark: 'E', name: 'Easternmost', spot: s.east },
  { mark: 'S', name: 'Southernmost', spot: s.south },
  { mark: 'W', name: 'Westernmost', spot: s.west },
  { mark: 'C', name: s.centre.inside ? 'Centre' : 'Centre (outside it)', spot: s.centre },
];
/** What the figures rest on, under them. */
const notes = () =>
  heights === 'reading' ? 'Reading elevations…'
  : heights === 'none' ? 'No elevations: it is too small, or outside the terrain file.'
  : heights === 'failed' ? "Couldn't read the elevations just now."
  : `Elevations are read every ${whole(heights.cell)} m, so a sharp summit can stand higher. Water counts at its surface.` +
    (heights.covered < 0.995 ? ` The terrain file covers ${Math.floor(heights.covered * 100)}% of this boundary.` : '');

function options() {
  const option = (v: string, name: string) => `<option value="${esc(v)}"${v === picked ? ' selected' : ''}>${esc(name)}</option>`;
  const folders = new Map<string, string[]>();
  for (const b of config.boundaries) {
    const f = b.folder ?? 'Boundaries';
    folders.set(f, [...(folders.get(f) ?? []), option(`b:${b.id}`, b.name)]);
  }
  return (
    (picked ? '' : '<option value="" selected>Pick a boundary</option>') +
    (mapArea?.shape() ? option('drawn', mapArea.name() || 'Area on the map') : '') +
    (uploaded ? option('file', uploaded.name) : '') +
    [...folders].map(([f, os]) => `<optgroup label="${esc(f)}">${os.join('')}</optgroup>`).join('')
  );
}

function render() {
  const s = now;
  // Drawn again when the elevations arrive: the reader's place kept.
  const held = panel.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
  const at = panel.scrollTop;
  panel.innerHTML =
    '<div class="stats-head"><p class="view-title">Boundary stats</p><button type="button" class="stats-x" data-key="x" aria-label="Close">×</button></div>' +
    `<select class="view-select" data-key="pick" aria-label="Boundary">${options()}</select>` +
    `<div class="stats-acts">${mapArea ? '<button type="button" data-key="draw">Draw</button>' : ''}<button type="button" data-key="upload">Upload</button>${s ? '<button type="button" data-key="copy">Copy</button>' : ''}</div>` +
    (s
      ? `<dl class="stats-figs">${figures(s).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` +
        `<p class="view-note" aria-live="polite">${notes()}</p>` +
        `<p class="view-title">${esc(s.stats.crs.name)} (${s.stats.crs.code})</p>` +
        '<p class="view-note">Easting, northing in metres, with latitude, longitude under them. Press one to go there.</p>' +
        spots(s)
          .map((p) => `<button type="button" class="stats-spot" data-key="${p.mark}"><b>${p.mark}</b><span>${p.name}</span><span>${whole(p.spot.x)}, ${whole(p.spot.y)}<small>${lngLat(p.spot.at)}</small></span></button>`)
          .join('') +
        (typeof heights === 'object' ? `<button type="button" class="stats-spot" data-key="H"><b>▲</b><span>Highest</span><span>${metres(heights.high)}<small>${lngLat(heights.highAt)}</small></span></button>` : '')
      : '<p class="view-note">Its furthest points and centre, area, extents and elevations. A file can be GeoJSON, KML or a zipped shapefile.</p>');
  panel.scrollTop = at;
  if (held) panel.querySelector<HTMLElement>(`[data-key="${held}"]`)?.focus({ preventScroll: true });
}

/** The figures as a Markdown table, which pastes into notes and reads as it is anywhere else. */
function table(s: Subject) {
  const { crs } = s.stats;
  const rows = spots(s).map((p) => `| ${p.name} | ${p.spot.x.toFixed(1)} | ${p.spot.y.toFixed(1)} | ${p.spot.at[1].toFixed(6)} | ${p.spot.at[0].toFixed(6)} |`);
  return [
    `**${s.name}**`,
    '',
    '| Measure | Value |',
    '| --- | --- |',
    ...figures(s).map(([k, v]) => `| ${k} | ${v} |`),
    ...(typeof heights === 'object' ? [`| Highest point (latitude, longitude) | ${lngLat(heights.highAt)} |`] : []),
    '',
    `| Point | Easting (${crs.code}) | Northing (${crs.code}) | Latitude | Longitude |`,
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

// ---- On the map -----------------------------------------------------------------
// Named as the boundaries' own layers are, so a veil (page/area.ts,
// page/boundaries.ts) stays under it.
const LINE = 'boundary-stats-line';
let marks: maplibregl.Marker[] = [];
function mark() {
  marks.forEach((m) => m.remove());
  marks = [];
  const data = { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: now?.shape ?? [] } } as GeoJSON.Feature;
  const src = map.getSource(LINE) as maplibregl.GeoJSONSource | undefined;
  if (src) src.setData(data);
  else if (now) {
    map.addSource(LINE, { type: 'geojson', data });
    map.addLayer({ id: LINE, type: 'line', source: LINE, layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 1.5, 'line-dasharray': [2, 1.5] } });
  }
  if (!now) return;
  // One corner can be two of them (the north and the west): one mark, NW.
  const all = new Map<string, { mark: string; at: [number, number] }>();
  for (const { mark: m, spot } of spots(now)) {
    const had = all.get(spot.at.join());
    if (!had) all.set(spot.at.join(), { mark: m, at: spot.at });
    else had.mark = m === 'S' ? m + had.mark : had.mark + m;
  }
  if (typeof heights === 'object') all.set('high', { mark: '▲', at: heights.highAt });
  marks = [...all.values()].map((p) => {
    const el = document.createElement('div');
    el.className = 'stats-mark';
    el.textContent = p.mark;
    return new maplibregl.Marker({ element: el }).setLngLat(p.at).addTo(map);
  });
}
function frame() {
  if (!now?.shape) return;
  const pts = now.shape.flatMap((p) => p[0]);
  const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
  for (const p of pts) b.extend(p);
  const wide = map.getContainer().clientWidth > 900;
  map.fitBounds(b, { padding: { top: 120, bottom: 80, left: wide ? 90 : 40, right: wide ? 420 : 40 }, duration: 700 });
}

// ---- Picking one -----------------------------------------------------------------
let reading: AbortController | null = null;
async function measure(framed: boolean) {
  reading?.abort();
  now = subject();
  if (!now) picked = '';
  heights = 'reading';
  render();
  mark();
  if (!now) return;
  const ask = (reading = new AbortController());
  const b = config.boundaries.find((x) => `b:${x.id}` === picked);
  let shape = now.shape;
  if (!shape && b) {
    shape = await outlineOf(b).catch(() => undefined);
    if (ask.signal.aborted) return;
    if (shape) mark();
  }
  if (!shape) {
    heights = 'failed';
    return render();
  }
  if (framed) frame();
  const file = readerFor(protocol, abs(config.terrain));
  let got: Heights;
  try {
    got = (await groundStats(shape, file, ask.signal)) ?? 'none';
  } catch (err) {
    if (ask.signal.aborted) return;
    console.warn('Elevations not read:', err);
    forgetReader(protocol, file);
    got = 'failed';
  }
  if (ask.signal.aborted) return;
  heights = got;
  render();
  mark();
}
function choose(v: string, framed = true) {
  picked = v;
  void measure(framed);
}

function show(on: boolean) {
  panel.hidden = !on;
  button.setAttribute('aria-expanded', String(on));
  if (!on) {
    reading?.abort();
    now = null;
    mark();
    return;
  }
  waiting = false;
  // First opened: the boundary the map is about, if there is one.
  const top = boundaryFocus.id || [...boundaryOn].pop();
  if (!picked) picked = top ? `b:${top}` : mapArea?.shape() ? 'drawn' : '';
  void measure(false);
  panel.querySelector('select')?.focus({ preventScroll: true });
}
button.addEventListener('click', () => show(!!panel.hidden));
// Another tool pressed (its card stands where this one does), or Advanced put away with this in it.
document.getElementById('map-side')!.addEventListener('click', (e) => {
  const other = (e.target as Element).closest('.pair-out button, #adv-btn');
  if (other && other !== button && !panel.hidden) show(false);
});
// Typing here is not a shortcut for the page under it.
panel.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') show(false), button.closest('.pair')?.querySelector<HTMLElement>('.pair-main')?.focus();
});

const file = document.createElement('input');
file.type = 'file';
file.accept = '.geojson,.json,.kml,.kmz,.zip';
file.hidden = true;
panel.after(file);
file.addEventListener('change', async () => {
  const f = file.files?.[0];
  file.value = '';
  if (!f) return;
  try {
    // In full: nothing here goes in a link, so nothing needs thinning.
    const { shape, name } = await readAreaFile(f, true);
    uploaded = { name, shape, stats: boundaryStats(shape) };
    if (panel.hidden) show(true);
    choose('file');
  } catch (err) {
    say(String((err as Error).message ?? err));
  }
});

panel.addEventListener('change', (e) => {
  if ((e.target as Element).matches('select')) choose((e.target as HTMLSelectElement).value);
});
panel.addEventListener('click', async (e) => {
  const key = (e.target as Element).closest<HTMLElement>('button[data-key]')?.dataset.key;
  if (!key) return;
  if (key === 'x') return show(false);
  if (key === 'upload') return file.click();
  if (key === 'draw') {
    show(false);
    waiting = true;
    return mapArea!.draw();
  }
  if (!now) return;
  if (key === 'copy') {
    try {
      await navigator.clipboard.writeText(table(now));
      say('Copied as a table.');
    } catch {
      say("The browser wouldn't let it be copied.");
    }
    return;
  }
  const at = key === 'H' ? (typeof heights === 'object' ? heights.highAt : null) : spots(now).find((p) => p.mark === key)?.spot.at;
  if (at) map.flyTo({ center: at, zoom: Math.max(map.getZoom(), 13) });
});

// The area on the map changed: finished being drawn for this card, or a corner
// moved while its figures are up (measured a moment after the last move).
let again = 0;
areaHeard.add(() => {
  if (waiting && !mapArea!.drawing()) {
    waiting = false;
    if (mapArea!.shape()) {
      picked = 'drawn';
      show(true);
    }
    return;
  }
  if (panel.hidden || picked !== 'drawn') return;
  clearTimeout(again);
  again = window.setTimeout(() => !panel.hidden && picked === 'drawn' && void measure(false), 300);
});
