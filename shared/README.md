# shared/ -- used by more than one part

Every file here is listed, with what it does, in
[docs/FILES.md](../docs/FILES.md). The ones to know first:

| Where | What |
| --- | --- |
| `portal-dir.mjs`, `lib/portal.ts`, `tools/portal.py` | Which portal the build is for: the folder `PORTAL_DIR` names (`portals/example` unless it says otherwise). Code imports a file there as `@portal/<file>`. |
| `portal-files.json`, `tools/portal-files.mjs` | What a portal must and may have, and the defaults for what it hasn't. |
| `layers-file.mjs`, `lib/layers.ts` | A portal's layers, as every page reads them. |
| `layouts/Shell.astro` | The page shell every page sits in. |
| `lib/paths.ts` | Every address the site builds, including where map files come from. |
| `lib/study-style.ts`, `lib/terrain.ts` | The base map's look, and the relief and 3D. |
| `lib/value-tiles.ts` | Colours a layer's tiles, which hold values and never colours. |
| `lib/area-count.ts` | How much ground each of a layer's values covers inside an area. |
| `tools/layer.py`, `tools/layer_sync.py`, `tools/qlr.py` | Layers from GeoTIFFs and QGIS styles to map files ([LAYER-SPEC.md](../docs/LAYER-SPEC.md)). How a map file is made is at the top of `layer.py`. |
| `tools/docs.py` | The documentation's own checks, and `docs/FILES.md`. |

## What a layer's files hold

- `values/<id>.pmtiles`: values, never colours. Each pixel one byte, greyscale
  lossless WebP tiles: 0 no data, 1..255 the value scaled linearly between the
  layer's `lo` and `hi`, read back as `lo + (byte - 1) / 254 * (hi - lo)`. Web
  Mercator, z6 to z12; each shallower zoom keeps one real pixel of every 2x2
  block (the commonest of the four for classes), never an average, so a
  zoomed-out view scores the same as the detail.
- `values/<id>.sample.webp`: the study area's full-detail bytes at every 8th z12
  pixel, which the Sandbox and charts count areas from (and reports, for a
  layer with no counting copy).
- `values/<id>.count.pmtiles`: the counting copy, which the reports count
  from. The same bytes on the portal's counting grid instead: the data's own
  projection, pixel size and pixels over the study area (30 m BC Albers for
  Nature Squamish), in 256 x 256 pieces (z/x/y there only addresses a piece's
  column and row), with each piece's count of each byte in the file's
  metadata. The grid itself is `count` in layers.index.json. A report counts
  the data's own pixels at the area its authors give them (0.09 ha a 30 m
  pixel). How it's made is at the top of `layer.py`.
- `values/<id>/<year>.pmtiles`, for a layer with years.
