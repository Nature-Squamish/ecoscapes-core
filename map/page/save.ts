// In short: Saving the map as a picture, and a layer's years as a video for a post.
/** The Map's page, part 17 of 19: saving the map, and the years as a video.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './under-you';
import { stamp, settled as settledOn, SAVE_FONT, download, wrapText, drawScale } from '../../shared/lib/save';
import { config, el } from './setup';
import { areaClose, panLimit, pickedKey, shownKey, writeAddress } from './colours';
import { map } from './address';
import { ground } from './light';
import { YEAR_FADE } from './time';
import { legendLayers, years } from './legend';
import { say } from './here';
import { brandColour, brandRgba } from '../../shared/lib/brand-colour';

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
const recItem = saveMenu.querySelector<HTMLButtonElement>('[data-save="years"]')!;
export const showSave = (open: boolean) => {
  if (open) areaClose();
  recItem.hidden = !years.active();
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
  if (b.dataset.save === 'years' || b.dataset.save === 'view') {
    showSave(false);
    return frameBox(b.dataset.save);
  }
  const all = saveMenu.querySelectorAll('button');
  saving = true;
  for (const x of all) x.disabled = true;
  try {
    await (b.dataset.save === 'full' ? saveFull() : saveView());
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
/** Who the layers are from, and the map under them. */
const credits = () => {
  const from = [...new Set(legendLayers().map((l) => l.source).filter(Boolean))].join('; ');
  return `${stamp()} · ${from ? `Layers: ${from} · ` : ''}Relief © Mapterhorn · Base map © OpenStreetMap, Protomaps`;
};

/** The canvas as it is drawn next: it is only readable during a render. */
const grab = () =>
  new Promise<HTMLCanvasElement>((done) => {
    map.once('render', () => {
      const src = map.getCanvas();
      const c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      c.getContext('2d')!.drawImage(src, 0, 0);
      done(c);
    });
    map.triggerRepaint();
  });

/** Everything in view drawn, or given up on after half a minute. */
const settled = () => settledOn(map);

/** The view as it is, with the layers' names and the credits under it. */
async function saveView() {
  const src = await grab();
  const dpr = src.width / el.clientWidth;
  const names = legendLayers().map((l) => l.name);
  const pad = 18 * dpr, line = 17 * dpr;
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height + pad * 2 + line * 2.2;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = brandColour('bg');
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, 0, 0);
  ctx.fillStyle = brandColour('ink');
  ctx.font = `600 ${14 * dpr}px ${SAVE_FONT}`;
  let y = src.height + pad + line * 0.8;
  ctx.fillText(`EcoScapes Sea-to-Sky map${names.length ? `: ${names.join(', ')}` : ''}`, pad, y);
  ctx.font = `${12 * dpr}px ${SAVE_FONT}`;
  ctx.fillStyle = brandColour('ink-dim');
  ctx.fillText(credits(), pad, (y += line * 1.2));
  download(`ecoscapes-map-${stamp()}.png`, out.toDataURL('image/png'));
  // The canvases emptied, not left for the page to hold.
  out.width = src.width = 0;
}

// The logo, fetched the first time a sheet is saved, and waited for.
let logoImg: HTMLImageElement | undefined;
const logoReady = async () => {
  if (!logoImg) {
    logoImg = new Image();
    logoImg.src = config.logo;
  }
  const img = logoImg;
  if (!img.complete) await new Promise((r) => (img.onload = img.onerror = r));
  return img;
};

type Shot = { shot: HTMLCanvasElement; crop: { x: number; y: number; w: number; h: number }; zoom: number; lat: number; bearing: number; pitch: number };

/** The map drawn complete and copied, sharper than the screen: about
 *  `long` pixels on the long side of `box` (CSS pixels of the map), within
 *  what the graphics card takes. */
async function shoot(box: { x: number; y: number; w: number; h: number }, long: number): Promise<Shot> {
  const ratio = map.getPixelRatio();
  try {
    const gl = map.getCanvas().getContext('webgl2');
    const maxSide = Math.min(8192, gl ? (gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number) : 4096);
    map.setPixelRatio(Math.max(ratio, Math.min(4, long / Math.max(box.w, box.h), maxSide / Math.max(el.clientWidth, el.clientHeight))));
    await settled();
    const shot = await grab();
    const k = shot.width / el.clientWidth;
    const x0 = Math.round(box.x * k), y0 = Math.round(box.y * k);
    const crop = { x: x0, y: y0, w: Math.round((box.x + box.w) * k) - x0, h: Math.round((box.y + box.h) * k) - y0 };
    return { shot, crop, zoom: map.getZoom(), lat: map.getCenter().lat, bearing: map.getBearing(), pitch: map.getPitch() };
  } finally {
    map.setPixelRatio(ratio);
  }
}

/** Map: Full -- the whole area, north up, as a finished map (drawSheet).
 *  From straight above, but with the ground raised in 3D: it reads better
 *  than the flat map. */
async function saveFull() {
  say('Drawing the full map…');
  const before = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
  const [[bw, bs], [be, bn]] = config.limit;
  let s: Shot;
  try {
    map.setMaxBounds(null);
    ground.hold(true);
    map.jumpTo({ ...map.cameraForBounds(config.limit, { padding: 6 })!, pitch: 0, bearing: 0 });
    const nw = map.project([bw, bn]), se = map.project([be, bs]);
    s = await shoot({ x: nw.x - 1, y: nw.y - 1, w: se.x - nw.x + 2, h: se.y - nw.y + 2 }, 3200);
  } finally {
    map.jumpTo(before);
    ground.hold(false);
    map.setMaxBounds(panLimit);
  }
  await drawSheet(s, `ecoscapes-map-full-${stamp()}.png`);
}

/** The words under a finished map `w` wide, measured on `ctx` and laid out
 *  in thousandths of that width (u): the logo and title, each layer's key,
 *  the credits -- and how tall they come to. */
function sheetWords(ctx: CanvasRenderingContext2D, width: number) {
  const u = width / 1000;
  const font = (size: number, weight = 400) => (ctx.font = `${weight} ${size * u}px ${SAVE_FONT}`);
  const wrap = (text: string, w: number) => wrapText(ctx, text, w);

  // Each layer's key: its name, its words, and its ramp or its swatches, in
  // two columns when there is more than one, each to the shorter column.
  const shown = legendLayers().map((l) => ({ ...l, legend: pickedKey(l.id, l.legend) }));
  const gap = 30 * u, lh = 15 * u;
  const cols = shown.length > 1 ? 2 : 1;
  const colW = (width - gap * (cols - 1)) / cols;
  const catW = 150 * u;
  const blocks = shown.map((l) => {
    font(10.5);
    const about = l.about ? wrap(l.about, colW) : [];
    const cats = l.kind === 'categories' || l.legend.length === 1;
    const perRow = Math.max(1, Math.floor(colW / catW));
    const cellW = colW / perRow;
    const keyH = cats ? Math.ceil(l.legend.length / perRow) * 17 * u : 12 * u + 18 * u;
    return { l, about, cats, perRow, cellW, h: 20 * u + about.length * lh + 8 * u + keyH + 22 * u };
  });
  const colH = Array(cols).fill(0) as number[];
  const placed = blocks.map((b) => {
    const c = colH.indexOf(Math.min(...colH));
    const at = { ...b, col: c, y: colH[c] };
    colH[c] += b.h;
    return at;
  });
  font(10);
  const sources = wrap(credits(), width);
  const headH = 50 * u;
  const keysH = blocks.length ? 20 * u + Math.max(...colH) : 0;
  const footH = 24 * u + headH + 20 * u + keysH + 10 * u + sources.length * lh + 6 * u;
  return { u, font, shown, gap, lh, colW, blocks, placed, colH, sources, headH, footH };
}

/** A finished map: the picture framed, a north arrow and a scale on it, and
 *  under it the logo, the title with what is on, each layer's key and words,
 *  and the credits. */
async function drawSheet({ shot, crop, zoom, lat, bearing, pitch }: Shot, name: string) {
  const logo = await logoReady();
  const out = document.createElement('canvas');
  const ctx = out.getContext('2d')!;
  const { u, font, shown, gap, lh, colW, blocks, placed, colH, sources, headH, footH } = sheetWords(ctx, crop.w);
  const M = 36 * u;
  out.width = Math.round(crop.w + M * 2);
  out.height = Math.round(crop.h + M * 2 + footH);

  ctx.fillStyle = brandColour('bg');
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(shot, crop.x, crop.y, crop.w, crop.h, M, M, crop.w, crop.h);

  // North, top right, inside the edge -- turned with the map.
  const ax = M + crop.w - 44 * u, ay = M + 44 * u;
  ctx.fillStyle = brandRgba('bg', 0.75);
  ctx.beginPath();
  ctx.arc(ax, ay, 28 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate((-bearing * Math.PI) / 180);
  ctx.translate(-ax, -ay);
  ctx.fillStyle = brandColour('ink');
  ctx.beginPath();
  ctx.moveTo(ax, ay - 2 * u);
  ctx.lineTo(ax + 8 * u, ay + 21 * u);
  ctx.lineTo(ax, ay + 16 * u);
  ctx.lineTo(ax - 8 * u, ay + 21 * u);
  ctx.closePath();
  ctx.fill();
  font(12, 700);
  ctx.textAlign = 'center';
  ctx.fillText('N', ax, ay - 8 * u);
  ctx.textAlign = 'left';
  ctx.restore();

  // A scale, bottom left: a round distance near a fifth of the width. Not
  // on a tilted view, whose scale changes from the near edge to the far.
  if (pitch < 1) {
    drawScale(ctx, { lat, zoom, pxPerCss: shot.width / el.clientWidth, width: crop.w, x: M + 30 * u, y: M + crop.h - 30 * u, u, font });
  }

  // The head: the logo, and the title with what is on the map.
  let y = M + crop.h + 24 * u;
  const lw = logo.naturalWidth ? (logo.naturalWidth / logo.naturalHeight) * headH : 0;
  if (lw) ctx.drawImage(logo, M, y, lw, headH);
  ctx.fillStyle = brandColour('line');
  ctx.fillRect(M + lw + 20 * u, y + 4 * u, 1.5 * u, headH - 8 * u);
  const tx = M + lw + 40 * u;
  ctx.fillStyle = brandColour('ink');
  font(23, 650);
  ctx.fillText('Sea-to-Sky EcoScapes map', tx, y + 22 * u);
  ctx.fillStyle = brandColour('ink-dim');
  font(13);
  const sub = shown.length ? shown.map((l) => l.name).join(' · ') : 'The base map';
  let fitted = sub;
  while (ctx.measureText(fitted).width > M + crop.w - tx && fitted.length > 4) fitted = fitted.slice(0, -2);
  ctx.fillText(fitted === sub ? sub : `${fitted}…`, tx, y + 44 * u);

  // The keys.
  y += headH + 20 * u;
  if (blocks.length) {
    ctx.fillStyle = brandColour('line');
    ctx.fillRect(M, y, crop.w, 1.5 * u);
    y += 20 * u;
    for (const b of placed) {
      const bx = M + b.col * (colW + gap);
      let by = y + b.y;
      ctx.fillStyle = brandColour('ink');
      font(12, 650);
      ctx.fillText(b.l.name, bx, (by += 12 * u));
      font(10.5);
      ctx.fillStyle = brandColour('ink-dim');
      by += 8 * u;
      for (const row of b.about) ctx.fillText(row, bx, (by += lh));
      by += 8 * u;
      const key = b.l.legend;
      if (b.cats) {
        font(10.5);
        key.forEach((c, i) => {
          const cx = bx + (i % b.perRow) * b.cellW, cy = by + Math.floor(i / b.perRow) * 17 * u;
          ctx.fillStyle = c.colour;
          ctx.fillRect(cx, cy + 1 * u, 11 * u, 11 * u);
          ctx.fillStyle = '#c9d2cc';
          let t = c.label;
          while (ctx.measureText(t).width > b.cellW - 22 * u && t.length > 4) t = t.slice(0, -2);
          ctx.fillText(t === c.label ? t : `${t}…`, cx + 17 * u, cy + 10.5 * u);
        });
      } else if (key.length) {
        const rw = Math.min(colW, 320 * u), cw = rw / key.length;
        key.forEach((c, i) => {
          ctx.fillStyle = c.colour;
          ctx.fillRect(bx + i * cw, by, Math.ceil(cw), 12 * u);
        });
        font(10.5);
        ctx.fillStyle = brandColour('ink-dim');
        ctx.fillText(key[0].label, bx, by + 12 * u + 15 * u);
        ctx.textAlign = 'right';
        ctx.fillText(key.at(-1)!.label, bx + rw, by + 12 * u + 15 * u);
        ctx.textAlign = 'left';
      }
    }
    y += Math.max(...colH);
  }

  ctx.fillStyle = brandColour('line');
  ctx.fillRect(M, y, crop.w, 1.5 * u);
  y += 10 * u;
  font(10);
  ctx.fillStyle = '#7d8a83';
  for (const row of sources) ctx.fillText(row, M, (y += lh));
  download(name, out.toDataURL('image/png'));
  out.width = shot.width = 0;
}

/** Map: View's box, width over height: the whole picture comes out 4:5
 *  upright, so the map gets what the words under it leave -- less, the
 *  more layers are on (never under 45% of the width, when the picture is
 *  taller than 4:5 instead). */
const viewAspect = () => {
  const { footH } = sheetWords(document.createElement('canvas').getContext('2d')!, 1000);
  return 1000 / Math.max(450, ((1000 + 72) * 5) / 4 - 72 - footH);
};
/** Map: View -- the box framed on screen as a finished map (drawSheet),
 *  in 3D as it is if the map is tilted. */
async function saveMapView() {
  const box = recBox.getBoundingClientRect(), at0 = el.getBoundingClientRect();
  // The layers may have changed since the box was drawn: its height is
  // taken again, about its middle.
  const h = box.width / viewAspect();
  const s = await shoot({ x: box.left - at0.left, y: box.top - at0.top + (box.height - h) / 2, w: box.width, h }, 2400);
  await drawSheet(s, `ecoscapes-map-view-${stamp()}.png`);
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
const recStop = document.getElementById('rec-stop')!;
export const mapPage = el.closest('.map-page')!;
let recording = false;
let recCancel = false;
/** What the box is being framed for: the years' video, or Map: View. */
export let framing: 'years' | 'view' | null = null;
let boxAspect = 4 / 3;
const RECORD_HINT = 'Move the map to frame it: the box is what the video shows.';
const VIEW_HINT = 'Move the map to frame it: the box is the map in the picture.';

/** The largest box of its shape clear of the bar above and the controls
 *  round it -- and of the sun's bar, if it is out: stood under this one
 *  while framing, so both can be reached. */
const sunBarEl = document.getElementById('sun-bar')!;
const placeBox = () => {
  let top = 80;
  if (framing && !sunBarEl.hidden) {
    const under = rec.querySelector('.rec-bar')!.getBoundingClientRect().bottom - rec.getBoundingClientRect().top;
    sunBarEl.style.top = `${under + 8}px`;
    top = Math.max(top, under + 8 + sunBarEl.offsetHeight + 12);
  } else sunBarEl.style.top = '';
  const w = el.clientWidth - 2 * 80, h = el.clientHeight - top - 150;
  const bw = Math.min(w, h * boxAspect), bh = bw / boxAspect;
  Object.assign(recBox.style, { left: `${(el.clientWidth - bw) / 2}px`, top: `${top + (h - bh) / 2}px`, width: `${bw}px`, height: `${bh}px` });
};
function frameBox(kind: 'years' | 'view') {
  if (kind === 'years' && !years.active()) return;
  framing = kind;
  boxAspect = kind === 'years' ? 4 / 3 : viewAspect();
  // The view as it is, tilted and turned or not; flat, from straight above
  // with the ground raised, as Map: Full is.
  if (kind === 'view') ground.hold(true);
  recSay.textContent = kind === 'years' ? RECORD_HINT : VIEW_HINT;
  recGo.textContent = kind === 'years' ? 'Record' : 'Save';
  recGo.disabled = false;
  rec.hidden = false;
  mapPage.classList.add('rec-on');
  placeBox();
}
export const endFrame = () => {
  if (framing === 'view') ground.hold(false);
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
    await saveMapView();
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

async function recordYears() {
  const now = years.active();
  if (!now || recording) return;
  const s = now.series;
  const back = s.years.indexOf(now.year);
  const W = REC_W, H = (REC_W * 3) / 4;
  const mb = await import('mediabunny');
  if (!(await mb.canEncodeVideo('avc', { width: W, height: H, bitrate: mb.QUALITY_HIGH }))) {
    recSay.textContent = 'This browser cannot make videos. Chrome or Safari on a computer can.';
    return;
  }
  recording = true;
  recCancel = false;
  recGo.disabled = true;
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
  const logo = await logoReady();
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
      `#   ecosite/tools/encode-walkthrough.sh ~/Downloads/${name}.mp4 <slug> ${name}`,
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
      download(`${name}-base.jpg`, base.toDataURL('image/jpeg', 0.9));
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
