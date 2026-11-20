// In short: A brand colour as the page has it (--brand-<name>, set on <html>
// by Shell from <portal>/portal.md), for what CSS can't reach: a canvas, a
// map layer's paint. In CSS, use var(--brand-<name>) itself.
import { DEFAULT_BRAND } from '../brand/defaults.mjs';

type Name = keyof typeof DEFAULT_BRAND.colours;

/** The colour, as #rrggbb. */
export function brandColour(name: Name): string {
  const v = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(`--brand-${name}`).trim();
  return v || DEFAULT_BRAND.colours[name];
}

/** The colour at an opacity, as rgba(). */
export function brandRgba(name: Name, alpha: number): string {
  const h = brandColour(name);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
