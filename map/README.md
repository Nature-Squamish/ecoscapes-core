# map/ -- the EcoScapes map, `/map/`

| Where | What |
| --- | --- |
| `../portals/nature-squamish/layers.json` | Every data layer, for the map and the Data Sandbox alike (see `shared/README.md`): its name, legend, its makers' colours (`colours`), fewer colours (`groups`), search words (`words`), where it is listed on the map (`map`), its years (`series`). The last on the map is drawn on top. |
| `../portals/nature-squamish/themes.json` | The headings the layer list is grouped under: the documentation's chapters and sections (`tools/themes-from-docs.py`). |
| `../portals/nature-squamish/connections.json` | How the maps connect, for the web: its three roles (Life, Pressures, Protection) and which layers are in each, short names, and every layer's links (`links`). Empty for now, with the layers. |
| `../portals/nature-squamish/portal.md` | The site's own words: the map's area, opening text, the Bear, the "you're standing in…" cards (by layer id), pins. Shared with the Data Sandbox. |
| `MapPage.astro` | The page: its settings (worked out when the site is built), its HTML and its styles. |
| `page/` | The page's script, a module a part of the page (colours, the address, layers, the legend, compare, the area…). **`page/index.ts` lists them and says how their order is kept: read it before adding one.** New features go in the module they belong to, or a new one. Each layer's tiles are values, coloured as they come in (How each layer is coloured): its makers' colours, its fewer colours, or a theme picked in its legend. |
| `lib/explore.ts` | The landing: "What do you want to explore?", the search, and the ways in. |
| `lib/web.ts` | The web: every map round one circle, with a line for each link. |
| `lib/area-file.ts` | An area uploaded for a report: GeoJSON, KML or KMZ, or a zipped shapefile, brought to longitude and latitude (proj4, from its .prj) and thinned to fit a link. |
| `lib/area.ts` | An area for a report, drawn, uploaded (`area-file.ts`) or picked (the biosphere region, from `../portals/nature-squamish/boundaries.geojson`): its corners clicked onto the map, dragged to adjust, its size and share of the study area beside its button, kept in the address (`area=`). Make the report opens the analysis panel at the right; the map moves over, and moving a corner counts the area again. |
| `ReportPage.astro`, `lib/report/` | The report on an area, `/ecoprofile/#area=…`: the template (`../portals/nature-squamish/reports/biodiversity-profile.md`) read and checked at build time (`template.ts`), filled in for the area in the browser (`render.ts`, counting with `shared/lib/area-count.ts`), its maps drawn on a hidden map (`snapshot.ts`). Three ways: its own page (paper, its maps drawn in, to print); the map's analysis panel (`embed=1`: docked at the right third of the map, dark, each section showing its layers on the live map, Save report at its foot); and `print=1`, the paper report made in a hidden frame for that Save report. Each target is a focus section that folds, read against a target the reader can change (`t=` in the address). |
| `lib/lens.ts` | The lens, put by (2026-09-28): left out of the build, `LENS = true` in `MapPage.astro` brings it back. |
| `tools/` | Tools for the map's own pictures (below). The layer files themselves are made by the layer build (see `shared/README.md`). |

`npm run check:data` checks every layer id in these files against the list, and
that every layer has a build and is on the tile host. The deploy runs it.

## tools/

- `themes-from-docs.py [documentation.md]`: the layer list's headings (`../portals/nature-squamish/themes.json`) from the documentation's chapters and sections, numbered as the ontology and the data folders are. Run it again when the documentation's outline changes.
