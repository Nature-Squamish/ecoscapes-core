# npm commands

Every command in `package.json`, what it does, and when you'd run it. Run them
from the project folder. Anything after `--` is passed to the tool:
`npm run layer -- build land-cover`.

Every command works on one portal's files: the core's `portals/example/`,
unless `PORTAL_DIR` names another folder. A real portal is a repo beside the
core: `PORTAL_DIR=../ecoscapes-portal-nature-squamish npm run dev`. A file
named on its own below (`layers.json`, `connections.json`) is in that folder.

## Working on the site

| Command | What it does |
| --- | --- |
| `npm run dev` | Run dev server at http://localhost:4321. Updates live as changes are made. Most of the tools below need it running. Map files not built on this Mac come from the portal's bucket (its `site:`'s `/map-files/`, or its tile `host:`); the server says which when it starts. http://localhost:4321/dev/portals/ lists every portal in `portals/` and opens each on its own dev server. |
| `npm run build` | Builds the site for the web, into `dist/`. |
| `npm run preview` | Serves the built site (`dist/`), to check it as it'll go out. Build first. |
| `npm run astro -- <command>` | Astro's own command line, for anything not covered here. |

## Servers: ports, sharing, stopping

**On another port.** Add `-- --port <number>` (both default to 4321):

```sh
npm run dev -- --port 4400
npm run preview -- --port 4331        # the Sandbox tests expect the preview on 4331
```

Add `--host` to reach it from a phone on the same wifi
(`npm run dev -- --host`); it prints the address to use, `http://192.168…:4321`.

**Sharing it (Cloudflare tunnel).** With a server running, in a second terminal:

```sh
cloudflared tunnel --url http://localhost:4321
```

After a few seconds it prints an address like `https://some-words.trycloudflare.com`.
Anyone can open that, phones included, until you stop it (Ctrl+C). It's a new
address every time. Use the port your server is on. The site already accepts
these addresses (`server.allowedHosts` in `astro.config.mjs`). For a quicker
page, share the preview rather than the dev server: `npm run build && npm run preview`,
then tunnel to the preview's port.

**One already running.** Astro keeps one dev server (and one preview) per
project. If one is already running, perhaps started from another terminal or
by Claude, `npm run dev` says "Dev server already running at …" and sends you
to it, and that one keeps the settings it started with: after a change to
`astro.config.mjs` or `shared/tools/portal-files.mjs`, stop it and start
again. `npx astro dev status` says whether one is running and where;
`npx astro dev stop` (or `npx astro preview stop`) stops it.

**Stopping them.** Ctrl+C in the terminal that started it. If you've lost
that terminal:

```sh
lsof -nP -iTCP -sTCP:LISTEN | grep -E 'node|cloudflared'   # what's running, and on which port
lsof -ti tcp:4321 | xargs kill                              # whatever is on port 4321
pkill -f "astro dev"                                        # every dev server
pkill -f "astro preview"                                    # every preview server
pkill cloudflared                                           # every tunnel
```

If one won't stop, use the same command with `kill -9` (or `pkill -9 -f …`).
Starting a server when 4321 is taken is fine too: Astro moves to the next free
port (4322, …) and says which.

## Checking

| Command | What it does |
| --- | --- |
| `npm run check` | Checks the Map page's modules still load in the order they must (`map/tools/check-page-order.mjs`), then runs Astro's type check over the whole site. |
| `npm run portal -- check` | What the portal folder has and lacks, against the list of what a portal can have (`shared/portal-files.json`): each file, which part of the site needs it, whether it can be read, and so which parts the site will have. Give a folder to check another: `npm run portal -- check ../portal-biosphere`. Exits 1 if something required is missing or broken (`shared/tools/portal.py`). |
| `PORTAL_DIR=portals/example npm run dev` | The demo portal (`portals/example/`) in place of Nature Squamish: a small valley, three open layers, one tour, its own colours, and only EcoTours on. Any command takes `PORTAL_DIR` the same way. |
| `"from": "<portal>", "pick": [ids]` in `layers.json` | Not a command: an entry that borrows another portal's layers (a folder beside this one), as they are there, files and all, from its tile host. The demo portal's layers are all borrowed. Both portals must name the same `tiles:` host and folder (the build says so otherwise). |
| `npm run check:data` | Before a deploy (the deploy runs it): every check in one place (`npm run layer -- check`). Every layer id agrees across the files that name it and its files are on the tile host (`shared/tools/check-data.mjs`); the Map's modules run in order; no TODO left in a mapped layer's name, credit, about or menu place (a warning); every menu place a layer names exists; every story card's `{#id}` is in the ontology, and still named as it was when last accepted (a warning until `npm run layer -- check --accept`); and each module that's on has what it needs. Exits 1 if anything must be fixed. |
| `npm run test:sandbox` | Plays through the Data Sandbox in a real browser (every example, sharing, downloads) and reports anything that breaks (`ecoplan/tools/test-sandbox.mjs`). Needs `npm run build && npm run preview` running in another terminal. Add `-- --browser webkit` to try Safari's engine. |
| `npm run bench:sandbox` | Times the Sandbox through the same steps every run, to tell whether a change made it faster or slower (`ecoplan/tools/bench-sandbox.mjs`). Needs the preview running, as above. |

## Releases

| Command | What it does |
| --- | --- |
| `npm run release -- minor` | Makes a release of the core (`shared/tools/release.py`), from `main`: checks and builds the example portal, raises `shared/content/version.json` (`patch` for fixes, `minor` for new things, `major` when a portal must change something), writes the notes at the top of `CHANGELOG.md`, asks, then tags `vX.Y.Z` and pushes `main`, the tag and `stable`. GitHub's release Action then rebuilds every portal on `stable`. `--dry-run` does everything but change anything. See `docs/RELEASES.md`. |

## Map layers and data

| Command | What it does |
| --- | --- |
| `npm run layer -- <step> <layer>` | The layer maker (`shared/tools/layer.py`): takes an EcoScapes GeoTIFF to a layer on the map, one step at a time. Steps: `status` (every layer, built and uploaded or not), `changes` (what's new in the Drive), `inspect`, `build`, `verify`, `accuracy`, `preview`, `style`, `upload`, `make` (all of them in turn, asking as it goes) and `new` (a layer from a new GeoTIFF). Run it with no step for the full list. |
| `npm run build:layers` | `layer build`: builds every layer's map files that aren't built yet (`-- --all` for every one again). |
| `npm run upload` | `layer upload --all`: every layer and outline not on the tile host yet. Asks first. |
| `npm run layers` | The layers app, in the browser at http://localhost:4410 (`shared/tools/layers-app/`). It lists the core's `portals/` and the portal repos beside the core (`../ecoscapes-portal-<id>`); `-- --portal <folder>` opens on one (a portal repo's `bash layers.sh` does that for you). Pick a portal and a layer, then take it through Inspect, Build, Verify, Preview and Upload, watching every line the layer tool says as it says it, with the time. Each button runs `layer.py`, and the command is shown. A step that asks first stops at the question until you click *Go ahead*. It also runs *What's changed?* and *Check everything*, shows the picture, and lists the run records. The line at the top shows the folder the GeoTIFFs are in and how many it holds; *Change folder* picks another (typed, or with the Mac's folder picker) and keeps it in `~/.config/ecoscapes/sources.json` under the portal's `data: source:` name, adding that name to `portal.md` if it has none. Uses `~/.config/ecoscapes/<portal>.env`'s Cloudflare token, if there is one. Only this Mac can reach it. |
| `<portal>/layer-runs/` | Not a command: every run that built, uploaded, added or changed a layer, written down by `layer.py` as it went, from the terminal or the app. It records when, by whom, from which commit, with which data folder and bucket, and every line, with the time. Commit them with the files they changed. A run that changed nothing isn't kept. |
| `npm run build:basemap` | Cuts the study area out of the Protomaps world map, for the basemap (`shared/tools/extract-basemap.py`). Rarely needed. |
| `npm run build:terrain` | Cuts the study area's heights out of the world elevation data, for the 3D terrain (`shared/tools/extract-terrain.py`). Rarely needed. |

### The layer maker, step by step

`npm run layer -- <command>` and `python3 shared/tools/layer.py <command>` are
the same thing. A `<layer>` is a layer's id in `<portal>/layers.json`
(`land-cover`). The GeoTIFFs come from the shared drive's EcoScapes-Zenodo
folder: `portal.md`'s `data: source:` names it, and
`~/.config/ecoscapes/sources.json` says where it is on this machine
(`--data <folder>` or `$ECOSCAPES_DATA` to point elsewhere). A layer names its
GeoTIFF by file name (`build.source`), found anywhere in that folder, so its
folders can be renamed; two GeoTIFFs with one name stop the tool.

**Only layers in `layers.json` get built.** A GeoTIFF that's new in the Drive
needs an entry first (`new`), so `build` reporting "0 layers built" means every
entry is built, not that the Drive has nothing new. `changes` lists every
GeoTIFF in the Drive that isn't in `layers.json`, every time it's run.

| Command | What it does |
| --- | --- |
| `status` | Every layer: how many of its GeoTIFFs are there, when it was built, whether it's on the tile host, its size. |
| `changes` | The Drive against what was built: GeoTIFFs, styles or lookups changed or missing since a layer was built, and new years for a layer with years, with the next command to run for each. Then every GeoTIFF not in `layers.json` (by file name, a set of years once, its folder, size and date; `new` marks those new since the last run). |
| `changes --all` | The same, plus the style and lookup files no layer uses. |
| `new <GeoTIFF> --dry-run` | Shows the `layers.json` entry the Drive gives a GeoTIFF (its name, kind, classes and colours from the style and lookup beside it). Adds nothing. |
| `new --all --dry-run` | The same for every GeoTIFF not in `layers.json` (a set of years once), as one table: id, name, kind, years, where its look came from, what's left to write. Adds nothing. |
| `new --all` | The same table, then adds them all to `layers.json` after asking. `--only id,id` adds just those; `--yes` doesn't ask. |
| `new <GeoTIFF>` | Adds that entry to `layers.json`. Options: `--id my-layer`, `--name "My layer"`, `--kind classes\|categories\|continuous`, `--like land-cover` (copy its credit and map theme). |
| `fill [<layer>…]` | Names, abouts and credits from the data authors' ontology and documentation, for layers where they're still guesses or TODOs (none named: every layer on the map). Matches each layer to its ontology concept (saved as `concept`: 3.3.1.1 is Grizzly Bear), names it after the concept, takes the first sentence of the documentation's *Context* for that concept as its about, and the Metadata *Source* as its credit. Never touches anything written by hand. `--dry-run` shows it first; `--yes` doesn't ask. `new` does the same for each new layer. Run it again when the documentation changes. |
| `inspect <layer>` | The GeoTIFF's facts and how its values will be stored (the conversion table), before anything is built. Also takes a GeoTIFF's path, for a file that isn't a layer yet. |
| `build <layer>` | GeoTIFF to map files in `public/tiles/values/`, building it again if it was built. More than one layer at once is fine. |
| `build` | Every layer in `layers.json` not built yet (what `npm run build:layers` runs). |
| `build --all` | Every layer again, built or not. Slow. |
| `verify <layer>` | The built files against the GeoTIFF and against what `layers.json` recorded. |
| `accuracy [<layer>]` | The map's tiles against the GeoTIFFs, pixel by pixel. No layer: every built one. `--tiles 24` sets how many full-detail tiles it reads from each file. |
| `preview <layer>` | A picture of what was built, in its own colours, and opens it. `--no-open` just writes it. |
| `style <layer>` | The layer's labels and colours against the Drive's style file, class names and lookups, offering to bring them in line. `--yes` takes every change. |
| `upload <layer>` | Its files to the tile host. Asks first; `--yes` doesn't. |
| `upload --all` | Every layer and outline not on the tile host yet (what `npm run upload` runs). `--force` uploads them even if they're there. |
| `upload --file terrain.pmtiles` | Any other file under `public/tiles`. Can be given more than once. |
| `make <layer>` | Build, verify, preview and upload in turn, asking as it goes. `--yes` answers every question yes. |

### Updating the layers: what to run, and when

Start with `npm run layer -- changes` whenever the Drive may have new or
changed data. It says which of the cases
below you're in, and for a layer already on the map, the command to run next.

**New GeoTIFFs in the Drive** (listed under "GeoTIFFs not in layers.json"):

```sh
npm run layer -- new --all --dry-run          # a row each: what its entry would be, what's left to write
npm run layer -- new --all --only beaver,mink # add the ones you want to layers.json (or new <its path> for one)
# write the TODOs in each new entry (below)
npm run layer -- make beaver                  # build, verify, preview, upload: one layer, asking as it goes
npm run build:layers                          # or: build every new one, then
npm run layer -- verify beaver                #   check each, look at it (preview, or /map in npm run dev),
npm run upload                                #   and upload them all
```

**A layer's GeoTIFF changed** ("its GeoTIFF changed" under "Layers on the map"):
`npm run layer -- make <layer>`. It builds it again from the new file and
uploads it. Its colours and labels in `layers.json` are kept, so if the values
themselves changed (new classes, a new range), look at `inspect <layer>` first
and fix them.

**Its style or lookup changed in the Drive** ("its style changed"):
`npm run layer -- style <layer>`. It shows the Drive's colours and names beside
the entry's and asks before changing any. No rebuild or upload is needed: the
pages colour a layer from `layers.json`, not from its files.

**New years for a layer with years** ("new years 2025"): add them to its
`series.at` (and `series.years`, if it's a later last year) in `layers.json`,
then `npm run layer -- make <layer>`.

**Changing a layer's words or colours by hand** (name, about, labels, legend,
colours): just edit `layers.json`. No rebuild. The exception is `build.lo` or
`build.hi`, which changes how the values are stored: that needs `make <layer>`.

**Before a deploy**: `npm run check:data`. It stops if any layer isn't built,
isn't on the tile host, was built again and not uploaded, has no legend or
colours, or is named in another file but isn't in `layers.json`. Then commit
`layers.json` (it records what was built) along with everything else. The map
files themselves aren't in git: they live on the tile host.

#### What `new` can't fill in, for you to write

`new` takes everything it can from the GeoTIFF and the Drive (its kind, values,
style, lookup, years and its place in the menu from its folder), then from the
ontology and documentation (`fill`: its concept, name, about and credit), and
lists the rest as "For you to write". In each new entry in `<portal>/layers.json`:

| Field | What to write | Needed? |
| --- | --- | --- |
| `name` | The name on the map and in the key. From its ontology concept where the file name fits it (`grizzly_habitat` → "Grizzly bear habitat"), otherwise from the file name. | Check it |
| `credit` | Whose data it is ("Nature Squamish"). From the documentation's Metadata *Source* for its concept when that's filled in; `--like <layer>` copies one from another layer. | Yes, if still TODO |
| `map.about` | One line on what it shows, for the map's menu. The first sentence of the documentation's *Context* for its concept: for a species, that describes the animal, not the map, so it's a draft. | Check it |
| `series.about` | For a layer with years: the line for each year, `{year}` where the year goes. Starts as "<name>, {year}." | Check it |
| `map.theme`, `map.subtheme` | Where it sits in the menu: ids from `<portal>/themes.json`. Filled in from its folder's number (3.1.2_… → `3-1-2-…`), and "TODO" when the folder isn't numbered like a theme. | When "TODO" |
| `labels` | For classes and categories: a name for each value. "Class 3" where the Drive has no name for it. | When "Class N" |
| `colours`, `legend` | From the Drive's style. Placeholder greens when the Drive has none: pick real ones, or ask the data's authors for the style. | When placeholders |
| `map.opacity` | 0.85 unless you change it. | No |
| `words` | Words a search should find it by ("corridor", "movement"). | No |
| `sandbox` | To put it in the Data Sandbox too: `name`, `group`, `higher` ("better" or "worse"), `about`, `unit`. Copy one from a similar layer. | No |

Its **role** (Fellow Life, Pressured By, Protected By) isn't written anywhere:
the site works it out from its `concept` in the data authors' ontology (or the nearest
concept over it) when it builds (`shared/layer-roles.mjs`). Where a layer's
role should differ from its concept's, give it `"role": "life"` (or
`pressures`, `protection`) in `layers.json`, as false colour and the two
ecosystem-function layers have. `npm run check:data` names any layer on the
map left with no role; the web leaves it out.

#### Everything a new layer touches

Everything involved in getting one GeoTIFF onto the live map, in order. This
is a list to simplify from: each row is a file, a step or a check that someone
(or some code) has to get right.

| # | Step | Where | Done by | If it's missed |
| --- | --- | --- | --- | --- |
| 1 | The GeoTIFF, named plainly, in a folder numbered for its sub-theme | The Drive, EcoScapes-Zenodo | Data people ([DATASET-SPEC.md](DATASET-SPEC.md)) | `changes` doesn't list it; no place in the menu |
| 2 | Its style, named exactly as the GeoTIFF, with real colours | The Drive | Data people | Placeholder greens (and "Class N" labels for classes) |
| 3 | Class names, if not in the style: attribute table or `LUTs/` CSV | The Drive | Data people | "Class N" labels |
| 4 | Its sub-theme is in the map's menu | `<portal>/themes.json`, from the documentation by `map/tools/themes-from-docs.py` | Run by hand when the documentation's outline changes | `map.theme`/`subtheme` "TODO": no place in the menu |
| 5 | Its concept is in the ontology, with a role | `<portal>/ontology/ontology.json`, from the data authors' workbook by `portal/tools/extract-ontology.py` | the data's authors; run by hand on a new workbook | `new` can't give it a role (step 7), name or about (step 6) |
| 6 | Its entry | `<portal>/layers.json` | `new` (kind, values, look, years, menu place; concept, name, about and credit from the ontology and documentation via `fill`), then by hand: whatever's still TODO, any "Class N" or placeholder colours | Only entries in `layers.json` are built. A TODO credit or about shows on the site as written |
| 7 | Its role (Fellow Life, Pressured By, Protected By) | Worked out from its `concept` and the ontology; a `role` in `layers.json` where it differs | Nothing to do (19 Nov) | Left off the web; `check:data` says so |
| 8 | Its links to other layers: the lines in the web on Home and /map | `connections.json` `links` | By hand (not yet from the ontology: see below) | No lines to or from it in the web |
| 9 | Search words; a place in the Data Sandbox | `layers.json` `words`, `sandbox` | By hand | Nothing: optional |
| 10 | What someone standing in it is told | `<portal>/portal.md` `here:` | By hand | Nothing: optional |
| 11 | Build: its map files, and what was built recorded in its entry (`built`) | `public/tiles/values/<id>.pmtiles`, `<id>.sample.webp`, `<id>/<year>.pmtiles` (not in git) | `build` / `build:layers` / `make` | `check:data` stops: "not built" |
| 12 | Check it: against the GeoTIFF, and by eye | Terminal; /map in `npm run dev` (dev reads the local files) | `verify`, `accuracy`, `preview` | Wrong values go out unnoticed |
| 13 | Upload to the tile host, and record what's there | The tile host (`v2/values/`); `<portal>/tiles-manifest.json` | `upload` / `npm run upload` / `make` | `check:data` stops: "not on the tile host" |
| 14 | The /map page's own checks, at build time | `map/MapPage.astro` | Automatic | The page won't build: a layer with no role (7), no lens group (its theme must start with `1-`, `2-` or `3-`), or a link or `here:` to a layer that isn't there |
| 15 | The deploy check | `npm run check:data` | By hand, before a deploy | Missing legends or colours, layers not built or not uploaded, or built again since uploading, go live |
| 16 | Stories that use it, and their films | `<portal>/ecotour/*.md`, `<portal>/ecosite/stories/*.md`, `<portal>/home.md`; `npm run render:story` / `render:backdrop` | By hand, if a story should show it | Nothing, until a story wants it |
| 17 | Commit | `layers.json`, `connections.json`, `tiles-manifest.json` (and the docs, stories) | By hand | The live site's list and the tile host disagree |

#### Snags met so far

What went wrong adding the 26 layers on 16 November 2026, as places to
simplify:

- **`build` only builds what's in `layers.json`.** "0 layers built" while the
  Drive had 36 new GeoTIFFs: the entries come first (`new`), which wasn't obvious.
- **Style names must match exactly.** `fisher_habitat.qml` for
  `pacific_fisher_habitat_*.tif` wasn't found. `new --all` now lists near names to
  check, but won't guess.
- **QGIS's default grey ramp counted as a style.** Three layers would have been
  grey. It's now ignored, and the layer gets placeholder colours.
- **A file in a theme folder, not a sub-theme** (`3.3_…/forest_ecosystem_habitat`)
  got "TODO" for its sub-theme, so it has no proper place in the menu.
- **/map stopped loading** after the build: the new layers had no role in
  `connections.json`. `new` now gives each one from the ontology.
- **Files only meant to feed other layers** (HabCoreArea, IUCN_protection) are
  listed as new alongside real layers, with nothing to tell them apart.
- **The words for a layer** (name, credit, about) were written by hand in
  `layers.json`, one entry at a time. `fill` now takes them from the ontology
  and documentation, but the documentation's Metadata (Source, Units) is empty
  for every new layer, and its Context describes the species rather than the
  map. The layer sheet proposed in [DATASET-SPEC.md](DATASET-SPEC.md), or filled
  Metadata tables, would bring them in with the data.
- **No connections for new layers.** The web's lines are `links` in
  `connections.json`, written by hand (28 of them, in October). The ontology
  could give them (each concept's *vulnerable to*, *buffered by* and
  *reinforces*), but taken whole it gives 17–34 links a layer against the 3–5
  chosen by hand: too many lines to read. Left for later: decide how many a
  layer should have (one per linked concept?), then have `new` write them from
  the layer's `concept`.
- **Menu ids are made from the documentation's heading names.** When v0p2 was
  updated on 11 Nov, "Small-Range Riparian Valley Dwellers" became "Short-Range…",
  so `themes-from-docs.py` gave it a new id and four layers pointed at one that
  was gone. Numbers (3-3-4) would survive a rename; names don't.
- **A new ontology can move concepts under a story.** In v0p4, 2.2.3 changed from
  Species-at-Risk to Species Occurrences (Species-at-Risk moved to 2.2.3.1), so
  Home's "Species at Risk {#2.2.3}" card quietly took another concept's words.
  Nothing checks that a story card's title still matches its concept.
- **Several files must agree** (`layers.json`, `connections.json`,
  `themes.json`, `ontology.json`, `tiles-manifest.json`), checked in two
  places (`check:data` and the /map page's build), which report different things
  at different times.

## Media

All three need `npm run dev` running. Don't edit site files while they film:
the dev server reloads the page and the run stops partway.

| Command | What it does |
| --- | --- |
| `npm run render:story -- <story>` | Films a story's cards for phones (`shared/tools/render-story.mjs`): each card's flight in and its hold (years or slow turn), into `<portal>/media/stories/<story>/phone/`. `<story>` is a file's name in `<portal>/ecosite/stories/` or `<portal>/ecotour/`, or `home` for Home's own story, which phones are shown on `/home/`. Cards unchanged since they were last filmed are left alone; `--only 1,2,5` films just those steps, `--force` films everything again. |
| `npm run render:backdrop` | Films the slow turn behind Home's first two screens (`shared/tools/render-backdrop.mjs`): Home's opening map turning once round, fading to the next layer every 5 seconds, a loop. Into `<portal>/media/home/backdrop.*`. Options: `--layers a,b,c`, `--hold 5` (seconds a layer), `--speed 2` (degrees a second; slower makes a longer, bigger film). Film it again after the map's look or the layers change. |
| `npm run hero` | Makes each post's opening picture by cutting a flat photo out of its 360° panorama at the angle the post asks for (`ecosite/tools/hero.mjs`). `-- <slug>` for one post. It also runs by itself in dev when a post's file changes. |
