# How EcoScapes portals work

How the core, the portals, Cloudflare and GitHub fit together, and why. Read
this first. The step-by-step guide to making a portal is
[NEW-PORTAL.md](NEW-PORTAL.md); releases are [RELEASES.md](RELEASES.md);
day-to-day running is [RUNNING-A-PORTAL.md](RUNNING-A-PORTAL.md).

Written 20 November 2026, when the two-repo setup first went live.

## In short

- **The core** is one repo with all the code: the map, the story engine,
  the modules, the layer tools. It holds no organisation's content.
- **A portal** is one organisation's EcoScapes: its area, words, layers,
  stories, sites, brand and media. Each portal is **its own repo**, with **no
  code** in it.
- **A portal's site** is built by Cloudflare Pages from the portal repo. Its
  `build.sh` fetches the core at the version the portal names (`core.json`),
  and builds it with the portal's folder.
- **The map files** (big PMTiles files) live in an **R2 bucket**. The site
  serves them itself, at `/map-files/`, or from a domain on the bucket.
- **A release of the core** rebuilds every portal on the `stable` channel.

```
GitHub: Nature-Squamish                         Cloudflare (each portal's own account)
───────────────────────                         ──────────────────────────────────────
ecoscapes-core      (code; private for now)
  dev ──► main ──► tag v2.3.0 ──► stable ─┐
                                          │ release Action: each portal's deploy hook
ecoscapes-portal-nature-squamish  ────────┼──► Pages project ──► ecoscapes-portal-nature-squamish.pages.dev
  core.json: stable                       │         │  bash build.sh: clone core, check, build
ecoscapes-portal-demo (template) ─────────┴──► Pages project ──► ecoscapes-portal-demo.pages.dev
  core.json: stable                                 │
                                                    ▼ /map-files/ (worker)  or  tiles.<domain>
                                                R2 bucket: the map files
```

## The repos

| Repo | What's in it | Who changes it |
| --- | --- | --- |
| `ecoscapes-core` | All the code, the docs, and `portals/example/` (a copy of the demo portal, for the core's own checks and as `npm run dev`'s default) | Developers. `dev` for work, `main` when it's ready, a tag when it's released |
| `ecoscapes-portal-<id>` | One organisation's portal: `portal.md`, layers, stories, sites, brand, media, plus `core.json` and `build.sh` | That organisation, and whoever helps them |
| `ecoscapes-portal-demo` | A small working portal, marked as a GitHub **template**: every new portal starts from it | Developers, alongside `portals/example/` |

The rule that holds this together: **a portal changes only its own repo.**
Anything else is a change to the core, which every portal then gets in a
release. That's what keeps updates clean: there's no code in a portal to
merge.

### Where repos and accounts live

- Nature Squamish's GitHub organisation, **Nature-Squamish**, holds the core,
  the demo, and Nature Squamish's own portal.
- **Each client** gets their own GitHub organisation and their own Cloudflare
  account, owned by them, with whoever builds it invited as an owner or
  administrator. Their portal repo, Pages project and R2 bucket live there.
  That gives them their own free allowances, their own bills, and nothing to
  untangle if they move on.
- A GitHub organisation is owned by **people's own accounts**: nobody logs
  into it. Give every organisation at least two owners. Don't make shared
  logins (a GitHub account for `info@...`): GitHub's terms say one person an
  account, and two-factor sign-in can't be shared.
- A Cloudflare account is a login. An organisation's Cloudflare is best
  registered to its general address (`info@...`), with people invited as
  members.

## A portal repo

```
ecoscapes-portal-<id>/
  core.json            which core builds it: { "repo", "core", "preview" }
  build.sh             what Cloudflare runs: fetch the core, check, build
  layers.sh            opens the core's layers app on this portal, to make its layers
  portal.md            settings: the area, words, brand, modules, tiles:, site:, data:
  boundaries.geojson   the study area
  boundaries/          every other boundary: folders of .geojson, each with an optional .qlr  (optional)
  layers.index.json    every data layer and the menu, written by sync (never edit by hand)
  layers.json          changes to those layers a style can't hold      (optional)
  themes.json          descriptions for the menu's headings            (optional)
  places.json          towns and landmarks, for search            (optional)
  map-names.json       peaks, valleys, glaciers, lakes for the Map view (optional)
  MAP_THEMES.md        preset map views, cards on the map's search (optional)
  story/             a folder a tour: <name>/eagle-<name>.md + photos  (optional: Stories)
  reports/, targets.json                                           (optional: EcoProfiles)
  layer-descriptions.md                                            (optional: Data Sandbox)
  home/                a Home story at / (home/home.md, its backdrop,
                       film, photos); without it / is the
                       tour story/home/, or the Map              (optional)
  brand/               logo, map emblem                            (optional)
  media/               anything else served at /media/             (optional)
  ontology/, connections.json, outlines.json, ...                  (optional)
```

Only `portal.md` and `boundaries.geojson` are required. The
core's `shared/portal-files.json` lists every file a portal can have, what it's
for and its default; `npm run portal -- check` checks a folder against it.
A module is on when the portal has what it needs, unless `portal.md`'s
`modules:` switches it off.

A portal with a `header/` of its own shows that at the top of its pages. Without
one, they have a small pill at the top centre instead: Home, Stories and Map,
each only where the portal has it (`shared/components/SitePill.astro`).

A demonstration portal (`demo:` in `portal.md`) has a small label below that,
on every page (`shared/components/DemoMark.astro`).

### `core.json`

```json
{
  "repo": "Nature-Squamish/ecoscapes-core",
  "core": "stable",
  "preview": "main"
}
```

| Key | What it says |
| --- | --- |
| `repo` | The core's GitHub repo |
| `core` | The core the **live site** is built with: `stable` (the latest release: the usual), a tag such as `v2.3.0` (to hold back on a version), or `main` (everything merged, released or not) |
| `preview` | Optional. The core for **preview builds** (every branch but `main`), such as `main`, to try what's coming before it's released |
| `builds_before` | Optional. Added to the portal's number of commits to make the build number at the foot of its pages, for a portal that was counting before |

### `build.sh`

What Cloudflare Pages runs, and what you can run on your Mac:

1. Picks the core: `CORE_DIR` (a core on your Mac), else `CORE_REF`, else
   `core.json` (`preview` on a branch other than `main`).
2. Clones it (shallow, a few seconds) into `.core/`, with `CORE_TOKEN` while
   the core is private, and runs `npm ci`.
3. Runs the data check (`npm run check:data`) with the portal. On Cloudflare
   it installs the check's Python packages first. **An error stops the
   deploy.** If the packages won't install, it warns and skips the check
   rather than hold up the site.
4. Builds the site with `PORTAL_DIR` set to the portal's folder, into
   `.core/dist/`.

The log says which core it used: `Core: Nature-Squamish/ecoscapes-core at
stable (core.json core)` and `Core commit: …, version 2.3.0`.

## The core

```
ecoscapes-core/
  src/pages/           the site's addresses (Astro)
  map/                 the Map                       (/ or /map/)
  portal/              Home, the story page
  site/                the site add-on: a story at its post
  ecoprofile/ data-sandbox/ modules
  shared/              everything they share: layouts, story engine, brand, tools
  shared/tools/        layer.py (the layer tool), portal.py, release.py, the build helpers
  public/              files served as they are: the shared animal pictures, icons, fonts, the service worker
  portals/example/     the demo portal's copy
  docs/                these docs
  .github/workflows/   release.yml
```

Every piece of code that reads a portal's files finds them through
`PORTAL_DIR` (`shared/portal-dir.mjs` for JavaScript, `shared/tools/portal.py`
for Python). Code imports a portal file as `@portal/<file>`; a file a portal
hasn't got gets its default (`shared/tools/portal-files.mjs`).

## Where each kind of thing lives

| Thing | Lives in | Served from | Why there |
| --- | --- | --- | --- |
| Code | `ecoscapes-core` | the built site | One copy for every portal |
| Words, settings, stories, layer descriptions | the portal repo | the built site | Markdown and JSON people can edit and review |
| Photos, panoramas, videos | `<portal>/media/` | the built site, at `/media/` (`shared/tools/portal-media.mjs`) | Small enough for git for now; each file must be under 25 MB (a Cloudflare Pages limit) |
| Shared pictures (the animals) | `ecoscapes-core/public/media/animals/` | the built site | The same for every portal |
| Map files (PMTiles, sample pictures) | an R2 bucket | `/map-files/` or a tile domain | Gigabytes: too big for git or Pages |
| Photos people add at a post | a second R2 bucket, bound as `PHOTOS` | `/photos/` (the site's worker) | Made by visitors, not committed by anyone |
| GeoTIFFs (the source data) | the organisation's own storage (a Drive folder) | nowhere | The layer tool reads them on your Mac; `~/.config/ecoscapes/sources.json` says where |
| Secrets (tokens) | your Mac (`~/.config/ecoscapes/<id>.env`), Cloudflare and GitHub settings | nowhere | Never in a repo |

## The map files

The map reads small byte ranges out of a few large PMTiles files: the
basemap, the terrain, and one or more files a layer. They're made by the
layer tool (`npm run layer`) into the core's `public/tiles/`, then uploaded to
the portal's R2 bucket. `layers.index.json` records each uploaded file's
hash; every layer and outline address the site asks for carries a version
made from it (`?v=…`), so a new upload is never confused with an old one in a
cache. The base map, terrain and fonts carry none: they get a new file name
when they change, so an upload of layers doesn't make anyone fetch them again.

`portal.md` says where they are:

```yaml
tiles:
  bucket: ecoscapes        # the R2 bucket: upload writes here, the site reads here
  folder: v2/              # the folder in it this version's layers sit in
  # host: https://tiles.example.org     # optional: a custom domain on the bucket
site: https://ecoscapes-portal-demo.pages.dev   # the portal's own address
```

### Two ways the site reads them

| | No `host:` (the default) | With `host:` |
| --- | --- | --- |
| Address | `<site>/map-files/<key>` | `https://tiles.<domain>/<key>` |
| How | A small worker added to the build (`_worker.js`, `shared/tools/tiles-worker.mjs`) reads the bucket, bound to the Pages project as `TILES` (and counts each file answered if an Analytics Engine dataset is bound as `ANALYTICS`: docs/NEW-PORTAL.md). Only `/map-files/*` runs it (`_routes.json`); every page and photo is served without it | R2 serves the bucket at the domain itself, cached at Cloudflare's edge |
| Needs | The binding. No domain | The domain's DNS on **the same Cloudflare account** as the bucket, a CORS rule |
| Limit | Cloudflare's free plan: 100,000 worker requests a day per account | None that matters |
| Good for | Starting, demos, small and medium portals | Busy portals |

Switching is one line in `portal.md` (add or remove `host:`) and a rebuild.
Nothing is uploaded again: the same bucket, read another way.

**How many requests a visit makes** (measured 20 Nov 2026 on Nature
Squamish's portal): about 20 to open the map; 150–300 for a visit that turns
layers on and moves around; about 140 to step through a 25-card tour; none
for a post page. So the free 100,000 is a few hundred real map visits a day.
Past it, the map files fail until midnight UTC; nothing is charged. Workers
Paid ($5 a month) raises it to 10 million a month. The service worker keeps
tiles a visitor has already fetched, so repeat visits ask for fewer (in every
browser: Chrome and Edge on Windows too, whose requests PMTiles marks
`no-store`). Each file's first piece, its header, is never trimmed from it.
Through the worker, an address with its version (`?v=`) is kept by browsers
for a year, the rest for a day; a moment's trouble at the bucket is answered
503, not as a range out of reach, which PMTiles would take for a replaced
file.

## Streamed layers

A layer whose makers let us show it but not store it, or that's best read
live from a map service, is streamed (docs/LAYER-SPEC.md, "A streamed
layer"): sync reads its `<id>.stream.json` and style into `layers.index.json`
(`stream`: its format, the service's address with `{key}` where a key goes,
the key's setting's name, its parts and their colours, and for a WMS in our
colours the SLD made from them), and builds nothing.

How the pages reach it (`shared/lib/layers.ts`, `throughSite`):

- **GeoJSON**, always through the site: `<site>/streams/<id>`. The worker asks
  for exactly the parts the index lists and hands back one FeatureCollection,
  each shape with only its part and name.
- **Tiles with a key** (WMS, picture or vector tiles), or `proxy`: through the
  site, `<site>/streams/<id>/<z>/<x>/<y>`. The worker builds the service's
  address (a WMS square from z/x/y), adds the key, and passes back only a
  picture or vector tile (a WMS error comes as XML with a 200, so it's the
  type that's checked).
- **Tiles without a key**: straight from the browser to the service, which
  never touches the worker or its daily limit.

The worker's code is `shared/tools/streams-handler.mjs`, written into
`_worker.js` by `shared/tools/tiles-worker.mjs` and routed by `_routes.json`;
the dev server runs the same code (`shared/tools/dev-streams.mjs`), the key
from the shell or `~/.config/ecoscapes/*.env`. Nothing is kept unless the
stream's `cache` says it may be (`cache-control`, and Cloudflare's edge).

The pages draw it with `shared/lib/streams.ts`: on /map as one layer of the
layer's id (a fill, line, circle or picture), so showing, hiding, fading and
comparing work as for any layer; in stories as a fill and its edges (or a
line, points or pictures). "What's here" tests the point against GeoJSON
shapes in the browser, or asks the map what it drew there for vector tiles;
pictures it can't answer for. With no values of ours, a streamed layer has no
chart, report count or Sandbox place yet.

## The photos people add

With `photos:` in `portal.md`, a site's photo step sends the photo to the
site. The phone does the work first (`site/lib/photo-prep.ts`): the
photo turned the right way up, 2500 px on its long edge, and a 480 px
thumbnail, both WebP (JPEG in Safari, which can't write WebP from a
canvas; tested once, so it's asked for the right one first time). Redrawn,
so the original's EXIF, its GPS included, never leaves the phone. Made
ready once: a "Try again" sends the same files under the same id, which the
phone makes, so a send whose answer was lost isn't kept twice.

Only a photo taken there and then: as it's taken, the phone checks
(`site/lib/photo-checks.ts`) that the camera took it in the last 15
minutes (its EXIF DateTimeOriginal, else the file's time) and that the phone
is within `radius` metres of the post (300 by default, give or take how
sure the phone is). The location is compared on the phone and never sent;
the site is told only how far off and how long ago (worked out as it's
sent, not when it was picked), and refuses anything past the limits. Both
are the phone's word, so neither check is proof against someone set on
faking them; they stop the easy ways round (the camera roll, a photo sent
from home). A WAF rate limit in front of the site stops a flood
(docs/RUNNING-A-PORTAL.md).
In `npm run dev` the location isn't asked, so it can be tried anywhere.

Before the first photo goes from a phone, it says what happens to it
(the privacy words: `photos: privacy:`, else the house words in
`site/components/Capture.astro`), agreed to once and kept in that
browser; it asks again if the words change. A link under the camera brings
them back.

The site's worker takes it in (`shared/tools/photos-handler.mjs`, written
into `_worker.js` with the map files' part by `shared/tools/tiles-worker.mjs`;
`_routes.json` sends `/photos/*` to it). It refuses a body too large by
its length before reading it, checks the site exists (published ones only) and that the files are a WebP or JPEG no larger
than 2600 px (600 px for the thumbnail), read from their own headers, then
keeps them in the R2 bucket bound as `PHOTOS`, the photo first:

```
review/<post>/<id>.webp   review/<post>/<id>.t.webp    waiting (review: true, the default)
live/<post>/<id>.webp     live/<post>/<id>.t.webp      in /galleries/
```

`<id>` is made by the phone: the time it was sent and eight random
letters. The caption (base64 of its UTF-8, so any language fits R2's 2 KB
of metadata), the time it came in and the size ride on the photo as custom
metadata. Lists are sorted by that time.

| Address | What |
| --- | --- |
| `POST /photos/up/<post>` | A photo in (form: `photo`, `thumb`, `caption`, `id`, `away`, `age`) |
| `GET /photos/<post>.json` | That post's live photos, oldest first (a minute, at the edge and in browsers) |
| `GET /photos/f/live/…` | A live photo or thumbnail (a day, at the edge and in browsers) |
| `GET /photos/review.json`, `/photos/f/review/…` | Waiting and live, for the review page (the key) |
| `POST /photos/approve`, `/photos/remove` | `{ key }`: waiting to live, or gone (the key) |

"The key" is the `x-photos-key` header, matched against the Pages
project's secret `PHOTOS_KEY`, compared by their SHA-256 hashes so the
time it takes says nothing. The review page, `/galleries/review/`, asks for
it once and keeps it in that browser. It shows each waiting photo whole,
its thumbnail in the corner, so both are checked.

The worker keeps the live files and lists in Cloudflare's edge cache
(`caches.default`): `max-age` alone only reaches browsers, and without it
every gallery visit runs the worker and R2 once a photo. An upload (with
`review: false`), approve or remove clears the post's list there; a remove
clears the photo's files too. The edge cache is per data centre, so
elsewhere they last out their max-age. Approve copies the photo, then its
thumbnail, streamed, and undoes the copy if either fails or the photo was
removed meanwhile.

In dev, `shared/tools/dev-photos.mjs` runs the same handler over a folder,
`.dev-photos/` in the core (never committed); the review key is `dev`.

### In development

`npm run dev` asks for `/tiles/...`. A file in the core's `public/tiles/` is
served from there, so a layer you've just built shows before it's uploaded.
Anything else is fetched, a byte range at a time, from the portal's `host:`,
or else from its `site:`'s `/map-files/` (`shared/tools/dev-tiles.mjs`). So a
fresh clone shows the whole map with nothing downloaded first, as long as the
portal is deployed. The dev server says where it's reading from when it
starts.

## Media

Each story's photos and videos are in its own folder, beside its words: in
`<portal>/story/<name>/` (a site's 360° photo and still among them), served at
`/media/stories/<name>/`; Home's in `<portal>/home/` (backdrop, film and
photos), at `/media/home/`. Their `.md` files aren't served. Anything else
under `/media/` comes from a `media/` folder, if the portal has one
(`shared/media.mjs`). In dev they're served straight from the folders
(`shared/tools/portal-media.mjs`); a build copies them into the site. The tools
that make media (hero stills, `render:backdrop`, `prepare-pano.sh`) write into
those folders. A site marked `published: false` has its 360° photo taken out of
the build.

Media is in git for now. When it outgrows that, it moves to R2 too.

A story's videos wait until their card (or the card before it) is reached
before they download, so opening a story doesn't fetch every clip in it.

How long browsers keep the site's files is in `public/_headers`: the build's
scripts and styles (`/_astro/`, named by their contents' hash) for a year,
photos and icons for an hour; clips and the offline worker (`sw.js`) are
checked every time.
An address that isn't on the site gets the 404 page (`src/pages/404.astro`):
without one, Cloudflare Pages would answer with the home page, and the offline
worker could keep it in place of a missing file.

## Versions and releases

The core's version is in `shared/content/version.json` (`version` and
`build`, and the `date` it was released). The line at the foot of every page
shows it after the portal's own: `Portal: Build 230 · 23 Dec 2026 | EcoScapes:
v2.16.12 · Build 229 · 23 Dec 2026`. The portal's build is the number of commits
to its folder plus `core.json`'s `builds_before`, and its date is the last
commit's, both worked out as the site is built (`astro.config.mjs`), so there's
nothing to raise. The portal's build links to its repo's list of commits, and the
core's version to its GitHub Release (the repo `core.json` names); while a repo
is private, only people with access to it can open them. On a phone it's a skinny strip across the very foot,
without the word Build, and the controls at the foot sit `--ver-h` higher to
clear it. `npm run release` makes
a release: it checks and builds, raises the version, writes `CHANGELOG.md`,
tags `vX.Y.Z` and moves the `stable` branch to it. The tag's GitHub Action
makes a GitHub Release and calls every portal's Cloudflare deploy hook, so
every portal on `stable` rebuilds with it. [RELEASES.md](RELEASES.md) has all
of it; what portals rely on, so a release doesn't break them, is
[COMPATIBILITY.md](COMPATIBILITY.md).

| A change to | Reaches the live site when |
| --- | --- |
| A portal's own files | That portal's repo's `main` is pushed (Cloudflare builds it at once) |
| The core | It's released (portals on `stable`), or `core.json` is moved to it (portals pinned to a tag), or the next build (portals on `main`) |
| A map file | It's uploaded (the bucket), then the portal's `layers.index.json` is committed, so the site asks for the new version |

## Secrets and who can see what

| Secret | Where it's kept | What it can do |
| --- | --- | --- |
| `CORE_TOKEN` | Each portal's Pages project (encrypted variable) | Read the core (while it's private). A GitHub fine-grained token: only `ecoscapes-core`, Contents read-only. It expires: renew it before then |
| Cloudflare API token | `~/.config/ecoscapes/<id>.env` on your Mac (`chmod 600`) | Upload to that account's R2, change its Pages projects. An account token, owned by the organisation |
| Deploy hooks | `DEPLOY_HOOK_<ID>` secrets in the core repo | Start a build of one portal. Anyone with the URL can, so keep it secret |
| `sources.json` | `~/.config/ecoscapes/` on your Mac | Not a secret, but machine paths (a Drive folder's path has an email address in it), so never in a repo |

The core is MIT licensed (`LICENSE`, © 2026 Nature Squamish). It's private
until it's made public; then `CORE_TOKEN` is no longer needed. Each portal
decides about its own repo and its own licence: its words, pictures and data
are its own, not the core's.

## What's not done yet

- **A release doesn't open pull requests on pinned portals.** A portal pinned
  to a tag is moved by editing its `core.json` by hand.
- **`public/tiles/` is shared by every portal on one Mac.** Layers are kept
  under their id, and the terrain file's name is fixed, so cutting terrain for
  one portal replaces another's in dev. A build always reads the bucket.
- **Borrowing layers** (`"from": "<portal>"` in `layers.json`) needs the
  lending portal's folder beside this one and the same `tiles:` bucket and
  folder. Across accounts, build your own copy of the layer.
- **Media in git.** Fine at today's sizes; R2 later.
- **No CI on the core** beyond releases: run the checks before merging to
  `main`.
