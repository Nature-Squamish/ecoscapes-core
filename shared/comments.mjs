// In short: Whether this portal takes comments on the map, from portal.md's
// comments: setting, read the same way by the build, the dev server and the
// pages.
//
//   comments:
//     contact: hello@example.org   # where "get in touch" in the box writes to
//
// (`comments: true` alone works too; the box then says "get in touch"
// without a link.)
//
// Comments are kept in an R2 bucket of their own, bound to the Pages project
// as COMMENTS (docs/RUNNING-A-PORTAL.md), a file each under comments/.
import { portalSettings } from './tools/portal-files.mjs';

/** Where the comments' addresses start, under the site's base. */
export const COMMENTS_PATH = '/comments/';

/** portal.md's comments:, or null when the portal takes none. */
export function portalComments() {
  const c = portalSettings().comments;
  if (!c) return null;
  const contact = typeof c === 'object' && typeof c.contact === 'string' && /^[^\s@]+@[^\s@]+$/.test(c.contact.trim()) ? c.contact.trim() : undefined;
  return { contact };
}
