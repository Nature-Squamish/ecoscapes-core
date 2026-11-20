# Setting up a new portal

From nothing to a portal running on its own Cloudflare, step by step. Written
19 Nov 2026, for the core as it is now: a portal is a folder in the core,
`portals/<id>/`. When portals move to their own repos (PORTAL-PLAN phase 8), only
step 3 and step 12 change.

Each portal gets **its own GitHub organisation and its own Cloudflare account**,
owned by the client, with you invited. That way it has its own 10 GB of free R2,
its own bills, and nothing to untangle when it's handed over.

Throughout, `<id>` is the portal's short name (`biosphere`), and every command
runs from the core repo's top folder. Put `PORTAL_DIR=portals/<id>` in front of
any command to run it against the new portal. Or set it once for the terminal:

```sh
export PORTAL_DIR=portals/<id>
```

## The steps at a glance

| # | Step | You end up with |
| --- | --- | --- |
| 1 | Tools on your Mac (once) | Node, Python, GDAL, pmtiles |
| 2 | Accounts | The client's GitHub organisation and Cloudflare account, with you in both |
| 3 | The folder | `portals/<id>/`, copied from the example |
| 4 | The area | `boundaries.geojson`, plus `bounds` and `limit` in `portal.md` |
| 5 | The settings and look | `portal.md`: words, brand, logo, organisation, app names, modules |
| 6 | The tile host | An R2 bucket and an API token (a domain for it is optional) |
| 7 | The base map | Basemap and terrain cut to the area, uploaded |
| 8 | The layers | `layers.json` and `themes.json`, built, checked and uploaded |
| 9 | The map's extras | Places, outlines, connections (all optional) |
| 10 | The content | Tours, sites, Home, reports (each optional) |
| 11 | Check it | Every check passes, and it looks right in dev and in a build |
| 12 | Deploy | A Cloudflare Pages project from the portal repo, with the bucket bound as `TILES` |

---

## 1. Tools on your Mac (once)

```sh
brew install node@22 gdal pmtiles       # Node 22+, GDAL 3.8+, the pmtiles CLI
pip3 install -r requirements.txt         # numpy, pillow, rich, openpyxl, pyyaml
npm install
```

Wrangler, Cloudflare's command-line tool, runs through `npx`, so there's nothing
else to install.

## 2. Accounts

1. **GitHub:** the client makes a free organisation (github.com, then
   *New organization*) and invites you as an owner. Don't make GitHub accounts
   for them: GitHub allows one free personal account per person.
2. **Cloudflare:** the client makes an account and invites you
   (*Manage Account*, then *Members*, as Administrator).
3. **Their domain (optional):** a portal runs on `<project>.pages.dev` with
   no domain at all, map files included. For the site's own address, or a
   tile domain (step 6), the domain's DNS has to be on that Cloudflare
   account: in Cloudflare, *Add a domain*, then change the nameservers at
   their registrar.

## 3. The folder

```sh
cp -R portals/example portals/<id>
cd portals/<id>
rm -r ecosite media ecotour/the-valley.md   # the Nature Squamish post, its media, and the demo tour
echo '[]' > layers.json                      # the demo's layers out; yours go in at step 8
echo '{}' > layers.built.json
rm tiles-manifest.json                       # the demo's tile list; yours is written at step 7
cd ../..
```

The folder must have three files: `portal.md`, `boundaries.geojson` and
`layers.json` (`[]` will do to start). Every other file is optional. Without
one, the build uses a default, and the module that needs it is switched off.
`shared/portal-files.json` lists every file a portal can have.

```sh
npm run portal -- check                  # what it has, what it lacks, so which parts it gets
```

## 4. The area

**`boundaries.geojson`:** the study area, in WGS 84 (EPSG:4326). The first
feature has to be a Polygon or MultiPolygon. Its edge is drawn on the maps, and
every area count is made inside it.

From QGIS, use *Export*, then *Save Features As*: format GeoJSON, CRS
EPSG:4326. Or on the command line:

```sh
ogr2ogr -f GeoJSON -t_srs EPSG:4326 portals/<id>/boundaries.geojson their-area.shp
ogrinfo -so -al portals/<id>/boundaries.geojson | grep Extent    # its box: (west, south) - (east, north)
```

Then in `portal.md`:

```yaml
bounds: [[west, south], [east, north]]   # what the map opens on: the area's box, from Extent
limit:  [[west, south], [east, north]]   # how far it can pan: a little wider than bounds
```

## 5. The settings and look: `portal.md`

The YAML between the `---` lines at the top. The example's own file explains
each setting in comments. The ones to change:

| Setting | What to put |
| --- | --- |
| `title` | The portal's name, in the browser tab and on the map |
| `bounds`, `limit` | From step 4 |
| `basemap` | `/tiles/basemap-<id>.pmtiles` (step 7) |
| `intro` | One or two sentences on the map's landing |
| `bear` | The animal card on the map's landing: `title`, `image` (a path under `public/`), `body` |
| `tiles` | `host`, `bucket`, `folder` (step 6) |
| `data` | `source:`, the name of the folder the GeoTIFFs are in (step 8) |
| `modules` | Switch a module off even when its files are there: `{ ecoplan: false }` |
| `brand: colours` | The twelve page colours. Keep `ink` readable on `bg`, and `on-button` on `button` |
| `brand: font` | A Google Fonts family name, such as `Source Sans 3` |
| `brand: logo` | Their logo as an SVG in the folder, such as `brand/logo.svg`. Light on a dark page |
| `org` | `name`, `url`, `contact` (an email address). Shown in the footer |
| `licence` | One line for the footer: who holds the words and pictures |
| `app` | `name`, `short`, `line`: what the site is called when installed on a phone |

The map's emblem is `brand/ecoscapes-logo.svg`. Replace the example's
placeholder, or delete the file to use EcoScapes's own.

See it as you go. The page reloads as you save:

```sh
PORTAL_DIR=portals/<id> npm run dev      # then open http://localhost:4321
```

## 6. The tile host (R2, on their Cloudflare)

The map files are too big for git. They go in an R2 bucket, served at an
address of the portal's own.

**An API token, so uploads go to the right account.** On their Cloudflare,
open *My Profile*, then *API Tokens*, then *Create Token*, then *Custom token*.
Give it two permissions, both on their account: *Account / Workers R2 Storage
/ Edit* and *Account / Cloudflare Pages / Edit*. Note the token, and the
account ID (shown on the account's home page, right-hand side). Keep them on
your Mac, never in the repo:

```sh
mkdir -p ~/.config/ecoscapes
cat > ~/.config/ecoscapes/<id>.env <<'EOF'
export CLOUDFLARE_API_TOKEN=...
export CLOUDFLARE_ACCOUNT_ID=...
EOF
chmod 600 ~/.config/ecoscapes/<id>.env
```

Before any wrangler or upload command for this portal, in that terminal:

```sh
source ~/.config/ecoscapes/<id>.env      # wrangler then works on their account, not yours
npx wrangler whoami                       # says which account it's on: check it
```

**The bucket:**

```sh
npx wrangler r2 bucket create <id>-tiles
```

**Then in `portal.md`:**

```yaml
tiles:
  bucket: <id>-tiles       # where upload writes the map files, and the site reads them
  folder: v2/              # the folder the layers sit in, in the bucket
  # host: https://tiles.theirdomain.org   # optional: see "A domain for the tiles" below
```

That's the only place it's said. The site, the checks and the uploader all
read it.

**How the site reads them.** With no `host:`, the site serves its map files
itself, at `/map-files/` on its own address (`<project>.pages.dev` or its
domain). The build adds a small worker that reads them from the bucket
(`shared/tools/tiles-worker.mjs`); every other page and file is served as
before. So a portal needs **no domain** to start. It needs one thing in the
Pages project (step 12): the bucket bound as `TILES`.

> The worker runs once for each piece of map a visitor's browser asks for.
> Cloudflare's free plan allows 100,000 a day per account. Measured on
> 20 Nov 2026: about 20 requests to open the map, 150 to 300 for a visit
> that turns layers on and moves around, about 140 for a 25-card tour, none
> for a post page. So a few hundred real map visits a day. Past the limit,
> the map files fail until midnight UTC (nothing is charged). If a portal
> gets near it (Pages project, Metrics), move to Workers Paid ($5 a month,
> 10 million a month) or give the tiles a domain.

### A domain for the tiles (optional, for busy portals)

A custom domain on the bucket serves the map files straight from R2, cached at
Cloudflare's edge, with no worker and no daily limit. The domain's DNS has to be
on the same Cloudflare account.

1. In the dashboard: *R2*, the bucket, *Settings*, *Custom Domains*,
   *Connect Domain*: `tiles.theirdomain.org`. The certificate takes a few
   minutes.
2. Its CORS rules, so the site may read it from another address:
   ```sh
   npx wrangler r2 bucket cors set <id>-tiles --file shared/tools/r2-cors.json
   ```
   (`r2-cors.json` lets any site read it. To keep it to the portal's own, list
   its addresses under `origins` instead of `*`.)
3. In `portal.md`, add `host: https://tiles.theirdomain.org` under `tiles:`.
   Commit: the next build reads from it, and leaves the worker out.

Nothing is uploaded again: the same bucket, read another way. To go back,
take the `host:` line out.

## 7. The base map (basemap and terrain)

Both are cut from world files to the area, plus a margin of 0.3° longitude and
0.2° latitude on every side, which the map fades to dark over. Work the box out
from `limit` (west − 0.3, south − 0.2, east + 0.3, north + 0.2):

```sh
python3 shared/tools/extract-basemap.py --bbox W,S,E,N --out-file basemap-<id>.pmtiles
python3 shared/tools/extract-terrain.py --bbox W,S,E,N
```

> Both files land in `public/tiles/`. The core keeps one `public/tiles/` folder
> for every portal, and the terrain file's name is fixed, so cutting terrain for
> one portal replaces the one in there for another. That only matters in dev,
> where the map reads `public/tiles/`. A build reads from the tile host. Cut it
> again when you switch back.

Upload both:

```sh
source ~/.config/ecoscapes/<id>.env
PORTAL_DIR=portals/<id> npm run layer -- upload --file basemap-<id>.pmtiles --file terrain.pmtiles
```

The upload writes `portals/<id>/tiles-manifest.json`. Commit it: the site's file
addresses are made from it.

## 8. The layers

### Where the GeoTIFFs are

Give the data folder a name in `portal.md`, and say where that folder is on
your Mac in `~/.config/ecoscapes/sources.json`, so a Drive path never goes in
the repo:

```yaml
data:
  source: Biosphere-Data
```

```json
{
  "EcoScapes-Zenodo": "~/Library/CloudStorage/…/EcoScapes-Zenodo",
  "Biosphere-Data": "~/Library/CloudStorage/…/Biosphere-Data"
}
```

A GeoTIFF is found by its file name anywhere in that folder, so you can rename
the folders inside it freely.

### The menu: `themes.json`

The headings the map lists layers under. Each heading has its own sub-headings:

```json
[
  { "id": "1-habitat", "name": "Habitat", "description": "One or two sentences.",
    "subthemes": [ { "id": "1-1-wildlife", "name": "Wildlife" } ] }
]
```

### A layer for each GeoTIFF

Make the entries (`--dry-run` shows what it would write, and adds nothing):

```sh
export PORTAL_DIR=portals/<id>
npm run layer -- changes                     # every GeoTIFF in the folder, and which aren't layers yet
npm run layer -- new --all --dry-run         # the entry each would get: name, kind, colours
npm run layer -- new --all                   # add them to layers.json (asks first)
npm run layer -- new path/to/one.tif --id my-layer --name "My layer" --kind continuous
```

`new` takes the name, classes and colours from a QGIS style (`.qml`) and a
lookup table beside the GeoTIFF, where there is one. Then open
`portals/<id>/layers.json` and finish each entry by hand:

```json
{
  "id": "my-layer",
  "name": "My layer",
  "kind": "continuous",
  "credit": "Who made the data",
  "build": { "source": "my-layer.tif" },
  "map": {
    "theme": "1-habitat", "subtheme": "1-1-wildlife",
    "about": "One sentence: what it shows."
  }
}
```

- `kind` is `continuous`, `classes` or `categories`.
- `build.source` is the GeoTIFF's file name only, with no folder.
- `theme` and `subtheme` are ids from `themes.json`.

If the portal has an ontology and documentation (step 9),
`npm run layer -- fill` writes the names, abouts and credits from those instead.

### Build, look, upload

Do these one layer at a time to watch every step, or all together:

```sh
npm run layer -- inspect my-layer    # the GeoTIFF's facts, and the table of real value → stored byte, before anything is built
npm run layer -- build my-layer      # warp to the map's grid, cut to the area, tile, pack → public/tiles/values/
npm run layer -- verify my-layer     # the map files against the GeoTIFF
npm run layer -- preview my-layer    # a picture, in its colours
source ~/.config/ecoscapes/<id>.env
npm run layer -- upload my-layer     # to R2 (shows what will go and where, and asks first)

npm run layer -- make my-layer       # all of the above in turn, asking as it goes
npm run build:layers                 # every layer not built yet
npm run upload                       # every layer not uploaded yet
```

`build` writes what it worked out (the value range, histogram and file hashes)
to `layers.built.json`. Never edit that file by hand. Commit `layers.json`,
`layers.built.json` and `tiles-manifest.json` together.

> Layers in `public/tiles/values/` are kept under their id, for every portal.
> If two portals have a layer with the same id cut to different areas, give
> one of them another id.

### Or borrow layers from another portal

```json
[ { "from": "nature-squamish", "pick": ["land-cover", "protected-areas"] } ]
```

Borrowed layers are read from the lending portal's tile host, as they are
there. For now, that only works when both portals name the same `tiles:` host
and folder (the build says so if they don't). On a portal with its own
Cloudflare, build the layer yourself from the same GeoTIFF instead.

## 9. The map's extras (optional)

| File | What it adds | How to make it |
| --- | --- | --- |
| `places.json` | Towns and landmarks for the search | `{"towns": [["Name", lon, lat]], "landmarks": []}` |
| `outlines.json` | Areas drawn as their edges (parks, watersheds) | Copy an entry from Nature Squamish's, then `python3 shared/tools/build-outlines.py`, then `npm run upload` |
| `ontology/` + `connections.json` | Layer roles (Life, Pressure, Protection) and the web of connections | The workbook into `ontology/`, then `python3 portal/tools/extract-ontology.py` |
| `layer-descriptions.md` | The longer text behind each layer's (i), and EcoPLAN | Copy Nature Squamish's layout |

Without an ontology, layers are listed without roles. To give a layer a role
yourself, add `"role": "life"` (or `"pressures"`, or `"protection"`) to its
entry in `layers.json`.

## 10. The content (each part optional)

A module is on when its files are there:

| Module | Files | Address |
| --- | --- | --- |
| EcoTours | `ecotour/<slug>.md`, one tour each | `/ecotour/` |
| EcoSites | `ecosite/<slug>.md`, plus `ecosite/stories/<story>.md` | `/ecosite/` |
| EcoProfiles | `reports/biodiversity-profile.md` + `targets.json` | `/ecoprofile` |
| EcoPLAN | `layer-descriptions.md` | `/ecoplan` |
| Home | `home.md`. Without it, `/` is the Map | `/` |

To start a tour, copy the example's `ecotour/the-valley.md` (each `##` is a card:
`map:` a layer id, `at:` lon, lat, zoom). Or write it in the Story Director at
`/director/` in dev. `docs/CONTENT.md` has the full story format.

## 11. Check it

```sh
export PORTAL_DIR=portals/<id>
npm run portal -- check       # the folder against the list: what it has, so what it gets
npm run check:data            # every check before a deploy: layers, files on R2, menu, stories, modules
npm run dev                   # look at every page
npm run build && npx astro preview   # the real build, reading the map files from R2
```

`check:data` has to pass with no errors, or the deploy stops. Fix anything it
lists. Its warnings (a TODO left in a layer's words, say) don't block a deploy,
but clear them before going live.

Stop the preview when you're done: `npx astro preview stop`.

## 12. Deploy (Cloudflare Pages)

The portal's repo has no code: its `build.sh` fetches the core that
`core.json` names and builds it with the portal. Cloudflare runs that.

**A token to read the core** (only while the core is private). On GitHub, from
your own account: *Settings*, *Developer settings*, *Personal access tokens*,
*Fine-grained tokens*, *Generate new token*. Resource owner: the organisation
the core is in; *Only select repositories*: the core; *Repository permissions*,
*Contents*: Read-only. Nothing else.

**The Pages project.** In their Cloudflare: *Workers & Pages*, *Create*. The
page offers Workers first: below them, *Looking to deploy Pages? Get started*,
then *Import an existing Git repository*. Connect GitHub, give Cloudflare's
app the portal repo only (not the core), then:

| Setting | Value |
| --- | --- |
| Production branch | `main` (other branches get preview addresses) |
| Framework preset | None |
| Build command | `bash build.sh` |
| Build output directory | `.core/dist` |
| Root directory | empty |

Environment variables:

| Name | Value |
| --- | --- |
| `NODE_VERSION` | `22` |
| `CORE_TOKEN` | the token (*Encrypt*) |
| `PUBLIC_SITE_URL` | `https://<project>.pages.dev`, later its own domain |

**The bucket, bound as `TILES`.** After the first deploy: the project's
*Settings*, *Bindings*, *Add*, *R2 bucket*. Variable name `TILES`, the bucket
from step 6. Then *Deployments*, *Retry deployment* on the latest, so it runs
with the binding. (Not needed with a `host:` for the tiles, but harmless.)

The build log says which core it used (`Core: … at main`, `Core commit: …`)
and, with no `host:`, `map files served by the site at /map-files/`.

**Its own address**, when it's ready: *Custom domains*, *Set up a custom
domain*. The build writes `_redirects` itself.

## Afterwards: keeping it up to date

| When | Run |
| --- | --- |
| New or changed GeoTIFFs | `npm run layer -- changes`, then what it says for each (`new`, `build`, `upload`) |
| Words or colours changed in `layers.json` | Nothing to build: commit and deploy |
| A new tour or site | Add the `.md`, check it in dev, commit |
| Before every deploy | `npm run check:data` (the deploy runs it too) |

Always `source ~/.config/ecoscapes/<id>.env` before an upload, and check
`npx wrangler whoami`, so files go to the right portal's bucket.

## Known gaps

- **Borrowing across accounts:** a borrowed layer has to be on the same tile
  host. Across accounts, build your own copy (step 8).
- **The boundary mask for borrowed layers:** the dark outside the area, and
  the area counts, follow the lending portal's area, not this one's.
- **Shared `public/tiles/`:** dev's local map files are shared by every portal
  (steps 7 and 8).
- **No `layer update` yet:** one command for "what's changed, and do it all" is
  next, then the configurator app.
- **Uploading to a new account isn't tested yet:** the Biosphere will be the
  first time.
