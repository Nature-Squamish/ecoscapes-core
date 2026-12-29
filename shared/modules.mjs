// In short: The modules a portal can have beside the Map, where each lives,
// and whether this portal has it. A module is on when the portal has what it
// needs and portal.md's modules: doesn't switch it off. Every page, link, pin
// and list asks on() (through shared/lib/portal.ts), so a module that's off
// leaves nothing behind: no page, no link, no pin.
import { existsSync, readdirSync } from 'node:fs';
import { mainFile, portalPath } from './portal-dir.mjs';
import { portalHas, portalSettings } from './tools/portal-files.mjs';

/** Each module: its address, and the file or folder it can't be without. */
export const MODULES = {
  /** The tours: the list, a page each, and the Director that writes them. */
  stories: { name: 'Stories', path: '/story/', needs: 'story/' },
  /** The area report, made from the Map's area tool. */
  ecoprofile: { name: 'EcoProfiles', path: '/ecoprofile/', needs: 'reports/biodiversity-profile.md' },
  /** The Data Sandbox. */
  sandbox: { name: 'Data Sandbox', path: '/data-sandbox/', needs: null },
};

/** Whether a module is on in this portal. */
export function on(id) {
  const m = MODULES[id];
  if (!m) throw new Error(`No module called ${id}: one of ${Object.keys(MODULES).join(', ')}`);
  if (portalSettings().modules?.[id] === false) return false;
  return !m.needs || portalHas(m.needs);
}

/** The portal's first page, at /: its Home (home/home.md); else its tour called
 *  home (story/home/eagle-home.md, with Stories on); else the Map. */
export function firstPage() {
  if (portalHas('home/home.md')) return 'home';
  if (on('stories') && portalHas(`story/home/${mainFile(portalPath('story', 'home'), 'home')}`)) return 'tour';
  return 'map';
}

/** Every module that's on, by id. */
export const modulesOn = () => Object.fromEntries(Object.keys(MODULES).map((id) => [id, on(id)]));

/** Whether any story has the site add-on: a site.md in its folder, which puts
 *  its 360° photo ahead of it and a photo to share at its end (site/). */
export const hasSites = () => on('stories') && readdirSync(portalPath('story')).some((n) => existsSync(portalPath('story', n, 'site.md')));
