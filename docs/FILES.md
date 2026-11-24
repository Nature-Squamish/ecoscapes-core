# Every file, and what it does

The plain-words version. For how to run things see `README.md`; each part's own
README (`ecosite/`, `map/`, `ecoplan/`, `shared/`) goes into more detail. How the
core and the portal repos fit together is [ARCHITECTURE.md](ARCHITECTURE.md).

## The layout

```
README.md            what the core is and how to run it
CHANGELOG.md         every release (written by npm run release)
docs/                the rest of the writing: docs/README.md lists it
src/pages/           one short file a web address, each loading its part's page
map/  portal/  ecosite/  ecoprofile/  ecoplan/  director/   one folder a part of the site
shared/              what more than one part uses, and the tools
portals/example/     the demo portal's copy: the core's own checks, and npm run dev's default
public/              files served as they are (shared pictures, icons, fonts, the service worker)
.github/workflows/   release.yml: what a release does on GitHub

A portal lives in a repo of its own (ecoscapes-portal-<id>), beside the core;
PORTAL_DIR names its folder. Below, <portal>/ means that folder.
```

Inside every part's folder, the same few names:

| Name | What's in it |
| --- | --- |
| `<Name>Page.astro` | The page: its settings worked out at build time, its HTML and its styles. |
| `lib/` | Its code, in pieces that each do one thing and know nothing of the page around them. |
| `page/` | (The Map only.) The page's own script, a module a part of the page; `page/index.ts` lists them. |
| `components/` | (Posts only.) Its panels, each an Astro component. |
| `tools/` | Scripts run from the command line: builders, checkers, browser tests. |

The words and settings edited by hand, and the files written from them, are not
in the parts: they are the portal's, in `<portal>/` (last section but one).

**How a page is built here.** Astro turns each file in `src/pages/` into a web
address. Those files are one-liners that load the real page from a part's folder
(`map/MapPage.astro` and so on). The top of an `.astro` file (between the `---`
lines) runs once when the site is built; only its results end up in the page. A
`<script>` further down is the code the visitor's browser actually runs.

## Web addresses → the file that makes them

Each module's stub is named for it in brackets (`[ecosite]/`), so it can make
its page or not: it makes none when the module is off (`shared/modules.mjs`).

| Address | Stub in `src/pages/` | The real page |
| --- | --- | --- |
| `/` | `index.astro` | `portal/HomePage.astro` where the portal has a Home (`home.md`), else `map/MapPage.astro` |
| `/map/` | `map.astro` | `map/MapPage.astro` (EcoScapes Map) |
| `/ecotour/` | `[ecotour]/index.astro` | `portal/StoriesPage.astro`: the list of tours, a card each (not one that says `listed: no` above its first heading) |
| `/ecotour/<name>/` | `[ecotour]/[slug].astro` | `portal/HomePage.astro`, given `<portal>/ecotour/<name>.md`: a tour on its own page |
| `/ecosite/` | `[ecosite]/index.astro` | `ecosite/PostsPage.astro`: the list of field posts, a card each |
| `/ecosite/<slug>/` | `[ecosite]/[slug].astro` | `ecosite/PostPage.astro`: one page per file in `<portal>/ecosite/` |
| `/ecosite/story/<name>/` | `[ecosite]/story/[slug].astro` | `portal/HomePage.astro`, given `<portal>/ecosite/stories/<name>.md`: a post's story over the live map, where its cards are filmed from. Not on any list. |
| `/ecoprofile/` | `[ecoprofile].astro` | `ecoprofile/ReportPage.astro` (the report on an area drawn on the map) |
| `/ecoplan/` | `[ecoplan].astro` | `ecoplan/SandboxPage.astro` (the Data Sandbox) |
| `/director/` | `[director]/index.astro` | `director/DirectorPage.astro` (the Story Director) |
| `/director/preview/` | `[director]/preview.astro` | `portal/HomePage.astro` in preview, drawing the story the director is writing |
| `/bugs/` | `bugs.astro` | `portal/BugsPage.astro` (the bug log) |
| `/manifest.webmanifest` | `manifest.webmanifest.ts` | made from `portal.md` |

The old addresses (`/stories/`, `/posts/`, `/map/report/`, `/sandbox/`, `/home/`)
redirect to these (`astro.config.mjs`).

## Root

| File | What it does |
| --- | --- |
| `astro.config.mjs` | Astro's settings: where the site lives, where the map files are read from, the old addresses redirected, and the build helpers it runs (hero pictures, portal media, unpublished posts, service-worker version, `_redirects`, the `/map-files/` worker, dev's map files). |
| `package.json` | The project's name, its list of libraries, and the `npm run …` shortcuts. |
| `package-lock.json` | The exact library versions installed. Written by npm; don't edit. |
| `tsconfig.json` | Settings for TypeScript's checking. |
| `requirements.txt` | The Python libraries the `tools/` scripts need. |
| `README.md` | What the site is, how to run it, where things are. |
| `CHANGELOG.md` | Every release of the core, newest first. Written by `npm run release`. |
| `.github/workflows/release.yml` | What a release tag does on GitHub: a GitHub Release with its notes, and every portal's deploy hook called (`DEPLOY_HOOK_` secrets). See `docs/RELEASES.md`. |
| `docs/README.md` | The list of the docs, and which to read for what. |
| `docs/ARCHITECTURE.md`, `NEW-PORTAL.md`, `RUNNING-A-PORTAL.md`, `RELEASES.md`, `DEVELOPING.md` | How the portal system works; setting up a portal start to finish; running one; releases; working on the core. |
| `docs/FILES.md` | This file. |
| `docs/COMMANDS.md` | Every `npm run` command, what it does and when to run it. |
| `docs/CONTENT.md` | Which files control the content (ontology, documentation, layers, story), the scripts to run after changing them, and each file's format. |
| `portals/example/` | The demo portal's copy (the `ecoscapes-portal-demo` repo is the template new portals start from). |
| `docs/REVIEW-2026-11-11.md` | The review of 11 Nov 2026: the bugs found in the data and counting, what was fixed, and how each was checked. |
| `.gitignore` | What git leaves out (big map files, caches, the archive). |
| `.vscode/` | Editor settings: suggested extensions and the debug launcher. |
| `dist/` | What `npm run build` produces: the finished site. Rebuilt every time; not in git; don't edit. |
| `public/` | Files served exactly as they are (see the last table). |

## `src/`

| File | What it does |
| --- | --- |
| `src/content.config.ts` | Describes every field a post file and the portal's file (`<portal>/portal.md`) can have, so a typo or a missing field stops the build instead of breaking a page. |
| `src/pages/*.astro` | The address stubs in the first table. |

## `ecosite/`: EcoScapes Explore, the field posts (`/ecosite/<slug>/`)

A QR code in the landscape opens one of these: the panorama, a short story
about the place, a place to add a photograph.

| File | What it does |
| --- | --- |
| `ecosite/PostsPage.astro` | The list of posts (`/ecosite/`), a card each. |
| `ecosite/story-theme.css` | The post pages dressed as the stories are: the site's navy, Poppins, yellow and blue pills. Worn by the post and the list. |
| `ecosite/PostPage.astro` | Builds one post's page, stacking its panels in order: panorama, its story's cards (`story:`, as filmed for phones), photo and closing. |
| `ecosite/components/StoryCard.astro` | One card of a post's story: the map filmed for phones playing behind the card's words. |
| `ecosite/components/Panorama.astro` | The 360° view you turn around in, with the markers on it and the phone compass. |
| `ecosite/components/Capture.astro` | The panel where a visitor adds their own photograph of the place. |
| `ecosite/components/Closing.astro` | The last panel: the wall of other people's photographs, and "install this". |
| `ecosite/components/Animal.astro` | One animal's full-screen page (eagle, raven or bear). |
| `ecosite/components/Odometer.astro` | A number whose digits roll like a counter (used for the year). |
| `ecosite/components/PanelNav.astro` | The pair of back/next arrows at the foot of every panel. |
| `ecosite/tools/hero.mjs` | Makes the opening still picture from the panorama at the angle the post asks for. |
| `ecosite/tools/hero-integration.mjs` | Runs `hero.mjs` automatically on build and on save. |
| `ecosite/tools/unpublished.mjs` | Takes an unpublished post's pictures out of the built site. |
| `ecosite/tools/prepare-pano.sh` | Shrinks a stitched panorama to a size a phone can load. |
| `ecosite/tools/make-story-wall.py` | Crops a folder of repeat photographs into the closing panel's wall, named by date taken. |

## `map/`: EcoScapes Map (`/map/`)

| File | What it does |
| --- | --- |
| `map/MapPage.astro` | The map page: its settings, its HTML and its styles. Its script is the modules in `map/page/`. |
| `map/page/index.ts` | Starts the page's script, lists its modules in the order they run, and says why that order matters and how it's kept. Read this first. |
| `map/page/setup.ts` | The Map page's settings as the build wrote them, and the small things every part of the page uses. |
| `map/page/colours.ts` | How each layer is coloured: its own colours, a theme, fewer colours, or one class alone. |
| `map/page/address.ts` | Reads the page's address (which layers, what view), makes the map, and writes the address back as things change. |
| `map/page/layers.ts` | Turning layers on and off, their order and how strongly each shows. |
| `map/page/light.ts` | The map's light and relief, its 3D ground, the satellite picture and night. |
| `map/page/lens.ts` | The lens: a circle of another layer over the map, moved and turned. |
| `map/page/time.ts` | Playing a layer through its years. |
| `map/page/legend.ts` | The legend for the layers that are on, the sheet a place's words open in, and the credits and keyboard keys. |
| `map/page/follow.ts` | Keeping the map on where you are as you move. |
| `map/page/start.ts` | The web of every map, opened from the landing or its button, and the colours and places the ways in share. |
| `map/page/compare.ts` | Comparing layers side by side: the swipe line, the pizza of three or more, the filter's dial and rim, and the opacity sweep. |
| `map/page/web.ts` | The web of connections drawn over the map. |
| `map/page/landing.ts` | The landing's search, the side's search button, the Bear's pill and Clear. |
| `map/page/here.ts` | The map's pins (the posts and the stories that ask for one, each with a card that floats open), and finding and showing where you are. |
| `map/page/tools.ts` | The inspector (what's at a place), the ruler, and ?pick for choosing pin points. |
| `map/page/under-you.ts` | What the layers say about the ground you're standing on, and the compass. |
| `map/page/save.ts` | Saving the map as a picture, and a layer's years as a video for a post. |
| `map/page/area.ts` | Drawing or uploading an area and opening its report beside the map. |
| `map/page/phone.ts` | A phone's control column folded away, and the three ways behind one button on its side. |
| `map/lib/explore.ts` | The starting screen: the search box (forgiving of typos and everyday words) and the two other ways in. |
| `map/lib/web.ts` | The web view: every map in one circle with lines between the linked ones. |
| `ecoprofile/ReportPage.astro` | The report for an area, `/ecoprofile/#area=…`: reads and checks the template when the site is built, fills it in for the area in the browser, and prints or saves as a PDF. |
| `ecoprofile/lib/template.ts` | Reads a report template into its settings and blocks, and checks every tag, layer, measure and heading it names. |
| `ecoprofile/lib/render.ts` | Counts the area for each layer the report names (and the study area, to compare), and writes its words, numbers and charts: gauges, radar, table, bars, 3x3 grids, value by land cover. |
| `ecoprofile/lib/snapshot.ts` | The report's maps: each drawn on a hidden map, the area outlined and the rest faded, protected areas hatched, kept as a picture to print. |
| `map/lib/area.ts` | Drawing an area for a report: corners clicked onto the map, dragged to adjust, its size and how much is in the study area shown beside its button, and kept in the link. |
| `map/lib/lens.ts` | The circular lens that looks through to another layer, and the fades layers come and go with. |
| `map/tools/themes-from-docs.py` | Writes the portal's `themes.json` from the documentation's chapters and sections. |
| `map/tools/test-map.mjs` | Presses each of the Map's buttons in a real browser and writes down what the page then says and shows; with `--against` an earlier run, says what changed. For checking a change to the page's code didn't change the page. |
| `map/tools/check-page-order.mjs` | Checks the modules in `map/page/` still run in the order `index.ts` lists (`npm run check`, and the deploy's `check:data`). |

## `ecoplan/`: the Data Sandbox (`/ecoplan/`)

Pick layers, say how much each matters, and the map colours every place by how
well it fits.

| File | What it does |
| --- | --- |
| `ecoplan/SandboxPage.astro` | The Sandbox page: layer list, sliders, the scored map, results, sharing, downloads. |
| `ecoplan/lib/stats-worker.ts` | Counts the area scoring above a cut-off, in the background so the page stays smooth. |
| `ecoplan/tools/test-sandbox.mjs` | Drives the page in a real browser and checks everything works (`npm run test:sandbox`). |
| `ecoplan/tools/bench-sandbox.mjs` | Times the page the same way each run, to compare one build with the next (`npm run bench:sandbox`). |

## `portal/`: Home and the story pages (`/`, `/ecotour/<name>/`)

The WordPress site's header over a full-screen hero, then a living graph of the data authors' ontology to
step in by, then the story told as you scroll, one map behind it all changing and
flying about as each part comes up. Edit the portal's `home.md` and the page follows.

| File | What it does |
| --- | --- |
| `portal/HomePage.astro` | The page: the WordPress header, the hero, the graph to step in by, the story over its map, the rail showing where you are, the graph again over everything, and the strip along the foot showing the story arc of the card you're on (its threats and mitigation, points you can open without leaving the card) and its closer looks. Also every story page: given a file from `ecotour/`, that story on its own (`/ecotour/<name>/`); in preview, the story the director is writing. |
| `portal/story-page.ts` | Everything a story page does in the browser: the map, the cards and their tabs, the bar, the overview and What's here, charts, closer looks, arcs and the tour. Loaded by `HomePage.astro` on a computer (and in the director) only; a phone gets a note instead, pointing to the mobile stories (the posts) and offering to email the story's link, as a story's maps and data are too much for a phone. |
| `portal/lib/story.ts` | Reads Home's `home.md` (with `shared/story/parse.ts`), ties each heading to a concept in `ontology.json`, and gives each part, chapter and section the documentation's own words for it. A heading tied to a concept the ontology doesn't have, or one the documentation has no heading for, stops the build. |
| `portal/lib/docs.ts` | Reads the documentation file into its sections, topics and parts. |
| `portal/lib/graph.ts` | The living graph: every concept a dot on a radial tree, drifting; touch one and its arc lights up. Runs in the browser. |
| `portal/lib/nav.ts` | Changes the copied WordPress header so its menus lead to the story's parts and chapters on this page. |
| `portal/tools/extract-ontology.py` | Turns the ontology workbook into the portal's `ontology/ontology.json`. Run it again when the data's authors sends a new one. |
| `portal/tools/extract-wp-nav.py` | Copies the header and its styles out of a saved copy of the WordPress home page, into the portal's `header/`. |

## `director/`: the Story Director (`/director/`)

Where stories are written: the story file in an editor down the right, the story itself beside
it as readers will see it, redrawn a moment after each change. Kept in the browser as it's
written; downloaded to go into the repo in a pull request.

| File | What it does |
| --- | --- |
| `director/DirectorPage.astro` | The page: the preview, the panel (Story, Layers and Palettes tabs; D, L, P), New, Open, the site's stories, Preview and Download, director mode (X) in a box under the editor, the browser's copy and earlier versions, and following the reader between the file and the story. |
| `director/lib/editor.ts` | The story file's editor (CodeMirror): headings, settings and notes picked out, the card on show lit. |
| `director/lib/edit.ts` | The changes the director makes to a card for you: its camera (Use in story), a layer, a colour scheme. And the starter for a new story. |

## `shared/`: what more than one part uses

| File | What it does |
| --- | --- |
| `shared/layouts/Shell.astro` | The frame around every page: `<head>`, fonts, install-as-app tags, shared styles. |
| `shared/components/AnimalButton.astro` | The tall pill in the corner that opens an animal's page. |
| `shared/components/PhoneGate.astro` | What a phone sees instead of a desktop-only page: a way to email yourself the link. |
| `shared/portal-dir.mjs` | Which portal the build is for: the folder `PORTAL_DIR` names, `portals/example` unless it says otherwise. Astro gets it through `astro.config.mjs` (`__PORTAL_DIR__`, and `@portal/` imports through `shared/tools/portal-files.mjs`); the Node tools read it directly. |
| `shared/portal-files.json` | The required list: every file a portal can have, whether it's required or which part of the site needs it, and the empty default used when an optional one is missing. |
| `shared/tools/portal-files.mjs` | How `@portal/<file>` is found: the portal's own file, else its default from `portal-files.json`. Stops the build when a required file is missing. Also picks the portal's first page, Home (with `home.md`) or the Map. |
| `shared/brand/ecoscapes-logo.svg` | The EcoScapes logo on the map, unless a portal has its own `brand/ecoscapes-logo.svg`. |
| `shared/lib/portal.ts` | The portal folder as the pages see it, and a file in it as a path, for messages and for reading off disk. |
| `shared/content/bugs.json` | The bug log, shown at /bugs/ (`portal/BugsPage.astro`): open bugs, and fixed ones with the build that fixed them. |
| `shared/content/version.json` | The version and build number in the line at the top of every page (`shared/layouts/Shell.astro`). |
| `shared/lib/layers.ts` | Reads `layers.json` and hands each page the layers it needs. |
| `shared/lib/paths.ts` | Builds every file address, so the site works at a root or under a path, and map files come from the tile host. |
| `shared/lib/posts.ts` | Which posts to show: all in dev, only published ones in a build. |
| `shared/lib/model.ts` | The Sandbox's scoring rules in one place, so the map, the area counts and tap-to-explain can't disagree. |
| `shared/lib/score-layer.ts` | Draws the scored map on the graphics card. |
| `shared/lib/tile-worker.ts` | Fetches and decodes value tiles in the background. |
| `shared/lib/paint-worker.ts` | Colours value tiles in the background. |
| `shared/lib/value-tiles.ts` | Sets up colouring for any page that draws a layer's own file. |
| `shared/lib/study-area.ts` | The study area's outline (thinned) and the grid every layer's sample is on, for the pages that count inside an area. |
| `shared/lib/area-count.ts` | Counts how much ground each of a layer's values covers inside an area (the study area, what's on screen, a drawn shape), in hectares, from the layer's area sample. The story's charts use it. |
| `shared/lib/palettes.ts` | The colour ramps the Sandbox can draw a score in. |
| `shared/lib/share.ts` | Packs a Sandbox model into a short link (and reads it back). |
| `shared/lib/save.ts` | What the map and Sandbox share when saving a picture of the map. |
| `shared/lib/study-style.ts` | The basemap looks: the dark, green-tinged one both maps use, a light one, and Protomaps' own, with the swap between them. |
| `shared/story/parse.ts` | Reads any story file (markdown) into its parts, chapters, sections and closer looks, listing anything wrong by line. The same code runs at build time and in the browser. |
| `shared/story/files.ts` | Lists the portal's story files in `ecotour/` and the posts' in `ecosite/stories/`, each with its address and name, at build time. |
| `shared/story/views.ts` | What a story's map does at each step (each card's layers and camera, filled in from the card above) and its closer looks: the page script's config, at build time and in the browser. |
| `shared/story/chart.ts` | A card's chart (`chart:`): each class's share of the area as bars in the map key's colours, or one figure for a layer of one class. |
| `shared/story/map-stack.ts` | Reads a step's map (one layer or several, with opacities and colour schemes) from the one string it travels as. |
| `shared/story/preview.ts` | A story page in the director's preview: the story kept in the browser drawn in place of the page's own, and the messages between the page and the director. |
| `shared/story/render.ts` | Draws a story's part titles, cards and rail map as HTML; Home's extras (icons, Learn more, arcs, tags, Connections) come in as options. |
| `shared/story/story.css` | How a story page looks: map, cards, rail map, minimap and key, and Home's hero, graph and guide. |
| `shared/lib/terrain.ts` | Shaded relief, and raising the ground in 3D when the map is tilted. |
| `shared/lib/towns.ts` | Towns and mountains, for naming places and for search: the portal's `places.json`, as the pages read it. |
| `shared/lib/compass.ts` | The phone compass, handled the same way on iPhone and Android. |
| `shared/lib/phone.ts` | The test for "is this a phone". |
| `shared/lib/leave.ts` | The "Are you sure you want to leave the map?" question. |
| `shared/tools/extract-basemap.py` | Cuts the study area's basemap out of the Protomaps planet file. |
| `shared/tools/extract-terrain.py` | Cuts the study area's elevation out of Mapterhorn. |
| `shared/tools/layer.py` | The layer maker: takes an EcoScapes GeoTIFF to a layer on the map, a step at a time (`npm run layer -- status`, `inspect`, `build`, `verify`, `preview`, `upload`, `make`, `new`), showing its conversion table and checking what it built against the GeoTIFF. `npm run build:layers` is its `build`. |
| `shared/lib/mercator.ts` | Where a longitude and latitude fall on the web map's grid, and back: the one copy every page and worker uses. |
| `shared/lib/grey.ts` | Reads a map file's picture back as its values, and checks they're the values that were built. |
| `shared/tools/render-backdrop.mjs` | Films the slow sweep behind Home's first two screens (`npm run render:backdrop`): Home's opening map, fading through a few layers every 5 seconds, a minute that loops. Writes `<portal>/media/home/backdrop.{hevc.mp4,mp4,jpg}`. Needs the dev server running; film again after the map's look or the layers change. |
| `shared/tools/portal.py` | The same rule as `portal-dir.mjs`, for the Python tools: `PORTAL_DIR`, or the example's folder. Also where the GeoTIFFs are (`data_folder`, from `~/.config/ecoscapes/sources.json`). As a command (`npm run portal -- check`), checks a portal folder against `shared/portal-files.json`. |
| `shared/tools/build-outlines.py` | Builds the outline files (areas drawn as their edges) from the vector data, as the portal's `outlines.json` lists them. |
| `shared/tools/r2-cors.json` | The CORS rule a bucket needs when it has a tile domain (`npx wrangler r2 bucket cors set <bucket> --file ...`). |
| `shared/tiles.mjs` | Where a portal's map files are, from `portal.md`'s `tiles:`: its bucket, folder and optional `host:`; and what a build reads them from (the host, or the site's own `/map-files/`). |
| `shared/media.mjs` | Where a `/media/...` file is: the portal's `media/` folder, else the core's `public/` (the animals). |
| `shared/tools/portal-media.mjs` | Serves the portal's `media/` at `/media/` in dev (with byte ranges, for video) and copies it into the build. |
| `shared/tools/tiles-worker.mjs` | With no tile `host:`, writes the build's `_worker.js` (the map files at `/map-files/`, read from the R2 bucket bound as `TILES`) and `_routes.json` (only `/map-files/*` runs it). |
| `shared/tools/dev-tiles.mjs` | In dev, a map file not in `public/tiles/` is fetched from the portal's bucket (its `host:`, or its `site:`'s `/map-files/`), a byte range at a time. |
| `shared/tools/dev-portals.mjs` | `/dev/portals/` in dev only: every portal in `portals/`, what each has, and Open, which starts it on its own dev server. |
| `shared/tools/cloudflare-redirects.mjs` | Writes the old addresses' redirects as Cloudflare's `_redirects` (real 301s). |
| `shared/tools/release.py` | `npm run release -- minor` (or `patch`, `major`): checks and builds the example, raises `version.json`, writes `CHANGELOG.md`, tags `vX.Y.Z` and moves `stable` to it (`docs/RELEASES.md`). |
| `shared/tools/layers-app/` | The layers app (`npm run layers`): the layer tool in the browser, every line it says shown as it says it. |
| `shared/tools/check-data.mjs` | Checks every layer id agrees across files, and files exist on the host, before a build (`npm run check:data`). |
| `shared/tools/sw-version.mjs` | Stamps the service worker with a version so changed pictures reach people who've visited. |

## `<portal>/`: a portal's files (Nature Squamish's, as the example)

A portal is a repo of its own (`ecoscapes-portal-<id>`), beside the core. The
build reads the folder `PORTAL_DIR` names; the code never names a portal, and
reads a file in it as `@portal/<file>`. Every file a portal can have is in
`shared/portal-files.json`. A portal repo also has `core.json` (which core
builds it), `build.sh` (what Cloudflare runs) and `media/`. The table is
Nature Squamish's portal, the fullest one; its own `README.md` lists the same.

| File | What it does |
| --- | --- |
| `<portal>/portal.md` | The study area, basemap limits and words all three map pages read: the map's opening text, the Bear, the "you're standing in…" cards, pins (the `portal` collection in `src/content.config.ts`). |
| `<portal>/layers.json` | **The list of every data layer** (the new ones, as they come in): its name, colours, years, meaning, and file details. One entry per layer; the Map, Home and Sandbox all read it. |
| `<portal>/outlines.json` | The outlines the maps draw (areas as their edges), and the vector files they come from (`build-outlines.py`). A file marked `in_portal` is in this folder, the rest in the data folder. |
| `<portal>/boundaries.geojson` | The study area, the biosphere region and species-model outlines, from the old Felt portal. Every count is made inside the study area. |
| `<portal>/report-areas.geojson` | More areas a report can be picked for: the Squamish Estuary and the District of Squamish. |
| `<portal>/targets.json` | The framework's targets and their words, which the area report quotes. |
| `<portal>/tiles-manifest.json` | List of what is on the tile host. Used by the data check; rewritten by `layer.py upload` (commit it). |
| `<portal>/connections.json` | Which maps link to which, and the three groups. |
| `<portal>/themes.json` | The headings the map lists its layers under: the documentation's chapters and sections. Written by `map/tools/themes-from-docs.py`. |
| `<portal>/places.json` | Towns, and the main mountains and lakes, with their positions: for naming places and for the map's search (read by `shared/lib/towns.ts`). |
| `<portal>/sandbox-presets.json` | The Data Sandbox's examples. |
| `<portal>/layer-descriptions.md` | The longer text behind each layer's (i) button in the Sandbox, from the documentation's Context. Edit this to change it. |
| `<portal>/reports/biodiversity-profile.md` | The Biodiversity Profile Report the map makes for any area, after the data authors' EuroMAB poster: its words, the measure behind each target, and `{{tags}}` for every number, map and chart (listed at its foot). A first draft. |
| `<portal>/home.md` | Home's story: its words, which map each part shows and the places the map flies to. It opens with the site's own four slides as an Introduction. How to write it is at the top of the file. |
| `<portal>/ontology/SCM-EcoScapes-Ontology_v0p4.xlsx` | the data authors' ontology: every concept, and what each is under pressure from and helped by. |
| `<portal>/ontology/ontology.json` | The ontology as the page reads it. Written by `portal/tools/extract-ontology.py`. |
| `<portal>/ontology/concept-icons.csv` | Which icon goes with each ontology concept, and where it came from. For reference; no page reads it. |
| `<portal>/ontology/EcoScapes-documentation-v0p2.md` | The EcoScapes documentation: Home's "Learn more" words, the Map's layer headings and the report's quotes come from it. Edit it and the pages follow on the next build. |
| `<portal>/header/wp-nav.html`, `wp-nav.css`, `wp-body-class.txt` | The WordPress site's header, just the theme styles it needs, and the `<body>` classes those expect. Written by `portal/tools/extract-wp-nav.py`. |

### `ecotour/`: stories with pages of their own (`/ecotour/<name>/`)

Each `.md` file here is a story told over its map as Home's is, on its own page with just the logo
above it. Written in the Story Director and added in a pull request. Files starting with `_` are
left out.

| File | What it does |
| --- | --- |
| `<portal>/ecotour/wildlife-corridors.md` | An example: Home's Wildlife Corridors maps and closer looks as a short story of their own. |
| `<portal>/ecotour/agm-2026.md` | Where EcoScapes came from and what it shows: the story told at the 2026 AGM. |
| `<portal>/ecotour/urban-forest.md` | Squamish's urban forest: where to look for the trees that matter most around town. A draft. |
| `<portal>/ecotour/pano-test.md` | A test of cards that turn into panoramas. Not listed. |

### `ecosite/`: the field posts, and the stories they tell

Each `.md` file here is one post (`/ecosite/<slug>/`): its words, panorama
settings, markers and the story it tells (`story:`, a file in
`ecosite/stories/`). Add a post by adding a file.

Each file in `ecosite/stories/` is one post's story, named on that post's
`story:` line and written as any story is. It shows only as the post's cards,
filmed for phones (`npm run render:story -- <name>`); over the live map it plays at
`/ecosite/story/<name>/`, which is where it's filmed from. A file there can't share its name
with one in `ecotour/`.

| File | What it does |
| --- | --- |
| `<portal>/ecosite/feather-park-01.md` | The Sp'akw'us Feather Park post. |
| `<portal>/ecosite/tantalus-range-01.md` | The Tantalus Range post. |
| `<portal>/ecosite/stories/feather-park.md` | The Feather Park post's story: forty years of land cover with the wildlife corridors over it. |
| `<portal>/ecosite/stories/tantalus-range.md` | The Tantalus Range post's story: forty years of land cover, and its snow and ice. |

## `public/`: served as it is

| File | What it does |
| --- | --- |
| `public/sw.js` | The service worker: keeps pages, a post's media and viewed map tiles so they work offline. |
| `src/pages/manifest.webmanifest.ts` | Lets the site be installed to a home screen: made at build from `portal.md` (the `app:` names, the brand's background). The icons are in `public/icons/`. |
| `public/offline.html` | What shows when a page isn't cached and there's no signal. |
| `public/favicon.svg`, `public/icons/`, `public/img/` | The site icon, install icons, and logos. |
| `<portal>/media/<post>/` | Each post's panorama, hero still, year pictures, videos and photo wall (the portal's, served at `/media/`). |
| `public/media/animals/` | The eagle, raven and bear pictures, shared by every portal. |
| `public/tiles/` | The fonts (in git), and map files built on this Mac (basemap, terrain, `values/`, `outlines/`; not in git), which dev shows before they're uploaded. Built sites read the map files from the portal's bucket. |
