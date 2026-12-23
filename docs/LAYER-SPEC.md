# Preparing map layers

A layer on an EcoScapes map is two files: a **GeoTIFF** (the data) and a
**QGIS style** (`.qlr`, how it looks and what it's called), with the same
name, in the folder for where it sits on the map. Put them in a portal's data
folder, run sync, and the layer is on the map. Nothing else to write.

## The folder

```
<data folder>/
  1 Mountain Landscapes/                   a part
    1.1 Physiography/                      a theme: a heading on the map
      1.1.1 Topography/                    a sub-theme
        elevation.tif                      a layer...
        elevation.qlr                      ...and its style
        landcover_1984.tif                 a layer through the years:
        landcover_1995.tif                   name_YEAR.tif, one file a year
        landcover_2024.tif
        landcover.qlr                      one style for all its years
  archive/                                 left out (so is any folder named archive)
```

- **Folders** are numbered and named: `1.1.1 Topography`. The number puts them
  in order on the map; the words are the heading. A portal needs at least one
  part, one theme and one sub-theme.
- **File names** are lower case, words joined by hyphens: `wildlife-collisions.tif`.
  The name is the layer's id: keep it once it's on the map (stories link to it).
- **Years:** `name_YEAR.tif`, four digits. One style, `name.qlr`, for them all.
- A name can be used only once in the whole folder.

## The GeoTIFF

- **One band.** Any projection (it's reprojected), any size.
- **No data set** (the band's NoData value), so places without data show nothing.
- **Categories or classes:** whole numbers, one per kind (1 Forest, 2 Wetland …).
- **Measurements** (an index, a probability, metres): any numbers.
- **A picture** (true colour): three bands, no style needed.
- **One grid for all of them, ideally.** The area reports count each layer's
  own pixels, at the area its authors give them (a 30 x 30 m pixel is
  0.09 ha), on the portal's counting grid: the projection, pixel size and
  pixel lattice of the first GeoTIFF sync counts, kept in `layers.index.json`
  (`count`). GeoTIFFs on that grid (as from one analysis) count exactly, and
  two layers count exactly together. One on another grid is fitted onto it
  (sync says so), and its counts can be a pixel off at its edges.

## The style (.qlr)

Style the GeoTIFF in QGIS, then **Layer → Save as Layer Definition File…**,
saved beside it with the same name. (A streamed layer's style is a vector
one: "A streamed layer", below.)

**Symbology** (Layer Properties → Symbology), one of:

| For | Render type | Then |
|---|---|---|
| Kinds of thing (land cover, ownership) | **Paletted/Unique values** | Classify, give each a colour and a **label** |
| Ordered classes (low → very high) | **Paletted/Unique values** | as above; add the keyword `kind: classes` (below) |
| Measurements shown in bands (elevation bands) | **Singleband pseudocolor**, interpolation **Discrete** | each band its colour and label (bands of one colour share an entry in the key) |
| Measurements shown as a smooth ramp | **Singleband pseudocolor**, interpolation **Linear** | choose the colours (not QGIS's grey) |

Every class needs a **label in words** ("Crown provincial", not "2"): it's
what the map's key and reports show.

**Opacity** (Transparency) is how strongly it shows on the map.

**Metadata** (Layer Properties → Metadata):

| Field | What the map does with it |
|---|---|
| **Title** | its name on the map ("Land ownership") |
| **Abstract** | the line about it, a sentence or two |
| **Rights** (Access tab), or Attribution | the credit ("BC Data Catalogue") |
| **Keywords** (optional), vocabulary `EcoScapes` | `kind: classes` for ordered classes; `concept: 3.1.2.3` where the portal uses an ontology |

## A streamed layer

Some layers can't be copied onto our map: their makers' terms let us show
them, not store them (Native Land Digital's territories), or they're kept by
a map service that's better read live (BC's WMS, GBIF's tiles). A streamed
layer is drawn from its makers' service each time a page shows it, and
nothing of it is built or uploaded. In place of the GeoTIFF, put two files in
its sub-theme folder: `<id>.stream.json`, saying where to fetch it, and
`<id>.qlr`, its words and colours.

### The formats

| `format` | What the service gives | Drawn as | Colours from |
|---|---|---|---|
| `geojson` (the default) | Shapes, in one answer (Native Land) | Shapes, each part filled and edged | The `.qlr` |
| `wms` | A map service's pictures (BC's openmaps) | Pictures | The `.qlr` (`"style": "sld"`), or the service's own style |
| `xyz` | Picture tiles, `{z}/{x}/{y}` (GBIF) | Pictures | The service (the `.qlr` gives the key) |
| `mvt` | Vector tiles (GBIF, BC's WMS as vector tiles) | Shapes | The `.qlr` |

Shapes (`geojson`, `mvt`) we colour ourselves: clicking a part in the map's
key shows it alone, and "what's here" names it. Pictures (`wms`, `xyz`) the
service draws: neither works for them.

### The .stream.json

```json
{
  "format": "geojson",
  "url": "https://native-land.ca/api/index.php?maps=territories&name={parts}&key={key}",
  "key": "NATIVE_LAND_KEY",
  "field": "Slug",
  "name": "Name",
  "together": true,
  "parts": [
    { "id": "stolo-treaty-association" },
    { "id": "skwxwu7mesh-uxwumixw", "label": "Squamish Nation", "colour": "#ff0000" }
  ],
  "link": "https://native-land.ca",
  "note": "Not official or legal boundaries. Each Nation is the steward of its own territory."
}
```

```json
{
  "format": "wms",
  "url": "https://openmaps.gov.bc.ca/geo/pub/wms",
  "layer": "pub:WHSE_FOREST_VEGETATION.BEC_BIOGEOCLIMATIC_POLY",
  "field": "ZONE",
  "style": "sld",
  "cache": 86400
}
```

| Key | For | What it is |
|---|---|---|
| `format` | all | `geojson`, `wms`, `xyz` or `mvt` (above) |
| `url` | all | The service's address. `geojson`: the address that answers with the shapes, `{parts}` where the parts' ids go (joined by commas) if it asks for them by name. `wms`: the service itself (the map asks for its pictures). `xyz`, `mvt`: a tile's address, with `{z}`, `{x}` and `{y}`, or `{bbox-epsg-3857}` for a service asked for a square (BC's WMS gives vector tiles that way). `{key}` where a key goes |
| `key` | any | The **name** of the setting that holds the key, never the key itself (sync refuses a file with a key written in). A stream with a key comes through the site's worker, which adds it |
| `layer` | `wms`, `mvt` | The service's layer (`pub:WHSE_...` on BC's), or the layer inside the vector tiles |
| `field` | `geojson`, `mvt`, `wms` with `sld` | The property that names each part (each kind) |
| `name` | `geojson` | The property a reader is shown for a shape (optional) |
| `geometry` | `geojson`, `mvt` | `polygon` (the default), `line` or `point` |
| `style` | `wms` | `sld`: drawn in the `.qlr`'s colours, by `field` (the colours are sent with each request, so keep to a few dozen parts). A name: that style of the service's. Left out: its default style |
| `filter` | `wms` | Only some of it: a CQL filter, as BC's GeoServer takes it (`ZONE IN ('CWH','MH')`) |
| `zoom` | tiled | `[least, most]`: where the service draws. Below the least, the layer shows nothing (BC's vector tiles start at 12) |
| `tileSize` | `wms`, `xyz` | 256 (the default) or 512 |
| `parts` | all | Its kinds, **bottom first** (the last is drawn on top), each with an `id` (its value in `field`), and a `label` and `colour` where the style doesn't give them. Left out, the style's categories, in their order. `geojson` ids go into an address: write them as the service's field has them (Native Land writes `ə` as `%c9%99`) |
| `cache` | any | Seconds browsers and Cloudflare may keep what comes back, **only where the service's terms allow it**. Left out, nothing is kept |
| `together` | all | `true` if its parts must always show together: the Map's legend lists them but has no "show only this", a link's `only=` is ignored, and a story's legend tag names the colour without picking it out. For Native Land's territories, which overlap: one shown alone would read as the whole. Left out, a part can be shown alone |
| `proxy` | tiled | `true` to come through the site even without a key: for a service that won't answer another site's pages |
| `link`, `note` | all | The makers' site, and what their terms ask to be said with the layer: shown in the map's key and credits |

### The .qlr

Load a sample of the service into QGIS (download its GeoJSON, or add the WMS
or vector tiles as a layer), style it **Categorized** on the `field`, each
part its colour and label, fill in its Metadata as for any layer (Title,
Abstract, Rights, keywords), and save it as a Layer Definition File. Its
colours and labels are matched to the parts by value; for pictures they make
the map's key. Only the style is read: what it points to on disk doesn't
matter, but don't load it from an address with the key in it.

### Keys, and the worker's daily limit

The key reaches only the site's worker and the dev server, never the pages.
Add it to the Pages project as a secret of the name `key` gives
([RUNNING-A-PORTAL.md](RUNNING-A-PORTAL.md), "Streamed layers"); in
`npm run dev` it's read from your shell or a `~/.config/ecoscapes/*.env` file
(`export NATIVE_LAND_KEY=...`).

Everything that comes through the worker counts towards Cloudflare's free
100,000 requests a day, with the map files. A `geojson` stream is one request
each time a page shows it. A tiled stream with a key (or `proxy`) is one a
tile, dozens a view: give it a `cache` if its terms allow, and watch the
count. A tiled stream without a key goes straight from the browser to the
service, and costs nothing.

### What it can't do yet

Charts and reports of a streamed layer aren't counted: a card's chart says
it's on its way, and a report says "data coming". It can't be in the Data
Sandbox, the lens doesn't show it, and it has no years.

## A vector layer

Shapes of your own (outlines, areas, lines, sightings) stay shapes. Put two
files in the sub-theme folder, `<id>.gpkg` (a GeoPackage, its first layer is
read) and `<id>.qlr`, saved from that layer in QGIS. Sync makes vector
PMTiles of it, `values/<id>.vector.pmtiles`, and uploads that.

| Style in QGIS | On the map |
|---|---|
| Single symbol, polygons | Outlines only, in the outline's colour (the fill's, where the outline is too dark to see) |
| Single symbol, lines or points | That colour |
| Categorized on a column | One colour a category; "all other values" is Other |
| Graduated on a number column | One colour a range |

The tiles keep only each shape's kind and a name (the first of `name`,
`commonName`, `scientificName`, `FIRE_YEAR`, `watershedID`, or the column a
`name: <column>` keyword names). No other column reaches the site. An empty
name or "NA" passes to the next.

The keyword `raster: yes` makes the layer a GeoTIFF on the counting grid
instead, built as any GeoTIFF is (charts and reports can then count it). It
suits areas; scattered points mostly vanish as a raster zooms out.

A vector layer has no years, isn't counted by charts or reports, and can't be
in the Data Sandbox. Crowded point layers drop points when zoomed out. One
that can't be read or built is listed and skipped; if it's already on the map,
it stays as it was.

## Checking

`npm run layer -- sync --dry-run` lists every layer it finds, and anything not
to this spec: a GeoTIFF without a style, a style it can't read, classes
without labels, a name used twice, a missing Title, Abstract or Rights, a
stream without parts or with its key written in.
`python3 shared/tools/qlr.py <folder>` checks the styles alone.

## An ontology (optional)

A portal can also have an ontology (a workbook of concepts and how they link)
and a documentation (Markdown, a chapter for each heading), as Nature
Squamish's has. Switch it on in portal.md:

```yaml
ontology:
  workbook: ontology/SCM-EcoScapes-Ontology_v2.0.xlsx
  documentation: ontology/EcoScapes_documentation_v2.0.md
```

and run `npm run ontology` whenever either changes. It writes
`ontology/ontology.json` (Home's graph, the web of connections, each layer's
role) and `themes.json` (each map heading's description, from the
documentation's chapter of the same number), and checks every layer's concept
is in the ontology. A layer's concept is its .qlr's `concept:` keyword, or its
sub-theme's number. Without `ontology:`, none of this applies.
