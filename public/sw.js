// In short: The service worker: keeps pages, media and the map tiles you have looked at, so the site works offline.
/* Hand-written service worker.
 *
 * Kept deliberately small and dependency-free. Three ideas only:
 *   1. Runtime caching, so a page you have already opened keeps working offline.
 *   2. An explicit "cache-location" message, so someone with signal in the car
 *      park can pull a whole location down before walking away from it.
 *   3. The map's tiles kept as they are fetched, so the part of the map you have
 *      looked at still draws when the signal goes.
 *
 * Nothing here is required for the site to function -- if registration fails,
 * every view still works over the network.
 */
// Stamped at build time by shared/tools/sw-version.mjs -- VERSION from a hash of the
// media, TILES_VERSION from a hash of the map's tiles, so a new basemap does not
// throw away everyone's photographs and clips, nor a new clip their map.
// Changing them by hand is not needed and will be overwritten in the build. The
// literals here are what dev and an unstamped build fall back to.
const VERSION = 'v1';
const TILES_VERSION = 't1';
// Where the map files are read from, or '' (in the site's own /tiles/):
// a custom domain on the R2 bucket, or a path on this site the bucket is
// served at (/map-files) -- stamped from PUBLIC_TILES_BASE with the versions.
const TILES_AT = '';
const TILES_PREFIX = TILES_AT ? new URL(`${TILES_AT.replace(/\/$/, '')}/`, self.location.origin).href : '';
const SHELL = `ecoscapes-shell-${VERSION}`;
const MEDIA = `ecoscapes-media-${VERSION}`;
// One tile cache, kept from build to build: a layer uploaded no longer costs
// everyone their kept base map and terrain. What changes is in each key (the
// address's ?v=, below), and the oldest go as it fills.
const TILES = 'ecoscapes-tiles';
const KEEP = new Set([SHELL, MEDIA, TILES]);

// Tiles are small ranges of a few large files: kept up to this many, oldest
// dropped first. A few thousand is a good walk's worth of map at every zoom,
// tens of MB -- well inside what a phone gives a site.
const MAX_TILES = 4000;
// And by size as well: terrain ranges run ~100 KB each, so the count alone could
// mean hundreds of MB, and a phone that finds a site that heavy may drop all of
// it -- panoramas and clips too. An entry with no recorded size counts as average.
const MAX_TILE_BYTES = 120 * 1024 * 1024;
const GUESS_TILE_BYTES = 106 * 1024;

// Derived from the worker's own location so the same file works at a domain
// root and under a GitHub Pages project path.
const BASE = new URL('./', self.location).pathname;
const OFFLINE = `${BASE}offline.html`;

// Cloudflare Pages answers /offline.html with a redirect to /offline, and a
// response that came through a redirect is one Safari will not show for a
// navigation ("Response served by service worker has redirections"). So each is
// stored as a fresh copy of what it ended at.
const unredirected = async (res) =>
  res.redirected ? new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers }) : res;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) =>
        Promise.all(
          [OFFLINE, BASE].map(async (u) => {
            const res = await fetch(u, { cache: 'no-cache' });
            if (!res.ok) throw new Error(`${res.status} ${u}`);
            await c.put(u, await unredirected(res));
          }),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Build hashes make these immutable, so a hit is always safe to serve. */
const isImmutable = (url) => url.pathname.startsWith(`${BASE}_astro/`);
const isMedia = (url) => url.pathname.startsWith(`${BASE}media/`);
const isTiles = (url) => url.pathname.startsWith(`${BASE}tiles/`);

// Servers vary these responses on Origin, and a module-script request carries an
// Origin header while the plain Request that filled the cache does not -- so a
// strict match misses every time. These are content-hashed, same-origin files,
// so Origin cannot change the bytes and ignoring Vary is safe.
const MATCH = { ignoreVary: true };

/** Whether an answer is the file asked for, fit to keep. A web page in place
 *  of a script, clip or map file is the host's "not found" (or a login page)
 *  sent with a 200, and kept it would be served in its place from then on. */
const keepable = (res) => res.ok && !(res.headers.get('content-type') || '').includes('text/html');

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, MATCH);
  if (hit) return hit;
  const res = await fetch(request);
  if (keepable(res)) cache.put(request, res.clone()).catch(() => {});
  return res;
}

/**
 * A media file, whole, into the cache -- once. The clip's own playback and the
 * offline copy both come through here, so whichever asks first starts the one
 * download and the other waits on it: nothing is fetched twice, which matters
 * where the signal is poor.
 */
const filling = new Map();
function fillMedia(url) {
  const key = new URL(url, self.location.href).href;
  if (!filling.has(key)) {
    filling.set(
      key,
      (async () => {
        const cache = await caches.open(MEDIA);
        if (await cache.match(key, MATCH)) return;
        const res = await fetch(key);
        if (!keepable(res)) throw new Error(`${res.status} ${key}`);
        await cache.put(key, res);
      })().finally(() => filling.delete(key)),
    );
  }
  return filling.get(key);
}

/**
 * Answer a Range request out of the cache as a real 206.
 *
 * Always out of the cache, filling it first if need be. A clip whose first bytes
 * came from the network and the rest from here is one Chrome refuses to play
 * ("data source error"), so a clip is never split between the two: the first
 * request waits for the whole file, and every one after is sliced from it. This
 * slices it as a blob, which the browser can keep out of memory.
 */
async function rangeFromCache(request) {
  const cache = await caches.open(MEDIA);
  let cached = await cache.match(request, MATCH);
  if (!cached) {
    try {
      await fillMedia(request.url);
      cached = await cache.match(request, MATCH);
    } catch {
      /* could not fetch it whole: let the network answer as it would have */
    }
    if (!cached) return fetch(request);
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!match) return cached;

  const body = await cached.blob();
  const total = body.size;
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;

  if (!(start >= 0 && start <= end && end < total)) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}` },
    });
  }

  return new Response(body.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

/**
 * The map's tiles. PMTiles asks for byte ranges of a few big files, and the
 * Cache API keys on the URL alone, so each range is kept under its own key --
 * the URL with the range added. The same range always asks for the same bytes
 * while the file is unchanged, and its version (?v=) changes when it does.
 */
// Started near the trim, not at 0: a worker is stopped after half a minute
// idle and starts again counting from here, so one that only ever kept a few
// dozen tiles a life would otherwise never trim.
let sinceTrim = 90;
// Opened once. The name is fixed for this worker and is in KEEP, so activate
// never deletes it from under the promise.
let tilesOpen;
const openTiles = () => (tilesOpen ||= caches.open(TILES));
async function tile(request, event) {
  const cache = await openTiles();
  const range = request.headers.get('range');
  // The key: the file, its version and the range. A layer's file keeps its
  // name when replaced, so its address carries ?v= (shared/lib/paths.ts),
  // kept here; the base map, terrain and fonts get a new name instead, and
  // carry none. Map files served by the site itself (no tile host) are
  // versioned by the build's hash of them.
  const url = new URL(request.url);
  const v = url.searchParams.get('v') ?? (TILES_AT ? '' : TILES_VERSION);
  const key = `${url.origin}${url.pathname}?v=${encodeURIComponent(v)}${range ? `&range=${encodeURIComponent(range)}` : ''}`;
  // PMTiles checks every range against the file's ETag, and when one does not
  // match -- the file was replaced on the tile host before this site's next
  // deploy moved TILES_VERSION -- it asks again with cache 'reload'. That
  // goes to the network and replaces what is kept, so a changed file heals
  // itself rather than being served half old and half new.
  const fresh = request.cache === 'reload' || request.cache === 'no-store';
  const hit = fresh ? undefined : await cache.match(key, MATCH);
  // Kept as a 200 -- the Cache API refuses to store a 206 -- and handed back
  // as the 206 it was, headers and all, so PMTiles cannot tell the difference.
  if (hit) {
    const headers = new Headers(hit.headers);
    headers.delete('x-sw-bytes');
    return new Response(hit.body, { status: range ? 206 : 200, headers });
  }
  const res = await fetch(request);
  // Only the piece asked for is kept: a range answered whole (a 200), or a
  // web page, would be handed back later as if it were that piece.
  if (keepable(res) && res.status === (range ? 206 : 200)) {
    // Handed back at once; keeping a copy happens behind it.
    const copy = res.clone();
    const keep = (async () => {
      const blob = await copy.blob();
      // A piece cut short on the way (a dropped connection) isn't kept, or it
      // would be the tile that "could not be decoded" every visit after.
      const sent = /^bytes (\d+)-(\d+)\//.exec(res.headers.get('content-range') || '');
      if (sent && blob.size !== Number(sent[2]) - Number(sent[1]) + 1) return;
      const headers = new Headers(res.headers);
      headers.set('x-sw-bytes', String(blob.size));
      await cache.put(key, new Response(blob, { status: 200, headers }));
      tileBytes.set(typeof key === 'string' ? new URL(key, self.location).href : key.url, blob.size);
      if (++sinceTrim >= 100) {
        sinceTrim = 0;
        await trimTiles(cache);
      }
    })().catch(() => {});
    if (event) event.waitUntil(keep);
  }
  return res;
}
// Sizes already read, so a trim only looks up the entries it has not seen.
const tileBytes = new Map();
async function trimTiles(cache) {
  const keys = await cache.keys();
  const sizes = await Promise.all(
    keys.map(async (k) => {
      let n = tileBytes.get(k.url);
      if (n === undefined) {
        n = Number((await cache.match(k, MATCH))?.headers.get('x-sw-bytes')) || GUESS_TILE_BYTES;
        tileBytes.set(k.url, n);
      }
      return n;
    }),
  );
  let bytes = sizes.reduce((a, b) => a + b, 0);
  if (keys.length <= MAX_TILES && bytes <= MAX_TILE_BYTES) return;
  // Oldest first: the Cache API returns keys in the order they were added.
  // Down to 90% of whichever limit was passed, so it is not at the edge again.
  let count = keys.length;
  const drop = [];
  for (let i = 0; i < keys.length && (count > MAX_TILES * 0.9 || bytes > MAX_TILE_BYTES * 0.9); i++) {
    drop.push(keys[i]);
    count--;
    bytes -= sizes[i];
  }
  for (const k of drop) tileBytes.delete(k.url);
  await Promise.all(drop.map((k) => cache.delete(k)));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // The map files from the tile host: kept like the site's own.
  if (TILES_PREFIX && url.href.startsWith(TILES_PREFIX)) {
    event.respondWith(tile(request, event));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Pages: fresh when there is signal, cached when there is not. Fresh means
  // asking the server every time: GitHub Pages sends max-age=600, and a plain
  // fetch would take the browser's copy for ten minutes after a deploy. With
  // no-cache an unchanged page is a small 304, not a download.
  if (request.mode === 'navigate') {
    event.respondWith(
      // Redirects are not followed here but handed to the browser as they are:
      // an address missing its trailing slash, and the Cloudflare Access login
      // in front of the closed pages. Followed, the login (another origin, no
      // CORS) fails the fetch and the page falls to the offline copy.
      fetch(request.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'manual' })
        .then((res) => {
          if (res.type === 'opaqueredirect') return res;
          // Only a real page is kept: a 404 or a host error stored here would
          // stand in for the page the next time there is no signal.
          if (res.ok) {
            const copy = res.clone();
            event.waitUntil(caches.open(SHELL).then((c) => c.put(request, copy)).catch(() => {}));
          }
          return res;
        })
        .catch(async () => (await caches.match(request, MATCH)) || (await caches.match(OFFLINE, MATCH))),
    );
    return;
  }

  if (isMedia(url)) {
    // Video elements ask for byte ranges. The Cache API only ever stores and
    // returns whole responses, so handing a 200 back to a Range request leaves
    // Safari unable to play or seek. Serve the slice ourselves instead.
    if (request.headers.has('range')) {
      event.respondWith(rangeFromCache(request));
      return;
    }
    event.respondWith(cacheFirst(request, MEDIA));
    return;
  }
  if (isTiles(url)) {
    event.respondWith(tile(request, event));
    return;
  }
  if (isImmutable(url)) {
    event.respondWith(cacheFirst(request, SHELL));
  }
});

/**
 * Tolerant of individual failures: one dead URL must not lose the whole set.
 *
 * Anything already held is skipped rather than re-fetched. The page now offers
 * its whole location on every load instead of behind a button, so without this
 * a return visit would pull several MB down again for nothing.
 */
async function addAllSettled(cacheName, urls) {
  const cache = await caches.open(cacheName);
  const held = await Promise.all(urls.map((u) => cache.match(u, MATCH)));
  const missing = urls.filter((_, i) => !held[i]);
  if (!missing.length) return;
  // Media through the shared fill, so a clip already downloading for playback
  // is waited on rather than fetched a second time.
  const results = await Promise.allSettled(
    missing.map((u) => (cacheName === MEDIA ? fillMedia(u) : cache.add(u))),
  );
  const failed = results.filter((r) => r.status === 'rejected').length;
  if (failed) throw new Error(`${failed} of ${missing.length} assets could not be cached`);
}

/**
 * Build files no kept page needs any more, let go.
 *
 * The build's files are named by their contents, so every deploy that
 * changes the code adds new ones and the old stay behind. They cannot simply
 * go with the build: a page kept from an older visit still asks for the
 * files it was built with when it is opened offline. So what stays is what
 * some kept page reaches -- its own HTML naming a file, and that file naming
 * others (a script's chunks and workers) -- plus whatever the page just asked
 * to keep. Run once a worker's life, and only once there are clearly more
 * than one build's worth.
 */
const MAX_ASSETS = 80;
let pruned = false;
async function pruneAssets(keepNow) {
  if (pruned) return;
  pruned = true;
  const cache = await caches.open(SHELL);
  const keys = await cache.keys();
  const name = (u) => new URL(u).pathname.split('/').pop();
  const assets = new Map();
  const pages = [];
  for (const k of keys) {
    if (isImmutable(new URL(k.url))) assets.set(name(k.url), k);
    else pages.push(k);
  }
  if (assets.size <= MAX_ASSETS) return;
  const keep = new Set(keepNow.map(name).filter((n) => assets.has(n)));
  const todo = [...keep].map((n) => assets.get(n));
  const scan = async (req) => {
    const res = await cache.match(req, MATCH);
    // Only text can name another file; a picture or a font cannot.
    if (!res || !/html|javascript|css/.test(res.headers.get('content-type') || '')) return;
    const text = await res.text();
    for (const [n, k] of assets) {
      if (keep.has(n) || !text.includes(n)) continue;
      keep.add(n);
      todo.push(k);
    }
  };
  for (const p of pages) await scan(p);
  while (todo.length) await scan(todo.pop());
  await Promise.all([...assets].filter(([n]) => !keep.has(n)).map(([, k]) => cache.delete(k)));
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  // The page telling us which of its own build assets it loaded.
  if (data.type === 'cache-page') {
    const assets = data.assets || [];
    event.waitUntil(
      addAllSettled(SHELL, assets)
        .catch(() => {})
        .then(() => pruneAssets(assets))
        .catch(() => {}),
    );
    return;
  }

  if (data.type !== 'cache-location') return;
  const reply = event.ports?.[0];

  event.waitUntil(
    (async () => {
      try {
        await addAllSettled(MEDIA, data.assets || []);
        if (data.page) await addAllSettled(SHELL, [data.page]);
        reply?.postMessage({ ok: true });
      } catch (err) {
        reply?.postMessage({ ok: false, error: String(err) });
      }
    })(),
  );
});
