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
import { archives, fewer, groupedClass, shownKey, specOf } from './colours';
import { map } from './address';
import { byStack, state } from './layers';
import { decoded, lensUi } from './lens';
import { body, closeSheet, openSheet, sheetFor, years } from './legend';
import { mode, setFollowing, setMode } from './follow';
import { cmpMulti, SLICES } from './compare';
import { reveal } from './landing';
import { here, inside, me, say, spoofing } from './here';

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
  // A layer being looked at through time reads the year showing.
  const now = years.active();
  const year = now?.series.layer === layer.id ? now.year : undefined;
  const id = year ? `${layer.id}@${year}` : layer.id;
  let pm = archives.get(id);
  if (!pm) {
    pm = new PMTiles(abs(now!.series.src.replace('{year}', String(year))));
    protocol.add(pm);
    archives.set(id, pm);
  }
  const h = await pm.getHeader();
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
type Here = { layer: Layer; value?: string; colour: string };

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
      .sort((a, b) => Number(b.id === lensId) - Number(a.id === lensId))
      // Three or more compared: each of them, in the compare's order --
      // home, then the rest as they were put on -- as the slices are.
      .sort((a, b) => (cmpMulti ? cmpMulti.indexOf(a.id) - cmpMulti.indexOf(b.id) : 0));
    if (on.length) {
      const reads = await Promise.all(on.map((l) => pixel(l, at).catch(() => undefined)));
      on.forEach((l, i) => {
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
      now = now.slice(0, cmpMulti ? SLICES : HERE_MOST);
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
    tag?.remove();
    tag = null;
    tagShown = false;
    if (sheetFor === 'here') closeSheet();
    return;
  }
  if (!tag) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'here-tag';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (sheetFor === 'here') return closeSheet();
      showHere();
      // Opening what is under you is looking at where you are: follow.
      // At the pin, the pin is shown instead, and you are not followed.
      if (probe) return reveal(probe);
      setFollowing(true);
      if (here) reveal(here);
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
    const words = (h: Here) => (h.value ? `${shortName(h.layer)}: ${h.value}` : h.layer.here!.label);
    el.innerHTML =
      `<svg class="ht-pin" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 22s7-6 7-12a7 7 0 10-14 0c0 6 7 12 7 12z" /></svg>` +
      inLayers
      .map((h) => `<span class="ht-row"><i style="background:${esc(h.colour)}"></i>${h.value ? `<span>${esc(shortName(h.layer))}: <b>${esc(h.value)}</b></span>` : esc(h.layer.here!.label)}</span>`)
      .join('<span class="sep">·</span>');
    // More than two: a short list, a row each, not one long line.
    el.classList.toggle('many', inLayers.length > 2);
    el.setAttribute('aria-label', `${forPin ? 'At the pin' : 'Where you are'}: ${inLayers.map(words).join('; ')}`);
    if (sheetFor === 'here') showHere();
  }
  tag.setLngLat(at);
  if (!tagShown) {
    tag.addTo(map);
    tagShown = true;
  }
}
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

/** The card: what is under you. For a layer that is on, its class here and
 *  its key with that class marked, and the layer's own words if it has
 *  them; for a layer with words of its own, those. More than one, a pill
 *  for each, switching between them. */
const showHere = (open = 0) => {
  const tabs = inLayers.length > 1;
  const one = inLayers[0];
  const headline = tabs
    ? probe
      ? 'At the pin'
      : 'What is under you'
    : one.value
      ? `${one.layer.name}: ${one.value}`
      : `${probe ? 'The pin is in' : "You're in"} ${one.layer.here!.what}`;
  const panel = (h: Here) => {
    const l = h.layer;
    const key = h.value
      ? `<div class="here-key">` +
        l.legend
          // A continuous ramp's unlabelled steps left out, unless you are on one.
          .filter((k) => k.label.trim() || k.colour === h.colour)
          .map((k) => `<span${k.colour === h.colour ? ' class="on"' : ''}><i style="background:${esc(k.colour)}"></i>${esc(k.label.trim() || h.value!)}</span>`)
          .join('') +
        `</div>`
      : '';
    // A layer's own words, where it has them: painted under you is in it.
    const words = l.here ?? null;
    return (
      (h.value && tabs ? `<p class="here-value"><b>${esc(h.value)}</b></p>` : '') +
      (h.value && l.about ? `<p>${esc(l.about)}</p>` : '') +
      key +
      (words ? `<p>${esc(words.body)}</p>` : '') +
      (words?.look?.length
        ? `<h3 class="look-title">Things to look for</h3><ul class="look">` + words.look.map((t) => `<li>${esc(t)}</li>`).join('') + `</ul>`
        : '') +
      (l.source ? `<p class="dim">${esc(l.source)}</p>` : '')
    );
  };
  openSheet(
    'here',
    `<p class="eyebrow">${probe ? 'Pin location' : 'Where you are'}</p>` +
      `<h2 id="sheet-title">${tabs ? '' : `<span class="here-swatch" style="background:${esc(one.colour)}"></span>`}${esc(headline)}</h2>` +
      (tabs
        ? `<div class="pills" role="tablist" aria-label="What is under you">` +
          inLayers
            .map(
              (h, i) =>
                `<button type="button" role="tab" id="here-tab-${i}" aria-controls="here-panel-${i}" aria-selected="${i === open}" tabindex="${i === open ? 0 : -1}">` +
                `<i style="background:${esc(h.colour)}"></i>${esc(h.value ? shortName(h.layer) : h.layer.here!.label)}</button>`,
            )
            .join('') +
          `</div>`
        : '') +
      // Stacked in one cell, the unselected ones invisible rather than
      // gone: the card is always as tall as its tallest panel, so switching
      // pills never makes it jump.
      `<div class="here-panels">` +
      inLayers
        .map(
          (h, i) =>
            `<div${tabs ? ` role="tabpanel" id="here-panel-${i}" aria-labelledby="here-tab-${i}"` : ''}${i === open ? '' : ' data-off'}>` +
            panel(h) +
            `</div>`,
        )
        .join('') +
      `</div>`,
  );
  if (!tabs) return;
  const tabEls = [...body.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const select = (i: number) => {
    tabEls.forEach((t, j) => {
      t.setAttribute('aria-selected', String(i === j));
      t.tabIndex = i === j ? 0 : -1;
      document.getElementById(`here-panel-${j}`)!.toggleAttribute('data-off', i !== j);
    });
  };
  tabEls.forEach((t, i) => {
    t.addEventListener('click', () => select(i));
    // Arrow keys move between tabs, as a tab list should.
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const j = (i + (e.key === 'ArrowRight' ? 1 : tabEls.length - 1)) % tabEls.length;
      select(j);
      tabEls[j].focus();
    });
  });
};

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
