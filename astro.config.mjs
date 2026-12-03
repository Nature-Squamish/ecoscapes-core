// @ts-check
// In short: Astro's settings. Says where the site lives and which build helpers
// run: hero pictures, hiding unpublished posts, and stamping the offline
// cache version; and, in dev, reloading a story's page when its file is saved.
import { defineConfig } from 'astro/config';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

import heroes from './ecosite/tools/hero-integration.mjs';
import swVersion from './shared/tools/sw-version.mjs';
import unpublished from './ecosite/tools/unpublished.mjs';
import storyReload from './shared/tools/story-reload.mjs';
import { PORTAL_DIR, portalPath } from './shared/portal-dir.mjs';
import portalFiles, { portalHas, portalSettings } from './shared/tools/portal-files.mjs';
import { on } from './shared/modules.mjs';
import { portalTiles, tilesBase } from './shared/tiles.mjs';
import tilesWorker from './shared/tools/tiles-worker.mjs';
import devTiles from './shared/tools/dev-tiles.mjs';
import devStreams from './shared/tools/dev-streams.mjs';
import devPhotos from './shared/tools/dev-photos.mjs';
import devDirector from './shared/tools/dev-director.mjs';
import { hostedFiles } from './shared/layers-file.mjs';
import path from 'node:path';
import cloudflareRedirects from './shared/tools/cloudflare-redirects.mjs';
import devPortals from './shared/tools/dev-portals.mjs';
import portalMedia from './shared/tools/portal-media.mjs';
import thinBoundaries from './shared/tools/thin-boundaries.mjs';

// The site can live under a path (/<repo>/) as well as at a root. Both are read
// from the env so `npm run dev` stays at the root and the host's build settings
// supply the real values. Everything that builds a URL goes through
// shared/lib/paths.ts.
const base = process.env.PUBLIC_BASE_PATH || '/';
// The map files: in a build, from where portal.md's tiles: says
// (shared/tiles.mjs): its host, a custom domain on the R2 bucket; or, with no
// host, from the site itself at /map-files/, which a worker added to the
// build answers from the bucket (shared/tools/tiles-worker.mjs).
// PUBLIC_TILES_BASE overrides both. In dev, from public/tiles, so a layer
// just built shows before it's uploaded.
const tiles = portalTiles();
if (process.argv.includes('build') && !process.env.PUBLIC_TILES_BASE && tilesBase(tiles, base)) process.env.PUBLIC_TILES_BASE = tilesBase(tiles, base);
// The site's own address: PUBLIC_SITE_URL, else portal.md's site:.
const site = process.env.PUBLIC_SITE_URL || portalSettings().site || 'http://localhost:4321';

/** The old address of each page made from a folder's files, sent to its new
 *  one: one by one, as Astro can't redirect to a route whose own folder is a
 *  parameter (src/pages/[ecotour]/).
 *  @param {string} folder @param {string} from @param {string} to */
const movedEach = (folder, from, to) =>
  !portalHas(folder) ? {} : Object.fromEntries(
    readdirSync(portalPath(folder))
      // Pages only: not a README or a _draft, a name a _redirects line can
      // hold (no spaces), and not a post switched off (published: false).
      .filter((f) => /^[\w-]+\.md$/.test(f) && !/^readme\.md$/i.test(f) && !f.startsWith('_'))
      .filter((f) => !/^published:\s*false\s*$/m.test(readFileSync(path.join(portalPath(folder), f), 'utf8').split(/^---\s*$/m)[1] ?? ''))
      .map((f) => f.replace(/\.md$/, ''))
      .map((slug) => [`${from}${slug}`, `${to}${slug}`]),
  );
// Which upload of the map files this build goes with: what's in the bucket, as
// layers.index.json records it, hashed. Added to every address on the tile
// host (shared/lib/paths.ts), so a file replaced there is asked for afresh
// rather than read from a day-old cached copy.
const tilesVersion = createHash('sha256').update(JSON.stringify(hostedFiles())).digest('hex').slice(0, 10);

// The commit this build was made from, for the version line at the top of every
// page (shared/layouts/Shell.astro). Cloudflare Pages names it in the env; a
// local build falls back to what main points at, then to the checkout.
/** @param {string} cmd */
const git = (cmd) => { try { return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const liveCommit = (process.env.CF_PAGES_COMMIT_SHA || git('git rev-parse origin/main') || git('git rev-parse HEAD') || 'unknown').slice(0, 7);

// Old addresses, sent on: Home moved from /home/ to /, and the modules to
// their own names (shared/modules.mjs), each only where it's on.
const redirects = {
  '/home': '/',
  // The bug list, now the repo's GitHub issues.
  '/bugs': '/',
  ...(on('ecotour') && { '/stories': '/ecotour', ...movedEach('ecotour', '/stories/', '/ecotour/') }),
  ...(on('ecosite') && {
    '/posts': '/ecosite',
  }),
  ...(on('ecoprofile') && { '/map/report': '/ecoprofile' }),
  ...(on('ecoplan') && { '/sandbox': '/ecoplan' }),
};

export default defineConfig({
  site,
  base,
  // Re-renders each location's hero still from its frontmatter, on build and on
  // save in dev. See tools/hero.mjs. A post marked `published: false` has its
  // media taken back out of the build (tools/unpublished.mjs).
  // A saved story file (<portal>/ecotour/*/, <portal>/home/home.md) or site (<portal>/ecosite/*/site.md) redraws its page in dev
  // (tools/story-reload.mjs). In dev, map files not built locally come from
  // the portal's bucket (shared/tools/dev-tiles.mjs), and photos added at a
  // post are kept in .dev-photos/ (shared/tools/dev-photos.mjs), and streamed
  // layers are fetched with their keys (shared/tools/dev-streams.mjs), and the Story Director's Save to portal writes a story and its photos into the portal (shared/tools/dev-director.mjs). The portal's media/ folder is served at /media/
  // (shared/tools/portal-media.mjs), before unpublished() trims it.
  integrations: [heroes(), portalMedia(base), unpublished(), swVersion(), storyReload(), cloudflareRedirects(redirects, base), tilesWorker(), devTiles(base), devStreams(base), devPhotos(base), devDirector(base)],
  build: { format: 'directory' },
  redirects,

  // The gyroscope needs a secure context, which a LAN IP is not, so phone
  // testing goes through a cloudflared tunnel. Vite rejects hostnames it was
  // not told about, and quick tunnels get a fresh *.trycloudflare.com name
  // every run.
  server: { allowedHosts: ['.trycloudflare.com'] },
  // The dev toolbar docks to the bottom centre of the screen, which is where the
  // panel arrows now live -- on a phone it sits right on top of them.
  devToolbar: { enabled: false },
  // Loaded only when the planning map's full image is saved, and when a video
  // is made (the map's years): Vite's first scan misses them, and
  // finding one later re-bundles every dependency under a page already open,
  // which breaks that page (no map, no buttons, no panorama) until a reload.
  // The panorama viewer too, loaded when a story card is a panorama.
  vite: {
    // The portal this build is for (shared/portal-dir.mjs): its files are
    // imported as '@portal/<file>', with the defaults in
    // shared/portal-files.json for the optional ones it hasn't got.
    // /dev/portals/: every portal in portals/, each opened on its own dev
    // server (shared/tools/dev-portals.mjs). Dev only, never built.
    // The boundaries the story pages draw, thinned as they're imported
    // (shared/tools/thin-boundaries.mjs): not the portal's whole file in
    // every story page's script.
    plugins: [portalFiles(), devPortals(), thinBoundaries()],
    optimizeDeps: { include: ['qrcode-generator', 'mediabunny', '@photo-sphere-viewer/core'], exclude: ['@jsquash/webp'] },
    // The workers' files named as the pages' are (name.hash), so a file both
    // use -- the WebP decoder, 138 KB -- is one file, fetched and kept once,
    // rather than a second copy under name-hash.
    worker: { rollupOptions: { output: { assetFileNames: '_astro/[name].[hash][extname]' } } },
    define: { 'import.meta.env.PUBLIC_TILES_VERSION': JSON.stringify(tilesVersion),
      'import.meta.env.PUBLIC_LIVE_COMMIT': JSON.stringify(liveCommit),
      // The day this site was built, for the version line's "Updated".
      'import.meta.env.PUBLIC_BUILT_ON': JSON.stringify(new Date().toISOString()),
      // Not import.meta.env: Astro fills that from the real env in server code.
      __PORTAL_DIR__: JSON.stringify(PORTAL_DIR),
      // The folder on the tile host this version's layers sit in (v2/).
      __TILES_FOLDER__: JSON.stringify(tiles.folder),
      // The portal's protected areas layer, which reports measure against.
      __PROTECTED_LAYER__: JSON.stringify(portalSettings().protected ?? 'protected-areas'),
    },
  },
});
