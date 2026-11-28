// In short: The portal this site is built for, as the pages see it. Its folder
// is named at build time (shared/portal-dir.mjs); a file in it is imported as
// '@portal/<file>', or read off disk with portalFile().
import { resolve } from 'node:path';

/** The portal folder, from the repo (portals/example unless PORTAL_DIR
 *  says otherwise), set at build time by astro.config.mjs. */
export const PORTAL_DIR: string = __PORTAL_DIR__;

/** A file in the portal: as a path from the repo, for messages. */
export const portalRel = (file: string) => `${PORTAL_DIR}/${file}`;
/** A file in the portal: as an absolute path, for reading. */
export const portalFile = (file: string) => resolve(PORTAL_DIR, file);

export { portalHas, portalText } from '../tools/portal-files.mjs';
import { portalHas, portalSettings } from '../tools/portal-files.mjs';

/** Whether search engines may list the portal (portal.md's search-engines:):
 *  Home, the Map, the tours and EcoPLAN. Off unless it says true. The field
 *  sites don't ask; the Director, the report and unlisted tours are never
 *  listed. */
export const SEARCHABLE: boolean = portalSettings()['search-engines'] === true;

/** The help tours' demos (portal.md's tour:): for each kind of page, the
 *  address the tour sets up first, to show everything it points at --
 *  `map:` a /map address with its layers and view, `story:` a card of a
 *  story with a map, a key and a chart. Without one, a tour shows the page
 *  as it is. */
const demos = (portalSettings().tour ?? {}) as { map?: string; story?: string };
export const TOUR_DEMO = { map: demos.map ? asset(demos.map) : undefined, story: demos.story ? asset(demos.story) : undefined };

/** Whether the portal has a Home: its own story at /, as Nature Squamish's
 *  does. Without one, its tour called home is the first page, or the Map. */
export const HAS_HOME = portalHas('home.md');

export { firstPage, MODULES, modulesOn, on } from '../modules.mjs';
import { on } from '../modules.mjs';

/** The Director, where stories are written: part of EcoTours, and there too
 *  for a portal with a Home of its own to write. */
export const DIRECTOR = on('ecotour') || HAS_HOME;

import { asset } from './paths';
import { MODULES } from '../modules.mjs';
/** A module's address, or a page in it ('ecosite', 'feather-park-01/'), with
 *  the site's base path. Ask on() first: this doesn't. */
export const moduleHref = (id: keyof typeof MODULES, rest = '') => asset(`${MODULES[id].path}${rest}`);

import { portalLogo } from '../brand/brand.mjs';
/** The portal's own logo (portal.md's brand: logo:), or null. */
export const OWN_LOGO: string | null = portalLogo();
/** The logo for a dark page: the portal's, else EcoScapes's white one. */
export const LOGO = OWN_LOGO ?? asset('/img/ecoscapes-logo-white.png');
