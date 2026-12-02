// In short: Puts a portal's media/ folder at /media/ on the site, beside the
// core's public/media/ (shared/media.mjs). In dev, its files are served
// straight from the folder (with byte ranges, which Safari needs for video);
// in a build, the folder is copied into the finished site. Each EcoSite's
// folder (<portal>/ecosite/<name>/) goes at /media/sites/<name>/ the same
// way, all but its site.md.
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lookup } from 'mrmime';
import { MEDIA_DIR, SITES_AT, SITES_DIR } from '../media.mjs';

/** @param {string} base the site's base path ('/' or '/<repo>/') */
export default function portalMedia(base = '/') {
  const prefix = `${base.replace(/\/$/, '')}/media/`;
  return {
    name: 'ecoscapes:portal-media',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use((req, res, next) => {
          const url = decodeURIComponent((req.url || '').split('?')[0]);
          if (!url.startsWith(prefix)) return next();
          const rel = url.slice(prefix.length), site = `media/${rel}`.startsWith(SITES_AT);
          const root = site ? SITES_DIR : MEDIA_DIR;
          const file = path.join(root, site ? `media/${rel}`.slice(SITES_AT.length) : rel);
          if (!file.startsWith(root + path.sep) || (site && file.endsWith('.md')) || !existsSync(file) || !statSync(file).isFile()) return next();
          const size = statSync(file).size;
          res.setHeader('content-type', lookup(file) || 'application/octet-stream');
          res.setHeader('accept-ranges', 'bytes');
          res.setHeader('cache-control', 'no-cache');
          const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
          if (range) {
            const start = range[1] ? +range[1] : Math.max(0, size - +range[2]);
            const end = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
            if (start >= size || start > end) { res.statusCode = 416; res.setHeader('content-range', `bytes */${size}`); return res.end(); }
            res.statusCode = 206;
            res.setHeader('content-range', `bytes ${start}-${end}/${size}`);
            res.setHeader('content-length', end - start + 1);
            return req.method === 'HEAD' ? res.end() : createReadStream(file, { start, end }).pipe(res);
          }
          res.setHeader('content-length', size);
          return req.method === 'HEAD' ? res.end() : createReadStream(file).pipe(res);
        });
      },
      // Before ecosite/tools/unpublished.mjs, which takes an unpublished
      // post's folder back out.
      'astro:build:done': async ({ dir, logger }) => {
        if (existsSync(MEDIA_DIR)) {
          await cp(MEDIA_DIR, path.join(fileURLToPath(dir), 'media'), { recursive: true, force: true });
          logger.info(`media/ copied from ${path.relative(process.cwd(), MEDIA_DIR) || '.'}`);
        }
        if (!existsSync(SITES_DIR)) return;
        for (const name of readdirSync(SITES_DIR)) {
          const from = path.join(SITES_DIR, name);
          if (!existsSync(path.join(from, 'site.md'))) continue;
          await cp(from, path.join(fileURLToPath(dir), SITES_AT, name), { recursive: true, force: true, filter: (f) => !f.endsWith('.md') });
        }
        logger.info('the EcoSites\' folders copied to media/sites/');
      },
    },
  };
}
