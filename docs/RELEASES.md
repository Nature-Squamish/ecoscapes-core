# Releases: getting core changes to every portal

How a change to the core reaches the portals, safely and all at once. How the
pieces fit is in [ARCHITECTURE.md](ARCHITECTURE.md); working on the core is
[DEVELOPING.md](DEVELOPING.md).

## Making a release, start to finish

From the core's folder, with your work committed and pushed on `dev`.
If the portals have content to go with it, merge each portal's `dev` into
its `main` first: the release rebuilds every portal from its `main` straight
away, and Pages builds one at a time, so content merged after the release
goes live a build later (the site shows the new version without it until then).

```sh
# 1. Bring main up to date, with what's on dev
git checkout main && git pull
git merge dev
git log --oneline "$(git describe --tags --abbrev=0)"..main    # what's going out

# 2. Write the notes, in a file outside the repo: a list, no heading, no names
touch ~/notes.md && open -e ~/notes.md          # clear out last time's

# 3. Try it: every check and the build, and the notes as they'll read. Changes nothing
npm run release -- patch --notes ~/notes.md --dry-run

# 4. Release: asks first. On y, every portal on stable rebuilds
npm run release -- patch --notes ~/notes.md

# 5. Look: the Release action is green on GitHub, and each site shows the new version

# 6. Bring the release back to dev
git checkout dev && git merge main && git push
```

`patch`, `minor` or `major`: see [which part goes up](#which-part-goes-up).
Keep the `--` after `release`: it passes the options on to the tool. Without
`--notes`, the notes are the commits' first lines ([the notes](#the-notes)).

## How it fits together

```
core:   dev ──merge──► main ──npm run release──► tag v2.3.0 + stable ──► GitHub Action
                                                                          ├─ GitHub Release (the notes)
                                                                          └─ every DEPLOY_HOOK_ secret called
portals:  core.json "stable"   → rebuilds now, with v2.3.0
          core.json "v2.2.0"   → rebuilds, still on v2.2.0 (moves when its core.json is changed)
          core.json "main"     → rebuilds with whatever main has
          previews ("preview": "main") → every branch but main, on main's core
```

## Channels: what a portal follows

`core.json`'s `core` says which core a portal's **live site** is built with:

| `core` | Builds with | For |
| --- | --- | --- |
| `stable` | The latest release (the `stable` branch, moved by each release) | Every portal, normally |
| `v2.3.0` | That release, until `core.json` is changed | A portal that has to hold back (a big event, a change it isn't ready for) |
| `main` | Everything merged, released or not | Only while setting a portal up, or the demo if it's meant to show what's coming |

`preview` (optional) is the core for **preview builds**: every branch of the
portal repo but `main`. `"preview": "main"` lets a portal try what's coming on
its `dev` branch's preview address before it's released.

## The release in detail

### Which part goes up

| Part | When | Example |
| --- | --- | --- |
| `patch` | Fixes only; nothing a portal would notice but the fix | 2.3.0 → 2.3.1 |
| `minor` | New things; no portal has to change anything | 2.3.0 → 2.4.0 |
| `major` | A portal has to change something to keep working (a renamed setting, a moved file). Say what, in the notes | 2.3.0 → 3.0.0 |

### What it does

`npm run release` (`shared/tools/release.py`), in order:

1. Checks it's on `main`, nothing uncommitted, up to date with GitHub, and
   that there's something since the last release.
2. Checks the example portal (`portal check`, `layer check`) and the
   documentation (`check:docs`), and builds the portal.
   Anything failing stops it; nothing has changed yet.
3. Shows the new version (and `build`, up by one) and the notes: yours, with
   `--notes`, or every commit since the last release, by its first line.
   `--dry-run` stops here.
4. Asks. Then writes `shared/content/version.json` and the top of
   `CHANGELOG.md`, commits `Release vX.Y.Z`, tags `vX.Y.Z`, and pushes `main`,
   the tag, and `stable` moved up to it.

Then on GitHub, the tag starts `.github/workflows/release.yml`
(*Actions*, *Release*):

1. A **GitHub Release** for the tag, with its notes from `CHANGELOG.md`
   (*Releases*, on the repo's page).
2. Every repository secret whose name starts `DEPLOY_HOOK_` is called: each
   is one portal's Cloudflare deploy hook, so each portal rebuilds. The
   Action's log lists each with its answer (`HTTP 200`). `HTTP 304` means that
   portal has a build under way already, which may have the old core: it's
   asked again every 20 seconds until it's taken (up to 15 minutes). One that
   fails marks the run failed, after trying the rest.

Afterwards, check each portal's new deploy in Cloudflare (its log says
`version 2.4.0`), and the core version at the foot of its pages.

### Breaking changes

A change that makes a portal have to change something is `major`, and most
can be made in two non-breaking steps instead. What counts, how, and the
checks before and after every release (including building Nature Squamish's
portal, which uses more than the example does): [COMPATIBILITY.md](COMPATIBILITY.md).

### The notes

They go at the top of `CHANGELOG.md`, in the tag and on the GitHub Release. Write
them for someone running a portal: what they'll notice, and anything they have
to do.

- **Your own**, in a file: `--notes ~/notes.md`. A markdown list, a line a
  change; the tool adds the heading (`## v2.4.0 (date)`). Keep the file
  outside the repo: inside it, it counts as an uncommitted change and stops
  the release. No names or emails: the check for them is made before the
  notes are added, so it doesn't read them.
- **The commits' first lines**, without `--notes`. So make each one say what
  changed: "The map's search finds landmarks too", not "fix search".

## Adding a portal to releases

**Once for every new portal** (step 13 of [NEW-PORTAL.md](NEW-PORTAL.md)).
Without its hook, a portal on `stable` isn't rebuilt by a release; it only
picks up the new core on its next push. From Terminal, both halves at once:

```sh
source ~/.config/ecoscapes/<id>.env
P=ecoscapes-portal-<id>        # the Pages project
API="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/pages/projects/$P/deploy_hooks"
H=$(curl -s -X POST -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  "$API" --data '{"name":"core release","branch":"main"}' | python3 -c "import json,sys; print(json.load(sys.stdin)['result']['hook_id'])")
printf '%s' "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/$H" \
  | gh secret set DEPLOY_HOOK_<ID> -R Nature-Squamish/ecoscapes-core
gh secret list -R Nature-Squamish/ecoscapes-core       # DEPLOY_HOOK_<ID> is there
```

The hook's address is never shown. `<ID>` is the portal's id in upper case
with underscores: `DEPLOY_HOOK_BIOSPHERE`.

Or by hand:

1. The portal's Pages project: *Settings*, *Builds*, *Deploy hooks*, *Add
   deploy hook*: name `core release`, branch `main`. Copy the URL.
2. The core repo: *Settings*, *Secrets and variables*, *Actions*, *New
   repository secret*: `DEPLOY_HOOK_<ID>` (`DEPLOY_HOOK_NATURE_SQUAMISH`,
   `DEPLOY_HOOK_DEMO`), the URL as its value. Or:
   `gh secret set DEPLOY_HOOK_<ID> -R Nature-Squamish/ecoscapes-core`.

A portal on its own Cloudflare account works the same: the hook is just an
address. A deploy hook can start a build by anyone who has it, so keep it
only in that secret. If one leaks, delete it in the Pages project and add a
new one.

To take a portal out of releases, delete its secret.

## Holding a portal back, and moving it on

To hold one portal on a version while the others move on, pin it, in its
`core.json`:

```json
{ "repo": "Nature-Squamish/ecoscapes-core", "core": "v2.3.0", "preview": "stable" }
```

`"preview": "stable"` lets its `dev` preview show the latest release, to try
before moving. When it's ready, change `core` back to `stable` (or to the new
tag), push its `main`, and it rebuilds.

## Something wrong with a release

**A portal broke after a release.** Quickest: pin that portal to the
previous version (`"core": "v2.3.0"`) and push its `main`; it rebuilds on the
old core in two or three minutes. Or roll the site back in Cloudflare without
building: its Pages project, *Deployments*, the last good one, *Rollback to
this deployment*.

**Every portal broke.** Roll each back in Cloudflare as above, then fix
forward: the fix on `dev`, merged into `main`, and `npm run release --
patch`. Don't move or delete a tag that's been released: portals may be
pinned to it.

**The Action failed.** *Actions*, *Release*, the run: each step's log says
why. A deploy hook answering 404 has been deleted in its Pages project: make
a new one and update the secret. To run it again without a new release: the
run's *Re-run jobs*, or *Run workflow* on `main`, which only rebuilds the
portals. (For v2.16.9 and before, only *Run workflow*: *Re-run jobs* stops at
the release already being there.)

**The release stopped half way on your Mac.** If it stopped before asking,
nothing changed. If a push failed after the commit and tag were made:
`git push origin main vX.Y.Z` and `git push origin vX.Y.Z^{commit}:refs/heads/stable`.

## Hotfix: a fix for the live portals now

A fix that can't wait for what's on `main`:

```sh
git checkout -b hotfix stable          # from the last release, not main
# … the fix, committed …
git checkout main && git merge hotfix  # main gets it too
npm run release -- patch               # released from main
```

If `main` has things that mustn't go out yet, don't release from it: make the
fix on `hotfix`, release by hand from there (`version.json`, `CHANGELOG.md`,
commit, `git tag -a vX.Y.Z`, push the tag and `HEAD:refs/heads/stable`), then
merge `hotfix` into `main`.

## What's not done yet

- A release doesn't open a pull request on portals pinned to an older
  version: move them by hand.
- The checks on GitHub (`.github/workflows/checks.yml`) don't stop a merge: look
  that they passed.
