// In short: A photo made ready to send, on the phone, before anything leaves
// it: turned the right way up, 2500 px on its long edge (never larger than it
// was), and a 480 px thumbnail for the gallery's strip. Both WebP where the
// browser can write it, else JPEG (Safari writes no WebP from a canvas).
// Drawn afresh, so nothing of the original file comes with it: not where it
// was taken (the GPS in its EXIF), nor the camera's other notes. Then sent,
// with a name of its own so a send tried again can't make a second copy.

export const LONG_EDGE = 2500;
export const THUMB_EDGE = 480;

export type Prepared = { photo: Blob; thumb: Blob; type: 'image/webp' | 'image/jpeg'; w: number; h: number };

/** The photo decoded, the right way up: a phone's camera writes its
 *  pictures sideways and says so in the EXIF, which this reads. */
async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // An older browser, or a format createImageBitmap won't take (HEIC
    // on iOS can come through an <img> where it can't come through this).
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

const sizeOf = (src: ImageBitmap | HTMLImageElement | HTMLCanvasElement) =>
  'naturalWidth' in src ? { w: src.naturalWidth, h: src.naturalHeight } : { w: src.width, h: src.height };

/** Whether this browser writes WebP from a canvas, found once on a 1 px
 *  canvas. Safari quietly writes a PNG when asked for WebP, which for a
 *  full photo is a second slow encode of 10 MB thrown away; asking the right
 *  thing the first time saves it. */
let webp: boolean | undefined;
const writesWebp = () => {
  if (webp === undefined) {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      webp = c.toDataURL('image/webp').startsWith('data:image/webp');
    } catch {
      webp = false;
    }
  }
  return webp;
};

/** `src` drawn into `canvas`, at most `edge` on its long side. */
function drawInto(canvas: HTMLCanvasElement, src: ImageBitmap | HTMLImageElement | HTMLCanvasElement, edge: number) {
  const { w, h } = sizeOf(src);
  const k = Math.min(1, edge / Math.max(w, h));
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
}

/** The canvas as a WebP or a JPEG: JPEG if a WebP comes back as anything
 *  else (and then not asked for again). */
async function encode(canvas: HTMLCanvasElement, type: Prepared['type'], quality: number): Promise<Blob> {
  const out = (t: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, t, quality));
  let blob = await out(type);
  if (type === 'image/webp' && (!blob || blob.type !== 'image/webp')) {
    webp = false;
    blob = await out('image/jpeg');
  }
  if (!blob) throw new Error('This browser could not make the photo smaller.');
  return blob;
}

/** The photo and its thumbnail, ready to send. On a phone, memory is what
 *  runs out (a 48 MP photo is 200 MB decoded): the full decode is let go as
 *  soon as the 2500 px copy is drawn, the thumbnail is drawn from that copy,
 *  and both canvases are emptied whatever happens. */
export async function preparePhoto(file: Blob): Promise<Prepared> {
  let src: ImageBitmap | HTMLImageElement | null = await decode(file);
  const big = document.createElement('canvas');
  const small = document.createElement('canvas');
  try {
    drawInto(big, src, LONG_EDGE);
    if ('close' in src) src.close();
    src = null;
    const photo = await encode(big, writesWebp() ? 'image/webp' : 'image/jpeg', 0.82);
    // The thumbnail in the same kind as the photo: the site checks they match.
    drawInto(small, big, THUMB_EDGE);
    const thumb = await encode(small, photo.type as Prepared['type'], 0.75);
    return { photo, thumb, type: photo.type as Prepared['type'], w: big.width, h: big.height };
  } finally {
    if (src && 'close' in src) src.close();
    big.width = big.height = 0;
    small.width = small.height = 0;
  }
}

/** A photo at most `edge` on its long side (never larger than it was),
 *  turned the right way up, as a WebP or a JPEG, with nothing of the
 *  original file's notes (EXIF, GPS). For a story's photos in the Story
 *  Director (director/media.ts). */
export async function shrinkPhoto(file: Blob, edge: number): Promise<Blob> {
  let src: ImageBitmap | HTMLImageElement | null = await decode(file);
  const c = document.createElement('canvas');
  try {
    drawInto(c, src, edge);
    if ('close' in src) src.close();
    src = null;
    return await encode(c, writesWebp() ? 'image/webp' : 'image/jpeg', 0.82);
  } finally {
    if (src && 'close' in src) src.close();
    c.width = c.height = 0;
  }
}

/** A name for one photo's send, made on the phone: when, and random
 *  letters, the way the site makes them. Sent again with a retry, so the site
 *  knows it has it already (shared/tools/photos-handler.mjs). */
export function uploadId(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  const t = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`;
  const r = Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
  return `${t}-${r}`;
}

/** Send it, with its progress as it goes (fetch can't tell how much of an
 *  upload is done; XMLHttpRequest can). Resolves with the site's answer.
 *  How long ago it was taken is worked out now, as it goes, so a send tried
 *  again later says so. */
export function sendPhoto(url: string, p: Prepared, caption: string, checked: { away: number; taken: number }, id: string, progress: (f: number) => void): Promise<{ id: string; live: boolean }> {
  const form = new FormData();
  const ext = p.type === 'image/webp' ? 'webp' : 'jpg';
  form.set('id', id);
  form.set('photo', p.photo, `photo.${ext}`);
  form.set('thumb', p.thumb, `thumb.${ext}`);
  form.set('caption', caption);
  // How far from the post, and how long ago (photo-checks.ts): not where.
  form.set('away', String(checked.away));
  form.set('age', String(Math.max(0, Math.round((Date.now() - checked.taken) / 1000))));
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.responseType = 'json';
    x.timeout = 120_000;
    x.upload.onprogress = (e) => e.lengthComputable && progress(e.loaded / e.total);
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve(x.response) : reject(new Error(x.response?.error || `The site said ${x.status}.`)));
    x.onerror = () => reject(new Error('No connection.'));
    x.ontimeout = () => reject(new Error('It took too long.'));
    x.send(form);
  });
}
