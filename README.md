# EcoScapes

**Maps and stories of a landscape, for the people who live in it.**

EcoScapes is an open platform for sharing what's known about a place: its
habitat, its wildlife, what's changing and what's protected. An organisation
brings its map data and its stories, and gets a fast, interactive website that
works on a laptop, a phone, or a trail with no signal.

It's built and looked after by [Nature Squamish](https://naturesquamish.ca), for
the Sea-to-Sky region of British Columbia, and made so that other regions can
run their own.

[**See the demo**](https://ecoscapes-portal-demo.pages.dev) ·
[Deploy your own](#deploy-your-own-portal) ·
[Documentation](docs/README.md) ·
[Changelog](CHANGELOG.md)

![The EcoScapes map, showing where resilient ecosystems and critical habitat overlap](docs/images/map.jpg)

## What you get

Each organisation's EcoScapes site is called a **portal**. Every portal has the
Map. The rest are modules you can switch on or leave out.

| | |
| --- | --- |
| **The Map** | Every data layer, with search, a key, years to play through, 3D terrain and area measurement |
| **Home** | A scrolling story of your landscape, told over its maps |
| **Stories** | Guided stories that fly from place to place, with a built-in editor. One can be the portal's first page. Any can be a field site, for a QR code on a post: it opens on a 360° photo and asks for a repeat photo at its end |
| **EcoProfiles** | A report on any area someone draws on the map, measured against conservation targets |
| **Data Sandbox** | Weigh layers against each other and see where fits best - Currently in BETA |

![Data Sandbox, weighing layers to find the strongest places for nature](docs/images/data-sandbox.jpg)

## How it fits together

The code lives in one place and each organisation's content lives in its own.
That way everyone gets improvements, and nobody has to merge code.

| Repo | What it is |
| --- | --- |
| **`ecoscapes-core`** (this one) | All of the code, and the documentation. No organisation's content |
| [**`ecoscapes-portal-demo`**](https://github.com/Nature-Squamish/ecoscapes-portal-demo) | A small working portal, and the template for new ones |
| **`ecoscapes-portal-<name>`** | One organisation's portal: its settings, words, map layers, stories, photos and branding |

```
 your portal repo  ──push──►  Cloudflare Pages  ──►  your website
 (content only)                     │   ▲
                       fetches the  │   │  reads map files
                       core's code  ▼   │
                         ecoscapes-core    Cloudflare R2 bucket
```

When you push to a portal, Cloudflare fetches the core, builds the site and
publishes it. When a new version of the core is released, every portal
following releases rebuilds itself. The finished site is static: there's no
server or database to look after.

More detail in [Architecture](docs/ARCHITECTURE.md).

## Try it on your computer

You'll need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/Nature-Squamish/ecoscapes-core.git
cd ecoscapes-core
npm install
npm run dev
```

Open <http://localhost:4321>. You'll see the demo portal that comes with the
code.

To work on another portal, clone it beside the core and name it:

```sh
PORTAL_DIR=../ecoscapes-portal-<name> npm run dev
```

## Deploy your own portal

### What you'll need

| | Why | Cost |
| --- | --- | --- |
| A **GitHub** organisation | Holds your portal's repo | Free |
| A **Cloudflare** account | Hosts the site (Pages) and the map files (R2) | Free to start: 10 GB of map files and 100,000 map requests a day |
| Your **study area** | A boundary, as GeoJSON or a shapefile | |
| Your **map data** | GeoTIFFs styled in QGIS. You can launch without any and add them later | |
| Your **look** | A logo (SVG), colours and a font | |
| A **domain** (optional) | Otherwise your site is at `<name>.pages.dev` | |

On the computer where layers are made: Node.js 22.12+, Python 3, GDAL and the
`pmtiles` tool.

### The steps

1. **Make your repo.** Open the
   [demo portal](https://github.com/Nature-Squamish/ecoscapes-portal-demo) and
   choose **Use this template**. Name it `ecoscapes-portal-<name>`.
2. **Make it yours.** Edit `portal.md` (your area, words, colours and
   contacts) and replace `boundaries.geojson` and the logo.
3. **Make a bucket.** Create an R2 bucket in Cloudflare for your map files,
   then cut and upload your base map.
4. **Add your layers.** Put each GeoTIFF and its QGIS style in a numbered
   folder and run sync. See [Preparing map layers](docs/LAYER-SPEC.md).
5. **Deploy.** Connect the repo to Cloudflare Pages, with build command
   `bash build.sh` and output folder `.core/dist`, and bind the bucket as
   `TILES`.
6. **Join the releases**, so your portal picks up new versions by itself.

From accounts to a live site with no layers takes about an hour. The full
walkthrough, with every command, is **[Setting up a new portal](docs/NEW-PORTAL.md)**.

> While this repo is private, Cloudflare also needs a token to read it
> (`CORE_TOKEN`). The walkthrough explains how to make one.

## Documentation

| I want to… | Read |
| --- | --- |
| Set up a portal, start to finish | [Setting up a new portal](docs/NEW-PORTAL.md) |
| Look after one day to day | [Running a portal](docs/RUNNING-A-PORTAL.md) |
| Prepare map data | [Preparing map layers](docs/LAYER-SPEC.md) |
| Write stories and tours | [Writing content](docs/CONTENT.md) |
| Make a field site, with a QR code and panorama | [Field sites](docs/SITES.md) |
| Understand how it works | [Architecture](docs/ARCHITECTURE.md) |
| Work on the code | [Developing](docs/DEVELOPING.md) |
| Release a new version | [Releases](docs/RELEASES.md) |

Everything else is listed in the [documentation index](docs/README.md).

## What's in this repo

| Folder | What's there |
| --- | --- |
| `map/` | The Map |
| `portal/` | Home, and the page that tells every story |
| `director/` | The Story Director, where stories are written |
| `site/` | The field site add-on to a story |
| `ecoprofile/` `data-sandbox/` | The modules |
| `shared/` | Code used by more than one part, and the command-line tools (`shared/tools/`) |
| `portals/example/` | A copy of the demo portal, for trying things out and for tests |
| `src/pages/` | One short file per web address |
| `docs/` | The documentation |

It's built with [Astro](https://astro.build),
[MapLibre GL JS](https://maplibre.org) and [PMTiles](https://protomaps.com).
The layer tools are written in Python and use [GDAL](https://gdal.org).

## Contributing

Found a bug, or have an idea? Please
[open an issue](https://github.com/Nature-Squamish/ecoscapes-core/issues). If
you'd like to change the code, start with
[CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

The code is open source under the [MIT licence](LICENSE), © 2026 Nature
Squamish: use it, change it and share it, keeping the copyright notice. The map
data isn't part of it: it belongs to its sources, credited on each layer, and
each portal's own words, pictures and data are its own.

Some interface icons are from [Lucide](https://lucide.dev), under the
[ISC licence](https://lucide.dev/license): © Lucide Contributors 2022 (icons
from Feather © 2013-2022 Cole Bemis). Each one is marked where it's used.

## Credits

EcoScapes is a [Nature Squamish](https://naturesquamish.ca) project. The base
map is from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors,
by way of [Protomaps](https://protomaps.com).
