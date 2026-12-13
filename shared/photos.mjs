// In short: Whether this portal takes photos at its posts, and on what terms:
// portal.md's photos: block, read the same way by the build, the dev server
// and the pages. Without the block, Add your photograph still asks for one
// and shows the send, but nothing leaves the phone.
//
//   photos:
//     review: true     # new photos wait for a yes on /ecosite/review/ (default)
//     radius: 300      # metres from the post a phone must be to send one
//     privacy: [...]   # what's said before the first send, a line each
//
// The bucket itself is bound to the Pages project as PHOTOS, and the review
// key set there as the secret PHOTOS_KEY (docs/RUNNING-A-PORTAL.md).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { portalPath } from './portal-dir.mjs';
import { portalSettings } from './tools/portal-files.mjs';

/** Where the photos' addresses start, under the site's base. */
export const PHOTOS_PATH = '/photos/';

/** portal.md's photos:, or null when the portal takes none. */
export function portalPhotos() {
  const p = portalSettings().photos;
  if (!p) return null;
  return { review: p === true || p.review !== false, radius: Number(p.radius) || 300 };
}

/** Every post's id, the only places a photo can be added to: the same ids as
 *  the post pages (/ecosite/<id>/), which are the names of the folders holding
 *  a site.md (src/content.config.ts). A post with published: false has no
 *  page, so takes none, except in `npm run dev` (`all`), which shows it. */
export function postNames({ all = false } = {}) {
  const dir = portalPath('ecosite');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((f) => f.isDirectory() && existsSync(`${dir}/${f.name}/site.md`)).flatMap((f) => {
    let data = {};
    try {
      const m = readFileSync(`${dir}/${f.name}/site.md`, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
      data = (m && parse(m[1])) || {};
    } catch {
      return []; // a file the build will stop on anyway
    }
    if (data.published === false && !all) return [];
    // Only ids an address can carry (the handler takes [\w-]+).
    return /^[\w-]+$/.test(f.name) ? [f.name] : [];
  });
}
