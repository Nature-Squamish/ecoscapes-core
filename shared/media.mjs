// In short: Where a /media/... file lives. Each story's photos and videos are
// in its own folder, beside its words: a tour's in <portal>/ecotour/<name>/,
// served at /media/stories/<name>/; Home's in <portal>/home/, at /media/home/;
// an EcoSite's in <portal>/ecosite/<name>/, at /media/sites/<name>/ (never
// their .md files). Anything else under /media/ is the portal's media/ folder
// if it has one, else the core's public/ (what every portal shares, the
// animals in public/media/animals/). shared/tools/portal-media.mjs serves and
// copies them.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { portalPath } from './portal-dir.mjs';

/** The portal's media folder, absolute. */
export const MEDIA_DIR = portalPath('media');
/** The EcoSites' folders, absolute: one each, named for its tour. */
export const SITES_DIR = portalPath('ecosite');
/** Where a site's folder is served: /media/sites/<name>/. */
export const SITES_AT = 'media/sites/';
/** The tours' folders, absolute: one each, its words in <name>/<name>.md. */
export const TOURS_DIR = portalPath('ecotour');
/** Home's folder, absolute: home.md, its backdrop, film, photos and phone/. */
export const HOME_DIR = portalPath('home');
/** The story folders, each at its own address: where under /media/, the
 *  folder, and (for a folder of folders) the file that makes one count. */
export const MOUNTS = [
  { at: SITES_AT, dir: SITES_DIR, each: () => 'site.md' },
  { at: 'media/stories/', dir: TOURS_DIR, each: (name) => `${name}.md` },
  { at: 'media/home/', dir: HOME_DIR },
];
/** The core's public/ folder, absolute. */
const CORE_PUBLIC = path.join(process.cwd(), 'public');

/** The file behind a site address ('/media/x/y.jpg'): the portal's if it has
 *  it, else the core's public/ one, else (a file not made yet) where the
 *  portal's would be. */
export function mediaFile(url) {
  const rel = url.replace(/^\/+/, '').split(/[?#]/)[0];
  const mount = MOUNTS.find((m) => rel.startsWith(m.at));
  if (mount) return path.join(mount.dir, rel.slice(mount.at.length));
  if (!rel.startsWith('media/')) return path.join(CORE_PUBLIC, rel);
  const mine = portalPath(rel);
  if (existsSync(mine)) return mine;
  const core = path.join(CORE_PUBLIC, rel);
  return existsSync(core) ? core : mine;
}
