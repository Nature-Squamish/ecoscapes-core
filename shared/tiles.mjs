// In short: Where a portal's map files are: portal.md's tiles: block -- the
// tile host the site reads them from, the R2 bucket `npm run layer -- upload`
// writes them to, and the folder on it this version's layers and outlines sit
// in. The same for the site (astro.config.mjs, shared/lib/paths.ts), the
// checks and the tools (shared/tools/portal.py reads the same block).
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { PORTAL_ABS } from './portal-dir.mjs';

/** Where the site serves the map files itself, when portal.md's tiles: names
 *  a bucket and no host: a small worker added to the build
 *  (shared/tools/tiles-worker.mjs) answers this path from the bucket, so a
 *  portal needs no domain of its own. */
export const SITE_TILES_PATH = '/map-files';

/** A portal's tiles: { host, bucket, folder }, from its portal.md (this
 *  portal's when no folder is given). host is '' when it names none: the
 *  site then serves them itself from the bucket (SITE_TILES_PATH), or, with
 *  no bucket either, from public/tiles. */
export function portalTiles(dir = PORTAL_ABS) {
  const md = path.join(dir, 'portal.md');
  const m = existsSync(md) && readFileSync(md, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const t = (m && parse(m[1])?.tiles) || {};
  // folder: '' (or '/') is the bucket's top; left out, v2/. The same rule as
  // shared/tools/portal.py.
  const f = String(t.folder ?? 'v2/').replace(/^\/+|\/+$/g, '');
  const folder = f ? `${f}/` : '';
  return { host: (t.host ?? '').replace(/\/$/, ''), bucket: t.bucket ?? null, folder };
}

/** What a build reads the map files from: the custom domain portal.md's
 *  tiles: host names; else the site's own SITE_TILES_PATH, when it names a
 *  bucket; else '' (public/tiles, in the build itself).
 *  @param {{host: string, bucket: string|null}} tiles @param {string} base the site's base path */
export const tilesBase = (tiles, base = '/') =>
  tiles.host || (tiles.bucket ? `${base.replace(/\/$/, '')}${SITE_TILES_PATH}` : '');
