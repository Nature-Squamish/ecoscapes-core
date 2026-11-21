# Changelog

Every release of the EcoScapes core, newest first (shared/tools/release.py).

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

