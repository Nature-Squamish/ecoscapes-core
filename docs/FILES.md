# Every file, and what it does

Written by `npm run docs:files`, from the line at the top of each file. Don't edit
it: change the line in the file. How the parts fit together is
[ARCHITECTURE.md](ARCHITECTURE.md).

## Web addresses (`src/`)

One short file for each, loading its part's page. Square brackets mean a module that can be off.

| File | What it does |
| --- | --- |
| `src/content.config.ts` | The rulebook for the words files. |
| `src/env.d.ts` | Types for the values the build puts into the code (the portal folder, its tiles folder, its protected areas layer), and for the portal files it may fill in. |
| `src/pages/404.astro` | the page for an address that isn't on the site. |
| `src/pages/[director]/index.astro` | /director/: the Story Director (director/DirectorPage.astro). |
| `src/pages/[director]/preview.astro` | /director/preview/: the story being written, drawn by portal/HomePage.astro. |
| `src/pages/[director]/viewer.astro` | /director/viewer/: the Story Viewer (director/viewer/ViewerPage.astro). |
| `src/pages/[ecoplan].astro` | /ecoplan/: the Data Sandbox (ecoplan/SandboxPage.astro). |
| `src/pages/[ecoprofile].astro` | /ecoprofile/: the report on an area (ecoprofile/ReportPage.astro). |
| `src/pages/[ecosite]/[slug].astro` | Makes one page for every post file, then hands each to ecosite/PostPage.astro. |
| `src/pages/[ecosite]/index.astro` | /ecosite/: the list of field sites (ecosite/PostsPage.astro). |
| `src/pages/[ecosite]/review.astro` | /ecosite/review/: the photos people have added at the posts, waiting for a yes, and those already up (ecosite/ReviewPage.astro). |
| `src/pages/[ecotour]/[slug].astro` | /ecotour/&lt;name>/: a tour on its own page (portal/HomePage.astro). |
| `src/pages/[ecotour]/index.astro` | /ecotour/: the list of tours (portal/StoriesPage.astro). |
| `src/pages/[galleries]/index.astro` | /ecosite-galleries/: the photos people have shared at each EcoSite (ecosite/GalleriesPage.astro). |
| `src/pages/index.astro` | /: Home where the portal has home/home.md, else its tour called home (ecotour/home/home.md), else the Map. |
| `src/pages/manifest.webmanifest.ts` | The install-as-app manifest, made at build from the portal: its names (portal.md's app:) and the colour behind the splash screen and in the phone's bar (the brand's bg). |
| `src/pages/map-docs.json.ts` | The documentation's words for the Map's layers (/map-docs.json), read by the legend's (i) when it is first opened. |
| `src/pages/map.astro` | /map/: the Map (map/MapPage.astro). |
| `src/pages/presenter.astro` | /presenter/: a story's presenter notes, for Present mode (portal/PresenterPage.astro). |

## The Map (`map/`)

| File | What it does |
| --- | --- |
| `map/MapPage.astro` | The whole /map/ page. |
| `map/lib/area-file.ts` | Reads an area from a file someone uploads -- GeoJSON, KML or KMZ, or a zipped shapefile -- into the shape the area reports count inside, in longitude and latitude whatever projection it came in, thinned if it has more corners than a link can carry. |
| `map/lib/area.ts` | Drawing an area on the map -- a site, a watershed, anywhere -- for a report on what EcoScapes knows about it; or uploading one from a file, or picking a boundary EcoScapes has (the whole study area, the biosphere region, the Squamish Estuary, the District of Squamish). |
| `map/lib/explore.ts` | The map's front door: one question and a forgiving search box, plus the two other ways in. |
| `map/lib/gpx.ts` | A GPX file (a track, route or waypoints from a GPS app) drawn on the Map. |
| `map/lib/lens.ts` | The old lens: a circle dragged over the map that shows another layer through it. |
| `map/lib/map-themes.ts` | Reads a portal's MAP_THEMES.md: the preset map views shown as cards on the map's search page. |
| `map/lib/measure.ts` | Measuring a distance on the map: click points along a route, and the length of the line through them is shown at its end. |
| `map/lib/web-graph.ts` | The web as an explorable graph: every map a dot, pulled together by its links, to pan, zoom, pick and follow. |
| `map/lib/web-network.ts` | The web as a network of themes: each ontology theme one big node, the strongest links between themes as ribbons, and a click opens a theme into its maps. |
| `map/lib/web-space-floating.ts` | The floating-nodes 3D web (press W on the 3D view): every map a node in open space, no threads at rest, its threads lit on pointing. |
| `map/lib/web-space.ts` | The web in three dimensions: each theme a glowing ball of its maps, floating with ribbons to the themes it links to, to drag round and look at from any side. |
| `map/lib/web.ts` | The web view. |
| `map/page/address.ts` | Reads the page's address (which layers, what view), makes the map, and writes the address back as things change. |
| `map/page/area.ts` | Drawing or uploading an area and opening its report beside the map. |
| `map/page/colours.ts` | How each layer is coloured: its own colours, a theme, fewer colours, or one class alone. |
| `map/page/compare.ts` | Comparing layers side by side: the swipe line, the pizza of three or more, the filter's dial and rim, and the opacity sweep. |
| `map/page/follow.ts` | Keeping the map on where you are as you move. |
| `map/page/here.ts` | The map's pins, and finding and showing where you are. |
| `map/page/index.ts` | The Map page's script, in order: this file starts it. |
| `map/page/landing.ts` | The landing's search, the side's search button, the Bear's pill and Clear. |
| `map/page/layers.ts` | Turning layers on and off, their order and how strongly each shows. |
| `map/page/legend.ts` | The legend for the layers that are on, the sheet a place's words open in, and the credits and keyboard keys. |
| `map/page/lens.ts` | The lens: a circle of another layer over the map, moved and turned. |
| `map/page/light.ts` | The map's light and relief, its 3D ground, the satellite picture and night. |
| `map/page/phone.ts` | A phone's control column folded away, and the three ways behind one button on its side. |
| `map/page/save.ts` | Saving the map as a picture, and a layer's years as a video for a post. |
| `map/page/setup.ts` | The Map page's settings as the build wrote them, and the small things every part of the page uses. |
| `map/page/start.ts` | The web of every map, opened from the landing or its button, and the colours and places the ways in share. |
| `map/page/time.ts` | Playing a layer through its years. |
| `map/page/tools.ts` | The inspector (what's at a place), the ruler, and ?pick for choosing pin points. |
| `map/page/under-you.ts` | What the layers say about the ground you're standing on, and the compass. |
| `map/page/web.ts` | The web of connections drawn over the map. |
| `map/tools/check-page-order.mjs` | Checks the Map page's modules still run in the order they must (map/page/index.ts explains it). |
| `map/tools/test-map.mjs` | Opens the Map in a real browser, presses each of its buttons in turn, and writes down what the page then says and shows -- so a change to the page's code can be checked against how it behaved before. |

## Home, and the page every story is told by (`portal/`)

| File | What it does |
| --- | --- |
| `portal/HomePage.astro` | The Home page: the organisation's own site header, the hero, then a living graph of the portal's ontology to step into the story, then the story itself told as you scroll -- one map behind it all, changing and flying about as each part comes up. |
| `portal/HomeTour.astro` | / in a portal whose first page is a tour: &lt;portal>/ecotour/home/home.md, as its own page shows it. |
| `portal/PresenterPage.astro` | The presenter's notes for a story in Present mode: the words of what's on the projector, what's next, back and on, and a timer. |
| `portal/SiteHeader.astro` | The organisation's own header (&lt;portal>/header/), as the landing page, its stories and the Stories page wear it. |
| `portal/StoriesPage.astro` | The list of stories, a card each: /ecotour/. |
| `portal/WhoChooser.astro` | "I am a…" on a story's welcome. |
| `portal/lib/docs.ts` | Reads the EcoScapes documentation (the markdown file in the project root) into the levels the home page shows: sections, their topics, each topic's parts, and the data layers under each part. |
| `portal/lib/graph.ts` | The ontology as a living constellation: every concept a dot, laid out as a radial tree (the root in the middle, the three acts round it, their parts further out), drifting gently. |
| `portal/lib/mega-menu.ts` | The header's full-width menus: each menu a portal's menu.md names drops as a panel, its intro on the left and the menu's own links beside it (cards, or columns under headings where the menu has sub-menus). |
| `portal/lib/nav.ts` | Makes the WordPress header's Landscapes, Biodiversity and Connectivity menus the story's three acts, each opening onto its chapters (from an older header without Landscapes, its Biodiversity and Connectivity swapped for them, Learning folded into Resources), drops Share, hides the search, points the logo at this site and the map portal's link at the Map, adds Stories (the list of them) after the three, and the Map to the phone menu. |
| `portal/lib/org-header.ts` | The organisation's header for a list page (Stories, EcoSite galleries), its menus made as the landing page makes them. |
| `portal/lib/search-box.ts` | The header's search: WordPress's magnifying glass opens a box here, which sends the words to the organisation's own site. |
| `portal/lib/story.ts` | Reads the story (&lt;portal>/home/home.md) and the portal's ontology (&lt;portal>/ontology/ontology.json) into the steps the home page scrolls through: acts, chapters, sections and stops, each tied to a concept in the ontology and given the documentation's words. |
| `portal/lib/wp-header.ts` | The WordPress header's behaviour, in place of Astra's script: which header shows, the menu button, the submenus, and the header's height for the page to leave room for. |
| `portal/presenter-time.ts` | The presenter notes' clock (portal/PresenterPage.astro): the talk's length shared between its cards, counting down for the talk and for the card showing (past zero, how far over), whether you're ahead or behind, and its plan (▾): the talk's length, and a row a card, its time to change and its name to go to. |
| `portal/presenter.ts` | The presenter notes window's script (portal/PresenterPage.astro): hears what the story page in Present mode is showing and shows its words and what's next; sends back and on; and runs the clock (portal/presenter-time.ts). |
| `portal/story-page.ts` | Everything a story page does in the browser: its map, the cards and the bar, the overview, charts, closer looks, arcs and the tour. |
| `portal/tools/extract-ontology.py` | Reads the portal's ontology workbook (.xlsx) into &lt;portal>/ontology/ontology.json, the nodes and links the home page's graph draws, and the Map's links between layers into &lt;portal>/connections.json (below). |
| `portal/tools/extract-wp-nav.py` | lifts the WordPress site's header (logo and both menus) out of a saved copy of its home page, with just the Astra theme rules that style it, so /home/ can wear the same nav. |

## The Story Director (`director/`)

| File | What it does |
| --- | --- |
| `director/DirectorPage.astro` | The Story Director: the story's cards down the left, the story itself in the middle as readers will see it, and the card picked down the right -- its text, its map, its view and the rest. |
| `director/app.ts` | The Story Director's workings: the story file (the one copy, kept as plain text until Edit with: Markdown first opens its editor), saved in this browser as it changes, with earlier versions; the cards (./tree), the card picked (./form) and the story itself (./stage) kept in step with it and each other; framing a card's view on the map; opening, starting and downloading a story, and filming it for phones (./film), with its EcoSite's opening page if it has one (./site); and the keys. |
| `director/film.ts` | Films the story being written for phones, in this browser: the Story Director's Export to Mobile. |
| `director/form.ts` | The card picked, down the right of the director: its title and words, its map (layers picked from a searchable list, each with its year, opacity and colours), its view (framed on the map itself), what marks its place (a pin or an area) and the rest under More options. |
| `director/lib/build.ts` | The story file as the Build tab sees it -- its cards in order, each with its settings and words -- and the changes the tab makes to it: rename, set a setting, set the map's layers, set the words, add, move and delete a card. |
| `director/lib/editor.ts` | The story file's editor in the director (CodeMirror): markdown with the headings, settings and notes picked out, the card the preview shows lit, and the few calls the page needs -- the text, changes to it, the line the cursor's on, going to a line. |
| `director/lib/story-file.ts` | The story file, the one copy, as the director keeps it: plain text until Edit with: Markdown is first opened, then the editor (./editor, CodeMirror), loaded only then. |
| `director/media.ts` | A story's photos and videos in the Story Director: added from a file picker or dropped on a card's words, a photo made about 1600 px wide on the way in (docs/CONTENT.md), kept in this browser (shared/story/local-media.ts) and named in the story as they will be in its media folder. |
| `director/narration.ts` | A card's narration clip in the Story Director: play it, make it (the dev server runs shared/tools/narrate.py), and say when the card's words have changed since it was made. |
| `director/pages.ts` | The two portal pages that aren't stories, edited in the Story Director: the front page (home/landing.md), its words and cards, and the few words heard before Part 1 in Simple view (home/intro.md), with their clip. |
| `director/pop.ts` | The director's one pop-up, opened by a button: a list to pick from (a layer, its colours, a card to add, a problem to go to), with a search box where the list is long. |
| `director/site.ts` | A tour's EcoSite in the Story Director: the opening page a phone shows before the story's cards (ecosite/&lt;tour>/site.md). |
| `director/stage.ts` | The story as readers will see it, in the middle of the director: the story page in preview (/director/preview/), drawing the story kept in this browser. |
| `director/state.ts` | What the Story Director shares across its parts: what the page was built with (the site's stories, layers and colour schemes), keeping things in this browser, a new story to start from, and a few small helpers. |
| `director/tagpick.ts` | Typing &lt; in a card's words (or its Interpret this layer line) lists the legend entries of the layers on the card's map to pick from, and writes the one picked as a tag, like &lt;Freshwater>. |
| `director/tip.ts` | The little "?" beside a heading in the director: clicked, a short note on what goes there and what it's for, until a click anywhere else (or Escape). |
| `director/tree.ts` | The story's cards down the left of the director, in order and nested as the story has them: click one to pick it (and go to it), fold a part or chapter away, drag one (with the cards under it) to a new place, ↑ ↓ to move through them. |
| `director/viewer/ViewerPage.astro` | The Story Viewer: a story file dropped in (or chosen) is checked against the site -- its headings, settings, layers and colours -- and then viewed as readers will see it, or presented, or (with errors) sent to the Story Director to fix. |
| `director/viewer/viewer.ts` | The Story Viewer's workings: a story file dropped or chosen, read in this browser, checked as the site would check it (the story's own problems, and its maps: layers, colours, years and charts the site has); then the story shown as readers see it, or in Present mode (the story page in preview, drawing the file kept here under its own name, apart from the Story Director's), or put into the Story Director to fix. |

## EcoSites (`ecosite/`)

| File | What it does |
| --- | --- |
| `ecosite/GalleriesPage.astro` | The photos people have shared at each EcoSite, one gallery a site: /ecosite-galleries/. |
| `ecosite/PostPage.astro` | One field post. |
| `ecosite/PostsPage.astro` | The list of field posts, a card each: /ecosite/, laid out and dressed as the list of stories is (portal/StoriesPage.astro). |
| `ecosite/ReviewPage.astro` | Where the photos people add at the posts are checked: each one waiting, with Approve and Remove, and every one already up, with Remove. |
| `ecosite/components/Animal.astro` | One animal's page (eagle, raven or bear): a big picture and a short note on how it sees. |
| `ecosite/components/Capture.astro` | The panel where a visitor takes or picks their own photo of the place and sends it on. |
| `ecosite/components/Closing.astro` | The last panel. |
| `ecosite/components/Odometer.astro` | A number made of rolling digits, like a car's mileage counter. |
| `ecosite/components/PanelNav.astro` | The back and next arrows along the bottom of each panel. |
| `ecosite/components/Panorama.astro` | The 360 view you turn around in, with markers on it. |
| `ecosite/components/PhotoViewer.astro` | The post's Gallery, full screen: one photo at a time, big and whole, swiped or stepped through, a strip of all of them along the foot, and Play to run them oldest to newest as a timelapse. |
| `ecosite/components/StoryCard.astro` | One card of a story, as a page of a post: the map filmed for phones (shared/tools/render-story.mjs) playing behind the card's words. |
| `ecosite/lib/closing-words.ts` | The words on a post's last page (Take this with you), and where they come from: the post's own closing:, else the portal's (portal.md closing:), else these. |
| `ecosite/lib/photo-checks.ts` | That a photo was taken here, just now, before it can be sent. |
| `ecosite/lib/photo-prep.ts` | A photo made ready to send, on the phone, before anything leaves it: turned the right way up, 2500 px on its long edge (never larger than it was), and a 480 px thumbnail for the gallery's strip. |
| `ecosite/lib/story-cards.ts` | A story's steps as pages of a post (/ecosite/&lt;slug>/): each card and closer look in the story's order, with its words, what its colours mean and the clips filmed for it (the Story Director's Export to Mobile, or shared/tools/render-story.mjs): a site's in its folder's phone/, Home's in home/phone/. |
| `ecosite/tools/hero-integration.mjs` | Plugs hero.mjs into Astro so the opening pictures redo themselves on every build, and on save while developing. |
| `ecosite/tools/hero.mjs` | Makes the opening picture of a post by cutting a flat photo out of its 360 panorama at the angle the post asks for. |
| `ecosite/tools/make-story-wall.py` | Takes a folder of repeat photos, crops them all to one shape and names each by the day it was taken, ready for the closing panel's wall. |
| `ecosite/tools/prepare-pano.sh` | Shrinks a big panorama from the stitcher to a size a phone can load on a weak signal. |
| `ecosite/tools/unpublished.mjs` | If a post is switched off (published: false), this also removes its folder (its photos and its story's filmed clips) from the finished site. |

## EcoProfiles (`ecoprofile/`)

| File | What it does |
| --- | --- |
| `ecoprofile/ReportPage.astro` | The Biodiversity Profile Report for an area drawn on the map, at /ecoprofile/#area=...: its template (&lt;portal>/reports/) read and checked here, when the site is built, and filled in for the area in the browser -- nothing about the area leaves it. |
| `ecoprofile/lib/paired.ts` | Reads a two-measure class's label ("Low Resilience/Med Criticality") into its halves. |
| `ecoprofile/lib/pdf.ts` | The report as a PDF file, made in the browser: its cover and then its pages, each drawn as a picture of the paper report (modern-screenshot) and put on a US Letter page (jsPDF), with a line at the foot of each. |
| `ecoprofile/lib/render.ts` | Fills a report template in for one area, in the browser: counts each layer it names inside the area (and across the study area, to compare), then writes its words, numbers and charts, and leaves a place for each map. |
| `ecoprofile/lib/snapshot.ts` | The report's maps: each drawn once on a hidden map -- the light base map, the layer in its makers' colours, everything outside the area faded, the area outlined -- and kept as a picture, sharp enough to print. |
| `ecoprofile/lib/template.ts` | Reads a report template (&lt;portal>/reports/*.md) -- its settings block, then its words with {{tags}} for every number, map and chart -- into plain data, and lists anything wrong with it by line. |

## EcoPLAN, the Data Sandbox (`ecoplan/`)

| File | What it does |
| --- | --- |
| `ecoplan/SandboxPage.astro` | The Data Sandbox page. |
| `ecoplan/lib/stats-worker.ts` | Counts how much area scores above a cut-off. |
| `ecoplan/tools/bench-sandbox.mjs` | Times the Sandbox through the same steps each run, so I can tell whether a change made it faster or slower. |
| `ecoplan/tools/test-sandbox.mjs` | Plays through the Sandbox in a real browser (every example, sharing, downloads) and reports anything that breaks. |

## Shared by more than one part (`shared/`)

| File | What it does |
| --- | --- |
| `shared/brand/brand.mjs` | A portal's own look: the colours and font its pages wear, from the `brand:` block of &lt;portal>/portal.md. |
| `shared/brand/defaults.mjs` | EcoScapes's own look: every colour and the font a portal's brand can set (shared/brand/brand.mjs), and what one that sets none wears. |
| `shared/components/AnimalButton.astro` | The tall button in the corner that opens an animal's page. |
| `shared/components/AnimalPills.astro` | The animal pill in a page's near corner, or flat in the middle of its foot: the animal the page is seen through (eagle or raven). |
| `shared/components/Banner.astro` | The photo across the top of a list page, with its title and a few words. |
| `shared/components/Catalogue.astro` | A catalogue of stories or posts: its title, then each theme as a row of cards that scrolls sideways. |
| `shared/components/PhoneGate.astro` | What a phone sees instead of a desktop-only page: what it is, and a way to email yourself the link. |
| `shared/components/ScreenNudge.astro` | A popup pointing someone to the part of the site made for their screen: /stories on a phone sends them to /posts, /posts on a computer suggests /stories. |
| `shared/components/SiteFooter.astro` | The foot of the pages that scroll (Stories, the posts list, Bugs): whose portal it is, how to reach them, the licence line, and EcoScapes's own line, which is the same in every portal. |
| `shared/components/SiteMenu.astro` | The menu button that joins the parts of EcoScapes up: Home, the Map, EcoTours, EcoSites and the Sandbox, each only where the portal has it. |
| `shared/layer-roles.mjs` | Each layer's role on the map's web (Fellow Life, Pressured By, Protected By), worked out when the site builds rather than kept in a list: the layer's own `role` in layers.json if it has one, else its concept's in the ontology (&lt;portal>/ontology/ontology.json), or the nearest concept over it, its sub-theme's or its theme's. |
| `shared/layers-file.mjs` | A portal's layers as every page and check reads them. |
| `shared/layouts/Shell.astro` | The frame every page sits in: the head of the page, fonts, install-as-app tags and the shared styles. |
| `shared/lib/area-count.ts` | Works out how much ground each of a layer's values covers inside an area -- the whole study area, what's on screen, a shape someone drew -- in hectares, for the story's charts and the area reports. |
| `shared/lib/brand-colour.ts` | A brand colour as the page has it (--brand-&lt;name>, set on &lt;html> by Shell from &lt;portal>/portal.md), for what CSS can't reach: a canvas, a map layer's paint. |
| `shared/lib/catalogue.ts` | The catalogue of stories or posts (/ecotour/, /ecosite/): themes, each a row of cards, from a file in the portal. |
| `shared/lib/compass.ts` | Reads the phone's compass. iPhone and Android do it differently, so this smooths that over. |
| `shared/lib/contour-lines.ts` | Turns a grid of heights into contour lines. |
| `shared/lib/contours.ts` | Contour lines on the map, switched on in the Map view panel. |
| `shared/lib/coords.ts` | Reads a typed or pasted latitude and longitude. |
| `shared/lib/goto.ts` | The Locate button's card, on the Map and the stories: locate me, or coordinates. |
| `shared/lib/grey.ts` | Reads a map file's picture back as the values it holds, a byte a pixel, and checks they're the values that were built. |
| `shared/lib/held-clock.js` | A clock that can be stopped, for filming a page a frame at a time. |
| `shared/lib/help-stops.mjs` | The help tours' stops, for stories and /map: what each part of the screen is, and where. |
| `shared/lib/help-tour.ts` | The help tour: the page set up with everything showing, and a light moved over its parts. |
| `shared/lib/layer-picker.ts` | A dialog listing every map by chapter and section, with a search box and tick boxes, to add many at once. |
| `shared/lib/layers.ts` | Reads the layer list (layers.index.json) and gives each page the layers it needs. |
| `shared/lib/leave.ts` | The 'Are you sure you want to leave the map?' question. |
| `shared/lib/map-names.ts` | The names on the map's ground (peaks and their heights, valleys, rivers, lakes, glaciers, villages), each kind switched on or off in the Map view. |
| `shared/lib/map-sheet.ts` | Saving a map as a picture: the view as it is, or a finished map with its keys. |
| `shared/lib/map-tools-markup.ts` | The markup of the map's basic buttons (map-tools.ts), for a page's server side as well as its script. |
| `shared/lib/map-tools.ts` | The map's basic buttons, the same on every map page: zoom, move, 3D, light map, save. |
| `shared/lib/map-view.ts` | The Map view panel's parts, shared by the Map and the stories: the satellite picture, its shading, the names' ticks and the panel's buttons. |
| `shared/lib/mercator.ts` | Where a longitude and latitude fall on the web map's grid, and back again. |
| `shared/lib/model.ts` | The Sandbox's scoring rules, in one place. |
| `shared/lib/paint-worker.ts` | Colours the map's data tiles in the background. |
| `shared/lib/palettes.ts` | The colour ramps the Sandbox can paint a score in. |
| `shared/lib/paths.ts` | Builds every file address in one place, so the site works at the top of a domain or under a folder, and big map files come from the tile host. |
| `shared/lib/phone.ts` | The one test for 'is this a phone'. |
| `shared/lib/pmtiles.ts` | The map files' reader for the pages (PMTiles), mended so a file whose first piece failed to arrive is asked for again, not failed for the rest of the visit. |
| `shared/lib/portal.ts` | The portal this site is built for, as the pages see it. |
| `shared/lib/posts.ts` | Decides which posts show: all of them while developing, only published ones in the real site. |
| `shared/lib/save.ts` | What the map and the Sandbox share for saving a picture of the map. |
| `shared/lib/score-layer.ts` | Draws the Sandbox's coloured score map, using the graphics card to score every pixel at once. |
| `shared/lib/share.ts` | Squeezes a Sandbox setup into a short link, and reads it back out again. |
| `shared/lib/slide-tips.ts` | The names of a tool column's buttons, sliding out to their left on hover, in place of the browser's own tooltips. |
| `shared/lib/smooth.ts` | A value tile, or a part of one, drawn finer, its square pixels smoothed away. |
| `shared/lib/streams.ts` | A streamed layer in the browser (docs/LAYER-SPEC.md, "A streamed layer"): its source and map layer for each format -- GeoJSON shapes, WMS or picture tiles, vector tiles -- its strength and parts shown, and which of its parts a point is in. |
| `shared/lib/study-area.ts` | The study area's outline and the grid the layers' samples share, for the pages that count ground inside an area (the story charts, the map's area reports). |
| `shared/lib/study-style.ts` | The dark, green-tinged look of the basemap, used by the map and the Sandbox; a light one beside it, the same map by day; and Protomaps' own looks, to choose between. |
| `shared/lib/terrain.ts` | Shaded hills on every map, and the ground actually rising when you tilt the map. |
| `shared/lib/tile-worker.ts` | Downloads and unpacks the map's data tiles in the background so panning stays smooth. |
| `shared/lib/towns.ts` | The portal's towns and landmarks with their positions, for search and for naming places. |
| `shared/lib/track.ts` | Counting how the site is used, with no cookies and nothing personal. |
| `shared/lib/ui-menu.ts` | U opens a little menu of what is on the screen, a tick for each part, so a talk can keep the legend, say, and lose the buttons. |
| `shared/lib/value-tiles.ts` | Sets up how a layer's data gets turned into colours, for every page that draws a layer. |
| `shared/media.mjs` | Where a /media/... file lives. |
| `shared/modules.mjs` | The modules a portal can have beside the Map, where each lives, and whether this portal has it. |
| `shared/photos.mjs` | Whether this portal takes photos at its posts, and on what terms: portal.md's photos: block, read the same way by the build, the dev server and the pages. |
| `shared/portal-dir.mjs` | Which portal this build is for. |
| `shared/story/area.ts` | An area drawn on a story's map in place of a pin: its outline and a light fill in the card's colour, and its label (small, or set as a big bold heading) at its middle or where it's placed. |
| `shared/story/boundaries.ts` | The boundaries a story's area can be, by name (area: biosphere-region), in place of corners drawn by hand: EcoScapes' own, from &lt;portal>/boundaries.geojson, each thinned to what the screen shows. (Uploaded ones can join them here later.) |
| `shared/story/boundary-names.ts` | The boundaries a story's area can name (area: biosphere-region), and what they're called: kept apart from their shapes (boundaries.ts) so reading a story file doesn't carry them. |
| `shared/story/captions.ts` | Captions from a subtitle file beside a recording, read at build time. |
| `shared/story/chart.ts` | A story card's chart: how much of the area each of a map's classes covers, as bars in the map key's own colours, worked out from the counts in shared/lib/area-count.ts. |
| `shared/story/files.ts` | The story files, read at build time. |
| `shared/story/local-media.ts` | Photos and videos added to a story in the Story Director (or in a zip opened in the Story Viewer), kept in this browser until the story is downloaded. |
| `shared/story/map-stack.ts` | Reads a story step's map -- one layer, or several laid over each other -- from the one string it travels as. |
| `shared/story/pano.ts` | A story card that is a panorama, not a map (pano:). |
| `shared/story/parse.ts` | Reads a story file (markdown) into the steps a story page scrolls through: parts, chapters, sections and closer looks, each with its words and what the map does. |
| `shared/story/present.ts` | Present mode on a story page: P opens the story laid out for a projector in a pop-up window of its own (no tabs or bookmarks to show), and turns this window into the presenter's notes (/presenter/, portal/PresenterPage.astro); Shift+P, or ?present in the address, lays this window out instead, with no notes. |
| `shared/story/preview.ts` | The director's side of a story page in preview: the story being written (kept in this browser by the director) drawn in place of the page's own before its script starts, and the messages between the page and the director around it -- where the reader is, what's wrong with the story, and the director asking it to go somewhere. |
| `shared/story/rail-lab.ts` | The story bar, the whole story along the foot of the screen, its parts and chapters named across it, a block a card. |
| `shared/story/read-view.ts` | The two views of a story on a computer. |
| `shared/story/render.ts` | A story's steps as the page shows them: its part titles and chapter and section cards, and the line down the left (the rail map). |
| `shared/story/tags.ts` | Legend tags in a story's words: &lt;Freshwater> becomes a small box in that legend entry's colour, with its entry shown on hover and the colour picked out on the map when clicked. |
| `shared/story/views.ts` | What a story's map does at each step, worked out from its steps: each card's layers and camera, filled in from the card above where the story leaves them out, and each section's closer looks. |
| `shared/streams.mjs` | The portal's streamed layers (docs/LAYER-SPEC.md, "A streamed layer"): drawn from their makers' services each time. |
| `shared/tiles.mjs` | Where a portal's map files are: portal.md's tiles: block -- the tile host the site reads them from, the R2 bucket `npm run layer -- upload` writes them to, and the folder on it this version's layers and outlines sit in. |
| `shared/tools/build-outlines.py` | Builds the map's outline files -- areas drawn as their edges, not coloured in -- from the vector data in the data folder. |
| `shared/tools/check-data.mjs` | A safety check before a build. |
| `shared/tools/cloudflare-redirects.mjs` | The site's redirects (astro.config.mjs) written out as Cloudflare Pages' own _redirects too, as real 301s. |
| `shared/tools/dev-director.mjs` | `npm run dev` only: the Story Director's Save to portal. |
| `shared/tools/dev-photos.mjs` | `npm run dev` takes, lists and serves photos as the live site does, kept in a folder on this Mac (.dev-photos/, never committed) in place of the R2 bucket. |
| `shared/tools/dev-portals.mjs` | /dev/portals/, a page for `npm run dev` only (never in a build): every portal in this repo's portals/ folder, what each one has, and a button that opens it. |
| `shared/tools/dev-streams.mjs` | `npm run dev` answers the streamed layers' addresses (/streams/&lt;id>, /streams/&lt;id>/&lt;z>/&lt;x>/&lt;y>) as the site's worker does, with the same code (shared/tools/streams-handler.mjs). |
| `shared/tools/dev-tiles.mjs` | `npm run dev` reads the map files from the portal's bucket, so a fresh clone of the core shows the whole map with nothing to download first. |
| `shared/tools/docs.py` | The documentation's own checks (npm run check:docs): links, commands, the list of files, and nothing personal committed. |
| `shared/tools/extract-basemap.py` | Cuts our study area out of the huge Protomaps world map to make the basemap file. |
| `shared/tools/extract-names.py` | Writes the portal's map-names.json: the peaks, glaciers, valleys, passes, lakes and local spots the map can name. |
| `shared/tools/extract-terrain.py` | Cuts our study area's heights out of the world elevation data. |
| `shared/tools/layer.py` | The layer tool. |
| `shared/tools/layer_sync.py` | `npm run layer -- sync`. |
| `shared/tools/layers-app/server.py` | The layers app. |
| `shared/tools/narrate.py` | The narration tool. |
| `shared/tools/ontology.py` | `npm run ontology`. |
| `shared/tools/photos-handler.mjs` | The photos people add at a post: taken in, listed, served, and (with a review) approved or removed. |
| `shared/tools/portal-files.mjs` | How code imports a portal's files ('@portal/&lt;file>'). |
| `shared/tools/portal-media.mjs` | Puts a portal's story folders on the site under /media/, beside the core's public/media/ (shared/media.mjs): each tour's folder (&lt;portal>/ecotour/&lt;name>/) at /media/stories/&lt;name>/, Home's (&lt;portal>/home/) at /media/home/, each EcoSite's (&lt;portal>/ecosite/&lt;name>/) at /media/sites/&lt;name>/, all but their .md files; and a media/ folder, if the portal has one, at /media/. |
| `shared/tools/portal.py` | Which portal the Python tools work on and what its settings say; `npm run portal -- check` says what a portal has and lacks. |
| `shared/tools/qlr.py` | Reads a layer's QGIS style (.qlr) into what the map needs: its name, line, credit, concept, how it's drawn (colours, labels) and opacity; says what's missing from it; and can fill in its metadata where it's empty. |
| `shared/tools/release.py` | Makes a release of the core: what every portal on "stable" builds. |
| `shared/tools/render-backdrop.mjs` | Films the slow turn behind Home's A Connected Landscape screen. |
| `shared/tools/render-story.mjs` | Films a story for phones. |
| `shared/tools/story-reload.mjs` | In dev, saving a story file (&lt;portal>/ecotour/&lt;name>/&lt;name>.md, &lt;portal>/home/home.md), or the layers (layers.index.json, layers.json), redraws its pages, as saving code does. |
| `shared/tools/streams-handler.mjs` | A streamed layer's addresses, and the worker's answer for those with a key: /streams/&lt;id> (GeoJSON shapes, one answer) or /streams/&lt;id>/&lt;z>/&lt;x>/&lt;y> (a tile: WMS, picture tiles or vector tiles), asked of its makers' service with the key added here, so the key never reaches the browser. |
| `shared/tools/sw-version.mjs` | Gives the offline cache a new version name when the photos or videos change, so visitors get the new ones and not stale copies. |
| `shared/tools/thin-boundaries.mjs` | Thins &lt;portal>/boundaries.geojson as the story pages import it, so each page's script carries the outlines it draws, not the whole file. shared/story/boundaries.ts imports the file as '?raw&thin' and thins it to what a screen shows. |
| `shared/tools/tiles-worker.mjs` | The site's worker: its own map files, with no domain of its own, the photos people add at its posts (shared/tools/photos-handler.mjs), and its streamed layers, with their keys (shared/tools/streams-handler.mjs). |
| `shared/tools/vector.py` | A vector layer's build (docs/LAYER-SPEC.md, "A vector layer"): a GeoPackage and its QGIS style into vector PMTiles, or, asked to, a GeoTIFF. |

## Served as it is (`public/`)

| File | What it does |
| --- | --- |
| `public/sw.js` | The service worker: keeps pages, media and the map tiles you have looked at, so the site works offline. |

## At the top

| File | What it does |
| --- | --- |
| `astro.config.mjs` | Astro's settings. |

## A portal's files

In a portal's own repo, `<portal>/`. From `shared/portal-files.json`.

| File | Needed by | What it is |
| --- | --- | --- |
| `portal.md` | every portal | The portal's settings and the map's words: the area it opens on and is cut to, the basemap, the intro, the Bear, what you're told standing in a layer |
| `boundaries.geojson` | every portal | The study area (the first feature): its edge is drawn on the maps and every count is made inside it |
| `layers.index.json` | map | Every data layer and the map's headings, written by `npm run layer -- sync` from the portal's data folder (docs/LAYER-SPEC.md). Never edited by hand |
| `layers.json` | map | Changes to layers.index.json's layers by id (sandbox, words, groups, scale, role, hide, order) |
| `themes.json` | map | Each of the map's headings' description (or another name), by id |
| `MAP_THEMES.md` | map | Preset map views, shown as cards on the map's search page: each a title, a line about it, its layers (opacity, colours), where to go, and how to read it |
| `outlines.json` | map | Areas drawn as their edges, and the vector files they're cut from |
| `places.json` | map | Towns and landmarks, for the map's search and for naming places |
| `map-names.json` | optional | Peaks and their heights, glaciers, valleys, passes, small lakes and local spots the map's Map view can name, written by `shared/tools/extract-names.py` |
| `report-areas.geojson` | ecoprofile | More areas a report can be made for, beyond the study area |
| `brand/ecoscapes-logo.svg` | map | The logo on the map |
| `connections.json` | connections | Where the map's web of connections starts, the links between layers, and short names for them. Each layer's role (Fellow Life, Pressured By, Protected By) is worked out from the ontology, or its own `role` in layers.json (shared/layer-roles.mjs) |
| `ontology/ontology.json` | connections | The ontology the roles and Home's graph come from, written by `portal/tools/extract-ontology.py` |
| `ontology/` | connections | The ontology workbook (SCM-EcoScapes-Ontology_*.xlsx) and the documentation (EcoScapes-documentation-v*.md) it is read from |
| `home/home.md` | home | Home's story, with its backdrop, film, photos and phone clips beside it in home/. Without it there's no Home, and the portal's first page is its tour called home (ecotour/home/home.md), or the map |
| `home/landing.md` | optional | A landing screen ahead of the home tour's welcome, with the organisation's own header: title:, text: and cards: (title, text, link, icon), over home/film.mp4 or home/backdrop.mp4, and menus: (the stories behind the header's three menus). Left out, the home tour opens on the standard welcome |
| `home-concepts.md` | home | Home's big ideas, in place of the network of concepts on its second screen: a # title and a line or two, then a ## heading per idea with its words (go: the story card it opens, colour: as a part's). Left out, the network shows |
| `footer.md` | optional | The organisation's own foot for the pages that scroll (Stories, the posts list, Bugs): colour:, button:, touch: (title, text, buttons), logo:, statement:, columns: (title, links), about: and copyright:, between --- lines. Left out, the plain EcoScapes foot |
| `menu.md` | optional | Full-width menus in the organisation's header: a ## heading for each menu by its name, then a ### title and a few words for its left side, and `- Link name: a line about it` for links that want one (a story chapter's own comes from after its colon). Left out, plain dropdowns |
| `header/wp-nav.html` | home | The WordPress site's header, written by `portal/tools/extract-wp-nav.py` (Nature Squamish only) |
| `header/wp-nav.css` | home | The styles the WordPress header needs |
| `header/wp-body-class.txt` | home | The &lt;body> classes the WordPress styles expect |
| `ecotour/` | ecotour | The tours: a folder each, with its words in a file of the same name (&lt;name>/&lt;name>.md) and its photos and videos beside it; a page each |
| `ecotour/home/home.md` | ecotour | The flagship tour: the portal's first page, at / (unless it has home/home.md) |
| `ecosite/` | ecosite | The EcoSites: a folder each, named for its tour, as the Director's Export to Mobile makes it (site.md, the 360° photo, phone/) |
| `targets.json` | ecoprofile | The targets a report measures an area against |
| `reports/biodiversity-profile.md` | ecoprofile | The area report's template |
| `sandbox-presets.json` | ecoplan | The Data Sandbox's examples: each a name, a line about it, how its layers combine, and the layers with their weights |
| `layer-descriptions.md` | ecoplan | The longer text behind each layer's (i) in the Data Sandbox |
| `media/` | optional | Photos, panoramas, videos and stories filmed for phones, served at /media/ (shared/tools/portal-media.mjs). The core's public/media/ has the animals every portal shares |
