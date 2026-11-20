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

Without `home.md`, `/` is the Map. Without `reports/` there are no
EcoProfiles. EcoPLAN is switched off in `portal.md`. `connections.json` and
the ontology are optional, so its layers are listed without roles.

The core keeps a copy of this portal in `portals/example/`, for its own
checks and as the default in `npm run dev`. Change both together.
