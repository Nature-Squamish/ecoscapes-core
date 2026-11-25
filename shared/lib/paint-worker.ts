// In short: Colours the map's data tiles in the background.
/** Colours the map's value tiles, off the main thread.
 *
 *  A value tile is a 256x256 greyscale lossless WebP, one byte of data a
 *  pixel (shared/README.md). Here each byte becomes the
 *  colour at its place in a table of 256 (four bytes each, RGBA): the layer's
 *  look, worked out on the page. The coloured pixels go back as they are,
 *  and the page makes the image MapLibre draws (value-tiles.ts). Not a bitmap
 *  made here: Safari can fail, without a word, to draw one made from a
 *  canvas in a worker, and the map then shows whatever that tile's slot held
 *  last -- the previous layer.
 *
 *  Tables are kept here by name, so each is sent once. */
import { grey } from './grey';

// The worker's own, said here: the "webworker" types would take the place of
// the page's (addEventListener, for one) in every file.
declare function postMessage(message: unknown, transfer?: Transferable[]): void;

type Ask = { id: number; data: ArrayBuffer; key: string; table?: Uint8ClampedArray };

const tables = new Map<string, Uint8ClampedArray>();
self.onmessage = async (e: MessageEvent<Ask>) => {
  const { id, data, key, table } = e.data;
  if (table) tables.set(key, table);
  try {
    const t = tables.get(key);
    if (!t) throw new Error(`no colours for ${key}`);
    // Decoded in code, not read back off a canvas: Safari puts noise into
    // canvas read-backs, which would paint pixels as the next class (grey.ts).
    const v = await grey(new Blob([data], { type: 'image/webp' }));
    const side = Math.sqrt(v.length);
    const px = new Uint8ClampedArray(v.length * 4);
    for (let i = 0, j = 0; i < v.length; i++, j += 4) {
      const k = v[i] * 4;
      px[j] = t[k];
      px[j + 1] = t[k + 1];
      px[j + 2] = t[k + 2];
      px[j + 3] = t[k + 3];
    }
    const pixels = px.buffer as ArrayBuffer;
    postMessage({ id, pixels, width: side, height: side }, [pixels]);
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};
