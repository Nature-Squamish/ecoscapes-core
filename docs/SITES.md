# Field sites: posts, panoramas and their stories

How an EcoSite is made: the page behind the QR code on a post in the
landscape, with its panorama, its short story and a way to add a photograph.
It covers the site's folder, how the Story Director makes it, and how the page
works offline.

## Adding a location

An EcoSite is a tour made ready for phones. Every story is a tour
(`<portal>/ecotour/<tour>/<tour>.md`, its photos beside it); a tour is also a site when it has a folder of
the same name in `<portal>/ecosite/`:

```
<portal>/ecotour/<tour>/<tour>.md     # the story, a tour like any other
<portal>/ecosite/<tour>/site.md       # the opening page: where it is, its words, how the photo opens, its markers
<portal>/ecosite/<tour>/pano.jpg      # 4096x2048 equirectangular
<portal>/ecosite/<tour>/pano-card.jpg # 1200x600 crop for the index
<portal>/ecosite/<tour>/hero.jpg      # the still behind the opening words (made from site.md, below)
<portal>/ecosite/<tour>/phone/        # the tour's cards filmed for phones
```

The folder is served at `/media/sites/<tour>/`, so `site.md` names its files
that way (`/media/sites/<tour>/pano.jpg`). A folder with no `site.md` is left
out, and a site whose tour is missing stops `npm run check:data`.

The page is then at `/ecosite/<tour>/`, which is what the QR code encodes. The schema
in `src/content.config.ts` is the contract; the build fails loudly if a file
does not match it.

### In the Story Director

Open the tour and switch on **EcoSite**, under its name. An **Opening page**
row appears above the cards. Pick it to set the site up:

- **360° photo.** Add the stitched photo from the drone. It's made 4096 x 2048
  and 1200 x 600 in the browser, and its GPS says where the drone was.
- **Where it is.** The photo's GPS, a click on the map, or the same spot as
  another site.
- **Words.** Title, place line, opening words, the photo's caption and the
  day it went up.
- **Opening view, north and markers.** The photo shows over the story. Turn
  it and use the buttons under it: **This way is north** (do this first),
  **Open facing this way** (which frames the hero still too) and **Add a
  marker here**. Name each marker in the panel.

These are kept with the draft. A tour whose site the portal has already opens
with that site's settings, and anything the Director doesn't set (the photo
wall, the Raven's page, the photo prompt) is kept as it was.

**Export to Mobile** then films the cards and downloads `<tour>-site.zip`,
holding a `<tour>/` folder with the site's `site.md`, its 360° photo and card,
and the clips in `phone/`. Unzip it into `<portal>/ecosite/` over the folder
that's there: it doesn't hold the photo wall's photos (`wall:`) or the hero
still (made by the build), so replacing the folder would lose them. Without the
photo, the spot and the words it refuses and says which are missing. In
`npm run dev`, **Save to portal** writes the site's `site.md` and photos
straight into the folder too (not the clips).

The page opens on the panorama with the post's words over it and two ways in:
**EcoSite Story** puts the words away to look round the view, then on through
its cards; **Submit Photo** goes straight to adding a photograph, for anyone
who came just to share one.

### Preparing the panorama

Source 360s come off the stitcher around 7500x3750 and 4-7 MB, which is far too
heavy for a trailhead. This resizes and strips them:

```bash
ecosite/tools/prepare-pano.sh path/to/source_pano.jpg <tour>
```

(The Story Director does the same in the browser.)

4096x2048 is the practical ceiling for a phone sphere and stays inside the max
texture size of older GPUs. Expect roughly 1.2 MB out.

#### Choosing the views

A one-line readout sits at the top of the panorama panel, with a crosshair at
the centre of the view marking the point it describes. It is on in dev, and on a
built site with `?aim`:

```
/ecosite/<tour>/?aim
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

Every angle in a location file is a compass bearing, and they are all measured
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

The full-bleed image behind the opening panel is not a crop of the panorama --
it is reprojected out of it through the same pinhole camera the viewer uses, so
it reads as an ordinary photograph rather than a stretched band.

It is generated at build time from the location's own frontmatter, so the angles
are the source of truth and the JPEG is a derived artefact:

```yaml
hero:
  src: /media/sites/<tour>/hero.jpg
  yaw: 155
  pitch: 2.5
  vfov: 95
```

`ecosite/tools/hero-integration.mjs` runs on `astro:build:start` and, in dev, on every
save of a location's markdown. Change an angle and the still is re-rendered
before the page reloads -- nothing to run by hand.

Rendering is skipped unless something that changes the pixels changed: the
framing, the output size, or the source panorama's mtime and size. That stamp
lives in `.astro/hero/`, never beside the JPEG, because `public/` is copied
verbatim into the build. A normal reload therefore costs a stat and a hash.

`npm run hero` forces the whole set, `npm run hero -- <tour>` one of them.

It is Node throughout (sharp + js-yaml), so CI needs no Python. About 0.4s for a
4096x2048 sphere into 1080x1920.

### The site's story

Between the panorama and the photograph a site tells its tour as cards. They
are filmed for phones, so a site plays video rather than a live map. Export
to Mobile (above) does it in the browser: the preview opened at a phone's size
with its clock stopped (`?render&clock`). Given the last `clips.json`, it
films only the cards that changed and carries the rest over. Where the browser
can't make HEVC it makes the H.264 clips only, and the phone pages play those
(`clips.json`'s sizes say which files there are). Or, with a terminal:

```
npm run dev                              # in one terminal
npm run render:story -- <tour>           # in another: films each card
```

The clips land in `<portal>/ecosite/<tour>/phone/`. Film it again after
changing a card's map or view; cards that haven't changed are left alone. The
tour plays over the live map at `/ecotour/<tour>/`, the page it's filmed from.
Set `listed: no` in the tour to keep it off the list of tours.

## The three views

- **Panorama** — Photo Sphere Viewer, dynamically imported only when the panel
  approaches the viewport, so three.js is not in the initial payload. Touch pan
  always; gyroscope behind a button, because iOS will not grant motion access
  outside a user gesture.
- **The story's cards** — each card of the post's story as a filmed clip, its
  words over it: the flight in plays once, then its years go round.
- **Capture** — `<input capture="environment">` opens the OS camera, then hands
  the file to `navigator.share()`. See below.

## What is not built yet

**Photo submissions do not upload anywhere.** Sharing hands the file to the
phone's share sheet so it can go to email or Instagram. A static host cannot
accept uploads; the seam for a real endpoint is the share handler in
`ecosite/components/Capture.astro`.

The obvious next step is a Cloudflare Worker issuing presigned R2 uploads, at
which point the ghost-overlay alignment feature (showing the previous
submission while framing the next) becomes worth building — that, rather than
the capture itself, is what makes repeat photography work.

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
- A location page pulls its own media down in full — panorama, series and wall
  — on every visit, once the page has loaded and the main thread is idle.
  Someone at a post has usually walked out of coverage to reach it, and the
  panel they need is the one they have not scrolled to yet, so this does not
  wait to be asked. Roughly 5 MB per location, paid once: the worker skips
  anything already cached, so a return visit fetches nothing.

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
