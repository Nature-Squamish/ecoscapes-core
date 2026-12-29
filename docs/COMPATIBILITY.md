# Keeping portals working when the core changes

Every portal on `stable` rebuilds with each release of the core. This is what
a portal relies on, what counts as breaking it, and how to change the core
without breaking anyone. Releasing is [RELEASES.md](RELEASES.md); working on the
core is [DEVELOPING.md](DEVELOPING.md).

## In short

- A portal touches the core in a few places only: **the contract** below.
  Keep those stable and every portal keeps working.
- A change that makes a portal have to change something is **breaking**: it's
  a `major` release, with what to do in the notes. Better: change it so it
  isn't breaking (keep the old way working, add a default).
- Nothing a release does can take a site down: a portal whose build fails
  keeps its last good deployment. But a failed build means that portal didn't
  get the release, so **check every portal's deploy after a release**.

## The contract: what a portal relies on

| Surface | Where it's defined | What a portal relies on |
| --- | --- | --- |
| **Its files** | `shared/portal-files.json` | Which files a portal can have, which are required, and the default for each optional one |
| **`portal.md`'s settings** | `src/content.config.ts` (the `portal` schema), explained in `portals/example/portal.md` | Each setting's name, what it takes, and its default |
| **File formats** | `layers.index.json` and `layers.json` (`shared/layers-file.mjs`, `shared/tools/layer_sync.py`), `themes.json`, `places.json`, `connections.json`, `outlines.json`, `targets.json`, `reports/*.md` | The keys each file has and what they mean |
| **Story, tour and site files** | [CONTENT.md](CONTENT.md), `shared/story/parse.ts`, the `locations` schema in `src/content.config.ts` | The markdown format: headings, card settings, `{#id}` tags, frontmatter fields |
| **Media** | `shared/media.mjs` | `<portal>/media/` served at `/media/`, at the same paths; each story's folder, `<portal>/story/<name>/`, at `/media/stories/<name>/` |
| **Map files** | `shared/tiles.mjs`, `shared/lib/paths.ts`, `shared/tools/layer.py upload` | Where each file sits in the bucket (`<folder>/values/`, `<folder>/outlines/`, basemap and terrain at the top), `/map-files/`, the `TILES` binding |
| **Addresses** | `src/pages/`, `shared/modules.mjs` (what `/` is), `astro.config.mjs` (redirects) | `/` (`home/home.md`, else `story/home/eagle-home.md`, else the Map), `/map/`, `/story/<name>/` (and `/story/<name>/<level>/`), `/galleries/`, `/ecoprofile/#area=…`, `/data-sandbox/`: printed on QR codes and shared in links |
| **Sandbox setups** | `shared/lib/share.ts` (`Saved`), `shared/lib/setups.ts` | Links and QR codes to a setup (`#z=`, `#m=`), setups saved in a visitor's browser, and downloaded setups files all keep opening |
| **The build** | `build.sh` (in each portal), `package.json` | `npm ci`, `npm run check:data`, `npm run build` with `PORTAL_DIR`; output in `dist/`; `requirements.txt` for the check |
| **The tools' commands** | `package.json`, [COMMANDS.md](COMMANDS.md) | `npm run layer -- <step>`, `npm run portal -- check`, and their options, as the guides tell people to type them |

Anything else in the core (how a page is built inside, the CSS, the code's
modules) can change freely, as long as these behave the same.

## What's breaking, and what isn't

| Breaking (`major`) | Not breaking (`minor` or `patch`) |
| --- | --- |
| Renaming or removing a `portal.md` setting | A new setting with a default |
| Changing what a setting takes (a string becomes a list) | Accepting more than before (a string or a list) |
| Making an optional file required | A new optional file, with a default |
| Renaming or moving a portal file | Reading a file from a new place as well as the old |
| Changing a file format's keys or meaning | New optional keys |
| A story-format change that makes existing stories read differently or fail | New card settings that old stories don't use |
| Removing or moving a page address without a redirect | A new page; a moved page with a redirect from the old address |
| Moving map files in the bucket (they'd have to be uploaded again) | New kinds of map file beside the old |
| A new required environment variable or binding in the Pages project | A new optional one |
| A step portals' `build.sh` must change for | A change only inside the core's build |
| A new Node or Python version portals' Pages projects must set | Supporting a newer one as well |

When in doubt, it's breaking.

## Changing something without breaking anyone

Most breaking changes can be made in two steps instead:

1. **Add the new way beside the old, in a `minor` release.** Read both the
   old setting and the new one (the new wins), and have `portal check` (and
   the build's log) warn where the old one is still used, saying what to
   write instead. The release notes say what's changing and by when.
2. **Take the old way out in the next `major` release,** once every portal
   we know of has moved.

For a page address: keep a redirect from the old address for good (QR codes
are printed on posts in the landscape). The old addresses from before the
module names (`/stories/`, `/posts/`, `/sandbox/`, `/map/report/`, `/home/`)
are the example: `astro.config.mjs` and `shared/tools/cloudflare-redirects.mjs`.

For a file format: have the code read both shapes for a release, and have the
tool that writes the file (sync, say) write the new shape, so portals move as
their files are next written.

## A breaking release

When it can't be avoided:

1. Release it as `major` (`npm run release -- major`).
2. Before releasing, put what every portal must do at the top of the notes:
   edit `CHANGELOG.md`'s new section after the release writes it, or put it in
   a commit message's first line ("BREAKING: `portal.md` `bear:` is now
   `animal:`; rename it").
3. Before the release, pin every portal that hasn't changed yet to the last
   version (`"core": "v2.4.0"` in its `core.json`), so the release doesn't
   rebuild it into a failure; or make the change in each portal first, if the
   core can read both.
4. After it, move each portal back to `stable` as it's updated.

## Before every release

- `npm run release -- <part> --dry-run` checks and builds the **example**
  portal. The example doesn't use everything: Home, the ontology and the
  connections web, the WordPress header, reports and Data Sandbox are only in
  Nature Squamish's portal. So also build Nature Squamish's with the core
  you're about to release:

  ```sh
  cd ../ecoscapes-portal-nature-squamish && CORE_DIR=../ecoscapes-core bash build.sh && cd -
  ```

  and any other portal the change could reach.
- Or push `main` first and look at the portals' previews: every portal with
  `"preview": "main"` builds its next preview with it (push its `dev`, or
  *Retry deployment* on its latest preview).

## After every release

The release Action's log lists each portal's deploy hook with `HTTP 200`;
that only means the build was started. Then check each portal's new deploy
in Cloudflare (its Pages project, *Deployments*): it should succeed, and its
log should say the new version. The core version at the foot of its pages says
the same once it's live.

A deploy that failed: its log says why ([RUNNING-A-PORTAL.md](RUNNING-A-PORTAL.md#when-something-goes-wrong)).
The site is still on its last good deployment, on the old core. Fix the core
(a `patch` release), or pin that portal to the last version until it's fixed.

## Coming

- **Every portal checked before a release.** A `portals.json` in the core
  listing every portal repo, and `npm run release` cloning each, running its
  data check and build with the new core, and stopping if any fails. Until
  then, the manual checks above.
- **Deprecation warnings in `portal check`** for old settings, as the first
  two-step change needs them.
