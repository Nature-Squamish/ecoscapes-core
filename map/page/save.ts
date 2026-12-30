// In short: Saving the map as a picture, and a layer's years as a video for a post.
/** The Map's page, part 17 of 19: saving the map, and the years as a video.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './under-you';
import { abs, stamp, settled as settledOn, SAVE_FONT, download, downloadCanvas } from '../../shared/lib/save';
import { drawSheet, grab as grabOf, logoImage, screengrab, sheetAspect, shoot, type SheetInfo, type Shot } from '../../shared/lib/map-sheet';
import { config, el } from './setup';
import { areaClose, boundaryKeys, pickedKey, shownKey, writeAddress } from './colours';
import { map, holdToLimit } from './address';
import { shownOpacity, state } from './layers';
import { snapOpacity } from '../lib/lens';
import type { Shape } from '../../shared/lib/area-count';
import { ground, satelliteOn } from './light';
import { satelliteCredit } from '../../shared/lib/map-view';
import type { LayersInfo } from '../lib/layers-pdf';
import { YEAR_FADE } from './time';
import { legendLayers, years } from './legend';
import { say } from './here';
import { brandRgba } from '../../shared/lib/brand-colour';

// ---- Saving the map ---------------------------------------------------------
// Plain version: Saving a picture of the map: a finished map of the whole
// area, a framed view, or what's on screen.
// Finished maps, with a title, a scale and each layer's key: the whole area
// (Map: Full), or an area framed on screen, 4:5 upright (Map: View). Or the
// map as it is on screen (Screengrab). Pins, your dot and the panels are
// not in any of them: only what the map itself draws.
const saveWrap = document.getElementById('save-wrap')!;
export const saveBtn = document.getElementById('save-btn')!;
const saveMenu = document.getElementById('save-menu')!;
const mosaicItem = saveMenu.querySelector<HTMLButtonElement>('[data-save="mosaic"]')!;
const recItem = saveMenu.querySelector<HTMLButtonElement>('[data-save="years"]')!;
export const showSave = (open: boolean) => {
  if (open) areaClose();
  recItem.hidden = !years.active();
  mosaicItem.hidden = !layersOn().length;
  saveMenu.hidden = !open;
  saveBtn.setAttribute('aria-expanded', String(open));
};
let saving = false;
saveBtn.addEventListener('click', () => showSave(!!saveMenu.hidden));
saveMenu.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-save]');
  if (!b || saving) return;
  if (b.dataset.save === 'link') {
    showSave(false);
    return copyLink();
  }
  if (b.dataset.save === 'years' || b.dataset.save === 'view' || b.dataset.save === 'mosaic') {
    showSave(false);
    try {
      frameBox(b.dataset.save);
    } catch (err) {
      // Asked for before the map has loaded, most often: said, and put back as it was.
      console.error(err);
      endFrame();
      say('The map is still loading. Try again in a moment.');
    }
    return;
  }
  const all = saveMenu.querySelectorAll('button');
  saving = true;
  for (const x of all) x.disabled = true;
  try {
    await (b.dataset.save === 'full' ? saveFull() : saveView());
    showSave(false);
  } catch (err) {
    // Too big for this screen's graphics, most often: said, not left silent.
    console.error(err);
    say('The map couldn’t be saved just now. Try a smaller view.');
    showSave(false);
  } finally {
    saving = false;
    for (const x of all) x.disabled = false;
  }
});
document.addEventListener('click', (e) => {
  if (!saveMenu.hidden && !saving && !saveWrap.contains(e.target as Node)) showSave(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !saveMenu.hidden && !saving) showSave(false);
});

/** The address, up to date, to the clipboard: Save > Copy link. */
async function copyLink() {
  writeAddress();
  try {
    await navigator.clipboard.writeText(location.href);
    say('Link copied: it opens the map as it is now.');
  } catch {
    say('Copy the address bar to share this map.');
  }
}
/** The map as it is, as a link for a PDF: the layers, the view, the area and the Summary if it's open, and nothing of the
 *  visit (?back=, ?embed). `qr`: for a phone, so always on the site's own address (a phone can't reach a copy on someone's
 *  computer), and without the Summary's own list of maps or the area's name, so the code has fewer squares to it. */
const pdfLink = () => {
  writeAddress();
  const parts = location.hash.slice(1).split('&');
  const own = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && import.meta.env.SITE;
  const site = own ? new URL(import.meta.env.SITE).origin : location.origin;
  return {
    href: `${location.origin}${location.pathname}#${parts.join('&')}`,
    qr: `${site}${location.pathname}#${parts.filter((p) => !/^(name|indicators)=/.test(p)).join('&')}`,
  };
};
/** The layers on the map itself (the legend lists the lens's too), top first. */
const layersOn = () => legendLayers().filter((l) => state.get(l.id)?.on);
/** What a saved map says (shared/lib/map-sheet.ts): the layers on, each
 *  with its key as the legend shows it. */
const TITLE = 'Sea-to-Sky EcoScapes map';
const sheetInfo = (title = TITLE, layers = legendLayers()): SheetInfo => ({
  title,
  logo: config.logo,
  imagery: satelliteOn() ? satelliteCredit(map.getZoom()) : undefined,
  boundaries: boundaryKeys.list(),
  layers: layers.map((l) => ({ name: l.name, about: l.about, kind: l.kind, legend: pickedKey(l.id, l.legend), source: l.source })),
});
/** The canvas as it is drawn next: it is only readable during a render. */
const grab = () => grabOf(map);

/** Everything in view drawn, or given up on after half a minute. */
const settled = () => settledOn(map);

/** The view as it is, with the layers' names and the credits under it. */
const saveView = () => screengrab(map, sheetInfo('EcoScapes Sea-to-Sky map'));

/** Map: Full -- the whole area, north up, as a finished map (drawSheet).
 *  From straight above, but with the ground raised in 3D: it reads better
 *  than the flat map. */
async function saveFull() {
  say('Drawing the full map…');
  const before = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
  const [[bw, bs], [be, bn]] = config.limit;
  let s: Shot;
  try {
    map.setTransformConstrain(null);
    ground.hold(true);
    map.jumpTo({ ...map.cameraForBounds(config.limit, { padding: 6 })!, pitch: 0, bearing: 0 });
    const nw = map.project([bw, bn]), se = map.project([be, bs]);
    s = await shoot(map, { x: nw.x - 1, y: nw.y - 1, w: se.x - nw.x + 2, h: se.y - nw.y + 2 }, 3200);
  } finally {
    map.jumpTo(before);
    ground.hold(false);
    map.setTransformConstrain(holdToLimit);
  }
  await drawSheet(s, sheetInfo(), `ecoscapes-map-full-${stamp()}.png`);
}

/** Map: View's box, width over height: the whole picture comes out 4:5
 *  upright (sheetAspect). */
const viewAspect = () => sheetAspect(sheetInfo());
/** Map: View -- the box framed on screen as a finished map (drawSheet),
 *  in 3D as it is if the map is tilted. */
async function saveMapView() {
  const box = recBox.getBoundingClientRect(), at0 = el.getBoundingClientRect();
  // The layers may have changed since the box was drawn: its height is
  // taken again, about its middle.
  const h = box.width / viewAspect();
  const s = await shoot(map, { x: box.left - at0.left, y: box.top - at0.top + (box.height - h) / 2, w: box.width, h }, 2400);
  await drawSheet(s, sheetInfo(named()), `ecoscapes-map-view-${stamp()}.png`);
}

/** Which of a layer's classes are on the ground in a shape, by name (null: can't be told); and whether that's only in the
 *  area in Focus. Counted by the Summary's own counting, which comes after this (page/area.ts sets it). */
type ClassesIn = (id: string, box: Shape) => Promise<Set<string> | null>;
let classesIn: { of: ClassesIn; focused: () => boolean } | null = null;
export const setClassesIn = (c: typeof classesIn) => (classesIn = c);
/** What Each layer says: each key of swatches cut to the colours on its map (in Focus, in the area), so a long one doesn't
 *  crowd the rest. A ramp is kept whole: it's one line, and its ends say what the colours mean. */
async function mosaicInfo(on: ReturnType<typeof layersOn>, box: Shape): Promise<LayersInfo> {
  const info: LayersInfo = { ...sheetInfo(named(), on), imagery: satelliteCredit(map.getZoom()) };
  const c = classesIn;
  if (!c) return info;
  let cut = false;
  const layers = await Promise.all(
    info.layers.map(async (l, i) => {
      // A year on show is another file than the one counted.
      if (l.kind !== 'categories' || years.active()?.series.layer === on[i].id) return l;
      const there = await c.of(on[i].id, box).catch(() => null);
      if (!there) return l;
      cut = true;
      const legend = l.legend.filter((k) => there.has(k.label));
      return { ...l, legend, none: legend.length ? undefined : c.focused() ? 'None in the area' : 'None on this map' };
    }),
  );
  return { ...info, layers, note: cut && c.focused() ? 'Keys show the colours in the area' : undefined };
}

/** Map: Each layer -- the box framed on screen as a plain map and from space,
 *  then once for every layer on, each drawn alone, in a PDF (lib/layers-pdf.ts). The layers are only hidden from
 *  the map while it's drawn, not switched off. Each is at full strength,
 *  whatever its slider says: alone, there's nothing under it to see. */
async function saveMosaic() {
  const box = recBox.getBoundingClientRect(), at0 = el.getBoundingClientRect();
  const at = { x: box.left - at0.left, y: box.top - at0.top, w: box.width, h: box.height };
  const on = layersOn();
  const mid = [at.x + at.w / 2, at.y + at.h / 2], far = [at.x + at.w, at.y + at.h];
  const edge = ([[at.x, at.y], [mid[0], at.y], [far[0], at.y], [far[0], mid[1]], far, [mid[0], far[1]], [at.x, far[1]], [at.x, mid[1]]] as [number, number][]).map((p) => map.unproject(p).toArray() as [number, number]);
  const link = pdfLink();
  const info = { ...(await mosaicInfo(on, [[[...edge, edge[0]]]])), link };
  // Saved as the page opens, a layer's file may still be on its way: waited for, or it would land on every map.
  for (let i = 0; i < 100 && !on.every((l) => map.getLayer(l.id)); i++) await new Promise((r) => setTimeout(r, 100));
  // A layer's own, and its years' (id@year).
  const drawn = on.map((l) => map.getLayersOrder().filter((x) => x === l.id || x.startsWith(`${l.id}@`)));
  const was = new Map(drawn.flat().map((x) => [x, map.getLayoutProperty(x, 'visibility') as 'visible' | 'none' | undefined]));
  // What shows of each: the layer, or the year it's at (the rest of its years wait at nothing).
  const now = years.active();
  const top = on.map((l) => (now?.series.layer === l.id ? `${l.id}@${now.year}` : l.id));
  const strength = (of: (id: string) => number) => on.forEach((l, i) => map.getLayer(top[i]) && snapOpacity(map, top[i], of(l.id)));
  try {
    strength(() => 1);
    const [{ layersPdf }, { groundShot }] = await Promise.all([import('../lib/layers-pdf'), import('../lib/ground-maps')]);
    const gone = new Set(config.layers.map((l) => l.id));
    const plain = (kind: 'map' | 'satellite') => () => {
      recSay.textContent = kind === 'map' ? 'Drawing the map…' : 'Drawing the satellite picture…';
      return groundShot(map, kind, at, { basemap: abs(config.basemap), glyphs: abs(config.glyphs), limit: config.limit, without: (id) => id === 'area-veil' || gone.has(id.split('@')[0]), long: 1300 });
    };
    await layersPdf(
      [{ name: 'OpenStreetMap', shot: plain('map') }, { name: 'Satellite', shot: plain('satellite') }],
      (i) => {
        recSay.textContent = `Drawing layer ${i + 1} of ${on.length}…`;
        drawn.forEach((ids, k) => ids.forEach((x) => map.setLayoutProperty(x, 'visibility', k === i ? 'visible' : 'none')));
        return shoot(map, at, 800);
      },
      info,
      `ecoscapes-map-layers-${stamp()}.pdf`,
    );
  } finally {
    strength(shownOpacity);
    for (const [x, v] of was) if (map.getLayer(x)) map.setLayoutProperty(x, 'visibility', v ?? 'visible');
  }
}

// ---- The years, as a video for a post --------------------------------------
// Plain version: Records a layer going through its years as the video a field
// post plays.
// A layer through time made into the clip a post's series plays: a 4:3 box
// of the map, each year drawn complete before it is copied, so the video is
// smooth however slowly the tiles came. Ten frames a year at 24 fps with a
// short dissolve centred on each change, as the posts' clips are -- so the
// post's `duration` and `changes` are known exactly, and handed over in a
// note beside the video. With it, the map alone (the year hidden) as the
// post's `base`. The logo, the year and the data's credit are drawn into
// each frame (`burnedIn`, so the post leaves its own year off); the logo
// and credit into the base too, so they hold still as the post fades
// between them. No key or pins: the post draws its own key.
const REC_FPS = 24;
const REC_PER_YEAR = 8;
/** Frames either side of a change that it dissolves over. */
const REC_DISSOLVE = 2;
/** The video's width; 4:3, so 2000 by 1500. */
const REC_W = 2000;
const rec = document.getElementById('rec')!;
const recBox = document.getElementById('rec-box')!;
const recSay = document.getElementById('rec-say')!;
const recGo = document.getElementById('rec-go') as HTMLButtonElement;
/** The picture's name, typed as it's framed: kept for the next one until the page is left. Empty, the usual title. */
const recName = document.getElementById('rec-name') as HTMLInputElement;
const named = () => recName.value.trim() || TITLE;
recName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) recGo.click();
});
const recStop = document.getElementById('rec-stop')!;
export const mapPage = el.closest('.map-page')!;
let recording = false;
let recCancel = false;
/** What the box is being framed for: the years' video, Map: View, or Map: Each layer. */
export let framing: 'years' | 'view' | 'mosaic' | null = null;
let boxAspect = 4 / 3;
const RECORD_HINT = 'Move the map to frame it: the box is what the video shows.';
const MOSAIC_HINT = 'Move the map to frame it: each layer gets a map of what is in the box.';
const VIEW_HINT = 'Move the map to frame it: the box is the map in the picture.';

/** The largest box of its shape clear of the bar above and the controls
 *  round it -- and of the sun's bar, if it is out: stood under this one
 *  while framing, so both can be reached. */
const sunBarEl = document.getElementById('sun-bar')!;
const placeBox = () => {
  // Under the site's header, which the bar sits below (--nav-h, as MapPage.astro's --safe-t).
  const nav = parseFloat(getComputedStyle(mapPage).getPropertyValue('--nav-h')) || 0;
  let top = 80 + nav;
  // The bar's taller where its words and the name wrap.
  if (framing) top = Math.max(top, rec.querySelector('.rec-bar')!.getBoundingClientRect().bottom - rec.getBoundingClientRect().top + 12);
  if (framing && !sunBarEl.hidden) {
    const under = rec.querySelector('.rec-bar')!.getBoundingClientRect().bottom - rec.getBoundingClientRect().top;
    sunBarEl.style.top = `${under + 8}px`;
    top = Math.max(top, under + 8 + sunBarEl.offsetHeight + 12);
  } else sunBarEl.style.top = '';
  const w = el.clientWidth - 2 * 80, h = el.clientHeight - top - 150;
  const bw = Math.min(w, h * boxAspect), bh = bw / boxAspect;
  Object.assign(recBox.style, { left: `${(el.clientWidth - bw) / 2}px`, top: `${top + (h - bh) / 2}px`, width: `${bw}px`, height: `${bh}px` });
};
function frameBox(kind: 'years' | 'view' | 'mosaic') {
  if (kind === 'years' && !years.active()) return;
  framing = kind;
  boxAspect = kind === 'view' ? viewAspect() : 4 / 3;
  // The view as it is, tilted and turned or not; flat, from straight above
  // with the ground raised, as Map: Full is.
  if (kind !== 'years') ground.hold(true);
  recSay.textContent = kind === 'years' ? RECORD_HINT : kind === 'mosaic' ? MOSAIC_HINT : VIEW_HINT;
  recGo.textContent = kind === 'years' ? 'Record' : 'Save';
  recGo.disabled = false;
  // The video has its own words.
  recName.hidden = kind === 'years';
  rec.hidden = false;
  mapPage.classList.add('rec-on');
  placeBox();
}
export const endFrame = () => {
  if (framing === 'view' || framing === 'mosaic') ground.hold(false);
  framing = null;
  rec.hidden = true;
  mapPage.classList.remove('rec-on', 'rec-busy');
  placeBox();
};
// The sun's bar opened or put away while framing: the box made room.
new MutationObserver(() => framing && !recording && placeBox()).observe(sunBarEl, { attributes: true, attributeFilter: ['hidden'] });
addEventListener('resize', () => !rec.hidden && !recording && placeBox());
recGo.addEventListener('click', async () => {
  if (framing === 'years') return recordYears();
  if (recording) return;
  recording = true;
  recGo.disabled = true;
  mapPage.classList.add('rec-busy');
  recSay.textContent = 'Drawing the map…';
  try {
    await (framing === 'mosaic' ? saveMosaic() : saveMapView());
  } catch (err) {
    say(`The map could not be saved: ${(err as Error).message}`);
  } finally {
    recording = false;
    endFrame();
  }
});
recStop.addEventListener('click', () => (recording ? (recCancel = true) : endFrame()));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || rec.hidden) return;
  if (recording) recCancel = true;
  else endFrame();
});
// Put away from under it: nothing left to record.
new MutationObserver(() => framing === 'years' && !recording && !years.active() && endFrame()).observe(document.getElementById('ts-bar')!, { attributes: true, attributeFilter: ['hidden'] });

/** Recording, with a way out: a throw outside the drawing's own try (the
 *  logo, the encoder's set-up, finishing the file) would leave the page
 *  stuck as recording, Record dimmed, until a reload. */
async function recordYears() {
  try {
    await recordYearsNow();
  } catch (err) {
    console.error(err);
    say(`The video could not be made: ${(err as Error).message}`);
    recording = false;
    mapPage.classList.remove('rec-busy');
    recSay.textContent = RECORD_HINT;
    recGo.disabled = false;
  }
}
async function recordYearsNow() {
  const now = years.active();
  if (!now || recording) return;
  // Taken before the first wait, so a second click can't start a second
  // recording alongside (two lots of frames, the map left at a high ratio).
  recording = true;
  recGo.disabled = true;
  const s = now.series;
  const back = s.years.indexOf(now.year);
  const W = REC_W, H = (REC_W * 3) / 4;
  const mb = await import('mediabunny').catch(() => null);
  if (!mb || !(await mb.canEncodeVideo('avc', { width: W, height: H, bitrate: mb.QUALITY_HIGH }))) {
    recSay.textContent = 'This browser cannot make videos. Chrome or Safari on a computer can.';
    recording = false;
    recGo.disabled = false;
    return;
  }
  recCancel = false;
  mapPage.classList.add('rec-busy');
  const ratio = map.getPixelRatio();
  const box = recBox.getBoundingClientRect(), at0 = el.getBoundingClientRect();
  const gl = map.getCanvas().getContext('webgl2');
  const maxSide = Math.min(8192, gl ? (gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number) : 4096);
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d')!;
  /** The box out of a whole-map shot, at the video's size. */
  const cut = (shot: HTMLCanvasElement) => {
    const k = shot.width / el.clientWidth;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.getContext('2d')!.drawImage(shot, (box.left - at0.left) * k, (box.top - at0.top) * k, box.width * k, box.height * k, 0, 0, W, H);
    return c;
  };
  const shoot = async () => {
    await new Promise((r) => setTimeout(r, YEAR_FADE + 100));
    await settled();
    return cut(await grab());
  };
  // The logo, the year and the credit, over each frame.
  const logo = await logoImage(config.logo);
  const from = config.layers.find((l) => l.id === s.layer)?.source;
  const credit = `${s.name}: ${from ?? 'EcoScapes'} · Relief © Mapterhorn · Base map © OpenStreetMap, Protomaps`;
  const k = W / 2000;
  const overlay = (c: CanvasRenderingContext2D, year: number | null) => {
    c.save();
    c.globalAlpha = 1;
    // Shade at the top and foot, for the words to read on any map.
    const top = c.createLinearGradient(0, 0, 0, 230 * k);
    top.addColorStop(0, brandRgba('bg', 0.72));
    top.addColorStop(1, brandRgba('bg', 0));
    c.fillStyle = top;
    c.fillRect(0, 0, W, 230 * k);
    const foot = c.createLinearGradient(0, H - 130 * k, 0, H);
    foot.addColorStop(0, brandRgba('bg', 0));
    foot.addColorStop(1, brandRgba('bg', 0.72));
    c.fillStyle = foot;
    c.fillRect(0, H - 130 * k, W, 130 * k);
    const lh = 76 * k;
    if (logo.naturalWidth) c.drawImage(logo, 60 * k, 56 * k, (logo.naturalWidth / logo.naturalHeight) * lh, lh);
    c.fillStyle = '#ffffff';
    c.shadowColor = 'rgba(0, 0, 0, 0.5)';
    c.shadowBlur = 12 * k;
    if (year !== null) {
      c.font = `700 ${120 * k}px ${SAVE_FONT}`;
      c.textAlign = 'right';
      c.textBaseline = 'alphabetic';
      c.fillText(String(year), W - 60 * k, 56 * k + lh + 14 * k);
    }
    c.font = `400 ${28 * k}px ${SAVE_FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.globalAlpha = 0.85;
    c.fillText(credit, 60 * k, H - 44 * k, W - 120 * k);
    c.restore();
  };
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new mb.CanvasSource(out, { codec: 'avc', bitrate: mb.QUALITY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(source, { frameRate: REC_FPS });
  const first = s.years[0], last = s.years.at(-1)!;
  // Each calendar year owns its frames, so a series kept every ten years
  // holds each picture for ten years' worth.
  const changeAt = (y: number) => (y - first) * REC_PER_YEAR;
  const total = changeAt(last) + REC_PER_YEAR;
  let f = 0;
  /** Frames up to `until`: `a` (of `yearA`), dissolving into `b` (of
   *  `yearB`) about `change`, where the year written turns over. */
  const emit = async (until: number, a: HTMLCanvasElement, yearA: number, b?: HTMLCanvasElement, change = 0, yearB = yearA) => {
    for (; f < until; f++) {
      ctx.globalAlpha = 1;
      ctx.drawImage(a, 0, 0);
      const t = b ? (f - (change - REC_DISSOLVE) + 0.5) / (2 * REC_DISSOLVE) : 0;
      if (b && t > 0) {
        ctx.globalAlpha = Math.min(1, t);
        ctx.drawImage(b, 0, 0);
      }
      overlay(ctx, b && f >= change ? yearB : yearA);
      await source.add(f / REC_FPS, 1 / REC_FPS);
    }
  };
  let base: HTMLCanvasElement | null = null;
  try {
    await output.start();
    map.setPixelRatio(Math.min(4, Math.max(ratio, W / box.width), maxSide / Math.max(el.clientWidth, el.clientHeight)));
    let prev: HTMLCanvasElement | null = null;
    for (let i = 0; i < s.years.length; i++) {
      if (recCancel) break;
      recSay.textContent = `Drawing ${s.years[i]}, ${i + 1} of ${s.years.length}… Escape stops it.`;
      await years.goTo(i);
      const shot = await shoot();
      if (prev) {
        await emit(changeAt(s.years[i]) + REC_DISSOLVE, prev, s.years[i - 1], shot, changeAt(s.years[i]), s.years[i]);
        // Drawn out; no later frame needs it.
        prev.width = 0;
      }
      prev = shot;
    }
    if (!recCancel) {
      await emit(total, prev!, last);
      recSay.textContent = 'The map on its own…';
      years.bare(true);
      base = await shoot();
      overlay(base.getContext('2d')!, null);
      years.bare(false);
    }
  } catch (err) {
    recCancel = true;
    say(`The video could not be made: ${(err as Error).message}`);
  } finally {
    years.bare(false);
    map.setPixelRatio(ratio);
  }
  if (recCancel) {
    await output.cancel().catch(() => {});
  } else {
    await output.finalize();
    const name = `${s.layer}-${first}-${last}`;
    const dur = +(total / REC_FPS).toFixed(3);
    const changes = [changeAt(s.years[1] ?? last), changeAt(last)].map((x) => +(x / REC_FPS).toFixed(3));
    // The post's series block, filled in but for the slug.
    const note = [
      `# ${s.name}, ${first}–${last}: from the EcoScapes map, ${stamp()}.`,
      `# Make the files the post plays, then paste this into its series:`,
      `#   site/tools/encode-walkthrough.sh ~/Downloads/${name}.mp4 <slug> ${name}`,
      `#   cp ~/Downloads/${name}-base.jpg public/media/<slug>/`,
      `series:`,
      `  caption: ${JSON.stringify(`${s.name}, ${first}–${last}`)}`,
      `  title: ${JSON.stringify(s.name)}`,
      `  source: ${JSON.stringify(from ?? 'EcoScapes map')}`,
      `  legend:`,
      ...pickedKey(s.layer, shownKey(s.layer, s.legend)).flatMap((l) => [`    - colour: '${l.colour}'`, `      label: ${JSON.stringify(l.label)}`]),
      `  video:`,
      `    hevc: /media/<slug>/${name}.hevc.mp4`,
      `    src: /media/<slug>/${name}.mp4`,
      `    poster: /media/<slug>/${name}-poster.jpg`,
      `    base: /media/<slug>/${name}-base.jpg`,
      `    from: ${first}`,
      `    to: ${last}`,
      `    burnedIn: true`,
      `    duration: ${dur}`,
      `    changes: [${changes.join(', ')}]`,
      ``,
    ].join('\n');
    const blob = new Blob([target.buffer!], { type: 'video/mp4' });
    // One at a time: a browser asked for three at once keeps only the last.
    const apart = () => new Promise((r) => setTimeout(r, 800));
    download(`${name}.mp4`, URL.createObjectURL(blob));
    if (base) {
      await apart();
      await downloadCanvas(`${name}-base.jpg`, base, 'image/jpeg', 0.9);
    }
    await apart();
    download(`${name}.txt`, URL.createObjectURL(new Blob([note], { type: 'text/plain' })));
  }
  if (base) base.width = 0;
  out.width = 0;
  recording = false;
  await years.goTo(Math.max(0, back));
  if (recCancel) {
    mapPage.classList.remove('rec-busy');
    recSay.textContent = RECORD_HINT;
    recGo.disabled = false;
  } else endFrame();
}
