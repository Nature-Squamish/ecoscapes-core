// In short: EcoScapes's own look: every colour and the font a portal's brand
// can set (shared/brand/brand.mjs), and what one that sets none wears. Kept
// apart so the browser can import it too (shared/lib/brand-colour.ts). The
// app's names too.

/** EcoScapes's own look, and every key a portal's brand can set. */
export const DEFAULT_BRAND = {
  colours: {
    /** Behind everything. */
    bg: '#08131d',
    /** A panel lifted off the page. */
    raised: '#0f2131',
    /** Rules and edges. */
    line: '#1f3548',
    /** The solid blocks: a card's head, a filled panel. */
    panel: '#0b4577',
    /** Everyday buttons, and their colour pointed at. */
    button: '#3572a8',
    'button-hover': '#2c6597',
    /** Words on a button. */
    'on-button': '#ffffff',
    /** The one thing to do next, and what's picked. */
    accent: '#ffc635',
    'accent-hover': '#ffd666',
    /** Words on the accent. */
    'on-accent': '#0b2340',
    /** Words, and quieter words. */
    ink: '#eef2ee',
    'ink-dim': '#9db2bf',
  },
  /** A Google Fonts family, for headings and words alike. */
  font: 'Poppins',
};

/** The app's names, for a phone's home screen (the manifest, made from
 *  these at build: src/pages/manifest.webmanifest.ts), and EcoScapes's own
 *  for a portal that names none. */
export const DEFAULT_APP = {
  /** In full: the install prompt, the app switcher. */
  name: 'EcoScapes Explore',
  /** Under the icon: twelve letters or so. */
  short: 'EcoScapes',
  /** A line on what it is. */
  line: 'Scan the post. See the place, then see it change.',
};
