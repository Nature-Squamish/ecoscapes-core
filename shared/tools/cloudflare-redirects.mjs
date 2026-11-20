// In short: The site's redirects (astro.config.mjs) written out as Cloudflare
// Pages' own _redirects too, as real 301s. Astro's are pages that send you
// on, which works anywhere (the dev server too) but drops what's after the #:
// an old area report link's #area=... A 301 keeps it, and Pages follows its
// _redirects before it looks for a file.
import { writeFileSync } from 'node:fs';

export default function cloudflareRedirects(redirects, base = '/') {
  const at = (p) => `${base.replace(/\/$/, '')}${p}`;
  return {
    name: 'ecoscapes:cloudflare-redirects',
    hooks: {
      'astro:build:done': ({ dir }) => {
        const lines = Object.entries(redirects).flatMap(([from, to]) => [
          `${at(from)} ${at(to)}/ 301`,
          `${at(from)}/ ${at(to)}/ 301`,
        ]);
        writeFileSync(new URL('_redirects', dir), `${lines.join('\n').replace(/\/\/ /g, '/ ')}\n`);
      },
    },
  };
}
