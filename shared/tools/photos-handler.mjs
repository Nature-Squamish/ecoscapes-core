// In short: The photos people add at a post: taken in, listed, served, and
// (with a review) approved or removed. One piece of code for both places it
// runs: the site's worker on Cloudflare, over the R2 bucket bound as PHOTOS
// (shared/tools/tiles-worker.mjs writes it into _worker.js), and `npm run
// dev`, over a folder on disk (shared/tools/dev-photos.mjs).
//
// What's in the bucket, two files a photo, the second its thumbnail:
//   review/<post>/<id>.<ext>  review/<post>/<id>.t.<ext>   waiting, when portal.md's photos: review is on
//   live/<post>/<id>.<ext>    live/<post>/<id>.t.<ext>     on the post's gallery
// <id> is when it came in and a few random letters (20261129-174837-k3f9x2),
// so the files list in order. Its caption and size ride on the photo's file
// as custom metadata. The phone made both files the right size before
// sending (ecosite/lib/photo-prep.ts); this only checks them.
//
// The addresses, all under /photos/:
//   POST up/<post>          a photo (form: photo, thumb, caption)  -> { id, live }
//   GET  <post>.json        that post's live photos, oldest first
//   GET  f/live/...         a live photo or thumbnail (cached a year: a file never changes)
//   GET  review.json        everything waiting, and everything live   (the key)
//   GET  f/review/...       a waiting photo                            (the key)
//   POST approve | remove   { key }: waiting to live, or gone          (the key)
// "The key" is the x-photos-key header, matched to the secret PHOTOS_KEY set
// on the Pages project (the review page, /ecosite/review/, asks for it once).

/** The largest files taken: the phone makes them 2500 px on the long edge
 *  (about 0.5 to 1.5 MB) and 480 px. */
const MAX_PHOTO = 4 * 1024 * 1024;
const MAX_THUMB = 300 * 1024;
const MAX_CAPTION = 280;
/** Taken this long ago at most, and this far past the radius at most (how
 *  unsure a phone can be of where it is). The phone checks first
 *  (ecosite/lib/photo-checks.ts) and says what it found; this holds it to that. */
const MAX_AGE = 20 * 60;
const SLACK = 150;
const TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg' };

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });
const no = (status, said) => json({ error: said }, status);

/** What the file's first bytes say it is: a WebP or a JPEG, or nothing. */
function sniff(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  const s = String.fromCharCode(...b);
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** When, and a few random letters: sorts in the order they came in. */
function newId(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const t = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`;
  const r = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
  return `${t}-${r}`;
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
  const thumb = obj.key.replace(/\.(\w+)$/, '.t.$1');
  return {
    key: obj.key,
    src: `${base}f/${obj.key}`,
    thumb: `${base}f/${thumb}`,
    taken: m.taken || null,
    caption: m.caption ? decodeURIComponent(m.caption) : '',
    w: Number(m.w) || null,
    h: Number(m.h) || null,
  };
}

/** The photos of every post under one state (live/ or review/), oldest first. */
async function photosIn(bucket, prefix, base) {
  const objs = await listAll(bucket, prefix);
  return objs.filter((o) => !/\.t\.\w+$/.test(o.key)).sort((a, b) => a.key.localeCompare(b.key)).map((o) => entry(o, base));
}

/** A key a reviewer may act on: a photo's, not a thumbnail's, under review/ or live/. */
const photoKey = (k) => typeof k === 'string' && /^(review|live)\/[\w-]+\/[\w-]+\.(webp|jpg)$/.test(k) && !k.includes('..');
const thumbOf = (k) => k.replace(/\.(\w+)$/, '.t.$1');

/** Serve one file from the bucket. */
async function serve(bucket, key, request, cache) {
  const obj = await bucket.get(key, { onlyIf: request.headers });
  if (!obj) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('cache-control', cache);
  if (!('body' in obj) || !obj.body) return new Response(null, { status: 304, headers });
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
  const keyOk = () => !!env.PHOTOS_KEY && request.headers.get('x-photos-key') === env.PHOTOS_KEY;

  try {
    // ---- Taking one in --------------------------------------------------
    const up = /^up\/([\w-]+)$/.exec(path);
    if (up && request.method === 'POST') {
      const post = up[1];
      if (!cfg.posts.includes(post)) return no(404, 'There is no post by that name.');
      const form = await request.formData();
      const photo = form.get('photo'), thumb = form.get('thumb');
      if (!(photo instanceof Blob) || !(thumb instanceof Blob)) return no(400, 'A photo and its thumbnail, please.');
      if (photo.size > MAX_PHOTO || thumb.size > MAX_THUMB) return no(413, 'That photo is too large.');
      const [pb, tb] = [await photo.arrayBuffer(), await thumb.arrayBuffer()];
      const type = sniff(pb);
      if (!type || sniff(tb) !== type) return no(415, 'Only WebP or JPEG photos.');
      // Taken here, just now: what the phone found, held to the limits.
      const num = (k) => (form.get(k) === null || form.get(k) === '' ? NaN : Number(form.get(k)));
      const away = num('away'), age = num('age');
      if (!Number.isFinite(away) || away > (cfg.radius ?? 300) + SLACK) return no(403, 'Only a photo taken at the post can be added.');
      if (!Number.isFinite(age) || age > MAX_AGE) return no(403, 'Only a photo taken just now can be added.');
      const caption = String(form.get('caption') || '').trim().slice(0, MAX_CAPTION);
      const w = String(Number(form.get('w')) || ''), h = String(Number(form.get('h')) || '');
      const id = newId();
      const state = cfg.review ? 'review' : 'live';
      const key = `${state}/${post}/${id}.${TYPES[type]}`;
      const meta = { taken: new Date().toISOString(), caption: encodeURIComponent(caption), w, h };
      const http = { contentType: type, cacheControl: 'public, max-age=31536000, immutable' };
      await bucket.put(thumbOf(key), tb, { httpMetadata: http });
      await bucket.put(key, pb, { httpMetadata: http, customMetadata: meta });
      return json({ id, live: !cfg.review }, 201);
    }

    // ---- A post's gallery ------------------------------------------------
    const list = /^([\w-]+)\.json$/.exec(path);
    if (list && list[1] !== 'review' && request.method === 'GET') {
      if (!cfg.posts.includes(list[1])) return no(404, 'There is no post by that name.');
      const photos = await photosIn(bucket, `live/${list[1]}/`, cfg.prefix);
      // A minute old at most: a photo approved shows soon after.
      return json(photos.map(({ key, ...p }) => p), 200, { 'cache-control': 'public, max-age=60' });
    }

    // ---- The files ---------------------------------------------------------
    if (path.startsWith('f/') && request.method === 'GET') {
      const key = path.slice(2);
      if (key.includes('..')) return no(400, 'Bad address');
      if (key.startsWith('live/')) return serve(bucket, key, request, 'public, max-age=31536000, immutable');
      if (key.startsWith('review/')) return keyOk() ? serve(bucket, key, request, 'private, no-store') : no(403, 'The review key, please.');
      return no(404, 'Not found');
    }

    // ---- Reviewing -------------------------------------------------------
    if (path === 'review.json' && request.method === 'GET') {
      if (!keyOk()) return no(403, 'The review key, please.');
      return json({ review: cfg.review, waiting: await photosIn(bucket, 'review/', cfg.prefix), live: await photosIn(bucket, 'live/', cfg.prefix) });
    }
    if ((path === 'approve' || path === 'remove') && request.method === 'POST') {
      if (!keyOk()) return no(403, 'The review key, please.');
      const { key } = await request.json().catch(() => ({}));
      if (!photoKey(key)) return no(400, 'Which photo?');
      if (path === 'remove') {
        await bucket.delete([key, thumbOf(key)]);
        return json({ removed: key });
      }
      if (!key.startsWith('review/')) return no(400, 'That one is already live.');
      const to = key.replace(/^review\//, 'live/');
      for (const [from, dest] of [[thumbOf(key), thumbOf(to)], [key, to]]) {
        const obj = await bucket.get(from);
        if (!obj) return no(404, 'That photo has gone.');
        await bucket.put(dest, await obj.arrayBuffer(), { httpMetadata: obj.httpMetadata, customMetadata: obj.customMetadata });
      }
      await bucket.delete([key, thumbOf(key)]);
      return json({ live: to });
    }
    return no(404, 'Not found');
  } catch (e) {
    return no(500, `Something went wrong: ${e && e.message ? e.message : e}`);
  }
}
