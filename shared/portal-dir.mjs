// In short: Which portal this build is for. Every piece of code that reads a
// portal's files (its settings, stories, sites, layers, brand) finds them
// through here: Astro and Vite via astro.config.mjs (the @portal/ alias and
// the __PORTAL_DIR__ constant), the build helpers and Node tools directly. The
// Python tools have the same rule in shared/tools/portal.py.
//
// PORTAL_DIR in the env names the folder; without it, the example portal.
// A real portal is its own repo, beside this one:
//   PORTAL_DIR=../ecoscapes-portal-nature-squamish npm run dev
import { existsSync } from 'node:fs';
import path from 'node:path';

/** The portal folder, absolute. */
export const PORTAL_ABS = path.resolve(process.env.PORTAL_DIR || 'portals/example');
/** The same, as a path from where the build runs (the repo), for messages and
 *  for reading files with join(process.cwd(), ...). */
export const PORTAL_DIR = path.relative(process.cwd(), PORTAL_ABS) || '.';
/** A file in the portal, absolute. */
export const portalPath = (...parts) => path.join(PORTAL_ABS, ...parts);
/** The name of a story's main file (Eagle's), in its folder `dir`:
 *  eagle-<name>.md, or <name>.md in a portal that hasn't renamed its own. */
export const mainFile = (dir, name) => (existsSync(path.join(dir, `eagle-${name}.md`)) ? `eagle-${name}.md` : `${name}.md`);
