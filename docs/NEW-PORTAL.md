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
| 8 | The layers | A data folder of GeoTIFFs and styles, synced to the map (`layers.index.json`) |
| 9 | The map's extras | Places, outlines, connections (all optional) |
| 10 | The content | Tours, sites, the first page, reports, media (each optional) |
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
   git rm -rq story/tantalus-range story/the-valley docs layers.index.json   # its stories and layers
   echo '[]' > layers.json
   echo '[]' > themes.json
   git commit -qam "Start from the demo: its content out"
   ```

   Keep the `README.md` as a starting point, and rewrite it for your portal.
   Keep `CONTRIBUTING.md` too: it's how your people make changes (a branch, a
   pull request into `dev`, a preview). Change its names and addresses to yours.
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

The folder must have two files: `portal.md` and `boundaries.geojson`. Every
other file is optional: without it the build uses a default and the module that
needs it is off.

## 4. The area

**`boundaries.geojson`:** the study area, in WGS 84 (EPSG:4326), and only that. Its
first feature must be a Polygon or MultiPolygon. Its edge is drawn on the maps, and
every area count is made inside it.

**Every other boundary** (the Squamish Estuary, the biosphere region, a
municipality) lives in a `boundaries/` folder beside it, one GeoJSON file each,
in folders so the Map view's Boundaries list isn't one long list:

```
boundaries/
  biosphere-region.geojson       in no folder: under "Boundaries"
  biosphere/
    core-area.geojson
    core-area.qlr                optional: how it's drawn
    buffer-zone.geojson
  municipalities/
    squamish.geojson
```

Each folder is a column in the Boundaries list (the fourth button when you
point at Map view, opening a dialog like the layers', with a search box, where
boundaries are ticked on and off) and a heading in the area pickers for a
report. A file in the top of `boundaries/` goes under "Boundaries". The ones
ticked are listed at the top, to change their order, edge colour, fill colour
and fill opacity; a shared link keeps all four. *Boundary stats*, under
*Interpret*, gives the furthest points, area and elevations of any of them, and the
Summary's *Download PDF* puts the same figures at its top.

**A file is one boundary**, however many polygons it holds (a zone in
thousands of pieces is fine). Its id is its path without `.geojson`
(`biosphere/core-area`; `biosphere-region` for a file in the top), which is what
shared links and a story's `area:` use. Its name is `"name"` beside `"type"` at
the top of the file, else its file name (`core-area.geojson` is "Core area").
`"label_at": [lng, lat]` beside it says where a story's line to it goes.
Lowercase words with hyphens suit folder and file names best.

A `.qlr` of the same name, saved from QGIS (*Layer > Save as Layer Definition
File*), gives the boundary its look: edge colour and width, and its fill if it
has one. Use *Single symbol* (a *Categorized* style gives its first category's
look). Without one, the boundary is outlined in the next of the map's colours.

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
| `terrain` | Optional: the terrain file, where it isn't `/tiles/terrain.pmtiles`. A portal sharing its bucket with another names its own, `/tiles/terrain-<id>.pmtiles`, so its upload doesn't replace the other's (step 7) |
| `declination` | Degrees east of true north a compass reads there (for the phone's facing cone) |
| `intro` | One or two sentences on the map's landing |
| `bear` | The animal card on the landing: `title`, `body`, `image` (a path such as `/media/animals/bear.jpg`) |
| `tiles` | `bucket`, `folder`, and optionally `host` (step 6) |
| `site` | The portal's address: `https://ecoscapes-portal-<id>.pages.dev` until step 14 |
| `search-engines` | `true` once you want Google and others to list the portal: its first page, the Map, its tours and Data Sandbox. Left out or `false`, they're asked not to. Field sites can be listed either way; the Director, the report and tours with `listed: no` never are |
| `demo` | `true` for a demonstration: a small label at the top of every page reads "Technology demo · Not an official site". Or put your own words, up to 60 characters. It stays on maps framed in other sites and on printed reports, and steps aside for presenting and story films. Left out, there's no label |
| `analytics` | Counts how the site is used, in your own Umami (below). `site:` the website's id; optionally `script:` and `pageviews:`. Left out, nothing is counted |
| `data` | `source:`, a name for the folder its GeoTIFFs and styles are in (step 8) |
| `protected` | The id of its layer of protected areas, which reports measure against (default `protected-areas`) |
| `tour` | What the Map's help tour sets up first, so everything it points at is on screen: `map:` a `/map/` address with a layer on and a view (`/map/#layers=<id>&view=<lng>,<lat>,<zoom>`). Only its layers are used, and only when nothing is on: put on over the map as it is, with no reload (and taken off again after, unless the tour was started from the Map's opening search). Left out, it shows the page as it is. A story's tour needs nothing here: it runs on the reader's own card, or from the Introduction or a part's opening (each has a Quick Start Guide button), on the card after, so give that card a map and a chart |
| `modules` | Switch a module off even when its files are there: `{ sandbox: false }` |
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
npm run layer -- upload basemap-<id>.pmtiles terrain.pmtiles
```

The upload is recorded in `$PORTAL_DIR/layers.index.json`: commit it in the portal
repo. The site's file addresses are made from it.

> **Sharing a bucket?** The base map and terrain sit at the top of the bucket,
> not in the portal's folder, so two portals' `terrain.pmtiles` are the same
> file there, and the second upload replaces the first. Cut yours with
> `--out-file terrain-<id>.pmtiles`, name it in `portal.md` (`terrain:`) and
> upload that.

> `public/tiles/` is shared by every portal on your Mac, and the terrain
> file's name is fixed: cutting terrain for one portal replaces another's in
> dev. Delete `public/tiles/terrain.pmtiles` when you switch back, and dev
> reads the other portal's from its bucket again. A build always reads the
> bucket.

## 8. The layers

Each layer is a GeoTIFF and a QGIS style (`.qlr`) of the same name, in a
numbered folder. Sync reads the folder, builds what's new, uploads it and
writes the list the map reads. There's nothing else to write by hand.

### The data folder

Make one folder for the portal's data, anywhere on your Mac or a shared drive
(not in the repo), laid out as [LAYER-SPEC.md](LAYER-SPEC.md) says:

```
Biosphere-Data/
  1 Land/
    1.1 Habitat/
      1.1.1 Wildlife/
        bear-habitat.tif
        bear-habitat.qlr
```

The folders become the map's menu: `1.1 Habitat` is a heading and `1.1.1
Wildlife` a heading under it. The layer's name, description and credit come
from the style's metadata in QGIS.

Give the folder a name in `portal.md`:

```yaml
data:
  source: Biosphere-Data
```

and say where it is on your Mac in `~/.config/ecoscapes/sources.json`, so no
one's file path goes in a repo:

```json
{ "Biosphere-Data": "~/path/to/Biosphere-Data" }
```

(The layers app can set this for you. `$ECOSCAPES_DATA` overrides it for one
run.)

### Sync

Look first. This builds nothing, and lists each layer it finds and anything
that isn't to the spec:

```sh
npm run layer -- sync --dry-run
```

Then do it. It asks before uploading:

```sh
source ~/.config/ecoscapes/<id>.env
npm run layer -- sync
```

It builds only what's new or changed, sends it to the bucket, and writes
`layers.index.json`. Commit that file: the portal's next deploy puts the layers
on the map. `sync --no-upload` builds without sending, to look in `npm run dev`
first.

**Or in the browser**, with the layers app, from the portal's own folder:

```sh
cd ../ecoscapes-portal-<id>
bash layers.sh          # opens http://localhost:4410 on this portal
```

*Look first*, then *Sync*. Its folder line, at the top, sets where the data is.
`layers.sh` uses the core beside the portal, or fetches its own into `.core/`,
and says what's missing from your Mac before it starts.

**The map files are built in the core's `public/tiles/`**, which every portal on
your Mac shares. Sync checks each file is this portal's own before sending it,
and builds it again if another portal's layer of the same name has taken its
place.

### Preset map views: `MAP_THEMES.md`

Each card can show a picture of its view: a 16:9 screenshot saved as
`media/map-views/<id>.jpg` (or `.webp` or `.png`), where `<id>` is the title in lower case with dashes
("What covers the ground" is `what-covers-the-ground.jpg`). With none, the card
shows its layers' colours instead.

For something shorter, give the view its own id at the end of its title:
`## Identify Areas for Protection {#protection}` is `protection.jpg`. Use
lower-case letters, numbers and dashes, and no two views the same.

Optional, in the portal's root. Each `## Title` becomes a card under the map's
search ("Or start from a view"); clicking it puts the map's layers on, in
order, and takes the reader to a place. The `map:` lines are a story's
(without years):

```markdown
## Parks and conserved land
about: Where land is set aside, over the ground it protects.
map: land-cover 0.5                (a layers.json id, then if wanted an opacity,
map: protected-areas 0.8 gold       0 to 1, and a colour scheme; first is at the bottom)
only: protected-areas: Park | Reserve   (a layer's legend entries to show alone, split by |)
at: -123.15, 49.72, 11             (longitude, latitude, zoom; left out, the map stays)
pitch: 40
bearing: -20
interpret: How to read the map. A blank line starts a new paragraph.
```

In `interpret:`, put a colour from a layer's legend between `<` and `>` and
readers see a small box in that colour (the box alone, so write its name
beside it; the name shows when it is pointed at): `<Freshwater Wetland>` for an entry of any of the
view's layers (the top one first), or `<land-cover:Freshwater Wetland>` to name
the layer (its id or its name). Hovering it shows the entry; clicking it fades
the rest of that layer back so only that colour stands out, and again puts it
back (it's put back when the words are closed too). A name no layer of the view
has stops the build.

With an `interpret:`, a pulsing "Learn about this map" button sits at the foot
of the map while the view's layers are on, and opens those words in a card at
the top of the map, the legend staying where it is. A layer the
map doesn't have, or a mistake in a line, stops the build and says which line.
The demo portal has an example.

### Extras: `layers.json` and `themes.json`

Both optional. `layers.json` adds what a style can't hold, by layer id:

```json
[
  { "id": "bear-habitat", "words": ["grizzly", "black bear"] },
  { "id": "old-survey", "hide": true }
]
```

It can set `words` (for search), `groups`, `scale` (a legend's words or unit), `role`, `order`, `hide` and
`sandbox` (a layer for Data Sandbox); [CONTENT.md](CONTENT.md) has each. `themes.json`
gives a heading its description:

```json
[ { "id": "1-1-habitat", "name": "Habitat", "description": "One or two sentences." } ]
```

A heading's id is its folder's number and name with hyphens.

## 9. The map's extras (optional)

| File | What it adds | How to make it |
| --- | --- | --- |
| `places.json` | Towns and landmarks for the search (and the Director's Write with AI prompt) | `{"towns": [["Name", lon, lat]], "landmarks": []}` |
| `map-names.json` | Peaks and their heights, valleys, passes, glaciers, small lakes and meadows the Map view can write on the map (without it, only towns, rivers and lakes) | `python3 shared/tools/extract-names.py`, after the base map. A valley the sources don't name goes in places.json: `"valleys": [["Name", lon, lat]]` |
| `outlines.json` | Areas drawn as their edges (parks, watersheds) | Copy an entry from Nature Squamish's, then `python3 shared/tools/build-outlines.py`, then `npm run layer -- upload outlines/<file>.pmtiles` |
| `ontology/` + `connections.json` | Layer roles (Life, Pressure, Protection) and the web of connections | The workbook into `ontology/`, name it in `portal.md` (`ontology:`), then `npm run ontology` ([LAYER-SPEC.md](LAYER-SPEC.md#an-ontology-optional)) |
| `layer-descriptions.md` | The longer text behind each layer's (i), and Data Sandbox | Copy Nature Squamish's layout |

Without an ontology, layers are listed without roles. To give one a role,
add `"role": "life"` (or `"pressures"`, or `"protection"`) to its entry in
`layers.json`.

### Counting how the site is used (optional)

To see which layers, tools and stories get used, add your own
[Umami](https://umami.is) (free and open source; its hosted free plan allows
100,000 events a month and one website) and give `portal.md` its website id:

```yaml
analytics:
  site: 00000000-0000-0000-0000-000000000000   # Umami's id for the website
  # script: https://cloud.umami.is/script.js   # unless you run your own Umami
  # pageviews: true                            # also count each page opened
```

Nothing is counted without it, and `npm run dev` never counts. There are no
cookies and nothing about who someone is or where they are: layer, story and
tool names, and counts. A browser's Do Not Track is honoured. The Director,
the photo review and pages shown inside another page are never counted.
`pageviews` is off so the free plan's events go on what people do; use
Cloudflare Web Analytics (a switch in Cloudflare, no code) for the pages.

What is sent (`shared/lib/track.ts`), most once a visit:

| Event | With | When |
| --- | --- | --- |
| `map_layers` | `layers`: the ids put on, a list | As the reader leaves the Map |
| `map_layer_first` | `layer` | The first layer a visit puts on |
| `map_tool` | `tool`: search, web, lens, satellite, inspect, measure, follow, area, 3d, light, comment, methods | The first use of each tool |
| `map_report_made` | | An area's report opened |
| `map_report` | `result`: finished, failed or closed while loading | How each report asked for ended (`map_report_made` counts the asking) |
| `map_start` | `how`: shown, then search, place search, all layers, jump straight in, quick start guide or curated: (the map's id) | The Map's opening screen shown, and the first choice made on it |
| `error` | `what`: page or map and the message; `page` | Something broke. Each message once a page, five at most |
| `map_summary` | | The Map's Summary dashboard opened |
| `map_summary_pdf` | | The Map's Summary downloaded as a PDF |
| `map_dashboard_export` | | The Map dashboard's charts saved as PNG pictures |
| `mode_chosen` | `to`: eagle, raven or bear | A mode picked, on a welcome, the header or the nudge |
| `mode_time` | `mode`: eagle, raven or bear, `seconds` | As the reader leaves a page or changes mode: how long that mode was on screen, ten seconds at least. Add up the seconds for each mode |
| `mode_nudge` | `to`: raven or bear, `page`, `answer`: shown, yes or no | The next mode offered to someone who has got going, and what they said (neither: they let it go) |
| `map_tour` | `how`: audio, words or skip | The Map's guide: the tour begun with sound (audio) or without (words), or the offer put away (skip) |
| `story_tour` | `how`: listen, quiet, audio, words or skip | The same on a story, and Listen or Turn narration off pressed |
| `map_share` | `how`: link or picture | The first copy of the link, or save of a picture |
| `map_device` | `kind`: phone or desktop | Once a visit, on the Map |
| `map_time` | `stayed`: 30s, 2m, 5m or 15m | As the Map has been on screen that long, each once a visit |
| `story_depth` | `story`, `card` (the furthest reached), `of`, `seconds` (time on screen so far) | As the reader leaves a story; again after a new card or 30 seconds more, so the last one in a visit is the total |
| `story_finished` | `story` | The story's last card reached |
| `story_reach` | `reach`: story, reader and mark in one, like `story/home · resident · 50%` | The first card, then 25%, 50%, 75% and 90% of the way through. The reader is the welcome's answer (`story_who`'s values), else `not said` |
| `story_who` | `story`, `who`: eagle, raven or bear | How would you like to explore EcoScapes? on a story's welcome: the answer ended on, once a visit |
| `story_narration` | `view`: read or explore | The first narration played |
| `story_action` | `story` | A card's action offered |
| `story_detour` | `story`, `arc` | The first time each detour is taken |
| `story_pano` | `story` | A story's first 360° photo |
| `to_map` | `from` | The first link from a page to the Map |
| `outbound` | `host` | The first link to each other website; the host only |

**Which map files are used** needs no code and no Umami. In the Pages
project, Settings, Bindings, add an Analytics Engine dataset (name it
`ecoscapes_tiles`) with the variable name `ANALYTICS`. The site's worker then
writes one data point for each map file it answers (the file, and its
bytes), inside the request it was already serving, so it adds none and the
free allowance is not touched. Without the binding nothing is written. Read it
with Cloudflare's SQL API (an API token with Account Analytics Read):

```sh
curl "https://api.cloudflare.com/client/v4/accounts/<account id>/analytics_engine/sql" \
  -H "Authorization: Bearer <token>" \
  --data "SELECT blob1 AS file, SUM(_sample_interval) AS requests, SUM(_sample_interval * double2) AS bytes FROM ecoscapes_tiles WHERE timestamp > NOW() - INTERVAL '7' DAY GROUP BY file ORDER BY requests DESC LIMIT 30"
```

The same query without `GROUP BY file`, over a day, is the day's request
count to set against the free plan's 100,000 a day. Cloudflare's free plan
limits for Analytics Engine are on its pricing page: check them.

Each portal counts in its own Umami, so another organisation's portal can
count into theirs, or nothing. Umami's hosted plan keeps six months: export
the data (Settings, Data, Export) every few months to keep a longer record.

## 10. The content (each part optional)

A module is on when its files are there:

| Module | Files | Address |
| --- | --- | --- |
| Stories | `story/<name>/eagle-<name>.md`, a folder a tour, its photos beside it | `/story/` |
| EcoProfiles | `reports/biodiversity-profile.md` + `targets.json` | `/ecoprofile` |
| Data Sandbox | `layer-descriptions.md` (and its examples, `sandbox-presets.json`) | `/data-sandbox` |
| First page | `story/home/eagle-home.md`, a tour; without it, `/` is the Map | `/` |

**Tours.** Copy the demo's `story/the-valley/` to start (renaming the folder and its file together): each `##` is a
card, with `map:` (a layer id) and `at:` (lon, lat, zoom). Or write it in the
Story Director at http://localhost:4321/director/ in dev, beside the story as
readers see it. [CONTENT.md](CONTENT.md) has the whole story format.

**Your first page.** Name one tour `home` (`story/home/eagle-home.md`) and the
portal opens on it: `/` (and `/home`) shows it, as well as its own address,
`/story/home/`. Its photos and videos go beside it. Without one, the portal
opens on the Map. Put it in `story/`, not beside `portal.md`: a `home/home.md` there is Nature
Squamish's kind of Home, which is used before the tour and, without an ontology,
stops the build. `npm run portal -- check` says what the portal opens on. In
dev, restart `npm run dev` after adding or removing it.

**Media.** A story's photos and videos go in its own folder, beside its
words (`story/<tour>/`, served at `/media/stories/<tour>/`). Each file must
be under 25 MB (a Cloudflare Pages limit).

**Sites.** For a QR code on a post, switch on **Site** in the Story Director:
the story then opens on a 360° photo and ends by asking for a photograph
([SITES.md](SITES.md)).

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
- [ ] `/` opens on what you meant it to: your `story/home/`, or the Map.
- [ ] Every page looks right on a laptop and a phone: the Map with several
      layers, each tour from first card to last, each site, the report (if
      on), Data Sandbox (if on).
- [ ] The footer's organisation, contact and licence are right.
- [ ] The app's names are right (install it on a phone: *Add to Home Screen*).
- [ ] `site:` is the live address.
- [ ] `search-engines: true` is in `portal.md`, if the portal should be found by search.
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
