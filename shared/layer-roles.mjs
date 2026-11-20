// In short: Each layer's role on the map's web (Fellow Life, Pressured By,
// Protected By), worked out when the site builds rather than kept in a list:
// the layer's own `role` in layers.json if it has one, else its concept's in
// the ontology (<portal>/ontology/ontology.json), or the nearest concept over
// it, its sub-theme's or its theme's. A portal with no ontology gives each
// layer a `role`, or its layers have none. connections.json keeps only
// what can't be worked out: where the web starts, and the links.
import { existsSync, readFileSync } from 'node:fs';
import { portalPath } from './portal-dir.mjs';

/** The three roles, the same in every portal (their colours are data, not
 *  brand). A portal's connections.json can name them its own way. */
export const ROLES = {
  life: { name: 'Fellow Life', colour: '#9fd36b' },
  pressures: { name: 'Pressured By', colour: '#f0a060' },
  protection: { name: 'Protected By', colour: '#7ab8f0' },
};
/** The ontology's word for each role. */
const ROLE_OF = { value: 'life', stressor: 'pressures', capacity: 'protection' };

/** The ontology's role for each concept id ({} without an ontology). */
function ontologyRoles() {
  const f = portalPath('ontology/ontology.json');
  if (!existsSync(f)) return {};
  return Object.fromEntries(JSON.parse(readFileSync(f, 'utf8')).nodes.map((n) => [n.id, n.role]));
}

/** A layer's role, and where it came from: [role, 'layers.json' | concept id] or [null]. */
export function roleOf(e, roles = ontologyRoles()) {
  if (e.role) {
    if (!(e.role in ROLES)) throw new Error(`layers.json: "${e.id}" has role "${e.role}": one of ${Object.keys(ROLES).join(', ')}`);
    return [e.role, 'layers.json'];
  }
  const m = e.map ?? {};
  for (const place of [(e.concept ?? '').replaceAll('.', '-'), m.subtheme, m.theme]) {
    const parts = (place ?? '').match(/^\d+(?:-\d+)*/)?.[0].split('-') ?? [];
    while (parts.length) {
      const c = parts.join('.');
      if (ROLE_OF[roles[c]]) return [ROLE_OF[roles[c]], c];
      parts.pop();
    }
  }
  return [null];
}

/** The web's roles, each with its layers in the layers' order: the core's
 *  three, named as the portal's connections.json names them. */
export function webRoles(layers, named = {}) {
  const roles = ontologyRoles();
  const out = Object.fromEntries(Object.entries(ROLES).map(([k, r]) => [k, { ...r, ...(named[k] ?? {}), layers: [] }]));
  for (const e of layers) {
    const [r] = roleOf(e, roles);
    if (r) out[r].layers.push(e.id);
  }
  return out;
}
