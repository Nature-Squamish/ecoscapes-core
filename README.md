# EcoScapes Core

The code every EcoScapes portal shares, stewarded by Nature Squamish. A
*portal* is one organisation's EcoScapes: its area, words, layers, stories,
sites, brand and media, in a folder of its own. This repo holds no
organisation's content, only `portals/example/` (a made-up one to try and to
start from).

```sh
npm install
npm run dev                                                    # the example portal
PORTAL_DIR=../ecoscapes-portal-nature-squamish npm run dev     # a portal repo cloned beside this one
```

Then `http://localhost:4321/dev/portals/` lists the portals in `portals/` and
opens each on its own dev server. Start with [docs/README.md](docs/README.md):
how it works, setting up a portal start to finish, running one, releases.

Private until the licence is settled.

---

## What it is

Six parts, one static Astro site (no database, no server, no backend):

- **EcoScapes Explore**, `/ecosite/` (the list; also at `/` for now) and
  `/ecosite/<slug>/`: a QR code on a post in the
  landscape opens one page with the panorama you are standing in, the same
  ground seen from orbit since 1984, and a way to add your own photograph to
  the record, then leads on to the Map. Installable as a PWA and works
  offline once a location has been opened.
- **EcoScapes Map**, `/map/`: every EcoScapes layer, searched for, linked in a
  network, or played through time.
- **EcoScapes Home**, `/home/`: the story of our landscape, told from the
  EcoScapes documentation and its maps as you scroll, under the WordPress
  site's header. Meant to become the EcoScapes website's home page.
- **Stories**, `/ecotour/` (the list) and `/ecotour/<name>/`: a story of its
  own from `<portal>/ecotour/`, told over its map as Home's is, with just the logo
  above it.
- **The Story Director**, `/director/`: where stories are written,
  the file beside the story as readers will see it. Downloads go into the
  repo in a pull request.
- **The Data Sandbox**, `/ecoplan/`: layers weighed against each
  other into one map of where fits best.

**The layers are being replaced.** v2 started with every old data layer taken
out, for the final EcoScapes layers (GeoTIFFs in EcoScapes-Zenodo on the Drive)
to go in as the data's authors finishes them. Thirty-one are in: land cover and the
two ecosystem-function layers (each with its decadal years), the true- and
false-colour satellite pictures (1985 to 2022), protected and other
conservation areas, the T2, T3, T8 and T12 targets and their inputs, habitat
cores and their permeability, the corridors, and wildlife collisions. The Map lists them under the documentation's own chapters
(`map/tools/themes-from-docs.py`). The old layer files were taken off the tile host, and out of
`public/tiles`, on 31 Oct 2026.

The Framework page (`/framework/`, the four goals as a wheel) and the old
addresses that sent people on (`/explore/`, `/ecoscapes/`, `/ecoscapes-home/`,
`/ecoscapes-home-v2/`) were taken out on 11 Nov 2026: stories tell that now.
The targets' words the area report reads are in `<portal>/targets.json`.

The Map, Home and the Sandbox sit behind a Cloudflare Access login
(set up in the Zero Trust dashboard, not the repo) and are kept out of search
engines.

## Running it

```bash
npm install
npm run dev         # http://localhost:4321
npm run build       # -> dist/
npm run preview     # serves dist/ (use this to test the service worker)
npm run check       # type-check the site
npm run check:data  # every layer id agreeing across the layer files (the deploy runs it)
```

The service worker only registers over HTTPS or on localhost, so offline
behaviour must be tested against `npm run preview`, not `npm run dev`.

A local build reads the map files from the tile host, as the deploy does
(`.env.production`, not committed), so it stays small and quick; `npm run dev`
reads them from `public/tiles/`.

## Where things are

All the docs, and which to read for what: [`docs/README.md`](docs/README.md).
How the core and portals fit together: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
Setting up a new portal, start to finish: [`docs/NEW-PORTAL.md`](docs/NEW-PORTAL.md).
Every file and what it does, in plain words: [`docs/FILES.md`](docs/FILES.md).

One folder for each part of the site:

| Folder | Part |
| --- | --- |
| `ecosite/` | EcoSites (EcoScapes Explore): the field post pages, `/ecosite/<slug>/` |
| `map/` | EcoScapes Map, `/` or `/map/` |
| `ecoprofile/` | EcoProfiles: the area report, `/ecoprofile/` |
| `portal/` | Home (`/`, where a portal has `home.md`) and the page every story is drawn by (`/ecotour/<name>/`) |
| `director/` | The Story Director, `/director/` |
| `ecoplan/` | EcoPLAN, the Data Sandbox, `/ecoplan/` |
| `shared/` | What more than one part uses, including `lib/portal.ts` (where the portal's files are found) and `content/` (the bug log and the version line) |
| `portals/example/` | The demo portal's copy, and what `npm run dev` shows unless `PORTAL_DIR` names another. A real portal is its own repo (`ecoscapes-portal-<id>`) beside the core, holding its settings and words (`portal.md`), every data layer (`layers.json`), Home's story (`home.md`), its tours (`ecotour/`), sites (`ecosite/`), media, brand, and the ontology and documentation where it has them. See `docs/ARCHITECTURE.md` |
| `docs/` | The writing: every file explained, where content is edited, known issues |

In each part: `<Name>Page.astro` is the page (its settings, HTML and styles),
`lib/` its code in pieces that each do one thing, `tools/` its command-line
scripts. The words and settings to edit by hand are in the portal folder,
`<portal>/`, not in the parts; code reads a file there as
`@portal/<file>`. The Map's own script is big enough to have a folder,
`map/page/`: a module a part of the page, listed in `map/page/index.ts`.

Two folders stay where Astro wants them: `src/pages/` holds one short file per
web address, each just loading its part's page, and `public/` holds files served
as they are (`public/media/` for posts, `public/tiles/` for the maps).
`src/content.config.ts` describes every field a post or map file can have.
`archive/` is old material, kept locally and not in git.

The Data Sandbox's scoring is in `shared/lib/` (`score-layer`, `tile-worker`, `palettes`, `model`,
`share`), with the code more than one page uses: `mercator` (where a place falls on the map's grid), `grey` (a map file's picture read back as values), `area-count` (hectares inside an area).

### Checking a change

```bash
npm run check          # types, and the Map's modules in order
npm run check:data     # the layer files agreeing, and on the tile host (the deploy runs it)
npm run build && npm run preview                                   # then, against the preview:
node ecoplan/tools/test-sandbox.mjs --url http://localhost:4321             # the Sandbox, end to end
node map/tools/test-map.mjs --url http://localhost:4321 --out /tmp/map-now   # the Map, a button at a time
npm run layer -- verify <layer>                                     # a layer's files against its GeoTIFF
```

`test-map.mjs --against <an earlier run's folder>` says whether the Map
behaves as it did before a change, to the pixel.

## The map files, from nothing

Every `.pmtiles` file the maps read, in order. Needs `brew install gdal
pmtiles` and `pip install -r requirements.txt`; run from the repo root. Files
land in `public/tiles/` (not committed) and the last step puts them on
tiles.example.org. Each step is also an npm script.

1. `npm run build:basemap` (`shared/tools/extract-basemap.py`) -- the basemap and its label font
2. `npm run build:terrain` (`shared/tools/extract-terrain.py`) -- the relief and 3D
3. `npm run build:layers` (`shared/tools/layer.py`) -- every data layer, from
   the GeoTIFFs in EcoScapes-Zenodo on the Drive (read only). `portal.md`'s
   `data: source:` names it, and `~/.config/ecoscapes/sources.json` says where
   it is on your machine (`{"EcoScapes-Zenodo": "/path/to/the/GeoTIFFs"}`);
   `$ECOSCAPES_DATA` overrides it. Layers name their GeoTIFF by file name, found
   anywhere in that folder: one file of values a layer, and one a year for a layer with
   years. How it gets from GeoTIFF to PMTiles is at the top of the script.
4. `npm run upload` (`shared/tools/layer.py upload --all`) -- upload every layer and outline that changed (it lists them and asks); commit `<portal>/tiles-manifest.json`. The basemap and terrain go up by name: `npm run layer -- upload --file terrain.pmtiles`

### One layer, from GeoTIFF to the map

`shared/tools/layer.py` (`npm run layer -- …`) takes a layer the whole way,
saying what it's doing and where each file is:

```bash
npm run layer -- status                 # every layer: its GeoTIFFs, what's built, what's uploaded
npm run layer -- changes                # what's new or changed in the Drive since each layer was built (--all: every GeoTIFF not on the map)
npm run layer -- accuracy land-cover    # the map's tiles against the GeoTIFFs, pixel by pixel (none named: every layer)
npm run layer -- style land-cover       # its labels and colours beside the Drive's style, class names and lookup; asks before changing any
npm run layer -- new <GeoTIFF> --dry-run  # the entry the Drive gives a new layer: kind, name, menu place, classes, colours, years
npm run layer -- inspect land-cover     # the GeoTIFF, and its conversion table: each value, the byte it's stored as, how it reads back, its key entry
npm run layer -- build land-cover       # GeoTIFF -> public/tiles/values/, recorded in layers.json
npm run layer -- verify land-cover      # what was built against the GeoTIFF: files, bytes, and each class's area
npm run layer -- preview land-cover     # a picture of it as built, in its own colours
npm run layer -- upload land-cover      # to the tile host: lists what would go, and asks
npm run layer -- make land-cover        # all of those in turn, asking before it builds and before it uploads
npm run layer -- new some.tif --id my-layer --name "My layer" --like land-cover   # a new entry in layers.json, to finish by hand
```

`inspect` also takes a GeoTIFF's path, for a file that isn't a layer yet.
`verify` exits with an error when a check fails, and `make` won't upload
after one. After an upload, commit `<portal>/layers.json`,
`layers.built.json` and `tiles-manifest.json` together and deploy: `npm run check:data`
(the deploy runs it) stops a build whose layers aren't the ones on the tile
host, and each build asks for the map files at a new address, so nobody is
left reading an old copy.

## Adding a location

One markdown file plus one media folder. No admin UI needed.

```
<portal>/ecosite/<slug>.md          # the content
<portal>/media/<slug>/pano.jpg      # 4096x2048 equirectangular
<portal>/media/<slug>/pano-card.jpg # 1200x600 crop for the index
<portal>/ecosite/stories/<story>.md # the story the post tells (its `story:` line)
<portal>/media/stories/<story>/phone/ # that story filmed for phones (npm run render:story -- <story>)
```

The page is then at `/ecosite/<slug>/`, which is what the QR code encodes. The schema
in `src/content.config.ts` is the contract; the build fails loudly if a file
does not match it.

### Preparing the panorama

Source 360s come off the stitcher around 7500x3750 and 4-7 MB, which is far too
heavy for a trailhead. This resizes and strips them:

```bash
ecosite/tools/prepare-pano.sh path/to/source_pano.jpg <slug>
```

4096x2048 is the practical ceiling for a phone sphere and stays inside the max
texture size of older GPUs. Expect roughly 1.2 MB out.

#### Choosing the views

A one-line readout sits at the top of the panorama panel, with a crosshair at
the centre of the view marking the point it describes. It is on in dev, and on a
built site with `?aim`:

```
/ecosite/<slug>/?aim
```

```
Y: 150.0  P: -20.0  F: 95.0
```

`Y` is the bearing, `P` the angle above (+) or below (-) the horizon, `F` the
vertical field of view -- the zoom, inverted, so smaller is tighter. Pan, tilt
and pinch to the view you want, then tap the readout: it copies every block the
frontmatter wants, filled from that one view.

```yaml
pano:
  startYaw: 150.0      # bearing the view opens facing
  startPitch: -20.0
hero:
  yaw: 150.0
  pitch: -20.0
  vfov: 75.0
marker:
  yaw: 150.0
  pitch: -20.0
```

The `pano:` values take effect on reload. The `hero:` ones do not: the hero is a
baked JPEG, so it has to be re-rendered (below). All three blocks share a frame,
which is why the readout can fill them from one view.

Leave motion off while reading it -- the gyroscope drives the position, so the
numbers will follow your hand.

#### Calibrating north

Every angle in a location file is a compass bearing, and they are all measured
from `pano.north` -- which says where true north sits on the panorama's own
scale. Until it is set, the bearings are honest but arbitrary: they are measured
from whatever direction the sphere happens to start at.

To calibrate, aim the crosshair at something whose true bearing you know -- a
peak off a map, a road you can shoot with a compass app while standing at the
post -- read the `Y` it prints, and add the difference to `north`:

```
north += Y - (the real bearing)
```

Reload and check: that landmark should now read its real bearing. **Do this
before placing markers.** Moving north afterwards moves every bearing in the
file with it, and each marker has to be re-read.

`declination` matters only for motion, and only on Android, whose absolute
orientation is measured from magnetic north rather than true north. Look the
local value up (about 16 degrees east in Squamish) and put it in; iOS reports a
true heading itself and ignores this.

Once north is set, switching motion on points the sphere at whatever the phone
is pointing at: turn to face the mountain and the mountain is on screen.

#### The hero still

The full-bleed image behind the opening panel is not a crop of the panorama --
it is reprojected out of it through the same pinhole camera the viewer uses, so
it reads as an ordinary photograph rather than a stretched band.

It is generated at build time from the location's own frontmatter, so the angles
are the source of truth and the JPEG is a derived artefact:

```yaml
hero:
  src: /media/<slug>/hero.jpg
  yaw: 155
  pitch: 2.5
  vfov: 95
```

`ecosite/tools/hero-integration.mjs` runs on `astro:build:start` and, in dev, on every
save of a location's markdown. Change an angle and the still is re-rendered
before the page reloads -- nothing to run by hand.

Rendering is skipped unless something that changes the pixels changed: the
framing, the output size, or the source panorama's mtime and size. That stamp
lives in `.astro/hero/`, never beside the JPEG, because `public/` is copied
verbatim into the build. A normal reload therefore costs a stat and a hash.

`npm run hero` forces the whole set, `npm run hero -- <slug>` one of them.

It is Node throughout (sharp + js-yaml), so CI needs no Python. About 0.4s for a
4096x2048 sphere into 1080x1920.

### The post's story

Between the panorama and the photograph a post tells a short story about its
place: a file in `<portal>/ecosite/stories/`, named on the post's `story:` line, written
as any story is (the Story Director, `/director/`, lists them as
"Post: …"). Its cards are filmed
for phones, so a post plays video rather than a live map:

```
npm run dev                              # in one terminal
npm run render:story -- <story>          # in another: films each card
```

The clips land in `<portal>/media/stories/<story>/phone/`. Film it again after
changing a card's map or view; cards that haven't changed are left alone. A
post's story isn't one of the site's stories: it has no page at `/ecotour/`
and isn't on that list. It plays over the live map only at
`/ecosite/story/<story>/`, the page it's filmed from.

## The three views

- **Panorama** — Photo Sphere Viewer, dynamically imported only when the panel
  approaches the viewport, so three.js is not in the initial payload. Touch pan
  always; gyroscope behind a button, because iOS will not grant motion access
  outside a user gesture.
- **The story's cards** — each card of the post's story as a filmed clip, its
  words over it: the flight in plays once, then its years go round.
- **Capture** — `<input capture="environment">` opens the OS camera, then hands
  the file to `navigator.share()`. See below.

## What is not built yet

**Photo submissions do not upload anywhere.** Sharing hands the file to the
phone's share sheet so it can go to email or Instagram. A static host cannot
accept uploads; the seam for a real endpoint is the share handler in
`ecosite/components/Capture.astro`.

The obvious next step is a Cloudflare Worker issuing presigned R2 uploads, at
which point the ghost-overlay alignment feature (showing the previous
submission while framing the next) becomes worth building — that, rather than
the capture itself, is what makes repeat photography work.

## Offline

`public/sw.js` is hand-written, no Workbox, and caches three things: pages,
media, and the map tiles you have looked at. How it does it:

- Pages are network-first and fall back to cache, then to `offline.html`.
  Media and build-hashed assets are cache-first.
- The cache name carries a version stamped at build time from a hash of the
  media's bytes (`shared/tools/sw-version.mjs`). Media is cache-first at a fixed URL,
  so without this a re-rendered hero or a replaced panorama would never reach
  anyone who had already visited. Hashing contents rather than mtimes keeps a
  routine deploy from throwing away every visitor's cache; changing an asset
  does throw it away, all of it, which is the price of a worker this small.
- The worker does not register in dev, whatever the origin. Phone testing runs
  through an HTTPS tunnel, which is a secure context, so the localhost check is
  not enough on its own -- and cache-first media would hide every regenerated
  asset. Test offline behaviour against `npm run preview`.
- A location page pulls its own media down in full — panorama, series and wall
  — on every visit, once the page has loaded and the main thread is idle.
  Someone at a post has usually walked out of coverage to reach it, and the
  panel they need is the one they have not scrolled to yet, so this does not
  wait to be asked. Roughly 5 MB per location, paid once: the worker skips
  anything already cached, so a return visit fetches nothing.

On a first visit the CSS and JS are already in flight before the worker controls
the page, so its fetch handler never sees them. The page therefore reports what
it actually loaded (via `PerformanceObserver`) and the worker caches that. Cache
lookups pass `ignoreVary: true`, because a `Vary: Origin` response will
otherwise never match the request that filled the cache.

Everything degrades: if registration fails, every view still works online.

## Deploying

Cloudflare Pages (project `ecoscapes-posts`, at `ecoscapes-posts.pages.dev`)
builds and deploys on push to `main`. Its settings live in the dashboard, not
the repo:

- Day-to-day work goes on the `dev` branch. Merging `dev` into `main` and
  pushing is what deploys. Bump `build` in `shared/content/version.json` with
  each deploy.

- Build command `npm run check:data && npm run build`, output `dist`.
- Variables: `PUBLIC_TILES_BASE=https://tiles.example.org` (optional now: a build
  reads the host from `portal.md`'s `tiles:`),
  `PUBLIC_BASE_PATH=/`, `PUBLIC_SITE_URL` (the site's address),
  `NODE_VERSION=22`.

If the output directory is ever blank, Pages publishes the repo itself rather
than the site, so check a new project's first deploy.

Two things to know:

- **Git LFS does not work on Pages** — it serves the pointer file, not the
  asset. Do not LFS the panoramas.
- **Binaries in git history are permanent.** At ~1.5 MB per location this is
  fine for a while; re-exports accumulate. When it starts to hurt, move
  the portal's `media/` to R2 or a separate assets repo rather than rewriting history.

**Use a custom domain.** QR codes are printed on physical posts and outlive
every hosting decision, so they should point at a domain you control the DNS
for, never at `username.github.io`.
