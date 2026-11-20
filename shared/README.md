# shared/ -- used by more than one part

| Where | What |
| --- | --- |
| `content/` | The core's own files: the bug log (`bugs.json`, shown at /bugs/) and the version line at the top of every page (`version.json`). Everything else the pages read belongs to the portal. |
| `portal-files.json`, `tools/portal-files.mjs` | What a portal must and may have, and the defaults for what it hasn't (see `docs/FILES.md`). |
| `portal-dir.mjs`, `lib/portal.ts`, `tools/portal.py` | Which portal the build is for: the folder `PORTAL_DIR` names (`portals/nature-squamish` unless it says otherwise). Code imports a file there as `@portal/<file>`; the Node and Python tools find it through these. |
| `../portals/nature-squamish/portal.md` | The area, basemap and words the map and the Data Sandbox read (the `portal` collection in `src/content.config.ts`). |
| `../portals/nature-squamish/layers.json` | Every data layer, one entry each, and everything a page needs to show it: its name and kind; what its values mean (`labels`); its makers' colours (`colours`, [value, colour] stops) and the map's key (`legend`); fewer colours (`groups`) and search words (`words`); its place on the map (`map`) and in the Data Sandbox (`sandbox`); its years (`series`); where its values come from (`build`); and, written by the build, what its file holds (`built`). Read through `lib/layers.ts`. |
| `layouts/Shell.astro` | The page shell every page sits in. |
| `components/AnimalButton.astro` | The animal button, on the posts and the map. |
| `lib/paths.ts` | Every URL the site builds, including where map files come from. |
| `lib/study-style.ts`, `lib/terrain.ts` | The basemap's look, and the relief and 3D, for both maps. |
| `lib/compass.ts`, `lib/leave.ts` | The phone compass; the "leave this page?" check. |
| `lib/score-layer.ts`, `lib/tile-worker.ts`, `lib/model.ts`, `lib/palettes.ts`, `lib/share.ts` | The Data Sandbox's scoring: layers and weights into the coloured map (drawn on the GPU, its tiles read in a worker), how each layer starts, the colour ramps, and a model packed into a link. |
| `lib/layers.ts` | `layers.json` as each page reads it, and where a layer's files are: `/tiles/values/<id>.pmtiles`, `<id>.sample.webp`, `<id>/<year>.pmtiles`. |
| `lib/area-count.ts` | How much ground each of a layer's values covers inside an area, in hectares, counted from its area sample (the tiles above z12 can't be counted: classes keep the commonest of each 2x2 there). The story's charts use it. |
| `lib/value-tiles.ts`, `lib/paint-worker.ts` | A layer's file holds values, never colours: these colour its tiles as they come in (in workers), through a table of 256 colours the page works out -- the layer's own, or the map's themes and fewer colours. |
| `lib/save.ts` | Saving a picture of the map, for the map and the Sandbox alike: waiting for it to settle, the scale bar, wrapping words, the download; and `esc`/`abs`. |
| `tools/` | The map files both maps need, the tile host, and the offline cache (below). |

## tools/

- `layer.py`: `npm run build:layers`, the GeoTIFFs in EcoScapes-Zenodo (on the Drive; read only, nothing is ever written there) into the files below, for every layer in the portal's `layers.json` not built yet; `layer.py a b` rebuilds just those, `--all` everything. A layer's `build.source` is its GeoTIFF's path in that folder; `lo`/`hi` fix its range, `mode` keeps classes whole when zoomed out, `scale` converts units. A `series` gives its years (`at`) and their files (`build.source`, `{year}` for the year). The steps are at the top of the script.

What it makes, which every page reads:

- `public/tiles/values/<id>.pmtiles`: values, never colours. Each pixel one
  byte, greyscale lossless WebP tiles: 0 no data, 1..255 the value scaled
  linearly between the layer's `lo` and `hi`, read back as
  `lo + (byte - 1) / 254 * (hi - lo)`. Web Mercator, z6 to z12; each
  shallower zoom keeps one real pixel of every 2x2 block (the commonest of the
  four for classes), never an average, so a zoomed-out view scores the same as
  the detail.
- `<id>.sample.webp`, for every layer: the study area's full-detail bytes at
  every 8th z12 pixel, one greyscale lossless image, which the Sandbox and
  the story's charts count areas from.
- `<id>/<year>.pmtiles` for a layer with years, in the layer's own lo and hi
  (or, for a series with a `legend` of its own, places in that legend).
- Its record in the portal's `layers.built.json` (by id, written only by the
  build; `layers.json` is what people write): `lo`, `hi`, the
  histogram, the area sample's grid and its count of each byte.

- `check-data.mjs`: `npm run check:data`, every layer id agreeing across the layer files and every map file on the tile host. The deploy runs it before building.
- `layer.py upload`: map files up to tiles.example.org, and the portal's `tiles-manifest.json` rewritten (commit it). `r2-cors.json` is the bucket's one-time CORS setting.
- `sw-version.mjs`: run by the site build; versions the offline cache so visitors get changed files.
