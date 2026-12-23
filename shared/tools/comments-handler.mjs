// In short: The comments people leave on the map: taken in, one small JSON
// file each, and listed for whoever collects them. One piece of code for both
// places it runs: the site's worker on Cloudflare, over the R2 bucket bound as
// COMMENTS (shared/tools/tiles-worker.mjs copies it into _worker.js, so it
// imports nothing), and `npm run dev`, over a folder on disk
// (shared/tools/dev-photos.mjs).
//
// What's in the bucket, a file a comment:
//   comments/<id>.json   { id, at, text, lng, lat, url, mode, camera, layers, viewport }
// <id> is when it came in and a few random letters (20261215-101502-k3f9x2),
// so the files sort in the order they were left. Nothing about the sender is
// kept: no name, no address, no IP.
//
// The addresses, all under /comments/:
//   POST add        { text, lng, lat, url, mode, camera, layers, viewport, website }  -> { ok: true }
//   GET  all.json   what's left, oldest first, a page at a time      (the key)
//                   ?after=<id> starts after that comment; while there's
//                   more, x-next-after and link say where the next page is
// "The key" is the x-photos-key header, matched to the secret PHOTOS_KEY on
// the Pages project's secret COMMENTS_KEY (PHOTOS_KEY, the photos' review
// key, when there's no COMMENTS_KEY: one key can do for both).
//
// `website` is a field people never see: a form filled in by a script fills
// it in, and is told "ok" while nothing is kept. A rate limit in front of
// add (a WAF rule, docs/RUNNING-A-PORTAL.md) is what stops a flood.
//
// Everything here is named c... or comment...: this file is pasted into the
// worker beside the photos' code, which has names of its own.

const MAX_COMMENT = 1000;
/** The form's whole body, read from its length before any of it is. */
const MAX_COMMENT_BODY = 8 * 1024;
const MAX_COMMENT_URL = 600;
const MAX_COMMENT_LAYERS = 30;
const MAX_COMMENT_LAYER = 80;
/** Comments in one page of all.json. Each is a read of the bucket, and
 *  Cloudflare's free plan allows a request 50 of those, the listing included. */
const COMMENT_PAGE = 40;
/** How many are read at once. */
const COMMENT_READS = 6;

const cJson = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const cNo = (status, said) => cJson({ error: said }, status);

/** When, and a few random letters: sorts in the order they were left. */
function commentId(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const t = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`;
  const r = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
  return `${t}-${r}`;
}

/** The review key, the two hashed and the hashes compared whole, so how long
 *  it took says nothing of how much was right. */
async function commentKeyOk(given, want) {
  if (!want || typeof given !== 'string') return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, want].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  if (typeof crypto.subtle.timingSafeEqual === 'function') return crypto.subtle.timingSafeEqual(a, b);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

/** A request's body as text, read only as far as `max` bytes: null past that.
 *  Its content-length is checked first, but a request can leave it out, so the
 *  count is kept while reading as well. */
async function commentBody(request, max) {
  if (!request.body) return '';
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
  const all = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return new TextDecoder().decode(all);
}

/** A short plain string, or '' for anything else. */
const commentShort = (v, max) => (typeof v === 'string' ? Array.from(v.trim()).slice(0, max).join('') : '');

/**
 * The answer to a request under the comments' prefix, or null for any other.
 * @param {Request} request
 * @param {{ COMMENTS?: any, COMMENTS_KEY?: string, PHOTOS_KEY?: string }} env
 * @param {{ prefix: string }} cfg
 */
export async function handleComments(request, env, cfg) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(cfg.prefix)) return null;
  const bucket = env.COMMENTS;
  if (!bucket) return cNo(503, 'Comments are not switched on here yet: the COMMENTS bucket is not bound to the site.');
  const path = url.pathname.slice(cfg.prefix.length);

  try {
    if (path === 'add' && request.method === 'POST') {
      // What the comment box sends. Another site's page can't send it without
      // asking first, which is never allowed here.
      if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return cNo(415, 'A comment, please.');
      if (Number(request.headers.get('content-length')) > MAX_COMMENT_BODY) return cNo(413, 'That comment is too long.');
      const raw = await commentBody(request, MAX_COMMENT_BODY);
      if (raw === null) return cNo(413, 'That comment is too long.');
      let f;
      try { f = JSON.parse(raw); } catch { return cNo(400, 'A comment, please.'); }
      if (!f || typeof f !== 'object') return cNo(400, 'A comment, please.');
      // Filled in by a script: said yes to, and not kept.
      if (typeof f.website === 'string' && f.website.trim()) return cJson({ ok: true });
      const text = commentShort(f.text, MAX_COMMENT);
      if (!text) return cNo(400, 'Write a comment first.');
      const lng = Number(f.lng), lat = Number(f.lat);
      if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) return cNo(400, 'Where on the map?');
      // The map as it was: each layer showing (and its look and year), and
      // where the camera was. Only what's of the right kind is kept.
      const layers = (Array.isArray(f.layers) ? f.layers : []).slice(0, MAX_COMMENT_LAYERS).flatMap((l) => {
        const id = commentShort(l?.id, MAX_COMMENT_LAYER);
        if (!id) return [];
        const look = commentShort(l.look, MAX_COMMENT_LAYER);
        return [{ id, ...(look ? { look } : {}), year: Number.isInteger(l.year) && l.year > 1000 && l.year < 3000 ? l.year : null }];
      });
      const cam = f.camera && typeof f.camera === 'object' ? f.camera : {};
      const num = (v, lo, hi, d) => (Number.isFinite(v) && v >= lo && v <= hi ? +v.toFixed(d) : null);
      const camera = { lng: num(cam.lng, -180, 180, 5), lat: num(cam.lat, -90, 90, 5), zoom: num(cam.zoom, 0, 30, 2), pitch: num(cam.pitch, 0, 90, 1), bearing: num(cam.bearing, -360, 360, 1) };
      const vp = Array.isArray(f.viewport) ? f.viewport : [];
      const viewport = [num(vp[0], 0, 20000, 0), num(vp[1], 0, 20000, 0)];
      const mode = ['story', 'read', 'present', 'map'].includes(f.mode) ? f.mode : null;
      const now = new Date();
      const id = commentId(now);
      const comment = { id, at: now.toISOString(), text, lng: +lng.toFixed(5), lat: +lat.toFixed(5), url: commentShort(f.url, MAX_COMMENT_URL), mode, camera, layers, viewport };
      await bucket.put(`comments/${id}.json`, JSON.stringify(comment), { httpMetadata: { contentType: 'application/json', cacheControl: 'private, no-store' } });
      return cJson({ ok: true }, 201);
    }

    if (path === 'all.json' && request.method === 'GET') {
      if (!(await commentKeyOk(request.headers.get('x-photos-key'), env.COMMENTS_KEY || env.PHOTOS_KEY))) return cNo(403, 'The review key, please.');
      const after = url.searchParams.get('after');
      // A comment's id, so no other letters: it goes into a key and a header.
      if (after !== null && !/^[0-9a-z-]{1,40}$/.test(after)) return cNo(400, 'after= takes the id of a comment.');
      const from = after ? `comments/${after}.json` : '';
      const page = await bucket.list({ prefix: 'comments/', limit: COMMENT_PAGE, ...(from ? { startAfter: from } : {}) });
      // Sorted, cut and filtered here too: the dev server's bucket gives all.
      const found = page.objects.map((o) => o.key).filter((k) => k > from).sort();
      const keys = found.slice(0, COMMENT_PAGE);
      const all = [];
      for (let i = 0; i < keys.length; i += COMMENT_READS) {
        const some = await Promise.all(keys.slice(i, i + COMMENT_READS).map(async (k) => {
          const obj = await bucket.get(k);
          if (!obj) return null;
          try { return JSON.parse(new TextDecoder().decode(await obj.arrayBuffer())); } catch { return null; /* a file that isn't ours */ }
        }));
        all.push(...some.filter((c) => c !== null));
      }
      const res = cJson(all);
      if (keys.length && (page.truncated || found.length > keys.length)) {
        const next = keys[keys.length - 1].slice('comments/'.length).replace(/\.json$/, '');
        res.headers.set('x-next-after', next);
        res.headers.set('link', `<${url.pathname}?after=${encodeURIComponent(next)}>; rel="next"`);
      }
      return res;
    }
    return cNo(404, 'Not found');
  } catch (e) {
    // The details for whoever reads the worker's logs; the visitor gets a
    // plain line, not the inside of the code.
    console.error('comments:', e);
    return cNo(500, 'Something went wrong on the site. Try again in a moment.');
  }
}
