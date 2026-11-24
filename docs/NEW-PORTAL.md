# Setting up a new portal, start to finish

From nothing to an organisation's portal live on its own address, in order.
Every step says what you end up with, so you can stop and pick up again.
[ARCHITECTURE.md](ARCHITECTURE.md) explains how the pieces fit; this is what to
do. Day-to-day running afterwards is [RUNNING-A-PORTAL.md](RUNNING-A-PORTAL.md).

Rewritten 20 November 2026 for the two-repo setup (a core repo, and a repo a
portal), as first used for Nature Squamish's portal and the demo.

## Before you start

**Names.** `<id>` is the portal's short name, lower case with hyphens:
`biosphere`. Its repo is `ecoscapes-portal-<id>`. Its Cloudflare Pages
project is named the same, so its first address is
`https://ecoscapes-portal-<id>.pages.dev`.

**Who owns what.** The organisation owns a GitHub organisation and a
Cloudflare account; you're invited to both. Their portal repo, site and map
files live there, so it's theirs from day one and there's nothing to move if
they take it over. (Nature Squamish's own portal is the same, in the
Nature-Squamish organisation and Nature Squamish's Cloudflare.)

**What you'll need from them:** their area (a shapefile or GeoJSON), their
logo (SVG), colours and a font, the words for the map's landing, their data
(GeoTIFFs, or a choice of open layers), and any stories, sites or photos.
None of it is needed to start: the demo's stand-ins work until theirs arrive.

**How long.** Accounts to a live site with no layers of its own: about an
hour. Each layer after that: minutes to build, plus the time to get its
colours and words right.

**Where you type things.** Every command runs in Terminal on your Mac.
Commands that start `npm run` run **in the core's folder**, with
`PORTAL_DIR` naming the portal's folder.

## The steps at a glance

| # | Step | You end up with |
| --- | --- | --- |
| 1 | Tools on your Mac (once) | Node, Python, GDAL, pmtiles, the core cloned |
| 2 | Accounts | Their GitHub organisation and Cloudflare account, with you in both |
| 3 | The portal repo | `ecoscapes-portal-<id>` made from the demo template, cloned beside the core |
| 4 | The area | `boundaries.geojson`, plus `bounds` and `limit` in `portal.md` |
| 5 | The settings and look | `portal.md`: words, brand, logo, organisation, app names, modules |
| 6 | Cloudflare token and bucket | An API token on your Mac, an R2 bucket, `tiles:` in `portal.md` |
| 7 | The base map | Basemap and terrain cut to the area, uploaded |
| 8 | The layers | `layers.json` and `themes.json`, built, checked and uploaded |
| 9 | The map's extras | Places, outlines, connections (all optional) |
| 10 | The content | Tours, sites, Home, reports, media (each optional) |
| 11 | Check it on your Mac | Every check passes; it looks right in dev and in a real build |
| 12 | Deploy | A Cloudflare Pages project, the bucket bound as `TILES`, the site on `pages.dev` |
| 13 | Join the releases | Its deploy hook in the core, so every core release rebuilds it |
| 14 | Its own address | Their domain on the site; optionally a tile domain |
| 15 | Go live | The checklist, done |

---

## 1. Tools on your Mac (once)

```sh
brew install node@22 gdal pmtiles git gh     # Node 22+, GDAL 3.8+, the pmtiles CLI, GitHub's CLI
gh auth login                                 # GitHub, as yourself
```

Keep every EcoScapes repo side by side in one folder:

```sh
mkdir -p ~/Programming/EcoScapes && cd ~/Programming/EcoScapes
gh repo clone Nature-Squamish/ecoscapes-core
cd ecoscapes-core
npm install
pip3 install -r requirements.txt             # numpy, pillow, rich, openpyxl, pyyaml
```

Wrangler, Cloudflare's command-line tool, runs through `npx`: nothing else to
install. Check it all works with the demo:

```sh
gh repo clone Nature-Squamish/ecoscapes-portal-demo ../ecoscapes-portal-demo
PORTAL_DIR=../ecoscapes-portal-demo npm run dev     # http://localhost:4321, the demo with its map
```

Stop it with Ctrl-C. (A dev server left running in the background takes over
`npm run dev`'s address: `npx astro dev stop` stops it.)

## 2. Accounts

1. **GitHub.** The organisation makes a free GitHub organisation (github.com,
   *+*, *New organization*, *Free*), with its general email (`info@...`) as
   the contact, and invites you as an **Owner**. At least one of their own
   people should be an owner too. Don't make a GitHub account for them, or a
   shared one.
2. **Cloudflare.** They make a Cloudflare account, ideally registered to their
   general email, and invite you: *Manage Account*, *Members*, *Invite*, role
   *Administrator*.
3. **Their domain (optional).** A portal runs on `<project>.pages.dev` with no
   domain at all, map files included. Their own address comes at step 14.
4. **A token to read the core** (once, for you, while the core is private).
   GitHub, your picture, *Settings* (your own, not the organisation's),
   *Developer settings*, *Personal access tokens*, *Fine-grained tokens*,
   *Generate new token*:
   - Name `cloudflare-ecoscapes-core`; expiry up to a year (diary the date)
   - **Resource owner: Nature-Squamish**; *Only select repositories*:
     `ecoscapes-core`
   - *Repository permissions*, *Contents*: **Read-only**. Nothing else.

   Copy it when it's shown (it's shown once) and keep it in your password
   manager: every portal's Pages project uses it (step 12). If Nature-Squamish
   isn't offered as the owner, an owner allows fine-grained tokens in the
   organisation's *Settings*, *Third-party Access*, *Personal access tokens*.

## 3. The portal repo

1. On GitHub, open **Nature-Squamish/ecoscapes-portal-demo**, then **Use this
   template**, **Create a new repository**:
   - Owner: **their organisation**
   - Name: `ecoscapes-portal-<id>`
   - **Private**
2. Clone it beside the core, and sign your commits without your private email:

   ```sh
   cd ~/Programming/EcoScapes
   gh repo clone <their-org>/ecoscapes-portal-<id>
   cd ecoscapes-portal-<id>
   git config user.email "<your-github-id>+<your-login>@users.noreply.github.com"
   ```

   (Your noreply address is in GitHub, *Settings*, *Emails*.)
3. Take out the demo's content, keeping its settings to edit:

   ```sh
   git rm -rq ecosite media ecotour/the-valley.md   # the borrowed post, its media, the demo tour
   echo '[]' > layers.json                          # the demo's layers; yours come at step 8
   echo '{}' > layers.built.json
   echo '{}' > tiles-manifest.json                  # the demo's file list; yours is written at step 7
   git commit -qam "Start from the demo: its content out"
   ```
4. Make a `dev` branch to work on (`main` is what goes live):

   ```sh
   git checkout -b dev && git push -u origin main dev
   ```

From here on, in the **core's** folder, name the portal once per Terminal
window:

```sh
cd ~/Programming/EcoScapes/ecoscapes-core
export PORTAL_DIR=../ecoscapes-portal-<id>
npm run portal -- check          # what it has, what it lacks, so which parts it gets
```

The folder must have three files: `portal.md`, `boundaries.geojson` and
`layers.json` (`[]` will do). Every other file is optional: without it the
build uses a default and the module that needs it is off.

## 4. The area

**`boundaries.geojson`:** the study area, in WGS 84 (EPSG:4326). The first
feature must be a Polygon or MultiPolygon. Its edge is drawn on the maps, and
every area count is made inside it.

From QGIS: *Export*, *Save Features As*, format GeoJSON, CRS EPSG:4326. Or:

```sh
ogr2ogr -f GeoJSON -t_srs EPSG:4326 $PORTAL_DIR/boundaries.geojson their-area.shp
ogrinfo -so -al $PORTAL_DIR/boundaries.geojson | grep Extent    # (west, south) - (east, north)
```

Then in `portal.md`:

```yaml
bounds: [[west, south], [east, north]]   # what the map opens on: the area's box, from Extent
limit:  [[west, south], [east, north]]   # how far it pans: a little wider than bounds
```

## 5. The settings and look: `portal.md`

The YAML between the `---` lines at the top; the demo's file explains each
setting in comments. It's checked when the site builds, so a typo stops the
build with the setting's name rather than breaking a page.

| Setting | What to put |
| --- | --- |
| `title` | The area's name, on the map |
| `bounds`, `limit` | From step 4 |
| `basemap` | `/tiles/basemap-<id>.pmtiles` (step 7) |
| `declination` | Degrees east of true north a compass reads there (for the phone's facing cone) |
| `intro` | One or two sentences on the map's landing |
| `bear` | The animal card on the landing: `title`, `body`, `image` (a path such as `/media/animals/bear.jpg`) |
| `tiles` | `bucket`, `folder`, and optionally `host` (step 6) |
| `site` | The portal's address: `https://ecoscapes-portal-<id>.pages.dev` until step 14 |
| `data` | `source:`, the name of the folder its GeoTIFFs are in (step 8) |
| `protected` | The id of its layer of protected areas, which reports measure against (default `protected-areas`) |
| `modules` | Switch a module off even when its files are there: `{ ecoplan: false }` |
| `brand: colours` | The twelve page colours. Keep `ink` readable on `bg`, `on-button` on `button`, `on-accent` on `accent` |
| `brand: font` | A Google Fonts family name, such as `Source Sans 3` |
| `brand: logo` | Their logo as an SVG in the folder, such as `brand/logo.svg`, light on a dark page |
| `org` | `name`, `url`, `contact` (an email address or a web page), in the footer |
| `licence` | One line for the footer: who holds the words and pictures |
| `app` | `name`, `short`, `line`: what the site is called when installed on a phone |

The map's emblem is `brand/ecoscapes-logo.svg`: replace the demo's
placeholder, or delete it to use EcoScapes's own.

See it as you go; the page reloads as you save:

```sh
npm run dev           # http://localhost:4321 (with PORTAL_DIR set, as in step 3)
```

The map stays empty until step 7: there's no basemap yet.

## 6. The Cloudflare token and the bucket

**An API token on their account**, so uploads go to the right place. In their
Cloudflare: *Manage Account*, *Account API Tokens*, *Create Token*, *Create
Custom Token* (an account token keeps working whoever's login changes; if
that page isn't there, use your picture, *My Profile*, *API Tokens*):

- Name `ecoscapes-uploads`
- Permissions: *Account*, *Workers R2 Storage*, *Edit*; and *Account*,
  *Cloudflare Pages*, *Edit*
- Account Resources: *Include*, their account

Copy the token, and the **Account ID** (on the account's home page, on the
right). Put them in a file on your Mac, never in a repo. This makes the file
and opens it to paste them in:

```sh
mkdir -p ~/.config/ecoscapes
printf 'export CLOUDFLARE_API_TOKEN=PASTE_TOKEN\nexport CLOUDFLARE_ACCOUNT_ID=PASTE_ACCOUNT_ID\n' > ~/.config/ecoscapes/<id>.env
chmod 600 ~/.config/ecoscapes/<id>.env
open -e ~/.config/ecoscapes/<id>.env
```

Before any upload or Cloudflare command for this portal, in that Terminal:

```sh
source ~/.config/ecoscapes/<id>.env
npx wrangler r2 bucket list         # their buckets: proves you're on their account
```

**The bucket:**

```sh
npx wrangler r2 bucket create <id>-tiles
```

**Then in `portal.md`:**

```yaml
tiles:
  bucket: <id>-tiles       # where upload writes the map files; the site reads them from here
  folder: v2/              # the folder in the bucket the layers sit in
site: https://ecoscapes-portal-<id>.pages.dev
```

With no `host:`, the built site serves its map files itself at `/map-files/`,
through a small worker that reads the bucket. It needs no domain. The free
plan allows 100,000 map requests a day (a few hundred real map visits; see
[ARCHITECTURE.md](ARCHITECTURE.md#the-map-files)). A tile domain, for a busy
portal, is step 14.

## 7. The base map (basemap and terrain)

Both are cut from world files to the area plus a margin of 0.3° longitude and
0.2° latitude, which the map fades to dark over. Work the box out from
`limit`: west − 0.3, south − 0.2, east + 0.3, north + 0.2.

```sh
python3 shared/tools/extract-basemap.py --bbox W,S,E,N --out-file basemap-<id>.pmtiles
python3 shared/tools/extract-terrain.py --bbox W,S,E,N
```

Both land in the core's `public/tiles/`, where `npm run dev` reads them
first. Upload both:

```sh
source ~/.config/ecoscapes/<id>.env
npm run layer -- upload --file basemap-<id>.pmtiles --file terrain.pmtiles
```

The upload writes `$PORTAL_DIR/tiles-manifest.json`: commit it in the portal
repo. The site's file addresses are made from it.

> `public/tiles/` is shared by every portal on your Mac, and the terrain
> file's name is fixed: cutting terrain for one portal replaces another's in
> dev. Delete `public/tiles/terrain.pmtiles` when you switch back, and dev
> reads the other portal's from its bucket again. A build always reads the
> bucket.

## 8. The layers

### Where the GeoTIFFs are

Name the data folder in `portal.md`, and say where it is on your Mac in
`~/.config/ecoscapes/sources.json`, so a machine path never goes in a repo:

```yaml
data:
  source: Biosphere-Data
```

```json
{
  "EcoScapes-Zenodo": "/path/to/EcoScapes-Zenodo",
  "Biosphere-Data": "/path/to/Biosphere-Data"
}
```

A GeoTIFF is found by its file name anywhere in that folder, so the folders
inside it can be renamed freely. `$ECOSCAPES_DATA` overrides it for one run.
(The layers app, below, can set this for you.)

### The menu: `themes.json`

The headings the map lists layers under, each with sub-headings:

```json
[
  { "id": "1-habitat", "name": "Habitat", "description": "One or two sentences.",
    "subthemes": [ { "id": "1-1-wildlife", "name": "Wildlife" } ] }
]
```

### A layer for each GeoTIFF

```sh
npm run layer -- changes                     # every GeoTIFF in the folder, and which aren't layers yet
npm run layer -- new --all --dry-run         # the entry each would get: name, kind, colours
npm run layer -- new --all                   # add them to layers.json (asks first)
npm run layer -- new path/to/one.tif --id my-layer --name "My layer" --kind continuous
```

`new` takes the name, classes and colours from a QGIS style (`.qml`) and a
lookup table beside the GeoTIFF where there is one. Then finish each entry in
`layers.json` by hand:

```json
{
  "id": "my-layer",
  "name": "My layer",
  "kind": "continuous",
  "credit": "Who made the data",
  "build": { "source": "my-layer.tif" },
  "map": { "theme": "1-habitat", "subtheme": "1-1-wildlife", "about": "One sentence: what it shows." }
}
```

- `kind` is `continuous`, `classes` or `categories`.
- `build.source` is the GeoTIFF's file name only.
- `theme` and `subtheme` are ids from `themes.json`.

With an ontology and documentation (step 9), `npm run layer -- fill` writes
names, abouts and credits from those instead.

### Build, look, upload

One layer at a time, watching every step:

```sh
npm run layer -- inspect my-layer    # the GeoTIFF's facts, and real value → stored byte, before anything is built
npm run layer -- build my-layer      # warp to the map's grid, cut to the area, tile, pack → public/tiles/values/
npm run layer -- verify my-layer     # the map files against the GeoTIFF
npm run layer -- preview my-layer    # a picture, in its colours
source ~/.config/ecoscapes/<id>.env
npm run layer -- upload my-layer     # to the bucket (shows what will go and where, and asks first)
```

Or all together: `npm run layer -- make my-layer` (each step in turn, asking
as it goes), `npm run build:layers` (every layer not built), `npm run upload`
(every layer not uploaded).

**Or in the browser: the layers app.** From the portal's own folder:

```sh
cd ../ecoscapes-portal-<id>
bash layers.sh          # opens http://localhost:4410 on this portal
```

Pick a layer and take it through each step, with every line the tool says
shown as it says it; it also picks the GeoTIFF folder (the line at the top)
and shows what's changed. `layers.sh` uses the core beside the portal
(`../ecoscapes-core`) or, if there isn't one, fetches its own into `.core/`,
and says what's missing from your Mac (GDAL, pmtiles, the Python packages)
before it starts. From the core's folder, `npm run layers` opens the same
app, with every portal it can see in its list. Uploads use the token in
`~/.config/ecoscapes/<id>.env`. Every run that changes a layer is written down
in the portal's `layer-runs/`.

`build` writes what it worked out (value range, histogram, file hashes) to
`layers.built.json`: never edit that by hand. Commit `layers.json`,
`layers.built.json` and `tiles-manifest.json` together, in the portal repo.

> Built layers sit in the core's `public/tiles/values/` under their id, for
> every portal on your Mac. If two portals have a layer with the same id cut
> to different areas, give one of them another id.

### Or borrow layers from another portal

```json
[ { "from": "ecoscapes-portal-nature-squamish", "pick": ["land-cover", "protected-areas"] } ]
```

`from` is the lending portal's folder name, beside this one. Borrowed layers
are read from the lender's bucket as they are there, so both portals must
name the same `tiles:` bucket and folder (the build says if they don't). On
a portal with its own Cloudflare, build the layer yourself from the same
GeoTIFF instead.

## 9. The map's extras (optional)

| File | What it adds | How to make it |
| --- | --- | --- |
| `places.json` | Towns and landmarks for the search | `{"towns": [["Name", lon, lat]], "landmarks": []}` |
| `outlines.json` | Areas drawn as their edges (parks, watersheds) | Copy an entry from Nature Squamish's, then `python3 shared/tools/build-outlines.py`, then `npm run upload` |
| `ontology/` + `connections.json` | Layer roles (Life, Pressure, Protection) and the web of connections | The workbook into `ontology/`, then `python3 portal/tools/extract-ontology.py` |
| `layer-descriptions.md` | The longer text behind each layer's (i), and EcoPLAN | Copy Nature Squamish's layout |

Without an ontology, layers are listed without roles. To give one a role,
add `"role": "life"` (or `"pressures"`, or `"protection"`) to its entry.

## 10. The content (each part optional)

A module is on when its files are there:

| Module | Files | Address |
| --- | --- | --- |
| EcoTours | `ecotour/<slug>.md`, one a tour | `/ecotour/` |
| EcoSites | `ecosite/<slug>.md`, plus `ecosite/stories/<story>.md` | `/ecosite/` |
| EcoProfiles | `reports/biodiversity-profile.md` + `targets.json` | `/ecoprofile` |
| EcoPLAN | `layer-descriptions.md` (and its examples, `sandbox-presets.json`) | `/ecoplan` |
| Home | `home.md`; without it, `/` is the Map | `/` |

**Tours.** Copy the demo's `ecotour/the-valley.md` to start: each `##` is a
card, with `map:` (a layer id) and `at:` (lon, lat, zoom). Or write it in the
Story Director at http://localhost:4321/director/ in dev, beside the story as
readers see it. [CONTENT.md](CONTENT.md) has the whole story format.

**Media.** Photos, panoramas and videos go in `$PORTAL_DIR/media/`, served at
`/media/`: a post's in `media/<post>/`, a story's in `media/stories/<story>/`.
Each file must be under 25 MB (a Cloudflare Pages limit). For a post's
panorama: `ecosite/tools/prepare-pano.sh <source.jpg> <post>` (with
`PORTAL_DIR` set). To film a story's cards for phones: `npm run dev` in one
Terminal, `npm run render:story -- <story>` in another.

## 11. Check it on your Mac

```sh
npm run portal -- check       # the folder against the list: what it has, so what it gets
npm run check:data            # every check a deploy runs: layers, files in the bucket, menu, stories, modules
npm run dev                   # look at every page
```

Then the real build, exactly as Cloudflare will run it, from the portal's
folder with your core:

```sh
cd ../ecoscapes-portal-<id>
CORE_DIR=../ecoscapes-core bash build.sh
```

`check:data` must pass with no errors, or the deploy stops. Its warnings (a
TODO left in a layer's words, say) don't block a deploy, but clear them
before going live. Commit and push the portal repo (`dev`, then merge into
`main`).

## 12. Deploy (Cloudflare Pages)

**The Pages project.** In their Cloudflare: *Workers & Pages* (under
*Compute* in newer menus), *Create*. The page offers Workers first: below
them, **Looking to deploy Pages? Get started**, then **Import an existing Git
repository**. *Connect GitHub*: install Cloudflare's app on **their
organisation**, *Only select repositories*, the portal repo (not the core:
it's fetched with the token). Then *Begin setup*:

| Setting | Value |
| --- | --- |
| Project name | `ecoscapes-portal-<id>` (its address: `ecoscapes-portal-<id>.pages.dev`) |
| Production branch | `main` |
| Framework preset | **None** |
| Build command | `bash build.sh` |
| Build output directory | `.core/dist` |
| Root directory | empty |

*Environment variables (advanced)*:

| Name | Value |
| --- | --- |
| `NODE_VERSION` | `22` |
| `CORE_TOKEN` | the token from step 2, with *Encrypt* |

(`PUBLIC_SITE_URL` isn't needed: the build takes the address from
`portal.md`'s `site:`. If set, it wins.)

*Save and Deploy*. The first build takes two or three minutes. Its log
should show:

```
Core: Nature-Squamish/ecoscapes-core at stable (core.json core)
Core commit: …, version …
  ok    ready to deploy
[ecoscapes:tiles-worker] map files served by the site at /map-files/, from the R2 bucket bound as TILES
[build] Complete!
```

**Bind the bucket as `TILES`.** The project now exists: *Settings*,
*Bindings*, *Add*, *R2 bucket*, variable name **`TILES`**, the bucket from
step 6, for *Production* (and *Preview*). Then *Deployments*, the latest,
*Retry deployment*, so it runs with the binding. Or from Terminal, both at
once:

```sh
source ~/.config/ecoscapes/<id>.env
curl -s -X PATCH -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/pages/projects/ecoscapes-portal-<id>" \
  --data '{"deployment_configs":{"production":{"r2_buckets":{"TILES":{"name":"<id>-tiles"}}},"preview":{"r2_buckets":{"TILES":{"name":"<id>-tiles"}}}}}'
```

**Check it:** open `https://ecoscapes-portal-<id>.pages.dev/map/` with a
layer on. If the map is empty, see "The map is empty" in
[RUNNING-A-PORTAL.md](RUNNING-A-PORTAL.md#when-something-goes-wrong).

Every push to the portal's `main` now deploys it; every other branch gets a
preview address (`dev.ecoscapes-portal-<id>.pages.dev`) built with
`core.json`'s `preview` core.

## 13. Join the releases

**Every new portal needs this, once.** Without it, a release of the core
doesn't rebuild the portal: it would only get the new core on its next push.

A deploy hook is a secret address that starts a build of the portal. It's
made in the portal's Pages project, and its address is kept as a secret in
the core's GitHub repo, where the release Action calls it. Both at once, from
Terminal (with the portal's Cloudflare token from step 6, and `gh` signed in
as someone who can change the core repo's settings):

```sh
source ~/.config/ecoscapes/<id>.env
P=ecoscapes-portal-<id>        # the Pages project
API="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/pages/projects/$P/deploy_hooks"
H=$(curl -s -X POST -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  "$API" --data '{"name":"core release","branch":"main"}' | python3 -c "import json,sys; print(json.load(sys.stdin)['result']['hook_id'])")
printf '%s' "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/$H" \
  | gh secret set DEPLOY_HOOK_<ID> -R Nature-Squamish/ecoscapes-core
gh secret list -R Nature-Squamish/ecoscapes-core       # DEPLOY_HOOK_<ID> is there
```

The hook's address is never shown. `<ID>` is the portal's id in upper case
with underscores: `DEPLOY_HOOK_BIOSPHERE`.

Or by hand:

1. In the Pages project: *Settings*, *Builds* (or *Builds & deployments*),
   *Deploy hooks*, *Add deploy hook*: name `core release`, branch `main`.
   Copy the URL it shows.
2. In the core repo (`Nature-Squamish/ecoscapes-core`): *Settings*, *Secrets
   and variables*, *Actions*, *New repository secret*: name
   `DEPLOY_HOOK_<ID>` (upper case, underscores: `DEPLOY_HOOK_BIOSPHERE`),
   the URL as its value. Or from Terminal: `gh secret set DEPLOY_HOOK_<ID>
   -R Nature-Squamish/ecoscapes-core` and paste it.

`core.json` decides what each release means for this portal: on `stable` it
rebuilds with the new release; pinned to a tag it rebuilds with the same
version (harmless). [RELEASES.md](RELEASES.md) has the rest.

## 14. Its own address

**The site.** In the Pages project: *Custom domains*, *Set up a custom
domain*, `ecoscapes.theirdomain.org`. If their DNS is on this Cloudflare
account, Cloudflare adds the record. If it's elsewhere (another registrar, or
another Cloudflare account), add the CNAME it shows (`ecoscapes` →
`ecoscapes-portal-<id>.pages.dev`) where their DNS is. Then set `site:` in
`portal.md` to the new address and push. The map files move with it:
`/map-files/` is on whatever address the site has.

**A tile domain (optional, for a busy portal).** Only when their domain's DNS
is on **the same Cloudflare account** as the bucket (R2 won't take a domain
from another account):

1. *R2*, the bucket, *Settings*, *Custom Domains*, *Connect Domain*:
   `tiles.theirdomain.org`. Wait for *Active*.
2. Its CORS rule, so the site may read it from another address:
   ```sh
   source ~/.config/ecoscapes/<id>.env
   npx wrangler r2 bucket cors set <id>-tiles --file shared/tools/r2-cors.json
   ```
   (`r2-cors.json` lets any site read it. To keep it to theirs, list their
   addresses under `origins` instead of `*`.)
3. In `portal.md`, `host: https://tiles.theirdomain.org` under `tiles:`.
   Push: the next build reads from it and leaves the worker out.

Nothing is uploaded again. To go back, take the `host:` line out.

## 15. Go live: the checklist

- [ ] `npm run check:data` passes with no warnings.
- [ ] Every page looks right on a laptop and a phone: the Map with several
      layers, each tour from first card to last, each site, the report (if
      on), EcoPLAN (if on).
- [ ] The footer's organisation, contact and licence are right.
- [ ] The app's names are right (install it on a phone: *Add to Home Screen*).
- [ ] `site:` is the live address.
- [ ] The deploy hook is in the core (step 13): `gh secret list -R Nature-Squamish/ecoscapes-core` lists `DEPLOY_HOOK_<ID>`.
- [ ] At least two people own their GitHub organisation; you're an
      administrator on their Cloudflare.
- [ ] `CORE_TOKEN`'s expiry is in a diary.
- [ ] Someone will watch the worker's daily requests for the first weeks
      (Pages project, *Metrics*), unless the tiles have a domain.

## Handing it over

If the organisation takes the running of it over: it's already theirs. Give
them [RUNNING-A-PORTAL.md](RUNNING-A-PORTAL.md), make sure their own people
are owners and administrators, make them their own `CORE_TOKEN` and
Cloudflare API token, then remove yourself if they want. Nothing moves.
