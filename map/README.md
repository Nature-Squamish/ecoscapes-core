# map/ -- the EcoScapes map, `/map/`

| Where | What |
| --- | --- |
| `<portal>/layers.index.json`, `layers.json` | Every data layer, for the map and the Data Sandbox alike (see `shared/README.md`): its name, legend, its makers' colours (`colours`), fewer colours (`groups`), search words (`words`), where it is listed on the map (`map`), its years (`series`). The last on the map is drawn on top. |
| `<portal>/themes.json` | A description for each heading the layer list is grouped under. |
| `<portal>/MAP_THEMES.md` | Preset views, cards under the landing's search: a title, a line, layers (opacity, colours), a place to go, and how to read it (the "Learn about this map" button). Read at build time by `lib/map-themes.ts`; applied by `page/landing.ts`. |
| `<portal>/connections.json` | How the maps connect, for the web: its three roles (Life, Pressures, Protection) short names, and every layer's links (`links`). |
| `<portal>/portal.md` | The site's own words: the map's area, opening text, the Bear, the "you're standing in…" cards (by layer id), pins. Shared with the Data Sandbox. |
| `MapPage.astro` | The page: its settings (worked out when the site is built), its HTML and its styles. |
| `page/` | The page's script, a module a part of the page (colours, the address, layers, the legend, compare, the area…). **`page/index.ts` lists them and says how their order is kept: read it before adding one.** New features go in the module they belong to, or a new one. Each layer's tiles are values, coloured as they come in (How each layer is coloured): its makers' colours, its fewer colours, or a theme picked in its legend. |
| `lib/map-themes.ts` | Reads `MAP_THEMES.md` and checks it. |
| `lib/explore.ts` | The landing: "What do you want to explore?", the search, and the ways in. |
| `lib/web.ts` | The web: every map round one circle, with a line for each link. |
| `lib/web-graph.ts` | The web as a graph to explore (another way to look, beside the ring, chosen by the Ring / Network / Graph switch on the Web card): every map a dot, drawn towards the maps it links to, to pan, zoom, point at, pick and follow. Needs only `connections.json`. |
| `lib/web-network.ts` | The web as a network of themes (Network on the same switch): each ontology theme one node, sized by its maps and coloured by the role most of them have, with ribbons for the strongest links between themes. Ribbon widths leave out the hubs (maps linked to nearly every other map); the numbers count every link. A click opens a theme into a ring of its maps, names level and nudged apart, with the other themes round it; pointing at a map draws its links, and picking one opens the same panel as the graph. Escape steps back one thing at a time. Needs `connections.json` and the ontology's themes. |
| `lib/web-space.ts` | The web in three dimensions (3D on the same switch): each theme a soft ball of its maps floating in space, themes that share many links close together, ribbons between them. Drag to turn it, scroll or pinch to zoom; it turns slowly by itself until first touched. A tap flies in to a theme; pointing at a map draws a fine line to every map it links to, through the middle of the whole. Same panel, find box and Escape steps as the network. Drawn on a canvas with its own perspective, so nothing extra loads. |
| `lib/area-file.ts` | An area uploaded for a report: GeoJSON, KML or KMZ, or a zipped shapefile, brought to longitude and latitude (proj4, from its .prj) and thinned to fit a link. |
| `lib/area.ts` | An area for a report, drawn, uploaded (`area-file.ts`) or picked (the biosphere region, from `<portal>/boundaries/`): its corners clicked onto the map, dragged to adjust, its size and share of the study area beside its button, kept in the address (`area=`). Make the report opens the analysis panel at the right; the map moves over, and moving a corner counts the area again. |
| `ReportPage.astro`, `lib/report/` | The report on an area, `/ecoprofile/#area=…`: the template (`<portal>/reports/biodiversity-profile.md`) read and checked at build time (`template.ts`), filled in for the area in the browser (`render.ts`, counting with `shared/lib/area-count.ts`), its maps drawn on a hidden map (`snapshot.ts`). Three ways: its own page (paper, its maps drawn in, to print); the map's analysis panel (`embed=1`: docked at the right third of the map, dark, each section showing its layers on the live map, Save report at its foot); and `print=1`, the paper report made in a hidden frame for that Save report, drawn page by page into a PDF file (`lib/pdf.ts`, with modern-screenshot and jsPDF) and downloaded. The page's own Save as PDF makes the same file. Each target is a focus section that folds, read against a target the reader can change (`t=` in the address). |
| `lib/lens.ts` | The lens, put by (2026-09-28): left out of the build, `LENS = true` in `MapPage.astro` brings it back. |
| `page/boundaries.ts` | Boundaries ticked on and off from the Map view's fourth button (the study area and every file in the portal's `boundaries/` folders, as `config.boundaries`, opened as a dialog with a column for each folder): each outlined in the colour its `.qlr` gives it, else its own, unticked to take it off, and kept in the address. The ones ticked are listed in a column on the dialog's right in the order they're stacked: dragged to reorder, each with a brush button for its edge's colour (`bcolor=`), width and dashes (`bline=id:width:0or1`) and its fill (`bfill=id:rrggbb:opacity`), and a cross to take it off. Those on are keyed in the legend and on a saved picture. |
| `page/boundary-stats.ts`, `lib/area-stats.ts` | Boundary stats, beside Inspect: a boundary's (or a drawn or uploaded area's) furthest points and centre in BC Albers (outside BC, its UTM zone), area, perimeter, extents, elevations and mean slope, marked on the map, with Copy for a Markdown table. The portal's own boundaries are measured in the build at full detail; elevations are read in the browser from `terrain.pmtiles`. |
| `tools/` | Browser tests of the map, and the check that its modules load in order. |

`npm run check:data` checks every layer id in these files against the list, and
that every layer's files are in the bucket. The deploy runs it.

## Framing it in another site

`/map/?embed#layers=a,b&view=lng,lat,zoom` is the map alone, for an article or
a course page: a key to the layers, zoom, the credits and **Open full map**.
No landing search or tour, and the wheel or one finger scrolls the page it is
in (Ctrl/⌘ with the wheel, or two fingers, moves the map).

```html
<iframe src="https://<site>/map/?embed#layers=<id>&view=<lng>,<lat>,<zoom>"
  style="width:100%;aspect-ratio:16/10;border:0;border-radius:12px"
  loading="lazy" allow="fullscreen" title="<what the map shows>"></iframe>
```

To get the address: set the map up on the site, copy the address bar, and put
`?embed` before the `#`.

To leave parts out, add `&hide=` to `?embed`, naming any of `legend`, `zoom`,
`link` (**Open full map**) and `markers` (the dots, pins and names), with
commas between: `/map/?embed&hide=legend,markers#layers=…`. The credits always
show.

