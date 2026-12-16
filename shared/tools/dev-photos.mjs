// In short: `npm run dev` takes, lists and serves photos as the live site
// does, kept in a folder on this Mac (.dev-photos/, never committed) in place
// of the R2 bucket. The same code answers (shared/tools/photos-handler.mjs);
// only the bucket under it is different, and there's no edge cache. Posts
// with published: false take photos here too, as dev shows them. The review
// key in dev is "dev", unless PHOTOS_KEY in the env says otherwise. The
// comments people leave (shared/tools/comments-handler.mjs) are kept the same
// way in .dev-comments/.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { handlePhotos } from './photos-handler.mjs';
import { handleComments } from './comments-handler.mjs';
import { COMMENTS_PATH, portalComments } from '../comments.mjs';
import { PHOTOS_PATH, portalPhotos, postNames } from '../photos.mjs';

const ROOT = path.join(process.cwd(), '.dev-photos');
const COMMENTS_ROOT = path.join(process.cwd(), '.dev-comments');

/** An R2 bucket's few calls the handler makes, on files: each object a file,
 *  its type and metadata in a .meta.json beside it. */
export function diskBucket(root) {
  const file = (key) => {
    const p = path.resolve(root, key);
    if (!p.startsWith(root + path.sep)) throw new Error('bad key');
    return p;
  };
  const metaOf = (key) => {
    const m = file(key) + '.meta.json';
    return existsSync(m) ? JSON.parse(readFileSync(m, 'utf8')) : {};
  };
  const object = (key) => {
    const p = file(key);
    if (!existsSync(p)) return null;
    const meta = metaOf(key);
    const bytes = readFileSync(p);
    const etag = `"${statSync(p).mtimeMs.toString(36)}"`;
    return {
      key, size: bytes.length, httpEtag: etag, uploaded: statSync(p).mtime,
      httpMetadata: meta.http || {}, customMetadata: meta.custom || {},
      body: new Blob([bytes]).stream(),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
      writeHttpMetadata(h) {
        if (meta.http?.contentType) h.set('content-type', meta.http.contentType);
        if (meta.http?.cacheControl) h.set('cache-control', meta.http.cacheControl);
      },
    };
  };
  const walk = (dir) => (!existsSync(dir) ? [] : readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.meta.json') ? [] : [path.join(dir, d.name)]));
  return {
    async put(key, data, opts = {}) {
      const p = file(key);
      // A stream (approve passes one object's body straight to the next) or a
      // blob is read whole first: files on disk need no length up front.
      if (data instanceof ReadableStream || data instanceof Blob) data = await new Response(data).arrayBuffer();
      mkdirSync(path.dirname(p), { recursive: true });
      writeFileSync(p, Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data));
      writeFileSync(p + '.meta.json', JSON.stringify({ http: opts.httpMetadata || {}, custom: opts.customMetadata || {} }));
    },
    async get(key) { return object(key); },
    async head(key) { return object(key); },
    async delete(keys) {
      for (const k of [].concat(keys)) { rmSync(file(k), { force: true }); rmSync(file(k) + '.meta.json', { force: true }); }
    },
    async list({ prefix = '' } = {}) {
      const objects = walk(root).map((p) => path.relative(root, p).split(path.sep).join('/')).filter((k) => k.startsWith(prefix)).sort().map((k) => object(k));
      return { objects, truncated: false };
    },
  };
}

/** @param {string} base the site's base path */
export default function devPhotos(base = '/') {
  const photos = portalPhotos();
  const comments = portalComments();
  const root = base.replace(/\/$/, '');
  const prefix = `${root}${PHOTOS_PATH}`;
  const commentsPrefix = `${root}${COMMENTS_PATH}`;
  return {
    name: 'ecoscapes:dev-photos',
    hooks: {
      'astro:server:setup': ({ server, logger }) => {
        if (!photos && !comments) return;
        mkdirSync(ROOT, { recursive: true });
        if (comments) mkdirSync(COMMENTS_ROOT, { recursive: true });
        const env = { PHOTOS: diskBucket(ROOT), COMMENTS: diskBucket(COMMENTS_ROOT), PHOTOS_KEY: process.env.PHOTOS_KEY || 'dev' };
        logger.info(`${[photos && 'photos in .dev-photos/', comments && 'comments in .dev-comments/'].filter(Boolean).join(', ')} kept here (review key: ${process.env.PHOTOS_KEY ? 'PHOTOS_KEY' : 'dev'})`);
        server.middlewares.use(async (req, res, next) => {
          const forComments = comments && req.url?.startsWith(commentsPrefix);
          if (!forComments && !(photos && req.url?.startsWith(prefix))) return next();
          try {
            const url = `http://${req.headers.host || 'localhost'}${req.url}`;
            const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req);
            const request = new Request(url, { method: req.method, headers: /** @type {any} */ (req.headers), body, duplex: 'half' });
            const out = forComments ? await handleComments(request, env, { prefix: commentsPrefix })
              : await handlePhotos(request, env, { prefix, posts: postNames({ all: true }), review: photos.review, radius: photos.radius });
            if (!out) return next();
            res.statusCode = out.status;
            out.headers.forEach((v, k) => res.setHeader(k, v));
            res.end(Buffer.from(await out.arrayBuffer()));
          } catch (e) {
            // In the terminal, not the page, as the live site does.
            logger.error(`photos: ${e?.stack || e}`);
            res.statusCode = 500;
            res.end('Something went wrong on the dev server.');
          }
        });
      },
    },
  };
}
