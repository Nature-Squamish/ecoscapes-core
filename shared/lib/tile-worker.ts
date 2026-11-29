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
  | { type: 'value'; id: number; src: string; z: number; x: number; y: number; px: number; py: number };
export type TileReply =
  /** `failed`: the fetch itself failed, which is not the same as no data. */
  | { type: 'tile'; id: number; data: Uint8Array | null; failed?: true }
  | { type: 'value'; id: number; byte: number; failed?: true };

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


function load(src: string, z: number, x: number, y: number) {
  const key = `${src}|${z}/${x}/${y}`;
  let p = decoded.get(key);
  if (p) {
    // Most recently used goes to the back.
    decoded.delete(key);
  } else {
    p = archive(src)
      .getZxy(z, x, y)
      .then((t) => (t ? grey(new Blob([t.data], { type: 'image/webp' })) : null))
      // A tile that decodes to another size (a damaged file that still reads)
      // can't go on the map's 256 by 256 texture: treated as failed.
      .then((d) => {
        if (d && d.length !== 256 * 256) throw new Error('A tile of the wrong size');
        return d;
      })
      .catch(() => {
        // A fetch that failed (a dropped connection) is not a tile with no
        // data: forgotten, so the next time the view wants it, it is asked
        // for again rather than left blank for the rest of the visit.
        if (decoded.get(key) === p) decoded.delete(key);
        // The reader too: PMTiles keeps a header that failed to arrive as a
        // failure for good, so every tile of the file would fail after it.
        // A fresh one asks for the header again.
        archives.delete(src);
        return undefined;
      });
  }
  decoded.set(key, p);
  if (decoded.size > CACHE) decoded.delete(decoded.keys().next().value!);
  return p;
}

self.onmessage = async (e: MessageEvent<TileRequest>) => {
  const m = e.data;
  if (m.type === 'warm') {
    for (const src of m.srcs) archive(src).getHeader().catch(() => {});
    return;
  }
  if (m.type === 'cancel') {
    for (const id of m.ids) cancelled.add(id);
    // Ids cancelled after they were answered would linger: forget them in bulk.
    if (cancelled.size > 5000) cancelled.clear();
    return;
  }
  if (m.type === 'tile') {
    // A request the page no longer wants, dropped before it costs a fetch.
    if (cancelled.delete(m.id)) return;
    const data = await load(m.src, m.z, m.x, m.y);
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
  const data = await load(m.src, m.z, m.x, m.y);
  // A fetch that failed is told as that: not as a place with no data.
  postMessage({ type: 'value', id: m.id, byte: data ? data[m.py * TILE + m.px] : 0, ...(data === undefined ? { failed: true as const } : {}) } satisfies TileReply);
};
