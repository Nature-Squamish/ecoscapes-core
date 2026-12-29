# Running a portal

Day-to-day work on a portal once it's live, and what to do when something goes
wrong. Setting one up is [NEW-PORTAL.md](NEW-PORTAL.md); how the pieces fit is
[ARCHITECTURE.md](ARCHITECTURE.md).

Throughout, commands run in the core's folder, with the portal named once per
Terminal window:

```sh
cd ~/Programming/EcoScapes/ecoscapes-core
git checkout main && git pull         # the core as released (or stable: git checkout stable)
export PORTAL_DIR=../ecoscapes-portal-<id>
```

## The everyday loop

1. In the portal repo, on `dev`: make the change.
2. Look at it: `npm run dev` (in the core's folder), http://localhost:4321.
3. Check it: `npm run check:data`.
4. Commit and push `dev`. Cloudflare builds a preview at
   `dev.ecoscapes-portal-<id>.pages.dev`: look at it there too.
5. Merge into `main` and push: that's live in two or three minutes.

```sh
cd ../ecoscapes-portal-<id>
git checkout dev && git add -A && git commit -m "What changed" && git push
git checkout main && git merge dev && git push && git checkout dev
```

## What to do for each kind of change

| Change | Do | Goes live when |
| --- | --- | --- |
| Words in `portal.md`, a tour, a site, `home/home.md` | Edit, look in dev, commit | The portal's `main` is pushed |
| Which page `/` opens on | Name a tour `home` (its folder `story/home/`, its file `eagle-home.md`) to open on it; rename or remove it to open on the Map. A tour's old name stops being its address, so say if it's been shared. Its photos move with its folder | `main` is pushed |
| A layer's name, description, credit or colours | Change its `.qlr` in QGIS, then `npm run layer -- sync`; commit `layers.index.json` | `main` is pushed |
| A layer's search words, role or place in the list | Edit `layers.json`, commit | `main` is pushed |
| A new or changed GeoTIFF | Put it in the data folder ([LAYER-SPEC.md](LAYER-SPEC.md)), `npm run layer -- sync --dry-run` to look, then `npm run layer -- sync`; commit `layers.index.json` | Uploaded files: at once in the bucket; the site asks for them once the index is committed and `main` pushed |
| Photos, a panorama, a video | Into `$PORTAL_DIR/media/` (each under 25 MB); a panorama through `site/tools/prepare-pano.sh` | `main` is pushed |
| A site (a story at a post) | In the Story Director, open the story, switch on Site, set up its opening, then Download and copy the folder's files into `story/<name>/`; or Save to portal in `npm run dev` | `main` is pushed |
| The logo, colours, font | `portal.md` `brand:` and `brand/` | `main` is pushed |
| Switch a module off or on | `portal.md` `modules:` | `main` is pushed |
| A new version of the core | Nothing: portals on `stable` rebuild by themselves ([RELEASES.md](RELEASES.md)) | The release |

Always, before an upload:

```sh
source ~/.config/ecoscapes/<id>.env
npx wrangler r2 bucket list           # their buckets: you're on the right account
```

A replaced file is live as soon as it's sent, while the site still has the old
index: commit and push `layers.index.json` straight away, or its colours and
numbers may be wrong. `npm run check:data` also warns of recordings no story
plays, which are published all the same.

## Keeping an eye on it

| What | Where | When |
| --- | --- | --- |
| Deploys, and their logs | Cloudflare, the Pages project, *Deployments* | After each push or release |
| Map requests (the worker) | The Pages project, *Metrics* (Functions requests) | Weekly at first, if the tiles have no domain: the free plan stops at 100,000 a day |
| Bucket size | *R2*, the bucket, *Metrics* | Now and then: the free plan has 10 GB |
| Photos waiting | `<site>/galleries/review/` | A few times a week, if `photos:` has `review: true` |
| `CORE_TOKEN` expiry | Your diary; GitHub, *Settings*, *Developer settings*, *Fine-grained tokens* | A week before it expires |
| Who can get in | Their GitHub organisation's *People*; Cloudflare *Manage Account*, *Members* | Twice a year |

**If map requests get near 100,000 a day:** give the tiles a domain (step 14
of [NEW-PORTAL.md](NEW-PORTAL.md)), or move their Cloudflare to Workers Paid
($5 a month, 10 million a month).

## Streamed layers

A streamed layer (a `.stream.json` in the data folder: LAYER-SPEC.md, "A
streamed layer") is fetched through the site's worker at `/streams/<id>`,
which adds the service's key. The build says which keys it needs
(`streamed layers at /streams/: ... (NATIVE_LAND_KEY)`). For each, once:

1. The Pages project, *Settings*, *Variables and Secrets*, *Add*, type *Secret*: the name the build gave (`NATIVE_LAND_KEY`), the key as its value. Or: `npx wrangler pages secret put NATIVE_LAND_KEY --project-name <project>`.
2. Deploy again (a secret only reaches a new deployment).

Until it's set, the layer just doesn't draw, and `/streams/<id>` says which
secret is missing. The key is never in the repo or the built site. Nothing
streamed is kept unless its `cache` says so (only where the service's terms
allow: Native Land's don't).

Streams through the worker count towards the free 100,000 requests a day
with the map files: one a page view for GeoJSON, one a tile for a tiled
stream with a key. Cloudflare's dashboard (*Workers & Pages*, the project,
*Metrics*) shows the count; past about 70,000 a day, give the keyed tiled
streams a `cache` where allowed, or move to Workers Paid.

A rate limit stops one visitor, or a script, using up the day's requests or
the service's. It needs a custom domain: *Security*, *WAF*, *Rate limiting
rules*, *Create rule*:

- **Streamed layers**: URI path starts with `/streams/`, by IP; action
  *Block*. A tiled stream asks for dozens of tiles at each move of the map,
  and a classroom can share one address, so leave room (say 600 a minute,
  blocked for a minute).

## Photos people add at the posts

`photos:` in `portal.md` turns it on. Once, in Cloudflare (Nature
Squamish's are done: the bucket `ecoscapes-photos`, its binding, and
`PHOTOS_KEY` on production):

1. *R2*, *Create bucket*: one for the photos alone (say `<portal>-photos`), not the map files' bucket.
2. The Pages project, *Settings*, *Bindings*, *Add*, *R2 bucket*: variable name `PHOTOS`, that bucket.
3. The Pages project, *Settings*, *Variables and Secrets*, *Add*, type *Secret*: `PHOTOS_KEY`, a long random phrase. It's the review page's key; keep it in the password manager. Or: `npx wrangler pages secret put PHOTOS_KEY --project-name <project>` (it asks for the value).
4. Deploy again (the binding and the secret only reach a new deployment).

Then `<site>/galleries/review/` lists what's waiting: *Approve* puts it in the
site's gallery, *Remove* deletes it for good. Photos already up can be
removed there too. Until the bucket is bound, a photo sent says it didn't
send, so bind it before turning `photos:` on for a live portal.

With `review: false`, photos go up as they're sent. Keep review on for a
public post: anyone who scans its code can send one.

The checks that a photo was taken at the post, just now, are advisory. The
phone works out how far it is from the post and how old the photo is, and
the site refuses anything past the limits, but it only has the phone's word
for both: someone who writes their own request can say what they like. They
stop the easy ways round (a photo from the camera roll, one sent from
home), not a determined person. Review is what stops a bad photo going up.

A rate limit is what stops a flood, so set one once the bucket is bound
(recommended for every portal that takes photos). In Cloudflare, the
domain the site is on (a custom domain, not `*.pages.dev`), *Security*,
*WAF*, *Rate limiting rules*, *Create rule*:

- **Photos sent**: URI path starts with `/photos/up/`, method `POST`, by
  IP; action *Block*. A person sends a photo or two a visit, so a handful a
  minute is plenty (say 5 in a minute, blocked for 10 minutes).
- **The review key**: URI path is `/photos/review.json`, or starts with
  `/photos/approve`, `/photos/remove` or `/photos/f/review/`, by IP; action
  *Block*. Leave room for the review page, which fetches each waiting photo
  as it scrolls (say 300 a minute). This slows anyone guessing the key.

Cloudflare's plans differ in how many rules they allow and which periods
they offer: take the nearest it gives, and if only one rule is allowed,
make it the photos one.

Live photos and each post's list are kept at Cloudflare's edge as well as
in browsers: a list for a minute, a photo for a day. An approve or a remove
clears them where it was done at once; elsewhere a removed photo can show
for up to a day. The edge only keeps them on a custom domain.

## Comments on the map

`comments:` in `portal.md` (`contact:` under it is the email address the box's
"get in touch" writes to) puts an *Add a comment* button in What's
here on a story's map and the Map page, and a *Comment* tool under *Interpret* on the Map page
(click the map where the comment is about). Comments are kept apart from the
photos, in a bucket of their own. Once, in Cloudflare:

1. *R2*, *Create bucket*: say `<portal>-comments`.
2. The Pages project, *Settings*, *Bindings*, *Add*, *R2 bucket*: variable name `COMMENTS`, that bucket.
3. A key to read them with: the secret `PHOTOS_KEY` (set for the photos) does for this too. To have a separate one, add the secret `COMMENTS_KEY` the same way.
4. Deploy again (a new binding only reaches a new deployment).

Until the bucket is bound, a comment sent says it didn't send. Each comment
is one small file in the bucket, `comments/<id>.json`:

```json
{ "id": "20261215-101502-k3f9x2", "at": "2026-12-15T10:15:02Z", "text": "…",
  "lng": -123.118, "lat": 49.669, "url": "https://…/story/x/#c3", "mode": "story",
  "camera": { "lng": -123.1, "lat": 49.7, "zoom": 11.2, "pitch": 60, "bearing": 20 },
  "layers": [{ "id": "elevation", "year": null }], "viewport": [1440, 900] }
```

Nothing about who sent it is kept. To read them, open the bucket in
Cloudflare (*R2*, the comments bucket, the `comments/` folder), or fetch them,
oldest first, with the review key. They come 40 to a page:

```sh
curl -i -H "x-photos-key: $COMMENTS_KEY" https://<site>/comments/all.json
curl -i -H "x-photos-key: $COMMENTS_KEY" "https://<site>/comments/all.json?after=<id>"
```

While there are more, the answer has an `x-next-after` header (shown by `-i`):
put its value in `after=` for the next page. No header means that was the last.

Comments are never shown on the site. A hidden field catches most scripts,
but a rate limit is what stops a flood. Set it as for the photos' (*Security*,
*WAF*, *Rate limiting rules*, *Create rule*):

- **Comments sent**: URI path is `/comments/add`, method `POST`, by IP;
  action *Block* (say 5 in a minute, blocked for 10 minutes).
- **The review key**: add `/comments/all.json` to the photos' rule for it.

If there's no rule to spare, add `/comments/add` to the photos' *Photos sent*
rule with *Or*. Where the plan offers no method or no minute-long period (the
free plan: one rule, by path alone, counted and blocked over 10 seconds),
leave the method out and take the shortest it gives.

## Renewing tokens

**`CORE_TOKEN`** (GitHub, reads the core): GitHub, *Settings*, *Developer
settings*, *Fine-grained tokens*, the token, *Regenerate token*. Then in every
Pages project that uses it: *Settings*, *Variables and secrets*, `CORE_TOKEN`,
*Edit*, paste, *Save*. Deploys made with the old one keep working; the next
build uses the new one.

**Cloudflare API token** (your Mac's uploads): roll it in Cloudflare
(*Account API Tokens*, the token, *Roll*), then put the new one in
`~/.config/ecoscapes/<id>.env`.

## When something goes wrong

**The deploy failed.** The Pages project, *Deployments*, the failed one,
*View details*: the log says which step.

| The log says | Why | Do |
| --- | --- | --- |
| `Authentication failed` or `Repository not found` at `Core:` | `CORE_TOKEN` expired, mistyped, or can't read the core | Renew it (above) and *Retry deployment* |
| `Remote branch stable not found` | The core has no release yet, or `core.json` names a tag that doesn't exist | Fix `core.json`, or make a release |
| `FAIL` lines from the data check | Something in the portal's files is wrong; each line says what | Fix it in the portal repo, check with `npm run check:data`, push |
| `… is missing, and every portal must have it` | A required file is gone | Put it back |
| An error from `portal.md` with a setting's name | A typo or wrong kind of value in `portal.md` | Fix that setting |
| `WARNING: couldn't install the data check's Python packages` | The check was skipped; the deploy went on | Nothing urgent; it should pass next time |

**The map is empty, or a layer won't show.** Open the browser's developer
tools (*Network*, filter `map-files` or `tiles`) and reload:

| You see | Why | Do |
| --- | --- | --- |
| `500` with "bucket is not bound" | The Pages project has no `TILES` binding | Bind it (step 12) and *Retry deployment* |
| `404` for every map file | The binding names the wrong bucket, or the files aren't uploaded | Check the binding; `npm run check:data` says which files the bucket hasn't got |
| `404` for one layer | That layer isn't uploaded, or the index wasn't committed | `npm run layer -- sync`, commit `layers.index.json`, push |
| `429` or `1027` errors | The worker's daily 100,000 is used up | Wait for midnight UTC, then give the tiles a domain or go to Workers Paid |
| CORS errors (with a `host:`) | The bucket's CORS rule is missing | `npx wrangler r2 bucket cors set <bucket> --file shared/tools/r2-cors.json` |
| An old version of a layer | The index wasn't committed after the sync, or a cache | Commit `layers.index.json`, push; a hard reload |

**In dev, the map is empty.** The dev server says where it reads map files
from when it starts. "public/tiles only" means `portal.md` has no `site:` (or
`host:`): add the deployed address. Files you've built locally win over the
bucket's; to see the bucket's again, delete them from the core's
`public/tiles/`.

**A page shows the wrong portal in dev.** `PORTAL_DIR` isn't set in that
Terminal, so the core's example is shown. Or an old dev server is still
running: `npx astro dev stop`.

**The site is down after a release.** [RELEASES.md](RELEASES.md#something-wrong-with-a-release):
roll back in Cloudflare (*Deployments*, the last good one, *Rollback*), or pin
the portal to the last version.

## Moving the site to a new address

Add the new domain in the Pages project (*Custom domains*), change `site:` in
`portal.md`, push. Keep the old address on the project too, so old links and
QR codes still work. The map files follow the site's address (or the tile
domain, if there is one).

## Moving a tile domain on or off

On: step 14 of [NEW-PORTAL.md](NEW-PORTAL.md). Off: take `host:` out of
`portal.md` and push; the worker serves them again (the `TILES` binding must
be there). Nothing is uploaded either way.

## Moving a portal to another account

**GitHub:** the repo's *Settings*, *Transfer*, to the new organisation (old
links redirect). Reconnect it in Cloudflare (the Pages project, *Settings*,
*Builds*, the repository) if the app isn't installed on the new organisation.

**Cloudflare:** a Pages project and a bucket can't be moved between accounts.
Make a new bucket on the new account and copy the files across (every file
`layers.index.json` lists under `files`, and the basemap and terrain, downloaded from the site's `/map-files/` and put
with `npx wrangler r2 object put <bucket>/<key> --remote --file ...`, checking
sizes); then a new Pages project from the same repo (step 12), its own deploy
hook (step 13), and the domain moved last. The old site keeps running until
the domain moves.
