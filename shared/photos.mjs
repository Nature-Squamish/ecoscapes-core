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
import { existsSync, readdirSync } from 'node:fs';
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

/** Every post's name, the only places a photo can be added to. */
export function postNames() {
  const dir = portalPath('ecosite');
  return existsSync(dir) ? readdirSync(dir).filter((f) => /^[\w-]+\.md$/.test(f) && !/^readme\.md$/i.test(f)).map((f) => f.replace(/\.md$/, '')) : [];
}
