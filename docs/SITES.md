# Field sites: a story at its post

A site is a story with two things added, for the QR code on a post in the
landscape. Its page opens on a 360° photo taken there, where the welcome would
be, and ends by asking for a photograph, where the closing would be. The story
between is the same as anywhere. This covers the site's files, how the Story
Director makes them, and how the page works offline.

## Adding a site

Any story (`<portal>/story/<name>/eagle-<name>.md`, its photos beside it) is a site
once its folder also has a `site.md`:

```
<portal>/story/<name>/eagle-<name>.md      # the story, like any other
<portal>/story/<name>/site.md        # where it is, its words, how the photo opens, its markers
<portal>/story/<name>/pano.jpg       # 4096x2048 equirectangular
<portal>/story/<name>/pano-card.jpg  # 1200x600, for the Map's pin
<portal>/story/<name>/hero.jpg       # a still of the opening view (made from site.md, below)
```

The folder is served at `/media/stories/<name>/`, so `site.md` names its files
that way (`/media/stories/<name>/pano.jpg`).

The page is `/story/<name>/`, which is what the QR code says. The schema in
`src/content.config.ts` is the contract; the build fails loudly if a file does
not match it. A story that's only for its post can be `listed: no`.

### In the Story Director

Open the story and switch on **Site**, under its name. A **Site opening** row
appears above the cards. Pick it to set the site up:

- **360° photo.** Add the stitched photo from the drone. It's made 4096 x 2048
  and 1200 x 600 in the browser, and its GPS says where the drone was.
- **Where it is.** The photo's GPS, a click on the map, or the same spot as
  another site.
- **Words.** Title, place line, opening words, the photo's caption and the
  day it went up.
- **Opening view, north and markers.** The photo shows over the story. Turn
  it and use the buttons under it: **This way is north** (do this first),
  **Open facing this way** (which frames the still too) and **Add a marker
  here**. Name each marker in the panel.

These are kept with the draft. A story whose site the portal has already opens
with that site's settings, and anything the Director doesn't set (the photo
prompt) is kept as it was.

**Download** then includes `site.md`, the photo and its card in the story's
folder. Without the photo, the spot and the words, the story is downloaded on
its own, and the panel says what's missing. In `npm run dev`, **Save to
portal** writes them straight into the folder.

On a phone, the page opens on the photo with the site's words over it and two
ways in: **Start the story**, and **Submit Photo** for anyone who came just to
share one. **Start the story** puts the words away so the photo can be explored,
with a bar across its foot, "Explore the pano before entering the story", and
**Enter story**, which begins the story in Story view (a phone has only that).

On a computer the page opens on the story's usual welcome, with the questions
about who is reading: the first answer goes on in Story view, the second in
Explore view, as in any story. **Start the story** then brings up the photo over
the page, ready to explore, with the same bar and **Enter story**, which goes into
the story in the view chosen. The *i* button brings the words back, and with them
**Submit Photo**.

A reader who sends a photo, or passes it over with the arrow, gets the story's
closing, with a link to the photos shared there. `/galleries/` lists every
site's.

### Preparing the panorama

Source 360s come off the stitcher around 7500x3750 and 4-7 MB, which is far too
heavy for a trailhead. This resizes and strips them:

```bash
site/tools/prepare-pano.sh path/to/source_pano.jpg <name>
```

(The Story Director does the same in the browser.)

4096x2048 is the practical ceiling for a phone sphere and stays inside the max
texture size of older GPUs. Expect roughly 1.2 MB out.

#### Choosing the views

A one-line readout sits at the top of the photo, with a crosshair at
the centre of the view marking the point it describes. It is on in dev, and on a
built site with `?aim`:

```
/story/<name>/?aim
```

```
Y: 150.0  P: -20.0  F: 95.0
```

`Y` is the bearing, `P` the angle above (+) or below (-) the horizon, `F` the
vertical field of view -- the zoom, inverted, so smaller is tighter. Pan, tilt
and pinch to the view you want, then tap the readout: it copies every block the
frontmatter wants, filled from that one view.

```yaml
pano:
  startYaw: 150.0      # bearing the view opens facing
  startPitch: -20.0
hero:
  yaw: 150.0
  pitch: -20.0
  vfov: 75.0
marker:
  yaw: 150.0
  pitch: -20.0
```

The `pano:` values take effect on reload. The `hero:` ones do not: the hero is a
baked JPEG, so it has to be re-rendered (below). All three blocks share a frame,
which is why the readout can fill them from one view.

Leave motion off while reading it -- the gyroscope drives the position, so the
numbers will follow your hand.

#### Calibrating north

Every angle in a site.md is a compass bearing, and they are all measured
from `pano.north` -- which says where true north sits on the panorama's own
scale. Until it is set, the bearings are honest but arbitrary: they are measured
from whatever direction the sphere happens to start at.

To calibrate, aim the crosshair at something whose true bearing you know -- a
peak off a map, a road you can shoot with a compass app while standing at the
post -- read the `Y` it prints, and add the difference to `north`:

```
north += Y - (the real bearing)
```

Reload and check: that landmark should now read its real bearing. **Do this
before placing markers.** Moving north afterwards moves every bearing in the
file with it, and each marker has to be re-read.

`declination` matters only for motion, and only on Android, whose absolute
orientation is measured from magnetic north rather than true north. Look the
local value up (about 16 degrees east in Squamish) and put it in; iOS reports a
true heading itself and ignores this.

Once north is set, switching motion on points the sphere at whatever the phone
is pointing at: turn to face the mountain and the mountain is on screen.

#### The hero still

The still of the opening view (a story's picture on the list, where it has no
cover or photo of its own) is not a crop of the panorama --
it is reprojected out of it through the same pinhole camera the viewer uses, so
it reads as an ordinary photograph rather than a stretched band.

It is generated at build time from the site's own frontmatter, so the angles
are the source of truth and the JPEG is a derived artefact:

```yaml
hero:
  src: /media/stories/<name>/hero.jpg
  yaw: 155
  pitch: 2.5
  vfov: 95
```

`site/tools/hero-integration.mjs` runs on `astro:build:start` and, in dev, on every
save of a site.md. Change an angle and the still is re-rendered
before the page reloads -- nothing to run by hand.

Rendering is skipped unless something that changes the pixels changed: the
framing, the output size, or the source panorama's mtime and size. That stamp
lives in `.astro/hero/`, never beside the JPEG, because `public/` is copied
verbatim into the build. A normal reload therefore costs a stat and a hash.

`npm run hero` forces the whole set, `npm run hero -- <name>` one of them.

It is Node throughout (sharp + js-yaml), so CI needs no Python. About 0.4s for a
4096x2048 sphere into 1080x1920.

## The pieces of the page

- **The 360° photo** — Photo Sphere Viewer, loaded as the page opens. Drag
  always; the gyroscope behind a button, because iOS will not grant motion
  access outside a user gesture.
- **The story** — the live map, as on any story. **Reduce map detail**, under More,
  turns off the 3D ground and the slow turns for a slower phone; it comes on by
  itself where the map draws slowly.
- **The photograph** — `<input capture="environment">` opens the camera. With
  `photos:` in `portal.md` it's sent to the site, to wait for review
  ([ARCHITECTURE.md](ARCHITECTURE.md), The photos people add).

A post needs a phone signal: check it where the post will go before putting it
up.

## Offline

`public/sw.js` is hand-written, no Workbox, and caches three things: pages,
media, and the map tiles you have looked at. How it does it:

- Pages are network-first and fall back to cache, then to `offline.html`.
  Media and build-hashed assets are cache-first.
- The cache name carries a version stamped at build time from a hash of the
  media's bytes (`shared/tools/sw-version.mjs`). Media is cache-first at a fixed URL,
  so without this a re-rendered hero or a replaced panorama would never reach
  anyone who had already visited. Hashing contents rather than mtimes keeps a
  routine deploy from throwing away every visitor's cache; changing an asset
  does throw it away, all of it, which is the price of a worker this small.
- The worker does not register in dev, whatever the origin. Phone testing runs
  through an HTTPS tunnel, which is a secure context, so the localhost check is
  not enough on its own -- and cache-first media would hide every regenerated
  asset. Test offline behaviour against `npm run preview`.
On a first visit the CSS and JS are already in flight before the worker controls
the page, so its fetch handler never sees them. The page therefore reports what
it actually loaded (via `PerformanceObserver`) and the worker caches that. Cache
lookups pass `ignoreVary: true`, because a `Vary: Origin` response will
otherwise never match the request that filled the cache.

Everything degrades: if registration fails, every view still works online.

## Media and git

- **Git LFS does not work on Cloudflare Pages**: it serves the pointer file,
  not the asset. Don't put the panoramas in LFS.
- **Binaries in git history are permanent.** At about 1.5 MB a location this
  is fine for a while. When it starts to hurt, move the portal's photos and videos to
  R2 or a separate repo rather than rewriting history.
- **Use a custom domain.** QR codes are printed on physical posts and outlive
  every hosting decision, so point them at a domain you control.
