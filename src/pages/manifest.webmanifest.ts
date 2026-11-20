// In short: The install-as-app manifest, made at build from the portal:
// its names (portal.md's app:) and the colour behind the splash screen and
// in the phone's bar (the brand's bg). Shell links to it from every page.
// The icons are EcoScapes's own (public/icons/) for now.
import type { APIRoute } from 'astro';
import { portalApp, portalBrand } from '../../shared/brand/brand.mjs';

export const GET: APIRoute = () => {
  const app = portalApp();
  const bg = portalBrand().colours.bg;
  const manifest = {
    name: app.name,
    short_name: app.short,
    description: app.line,
    // Relative, so it holds under any base path: the folder the manifest is in.
    start_url: '.',
    scope: '.',
    display: 'standalone',
    orientation: 'any',
    background_color: bg,
    theme_color: bg,
    categories: ['education', 'travel'],
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(manifest, null, 2), { headers: { 'Content-Type': 'application/manifest+json' } });
};
