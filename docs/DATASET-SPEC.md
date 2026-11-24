# Dataset Spec

> **Replaced by [LAYER-SPEC.md](LAYER-SPEC.md)** (November 2026): a layer is now a
> GeoTIFF and a `.qlr`, with no row in `layers.json`. Kept for portals not yet
> on sync.

THis specification outlines how geospatial dataset destined for the EcoScapes platform should be prodiveded in order to minimise manual work. It is written for both dataset managers and those working on the development of EcoScapes.

The first piece of code to touch a new dataset is layer.py (`shared/tools/layer.py`).

*Version 0.1, 16 November 2026.

## In short

Each tmime a new layer is created using GIS tools with the view to it landing on EcoScapes, the following should be added to a checklist:

One layer on the map is created from...

1. **One GeoTIFF** (or one per year for time series data), with a stable, plain name.
2. **One style file** with the same name: QGIS `.qml` (or ArcGIS `.lyrx`, not both).
   Real colours, and a plain text label for every class or step.
3. **One row in layer.json**: its name, a short descriptor, credit info, units,
   and whether higher is better or worse.
4. **In the right folder**, numbered for its place in the map's menu (`3.3.4_…`) as per the ontology.

Boundaries and other shapes go as GeoPackage (`.gpkg`) rather than shapefile and are currently manually created (as of this spec version).

---

## 1. Where files go

Everything goes in the shared EcoScapes Google drive in the **EcoScapes-Zenodo** folder. Nested folders follow the ontology format:

```
3.0_Ecological-Connectivity/
  3.3_wildlife-focal-species/
    3.3.4_short-range-riparian/
      western_toad.tif
```

- **The folder's number places the layer in the map's menu.** `3.3.4_…` puts it under
  *Wildlife focal species › Small-range riparian valley dwellers*. The text after
  the number can be anything; only the number is read.
- **Put each file in a sub-theme folder** (three numbers: `3.3.4`), not straight in
  a theme folder (`3.3`). A file in `3.3_…` has a theme but no sub-theme, so it has
  no place in the menu yet.
- **A new theme or sub-theme** has to be added to the map's menu
  (`<portal>/themes.json`) before layers in it have a place.

The menu today:

| Theme | Sub-themes |
| --- | --- |
| 1.1 Physiography | 1.1.1 Geology · 1.1.2 Topography · 1.1.3 Landscape · 1.1.4 Climate · 1.1.5 Hydrology |
| 1.2 Biogeography | 1.2.1 Terrestrial ecosystems · 1.2.2 Inland water ecosystems |
| 1.3 Human geography | 1.3.1 Land-based stewardship · 1.3.2 Colonial settlement · 1.3.3 Land governance |
| 2.1 Conservation opportunities | 2.1.1 Protected and conserved areas · 2.1.2 Habitat restoration · 2.1.3 Habitat protection · 2.1.4 Climate refugia · 2.1.5 Ecosystem functions · 2.1.6 Riparian area networks |
| 2.2 Biodiversity values | 2.2.1 Ecosystems · 2.2.2 Ecosystem health · 2.2.3 Species at risk |
| 2.3 Biodiversity threats | 2.3.1 Human footprint · 2.3.2 Natural hazard processes |
| 2.4 Biodiversity consequences | 2.4.1 Biogeoclimatic range shifts |
| 3.1 Ecological networks | 3.1.1 Habitat core areas · 3.1.2 Functional ecological corridors |
| 3.2 Resistance to movement | 3.2.1 Land surface · 3.2.2 Human settlement · 3.2.3 Linear infrastructure |
| 3.3 Wildlife focal species | 3.3.1 Wildland explorers · 3.3.2 Medium-range montane forest dwellers · 3.3.3 Short-range montane forest dwellers · 3.3.4 Small-range riparian valley dwellers |

Style files can sit beside their GeoTIFF or in a section's `…_map_symbology`
folder (as `3.0_map_symbology/QGIS_QLR/` does now). Either is found by layer.py.

## 2. Raster data: GeoTIFF

Almost every layer is a raster: a grid of values, drawn and counted on the map.

| Case | What to do | Why |
| --- | --- | --- |
| **Bands** | One band, one layer per file. | Each file becomes one layer. |
| **Values** | The real values (a class code, a score, a distance), not colours. | The map colours them from the style, and the Data Sandbox and area reports count them. A picture can't be counted. |
| **No data** | Set a no-data value in the file, one no real pixel has (3.4e+38 is fine). | Otherwise "no data" is drawn and counted as a value, often 0. |
| **Classes** | Whole numbers (1, 2, 3…), each with a name (§4). | |
| **Projection** | Any. BC Albers (EPSG:3005) is what we have now. | The tool reprojects. |
| **Resolution** | As made (30 m now). | The map shows about 24 m a pixel at its closest. |
| **Extent** | Anything. Only the part inside the study area is used. | |
| **File name** | Plain and lasting: lower case, words joined by `_`, no spaces: `pacific_fisher_habitat.tif`. | The name ties the file to its layer, its style and its row in the sheet. **Renaming a file later breaks that tie**, so say when you do. |

### Layers with years

Name each year's file the same, with the year at the end after one `_`:

```
grizzly_habitat_1990.tif
grizzly_habitat_1995.tif
grizzly_habitat_2020.tif
```

These become one layer with a year slider. All years share one style (named
without the year, §3) and one row in the sheet. A year added later
(`grizzly_habitat_2025.tif`) is spotted as a new year of the same layer (`layer.py
changes` lists it), then added to the layer and built.

Keep the years' values comparable (same classes, same scale), since one colour
key is used for every year.

## 3. Styles: one file per layer

A style says how a layer looks: its colours and the words in its key.

- **One style per layer**, in **QGIS `.qml`**. ArcGIS `.lyrx` works too, if that's
  where it's made, but **send one or the other, not both**: two copies drift apart
  and then nobody knows which is right.
- **Named exactly as its GeoTIFF**: `western_toad.tif.qml` or `western_toad.qml`.
  A layer with years: `grizzly_habitat.qml`, without the year. A style named even
  slightly differently isn't found (`fisher_habitat.qml` for
  `pacific_fisher_habitat_*.tif`): the tool lists near names for someone to check,
  but won't guess.
- **Real colours.** QGIS's default black-to-white ramp isn't a style; the tool now
  ignores it and uses placeholder colours. Choose colours that read on a satellite
  picture and a dark map.

What it holds depends on the kind of layer:

| Kind of layer | In QGIS | It must have |
| --- | --- | --- |
| **Classes** (land cover, IUCN category: each value a different thing) | *Paletted/Unique values* | Every value in the data, each with a colour and a **label in words**: "Old forest", not "3". |
| **Steps** (a score shown in bands: Low to High) | *Singleband pseudocolor*, interpolation **Discrete** | Each step's top value, its colour and its label: "High", or "0.52 – 1". |
| **Smooth** (a score shown as a gradient) | *Singleband pseudocolor*, interpolation **Linear** | Colour stops from the data's real lowest value to its highest. |

The labels become the map's key, so write them for a reader, not for GIS.

## 4. Class names, if not in the style

For a class layer, the names can come from the style (best), or from either of:

- **The GeoTIFF's attribute table** (`.tif.vat.dbf`), with a value field and a
  name field.
- **A lookup table** in a `LUTs` folder: a CSV whose first column is the value,
  then a name column (headed `name`, `label`, `class`, `type` or `description`) and,
  optionally, a colour column (`colour` or `hex`, as `#2a7f3e`). Give its file the
  layer's code if it has one (`T11a`), so it's matched to the right GeoTIFF.

**Give names in one place only.** Today, where they disagree, the attribute table's
names beat the style's, and the style's colours beat the lookup's: easy to get
wrong, so don't rely on it.

## 5. The layer sheet

**In the documentation's Metadata, for now (19 Nov).** Each concept's Metadata
table already has a *Layer Name* row. Write the GeoTIFF's file name there
exactly (`western_toad.tif`; for a layer with years, `_Year` or `{year}` where
the year goes: `wolverine_habitat_Year.tif`), and `npm run layer -- fill`
ties the file to that section's concept by it, with no guessing. Case, the
extension and `_` against `-` don't matter. An old name there
(`CompHabCores` for `composite-habitat-cores.tif`) still works, by a guess
from the folder and words, and `fill` says it guessed. The section's heading
should be the concept's name in the ontology, as the two are matched by name.

The sheet below was the first idea, and may still replace this:

What a file can't say goes in **one sheet for every layer**, a row each. These are
the things that today have to be written in by hand after each layer is made.

| Column | What | Example |
| --- | --- | --- |
| `file` | The GeoTIFF's name. For years, `{year}` where the year goes. | `pacific_fisher_habitat_{year}.tif` |
| `name` | The layer's name on the map and in its key. | Pacific fisher habitat |
| `about` | One plain sentence on what it shows. | Where fishers find the older, connected forest they hunt and den in. |
| `credit` | Whose data it is. | Nature Squamish |
| `units` | What a value is. | index 0–1 · hectares · metres |
| `higher_is` | Is a higher value `better` or `worse` for nature? (For the Data Sandbox.) | better |
| `on_map` | `yes`, or `no` for a file that only feeds into another layer. | yes |
| `notes` | Anything else: a caveat, a source, a date. | Modelled from 2020 VRI. |

Proposed: a spreadsheet `layers.xlsx` (or `layers.csv`) at the top of
EcoScapes-Zenodo. **The tool doesn't read it yet**; once the columns are agreed,
it will, and new layers will need almost nothing written by hand. (A Google Sheet
works for writing it, but has to be downloaded as .xlsx or .csv into the folder:
Drive for desktop doesn't hand Google Sheets over as data.)

## 6. Supporting files

Files that only feed into another layer (HabCoreArea and HabCoreDistance into
habitat cores; the 0/1 IUCN_protection behind the IUCN categories) are fine to
keep in the Drive. Mark them `on_map: no` in the sheet, or put them in a
subfolder named `_inputs`, so nobody wonders if they're missing from the map.

## 7. Vector data: GeoPackage

A few layers are better as shapes than as a grid: boundaries, the study area,
named places, trails.

- **GeoPackage (`.gpkg`) rather than shapefile.** One file instead of four to seven
  that must travel together; full field names (shapefile cuts them to 10
  characters); no text-encoding trouble. QGIS and ArcGIS both read and write it.
- **One layer per file** where possible, named as rasters are.
- **Say which field holds each shape's name or class**, in the sheet's `notes`.
- **A style** as for rasters (`.qml` with the same name), if its look matters.

*The tool doesn't make vector layers yet: the outlines on the site now were made by
hand. Say when a vector layer is coming and it'll be added.*

## 8. When data changes

- **Replace the file under the same name.** The tool notices a GeoTIFF or style has
  changed (`layer.py changes`) and builds the layer again.
- **A new file**: same rules as above; it's listed as new the next time `changes` runs.
- **Renaming or moving a file**: say so. The layer still points at the old name.
- **A change that changes the values** (new classes, a new scale): say so, so the
  key can be checked as well as the map rebuilt.

---

## Today's data against this spec

From the Drive on 16 November 2026, for a start:

| What | Files | To do |
| --- | --- | --- |
| Style named differently | `pacific_fisher_habitat_*.tif` (style: `fisher_habitat`) | Rename the style `pacific_fisher_habitat.qml` |
| Style is QGIS's grey default | `northwest_salamander`, `pacific_tree_frog`, `western_toad` | Colours, like the other riparian species |
| No style | `beaver`, `common_garter_snake`, `long_toed_salamander`, `mink`, `northern_red_legged_frog` | A style each (or one shared, copied and renamed) |
| No style, maybe not for the map | `IUCN_protection`, `nonCPCAD_protection`, `HabCoreArea`, `HabCoreDistance` | `on_map`: yes or no? |
| Theme folder, no sub-theme | `3.3_wildlife-focal-speceis/forest_ecosystem_habitat_*.tif` | Into a sub-theme folder, or a new sub-theme. (And the folder name's spelling: *species*.) |
| Year after a double `_` | `wolverine_habitat__1990.tif` … | Works; one `_` would be tidier |
| Both `.qml` and `.lyrx` | Every style in `3.0_map_symbology` | Agree on one |
| No name, about or credit for any new layer | All 36 | The layer sheet |
