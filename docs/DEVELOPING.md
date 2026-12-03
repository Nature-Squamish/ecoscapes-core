# Working on the core

How to change the code every portal shares, try it against real portals, and
get it out. How the pieces fit is [ARCHITECTURE.md](ARCHITECTURE.md); releasing
is [RELEASES.md](RELEASES.md); every command is in [COMMANDS.md](COMMANDS.md);
every file in [FILES.md](FILES.md).

## Your Mac

Every EcoScapes repo side by side, so a portal is always `../ecoscapes-portal-<id>`
from the core:

```
~/Programming/EcoScapes/
  ecoscapes-core/                      the code (this repo)
  ecoscapes-portal-nature-squamish/    a portal
  ecoscapes-portal-demo/               the template portal
  ecoscapes-portal-<id>/               any other you work on
```

Setting up (once): step 1 of [NEW-PORTAL.md](NEW-PORTAL.md). In each repo,
sign commits with your GitHub noreply address, not a private email:

```sh
git config user.email "<id>+<login>@users.noreply.github.com"
```

## Running it

```sh
npm run dev                                                  # the example portal (portals/example)
PORTAL_DIR=../ecoscapes-portal-nature-squamish npm run dev   # a real one
```

http://localhost:4321. Pages reload as you save, in the core or the portal.

**Every portal at once:** http://localhost:4321/dev/portals/ (dev only, never
built) lists the portals in the core's `portals/` folder, each in its own
colours with what it has: modules, tours, sites, layers, where its map files
are. *Open* starts that portal on a dev server of its own (ports 4331 up) and
takes you there; they stop when the main one does. For showing how one core
makes several portals.

**Map files in dev.** A file in `public/tiles/` is served from there (a layer
you've just built shows before it's uploaded); any other comes from the
portal's bucket, through its `site:`'s `/map-files/` or its `host:`. The dev
server says which when it starts. See
[ARCHITECTURE.md](ARCHITECTURE.md#in-development).

**Media in dev** comes straight from the portal's story folders (`ecotour/<tour>/`, `home/`, `ecosite/<tour>/`) and any `media/` folder.

## Branches and the flow of work

| Branch | What it is |
| --- | --- |
| `dev` | Where work happens. Push freely |
| `main` | Ready to release. Portals whose `preview` is `main` build their previews from it |
| `stable` | The last release. Moved only by `npm run release` |
| `vX.Y.Z` tags | Each release. Never moved or deleted |

```sh
git checkout dev
# … work, commit …
git push
# ready:
git checkout main && git merge dev && git push && git checkout dev
```

To release what's on `main`: the steps at the top of [RELEASES.md](RELEASES.md).

## Before merging into `main`

```sh
npm run check                                               # page modules in order, then Astro's type check
npm run check:data                                          # the example portal's data
PORTAL_DIR=../ecoscapes-portal-nature-squamish npm run check:data
cd ../ecoscapes-portal-nature-squamish && CORE_DIR=../ecoscapes-core bash build.sh && cd -
```

The last builds a real portal with your core exactly as Cloudflare would.
`npm run check`'s type check has no errors: keep it that way.

To see a real portal's preview built with your work before a release, push
`main`: every portal with `"preview": "main"` builds its next preview with it
(push its `dev`, or *Retry deployment* on its latest preview).

## The rules that keep portals safe

What portals rely on, what counts as breaking them, and how to change
something in two steps instead: [COMPATIBILITY.md](COMPATIBILITY.md). Read it
before changing a setting, a portal file, a file format or an address.

- **No organisation's content in the core.** Not its words, layers, media,
  logo or address. If code needs something that differs by portal, it's a
  setting in `portal.md` or a file in the portal, with a default
  (`shared/portal-files.json`) so other portals still build.
- **Every portal file is read through `PORTAL_DIR`:** `@portal/<file>` in site
  code, `portalPath()` in Node tools (`shared/portal-dir.mjs`), `PORTAL` in
  Python (`shared/tools/portal.py`). Never a portal's own path
  (`portals/nature-squamish/...`, `../ecoscapes-portal-.../`) in code.
- **A new optional file** goes in `shared/portal-files.json` with what it's
  for and its default. A new required one is a breaking change (a `major`
  release) and needs saying in the notes.
- **A new `portal.md` setting** goes in its schema in `src/content.config.ts`,
  with a default, and in the demo portal's `portal.md` with a comment.
- **Change the demo twice.** `portals/example/` in the core and the
  `ecoscapes-portal-demo` repo are the same portal (but for the repo's README,
  CONTRIBUTING, `core.json` and scripts): change the demo repo, then copy it with
  `rsync -a --delete --exclude .git --exclude .core --exclude .gitignore --exclude README.md --exclude CONTRIBUTING.md --exclude core.json --exclude build.sh --exclude layers.sh --exclude docs ../ecoscapes-portal-demo/ portals/example/`.
- **No secrets or machine paths** in any repo: tokens in
  `~/.config/ecoscapes/<id>.env` and Cloudflare/GitHub settings; data folders
  in `~/.config/ecoscapes/sources.json`.

## How a build finds things

| Piece | File |
| --- | --- |
| Which portal | `shared/portal-dir.mjs` (`PORTAL_DIR`, default `portals/example`) |
| A portal file, or its default | `shared/tools/portal-files.mjs` (the `@portal/` imports) |
| `portal.md`'s settings, checked | `src/content.config.ts` (the `portal` collection) |
| Which modules are on | `shared/modules.mjs` |
| The brand | `shared/brand/brand.mjs` |
| Where map files are | `shared/tiles.mjs`; in pages, `shared/lib/paths.ts` (`tile()`) |
| The `/map-files/` worker | `shared/tools/tiles-worker.mjs` (writes `_worker.js`, `_routes.json`) |
| Map files in dev | `shared/tools/dev-tiles.mjs` |
| Portal media | `shared/media.mjs`, `shared/tools/portal-media.mjs` |
| Redirects from old addresses | `astro.config.mjs`, `shared/tools/cloudflare-redirects.mjs` |
| The offline cache | `public/sw.js`, stamped by `shared/tools/sw-version.mjs` |
| The `/dev/portals/` page | `shared/tools/dev-portals.mjs` |
| Releases | `shared/tools/release.py`, `.github/workflows/release.yml` |
