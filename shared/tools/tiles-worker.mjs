// In short: Lets a portal serve its own map files, with no domain of its own.
// When portal.md's tiles: names an R2 bucket and no host, the build reads the
// map files from /map-files/ on the site itself (shared/tiles.mjs), and this
// adds the two files Cloudflare Pages needs to answer that path from the
// bucket: _worker.js, which reads the bucket (bound to the Pages project as
// TILES), and _routes.json, which sends only /map-files/ to it. Every other
// page and file is served as it is, free and without running the worker.
//
// The bucket is bound once, in the Pages project: Settings, Bindings, Add,
// R2 bucket, variable name TILES. Give the bucket a custom domain later and
// name it in portal.md's tiles: host, and the next build reads from that
// instead, without the worker.
import { writeFileSync } from 'node:fs';

/** The worker: byte ranges (the map reads small pieces of big files), HEAD,
 *  ETags, and a day's caching (each build asks with a new ?v=). */
const WORKER = (prefix) => `// Made by the EcoScapes build (shared/tools/tiles-worker.mjs): the map files
// at ${prefix}/, from the R2 bucket bound as TILES.
const PREFIX = ${JSON.stringify(`${prefix}/`)};
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(PREFIX)) return env.ASSETS.fetch(request);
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
      return new Response(null, { status: 416 });
    }
    if (!obj) return new Response('Not found', { status: 404 });
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('etag', obj.httpEtag);
    headers.set('accept-ranges', 'bytes');
    headers.set('cache-control', 'public, max-age=86400');
    if (request.method === 'HEAD') {
      headers.set('content-length', String(obj.size));
      return new Response(null, { headers });
    }
    // A conditional request the browser's copy still answers.
    if (!('body' in obj)) return new Response(null, { status: 304, headers });
    if (range) {
      const offset = 'suffix' in range ? Math.max(0, obj.size - range.suffix) : range.offset;
      const length = Math.min('suffix' in range ? range.suffix : (range.length ?? obj.size - offset), obj.size - offset);
      headers.set('content-range', \`bytes \${offset}-\${offset + length - 1}/\${obj.size}\`);
      headers.set('content-length', String(length));
      return new Response(obj.body, { status: 206, headers });
    }
    headers.set('content-length', String(obj.size));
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
        // Only when the map files are on this site: a path, not another host.
        if (!at.startsWith('/')) return;
        const prefix = at.replace(/\/$/, '');
        writeFileSync(new URL('_worker.js', dir), WORKER(prefix));
        writeFileSync(new URL('_routes.json', dir), `${JSON.stringify({ version: 1, include: [`${prefix}/*`], exclude: [] }, null, 2)}\n`);
        logger.info(`map files served by the site at ${prefix}/, from the R2 bucket bound as TILES (_worker.js)`);
      },
    },
  };
}
