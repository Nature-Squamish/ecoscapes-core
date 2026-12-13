// In short: The organisation's header for a list page (Stories, EcoSite
// galleries), its menus made as the landing page makes them.
import { parse as parseYaml } from 'yaml';
import navHtml from '@portal/header/wp-nav.html?raw';
import wpClass from '@portal/header/wp-body-class.txt?raw';
import { asset } from '../../shared/lib/paths';
import { moduleHref, on, portalHas, portalText } from '../../shared/lib/portal';
import { portalPhotos } from '../../shared/photos.mjs';
import { listStories } from '../../shared/story/files';
import { menuSections, sectionNav } from './nav';

/** Where the EcoSite galleries are, or nothing where the portal has no
 *  EcoSites or takes no photos. */
export const GALLERIES = on('ecosite') && portalPhotos() ? asset('/ecosite-galleries/') : undefined;

/** The list of EcoSites, or nothing where the portal has none. */
export const SITES = on('ecosite') ? moduleHref('ecosite') : undefined;

/** The header's markup, and the body classes it is dressed by: where the
 *  portal has one and home/landing.md names the stories behind its menus.
 *  Else nothing. */
export function orgHeader(): { html: string; bodyClass?: string } {
  const menus: string[] = portalHas('header/wp-nav.html') && portalHas('home/landing.md')
    ? parseYaml(portalText('home/landing.md').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '')?.menus ?? []
    : [];
  if (!menus.length) return { html: '' };
  const stories = listStories();
  const html = sectionNav(navHtml, menuSections(menus.flatMap((slug) => stories.find((s) => s.slug === slug) ?? [])), asset('/map/'), asset('/'), on('ecotour') ? moduleHref('ecotour') : undefined, GALLERIES, SITES);
  return { html, bodyClass: `${wpClass.trim()} site-nav` };
}
