// In short: Where a portal's map files are: portal.md's tiles: block -- the
// tile host the site reads them from, the R2 bucket `npm run layer -- upload`
// writes them to, and the folder on it this version's layers and outlines sit
// in. The same for the site (astro.config.mjs, shared/lib/paths.ts), the
// checks and the tools (shared/tools/portal.py reads the same block).
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { PORTAL_ABS } from './portal-dir.mjs';

/** A portal's tiles: { host, bucket, folder }, from its portal.md (this
 *  portal's when no folder is given). host is '' when it names none: the
 *  site then reads the files from public/tiles. */
export function portalTiles(dir = PORTAL_ABS) {
  const md = path.join(dir, 'portal.md');
  const m = existsSync(md) && readFileSync(md, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const t = (m && parse(m[1])?.tiles) || {};
  const folder = (t.folder ?? 'v2/').replace(/^\/+/, '').replace(/\/?$/, '/');
  return { host: (t.host ?? '').replace(/\/$/, ''), bucket: t.bucket ?? null, folder };
}
