// In short: Where a /media/... file lives. Each story's photos and videos are
// in its own folder, beside its words: a tour's in <portal>/story/<name>/,
// served at /media/stories/<name>/ (a site's 360° photo among them); Home's in
// <portal>/home/, at /media/home/ (never their .md files). Anything else under /media/ is the portal's media/ folder
// if it has one, else the core's public/ (what every portal shares, the
// animals in public/media/animals/). shared/tools/portal-media.mjs serves and
// copies them.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { mainFile, portalPath } from './portal-dir.mjs';

/** The portal's media folder, absolute. */
export const MEDIA_DIR = portalPath('media');
/** The tours' folders, absolute: one each, its words in <name>/eagle-<name>.md. */
export const TOURS_DIR = portalPath('story');
/** Home's folder, absolute: home.md, its backdrop, film, photos and phone/. */
export const HOME_DIR = portalPath('home');
/** The story folders, each at its own address: where under /media/, the
 *  folder, and (for a folder of folders) the file that makes one count. */
export const MOUNTS = [
  { at: 'media/stories/', dir: TOURS_DIR, each: (name) => mainFile(path.join(TOURS_DIR, name), name) },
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
