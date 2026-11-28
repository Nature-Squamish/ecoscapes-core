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
saved beside it with the same name.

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

## Checking

`npm run layer -- sync --dry-run` lists every layer it finds, and anything not
to this spec: a GeoTIFF without a style, a style it can't read, classes
without labels, a name used twice, a missing Title, Abstract or Rights.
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
