// In short: Drawing or uploading an area and opening its report beside the map.
/** The Map's page, part 18 of 19: an area, and its report.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { mapPage, showSave } from './save';
import { quietly, track } from '../../shared/lib/track';
import * as maplibregl from 'maplibre-gl';
import { decodeShape, encodeShape, areaTool } from '../lib/area';
import { config } from './setup';
import { areaClose, areaName, areaParam, saveAddress, setAreaClose, setAreaName, setAreaParam } from './colours';
import { map } from './address';
import { onOrder, state } from './layers';
import { setLayer } from './lens';
import { setOpacity } from './legend';
import { search } from './landing';
import { say } from './here';
import { inspect, inspecting, ruler } from './tools';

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
/** The Summary (the Summary button): the report's short form, for what's on
 *  screen, counted again as the map moves. */
let summary = false;
const reportSrc = (area: string, name: string) =>
  `${config.report}#area=${encodeURIComponent(area)}${name ? `&name=${encodeURIComponent(name)}` : ''}${reportTargets ? `&t=${encodeURIComponent(reportTargets)}` : ''}&embed=1${summary ? '&brief=1' : ''}`;
/** The map's frame round the area, in the room the panel leaves. */
function fitArea(area: string) {
  const pts = decodeShape(area).flatMap((p) => p[0]);
  if (pts.length < 3) return;
  const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
  for (const p of pts) b.extend(p);
  map.fitBounds(b, { padding: { top: 70, bottom: 70, left: 90, right: 90 }, duration: 700, maxZoom: 14 });
}
function openReport(area: string, name: string) {
  if (area + name !== reportFor + reportName) {
    reportFor = area;
    reportName = name;
    reportFrame.src = reportSrc(area, name);
    track('map_report_made');
  }
  areaClose();
  search.close();
  if (analysis.hidden) {
    analysis.hidden = false;
    mapPage.classList.add('analysing');
    map.resize();
  }
  // The Summary is of the view: the map stays where the reader put it.
  if (!summary) fitArea(area);
  reportFrame.focus();
}
/** What's on screen, as an area: the map's bounds (on a tilted map, the
 *  ground it shows, to the horizon). */
const viewArea = () => {
  const b = map.getBounds();
  const w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
  return encodeShape([[[[w, s], [e, s], [e, n], [w, n], [w, s]]]]);
};
let viewRecount = 0;
function openSummary() {
  summary = true;
  document.getElementById('summary-btn')?.setAttribute('aria-pressed', 'true');
  reportFor = '';
  openReport(viewArea(), 'This view');
  track('map_summary');
}
map.on('moveend', () => {
  if (!summary || analysis.hidden) return;
  clearTimeout(viewRecount);
  viewRecount = window.setTimeout(() => {
    const now = viewArea();
    if (now === reportFor) return;
    reportFor = now;
    reportFrame.src = reportSrc(now, 'This view');
  }, 700);
});
document.getElementById('summary-btn')?.addEventListener('click', () => (summary && !analysis.hidden ? closeReport() : openSummary()));
function closeReport() {
  if (analysis.hidden) return;
  summary = false;
  document.getElementById('summary-btn')?.setAttribute('aria-pressed', 'false');
  analysis.hidden = true;
  mapPage.classList.remove('analysing');
  map.resize();
  showForReport(null);
}
/** The analysis's layers on the map, bottom first, the one `over` them at
 *  half strength to see through; null puts back what was on before. */
function showForReport(ask: { layers: string[]; over: string[] } | null) {
  quietly(() => showForReportQuietly(ask));
}
function showForReportQuietly(ask: { layers: string[]; over: string[] } | null) {
  const known = (id: string) => state.has(id);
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
  if (d.close) closeReport();
  // Full report, from the Summary: the area stays the view, framed no more.
  if (d.brief === false) summary = false;
  if (d.show) showForReport(d.show);
  if (typeof d.targets === 'string') reportTargets = d.targets;
});
// The report's X, heard here as well: the frame is the site's own page, so
// its clicks can be listened to directly. Messages alone weren't always
// heard (reported from Safari).
reportFrame.addEventListener('load', () => {
  try {
    reportFrame.contentDocument?.addEventListener('click', (e) => (e.target as Element).closest?.('#r-close') && closeReport());
  } catch {
    // Not the site's own page (it can't be): the message does it.
  }
});
addEventListener('keydown', (e: KeyboardEvent) => e.key === 'Escape' && !analysis.hidden && !(e.target as Element).closest?.('input, textarea, [contenteditable]') && closeReport());
/** The area moved while it's being analysed: counted again, a moment
 *  after the last change. */
let recount = 0;
function areaChanged() {
  saveAddress();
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
  }, 600);
}

// ---- The area -------------------------------------------------------------
// Plain version: Draw an area on the map for a report on it (lib/area.ts).
// Opening it puts the other menus and the inspector away; the area is kept
// in the address, so a link opens it again.
if (config.grid && config.report) {
  const area = areaTool(map, document.getElementById('area-btn')!, document.getElementById('area-menu')!, {
    study: config.study,
    grid: config.grid,
    say,
    changed: areaChanged,
    report: openReport,
    boundaries: config.boundaries,
    opening: () => {
      search.close();
      showSave(false);
      if (inspecting) inspect(false);
      ruler.stop();
    },
  });
  setAreaParam(area.param);
  setAreaName(area.name);
  setAreaClose(area.close);
  const h = new URLSearchParams(location.hash.slice(1));
  area.load(h.get('area'), h.get('name'));
  // A link to a boundary's report (#pick=squamish-estuary&report), as a
  // story's last card gives: the boundary picked and its report opened.
  const picked = h.get('pick');
  if (picked && area.pick(picked) && h.has('report')) {
    const go = () => openReport(areaParam(), areaName());
    if (map.loaded()) go();
    else map.once('load', go);
  }
} else document.getElementById('area-wrap')!.hidden = true;
