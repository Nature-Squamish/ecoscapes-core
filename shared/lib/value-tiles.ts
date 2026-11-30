// In short: Sets up how a layer's data gets turned into colours, for every page that
// draws a layer.
/** Colouring value tiles, for every page that draws a layer's own file.
 *
 *  A layer's file holds values, never colours (shared/README.md):
 *  a byte a pixel, 0 no data, 1..255 a value from the layer's `lo` to its
 *  `hi` -- or, for a layer's years (and a layer that is only its years), its
 *  place in the legend, 1 the first entry. A page colours the tiles as they
 *  come in, in workers (paint-worker.ts), through a table of 256 colours it
 *  works out: the layer's own, as its makers drew it (`colours` in
 *  <portal>/layers.json), or whatever else the page offers (/map/'s
 *  themes and fewer colours).
 *
 *  Each way of colouring a file is its own source URL,
 *  pmvalue://<file>#<look> -- a scheme as long as pmtiles://, which the
 *  PMTiles protocol counts on -- so a change of look reloads just that
 *  layer's tiles, and the tile cache keeps each look apart. */
import type { Protocol } from 'pmtiles';
import { COLOUR_SETS, PALETTES, splitLook } from './palettes';
import { mercX, mercY } from './mercator';
import type { Smoothing } from './smooth';

/** How a file's bytes read: from `lo` to `hi`, or places in its legend. */
export type Enc = { lo: number; hi: number; index?: boolean };
export type Key = { colour: string; label: string }[];
/** What a file is: its legend, how its bytes read, its makers' colours, and
 *  the codes its values stand for, where they are codes (`labels` in
 *  <portal>/layers.json). */
export type Spec = { legend: Key; enc: Enc; colours?: [number, string][]; labels?: { value: number; label: string }[] };

export const rgba = (hex: string) => {
  let h = hex.replace('#', '');
  if (h.length <= 4) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255));
};
export const toHex = (c: number[]) => `#${c.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

/** A value's colour through [value, colour] stops, as gdaldem color-relief
 *  drew the old coloured tiles: in a straight line between stops, the end
 *  colours past them. */
export const along = (stops: [number, string][], v: number) => {
  if (v <= stops[0][0]) return rgba(stops[0][1]);
  for (let k = 1; k < stops.length; k++) {
    const [v1, c1] = stops[k];
    if (v <= v1) {
      const [v0, c0] = stops[k - 1];
      const t = v1 === v0 ? 0 : (v - v0) / (v1 - v0);
      const [a, b] = [rgba(c0), rgba(c1)];
      return a.map((x, i) => x + (b[i] - x) * t);
    }
  }
  return rgba(stops.at(-1)![1]);
};

/** A ramp of RGB stops (shared/lib/palettes.ts) at `t`, 0 to 1. */
export const rampAt = (stops: number[][], t: number) => {
  const f = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const k = Math.min(stops.length - 2, Math.floor(f));
  return [...stops[k].map((x, i) => x + (stops[k + 1][i] - x) * (f - k)), 255];
};

/** A grey ramp, for a file with no colours of its own and no legend. */
const GREY = [
  [40, 40, 40],
  [230, 230, 230],
];

/** A layer of codes' colour for each code, from its stops. A style lists its
 *  codes by name, not by number, so the stops can come in any order. */
const codeColours = new WeakMap<object, Map<number, string>>();
const colourOfCode = (s: Spec, code: number) => {
  const key = s.colours!;
  if (!codeColours.has(key)) codeColours.set(key, new Map(s.colours!.map(([v, c]) => [v, c])));
  return codeColours.get(key)!.get(code);
};

/** A byte's colour as the layer's makers drew it. For a layer of codes, the
 *  colour of the code nearest its value: one code's colour, never a blend of
 *  two, whatever order the stops are in. */
export const ownColour = (s: Spec, b: number) => {
  if (!b) return [0, 0, 0, 0];
  if (s.enc.index) return s.legend[b - 1] ? rgba(s.legend[b - 1].colour) : [0, 0, 0, 0];
  const v = s.enc.lo + ((b - 1) / 254) * (s.enc.hi - s.enc.lo);
  if (s.colours && s.labels?.length) {
    let near = s.labels[0].value;
    for (const x of s.labels) if (Math.abs(x.value - v) < Math.abs(near - v)) near = x.value;
    const c = colourOfCode(s, near);
    if (c) return rgba(c);
  }
  return s.colours ? along(s.colours, v) : rampAt(GREY, (b - 1) / 254);
};

/** The makers' colours as runs of one colour, [from, to] in value, one for
 *  each legend entry and in its colour -- or null where they are not that
 *  (a ramp, or runs that do not line up with the legend). */
const runsCache = new WeakMap<object, [number, number][] | null>();
const runsOf = (s: Spec) => {
  if (!s.colours?.length) return null;
  const key = s.colours;
  if (!runsCache.has(key)) {
    const runs: { lo: number; hi: number; colour: string }[] = [];
    for (const [v, c] of s.colours) {
      const last = runs.at(-1);
      if (last && last.colour.toLowerCase() === c.toLowerCase()) last.hi = v;
      else runs.push({ lo: v, hi: v, colour: c });
    }
    const fits = runs.length === s.legend.length && runs.every((r, i) => toHex(rgba(r.colour)) === toHex(rgba(s.legend[i].colour)));
    runsCache.set(key, fits ? runs.map((r) => [r.lo, r.hi]) : null);
  }
  return runsCache.get(key)!;
};

/** For a layer of codes: each code's entry in the legend, found by its name
 *  (-1 for a code the legend leaves out, a "None"), in the order of `labels`.
 *  The two lists needn't be in the same order -- protected areas' codes run
 *  IV, Ib, OECM..., its legend Ia, Ib, II... -- so a code's place in one is
 *  never its place in the other. Null where the layer has no codes, or its
 *  legend names something its codes don't (shared/tools/check-data.mjs stops
 *  the build on that). */
const codesOf = (s: Spec) => {
  if (!s.labels?.length || s.enc.index) return null;
  const names = s.labels.map((x) => x.label);
  if (!s.legend.every((k) => names.includes(k.label))) return null;
  return names.map((n) => s.legend.findIndex((k) => k.label === n));
};

/** Which legend entry a byte is: its place; or, for a layer of codes, the
 *  entry named as its code is; or the entry nearest its own colour. -1 for a
 *  byte drawn clear. */
export const entryOf = (s: Spec, b: number, own = ownColour(s, b)) => {
  if (s.enc.index) return b - 1;
  if (!own[3] || !s.legend.length) return -1;
  // By its code, where the layer has them: two entries can share a colour
  // (protected areas' Ia and Ib, its OECMs and category V; conservation
  // areas' winter range and Key Biodiversity Areas), which the colour alone
  // cannot tell apart.
  const codes = codesOf(s);
  if (codes) {
    const v = s.enc.lo + ((b - 1) / 254) * (s.enc.hi - s.enc.lo);
    let best = 0;
    s.labels!.forEach((x, i) => Math.abs(x.value - v) < Math.abs(s.labels![best].value - v) && (best = i));
    return codes[best];
  }
  // By its value, where the makers' colours are one run of stops for each
  // entry in turn: two entries can share a colour (land cover's snow and
  // towns are both white), which the colour alone cannot tell apart.
  const runs = runsOf(s);
  if (runs) {
    const v = s.enc.lo + ((b - 1) / 254) * (s.enc.hi - s.enc.lo);
    let best = 0;
    let least = Infinity;
    runs.forEach(([lo, hi], i) => {
      const d = v < lo ? lo - v : v > hi ? v - hi : 0;
      if (d < least) [best, least] = [i, d];
    });
    return best;
  }
  let best = 0;
  let least = Infinity;
  s.legend.forEach((k, i) => {
    const c = rgba(k.colour);
    const d = (c[0] - own[0]) ** 2 + (c[1] - own[1]) ** 2 + (c[2] - own[2]) ** 2;
    if (d < least) [best, least] = [i, d];
  });
  return best;
};

/** A file's table in its makers' own colours. */
export function ownTable(s: Spec) {
  const t = new Uint8ClampedArray(256 * 4);
  for (let b = 1; b < 256; b++) t.set(ownColour(s, b).map(Math.round), b * 4);
  return t;
}

/** A theme's colour for the k-th of n legend entries (palettes.ts): a set's
 *  colours in turn, or that place along a ramp -- for a continuous layer,
 *  its byte's own place along it. Any theme suits any layer: a set tells
 *  ordered classes apart, a ramp orders categories as their legend lists
 *  them. */
export function themeColour(kind: string, s: Spec, look: string, k: number, n: number, b?: number) {
  // Inverted: the scheme run the other way (palettes.ts).
  const { id: theme, inverted } = splitLook(look);
  const set = COLOUR_SETS.find((x) => x.id === theme);
  if (set) {
    const j = inverted ? set.colours.length - 1 - (Math.max(0, k) % set.colours.length) : Math.max(0, k);
    return rgba(set.colours[j % set.colours.length]);
  }
  const r = PALETTES.find((x) => x.id === theme) ?? PALETTES[0];
  const smooth = b !== undefined && kind === 'continuous' && !s.enc.index;
  const t = smooth ? (b! - 1) / 254 : n > 1 ? k / (n - 1) : 1;
  return rampAt(r.stops, inverted ? 1 - t : t);
}

/** A file's table in a theme rather than its makers' colours: each value as
 *  its legend entry's colour in the theme, clear where its makers drew it
 *  clear. */
export function themeTable(kind: string, s: Spec, theme: string) {
  const t = new Uint8ClampedArray(256 * 4);
  for (let b = 1; b < 256; b++) {
    const own = ownColour(s, b);
    if (!own[3]) continue;
    const c = themeColour(kind, s, theme, entryOf(s, b, own), s.legend.length, b);
    t.set([c[0], c[1], c[2], own[3]].map(Math.round), b * 4);
  }
  return t;
}

/** The pmvalue:// protocol, its tiles read by the page's PMTiles protocol and
 *  coloured through `tableOf(<file>#<look>)`, which the page fills as it
 *  makes each source's URL. */
export function valueProtocol(
  protocol: Protocol,
  tableOf: (key: string) => Uint8ClampedArray | undefined,
  smoothingFor: (key: string) => Smoothing | undefined = () => undefined,
) {
  // Two painters, taking tiles in turn; each is sent a table once.
  const painters = [0, 1].map(() => new Worker(new URL('./paint-worker.ts', import.meta.url), { type: 'module' }));
  const sentTo = painters.map(() => new Set<string>());
  const waiting = new Map<number, { done: (b: ImageBitmap) => void; fail: (e: Error) => void }>();
  let asks = 0;
  painters.forEach(
    (w) =>
      (w.onmessage = (e: MessageEvent<{ id: number; pixels?: ArrayBuffer; width?: number; height?: number; error?: string }>) => {
        const p = waiting.get(e.data.id);
        waiting.delete(e.data.id);
        const { pixels, width, height } = e.data;
        // The image made here from the painted pixels (see paint-worker.ts).
        if (pixels && width && height) createImageBitmap(new ImageData(new Uint8ClampedArray(pixels), width, height)).then((b) => p?.done(b), (err) => p?.fail(err));
        else p?.fail(new Error(e.data.error));
      }),
  );
  // A painter that dies (its script not loaded, out of memory) answers
  // nothing again: its tiles waiting are failed, not left loading for ever,
  // and the next go to the other one (or fail at once, both gone).
  const dead = painters.map(() => false);
  const whose = new Map<number, number>();
  painters.forEach(
    (w, k) =>
      (w.onerror = w.onmessageerror = () => {
        dead[k] = true;
        for (const [id, p] of waiting) if (whose.get(id) === k) (waiting.delete(id), whose.delete(id), p.fail(new Error('The tile painter stopped')));
      }),
  );
  const paint = (data: Uint8Array, key: string, smooth?: Smoothing, part?: { f: number; x: number; y: number }) =>
    new Promise<ImageBitmap>((done, fail) => {
      const id = ++asks;
      let k = id % painters.length;
      if (dead[k]) k = dead.indexOf(false);
      if (k < 0) return fail(new Error('The tile painter stopped'));
      const t = sentTo[k].has(key) ? undefined : tableOf(key);
      // Checked before it's waited on, or the failure is a waiting entry kept for ever.
      if (!sentTo[k].has(key) && !t) return fail(new Error(`no colours for ${key}`));
      waiting.set(id, { done: (b) => (whose.delete(id), done(b)), fail: (e) => (whose.delete(id), fail(e)) });
      whose.set(id, k);
      sentTo[k].add(key);
      // The tile's own bytes, handed over rather than copied.
      const buf = (data.byteOffset === 0 && data.buffer.byteLength === data.byteLength ? data.buffer : data.slice().buffer) as ArrayBuffer;
      painters[k].postMessage({ id, data: buf, key, table: t, smooth, part }, [buf]);
    });
  // Each tile's bytes, kept once fetched (the latest last), so a layer seen
  // again, or fetched ahead of need (warm), comes from here rather than the
  // network; painting them again is the quick part. The bytes are small (a
  // few kB a tile), so a good many are kept; the oldest go first.
  const KEEP = 3000;
  /** And no more than this many bytes held (a continuous layer's tiles are
   *  tens of kB each, not the few of a class layer's). */
  const KEEP_BYTES = 64e6;
  const sizes = new Map<string, number>();
  let held = 0;
  const forget = (key: string) => {
    fetched.delete(key);
    held -= sizes.get(key) ?? 0;
    sizes.delete(key);
  };
  // Each file's deepest zoom, from its description (asked for before its tiles).
  const deepestOf = new Map<string, number>();
  // Smoothed, how many zooms past it the map asks for (smooth.ts).
  const DEEPER = 2;
  const fetched = new Map<string, Promise<Uint8Array | null>>();
  const bytes = (file: string, zxy: string) => {
    const key = file + zxy;
    const hit = fetched.get(key);
    if (hit) {
      fetched.delete(key);
      fetched.set(key, hit);
      return hit;
    }
    // Fetched without the asker's abort: a tile half-way in is worth keeping
    // for the next time, even if the map has moved on.
    const p = protocol
      .tilev4({ url: `pmtiles://${file}${zxy}`, type: 'arrayBuffer' } as Parameters<Protocol['tilev4']>[0], new AbortController())
      .then((res) => {
        const data = res.data as Uint8Array | ArrayBuffer | null;
        const out = data && data.byteLength ? (data instanceof Uint8Array ? data : new Uint8Array(data)) : null; // not copied again
        if (out && fetched.get(key) === p) {
          sizes.set(key, out.byteLength);
          held += out.byteLength;
          while (held > KEEP_BYTES && fetched.size > 1) forget(fetched.keys().next().value!);
        }
        return out;
      });
    // Only if it's still this fetch kept: a newer one in its place (this one
    // dropped and asked for again) has its own size counted.
    p.catch(() => fetched.get(key) === p && forget(key));
    fetched.set(key, p);
    while (fetched.size > KEEP) forget(fetched.keys().next().value!);
    return p;
  };
  const handle = async (params: { url: string; type?: string }, ac?: AbortController) => {
    const m = params.url.match(/^pmvalue:\/\/(.+?)#([^/]+)((?:\/\d+){3})?$/);
    if (!m) throw new Error(`not a layer's address: ${params.url}`);
    const [, file, look, zxy] = m;
    if (params.type === 'json') {
      // The file's own description, its tiles sent back here in this look.
      const res = await protocol.tilev4({ ...params, url: `pmtiles://${file}` } as Parameters<Protocol['tilev4']>[0], ac ?? new AbortController());
      const deepest = (res.data as { maxzoom?: number }).maxzoom;
      if (deepest !== undefined) deepestOf.set(file, deepest);
      // Smoothed, the map asks for zooms past the file's own, each drawn
      // finer from a part of its tile there.
      const more = deepest !== undefined && smoothingFor(`${file}#${look}`) ? { maxzoom: deepest + DEEPER } : {};
      return { data: { ...(res.data as object), ...more, tiles: [`pmvalue://${file}#${look}/{z}/{x}/{y}`] } };
    }
    const key = `${file}#${look}`;
    const [z, x, y] = zxy.split('/').slice(1).map(Number);
    const deepest = deepestOf.get(file);
    const smooth = deepest !== undefined && z >= deepest ? smoothingFor(key) : undefined;
    // Past the file's own zooms: its tile there, and which part of it this is.
    const dz = deepest !== undefined && z > deepest ? z - deepest : 0;
    // Let go the moment the map gives up on it, not when its bytes arrive:
    // MapLibre frees the tile's place in its shared queue (16 a page, for
    // every raster on every map) only when this answers, so a tile left
    // waiting after a fast zoom or a fly holds back the new view's. The
    // fetch itself goes on, for the cache.
    const aborted = new Promise<never>((_, no) => {
      if (!ac) return;
      const stop = () => no(new DOMException('aborted', 'AbortError'));
      if (ac.signal.aborted) stop();
      else ac.signal.addEventListener('abort', stop, { once: true });
    });
    aborted.catch(() => {});
    const data = await Promise.race([bytes(file, dz ? `/${deepest}/${x >> dz}/${y >> dz}` : zxy), aborted]);
    if (ac?.signal.aborted) throw new DOMException('aborted', 'AbortError');
    // A copy to paint: the kept bytes stay here, the painter takes its own.
    // No tile there (the edge of the study area): no data, as PMTiles itself
    // answers, which the map takes as nothing to draw. An empty buffer instead
    // is an image that fails to decode -- an error a tile, and in Safari slow
    // enough to hold the next layer back until its fallback.
    if (!data) return { data: null };
    // From the file's deepest zoom in, where the page asks for it (the Map's
    // S), drawn smoothed and finer: 2x there, then 4x and 8x for a quarter and
    // a sixteenth of its tile, a zoom and two deeper (smooth.ts).
    if (!smooth) return { data: await paint(data.slice(), key) };
    const n = 1 << dz;
    const part = { f: 2 * n, x: (x & (n - 1)) / n, y: (y & (n - 1)) / n };
    return { data: await paint(data.slice(), key, smooth, part) };
  };
  return Object.assign(handle, {
    /** Fetch tiles ahead of need: a map about to be shown, at the view it's
     *  about to be shown at (viewTiles). Fetched only; painted when asked for. */
    warm: (urls: string[]) => {
      for (const url of urls) {
        const m = url.match(/^pmvalue:\/\/(.+?)#[^/]+((?:\/\d+){3})$/);
        if (m) bytes(m[1], m[2]).catch(() => {});
      }
    },
    /** The painters stopped and the kept bytes let go: for a page that makes
     *  one of these for a while and is done with it (the report's pictures). */
    dispose: () => {
      painters.forEach((w) => w.terminate());
      for (const [, p] of waiting) p.fail(new Error('The tile painter stopped'));
      waiting.clear();
      fetched.clear();
      sizes.clear();
      held = 0;
    },
  });
}

/** The tiles a view will want, roughly: the ones under the screen at the
 *  zoom MapLibre draws 256-pixel tiles at there (a level above the map's
 *  own, within the file's z6-z12), widened for a tilt that sees further,
 *  and the level above that for the distance. Enough to have the map
 *  there when it arrives; not exact, and needn't be. */
export function viewTiles(base: string, view: { lng: number; lat: number; zoom: number; pitch: number }, screen: { w: number; h: number }) {
  const out: string[] = [];
  const near: number[] = [];
  const add = (z: number, spanX: number, spanY: number, aheadY: number) => {
    const n = 2 ** z;
    const x = mercX(view.lng, n), y = mercY(view.lat, n);
    for (let ty = Math.floor(y - spanY - aheadY); ty <= Math.floor(y + spanY); ty++)
      for (let tx = Math.floor(x - spanX); tx <= Math.floor(x + spanX); tx++)
        if (ty >= 0 && ty < n) {
          out.push(`${base}/${z}/${((tx % n) + n) % n}/${ty}`);
          // How far from the middle, in tiles of the finest level.
          near.push(Math.hypot(tx + 0.5 - x, ty + 0.5 - y) * 2 ** (12 - z));
        }
  };
  const z = Math.max(6, Math.min(12, Math.round(view.zoom + 1)));
  const scale = 2 ** (z - view.zoom - 1);
  const spanX = (screen.w / 512) * scale, spanY = (screen.h / 512) * scale;
  // Tilted, the top of the screen sees further, in tiles a level up.
  add(z, spanX, spanY, view.pitch > 30 ? spanY * 0.5 : 0);
  if (view.pitch > 45 && z > 6) add(z - 1, spanX / 2, spanY / 2, spanY / 2);
  // The 64 nearest the middle, on a big screen: not the first 64 rows down.
  return out.map((t, k) => [t, near[k]] as const).sort((a, b) => a[1] - b[1]).slice(0, 64).map(([t]) => t);
}
