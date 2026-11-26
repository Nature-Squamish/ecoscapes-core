// In short: `npm run dev` reads the map files from the portal's bucket, so a
// fresh clone of the core shows the whole map with nothing to download first.
// The map asks for /tiles/... in dev (shared/lib/paths.ts). A file in the
// core's public/tiles/ is served from there, as before: a layer just built
// shows before it's uploaded. Any other is fetched, a byte range at a time,
// from where the built site reads it (shared/tiles.mjs): portal.md's
// tiles: host, or else its site:'s /map-files/ (the bucket, through the
// site's worker). Nothing is kept on disk.
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { portalTiles, SITE_TILES_PATH } from '../tiles.mjs';
import { portalSettings } from './portal-files.mjs';

const PUBLIC_TILES = path.join(process.cwd(), 'public', 'tiles');
const PASS_ON = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'cache-control'];

/** Where dev fetches the map files it hasn't got: an address, or '' (none). */
export function devTilesRemote() {
  if (process.env.PUBLIC_TILES_BASE?.startsWith('http')) return process.env.PUBLIC_TILES_BASE.replace(/\/$/, '');
  const t = portalTiles();
  if (t.host) return t.host;
  const site = portalSettings().site;
  return t.bucket && site ? `${site.replace(/\/$/, '')}${SITE_TILES_PATH}` : '';
}

/** A /tiles/ path's key in the bucket, as shared/lib/paths.ts tile() makes it. */
const keyOf = (rest, folder) =>
  rest.startsWith('values/') ? `${folder}${rest}`
  : rest.startsWith('outlines/') ? `${folder}${rest}`
  : rest;

/** @param {string} base the site's base path */
export default function devTiles(base = '/') {
  const prefix = `${base.replace(/\/$/, '')}/tiles/`;
  return {
    name: 'ecoscapes:dev-tiles',
    hooks: {
      'astro:server:setup': ({ server, logger }) => {
        const remote = devTilesRemote();
        const { folder } = portalTiles();
        logger.info(remote ? `map files not in public/tiles come from ${remote}` : 'map files from public/tiles only (portal.md names no tiles: host, nor a site: with a bucket)');
        server.middlewares.use(async (req, res, next) => {
          const url = decodeURIComponent((req.url || '').split('?')[0]);
          if (!remote || !url.startsWith(prefix) || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
          const rest = url.slice(prefix.length);
          if (rest.startsWith('fonts/')) return next();
          const local = path.join(PUBLIC_TILES, rest);
          if (local.startsWith(PUBLIC_TILES + path.sep) && existsSync(local) && statSync(local).isFile()) return next();
          try {
            const headers = {};
            for (const h of ['range', 'if-none-match', 'if-modified-since']) if (req.headers[h]) headers[h] = req.headers[h];
            const r = await fetch(`${remote}/${keyOf(rest, folder)}`, { method: req.method, headers });
            res.statusCode = r.status;
            for (const h of PASS_ON) { const v = r.headers.get(h); if (v) res.setHeader(h, v); }
            if (req.method === 'HEAD' || !r.body) return res.end();
            // pipeline, not pipe: a download cut off part way (the bucket
            // closing the connection) is an error here, not an unhandled one
            // that stops the dev server. The browser's request is ended
            // short, so the map sees it fail rather than a cut-short file.
            await pipeline(Readable.fromWeb(r.body), res);
          } catch (e) {
            if (res.headersSent) return void res.destroy();
            res.statusCode = 502;
            res.end(`Couldn't fetch ${rest} from ${remote}: ${e.message}`);
          }
        });
      },
    },
  };
}
