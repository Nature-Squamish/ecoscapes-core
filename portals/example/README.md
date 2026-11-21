# EcoScapes Portal – Demo

A small, working EcoScapes portal, and **the template every new portal starts
from**. The Squamish valley, three openly licensed layers, one tour, one site,
its own colours and a placeholder logo. The organisation, "Example Watershed
Society", is made up.

A portal repo holds **no code**: only one organisation's settings, words,
stories, sites, layers, brand and media. The site is built by the
[EcoScapes core](https://github.com/Nature-Squamish/ecoscapes-core), at the
version `core.json` names, with this folder as its portal.

## Start a new portal from this one

1. On GitHub, **Use this template**, then **Create a new repository**: owner
   the organisation's GitHub, name `ecoscapes-portal-<id>`, private.
2. Follow the core's guide, **[docs/NEW-PORTAL.md](https://github.com/Nature-Squamish/ecoscapes-core/blob/main/docs/NEW-PORTAL.md)**,
   from start to finish: accounts, the area, the look, the bucket, the layers,
   the content, Cloudflare Pages, and the domain.

## See it on your Mac

With the core cloned beside this folder:

```sh
cd ../ecoscapes-core
PORTAL_DIR=../ecoscapes-portal-demo npm run dev            # http://localhost:4321
PORTAL_DIR=../ecoscapes-portal-demo npm run portal -- check
cd ../ecoscapes-portal-demo && CORE_DIR=../ecoscapes-core bash build.sh   # the real build
```

## Making your own layers

A layer is one map of data, made from a GeoTIFF. The core's layers app takes
each one from GeoTIFF to the map a step at a time (inspect, build, verify,
preview, upload), showing everything it does as it does it:

```sh
bash layers.sh          # opens http://localhost:4410 on this portal
```

It uses the EcoScapes core beside this folder (`../ecoscapes-core`), or fetches
its own copy into `.core/`, and tells you what your Mac is missing before it
starts. Once, before your first layer:

1. **The tools:** `brew install node@22 gdal pmtiles`, then the core's Python
   packages (`layers.sh` says the command).
2. **Your GeoTIFFs:** name their folder in `portal.md` (`data: source: My-Data`);
   the app's folder line says where it is on your Mac.
3. **Your bucket and token:** an R2 bucket on your Cloudflare, named in
   `portal.md`'s `tiles: bucket:`, and an API token in
   `~/.config/ecoscapes/<id>.env`, so uploads go to your account.
4. **The menu:** `themes.json`, the headings your layers are listed under.

Then add a layer (*What's changed?* lists GeoTIFFs that aren't layers yet),
finish its words and colours in `layers.json`, build it, look at it, upload
it, and commit `layers.json`, `layers.built.json` and `tiles-manifest.json`.

The whole of it, step by step, is in the core's guide:
[docs/NEW-PORTAL.md](https://github.com/Nature-Squamish/ecoscapes-core/blob/main/docs/NEW-PORTAL.md),
steps 6 to 8.

## What's in it

| File | What it is |
| --- | --- |
| `portal.md` | The area, the words, the brand, the org, the app's names, and which modules are switched off (EcoPLAN) |
| `boundaries.geojson` | The study area: a box round the valley |
| `layers.json`, `layers.built.json` | Three of Nature Squamish's openly licensed layers, copied as they are: true colour (Landsat), land cover (TerrAdapt-Cascadia) and protected areas (CPCAD). Copied rather than borrowed (`"from"`), so the example builds with no other portal beside it. Their files are in Nature Squamish's R2 bucket; this portal builds and uploads none |
| `tiles-manifest.json` | The basemap's, terrain's and those three layers' files in the bucket |
| `themes.json` | The two headings those layers sit under |
| `places.json` | The three towns in the box, for the search |
| `ecotour/the-valley.md` | Its one tour |
| `ecosite/tantalus-range-01.md`, `ecosite/stories/tantalus-range.md` | Its one site: Nature Squamish's Tantalus Range post, copied as it is, with its panorama, pictures and phone clips in `media/` |
| `brand/logo.svg` | A placeholder logo, named by `portal.md`'s `brand: logo:` and shown wherever EcoScapes's would be |
| `brand/ecoscapes-logo.svg` | A placeholder for the emblem on the map |
| `media/` | The post's panorama, pictures and phone clips, served at `/media/` |
| `core.json` | Which core builds it: `stable` (the latest release) for the live site, `main` for previews |
| `build.sh` | What Cloudflare Pages runs: fetches the core and builds this portal into `.core/dist` |
| `layers.sh` | Opens the core's layers app on this portal, to make its layers |

Without `home.md`, `/` is the Map. Without `reports/` there are no
EcoProfiles. EcoPLAN is switched off in `portal.md`. `connections.json` and
the ontology are optional, so its layers are listed without roles.

The core keeps a copy of this portal in `portals/example/`, for its own
checks and as the default in `npm run dev`. Change both together.
