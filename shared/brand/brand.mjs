// In short: A portal's own look: the colours and font its pages wear, from
// the `brand:` block of <portal>/portal.md. Each becomes a --brand-* custom
// property on every page (shared/layouts/Shell.astro); the pages' own names
// (--gold, --navy, --bg ...) are set from those. A portal that names none, or
// only some, gets EcoScapes's own for the rest.
//
// Brand colours only. What a colour *means* -- a layer's legend, a palette,
// the parts and roles of a story (yellow, moss, glacier, orange) -- is never
// the brand's, and stays the same in every portal.

import { portalHas, portalSettings as settings, portalText } from '../tools/portal-files.mjs';
import { DEFAULT_APP, DEFAULT_BRAND } from './defaults.mjs';

export { DEFAULT_APP, DEFAULT_BRAND };

/** The portal's brand: portal.md's brand: block over EcoScapes's own. Read
 *  here, not through astro:content, because Shell reads it, and Shell
 *  importing astro:content changes the order the pages' styles load in.
 *  (src/content.config.ts checks the same block, and stops the build on a
 *  colour that isn't #rrggbb.) */
export function portalBrand() {
  const own = settings().brand || {};
  return {
    colours: { ...DEFAULT_BRAND.colours, ...(own.colours ?? {}) },
    font: own.font ?? DEFAULT_BRAND.font,
  };
}

/** The app's names (portal.md's app: block over EcoScapes's own): the
 *  manifest, and the name under the icon on an iPhone. */
export const portalApp = () => ({ ...DEFAULT_APP, ...(settings().app || {}) });

/** The portal's own logo (portal.md's brand: logo:, an SVG in its folder),
 *  light on a dark page, as an address an <img> can show; or null, and the
 *  page shows EcoScapes's own. */
export function portalLogo() {
  const file = settings().brand?.logo;
  if (!file) return null;
  if (!portalHas(file)) throw new Error(`portal.md's brand: logo: names ${file}, which isn't in the portal folder`);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(portalText(file))}`;
}

/** Whose portal it is, for the footer: portal.md's org: (name, url,
 *  contact, each optional) and licence: line, the one said under it. */
export function portalOrg() {
  const s = settings();
  return { ...(s.org || {}), licence: s.licence };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The custom properties, as an element's style (Shell puts them on <html>). */
export function brandVars(brand) {
  const c = brand.colours;
  const vars = Object.entries(c).map(([k, v]) => `--brand-${k}:${v}`);
  // As numbers too, for rgba(var(--brand-accent-rgb), 0.5); and the glass the
  // map's panels are made of, a darker cut of the page behind.
  vars.push(`--brand-accent-rgb:${rgb(c.accent).join(', ')}`);
  vars.push(`--brand-glass:${rgb(c.bg).map((v) => Math.round(v * 0.62)).join(', ')}`);
  vars.push(`--brand-font:'${brand.font}', sans-serif`);
  return vars.join(';');
}

/** The stylesheet that loads the font, in every weight the pages use. */
export const fontHref = (brand) =>
  `https://fonts.googleapis.com/css?family=${encodeURIComponent(brand.font).replace(/%20/g, '+')}:400,400i,500,600,700,800&display=fallback`;

/** WCAG contrast between two colours, 1 to 21. */
function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = rgb(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Words that would be hard to read in these colours, said plainly: each
 *  pairing the pages use, under 4.5 to 1 (WCAG AA for body text). */
export function brandProblems(brand) {
  const c = brand.colours;
  const pairs = [
    ['ink', 'bg', 'words on the page'],
    ['ink', 'raised', 'words on a raised panel'],
    ['ink', 'panel', 'words on a solid block'],
    ['ink-dim', 'bg', 'quieter words on the page'],
    ['on-accent', 'accent', 'words on the accent'],
    ['on-accent', 'accent-hover', 'words on the accent, pointed at'],
    ['on-button', 'button', 'words on a button'],
    ['on-button', 'button-hover', 'words on a button, pointed at'],
  ];
  return pairs
    .map(([fg, bg, what]) => ({ fg, bg, what, ratio: contrast(c[fg], c[bg]) }))
    .filter((p) => p.ratio < 4.5)
    .map((p) => `${p.what} (${p.fg} ${c[p.fg]} on ${p.bg} ${c[p.bg]}) is ${p.ratio.toFixed(1)} to 1; 4.5 is the least for easy reading`);
}
