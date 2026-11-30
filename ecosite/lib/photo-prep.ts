// In short: A photo made ready to send, on the phone, before anything leaves
// it: turned the right way up, 2500 px on its long edge (never larger than it
// was), and a 480 px thumbnail for the gallery's strip. Both WebP where the
// browser can write it, else JPEG (Safari writes no WebP from a canvas).
// Drawn afresh, so nothing of the original file comes with it: not where it
// was taken (the GPS in its EXIF), nor the camera's other notes.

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

const sizeOf = (src: ImageBitmap | HTMLImageElement) =>
  'naturalWidth' in src ? { w: src.naturalWidth, h: src.naturalHeight } : { w: src.width, h: src.height };

/** The picture drawn at most `edge` on its long side, as a WebP or a JPEG. */
async function draw(src: ImageBitmap | HTMLImageElement, edge: number, quality: number, want?: string) {
  const { w, h } = sizeOf(src);
  const k = Math.min(1, edge / Math.max(w, h));
  const cw = Math.round(w * k), ch = Math.round(h * k);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, cw, ch);
  const out = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
  // A browser that can't write WebP hands back a PNG instead: then JPEG.
  let blob = want !== 'image/jpeg' ? await out('image/webp') : null;
  if (!blob || blob.type !== 'image/webp') blob = await out('image/jpeg');
  if (!blob) throw new Error('This browser could not make the photo smaller.');
  canvas.width = canvas.height = 0; // let the memory go now, on a phone
  return { blob, w: cw, h: ch };
}

/** The photo and its thumbnail, ready to send. */
export async function preparePhoto(file: Blob): Promise<Prepared> {
  const src = await decode(file);
  try {
    const photo = await draw(src, LONG_EDGE, 0.82);
    // The thumbnail in the same kind as the photo: the site checks they match.
    const thumb = await draw(src, THUMB_EDGE, 0.75, photo.blob.type);
    return { photo: photo.blob, thumb: thumb.blob, type: photo.blob.type as Prepared['type'], w: photo.w, h: photo.h };
  } finally {
    if ('close' in src) src.close();
  }
}

/** Send it, with its progress as it goes (fetch can't tell how much of an
 *  upload is done; XMLHttpRequest can). Resolves with the site's answer. */
export function sendPhoto(url: string, p: Prepared, caption: string, checked: { away: number; age: number }, progress: (f: number) => void): Promise<{ id: string; live: boolean }> {
  const form = new FormData();
  const ext = p.type === 'image/webp' ? 'webp' : 'jpg';
  form.set('photo', p.photo, `photo.${ext}`);
  form.set('thumb', p.thumb, `thumb.${ext}`);
  form.set('caption', caption);
  form.set('w', String(p.w));
  form.set('h', String(p.h));
  // How far from the post, and how long ago (photo-checks.ts): not where.
  form.set('away', String(checked.away));
  form.set('age', String(checked.age));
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
