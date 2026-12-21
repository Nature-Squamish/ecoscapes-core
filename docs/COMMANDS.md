# npm commands

Every command in `package.json`, what it does, and when you'd run it. Run them
from the project folder. Anything after `--` is passed to the tool:
`npm run layer -- preview land-cover`.

Every command works on one portal's files: the core's `portals/example/`,
unless `PORTAL_DIR` names another folder. A real portal is a repo beside the
core: `PORTAL_DIR=../ecoscapes-portal-nature-squamish npm run dev`. A file
named on its own below (`layers.json`, `connections.json`) is in that folder.

## Working on the site

| Command | What it does |
| --- | --- |
| `npm run dev` | Run dev server at http://localhost:4321. Updates live as changes are made. Most of the tools below need it running. Map files not built on this Mac come from the portal's bucket (its `site:`'s `/map-files/`, or its tile `host:`); the server says which when it starts. http://localhost:4321/dev/portals/ lists every portal in `portals/` and opens each on its own dev server. |
| `npm run build` | Builds the site for the web, into `dist/`. |
| `npm run preview` | Serves the built site (`dist/`), to check it as it'll go out. Build first. |
| `npm run astro -- <command>` | Astro's own command line, for anything not covered here. |

## Servers: ports, sharing, stopping

**On another port.** Add `-- --port <number>` (both default to 4321):

```sh
npm run dev -- --port 4400
npm run preview -- --port 4331        # the Sandbox tests expect the preview on 4331
```

Add `--host` to reach it from a phone on the same wifi
(`npm run dev -- --host`); it prints the address to use, `http://192.168…:4321`.

**Sharing it (Cloudflare tunnel).** With a server running, in a second terminal:

```sh
cloudflared tunnel --url http://localhost:4321
```

After a few seconds it prints an address like `https://some-words.trycloudflare.com`.
Anyone can open that, phones included, until you stop it (Ctrl+C). It's a new
address every time. Use the port your server is on. The site already accepts
these addresses (`server.allowedHosts` in `astro.config.mjs`). For a quicker
page, share the preview rather than the dev server: `npm run build && npm run preview`,
then tunnel to the preview's port.

**One already running.** Astro keeps one dev server (and one preview) per
project. If one is already running, perhaps started from another terminal or
by another tool, `npm run dev` says "Dev server already running at …" and sends you
to it, and that one keeps the settings it started with: after a change to
`astro.config.mjs` or `shared/tools/portal-files.mjs`, stop it and start
again. `npx astro dev status` says whether one is running and where;
`npx astro dev stop` (or `npx astro preview stop`) stops it.

**Stopping them.** Ctrl+C in the terminal that started it. If you've lost
that terminal:

```sh
lsof -nP -iTCP -sTCP:LISTEN | grep -E 'node|cloudflared'   # what's running, and on which port
lsof -ti tcp:4321 | xargs kill                              # whatever is on port 4321
pkill -f "astro dev"                                        # every dev server
pkill -f "astro preview"                                    # every preview server
pkill cloudflared                                           # every tunnel
```

If one won't stop, use the same command with `kill -9` (or `pkill -9 -f …`).
Starting a server when 4321 is taken is fine too: Astro moves to the next free
port (4322, …) and says which.

## Checking

| Command | What it does |
| --- | --- |
| `npm run check` | Checks the Map page's modules still load in the order they must (`map/tools/check-page-order.mjs`), then runs Astro's type check over the whole site. |
| `npm run portal -- check` | What the portal folder has and lacks, against the list of what a portal can have (`shared/portal-files.json`): each file, which part of the site needs it, whether it can be read, and so which parts the site will have. Give a folder to check another: `npm run portal -- check ../portal-biosphere`. Exits 1 if something required is missing or broken (`shared/tools/portal.py`). |
| `npm run check:data` | Before a deploy (the deploy runs it): every check in one place (`npm run layer -- check`). Every layer id agrees across the files that name it and its files are in the bucket (`shared/tools/check-data.mjs`); the Map's modules run in order; every menu place a layer names exists; every story card's `{#id}` is in the ontology, and still named as it was when last accepted (a warning until `npm run layer -- check --accept`); each module that's on has what it needs; and no story's phone clips are of cards it no longer has (a warning: every build copies them). Exits 1 if anything must be fixed. |
| `npm run check:docs` | The documentation against the code (`shared/tools/docs.py`): every link works, every command in the docs exists and every command is in them, `FILES.md` is up to date, and nothing personal is committed (emails, home folders, names on your own list). A release stops if it fails. |
| `npm run docs:files` | Writes `docs/FILES.md` from the line at the top of each file. Run it after adding, moving or removing a file. |
| `npm run test:sandbox` | Plays through the Data Sandbox in a real browser (every example, sharing, downloads) and reports anything that breaks (`data-sandbox/tools/test-sandbox.mjs`). Needs `npm run build && npm run preview` running in another terminal. Add `-- --browser webkit` to try Safari's engine. |
| `npm run bench:sandbox` | Times the Sandbox through the same steps every run, to tell whether a change made it faster or slower (`data-sandbox/tools/bench-sandbox.mjs`). Needs the preview running, as above. |

## Releases

| Command | What it does |
| --- | --- |
| `npm run release -- minor` | Makes a release of the core (`shared/tools/release.py`), from `main`: checks and builds the example portal, raises `shared/content/version.json` (`patch` for fixes, `minor` for new things, `major` when a portal must change something), writes the notes at the top of `CHANGELOG.md`, asks, then tags `vX.Y.Z` and pushes `main`, the tag and `stable`. GitHub's release Action then rebuilds every portal on `stable`. `--dry-run` does everything but change anything. See `docs/RELEASES.md`. |

## Narration

| Command | What it does |
| --- | --- |
| `npm run narrate -- <story.md>` | Draft clips in a computer voice, one for each card of a story, from its own words, and each card's `audio:` line (`shared/tools/narrate.py`; [CONTENT.md](CONTENT.md), Narration). Only cards whose words changed are made again; `--check` lists them, `--force` makes all, `--voice` picks a macOS voice, `--cmd` runs another voice. Each card's captions are timed from its clip (`cues:`, needs ffmpeg); `--cues` only does that, for clips made by hand, and makes none. The Story Director uses `--json` (how each clip stands) and `--folder`. Your own recordings need no command (CONTENT.md, Narration). |
| `npm run narrate -- <story.md>` with `<clip>.vtt` beside a clip | Takes that card's captions and their times from the subtitle file (CONTENT.md, Narration). |
| `npm run narrate -- --tour map` | The Map’s audio tour, a clip a stop, into `public/media/help/`. `--tour story` does the same for a story’s tour in Explore view, and `--tour read` for the one in Story view. Run all three after changing the words in `shared/lib/help-stops.mjs`; `--check` lists what’s out of date. |

## Map layers and data

How to prepare a layer is [LAYER-SPEC.md](LAYER-SPEC.md).

| Command | What it does |
| --- | --- |
| `npm run layer -- sync` | The portal's data folder to the map: builds what's new or changed, uploads it (asks first) and writes `layers.index.json`, which you commit. |
| `npm run layer -- sync --dry-run` | Looks and changes nothing: every layer found, what would be built, and anything not to the spec. |
| `npm run layer -- sync --no-upload` | Builds without sending, to look in `npm run dev` first. `--rebuild <layer>` builds one again; `--yes` doesn't ask. |
| `npm run layer -- check` | Every check before a deploy (the same as `npm run check:data`). `--accept` records the ontology's names for the stories' concepts as they are now. |
| `npm run layer -- preview <layer>` | A picture of a layer as it was built, in its own colours. `--no-open` just writes it. |
| `npm run layer -- accuracy <layer>` | Its map files against the GeoTIFFs, pixel by pixel. No layer: every one. |
| `npm run layer -- upload <file>` | A base map, terrain or outlines file in `public/tiles/` to the bucket (asks first), recorded in `layers.index.json`: `npm run layer -- upload terrain.pmtiles`. |
| `npm run layers` | The layers app, in the browser at http://localhost:4410 (`shared/tools/layers-app/`): *Look first* (`sync --dry-run`), *Sync* (which stops at the upload question until you click *Go ahead*) and *Check everything*, with the layers listed under their headings. It lists the portal repos beside the core; `-- --portal <folder>` opens on one (a portal repo's `bash layers.sh` does that for you). |
| `npm run ontology` | For a portal with an ontology: the workbook and documentation into `ontology/ontology.json` and `themes.json`, and every layer's concept checked against them. |
| `npm run build:basemap` | Cuts the study area out of the Protomaps world map, for the base map (`shared/tools/extract-basemap.py`): the portal's `limit` (portal.md) and the margin round it, or `--bbox W,S,E,N`. Give a new one a new file name. |
| `python3 shared/tools/extract-names.py` | The portal's `map-names.json`, for the Map view's names: peaks with their heights and glaciers from the base map, small lakes, meadows, waterfalls and huts from OpenStreetMap, valleys and passes from the Canadian Geographical Names Data Base, inside the portal's `limit`, plus any `valleys` in places.json. Run again after a new base map. |
| `npm run build:terrain` | Cuts the study area's heights out of the world elevation data, for the 3D terrain (`shared/tools/extract-terrain.py`): the same box as the base map. |
| `python3 shared/tools/build-outlines.py` | The portal's outlines (`outlines.json`) from its vector data, into `public/tiles/outlines/`. |

## Media

All three need `npm run dev` running. Don't edit site files while they film:
the dev server reloads the page and the run stops partway.

| Command | What it does |
| --- | --- |
| `npm run render:story -- <story>` | Films a story's cards as short upright clips, to use elsewhere (`shared/tools/render-story.mjs`): each card's flight in and its hold (years or slow turn), into `renders/<portal>/<story>/` in the core, which no page reads and git ignores. `<story>` is a story's folder name, or `home` for Home's own. Cards unchanged since they were last filmed are left alone, and the clips of cards no longer in the story are deleted; `--only 1,2,5` films just those steps, `--force` films everything again. |
| `npm run render:backdrop` | Films the slow turn behind Home's first two screens (`shared/tools/render-backdrop.mjs`): Home's opening map turning once round, fading to the next layer every 5 seconds, a loop. Into `<portal>/home/backdrop.*`. Options: `--layers a,b,c`, `--hold 5` (seconds a layer), `--speed 2` (degrees a second; slower makes a longer, bigger film). Film it again after the map's look or the layers change. |
| `npm run hero` | Makes each site's still by cutting a flat photo out of its 360° panorama at the angle the post asks for (`site/tools/hero.mjs`). `-- <name>` for one site. It also runs by itself in dev when a site.md changes. |
