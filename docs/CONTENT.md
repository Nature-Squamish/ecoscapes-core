# Updating the content

Which files control what the site says and shows, how to update each, and the
format each one has to be in. For every file in the repo see `FILES.md`; for
running the site see `README.md`.

All of these but the GeoTIFFs and the post media are the portal's, in
`<portal>/` (or the folder `PORTAL_DIR` names). A file named on its own
below (`layers.json`, `home.md`) is in that folder.

## 1. The files

| What | File | Read by | Written by |
| --- | --- | --- | --- |
| The ontology | `<portal>/ontology/SCM-EcoScapes-Ontology_v0pX.xlsx` → `<portal>/ontology/ontology.json` | Home (graph, story arcs, card tags) | the data's authors; `portal/tools/extract-ontology.py` makes the JSON |
| The documentation | `<portal>/ontology/EcoScapes-documentation-v0pX.md` | Home ("Learn more" on every card); Map (its layer headings, via `themes.json`) | the data's authors; edit by hand |
| The Map's layer headings | `<portal>/themes.json` | Map | `map/tools/themes-from-docs.py`, from the documentation. Don't edit by hand |
| The map layers (GeoTIFFs) | EcoScapes-Zenodo on the Drive (`$ECOSCAPES_DATA` to point elsewhere) → `public/tiles/values/*.pmtiles` → tiles.example.org | Every map page | the data's authors; `shared/tools/layer.py` and `layer.py upload` |
| The layer list | `<portal>/layers.json` | Map, Home, Data Sandbox | By hand, except each layer's `built` (written by `layer.py`) |
| The story | `<portal>/home.md` | Home | By hand, or in the Story Director (`/director/`) |
| The area report | `<portal>/reports/biodiversity-profile.md` | `/ecoprofile/` (Area, then Make the report, on the Map) | By hand (the data authors' words; the guide is at its foot) |
| Other stories | `<portal>/ecotour/<name>.md` | Each its own page, `/ecotour/<name>/` | In the Story Director, then a pull request |
| Map connections | `<portal>/connections.json` | Map (the web, and short names in the search) | By hand |
| Sandbox (i) text | `<portal>/layer-descriptions.md` | Data Sandbox | By hand |
| Study area and "you are here" words | `<portal>/portal.md` | Map, Sandbox, `layer.py` | By hand |
| Field posts | `<portal>/ecosite/<slug>.md` and `<portal>/media/<slug>/` | Explore | By hand (see `README.md`, "Adding a location") |

## 2. How to update each

Run everything from the repo root. You'll need `brew install gdal pmtiles` and
`pip install -r requirements.txt` (which includes `openpyxl` for the ontology).
`npm run dev` shows changes at http://localhost:4321.

### A new ontology

1. Put the workbook in `<portal>/ontology/` as `SCM-EcoScapes-Ontology_v0pX.xlsx`. Remove the
   old one or leave it: the script takes whichever name sorts last.
2. `python3 portal/tools/extract-ontology.py` (or pass the workbook's path). It
   rewrites `<portal>/ontology/ontology.json` and prints how many concepts and arcs it found.
3. `npm run build`. If a `{#…}` number in `home.md` is no longer in the
   ontology, the build stops and names the line: fix the number in `home.md`.
4. Commit the workbook and `ontology.json`.

### A new documentation version

1. Put it in `<portal>/ontology/` as `EcoScapes-documentation-v0pX.md`.
2. **Change `DOCS_FILE` in `portal/lib/docs.ts`** to the new name. Home reads
   that exact name, so a new file isn't picked up until you do.
3. `python3 map/tools/themes-from-docs.py` rewrites
   `<portal>/themes.json`. It takes whichever documentation file
   sorts last.
4. If a chapter or section was renamed or renumbered, check that each layer's
   `map.theme` / `map.subtheme` in `layers.json` still matches an id in the new
   `themes.json`.
5. `npm run build`. If a Home card no longer matches a documentation heading,
   the build stops and names it: add a `doc: <heading>` line under that card in
   `home.md`.
6. If you want them to follow the new text, update the Sandbox (i) paragraphs
   in `<portal>/layer-descriptions.md` too. They are copies and don't update
   themselves.
7. Delete the old documentation file once nothing points to it.

### A new or changed map layer (GeoTIFF)

1. the data's authors puts the GeoTIFF in EcoScapes-Zenodo on the Drive. Nothing is ever
   written to that folder.
2. Add the layer to `<portal>/layers.json`, or change its `build.source`
   (format in section 3).
3. `npm run build:layers -- <id>` builds just that layer (it always rebuilds).
   With no id, it builds every layer that isn't built yet. `-- --all` rebuilds
   everything. Files go to `public/tiles/values/`, and the layer's `built` is
   written back into `layers.json`.
4. Optional: add it to `connections.json` (its links), to
   `layer-descriptions.md` (if it's in the Sandbox), to
   `home.md` (`map: <id>` on a card), and to `portal.md` `here:` (what
   someone standing in it is told).
5. `npm run upload` puts what changed on the tile host. If a file was
   *replaced*, purge tiles.example.org in the Cloudflare dashboard.
6. `npm run check:data` checks that ids agree in every file and that every
   file is on the host. The deploy runs this too and stops on any problem.
7. Commit `layers.json` and `tiles-manifest.json`.

### The story, and other stories

Write stories in the Story Director, `/director/` (with `npm run
dev`, or on the deployed site). Its **Build** tab (`B`) lists the story's cards: pick
one to edit its name, words, map layers (opacity, colours), view, pin, chart
and turning in a form; add a part, chapter, section, closer look or pinned
card after it; move it up or down; delete it. Each change is made to the
story file in the **Story file** tab (`D`), which can still be edited by hand,
and notes in `<!-- -->` are kept. The story file is on the right and the story
on the left, kept on the card you're working on, and jumping straight to a
card's view (no flight) when you click in it. Words show as you type them; a
change to a map, a view or the cards waits for Redraw (`⌘↵`) under the editor,
or, with Auto ticked there, redraws by itself a moment after. Press `x` (or Direct the camera, under the editor) to frame a
card's view, then Use in story to write its `at:` / `pitch:` / `bearing:`
lines onto it (click the map first to add a `pin:`). The Layers (`l`) and
Palettes (`p`) tabs put a layer, or a colour scheme, on the card the cursor is
in. Work is kept in the browser as it's written; Download gives the file.

- **Home's story** is `<portal>/home.md`. Open it from Site stories, and the
  download (`home.md`) replaces it in a pull request. Home adds what the
  ontology and documentation give it (arcs, tags, Learn more), which the
  director's preview leaves out.
- **Any other story** is a file in `<portal>/ecotour/`, which becomes its own page,
  `/ecotour/<file name>/`: the story over its map with just the logo above
  it, no ontology needed. Its name is the `title:` line at the top, which the
  director writes on download. `ecotour/wildlife-corridors.md` is an example.
  Every story has a card on the list at `/ecotour/`, unless a `listed: no`
  line sits above its first heading (its page stays up, for those sent it).
  For a pin on the Map, with a card that floats open over it, add above the
  first heading: `pin: -123.16, 49.72` (where, as a card's `at:`),
  `pin-title: Its heading` (else the story's name) and `pin-text: A line or
  two.` Posts get the same pin, with their own icon, from where they stand.
- **A post's story** is a file in `<portal>/ecosite/stories/`, named on the post's
  `story:` line (`ecosite/<post>.md`). Written the same way, but shown
  only as that post's cards, filmed for phones (`npm run render:story --
  <name>`); it has no page under `/ecotour/`.
  A mistake in a story file stops the build, naming the line.

Editing `home.md` by hand still works: with `npm run dev` the page
updates on save, and on the page `d` shows the file beside it.

### Everything else

Edit the file and run `npm run dev` / `npm run build`.

### Before pushing

```bash
npm run check:data && npm run build
```

Pushing to `main` deploys through Cloudflare Pages, which runs the same two
commands.

## 3. Formats

### Ontology workbook (`.xlsx`)

The script only reads two sheets, and only these columns. The header row is
the one that starts `Node ID` / `Edge ID`, and the rows above it are ignored.

**`1-Viz Nodes`**: one row per concept.

| Column | Format |
| --- | --- |
| `Node ID` | Dotted number, `1.1.2`. This is what `{#1.1.2}` in `home.md` refers to |
| `Label` | Name |
| `Taxonomy Depth` | Whole number (0 = root) |
| `Parent Node ID` | Parent's Node ID, blank for the root |
| `Role` | `Root`, `Ecosystem Value`, `Stressor` or `Adaptive Capacity` (anything else counts as a value) |

**`2-Viz Edges`**: one row per link. Only rows with `Edge Group` = `Causal` are read.

| Column | Format |
| --- | --- |
| `Relationship` | `vulnerable_to`, `buffered_by` or `reinforces` |
| `Source ID`, `Target ID` | Node IDs |
| `Context Node ID` | The concept whose story arc this link belongs to |

Rows whose ids aren't in the nodes sheet are skipped silently.

### Documentation (`.md`)

| Heading | Is | Used as |
| --- | --- | --- |
| `#` | Part (the first one, about the documentation itself, is skipped) | Home part cards, in order; the Map's numbering 1–3 |
| `##` | Chapter | Map theme (`1-1-physiography`); Home chapter "Learn more" |
| `###` | Section | Map subtheme (`1-1-3-landscape`); Home section "Learn more" |
| `####` | Data layer | Listed under its section on Home |

Under each heading, the paragraphs that are read start with a bold-italic
label: `***Context:***`, `***Relevance:***` or `***Methods:***`. Anything
else (metadata tables, references) is ignored. Themes are numbered by the
order headings appear in, so inserting a chapter renumbers the ones after it.
A target suffix on a heading, such as `(Target 3)` or `(Target T11)`, is
dropped from the theme's name.

### GeoTIFFs

- One band, numeric (except imagery: three bands, 8-bit RGB). Any projection GDAL can read (they come in BC Albers).
  The script reprojects to Web Mercator at about 24 m a pixel, nearest
  neighbour.
- Set no data as the file's NoData value. It becomes byte 0 (transparent).
- Classes and categories: whole-number codes (e.g. 1–18 for land cover), with
  `"mode": true` in `build`.
- Continuous values: anything. They are scaled to 254 steps between `lo` and
  `hi`, and if those aren't given, between the file's own minimum and maximum.
- A layer with years: one file per year, all named the same apart from the
  year (`landcover_1984.tif`, `landcover_2024.tif`, …).
- Only the part inside the study area (`limit:` in `portal.md`) is kept.

### `<portal>/layers.json`

A list with one object per layer. The full types, with notes, are in
`shared/lib/layers.ts` (`LayerEntry`).

```jsonc
{
  "id": "land-cover",              // lowercase-with-dashes; must not clash with a basemap layer id
  "name": "Land cover",
  "kind": "categories",            // "categories" | "classes" | "continuous" | "imagery"
  "credit": "TerrAdapt-Cascadia",
  "build": {
    "source": "1p0_Mountain-Landscapes/.../landcover_2024.tif", // path inside EcoScapes-Zenodo
    "lo": 1, "hi": 18,             // optional: fix the range
    "mode": true,                  // optional: classes stay whole when zoomed out
    "scale": 11.11                 // optional: multiply values (unit conversion)
  },
  "labels":  [{ "value": 1, "label": "Water (open/fresh)" }],          // what codes mean
  "colours": [[1, "#e0f4ff"], [1.000001, "#e0f4ff"], [2, "#ffffff"]],  // [value, colour] stops, blended between;
                                                                       // two stops of one colour = a flat band
  "legend":  [{ "colour": "#e0f4ff", "label": "Water (open/fresh)" }], // the key (required on the Map)
  "groups":  [{ "label": "Forest", "colour": "#2a6", "of": ["..."] }],  // optional: fewer colours
  "words":   ["forest", "wetland"],                                    // extra search words
  "map": {                                                             // on the Map (needs map or sandbox)
    "theme": "1-1-physiography",                                       // ids from themes.json
    "subtheme": "1-1-3-landscape",
    "about": "One sentence on what it shows.",
    "opacity": 0.85
  },
  "sandbox": {                                                         // in the Data Sandbox
    "name": "Ecosystem services",  // optional own name; must match its ## in layer-descriptions.md
    "group": "Conservation opportunities",
    "higher": "better",            // "better" | "worse"
    "about": "One sentence.",
    "unit": "$/ha/yr",
    "categorical": true,           // optional
    "absent": { "value": 0, "label": "None" },   // optional: what no data counts as
    "scores": { "1": 1, "2": 0.5 }               // optional: starting score per category
  },
  "series": {                                                          // optional: years
    "name": "Land cover",
    "about": "What covered the ground in {year}.",
    "years": [1984, 2024],
    "at": [1984, 1985, 1995, 2005],   // or "step": 10
    "build": { "source": ".../landcover_{year}.tif" }
  },
  "built": { "...": "written by layer.py; don't edit" }
}
```

An `"imagery"` layer (the true- and false-colour satellite composites) starts
as a three-band RGB GeoTIFF. One step comes first: the build finds 255 colours
all its years share (a median cut) and makes each picture one band, each pixel
its place in that palette (pure black: no data). From there it is built as
every layer is, `mode` on as for classes, and the palette becomes the layer's
`colours`, which the pages colour it from as they do every layer. It needs no
`labels` or `legend` and can't go in the Sandbox.

`check:data` insists that every layer has `map` or `sandbox`, has been
built, has a `legend` and `colours` if it's on the Map, and has a file for
every year in its series.

### `<portal>/reports/biodiversity-profile.md`

The report the Map makes for an area drawn on it. A settings block at the top
(`---`): its `title`, the layers still to come (`pending`, which show "data
coming" until they're built), and the `measures`, each a target's layer and
which of its classes count (`at-least: Moderate`, `both-at-least: moderate`
for a nine-class layer, or `classes: [...]`). Then the report in markdown,
with `{{tags}}` for every number, map and chart; the tags are listed in the
note at the foot of the file. `npm run build` stops on a tag, layer, class,
measure or documentation heading that doesn't exist, naming the line. A
layer it counts needs an area sample (the layer build makes one).

### `home.md`, `ecotour/*.md` and `ecosite/stories/*.md`

The full guide is in the comment at the top of `home.md`. A story in
`ecotour/` or `ecosite/stories/` is written the same way, except the `{#…}` numbers are optional
(`# Introduction {#ROOT}` still marks an introduction before the parts) and
it can start with `title: Its Name`. In short:

```markdown
# Part {#1}
colour: moss                     (a part only: its colour on its cards, the
                                  rail and its title. yellow, moss, glacier,
                                  orange, white or a hex code (#3572a8);
                                  left out, yellow, moss, glacier in turn)
## Chapter {#1.1}
### Section {#1.1.1}
map: land-cover                  (a layers.json id, or none; an outline
                                  can take a line colour and a fill:
                                  map: study-area-outline #ffffff fill 0.2)
at: -123.14, 49.68, 12.5         (lon, lat, zoom)
pitch: 55
bearing: -30
orbit: yes                       (turns slowly once there, clockwise; orbit: yes a
                                  turns anticlockwise, orbit: no holds still)
doc: Topography                  (force the "Learn more" heading)
chart: yes                       (a chart on the card's Chart tab (under the
                                  card on a phone): its map's top layer, or a
                                  layers.json id; "in view" after it counts
                                  what's on screen. Chapters and sections)
chart-desc: What to read in it   (a line or two over the chart, saying what it
                                  shows for this card; **bold**, *italic* and
                                  links work. Only with a chart:)
years: yes                       (its map played through its layers' years,
                                  1985 to 2022 for the satellite pictures; or
                                  name them: years: 1985, 2005, 2022. Not on
                                  a closer look)

Two or three short sentences. **bold**, *italic* and [links](https://…) work.

![What it shows](grizzly-hwy99.mp4 "Video: who made it")
                                 (a photo or video, a paragraph of its own, in
                                  any card, closer look or pinned card: see below)

#### Closer look (no number)
at: …
pin: -122.93, 50.14              (lon, lat of the ring)

##### Pinned card                  (under a closer look; as many as wanted)
pin: -122.95, 50.12              (its own ring; it shares the closer look's
                                  view)
map: land-cover                  (if wanted, its own map, as a card's;
                                  left out, the closer look's)
tuck: true                       (a closer look or pinned card comes tucked
                                  into its dot on the map; a click opens it)
area: -123.1, 49.7; -123.0, 49.7; -123.0, 49.8
                                 (an area drawn on the map in place of a
                                  pin: three or more corners, lon, lat, with
                                  ; between. Any card but a part's title.
                                  Or a boundary by name: area: biosphere-region
                                  or area: study-area, from
                                  the portal's boundaries.geojson)
label: Eagle run                 (its label on the map; left out, none)
label-style: heading             (big and bold; left out, a small label)
label-at: -123.05, 49.76         (where the label goes; left out, the
                                  middle of the area)
```

A closer look goes under a section, or under a chapter before its first
section (not the Introduction's chapters). Every heading except a closer look
needs an ontology number. `{#ROOT}` is for
cover cards that have no concept (the Introduction). Settings go straight
under the heading, one per line, before the words.

#### Photos and videos in a story

A paragraph that is just `![what it shows](file "credit")` becomes a photo or
a video across the card, the credit under it. A photo opens larger when
clicked; a video (`.mp4`, `.webm`, `.mov`, `.m4v`) is shown 16:9 with no
controls, a click pausing it and playing it again. A video plays by itself, muted and on a
loop, once the camera has flown to its card or closer look (browsers only start a video by
itself muted, so a story's videos are silent), one at a time, and stops when the story
moves on or its closer look is closed. A closer look with a photo or video
widens to up to 560 px, keeping clear of the key down the right: the best
place for one is a closer look pinned to the spot it shows.

- A file named alone lives in `<portal>/media/stories/<story file name>/`
  (Home's: `<portal>/media/home/`). A path from `/`, or a web address, is used
  as written.
- Photos: about 1600 px wide, JPEG or WebP, a few hundred KB.
- Videos: landscape 16:9, H.264 MP4, 720p or 1080p, with
  `-movflags +faststart` so they start before they've all arrived. Cloudflare
  Pages won't serve a file over 25 MiB: a longer clip goes on the tile host
  and is linked by its address.

### `<portal>/connections.json`

```jsonc
{
  "roles":  { "life": { "name": "Fellow Life", "colour": "#9fd36b", "layers": ["land-cover"] },
              "pressures": { … }, "protection": { … } },
  "names":  { "land-cover": "Land cover" },        // short names in the web and search
  "links":  { "land-cover": { "life": [], "pressures": [], "protection": ["protected-areas"] } }
}
```

Every id must be a layer with `map` in `layers.json`.

### `<portal>/layer-descriptions.md`

A `##` heading per layer, written exactly as the Sandbox names it
(`sandbox.name`, or else `name`). Then plain paragraphs, and last a
`Source:` line. A heading that matches no layer stops the build. A layer
left out just has no (i).

### `<portal>/sandbox-presets.json`

The Data Sandbox's examples. `op` is how the layers combine: `mean`, `and`
(the weakest) or `or` (the strongest). With `axes`, two scores: each layer's
`axis` is 0 (the first) or 1. A layer the Sandbox doesn't offer stops the build.

```jsonc
[{ "name": "Value × protection", "about": "One sentence.", "op": "mean",
   "axes": ["Value", "Protection"],
   "layers": [{ "id": "critical-habitat", "weight": 2, "axis": 0 },
              { "id": "protected-areas", "weight": 1, "axis": 1 }] }]
```

### `<portal>/portal.md`

YAML front matter. `limit: [[w, s], [e, n]]` is the study area, which the
basemap and `layer.py` are cut to. `here:` takes a layer id, with a
`label` and a `what` for each: what someone standing in that layer is told.
