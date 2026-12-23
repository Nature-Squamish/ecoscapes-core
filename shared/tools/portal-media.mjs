// In short: Puts a portal's story folders on the site under /media/, beside
// the core's public/media/ (shared/media.mjs): each tour's folder
// (<portal>/story/<name>/) at /media/stories/<name>/, Home's (<portal>/home/)
// at /media/home/, all but their .md files; and a media/ folder, if the
// portal has one, at /media/. Never a hidden (dot) file, such as .DS_Store.
// In dev, the files are served straight from the folders (with byte ranges,
// which Safari needs for video); in a build, they are copied into the
// finished site.
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lookup } from 'mrmime';
import { MEDIA_DIR, MOUNTS } from '../media.mjs';

const hidden = (f) => path.basename(f).startsWith('.');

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
          const rel = `media/${url.slice(prefix.length)}`, mount = MOUNTS.find((m) => rel.startsWith(m.at));
          const root = mount ? mount.dir : MEDIA_DIR;
          const file = path.join(root, rel.slice(mount ? mount.at.length : 'media/'.length));
          if (!file.startsWith(root + path.sep) || (mount && file.endsWith('.md')) || hidden(file) || !existsSync(file) || !statSync(file).isFile()) return next();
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
      // Before site/tools/unpublished.mjs, which takes a switched-off site's
      // photo back out.
      'astro:build:done': async ({ dir, logger }) => {
        if (existsSync(MEDIA_DIR)) {
          await cp(MEDIA_DIR, path.join(fileURLToPath(dir), 'media'), { recursive: true, force: true, filter: (f) => !hidden(f) });
          logger.info(`media/ copied from ${path.relative(process.cwd(), MEDIA_DIR) || '.'}`);
        }
        // The story folders after, so theirs win: each tour's and Home's, without
        // their words (.md). A folder of folders only those that are a story
        // (a tour's <name>.md), not drafts (_).
        const noMd = { recursive: true, force: true, filter: (f) => !f.endsWith('.md') && !hidden(f) };
        for (const m of MOUNTS) {
          if (!existsSync(m.dir)) continue;
          const to = path.join(fileURLToPath(dir), m.at);
          if (!m.each) {
            await cp(m.dir, to, noMd);
            continue;
          }
          for (const name of readdirSync(m.dir)) {
            if (name.startsWith('_') || !existsSync(path.join(m.dir, name, m.each(name)))) continue;
            await cp(path.join(m.dir, name), path.join(to, name), noMd);
          }
        }
        logger.info('the stories\' and sites\' folders copied to media/');
      },
    },
  };
}
