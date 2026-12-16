// In short: The site's worker: its own map files, with no domain of its own,
// the photos people add at its posts (shared/tools/photos-handler.mjs), the
// comments they leave on the map (shared/tools/comments-handler.mjs), and
// its streamed layers, with their keys (shared/tools/streams-handler.mjs).
// When portal.md's tiles: names an R2 bucket and no host, the build reads the
// map files from /map-files/ on the site itself (shared/tiles.mjs), and this
// adds the two files Cloudflare Pages needs to answer that path from the
// bucket: _worker.js, which reads the bucket (bound to the Pages project as
// TILES), and _routes.json, which sends only /map-files/ to it. Every other
// page and file is served as it is, free and without running the worker.
//
// The bucket is bound once, in the Pages project: Settings, Bindings, Add,
// R2 bucket, variable name TILES. Optionally an Analytics Engine dataset
// bound as ANALYTICS: each map file answered is then counted (which file, how
// many bytes) inside the request already being served, so it adds no request. Give the bucket a custom domain later and
// name it in portal.md's tiles: host, and the next build reads from that
// instead, without the worker.
import { readFileSync, writeFileSync } from 'node:fs';
import { PHOTOS_PATH, portalPhotos, postNames } from '../photos.mjs';
import { COMMENTS_PATH, portalComments } from '../comments.mjs';
import { STREAMS_PATH, portalStreams } from '../streams.mjs';

/** A handler's own code with its exports taken off, to sit inside the
 *  worker (a single file, so it can't import it). Any export, not only the
 *  one: another added later would otherwise be a syntax error at deploy. */
const handlerCode = (file) => {
  const code = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
  if (/^\s*import\s/m.test(code)) throw new Error(`shared/tools/${file} must not import anything: it is copied into _worker.js whole.`);
  return code.replace(/^export\s+(?=(?:async\s+)?function|const|let|class)/gm, '').replace(/^export\s*\{[^}]*\};?\s*$/gm, '');
};
/** The photos' part, the handler's own code with its export taken off, and
 *  what this portal has said about them. */
const PHOTOS_PART = (prefix, photos) => `
// ---- The photos (shared/tools/photos-handler.mjs) ----
${handlerCode('photos-handler.mjs')}
const PHOTOS_CFG = ${JSON.stringify({ prefix: `${prefix}${PHOTOS_PATH}`, posts: postNames(), review: photos.review, radius: photos.radius })};
`;

/** The comments' part: the handler's code, and where its addresses start. */
const COMMENTS_PART = (base) => `
// ---- The comments (shared/tools/comments-handler.mjs) ----
${handlerCode('comments-handler.mjs')}
const COMMENTS_CFG = ${JSON.stringify({ prefix: `${base}${COMMENTS_PATH}` })};
`;

/** The worker: byte ranges (the map reads small pieces of big files), HEAD,
 *  ETags, and caching: a year for an address with its version (?v=, a new
 *  one each upload), a day for the rest (renamed when they change). */
/** The streamed layers' part: the handler, and which streams there are. */
const STREAMS_PART = (base, streams) => `
// ---- The streamed layers (shared/tools/streams-handler.mjs) ----
${handlerCode('streams-handler.mjs')}
const STREAMS_CFG = ${JSON.stringify({ prefix: `${base}${STREAMS_PATH}`, streams })};
`;

const WORKER = (prefix, photos, base, streams, comments) => `// Made by the EcoScapes build (shared/tools/tiles-worker.mjs): the map files
// at ${prefix ?? '(none here)'}/, from the R2 bucket bound as TILES${photos ? ', the photos at /photos/, from the one bound as PHOTOS' : ''}${comments ? ', the comments at /comments/, in the one bound as COMMENTS' : ''}${streams ? ', the streamed layers at /streams/' : ''}.
const PREFIX = ${JSON.stringify(prefix ? `${prefix}/` : null)};
${photos ? PHOTOS_PART(base, photos) : ''}${comments ? COMMENTS_PART(base) : ''}${streams ? STREAMS_PART(base, streams) : ''}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    ${photos ? 'const photo = await handlePhotos(request, env, PHOTOS_CFG);\n    if (photo) return photo;' : ''}
    ${comments ? 'const comment = await handleComments(request, env, COMMENTS_CFG);\n    if (comment) return comment;' : ''}
    ${streams ? 'const streamed = await handleStreams(request, env, STREAMS_CFG);\n    if (streamed) return streamed;' : ''}
    if (!PREFIX || !url.pathname.startsWith(PREFIX)) return env.ASSETS.fetch(request);
    if (!env.TILES) return new Response('The map files bucket is not bound: in the Pages project, Settings, Bindings, add the R2 bucket as TILES.', { status: 500 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
    let key;
    try {
      key = decodeURIComponent(url.pathname.slice(PREFIX.length));
    } catch {
      return new Response('Bad address', { status: 400 });
    }
    if (!key) return new Response('Not found', { status: 404 });
    // One range, as the map asks: bytes=a-b, bytes=a- or bytes=-n.
    const m = /^bytes=([0-9]*)-([0-9]*)$/.exec(request.headers.get('range') || '');
    const range = !m || (!m[1] && !m[2]) ? undefined
      : !m[1] ? { suffix: +m[2] }
      : m[2] ? { offset: +m[1], length: +m[2] - +m[1] + 1 } : { offset: +m[1] };
    let obj;
    try {
      obj = request.method === 'HEAD' ? await env.TILES.head(key)
        : await env.TILES.get(key, { range, onlyIf: request.headers });
    } catch {
      // A range past the file's end is the reader's mistake: a 416 with the
      // file's size, as PMTiles expects. Anything else is the bucket having a
      // bad moment, and said so: a bare 416 here PMTiles takes for "the file
      // was replaced", and it then skips every cache for that file all visit.
      const head = await env.TILES.head(key).catch(() => null);
      if (head && range && ('suffix' in range ? false : range.offset >= head.size))
        return new Response(null, { status: 416, headers: { 'content-range': \`bytes */\${head.size}\` } });
      return new Response('The map files are not answering just now.', { status: 503, headers: { 'retry-after': '2' } });
    }
    if (!obj) return new Response('Not found', { status: 404 });
    // Counted, if a dataset is bound as ANALYTICS: one data point a request
    // answered, by file. It is written without waiting and costs no request.
    const count = (bytes) => {
      try { env.ANALYTICS?.writeDataPoint({ indexes: [key.slice(0, 96)], blobs: [key], doubles: [1, bytes] }); } catch { /* counting must never break a tile */ }
    };
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('etag', obj.httpEtag);
    headers.set('accept-ranges', 'bytes');
    headers.set('cache-control', url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
    if (request.method === 'HEAD') {
      headers.set('content-length', String(obj.size));
      return new Response(null, { headers });
    }
    // A condition that stopped the read: the browser's copy still good (304),
    // or one asked to match that didn't (412).
    if (!('body' in obj)) {
      const fresh = request.headers.has('if-none-match') || request.headers.has('if-modified-since');
      return new Response(null, { status: fresh ? 304 : 412, headers });
    }
    if (range) {
      const offset = 'suffix' in range ? Math.max(0, obj.size - range.suffix) : range.offset;
      const length = Math.min('suffix' in range ? range.suffix : (range.length ?? obj.size - offset), obj.size - offset);
      headers.set('content-range', \`bytes \${offset}-\${offset + length - 1}/\${obj.size}\`);
      headers.set('content-length', String(length));
      count(length);
      return new Response(obj.body, { status: 206, headers });
    }
    headers.set('content-length', String(obj.size));
    count(obj.size);
    return new Response(obj.body, { headers });
  },
};
`;

export default function tilesWorker() {
  return {
    name: 'ecoscapes:tiles-worker',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const at = process.env.PUBLIC_TILES_BASE || '';
        // The map files, only when they're on this site: a path, not another host.
        const prefix = at.startsWith('/') ? at.replace(/\/$/, '') : null;
        const photos = portalPhotos();
        const found = portalStreams();
        const streams = Object.keys(found).length ? found : null;
        const comments = portalComments();
        if (!prefix && !photos && !streams && !comments) return;
        const base = (process.env.PUBLIC_BASE_PATH || '/').replace(/\/$/, '');
        const include = [...(prefix ? [`${prefix}/*`] : []), ...(photos ? [`${base}${PHOTOS_PATH}*`] : []), ...(comments ? [`${base}${COMMENTS_PATH}*`] : []), ...(streams ? [`${base}${STREAMS_PATH}*`] : [])];
        writeFileSync(new URL('_worker.js', dir), WORKER(prefix, photos, base, streams, comments));
        writeFileSync(new URL('_routes.json', dir), `${JSON.stringify({ version: 1, include, exclude: [] }, null, 2)}\n`);
        if (prefix) logger.info(`map files served by the site at ${prefix}/, from the R2 bucket bound as TILES (_worker.js)`);
        if (streams) logger.info(`streamed layers at ${base}${STREAMS_PATH}: ${Object.keys(streams).join(', ')}, each with its key from the Pages project's secrets (${[...new Set(Object.values(streams).map((s) => s.key).filter(Boolean))].join(', ') || 'none'})`);
        if (comments) logger.info(`comments taken at ${base}${COMMENTS_PATH}, in the R2 bucket bound as COMMENTS (_worker.js)`);
        if (photos) logger.info(`photos taken and served at ${base}${PHOTOS_PATH}, in the R2 bucket bound as PHOTOS${photos.review ? ', each waiting for review' : ''} (_worker.js)`);
      },
    },
  };
}
