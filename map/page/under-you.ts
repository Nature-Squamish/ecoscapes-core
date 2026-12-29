// In short: What the layers say about the ground you're standing on, and the compass.
/** The Map's page, part 16 of 19: what is under you, and which way you face.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { probe } from './tools';
import * as maplibregl from 'maplibre-gl';
import { TileType, PMTiles } from 'pmtiles';
import { abs, esc } from '../../shared/lib/save';
import { ownColour } from '../../shared/lib/value-tiles';
import { grey } from '../../shared/lib/grey';
import { headingOf as compassHeading, ORIENTATION_EVENTS, hasCompassApi, needsTap, requestCompass } from '../../shared/lib/compass';
import { config, type Layer, type LngLat, protocol } from './setup';
import { archives, fewer, groupedClass, only, shownKey, specOf } from './colours';
import { partsHere } from '../../shared/lib/streams';
import { map } from './address';
import { byStack, heldOpacity, state } from './layers';
import { decoded, lensUi } from './lens';
import { dropOpened, glide, years } from './legend';
import { mode, setMode } from './follow';
import { cmpMulti, SLICES } from './compare';
import { here, inside, me, say, spoofing } from './here';
import { openCommentBox } from '../../shared/lib/comment-box';

// ---- What is under you ---------------------------------------------------
// Plain version: Reads the data under you or the pin, and says which class of
// each layer you're standing in.
// Read straight off each layer's own tiles: the pixel under you at the
// layer's deepest zoom. Nearest resampling and lossless tiles mean a
// painted pixel is exactly a pixel of the data, drawn in one of its
// legend's colours -- so the colour says which class you are in. It reads
// the file rather than the rendered map, so it answers the same whatever
// else is drawn over the layer.
//
// The tag names what is under you in the layers that are on, top of the
// stack first ("Grizzly bear: High"); with none on, there is no tag.
/** How many of the layers that are on the tag names at most. */
import { inspect } from './tools';
const HERE_MOST = 2;
const shortName = (l: Layer) => config.network.names[l.id] ?? l.name;


// PNG when a layer was built that way, WebP for the lossless-recompressed
// ones -- read off the archive's own header rather than assumed, so this
// keeps working whichever way a layer was last rebuilt.
const tileMime: Partial<Record<TileType, string>> = {
  [TileType.Png]: 'image/png',
  [TileType.Webp]: 'image/webp',
  [TileType.Jpeg]: 'image/jpeg',
  [TileType.Avif]: 'image/avif',
};

let decodeCanvas: HTMLCanvasElement | undefined;
/** A tile's values, a byte a pixel (red: a value tile is grey). WebP goes
 *  through grey(), decoded in code: Safari puts noise into canvas
 *  read-backs, which would name the wrong class. Other kinds use a canvas. */
const decode = async (data: ArrayBuffer, mime: string) => {
  if (mime === 'image/webp') {
    const pixels = await grey(new Blob([data], { type: mime }));
    return { pixels, size: Math.sqrt(pixels.length) };
  }
  // Exactly as stored: a value tile's bytes are numbers, not colours to correct.
  const bitmap = await createImageBitmap(new Blob([data], { type: mime }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  decodeCanvas ??= document.createElement('canvas');
  const canvas = decodeCanvas;
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const size = canvas.width;
  const rgba = ctx.getImageData(0, 0, size, canvas.height).data;
  // Emptied, so the one canvas holds no pixels between tiles.
  canvas.width = canvas.height = 0;
  const pixels = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < pixels.length; i++) pixels[i] = rgba[i * 4];
  return { pixels, size };
};

/** The layer's pixel at this point, [r, g, b, a], or null where it has
 *  nothing painted. */
const pixel = async (layer: Layer, [lng, lat]: LngLat) => {
  // A streamed layer: the part on top here, of those showing, as its colour.
  if (layer.stream) {
    const picked = only.get(layer.id);
    const top = (await partsHere(map, [layer.id], { src: layer.src, stream: layer.stream }, [lng, lat]))?.find((p) => !picked || picked.has(p.label));
    return top ? [...rgb(top.colour), 255] : null;
  }
  // A layer being looked at through time reads the year showing.
  const now = years.active();
  const year = now?.series.layer === layer.id ? now.year : undefined;
  const id = year ? `${layer.id}@${year}` : layer.id;
  let pm = archives.get(id);
  if (!pm) {
    // The map's own reader of that year's file, if it has one (it has read
    // its header and directories already); else a new one, shared with it.
    // The year's file, or the layer's own (its reader dropped after a failure).
    const url = abs(year ? now!.series.src.replace('{year}', String(year)) : layer.src);
    pm = protocol.get(url) ?? new PMTiles(url);
    if (!protocol.get(url)) protocol.add(pm);
    archives.set(id, pm);
  }
  const reader = pm;
  // A header that failed to come: this reader forgotten, so the next tap asks afresh.
  const h = await reader.getHeader().catch((err) => {
    if (archives.get(id) === reader) archives.delete(id);
    // And from the map's protocol too, or the same failed reader would be
    // handed back next time (this header was asked for directly, so the
    // mended protocol in shared/lib/pmtiles.ts never saw it fail).
    const src = (reader.source as { getKey?: () => string }).getKey?.();
    if (src && protocol.get(src) === reader) protocol.tiles.delete(src);
    throw err;
  });
  if (lng < h.minLon || lng > h.maxLon || lat < h.minLat || lat > h.maxLat) return null;
  const z = h.maxZoom;
  const n = 2 ** z;
  const fx = ((lng + 180) / 360) * n;
  const fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const x = Math.floor(fx);
  const y = Math.floor(fy);
  const key = `${z}/${x}/${y}`;
  let tile = decoded.get(id);
  if (tile?.key !== key) {
    const res = await pm.getZxy(z, x, y);
    // No tile at all: nothing of the layer anywhere in that square.
    const mime = tileMime[h.tileType] ?? 'image/png';
    tile = res ? { key, ...(await decode(res.data, mime)) } : { key, pixels: new Uint8Array(), size: 0 };
    decoded.set(id, tile);
  }
  if (!tile.size) return null;
  const px = Math.min(tile.size - 1, Math.floor((fx - x) * tile.size));
  const py = Math.min(tile.size - 1, Math.floor((fy - y) * tile.size));
  // The value there, as the colour its makers gave it: the classes are
  // keyed by those colours.
  const v = tile.pixels[py * tile.size + px];
  if (!v) return null;
  const own = ownColour(specOf(layer.id, !!year), v);
  return own[3] > 0 ? own : null;
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Which of the layer's legend entries a painted colour is: the nearest.
 *  A continuous ramp labels only its ends, so a colour between them reads
 *  as the nearer end ("towards High buffering"). */
const classOf = (layer: Layer, [r, g, b]: number[]) => {
  const key = layer.legend;
  if (!key.length) return null;
  let best = 0;
  let least = Infinity;
  key.forEach((k, i) => {
    const [kr, kg, kb] = rgb(k.colour);
    const d = (kr - r) ** 2 + (kg - g) ** 2 + (kb - b) ** 2;
    if (d < least) [best, least] = [i, d];
  });
  const label = key[best].label.trim();
  if (label) return { label, colour: key[best].colour, at: best };
  const end = best < key.length / 2 ? key[0] : key.at(-1)!;
  return { label: `towards ${end.label.trim().toLowerCase()}`, colour: key[best].colour, at: best };
};

/** One thing the tag names: a layer that is on and what class of it you
 *  are in, or (none on) a layer with words of its own that you are in. */
type Here = { layer: Layer; value?: string; colour: string; bare?: boolean };

// Fixes can land faster than tiles decode: only the latest one writes.
let asked = 0;
// What is under you, as of the latest fix.
let inLayers: Here[] = [];
export let tag: maplibregl.Marker | null = null;
export let tagShown = false;
let pendingKey: string | null = null;
// Set when what is being looked at changes -- a layer, the lens, the year --
// for the next reading: that is no walk across an edge, so taken at once.
export let lookChanged = false;
const keyOf = (hs: Here[]) => hs.map((h) => `${h.layer.id}=${h.value ?? ''}`).join();

export async function updateHere() {
  // At the inspector's pin while there is one; else where you are.
  const at = probe ?? here;
  const ask = ++asked;
  let now: Here[] = [];
  if (at && inside(at)) {
    // Top of the stack first: the layer drawn over the others is the one
    // named first.
    // Through time, a layer's classes are its years' (its `series`).
    // And the lens's layer, while it is out: looked through, it is being
    // looked at -- named first, as the legend puts it first.
    const through = years.active();
    const lensId = lensUi.showing();
    const on = byStack(
      config.layers
        .filter((l) => (state.get(l.id)!.on || l.id === lensId) && l.legend.length)
        .map((l) => (through?.series.layer === l.id ? { ...l, legend: through.series.legend } : l)),
    )
      // The legend's order, top of the map first, whatever is compared.
      .sort((a, b) => Number(b.id === lensId) - Number(a.id === lensId));
    if (on.length) {
      // A streamed layer's shapes can overlap (territories do): every part here is named, top first.
      let partRows = 0;
      const parts = await Promise.all(on.map((l) => (l.stream ? partsHere(map, [l.id], { src: l.src, stream: l.stream }, at).catch(() => undefined) : null)));
      // A streamed layer with no part here reads as nothing painted; one not read, as a failed read.
      const reads = await Promise.all(on.map((l, i) => (l.stream ? (parts[i] === undefined ? undefined : null) : pixel(l, at).catch(() => undefined))));
      on.forEach((l, i) => {
        const here = (parts[i] ?? []).filter((p) => !only.get(l.id) || only.get(l.id)!.has(p.label));
        if (l.stream && here.length) {
          const shown = shownKey(l.id, l.legend);
          // Named by the part alone (a Nation), not the layer's name over each.
          for (const p of here) now.push({ layer: { ...l, legend: shown }, value: p.name ?? p.label, colour: p.colour, bare: !p.name || l.stream.parts.length > 1 });
          partRows += here.length;
          return;
        }
        const px = reads[i];
        // A read that failed keeps the answer it had -- unless what is
        // looked at has just changed, when that answer may be another year's.
        if (px === undefined) {
          const had = !lookChanged && inLayers.find((h) => h.layer.id === l.id);
          if (had) now.push(had);
          return;
        }
        // Nothing painted is an answer too: no change, no record, not in it.
        // Read against every class, then named as its group if in groups.
        const c = px ? classOf(l, px) : { label: 'none here', colour: 'transparent' };
        if (c) {
          // Named as its group if in groups; swatched as the layer looks now.
          const shown = shownKey(l.id, l.legend);
          const g = px ? groupedClass(l.id, c) : c;
          const colour = !px ? c.colour : fewer.has(l.id) ? (shown.find((k) => k.label === g.label)?.colour ?? g.colour) : (shown['at' in c ? c.at : 0]?.colour ?? g.colour);
          now.push({ layer: { ...l, legend: shown }, value: g.label, colour });
        }
      });
      // A streamed layer's overlapping parts all count as shown, over the usual two.
      now = now.slice(0, cmpMulti ? SLICES : HERE_MOST + partRows);
    }
  }
  if (ask !== asked) return;
  const key = keyOf(now);
  const changed = key !== keyOf(inLayers);
  // Walking along an edge, fixes a few metres apart land either side of it.
  // A change is only taken once two readings in a row agree -- except the
  // first answer, and a placed (?at) position, which only reads once.
  if (changed && tagShown && !spoofing && !probe && !lookChanged && pendingKey !== key) {
    pendingKey = key;
    return;
  }
  pendingKey = null;
  lookChanged = false;
  inLayers = now;

  if (!at || !inLayers.length) {
    undock();
    tag?.remove();
    tag = null;
    tagShown = false;
    return;
  }
  if (!tag) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'here-tag';
    el.setAttribute('aria-expanded', 'false');
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      // Its cross: the pin and the card put away.
      if ((e.target as Element).closest('.ht-close')) {
        inspect(false);
        return;
      }
      // Add a comment: the box, for where the pin (or you) is, with the map as it is.
      if ((e.target as Element).closest('.ht-comment-btn')) {
        const at = probe ?? here;
        if (at && config.comments) commentHere(at, config.comments);
        return;
      }
      // Open, a layer in the list shows its words; anywhere else closes it.
      const row = (e.target as Element).closest<HTMLElement>('.ht-row');
      if (row && el.classList.contains('open')) {
        const id = row.dataset.layer!;
        pickRow(el, id);
        // And that map alone: the others at 0% while the card is open.
        if (state.get(id)?.on) alone(id);
        return;
      }
      openTag(!el.classList.contains('open'));
    });
    // Just above the dot, not over it -- the dot is what you are -- and
    // centred on it, since the map centres on you and there is room either
    // side for two names where there is not to one side.
    tag = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -16] });
  }
  const el = tag.getElement();
  // Over the pin it stands higher, clear of the pin's head.
  tag.setOffset([0, probe ? -44 : -16]);
  const forPin = !!probe;
  if (changed || !el.childElementCount || el.classList.contains('at-pin') !== forPin) {
    el.classList.toggle('at-pin', forPin);
    const words = (h: Here) => (h.value ? (h.bare ? h.value : `${shortName(h.layer)}: ${h.value}`) : h.layer.here!.label);
    // Closed, a small "What's here" button; opened, what is under you, a row
    // a layer, then each one's words (the list grew too big to sit open).
    el.innerHTML =
      (forPin ? `<span class="ht-close" role="button" tabindex="0" aria-label="Close and take the pin off" title="Close">×</span>` : '') +
      `<span class="ht-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg>What's here</span>` +
      `<span class="ht-rows">` +
      inLayers
      .map((h) => `<span class="ht-row" data-layer="${esc(h.layer.id)}"><i style="background:${esc(h.colour)}"></i>${h.value ? `<span>${h.bare ? '' : `${esc(shortName(h.layer))}: `}<b>${esc(h.value)}</b></span>` : esc(h.layer.here!.label)}</span>`)
      .join('') +
      `</span>` +
      more();
    if (el.dataset.sel) pickRow(el, el.dataset.sel);
    // More than two: a short list, a row each, not one long line.
    el.classList.toggle('many', inLayers.length > 2);
    el.setAttribute('aria-label', `What's here ${forPin ? 'at the pin' : 'where you are'}: ${inLayers.map(words).join('; ')}`);
  }
  tag.setLngLat(at);
  if (!tagShown) {
    tag.addTo(map);
    tagShown = true;
  }
  if (opening && probe) {
    opening = false;
    openTag(true, false);
  }
}
/** A click on the map: the card opens as soon as the spot has been read. */
let opening = false;
export const openWhenRead = () => {
  opening = true;
};
/** Asked again when the layers that are on change. After the script has
 *  run, so everything updateHere reads is set up. */
let hereQueued = false;
export const hereAgain = () => {
  lookChanged = true;
  if (hereQueued) return;
  hereQueued = true;
  queueMicrotask(() => {
    hereQueued = false;
    if (probe ?? here) updateHere();
  });
};

/** What the tag says when opened, under its names: each layer's own words
 *  about itself, and where its data is from. No key: a layer of many
 *  classes made the old card a wall of them. Its name over its words where
 *  the tag names more than one. */
// What each map's opacity was before one was looked at alone, put back when the card closes.
let before: Map<string, number> | null = null;
const alone = (id: string) => {
  const on = config.layers.filter((l) => state.get(l.id)!.on);
  before ??= new Map(on.map((l) => [l.id, state.get(l.id)!.opacity]));
  for (const [k, v] of before) heldOpacity.set(k, v);
  glide(new Map(on.map((l) => [l.id, l.id === id ? before!.get(l.id) || 1 : 0])));
};
const putBack = () => {
  if (!before) return;
  const was = before;
  before = null;
  heldOpacity.clear();
  glide(new Map([...was].filter(([id]) => state.get(id)?.on)));
};
/** The layer whose words show beside the list: the one picked, else the first. */
const pickRow = (el: HTMLElement, id?: string) => {
  const ids = [...el.querySelectorAll<HTMLElement>('.ht-row')].map((r) => r.dataset.layer!);
  const sel = id && ids.includes(id) ? id : ids[0];
  el.dataset.sel = sel;
  el.querySelectorAll<HTMLElement>('.ht-row, .ht-sec').forEach((n) => n.classList.toggle('sel', n.dataset.layer === sel));
};
/** Under the values: where they're from, and Add a comment. */
const more = () => {
  const sources = [...new Set(inLayers.map((h) => h.layer.source).filter(Boolean) as string[])];
  const comment = config.comments ? `<button type="button" class="ht-comment-btn">Add a comment</button>` : '';
  const src = sources.length ? `<span class="ht-src">Data: ${esc(sources.join('; '))}</span>` : '';
  return src || comment ? `<span class="ht-more"><span class="ht-more-in">${src}${comment}</span></span>` : '';
};
/** The comment box for a place, with the layers on (and the year one is at), the camera and the address. */
export function commentHere(at: LngLat, c: NonNullable<typeof config.comments>) {
  const through = years.active();
  const ctr = map.getCenter();
  openCommentBox(c.url, c.contact, {
    lng: at[0], lat: at[1], url: location.href, mode: 'map',
    camera: { lng: ctr.lng, lat: ctr.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() },
    layers: config.layers.filter((l) => state.get(l.id)?.on).map((l) => ({ id: l.id, year: through?.series.layer === l.id ? through.year : undefined })),
    viewport: [innerWidth, innerHeight],
  });
}

/** The tag opened up, or closed again. Opened, its names stay at the top
 *  and its words slide out under them, the whole growing up over the dot or
 *  pin; where that would run off the top of the map, the
 *  map moves down to make room. */
const still = matchMedia('(prefers-reduced-motion: reduce)');
/** A phone: the card hangs from the tab bar (the style in MapPage.astro), with the control column folded away. */
const onPhone = matchMedia('(max-width: 56.24rem)');
/** A wide screen: the card opened is a small one under the legend, above the
 *  buttons at the foot, the legend shortened by its height (MapPage.astro). */
const wide = matchMedia('(min-width: 56.25rem) and (min-height: 30.01rem)');
const page = document.querySelector<HTMLElement>('.map-page')!;
const fit = () => {
  const el = tag?.getElement();
  if (!el?.classList.contains('docked')) return;
  const foot = document.querySelector('.foot-left')?.getBoundingClientRect();
  el.style.setProperty('--dock-bottom', `${foot?.height ? innerHeight - foot.top + 10 : 16}px`);
  page.style.setProperty('--here-h', `${el.offsetHeight + 10}px`);
};
const sized = new ResizeObserver(fit);
addEventListener('resize', () => (wide.matches ? fit() : openTag(false)));
const undock = () => {
  tag?.getElement().classList.remove('docked');
  page.style.removeProperty('--here-h');
  sized.disconnect();
};
export const openTag = (on: boolean, look = true) => {
  if (!tag) return;
  const el = tag.getElement();
  if (el.classList.contains('open') === on) return;
  // The box goes from the size it was to the size it is now, smoothly, rather
  // than jumping there: measured either side of the change, then run between.
  const from = el.getBoundingClientRect();
  el.getAnimations().forEach((a) => a.cancel());
  el.classList.toggle('open', on);
  el.setAttribute('aria-expanded', String(on));
  if (on && wide.matches) {
    el.classList.add('docked');
    sized.observe(el);
    fit();
  } else undock();
  if (onPhone.matches) {
    if (on) dropOpened('here');
    document.dispatchEvent(new CustomEvent('side-fold', { detail: on }));
  }
  if (!on) putBack();
  // Opened: the top layer (the first row) shows alone, until another is picked.
  else if (look) {
    pickRow(el);
    const sel = el.dataset.sel;
    if (sel && state.get(sel)?.on) alone(sel);
  }
  const to = el.getBoundingClientRect();
  if (!still.matches && !onPhone.matches && !wide.matches) {
    const size = (r: DOMRect, open: boolean) => ({ width: `${r.width}px`, height: `${r.height}px`, borderRadius: open ? '12px' : `${r.height / 2}px` });
    el.animate([size(from, !on), size(to, on)], { duration: 300, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
  }
  if (!on || onPhone.matches || wide.matches) return;
  // Clear of the Legend's bar along the top, as well as the map's edge.
  const room = to.top - map.getContainer().getBoundingClientRect().top - 72;
  // And clear of the legend on its left and the controls on its right.
  const legend = document.querySelector<HTMLElement>('.legend');
  const lr = legend && !legend.hidden && innerWidth >= 900 ? legend.getBoundingClientRect().right + 12 : 12;
  const rr = innerWidth - 76;
  const dx = to.left < lr ? lr - to.left : to.right > rr ? rr - to.right : 0;
  if (room < 0 || dx) map.panBy([-dx, Math.min(room, 0)], { duration: 300 });
};
map.on('click', () => openTag(false));
// A phone: another of the bar's drop-downs, or any tab, puts the card away.
document.addEventListener('drop-opened', (e) => (e as CustomEvent).detail !== 'here' && openTag(false));
document.querySelectorAll('#view-tabs [data-tab]').forEach((t) => t.addEventListener('click', () => openTag(false)));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') openTag(false);
});

// ---- Which way you face --------------------------------------------------
// Plain version: The cone on your dot that points the way your phone faces,
// from the compass.
// The phone's compass turns a cone on your dot. As on the panorama: iOS
// gives a true heading as webkitCompassHeading on the ordinary event;
// Android gives a magnetic one as the alpha of an absolute event, counted
// the other way round, which is turned and pulled onto true north here. iOS
// only hands it over after a tap, which is the tap on the locate button that
// turns the compass on -- iOS asks there, the first time. It runs only in
// that mode. Without a compass, walking, the direction of travel from GPS
// stands in.
let compassOn = false;
let compassSeen = false;
let asking = false;
let shown: number | null = null;
let target: number | null = null;
let frame = 0;

// Shared with the panorama (shared/lib/compass.ts).
const headingOf = (e: any) => compassHeading(e, config.declination);

// Eased toward each reading, the short way round, so the cone swings
// rather than twitching with every jitter of the sensor.
const step = () => {
  frame = 0;
  if (target === null || !me) return;
  if (shown === null) shown = target;
  else {
    const d = ((target - shown + 540) % 360) - 180;
    shown = (((shown + d * 0.3) % 360) + 360) % 360;
    if (Math.abs(d) > 0.5) frame = requestAnimationFrame(step);
  }
  const wrap = me.getElement();
  wrap.classList.add('facing');
  wrap.style.setProperty('--heading', `${shown - map.getBearing()}deg`);
};
function face(h: number) {
  target = h;
  if (!frame) frame = requestAnimationFrame(step);
}
export function gpsHeading(h: number) {
  if (!compassSeen) face(h);
}
const onOrientation = (e: Event) => {
  const h = headingOf(e);
  if (h === null) return;
  compassSeen = true;
  face(h);
};
const listen = () => {
  if (compassOn) return;
  compassOn = true;
  for (const type of ORIENTATION_EVENTS) addEventListener(type, onOrientation);
};
export async function startCompass() {
  if (compassOn || asking) return;
  if (!hasCompassApi()) {
    say('This device has no compass to use, so the map follows you without it.');
    setMode('track');
    return;
  }
  asking = needsTap();
  const allowed = await requestCompass();
  asking = false;
  if (!allowed) {
    say('Compass access was not allowed, so the map follows you without it.');
    setMode('track');
    return;
  }
  // Turned off again while iOS was asking.
  if (mode === 'compass') listen();
}
export function stopCompass() {
  if (compassOn) {
    for (const type of ORIENTATION_EVENTS) removeEventListener(type, onOrientation);
    compassOn = false;
  }
  compassSeen = false;
  target = shown = null;
  me?.getElement().classList.remove('facing');
}

// Set from other modules (an import can be read, not written to).
export const setTag = (v: typeof tag) => (tag = v);
export const setTagShown = (v: typeof tagShown) => (tagShown = v);
export const setLookChanged = (v: typeof lookChanged) => (lookChanged = v);
