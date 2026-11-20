// In short: Reads a map file's picture back as the values it holds, a byte a
// pixel, and checks they're the values that were built. One copy, for the
// pages and the workers.
/** A layer's files hold values as greyscale, lossless WebP: a byte a pixel,
 *  0 no data (shared/README.md). They're decoded here in code (libwebp, as
 *  WebAssembly: @jsquash/webp), not through a canvas: Safari (and Brave, and
 *  Firefox resisting fingerprinting) put noise into what a page reads back
 *  from a canvas, which here would be wrong values. A browser that can't run
 *  the decoder falls back to the canvas, which readsAsBuilt then checks. The
 *  tiles are grey with no alpha, so red is the value. */
import decodeWebp from '@jsquash/webp/decode';

/** A greyscale lossless WebP's bytes, a byte a pixel, row by row. */
export async function grey(b: Blob) {
  try {
    return redOf((await decodeWebp(await b.arrayBuffer())).data);
  } catch (e) {
    // The decoder wouldn't load (or this picture wouldn't decode in it): the canvas.
    console.warn('WebP decoder failed; reading through a canvas', e);
    return viaCanvas(b);
  }
}
const redOf = (px: Uint8ClampedArray) => {
  const out = new Uint8Array(px.length / 4);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = px[j];
  return out;
};

// The fallback. One canvas for every picture of a size (tiles are all 256
// square): the draw-and-read below is synchronous, so decodes can't
// interleave on it. Straight bytes: no colour management, no premultiplying.
let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
async function viaCanvas(b: Blob) {
  const bmp = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (!canvas || !ctx || canvas.width !== bmp.width || canvas.height !== bmp.height) {
    canvas = new OffscreenCanvas(bmp.width, bmp.height);
    ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0);
  const { width, height } = bmp;
  bmp.close();
  return redOf(ctx.getImageData(0, 0, width, height).data);
}

/** One number for a sample's count of each byte, 1 to 255 (`counts[0]` is
 *  byte 1's): the same from the build's count (layers.json `built.bytes`)
 *  and from the bytes a browser decoded, if they are the same bytes. */
export function sampleCheck(counts: ArrayLike<number>) {
  let h = 2166136261;
  for (let i = 0; i < 255; i++) h = Math.imul(h ^ (counts[i] ?? 0), 16777619) >>> 0;
  return h;
}

/** Whether a sample's decoded bytes are the ones that were built (`check`:
 *  sampleCheck of the build's own count). Not, and it's an old copy of the
 *  file still cached somewhere, or a browser that changes what a page reads
 *  back from an image (a privacy setting): either way it mustn't be counted
 *  from, as every figure would be quietly wrong. */
export function readsAsBuilt(data: Uint8Array, check: number | undefined) {
  if (check === undefined) return true;
  const counts = new Uint32Array(256);
  for (let i = 0; i < data.length; i++) counts[data[i]]++;
  return sampleCheck(counts.subarray(1)) === check;
}
