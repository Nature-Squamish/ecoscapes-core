// In short: Everything a story page does in the browser: its map, the cards
// and the bar, the overview, charts, closer looks, arcs and the tour. Loaded
// by portal/HomePage.astro on a computer (and in the director) only: a phone
// gets a note instead, sending it to the mobile stories (posts), as a story's
// maps and data are too much for one.
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { PMTiles } from 'pmtiles';
import { forgetReader, pmtilesAction, pmtilesProtocol, readerFor } from '../shared/lib/pmtiles';
import { BASEMAPS, setStudyBase, studyStyle, type Basemap } from '../shared/lib/study-style';
import { addRelief, BASEMAP_CREDIT, EXAGGERATION } from '../shared/lib/terrain';
import { panoStage, type PanoSpot } from '../shared/story/pano';
import { areaOverlay, areaSpot, type AreaHow } from '../shared/story/area';
import type { Area } from '../shared/story/parse';
import { abs, downloadCanvas, settled, stamp } from '../shared/lib/save';
import { uiMenu } from '../shared/lib/ui-menu';
import { readView } from '../shared/story/read-view';
import { fetchAhead, switchCover, switchTo, uncover } from '../shared/story/mode-switch';
import { ICONS, MOVE_HTML, wireMove, wirePairs } from '../shared/lib/map-tools';
import { GOO_FILTER, GROUND_BUTTON } from '../shared/lib/map-tools-markup';
import { guide, type Ask } from '../shared/lib/guide';
import { nudger } from '../shared/lib/nudge';
import { helpFits, helpSeen, startHelp } from '../shared/lib/help-tour';
import { keepAwake } from '../shared/lib/keep-awake';
import { readLevel, setLevel, viewOfLevel, type Level } from '../shared/lib/reader';
import { nextSpeed, setSpeed, speedChosen, speedLabel } from '../shared/story/speed';
import { chooseVoice, inVoice, voiceChosen } from '../shared/story/voice';
import { keptNames, showNames } from '../shared/lib/map-names';
import { GOTO_ICON } from '../shared/lib/goto';
import { slideTips } from '../shared/lib/slide-tips';
import { contours } from '../shared/lib/contours';
import { putSatellite, satelliteShade, viewPanelHtml, wireViewPanel } from '../shared/lib/map-view';
import { drawSheet, grab as grabMap, screengrab, sheetAspect, shoot, type SheetInfo, type Shot as MapShot } from '../shared/lib/map-sheet';
import { entryOf, ownTable, themeColour, themeTable, toHex, valueProtocol, viewTiles } from '../shared/lib/value-tiles';
import { grey } from '../shared/lib/grey';
import type { mapLayers } from '../shared/lib/layers';
import { addStoryStream, isFilled, isPicture, opacityKey, partsHere, STREAM_FILL } from '../shared/lib/streams';
import { Graph, ROLE_COLOUR } from './lib/graph';
import type { Arc, Concept } from './lib/story';
import { atYear, mapStack, outlineStyle } from '../shared/story/map-stack';
import { COLOUR_SETS, PALETTES, splitLook } from '../shared/lib/palettes';
/** A ramp scheme's stops as hex, low to high (high to low, inverted). */
const rampOf = (look: string) => {
  const { id, inverted } = splitLook(look);
  const hex = PALETTES.find((x) => x.id === id)?.stops.map((c) => toHex(c));
  return hex && inverted ? hex.reverse() : hex;
};
import { openerOf, viewDue, type ViewAt } from '../shared/story/view-at';
import { between, flyover, placeOf, type Aim, type Flyover } from '../shared/story/flyover';
import { readConfig } from '../shared/story/views';
import { keptAddress } from '../shared/story/local-media';
import { applyDraft, introDraft, readResume, tellDirector, wordsInPlace } from '../shared/story/preview';
import { countAll, type Shape, type Source } from '../shared/lib/area-count';
import { barsOf, chartHtml, classTable, type ChartLayer } from '../shared/story/chart';
// rail lab: the story bar, key 0; the old line is key 1.
import { railLab } from '../shared/story/rail-lab';
import { findEntry, wireTags, type TagLayer } from '../shared/story/tags';
import { presentMode, type Shot, type Steer } from '../shared/story/present';
import { atLeave, pageId, track as send, trackError, trackOnce } from '../shared/lib/track';
import { openLayerPicker } from '../shared/lib/layer-picker';
import { openCommentBox } from '../shared/lib/comment-box';

/** A layer as the page has it; an outline (outlineLayers) has `outline` and no file of values. */
type Layer = ReturnType<typeof mapLayers>[number] & { outline?: { layer: string; colour: string; width: number; fields: { field: string; label: string }[] } };
type LngLat = [number, number];
type Shown = Area & { kind: 'act' | 'chapter' | 'section' | 'stop'; id: string; node: string; map: string | null; at?: [number, number, number]; pitch: number; bearing: number; orbit: boolean; orbitDir?: -1; centre?: boolean; lightbox?: boolean; chart: { id: string; view: boolean } | null; years: string | null; pano: { id: string; height?: number } | null; present?: string; coming?: string; notes: string };
/** Where the map looks for a thing told: its layer, place and tilt. */
type View = Area & { map: string | null; at?: [number, number, number]; pitch: number; bearing: number; pin?: [number, number]; orbit?: boolean; orbitDir?: -1; centre?: boolean; years?: string | null };
type Told = View & { name: string; html: string; anchor: string };
type Look = View & { name: string; html: string; present?: string; audio?: string; narration?: string; cues?: number[]; cues2?: number[]; layersAt?: { id: string; from: number; to: number; opacity?: number }[]; yearsAt?: { year: number; from: number; to: number }[]; legend?: { name: string; from: number; to: number; only?: true }[]; story?: false; lightbox?: true; tuck?: true; pins?: (Area & { name: string; html: string; present?: string; pin?: [number, number]; map?: string | null; tuck?: true })[] };
type Config = {
  /** Each layer's documentation Metadata table(s) and References, as safe HTML. */
  meta?: Record<string, { name: string; methods?: string[]; tables: [string, string][][]; refs: string[]; license?: [string, string][] }>;
  steps: Shown[];
  /** The portal has map-names.json, for the Map view. */
  hasNames: boolean;
  names: string[];
  acts: number[];
  chapters: number[];
  nodes: Concept[];
  arcs: Record<string, Arc>;
  /** A story's web of connections (HomePage.astro), where the portal has an ontology. */
  web?: { arcs: Record<string, Arc>; layers: Record<string, string>; cards: Record<string, string>; maps: Record<string, string> };
  anchorOf: Record<string, string>;
  told: Record<string, Told>;
  looks: Record<string, Look[]>;
  bounds: [LngLat, LngLat];
  limit: [LngLat, LngLat];
  basemap: string;
  terrain: string;
  glyphs: string;
  explore: string;
  /** When the portal takes comments (portal.md's comments:): where their addresses start, and the address "get in touch" writes to. */
  comments?: { url: string; contact?: string };
  /** The logo on a map saved as a picture. */
  logo: string;
  presenter: string;
  layers: Record<string, Layer>;
  catalogue: { id: string; name: string; chapter: string; section: string; years: number[]; cards: string[] }[];
  panos: Record<string, PanoSpot>;
  story: { file: string; text: string; lines: number[] };
  places: string[];
  study: Shape;
};
const story = document.getElementById('story')!;
// In the director: the story being written drawn in first, so all that
// follows reads it as the page's own.
const previewing = story.dataset.preview !== undefined;
/** Shown inside the director, beside its editor: straight to each view, no
 *  flights. (Its Preview, in a tab of its own, flies as the page does.) */
const inDirector = previewing && parent !== window;
/** Being filmed for phones (?render), or its views being set (?v). */
const rendering = new URLSearchParams(location.search).has('render');
let directing = false;
/** Straight to each view, as inside the director: not while it's filmed for
 *  phones there (Export to video, ?render), which flies as the page does. */
const instant = inDirector && !new URLSearchParams(location.search).has('render');
/** A story on its own page (<portal>/story/): no welcome, graph or tour. */
const standalone = story.dataset.standalone !== undefined;
if (previewing) applyDraft(story, [...COLOUR_SETS, ...PALETTES].map((x) => x.id));
// Tidy (?tidy, or the director asking): the reader's overview, What's here
// and Help put away, so the writer sees the map and the card (story.css).
if (inDirector && new URLSearchParams(location.search).has('tidy')) document.body.classList.add('tidy');
// Presenter view, in the director: the cards as Present mode lays them out
// for a projector (story.css, body.presenting), without the notes window.
if (inDirector && new URLSearchParams(location.search).has('presenting')) document.body.classList.add('presenting');
const cfg: Config = readConfig(story.dataset.config!);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The arc strip along the foot, and its height: the map and the cards
 *  leave room for it. */
const side = document.getElementById('side')!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** To a part of the story, by its concept: the map follows as it scrolls by. */
const goTo = (node: string) => {
  closeOverlay();
  glideTo(document.getElementById(cfg.anchorOf[node] ?? ''));
};

// ---- The graphs ------------------------------------------------------------------
/** "Follow Its Story Arc" in a graph's card: off on its arc from the card you're on. */
const arcFromGraph = (node: string) => {
  closeOverlay();
  startDetour(node);
};
// The network on Home's second screen, unless the portal has its big ideas
// there instead (home-concepts.md).
const introEl = document.getElementById('graph-intro');
const intro = introEl ? new Graph(introEl, cfg.nodes, cfg.arcs, { open: goTo, arc: arcFromGraph, card: document.getElementById('card-intro')! }) : null;
const big = new Graph(document.getElementById('graph-overlay')!, cfg.nodes, cfg.web?.arcs ?? cfg.arcs, {
  // In a story, a concept's card goes to the card that shows it, or to the Map.
  open: (node) => {
    if (!cfg.web) return goTo(node);
    closeOverlay();
    goStep(cfg.steps.findIndex((s) => s.id === cfg.web!.cards[node]));
  },
  arc: arcFromGraph,
  card: document.getElementById('card-overlay')!,
  ways: cfg.web && ((node) =>
    (cfg.web!.cards[node] && node !== conceptNow() ? `<button type="button" class="go" data-go="${esc(node)}">In This Story</button>` : '') +
    (cfg.web!.maps[node] ? `<a class="go plain" href="${esc(cfg.explore)}#layers=${esc(cfg.web!.maps[node])}">See It on the Map</a>` : '')),
});
/** The concept the web opens on: the one the card's map shows, if any. */
const conceptNow = () => {
  const beat = cfg.steps[current];
  return (beat?.map ? mapStack(beat.map).map((l) => cfg.web?.layers[l.id]).find(Boolean) : undefined) ?? null;
};
if (intro) new IntersectionObserver((es) => intro.run(es[es.length - 1].isIntersecting)).observe(document.getElementById('connect')!);
document.querySelectorAll<HTMLButtonElement>('[data-try]').forEach((b) => b.addEventListener('click', () => intro?.choose(b.dataset.try!)));

const overlay = document.getElementById('overlay')!;
let opener: HTMLElement | null = null;
function openOverlay(node: string | null) {
  opener = document.activeElement as HTMLElement;
  // The story waits, its narration quiet, while the web's over it.
  if (cfg.web) dispatchEvent(new CustomEvent('story:tour', { detail: true }));
  overlay.hidden = false;
  document.body.classList.add('overlay-open');
  big.run(true);
  big.choose(node);
  seenChanged();
  document.getElementById('overlay-x')!.focus();
}
function closeOverlay() {
  if (overlay.hidden) return;
  overlay.hidden = true;
  document.body.classList.remove('overlay-open');
  big.run(false);
  if (cfg.web) dispatchEvent(new CustomEvent('story:tour', { detail: false }));
  seenChanged();
  opener?.focus({ preventScroll: true });
}
document.getElementById('overlay-x')!.addEventListener('click', closeOverlay);
addEventListener('keydown', (e: KeyboardEvent) => e.key === 'Escape' && closeOverlay());
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.open-graph');
  if (b) openOverlay(cfg.web ? conceptNow() : b.dataset.node ?? cfg.steps[current]?.node ?? null);
});

// ---- The map ---------------------------------------------------------------------
maplibregl.setWorkerUrl(workerUrl);
const protocol = pmtilesProtocol();
maplibregl.addProtocol('pmtiles', pmtilesAction(protocol));
const tables = new Map<string, Uint8ClampedArray>();
const valueTiles = valueProtocol(protocol, (key) => tables.get(key));
maplibregl.addProtocol('pmvalue', valueTiles as unknown as maplibregl.AddProtocolAction);
/** A layer's file as a source, in its makers' colours or a scheme the
 *  story names for it (map: habitat-cores 0.85 glacier). */
const specOf = (l: Layer) => ({ legend: l.legend, enc: l.enc, colours: l.colours as [number, string][] | undefined, labels: l.labels });
/** `only`: the key entries a chart's picked bar stands for, the rest of the
 *  layer faded back. */
const valueUrl = (l: Layer, look?: string, only?: number[]) => {
  const key = `${abs(l.src)}#${look ?? 'own'}${only ? `.only-${only.join('-')}` : ''}`;
  if (!tables.has(key)) {
    const t = look ? themeTable(l.kind, specOf(l), look) : ownTable(specOf(l));
    if (only) {
      const of = classTable(chartLayer(l));
      for (let b = 1; b < 256; b++) if (!only.includes(of[b])) t[b * 4 + 3] = Math.round(t[b * 4 + 3] * 0.15);
    }
    tables.set(key, t);
  }
  return `pmvalue://${key}`;
};
/** A layer's file as a source, at a year if it's given one; `only`, some of
 *  its key's entries picked out (the presenter's notes, Present mode). */
const layerUrl = (l: Layer, look?: string, year?: number, only?: number[]) =>
  valueUrl({ ...l, src: year !== undefined && l.years.includes(year) ? l.yearsSrc.replace('{year}', String(year)) : l.src }, look, only);
/** The key entries the presenter has picked out on the map, by layer:
 *  the rest of it faded back, through its years, until the story moves on. */
let keyPick: { id: string; ks: number[] } | null = null;
/** Where it was picked out: moved on from there, Present mode puts it back. */
let pickedAt = '';
const chartLayer = (l: Layer): ChartLayer => ({ ...specOf(l), name: l.name, kind: l.kind, source: l.source });
/** A layer's key in the colours it's drawn in. */
const keyOf = (l: Layer, look?: string) =>
  // The data's own names, read as words ("Built_up" is "Built up").
  l.legend.map((k, i) => ({ ...k, label: k.label.replace(/_/g, ' '), ...(look ? { colour: toHex(themeColour(l.kind, specOf(l), look, i, l.legend.length)) } : {}) }));
const narrow = () => innerWidth <= 900;
const fine = matchMedia('(pointer: fine)').matches;
/** Views are saved on a computer's screen: on a phone's narrower one the
 *  camera backs off (in zoom levels), so it still takes in what the card is
 *  showing. Not while filming or setting views, which keep what's saved. */
const PHONE_ROOM = 600;
const backOff = () => (narrow() && !rendering && !directing ? Math.min(0, Math.log2((innerWidth - 40) / PHONE_ROOM)) : 0);
/** What the words cover: the map centres on what's left. The same for a
 *  card and its closer looks (their words float over the map, not moving
 *  it), so steps that share a view frame it identically. */
const padding = (centred = false) =>
  // Filming upright draws the map alone, so there are no words to leave room for.
  rendering && narrow() ? { top: 60, bottom: 60, left: 20, right: 20 }
  : narrow() ? { top: 100, bottom: innerHeight * (document.body.classList.contains('reading') ? 0.24 : 0.45), left: 20, right: 20 }
  : centred ? { top: 120, bottom: 120, left: 120, right: 120 }
  : { top: 90, bottom: 70, left: Math.min(500, innerWidth * 0.38), right: 40 + side.offsetWidth };
// In dev, the map to hand from the console and the tests.
if (import.meta.env.DEV) queueMicrotask(() => ((window as any).__map = map));
const map = new maplibregl.Map({
  container: document.getElementById('map')!,
  bounds: cfg.bounds,
  ...(!fine && { pixelRatio: Math.min(devicePixelRatio, 2) }),
  fitBoundsOptions: { padding: padding() },
  maxPitch: 75,
  attributionControl: false,
  // Dragged about with a mouse, to look around while reading. Not zoomed by
  // the scroll wheel (that walks the story, until the map is clicked to
  // explore it). A finger moves and pinches it once the story is under way
  // (touchMap, below); on the screens before, a swipe scrolls the page.
  dragPan: fine,
  dragRotate: false,
  scrollZoom: false,
  boxZoom: false,
  keyboard: false,
  touchZoomRotate: false,
  touchPitch: false,
  doubleClickZoom: fine,
  style: studyStyle({ basemap: abs(cfg.basemap), glyphs: abs(cfg.glyphs), limit: cfg.limit }),
});
map.on('error', (e) => (console.error(e.error), trackError('map', e.error)));
// For checking the page in a browser while developing; not in the built site.
if (import.meta.env.DEV) Object.assign(window, { __homeMap: map });
// The credits in the top right corner, out of the way; the map's buttons in the bottom right.
map.addControl(new maplibregl.AttributionControl({ compact: true, ...(Object.keys(cfg.meta ?? {}).length ? {} : { customAttribution: 'TerrAdapt-Cascadia, Nature Squamish' }) }), 'top-right');

// ---- Exploring -------------------------------------------------------------------
// In the story the wheel walks it. A click on the map is still the story
// (it reads what's there, and a part's slow turn goes on). Moving the map
// by hand -- dragging it, or turning it with the right button -- lets it
// go, nothing on screen changing: the wheel then zooms it. Previous and
// Next (the arrows in the buttons down the right) walk the story again
// and give the wheel back to it.
let exploring = false;
const FREE = ['scrollZoom', 'dragRotate', 'touchZoomRotate', 'touchPitch'] as const;
function explore(on: boolean) {
  exploring = on;
  for (const h of FREE) map[h][on ? 'enable' : 'disable']();
  // Beside the director's editor the wheel always zooms the map: the
  // story's walked from the panel, Previous and Next, and the keys.
  if (inDirector) map.scrollZoom.enable();
  touchMap();
}
/** A touch screen's drag and pinch: on in the story, off on the hero and
 *  welcome, which a swipe scrolls past. */
function touchMap() {
  if (fine || directing) return;
  const on = document.body.classList.contains('in-story');
  for (const h of ['dragPan', 'touchZoomRotate'] as const) map[h][on ? 'enable' : 'disable']();
}
new MutationObserver(touchMap).observe(document.body, { attributes: true, attributeFilter: ['class'] });
if (inDirector) map.scrollZoom.enable();
// An area drawn on the map in place of a pin (area.ts); in the director,
// drawn there too, each change told to its panel.
const areas = areaOverlay(map, previewing ? (m) => tellDirector({ type: 'area', ...m }) : undefined);
if (fine) {
  const mayExplore = () => !exploring && !directing && !pinning && !areas.drawing() && document.body.classList.contains('in-story');
  // A press on the map: the right button ready to turn it, nothing more.
  map.on('mousedown', () => mayExplore() && map.dragRotate.enable());
  // The map moved by hand: it's the reader's now.
  map.on('movestart', (e) => (e as { originalEvent?: Event }).originalEvent && mayExplore() && explore(true));
} else {
  map.on('movestart', (e) => (e as { originalEvent?: Event }).originalEvent && !directing && document.body.classList.contains('in-story') && !exploring && explore(true));
}
// Told to the Read view, which then waits on the reader to go on.
map.on('movestart', (e) => (e as { originalEvent?: Event }).originalEvent && dispatchEvent(new Event('story:moved')));
// The credits folded away behind their (i) until asked for, as on the other maps.
map.once('load', () => map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
// On a phone they're opened from the version strip's Credits (the (i) is put away).
document.getElementById('credits-link')?.addEventListener('click', () => map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.toggle('maplibregl-compact-show'));
// ---- The overview ----------------------------------------------------------------
// A small map, north up, kept centred as a game's is, with an arrow (or the
// camera's cone) the way the map looks; zoomed in and out by its own + and -. Centred on the place
// the map looks at, or switched to the camera.
const mmEl = document.getElementById('minimap')!;
const mmOn = document.getElementById('mm-on') as HTMLButtonElement;
let mmCamera = false;
let mmZoom = 8; // Default zoom level of the minimpa.
const SQUAMISH: LngLat = [-123.1558, 49.7016];
/** Lock north: the story's views all face north and don't turn. */
let northLocked = false;
const mm = narrow() ? null : new maplibregl.Map({
  container: document.getElementById('mm-map')!,
  zoom: mmZoom,
  center: map.getCenter(),
  interactive: false,
  attributionControl: false,
  style: studyStyle({ basemap: abs(cfg.basemap), glyphs: abs(cfg.glyphs), limit: cfg.limit }),
});
mm?.on('error', (e) => (console.error(e.error), trackError('map', e.error)));
const mmCone = mmEl.querySelector<SVGPathElement>('.mm-cone')!;
const mmEye = mmEl.querySelector<SVGGElement>('.mm-eye')!;
let mmFrame = 0;
/** The point on the ground under the camera: behind the map's middle,
 *  the way it looks, by as far as the tilt lifts the camera back. */
function eyeAt() {
  const h = map.getCanvas().clientHeight, b = (map.getBearing() * Math.PI) / 180;
  const back = ((0.5 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360)) * h * Math.sin((map.getPitch() * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
  const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
  return new maplibregl.MercatorCoordinate(c.x - Math.sin(b) * back, c.y + Math.cos(b) * back);
}
/** The overview under the place looked at or the camera, its cone as wide
 *  as the screen sees across. */
function drawSeen() {
  mmFrame = 0;
  // Not while the map has no size (shut down, or not laid out yet): the cone would be NaN.
  if (!mm || !map.getCanvas().clientHeight) return;
  // The overview moved only when it shows and its middle really moves: a
  // jumpTo redraws it, a second map, even to where it already is -- every
  // frame of a part card's slow turn, where only the bearing (the cone,
  // below) changes, and where the overview is put away anyway.
  const hidden = !mapSeen() || document.body.classList.contains('on-part');
  const at = mmCamera ? eyeAt().toLngLat() : map.getCenter();
  const off = mm.project(at), mid = { x: mmSize.w / 2, y: mmSize.h / 2 };
  if (!hidden && (mm.getZoom() !== mmZoom || Math.hypot(off.x - mid.x, off.y - mid.y) > 0.3)) mm.jumpTo({ center: at, zoom: mmZoom });
  const c = map.getCanvas(), R = 38;
  const half = Math.atan((Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360) * c.clientWidth) / c.clientHeight);
  const x = (R * Math.sin(half)).toFixed(1), y = (-R * Math.cos(half)).toFixed(1);
  mmCone.setAttribute('d', `M0 0 L${-x} ${y} A${R} ${R} 0 0 1 ${x} ${y} Z`);
  mmEye.setAttribute('transform', `translate(${mmSize.w / 2} ${mmSize.h / 2}) rotate(${map.getBearing().toFixed(1)})`);
}
/** The minimap's size, read when it changes (not every frame of a move,
 *  which would make the page lay itself out each frame). */
const mmSize = { w: 0, h: 0 };
const measureMm = () => mmEl && ((mmSize.w = mmEl.clientWidth), (mmSize.h = mmEl.clientHeight));
const redrawSeen = () => { if (!mmFrame) mmFrame = requestAnimationFrame(drawSeen); };
if (mm) {
  measureMm();
  new ResizeObserver(() => (measureMm(), redrawSeen())).observe(mmEl);
  map.on('move', redrawSeen);
  map.on('resize', redrawSeen);
  mm.on('load', redrawSeen);
  mm.on('resize', redrawSeen);
  mmEl.querySelector('.mm-zoom')!.addEventListener('click', (e) => {
    const by = Number((e.target as Element).closest<HTMLElement>('[data-mz]')?.dataset.mz);
    if (!by) return;
    mmZoom = Math.min(15, Math.max(5, mmZoom + by));
    redrawSeen();
  });
  const setOn = (camera: boolean) => {
    mmCamera = camera;
    mmOn.setAttribute('aria-checked', String(camera));
    mmEl.classList.toggle('on-camera', camera);
    mmOn.title = camera ? 'Camera: the overview follows the camera. Click to follow the place the map looks at' : 'Camera: click to have the overview follow the camera rather than the place the map looks at';
    mmOn.setAttribute('aria-label', mmOn.title);
    redrawSeen();
  };
  mmOn.addEventListener('click', () => setOn(!mmCamera));
  // Lost: the map out a little, north up, over Squamish, to explore from.
  document.getElementById('mm-lost')!.addEventListener('click', () => {
    if (document.body.classList.contains('in-story') && !directing) explore(true);
    map.flyTo({ center: SQUAMISH, zoom: Math.min(map.getZoom(), 10), bearing: 0, padding: padding(), duration: reduce ? 0 : 1800, essential: false });
  });
  // Lock north: turned north at once (the story's view again, if it's
  // showing), and turned back to the story's own bearing when let go.
  const lockEl = document.getElementById('mm-lock')!;
  lockEl.addEventListener('click', () => {
    northLocked = !northLocked;
    lockEl.setAttribute('aria-pressed', String(northLocked));
    stopSpin();
    if (directing) return;
    if (!exploring && document.body.classList.contains('in-story') && cfg.steps[current] && !shownKey) fly(current);
    else if (northLocked) map.easeTo({ bearing: 0, duration: reduce ? 0 : 600 });
  });
  setOn(mmCamera);
}

// ---- Day or night ----------------------------------------------------------------
// The ground dark or light (Light map, in the bottom right), the map and the
// overview together; the layers over it as they are. Which ground each is
// chosen with M, from ours and Protomaps' own.
let lightMap = false;
const bases: Record<'dark' | 'light', Basemap> = { dark: 'ecoscapes-dark', light: 'ecoscapes-light' };
const baseNow = () => bases[lightMap ? 'light' : 'dark'];
// The buttons in a column in the bottom right, round, the same basic set as
// /map's (shared/lib/map-tools.ts): 3D, the light map, Save, the pad and the
// zoom. Above them, with a mouse, back and on through the story.
const tools = document.createElement('div');
tools.className = 'map-tools';
tools.innerHTML =
  (fine
    ? '<button type="button" class="step" data-walk="-1" aria-label="Previous card" title="Previous card (←)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></button>' +
      '<button type="button" class="step" data-walk="1" id="tool-next" aria-label="Next card" title="Next card (→)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>' +
      '<span class="tools-divider" aria-hidden="true"></span>'
    : '') +
  '<div class="tool-save-wrap">' +
  '<div class="tool-menu" id="tool-save-menu" hidden>' +
  '<button type="button" data-save="full">Map: Full<small>The whole area, with its key</small></button>' +
  '<button type="button" data-save="view">Map: View<small>What\'s on screen, 4:5 upright, with its key</small></button>' +
  '<button type="button" data-save="grab">Screengrab<small>The map as it is on screen</small></button>' +
  (previewing || new URLSearchParams(location.search).has('render') ? '' : '<button type="button" data-save="video">Export to video<small>This card or more, upright, with narration</small></button>') +
  '<button type="button" data-save="upright">Screenshot 9:16<small>This view upright, the map only</small></button>' +
  '<button type="button" data-save="link">Copy link<small>Opens the story at this card</small></button>' +
  '</div>' +
  `<button type="button" class="step" id="tool-save" aria-expanded="false" aria-controls="tool-save-menu" aria-label="Save the map" title="Save the map as a picture">${ICONS.save}</button>` +
  '</div>' +
  GOO_FILTER +
  '<div class="pair" id="pair-mapview"><div class="pair-out">' +
  '<button type="button" class="step" id="tool-3d" aria-pressed="true" aria-label="3D view" title="3D view: the cards\' views tilted over the ground, or flat from above"><span class="step-text">3D</span></button>' +
  GROUND_BUTTON +
  '<div class="tool-view-wrap" id="view-wrap">' +
  `<button type="button" class="step" id="view-btn" aria-expanded="false" aria-controls="view-menu" aria-label="Base map" title="Base map: dark, light or satellite, and the names on it (M for more base maps)">${ICONS.layers}</button>` +
  '</div></div>' +
  `<div class="view-menu" id="view-menu" role="group" aria-label="Map view" hidden>${viewPanelHtml(cfg.hasNames)}</div>` +
  `<button type="button" class="step pair-main" aria-expanded="false" aria-controls="pair-mapview" aria-label="Map view" title="Map view: the base map and 3D">${ICONS.map}</button>` +
  '</div>' +
  // The web of connections, as the Map's own Web button (Explore view's).
  (cfg.web ? '<button type="button" class="step open-graph" id="tool-web" aria-label="Web" title="Web: how everything connects"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5C11 9 7 13 4.6 16.3M19.4 16.3C16 14 10 13 4.6 16.3M12 3.5c1 5.5 4.5 9.5 7.4 12.8M3.6 11c5 .5 11.5.5 16.8 0" stroke-width="1.1" /></svg></button>' : '') +
  '<div class="tool-view-wrap" id="goto-wrap">' +
  `<div class="view-menu" id="goto-menu" role="status" aria-live="polite" hidden></div>` +
  `<button type="button" class="step" id="goto-btn" aria-label="Locate" title="Locate: where you are">${GOTO_ICON}</button>` +
  '</div>' +
  MOVE_HTML;
map.getContainer().append(tools);
wireMove(map, tools);
wirePairs(tools);
slideTips(tools);
tools.addEventListener('click', (e) => {
  const w = (e.target as Element).closest<HTMLButtonElement>('[data-walk]');
  if (w && !w.disabled) step(Number(w.dataset.walk) as 1 | -1);
});

// Locate. Locate me: the reader's own dot, left on the map as the
// story goes on, so they can see where they are on every card. Asked once,
// in their browser, and sent nowhere. Coordinates: there, pinned, with
// what's there read.
let meMarker: maplibregl.Marker | null = null;
/** The reader's own place, their dot put there and the map flown to it: or
 *  why not (a reason to show them). */
const locateMe = (zoom = 13) =>
  new Promise<string | void>((done) => {
    if (!('geolocation' in navigator)) return done('This browser cannot say where you are.');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const at: [number, number] = [coords.longitude, coords.latitude];
        const [[w, s], [e, n]] = cfg.limit as unknown as [number[], number[]];
        if (at[0] < w || at[0] > e || at[1] < s || at[1] > n) return done('You are outside the area this map covers.');
        if (!meMarker) {
          const dot = document.createElement('div');
          dot.className = 'me-pin';
          dot.innerHTML =
            `<span class="me-tag">You are here</span>` +
            `<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 31C12 31 2 19.5 2 12a10 10 0 0 1 20 0c0 7.5-10 19-10 19z" /><circle cx="12" cy="12" r="4" /></svg>` +
            `<i class="me-pulse"></i>`;
          dot.setAttribute('role', 'img');
          dot.setAttribute('aria-label', 'You are here');
          meMarker = new maplibregl.Marker({ element: dot, anchor: 'bottom' });
        }
        meMarker.setLngLat(at).addTo(map);
        stopSpin();
        map.flyTo({ center: at, zoom: Math.max(map.getZoom(), zoom), duration: reduce ? 0 : 1600 });
        done();
      },
      (err) => done(err.code === err.PERMISSION_DENIED ? 'Location is off for this site. Turn it on in your settings.' : 'Could not find where you are just now.'),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  });
// The button itself locates; the card is only for saying why it couldn't.
{
  const btn = tools.querySelector<HTMLButtonElement>('#goto-btn')!, card = tools.querySelector<HTMLElement>('#goto-menu')!;
  let hide = 0;
  const say = (why: string | void) => {
    clearTimeout(hide);
    card.hidden = !why;
    if (why) {
      card.textContent = '';
      const p = document.createElement('p');
      p.className = 'view-note';
      p.textContent = why;
      card.append(p);
      hide = window.setTimeout(() => (card.hidden = true), 7000);
    }
  };
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    say();
    say(await locateMe());
    btn.disabled = false;
  });
  document.addEventListener('click', (e) => !card.hidden && !(e.target as Node).isSameNode(btn) && (card.hidden = true));
}

// 3D: the cards' views as they're written, tilted over the raised ground;
// off, every view flat from straight above (flyTo's pitch, below), until
// it's turned on again.
let flat = false;
const threeD = tools.querySelector<HTMLButtonElement>('#tool-3d')!;
threeD.addEventListener('click', () => {
  flat = !flat;
  threeD.setAttribute('aria-pressed', String(!flat));
  map.easeTo({ pitch: flat ? 0 : (cfg.steps[shownStep()]?.pitch ?? 0), duration: reduce ? 0 : 600 });
});

// Save: as /map's (shared/lib/map-sheet.ts), of the card's map. Map: View is
// what's on screen, a 4:5 box from its middle: there's no box to frame here.
const saveMenu = tools.querySelector<HTMLElement>('#tool-save-menu')!;
const saveButton = tools.querySelector<HTMLButtonElement>('#tool-save')!;
const showSaveMenu = (open: boolean) => {
  saveMenu.hidden = !open;
  saveButton.setAttribute('aria-expanded', String(open));
};
saveButton.addEventListener('click', () => showSaveMenu(saveMenu.hidden !== false));
document.addEventListener('click', (e) => {
  if (!saveMenu.hidden && !saving && !(e.target as Element).closest('.tool-save-wrap')) showSaveMenu(false);
});
document.addEventListener('keydown', (e) => e.key === 'Escape' && !saveMenu.hidden && !saving && showSaveMenu(false));
/** What a saved map says: the card's layers, the top one first, each with
 *  its key in the colours it's drawn in. */
const sheetInfo = (title = 'Sea-to-Sky EcoScapes map'): SheetInfo => ({
  title,
  logo: cfg.logo,
  layers: [...keyStack].reverse().map((x) => {
    const l = cfg.layers[x.id];
    return { name: x.year !== undefined ? `${l.name}, ${x.year}` : l.name, about: l.about, kind: l.kind, legend: l.outline ? [] : keyOf(l, x.look), source: l.source };
  }),
});
const storySlug = () => location.pathname.replace(/\/+$/, '').split('/').pop() || 'story';
/** The map as an upright picture (1080 x 1920), nothing over it: a column the
 *  height of the screen, taken where the view is centred (beside the words). */
async function uprightShot() {
  const el = map.getContainer();
  const h = Math.min(el.clientHeight, (el.clientWidth * 16) / 9), w = (h * 9) / 16;
  const mid = map.project(map.getCenter());
  const x = Math.max(0, Math.min(el.clientWidth - w, mid.x - w / 2)), y = Math.max(0, Math.min(el.clientHeight - h, mid.y - h / 2));
  const { shot, crop } = await shoot(map, { x, y, w, h }, 1920);
  const out = document.createElement('canvas');
  out.width = 1080;
  out.height = 1920;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(shot, crop.x, crop.y, crop.w, crop.h, 0, 0, out.width, out.height);
  try {
    await downloadCanvas(`${storySlug()}-${stamp()}.png`, out);
  } finally {
    out.width = shot.width = 0;
  }
}
let saving = false;
saveMenu.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-save]');
  if (!b || saving) return;
  if (b.dataset.save === 'video') {
    showSaveMenu(false);
    stopSpin();
    const { exportVideo } = await import('./story-video');
    const cards = cfg.steps.flatMap((s, i) => (s.kind === 'stop' ? [] : [{ i, name: cfg.names[i] ?? s.id }]));
    await exportVideo({ url: location.pathname, slug: storySlug(), stamp: stamp(), cards, current: cardOf(current) });
    return;
  }
  if (b.dataset.save === 'link') {
    showSaveMenu(false);
    try {
      await navigator.clipboard.writeText(location.href);
      b.querySelector('small')!.textContent = 'Copied';
      setTimeout(() => (b.querySelector('small')!.textContent = 'Opens the story at this card'), 1600);
    } catch {}
    return;
  }
  saving = true;
  const all = saveMenu.querySelectorAll('button');
  for (const x of all) x.disabled = true;
  stopSpin();
  try {
    const info = sheetInfo();
    if (b.dataset.save === 'upright') await uprightShot();
    else if (b.dataset.save === 'grab') await screengrab(map, sheetInfo('EcoScapes Sea-to-Sky map'));
    else if (b.dataset.save === 'view') {
      const el = map.getContainer(), aspect = sheetAspect(info);
      const w = Math.min(el.clientWidth * 0.9, el.clientHeight * 0.9 * aspect), h = w / aspect;
      await drawSheet(await shoot(map, { x: (el.clientWidth - w) / 2, y: (el.clientHeight - h) / 2, w, h }, 2400), info, `ecoscapes-map-view-${stamp()}.png`);
    } else {
      // The whole area, north up, from straight above with the ground raised.
      const before = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
      const [[bw, bs], [be, bn]] = cfg.limit;
      let s: MapShot;
      try {
        map.jumpTo({ ...map.cameraForBounds(cfg.limit, { padding: 6 })!, pitch: 0, bearing: 0 });
        const nw = map.project([bw, bn]), se = map.project([be, bs]);
        s = await shoot(map, { x: nw.x - 1, y: nw.y - 1, w: se.x - nw.x + 2, h: se.y - nw.y + 2 }, 3200);
      } finally {
        map.jumpTo(before);
      }
      await drawSheet(s, info, `ecoscapes-map-full-${stamp()}.png`);
    }
    showSaveMenu(false);
  } catch (err) {
    // Too big for this screen's graphics, most often: said on the button
    // pressed (as Copy link says Copied), the menu left open to try another.
    console.error(err);
    const small = b.querySelector('small');
    if (small) {
      const was = small.textContent;
      small.textContent = 'Couldn’t be made just now: try a smaller window, or Screengrab';
      setTimeout(() => (small.textContent = was), 4000);
    }
  } finally {
    saving = false;
    for (const x of all) x.disabled = false;
  }
});
/** The satellite picture over the ground (Map view), and which names are on. */
let satellite = false;
const names = keptNames();
const putNames = () => map.getLayer('towns') && showNames(map, names, lightMap);
const dress = (m: maplibregl.Map) => {
  // A new ground puts the towns back as they were and needs the names again,
  // in its colours.
  if (m === map) m.once('style.load', putNames);
  setStudyBase(m, { basemap: abs(cfg.basemap), glyphs: abs(cfg.glyphs), limit: cfg.limit }, baseNow());
};
function showBase() {
  view.mark();
  groundSync();
  for (const m of [map, mm]) if (m?.getLayer('earth')) fadeTo(m!);
  drawBaseList();
}
/** The new ground faded in: the map as it was held over it as a picture,
 *  changed underneath, and the picture faded once the new one is drawn.
 *  Moving, or with motion reduced, just changed. */
function fadeTo(m: maplibregl.Map) {
  if (reduce || m.isMoving()) return dress(m);
  const canvas = m.getCanvas();
  m.once('render', () => {
    // Copied as it stands, GPU to GPU, rather than made into a PNG: that
    // froze the page for a few hundred ms at a big screen's size.
    const was = document.createElement('canvas');
    was.className = 'base-fade';
    was.width = canvas.width;
    was.height = canvas.height;
    was.getContext('2d')?.drawImage(canvas, 0, 0);
    canvas.after(was);
    dress(m);
    m.once('idle', () => {
      requestAnimationFrame(() => was.classList.add('gone'));
      setTimeout(() => {
        was.remove();
        was.width = was.height = 0;
      }, 900);
    });
  });
  m.triggerRepaint();
}
const view = wireViewPanel({
  contours: contours(map, abs(cfg.terrain), () => lightMap),
  button: tools.querySelector<HTMLElement>('#view-btn')!,
  panel: tools.querySelector<HTMLElement>('#view-menu')!,
  wrap: '#view-wrap, #view-menu',
  ground: () => (satellite ? 'satellite' : lightMap ? 'light' : 'dark'),
  pick: (want) => {
    setSatellite(want === 'satellite');
    // The satellite keeps whichever of the two grounds is under it.
    if (want !== 'satellite' && lightMap !== (want === 'light')) {
      lightMap = want === 'light';
      showBase();
    }
  },
  names,
  showNames: putNames,
});
// The ground's button turns dark, light and satellite in turn, showing the one
// it is on; it presses the card's own buttons, so both agree.
const GROUNDS = ['dark', 'light', 'satellite'] as const;
const GROUND_NAMES = { dark: 'Dark map', light: 'Light map', satellite: 'Satellite' };
function groundSync() {
  const groundBtn = tools.querySelector<HTMLElement>('#ground-btn')!;
  const g = satellite ? 'satellite' : lightMap ? 'light' : 'dark';
  groundBtn.dataset.ground = g;
  groundBtn.setAttribute('aria-label', GROUND_NAMES[g]);
}
tools.querySelector('#ground-btn')!.addEventListener('click', () => {
  const now = satellite ? 'satellite' : lightMap ? 'light' : 'dark';
  const next = GROUNDS[(GROUNDS.indexOf(now) + 1) % GROUNDS.length];
  tools.querySelector<HTMLElement>(`#view-menu [data-ground="${next}"]`)?.click();
});
/** The satellite on or off, and the light over the ground to suit it. */
function setSatellite(on: boolean) {
  if (on === satellite || !ready) return;
  satellite = on;
  groundSync();
  putSatellite(map, on);
  if (!map.getLayer('light')) return;
  const paint = on ? satelliteShade() : { ...LIGHT, 'hillshade-exaggeration': LIGHT_EXAGGERATION * lit, 'hillshade-illumination-altitude': 45 };
  for (const [k, v] of Object.entries(paint)) map.setPaintProperty('light', k as 'hillshade-exaggeration', v as number);
  map.setLayoutProperty('light', 'visibility', on || lit > 0 ? 'visible' : 'none');
}
map.on('load', () => baseNow() !== 'ecoscapes-dark' && dress(map));
mm?.on('load', () => baseNow() !== 'ecoscapes-dark' && dress(mm));
// M: the grounds to choose from, dark and light; a pick shows it at once.
const baseList = document.getElementById('base-list')!;
function drawBaseList() {
  for (const mode of ['dark', 'light'] as const) {
    baseList.querySelector(`[data-mode="${mode}"]`)!.innerHTML = BASEMAPS.filter((b) => b.light === (mode === 'light'))
      .map((b) => `<button type="button" class="bl-row" role="radio" aria-checked="${bases[mode] === b.id}" data-base="${b.id}"><i></i>${b.name}</button>`).join('');
    baseList.querySelector(`[data-showing="${mode}"]`)!.toggleAttribute('hidden', lightMap !== (mode === 'light'));
  }
}
function openBaseList(on: boolean) {
  baseList.hidden = !on;
  if (on) drawBaseList();
}
baseList.addEventListener('click', (e) => {
  if ((e.target as Element).closest('.x')) return openBaseList(false);
  const id = (e.target as Element).closest<HTMLElement>('[data-base]')?.dataset.base as Basemap | undefined;
  if (!id) return;
  setSatellite(false);
  lightMap = BASEMAPS.find((b) => b.id === id)!.light;
  bases[lightMap ? 'light' : 'dark'] = id;
  showBase();
});

// Dragged by hand: the slow turn under a part's title stops there.
// (The cards stay: Hide on the card clears the map.)
map.on('dragstart', () => stopSpin());
// A reader's own zoom or turn ends the turning too.
map.on('movestart', (e) => { if ((e as { originalEvent?: Event }).originalEvent) stopSpin(); });
let firstRoad: string | undefined;
let ready = false;
/** Directing asked for before the map was in: started once it is. */
let directSoon = false;
let drawn: string | null = null, wanted: string | null = null;
/** A map on screen: its layers, bottom first, each its own source, and the
 *  opacity each is shown at. */
type Drawn = { lid: string; opacity: number; base: number; id: string; look?: string; year?: number; fill?: number }[];
let currentLayer: Drawn | null = null, pending: Drawn | null = null, made = 0;
/** Once the map asked for next is on screen (the years wait for it). */
let afterShown: (() => void) | null = null;
const FADE = reduce ? 0 : 700;
/** One year into the next: shorter than a year's turn (YEAR_HOLD), so a
 *  fade is never cut off by the one after. */
const YEAR_DISSOLVE = 850;
/** After it, the old year cleared from under the new, where it was held solid. */
const YEAR_CLEAR = FADE ? 200 : 0;
/** The paint property a drawn layer fades by: a line's, or a picture's. */
const opacityOf = (lid: string) => opacityKey(map.getLayer(lid)?.type);
/** An outline's fill (a layer of its own, under its line), faded with it:
 *  `share` of the way in. */
const fillTo = (g: Drawn[number], share: number) => g.fill !== undefined && map.getLayer(`${g.lid}-fill`) && map.setPaintProperty(`${g.lid}-fill`, 'fill-opacity', g.fill * share * (g.base ? g.opacity / g.base : 0));
/** The layers a layers-at: line holds at another strength just now (0, hidden). */
let layerHold = new Map<string, number>(), retiming = 0;
/** What's drawn eased to the strength each layer should have now. */
function retime() {
  cancelAnimationFrame(retiming);
  const all = [...(currentLayer ?? []), ...(pending ?? [])].map((g) => ({ g, from: g.opacity, to: layerHold.get(g.id) ?? g.base })).filter((x) => x.from !== x.to);
  if (!all.length) return;
  const start = performance.now();
  const frame = (now: number) => {
    const t = FADE ? Math.min(1, (now - start) / FADE) : 1, e = t * t * (3 - 2 * t);
    for (const { g, from, to } of all) {
      g.opacity = from + (to - from) * e;
      if (!currentLayer?.includes(g) || !map.getLayer(g.lid)) continue;
      map.setPaintProperty(g.lid, opacityOf(g.lid), g.opacity);
      fillTo(g, 1);
    }
    if (t < 1) retiming = requestAnimationFrame(frame);
  };
  retiming = requestAnimationFrame(frame);
}
const drop = (layers: Drawn) => {
  for (const { lid } of layers) {
    if (map.getLayer(`${lid}-fill`)) map.removeLayer(`${lid}-fill`);
    if (map.getLayer(lid)) map.removeLayer(lid);
    if (map.getSource(lid)) map.removeSource(lid);
  }
};
/** One map fading out as another fades in, a frame at a time, not as a
 *  MapLibre transition: over the 3D ground, a raster layer is drawn into
 *  textures the map keeps, redrawn when the style changes but not while a
 *  transition runs. A transition's fade never showed, and the textures kept
 *  its first frame: the old map under the new one's key, or (from a card
 *  with none, its tiles already in) nothing at all. Each opacity set here is
 *  a change of style, so the ground is redrawn at every step. */
let fading = 0, leaving: Drawn | null = null;
/** How much of the light over the maps is on, 0 to 1: all of it while a
 *  map shows, none over the bare land, which has its own shading already. */
let lit = 0;
function crossfade(from: Drawn | null, to: Drawn | null) {
  cancelAnimationFrame(fading);
  // A map still fading out from the last change goes now.
  if (leaving && leaving !== from && leaving !== to) drop(leaving);
  leaving = from;
  // Each layer of the old map from where it is now (it may be part way in).
  const fromOpacity = (from ?? []).map(({ lid }) => (map.getLayer(lid) ? Number(map.getPaintProperty(lid, opacityOf(lid)) ?? 0) : 0));
  // A picture from space has its own shadows: no light over it. Nor over
  // outlines alone, which leave the bare land showing.
  const fromLit = lit, toLit = to?.some((g) => cfg.layers[g.id] && !cfg.layers[g.id].imagery && !cfg.layers[g.id].outline && !(cfg.layers[g.id].stream && !isPicture(cfg.layers[g.id].stream!))) ? 1 : 0;
  // The same layers at another year: one dissolves into the next, at an even
  // rate. The old is set to what, under the new, keeps the map at the same
  // strength all the way through (new a over old b covers a + b(1 - a)), so
  // it neither dims half way nor pulses. At full strength that is the old
  // held solid to the end; it is then eased out from under the new
  // (YEAR_CLEAR), so anything only the old year had doesn't pop.
  const sameLayers = !!from && !!to && from.length === to.length && from.every((g, k) => g.id === to[k].id);
  const solid = sameLayers && fromOpacity.some((o) => o >= 0.99);
  const start = performance.now();
  const frame = (now: number) => {
    const t = FADE ? Math.min(1, (now - start) / (sameLayers ? YEAR_DISSOLVE : FADE)) : 1;
    // The new one all in: how far the old, held solid, is cleared.
    const cleared = solid && t === 1 ? (YEAR_CLEAR ? Math.min(1, (now - start - YEAR_DISSOLVE) / YEAR_CLEAR) : 1) : 0;
    // Another year: even all the way. Another map: eased in and out.
    const e = sameLayers ? t : t * t * (3 - 2 * t);
    from?.forEach((g, k) => {
      const o = fromOpacity[k], lid = g.lid;
      const keep = !sameLayers ? o * (1 - e) : o >= 0.99 ? o * (1 - cleared) : (o * (1 - e)) / (1 - o * e);
      if (map.getLayer(lid)) map.setPaintProperty(lid, opacityOf(lid), keep);
      fillTo(g, g.opacity ? keep / g.opacity : 0);
    });
    to?.forEach((g) => {
      if (map.getLayer(g.lid)) map.setPaintProperty(g.lid, opacityOf(g.lid), g.opacity * e);
      fillTo(g, e);
    });
    lit = fromLit + (toLit - fromLit) * e;
    // Over the satellite the light is its own, whatever the card shows.
    if (map.getLayer('light') && !satellite) {
      map.setLayoutProperty('light', 'visibility', lit > 0 ? 'visible' : 'none');
      map.setPaintProperty('light', 'hillshade-exaggeration', LIGHT_EXAGGERATION * lit);
    }
    if (t < 1 || (solid && cleared < 1)) return void (fading = requestAnimationFrame(frame));
    if (from) drop(from);
    leaving = null;
  };
  fading = requestAnimationFrame(frame);
}
function fadeOut() {
  const old = currentLayer;
  currentLayer = null;
  if (old) crossfade(old, null);
}
/** The light over the maps, as /map/ has it: the relief shades only the
 *  bare ground, under the water and under every map, which would otherwise
 *  lie flat over the mountains. So a second, gentler shading from the same
 *  elevation goes over the maps (under the roads), lit from the north-west,
 *  shadows only, so the maps' colours still read. Shown, and faded, with
 *  the maps. */
const LIGHT_EXAGGERATION = 0.35;
const LIGHT = {
  'hillshade-method': 'igor',
  'hillshade-exaggeration': 0,
  'hillshade-illumination-direction': 315,
  'hillshade-shadow-color': 'rgba(2, 5, 4, 1)',
  'hillshade-highlight-color': 'rgba(214, 232, 222, 0)',
  'hillshade-accent-color': 'rgba(2, 5, 4, 0.5)',
} as const;
map.on('load', () => {
  addRelief(map, abs(cfg.terrain));
  map.addSource('mesh', { type: 'raster-dem', url: `pmtiles://${abs(cfg.terrain)}`, encoding: 'terrarium', tileSize: 512 });
  firstRoad = map.getStyle().layers.find((l) => l.id.startsWith('roads_tunnels'))?.id;
  map.addLayer({ id: 'light', type: 'hillshade', source: 'relief', layout: { visibility: 'none' }, paint: LIGHT }, firstRoad);
  // The ground in 3D from the start and all the way through: switching it
  // off and on between views made the land jump flat at the end of a flight.
  // Not where the map's been made lighter (below).
  if (!lighter) map.setTerrain({ source: 'mesh', exaggeration: EXAGGERATION });
  holdOut();
  ready = true;
  putNames();
  putOn(wanted);
  // A closer look opened before the map was in (the director's preview
  // starting at one): its flight, kept till now. Else the card's.
  const later = flyLater;
  flyLater = null;
  if (later && shownKey) later();
  // (The end card has no step of its own, so nothing to fly to.)
  else if (cfg.steps[current]) fly(current);
  if (directSoon) direct(true);
});
/** Zoomed out by hand no further than the whole study area on screen,
 *  clear of the words: there's nothing past it. Again when the window
 *  changes size. */
function holdOut() {
  const fit = map.cameraForBounds(cfg.bounds, { padding: padding(true) })?.zoom;
  if (fit !== undefined) map.setMinZoom(Math.max(0, fit - 0.1));
}
addEventListener('resize', () => ready && holdOut());
// Dragged off the study area, the map eases back to its edge once let go:
// the middle of the view stays over it. (Not maxBounds, which would also
// hold the story's whole-region views in closer than they ask.)
map.on('moveend', (e) => {
  if (!e.originalEvent) return;
  const c = map.getCenter(), [[w, s], [east, n]] = cfg.limit;
  const lng = Math.min(east, Math.max(w, c.lng)), lat = Math.min(n, Math.max(s, c.lat));
  if (lng !== c.lng || lat !== c.lat) map.easeTo({ center: [lng, lat], duration: reduce ? 0 : 500 });
});
/** The map changed: the new one faded up over the old once its tiles are
 *  in. A map is one layer or several laid over each other (mapStack), each
 *  at the opacity the story gives it, else its own. */
function putOn(spec: string | null) {
  wanted = spec;
  if (!ready) return;
  if (drawn === spec) {
    const then = afterShown;
    afterShown = null;
    retime(); // the same map on another card: nothing held over
    return void then?.();
  }
  drawn = spec;
  // A chart's bar picked on the old map: let go, as the new one isn't faded.
  if (picked) {
    const fig = picked.fig;
    picked = null;
    markPick(fig);
  }
  if (pending) drop(pending);
  pending = null;
  const layers = mapStack(spec).filter((x) => cfg.layers[x.id]);
  if (!layers.length) return fadeOut();
  const group: Drawn = layers.map((x) => {
    const st = cfg.layers[x.id].stream;
    const fill = st ? (isFilled(st) ? STREAM_FILL : undefined) : cfg.layers[x.id].outline ? outlineStyle(x.look).fill?.alpha : undefined;
    const base = x.opacity ?? cfg.layers[x.id].opacity ?? 0.85;
    return { lid: `story-${++made}`, opacity: layerHold.get(x.id) ?? base, base, id: x.id, look: x.look, year: x.year, ...(fill !== undefined ? { fill } : {}) };
  });
  pending = group;
  // Each under the light, so in the story's order: the first at the bottom.
  layers.forEach((x, k) => {
    const lid = group[k].lid, l = cfg.layers[x.id];
    // A streamed layer: its shapes (fetched with the service's key by the
    // site), each part filled in its colour and edged in it, as an outline is.
    if (l.stream) return addStoryStream(map, lid, { src: l.src, stream: l.stream }, 'light', firstRoad);
    // An outline: its edges as lines, over the light (crisp, not shaded)
    // and under the roads and names.
    if (l.outline) {
      // Its colour, and its fill if it has one, as the story's map: line says.
      const style = outlineStyle(x.look), colour = style.colour ?? l.outline.colour;
      map.addSource(lid, { type: 'vector', url: `pmtiles://${abs(l.src)}` });
      if (style.fill)
        map.addLayer(
          { id: `${lid}-fill`, type: 'fill', source: lid, 'source-layer': l.outline.layer, paint: { 'fill-color': style.fill.colour ?? colour, 'fill-opacity': 0, 'fill-opacity-transition': { duration: 0, delay: 0 } } },
          firstRoad,
        );
      map.addLayer(
        {
          id: lid, type: 'line', source: lid, 'source-layer': l.outline.layer,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': colour, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, l.outline.width * 0.7, 12, l.outline.width * 1.6], 'line-opacity': 0, 'line-opacity-transition': { duration: 0, delay: 0 } },
        },
        firstRoad,
      );
      return;
    }
    map.addSource(lid, { type: 'raster', url: layerUrl(l, x.look, x.year, keyPick?.id === x.id ? keyPick.ks : undefined), tileSize: 256 });
    map.addLayer(
      { id: lid, type: 'raster', source: lid, paint: { 'raster-resampling': 'nearest', 'raster-opacity': 0, 'raster-opacity-transition': { duration: 0, delay: 0 }, 'raster-fade-duration': 0 } },
      'light',
    );
  });
  const show = () => {
    map.off('sourcedata', check);
    clearTimeout(late);
    if (pending !== group) return;
    pending = null;
    const old = currentLayer;
    currentLayer = group;
    crossfade(old, group);
    const then = afterShown;
    afterShown = null;
    then?.();
  };
  // A map passed by before its tiles were in has had its sources dropped,
  // and their last events still come: asking after them then throws.
  const check = (e: maplibregl.MapSourceDataEvent) =>
    group.some((g) => g.lid === e.sourceId) && group.every((g) => !!map.getSource(g.lid) && map.isSourceLoaded(g.lid)) && show();
  map.on('sourcedata', check);
  const late = setTimeout(show, 1800);
}

/** A map fetched ahead, at the view it will be shown at, so it's there when
 *  the camera arrives rather than loading on the way. */
function warm(v: { map: string | null; at?: [number, number, number]; pitch?: number; centre?: boolean; orbit?: boolean }, act = false) {
  const ls = mapStack(v.map).filter((x) => cfg.layers[x.id] && !cfg.layers[x.id].outline && !cfg.layers[x.id].stream);
  if (!ls.length) return;
  const pitch = v.pitch ?? 0, pad = padding(act || !!v.centre);
  const c = v.at ? { center: [v.at[0], v.at[1]], zoom: v.at[2] + backOff() } : cover(pad, pitch);
  const screen = { w: innerWidth + Math.abs(pad.left - pad.right), h: innerHeight };
  // A phone's card that turns: the tiles all the way round fetched now, so
  // the turn isn't stopping to wait for them.
  if (narrow() && v.orbit) screen.w = screen.h = Math.hypot(screen.w, screen.h);
  for (const x of ls) valueTiles.warm(viewTiles(valueUrl(cfg.layers[x.id], x.look), { lng: c.center[0], lat: c.center[1], zoom: c.zoom, pitch }, screen));
}
/** The card you're on first, then the next one along with a different map. */
let warmLater = 0;
/** A card's videos fetched: the story's videos wait (preload="none", in
 *  parse.ts) until their card, or the card before it, is come to, rather
 *  than every clip in the story downloading as the page opens. */
const fetchVideos = (i: number) =>
  beatOf(i)?.querySelectorAll<HTMLVideoElement>('.media video').forEach((v) => v.preload !== 'auto' && (v.preload = 'auto'));
function warmAround(i: number) {
  const s = cfg.steps[i];
  if (s) warm(s, s.kind === 'act');
  fetchVideos(i);
  clearTimeout(warmLater);
  warmLater = window.setTimeout(() => {
    fetchVideos(i + 1);
    for (let j = i + 1; j < Math.min(cfg.steps.length, i + 4); j++) {
      const n = cfg.steps[j];
      if (n.map && n.map !== s?.map) return warm(n, n.kind === 'act');
    }
  }, 900);
}

// ---- A lighter map, for a slower device --------------------------------------------
// Flat ground (no 3D terrain) and no slow turns. The reader's choice under
// More, kept on their device; with none made, turned on by itself where the
// map is slow to draw in its first few flights, and said so.
const LIGHTER = 'ecoscapes:lighter-map';
const lighterChosen = previewing || rendering ? null : localStorage.getItem(LIGHTER);
let lighter = lighterChosen === 'on';
function setLighter(on: boolean) {
  lighter = on;
  if (on) stopSpin();
  if (ready) map.setTerrain(on ? null : { source: 'mesh', exaggeration: EXAGGERATION });
}
const chooseLighter = (on: boolean) => {
  localStorage.setItem(LIGHTER, on ? 'on' : 'off');
  setLighter(on);
};
if (!previewing && !rendering && lighterChosen === null) {
  // The time between frames while the camera moves: under about 20 a second,
  // by the middle one of the first sixty, is a slow device.
  const gaps: number[] = [];
  let last = 0;
  const sample = () => {
    const now = performance.now(), gap = now - last;
    last = now;
    if (!ready || !map.isMoving() || !mapSeen() || gap > 500) return;
    gaps.push(gap);
    if (gaps.length < 60) return;
    map.off('render', sample);
    // Chosen under More meanwhile: left as chosen.
    if (localStorage.getItem(LIGHTER) !== null || gaps.sort((a, b) => a - b)[30] < 50) return;
    setLighter(true);
    const note = document.createElement('p');
    note.className = 'lighter-note';
    note.setAttribute('role', 'status');
    note.textContent = 'We’ve made the map lighter so it runs smoothly on this device. You can change that under More.';
    document.body.append(note);
    setTimeout(() => note.remove(), 9000);
  };
  map.on('render', sample);
}

/** A part's title turns the land slowly under you while you read. */
let orbit = 0;
/** The view the camera is turning round, if a card's flight left it
 *  turning: the next card with the same view (and turning too) carries on
 *  the turn rather than swinging back to its starting bearing. */
let spinning = '';
/** The card's views being flown over (flyover: yes), and whether that was
 *  broken off, when it waits for the next view's time to pick up again. */
let over: { card: number; way: Flyover; t: number; last: number; pad: maplibregl.PaddingOptions; ground: number | null; off: { from: Aim; began: number } | null; drawn: string } | null = null, overLeft = false;
const stopSpin = () => { clearTimeout(orbit); spinning = ''; spinDir = 0; stopOver(); };
/** Which way the camera is turning round, 0 for not: kept while the map is
 *  out of sight, to turn on from there when it's back. */
let spinDir: 0 | 1 | -1 = 0;
const spinKey = (s: Omit<View, 'map'>, turning: boolean) => JSON.stringify([s.at ?? null, s.pitch ?? 0, s.bearing ?? 0, turning, s.orbitDir ?? 1]);
/** Round slowly: clockwise (the bearing growing), or anticlockwise (dir -1, orbit: true a). */
const spin = (dir: 1 | -1 = 1) => {
  if (reduce || lighter || (northLocked && !directing)) return;
  clearTimeout(orbit); // only ever one turn going
  spinDir = dir;
  // Out of sight (scrolled up to the top, the graph over it, another tab):
  // held, not turned, so the map isn't drawn 60 times a second for nobody.
  if (!mapSeen()) return;
  map.easeTo({ bearing: map.getBearing() + 30 * dir, duration: 30000, easing: (t) => t });
  orbit = window.setTimeout(() => spin(dir), 30000);
};
/** Whether the story's map can be seen: the story on screen, the graph's
 *  overlay not over it, the tab showing. */
const mapSeen = () => document.body.classList.contains('in-story') && !document.body.classList.contains('overlay-open') && !document.hidden;
let yearsHeld = false;
/** The map gone out of sight, or back: its turn and its years held, then
 *  carried on from where they were. */
function seenChanged() {
  if (!mapSeen()) {
    if (spinDir) (clearTimeout(orbit), map.stop());
    if (yearsPlaying && yearList.length > 1) (clearTimeout(yearTimer), (afterShown = null), (yearsHeld = true));
    return;
  }
  if (spinDir && !map.isMoving()) spin(spinDir);
  redrawSeen();
  if (yearsHeld) {
    yearsHeld = false;
    if (yearsPlaying && yearList.length > 1) toYear((yearList.indexOf(yearNow ?? yearList[0]) + 1) % yearList.length);
  }
}
document.addEventListener('visibilitychange', seenChanged);
/** The whole region filling the screen: zoomed until the study area covers
 *  it edge to edge rather than sitting small in the middle, a little closer
 *  still so its edge stays off screen; centred in what the words leave clear.
 *  Centring off to one side moves the region that way, bringing its far edge
 *  in by the difference in padding, so it's zoomed in by that much more; and
 *  a tilted map sees further at the top, roughly 1 / cos(tilt) further. */
function cover(pad: { top: number; bottom: number; left: number; right: number }, pitch: number) {
  const [[w, s], [e, n]] = cfg.bounds;
  const nw = maplibregl.MercatorCoordinate.fromLngLat([w, n]), se = maplibregl.MercatorCoordinate.fromLngLat([e, s]);
  const wide = innerWidth + Math.abs(pad.left - pad.right), high = innerHeight + Math.abs(pad.top - pad.bottom);
  const tilt = 1 / Math.cos((Math.min(pitch, 60) * Math.PI) / 180);
  const zoom = Math.log2(Math.max(wide / ((se.x - nw.x) * 512), (high * tilt) / ((se.y - nw.y) * 512))) + 0.2 + backOff();
  return { center: [(w + e) / 2, (s + n) / 2] as [number, number], zoom };
}
/** The camera to a step of the main story, turning once there if it orbits. */
/** Redrawn in the director: back on the same card with the camera just
 *  where it was, rather than flying there again. */
let resume = previewing ? readResume() : null;
/** A card that's a panorama: the map flies to where it was taken and fades
 *  into it (shared/story/pano.ts); any other card, off a panorama first. */
let panoDrop = 0;
const pano = panoStage({ map, el: document.getElementById('pano-stage')!, mix: document.getElementById('pano-mix')!, exaggeration: EXAGGERATION, reduce });
const fly = (i: number) => {
  const p = cfg.steps[i]?.pano, spot = p && cfg.panos?.[p.id];
  if (spot) {
    if (!ready) return;
    stopSpin();
    trackOnce('story_pano', { story: pageId() });
    const go = () => current === i && pano.enter(spot, p.height, reduce || instant, () => current === i && putOn(cardMap(i)));
    // From one panorama straight to another: the first faded back into the map first.
    return void (pano.active() && !pano.showing(spot) ? pano.leave(go) : go());
  }
  if (pano.active()) return pano.leave(() => current === i && fly(i));
  if (resume?.cam && ready && resume.at === i) return resumeAt(opens(i), cfg.steps[i].kind === 'act', opens(i).orbit);
  flyTo(opens(i), cfg.steps[i].kind === 'act', () => current === i && !shownKey, opens(i).orbit);
};
/** The camera to a view: its place (or the whole region), its tilt, framed
 *  as a part's title is (`turning`) or a card; once there, turning slowly
 *  round it if it orbits, while `still` says it's still wanted. */
/** A flight asked for before the map was in, made once it is. */
let flyLater: (() => void) | null = null;
/** The last flight: when it began, and how long it takes (ms). */
let flight = { from: 0, lasts: 0 };
/** `takes`, if given, is how long the flight takes (ms), however far. */
function flyTo(s: Omit<View, 'map'>, turning: boolean, still: () => boolean, orbits = turning, takes?: number) {
  if (!ready) return void (flyLater = () => flyTo(s, turning, still, orbits, takes));
  // Off a panorama first (a closer look's place, the view put back, the
  // next card): the photo fades back into the map, then the flight, if the
  // story's still on the same card.
  if (pano.active()) {
    const at = current;
    return void pano.leave(() => current === at && flyTo(s, turning, still, orbits, takes));
  }
  // The director's preview drawn again: the camera where it was, at the
  // step it was at (a card, or a closer look open on it).
  if (resume?.cam && resume.at === shownStep()) return resumeAt(s, turning, orbits);
  // Rendering films each card's own turn from its start (shared/tools/render-story.mjs).
  // Framed in the middle of the page (centre: yes), as a part's title is.
  const key = spinKey(s, turning || !!s.centre);
  if (orbits && spinning === key && !document.body.classList.contains('rendering')) return;
  stopSpin();
  const pitch = flat ? 0 : (s.pitch ?? 0), bearing = northLocked && !directing ? 0 : (s.bearing ?? 0);
  // Turning once it's there: listened for after the flight's begun, as
  // beginning it stops the one before (a card's turn), which says moveend too.
  const there = () => { if (orbits && still()) { spin(s.orbitDir ?? 1); spinning = key; } };
  const pad = padding(turning || !!s.centre);
  // Beside the director's editor, straight there: the view the card has, not the trip.
  const to = s.at ? { center: [s.at[0], s.at[1]] as [number, number], zoom: s.at[2] + backOff() } : cover(pad, pitch);
  // Longer the further it zooms: 2.6s for a step of a level or two, half a
  // second more for each level past that (a dive from the whole region down
  // to a valley, or back out), at most 6.5s.
  const dz = Math.abs(to.zoom - map.getZoom());
  const duration = reduce || arriving ? 0 : takes ?? (instant ? 0 : Math.min(6500, 2600 + 500 * Math.max(0, dz - 2)));
  // Off a panorama the view's centre isn't held to the ground (pano.ts):
  // flown down onto it, at its height under the ground's usual
  // exaggeration (which is easing back as it goes), and held there again
  // once landed -- held at once, the camera would lurch.
  if (!map.getCenterClampedToGround()) {
    const ex = (map as any).terrain?.exaggeration || 1;
    (to as { elevation?: number }).elevation = ((map.queryTerrainElevation(to.center) ?? 0) / ex) * EXAGGERATION;
    const hold = () => (map.isMoving() ? map.once('moveend', hold) : (map.setCenterClampedToGround(true), map.setMaxPitch(75)));
    setTimeout(hold, duration + 50);
  }
  flight = { from: performance.now(), lasts: duration };
  map.flyTo({ pitch, bearing, padding: pad, duration, essential: false, ...to, curve: 1.3 });
  map.isMoving() ? map.once('moveend', there) : there();
}
/** Redrawn in the director: the camera put back just where it was, and
 *  turning on from there if the step turns. */
function resumeAt(s: Omit<View, 'map'>, turning: boolean, orbits = turning) {
  stopSpin();
  map.jumpTo(resume!.cam!);
  resume = null;
  if (orbits) (spin(s.orbitDir ?? 1), (spinning = spinKey(s, turning || !!s.centre)));
}

// ---- The key ---------------------------------------------------------------------
const keyEl = document.getElementById('map-key')!;
const showKey = (i: number) => showKeyOf(cfg.steps[i]?.map ?? null);
// A part's title shows the bare land on purpose; anything else without a
// map is waiting on its data, and says which where the story names it (map:
// coming <its name>). A map that fails to load says so, and why.
const pendingEl = document.getElementById('pending')!;
const pendingText = pendingEl.querySelector('span')!;
const noMap = (on: boolean, coming?: string) => {
  pendingEl.hidden = !on;
  pendingEl.classList.remove('failed');
  if (on) pendingText.textContent = coming ? `Map coming: ${coming}` : 'Map data pending';
};
/** A layer of the card's map that couldn't be drawn: named, and why. */
map.on('error', (ev) => {
  const e = ev as unknown as { sourceId?: string; error?: Error };
  const sid = e.sourceId;
  if (!sid || !(sid.startsWith('story-'))) return;
  // Only the card's own map, as drawn now or on its way in.
  const drawn = [...(currentLayer ?? []), ...(pending ?? [])].find((g) => g.lid === sid);
  if (!drawn) return;
  const name = cfg.layers[drawn.id]?.name || drawn.id;
  pendingEl.hidden = false;
  pendingEl.classList.add('failed');
  pendingText.textContent = `Couldn't load ${name}: ${e.error?.message ?? 'its map files'}`;
});
/** The key to a map: each of its layers, the top one first, as you see
 *  them; and the same layers, at the same opacities, in the Map. */
/** The key in full, for a card's Legend tab; and its layers alone, no
 *  links, for the presenter's notes (Present mode), '' when there's no map. */
let fullKey = '', keyBody = '', metaBody = '', methodsBody = '';
/** A key whose entries are ranges in order (< 300 m, 300 – 900 m, > 1,800 m): shown as one bar, each part a colour to pick. */
const ordered = (legend: { label: string }[]) => legend.length >= 3 && legend.length <= 9 && legend.every((k) => /^\s*[<>≤≥]?\s*[\d,.]+/.test(k.label));
function showKeyOf(spec: string | null) {
  const stack = mapStack(spec).filter((x) => cfg.layers[x.id]);
  keyEl.hidden = !stack.length;
  if (!stack.length) return void ((keyBody = ''), (metaBody = ''), (methodsBody = ''), (keyHash = ''), (keyOpen = ''), fillLegends());
  // Fewer entries each when there are several, so the key stays short;
  // every one in the card's Legend tab, which has the room.
  const short = stack.length > 1 ? 5 : 8;
  const one = ({ id, look, year }: { id: string; look?: string; year?: number }, most = short) => {
    const l = cfg.layers[id];
    if (l.outline) {
      const s = outlineStyle(look), c = s.colour ?? l.outline.colour;
      return `<div class="key-layer"><strong>${esc(l.name.replace(/\s*\(outlines?\)$/, ''))}</strong><ul><li><i class="edge" style="--k:${c}"></i>Its edges</li>` +
        (s.fill ? `<li><i style="background:${s.fill.colour ?? c};opacity:${Math.max(0.35, s.fill.alpha)}"></i>Inside</li>` : '') + '</ul></div>';
    }
    // A layer with years: the one showing (playing, the story's, or its newest).
    const shown = !l.years.length ? null : yearNow !== null && l.years.includes(yearNow) ? yearNow : year !== undefined && l.years.includes(year) ? year : Math.max(...l.years);
    const legend = keyOf(l, look);
    // A ramp with no entries of its own: the scheme's ramp, or its makers' colours.
    // A satellite picture's colours are its palette, not a ramp: no key.
    const ramp = l.imagery ? [] : look
      ? (rampOf(look) ?? [toHex(themeColour(l.kind, specOf(l), look, 0, 1))])
      : ((l.colours ?? []) as [number, string][]).map(([, c]) => c);
    const key = legend.length
      ? `<ul class="${ordered(legend) ? 'seg' : 'chips'}">${legend.slice(0, most).map((k, i) => `<li${l.stream || l.imagery ? '' : ' class="pickable" role="button" tabindex="0" aria-pressed="false"'} data-layer="${esc(id)}" data-k="${i}"><i style="--k:${k.colour}"></i>${esc(k.label)}</li>`).join('')}${legend.length > most ? `<li>and ${legend.length - most} more</li>` : ''}</ul>`
      : ramp.length ? `<div class="ramp" style="background:linear-gradient(to right, ${ramp.join(', ')})"></div><div class="ends"><span>Less</span><span>More</span></div>` : '';
    // A streamed layer's makers, and what they ask to be said with it.
    const note = l.stream?.note || l.stream?.link
      ? `<p class="key-note">${l.stream.note ? esc(l.stream.note) + ' ' : ''}${l.stream.link ? `<a href="${esc(l.stream.link)}" target="_blank" rel="noopener">${esc(l.source || l.stream.link)}</a>` : ''}</p>`
      : '';
    // Playing through its years, the year is the timeline's own blue.
    const when = shown === null ? '' : shown === yearNow ? `<span class="key-comma">, </span><b class="key-year">${shown}</b>` : `, ${shown}`;
    return `<div class="key-layer"><strong>${esc(l.name)}${when}</strong>${key}${note}</div>`;
  };
  const open = `layers=${stack.map((x) => x.id).join(',')}` +
    (stack.some((x) => x.opacity !== undefined) ? `&opacity=${stack.filter((x) => x.opacity !== undefined).map((x) => `${x.id}:${x.opacity}`).join(',')}` : '') +
    (stack.some((x) => x.look) ? `&look=${stack.filter((x) => x.look).map((x) => `${x.id}:${x.look}`).join(',')}` : '');
  const foot = `${fine ? '<p class="drag">ⓘ Click the map to see what\'s there.</p>' : ''}<a class="button blue small key-open" href="${mapUrl(open)}">Open in the Map</a>`;
  keyEl.innerHTML = [...stack].reverse().map((x) => one(x)).join('') + foot;
  keyBody = [...stack].reverse().map((x) => one(x, Infinity)).join('');
  fullKey = keyBody + foot;
  // The Metadata tab: each layer's table and references from the documentation.
  metaBody = [...stack].reverse().map((x) => cfg.meta?.[x.id]).filter((m, i, a): m is NonNullable<typeof m> => !!m && a.indexOf(m) === i).map((m) =>
    `<div class="meta-layer"><strong>${esc(m.name)} metadata</strong>${m.tables.map((t) => `<table class="meta-table"><thead><tr><th>Type</th><th>Description</th></tr></thead><tbody>${t.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`).join('')}` +
    (m.license?.length ? `<h4>License</h4><table class="meta-table"><tbody>${m.license.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>` : '') + '</div>').join('');
  // The Methods tab: each layer's methods, then its references.
  methodsBody = [...stack].reverse().map((x) => cfg.meta?.[x.id]).filter((m, i, a): m is NonNullable<typeof m> => !!m && a.indexOf(m) === i && (!!m.methods?.length || !!m.refs.length)).map((m) =>
    `<div class="meta-layer"><strong>${esc(m.name)} methods</strong>${(m.methods ?? []).map((t) => `<p>${esc(t)}</p>`).join('')}` +
    (m.refs.length ? `<h4>References</h4>${m.refs.map((r) => `<p class="meta-ref">${r}</p>`).join('')}` : '') + '</div>').join('');
  // With the documentation's words, the credits too: who made each map showing, and the map under them
  // (what the map's own (i) strip said, which a portal with documentation no longer shows).
  if (metaBody) metaBody += `<div class="meta-layer"><strong>Credits</strong>${[...stack].reverse().filter((x) => cfg.layers[x.id]?.source).map((x) => `<p class="meta-ref"><b>${esc(cfg.layers[x.id].name)}</b>: ${esc(cfg.layers[x.id].source!)}</p>`).join('')}<p class="meta-ref">${esc(BASEMAP_CREDIT)}</p></div>`;
  fillLegends();
  keyStack = stack.map((x) => ({ ...x, year: yearOf(cfg.layers[x.id], x.year) }));
  dispatchEvent(new Event('story:tags')); // legend tags in the words, read against what the map now has
  keyOpen = mapUrl(open);
  keyHash = open;
  probeAgain();
  if (keyPick) markKey();
}
/** The year a layer is shown at: the one playing, the story's, or its newest. */
const yearOf = (l: Layer, year?: number) => (!l.years.length ? undefined : yearNow !== null && l.years.includes(yearNow) ? yearNow : year !== undefined && l.years.includes(year) ? year : Math.max(...l.years));
/** The layers the key is of, top last, each at the year it's shown. */
let keyStack: { id: string; look?: string; year?: number }[] = [];
let keyOpen = '';
/** The Map at an address (#layers=...), with the way back to this card: the Map shows a Back to story button for it. */
const mapUrl = (hash: string) => `${cfg.explore}?back=${encodeURIComponent(location.pathname + location.search + location.hash)}${hash ? `#${hash}` : ''}`;
/** The key's layers as the Map's address has them (empty with no map showing). */
let keyHash = '';

// ---- What's here: a click on the map -------------------------------------------------
// Any click on the map, any time: a small marker dropped there, and in the
// box beside the overview, what each of the map's layers holds there, as
// its key names it (as /map's inspector does). Read again for the same spot
// when the map changes (the next card, a year), so it stays the marker's.
const probeEl = document.getElementById('probe')!;
const probeDot = document.createElement('div');
probeDot.className = 'probe-dot';
const probeMarker = new maplibregl.Marker({ element: probeDot });
let probeAt: LngLat | null = null, probeAsk = 0;
const probeFiles = new Map<string, PMTiles>();
/** The byte a layer's file holds at a place (0: nothing there). */
async function byteAt(src: string, [lng, lat]: LngLat) {
  // The map's own reader of the file, where it has one: its header and
  // directories (and the tiles' fetches) shared rather than made again.
  let pm = probeFiles.get(src);
  if (!pm) probeFiles.set(src, (pm = readerFor(protocol, abs(src))));
  const reader = pm;
  const h = await reader.getHeader().catch((err) => {
    // A header that didn't come: asked for afresh next time.
    if (probeFiles.get(src) === reader) probeFiles.delete(src);
    forgetReader(protocol, reader);
    throw err;
  });
  if (lng < h.minLon || lng > h.maxLon || lat < h.minLat || lat > h.maxLat) return 0;
  const n = 2 ** h.maxZoom, fx = ((lng + 180) / 360) * n, fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const x = Math.floor(fx), y = Math.floor(fy);
  const t = await pm.getZxy(h.maxZoom, x, y);
  if (!t) return 0;
  const px = await grey(new Blob([t.data], { type: 'image/webp' })), size = Math.sqrt(px.length);
  return px[Math.min(size - 1, Math.floor((fy - y) * size)) * size + Math.min(size - 1, Math.floor((fx - x) * size))];
}
const roundNum = (v: number) => v.toLocaleString('en-CA', { maximumSignificantDigits: 3 });
/** One layer's line: its class (or value) there, in the colour it's drawn in. */
/** A streamed layer's lines at a point: each of its parts there, top first. */
async function streamProbe(l: Layer, at: LngLat) {
  const lids = (currentLayer ?? []).filter((g) => g.id === l.id).flatMap((g) => [g.lid, `${g.lid}-fill`]);
  const parts = await partsHere(map, lids, { src: l.src, stream: l.stream! }, at);
  // Pictures: only the service knows what's in them.
  if (!parts) return '';
  if (!parts.length) return `<li class="none"><i></i><span><b>Nothing mapped here</b><small>${esc(l.name)}</small></span></li>`;
  // A shape with a name of its own says it, and its kind where there are several.
  return parts.map((p) => `<li><i style="--k:${p.colour}"></i><span><b>${esc(p.name ?? p.label)}</b><small>${esc(p.name && l.stream!.parts.length > 1 ? `${p.label} · ${l.name}` : l.name)}</small></span></li>`).join('');
}
async function probeLine(x: { id: string; look?: string; year?: number }, at: LngLat) {
  const l = cfg.layers[x.id];
  if (l?.stream) return streamProbe(l, at);
  // A satellite picture's bytes are its colours, not values: nothing to read.
  if (!l || l.outline || l.imagery) return '';
  const src = x.year !== undefined ? l.yearsSrc.replace('{year}', String(x.year)) : l.src;
  const b = await byteAt(src, at);
  const name = `${esc(l.name)}${x.year !== undefined ? `, ${x.year}` : ''}`;
  if (!b) return `<li class="none"><i></i><span><b>Nothing mapped here</b><small>${name}</small></span></li>`;
  // The colour the map draws it in (its table, made for the map).
  const t = tables.get(`${abs(src)}#${x.look ?? 'own'}`) ?? (x.look ? themeTable(l.kind, specOf(l), x.look) : ownTable(specOf(l)));
  const colour = `rgb(${t[b * 4]}, ${t[b * 4 + 1]}, ${t[b * 4 + 2]})`;
  const k = entryOf(specOf(l), b), key = l.legend[k];
  const v = l.enc.lo + ((b - 1) / 254) * (l.enc.hi - l.enc.lo);
  // In the key's words; a measurement by its value and unit.
  const what = l.unit !== undefined ? `${roundNum(v)} ${l.unit}` : key?.label || roundNum(v);
  return `<li><i style="--k:${colour}"></i><span><b>${esc(what)}</b><small>${name}</small></span></li>`;
}
async function probe(at: LngLat) {
  probeAt = at;
  probeMarker.setLngLat(at).addTo(map);
  const ask = ++probeAsk;
  const shown = [...keyStack].reverse();
  let lines = '';
  try {
    lines = (await Promise.all(shown.map((x) => probeLine(x, at)))).join('');
  } catch (err) {
    console.warn('What\'s here not read:', err);
    lines = '<li class="none"><i></i><span><b>Couldn\'t read the map here just now</b></span></li>';
  }
  if (ask !== probeAsk) return;
  const [lng, lat] = at;
  probeEl.innerHTML = `<strong>What's here</strong>` +
    (lines ? `<ul>${lines}</ul>` : `<p class="probe-hint">${shown.some((x) => cfg.layers[x.id]?.imagery) ? 'This map is a picture with no values to read.' : 'This card has no map layer to read.'}</p>`) +
    `<p class="probe-at">${Math.abs(lat).toFixed(3)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(3)}° ${lng >= 0 ? 'E' : 'W'}</p>` +
    (lines && keyOpen ? `<a class="probe-open" href="${keyOpen}">Open in the Map</a>` : '') +
    (cfg.comments ? `<button type="button" class="probe-comment">Add a comment</button>` : '');
}
// Add a comment: the box, for the spot the marker is on, with the map showing.
probeEl.addEventListener('click', (e) => {
  if (!cfg.comments || !probeAt || !(e.target as HTMLElement).closest('.probe-comment')) return;
  const c = map.getCenter();
  openCommentBox(cfg.comments.url, cfg.comments.contact, {
    lng: probeAt[0], lat: probeAt[1], url: location.href,
    mode: document.body.classList.contains('presenting') ? 'present' : document.body.classList.contains('reading') ? 'read' : 'story',
    camera: { lng: c.lng, lat: c.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() },
    layers: keyStack.map((x) => ({ id: x.id, look: x.look, year: x.year })),
    viewport: [innerWidth, innerHeight],
  });
});
// On a computer the overview and What's here share the open map's top right:
// a click on the map shows What's here, and it goes back to the overview after
// 15 seconds with nothing touched (another click, or a touch of the box itself,
// starts them again), or by its Back to map button.
const topRight = document.getElementById('topright')!;
let askTimer = 0;
const askOver = () => (clearTimeout(askTimer), topRight.classList.remove('asking'));
function askProbe() {
  topRight.classList.add('asking');
  clearTimeout(askTimer);
  askTimer = window.setTimeout(askOver, 15000);
}
document.getElementById('probe-back')!.addEventListener('click', askOver);
for (const ev of ['pointerdown', 'wheel', 'scroll'] as const) probeEl.addEventListener(ev, () => topRight.classList.contains('asking') && askProbe(), { passive: true });
/** The map changed under the marker: what's there now. */
// Only while its box is up (never on a phone, which has none): opened again,
// by a click on the map, it's read afresh.
const probeAgain = () => probeAt && !narrow() && topRight.classList.contains('asking') && probe(probeAt);

// ---- A card's tabs: Story, Legend, and Chart where it has one ---------------------
// Legend: the key to the map showing, in full, in place of the card's
// words. Chart (chart:): its words (chart-desc:) and the chart, counted
// when the card comes up. Each card opens on its story; Legend is greyed
// out while there's no map to key.
type Tab = 'story' | 'legend' | 'chart' | 'methods' | 'meta' | 'about';
function fillLegends() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('.card-tabs [data-tab="legend"]')) b.disabled = !!keyEl.hidden;
  // Metadata: greyed out where the documentation has nothing for the map showing.
  const anyMeta = Object.keys(cfg.meta ?? {}).length > 0;
  for (const b of document.querySelectorAll<HTMLButtonElement>('.card-tabs [data-tab="meta"]')) (b.hidden = !anyMeta), (b.disabled = !metaBody);
  for (const b of document.querySelectorAll<HTMLButtonElement>('.card-tabs [data-tab="methods"]')) (b.hidden = !anyMeta), (b.disabled = !methodsBody);
  for (const b of document.querySelectorAll<HTMLButtonElement>('.card-tabs [data-tab="about"]')) (b.hidden = !anyMeta), (b.disabled = !metaBody && !methodsBody);
  for (const c of document.querySelectorAll<HTMLElement>('.card[data-tab="about"]')) cardTab(c, 'about');
  for (const c of document.querySelectorAll<HTMLElement>('.card[data-tab="methods"]')) {
    if (!methodsBody) cardTab(c, 'story');
    else c.querySelector<HTMLElement>('.card-methods')!.innerHTML = methodsBody;
  }
  for (const c of document.querySelectorAll<HTMLElement>('.card[data-tab="meta"]')) {
    if (!metaBody) cardTab(c, 'story');
    else c.querySelector<HTMLElement>('.card-meta:not(.card-methods)')!.innerHTML = metaBody;
  }
  for (const c of document.querySelectorAll<HTMLElement>('.card[data-tab="legend"]')) {
    if (keyEl.hidden) cardTab(c, 'story');
    else c.querySelector<HTMLElement>('.card-legend')!.innerHTML = fullKey;
  }
  // A computer has the key under the card, not behind a tab (the style sheet
  // shows it there, and nowhere else). Only the card showing is seen, so only
  // its key is written; each card's is written as it's come to.
  const stack = document.querySelector<HTMLElement>('.beat.now:is(.chapter, .section) > .stack');
  if (stack) {
    let under = stack.querySelector<HTMLElement>(':scope > .read-legend');
    if (!under) {
      under = document.createElement('div');
      under.className = 'card-legend read-legend';
      stack.querySelector(':scope > .card')?.after(under);
    }
    under.hidden = !!keyEl.hidden;
    under.innerHTML = keyEl.hidden ? '' : fullKey;
  }
  markKey();
}
function cardTab(card: HTMLElement, want: Tab) {
  const tab: Tab = want === 'legend' && keyEl.hidden ? 'story' : want === 'chart' && !card.querySelector('.card-chart') ? 'story' : want === 'meta' && !metaBody ? 'story' : want === 'methods' && !methodsBody ? 'story' : want === 'about' && !metaBody && !methodsBody ? 'story' : want;
  if (tab === 'story') delete card.dataset.tab;
  else card.dataset.tab = tab;
  card.querySelectorAll<HTMLElement>('.card-tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  const legend = card.querySelector<HTMLElement>('.card-legend')!, chart = card.querySelector<HTMLElement>('.card-chart');
  legend.hidden = tab !== 'legend';
  if (tab === 'legend') (legend.innerHTML = fullKey), markKey();
  if (chart) chart.hidden = tab !== 'chart';
  const methods = card.querySelector<HTMLElement>('.card-methods');
  if (methods) {
    methods.hidden = tab !== 'methods' && !(tab === 'about' && methodsBody);
    if (!methods.hidden) methods.innerHTML = methodsBody;
  }
  const meta = card.querySelector<HTMLElement>('.card-meta:not(.card-methods)');
  if (meta) {
    meta.hidden = tab !== 'meta' && !(tab === 'about' && metaBody);
    if (!meta.hidden) meta.innerHTML = metaBody;
  }
  card.scrollTop = 0;
}
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('.card-tabs [data-tab]');
  if (!b || b.disabled) return;
  const card = b.closest<HTMLElement>('.card')!;
  // In Read they're pills with no Story tab beside them: pressed again, the
  // story is back.
  const again = card.dataset.tab === b.dataset.tab && (b.dataset.tab === 'about' || document.body.classList.contains('reading'));
  cardTab(card, again ? 'story' : (b.dataset.tab as Tab));
});
// Left and right between them, as tabs go; up and down still walk the story.
document.addEventListener('keydown', (e) => {
  const b = (e.target as Element).closest?.<HTMLButtonElement>('.card-tabs [data-tab]');
  if (!b || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.stopPropagation();
  e.preventDefault();
  const card = b.closest<HTMLElement>('.card')!, tabs = [...card.querySelectorAll<HTMLButtonElement>('.card-tabs [data-tab]')].filter((x) => !x.disabled && x.offsetParent);
  const to = tabs[tabs.indexOf(b) + (e.key === 'ArrowRight' ? 1 : -1)];
  if (!to) return;
  to.focus();
  cardTab(card, to.dataset.tab as Tab);
});

// ---- The story slid away -----------------------------------------------------------
/** The handle on a card's edge: the cards (and a closer look's words) slid
 *  off to the left for a clear view of the map, the line staying to step on
 *  with; the handle by the line brings them back. Not kept between visits. */
document.addEventListener('click', (e) => {
  const t = e.target as Element;
  const was = document.body.classList.contains('story-hidden');
  if (t.closest('.card-away')) document.body.classList.add('story-hidden');
  else if (t.closest('#story-back')) document.body.classList.remove('story-hidden');
  // A closer look open stays (and its place on the map), and takes the
  // room the cards leave, or makes way as they come back.
  if (was !== document.body.classList.contains('story-hidden')) setTimeout(placeLookPanel, 480);
});

// ---- The charts ------------------------------------------------------------------
/** Each card's chart (chart:), below it: its layer's ground in each class,
 *  counted from the layer's area sample (shared/lib/area-count.ts) inside
 *  the study area -- or, "in view", inside what's on screen, counted again
 *  as the map moves. Shown or hidden all together, as the reader last had
 *  them; shown to begin with. */
const CHARTS = 'ecoscapes-charts';
let chartsOn = (() => { try { return localStorage.getItem(CHARTS) !== 'off'; } catch { return true; } })();
const showCharts = () => {
  document.body.classList.toggle('charts-off', !chartsOn);
  document.querySelectorAll<HTMLButtonElement>('.chart-toggle').forEach((b) => {
    b.setAttribute('aria-expanded', String(chartsOn));
    b.querySelector('span')!.textContent = chartsOn ? 'Hide' : 'Show chart';
    b.title = chartsOn ? 'Hide the charts' : 'Show the charts';
  });
  fitCards();
};
/** With the charts hidden, each card's own height, for it to grow down from
 *  (story.css): measured unstretched, all read before any is set. */
function fitCards() {
  if (chartsOn) return;
  const cards = [...document.querySelectorAll<HTMLElement>('.stack:has(> .chart) > .card')];
  cards.forEach((c) => (c.style.minHeight = '0'));
  const hs = cards.map((c) => { const s = getComputedStyle(c); return c.scrollHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom); });
  cards.forEach((c, k) => (c.style.setProperty('--card-h', `${hs[k]}px`), (c.style.minHeight = '')));
}
// Once a frame at most while a window is dragged (it sends dozens of these).
let fitFrame = 0;
addEventListener('resize', () => (fitFrame ||= requestAnimationFrame(() => ((fitFrame = 0), fitCards()))));
document.fonts.ready.then(fitCards);
showCharts();
document.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('.chart-toggle')) return;
  chartsOn = !chartsOn;
  try { localStorage.setItem(CHARTS, chartsOn ? 'on' : 'off'); } catch {}
  showCharts();
  if (chartsOn) drawChart(current);
});
// ---- More below ---------------------------------------------------------------------
/** A card whose words run past its foot (most often one squeezed by its
 *  chart): a fade over its foot and a "Scroll" pill that scrolls it on. At
 *  the end it reads "Next", so the reader knows they've seen it all, and
 *  steps the story on. It sits beside the card in its stack, not in it, so
 *  it stays put while the words move. */
const moreCards = [...document.querySelectorAll<HTMLElement>('.stack > .card')];
/** What each card's pill was last set to, so a scroll frame that changes
 *  nothing writes nothing: the two sizes are inherited by everything in
 *  the stack, and setting them, even unchanged, styles it all again. */
const moreWas = new WeakMap<HTMLElement, string>();
const moreOf = (c: HTMLElement) => {
  // Everything read first, then written: a read after a write makes the
  // page lay itself out again in between.
  // Less the room the pill itself makes (story.css: .has-more's 52px, over the
  // card's own 26px), or a card that now fits would keep it up.
  const stack = c.parentElement!;
  const on = c.scrollHeight - c.clientHeight - (stack.classList.contains('has-more') ? 26 : 0) > 6;
  const end = on && c.scrollHeight - c.clientHeight - c.scrollTop <= 6;
  const foot = on ? `${c.offsetTop + c.offsetHeight}px` : '', w = on ? `${c.offsetWidth}px` : '';
  const now = `${on}|${end}|${foot}|${w}`;
  if (moreWas.get(c) === now) return;
  moreWas.set(c, now);
  stack.classList.toggle('has-more', on);
  stack.classList.toggle('at-end', end);
  const word = stack.querySelector(':scope > .card-more span');
  if (word) word.textContent = end ? 'Next' : 'Scroll';
  if (!on) return;
  stack.style.setProperty('--more-foot', foot);
  stack.style.setProperty('--more-w', w);
};
/** A card looked at again on its next frame, once however often it's asked. */
const moreSoon = new Set<HTMLElement>();
const moreLater = (c: HTMLElement) => {
  if (!moreSoon.size) requestAnimationFrame(() => {
    const all = [...moreSoon];
    moreSoon.clear();
    all.forEach(moreOf);
  });
  moreSoon.add(c);
};
// A card taken off the page (the director's words put in afresh) is let be.
const moreRo = new ResizeObserver((es) => es.forEach((e) => {
  const card = (e.target as HTMLElement).closest('.stack')?.querySelector<HTMLElement>(':scope > .card');
  if (card) moreLater(card);
}));
for (const c of moreCards) {
  const pill = document.createElement('div');
  pill.className = 'card-more';
  pill.innerHTML = '<button type="button" tabindex="-1"><span>Scroll</span> <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>';
  c.after(pill);
  c.addEventListener('scroll', () => moreLater(c), { passive: true });
  moreRo.observe(c);
  for (const k of c.children) moreRo.observe(k);
}
// The arc's card is filled anew at each stop: its words looked at again.
const dCard = document.querySelector<HTMLElement>('div.detour .stack > .card');
if (dCard) new MutationObserver(() => moreOf(dCard)).observe(dCard, { childList: true, subtree: true, characterData: true });
document.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('.card-more button')) return;
  const c = (e.target as Element).closest('.stack')?.querySelector<HTMLElement>(':scope > .card');
  if (!c) return;
  if (c.parentElement!.classList.contains('at-end')) step(1);
  else c.scrollBy({ top: c.clientHeight * 0.7, behavior: reduce ? 'auto' : 'smooth' });
});

/** The card a step's chart sits under: its own, or a closer look's card. */
const cardOf = (i: number) => (cfg.steps[i]?.kind === 'stop' ? cfg.steps.findLastIndex((x, j) => j < i && (x.kind === 'section' || x.kind === 'chapter')) : i);
/** What's on screen, as a shape: the map's edges on the ground. */
const onScreen = (): Shape => {
  const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight;
  const pts = [[0, 0], [w / 2, 0], [w, 0], [w, h / 2], [w, h], [w / 2, h], [0, h], [0, h / 2]].map(([x, y]) => map.unproject([x, y]).toArray() as LngLat);
  return [[[...pts, pts[0]]]];
};
/** A layer to count: its sample, and its full-detail tiles for a view
 *  close enough to count pixel by pixel (area-count.ts) -- where the
 *  sample would be a few dozen points. Kept, and its decoded tiles with it. */
const sources = new Map<string, Source>();
const sourceOf = (l: Layer): Source => {
  let s = sources.get(l.id);
  if (!s) {
    const pm = readerFor(protocol, abs(l.src));
    const made: Source = {
      sample: l.sample!,
      tile: async (x, y) => {
        try {
          return (await pm.getZxy(12, x, y))?.data ?? null;
        } catch (err) {
          // Its reader let go (a failed header stays failed): the next count
          // makes a fresh one.
          if (sources.get(l.id) === made) sources.delete(l.id);
          forgetReader(protocol, pm);
          throw err;
        }
      },
    };
    s = made;
    sources.set(l.id, s);
  }
  return s;
};
// ---- Where a card's chart is drawn ---------------------------------------------------
// On a computer, on the card's Chart tab; on a small screen (no overview),
// under the card, shown or hidden with the rest.
const docked = !!mm;
let chartAsk = 0;
const studyCounts = new Map<string, ReturnType<typeof countAll>>();
/** `asked`: wanted now (the phone's panel), whether or not charts are shown. */
async function drawChart(i: number, asked = false) {
  const c = cfg.steps[i]?.chart, l = c && cfg.layers[c.id];
  const fig = document.querySelector<HTMLElement>(`${docked ? '.card-chart > .chart' : '.stack > .chart'}[data-chart="${cardOf(i)}"]`), body = fig?.querySelector<HTMLElement>('.chart-body');
  // A streamed layer has no area sample to count (shared/lib/streams.ts): not yet charted.
  if (c && l?.stream && body) return void (body.innerHTML = '<p class="chart-wait">A chart of this map is on its way.</p>');
  if (!c || !l?.sample || !fig || !body || (!docked && !chartsOn && !asked)) return;
  const ask = ++chartAsk;
  try {
    // A chart of the study area counts the same every time: counted once.
    let counts: Awaited<ReturnType<typeof countAll>>;
    if (c.view) counts = await countAll([sourceOf(l)], [cfg.study, onScreen()]);
    else {
      let p = studyCounts.get(c.id);
      if (!p) {
        studyCounts.set(c.id, (p = countAll([sourceOf(l)], [cfg.study])));
        p.catch(() => studyCounts.get(c.id) === p && studyCounts.delete(c.id));
      }
      counts = await p;
    }
    if (ask !== chartAsk) return;
    // In the colours the card's map draws it in.
    const look = mapStack(cfg.steps[cardOf(i)].map).find((x) => x.id === c.id)?.look;
    body.innerHTML = chartHtml(chartLayer(l), c.view ? "what's in view" : 'the study area', barsOf(chartLayer(l), keyOf(l, look), counts));
    fig.dataset.layer = c.id;
    // A bar picked before it counted again: picked still, if it's still there.
    if (picked?.fig === fig && !body.querySelector(`.bar[data-k="${picked.k}"]`)) pick(fig, null);
    else markPick(fig);
  } catch (err) {
    console.warn(`Chart of ${c.id} not counted:`, err);
    if (ask === chartAsk) body.innerHTML = '<p class="chart-wait">The chart couldn\'t be counted just now.</p>';
  }
}
let recount = 0;
map.on('moveend', () => {
  if (!cfg.steps[current]?.chart?.view) return;
  clearTimeout(recount);
  recount = window.setTimeout(() => drawChart(current), 250);
});
/** The bar picked, by its chart and its classes: picked out on the map,
 *  the rest of the layer faded back, until it's clicked again, another
 *  is, or the map changes. Kept while a chart in view counts again. */
let picked: { fig: HTMLElement; k: string } | null = null;
/** A chart's bars as the pick has them: the picked one pressed, its ground
 *  written under the chart. */
function markPick(fig: HTMLElement) {
  const on = picked?.fig === fig ? picked.k : null;
  let tell: string | undefined;
  fig.querySelectorAll<HTMLElement>('.bar').forEach((b) => {
    const me = b.dataset.k === on;
    b.setAttribute('aria-pressed', String(me));
    if (me) tell = b.dataset.tell;
  });
  fig.classList.toggle('picking', tell !== undefined);
  const foot = fig.querySelector<HTMLElement>('.chart-foot');
  if (foot) foot.textContent = tell ?? foot.dataset.rest ?? '';
  // While one is picked: a chip to show every category again, and how else to undo it.
  // On the card it sits below the chart's own frame, so the chart keeps its size.
  const outside = fig.parentElement?.classList.contains('card-chart') ? fig.parentElement : null;
  const undo = (outside ?? fig).querySelector<HTMLElement>(':scope > .chart-undo, :scope > .chart-body .chart-undo');
  if (tell === undefined) return void undo?.remove();
  if (!undo && foot) {
    (outside ?? foot).insertAdjacentHTML(outside ? 'beforeend' : 'afterend', '<div class="chart-undo"><button type="button" class="chip">Show all categories</button><small>or click the legend item again.</small></div>');
  }
}
/** A raster on the map given a new file, the one fading into the other: the
 *  new one in over it (once its tiles are in), the old one out behind. Asked
 *  again before then, only the newest is shown. */
const STALE = new WeakMap<Drawn[number], string[]>();
let swaps = 0;
const PICK_FADE = 900;
function blendTo(g: Drawn[number], url: string) {
  const was = g.lid, lid = `${was.split('~')[0]}~${++swaps}`;
  const order = map.getStyle().layers.map((x) => x.id), above = order[order.indexOf(was) + 1];
  if (!map.getLayer(was)) return;
  map.addSource(lid, { type: 'raster', url, tileSize: 256 });
  map.addLayer(
    { id: lid, type: 'raster', source: lid, paint: { 'raster-resampling': 'nearest', 'raster-opacity': 0, 'raster-opacity-transition': { duration: 0, delay: 0 }, 'raster-fade-duration': 0 } },
    above,
  );
  g.lid = lid;
  STALE.set(g, [...(STALE.get(g) ?? []), was]);
  const gone = (ids: string[]) => ids.forEach((id) => {
    if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(id)) map.removeSource(id);
  });
  let shown = false;
  const show = () => {
    map.off('sourcedata', check);
    clearTimeout(late);
    // Asked again since: that one will clear up.
    if (shown || g.lid !== lid) return;
    shown = true;
    const old = STALE.get(g) ?? [];
    STALE.delete(g);
    const from = old.map((id) => (map.getLayer(id) ? Number(map.getPaintProperty(id, 'raster-opacity') ?? 0) : 0));
    const start = performance.now();
    // By the frame, as one map gives way to another (crossfade): the old
    // held so the two together keep the map's strength all the way.
    const frame = (now: number) => {
      // The story's gone on to another map, or another pick: tidy and stop.
      if (!currentLayer?.includes(g) || g.lid !== lid || !map.getLayer(lid)) return gone(old);
      const t = reduce ? 1 : Math.min(1, (now - start) / PICK_FADE), e = t * t * (3 - 2 * t);
      map.setPaintProperty(lid, 'raster-opacity', g.opacity * e);
      old.forEach((id, k) => {
        if (map.getLayer(id)) map.setPaintProperty(id, 'raster-opacity', (from[k] * (1 - e)) / (1 - Math.min(from[k], 0.9) * e));
      });
      if (t < 1) requestAnimationFrame(frame);
      else gone(old);
    };
    requestAnimationFrame(frame);
  };
  // Once its tiles are in, so there's something to fade to.
  const check = (e: maplibregl.MapSourceDataEvent) => e.sourceId === lid && !!e.tile && !!map.getSource(lid) && map.isSourceLoaded(lid) && show();
  map.on('sourcedata', check);
  const late = setTimeout(show, 1500);
}
function pick(fig: HTMLElement, k: string | null) {
  const was = picked?.fig;
  picked = k === null ? null : { fig, k };
  if (was && was !== fig) markPick(was);
  markPick(fig);
  const id = fig.dataset.layer, l = id ? cfg.layers[id] : undefined;
  if (!l) return;
  const only = k === null ? undefined : k.split(',').map(Number);
  for (const g of currentLayer ?? []) {
    if (g.id !== id) continue;
    // At the card's year, as a key entry picked is (pickKey).
    blendTo(g, layerUrl(l, g.look, g.year, only));
  }
}
document.addEventListener('click', (e) => {
  const undo = (e.target as Element).closest<HTMLElement>('.chart-undo .chip');
  if (undo) return picked && pick(picked.fig, null);
  const b = (e.target as Element).closest<HTMLElement>('.chart .bar'), fig = b?.closest<HTMLElement>('.chart');
  if (!b || !fig) return;
  pick(fig, picked?.fig === fig && picked.k === b.dataset.k ? null : b.dataset.k!);
});

// ---- The scroll ------------------------------------------------------------------
// The step crossing the middle of the screen is the one the map shows.
const stepEls = [...document.querySelectorAll<HTMLElement>('.beat')];
const beatOf = (i: number) => document.querySelector<HTMLElement>(`.beat[data-i="${i}"]`);
const prev = document.getElementById('prev') as HTMLButtonElement;
const next = document.getElementById('next') as HTMLButtonElement;
const notches = [...document.querySelectorAll<HTMLAnchorElement>('.ch a')];
const chGroups = [...document.querySelectorAll<HTMLElement>('.ch')];
const actBars = [...document.querySelectorAll<HTMLElement>('.act-bar')];
const shade = document.getElementById('shade')!;
let current = -1;
/** The card's extra views (view-at:): the one the camera's at (-1 the card's
 *  own), the one its narration last called for, and whether the reader has
 *  moved the map by hand, when the narration leaves it where it is. */
let viewAtNow = -1, viewAtDue = -1, viewAtLeft = false;
// Counted (shared/lib/track.ts): how far into the story a reader gets and how
// long it was on screen, sent as they leave, and whether they reached the end.
let furthest = 0, furthestSent = -1, secondsSent = 0;
// Only time with the tab on screen counts: `shownSince` is 0 while it is hidden.
let shownMs = 0, shownSince = document.hidden ? 0 : performance.now();
const secondsOn = () => Math.round((shownMs + (shownSince ? performance.now() - shownSince : 0)) / 1000);
document.addEventListener('visibilitychange', () => {
  if (shownSince) shownMs += performance.now() - shownSince;
  shownSince = document.hidden ? 0 : performance.now();
});
atLeave(() => {
  // Sent again only for a new card or half a minute more, so flicking between
  // tabs doesn't use up events. Both values are totals: the last one sent counts.
  const seconds = secondsOn();
  if (furthest === furthestSent && seconds - secondsSent < 30) return;
  furthestSent = furthest;
  secondsSent = seconds;
  send('story_depth', { story: pageId(), card: furthest, of: cfg.steps.length, seconds });
});
// How far each kind of reader gets, to see whether a story is pitched right:
// one value holding the story, their answer to "How would you like to explore EcoScapes?" and
// the mark passed, because Umami's chart can't join two events.
const marks = [[0, 'start'], [0.25, '25%'], [0.5, '50%'], [0.75, '75%'], [0.9, '90%']] as const;
function countReach(i: number) {
  const who = story.dataset.level ?? readLevel();
  for (const [share, mark] of marks) {
    if (i >= share * cfg.steps.length) trackOnce('story_reach', { reach: `${pageId()} · ${who || 'not said'} · ${mark}` });
  }
}
/** On a computer the cards stand still (story.css): one card at a time,
 *  in the same place, the new one's words sliding in over the old. Into a
 *  part's title, the card (and the overview and key under it) slides out
 *  to the left; out of one, they slide back in. */
function swapCards(was: number, i: number) {
  const stackOf = (k: number) => beatOf(k)?.querySelector<HTMLElement>(':scope > .stack') ?? null;
  const from = stackOf(was), to = stackOf(i);
  for (const el of document.querySelectorAll<HTMLElement>('.beat > .stack:is(.swap, .arrive, .depart)')) el.classList.remove('swap', 'arrive', 'depart');
  const play = (el: HTMLElement, c: string) => (void el.offsetWidth, el.classList.add(c));
  if (to) play(to, from ? 'swap' : 'arrive');
  else if (from) play(from, 'depart');
  document.body.classList.toggle('on-part', !to);
  redrawSeen();
}
function enter(i: number) {
  if (i === current || detour) return;
  const was = current;
  beatOf(current)?.classList.remove('now');
  current = i;
  beatOf(i)?.classList.add('now');
  furthest = Math.max(furthest, i);
  countReach(i);
  if (i >= cfg.steps.length) {
    trackOnce('story_finished', { story: pageId() });
    dispatchEvent(new Event('story:finished'));
  }
  // A colour picked out from a tag in the words goes back with the card.
  if (keyPick) pickKey(keyPick.id, []);
  scripted = '';
  swapCards(was, i);
  resetViews();
  drawViews();
  layerHold = new Map(); // before this card's map is put on
  dispatchEvent(new Event('story:at')); // rail lab
  next.disabled = i >= cfg.steps.length;
  const toolNext = document.getElementById('tool-next') as HTMLButtonElement | null;
  if (toolNext) toolNext.disabled = next.disabled;
  markDebug();
  const s = cfg.steps[i];
  if (!s) {
    placeRail(i);
    closePop(false);
    startYears(-1);
    putOn(null);
    keyEl.hidden = true;
    noMap(false);
    shade.classList.add('act');
    return;
  }
  warmAround(i);
  // The card's own map from here: a closer look left open on the card
  // before let go of, or its years (and turning) would wait on it for good.
  shownKey = '';
  startYears(i);
  pauseVideos(beatOf(i));
  showKey(i);
  // The card's colour read once, before any is set: read between the sets,
  // each read made the page work out its styles again.
  const colour = getComputedStyle(beatOf(i) ?? story).getPropertyValue('--c') || '#fff';
  for (const el of [side, railEl, document.getElementById('dock')!, document.getElementById('topright')!, probeDot, document.getElementById('lightbox')!]) el.style.setProperty('--c', colour);
  closePop(false);
  cardArea();
  openTimes();
  // Down to a panorama over the bare land: its own map goes on once the
  // photo covers the map (pano.ts). Up from one, the next map once the
  // camera has climbed: put on low and looking out to the horizon, a map's
  // tiles are many and slow, and the flight stutters.
  if (s.pano && cfg.panos?.[s.pano.id]) putOn(null);
  else if (pano.active()) setTimeout(() => current === i && putOn(cardMap(i)), pano.OUT + 2000);
  else putOn(cardMap(i));
  noMap(s.kind !== 'act' && !s.map && !s.pano, s.coming);
  fly(i);
  // A panorama a card or two on: made ready once the camera here is still,
  // so its photo isn't loading in the middle of the flight to it.
  const soon = cfg.steps.slice(i + 1, i + 3).find((x) => x.pano)?.pano, ahead = soon && cfg.panos?.[soon.id];
  if (ahead) map.isMoving() ? map.once('moveend', () => current === i && pano.prepare(ahead)) : pano.prepare(ahead);
  // No panorama here or near (a card back, three on): its viewer let go
  // after a while, rather than kept drawing unseen for the rest of the visit.
  clearTimeout(panoDrop);
  if (!cfg.steps.slice(Math.max(0, i - 1), i + 4).some((x) => x.pano && cfg.panos?.[x.pano.id])) panoDrop = window.setTimeout(() => !pano.active() && pano.destroy(), 10000);
  // The card's video (if it has one) once the camera is there.
  const playHere = () => current === i && !shownKey && playVideos(beatOf(i));
  map.isMoving() ? map.once('moveend', playHere) : playHere();
  // Every card back on its story.
  for (const c of document.querySelectorAll<HTMLElement>('.card[data-tab]')) cardTab(c, 'story');
  drawChart(i);
  shade.classList.toggle('act', s.kind === 'act');
  // The bar: what's behind you filled, where you are lit -- the chapter's dot
  // on its opening card, the section's dash on it and its stops -- and the
  // chapter and part you're in marked.
  let at = s.kind === 'section' || s.kind === 'stop' ? i : -1;
  while (at >= 0 && cfg.steps[at].kind !== 'section' && cfg.steps[at].kind !== 'chapter') at--;
  for (const n of notches) {
    const k = Number(n.dataset.i);
    const now = k === at || k === i;
    n.classList.toggle('now', now);
    n.classList.toggle('done', k < i && !now);
  }
  chGroups.forEach((g) => g.classList.toggle('here', Number(g.dataset.ch) === cfg.chapters[i]));
  actBars.forEach((b) => b.classList.toggle('here', Number(b.dataset.act) === cfg.acts[i]));
  placeRail(i);
}
// ---- The years ------------------------------------------------------------------
// A card with a years: line plays its map through its years once the camera
// is there: each year held a while after its tiles are in, then on to the
// next, round again from the first after the last. A timeline under the caption
// (story.css) says which year it is, fills while it waits for the next, and
// can be clicked, and played again.
const yearsEl = document.getElementById('years')!;
// The page's own, not the map's: it stands with the caption and the bar.
document.body.append(yearsEl);
const YEAR_HOLD = reduce ? 3500 : 1100, FIRST_HOLD = reduce ? 3500 : 1800;
let yearNow: number | null = null, yearTimer = 0, yearList: number[] = [], yearStep = -1, yearsPlaying = false;
const yearsHas = (id: string) => cfg.layers[id]?.years ?? [];
/** The map the years play (the card's, or a closer look's: yearKey its
 *  shownKey, '' for the card's). */
let yearSpec: string | null = null, yearKey = '';
/** The year the narration has the map held at (years-at:), with its place; and
 *  whether the years go round again after. */
let yearScript = '', yearResume = false;
/** The years a map plays: those a years: line names, or all its layers have. */
function yearsFor(map: string | null, years: string | null | undefined) {
  if (!years || !map) return [];
  const have = [...new Set(mapStack(map).flatMap((x) => yearsHas(x.id)))].sort((a, b) => a - b);
  return years === 'yes' ? have : years.split(',').map(Number).filter((y) => have.includes(y));
}
/** A card's map as it shows now: at the year it's got to, if it has years. */
const cardMap = (i: number) => atYear(cfg.steps[i]?.map ?? null, i === yearStep && !yearKey ? yearNow : null, yearsHas);
/** Whether the map the years play is the one on screen. */
const yearsLive = () => yearKey === shownKey && (!!yearKey || yearStep === current);
function markYears() {
  yearsEl.querySelectorAll<HTMLButtonElement>('[data-year]').forEach((b) => {
    const year = Number(b.dataset.year);
    b.setAttribute('aria-pressed', String(year === yearNow));
    b.classList.toggle('past', year < (yearNow ?? 0));
    b.classList.remove('run');
  });
  yearsEl.classList.toggle('playing', yearsPlaying);
  const now = yearsEl.querySelector('.y-now');
  if (now) now.textContent = String(yearNow ?? '');
  const play = yearsEl.querySelector<HTMLButtonElement>('.y-play');
  if (play) {
    play.textContent = yearsPlaying ? '❚❚' : '▶';
    play.setAttribute('aria-label', yearsPlaying ? 'Pause' : 'Play the years');
  }
}
/** The year showing filled over as long as it is to be held, then `next`. */
function holdYear(ms: number, next: () => void) {
  clearTimeout(yearTimer);
  const b = yearsEl.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (b) {
    b.classList.remove('run');
    void b.offsetWidth; // so the fill starts again
    b.style.setProperty('--hold', `${ms}ms`);
    b.classList.add('run');
  }
  yearTimer = window.setTimeout(next, ms);
}
/** On to year k of the years, and, playing, the next once it's shown. */
function toYear(k: number, hold = YEAR_HOLD) {
  clearTimeout(yearTimer);
  yearNow = yearList[k];
  markYears();
  if (yearsLive()) {
    afterShown = () => {
      if (!yearsPlaying) return;
      if (!mapSeen()) return void (yearsHeld = true);
      // Round again from the first, the last held a little longer.
      if (yearList.length > 1) holdYear(k + 1 < yearList.length ? hold : hold * 2, () => toYear((k + 1) % yearList.length));
    };
    putOn(atYear(yearSpec, yearNow, yearsHas));
    showKeyOf(yearSpec);
  }
}
/** A map's years laid out along the top, the first shown, played after a moment. */
function setYears(list: number[], spec: string | null, key: string) {
  clearTimeout(yearTimer);
  afterShown = null;
  yearsHeld = false;
  yearList = list;
  yearScript = '';
  yearSpec = spec;
  yearKey = key;
  yearsEl.hidden = !yearList.length;
  document.body.classList.toggle('has-years', yearList.length > 0);
  seenAs(yearList.length > 1);
  if (!yearList.length) return void ((yearNow = null), (yearsPlaying = false));
  yearNow = yearList[0];
  yearsPlaying = true;
  // What it is that's changing: the layers on this map that have years.
  const names = mapStack(spec).filter((x) => yearsHas(x.id).length > 1).map((x) => cfg.layers[x.id].name);
  yearsEl.innerHTML = `<div class="y-head"><button type="button" class="y-play"></button><span class="y-label">${names.length ? `${esc(names.join(', '))} over time` : 'Over time'}</span><b class="y-now"></b></div>` +
    `<div class="y-segs">${yearList.map((y) => `<button type="button" data-year="${y}"><i></i>${y}</button>`).join('')}</div>`;
  markYears();
  // The first year held longer: the camera is still on its way.
  holdYear(FIRST_HOLD + YEAR_HOLD, () => yearList.length > 1 && toYear(1));
}
/** A map with a layer the story sets at a year (map: true-colour 1995). */
const atSetYear = (map: string | null) => mapStack(map).some((x) => x.year !== undefined);
/** A card come to: its years. */
function startYears(i: number) {
  yearStep = i;
  const s = cfg.steps[i];
  // A closer look in the story's order: its own years, or its card's
  // (unless it's set at a year of its own).
  const years = s?.years ?? (s?.kind === 'stop' && !atSetYear(s.map) ? cfg.steps[cardOf(i)]?.years : null);
  setYears(yearsFor(s?.map ?? null, years), s?.map ?? null, '');
}
yearsEl.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b || !yearList.length) return;
  // The reader's own choice stands: the script leaves it as they set it.
  yearResume = false;
  if (b.dataset.year) {
    yearsPlaying = false;
    return toYear(yearList.indexOf(Number(b.dataset.year)));
  }
  yearsPlaying = !yearsPlaying;
  if (!yearsPlaying) return void (clearTimeout(yearTimer), (afterShown = null), markYears());
  const k = yearList.indexOf(yearNow ?? yearList[0]);
  toYear(k + 1 < yearList.length ? k + 1 : 0, YEAR_HOLD);
});

// ---- Photos and videos ------------------------------------------------------------
// In a card's words (shared/story/parse.ts mediaOf). A photo opens larger
// when clicked; a video plays in its card with its own controls (its own
// button for full screen), and stops when the story moves on or its
// closer look is put away.
const lightbox = document.getElementById('lightbox')!;
const lightImg = lightbox.querySelector('img')!, lightCap = lightbox.querySelector('figcaption')!;
const lightVid = lightbox.querySelector('video')!;
const lightHint = lightbox.querySelector<HTMLElement>('.light-hint')!;
/** The card whose photos and videos the story is walking through, and the
 *  one up now (lightbox: yes). */
let litHost: Element | null = null, litAt = -1;
/** Open, as the story sees it: false as soon as it starts fading away. */
let lightOpen = false;
let lightFade: Animation | null = null;
const closeLight = () => {
  if (!lightOpen) return;
  lightOpen = false;
  litHost = null;
  litAt = -1;
  lightVid.pause();
  // Faded away, then emptied.
  const done = () => {
    lightFade = null;
    if (lightOpen) return;
    lightbox.hidden = true;
    lightImg.removeAttribute('src');
    lightVid.removeAttribute('src');
    lightVid.load();
  };
  if (reduce) return done();
  lightFade = lightbox.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in' });
  lightFade.onfinish = done;
};
/** A photo or video from a card, large: a video from where it had got to. */
function openLight(fig: Element) {
  const img = fig.querySelector('img'), vid = fig.querySelector('video');
  lightImg.hidden = !img;
  lightVid.hidden = !vid;
  if (img) {
    lightImg.src = img.currentSrc || img.src;
    lightImg.alt = img.alt;
  } else lightImg.removeAttribute('src');
  if (vid) {
    lightVid.src = vid.currentSrc || vid.src;
    lightVid.currentTime = vid.currentTime;
    lightVid.setAttribute('aria-label', vid.getAttribute('aria-label') ?? '');
    if (!vid.paused) vid.pause();
    lightVid.play().catch(() => {});
  } else if (!lightVid.paused) lightVid.pause();
  lightCap.innerHTML = fig.querySelector('figcaption')?.innerHTML ?? '';
  // A video goes round and round: how to get on past it.
  lightHint.hidden = !vid;
  lightbox.setAttribute('aria-label', vid ? 'Video' : 'Photo');
  const was = lightOpen;
  lightFade?.cancel();
  lightFade = null;
  lightOpen = true;
  lightbox.hidden = false;
  // Over everything (a phone) it's a dialog, and the keys go to it; on a
  // computer it's a card beside the story, and the keys stay where they were.
  lightbox.setAttribute('aria-modal', String(narrow()));
  if (narrow()) lightbox.querySelector<HTMLElement>('.x')!.focus();
  if (reduce) return;
  const big = (img ? lightImg : lightVid) as HTMLElement;
  // The next of a card's photos and videos: in its place, faded up.
  if (was) return void big.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  // On a computer, a card of its own beside the story: it just fades in,
  // the picture in it.
  if (!narrow()) return void lightbox.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
  // On a phone, over everything: grown out of the one in the card, the dark
  // coming up behind it.
  lightbox.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  const small = (img ?? vid)!.getBoundingClientRect();
  const grow = () => {
    const r = big.getBoundingClientRect();
    if (!small.width || !r.width) return;
    const k = small.width / r.width;
    const dx = small.left + small.width / 2 - (r.left + r.width / 2), dy = small.top + small.height / 2 - (r.top + r.height / 2);
    big.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' });
  };
  // A photo's size known once it's decoded (it's already loaded in the card).
  img && !lightImg.complete ? lightImg.decode().then(grow, grow) : grow();
}
document.addEventListener('click', (e) => {
  const z = (e.target as Element).closest<HTMLElement>('.media-zoom');
  // A press on a photo, or its full-screen icon: over the whole window.
  if (z) return lightbox.classList.add('full'), void openLight(z.closest('figure') ?? z);
  // The video large: a click pauses it and plays it again; anywhere else, closes.
  if ((e.target as Element) === lightVid) return void (lightVid.paused ? lightVid.play().catch(() => {}) : lightVid.pause());
  if (lightOpen && (e.target as Element).closest('#lightbox')) closeLight();
});
/** On through a card's photos and videos (lightbox: yes) before the story
 *  moves on, and back out of them: true when that was the step. */
function lightStep(dir: 1 | -1) {
  if (lightOpen && !litHost) return closeLight(), true;
  const [node, k] = lookPicked ? lookPicked.split('#') : [];
  const host = lookPicked ? lookPanel : beatOf(current);
  const flagged = lookPicked ? !!cfg.looks[node]?.[Number(k)]?.lightbox : !!cfg.steps[current]?.lightbox;
  const figs = host ? [...host.querySelectorAll('figure.media')] : [];
  if (lightOpen) {
    if (dir > 0 && litHost === host && litAt < figs.length - 1) return openLight(figs[++litAt]), true;
    closeLight();
    return dir < 0;
  }
  if (dir > 0 && flagged && figs.length) {
    // Opened by the story itself: its own card beside the words.
    lightbox.classList.remove('full');
    openLight(figs[0]);
    litHost = host;
    litAt = 0;
    return true;
  }
  return false;
}
// Escape puts the photo away, and only that.
addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || !lightOpen) return;
  e.stopImmediatePropagation();
  closeLight();
}, true);
/** Every video playing stopped, but those inside `keep`. */
const pauseVideos = (keep?: Element | null) =>
  document.querySelectorAll<HTMLVideoElement>('.media video').forEach((v) => !keep?.contains(v) && !v.paused && v.pause());
/** The videos in a card or closer look just opened, played: muted, as a
 *  browser lets a video start by itself (its controls turn the sound on). */
const playVideos = (el?: Element | null) =>
  el?.querySelectorAll<HTMLVideoElement>('.media video').forEach((v) => {
    v.muted = true;
    v.play().catch(() => {});
  });
// No controls on a video: a click pauses it, and plays it again.
document.addEventListener('click', (e) => {
  const v = (e.target as Element).closest<HTMLVideoElement>('.media video');
  if (v) v.paused ? v.play().catch(() => {}) : v.pause();
});
// One at a time: a video started stops any other.
document.addEventListener('play', (e) => (e.target as Element).matches?.('.media video') && pauseVideos(e.target as Element), true);

// ---- The loop -------------------------------------------------------------------
// The line slides so the station you're on sits a third of the way down. It
// runs as a loop, the end of the last part straight into the first: going
// round, it carries on the way it was going (from a copy above or below),
// then quietly settles back onto the middle copy. Before the line (the
// Introduction), it waits with the first part just coming in.
const track = document.querySelector<HTMLElement>('.track')!;
const copies = [...track.querySelectorAll<HTMLElement>('.loop')];
let railY = 0, settle = 0;
/** Where a step's station sits down the track (its middle; a part's
 *  title, its top), or null. */
function railSpot(i: number) {
  const mid = copies[1];
  const s = cfg.steps[i];
  const el =
    !s ? [...mid.querySelectorAll<HTMLElement>('.stn')].at(-1)
    : cfg.steps[cfg.acts[i]]?.node === 'ROOT' ? mid.querySelector<HTMLElement>('.act-bar')
    : mid.querySelector<HTMLElement>(`.stn[data-i="${i}"]`);
  if (!el) return null;
  return el.getBoundingClientRect().top - track.getBoundingClientRect().top + (s && cfg.steps[cfg.acts[i]]?.node !== 'ROOT' ? el.offsetHeight / 2 : 0);
}
function placeRail(i: number) {
  if (railOpen) return openRail();
  const at = railSpot(i);
  if (at === null) return;
  const loop = copies[1].offsetTop - copies[0].offsetTop;
  const box = notchesEl.clientHeight;
  const base = box / 3 - at;
  // The way round that moves least from where it is now.
  const y = [base - loop, base, base + loop].reduce((a, b) => (Math.abs(b - railY) < Math.abs(a - railY) ? b : a));
  railY = y;
  track.style.transform = `translateY(${y}px)`;
  clearTimeout(settle);
  if (y !== base)
    settle = window.setTimeout(() => {
      track.classList.add('still');
      railY = base;
      track.style.transform = `translateY(${base}px)`;
      track.offsetHeight;
      track.classList.remove('still');
    }, reduce ? 0 : 600);
}
addEventListener('resize', () => placeRail(Math.max(0, current)));

// ---- The rail map ----------------------------------------------------------------
// Pointed at, the line opens out over the card (which stands aside) into
// the rail map: the story as one list, not a loop, from its first part
// just under the columns' names to its last station just above the bottom
// fade. It slides up to start at the top as far as it can while keeping
// where you are in view, a third of the way down; the wheel runs it
// between its two ends. Left, it closes back to the line round you.
let railOpen = false;
/** How far down the middle copy the rail map's window may start: from
 *  `top` (the first part showing) to `bottom` (the last station). */
function railEnds() {
  const m0 = copies[1].offsetTop, box = notchesEl.clientHeight;
  const shown = [...copies[1].querySelectorAll<HTMLElement>('.act-bar')].filter((el) => el.offsetHeight);
  const first = shown[0].offsetTop - m0, last = shown.at(-1)!.offsetTop + shown.at(-1)!.offsetHeight - m0;
  const top = first - 96;
  return { m0, box, top, bottom: Math.max(top, last - box * 0.93) };
}
function openRail() {
  const { m0, box, top, bottom } = railEnds();
  const at = (railSpot(Math.max(0, current)) ?? m0) - m0;
  clearTimeout(settle);
  track.classList.remove('still');
  railY = -(m0 + Math.min(bottom, Math.max(top, at - box / 3)));
  track.style.transform = `translateY(${railY}px)`;
}
/** The rail map run down by the wheel: as far as it's turned, no glide,
 *  between its two ends. */
function scrollRail(dy: number) {
  if (!railOpen) return;
  const { m0, top, bottom } = railEnds();
  track.classList.add('still');
  railY = -(m0 + Math.min(bottom, Math.max(top, -railY - m0 + dy)));
  track.style.transform = `translateY(${railY}px)`;
}
const railEl = document.getElementById('progress')!;
if (fine) {
  railEl.addEventListener('mouseenter', () => {
    railOpen = true;
    document.body.classList.add('rail-open');
    openRail();
  });
  railEl.addEventListener('mouseleave', () => {
    railOpen = false;
    document.body.classList.remove('rail-open');
    track.classList.remove('still');
    placeRail(Math.max(0, current));
  });
}
// A station's tags: pointed at, they list what they count beside the line;
// clicked, nothing (the station's name takes you there).
const tagTip = document.getElementById('tag-tip')!;
track.addEventListener('click', (e) => {
  if ((e.target as Element).closest('.tags')) (e.preventDefault(), e.stopPropagation());
});
track.addEventListener('mouseover', (e) => {
  const t = (e.target as Element).closest<HTMLElement>('.tags i');
  if (!t) return void (tagTip.hidden = true);
  const names: string[] = JSON.parse(t.dataset.tip ?? '[]');
  tagTip.style.setProperty('--k', getComputedStyle(t).backgroundColor);
  tagTip.innerHTML = `<b>${esc(t.dataset.tipHead ?? '')}</b>` + (names.length ? `<ul>${names.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p>None in the ontology yet.</p>');
  tagTip.hidden = false;
  // Clear of both tags, level with the one pointed at.
  const r = t.getBoundingClientRect(), right = t.parentElement!.getBoundingClientRect().right, h = tagTip.offsetHeight;
  tagTip.style.left = `${right + 14}px`;
  tagTip.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, r.top + r.height / 2 - h / 2))}px`;
});
track.addEventListener('mouseleave', () => (tagTip.hidden = true));
requestAnimationFrame(() => (track.classList.add('still'), placeRail(0), track.offsetHeight, track.classList.remove('still')));
/** The address says where the reader is: the card's own (/#s-1-1, what the
 *  rail's links and the menu's go to), none back at the top. Replaced, not
 *  added, so Back leaves the story rather than stepping through its cards;
 *  not while filmed or previewed in the director. */
const markAddress = (el: HTMLElement | null) => {
  if (previewing || rendering) return;
  const want = el?.id ? `#${el.id}` : '';
  if (location.hash === want) return;
  // Safari refuses (throws) past about a hundred of these in a short while:
  // never let that stop the card being entered after it.
  try {
    history.replaceState(history.state, '', `${location.pathname}${location.search}${want}`);
  } catch {}
};
// Opened at a card's own address (/#s-...): straight there, once the page
// has settled, with no stop at every card on the way -- the browser's own
// jump lands on card after card as the page above it settles, and each one
// would fly its map and fetch its layers. The cards it passes meanwhile
// are let be.
/** A story's own welcome screen, ahead of its title card (HomePage.astro). */
const welcome = document.getElementById('welcome');
// A site's photo, standing in for the title card, is read aloud where that has
// a recording: tried as the page opens,
// and where the browser wants a press first, at the player's play button.
const player = welcome?.querySelector<HTMLElement>('.welcome-player');
if (welcome && player) {
  const inChosen = () => inVoice(player.dataset.audio, player.dataset.second)!;
  const voice = new Audio(inChosen());
  setSpeed(voice);
  keepAwake(voice);
  const [play, track, fill, time] = ['.wp-play', '.wp-track', '.wp-track i', '.wp-time'].map((q) => player.querySelector<HTMLElement>(q)!);
  const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const show = () => {
    const d = voice.duration || 0, pc = d ? (voice.currentTime / d) * 100 : 0;
    player.classList.toggle('playing', !voice.paused);
    play.setAttribute('aria-label', voice.paused ? 'Play the welcome' : 'Pause the welcome');
    fill.style.width = `${pc}%`;
    track.setAttribute('aria-valuenow', String(Math.round(pc)));
    time.textContent = d ? `${clock(voice.currentTime)} / ${clock(d)}` : '0:00';
  };
  for (const e of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata']) voice.addEventListener(e, show);
  const start = () => void voice.play().catch(() => {});
  play.addEventListener('click', () => (voice.paused ? start() : voice.pause()));
  const pickers = player.querySelectorAll<HTMLButtonElement>('[data-voice]');
  const marked = () => pickers.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.voice) === voiceChosen())));
  marked();
  pickers.forEach((b) => b.addEventListener('click', () => chooseVoice(Number(b.dataset.voice))));
  addEventListener('story:voice', () => {
    marked();
    const on = !voice.paused;
    if (player.dataset.second) (voice.src = inChosen()), show(), on && start();
  });
  const speedB = player.querySelector<HTMLButtonElement>('.wp-speed')!;
  const showSpeed = () => {
    speedB.textContent = speedLabel();
    speedB.setAttribute('aria-label', `Reading speed ${speedLabel()}`);
    if (voice.playbackRate !== speedChosen()) setSpeed(voice);
  };
  showSpeed();
  speedB.addEventListener('click', nextSpeed);
  addEventListener('story:speed', showSpeed);
  player.querySelector('.wp-replay')!.addEventListener('click', () => ((voice.currentTime = 0), start()));
  track.addEventListener('click', (e) => {
    const r = track.getBoundingClientRect();
    if (voice.duration) voice.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * voice.duration;
  });
  track.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    voice.currentTime += e.key === 'ArrowLeft' ? -5 : 5;
  });
  // The story begun, or the welcome scrolled away: quiet.
  welcome.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) voice.pause(); });
  new IntersectionObserver(([x]) => { if (x.intersectionRatio < 0.5) voice.pause(); }, { threshold: 0.5 }).observe(welcome);
  if (!location.hash) start();
}
// In from the header's menus (?at=, lib/nav.ts), or a link with ?welcome: the welcome first, and its
// way into the story goes to the card asked for (its name, words and time are
// set in HomePage.astro from what was built).
{
  const url = new URL(location.href);
  // ?at=<id>, or ?welcome with the id as the address's #: a link to a part that
  // opens on that part's welcome, not in the story (HomePage.astro has taken the # off the address already).
  const at = document.documentElement.dataset.at ?? url.searchParams.get('at') ?? (url.searchParams.has('welcome') ? decodeURIComponent(url.hash.slice(1)) : null);
  const el = at ? document.getElementById(at) : null;
  if (at !== null) (url.searchParams.delete('at'), url.searchParams.delete('welcome'), url.hash = '', history.replaceState(history.state, '', url));
  const name = el?.classList.contains('beat') ? el.querySelector('h2')?.textContent?.split(':')[0].trim() : '';
  if (welcome && el && name) {
    for (const a of welcome.querySelectorAll<HTMLAnchorElement>('a[data-view]')) {
      a.setAttribute('href', `#${el.id}`);
    }
  } else if (el && !welcome) location.hash = el.id;
}
/** Here by a change of mode: the last page's map, over this one until it's ready. */
const lastMap = switchCover();
const jumpTo = (() => {
  const el = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  if (!el?.classList.contains('beat') || !el.dataset.i) return null;
  // A link to the title card is a link to the story: in at the welcome.
  if (welcome && el.dataset.i === '0' && !lastMap) {
    history.scrollRestoration = 'manual';
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    scrollTo({ top: 0, behavior: 'instant' });
    return null;
  }
  return el;
})();
// Changing level (reader:level, below) comes in at #welcome: past a landing
// screen, where there's one above it.
if (welcome && !jumpTo && location.hash === '#welcome' && document.getElementById('home-hero')) {
  history.scrollRestoration = 'manual';
  void (document.fonts?.ready ?? Promise.resolve()).then(() => requestAnimationFrame(() => welcome.scrollIntoView({ behavior: 'instant' })));
}
if (!jumpTo) lastMap?.remove();
let jumping = !!jumpTo;
/** The map's first flight, to the card the address names: no flight. */
let arriving = false;
if (jumpTo) {
  history.scrollRestoration = 'manual';
  void (async () => {
    await document.fonts?.ready;
    // Laid out (two frames), or, in a tab not showing, a moment.
    await Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 400))]);
    scrollTo({ top: jumpTo.getBoundingClientRect().top + scrollY, behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 60));
    jumping = false;
    arriving = true;
    jumpTo.classList.add('seen');
    enter(Number(jumpTo.dataset.i));
    if (lastMap) uncover(lastMap, map), markAddress(jumpTo);
    // Its flight may start a moment later (the cards swap first).
    setTimeout(() => (arriving = false), 1500);
  })();
}
const io = new IntersectionObserver(
  (entries) => {
    if (jumping) return;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('seen');
      if (!detour) markAddress(e.target as HTMLElement);
      enter(Number((e.target as HTMLElement).dataset.i));
      askSoon(Number((e.target as HTMLElement).dataset.i));
    }
  },
  { rootMargin: '-48% 0px -48% 0px' },
);
stepEls.forEach((el) => io.observe(el));
/** To a card some way off, gliding there with no stop at every card on the
 *  way: each card passed would otherwise be entered -- its clips set to
 *  download whole, its layers' tiles fetched, its chart counted, its map
 *  flown to -- one after another for as long as the glide lasts. The card
 *  it lands on is entered once it's there. A card next door, or anything
 *  not a card, scrolls as it always has. */
function glideTo(el: HTMLElement | null) {
  if (!el) return;
  // The title card the welcome stands in for: to the welcome.
  if (welcome?.hasAttribute('data-replaces') && el.dataset.i === '0') return toWelcome();
  const i = el.classList.contains('beat') && el.dataset.i ? Number(el.dataset.i) : NaN;
  if (Number.isNaN(i) || Math.abs(i - current) <= 1 || jumping) return void el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  jumping = true;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  // Landed: the scroll has stopped (scrollend, or a few still frames where
  // it isn't known), and never longer than three seconds.
  let last = NaN, still = 0, done = false;
  const t0 = performance.now();
  const land = () => {
    if (done) return;
    done = true;
    removeEventListener('scrollend', land);
    jumping = false;
    el.classList.add('seen');
    if (!detour) markAddress(el);
    enter(i);
  };
  addEventListener('scrollend', land, { once: true });
  const watch = () => {
    if (done) return;
    still = scrollY === last ? still + 1 : 0;
    last = scrollY;
    if (still >= 6 || performance.now() - t0 > 3000) return land();
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
}
function toWelcome() {
  if (detour) endDetour();
  closePop(false);
  // Under the home story's hero, the welcome isn't the top of the page.
  scrollTo({ top: welcome ? welcome.getBoundingClientRect().top + scrollY : 0, behavior: 'instant' });
}
document.addEventListener('click', (e) => {
  const a = (e.target as Element | null)?.closest?.('a[href="#welcome"]');
  if (!welcome || !a) return;
  e.preventDefault();
  // From the hero it's the next screen down, so it slides there. From further
  // on it's a jump back, past everything between.
  if (a.closest('#home-hero')) {
    // The hero's words ease away as the page glides down, then are back for the return.
    const hero = document.getElementById('home-hero');
    // The words go first (a quarter second), then the page follows.
    if (hero && !reduce) {
      hero.classList.add('leaving');
      setTimeout(() => welcome.scrollIntoView({ behavior: 'smooth' }), 260);
      setTimeout(() => hero.classList.remove('leaving'), 1800);
    } else welcome.scrollIntoView({ behavior: 'auto' });
  } else toWelcome();
});
// The story's own links to its cards (the parts' Start here, the menu's
// parts, the rail's stations, Back to the Start): the same glide, rather
// than the browser's, which enters every card it passes.
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.('a[href^="#"]');
  const href = a?.getAttribute('href') ?? '';
  const el = href.length > 1 ? document.getElementById(decodeURIComponent(href.slice(1))) : null;
  if (!el?.classList.contains('beat') || !el.dataset.i) return;
  e.preventDefault();
  glideTo(el);
});
// Back up to the hero or the graph: the story's own address again.
const atTop = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && markAddress(null), { rootMargin: '-48% 0px -48% 0px' });
for (const id of ['home-hero', 'welcome', 'hero', 'connect']) {
  const el = document.getElementById(id);
  if (el) atTop.observe(el);
}
// The welcome's film only while it shows.
const film = welcome?.querySelector('video');
if (film && !reduce) new IntersectionObserver((es) => (es[es.length - 1].isIntersecting ? film.play().catch(() => {}) : film.pause())).observe(welcome!);
const homeHero = document.getElementById('home-hero');
// Words that come into view fade up a little ahead of being "the" step.
const reveal = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('seen')), { rootMargin: '0px 0px -20% 0px' });
stepEls.forEach((el) => reveal.observe(el));
new IntersectionObserver((es) => {
  const on = es[es.length - 1].isIntersecting, was = document.body.classList.contains('in-story');
  document.body.classList.toggle('in-story', on);
  seenChanged();
  // Read's narration stops when the story's left, and starts again on the way back.
  if (on !== was) dispatchEvent(new Event('story:seen'));
}, { rootMargin: '-50% 0px -50% 0px' }).observe(story);

// The hero's video only while it shows.
const video = document.querySelector<HTMLVideoElement>('#hero video');
// The newest entry: a busy moment can bring in and out together.
new IntersectionObserver((es) => (es[es.length - 1].isIntersecting ? video?.play().catch(() => {}) : video?.pause())).observe(document.getElementById('hero')!);
// The window's size settled (a drag sends dozens of these; Present mode and
// the rail send their own) and really changed: the card framed again. Not a
// panorama already showing, which would fly in all over again.
let resized = 0, sizeWas = `${innerWidth}x${innerHeight}`;
addEventListener('resize', () => {
  clearTimeout(resized);
  resized = window.setTimeout(() => {
    const size = `${innerWidth}x${innerHeight}`;
    if (size === sizeWas) return;
    sizeWas = size;
    if (shownKey || exploring || current < 0) return;
    const p = cfg.steps[current]?.pano, spot = p && cfg.panos?.[p.id];
    if (spot && pano.showing(spot)) return;
    fly(current);
  }, 200);
});

// ---- Back and on: one scroll, one step ------------------------------------------
// The hero, the graph, then each card in turn. A wheel or trackpad goes on
// sending scrolls after the fingers stop (the glide, a second or more), so
// after a step the rest of that flick is let go: until it has been quiet a
// moment, or a new flick starts -- scrolls that speed up again, and stay up,
// once the glide has well slowed (as on the wheel page, portal/HomePage.astro).
const allStops = [...(homeHero ? [homeHero] : []), ...(welcome ? [welcome] : []), document.getElementById('hero')!, document.getElementById('connect')!, ...stepEls];
const stopsNow = () => allStops.filter((el) => el.offsetParent || (el.id === 'hero' && !welcome));
const topOf = (el: HTMLElement) => el.getBoundingClientRect().top + scrollY;
/** The stop on screen: the last whose top is above the middle. */
const here = () => stopsNow().reduce((k, el, i) => (topOf(el) <= scrollY + innerHeight / 2 ? i : k), 0);
/** On the way to a card: one step asked for meanwhile waits its turn, and
 *  is taken once there and seen; more than one is let go. So no closer look
 *  or pinned card is passed over, and a press too many doesn't run on. */
let moving = false, arriveTimer = 0, queued: 1 | -1 | 0 = 0;
/** A section's or chapter's closer looks the story takes in turn, by their
 *  place in its row: all but those marked story: no. */
const walkedLooks = (i: number) => {
  const s = cfg.steps[i];
  return s?.kind === 'section' || s?.kind === 'chapter' ? (cfg.looks[s.node] ?? []).flatMap((l, k) => (l.story === false ? [] : [k])) : [];
};
/** A closer look's row in its card. */
const lookButton = (i: number, k: number) => [...document.querySelectorAll<HTMLElement>(`.beat[data-i="${i}"] [data-look="${k}"]`)].find((b) => b.offsetParent) ?? null;
/** Closer look k of card i open, at its own words, or coming back to it, its last pinned card. */
const openLook = (i: number, k: number | undefined, last = false) => {
  const b = k === undefined ? null : lookButton(i, k);
  if (b) pickLook(cfg.steps[i].node, k!, b, last ? pinsOf(cfg.steps[i].node, k!).length - 1 : -1);
  return !!b;
};
/** Back from the card after one with closer looks: its last, once there. */
let lastLookOf = -1;
/** There: back into a card with closer looks, its last opened; then the
 *  steps that waited, in turn. */
function arrive() {
  if (!moving) return;
  moving = false;
  clearTimeout(arriveTimer);
  removeEventListener('scrollend', arrive);
  if (lastLookOf >= 0 && current === lastLookOf && !lookPicked) openLook(current, walkedLooks(current).at(-1), true);
  lastLookOf = -1;
  const next = queued;
  queued = 0;
  if (next) ((moving = true), (arriveTimer = window.setTimeout(() => ((moving = false), (queued = 0), walk(next)), 350)));
}
function walk(dir: 1 | -1) {
  if (moving) return void (queued ||= dir);
  if (lightStep(dir)) return;
  // On a card with closer looks: through them in turn before moving on,
  // and back through them to the card itself.
  const ks = current >= 0 ? walkedLooks(current) : [];
  if (ks.length) {
    const node = cfg.steps[current].node;
    const at = lookPicked.startsWith(`${node}#`) ? Number(lookPicked.split('#')[1]) : -1;
    // Through the open one's pinned cards first.
    if (at >= 0 && dir > 0 && lookPin < pinsOf(node, at).length - 1) return showPin(lookPin + 1);
    if (at >= 0 && dir < 0 && lookPin >= 0) return showPin(lookPin - 1);
    if (dir > 0 && openLook(current, at < 0 ? ks[0] : ks.find((k) => k > at))) return;
    if (dir < 0 && at >= 0) return void (openLook(current, [...ks].reverse().find((k) => k < at), true) || closePop());
  }
  const stops = stopsNow();
  const from = here();
  const to = Math.max(0, Math.min(stops.length - 1, from + dir));
  if (to === from) return;
  const into = Number(stops[to].dataset.i ?? -1);
  lastLookOf = dir < 0 && walkedLooks(into).length ? into : -1;
  moving = true;
  addEventListener('scrollend', arrive);
  // Where scrollend isn't told, or the page is already there.
  arriveTimer = window.setTimeout(arrive, reduce || instant ? 60 : 1200);
  scrollTo({ top: topOf(stops[to]), behavior: reduce || instant ? 'instant' : 'smooth' });
}
/** A card and the closer looks Next walks through from it (their pinned cards
 *  too) share its line on the story bar, in turn: where the one showing starts
 *  along it, and how much of it is its own (rail-lab.css). */
function barShare() {
  const s = cfg.steps[current];
  const all: [number, number][] = [[-1, -1]];
  if (s && !detour) for (const k of walkedLooks(current)) all.push([k, -1], ...Array.from({ length: pinsOf(s.node, k).length }, (_, j): [number, number] => [k, j]));
  const open = s && lookPicked.startsWith(`${s.node}#`) ? Number(lookPicked.split('#')[1]) : -1;
  const at = Math.max(0, all.findIndex(([k, j]) => k === open && (k < 0 || j === lookPin)));
  const root = document.documentElement.style;
  root.setProperty('--seg-from', `${((at / all.length) * 100).toFixed(2)}%`);
  root.setProperty('--seg-share', String(1 / all.length));
}
addEventListener('story:at', barShare);
addEventListener('story:look', barShare);
/** Back or on: along the arc while out on one, else the story. */
const step = (dir: 1 | -1) => {
  // A card's action (action:), in Explore: offered once as the reader goes on.
  if (dir === 1 && !detour && offerAction()) return;
  if (exploring) explore(false);
  if (dir === 1) askAtNext();
  detour ? walkDetour(dir) : walk(dir);
};

// ---- A card's action -------------------------------------------------------------
// Plain version: a card can ask the reader to try something on the map
// (action:). In Explore, pressing Next on it brings the ask up first: Try it
// near me finds them (in their browser, sent nowhere) and frees the map
// round them; Next goes on. Once a card a visit. Not in Read, which keeps
// to the story.
const asked = new Set<number>();
const actionBox = document.createElement('div');
actionBox.className = 'story-action';
actionBox.setAttribute('role', 'dialog');
actionBox.setAttribute('aria-labelledby', 'sa-words');
actionBox.hidden = true;
actionBox.innerHTML =
  '<p class="sa-kicker">Your turn</p><p class="sa-words" id="sa-words"></p><p class="sa-note" role="status"></p>' +
  '<div class="sa-go"><button type="button" class="button gold" data-sa="near">Try it near me</button><button type="button" class="button blue" data-sa="on">Next</button></div>';
document.body.append(actionBox);
const saNote = actionBox.querySelector<HTMLElement>('.sa-note')!;
const closeAction = () => (actionBox.hidden = true);
function offerAction() {
  if (storyView?.reading() || !actionBox.hidden) return false;
  const i = cardOf(current);
  const ask = beatOf(i)?.dataset.action;
  if (!ask || asked.has(i)) return false;
  asked.add(i);
  actionBox.querySelector('.sa-words')!.innerHTML = ask;
  saNote.textContent = '';
  actionBox.querySelector<HTMLElement>('[data-sa="near"]')!.hidden = false;
  actionBox.hidden = false;
  actionBox.querySelector<HTMLElement>('[data-sa="near"]')!.focus();
  send('story_action', { story: pageId() });
  return true;
}
actionBox.addEventListener('click', async (e) => {
  const go = (e.target as Element).closest<HTMLElement>('[data-sa]')?.dataset.sa;
  if (go === 'on') return void (closeAction(), step(1));
  if (go !== 'near') return;
  saNote.textContent = 'Finding where you are…';
  const why = await locateMe(12.5);
  explore(true);
  (e.target as HTMLElement).hidden = true;
  saNote.textContent = why ? `${why} Have a go from here instead, then press Next.` : 'This is you. Move the map round to look, then press Next.';
});
addEventListener('story:at', closeAction);
prev.addEventListener('click', () => step(-1));
next.addEventListener('click', () => step(1));

/** Simple view goes on by the bar's Back and Next, the arrow keys and a
 *  swipe sideways: scrolling reads a long card, and never changes it. */
const scrollHeld = () => document.body.matches('.reading.in-story:not(.presenting)') && !directing;

// Over the map there the wheel zooms it at once, no click first. Caught on
// the way down, so the map's own zoom is on by the time it hears of it.
map.getContainer().addEventListener('wheel', () => {
  if (scrollHeld() && !exploring && !pinning && !areas.drawing()) explore(true);
}, { capture: true, passive: true });

let touched = { x: 0, y: 0 };
addEventListener('touchstart', (e) => (touched = { x: e.touches[0].clientX, y: e.touches[0].clientY }), { passive: true });
addEventListener('touchmove', (e) => {
  if (!scrollHeld() || exploring || e.touches.length !== 1 || !e.cancelable || !overlay.hidden || animalOpen()) return;
  const t = e.target as Element;
  if (t.closest('input, #masthead, .debug, .guide-modal, .psv, #lightbox')) return;
  const dx = e.touches[0].clientX - touched.x, dy = e.touches[0].clientY - touched.y, side = Math.abs(dx) > Math.abs(dy);
  // Something of its own to scroll that way, with room left: let it.
  for (let n: Element | null = t; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (side ? n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(s.overflowX)
      : n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(s.overflowY) && (dy < 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0)) return;
  }
  e.preventDefault();
}, { passive: false });

let acc = 0, busyTill = 0, stepAt = 0, lastAt = 0, peak = 0;
/** A scroll that reads a card's own words stops at their end (or start):
 *  the rest of it, momentum and all, is held, and only a new scroll, after
 *  this long without one, walks the story on. */
const CARD_QUIET = 350;
let holdTill = 0, holdDir = 0;
let speeds: number[] = [];
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
addEventListener('wheel', (e: WheelEvent) => {
  // Held in director mode: the wheel zooms the map instead.
  if (directing) return;
  if (e.ctrlKey || !overlay.hidden || animalOpen() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  // The header, a graph's card and the side panels (d, L) scroll as themselves.
  if ((e.target as Element).closest('#masthead, .node-card, .debug, .guide-modal, .psv')) return;
  // Over the rail map, opened out: the wheel runs down its list, round and
  // round, and the story stays where it is.
  if (fine && (e.target as Element).closest('#progress')) {
    e.preventDefault();
    return scrollRail(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1));
  }
  // Exploring (and always beside the director's editor): the map takes the
  // wheel over itself, and over the cards it does nothing -- bar
  // scrolling a long one.
  if (exploring || inDirector) {
    const long = (e.target as Element).closest<HTMLElement>('.look-list, .card, .arc-pop, .look-panel, .map-key, .lab-list');
    if (!(long && long.scrollHeight > long.clientHeight + 1)) e.preventDefault();
    return;
  }
  // In a card long enough to scroll (its documentation opened, or the key
  // on a short screen), the wheel scrolls the card until its end, then,
  // after a pause, walks the story again.
  const card = (e.target as Element).closest<HTMLElement>('.look-list, .card, .arc-pop, .look-panel, .map-key, .lab-list, .read-panel, .read-cap');
  if (card && card.scrollHeight > card.clientHeight + 1) {
    const more = e.deltaY > 0 ? card.scrollTop + card.clientHeight < card.scrollHeight - 1 : card.scrollTop > 0;
    if (more) {
      busyTill = e.timeStamp + 250;
      holdTill = e.timeStamp + CARD_QUIET;
      holdDir = Math.sign(e.deltaY);
      return;
    }
  }
  e.preventDefault();
  if (scrollHeld()) return;
  if (e.timeStamp < holdTill && Math.sign(e.deltaY) === holdDir) {
    // The same scroll still going (a trackpad's glide lasts seconds): held
    // for as long as it runs.
    holdTill = e.timeStamp + CARD_QUIET;
    acc = 0;
    busyTill = Math.max(busyTill, e.timeStamp + 160);
    lastAt = e.timeStamp;
    peak = 0;
    speeds = [];
    return;
  }
  const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
  // When the scroll happened, and how fast: per millisecond, as one event can
  // carry several frames' worth when the page was busy.
  const now = e.timeStamp;
  const speed = Math.abs(dy) / Math.min(50, Math.max(8, now - lastAt));
  lastAt = now;
  if (now < busyTill) {
    peak = Math.max(peak, speed);
    speeds.push(speed);
    if (speeds.length > 9) speeds.shift();
    // The last three against the six before them.
    const recent = mean(speeds.slice(-3)), before = speeds.length === 9 ? mean(speeds.slice(0, 6)) : Infinity;
    const again = now - stepAt > 300 && before < peak * 0.6 && recent > before * 1.8 + 0.25 && Math.min(...speeds.slice(-3)) > before;
    if (!again) {
      busyTill = Math.max(busyTill, now + 160);
      return;
    }
    acc = 0;
  }
  acc += dy;
  if (Math.abs(acc) < 30) return;
  step(acc > 0 ? 1 : -1);
  acc = 0;
  busyTill = now + 650;
  stepAt = now;
  peak = speed;
  speeds = [];
}, { passive: false });

// ---- The animals ------------------------------------------------------------------
// With the portal's animals on (portal.md's eagle: and raven:), a pill by the
// overview names the animal a card is seen through: the Raven while its map
// plays through years (the card's, or a closer look's), else the Eagle. One at a time; the Bear is the map's alone.
// (Declarations only, and the pills looked up each time: enter() can run
// before the module has got this far.)
/** An animal's page is open: the story holds still under it. */
function animalOpen() { return !!document.querySelector('.animal.on'); }
/** The Raven while years play on screen (a card's, or a closer look's:
 *  setYears), the Eagle otherwise. */
function seenAs(years: boolean) {
  const eagle = document.querySelector<HTMLElement>('.story-animals [data-animal="eagle"]');
  const raven = document.querySelector<HTMLElement>('.story-animals [data-animal="raven"]');
  if (!eagle || !raven) return;
  eagle.hidden = years;
  raven.hidden = !years;
}

// The keys too: ↓ ↑, Page Down and Up, the space bar, and ← → in the story.
const KEY: Record<string, 1 | -1> = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1, ArrowRight: 1, ArrowLeft: -1 };
addEventListener('keydown', (e: KeyboardEvent) => {
  const dir = KEY[e.key];
  if (!dir || !overlay.hidden || helpOpen() || guideOpen() || animalOpen() || directing || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target as Element;
  if (t.closest('input, textarea, select, #masthead, [role="tablist"]:not(.card-tabs)')) return;
  if (e.key === ' ' && t.closest('a, button')) return;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !document.body.classList.contains('in-story')) return;
  e.preventDefault();
  step(e.shiftKey && e.key === ' ' ? -1 : dir);
});

// ---- Off on an arc -----------------------------------------------------------------
// A card whose concept has an arc in the ontology offers it (Explore Its
// Arc). Taken, the story holds where it is and the arc runs as a split off
// its line: drawn beside it from that card, the concept, what threatens it,
// what mitigates those, and full circle. The arc's own card stands in the
// story card's place and each stop shows its map; scrolling, the keys and
// the arrows walk the arc rather than the story, and on from its last stop
// (or Back to the Story) rejoins the line at the card it left. One arc at a
// time: an arc's stops don't open arcs of their own.
type Pt = { id: string; kind: 'root' | 'press' | 'help' | 'back' };
const pop = document.getElementById('arc-pop')!;
const byId = new Map(cfg.nodes.map((n) => [n.id, n]));
const plain = (s: string) => s.replace(/\s*\((T\d+\w?)\)/, '').replace(/\b([A-Z])([A-Z])([a-z])/g, (_, a, b, c) => a + b.toLowerCase() + c);
const detourEl = document.getElementById('detour')!;
const notchesEl = document.querySelector<HTMLElement>('.notches')!;
let detour: { root: string; pts: Pt[]; k: number; from: number } | null = null;
/** A concept as the story names it: a section's title where it has one
 *  (Rock and Soil, not Geology) -- or, for the arc's own concept, its card's
 *  title whatever kind -- else the ontology's name (a chapter's title is a
 *  heading, "What Threatens It", not a name to give a threat). */
const storyName = (node: string, own = false) => {
  const j = cfg.steps.findIndex((x) => x.node === node && (x.kind === 'section' || (own && (x.kind === 'chapter' || x.kind === 'act'))));
  return j >= 0 ? cfg.names[j] : plain(cfg.told[node]?.name ?? byId.get(node)?.name ?? node);
};
function arcPts(node: string): Pt[] {
  const a = cfg.arcs[node];
  if (!a) return [];
  const press = a.vulnerable_to.filter((x) => x !== node && cfg.told[x]);
  const help = [...new Set([...a.buffered_by, ...a.reinforces])].filter((x) => x !== node && cfg.told[x]);
  return [{ id: node, kind: 'root' }, ...press.map((id) => ({ id, kind: 'press' as const })), ...help.map((id) => ({ id, kind: 'help' as const })), { id: node, kind: 'back' }];
}
const toneOf = (p: Pt) => (p.kind === 'press' ? ROLE_COLOUR.stressor : p.kind === 'help' ? ROLE_COLOUR.capacity : ROLE_COLOUR[byId.get(p.id)!.role]);
function startDetour(node: string) {
  const pts = arcPts(node);
  if (pts.length < 3) return;
  trackOnce('story_detour', { story: pageId(), arc: node });
  closePop(false);
  detour = { root: node, pts, k: -1, from: current };
  document.body.classList.add('detour');
  document.documentElement.style.overflow = 'hidden';
  detourEl.hidden = false;
  detourEl.style.setProperty('--c', ROLE_COLOUR[byId.get(node)!.role]);
  detourAt(0);
}
function detourAt(k: number) {
  const d = detour!;
  d.k = k;
  const p = d.pts[k], t = cfg.told[p.id], root = storyName(d.root, true);
  const last = k === d.pts.length - 1;
  const press = d.pts.filter((q) => q.kind === 'press'), help = d.pts.filter((q) => q.kind === 'help');
  const helpNames = help.map((q) => storyName(q.id));
  // Where this stop is in the arc, in words: the idea, a threat, a protection, or back.
  const nth = (list: Pt[]) => list.indexOf(p) + 1;
  detourEl.querySelector('.d-arc')!.textContent = `Story arc · ${root}`;
  detourEl.querySelector('.d-count')!.textContent =
    p.kind === 'root' ? 'The idea' : p.kind === 'back' ? 'Full circle' : p.kind === 'press' ? `Threat ${nth(press)} of ${press.length}` : `Protection ${nth(help)} of ${help.length}`;
  const kind = detourEl.querySelector<HTMLElement>('.d-kind')!;
  kind.textContent = p.kind === 'root' ? 'The idea' : p.kind === 'back' ? 'Back to the idea' : p.kind === 'press' ? `A threat to ${root}` : `A protection for ${root}`;
  kind.style.setProperty('--k', toneOf(p));
  detourEl.querySelector('.d-name')!.textContent = p.kind === 'back' ? root : storyName(p.id);
  detourEl.querySelector('.d-explain')!.textContent =
    p.kind === 'root' ? `A story arc follows one idea: first what threatens ${root}, then what protects it, and back to where you were.`
    : p.kind === 'press' ? `A threat is something that puts ${root} at risk.`
    : p.kind === 'help' ? `A protection is something that helps keep ${root} safe from those threats.`
    : `That's the arc: the threats to ${root}, and what protects it.`;
  detourEl.querySelector('.d-words')!.innerHTML =
    p.kind === 'back' ? `<p>${esc(helpNames.join(', ').replace(/, ([^,]*)$/, ' and $1'))} protect ${esc(root)} from its threats, and in turn make it stronger.</p>` : t.html;
  // The arc's shape, this stop lit.
  const dot = (q: Pt) => {
    const j = d.pts.indexOf(q);
    return `<button type="button" class="t-dot ${q.kind}${j === k ? ' on' : ''}${j < k ? ' done' : ''}" data-k="${j}" aria-label="${esc(q.kind === 'back' ? 'Back to the idea' : plain(cfg.told[q.id].name))}"${j === k ? ' aria-current="step"' : ''}></button>`;
  };
  detourEl.querySelector('.d-track')!.innerHTML =
    `<span class="t-group root"><em>The idea</em><span>${dot(d.pts[0])}</span></span>` +
    (press.length ? `<span class="t-group press"><em>Threats</em><span>${press.map(dot).join('')}</span></span>` : '') +
    (help.length ? `<span class="t-group help"><em>Protections</em><span>${help.map(dot).join('')}</span></span>` : '') +
    `<span class="t-group back"><em>Back</em><span>${dot(d.pts[d.pts.length - 1])}</span></span>`;
  const from = cfg.places[d.from];
  detourEl.querySelector('.d-from')!.textContent = from ? `You left the story at ${from}.` : '';
  (detourEl.querySelector('[data-d="-1"]') as HTMLButtonElement).disabled = k === 0;
  detourEl.querySelector('[data-d="1"]')!.setAttribute('aria-label', last ? 'Back to the story' : 'On along the arc');
  detourEl.querySelector('.d-hint')!.textContent = last ? 'On takes you back to the story, where you left it' : 'Scroll or ↓ for the next stop';
  detourEl.querySelector<HTMLElement>('.card')!.scrollTop = 0;
  showOnMap(t, `arc#${k}`);
  const next = d.pts[k + 1];
  if (next) setTimeout(() => warm(cfg.told[next.id]), 700);
  drawBranch();
  dispatchEvent(new Event('story:at')); // rail lab
}
function walkDetour(dir: 1 | -1) {
  if (!detour) return;
  const k = detour.k + dir;
  k < 0 || k >= detour.pts.length ? endDetour() : detourAt(k);
}
/** Back on the line, at the card the arc left from. */
function endDetour() {
  if (!detour) return;
  detour = null;
  document.body.classList.remove('detour');
  document.documentElement.style.overflow = '';
  detourEl.hidden = true;
  drawBranch();
  shownKey = '';
  restoreCard();
  dispatchEvent(new Event('story:at')); // rail lab
}
/** The arc drawn beside the line: out from the card's station, a stop for
 *  each of its concepts alongside the line below it (the station sits a
 *  third of the way down, so there's room). Its last stop, Back to the
 *  story, is the way back. */
function drawBranch() {
  notchesEl.querySelector('.branch')?.remove();
  if (!detour) return;
  const from = copies[1].querySelector<HTMLElement>(`.stn[data-i="${detour.from}"]`);
  if (!from) return;
  const box = notchesEl.getBoundingClientRect(), r = from.getBoundingClientRect();
  const lineX = r.left - box.left + (from.classList.contains('sec') && from.querySelector<HTMLElement>('.spur')?.offsetWidth ? 24 : 8), y0 = r.top - box.top + r.height / 2, laneX = lineX + 20;
  const n = detour.pts.length;
  const gap = Math.max(16, Math.min(30, (box.height - y0 - 40) / n));
  const ys = detour.pts.map((_, k) => y0 + 24 + k * gap);
  const segs = detour.pts.slice(1).map((p, k) => `<path class="b-line" stroke="${toneOf(p)}" d="M${laneX},${ys[k]} L${laneX},${ys[k + 1]}"/>`);
  const out = `<path class="b-line" stroke="${toneOf(detour.pts[0])}" d="M${lineX},${y0} C${laneX},${y0} ${laneX},${y0} ${laneX},${ys[0]}"/>`;
  const stops = detour.pts.map((p, k) => {
    const name = p.kind === 'back' ? 'Back to the story' : storyName(p.id);
    return `<g class="b-stop${k === detour!.k ? ' now' : ''}" data-k="${k}"><title>${esc(name)}</title><circle cx="${laneX}" cy="${ys[k]}" r="${k === detour!.k ? 8 : 5}" fill="${k === detour!.k ? toneOf(p) : '#fff'}"/><text x="${laneX + 22}" y="${ys[k] + 5}">${esc(name)}</text></g>`;
  });
  notchesEl.insertAdjacentHTML('beforeend', `<svg class="branch" aria-hidden="true">${out}${segs.join('')}${stops.join('')}</svg>`);
}
notchesEl.addEventListener('click', (e) => {
  const g = (e.target as Element).closest<SVGGElement>('.b-stop');
  if (g && detour) return detourAt(Number(g.dataset.k));
  // A station of the story's own line: off the arc, and on to it.
  if (detour && (e.target as Element).closest('.stn, .act-name')) endDetour();
});
detourEl.addEventListener('click', (e) => {
  const dot = (e.target as Element).closest<HTMLElement>('.t-dot');
  if (dot && detour) return detourAt(Number(dot.dataset.k));
  const b = (e.target as Element).closest<HTMLElement>('[data-d], .d-back');
  if (!b) return;
  if (b.classList.contains('d-back')) return endDetour();
  walkDetour(Number(b.dataset.d) as 1 | -1);
});
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.explore-arc');
  if (b) startDetour(b.dataset.arc!);
});
addEventListener('keydown', (e: KeyboardEvent) => {
  if (detour && e.key === 'Escape') endDetour();
});
addEventListener('resize', drawBranch);

// ---- Closer looks ----------------------------------------------------------------
// A section's places and species, a row each in its card. One picked
// lights up, its words come up beside the card with a line from them to
// its place on the map, and the map flies there and turns slowly round it,
// an annotated map. Another row moves to it; the same one again, its close
// button or Escape, and the card's own map is back. On a small screen the
// words open by the card instead (popAt).
let lookPicked = '';
/** Tells the Read view a closer look opened, moved or closed (once the step
 *  it's part of has settled). */
const lookChanged = () => queueMicrotask(() => dispatchEvent(new Event('story:look')));
/** The closer look open on the card showing, and its pinned card if one is. */
const lookOpen = () => {
  const [node, k] = lookPicked.split('#');
  const l = lookPicked && current >= 0 && cfg.steps[current]?.node === node ? cfg.looks[node]?.[Number(k)] : undefined;
  return l ? { look: l, pin: l.pins?.[lookPin] } : null;
};
const lookPanel = document.getElementById('look-panel')!;
const leader = document.getElementById('leader')!;
let lookFrom: HTMLElement | null = null, lookAt: [number, number] | null = null;
/** Which of the closer look's cards shows: its own words (-1), or one of
 *  its pinned cards (#####), seen one at a time from the same camera. */
let lookPin = -1;
/** The closer look tucked away into its dot on the map: the words and the
 *  line gone, the ring left where it is, until the dot is clicked. Only a
 *  closer look with a place has a dot to tuck into; one without keeps its
 *  close button. Escape still closes either. */
const lookDot = document.getElementById('look-dot')!;
const lookEgg = document.getElementById('look-egg') as HTMLButtonElement | null;
let lookTucked = false;
const lookTop = () => lookAt
  ? `<button type="button" class="x tuck" data-tuck aria-label="Tuck into its place on the map" title="Tuck into its place on the map"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6l5 5 5-5" /><circle cx="12" cy="17.5" r="2.5" /></svg></button>`
  : `<button type="button" class="x" data-close aria-label="Close">×</button>`;
function tuckLook(on: boolean) {
  const was = lookTucked;
  lookTucked = on && !!lookAt;
  lookPanel.classList.toggle('tucked', lookTucked);
  leader.classList.toggle('tucked', lookTucked);
  if (!lookTucked) lookDot.hidden = true;
  if (was === lookTucked) return;
  if (lookTucked) pauseVideos(beatOf(current));
  else if (lookPicked) playVideos(lookPanel);
  drawLeader();
}
lookDot.addEventListener('click', () => tuckLook(false));
const pinsOf = (node: string, k: number) => cfg.looks[node]?.[k]?.pins ?? [];
/** Card j of a closer look: its words, and with pinned cards, ‹ › through them. */
function lookCard(node: string, k: number, j: number) {
  const l = cfg.looks[node][k], pins = l.pins ?? [], p = pins[j];
  const over = p ? `Closer look · ${esc(l.name)}` : `Closer look · ${esc(plain(cfg.told[node].name))}${cfg.looks[node].length > 1 ? ` · ${k + 1} of ${cfg.looks[node].length}` : ''}`;
  const nav = pins.length
    ? `<div class="pin-nav"><button type="button" data-pin-step="-1" aria-label="The card before"${j < 0 ? ' disabled' : ''}>‹</button><span>${j + 2} of ${pins.length + 1}</span><button type="button" data-pin-step="1" aria-label="The next card"${j >= pins.length - 1 ? ' disabled' : ''}>›</button></div>`
    : '';
  const present = (p ?? l).present;
  return `<span class="over">${over}</span><h3>${esc(p ? p.name : l.name)}</h3>${present ? `<p class="present-line">${present}</p>` : ''}${p ? p.html : l.html}${nav}`;
}
/** Card j's map: a pinned card's own where it has one, else its closer look's. */
const mapOf = (l: Look, j: number) => (j >= 0 && l.pins?.[j]?.map !== undefined ? l.pins[j].map : l.map) ?? null;
/** Whether card j comes tucked into its dot (tuck: true): each card its own say, a pinned card's not its closer look's. */
const tuckOf = (l: Look, j: number) => !!(j >= 0 ? l.pins?.[j]?.tuck : l.tuck);
/** Card j's map put on (and its key), the camera left where it is. */
const pinMapOn = (l: Look, j: number) => {
  const m = mapOf(l, j);
  putOn(atYear(m, yearNow, yearsHas));
  showKeyOf(m);
};
/** Where card j's ring goes: its pin, else its closer look's, else the middle of the view. */
const pinAt = (l: Look, j: number): [number, number] | null => {
  const a = areaFor(l, j);
  if (a) return areaSpot(a);
  const own = areaFor(l, -1);
  return l.pins?.[j]?.pin ?? (own ? areaSpot(own) : l.pin) ?? (l.at ? [l.at[0], l.at[1]] : null);
};
/** A closer look's row in the list it was picked from, or one of its pinned cards'. */
const rowOf = (k: number, j: number) => lookFrom?.closest('.look-list')?.querySelector<HTMLElement>(`[data-look="${k}"]${j < 0 ? ':not([data-pin])' : `[data-pin="${j}"]`}`) ?? lookFrom;
const lightRow = (from: HTMLElement | null) => {
  document.querySelectorAll<HTMLElement>('[data-look]').forEach((b) => {
    b.classList.toggle('on', b === from);
    b.setAttribute('aria-pressed', String(b === from));
  });
  if (from) rowIntoView(from);
};
/** The closer look open kept in sight in its card as the story walks
 *  through them: the card (not the page) scrolled, if the row is under the
 *  tabs along its top or the fade at its foot, to a third of the way down. */
function rowIntoView(row: HTMLElement) {
  const card = row.closest<HTMLElement>('.card');
  if (!card || card.scrollHeight <= card.clientHeight + 1) return;
  const c = card.getBoundingClientRect(), r = row.getBoundingClientRect();
  const top = c.top + (card.querySelector<HTMLElement>('.card-head')?.offsetHeight ?? 0) + 12, bottom = c.bottom - 48;
  if (r.top >= top && r.bottom <= bottom) return;
  card.scrollTo({ top: card.scrollTop + r.top - c.top - card.clientHeight / 3, behavior: reduce ? 'auto' : 'smooth' });
}
/** Another card of the closer look open: the camera stays, the words and
 *  the line to the ring move. */
function showPin(j: number) {
  const [node, k] = [lookPicked.split('#')[0], Number(lookPicked.split('#')[1])];
  const l = cfg.looks[node]?.[k];
  if (!l || j < -1 || j >= (l.pins?.length ?? 0)) return;
  lookPin = j;
  lookChanged();
  pinMapOn(l, j);
  lookArea(l, j, pop.hidden ? lookPanel.style.getPropertyValue('--c') : pop.style.getPropertyValue('--c'));
  const row = rowOf(k, j);
  lightRow(row);
  if (!pop.hidden) return popAt(row?.closest('.card') ?? row!, row!, pop.style.getPropertyValue('--c'), lookCard(node, k, j));
  lookAt = pinAt(l, j);
  tuckLook(false);
  lookPanel.innerHTML = `${lookTop()}${lookCard(node, k, j)}`;
  // Written to come tucked into its dot (tuck: true): tucked once in place.
  if (tuckOf(l, j)) placeLookPanel(), tuckLook(true);
  else playVideos(lookPanel);
  lookPanel.scrollTop = 0;
  placeLookPanel();
}
function pickLook(node: string, k: number, from: HTMLElement, j = -1) {
  const l = cfg.looks[node]?.[k];
  if (!l) return;
  // The same closer look already open: just its other card.
  if (lookPicked === `${node}#${k}` && (!lookPanel.hidden || !pop.hidden)) return showPin(j);
  lookPicked = `${node}#${k}`;
  lookPin = j;
  lookChanged();
  lookFrom = from;
  lightRow(rowOf(k, j));
  const tone = getComputedStyle(from).getPropertyValue('--c') || 'var(--accent)';
  lookFrom = from;
  lookArea(l, j, getComputedStyle(from).getPropertyValue('--c'));
  if (narrow()) {
    // No words over the place and no line, but its ring on the map (drawLeader).
    lookAt = pinAt(l, j);
    leader.style.setProperty('--c', tone);
    openTimes();
    showOnMap({ ...l, map: mapOf(l, j) }, `look#${lookPicked}`);
    popAt(from.closest('.card') ?? from, from, tone, lookCard(node, k, j));
    if (lookAt) map.once('moveend', () => drawLeader());
    drawLeader();
    return;
  }
  // The ring on its pin where it has one, else the middle of its view.
  lookAt = pinAt(l, j);
  lookPanel.style.setProperty('--c', tone);
  leader.style.setProperty('--c', tone);
  tuckLook(false);
  lookPanel.innerHTML = `${lookTop()}${lookCard(node, k, j)}`;
  // The words up at once: over the place, where it has one, held to it
  // as the camera flies there (coming in with the map from off the screen
  // if it starts there); else beside the card.
  lookPanel.hidden = false;
  lookPanel.scrollTop = 0;
  // Placed before the flight, to follow its place in.
  lookFlying = true;
  lookSeen = inSight(lookAt);
  flight = { from: performance.now(), lasts: Infinity };
  placeLookPanel();
  if (tuckOf(l, j)) tuckLook(true);
  openTimes();
  showOnMap({ ...l, map: mapOf(l, j) }, `look#${lookPicked}`);
  lookFlying = map.isMoving();
  if (!reduce) for (const el of [lookPanel, leader]) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  const key = shownKey;
  const arrive = () => {
    if (shownKey !== key) return;
    lookFlying = false;
    drawLeader();
    // Its video (if it has one) once the camera is there, unless it's tucked away.
    if (!lookTucked) playVideos(lookPanel);
    // The words are the label here: no "Map data pending" behind them.
    noMap(false);
    // Then round it slowly (unless it says orbit: no), as long as it's still the one picked.
    if (l.orbit !== false) spin(l.orbitDir ?? 1);
  };
  map.isMoving() ? map.once('moveend', arrive) : arrive();
}
/** A closer look's camera on its way: its words follow its place even off
 *  the screen at first, rather than wait at the edge. */
let lookFlying = false;
/** Whether its place was on the screen as the camera set off. */
let lookSeen = false;
const inSight = (at: [number, number] | null) => {
  if (!at) return false;
  const p = map.project(at);
  return p.x >= 0 && p.x <= innerWidth && p.y >= 0 && p.y <= innerHeight;
};
/** How far a closer look's words are held to the screen, 0 to 1: all the way
 *  where its place was on the screen to begin with; else not at all as the
 *  camera sets off, easing to wholly by 60% of the way, so they're already
 *  where they'll stay when it lands. */
function lookHeld() {
  if (!lookFlying || lookSeen || !flight.lasts) return 1;
  const t = Math.min(1, Math.max(0, (performance.now() - flight.from) / (flight.lasts * 0.6)));
  return t * t * (3 - 2 * t);
}
/** Where the words go. With a place: floating just above it, a short line
 *  down to a ring on the spot, the place itself kept low enough on the
 *  screen for them. Without one (most species): beside the card. */
/** Left and right edges a closer look keeps between: clear of the card it
 *  came from and of the key and minimap down the right, where they show. */
function lookRoom() {
  const card = (lookFrom?.closest('.stack') ?? lookFrom?.closest('.card'))?.getBoundingClientRect();
  const s = side.getBoundingClientRect();
  const lo = narrow() ? 16 : Math.max(16, (card?.right ?? 0) + 16);
  const hi = !narrow() && s.left < innerWidth && s.width && s.height ? s.left - 16 : innerWidth - 16;
  return { lo, hi: Math.max(hi, lo + 320) };
}
/** A closer look's width: one with a photo or video as much of the room
 *  as it can take (up to 560px); any other as wide as its heading on one
 *  line, from 300px up to 460px (a longer heading wraps), inside the room. */
let headWide = 0;
function sizeLook(room = innerWidth - 32) {
  let want: number;
  if (lookPanel.querySelector('.media')) want = Math.max(320, Math.min(560, room));
  else {
    const h = lookPanel.querySelector<HTMLElement>('h3');
    if (h && h.dataset.measured !== '1') {
      // The heading's own width on one line, measured once a card.
      h.style.whiteSpace = 'nowrap';
      h.style.width = 'max-content';
      headWide = Math.ceil(h.getBoundingClientRect().width) + 2;
      h.style.whiteSpace = h.style.width = '';
      h.dataset.measured = '1';
    }
    // Its padding (18px a side) and border round the heading.
    want = Math.max(300, Math.min(460, headWide + 38, room));
  }
  const px = `${Math.round(Math.min(want, innerWidth - 32))}px`;
  if (lookPanel.style.width !== px) lookPanel.style.width = px;
}
function placeLookPanel() {
  // A section's card and what's stacked with it; a chapter's card on its own.
  const stack = lookFrom?.closest('.stack') ?? lookFrom?.closest('.card');
  if (!stack || lookPanel.hidden) return;
  if (lookAt) return drawLeader();
  const room = lookRoom();
  sizeLook(room.hi - room.lo);
  const r = stack.getBoundingClientRect(), h = lookPanel.offsetHeight;
  lookPanel.style.left = `${Math.max(16, r.right + 28)}px`;
  lookPanel.style.top = `${Math.max(16, Math.min(innerHeight - h - 16, r.top + r.height / 2 - h / 2))}px`;
  leader.hidden = true;
}
/** The words above the place and the line between, following it as the
 *  map moves and turns. */
let leaderFrame = 0;
function drawLeader() {
  leaderFrame = 0;
  if (!lookAt || (lookPanel.hidden && !narrow())) return void (leader.hidden = lookDot.hidden = true, lookEgg && (lookEgg.hidden = true));
  // On a phone only the ring: no words card, line or tucked dot.
  if (narrow()) {
    const at = map.project(lookAt);
    for (const c of leader.querySelectorAll('circle')) (c.setAttribute('cx', String(at.x)), c.setAttribute('cy', String(at.y)));
    leader.hidden = false;
    lookDot.hidden = true;
    if (lookEgg) (lookEgg.style.left = `${at.x}px`, lookEgg.style.top = `${at.y}px`, (lookEgg.hidden = false));
    return;
  }
  // The room between the cards and the key down the right: a closer look
  // with a photo or video takes as much of it as it can (up to 560px), and
  // every closer look keeps inside it.
  const { lo, hi } = lookRoom();
  sizeLook(hi - lo);
  const pt = map.project(lookAt), w = lookPanel.offsetWidth, h = lookPanel.offsetHeight;
  const gap = 44;
  // Above the place, kept on the screen: wholly once there, more and more
  // on the way.
  const held = lookHeld(), y = pt.y - gap - h, x0 = pt.x - w / 2;
  const top = y + (Math.max(16, y) - y) * held;
  const left = x0 + (Math.max(lo, Math.min(hi - w, x0)) - x0) * held;
  lookPanel.style.left = `${left}px`;
  lookPanel.style.top = `${top}px`;
  const x = Math.max(left + 18, Math.min(left + w - 18, pt.x));
  leader.querySelector('path')!.setAttribute('d', `M${x},${top + h} L${pt.x},${pt.y - 9}`);
  for (const c of leader.querySelectorAll('circle')) (c.setAttribute('cx', String(pt.x)), c.setAttribute('cy', String(pt.y)));
  leader.hidden = false;
  lookDot.style.left = `${pt.x}px`;
  lookDot.style.top = `${pt.y}px`;
  lookDot.hidden = !lookTucked;
}
map.on('move', () => lookAt && !leaderFrame && (leaderFrame = requestAnimationFrame(drawLeader)));
addEventListener('resize', placeLookPanel);
// The ring on a phone, tapped: the portal's logo mark (media/logo-mark.png, else its favicon) swells out of it like a balloon, then bursts.
let eggBusy = false;
lookEgg?.addEventListener('click', async () => {
  const img = lookEgg.querySelector('img');
  if (!img || eggBusy) return;
  eggBusy = true;
  const done = () => { img.getAnimations().forEach((a) => a.cancel()); img.style.opacity = '0'; leader.style.visibility = ''; eggBusy = false; };
  // The ring is what swells, so it's out of the way while the animation plays.
  leader.style.visibility = 'hidden';
  img.style.opacity = '1';
  if (reduce) {
    await img.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 900 }).finished.catch(() => {});
    return done();
  }
  // Swelling, wobbling a little as it tightens.
  const swell = img.animate(
    [
      { transform: 'scale(0.5) rotate(0deg)', offset: 0 },
      { transform: 'scale(1.5) rotate(-5deg)', offset: 0.3 },
      { transform: 'scale(2.4) rotate(4deg)', offset: 0.62 },
      { transform: 'scale(3.1) rotate(-3deg)', offset: 0.85 },
      { transform: 'scale(3.3) rotate(3deg)', offset: 0.92 },
      { transform: 'scale(3.4) rotate(-3deg)', offset: 1 },
    ],
    { duration: 2100, easing: 'ease-in', fill: 'forwards' },
  );
  await swell.finished.catch(() => {});
  // The burst: the mark gone at once, in its colours flying outward.
  img.style.opacity = '0';
  const box = lookEgg.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
  const colours = ['#fdd205', '#fcc334', '#8db03a', '#6a8a1f', '#2077a8', '#0f4a7c', '#88c1c9'];
  for (let n = 0; n < 16; n++) {
    const bit = document.createElement('i');
    const size = 5 + Math.random() * 7;
    bit.style.cssText = `position:fixed;z-index:60;left:${cx}px;top:${cy}px;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;border-radius:50%;background:${colours[n % colours.length]};pointer-events:none`;
    document.body.append(bit);
    const a = (n / 16) * Math.PI * 2 + Math.random() * 0.4, d = 70 + Math.random() * 70;
    bit.animate(
      [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(0.2)`, opacity: 0 }],
      { duration: 850, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'forwards' },
    ).finished.then(() => bit.remove(), () => bit.remove());
  }
  done();
});
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-look]');
  if (!b) return;
  const j = Number(b.dataset.pin ?? -1);
  `${b.dataset.node}#${b.dataset.look}` === lookPicked && j === lookPin ? closePop() : pickLook(b.dataset.node!, Number(b.dataset.look), b, j);
});
/** What a picked thing shows on the map: its layer, its place. */
let shownKey = '';
function showOnMap(v: View, key: string) {
  shownKey = key;
  // A closer look on a panorama's card with no view of its own (the card's
  // view is its photo): the map close in on its pin, or on where the photo
  // was taken.
  const card = cfg.steps[current], spot = card?.pano && cfg.panos?.[card.pano.id];
  if (spot && !v.at) {
    const [lng, lat] = (key.startsWith('look#') && lookAt) || [spot.lng, spot.lat];
    v = { ...v, at: [lng, lat, 14], pitch: v.pitch || 55 };
  }
  clearTimeout(yearTimer);
  afterShown = null;
  // A closer look with years (its own years:, or its card's that its map
  // has) plays them; one without shows its map at the year the card had
  // got to.
  const list = key.startsWith('look#') ? yearsFor(v.map, v.years ?? (atSetYear(v.map) ? null : cfg.steps[current]?.years)) : [];
  if (list.length) setYears(list, v.map, key);
  else if (yearKey) startYears(current), clearTimeout(yearTimer), (yearsPlaying = false), markYears();
  putOn(atYear(v.map, yearNow, yearsHas));
  showKeyOf(v.map);
  noMap(!v.map);
  shade.classList.remove('act');
  flyTo(v, false, () => shownKey === key);
}
/** The words beside the card they came from, level with what was picked. */
function popAt(card: Element, anchor: Element, tone: string, html: string) {
  pop.style.setProperty('--c', tone);
  pop.innerHTML = `<button type="button" class="x" data-close aria-label="Close">×</button>${html}`;
  pop.hidden = false;
  const c = card.getBoundingClientRect(), r = anchor.getBoundingClientRect();
  const h = pop.offsetHeight;
  pop.style.left = `${Math.min(innerWidth - pop.offsetWidth - 16, c.right + 16)}px`;
  pop.style.top = `${Math.max(16, Math.min(innerHeight - h - 16, r.top - 40))}px`;
  pop.scrollTop = 0;
}
/** The card's own map, place and key, as the story has them. */
function restoreCard() {
  if (current < 0 || !cfg.steps[current]) return;
  // Back from a closer look's own years: the card's, from the start.
  if (yearKey) startYears(current);
  // A panorama's card: its map goes on once the photo covers it (pano.ts).
  const s = cfg.steps[current];
  openTimes();
  putOn(s.pano && cfg.panos?.[s.pano.id] ? null : cardMap(current));
  if (yearsPlaying && yearStep === current && yearNow !== null) toYear(yearList.indexOf(yearNow));
  showKey(current);
  noMap(cfg.steps[current].kind !== 'act' && !cfg.steps[current].map, cfg.steps[current].coming);
  shade.classList.toggle('act', cfg.steps[current].kind === 'act');
  fly(current);
}
/** The closer look let go and, unless the story is moving on anyway, the
 *  card's own map back. */
function closePop(restore = true) {
  const was = !!lookPicked;
  lookPicked = '';
  pop.hidden = true;
  lookPanel.hidden = true;
  pauseVideos(beatOf(current));
  lookFlying = false;
  leader.hidden = true;
  if (lookEgg) lookEgg.hidden = true;
  tuckLook(false);
  lookFrom = lookAt = null;
  lookPin = -1;
  if (was) (stopSpin(), lookChanged());
  document.querySelectorAll('[data-look].on').forEach((b) => (b.classList.remove('on'), b.setAttribute('aria-pressed', 'false')));
  if (restore && was) {
    shownKey = '';
    restoreCard();
    // Back from the closer looks to the card: its story from the top again.
    beatOf(current)?.querySelector<HTMLElement>(':scope > .stack > .card')?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }
  cardArea();
}
/** The area the card showing has, in its colour. */
function cardArea() {
  const s = cfg.steps[current];
  areas.show(s ?? null, getComputedStyle(beatOf(current) ?? story).getPropertyValue('--c').trim() || undefined);
}
/** Card j of a closer look's area, if it has one: a pinned card's own, else (j -1) the closer look's. */
const areaFor = (l: Look, j: number): Area | null => {
  const a = j >= 0 ? l.pins?.[j] : l;
  return a?.area || a?.rings ? a : null;
};
/** Card j of a closer look's area on the map, in its colour; the line to it, not to a ring. A look with none of its own leaves its card's showing. */
function lookArea(l: Look, j: number, tone?: string) {
  // Its own area; else, for a pinned card, the closer look's; else the card the look belongs to keeps its own showing.
  const own = areaFor(l, j) ?? (j >= 0 ? areaFor(l, -1) : null);
  const up = cfg.steps[current];
  areas.show(own ?? (up?.area || up?.rings ? up : null), tone?.trim() || undefined);
  leader.classList.toggle('area', !!own);
}
for (const el of [pop, lookPanel])
  el.addEventListener('click', (e) => {
    if ((e.target as Element).closest('[data-close]')) closePop();
    if ((e.target as Element).closest('[data-tuck]')) tuckLook(true);
    const by = (e.target as Element).closest<HTMLElement>('[data-pin-step]')?.dataset.pinStep;
    if (by) showPin(lookPin + Number(by));
  });
addEventListener('keydown', (e: KeyboardEvent) => {
  if (overlay.hidden && e.key === 'Escape' && lookPicked) closePop();
});

// ---- The story's picture ------------------------------------------------------------
/** The view as a 960 × 600 picture (the story's image on the stories page), told to the director: the map alone, around the middle of what's in view, with the area on it. */
let capturing = false;
async function captureCover() {
  if (capturing) return;
  capturing = true;
  try {
    // A card that's turning slowly never sits still: held where it is, then drawn.
    stopSpin();
    map.stop();
    // Given a few seconds to draw, not half a minute: a tile that never comes mustn't hold the picture back.
    await Promise.race([settled(map), new Promise((r) => setTimeout(r, 4000))]);
    const src = await grabMap(map);
    const box = map.getContainer(), cw = box.clientWidth, ch = box.clientHeight, W = 960, H = 600, want = W / H;
    const sw = cw / ch > want ? ch * want : cw, sh = cw / ch > want ? ch : cw / want;
    const mid = map.project(map.getCenter());
    const sx = Math.max(0, Math.min(cw - sw, mid.x - sw / 2)), sy = Math.max(0, Math.min(ch - sh, mid.y - sh / 2)), k = src.width / cw;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, sx * k, sy * k, sw * k, sh * k, 0, 0, W, H);
    areas.paint(ctx, W / sw, sx, sy);
    // Sent as text, not a file: the same in every browser, and small at this size.
    const data = out.toDataURL('image/jpeg', 0.86);
    tellDirector({ type: 'captured', data: data.startsWith('data:image/jpeg') ? data : null, ...(data.startsWith('data:image/jpeg') ? {} : { error: 'the browser could not make a JPEG of the map' }) });
  } catch (e) {
    console.warn('The story picture could not be made', e);
    tellDirector({ type: 'captured', data: null, error: (e as Error)?.message || String(e) });
  } finally {
    capturing = false;
  }
}

// ---- Quick Start Guide ----------------------------------------------------------------
// The help tour (shared/lib/help-tour.ts), over the reader's own card. Two of
// them, for the view they're in: a short one of Story view's few controls, and
// Explore's, with a marker dropped on its map to fill What's here. From the
// Introduction or a part's opening it stands on the card after, the reader
// carrying on from there. Nothing loaded, there or back; a card without a key
// or chart just has fewer stops. A computer's only. Explore's last stop has a
// quiet way to the Story Overview (below). When it's offered is the guide's
// (below, and shared/lib/guide.ts); its buttons and ? open the guide's card.
/** Either view's tour gone through is the story's done. */
const toured = () => helpSeen('story') || helpSeen('read');
const helpOpen = () => !!document.querySelector('.help-tour');
/** The card the tour stands on: from an opening, the first one after it
 *  with its tabs (the card, its key and all showing), else this one. */
let tourCard = -1;
/** Where the reader was when they asked for the tour, to be taken back to
 *  after it; -1, the welcome. */
let tourBack = 0;
const tourCardFor = (i: number) => {
  if (cfg.steps[i]?.kind !== 'act') return i;
  const j = cfg.steps.findIndex((_, k) => k > i && document.querySelector(`.beat[data-i="${k}"] .card-tabs`));
  return j < 0 ? i : j;
};
async function tourSetup() {
  closePop(false);
  endDetour();
  // Only a move to another card has a flight to wait for: a moment for it
  // to set off, then until the map's still.
  const moving = tourCard >= 0 && tourCard !== current;
  if (moving) {
    goStep(tourCard);
    await new Promise((r) => setTimeout(r, 400));
  }
  // A couple of seconds at most for the map: it goes on loading under the
  // tour, which mustn't seem never to come.
  for (let i = 0, still = 0; i < 20 && still < 3; i++) {
    await new Promise((r) => setTimeout(r, 100));
    still = map.isMoving() || !map.loaded() ? 0 : still + 1;
  }
  // Story view has neither What's here nor arcs.
  if (storyView?.reading()) return map;
  // What's here: a marker on the map, right of the cards, and its box
  // filled (or a second, whichever's first).
  const el = map.getContainer();
  const at = map.unproject([el.clientWidth * 0.62, el.clientHeight * 0.5]);
  await Promise.race([probe([at.lng, at.lat]).catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
  sampleArc();
  return map;
}
/** Where a card's Explore Its Arc would be, on a card without one: a button
 *  drawn over the foot of the tour's card, seen on the arcs stop alone. */
function sampleArc() {
  document.querySelector('.tour-sample')?.remove();
  const card = document.querySelector<HTMLElement>('.beat.now .card');
  if (!card || card.querySelector<HTMLElement>('.explore-arc')?.getClientRects().length) return;
  const r = card.getBoundingClientRect();
  const b = document.createElement('span');
  b.className = 'button gold small tour-sample';
  b.textContent = 'Explore Its Arc';
  b.setAttribute('aria-hidden', 'true');
  b.style.left = `${r.left + 20}px`;
  b.style.top = `${Math.min(r.bottom, innerHeight) - 62}px`;
  document.body.append(b);
}
function startTour(at = current, back = at, aloud = true) {
  if (helpOpen()) return;
  tourCard = tourCardFor(at);
  tourBack = back;
  startHelp(storyView?.reading() ? 'read' : 'story', tourSetup, (early) => {
    backToPlace();
    if (early && !document.body.classList.contains('presenting')) helper.dismiss();
  }, aloud);
}
// Read and Explore (shared/story/read-view.ts). Not while the story's being
// filmed for phones, nor in a preview outside the director unless it asks for
// Story view (?read). The director opens it in either (?read, or not) and
// switches it in place, with the words before Part 1 when asked (?intro).
const asks = new URLSearchParams(location.search);
const introAsked = previewing && asks.has('intro') && introDraft(cfg);
/** How long a card takes, for the time left: its recording's length, else
 *  its words at speaking (150 a minute) or reading (200) pace. */
function secondsOf(i: number) {
  const beat = beatOf(i);
  if (!beat) return 0;
  if (beat.dataset.secs) return Number(beat.dataset.secs);
  if (beat.dataset.hold && !beat.dataset.audio) return Number(beat.dataset.hold);
  const said = beat.dataset.narration ?? [...beat.querySelectorAll('.stack > .card > p:not(.present-line), :scope > .act-words > p')].map((p) => p.textContent).join(' ');
  return (said.split(/\s+/).filter(Boolean).length / (beat.dataset.audio ? 150 : 200)) * 60;
}
/** A silent recording `secs` long (8 bit, 8000 a second), for a card held
 *  for a time (hold:) with no voice. One for each length. */
const silent = new Map<number, string>();
function silence(secs: number) {
  if (!silent.has(secs)) {
    const n = secs * 8000, w = new DataView(new ArrayBuffer(44 + n)), t = (at: number, x: string) => [...x].forEach((ch, i) => w.setUint8(at + i, ch.charCodeAt(0)));
    t(0, 'RIFF'), w.setUint32(4, 36 + n, true), t(8, 'WAVEfmt '), w.setUint32(16, 16, true), w.setUint16(20, 1, true), w.setUint16(22, 1, true);
    w.setUint32(24, 8000, true), w.setUint32(28, 8000, true), w.setUint16(32, 1, true), w.setUint16(34, 8, true), t(36, 'data'), w.setUint32(40, n, true);
    new Uint8Array(w.buffer, 44).fill(128);
    silent.set(secs, URL.createObjectURL(new Blob([w], { type: 'audio/wav' })));
  }
  return silent.get(secs)!;
}
const storyView = (previewing && !inDirector && !asks.has('read')) || asks.has('render') ? null : readView({
  preview: previewing,
  told: inDirector ? (s) => tellDirector({ type: 'sound', ...s }) : undefined,
  force: inDirector && !asks.has('read') ? 'explore' : undefined,
  help: previewing ? undefined : () => openHelp(),
  lighter: { on: () => lighter, set: chooseLighter },
  step,
  // The narration (audio:) of what's showing: the closer look open, else the
  // card. Not while on a story arc.
  audio: () => {
    if (detour || current < 0 || current >= cfg.steps.length) return null;
    const open = lookOpen();
    if (open) return open.pin ? null : inVoice(keptAddress(open.look.audio), open.look.cues2);
    const beat = beatOf(cardOf(current));
    // No recording but a time to be held (hold:): a silent one of that length
    // stands in, so the player, the timed lines and Auto work as they do for a voice.
    return inVoice(beat?.dataset.audio, beat?.dataset.cues2) ?? (beat?.dataset.hold ? silence(Number(beat.dataset.hold)) : null);
  },
  // The key to what's on the map, for the phone's panel.
  key: () => (keyEl.hidden ? null : { html: keyBody, href: keyEl.querySelector<HTMLAnchorElement>('.key-open')?.href }),
  // The card's references, under More.
  refs: () => [...(beatOf(cardOf(current))?.querySelectorAll('.read-refs li') ?? [])].map((li) => li.innerHTML),
  // The card's chart, counted as the phone's panel asks to see it.
  chart: () => void (current >= 0 && drawChart(current, true)),
  // A closer look's words, for the captions.
  look: () => {
    const open = detour ? null : lookOpen();
    if (!open) return null;
    const { look, pin } = open, x = pin ?? look;
    return { title: x.name, html: x.html, narration: pin ? undefined : look.narration, cues: pin ? undefined : (voiceChosen() === 2 && look.cues2) || look.cues };
  },
  place: () => {
    const at = detour ? detour.from : current;
    if (at < 0 || at >= cfg.steps.length) return null;
    // Counted as the story bar does, so both views say the same number.
    const cards = cfg.steps.flatMap((s, i) => (s.kind === 'stop' ? [] : [i]));
    const k = cards.indexOf(cardOf(at));
    if (k < 0) return null;
    const act = cfg.steps.findLast((s, i) => i <= cards[k] && s.kind === 'act');
    return {
      secs: secondsOf(cards[k]),
      pause: beatOf(cards[k])?.dataset.pause === undefined ? undefined : Number(beatOf(cards[k])!.dataset.pause),
      after: cards.slice(k + 1).reduce((sum, i) => sum + secondsOf(i), 0),
      part: act && act.node !== 'ROOT' ? cfg.names[cfg.steps.indexOf(act)] : '',
      at: k + 1,
      of: cards.length,
      starts: cards.flatMap((i, n) => (cfg.steps[i].kind === 'act' && cfg.steps[i].node !== 'ROOT' ? [n] : [])),
      colour: beatOf(cards[k])?.style.getPropertyValue('--c').trim() || '#FDD205',
    };
  },
  changed: (reading) => {
    // Switched by its own button, the director's toggles follow.
    if (inDirector) tellDirector({ type: 'look', story: reading });
    if (reading) {
      endDetour();
      // No What's here box in Read, so no marker left from it.
      probeAt = null;
      probeMarker.remove();
    }
    // Off a tab this view doesn't have.
    document.querySelectorAll<HTMLElement>(`.card:is(${reading ? '[data-tab="methods"], [data-tab="meta"], [data-tab="legend"]' : '[data-tab="about"]'}) [data-tab="story"]`).forEach((b) => b.click());
    // The Scroll pill's own padding would keep it up on a card that now fits.
    for (const c of moreCards) (c.parentElement!.classList.remove('has-more'), moreWas.delete(c), moreLater(c));
    // The map and cards lay themselves out again for the new sizes.
    queueMicrotask(() => dispatchEvent(new Event('resize')));
  },
});
// Listening when the mode was changed: still listening.
if (lastMap?.dataset.heard !== undefined) storyView?.listen();
if (introAsked) storyView?.intro(document.querySelector('.beat')?.id ?? '');

// The closing's Share this story: the phone's own share sheet, or else the
// link copied.
document.querySelector('.outro-share')?.addEventListener('click', async () => {
  const url = location.href.split('#')[0];
  const title = document.title;
  try {
    if (navigator.share) return void (await navigator.share({ title, url }));
    await navigator.clipboard.writeText(url);
    const note = document.querySelector<HTMLElement>('.outro-shared');
    if (note) (note.hidden = false), setTimeout(() => (note.hidden = true), 2500);
  } catch { /* closed without sharing */ }
});

// The welcome's ways in (WhoChooser.astro). Picking who's reading brings up
// the way on, and is remembered (until then the page has Eagle picked,
// which counts as not said); any press that starts the story sets the view
// and wakes the narration, so it can play.
function pickWho(who: string) {
  for (const b of document.querySelectorAll<HTMLElement>('.who')) b.setAttribute('aria-pressed', String(b.dataset.who === who));
  for (const g of document.querySelectorAll<HTMLElement>('.who-go')) g.hidden = g.dataset.for !== who;
  endFor(who);
}
/** The story's end page offers what suits them: each thing there says who it's
 *  for, a space-separated list, '' being someone who hasn't said. */
function endFor(who: string) {
  const end = document.querySelector<HTMLElement>('.outro-own');
  if (!end) return;
  for (const el of end.querySelectorAll<HTMLElement>('[data-for]')) el.hidden = !el.dataset.for!.split(' ').includes(who);
  end.classList.toggle('has-more', !!end.querySelector('.outro-more:not([hidden])'));
}
{
  // On a page written for one level, that one, whoever's reading.
  const level = (story.dataset.level as Level | undefined) ?? readLevel();
  if (level) pickWho(level);
}
/** The story's versions for each level, where it has them (HomePage.astro). */
const versions: Record<string, { href: string; ids: string[] }> | null = JSON.parse(story.dataset.versions ?? 'null');
// The level changed, on the welcome or in the header (shared/lib/reader.ts): on
// to the story as written for it, at the start of the part they're in (the
// parts are the same in every version), the map's picture carried over
// (mode-switch.ts). From the welcome or the story's end, to its welcome. With no
// version of its own, the same page in that level's view.
addEventListener('reader:level', (e) => {
  const level = (e as CustomEvent<Level>).detail;
  const to = versions && (versions[level] ?? versions['']), here = versions?.[story.dataset.level ?? ''];
  if (to && to !== here) {
    const part = document.body.classList.contains('in-story') && cfg.steps[current] ? cfg.steps.findLast((s, i) => i <= current && s.kind === 'act') : undefined;
    if (!part || !to.ids.includes(part.id)) return location.assign(`${to.href}#welcome`);
    // A panorama is over the map: the plain cover, not the map behind it.
    return void switchTo(to.href, part.id, storyView?.hearing() === 'on', pano.active() ? undefined : () => grabMap(map));
  }
  pickWho(level);
  storyView?.set(viewOfLevel(level) === 'read');
});
if (versions && !previewing) fetchAhead(Object.values(versions).map((v) => v.href).filter((h) => h !== versions[story.dataset.level ?? '']?.href));
// Counted once a visit, and only the answer they end on: trying each of the
// three to see what it offers isn't three readers.
let reader = '';
// The narrators credited on the welcome (narrated-by:), the second voice's
// where the reader has switched to it.
const showCredit = () => document.querySelectorAll<HTMLElement>('.welcome-credit [data-voice]').forEach((s) => (s.hidden = Number(s.dataset.voice) !== voiceChosen()));
showCredit();
addEventListener('story:voice', showCredit);
const countWho = () => { if (reader) trackOnce('story_who', { story: pageId(), who: reader }, 'who'); };
atLeave(countWho);
document.addEventListener('click', (e) => {
  const who = (e.target as Element).closest?.<HTMLElement>('#welcome .who')?.dataset.who;
  if (who) {
    reader = who;
    return setLevel(who as Level);
  }
  // A site on a computer: its photo comes after the welcome, over the page. Start
  // the story sets the view and opens it; Enter story, on it, is the way into the
  // story (and any other way off it puts it away).
  const photo = document.getElementById('site-pano');
  const off = photo && (e.target as Element).closest?.<HTMLAnchorElement>('#site-pano a[href^="#"]');
  if (off) document.body.classList.remove('site-pano-open');
  const way = off?.classList.contains('enter-story') ? off : (e.target as Element).closest?.<HTMLElement>('#welcome a[href^="#"]');
  if (way) countWho();
  // Straight to sharing a photo (a site): nothing to narrate.
  if (!way || !storyView || way.getAttribute('href') === '#s-end') return;
  if (photo && way !== off && way.classList.contains('hero-go')) {
    e.preventDefault();
    const enter = photo.querySelector<HTMLAnchorElement>('a.enter-story')!;
    enter.setAttribute('href', way.getAttribute('href')!);
    enter.dataset.view = way.dataset.view ?? 'read';
    if (way.dataset.view) storyView.set(way.dataset.view === 'read');
    document.body.classList.add('site-pano-open');
    return;
  }
  if (way.dataset.view) storyView.set(way.dataset.view === 'read');
  storyView.listen();
  // Start the story: a first-time visitor hears how it works before Part 1.
  storyView.intro(way.getAttribute('href')!.slice(1));
}, true);

// ---- The guide ----------------------------------------------------------------------
// A small card at the foot of the page (shared/lib/guide.ts, which has the
// rules on how often). A moment after the reader settles on their first card:
// the narration, if it isn't playing (scrolled in, a browser won't play sound
// without a press), and the tour. Once more at Part 2, if they still aren't
// listening: some find the reading too much and don't think to press play.
// A phone is offered the narration alone, having no tour.
const shows = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find((b) => b.checkVisibility({ visibilityProperty: true })) ?? null;
const helper = guide({
  page: 'story',
  // The help button in the bar (Story view's, then Explore's); a phone's play button.
  button: () => shows('.ra-help') ?? shows('.sb-help') ?? shows('.ra-play'),
  found: () => (helpFits() ? 'Find the guide here any time' : 'Press play here any time to listen'),
  side: 'right',
  clear: ['.lab-sboard', '.read-bar', '.read-cap', '.map-tools', '.read-panel'],
  dismissed: () => send('story_tour', { how: 'skip' }),
});
// Read to its end: would they like the next mode (shared/lib/nudge.ts)?
const nudge = nudger(helper);
addEventListener('story:finished', () => nudge.finished());

const listenAct = { label: 'Listen', run: () => (send('story_tour', { how: 'listen' }), storyView?.listenNow()) };
const quietAct = { label: 'Turn narration off', run: () => (send('story_tour', { how: 'quiet' }), storyView?.quiet()) };
const tourAct = (label: string, aloud: boolean) => ({ label, run: () => (send('story_tour', { how: aloud ? 'audio' : 'words' }), startTour(current, current, aloud)) });
/** A narrated story the reader isn't listening to. Switched off is an answer:
 *  they aren't asked. Paused by hand, only by the reminder. */
const unheard = (reminder: boolean) => {
  const how = storyView?.hearing();
  return !!document.querySelector('.beat[data-audio]') && (how === 'unheard' || (reminder && how === 'paused'));
};
/** Part 2's first card, or -1 in a story with one part. */
const partTwo = cfg.steps.flatMap((x, j) => (x.kind === 'act' && j >= 1 ? [j] : []))[1] ?? -1;
let offerTimer = 0;
function askSoon(i: number) {
  clearTimeout(offerTimer);
  // Past the end, there's nothing left to listen to or be shown.
  if (i >= cfg.steps.length) return helper.away();
  if (!storyView || previewing || rendering) return;
  offerTimer = window.setTimeout(() => current === i && ask(i), 2500);
}
/** Something else has the reader: no card over it. The words before Part 1
 *  too, being heard: after them (story:intro-over). */
const busy = () => !!detour || helpOpen() || guideOpen() || !overlay.hidden || animalOpen() || directing || document.hidden ||
  ['read-intro', 'presenting', 'panel-open'].some((c) => document.body.classList.contains(c));
/** The card showing is the one to turn the narration off: the next card's
 *  starting to play doesn't answer it. */
let aboutOff = false;
/** The narration has been offered since the page was opened. */
let offeredSound = false;
/** Next pressed with the narration never started (scrolled in past the
 *  welcome): asked there and then, once a page. The story still goes on. */
function askAtNext() {
  if (offeredSound || !storyView || previewing || rendering || !document.body.classList.contains('in-story') || busy() || !unheard(false)) return;
  const acts = [listenAct, ...(helpFits() && !toured() ? [tourAct('Show me around', true)] : [])];
  offeredSound = helper.offer({ title: 'Enable narration?', words: 'A voice can read the story to you as you go.', acts }, false, true);
}
// A phone's Next turns the captions first, which isn't a step: asked at the press.
document.querySelector('.read-next')?.addEventListener('click', () => askAtNext());
function ask(i: number) {
  if (busy()) return;
  const reminder = partTwo > 0 && i >= partTwo && !helper.may();
  const listen = unheard(reminder), tour = helpFits() && !toured();
  // Already reading itself aloud: how to stop it, in place of the offer to listen.
  if (!reminder && storyView?.hearing() === 'on' && document.querySelector('.beat[data-audio]')) {
    aboutOff = helper.offer({ title: 'Prefer to read?', words: 'The story is reading itself aloud. You can turn that off and go at your own pace.', acts: [quietAct, ...(tour ? [tourAct('Show me around', true)] : [])] });
    return;
  }
  aboutOff = false;
  if (reminder ? !listen : !listen && !tour) return;
  const acts = [...(listen ? [listenAct] : []), ...(tour ? [tourAct('Show me around', true)] : [])];
  const words: Ask = reminder
    ? { title: 'Prefer to listen?', words: 'A voice can read the rest of the story to you.', acts }
    : listen && tour
      ? { title: 'New here?', words: 'Listen to the story as you go, or take a quick tour of the screen.', acts }
      : listen
        ? { title: 'Would you like to listen?', words: 'A voice can read this story to you as you go.', acts }
        : { title: 'New here?', words: 'Take a quick tour of the screen. The story waits for you.', acts };
  if (helper.offer(words, reminder) && listen) offeredSound = true;
}
addEventListener('story:intro-over', () => askSoon(current));
// Back on the welcome: the offer isn't about that page.
addEventListener('story:seen', () => { if (!document.body.classList.contains('in-story')) helper.away(); });
// They've pressed play for themselves: nothing left to ask.
addEventListener('story:listening', () => { if (!aboutOff) helper.away(); });
/** From the Quick Start Guide buttons, and ?. */
function openHelp() {
  aboutOff = false;
  if (!helpFits() || helpOpen() || guideOpen() || previewing) return;
  helper.open({
    title: 'Quick Start Guide',
    words: 'A short tour of this screen, read aloud or at your own pace. Press <kbd>H</kbd> to label every button.',
    acts: [tourAct('Audio tour', true), tourAct('At my own pace', false)],
  });
}

/** Once the tour's done (or skipped): back to the reader's own card, not
 *  left on the one the tour stood on. */
function backToPlace() {
  document.querySelector('.tour-sample')?.remove();
  if (stayPut) return void (stayPut = false);
  if (tourBack < 0) toWelcome();
  else goStep(tourBack);
}
/** The tour put away for Present mode: the card under the slides stays. */
let stayPut = false;
document.querySelectorAll<HTMLElement>('.howto').forEach((b) => b.addEventListener('click', openHelp));

// ---- How we Present the Story ------------------------------------------------------
// How the story is built (its Parts, Chapters and Sections, closer looks and
// arcs): never by itself, only from Story Overview on the tour's last stop.
const guideEl = document.getElementById('guide');
const guideOpen = () => !!guideEl && !guideEl.hidden;
let guideFrom: HTMLElement | null = null;
function openGuide() {
  if (!guideEl || guideOpen() || helpOpen()) return;
  guideFrom = document.activeElement as HTMLElement | null;
  guideEl.hidden = false;
  document.documentElement.classList.add('guide-open');
  guideEl.querySelector<HTMLElement>('.guide-go')!.focus();
}
function closeGuide() {
  if (!guideEl || !guideOpen()) return;
  guideEl.hidden = true;
  document.documentElement.classList.remove('guide-open');
  guideFrom?.focus?.({ preventScroll: true });
}
guideEl?.addEventListener('click', (e) => {
  // The button, the ×, or outside the card.
  const t = e.target as Element;
  if (t === guideEl || t.closest('.guide-go, .guide-x')) closeGuide();
});
// Story Overview, on the tour's last stop: the tour put away, the overview
// in its place.
addEventListener('click', (e) => {
  if (!(e.target as Element).closest?.('.help-tour [data-overview]')) return;
    document.querySelector<HTMLElement>('.help-tour .help-skip')?.click();
  setTimeout(openGuide, 250);
});

// ---- The story file (d) ------------------------------------------------------------
// For working on the story: <portal>/home/home.md as written, beside the page, with
// the step you're on lit up and kept in view, and what the page made of it
// (its kind, concept, map and view) at the top.
// ---- L: every layer, by its id ----------------------------------------------------
// For writing a story: each layer the Map has, under its documentation
// chapter, with its id, name, years and the cards already showing it. A
// click copies its map: line; the box filters by id, name or chapter.
const layerList = document.getElementById('layer-list')!;
const llBody = layerList.querySelector<HTMLElement>('.ll-body')!;
const llFilter = layerList.querySelector<HTMLInputElement>('.ll-filter')!;
function drawLayerList() {
  const q = llFilter.value.trim().toLowerCase();
  const rows = cfg.catalogue.filter((l) => !q || `${l.id} ${l.name} ${l.chapter} ${l.section}`.toLowerCase().includes(q));
  const chapters = [...new Set(rows.map((l) => l.chapter))];
  llBody.innerHTML = rows.length
    ? chapters.map((ch) => `<h4>${esc(ch)}</h4>` + rows.filter((l) => l.chapter === ch).map((l) => {
        const notes = [l.section, l.years.length ? `years ${l.years.join(', ')}` : '', l.cards.length ? `in the story: ${l.cards.join(', ')}` : 'not in the story yet'].filter(Boolean);
        return `<button type="button" class="ll-row" data-id="${esc(l.id)}"><code>${esc(l.id)}</code>${esc(l.name)}<small>${esc(notes.join(' · '))}</small></button>`;
      }).join('')).join('')
    : '<p class="ll-none" style="padding: 0 16px; color: var(--ink-dim)">No layer matches.</p>';
}
function openLayerList(on: boolean) {
  layerList.hidden = !on;
  if (!on) return;
  if (!llBody.childElementCount) drawLayerList();
  llFilter.focus();
}
llFilter.addEventListener('input', drawLayerList);
llFilter.addEventListener('keydown', (e) => e.key === 'Escape' && openLayerList(false));
layerList.querySelector('.x')!.addEventListener('click', () => openLayerList(false));
llBody.addEventListener('click', (e) => {
  const row = (e.target as Element).closest<HTMLElement>('.ll-row');
  if (!row) return;
  const line = `map: ${row.dataset.id}`;
  const done = () => (row.classList.add('copied'), setTimeout(() => row.classList.remove('copied'), 1400));
  navigator.clipboard?.writeText(line).then(done, () => prompt('Copy this into story.md:', line)) ?? prompt('Copy this into story.md:', line);
});

const debugEl = document.getElementById('debug')!;
const debugPre = debugEl.querySelector('pre')!;
function openDebug(on: boolean) {
  debugEl.hidden = !on;
  if (on && !debugPre.childElementCount) {
    let comment = false;
    debugPre.innerHTML = cfg.story.text.split('\n').map((line, n) => {
      const opens = line.includes('<!--'), closes = line.includes('-->');
      const cls = comment || opens ? 'c' : /^#{1,4}\s/.test(line) ? 'h' : /^(map|at|pitch|bearing|doc):/.test(line) ? 'set' : '';
      if (opens && !closes) comment = true;
      if (closes) comment = false;
      return `<span data-n="${n + 1}" class="${cls}">${esc(line) || ' '}</span>`;
    }).join('');
    debugEl.querySelector('header b')!.textContent = cfg.story.file;
  }
  markDebug();
}
function markDebug() {
  if (!debugEl || debugEl.hidden) return;
  debugPre.querySelectorAll('.on').forEach((l) => l.classList.remove('on'));
  const s = cfg.steps[current], from = cfg.story.lines[current];
  const where = debugEl.querySelector<HTMLElement>('.where')!;
  if (!s || !from) {
    where.textContent = current >= cfg.steps.length ? 'past the end' : 'before the story';
    return;
  }
  const to = cfg.story.lines[current + 1] ?? Infinity;
  const lines = [...debugPre.children].slice(from - 1, Math.min(to - 1, debugPre.childElementCount));
  lines.forEach((l) => l.classList.add('on'));
  where.textContent = `${s.kind} · ${s.node} · map: ${mapStack(s.map).map((x) => [x.id, x.opacity, x.look].filter((v) => v !== undefined).join(' ')).join(' + ') || 'none'} · pitch ${s.pitch}${s.at ? ` · at ${s.at.join(', ')}` : ''}`;
  lines[0]?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
}
debugEl.querySelector('.x')!.addEventListener('click', () => openDebug(false));

// ---- Director mode (x) -------------------------------------------------------------
// For setting up the story's views: the story holds still on the card you're
// on and the map is yours -- drag to pan, scroll to zoom, right-drag (or
// ctrl-drag) to tilt and turn, or the buttons. The bar by the zoom buttons
// shows the view as story.md wants it, under that card's heading, to copy
// and paste in. The framing matches the story's, the card's room left
// aside, so a view pasted in comes back the same.
const director = document.createElement('div');
director.className = 'maplibregl-ctrl director';
director.hidden = true;
director.innerHTML = `
  <div class="dir-head"><b>Director</b><span class="dir-where"></span></div>
  <pre class="dir-view"></pre>
  <div class="dir-tools">
    ${previewing ? '<button type="button" class="dir-copy" data-dir="use" title="Put this view on the card in the story being written">Use in story</button>' : ''}
    <button type="button" class="dir-copy" data-dir="copy">Copy</button>
    <span class="dir-sep"></span>
    <button type="button" data-dir="tilt-" title="Tilt less">Tilt −</button>
    <button type="button" data-dir="tilt+" title="Tilt more">Tilt +</button>
    <button type="button" data-dir="turn-" title="Turn left">⟲ Turn</button>
    <button type="button" data-dir="turn+" title="Turn right">Turn ⟳</button>
    <button type="button" data-dir="north" title="North up">N</button>
    <span class="dir-sep"></span>
    <button type="button" data-dir="unpin" title="Take the pin away">Clear pin</button>
    <span class="dir-sep"></span>
    <button type="button" data-dir="reset" title="Back to the view story.md has now">Reset</button>
    <button type="button" data-dir="exit" title="Leave director mode (x)">Exit</button>
  </div>`;
map.addControl({ onAdd: () => director, onRemove: () => director.remove() }, 'bottom-right');
const dirView = director.querySelector<HTMLElement>('.dir-view')!;
const round = (n: number, d: number) => Number(n.toFixed(d));
/** The view now, as story.md writes it. */
// The crosshair marks the middle of the view, where at: points (and where a
// closer look's ring goes, unless it has a pin). A click on the map pins a
// spot exactly -- a summit, a confluence -- for a closer look's ring: pin:,
// copied with the rest, the camera free to frame it however reads best.
const cross = document.createElement('div');
cross.className = 'dir-cross';
cross.hidden = true;
const pinMark = document.createElement('div');
pinMark.className = 'dir-pin';
pinMark.hidden = true;
map.getContainer().append(cross, pinMark);
let dirPin: [number, number] | null = null;
const viewText = () => {
  const c = map.getCenter();
  const lines = [`at: ${round(c.lng, 4)}, ${round(c.lat, 4)}, ${round(map.getZoom(), 2)}`, `pitch: ${Math.round(map.getPitch())}`, `bearing: ${Math.round(((map.getBearing() + 540) % 360) - 180)}`];
  if (dirPin) lines.push(`pin: ${round(dirPin[0], 5)}, ${round(dirPin[1], 5)}`);
  return lines.join('\n');
};
/** In the director, its controls are in its own panel: what they show, told to it. */
const tellDirecting = () =>
  previewing &&
  tellDirector({ type: 'directing', on: directing, where: director.querySelector('.dir-where')!.textContent ?? '', view: viewText() });
/** What's being directed: the closer look open, else the card; its heading
 *  and line in the story file. Kept up as the reader moves about. */
function markWhere() {
  const at = shownStep(), s = cfg.steps[at], line = cfg.story.lines[at];
  const head = line ? cfg.story.text.split('\n')[line - 1] : '';
  director.querySelector('.dir-where')!.textContent = s ? `under ${head.replace(/\s*\{#[^}]*\}\s*$/, '')} · story.md line ${line}` : 'before the story: scroll to a card first';
}
function markDirector() {
  markWhere();
  dirView.textContent = viewText();
  tellDirecting();
  const c = map.project(map.getCenter());
  cross.style.transform = `translate(${c.x}px, ${c.y}px)`;
  pinMark.hidden = !dirPin;
  if (dirPin) {
    const p = map.project(dirPin);
    pinMark.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
}
let dirFrame = 0;
map.on('move', () => {
  if (!directing || dirFrame) return;
  dirFrame = requestAnimationFrame(() => ((dirFrame = 0), markDirector()));
});
// What's here: any other click on the map.
map.on('click', (e) => {
  // Not in Read, which has no What's here box.
  if (directing || pinning || areas.drawing() || storyView?.reading()) return;
  probe([e.lngLat.lng, e.lngLat.lat]);
  askProbe();
});
map.on('click', (e) => {
  if (!directing && !pinning) return;
  dirPin = [e.lngLat.lng, e.lngLat.lat];
  pinMoved(true);
});
// Placing a closer look's pin from the director's panel (its pin button),
// director mode or not: a click on the map puts it there, and it can be
// dragged; each place told to the panel, which writes its pin: line.
let pinning = false;
/** The pin where it is on screen. */
function placePin() {
  pinMark.hidden = !dirPin || !(directing || pinning);
  if (dirPin) {
    const p = map.project(dirPin);
    pinMark.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
}
/** The pin moved: shown, and told to the panel (`done` once let go). */
function pinMoved(done: boolean) {
  if (directing) markDirector();
  else placePin();
  if (pinning && dirPin) tellDirector({ type: 'pin', at: [round(dirPin[0], 5), round(dirPin[1], 5)], done });
}
function pinMode(on: boolean, at: [number, number] | null) {
  pinning = on;
  document.body.classList.toggle('pinning', on);
  if (on) dirPin = at;
  else if (!directing) dirPin = null;
  map.getCanvas().style.cursor = on ? 'crosshair' : '';
  placePin();
}
map.on('move', () => pinning && !directing && placePin());
// The pin dragged to where it should be, the map holding still under it.
// Its own presses kept from the map, which would pan or drop it afresh.
for (const t of ['mousedown', 'touchstart', 'click', 'dblclick'] as const) pinMark.addEventListener(t, (e) => e.stopPropagation());
pinMark.addEventListener('pointerdown', (e) => {
  if (!directing && !pinning) return;
  e.preventDefault();
  e.stopPropagation();
  pinMark.setPointerCapture(e.pointerId);
  pinMark.classList.add('dragging');
  map.dragPan.disable();
});
pinMark.addEventListener('pointermove', (e) => {
  if (!pinMark.hasPointerCapture(e.pointerId)) return;
  const r = map.getContainer().getBoundingClientRect();
  const ll = map.unproject([e.clientX - r.left, e.clientY - r.top]);
  dirPin = [ll.lng, ll.lat];
  pinMoved(false);
});
const dropPin = (e: PointerEvent) => {
  if (!pinMark.hasPointerCapture(e.pointerId)) return;
  pinMark.releasePointerCapture(e.pointerId);
  pinMark.classList.remove('dragging');
  if (directing || fine) map.dragPan.enable();
  touchMap();
  pinMoved(true);
};
pinMark.addEventListener('pointerup', dropPin);
pinMark.addEventListener('pointercancel', dropPin);
const HANDLERS = ['scrollZoom', 'dragRotate', 'dragPan', 'keyboard', 'touchZoomRotate', 'touchPitch', 'boxZoom'] as const;
function direct(on: boolean) {
  if (!ready) return void (directSoon = on);
  if (on === directing) return;
  directing = on;
  exploring = false;
  document.body.classList.toggle('directing', on);
  document.documentElement.style.overflow = on ? 'hidden' : '';
  director.hidden = !on;
  if (!on) tellDirecting();
  if (on) {
    // A closer look open: that's what's being directed, its #### heading
    // the place to paste, its pin (if any) shown to start from.
    const [lookNode, lookK] = lookPicked ? [lookPicked.split('#')[0], Number(lookPicked.split('#')[1])] : [null, -1];
    dirPin = lookNode ? (cfg.looks[lookNode]?.[lookK]?.pin ?? null) : null;
    endDetour();
    stopSpin();
    map.stop();
    helper.stop();
    for (const h of HANDLERS) map[h].enable();
    cross.hidden = false;
    markDirector();
  } else {
    cross.hidden = pinMark.hidden = true;
    dirPin = null;
    for (const h of HANDLERS) map[h].disable();
    if (fine) (map.dragPan.enable(), map.doubleClickZoom.enable());
    touchMap();
    if (inDirector) map.scrollZoom.enable();
    if (current >= 0 && cfg.steps[current]) fly(current);
  }
}
director.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('[data-dir]');
  if (!b) return;
  const what = b.dataset.dir!;
  const ease = (o: maplibregl.EaseToOptions) => map.easeTo({ ...o, duration: 400 });
  if (what === 'use') {
    tellDirector({ type: 'view', line: cfg.story.lines[shownStep()] ?? 0, text: viewText() });
    b.textContent = 'In the story ✓';
    setTimeout(() => (b.textContent = 'Use in story'), 1400);
  }
  if (what === 'copy') {
    const text = viewText();
    const done = () => ((b.textContent = 'Copied ✓'), setTimeout(() => (b.textContent = 'Copy'), 1400));
    navigator.clipboard?.writeText(text).then(done, () => (prompt('Copy this into story.md:', text), undefined)) ?? prompt('Copy this into story.md:', text);
  }
  if (what === 'tilt-') ease({ pitch: Math.max(0, map.getPitch() - 5) });
  if (what === 'tilt+') ease({ pitch: Math.min(75, map.getPitch() + 5) });
  if (what === 'turn-') ease({ bearing: map.getBearing() - 10 });
  if (what === 'turn+') ease({ bearing: map.getBearing() + 10 });
  if (what === 'north') ease({ bearing: 0 });
  if (what === 'unpin') ((dirPin = null), markDirector());
  if (what === 'reset' && current >= 0 && cfg.steps[current]) {
    // A panorama's card: its photo is its view, back into it.
    const p = cfg.steps[current].pano, spot = p && cfg.panos?.[p.id];
    if (spot) !pano.showing(spot) && fly(current);
    else flyTo(cfg.steps[current], false, () => false);
  }
  if (what === 'exit') direct(false);
});
// ---- In the director ---------------------------------------------------------------
// Where the reader is (the card, or the closer look open on it) and the
// camera, told to the director as they change, so it can follow in the
// story file and bring the preview back to the same place when it redraws.
// Asked, the preview goes to a step; once its map has settled after
// loading, it says it's ready to be shown.
/** The step on screen: a closer look open, else the card. */
function shownStep() {
  if (!lookPicked) return current;
  const [node, k] = lookPicked.split('#');
  return cfg.steps.map((x, j) => ({ x, j })).filter(({ x }) => x.kind === 'stop' && x.node === node)[Number(k)]?.j ?? current;
}
/** To step i at once: its card, or for a closer look its section's or chapter's card with it open. */
function goStep(i: number) {
  const s = cfg.steps[i];
  if (!s) return;
  const card = s.kind === 'stop' ? cfg.steps.findLastIndex((x, j) => j < i && (x.kind === 'section' || x.kind === 'chapter')) : i;
  const el = beatOf(card);
  if (!el) return;
  scrollTo({ top: topOf(el), behavior: 'instant' });
  if (s.kind === 'stop') {
    const k = cfg.steps.slice(card + 1, i + 1).filter((x) => x.kind === 'stop').length - 1;
    setTimeout(() => openLook(card, k), 50);
  } else closePop(false);
}
if (previewing) {
  const where = (e?: unknown) => {
    // Told where a flyover stops, not each step of it.
    if ((e as { flyover?: true } | undefined)?.flyover) return;
    const c = map.getCenter(), at = shownStep();
    const cam = [c.lng.toFixed(5), c.lat.toFixed(5), map.getZoom().toFixed(2), map.getPitch().toFixed(1), map.getBearing().toFixed(1)].join(',');
    tellDirector({ type: 'where', at, line: cfg.story.lines[at] ?? 0, cam });
  };
  map.on('moveend', where);
  addEventListener('scrollend', where);
  map.once('load', () => map.once('idle', () => tellDirector({ type: 'ready' })));
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent) return;
    if (e.data?.type === 'go') goStep(e.data.at);
    if (e.data?.type === 'sound') storyView?.drive(e.data.do, e.data.t);
    if (e.data?.type === 'card-view') ((viewAtLeft = false), (overLeft = true), goView(e.data.k));
    if (e.data?.type === 'capture') void captureCover();
    if (e.data?.type === 'direct') direct(e.data.on);
    if (e.data?.type === 'tidy') document.body.classList.toggle('tidy', !!e.data.on);
    if (e.data?.type === 'read') storyView?.set(!!e.data.on);
    if (e.data?.type === 'presenting') {
      document.body.classList.toggle('presenting', !!e.data.on);
      dispatchEvent(new Event('resize'));
    }
    if (e.data?.type === 'pin') pinMode(e.data.on, e.data.at ?? null);
    if (e.data?.type === 'area-edit') {
      // Held still to draw on: no turning under the clicks.
      if (e.data.how) (stopSpin(), map.stop());
      areas.edit(e.data.how as AreaHow, e.data.area ?? null);
    }
    // Replaced by a fresh one: the maps shut down, their memory let go.
    if (e.data?.type === 'bye') {
      try {
        pano.destroy();
        mm?.remove();
        map.remove();
      } catch {}
    }
    // New words, the same story otherwise: put in place, the map left be.
    if (e.data?.type === 'words') {
      wordsInPlace(cfg, [...COLOUR_SETS, ...PALETTES].map((x) => x.id));
      dispatchEvent(new Event('story:words'));
      if (lookPicked && (!lookPanel.hidden || !pop.hidden)) showPin(lookPin);
      else cardArea();
      // The card's map or years changed: put on again (not over a panorama or a closer look, which have their own).
      if (e.data.remap && current >= 0 && cfg.steps[current] && !shownKey && !pano.active()) {
        const s = cfg.steps[current];
        startYears(current);
        showKey(current);
        putOn(cardMap(current));
        noMap(s.kind !== 'act' && !s.map && !s.pano, s.coming);
        drawChart(current);
      }
      // A card's view changed in the director: the camera to it now.
      if (e.data.fly && current >= 0 && cfg.steps[current]) {
        resetViews();
        const [node, k] = lookPicked?.split('#') ?? [];
        const l = lookPicked ? cfg.looks[node]?.[Number(k)] : null;
        if (l) {
          const key = shownKey;
          flyTo(l, false, () => shownKey === key);
        } else fly(current);
      }
    }
    // A control pressed in the director's panel: as if pressed here.
    if (e.data?.type === 'dir') director.querySelector<HTMLElement>(`[data-dir="${e.data.what}"]`)?.click();
  });
  goStep(Math.min(cfg.steps.length - 1, resume?.at ?? 0));
}

addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if ((e.target as Element).closest('input, textarea, select, [contenteditable]')) return;
  if (guideOpen()) return e.key === 'Escape' && closeGuide();
  if (helpOpen()) return;
  if (e.key === '?') return openHelp();
  // In the director, Escape stops framing a view, the card's own put back.
  if (e.key === 'Escape' && previewing && directing) return direct(false);
  // In the director, its panel has the story (d), the layers (l) and the
  // palettes (p); x opens it as it starts directing.
  if (previewing && /^[bdlpx]$/i.test(e.key)) tellDirector({ type: 'key', key: e.key.toLowerCase() });
  if (previewing && /^[bdlp]$/i.test(e.key)) return;
  if (e.key === 'd' || e.key === 'D') openDebug(!!debugEl.hidden);
  // Kept from the filter box it focuses, or it would type an l there.
  if (e.key === 'l' || e.key === 'L') (e.preventDefault(), openLayerList(!!layerList.hidden));
  if (e.key === 'Escape' && !layerList.hidden) openLayerList(false);
  if (e.key === 'm' || e.key === 'M') openBaseList(!!baseList.hidden);
  if (e.key === 'Escape' && !baseList.hidden) openBaseList(false);
  if (e.key === 'x' || e.key === 'X') direct(!directing);
  if (e.key === '/') (e.preventDefault(), (keyList.hidden = !keyList.hidden));
  if (e.key === 'Escape' && !keyList.hidden) keyList.hidden = true;
});
// The narration's second, for writing a card's legend: lines: ticked in the U
// menu, kept for the tab.
const SECONDS = 'ecoscapes:narration-seconds';
let seconds: HTMLElement | null = null;
function showSeconds(on: boolean) {
  try { on ? sessionStorage.setItem(SECONDS, '1') : sessionStorage.removeItem(SECONDS); } catch { /* private mode */ }
  if (!on) return void (seconds?.remove(), (seconds = null));
  seconds ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'narration-seconds', textContent: '0 s' }));
}
addEventListener('story:clock', (e) => {
  const t = (e as CustomEvent<number | null>).detail;
  // Whole seconds, as legend: counts them: 3-8 is from 3 until the 8 shows.
  if (seconds) seconds.textContent = t === null ? 'ended' : `${Math.floor(t)} s`;
});
addEventListener('story:at', () => { if (seconds) seconds.textContent = '0 s'; });
try { if (sessionStorage.getItem(SECONDS)) showSeconds(true); } catch { /* private mode */ }
// U: a menu of what shows on the screen, part by part (shared/lib/ui-menu.ts).
// The map itself always stays.
uiMenu({
  root: document.body,
  rootSel: 'body',
  storeKey: `ecoscapes:ui-hidden:${location.pathname}`,
  changed: () => redrawSeen(),
  parts: [
    { key: 'top', label: standalone ? 'Logo and story name' : 'Site menu', sel: '.story-top, .wp-nav, .site-pill' },
    { key: 'cards', label: 'Story cards', sel: '.steps, div.detour, .story-back, .read-bar, .view-toggle' },
    { key: 'looks', label: 'Closer looks (words, line and dot)', sel: '.look-panel, .leader, .look-dot, .arc-pop' },
    { key: 'line', label: 'Story line', sel: '.progress, .rail-lab' },
    { key: 'overview', label: 'Overview map and its buttons', sel: '.minimap', gone: true },
    { key: 'key', label: 'Map key', sel: '.map-key' },
    { key: 'mapbtns', label: 'Map buttons', sel: '.map .maplibregl-control-container' },
    { key: 'years', label: 'Years', sel: '.years' },
    { key: 'pano', label: 'Photo and map slider', sel: '.pano-mix' },
    { key: 'seconds', label: 'Narration seconds', get: () => !!seconds, set: showSeconds, debug: true },
  ],
});
// ---- rail lab: the story bar (shared/story/rail-lab.ts) ------------------------------
// The default; key 1 for the old line down the left, 0 back. It draws from what's handed to
// it here, and hears of a new card or arc stop by the 'story:at' event.
const stations = cfg.steps.flatMap((s, i) => {
    if (s.kind === 'stop') return [];
    const el = beatOf(i), parts = cfg.steps.filter((x) => x.kind === 'act' && x.node !== 'ROOT');
    const pts = el?.querySelector('.explore-arc') ? arcPts(s.node) : [];
    const named = (kind: Pt['kind']) => pts.filter((p) => p.kind === kind).map((p) => storyName(p.id));
    return [{ i, kind: s.kind, id: s.id, name: i === 0 && welcome?.hasAttribute('data-replaces') ? 'Welcome' : cfg.names[i], colour: el?.style.getPropertyValue('--c').trim() || '#fff', no: parts.indexOf(s) + 1, arc: pts.length >= 3 ? { press: named('press'), help: named('help') } : null }];
});
// The Director renamed or recoloured cards in place: the bar told (it draws again at story:at).
addEventListener('story:words', () => {
  for (const x of stations) {
    if (x.name !== 'Welcome') x.name = cfg.names[x.i];
    x.id = cfg.steps[x.i].id;
    x.colour = beatOf(x.i)?.style.getPropertyValue('--c').trim() || x.colour;
  }
  timed.forEach((j, k) => (plan[k].name = cfg.names[j]));
  beats.forEach((j, k) => (line[k].name = cfg.names[j]));
  dispatchEvent(new Event('story:at'));
});
railLab({
  stations,
  current: () => current,
  arc: () => detour && { from: detour.from, k: detour.k, name: storyName(detour.root, true), pts: detour.pts.map((p) => ({ kind: p.kind, name: p.kind === 'back' ? storyName(detour!.root, true) : storyName(p.id) })) },
  go: (i) => {
    endDetour();
    closePop(false);
    glideTo(beatOf(i));
  },
  arcAt: (k) => detour && detourAt(k),
  endArc: endDetour,
  credits: () => map.getContainer().querySelector('.maplibregl-ctrl-attrib-inner')?.innerHTML ?? '',
  refs: (i) => [...(beatOf(i)?.querySelectorAll('.read-refs li') ?? [])].map((li) => li.innerHTML),
  help: () => openHelp(),
});
// ---- Present mode (P) ---------------------------------------------------------------
// The story laid out for a projector (story.css, body.presenting), and the
// presenter's notes in a window of their own that this page keeps in step
// (shared/story/present.ts): what's showing, its words as notes, what's next.
/** The cards in order, by step: not closer looks, which are rows in a card. */
const beats = cfg.steps.flatMap((s, i) => (s.kind === 'stop' ? [] : [i]));
const beatName = (j: number | undefined) => (j === undefined ? 'The end of the story' : cfg.steps[j].kind === 'act' ? `${cfg.names[j]} (part title)` : cfg.names[j]);
/** What on takes the story to from card i, with its closer look k open at
 *  card j (-1 for none), as walk() goes: the closer look's next pinned card,
 *  then the card's next closer look, then the next card. */
function nextFrom(i: number, k: number, j: number): string {
  const looks = cfg.looks[cfg.steps[i]?.node ?? ''] ?? [];
  if (k >= 0 && j < (looks[k]?.pins?.length ?? 0) - 1) return looks[k].pins![j + 1].name;
  const after = walkedLooks(i).find((x) => x > k);
  if (after !== undefined) return `Closer look: ${looks[after].name}`;
  return beatName(beats.find((x) => x > i));
}
const presentName = document.querySelector('.story-name')?.textContent?.trim() || 'The EcoScapes story';
/** The cards the talk's time is shared between: the chapters and sections. */
const timed = beats.filter((j) => cfg.steps[j].kind === 'chapter' || cfg.steps[j].kind === 'section');
const plan = timed.map((j) => ({ id: cfg.steps[j].id, name: cfg.names[j], kind: cfg.steps[j].kind as 'chapter' | 'section' }));
/** Every card, for the notes' timeline: its place and its part's colour. */
const line = beats.map((j) => ({
  id: cfg.steps[j].id,
  name: cfg.names[j],
  place: cfg.places[j] ?? '',
  kind: cfg.steps[j].kind as 'act' | 'chapter' | 'section',
  colour: beatOf(j)?.style.getPropertyValue('--c').trim() || '#efe7cf',
}));
function presentShot(): Shot {
  const at = detour ? detour.from : current;
  return { ...shotNow(), key: keyBody, picked: keyPick, plan, card: timed.includes(at) ? cfg.steps[at].id : null, line, lineAt: cfg.steps[at] ? cfg.steps[cardOf(at)].id : null };
}
/** Key entries picked out on the map, or put back (ks empty), for the layer `id`. */
function pickKey(id: string, ks: number[]) {
  keyPick = ks.length ? { id, ks: [...ks].sort((a, b) => a - b) } : null;
  const l = cfg.layers[id];
  for (const g of currentLayer ?? [])
    if (g.id === id && !l?.outline && !l?.stream) blendTo(g, layerUrl(l, g.look, g.year, keyPick?.ks));
  markKey();
}
// The keys' entries are buttons: each one picked out on the map, or put back.
/** Every key showing, marked with what's picked, and a line under it saying so. */
function markKey() {
  for (const layer of document.querySelectorAll<HTMLElement>('.key-layer:has(li.pickable)')) {
    const items = [...layer.querySelectorAll<HTMLElement>('li.pickable')];
    const picking = !!keyPick && items[0].dataset.layer === keyPick.id;
    for (const li of items) li.setAttribute('aria-pressed', String(picking && keyPick!.ks.includes(Number(li.dataset.k))));
    layer.classList.toggle('picking', picking);
    let hint = layer.querySelector<HTMLElement>(':scope > .key-hint');
    if (!hint) layer.append((hint = Object.assign(document.createElement('p'), { className: 'key-hint' })));
    const want = picking ? '<button type="button" class="key-all">Show all</button>' : `${fine ? 'Click' : 'Tap'} a colour to see it on the map`;
    if (hint.innerHTML !== want) hint.innerHTML = want;
  }
}
function pickFromKey(t: Element) {
  if (t.closest('.key-all')) return keyPick && pickKey(keyPick.id, []);
  const li = t.closest<HTMLElement>('.key-layer li.pickable');
  if (!li) return;
  const id = li.dataset.layer!, k = Number(li.dataset.k);
  // Its layer hidden just now (timed): shown, with that entry.
  if (layerHold.get(id) === 0) return layerHold.delete(id), retime(), pickKey(id, [k]);
  const was = keyPick?.id === id ? keyPick.ks : [];
  pickKey(id, was.includes(k) ? was.filter((x) => x !== k) : [...was, k]);
}
// Caught on the way down: redrawn, the button pressed is gone before the
// click reaches the document, and would read as a tap off its panel.
document.addEventListener('click', (e) => pickFromKey(e.target as Element), true);
document.addEventListener('keydown', (e) => {
  if ((e.key !== 'Enter' && e.key !== ' ') || !(e.target as Element).matches?.('.key-layer li.pickable')) return;
  e.preventDefault();
  e.stopPropagation();
  pickFromKey(e.target as Element);
}, true);
addEventListener('story:keyshown', markKey);
// A card's legend: and layers-at: lines, followed as it's narrated. legend:
// picks entries of its map's key out (`only`: their layer hidden the rest of
// the time); layers-at: shows a layer only in its times, at the opacity given.
// Only when what's due changes, so a reader's own pick holds until then; the
// recording over, the map is back, but for a layer shown only for its entries.
type KeyTime = { name: string; from: number; to: number; only?: true };
type LayerTime = { id: string; from: number; to: number; opacity?: number };
type Pick = { id: string; ks: number[] } | null;
/** What the place's own lines time (a closer look's, open, else the card's), and the map they're about. */
function timedHere() {
  const [node, k] = lookPicked.split('#'), look = lookPicked ? cfg.looks[node]?.[Number(k)] : undefined;
  const data = lookPicked ? undefined : beatOf(cardOf(current))?.dataset;
  const legend: KeyTime[] = look?.legend ?? JSON.parse(data?.legend ?? '[]'), layers: LayerTime[] = look?.layersAt ?? JSON.parse(data?.layersAt ?? '[]');
  const stack = mapStack((look ? mapOf(look, lookPin) : cardMap(current)) ?? null);
  const keyed = [...stack].reverse().flatMap((x): TagLayer[] => {
    const l = cfg.layers[x.id];
    return l && !l.outline && !l.stream && !l.imagery && l.legend.length ? [{ id: x.id, name: l.name, legend: keyOf(l, x.look) }] : [];
  });
  const entries = legend.flatMap((x) => {
    const found = findEntry(x.name, keyed);
    return found ? [{ ...x, id: found.layer.id, k: found.k }] : [];
  });
  return { entries, layers, clocked: !!(look ? look.audio : data?.audio || data?.hold), own: (id: string) => stack.find((l) => l.id === id)?.opacity ?? cfg.layers[id]?.opacity ?? 0.85 };
}
/** The strength each timed layer has at second t (null: the recording over), and the entries picked out. */
function timesAt(t: number | null, { entries, layers, own }: ReturnType<typeof timedHere>): { hold: Map<string, number>; pick: Pick } {
  const on = (x: { from: number; to: number }) => t !== null && t >= x.from && t < x.to;
  const hold = new Map<string, number>();
  if (t !== null)
    for (const x of layers) {
      if (on(x)) hold.set(x.id, x.opacity ?? own(x.id));
      else if (!hold.has(x.id)) hold.set(x.id, 0);
    }
  for (const id of new Set(entries.filter((x) => x.only).map((x) => x.id)))
    if (!hold.get(id)) hold.set(id, entries.some((x) => x.id === id && on(x)) ? own(id) : 0);
  // One map's entries at a time: the first due says which.
  const picking = (xs: typeof entries): Pick => (xs.length ? { id: xs[0].id, ks: [...new Set(xs.filter((x) => x.id === xs[0].id).map((x) => x.k))].sort((a, b) => a - b) } : null);
  const due = entries.filter(on);
  if (due.length) return { hold, pick: picking(due) };
  // Nothing due. A hidden layer keeps its pick while it fades out, and has its
  // next one before it fades in, so it's never seen whole on the way.
  const s = t ?? Infinity, hidden = entries.filter((x) => hold.get(x.id) === 0);
  const from = Math.min(...hidden.filter((x) => x.from > s).map((x) => x.from));
  if (keyPick && hold.get(keyPick.id) === 0) {
    const over = Math.max(-Infinity, ...hidden.filter((x) => x.id === keyPick!.id && x.to <= s).map((x) => x.to));
    if (from === Infinity || s < over + 1.5) return { hold, pick: keyPick };
  }
  return { hold, pick: picking(hidden.filter((x) => x.from === from)) };
}
let scripted = '';
const scriptOf = (at: string, p: Pick) => `${at}|${p?.id ?? ''}|${p?.ks.join() ?? ''}`;
/** A place's timed lines as it opens, before its map is put on: from their
 *  first second where it's about to be read out; else the map whole, but for a
 *  layer shown only for its entries, which has just those. */
function openTimes() {
  const here = timedHere(), at = placeNow();
  const reading = here.clocked && (asks.has('render') || storyView?.hearing() === 'on');
  const only = here.entries.filter((x) => x.only), ks = only.filter((x) => x.id === only[0].id).map((x) => x.k);
  const { hold, pick } = reading ? timesAt(0, here) : { hold: new Map<string, number>(), pick: only.length ? { id: only[0].id, ks } : null };
  layerHold = hold;
  scripted = pick ? scriptOf(at, pick) : '';
  if (pick) (pickedAt = at), pickKey(pick.id, pick.ks);
  else if (keyPick) pickKey(keyPick.id, []);
}
addEventListener('story:clock', (e) => {
  const here = timedHere(), at = placeNow();
  const { hold, pick } = timesAt((e as CustomEvent<number | null>).detail, here);
  const now = scriptOf(at, pick);
  if (here.entries.length && now !== scripted) {
    const had = scripted.startsWith(`${at}|`) && !scripted.endsWith('||');
    scripted = now;
    if (pick) (pickedAt = at), pickKey(pick.id, pick.ks);
    else if (had && keyPick) pickKey(keyPick.id, []);
  }
  if (hold.size === layerHold.size && [...hold].every(([id, v]) => layerHold.get(id) === v)) return;
  layerHold = hold;
  retime();
});
// A card's years-at: line: its map held at a year as its narration reaches
// those seconds, the years going round between them.
addEventListener('story:clock', (e) => {
  const t = (e as CustomEvent<number | null>).detail, at = placeNow();
  const [node, k] = [lookPicked.split('#')[0], Number(lookPicked.split('#')[1])];
  const timed: { year: number; from: number; to: number }[] | undefined = lookPicked
    ? cfg.looks[node]?.[k]?.yearsAt
    : JSON.parse(beatOf(cardOf(current))?.dataset.yearsAt ?? 'null') ?? undefined;
  if (!timed || !yearsLive()) return;
  const due = t === null ? undefined : timed.find((x) => t >= x.from && t < x.to && yearList.includes(x.year));
  const now = `${at}|${due?.year ?? ''}`;
  if (now === yearScript) return;
  const held = yearScript.startsWith(`${at}|`) && !yearScript.endsWith('|');
  yearScript = now;
  if (due) {
    if (!held) yearResume = yearsPlaying;
    yearsPlaying = false;
    toYear(yearList.indexOf(due.year));
  } else if (held && yearResume) {
    yearsPlaying = true;
    markYears();
    holdYear(YEAR_HOLD, () => yearList.length > 1 && toYear((yearList.indexOf(yearNow!) + 1) % yearList.length));
  }
});
// ---- A card's extra views (view-at:) -----------------------------------------------
// Camera positions of one card, flown to as its narration reaches their
// seconds, or stepped through with previous and next on the card (on a phone,
// over the map). A view may put a pin on the map, and a small card pinned to
// it (on a phone, above the narration). The card, its words and its map stay.
/** How long a flight between views takes (ms): short, to keep up with speech. */
const VIEW_FLIGHT = 1800;
function viewsOfCard(i: number): ViewAt[] {
  return JSON.parse(beatOf(cardOf(i))?.dataset.views ?? '[]');
}
/** Card i with a view's camera in place of its own. It turns only if the view says so. */
function withView(s: Config['steps'][number], v: ViewAt) {
  return { ...s, at: v.at, pitch: v.pitch, bearing: v.bearing, orbit: !!v.orbit, orbitDir: v.orbit === -1 ? v.orbit : undefined };
}
/** Card i as it opens: on its own view, or on one timed at its very start. */
function opens(i: number) {
  const views = viewsOfCard(i), v = views[openerOf(views)];
  return v ? withView(cfg.steps[i], v) : cfg.steps[i];
}
/** The card's views in the order they're stepped through, by their places in
 *  the list: its own (-1) first, or the one it opens on in place of that. */
function stepsOf(views: ViewAt[]) {
  const first = openerOf(views);
  return [first, ...views.keys()].filter((k, n) => !n || k !== first);
}
/** The control showing, saying which view this is. */
function markViews() {
  for (const row of document.querySelectorAll<HTMLElement>('.view-row')) {
    const views = viewsOfCard(current), name = views[viewAtNow]?.name, order = stepsOf(views), n = order.indexOf(viewAtNow);
    row.querySelector('.view-say')!.textContent = `${name ? `${name} · ` : 'View '}${Math.max(0, n) + 1} of ${order.length}`;
    row.querySelector<HTMLButtonElement>('[data-step="-1"]')!.disabled = n <= 0;
    row.querySelector<HTMLButtonElement>('[data-step="1"]')!.disabled = n >= order.length - 1;
  }
}
/** The control on the card showing: in it, or on a phone (where it's kept off screen) over the map. */
function drawViews() {
  document.querySelectorAll('.view-row').forEach((el) => el.remove());
  drawViewPin();
  const views = cfg.steps[current] ? viewsOfCard(current) : [];
  if (stepsOf(views).length < 2) return;
  const beat = beatOf(cardOf(current)), phone = matchMedia('(max-width: 900px)').matches;
  const box = phone ? document.body : beat?.querySelector<HTMLElement>(':scope > .stack > .card, :scope > .act-words');
  if (!box) return;
  const row = document.createElement('div');
  row.className = `view-row${phone ? ' floating' : ''}`;
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Views on the map');
  row.style.setProperty('--c', beat?.style.getPropertyValue('--c') || '#fff');
  row.innerHTML = '<button type="button" data-step="-1" aria-label="Previous view">‹</button><span class="view-say" aria-live="polite"></span><button type="button" data-step="1" aria-label="Next view">›</button>';
  box.insertBefore(row, box.querySelector(':scope > :is(.looks, .toc, .actions, .howto, .card-legend)'));
  markViews();
}
let viewPin: maplibregl.Marker | null = null;
/** The pin of the view showing, and its card: pinned beside it, or on a phone above the narration. */
function drawViewPin() {
  viewPin?.remove();
  viewPin = null;
  document.querySelectorAll('.view-card').forEach((el) => el.remove());
  const v = cfg.steps[current] ? viewsOfCard(current)[viewAtNow] : undefined;
  if (!v || (!v.pin && !v.card && !v.photo)) return;
  const colour = beatOf(cardOf(current))?.style.getPropertyValue('--c') || '#fff';
  const card = v.card || v.photo ? document.createElement('div') : null;
  if (card) {
    card.className = v.photo && v.size === 'large' ? 'view-card large' : 'view-card';
    card.style.setProperty('--c', colour);
    card.innerHTML = (v.photo ? '<figure class="media media-photo"><button type="button" class="media-zoom" aria-label="Show larger"><img alt="" /></button></figure>' : '') +
      (v.name ? '<strong></strong>' : '') + (v.card ? `<p>${v.card}</p>` : '') + '<button type="button" class="view-card-x" aria-label="Close">×</button>';
    if (v.photo) card.querySelector('img')!.src = v.photo;
    if (v.name) card.querySelector('strong')!.textContent = v.name;
  }
  const mark = document.createElement('div');
  mark.className = 'view-mark';
  mark.style.setProperty('--c', colour);
  const dot = document.createElement(card ? 'button' : 'span');
  dot.className = 'view-dot';
  dot.setAttribute('aria-label', v.name || 'Pin');
  if (card) (dot as HTMLButtonElement).type = 'button';
  // The pin pressed: its card put away, or back.
  dot.addEventListener('click', (e) => (e.stopPropagation(), card && (card.hidden = !card.hidden)));
  card?.querySelector('.view-card-x')!.addEventListener('click', () => (card.hidden = true));
  if (card && matchMedia('(max-width: 900px)').matches) {
    card.classList.add('floating');
    // Above whatever holds the words along the bottom.
    const tops = [...document.querySelectorAll<HTMLElement>('.read-cap, .read-bar')].map((el) => el.getBoundingClientRect()).filter((r) => r.height && r.top > innerHeight / 2).map((r) => r.top);
    if (tops.length) card.style.bottom = `${Math.round(innerHeight - Math.min(...tops) + 10)}px`;
    document.body.append(card);
  } else if (card) mark.append(card);
  mark.append(dot);
  // With no pin of its own, the card stands at the middle of the view.
  viewPin = new maplibregl.Marker({ element: mark, anchor: 'bottom', offset: [0, 9] }).setLngLat(v.pin ?? [v.at[0], v.at[1]]).addTo(map);
  fitViewCard();
}
/** The pinned card kept clear of the header: under its pin when there's no room for it above. */
function fitViewCard() {
  const mark = viewPin?.getElement(), card = mark?.querySelector<HTMLElement>(':scope > .view-card');
  if (!viewPin || !mark || !card || card.hidden) return;
  const under = mark.classList.contains('under'), nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0;
  const room = map.project(viewPin.getLngLat()).y + map.getContainer().getBoundingClientRect().top - nav;
  // Some slack before it goes back over the pin, so a turning view doesn't flick it to and fro.
  mark.classList.toggle('under', room < card.offsetHeight + (under ? 80 : 30));
}
map.on('move', fitViewCard);
/** The camera to view k of the card showing (-1: the card's own). */
function goView(k: number) {
  const at = current, s = cfg.steps[at], v = viewsOfCard(at)[k];
  if (!s) return;
  viewAtNow = v ? k : -1;
  markViews();
  drawViewPin();
  const to = v ? withView(s, v) : s;
  const orbits = !directing && !!to.orbit;
  flyTo(to, s.kind === 'act', () => current === at && !shownKey && viewAtNow === (v ? k : -1), orbits, VIEW_FLIGHT);
}
/** Another card, or a closer look opened or shut: back to the view the card opens on, the buttons as new. */
function resetViews() {
  stopOver();
  viewAtNow = viewAtDue = cfg.steps[current] ? openerOf(viewsOfCard(current)) : -1;
  (viewAtLeft = false), (overLeft = false);
  markViews();
  drawViewPin();
}
addEventListener('story:look', resetViews);
addEventListener('story:moved', () => (viewAtLeft = true));
addEventListener('story:words', drawViews);
matchMedia('(max-width: 900px)').addEventListener('change', drawViews);
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.view-row button');
  if (!b) return;
  e.stopPropagation();
  viewAtLeft = false;
  overLeft = true;
  if (!directing) explore(false);
  // The Read view told: the story needn't wait for the reader any more.
  dispatchEvent(new Event('story:followed'));
  const order = stepsOf(viewsOfCard(current)), n = Math.max(0, order.indexOf(viewAtNow));
  const k = order[Math.max(0, Math.min(order.length - 1, n + Number(b.dataset.step)))];
  if (!lookPicked) return goView(k);
  // A closer look open: shut first, and the view once that's done.
  closePop(false);
  setTimeout(() => goView(k));
}, true);
addEventListener('story:clock', (e) => {
  const t = (e as CustomEvent<number | null>).detail;
  if (t === null || lookPicked || detour || directing || !cfg.steps[current]) return;
  const views = viewsOfCard(current), due = viewDue(views, t), fresh = due !== viewAtDue;
  viewAtDue = due;
  if (fresh) overLeft = false;
  if (viewAtLeft) return;
  const way = overOf(current, views);
  heardLast = t;
  if (way && !overLeft && t >= way.leaves && (over || t < way.ends)) {
    // On its way through them: only the pin and the count change as each comes.
    if (viewAtNow !== due) {
      viewAtNow = due;
      markViews();
      drawViewPin();
    }
    return flyOver(way);
  }
  // Only as it changes: a view picked by hand holds until the next one's time.
  if (fresh) goView(due);
});
// ---- Flown over, not hopped between (flyover: yes) ------------------------------------
// The camera on one smooth way through the timed views (shared/story/flyover.ts),
// put where the narration's clock says each frame: so it waits when that's
// paused, and is in the right place when it's moved along.
/** Seconds the narration was last heard at: the clock when the story's filmed. */
let heardLast = 0;
/** The way through card i's views, if it's to be flown (not with motion turned down). */
function overOf(i: number, views: ViewAt[]) {
  return reduce || !beatOf(cardOf(i))?.dataset.flyover ? null : flyover(views);
}
const aimNow = (): Aim => {
  const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
  return { x: c.x, y: c.y, zoom: map.getZoom() - backOff(), pitch: map.getPitch(), bearing: map.getBearing() };
};
function flyOver(way: Flyover) {
  // The way may have changed (in the Director) while it's flown.
  if (over) return void (over.way = way);
  if (!ready || pano.active() || arriving) return;
  stopSpin();
  map.stop();
  const pad = padding(cfg.steps[current].kind === 'act' || !!cfg.steps[current].centre);
  // The height the camera looks at: from the ground at one view to the ground at the next (below), not over every ridge between.
  const ground = map.getTerrain() ? map.getCenterElevation() : null;
  over = { card: current, way, t: heardLast, last: performance.now(), pad, ground, off: { from: aimNow(), began: performance.now() }, drawn: '' };
  if (ground !== null) map.setCenterClampedToGround(false);
  requestAnimationFrame(overStep);
}
/** Broken off, or done: the view held to the ground again. */
function stopOver() {
  if (!over) return;
  over = null;
  overLeft = true;
  map.setCenterClampedToGround(true);
}
// The map pressed or scrolled: held off while it is, or each frame would undo
// the reader's drag before it began. Let go unmoved, it's joined again.
let overHeld = 0;
map.getCanvasContainer().addEventListener('pointerdown', () => (overHeld = Infinity), true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => overHeld === Infinity && (overHeld = performance.now() + 100), true);
map.getCanvasContainer().addEventListener('wheel', () => overHeld === Infinity || (overHeld = performance.now() + 300), { capture: true, passive: true });
/** How long it takes to join the way from somewhere else, as after a skip (ms). */
const TO_JOIN = 900;
function overStep() {
  const o = over;
  if (!o) return;
  if (o.card !== current || viewAtLeft || lookPicked || detour || directing) return stopOver();
  const now = performance.now(), dt = Math.min(0.1, (now - o.last) / 1000);
  o.last = now;
  if (now < overHeld) {
    o.off = { from: aimNow(), began: now };
    return void requestAnimationFrame(overStep);
  }
  // Its own even clock, drawn towards the narration's, which steps.
  const c = rendering ? { t: heardLast, rate: 0 } : (storyView?.clock() ?? { t: heardLast, rate: 0 });
  o.t += dt * c.rate;
  const out = c.t - o.t;
  if (rendering) o.t = c.t;
  else if (Math.abs(out) > 0.6) {
    o.t = c.t;
    o.off = { from: aimNow(), began: now };
  } else o.t += out * Math.min(1, dt * 4);
  let shot = o.way.at(o.t);
  const joined = o.off ? (now - o.off.began) / TO_JOIN : 1;
  if (o.off && joined < 1) shot = between(o.off.from, shot, joined);
  else o.off = null;
  const center = placeOf(shot);
  let settled = true;
  if (o.ground !== null) {
    // Asked again each frame, as the ground at a view further on comes in finer: eased to, so that doesn't show.
    const under = o.way.height(o.t, o.way.stops.map((s) => map.queryTerrainElevation(s) ?? o.ground!));
    settled = Math.abs(under - o.ground) < 1;
    o.ground = settled ? under : o.ground + (under - o.ground) * (1 - Math.exp(-dt / 0.45));
  }
  const cam = { center, zoom: shot.zoom + backOff(), pitch: flat ? 0 : shot.pitch, bearing: northLocked ? 0 : shot.bearing, padding: o.pad, ...(o.ground !== null ? { elevation: o.ground } : {}) };
  const done = o.t >= o.way.ends - 0.01 && !o.off && settled;
  // Paused, nothing's drawn again.
  const drawn = JSON.stringify(cam);
  if (done || drawn !== o.drawn) map.jumpTo(cam, done ? undefined : { flyover: true });
  o.drawn = drawn;
  if (!done) return void requestAnimationFrame(overStep);
  stopOver();
  // Turning now, if the last view does.
  const last = viewsOfCard(current)[viewAtNow];
  if (last?.orbit) spin(last.orbit);
}
// <Freshwater> in a card's words: a box in that legend entry's colour, read against the map the card has (a
// closer look's or an arc's words, against the map showing), clicked to pick that colour out on the map.
const tags = wireTags({
  layersFor: (t) => {
    const beat = t.closest<HTMLElement>('.beat[data-i]');
    const own = beat && !t.closest('#arc-pop, #detour') ? cfg.steps[Number(beat.dataset.i)] : null;
    const stack = own ? mapStack(own.map ?? null) : keyStack;
    return [...stack].reverse().flatMap((x): TagLayer[] => {
      const l = cfg.layers[x.id];
      return l && !l.outline && l.legend.length ? [{ id: x.id, name: l.name, legend: keyOf(l, x.look), together: !!l.stream?.together }] : [];
    });
  },
  pick: (id, k) => pickKey(id, k === null ? [] : [k]),
  picked: () => (keyPick && keyPick.ks.length === 1 ? { id: keyPick.id, k: keyPick.ks[0] } : null),
});
addEventListener('story:tags', () => tags.again());
/** The map moved from the presenter's notes: zoomed, turned or tilted from
 *  where it is (its slow turn stopped, so it stays put), or flown back to
 *  the view the story has for what's showing (and turning again if it does). */
function steer(how: Steer) {
  if (how === 'view') {
    if (detour) {
      const t = cfg.told[detour.pts[detour.k].id];
      return t && flyTo(t, false, () => true);
    }
    const [node, k] = [lookPicked.split('#')[0], Number(lookPicked.split('#')[1])];
    const l = lookPicked ? cfg.looks[node]?.[k] : undefined;
    if (l) return flyTo(l, false, () => true, l.orbit);
    const s = cfg.steps[current];
    // A panorama's card is flown to by its own way (pano.ts): left as it is.
    if (s && !(s.pano && cfg.panos?.[s.pano.id])) flyTo(opens(current), s.kind === 'act', () => true, opens(current).orbit);
    return;
  }
  stopSpin();
  const z = map.getZoom(), b = map.getBearing(), p = map.getPitch();
  const to = how === 'in' ? { zoom: z + 1 } : how === 'out' ? { zoom: z - 1 }
    : how === 'left' ? { bearing: b - 30 } : how === 'right' ? { bearing: b + 30 }
    : how === 'down' ? { pitch: Math.max(0, p - 15) } : { pitch: Math.min(map.getMaxPitch(), p + 15) };
  map.easeTo({ ...to, duration: reduce ? 0 : 800 });
}
/** Where the story is, for Present mode: the card, arc stop and closer look. */
const placeNow = () => `${current}|${detour ? `${detour.root}#${detour.k}` : ''}|${lookPicked}|${lookPin}`;
function shotNow(): Omit<Shot, 'key' | 'picked' | 'plan' | 'card' | 'line' | 'lineAt'> {
  const at = current < 0 ? 0 : current >= cfg.steps.length ? beats.length : beats.indexOf(cardOf(current)) + 1;
  const base = { at, of: beats.length };
  if (detour) {
    const d = detour, p = d.pts[d.k], root = storyName(d.root, true), after = d.pts[d.k + 1];
    return {
      ...base,
      over: `Story arc · ${root}`,
      title: p.kind === 'back' ? root : storyName(p.id),
      notes: detourEl.querySelector('.d-words')?.innerHTML ?? '',
      next: after ? (after.kind === 'back' ? `Full circle: ${root}` : storyName(after.id)) : `Back to the story: ${cfg.names[d.from] ?? ''}`,
    };
  }
  if (lookPicked && current >= 0) {
    const [node, k] = [lookPicked.split('#')[0], Number(lookPicked.split('#')[1])];
    const l = cfg.looks[node]?.[k], item = lookPin >= 0 ? l?.pins?.[lookPin] : l;
    if (l && item) return { ...base, over: lookPin >= 0 ? `Closer look · ${l.name}` : `Closer look · ${cfg.names[current]}`, title: item.name, present: item.present, notes: item.html, next: nextFrom(current, k, lookPin) };
  }
  const s = cfg.steps[current];
  if (!s) return { ...base, over: '', title: current < 0 ? presentName : 'The end', notes: '', next: current < 0 ? beatName(beats[0]) : null };
  return { ...base, over: cfg.places[current] || (s.kind === 'act' ? 'Part title' : ''), title: cfg.names[current], present: s.present, notes: s.notes, next: nextFrom(current, -1, -1) };
}
// Not beside the director's editor: its Preview tab presents as the page does.
if (!inDirector)
  presentMode({
    name: presentName,
    notesUrl: cfg.presenter,
    shot: presentShot,
    // The key too: a closer look's own map, or the years playing, change it.
    // On to somewhere else, what was picked out is put back.
    where: () => {
      const at = placeNow();
      if (keyPick && at !== pickedAt) pickKey(keyPick.id, []);
      return `${at}|${keyBody}|${JSON.stringify(keyPick)}`;
    },
    // A key entry clicked in the notes: picked out, or put back if it was.
    pick: (id, k) => {
      const was = keyPick?.id === id ? keyPick.ks : [];
      pickedAt = placeNow();
      pickKey(id, was.includes(k) ? was.filter((x) => x !== k) : [...was, k]);
    },
    steer,
    // As the story bar's stations do: off any arc or closer look, and there.
    go: (id) => {
      const i = cfg.steps.findIndex((s) => s.id === id);
      if (i < 0) return;
      endDetour();
      closePop(false);
      glideTo(beatOf(i));
    },
    here: () => cfg.steps[current]?.id,
    step,
    // No guide or walk round the page in front of an audience: any open put
    // away, and none to come.
    changed: (on) => {
      if (!on) return;
      helper.stop();
      closeGuide();
      // Skipped quietly: no card changed under the slides.
      const skip = document.querySelector<HTMLElement>('.help-tour .help-skip');
      if (skip) (stayPut = true), skip.click();
    },
    busy: () => directing || !overlay.hidden,
  });
const keyList = document.getElementById('key-list')!;
keyList.addEventListener('click', (e) => (e.target as Element).closest('.x') && (keyList.hidden = true));
if (standalone) keyList.querySelectorAll<HTMLElement>('dd[data-key="?"]').forEach((el) => (el.textContent = 'How we present the story'));

// ---- Home's backdrop ------------------------------------------------------------------
// The film behind Home's A Connected Landscape plays while it's on screen,
// and rests otherwise; its still shows until it's ready.
const backdrop = document.getElementById('home-backdrop');
if (backdrop) {
  const film = backdrop.querySelector('video')!;
  const shown = new Set<Element>();
  const io = new IntersectionObserver((es) => {
    for (const e of es) e.isIntersecting ? shown.add(e.target) : shown.delete(e.target);
    const on = shown.size > 0;
    backdrop.classList.toggle('on', on);
    if (on && !reduce) film.play().catch(() => {});
    else film.pause();
  });
  // With the portal's own film it's behind the hero too.
  for (const id of backdrop.classList.contains('with-hero') ? ['home-hero', 'welcome', 'hero', 'connect'] : ['connect']) { const el = document.getElementById(id); if (el) io.observe(el); }
}

// ---- Rendered (?render) --------------------------------------------------------------
// The page driven under a paused clock, the map read back a frame at a time:
// by shared/tools/render-story.mjs, each step in turn, for the clips phones
// play; and by shared/tools/render-backdrop.mjs, a slow turn through a few
// layers, for the film behind Home's first screens.
if (new URLSearchParams(location.search).has('render')) {
  document.body.classList.add('rendering');
  /** The flight to the step asked for has been and gone. */
  let arrived = true;
  /** Its end listened for once it's begun: beginning it stops the move
   *  before (a card's turn, or a flight not yet down), which says moveend
   *  too. A step with no flight (the view it's at) is left to the filming to
   *  see the camera still. */
  const flown = () => map.once('moveend', () => (arrived = true));
  let atStep: (() => void) | null = null;
  Object.assign(window, {
    __render: {
      steps: () => cfg.steps.map((_, i) => opens(i)).map((s, i) => ({ i, id: s.id, kind: s.kind, node: s.node, map: s.map, years: s.years, orbit: s.orbit, orbitDir: s.orbitDir ?? 1, pano: s.pano?.id ?? null, at: s.at ?? null, pitch: s.pitch, bearing: s.bearing, centre: s.centre, name: cfg.names[i] ?? s.id })),
      /** To step i, as the director's preview goes: straight to its card, the flight from where the camera is. */
      go(i: number) {
        arrived = false;
        if (atStep) removeEventListener('story:at', atStep);
        // Already there (the first step, where the page starts): flown
        // to again from the whole region, so it has a way in too.
        if (i === current && !lookPicked) {
          map.jumpTo(map.cameraForBounds(cfg.bounds, { padding: padding(true) }) ?? {});
          fly(i);
          return flown();
        }
        // The step is entered (story:at), then flown to in the same task.
        const onAt = () => {
          if (current !== i) return;
          removeEventListener('story:at', onAt);
          atStep = null;
          queueMicrotask(flown);
        };
        atStep = onAt;
        addEventListener('story:at', onAt);
        goStep(i);
      },
      state: () => ({
        ready,
        current,
        arrived,
        moving: map.isMoving(),
        tiles: map.areTilesLoaded(),
        // A map waiting on its tiles (its fade in runs on the clock).
        loading: !!pending,
        year: yearNow,
        years: yearList,
      }),
      why: () => ({ pending: pending?.map((g) => g.lid), leaving: leaving?.map((g) => g.lid), unloaded: Object.keys(map.getStyle().sources).filter((k) => !map.isSourceLoaded(k)) }),
      /** A map put on as a card puts it ("land-cover", "habitat-cores 0.85"),
       *  faded in on the clock: for Home's backdrop (render-backdrop.mjs). */
      show(spec: string | null) {
        stopSpin();
        putOn(spec);
      },
      /** The camera set (any of centre, zoom, pitch, bearing), the slow turn
       *  stopped; and where it is. */
      camera(c?: { center?: [number, number]; zoom?: number; pitch?: number; bearing?: number }) {
        stopSpin();
        if (c) map.jumpTo(c);
        const x = map.getCenter();
        return { center: [x.lng, x.lat] as [number, number], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
      },
      /** The map as it is now, drawn fresh and read back in the same task. */
      frame(quality = 0.92) {
        map.redraw();
        return map.getCanvas().toDataURL('image/jpeg', quality);
      },
      /** The map drawn fresh, its canvas to be read in the same task: for the
       *  video export (portal/story-video.ts), which draws it
       *  straight into its video. */
      canvas() {
        map.redraw();
        return map.getCanvas();
      },
      /** Drawn at this many pixels to each CSS one, whatever the screen's own:
       *  the director films at 2, as render-story.mjs does. */
      ratio(r: number) {
        map.setPixelRatio(r);
      },
      /** The recording a card plays (the voice the reader has chosen), as an
       *  address, or null: for Export to video (portal/story-video.ts), which
       *  lays it in the film where the card is held. */
      /** Whether the card moves between views as it's narrated (view-at:). */
      moves(i: number): boolean {
        return viewsOfCard(i).some((v) => v.from !== undefined);
      },
      narration(i: number): string | null {
        const beat = beatOf(cardOf(i));
        const url = inVoice(beat?.dataset.audio, beat?.dataset.cues2);
        return url ? new URL(url, location.href).href : null;
      },
      /** How long a card with no recording is held for (hold:), seconds, or null. */
      hold(i: number): number | null {
        const beat = beatOf(cardOf(i));
        return beat && !beat.dataset.audio && beat.dataset.hold ? Number(beat.dataset.hold) : null;
      },
      /** How far into its recording the card's narration is (seconds), or null
       *  once it's over: the same news the audio gives the page as it plays,
       *  which timed key highlights (legend:) and years (years-at:) follow. */
      heard(t: number | null) {
        dispatchEvent(new CustomEvent('story:clock', { detail: t }));
      },
    },
  });
}

// ---- Under the overview: the way into the Map, any time --------------------------------
// A search of the Map's layers and a button that opens the Map with what the story's map
// shows now. The Map has a Back to story button for the way back (map/page/landing.ts).
{
  const find = document.getElementById('dock-find') as HTMLInputElement | null, results = document.getElementById('dock-results'), open = document.getElementById('dock-open');
  const go = (...ids: string[]) => {
    // A search or tick-list pick opens just what was chosen; the button with no layers opens the card's own view.
    location.href = mapUrl(ids.length ? `layers=${ids.join(',')}` : keyHash);
  };
  open?.addEventListener('click', () => go());
  // The whole catalogue to tick from, shared with the Map's search page.
  const all = document.getElementById('dock-all');
  all?.addEventListener('click', () =>
    openLayerPicker({
      layers: cfg.catalogue.map((l) => ({ id: l.id, name: l.name, chapter: l.chapter, section: l.section })),
      on: new Set(keyStack.map((x) => x.id)),
      returnFocus: all,
      addLabel: 'Open in map viewer',
      // In a new tab, so the story stays where it is.
      onAdd: (ids) => window.open(mapUrl(`layers=${ids.join(',')}`), '_blank', 'noopener'),
    }),
  );
  if (find && results) {
    let rows: typeof cfg.catalogue = [];
    let at = -1;
    const draw = () => {
      const qs = find.value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      const on = new Set(keyStack.map((x) => x.id));
      rows = qs.length ? cfg.catalogue.filter((l) => !on.has(l.id) && qs.every((q) => `${l.name} ${l.chapter} ${l.section}`.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.startsWith(q)))).slice(0, 6) : [];
      at = -1;
      results.hidden = !qs.length;
      results.innerHTML = rows.length
        ? rows.map((l, i) => `<li role="option" id="df-${i}" data-i="${i}"><b>${esc(l.name)}</b><small>${esc([l.chapter, l.section].filter(Boolean).join(' · '))}</small></li>`).join('')
        : '<li class="none">No map matches.</li>';
    };
    const mark = () => results.querySelectorAll('[role="option"]').forEach((li, i) => li.setAttribute('aria-selected', String(i === at)));
    find.addEventListener('input', draw);
    find.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (rows.length) (at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length), mark();
      } else if (e.key === 'Enter') {
        const pick = rows[at >= 0 ? at : 0];
        if (pick) go(pick.id);
      } else if (e.key === 'Escape') {
        find.value = '';
        draw();
        e.stopPropagation();
      }
    });
    results.addEventListener('click', (e) => {
      const li = (e.target as Element).closest<HTMLElement>('[data-i]');
      if (li) go(rows[Number(li.dataset.i)].id);
    });
    find.addEventListener('blur', () => setTimeout(() => (results.hidden = true), 150));
    find.addEventListener('focus', () => find.value && draw());
  }
}
