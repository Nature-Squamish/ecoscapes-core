# The demo portal

A small portal to try EcoScapes with, and to start a new one from: the
Squamish valley, three openly licensed layers, one tour, one site, its own
colours and a placeholder logo.
The organisation, "Example Watershed Society", is made up.

```sh
PORTAL_DIR=portals/example npm run dev      # see it
PORTAL_DIR=portals/example npm run build    # build it
npm run portal -- check portals/example     # what it has and lacks
```

| File | What it is |
| --- | --- |
| `portal.md` | The area, the words, the brand, the org, the app's names, and which modules are switched off (EcoPLAN) |
| `boundaries.geojson` | The study area: a box round the valley |
| `layers.json`, `layers.built.json` | Three of Nature Squamish's openly licensed layers, copied as they are: true colour (Landsat), land cover (TerrAdapt-Cascadia) and protected areas (CPCAD). Copied rather than borrowed (`"from"`), so the example builds with no other portal beside it. Their files are on Nature Squamish's tile host; this portal builds and uploads none |
| `tiles-manifest.json` | The basemap's, terrain's and those three layers' files on the tile host |
| `themes.json` | The two headings those layers sit under |
| `places.json` | The three towns in the box, for the search |
| `ecotour/the-valley.md` | Its one tour |
| `ecosite/tantalus-range-01.md`, `ecosite/stories/tantalus-range.md` | Its one site: Nature Squamish's Tantalus Range post, copied as it is, with its panorama, pictures and phone clips in `media/` |
| `brand/logo.svg` | A placeholder logo, named by `portal.md`'s `brand: logo:` and shown wherever EcoScapes's would be |
| `brand/ecoscapes-logo.svg` | A placeholder for the emblem on the map |

Without `home.md`, `/` is the Map. Without `reports/` there are no
EcoProfiles. `connections.json` and the ontology are
optional, so its layers are listed without roles.

To make a portal of your own from this one, follow [docs/NEW-PORTAL.md](../../docs/NEW-PORTAL.md).
