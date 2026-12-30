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
| `src/pages/[datasandbox].astro` | /data-sandbox/: the Data Sandbox (data-sandbox/SandboxPage.astro). |
| `src/pages/[director]/index.astro` | /director/: the Story Director (director/DirectorPage.astro). |
| `src/pages/[director]/preview.astro` | /director/preview/: the story being written, drawn by portal/HomePage.astro. |
| `src/pages/[director]/viewer.astro` | /director/viewer/: the Story Viewer (director/viewer/ViewerPage.astro). |
| `src/pages/[ecoprofile].astro` | /ecoprofile/: the report on an area (ecoprofile/ReportPage.astro). |
| `src/pages/[galleries]/index.astro` | /galleries/: the photos people have shared at each site (site/GalleriesPage.astro). |
| `src/pages/[galleries]/review.astro` | /galleries/review/: the photos people have added at the posts, waiting for a yes (site/ReviewPage.astro). |
| `src/pages/[story]/[slug].astro` | /story/&lt;name>/: a tour on its own page (portal/HomePage.astro). |
| `src/pages/[story]/[slug]/[level].astro` | /story/&lt;name>/&lt;level>/: a story as written for one level of reader (raven-&lt;name>.md, and so on). |
| `src/pages/[story]/index.astro` | /story/: the stories on a map (portal/StoriesMapPage.astro). |
| `src/pages/ecoprofile/[report].astro` | /ecoprofile/everything/: the "Everything we know" report, and the map's other layer reports. |
| `src/pages/index.astro` | /: Home where the portal has home/home.md, else its tour called home (story/home/eagle-home.md), else the Map. |
| `src/pages/manifest.webmanifest.ts` | The install-as-app manifest, made at build from the portal: its names (portal.md's app:) and the colour behind the splash screen and in the phone's bar (the brand's bg). |
| `src/pages/map-boundaries/[...id].json.ts` | Each boundary's outline for the Map (/map-boundaries/&lt;id>.json), read when it's first ticked, reported on or measured. |
| `src/pages/map-docs.json.ts` | The documentation's words for the Map's layers (/map-docs.json), read by the legend's (i) when it is first opened. |
| `src/pages/map.astro` | /map/: the Map (map/MapPage.astro). |
| `src/pages/presenter.astro` | /presenter/: a story's presenter notes, for Present mode (portal/PresenterPage.astro). |
| `src/pages/story-list.astro` | /story-list/: the stories as a list of cards (portal/StoriesPage.astro), for phones and tablets. |

## The Map (`map/`)

| File | What it does |
| --- | --- |
| `map/MapPage.astro` | The whole /map/ page. |
| `map/lib/area-dialog.ts` | The dialog for choosing the area a report is on: draw it, upload a shape, the one already on the map, or a boundary EcoScapes has; and what to call it. |
| `map/lib/area-figures.ts` | How a boundary's figures are worded: its area, perimeter, extents, elevations and furthest points, the same in Boundary stats and the Summary's PDF. |
| `map/lib/area-file.ts` | Reads an area from a file someone uploads -- GeoJSON, KML or KMZ, or a zipped shapefile -- into the shape the area reports count inside, in longitude and latitude whatever projection it came in, thinned if it has more corners than a link can carry. |
| `map/lib/area-stats.ts` | The figures for any boundary: its northernmost, easternmost, southernmost and westernmost points and its centre in BC Albers, its area, perimeter and how far it reaches north to south and east to west; and, read from the terrain file, its elevations and slope. |
| `map/lib/area.ts` | Drawing an area on the map -- a site, a watershed, anywhere -- for a report on what EcoScapes knows about it; or uploading one from a file, or picking a boundary EcoScapes has (the whole study area, the biosphere region, the Squamish Estuary, the District of Squamish). |
| `map/lib/dashboard-png.ts` | The dashboard's Export as PNG: a picture of each indicator's chart, with the EcoScapes logo and "Created with EcoScapes" at its foot. |
| `map/lib/dashboard.ts` | The Map's dashboard: figures for an area of interest (the view, a preset boundary or one drawn), for indicators the reader picks. |
| `map/lib/explore.ts` | The map's front door: one question and a forgiving search box, plus the other ways in. |
| `map/lib/gpx.ts` | A GPX file (a track, route or waypoints from a GPS app) drawn on the Map. |
| `map/lib/ground-maps.ts` | The same view with no layers on it, as a light OpenStreetMap map or a satellite picture: the first two maps of a saved Each layer. |
| `map/lib/layers-pdf.ts` | Save, Each layer: a PDF of the same place as a map and from space, then once for each layer, with its key. |
| `map/lib/lens.ts` | The old lens: a circle dragged over the map that shows another layer through it. |
| `map/lib/map-themes.ts` | Reads a portal's MAP_THEMES.md: the preset map views shown as cards on the map's search page. |
| `map/lib/measure.ts` | Measuring a distance on the map: click points along a route, and the length of the line through them is shown at its end. |
| `map/lib/outlines.ts` | The outlines of the portal's boundaries, each fetched the first time it's needed; and a dark veil kept under one. |
| `map/lib/reports-dialog.ts` | The Area report button's dialog: preset reports and a custom one on the left, the indicators of the one picked on the right, and one button to go on to choosing the area. |
| `map/lib/summary-pdf.ts` | The Summary's Download PDF: a short report of the area, a map of it and each indicator's graph with a line on what it shows. |
| `map/lib/web-graph.ts` | The web as an explorable graph: every map a dot, pulled together by its links, to pan, zoom, pick and follow. |
| `map/lib/web-network.ts` | The web as a network of themes: each ontology theme one big node, the strongest links between themes as ribbons, and a click opens a theme into its maps. |
| `map/lib/web-space-floating.ts` | The floating-nodes 3D web (press W on the 3D view): every map a node in open space, no threads at rest, its threads lit on pointing. |
| `map/lib/web-space.ts` | The web in three dimensions: each theme a glowing ball of its maps, floating with ribbons to the themes it links to, to drag round and look at from any side. |
| `map/lib/web.ts` | The web view. |
| `map/page/address.ts` | Reads the page's address (which layers, what view), makes the map, and writes the address back as things change. |
| `map/page/area.ts` | Drawing or uploading an area and opening its report beside the map. |
| `map/page/boundaries.ts` | Boundaries added to the map from the Map view's Boundaries button (the fourth of its blob): a dialog like the layers' (shared/lib/layer-picker.ts) with a column for each folder the portal's boundaries are in (boundaries/&lt;folder>/), ticked on and off. |
| `map/page/boundary-stats.ts` | Boundary stats, beside Inspect: pick a boundary, or draw or upload one, for its furthest points and centre in BC Albers, its area, perimeter, extents, elevations and slope, marked on the map and copied as a table. |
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
| `portal/HomeTour.astro` | / in a portal whose first page is a tour: &lt;portal>/story/home/eagle-home.md, as its own page shows it. |
| `portal/PresenterPage.astro` | The presenter's notes for a story in Present mode: the words of what's on the projector, what's next, back and on, and a timer. |
| `portal/SiteHeader.astro` | The organisation's own header (&lt;portal>/header/), as the landing page, its stories and the Stories page wear it. |
| `portal/StoriesMapPage.astro` | The list of stories (/story/) as a full-screen map: each story an icon chip on its pin, opening to a card; click it for its numbered stops, joined by a dotted line. |
| `portal/StoriesPage.astro` | The list of stories, a card each: /story-list/, where phones and tablets are sent from the stories map. |
| `portal/StoryCredits.astro` | One line on a story's welcome: who wrote it, who narrates it (in the voice the reader has picked), and how long it takes. |
| `portal/WelcomePlayer.astro` | A site photo's narration player: play or pause, start again, and how far through, and which of two voices where the story has two. |
| `portal/WhoChooser.astro` | "How would you like to explore EcoScapes?" on a story's welcome, the home story's too: Eagle, Raven or Bear (shared/lib/reader.ts). |
| `portal/lib/docs.ts` | Reads the EcoScapes documentation (the markdown file in the project root) into the levels the home page shows: sections, their topics, each topic's parts, and the data layers under each part. |
| `portal/lib/graph.ts` | The ontology as a living constellation: every concept a dot, laid out as a radial tree (the root in the middle, the three acts round it, their parts further out), drifting gently. |
| `portal/lib/mega-menu.ts` | The header's full-width menus: each menu a portal's menu.md names drops as a panel, its intro on the left and the menu's own links beside it (cards, or columns under headings where the menu has sub-menus). |
| `portal/lib/nav.ts` | Makes the WordPress header's Landscapes, Biodiversity and Connectivity menus the three main stories, each opening onto its parts (from an older header without Landscapes, its Biodiversity and Connectivity swapped for them, Learning folded into Resources), drops Share, hides the search, points the logo at this site and the map portal's link at the Map, adds Stories (the list of them) after the three, and the Map to the phone menu. |
| `portal/lib/org-header.ts` | The organisation's header for a list page (Stories, the photo galleries), its menus made as the landing page makes them. |
| `portal/lib/search-box.ts` | The header's search: WordPress's magnifying glass opens a box here, which sends the words to the organisation's own site. |
| `portal/lib/story.ts` | Reads the story (&lt;portal>/home/home.md) and the portal's ontology (&lt;portal>/ontology/ontology.json) into the steps the home page scrolls through: acts, chapters, sections and stops, each tied to a concept in the ontology and given the documentation's words. |
| `portal/lib/wp-header.ts` | The WordPress header's behaviour, in place of Astra's script: which header shows, the menu button, the submenus, and the header's height for the page to leave room for. |
| `portal/presenter-time.ts` | The presenter notes' clock (portal/PresenterPage.astro): the talk's length shared between its cards, counting down for the talk and for the card showing (past zero, how far over), whether you're ahead or behind, and its plan (▾): the talk's length, and a row a card, its time to change and its name to go to. |
| `portal/presenter.ts` | The presenter notes window's script (portal/PresenterPage.astro): hears what the story page in Present mode is showing and shows its words and what's next; sends back and on; and runs the clock (portal/presenter-time.ts). |
| `portal/story-page.ts` | Everything a story page does in the browser: its map, the cards and the bar, the overview, charts, closer looks, arcs and the tour. |
| `portal/story-video.ts` | Save > Export to video on a story: one card, a run of cards or the whole story filmed as one upright video (1080 x 1920, 30 a second) in this browser, with its narration laid in where each card is held. |
| `portal/tools/extract-ontology.py` | Reads the portal's ontology workbook (.xlsx) into &lt;portal>/ontology/ontology.json, the nodes and links the home page's graph draws, and the Map's links between layers into &lt;portal>/connections.json (below). |
| `portal/tools/extract-wp-nav.py` | lifts the WordPress site's header (logo and both menus) out of a saved copy of its home page, with just the Astra theme rules that style it, so /home/ can wear the same nav. |

## The Story Director (`director/`)

| File | What it does |
| --- | --- |
| `director/DirectorPage.astro` | The Story Director: the story's cards down the left, the story itself in the middle as readers will see it, and the card picked down the right -- its words, map, view, sound and more, a tab each. |
| `director/app.ts` | The Story Director's workings: the story file (the one copy, kept as plain text until Edit as Markdown first opens its editor), saved in this browser as it changes, with earlier versions; the cards (./tree), the card picked (./form) and the story itself (./stage) kept in step with it and each other; framing a card's view on the map; opening, starting and downloading a story, with its site add-on if it has one (./site); and the keys. |
| `director/form.ts` | The card picked, down the right of the director: its title and words, its map (layers picked from a searchable list, each with its year, opacity and colours), its view (framed on the map itself), what marks its place (a pin or an area) and the rest under its More tab. |
| `director/legend-times.ts` | The Story Director's timeline, under the preview: one clock for everything a card does as it's read. |
| `director/lib/build.ts` | The story file as the Build tab sees it -- its cards in order, each with its settings and words -- and the changes the tab makes to it: rename, set a setting, set the map's layers, set the words, add, move and delete a card. |
| `director/lib/editor.ts` | The story file's editor in the director (CodeMirror): markdown with the headings, settings and notes picked out, the card the preview shows lit, and the few calls the page needs -- the text, changes to it, the line the cursor's on, going to a line. |
| `director/lib/stories-file.ts` | Reads a portal's stories.md (the stories page's groups, and the stories in each) for the Story Director's Stories page box, and writes it back with its notes (&lt;!-- -->) where they were. |
| `director/lib/story-file.ts` | The story file, the one copy, as the director keeps it: plain text until Edit as Markdown is first opened, then the editor (./editor, CodeMirror), loaded only then. |
| `director/media.ts` | A story's photos and videos in the Story Director: added from a file picker or dropped on a card's words, a photo made about 1600 px wide on the way in (docs/CONTENT.md), kept in this browser (shared/story/local-media.ts) and named in the story as they will be in its media folder. |
| `director/narration.ts` | A card's narration recording in the Story Director: play it, and say when the card's narration words have changed since it was made. |
| `director/pages.ts` | The portal pages that aren't stories, edited in the Story Director: the front page (home/landing.md), its words and cards; the few words heard before Part 1 in Story view (home/intro-story-view.md), with their clip; and, under npm run dev, the stories page's groups (stories.md). |
| `director/pop.ts` | The director's one pop-up, opened by a button: a list to pick from (a layer, its colours, a card to add, a problem to go to), with a search box where the list is long. |
| `director/site.ts` | A story's site add-on in the Story Director: the 360° photo that opens the story at a post, where sharing a photo ends it (story/&lt;name>/site.md). |
| `director/stage.ts` | The story as readers will see it, in the middle of the director: the story page in preview (/director/preview/), drawing the story kept in this browser. |
| `director/state.ts` | What the Story Director shares across its parts: what the page was built with (the site's stories, layers and colour schemes), keeping things in this browser, a new story to start from, and a few small helpers. |
| `director/tagpick.ts` | Typing &lt; in a card's words (or its Interpret this layer line) lists the legend entries of the layers on the card's map to pick from, and writes the one picked as a tag, like &lt;Freshwater>. |
| `director/tip.ts` | The little "?" beside a heading in the director: clicked, a short note on what goes there and what it's for, until a click anywhere else (or Escape). |
| `director/tree.ts` | The story's cards down the left of the director, in order and nested as the story has them: click one to pick it (and go to it), fold a part or chapter away, drag one (with the cards under it) to a new place, ↑ ↓ to move through them. |
| `director/versions.ts` | A story's versions in the Story Director: the main one and the story itself for Eagle, and those written for Raven and Bear (raven-&lt;name>.md, bear-&lt;name>.md), which there are, and a new one started from the main story. |
| `director/viewer/ViewerPage.astro` | The Story Viewer: a story file dropped in (or chosen) is checked against the site -- its headings, settings, layers and colours -- and then viewed as readers will see it, or presented, or (with errors) sent to the Story Director to fix. |
| `director/viewer/viewer.ts` | The Story Viewer's workings: a story file dropped or chosen, read in this browser, checked as the site would check it (the story's own problems, and its maps: layers, colours, years and charts the site has); then the story shown as readers see it, or in Present mode (the story page in preview, drawing the file kept here under its own name, apart from the Story Director's), or put into the Story Director to fix. |
| `director/voice-worker.ts` | The Director's narration voice, in a worker so the page stays usable: Kokoro (kokoro-js, the model kept by the browser once fetched) reads a card a sentence at a time, saying the words in the pronunciation list as written there, and hands back the sound and when each sentence starts. |
| `director/voice.ts` | Narration made in the Story Director: a card's words as they're to be read, sent to the voice (./voice-worker), and what comes back made into a clip kept with the story's photos, for its preview and download. |
| `director/words.ts` | The box a card's words are written in, in the Story Director. |

## The site add-on (a story's 360° photo and photo sharing) (`site/`)

| File | What it does |
| --- | --- |
| `site/GalleriesPage.astro` | The photos people have shared at each site, one gallery a site: /galleries/. |
| `site/ReviewPage.astro` | Where the photos people add at the posts are checked: each one waiting, with Approve and Remove, and every one already up, with Remove. |
| `site/components/Animal.astro` | One animal's page (eagle, raven or bear): a big picture and a short note on how it sees. |
| `site/components/Capture.astro` | The panel where a visitor takes or picks their own photo of the place and sends it on. |
| `site/components/PanelNav.astro` | The back and next arrows along the bottom of each panel. |
| `site/components/Panorama.astro` | The 360 view you turn around in, with markers on it. |
| `site/components/SiteEnd.astro` | A site's ending: take or pick a photo from the post and share it. |
| `site/components/SiteOpening.astro` | A site's welcome: the 360° photo from the post, the words over it, and two ways in, the story or straight to sharing a photo. |
| `site/lib/photo-checks.ts` | That a photo was taken here, just now, before it can be sent. |
| `site/lib/photo-prep.ts` | A photo made ready to send, on the phone, before anything leaves it: turned the right way up, 2500 px on its long edge (never larger than it was), and a 480 px thumbnail for the gallery's strip. |
| `site/tools/hero-integration.mjs` | Plugs hero.mjs into Astro so the opening pictures redo themselves on every build, and on save while developing. |
| `site/tools/hero.mjs` | Makes the opening picture of a post by cutting a flat photo out of its 360 panorama at the angle the post asks for. |
| `site/tools/prepare-pano.sh` | Shrinks a big panorama from the stitcher to a size a phone can load on a weak signal. |
| `site/tools/unpublished.mjs` | If a site is switched off (published: false), this also takes its 360° photo out of the finished site. |

## EcoProfiles (`ecoprofile/`)

| File | What it does |
| --- | --- |
| `ecoprofile/ReportPage.astro` | The Biodiversity Profile Report for an area drawn on the map, at /ecoprofile/#area=...: its template (&lt;portal>/reports/) read and checked here, when the site is built, and filled in for the area in the browser -- nothing about the area leaves it. |
| `ecoprofile/lib/everything.ts` | Writes the "Everything we know" report template -- a section for every layer that can be counted, in the report template's own format -- from the portal's layers and documentation, so it never drifts from them. |
| `ecoprofile/lib/paired.ts` | Reads a two-measure class's label ("Low Resilience/Med Criticality") into its halves, and a tag into its parts. |
| `ecoprofile/lib/pdf.ts` | The report as a PDF file, made in the browser: its cover and then its pages, each drawn as a picture of the paper report (modern-screenshot) and put on a US Letter page (jsPDF), with a line at the foot of each. |
| `ecoprofile/lib/plain.ts` | What the question-and-answer report (a template with `layout: questions`) draws: its large figures, the list of answers at its front, how much of each kind of land is protected, and where the services come from. |
| `ecoprofile/lib/render.ts` | Fills a report template in for one area, in the browser: counts each layer it names inside the area (and across the study area, to compare), then writes its words, numbers and charts, and leaves a place for each map. |
| `ecoprofile/lib/snapshot.ts` | The report's maps: each drawn once on a hidden map -- the light base map, the layer in its makers' colours, everything outside the area faded, the area outlined -- and kept as a picture, sharp enough to print. |
| `ecoprofile/lib/split.ts` | The tiles of one kind of ground in one or two colours (render.ts SplitAsk): drawn into the report's maps (snapshot.ts) and, for the part one figure counts, on the live map (map/page/area.ts). |
| `ecoprofile/lib/template.ts` | Reads a report template (&lt;portal>/reports/*.md) -- its settings block, then its words with {{tags}} for every number, map and chart -- into plain data, and lists anything wrong with it by line. |

## Shared by more than one part (`shared/`)

| File | What it does |
| --- | --- |
| `shared/brand/brand.mjs` | A portal's own look: the colours and font its pages wear, from the `brand:` block of &lt;portal>/portal.md. |
| `shared/brand/defaults.mjs` | EcoScapes's own look: every colour and the font a portal's brand can set (shared/brand/brand.mjs), and what one that sets none wears. |
| `shared/comments.mjs` | Whether this portal takes comments on the map, from portal.md's comments: setting, read the same way by the build, the dev server and the pages. |
| `shared/components/AnimalButton.astro` | The tall button in the corner that opens an animal's page. |
| `shared/components/AnimalPills.astro` | The animal pill in a page's near corner, or flat in the middle of its foot: the animal the page is seen through (eagle or raven). |
| `shared/components/Banner.astro` | The photo across the top of a list page, with its title and a few words. |
| `shared/components/Catalogue.astro` | A catalogue of stories or posts: its title, then each theme as a row of cards that scrolls sideways. |
| `shared/components/DemoMark.astro` | The label on every page of a demonstration portal (portal.md's demo:), saying it's a demo and not an official site. |
| `shared/components/PhoneGate.astro` | What a phone sees instead of a desktop-only page: what it is, and a way to email yourself the link. |
| `shared/components/SiteFooter.astro` | The foot of the pages that scroll (Stories, the posts list, Bugs): whose portal it is, how to reach them, the licence line, and EcoScapes's own line, which is the same in every portal. |
| `shared/components/SiteMenu.astro` | The menu button that joins the parts of EcoScapes up: Home, the Map, Stories and the Sandbox, each only where the portal has it. |
| `shared/components/SitePill.astro` | The pill at the top centre of a portal with no header of its own: Home, Stories and Map, each only where the portal has it. |
| `shared/layer-roles.mjs` | Each layer's role on the map's web (Fellow Life, Pressured By, Protected By), worked out when the site builds rather than kept in a list: the layer's own `role` in layers.json if it has one, else its concept's in the ontology (&lt;portal>/ontology/ontology.json), or the nearest concept over it, its sub-theme's or its theme's. |
| `shared/layers-file.mjs` | A portal's layers as every page and check reads them. |
| `shared/layouts/Shell.astro` | The frame every page sits in: the head of the page, fonts, install-as-app tags and the shared styles. |
| `shared/lib/area-count.ts` | Works out how much ground each of a layer's values covers inside an area -- the whole study area, what's on screen, a shape someone drew -- in hectares, for the story's charts and the area reports. |
| `shared/lib/brand-colour.ts` | A brand colour as the page has it (--brand-&lt;name>, set on &lt;html> by Shell from &lt;portal>/portal.md), for what CSS can't reach: a canvas, a map layer's paint. |
| `shared/lib/catalogue.ts` | The catalogue of stories (/story/): themes, each a row of cards, from a file in the portal. |
| `shared/lib/comment-box.ts` | The Add a comment box: a small dialog with one text box, opened from What's here (a story's, or the Map page's): a few words on what comments are for and who sees them, then one text box. |
| `shared/lib/compass.ts` | Reads the phone's compass. iPhone and Android do it differently, so this smooths that over. |
| `shared/lib/contour-lines.ts` | Turns a grid of heights into contour lines. |
| `shared/lib/contours.ts` | Contour lines on the map, switched on in the Map view panel. |
| `shared/lib/coords.ts` | Reads a typed or pasted latitude and longitude. |
| `shared/lib/goto.ts` | The Map's Locate button card: locate me, or coordinates (a story's button just locates). |
| `shared/lib/grey.ts` | Reads a map file's picture back as the values it holds, a byte a pixel, and checks they're the values that were built. |
| `shared/lib/guide.ts` | The guide: when to offer a tour or the narration, the small card that asks, and where to find it after. |
| `shared/lib/held-clock.js` | A clock that can be stopped, for filming a page a frame at a time. |
| `shared/lib/help-stops.mjs` | The help tours' stops, for stories and /map: what each part of the screen is, and where. |
| `shared/lib/help-tour.ts` | The help tour: the page set up with everything showing, and a light moved over its parts. |
| `shared/lib/keep-awake.ts` | Keeps the screen from sleeping while a narration is playing. |
| `shared/lib/layer-picker.ts` | A dialog listing every map by chapter and section, with a search box and tick boxes, to add many at once. |
| `shared/lib/layers.ts` | Reads the layer list (layers.index.json) and gives each page the layers it needs. |
| `shared/lib/leave.ts` | The 'Are you sure you want to leave the map?' question. |
| `shared/lib/map-names.ts` | The names on the map's ground (peaks and their heights, valleys, rivers, lakes, glaciers, villages), each kind switched on or off in the Map view. |
| `shared/lib/map-sheet.ts` | Saving a map as a picture: the view as it is, or a finished map with its keys. |
| `shared/lib/map-tips.ts` | Tips and features of the EcoScapes map, each with the icon of the button it is about, for the ticker shown while a report is made. |
| `shared/lib/map-tools-markup.ts` | The markup of the map's basic buttons (map-tools.ts), for a page's server side as well as its script. |
| `shared/lib/map-tools.ts` | The map's basic buttons, the same on every map page: zoom, move, 3D, light map, save. |
| `shared/lib/map-view.ts` | The Map view panel's parts, shared by the Map and the stories: the satellite picture, its shading, the names' ticks and the panel's buttons. |
| `shared/lib/mercator.ts` | Where a longitude and latitude fall on the web map's grid, and back again. |
| `shared/lib/model.ts` | The Sandbox's scoring rules, in one place. |
| `shared/lib/nudge.ts` | The nudge: once someone has got going in one mode, ask if they'd like the next one. |
| `shared/lib/paint-worker.ts` | Colours the map's data tiles in the background. |
| `shared/lib/palettes.ts` | The colour ramps the Sandbox can paint a score in. |
| `shared/lib/paths.ts` | Builds every file address in one place, so the site works at the top of a domain or under a folder, and big map files come from the tile host. |
| `shared/lib/phone.ts` | The one test for 'is this a phone'. |
| `shared/lib/pmtiles.ts` | The map files' reader for the pages (PMTiles), mended so a file whose first piece failed to arrive is asked for again, not failed for the rest of the visit. |
| `shared/lib/portal.ts` | The portal this site is built for, as the pages see it. |
| `shared/lib/posts.ts` | Decides which posts show: all of them while developing, only published ones in the real site. |
| `shared/lib/quick-ref.ts` | H labels everything on screen at once, for a story or /map: a box round each part, what it does, and an arrow. |
| `shared/lib/reader-picker.ts` | The header's mode button (Eagle, Raven, Bear) and the box that drops from the bar to change it. |
| `shared/lib/reader.ts` | Who's reading: Eagle, Raven or Bear. |
| `shared/lib/save.ts` | What the map and the Sandbox share for saving a picture of the map. |
| `shared/lib/score-layer.ts` | Draws the Sandbox's coloured score map, using the graphics card to score every pixel at once. |
| `shared/lib/setups.ts` | Keeps the Sandbox setups a visitor has saved and named, in their own browser, and reads and writes them as a file. |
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
| `shared/lib/whatif.ts` | Works out what a site or road sketched in the Sandbox would change: how far its effects reach, and what they do to each layer's values. |
| `shared/media.mjs` | Where a /media/... file lives. |
| `shared/modules.mjs` | The modules a portal can have beside the Map, where each lives, and whether this portal has it. |
| `shared/photos.mjs` | Whether this portal takes photos at its posts, and on what terms: portal.md's photos: block, read the same way by the build, the dev server and the pages. |
| `shared/portal-dir.mjs` | Which portal this build is for. |
| `shared/story/area-files.ts` | An area drawn from a GeoJSON file kept beside the story (area: parks.geojson). |
| `shared/story/area.ts` | An area drawn on a story's map in place of a pin: its outline and a light fill in the card's colour, and its label (small, or set as a big bold heading) at its middle or where it's placed. |
| `shared/story/boundaries.ts` | The boundaries a story's area can be, by name (area: biosphere-region), in place of corners drawn by hand: EcoScapes' own, from &lt;portal>/boundaries.geojson, each thinned to what the screen shows. (Uploaded ones can join them here later.) |
| `shared/story/boundary-names.ts` | The boundaries a story's area can name (area: biosphere-region), and what they're called: kept apart from their shapes (boundaries.ts) so reading a story file doesn't carry them. |
| `shared/story/captions.ts` | Captions from a subtitle file beside a recording, read at build time. |
| `shared/story/chart.ts` | A story card's chart: how much of the area each of a map's classes covers, as bars in the map key's own colours, worked out from the counts in shared/lib/area-count.ts. |
| `shared/story/files.ts` | The story files, read at build time. |
| `shared/story/flyover.ts` | The camera's way through a card's timed views (view-at:) when it flies over them (flyover: yes) rather than going to each in turn: one smooth path, at each view as its second comes, setting off from the first and stopping at the last. |
| `shared/story/geojson-ring.ts` | Reads a GeoJSON file into the outlines a story card's area: line holds: every polygon's outer ring and its holes, as longitude, latitude pairs, the biggest first, rounded to about 1 m and thinned to a few hundred corners in all. |
| `shared/story/local-media.ts` | Photos and videos added to a story in the Story Director (or in a zip opened in the Story Viewer), kept in this browser until the story is downloaded. |
| `shared/story/map-stack.ts` | Reads a story step's map -- one layer, or several laid over each other -- from the one string it travels as. |
| `shared/story/mode-switch.ts` | Changing mode part way through a story: the map's picture is carried over to the reader's new version, so it looks like one page. |
| `shared/story/pano.ts` | A story card that is a panorama, not a map (pano:). |
| `shared/story/parse.ts` | Reads a story file (markdown) into the steps a story page scrolls through: parts, chapters, sections and closer looks, each with its words and what the map does. |
| `shared/story/present.ts` | Present mode on a story page: P opens the story laid out for a projector in a pop-up window of its own (no tabs or bookmarks to show), and turns this window into the presenter's notes (/presenter/, portal/PresenterPage.astro); Shift+P, or ?present in the address, lays this window out instead, with no notes. |
| `shared/story/preview.ts` | The director's side of a story page in preview: the story being written (kept in this browser by the director) drawn in place of the page's own before its script starts, and the messages between the page and the director around it -- where the reader is, what's wrong with the story, and the director asking it to go somewhere. |
| `shared/story/rail-lab.ts` | The story bar, the whole story along the foot of the screen: the card's name, a line a card with each part named under its stretch, and all its chapters in a list. |
| `shared/story/read-view.ts` | The two views of a story on a computer. |
| `shared/story/render.ts` | A story's steps as the page shows them: its part titles and chapter and section cards, and the line down the left (the rail map). |
| `shared/story/speed.ts` | The reader's choice of how fast narration is read. |
| `shared/story/story-icons.ts` | The icons a story can choose with `icon:` above its first heading: a few of Lucide's, by name. |
| `shared/story/tags.ts` | Legend tags in a story's words: &lt;Freshwater> becomes a small box in that legend entry's colour, with its entry shown on hover and the colour picked out on the map when clicked. |
| `shared/story/view-at.ts` | A card's extra camera views (view-at: lines): reading one and writing it back. |
| `shared/story/views.ts` | What a story's map does at each step, worked out from its steps: each card's layers and camera, filled in from the card above where the story leaves them out, and each section's closer looks. |
| `shared/story/voice.ts` | The reader's choice of narrating voice, where a story has two. |
| `shared/story/vtt.ts` | A subtitle file (.vtt) read into a card's captions: a sentence each and when it starts. |
| `shared/streams.mjs` | The portal's streamed layers (docs/LAYER-SPEC.md, "A streamed layer"): drawn from their makers' services each time. |
| `shared/tiles.mjs` | Where a portal's map files are: portal.md's tiles: block -- the tile host the site reads them from, the R2 bucket `npm run layer -- upload` writes them to, and the folder on it this version's layers and outlines sit in. |
| `shared/tools/boundary-folders.mjs` | Reads a portal's boundaries/ folder: folders of GeoJSON files, each one boundary, with an optional QGIS style (.qlr) of the same name beside it, and gives them as features to add to boundaries.geojson's (the study area), each marked with its folder and how to draw it. |
| `shared/tools/build-outlines.py` | Builds the map's outline files -- areas drawn as their edges, not coloured in -- from the vector data in the data folder. |
| `shared/tools/check-data.mjs` | A safety check before a build. |
| `shared/tools/cloudflare-redirects.mjs` | The site's redirects (astro.config.mjs) written out as Cloudflare Pages' own _redirects too, as real 301s. |
| `shared/tools/comments-handler.mjs` | The comments people leave on the map: taken in, one small JSON file each, and listed for whoever collects them. |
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
| `shared/tools/portal-media.mjs` | Puts a portal's story folders on the site under /media/, beside the core's public/media/ (shared/media.mjs): each tour's folder (&lt;portal>/story/&lt;name>/) at /media/stories/&lt;name>/, Home's (&lt;portal>/home/) at /media/home/, all but their .md files; and a media/ folder, if the portal has one, at /media/. |
| `shared/tools/portal.py` | Which portal the Python tools work on and what its settings say; `npm run portal -- check` says what a portal has and lacks. |
| `shared/tools/qlr.py` | Reads a layer's QGIS style (.qlr) into what the map needs: its name, line, credit, concept, how it's drawn (colours, labels) and opacity; says what's missing from it; and can fill in its metadata where it's empty. |
| `shared/tools/release.py` | Makes a release of the core: what every portal on "stable" builds. |
| `shared/tools/render-backdrop.mjs` | Films the slow turn behind Home's A Connected Landscape screen. |
| `shared/tools/render-story.mjs` | Films a story as short upright clips. |
| `shared/tools/story-reload.mjs` | In dev, saving a story file (&lt;portal>/story/&lt;name>/eagle-&lt;name>.md, &lt;portal>/home/home.md), or the layers (layers.index.json, layers.json), redraws its pages, as saving code does. |
| `shared/tools/streams-handler.mjs` | A streamed layer's addresses, and the worker's answer for those with a key: /streams/&lt;id> (GeoJSON shapes, one answer) or /streams/&lt;id>/&lt;z>/&lt;x>/&lt;y> (a tile: WMS, picture tiles or vector tiles), asked of its makers' service with the key added here, so the key never reaches the browser. |
| `shared/tools/sw-version.mjs` | Gives the offline cache a new version name when the photos or videos change, so visitors get the new ones and not stale copies. |
| `shared/tools/thin-boundaries.mjs` | Thins &lt;portal>/boundaries.geojson as the story pages import it, so each page's script carries the outlines it draws, not the whole file. shared/story/boundaries.ts imports the file as '?raw&thin' and thins it to what a screen shows. |
| `shared/tools/tiles-worker.mjs` | The site's worker: its own map files, with no domain of its own, the photos people add at its posts (shared/tools/photos-handler.mjs), the comments they leave on the map (shared/tools/comments-handler.mjs), and its streamed layers, with their keys (shared/tools/streams-handler.mjs). |
| `shared/tools/vector.py` | A vector layer's build (docs/LAYER-SPEC.md, "A vector layer"): a GeoPackage and its QGIS style into vector PMTiles, or, asked to, a GeoTIFF. |

## Served as it is (`public/`)

| File | What it does |
| --- | --- |
| `public/sw.js` | The service worker: keeps pages, media and the map tiles you have looked at, so the site works offline. |

## At the top

| File | What it does |
| --- | --- |
| `astro.config.mjs` | Astro's settings. |
| `data-sandbox/SandboxPage.astro` | The Data Sandbox page. |
| `data-sandbox/lib/stats-worker.ts` | Counts how much area scores above a cut-off. |
| `data-sandbox/tools/bench-sandbox.mjs` | Times the Sandbox through the same steps each run, so I can tell whether a change made it faster or slower. |
| `data-sandbox/tools/test-sandbox.mjs` | Plays through the Sandbox in a real browser (every example, sharing, downloads) and reports anything that breaks. |

## A portal's files

In a portal's own repo, `<portal>/`. From `shared/portal-files.json`.

| File | Needed by | What it is |
| --- | --- | --- |
| `portal.md` | every portal | The portal's settings and the map's words: the area it opens on and is cut to, the basemap, the intro, the Bear, what you're told standing in a layer |
| `boundaries.geojson` | every portal | The study area (the first feature): its edge is drawn on the maps and every count is made inside it. Every other boundary is a file in boundaries/ |
| `boundaries/` | map | Every boundary but the study area, one .geojson each (all its polygons are the one boundary), in folders so the Map view's Boundaries list isn't one long list: boundaries/&lt;folder>/&lt;name>.geojson, with an optional &lt;name>.qlr beside it (saved from QGIS as Single symbol) for its edge colour, width and fill. A folder's name is its column (docs/NEW-PORTAL.md) |
| `layers.index.json` | map | Every data layer and the map's headings, written by `npm run layer -- sync` from the portal's data folder (docs/LAYER-SPEC.md). Never edited by hand |
| `layers.json` | map | Changes to layers.index.json's layers by id (sandbox, words, groups, scale, role, hide, order) |
| `themes.json` | map | Each of the map's headings' description (or another name), by id |
| `MAP_THEMES.md` | map | Preset map views, shown as cards on the map's search page: each a title, a line about it, its layers (opacity, colours), where to go, and how to read it |
| `outlines.json` | map | Areas drawn as their edges, and the vector files they're cut from |
| `places.json` | map | Towns and landmarks, for the map's search and for naming places |
| `map-names.json` | optional | Peaks and their heights, glaciers, valleys, passes, small lakes and local spots the map's Map view can name, written by `shared/tools/extract-names.py` |
| `brand/ecoscapes-logo.svg` | map | The logo on the map |
| `connections.json` | connections | Where the map's web of connections starts, the links between layers, and short names for them. Each layer's role (Fellow Life, Pressured By, Protected By) is worked out from the ontology, or its own `role` in layers.json (shared/layer-roles.mjs) |
| `ontology/ontology.json` | connections | The ontology the roles and Home's graph come from, written by `portal/tools/extract-ontology.py` |
| `ontology/` | connections | The ontology workbook (SCM-EcoScapes-Ontology_*.xlsx) and the documentation (EcoScapes-documentation-v*.md) it is read from |
| `home/home.md` | home | Home's story, with its backdrop, film, photos and phone clips beside it in home/. Without it there's no Home, and the portal's first page is its tour called home (story/home/home.md), or the map |
| `home/landing.md` | optional | A landing screen ahead of the home tour's welcome, with the organisation's own header: title:, text: and cards: (title, text, link, icon), over home/film.mp4 or home/backdrop.mp4, and menus: (the stories behind the header's three menus). Left out, the home tour opens on the standard welcome |
| `home-concepts.md` | home | Home's big ideas, in place of the network of concepts on its second screen: a # title and a line or two, then a ## heading per idea with its words (go: the story card it opens, colour: as a part's). Left out, the network shows |
| `footer.md` | optional | The organisation's own foot for the pages that scroll (Stories, the posts list, Bugs): colour:, button:, touch: (title, text, buttons), logo:, statement:, columns: (title, links), about: and copyright:, between --- lines. Left out, the plain EcoScapes foot |
| `menu.md` | optional | Full-width menus in the organisation's header: a ## heading for each menu by its name, then a ### title and a few words for its left side, and `- Link name: a line about it` for links that want one (a story chapter's own comes from after its colon). Left out, plain dropdowns |
| `header/wp-nav.html` | home | The WordPress site's header, written by `portal/tools/extract-wp-nav.py` (Nature Squamish only) |
| `header/wp-nav.css` | home | The styles the WordPress header needs |
| `header/wp-body-class.txt` | home | The &lt;body> classes the WordPress styles expect |
| `story/` | stories | The tours: a folder each, with its words in a file of the same name (&lt;name>/&lt;name>.md) and its photos and videos beside it; a page each. One with a site.md and pano.jpg is a site too (docs/SITES.md) |
| `story/home/eagle-home.md` | stories | The flagship tour: the portal's first page, at / (unless it has home/home.md) |
| `targets.json` | ecoprofile | The targets a report measures an area against |
| `reports/biodiversity-profile.md` | ecoprofile | The area report's template |
| `sandbox-presets.json` | sandbox | The Data Sandbox's examples: each a name, a line about it, how its layers combine, and the layers with their weights |
| `layer-descriptions.md` | sandbox | The longer text behind each layer's (i) in the Data Sandbox |
| `media/` | optional | Photos, panoramas, videos and stories filmed for phones, served at /media/ (shared/tools/portal-media.mjs). The core's public/media/ has the animals every portal shares |
