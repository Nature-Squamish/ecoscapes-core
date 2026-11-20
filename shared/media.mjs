// In short: Where a /media/... file lives. A portal's photos, panoramas and
// filmed stories are in its own media/ folder (<portal>/media/), served at
// /media/ as if they were in public/; the core keeps only what every portal
// shares (the animals, in public/media/animals/). A file in both: the
// portal's wins. shared/tools/portal-media.mjs serves and copies them.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { portalPath } from './portal-dir.mjs';

/** The portal's media folder, absolute. */
export const MEDIA_DIR = portalPath('media');
/** The core's public/ folder, absolute. */
const CORE_PUBLIC = path.join(process.cwd(), 'public');

/** The file behind a site address ('/media/x/y.jpg'): the portal's if it has
 *  it, else the core's public/ one, else (a file not made yet) where the
 *  portal's would be. */
export function mediaFile(url) {
  const rel = url.replace(/^\/+/, '').split(/[?#]/)[0];
  if (!rel.startsWith('media/')) return path.join(CORE_PUBLIC, rel);
  const mine = portalPath(rel);
  if (existsSync(mine)) return mine;
  const core = path.join(CORE_PUBLIC, rel);
  return existsSync(core) ? core : mine;
}
