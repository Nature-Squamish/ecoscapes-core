# Changelog

Every release of the EcoScapes core, newest first (shared/tools/release.py).

## v2.5.2 (2026-11-25)

- **New, for the people who edit a portal:** the demo portal, which new portals start from, has a contributing guide, `CONTRIBUTING.md`. It covers making a branch, opening a pull request into `dev`, checking the preview, and the mistakes that stop a build (a `map:` line naming a file instead of a layer id, `chart: yes` on a card with no map). GitHub shows it as a tab beside the README. An existing portal can copy it from the demo and change the names and addresses to its own. How: docs/NEW-PORTAL.md, step 3.
- Nothing changes on any portal's site, and no portal has to do anything.

## v2.5.1 (2026-11-25)

- **Bug fix:** in a story, a closer look's card near the edge of the screen no longer jumps into view when the map stops moving. It's held on the screen on the way there.
- **Security:** packages the build uses are updated, for 29 security alerts. Nothing changes on any portal, and no portal has to do anything.

## v2.5.0 (2026-11-25)

- **Bug fixes:** Fixed documentation issues and type check bugs. On phones, Home's menu opens its submenus, and a link into its story (such as `/#s-1-1`) goes to that card instead of staying at the start.
- **Home's WordPress header** (Nature Squamish only): the map portal's link in the menu opens the portal's own Map, in the same tab, and the phone menu now has the Map too. The search icon is hidden, as it did nothing there; its space is kept, so the menu lines up with the WordPress pages. Nothing to do.
- **New, optional:** choose when search engines may list your portal. Add `search-engines: true` to `portal.md` and the first page, the Map, the tours and EcoPLAN can be found by search. Without it nothing changes: those pages ask not to be listed, as before. Tours with `listed: no`, the Director and the report are never listed; field sites always can be. How: docs/NEW-PORTAL.md, the settings table.
- **New, optional:** a portal can open on its flagship story. Name a tour `ecotour/home.md` and it becomes the first page, at `/` and `/home`. Without one, the portal opens on the Map, as before. Phones can't play a tour, so there they're offered the Map too. If you already have a tour named `ecotour/home.md`, it becomes your first page: rename it if you don't want that. A portal with its own `home.md` is unchanged. How: docs/NEW-PORTAL.md, "Your first page".

## v2.4.1 (2026-11-25)

- The releases guide says how to write a release's notes by hand: put them in a file and add `--notes` to the release command.
- Nothing changes on any portal, and no portal has to do anything.

## v2.4.0 (2026-11-23)

- Layers are made one way: sync, from a data folder of GeoTIFFs and QGIS styles. The older layer commands (`new`, `build`, `style`, `fill` and the rest), `layers.built.json`, `tiles-manifest.json` and borrowing layers are gone. Every portal in use is on sync and needs no change; a portal from before it needs one sync first (docs/LAYER-SPEC.md).
- `npm run layer -- upload` sends a base map, terrain or outlines file on any portal, and records it in `layers.index.json`.
- The bug list is now this repo's issues. `/bugs` goes to the first page.
- `npm run check:docs` checks the documentation against the code, and that nothing personal is committed. Every release runs it, and GitHub does on every push.
- The guides are rewritten for sync; `docs/FILES.md` is written from the code; CONTRIBUTING.md says how to make a change.

## v2.3.1 (2026-11-23)

- The example portal's satellite credit
- The example portal on the sharper base map
- The example portal's layers by sync, in a folder of their own; a new README; the new-portal guide's layers steps are sync; field sites have their own guide (docs/SITES.md)
- sync sends only files this portal built: one of the same name from another portal on the same Mac (or a missing one) is built again first

## v2.3.0 (2026-11-23)

- The protected areas layer is named in portal.md (protected:); the Sandbox's examples are the portal's (sandbox-presets.json); reports read two-measure classes written Low X/Med Y
- sync uploads a few files at once, tries each three times, and saves the index as each lands
- A layer may be called landcover (the base map's own is renamed); bands of one colour share a key entry; Home's documentation is the one portal.md's ontology: names
- sync reads each GeoTIFF through before building it, so Drive for desktop has fetched it all (it can hand over a file still downloading, which GDAL reads as corrupt part way)
- sync saves the index after each layer it builds, so a long run stopped part way keeps what it built
- The layers app is a face on sync: Look first (sync --dry-run), Sync (asks before uploading, then writes layers.index.json), Check everything; the layers listed from the index under their headings, each with whether it's in the bucket, its picture and its accuracy check. The step-by-step buttons and run records go (layer-runs/ gives way to the index's git history)
- sync: opens a GeoTIFF only to tell a picture (no style) by its bands, so a dry run over a Drive folder fetches nothing; a folder name's ' (1)' (Drive for desktop's mark for two folders of one name) isn't part of the heading
- The ontology as a portal's choice: portal.md ontology: (workbook, documentation) and npm run ontology, which writes ontology/ontology.json and the map headings' descriptions (themes.json, by chapter number) and checks the layers' concepts; with it on, sync gives a layer without a concept keyword its sub-theme's; the data check warns of a concept the ontology lacks
- Pages read a synced portal's layers.index.json: its layers, with layers.json's changes by id (sandbox, words, groups, role, hide, order), its headings (themes.json now only their descriptions), and what's in its bucket (the map files' version); a portal without an index reads layers.json as before, unchanged. layers.json optional; the data check and portal check read the index too; the old layer commands say to use sync on a synced portal
- layer sync: a portal's data folder (GeoTIFF + .qlr in part/theme/sub-theme folders) to the map; lists what's not to the spec, builds what's new or its GeoTIFF changed, re-reads a changed style without building, uploads what the bucket hasn't got (asks), and writes <portal>/layers.index.json (layers and headings). Build makes its output folder before the area sample
- Layer styles from QGIS: shared/tools/qlr.py reads a .qlr (name, line, credit, concept, colours, labels, opacity), says what's missing, and fills in empty metadata; docs/LAYER-SPEC.md, how to prepare a layer (a GeoTIFF and a .qlr in its part/theme/sub-theme folder)

## v2.2.3 (2026-11-20)

- The version line moves to the bottom right-hand corner, smaller and without its band: Version, Build and Updated (the day the site was built); the commit rides along unseen (data-commit). README's Deploying says how portals deploy now
- Example portal README: making your own layers (as the demo's)

## v2.2.2 (2026-11-20)

- Layers app opens any portal folder: the core's portals/, the portal repos beside the core, or --portal (a portal repo's layers.sh); docs for making layers from a portal repo
- Docs: COMPATIBILITY (what portals rely on, what's breaking, changing things in two steps, checks before and after a release), linked from README, ARCHITECTURE, RELEASES and DEVELOPING

## v2.2.1 (2026-11-20)

- Docs: every new portal needs its deploy hook; making it and its secret in one go from Terminal
- Docs: the portal plan, deploy proposal and layer simplification plan taken out (done; ARCHITECTURE and RELEASES say how it works)

## v2.2.0 (2026-11-20)

- Docs for the two-repo setup: docs/README.md (which to read), ARCHITECTURE (how core, portals, Cloudflare, R2 and GitHub fit), NEW-PORTAL rewritten start to finish (template repo to go-live), RUNNING-A-PORTAL (everyday changes, watching, tokens, troubleshooting), RELEASES, DEVELOPING; FILES, COMMANDS and the READMEs brought up to date; PORTAL-PLAN and PORTAL-DEPLOY marked as history
- Data check runs where there are no GeoTIFFs (a deploy): an unknown data source is no data folder, which only the commands that read GeoTIFFs stop on
- Releases: npm run release -- patch|minor|major (checks and builds the example, raises version.json, writes CHANGELOG.md, tags vX.Y.Z, moves stable to it); the tag's Action makes the GitHub Release and calls every DEPLOY_HOOK_ secret. Example portal reads Nature Squamish's bucket (no personal tile host), site: the demo's address
- npm run dev reads map files it hasn't got locally from the portal's bucket (tiles: host, or site:'s /map-files/), a byte range at a time; portal.md site: (the canonical address, PUBLIC_SITE_URL optional) and its tiles: and data: in the schema
- Docs: no machine Drive paths or personal emails in examples
- Map files served by the site itself when portal.md's tiles: names a bucket and no host: the build adds _worker.js and _routes.json, answering /map-files/ from the R2 bucket bound as TILES (ranges, HEAD, ETags), so a portal needs no domain; host: (a custom domain on the bucket) still reads from there, without the worker. Service worker keeps tiles by address prefix. NEW-PORTAL steps 2, 6 and 12 rewritten for it and for portal repos
- EcoScapes Core: the code every portal shares, with the example portal (from ecoscapes-posts dev at 10baea0, fresh history)

