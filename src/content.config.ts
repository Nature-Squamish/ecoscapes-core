// In short: The rulebook for the words files. Lists every field a post and the
// study-area file can have, so a typo stops the build instead of quietly
// breaking a page.
import { defineCollection, z } from 'astro:content';

/** A post's last page's words, any of them (ecosite/lib/closing-words.ts). */
const closingWords = z.object({
  eyebrow: z.string(),
  title: z.string(),
  body: z.string(),
  /** The quieter second paragraph. */
  note: z.string(),
  /** The label on the button that opens the map. */
  action: z.string(),
  /** The label on the button that offers to install the app. */
  install: z.string(),
  /** The label on the button that opens the list of posts. */
  stories: z.string(),
  /** The label on the button that goes to the organisation's own page about itself. */
  about: z.string(),
  /** Where that button goes. Left out, there is no About button. */
  about_link: z.string(),
}).partial();
import { glob } from 'astro/loaders';
import { PORTAL_DIR } from '../shared/portal-dir.mjs';
import { portalHas } from '../shared/tools/portal-files.mjs';
import { DEFAULT_APP, DEFAULT_BRAND } from '../shared/brand/brand.mjs';

// One folder per EcoSite (<portal>/ecosite/<name>/), named for the tour it
// tells (<portal>/ecotour/<name>.md): its site.md (these fields), its 360°
// photo and its cards' phone clips (phone/), all served at
// /media/sites/<name>/. The Story Director's Export to Mobile makes the lot.
const locations = defineCollection({
  // None for a portal without EcoSites, rather than a warning that the
  // folder isn't there.
  loader: portalHas('ecosite') ? glob({ pattern: '*/site.md', base: `${PORTAL_DIR}/ecosite`, generateId: ({ entry }) => entry.split('/')[0] }) : () => [],
  schema: z.object({
    title: z.string(),
    /** false keeps a post in the works off the built site -- no page, no pin
     *  on the map, no card on the home page, and its media left out (see
     *  ecosite/tools/unpublished.mjs) -- while `npm run dev` still shows it, so
     *  it can be committed half-done. */
    published: z.boolean().default(true),
    place: z.string(),
    /** YAML parses a bare date into a Date, so coerce rather than fight it. */
    installed: z.coerce.date(),
    lat: z.number(),
    lng: z.number(),
    intro: z.string(),
    /** Full-bleed portrait still behind the opening panel, reprojected out of
     *  the panorama by tools/hero.mjs. These angles are the source of truth and
     *  the JPEG is derived from them: the build regenerates it, and so does a
     *  save in dev. It is baked rather than reprojected in the page because it
     *  is the opening background and has to paint before the sphere is
     *  downloaded. */
    hero: z
      .object({
        src: z.string(),
        /** Bearing the still faces, in the same frame as everything else here
         *  -- so the ?aim readout's value pastes straight across. The hero tool
         *  converts it back to a position in the source image using pano.north. */
        yaw: z.number().default(0),
        /** Degrees above (+) or below (-) the horizon. Matches pano.startPitch. */
        pitch: z.number().default(0),
        /** Vertical field of view: the zoom, inverted -- smaller is tighter.
         *  The viewer opens at 95; 75 reads more like a photograph. */
        vfov: z.number().gt(0).lt(180).default(75),
      })
      .optional(),
    pano: z.object({
      src: z.string(),
      /** The line under the panel: whose way of looking this is, and what to
       *  do with it. Defaulted to the house copy, so a location only says it
       *  when it wants to say something else. */
      rail: z
        .object({
          title: z.string(),
          body: z.string(),
          /** The animal's picture, under public/ -- the hero of its page. */
          image: z.string().optional(),
        })
        .default({ title: 'Eagle', body: 'Eagles see far more sharply than we do, and from high above they take in a whole valley at once. Look around you and find your place in this landscape.' }),
      /** Wide crop for the index card; falls back to the sphere itself. */
      card: z.string().optional(),
      caption: z.string(),
      /** Where true north is on the panorama's own scale: pan to north in the
       *  ?aim readout and this is the number it shows before calibration.
       *
       *  Setting it rotates the sphere so that direction sits at the viewer's
       *  zero, which makes every other angle in this file a real compass
       *  bearing -- `startYaw`, each marker's `yaw`, and `hero.yaw`. It is also
       *  what lets motion line the view up with the landscape in front of you.
       *
       *  Calibrating it: aim the crosshair at something whose true bearing you
       *  know, read the `Y` the panel prints, and add the difference to this
       *  number -- `north += Y - bearing`. Do it before placing markers, since
       *  moving north afterwards moves every bearing with it. */
      north: z.number().default(0),
      /** Where the drone was when it took the panorama, from its photos'
       *  own data (DJI's GPS and AbsoluteAltitude): longitude, latitude and
       *  metres above sea level. What a story card that is this panorama
       *  (pano:) stands the map's camera at, before fading into it. */
      drone: z.object({ lat: z.number(), lng: z.number(), altitude: z.number() }).optional(),
      /** Bearing the view opens facing. 0 is north, so a location whose best
       *  opening view is not north says so here. */
      startYaw: z.number().default(0),
      /** Local magnetic declination, degrees east. Only used for devices that
       *  report a magnetic heading rather than a true one (Android's absolute
       *  orientation); iOS reports true north itself and is left alone. Without
       *  it, motion lines up wrong by the declination -- about 16 degrees east
       *  in Squamish, and worth looking up per site. */
      declination: z.number().default(0),
      /** Degrees above (+) or below (-) the horizon the view opens on. This
       *  aims the camera rather than tilting the sphere, so the horizon stays
       *  level as you pan. Clamped to +/-90 by the viewer. */
      startPitch: z.number().min(-90).max(90).default(0),
      /** Features named on the horizon. Each one is pinned to a direction, and
       *  opens when the centre of the view comes within `radius` of it -- so
       *  the sphere names what you are looking at, when you are looking at it,
       *  rather than carrying a constellation of labels wherever you pan.
       *  Open the page with ?aim and turn to a feature to read its angles off. */
      markers: z
        .array(
          z.object({
            /** Compass bearing of the feature, once `north` is calibrated.
             *  The ?aim readout's `marker` block pastes straight in. */
            yaw: z.number(),
            /** Degrees above (+) or below (-) the horizon. */
            pitch: z.number().min(-90).max(90).default(0),
            title: z.string(),
            body: z.string().optional(),
            /** Which side of the dot the words sit on. A feature low in the
             *  frame, or one whose label would fall behind the control row,
             *  labels upward instead. */
            place: z.enum(['above', 'below']).default('below'),
            /** How far off centre the view can be with this still open, in
             *  degrees. This is the real angle between the two directions, not
             *  a box, so a feature well above or below the centre stays shut
             *  even when the bearing lines up -- which is why the default is
             *  wider than a purely horizontal pan would need. */
            radius: z.number().gt(0).max(90).default(16),
          }),
        )
        .default([]),
    }),
    // (The story told between the panorama and "Add your photograph" is the
    // tour the folder is named for, <portal>/ecotour/<name>.md, its cards
    // played as the clips in phone/.)
    /** The Raven's page, opened from its pill on the story's cards and on to
     *  the end: whose way of looking this is, and what to do with it.
     *  Defaulted to the house copy, so a post only says it when it wants to
     *  say something else. */
    raven: z
      .object({
        title: z.string(),
        body: z.string(),
        /** The animal's picture, under public/ -- the hero of its page. */
        image: z.string().optional(),
      })
      .default({ title: 'Raven', body: 'Ravens are among the cleverest birds. They remember places and faces for years, and notice when something has changed. Look back over forty years of change here, then add what you see today: photograph this place and tell us about it.' }),
    capture: z
      .object({
        prompt: z.string(),
        shareTo: z.string(),
      })
      .default({ prompt: 'Help us tell the story of this landscape. Snap a photo of the view, and share it with us.', shareTo: 'EcoScapes' }),
    /** The last panel's words (Take this with you): any of them, each in
     *  place of the portal's (portal.md closing:), which are in place of the
     *  house words (ecosite/lib/closing-words.ts). Most posts say none. */
    closing: closingWords.optional(),
    /** Repeat photographs from this same post, drifting behind the closing
     *  panel. Prepared by ecosite/tools/make-story-wall.py, which names every file for
     *  the day it was taken -- so the dates below are the filenames, and the
     *  page has its captions without a second list to keep in step. */
    wall: z
      .object({
        dir: z.string(),
        /** Larger copies of the same dates, for the full-screen gallery. Same
         *  tool, a wider --width. */
        full: z.string().optional(),
        ext: z.string().default('webp'),
        /** ISO dates, kept as strings: these are filenames, and a Date here
         *  would drag timezones into what is really a label. */
        dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(3),
      })
      .optional(),
  }),
});

const lngLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

/** Where you are standing, for a layer that asks: any painted pixel under
 *  you. A tag by your dot on the map says `label`; tapped, it opens a card
 *  headed "You're in <what>" -- joined with "and" when you are in more than
 *  one -- over a pill per layer and its `body`. */
const here = z.object({
  label: z.string(),
  /** The layer as a phrase, article and all: "a habitat core". */
  what: z.string(),
  body: z.string(),
  /** "Things to look for": short things a person standing there could
   *  actually notice. A bullet each. */
  look: z.array(z.string()).optional(),
});

/** The map (map/MapPage.astro): every data layer, where you are on it, the
 *  posts, the stories and the Bear. The layers are not in this file: every
 *  one, however it was made, is in <portal>/layers.json, and the
 *  headings they are listed under in <portal>/themes.json. This
 *  file holds the site's own words: the view it opens on, the intro, the
 *  Bear, what you are told standing in a layer, and the pins. */
/** A colour as #rrggbb. */
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a colour as #rrggbb, e.g. "#ffc635"');

const portal = defineCollection({
  loader: glob({ pattern: 'portal.md', base: PORTAL_DIR }),
  schema: z.object({
    title: z.string(),
    /** South-west and north-east corners of the view the map opens on. */
    bounds: z.tuple([lngLat, lngLat]),
    /** The map's area: the box the basemap was cut to
     *  (shared/tools/extract-basemap.py). The map draws its edge along this and
     *  pans a little way past it. */
    limit: z.tuple([lngLat, lngLat]),
    /** The basemap PMTiles file, under public/ -- the whole EcoScapes study
     *  area, cut by tools/extract-basemap.py. */
    basemap: z.string(),
    /** Degrees east of true north that a magnetic compass reads here. Only
     *  used where the phone reports a magnetic heading (Android) rather than a
     *  true one (iOS) -- for the cone showing which way you face. */
    declination: z.number().default(16),
    intro: z.string(),
    /** The Bear's page, opened from its pill. */
    bear: z.object({
      title: z.string(),
      body: z.string(),
      image: z.string().optional(),
    }),
    /** The story animals' pages. With both set, every story and site wears
     *  the animals, one at a time: the Raven while a card (or its closer
     *  look) plays its map through years, the Eagle otherwise
     *  (shared/components/AnimalPills.astro).
     *  The Bear is the map's alone. Left out, only a site's own
     *  Eagle and Raven show, as before. */
    eagle: z.object({ title: z.string(), body: z.string(), image: z.string().optional() }).optional(),
    raven: z.object({ title: z.string(), body: z.string(), image: z.string().optional() }).optional(),
    /** Photos added at a post (shared/photos.mjs): taken in by the site, kept
     *  in the R2 bucket bound as PHOTOS, shown in the post's Gallery.
     *  `review`: each waits for a yes on /ecosite/review/ first. */
    /** Every post's last page's words (Take this with you): any left out
     *  are the house words (ecosite/lib/closing-words.ts), and a post can
     *  say its own in place of any (its closing:). */
    closing: closingWords.optional(),
    photos: z.object({
      review: z.boolean().default(true),
      /** How near the post, in metres, a phone must be to send one. */
      radius: z.number().default(300),
      /** What's said before the first photo is sent, a line each; left out,
       *  the house words (ecosite/components/Capture.astro). */
      privacy: z.array(z.string()).optional(),
    }).optional(),
    /** What someone standing in a layer is told, by the layer's id. */
    here: z.record(z.string(), here).default({}),
    /** The portal's look (shared/brand/brand.mjs): any colour or the font
     *  left out is EcoScapes's own. */
    brand: z
      .object({
        colours: z
          .object(Object.fromEntries(Object.entries(DEFAULT_BRAND.colours).map(([k, v]) => [k, hex.default(v)])))
          .default(DEFAULT_BRAND.colours),
        font: z.string().default(DEFAULT_BRAND.font),
        /** Its logo, an SVG in the portal folder (brand/logo.svg). */
        logo: z.string().optional(),
      })
      .default(DEFAULT_BRAND),
    /** The modules beside the Map, any switched off (shared/modules.mjs).
     *  Each is on when the portal has what it needs. */
    modules: z
      .object({ ecotour: z.boolean(), ecosite: z.boolean(), ecoprofile: z.boolean(), ecoplan: z.boolean() })
      .partial()
      .strict()
      .optional(),
    /** Whose portal it is: the footer (shared/components/SiteFooter.astro). */
    org: z
      .object({
        name: z.string(),
        url: z.string().regex(/^https?:\/\//, 'a web address, starting https://').optional(),
        contact: z.string().optional(),
      })
      .optional(),
    /** The line on whose the words and pictures are, under the footer. */
    licence: z.string().optional(),
    /** The portal's own address, once it's deployed: the site's canonical
     *  address (PUBLIC_SITE_URL overrides it), and where `npm run dev` reads
     *  map files from when there's no tiles: host (shared/tools/dev-tiles.mjs). */
    site: z.string().regex(/^https?:\/\/[^/]+\/?$/, 'an address with no path, e.g. https://my-portal.pages.dev').optional(),
    /** Whether search engines may list the portal's pages (SEARCHABLE in
     *  shared/lib/portal.ts). Off until a portal is ready to be found. */
    'search-engines': z.boolean().default(false),
    /** How the site is used, counted by the portal's own Umami
     *  (shared/lib/track.ts, Shell.astro). Left out, nothing is counted and no
     *  script loads. */
    analytics: z
      .object({
        /** The website's id, from Umami's settings. */
        site: z.string().regex(/^[\w-]+$/, "the website id Umami gives, like 1a2b3c4d-..."),
        /** Umami's script. Umami Cloud's unless this names the portal's own. */
        script: z.string().regex(/^https:\/\//, 'a web address, starting https://').default('https://cloud.umami.is/script.js'),
        /** Count each page opened as well as the events. Off, so the free
         *  plan's events go on what people do; Cloudflare Web Analytics
         *  counts pages. */
        pageviews: z.boolean().default(false),
      })
      .strict()
      .optional(),
    /** Where the map files are (shared/tiles.mjs): the R2 bucket, the folder
     *  in it, and optionally a custom domain on the bucket. */
    tiles: z
      .object({
        bucket: z.string().optional(),
        folder: z.string().optional(),
        host: z.string().regex(/^https:\/\//, 'a web address, starting https://').optional(),
      })
      .strict()
      .optional(),
    /** The id of the layer of protected areas, which reports measure against
     *  and draw hatched. */
    protected: z.string().default('protected-areas'),
    /** Where the layers' GeoTIFFs are: a name, looked up on each machine in
     *  ~/.config/ecoscapes/sources.json (shared/tools/portal.py). */
    data: z.object({ source: z.string() }).strict().optional(),
    /** The app's names on a phone's home screen (the manifest). */
    app: z
      .object({
        name: z.string().default(DEFAULT_APP.name),
        short: z.string().default(DEFAULT_APP.short),
        line: z.string().default(DEFAULT_APP.line),
      })
      .default(DEFAULT_APP),
  }),
});

export const collections = { locations, portal };
