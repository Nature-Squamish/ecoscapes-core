// In short: Downloads and unpacks the map's data tiles in the background so panning
// stays smooth.
/** Fetches and decodes the Data Sandbox's value tiles, off the main thread.
 *
 *  A value tile is a 256x256 greyscale lossless WebP whose every pixel is one
 *  byte of data (shared/README.md): 0 no data, 1..255 the value.
 *  Here it becomes a Uint8Array of those bytes, handed to the page to upload
 *  as a texture -- the decode, the range requests and the PMTiles directory
 *  lookups all stay out of the way of panning and dragging.
 *
 *  Decoded tiles are kept a while (the least recently used go first), so the
 *  page can also ask for the value at one pixel -- tap-to-explain -- without
 *  a second fetch. */
import { PMTiles } from 'pmtiles';
import { grey } from './grey';

// The worker's own, said here: the "webworker" types would take the place of
// the page's (addEventListener, for one) in every file.
declare function postMessage(message: unknown, transfer?: Transferable[]): void;

export const TILE = 256;

export type TileRequest =
  | { type: 'tile'; id: number; src: string; z: number; x: number; y: number }
  | { type: 'cancel'; ids: number[] }
  /** Fetch these files' headers and directories now, ahead of their tiles. */
  | { type: 'warm'; srcs: string[] }
  | { type: 'value'; id: number; src: string; z: number; x: number; y: number; px: number; py: number }
  /** A rectangle of one file's bytes as a plain array: x0, y0 are z-pixels
   *  (tile * 256 + pixel); cell (c, r) is the pixel at x0 + c * step + step / 2
   *  rounded down, and the same for y. */
  | { type: 'patch'; id: number; src: string; z: number; x0: number; y0: number; w: number; h: number; step: number };
export type TileReply =
  /** `failed`: the fetch itself failed, which is not the same as no data. */
  | { type: 'tile'; id: number; data: Uint8Array | null; failed?: true }
  | { type: 'value'; id: number; byte: number; failed?: true }
  /** w * h bytes, 0 where there is no data; null with `failed` if a tile's
   *  fetch failed, so a gap is never taken for ground with nothing on it. */
  | { type: 'patch'; id: number; data: Uint8Array | null; failed?: true };

const archives = new Map<string, PMTiles>();
/** A tile's bytes; null for a tile with no data, undefined for a fetch that
 *  failed. */
const decoded = new Map<string, Promise<Uint8Array | null | undefined>>();
const cancelled = new Set<number>();
const CACHE = 256; // tiles, about 16 MB

const archive = (src: string) => {
  let a = archives.get(src);
  if (!a) archives.set(src, (a = new PMTiles(src)));
  return a;
};


/** The tiles being fetched, each with the requests still waiting on it and
 *  a way to stop its fetch: a tile the map has moved away from is let go
 *  before it's fetched in full and decoded, where before it went on to the
 *  end and held the single worker up ahead of the tiles now in view. */
const fetching = new Map<string, { ac: AbortController; ids: Set<number>; p?: Promise<Uint8Array | null | undefined> }>();
/** The tile each waiting request is for. */
const keyOf = new Map<number, string>();
/** A fetch stopped because nothing wanted it any more. */
const STOPPED = Symbol('stopped');

/** `id`: the request waiting on it, which a cancel can take back; none for
 *  a read that's never cancelled (a point explained). */
function load(src: string, z: number, x: number, y: number, id?: number) {
  const key = `${src}|${z}/${x}/${y}`;
  let p = decoded.get(key);
  if (p) {
    // Most recently used goes to the back.
    decoded.delete(key);
    decoded.set(key, p);
    // Joining a fetch still on its way. Read for a point, it can't then be
    // stopped by the map moving.
    const on = fetching.get(key);
    if (on) {
      on.ids.add(id ?? -1);
      if (id !== undefined) keyOf.set(id, key);
    }
    return p;
  }
  const ac = new AbortController();
  const f: { ac: AbortController; ids: Set<number>; p?: Promise<Uint8Array | null | undefined> } = { ac, ids: new Set<number>(id === undefined ? [] : [id]) };
  // Read for a point, it can't be stopped by the map moving.
  if (id === undefined) f.ids.add(-1);
  fetching.set(key, f);
  if (id !== undefined) keyOf.set(id, key);
  const made: Promise<Uint8Array | null | undefined> = archive(src)
    .getZxy(z, x, y, ac.signal)
    .then(async (t) => {
      // Fetched, but no one wants it now: not decoded (the costly part).
      if (!f.ids.size) throw STOPPED;
      if (!t) return null;
      const d = await grey(new Blob([t.data], { type: 'image/webp' })).catch(() => {
        console.warn(`A tile that wouldn't decode: ${key}`);
        return null;
      });
      // A tile that decodes to another size (a damaged file that still
      // reads) can't go on the map's 256 by 256 texture. Either way it's the
      // tile, not the file, that's bad: kept as no data for the visit rather
      // than fetched again every few seconds, and the file's reader kept.
      if (d && d.length !== 256 * 256) {
        console.warn(`A tile of the wrong size: ${key}`);
        return null;
      }
      return d;
    })
    .catch((err) => {
      if (decoded.get(key) === made) decoded.delete(key);
      if (err === STOPPED || ac.signal.aborted) return undefined;
      // A fetch that failed (a dropped connection) is not a tile with no
      // data: forgotten, so the next time the view wants it, it is asked
      // for again rather than left blank for the rest of the visit. The
      // reader too: PMTiles keeps a header that failed to arrive as a
      // failure for good, so every tile of the file would fail after it.
      // A fresh one asks for the header again.
      archives.delete(src);
      return undefined;
    })
    .finally(() => {
      if (fetching.get(key) === f) fetching.delete(key);
      for (const i of f.ids) keyOf.delete(i);
    });
  p = f.p = made;
  decoded.set(key, p);
  if (decoded.size > CACHE) decoded.delete(decoded.keys().next().value!);
  return p;
}
/** A request taken back: its tile's fetch stopped if it was the last one
 *  waiting on it. */
function letGo(id: number) {
  const key = keyOf.get(id);
  if (key === undefined) return;
  keyOf.delete(id);
  const f = fetching.get(key);
  if (!f) return;
  f.ids.delete(id);
  if (f.ids.size) return;
  f.ac.abort();
  // Out of the cache at once, so a request for it that comes next starts
  // afresh rather than getting the stopped one's "failed".
  if (decoded.get(key) === f.p) decoded.delete(key);
}

/** How many of a patch's tiles are fetched and decoded at once. */
const PATCH_TILES = 8;

/** A patch of one file's bytes, taken tile by tile: each tile's share is
 *  copied out as it arrives, so a large patch never holds all its tiles at
 *  once. Tiles with no sampled pixel are not fetched at all. */
async function patch(m: Extract<TileRequest, { type: 'patch' }>): Promise<Uint8Array | null> {
  const { src, z, x0, y0, w, h, step } = m;
  const out = new Uint8Array(Math.max(0, w) * Math.max(0, h));
  if (!out.length) return out;
  // The first sampled pixel, and so the tiles between it and the last.
  const xa = x0 + (step >> 1), ya = y0 + (step >> 1);
  const jobs: { tx: number; ty: number; c0: number; c1: number; r0: number; r1: number }[] = [];
  const world = 2 ** z;
  for (let ty = Math.floor(ya / TILE); ty <= Math.floor((ya + (h - 1) * step) / TILE); ty++) {
    // The cells whose pixel falls in this tile row, and likewise for columns.
    const r0 = Math.max(0, Math.ceil((ty * TILE - ya) / step)), r1 = Math.min(h - 1, Math.floor((ty * TILE + TILE - 1 - ya) / step));
    for (let tx = Math.floor(xa / TILE); tx <= Math.floor((xa + (w - 1) * step) / TILE); tx++) {
      const c0 = Math.max(0, Math.ceil((tx * TILE - xa) / step)), c1 = Math.min(w - 1, Math.floor((tx * TILE + TILE - 1 - xa) / step));
      // Off the world is all zeros, as is a tile no cell lands in.
      if (r1 < r0 || c1 < c0 || tx < 0 || ty < 0 || tx >= world || ty >= world) continue;
      jobs.push({ tx, ty, c0, c1, r0, r1 });
    }
  }
  let next = 0, failed = false;
  const work = async () => {
    while (next < jobs.length && !failed) {
      const { tx, ty, c0, c1, r0, r1 } = jobs[next++];
      const t = await load(src, z, tx, ty);
      if (t === undefined) {
        failed = true;
        return;
      }
      if (!t) continue;
      for (let r = r0; r <= r1; r++) {
        const row = (ya + r * step - ty * TILE) * TILE - tx * TILE + xa;
        for (let c = c0; c <= c1; c++) out[r * w + c] = t[row + c * step];
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PATCH_TILES, jobs.length) }, work));
  return failed ? null : out;
}

self.onmessage = async (e: MessageEvent<TileRequest>) => {
  const m = e.data;
  if (m.type === 'warm') {
    for (const src of m.srcs) archive(src).getHeader().catch(() => {});
    return;
  }
  if (m.type === 'cancel') {
    for (const id of m.ids) (cancelled.add(id), letGo(id));
    // Ids cancelled after they were answered would linger: forget them in bulk.
    if (cancelled.size > 5000) cancelled.clear();
    return;
  }
  if (m.type === 'tile') {
    // A request the page no longer wants, dropped before it costs a fetch.
    if (cancelled.delete(m.id)) return;
    const data = await load(m.src, m.z, m.x, m.y, m.id);
    if (cancelled.delete(m.id)) return;
    if (data === undefined) {
      postMessage({ type: 'tile', id: m.id, data: null, failed: true } satisfies TileReply);
      return;
    }
    // A copy goes to the page (its buffer moves with it); the cache keeps its own.
    const copy = data ? data.slice() : null;
    postMessage({ type: 'tile', id: m.id, data: copy } satisfies TileReply, copy ? [copy.buffer] : []);
    return;
  }
  if (m.type === 'patch') {
    const data = await patch(m);
    postMessage({ type: 'patch', id: m.id, data, ...(data ? {} : { failed: true as const }) } satisfies TileReply, data ? [data.buffer] : []);
    return;
  }
  const data = await load(m.src, m.z, m.x, m.y);
  // A fetch that failed is told as that: not as a place with no data.
  postMessage({ type: 'value', id: m.id, byte: data ? data[m.py * TILE + m.px] : 0, ...(data === undefined ? { failed: true as const } : {}) } satisfies TileReply);
};
