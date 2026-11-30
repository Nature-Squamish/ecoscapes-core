// In short: The photos people add at a post: taken in, listed, served, and
// (with a review) approved or removed. One piece of code for both places it
// runs: the site's worker on Cloudflare, over the R2 bucket bound as PHOTOS
// (shared/tools/tiles-worker.mjs copies it into _worker.js, so it imports
// nothing), and `npm run dev`, over a folder on disk
// (shared/tools/dev-photos.mjs).
//
// What's in the bucket, two files a photo, the second its thumbnail:
//   review/<post>/<id>.<ext>  review/<post>/<id>.t.<ext>   waiting, when portal.md's photos: review is on
//   live/<post>/<id>.<ext>    live/<post>/<id>.t.<ext>     on the post's gallery
// <id> is made by the phone (when it was sent and a few random letters,
// 20261129-174837-k3f9x2ab), so a send tried again after a lost answer
// lands on the same files rather than making a second copy. Its caption,
// when it came in and its size ride on the photo's file as custom metadata.
// The phone made both files the right size before sending
// (ecosite/lib/photo-prep.ts); this checks them, by their own headers.
//
// The addresses, all under /photos/:
//   POST up/<post>          a photo (form: photo, thumb, caption, id, away, age)  -> { id, live }
//   GET  <post>.json        that post's live photos, oldest first (a minute at the edge)
//   GET  f/live/...         a live photo or thumbnail (a day at the edge and in browsers)
//   GET  review.json        everything waiting, and everything live   (the key)
//   GET  f/review/...       a waiting photo                            (the key)
//   POST approve | remove   { key }: waiting to live, or gone          (the key)
// "The key" is the x-photos-key header, matched to the secret PHOTOS_KEY set
// on the Pages project (the review page, /ecosite/review/, asks for it once).
//
// The distance and age the phone sends are its own word: they stop the easy
// ways round, not a determined person. A rate limit in front of up/ (a WAF
// rule, docs/RUNNING-A-PORTAL.md) is what stops a flood.

/** The largest files taken: the phone makes them 2500 px on the long edge
 *  (about 0.5 to 1.5 MB) and 480 px. A little over, for rounding. */
const MAX_PHOTO = 4 * 1024 * 1024;
const MAX_THUMB = 300 * 1024;
const MAX_PHOTO_EDGE = 2600;
const MAX_THUMB_EDGE = 600;
/** The whole form, read from its length before any of it is: the two files
 *  and room for the small fields and the form's own wrapping. */
const MAX_BODY = MAX_PHOTO + MAX_THUMB + 64 * 1024;
/** Characters (code points, so an emoji or a CJK character is one). Kept as
 *  base64 of its UTF-8: at most 4 bytes each, so 280 of anything stays well
 *  under R2's 2 KB for all of a file's custom metadata. */
const MAX_CAPTION = 280;
/** Taken this long ago at most, and this far past the radius at most (how
 *  unsure a phone can be of where it is). The phone checks first
 *  (ecosite/lib/photo-checks.ts) and says what it found; this holds it to that. */
const MAX_AGE = 20 * 60;
const SLACK = 150;
const TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg' };
/** A live file for a day: long enough to spare the worker, short enough that
 *  a removed photo goes from browsers and the edge by the next day. */
const LIVE_CACHE = 'public, max-age=86400';
/** A post's list for a minute: a photo approved shows soon after. */
const LIST_CACHE = 'public, max-age=60';

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra } });
const no = (status, said) => json({ error: said }, status);

/** What the file's first bytes say it is: a WebP or a JPEG, or nothing. */
function sniff(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  const s = String.fromCharCode(...b);
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** The picture's width and height, from its own header (a JPEG's frame
 *  header, a WebP's VP8, VP8L or VP8X chunk), or null when it can't be read.
 *  What the file says, not what the form says: a small file can claim to be
 *  60000 px across and only its header tells the truth. */
function dimensions(bytes, type) {
  const b = new Uint8Array(bytes);
  const v = new DataView(bytes);
  if (type === 'image/jpeg') {
    let p = 2;
    while (p + 9 < b.length) {
      if (b[p] !== 0xff) return null;
      const m = b[p + 1];
      if (m === 0xff) { p += 1; continue; } // padding before a marker
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { p += 2; continue; } // markers with no length
      // A frame header (SOF0-15, less DHT, JPG and DAC, which share the range).
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: v.getUint16(p + 7), h: v.getUint16(p + 5) };
      if (m === 0xda || m === 0xd9) return null; // the picture began before saying its size
      p += 2 + v.getUint16(p + 2);
    }
    return null;
  }
  if (type === 'image/webp' && b.length >= 30) {
    const chunk = String.fromCharCode(...b.slice(12, 16));
    if (chunk === 'VP8 ') {
      if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
      return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
    }
    if (chunk === 'VP8L') {
      if (b[20] !== 0x2f) return null;
      const n = v.getUint32(21, true);
      return { w: (n & 0x3fff) + 1, h: ((n >>> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') {
      if (b[20] & 0x02) return null; // animated: never what a phone's canvas makes
      const u24 = (o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
      return { w: u24(24) + 1, h: u24(27) + 1 };
    }
  }
  return null;
}

/** When, and a few random letters: sorts in the order they came in. Only
 *  for a send without its own id (an older page, still open on a phone). */
function newId(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const t = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`;
  const r = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
  return `${t}-${r}`;
}

/** A caption as metadata: base64 of its UTF-8, so any language fits in a
 *  known size, and a broken character (half an emoji, from a hand-made
 *  request) becomes a replacement mark instead of an error. */
const packCaption = (s) => btoa(Array.from(new TextEncoder().encode(s), (c) => String.fromCharCode(c)).join(''));
function unpackCaption(m) {
  try {
    if (m.c64) return new TextDecoder().decode(Uint8Array.from(atob(m.c64), (c) => c.charCodeAt(0)));
    // Photos from before the caption was kept this way.
    return m.caption ? decodeURIComponent(m.caption) : '';
  } catch {
    return '';
  }
}

/** Every object under a prefix, past the list's pages. */
async function listAll(bucket, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor, include: ['customMetadata'] });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/** A photo's entry in a list: its files' addresses, and what rides on it. */
function entry(obj, base) {
  const m = obj.customMetadata || {};
  return {
    key: obj.key,
    id: obj.key.replace(/^.*\//, '').replace(/\.\w+$/, ''),
    src: `${base}f/${obj.key}`,
    thumb: `${base}f/${thumbOf(obj.key)}`,
    taken: m.taken || null,
    caption: unpackCaption(m),
    w: Number(m.w) || null,
    h: Number(m.h) || null,
  };
}

/** The photos of every post under one state (live/ or review/), oldest first
 *  by when they came in, whichever post they're at. */
async function photosIn(bucket, prefix, base) {
  const objs = await listAll(bucket, prefix);
  return objs.filter((o) => !/\.t\.\w+$/.test(o.key)).map((o) => entry(o, base))
    .sort((a, b) => (a.taken || '').localeCompare(b.taken || '') || a.id.localeCompare(b.id));
}

/** A key a reviewer may act on: a photo's, not a thumbnail's, under review/ or live/. */
const photoKey = (k) => typeof k === 'string' && /^(review|live)\/[\w-]+\/[\w-]+\.(webp|jpg)$/.test(k) && !k.includes('..');
const thumbOf = (k) => k.replace(/\.(\w+)$/, '.t.$1');

/** The review key, compared without giving away by how long it took how much
 *  of it was right: the two hashed, then the hashes compared whole. Workers
 *  have a timing-safe compare; Node's crypto.subtle doesn't, so a loop that
 *  always looks at every byte. */
async function sameKey(given, want) {
  if (!want || typeof given !== 'string') return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, want].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  if (typeof crypto.subtle.timingSafeEqual === 'function') return crypto.subtle.timingSafeEqual(a, b);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

/** Cloudflare's cache at the edge (the Cache API), or null in `npm run dev`.
 *  A worker's answers are only kept at the edge through this: max-age on its
 *  own only reaches the browser. It is kept per data centre, so clearing an
 *  entry clears it where the request ran; elsewhere it ends with its max-age. */
const edgeCache = () => (typeof caches !== 'undefined' && caches.default) || null;
/** An address as the edge keeps it: no query, so ?anything can't skip it. */
const edgeKey = (url, headers) => new Request(`${url.origin}${url.pathname}`, headers ? { headers } : undefined);

/** From the edge if it has it, else made and kept there. `make(conditional)`
 *  is told whether it may answer a 304 itself: not when the answer is to be
 *  kept, which needs the whole thing. */
async function viaEdge(request, url, make) {
  const edge = edgeCache();
  if (!edge) return make(true);
  const hit = await edge.match(edgeKey(url, request.headers));
  if (hit) return hit;
  const res = await make(false);
  if (res.status === 200) await edge.put(edgeKey(url), res.clone());
  return res;
}

/** Let the edge forget these addresses (under the photos' prefix), so a
 *  change shows at once where it was made. */
async function forget(url, cfg, paths) {
  const edge = edgeCache();
  if (!edge) return;
  await Promise.all(paths.map((p) => edge.delete(`${url.origin}${cfg.prefix}${p}`).catch(() => false)));
}

/** A body passed straight on from one object to another, not read into
 *  memory. R2 wants to know a stream's length up front; the worker's
 *  FixedLengthStream tells it (the disk bucket in dev just reads it). */
const streamOf = (obj) => (typeof FixedLengthStream === 'function' ? obj.body.pipeThrough(new FixedLengthStream(obj.size)) : obj.body);

/** A request's body, read only as far as `max` bytes: null past that. Its
 *  content-length is checked first, but a request can leave it out (or say
 *  less than it sends), so the count is kept while reading as well. */
async function readUpTo(request, max) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
}

/** Serve one file from the bucket. */
async function serve(bucket, key, request, cache, conditional = true) {
  const obj = await bucket.get(key, conditional ? { onlyIf: request.headers } : {});
  if (!obj) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('cache-control', cache);
  headers.set('x-content-type-options', 'nosniff');
  if (!('body' in obj) || !obj.body) {
    // A condition that didn't hold. "Has it changed?" (If-None-Match,
    // If-Modified-Since) not holding means it hasn't: a 304. "Only if it's
    // still this one" (If-Match, If-Unmodified-Since) not holding is a 412.
    const h = request.headers;
    return new Response(null, { status: h.has('if-none-match') || h.has('if-modified-since') ? 304 : 412, headers });
  }
  return new Response(obj.body, { headers });
}

/**
 * The answer to a request under the photos' prefix, or null for any other.
 * @param {Request} request
 * @param {{ PHOTOS?: any, PHOTOS_KEY?: string }} env
 * @param {{ prefix: string, posts: string[], review: boolean, radius?: number }} cfg
 */
export async function handlePhotos(request, env, cfg) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(cfg.prefix)) return null;
  const bucket = env.PHOTOS;
  if (!bucket) return no(503, 'Photos are not switched on here yet: the PHOTOS bucket is not bound to the site.');
  const path = url.pathname.slice(cfg.prefix.length);
  const keyOk = () => sameKey(request.headers.get('x-photos-key'), env.PHOTOS_KEY);

  try {
    // ---- Taking one in --------------------------------------------------
    const up = /^up\/([\w-]+)$/.exec(path);
    if (up && request.method === 'POST') {
      const post = up[1];
      if (!cfg.posts.includes(post)) return no(404, 'There is no post by that name.');
      // Sized up from its length before a byte is read, and counted as it's
      // read: parsing the form first would read all of a huge one only to
      // refuse it. Not a form at all is the sender's mistake, a 400.
      if (Number(request.headers.get('content-length')) > MAX_BODY) return no(413, 'That photo is too large.');
      const type0 = request.headers.get('content-type') || '';
      if (!/^multipart\/form-data/i.test(type0)) return no(400, 'A photo and its thumbnail, please.');
      const body = await readUpTo(request, MAX_BODY);
      if (!body) return no(413, 'That photo is too large.');
      const form = await new Response(body, { headers: { 'content-type': type0 } }).formData().catch(() => null);
      if (!form) return no(400, 'A photo and its thumbnail, please.');
      const photo = form.get('photo'), thumb = form.get('thumb');
      if (!(photo instanceof Blob) || !(thumb instanceof Blob)) return no(400, 'A photo and its thumbnail, please.');
      if (photo.size > MAX_PHOTO || thumb.size > MAX_THUMB) return no(413, 'That photo is too large.');
      const given = form.get('id');
      if (given !== null && !(typeof given === 'string' && /^[\w-]{8,40}$/.test(given))) return no(400, 'That photo has a bad name.');
      // Taken here, just now: what the phone found, held to the limits.
      const num = (k) => (form.get(k) === null || form.get(k) === '' ? NaN : Number(form.get(k)));
      const away = num('away'), age = num('age');
      if (!Number.isFinite(away) || away < 0 || away > (cfg.radius ?? 300) + SLACK) return no(403, 'Only a photo taken at the post can be added.');
      if (!Number.isFinite(age) || age < 0 || age > MAX_AGE) return no(403, 'Only a photo taken just now can be added.');
      const [pb, tb] = [await photo.arrayBuffer(), await thumb.arrayBuffer()];
      const type = sniff(pb);
      if (!type || sniff(tb) !== type) return no(415, 'Only WebP or JPEG photos.');
      const size = dimensions(pb, type), tsize = dimensions(tb, type);
      if (!size || !tsize) return no(415, 'That photo could not be read.');
      if (Math.max(size.w, size.h) > MAX_PHOTO_EDGE || Math.max(tsize.w, tsize.h) > MAX_THUMB_EDGE) return no(413, 'That photo is too large.');

      const id = given || newId();
      const state = cfg.review ? 'review' : 'live';
      const key = `${state}/${post}/${id}.${TYPES[type]}`;
      // Sent before, and the answer lost on the way back: it's here already.
      const has = async (k) => !!(await bucket.head(k)) && !!(await bucket.head(thumbOf(k)));
      const liveKey = `live/${post}/${id}.${TYPES[type]}`;
      if (await has(key)) return json({ id, live: !cfg.review });
      if (cfg.review && (await has(liveKey))) return json({ id, live: true });

      const caption = Array.from(String(form.get('caption') || '').trim()).slice(0, MAX_CAPTION).join('');
      const meta = { taken: new Date().toISOString(), c64: packCaption(caption), w: String(size.w), h: String(size.h) };
      const http = { contentType: type, cacheControl: cfg.review ? 'private, no-store' : LIVE_CACHE };
      // The photo first, then its thumbnail: a list finds photos by the photo's
      // file, so a thumbnail left behind on its own would never be cleared.
      await bucket.put(key, pb, { httpMetadata: http, customMetadata: meta });
      try {
        await bucket.put(thumbOf(key), tb, { httpMetadata: http });
      } catch (e) {
        await bucket.delete(key).catch(() => {});
        throw e;
      }
      if (!cfg.review) await forget(url, cfg, [`${post}.json`]);
      return json({ id, live: !cfg.review }, 201);
    }

    // ---- A post's gallery ------------------------------------------------
    const list = /^([\w-]+)\.json$/.exec(path);
    if (list && list[1] !== 'review' && request.method === 'GET') {
      if (!cfg.posts.includes(list[1])) return no(404, 'There is no post by that name.');
      return viaEdge(request, url, async () => {
        const photos = await photosIn(bucket, `live/${list[1]}/`, cfg.prefix);
        return json(photos.map(({ key, ...p }) => p), 200, { 'cache-control': LIST_CACHE });
      });
    }

    // ---- The files ---------------------------------------------------------
    if (path.startsWith('f/') && request.method === 'GET') {
      const key = path.slice(2);
      if (key.includes('..')) return no(400, 'Bad address');
      if (key.startsWith('live/')) return viaEdge(request, url, (conditional) => serve(bucket, key, request, LIVE_CACHE, conditional));
      if (key.startsWith('review/')) return (await keyOk()) ? serve(bucket, key, request, 'private, no-store') : no(403, 'The review key, please.');
      return no(404, 'Not found');
    }

    // ---- Reviewing -------------------------------------------------------
    if (path === 'review.json' && request.method === 'GET') {
      if (!(await keyOk())) return no(403, 'The review key, please.');
      const [waiting, live] = await Promise.all([photosIn(bucket, 'review/', cfg.prefix), photosIn(bucket, 'live/', cfg.prefix)]);
      return json({ review: cfg.review, waiting, live });
    }
    if ((path === 'approve' || path === 'remove') && request.method === 'POST') {
      if (!(await keyOk())) return no(403, 'The review key, please.');
      const { key } = await request.json().catch(() => ({}));
      if (!photoKey(key)) return no(400, 'Which photo?');
      const post = key.split('/')[1];
      if (path === 'remove') {
        await bucket.delete([key, thumbOf(key)]);
        if (key.startsWith('live/')) await forget(url, cfg, [`${post}.json`, `f/${key}`, `f/${thumbOf(key)}`]);
        return json({ removed: key });
      }
      if (!key.startsWith('review/')) return no(400, 'That one is already live.');
      const to = key.replace(/^review\//, 'live/');
      // The photo across first, then its thumbnail, each passed straight
      // through. If anything goes wrong, or the photo was removed while this
      // ran, the live copies go again: never a thumbnail live with no photo,
      // nor a removed photo left live.
      const gone = () => no(404, 'That photo has gone.');
      const photo = await bucket.get(key);
      if (!photo) return gone();
      const http = { ...photo.httpMetadata, cacheControl: LIVE_CACHE };
      await bucket.put(to, streamOf(photo), { httpMetadata: http, customMetadata: photo.customMetadata });
      try {
        const thumb = await bucket.get(thumbOf(key));
        if (!thumb) { await bucket.delete(to); return gone(); }
        await bucket.put(thumbOf(to), streamOf(thumb), { httpMetadata: http });
        if (!(await bucket.head(key))) { await bucket.delete([to, thumbOf(to)]); return gone(); }
      } catch (e) {
        await bucket.delete([to, thumbOf(to)]).catch(() => {});
        throw e;
      }
      await bucket.delete([key, thumbOf(key)]);
      await forget(url, cfg, [`${post}.json`]);
      return json({ live: to });
    }
    return no(404, 'Not found');
  } catch (e) {
    // The details for whoever reads the worker's logs; the visitor gets a
    // plain line, not the inside of the code.
    console.error('photos:', e);
    return no(500, 'Something went wrong on the site. Try again in a moment.');
  }
}
