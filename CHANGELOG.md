# Changelog

Every release of the EcoScapes core, newest first (shared/tools/release.py).

## v2.17.2 (2026-12-29)

- **A summary for an area you draw.** The Map's Summary can be drawn for any area, without opening the full report. It takes up to 12 indicators, and unticking one takes it off the map. Focus dims everything outside the area.
- **Download the Summary as a PDF**: a map of the area, its boundary stats, and each indicator's chart and description.
- **Save, Map: Each layer.** A new PDF of the same place as a map, a satellite picture, then once for each layer, with keys cut to the colours that are there. It has a link and a QR code back to the map.
- **Name your picture.** A name box (25 characters) when saving Map: View or Map: Each layer.
- **The EcoScapes emblem** sits faintly in the bottom left of saved maps.
- **Links keep the Summary.** A shared link opens the Summary as it was. A link to a drawn area stays on the area and doesn't ask for the visitor's location.
- **The Summary makes room.** It shrinks to a bar when another map tool is opened, and a drawn area stays on the map in Filter, Pizza and Opacity.
- **Fixes:** the legend no longer scrolls sideways, and saving before the map has loaded says so.
- **Analytics:** new event `map_summary_pdf`. Nothing for a portal to do.

## v2.17.1 (2026-12-29)

- **Changing mode part way through a story is smoother.** The map stays on screen and the reader is taken to the start of the part they were in, in their mode's version. Nothing for a portal to do.

## v2.17.0 (2026-12-28)

- **Three ways to explore.** A mode button in the header, and a question on a story's welcome: Observe (read the story), Appreciate (explore the maps as you go) and Act accordingly (dig into the maps and data). Phones stay on Observe.
- **The Map fits the mode.** Observe's legend heads each description "What is this data?". Act puts it behind Show more and has a tray of its own: More (guide, shortcuts, credits), Copy link, Methods and data, and Add a comment.
- **What's here is one click.** Clicking the map drops a pin and opens a small card under the legend with each map's value there; its × takes it away.
- **A nudge to the next mode** once someone has got going on the Map or finished a story.
- **The star in All maps is explained**, and hovering it shows which maps it works with.
- **Story files:** a story's main file may now be `eagle-<name>.md`. The old `<name>.md` still works, so nothing to do.
- **Optional:** `published:` under `ontology:` in `portal.md` makes "Full documentation" link to where your documentation is published (docs/CONTENT.md).
- **Analytics:** new events `mode_chosen`, `mode_time` and `mode_nudge`.

## v2.16.15 (2026-12-26)

- **The map plays a layer's years like the stories do.** A layer with years has "Through time" on its legend card: a gold-edged player along the foot of the map, to play the years or jump to one, each stretch filling as it goes. Nothing for a portal to do.
- **The satellite pictures have their legend card back.** True and False Colour (Satellite) show a card on the map even without a key, so their years open like every other layer's. A saved picture's sheet no longer leaves a gap where a key would be.
- The map's opening question no longer asks "When": the years come from a layer's legend card.

## v2.16.14 (2026-12-24)

- **A label for demonstration portals.** `demo: true` in `portal.md` shows "Technology demo · Not an official site" on every page. Or give it your own words.
- **A terrain file of its own.** `terrain:` in `portal.md` names a portal's terrain file, so portals can share a bucket. Nothing to do if yours has its own bucket.
- **A menu where there's no header.** A portal without a `header/` now has a small Home, Stories and Map menu at the top of its pages.

## v2.16.13 (2026-12-23)

- **The foot of every page.** The line is centred, and gives the portal's own build and the day it last changed, then the EcoScapes version, build and release day. The portal's build links to its list of changes on GitHub, and the version to its release notes.
- **The portal's build counts itself**, one for every commit to the portal. Nothing for a portal to do. To start from a higher number, add `builds_before` to `core.json` (docs/ARCHITECTURE.md).

## v2.16.12 (2026-12-23)

- **Header menus.** Every menu with photo cards opens to the same height, and so does a menu of link columns. Any link in `menu.md` can wear a photo: put `![](/media/menu/photo.webp)` after its line.
- **Fix.** On a story's welcome, Explore Map and Access our Data are the same size as Start the story.
- **Fix.** The line under the last heading in a menu of link columns is straight.

## v2.16.11 (2026-12-23)

- **Header menus.** A story's menu has a "From the start" link to its welcome, with "Or jump in here" over its parts. In `menu.md`, `- Part name: hide` leaves a part out of the menu, and under `## Stories`, `- /story/<name>/: a line about it` features that story as a card beside a "View all stories" link. Nothing changes under Stories until you add one (docs/CONTENT.md).
- **An offer to listen.** Someone who scrolls past a story's welcome and presses Next is asked once if they'd like the narration on, on computers and phones. Nothing for a portal to do.
- **Larger photos on a view.** `view-size: large`, or Photo size in the Story Director, makes the photo pinned to a view bigger. One with no room above its pin now hangs below it.
- **Views.** A card whose first view is at the very start opens on it. Flyovers glide over the mountains rather than rising and falling with the ground. In the Director, Same as card gives a view the card's own framing.
- **One legend entry at a time.** Put `only` after an entry's seconds on a `legend:` line and the rest of the layer stays hidden before and after. In the Director: press the highlight's bar, then Before and after.
- **References** show in small at the foot of a card on a computer, over the map's key, and on part title cards too.
- **Fix.** The Director could save a view's photo size on the wrong line. It no longer does.

## v2.16.10 (2026-12-23)

- **A simpler welcome for every story.** The question is now "Which sounds most like you?", with four short answers and icons. "I'm new here" is already picked, so a newcomer starts with one press. The row of the story's parts is gone from the welcome, and more of the film shows. Nothing for a portal to do.
- **Narration made again in the Director** gets a new file name when the voice or the pronunciations change, so readers hear the new recording rather than the old one kept by their browser.
- **Closer looks** play a recording that's still only in the Director's browser.
- **Releases** rebuild a portal that's busy building when the release goes out.

## v2.16.9 (2026-12-22)

- **Flyover.** A card with two or more timed views can fly through them in one smooth move instead of going to each in turn: the Flyover button beside Views in the Story Director, or `flyover: yes` on the card (docs/CONTENT.md). Off unless you turn it on.
- **Stories in groups in the Director.** Its Stories menu lists the main stories, the others, sites and pages under their own headings, and its search hides what doesn't match.
- **Edit the stories page in the Director.** On your own computer (`npm run dev`), Stories page changes the groups in `stories.md`, the stories in each and their order, and Save to portal writes it. Restart `npm run dev` first.
- **Smaller recordings.** Narration made in the Director is saved as `.m4a`, about a tenth the size of the `.wav` it was. Recordings a portal already has still play.
- **A lighter map.** The map page is less than half the size it was, with boundaries loaded as they're needed, and it no longer redraws when nothing is changing. Overlapping boundaries are worked out much faster.
- **Fixes** across the map, stories, Director, reports and Data Sandbox. The Director's History keeps a story's five most recent versions.

## v2.16.8 (2026-12-22)

- **30x30 report.** One plain question for each target, with a figure or two and a map. Change report in the panel picks another report for the same area, and the × closes it and takes the area off the map.
- **Everything we know.** Continuous maps (elevation, species habitat and so on) are now included: how much of the area falls in each legend band, and how it compares with the whole region. In the panel every layer has a Show on the map button and an (i) for its documentation. The map no longer changes as you scroll.
- **Reports button** on the map's opening screen.
- **Tool buttons.** The pop-out tools sit half a step off the main column, and lay themselves out from however many buttons they hold.

## v2.16.7 (2026-12-22)

- **More views on a card.** A card can move the camera to other places while it's read, each with its own name, pin, short card and photo. Readers step through them with previous and next. Nothing for a portal to do.
- **One timeline in the Story Director.** Views, layers, key highlights and years are timed on one clock under the preview. New `layers-at:` lines show a layer part way through, and `pause:` waits longer before moving on (docs/CONTENT.md).
- **Closer looks.** Stories that have them still work, but the Director no longer offers new ones: give a card more views instead.
- **Narration.** Readers can have it read at 0.8x, 1x, 1.25x or 1.5x. In the Director you can record a card that's missing a recording, or record one again.
- **Story pins** can be set in the Director, under Intro.
- **Boundaries.** Reorder the ones that are ticked and set each one's edge and fill. A shared link keeps the order and the styles.
- **Boundary stats.** Under Interpret: furthest points, area, perimeter, extents, elevations and slope for a boundary or a drawn or uploaded area, with a copy as a table.
- **Menus and the stories map.** Header menus can show photo cards (docs/CONTENT.md), and the stories map has a wider side bar with the story's photo.

## v2.16.6 (2026-12-21)

- Pronunciation list: a word matches either apostrophe

## v2.16.5 (2026-12-21)

- **A welcome page for every story.** The title, a short intro, the parts and the reader question, with no narration. The story then starts on its opening card, which is read aloud. For a portal: add `intro:` lines above a story's first heading (or use the Director's Intro row); without them the welcome shows the first card's words.
- **Narration in the Story Director.** Make a card's narration in the browser, upload your own recording with its captions, or record every card at once. A portal's `pronunciations.txt` says how local names are read.
- **Photos in the Director.** A photo shows in the text as a small chip. Click it to set what it shows, the credit and the caption, and drag it between paragraphs.
- **Director tidying.** The legend timing is on the Map tab, Sound is just the narration, and the preview is greyed out with "Refreshing…" while it redraws.
- **Photos open full screen.** Card photos have a full-screen icon.
- **Phones.** One button goes round the captions, colour key, photos and chart, and names what the next tap shows.
- **One guide card.** Stories and the map offer the narration and a screen tour from one small card that can be put away.

## v2.16.4 (2026-12-21)

- **My setups in the Data Sandbox.** Save a map you've made under a name and open it again later. Setups stay in the visitor's own browser, and download as a file to keep or to move to another computer. Nothing for a portal to do.
- **Compare two setups side by side.** A new button in the Data Sandbox puts two maps next to each other that move together, with the area that's a good fit on one, the other, or both. Start from a copy of your map, one of My setups or an example. Links carry the comparison. It needs a window at least 1,024 pixels wide. Nothing for a portal to do.
- Area figures in the Data Sandbox may move very slightly (by about 4 km² in 1,749 in our test): the live map now uses the same rounding as its links.
- **What if we built here?** Sketch a site or a road in the Data Sandbox, choose how far its effects could reach, and see the good fit lost, the change in score, and how much of each mapped corridor it meets. Links, setups and comparisons carry the sketch. It's for comparing ideas, not a forecast. For a portal: say how each layer reacts with `sandbox.built`, and mark corridors with `sandbox.corridor`, in `layers.json` (docs/CONTENT.md). Without them a sketch changes nothing. The Nature Squamish portal has them set.
- **Area reports start from one button.** Select report area opens a single dialog to draw a place, upload one or pick a boundary, with a name that shows in the report. Then Generate report. "Everything we know" is a new report that covers every indicator, and "Reading the map" headings now name the section they belong to.
- **Faster reports.** Maps are drawn at the same time and zoomed in less, and Safari waits less between steps. The loader shows tips about the map while you wait, with a Run in background button and a Cancel. Deleting the area cancels a running report.
- **Layer info shows the map.** The All maps picker's info card shows the layer's picture next to its details, with an Open on map button.
- **Phones.** The Reports blob has a Summary button that opens the Dashboard tab.
- **Add a layer to get started.** An empty map shows a button that opens the search, only while you are on the Map tab.
- **Boundaries.** A Focus on this boundary switch replaces the drop-down, and takes effect when you press Apply.
- **Comment on the map.** Interpret gets a third tool, Comment: click the map where the comment is about. It shows only where a portal takes comments (`comments:` in `portal.md`).

## v2.16.3 (2026-12-18)

- Pick a boundary's colour in the Boundaries dialog, and Focus sits in the dialog's footer

## v2.16.2 (2026-12-18)

- Focus dims everything outside a boundary, the blob's buttons stay in their column in the built site, and the save bar sits under the site header

## v2.16.1 (2026-12-18)

- Docs: list the boundary folder reader in FILES.md
- Boundaries in folders: a boundaries/ folder with .qlr styles, a Boundaries button and dialog on the Map view, and the tool's name over an open blob

## v2.16.0 (2026-12-17)

- **Stories on a map.** `/story/` is now a full-screen map. Each story is an icon on its place (pick one with `icon:`), opening to a preview. Pick it to see its stops joined by a line, and start from any stop. A site sits at its 360° photo.
- **A new way to read a story.** Read view, with a welcome that leads with the story's one claim, who wrote and narrates it, and how long it takes. Simpler controls on a computer, and a story's own closing (`{#END}`).
- **Narration.** Every card can be read aloud from a recording and captions beside the story, with two voices, timed years and key highlights, closer looks narrated, and a narrate tool. The Home story has new wording and recordings.
- **Phones.** Stories fit a phone screen, with captions over a full map, a pull-up sheet for the card and swipe between cards. Phones and tablets keep the card list on `/story/` for now.
- **Export to video.** Save a story as an upright 1080 × 1920 video for a reel or a post, with its narration laid in.
- **Sites.** A story can carry a site's 360° photo, with the photo's Enter story bar and a gentle fade in.
- **The Map.** Curated map cards in a carousel, boundaries from a drop-down, a story pins toggle, an Add a comment button, a refreshed tour, and a tidier toolbar and layer picker.

## v2.15.4 (2026-12-13)

- **The area report's panel stays on screen.** On the map it now opens below its button, so its top no longer goes under the site's menu.
- **The year picker fits laptop screens.** In a story it stands beside the buttons where there isn't the height to sit above them.

## v2.15.3 (2026-12-13)

- **Your own tab icon.** Put a square `favicon.png` (512px) in your portal's `media/` and every page wears it, in the browser tab and on a saved page on an iPhone. Without it the pages keep EcoScapes's mark. See docs/CONTENT.md.

## v2.15.2 (2026-12-13)

- **Leave parts out of an embedded map.** Add `&hide=` after `?embed`, naming any of `legend`, `zoom`, `link` (**Open full map**) and `markers` (pins, dots and place names), with commas between. The credits always show. No change needed in a portal.

## v2.15.1 (2026-12-13)

- **Other stories have your menus in their menu button.** A story that isn't one of the header's menus lists the header's items there, with Home and the Map. No change needed in a portal.
- **Steadier full-width menus.** A menu now opens from the upper part of the header bar, so moving at a slant to its links no longer swaps it for the one beside it.
- **Cards at the end of the home story.** Add `end_cards:` to `home/landing.md`, written like `cards:`, to show them in place of the More stories list. See docs/CONTENT.md. Nothing changes without it.
- **Taller photos at the top** of the EcoTours, EcoSites and Galleries pages.

## v2.15.0 (2026-12-13)

- **Put a map inside an article or a course page.** Add `?embed` to a map's address, before the `#`, and frame it: the map alone with a small key, zoom, the credits and **Open full map**. Scrolling the page it sits in isn't caught by the map. No change needed in a portal.

## v2.14.4 (2026-12-12)

- **A photo across the top of the EcoTours, EcoSites and Galleries pages**, with the title over it, in place of the turning map.
- **Choose your own photos** by putting `ecotour.jpg`, `ecosite.jpg` and `ecosite-galleries.jpg` in your portal's `media/banners/`. Without them the pages open on the title alone. No other change needed in a portal.

## v2.14.3 (2026-12-12)

- **Smoother header menus.** Moving from one full-width menu to the next, the last panel stays until the new one has faded in, so the page no longer flashes through.
- **A wider intro in those menus**, a third of the panel. No change needed in a portal.

## v2.14.2 (2026-12-12)

- **Full-width header menus.** Add a `menu.md` to a portal and each menu it names drops as a panel across the page, with an intro on the left and its links beside it as cards or columns. Nothing changes without the file. See docs/CONTENT.md.
- **Header search.** A `## Search` section in `menu.md` turns the header's magnifying glass into a search box that sends the words to your WordPress site. See docs/CONTENT.md.
- **The header bar is darker**, so its words read over bright pictures.

## v2.14.1 (2026-12-12)

- **Photo uploads work again.** Sending a photo from an EcoSite answered "There is no post by that name". No change needed in a portal.
- **EcoSite Galleries.** A new page, /ecosite-galleries, shows the photos people have shared at each EcoSite.
- **The list pages** are headed EcoTours and EcoSites (they were Stories and Posts), and EcoSites wears the organisation's header. Change the `# Stories` line in a portal's `ecotour.md` to `# EcoTours` to match.
- **The header's Stories item** is a menu: EcoTours, EcoSites and EcoSite Galleries.
- **The Map wears the organisation's header**, see-through over the map, in a portal that has one. Its own menu button and emblem are hidden there, so link anything you still need from the header.
- **Map tools.** A Locate card (your position, or coordinates), GPX tracks, contour lines, and button names that slide out beside them. The Advanced tools start closed.
- **Quick Start Guide.** The tour has a new name, lets you try the safe controls, and Next puts the map back.
- **Years** fade through one another without flickering.
- **Fixed:** long story cards no longer run under the logo, and the Search label no longer stays open.

## v2.14.0 (2026-12-12)

- **Vector layers.** A layer can now be a GeoPackage (`<id>.gpkg`) with its QGIS style (`<id>.qlr`). It is drawn as shapes, coloured as QGIS has it, and clicking a shape or dot says what it is. Only the category and a name from each feature go on the site. Add the keyword `raster: yes` to turn one into a picture instead. See docs/LAYER-SPEC.md.
- **A landing page for the home story.** A portal with `home/landing.md` opens on it, with up to a few cards, under the organisation's own header. Without the file, the site opens as before. See docs/CONTENT.md.
- **Story welcomes** are headed EcoScapes, and the header logo leads to the site's own front page.
- **Draft stories.** A `draft: yes` line stamps a story as not final. The Director has a Draft story switch.
- **Map view panel.** The base map choice, place names (peaks, valleys, rivers, lakes, glaciers) and a shaded satellite picture are now in one panel. For peaks, valleys and glaciers, run `python3 shared/tools/extract-names.py` and commit the portal's `map-names.json`.
- **Years** dissolve into each other in stories, and the years pill is outlined.

## v2.13.2 (2026-12-04)

- **A Methods tab, with the References, on story cards and in the Map's (i).** A story card has a new Methods tab before Metadata, with each layer's methods and then its References. The Map's (i) now shows References under Methods instead of Metadata, which keeps the table and the License. docs/CONTENT.md.
- **A "Show all categories" chip on a story chart.** Pick a category on a card's chart and a small chip appears under it to show every category on the map again, with a note that clicking the item again undoes it too. A small line above the chart (and above each categories list in the Map's legend) says to click a bar or category to filter the map.
- **Pick many maps at once from the search page.** A round button at the end of the search opens a wide list of every map, each chapter in its own column with its sections under it, a tick box each and a search box that narrows the list. Tick any number and Add to map puts them all on and takes you in; maps already on show ticked.
- **A way into the Map from any story card.** Under the overview and What's here (now 4:3 landscape cards) there is a search of the whole catalogue, a button for the same tick-box list of every dataset as the Map's search page has, and a round map button (Open this exact view in the map viewer). A layer picked from the search opens in the Map on its own, and the list's Open in map viewer button opens its ticks in a new tab; the round map button opens what the story's map shows now, as it is. The Map's first-visit tour no longer starts when you arrive with layers already chosen, so its demo layers don't go on top of yours. The Map then shows a Back to story button where Learn about this map sits (which stays away then).

## v2.13.1 (2026-12-04)

- **The story check reads `<layer:Entry>` tags.** A legend tag that names its layer, like `<land-cover:Freshwater>`, no longer gets a false "isn't an entry in the legend" warning in the Story Director or the build. The layer can be named by its id or its name, and a plain `<Freshwater>` works as before. In a story the colour box keeps its name beside it; on the map's preset views it is the box alone.
- **Nature Squamish: a new story and site, Moving Through Sea to Sky.** Its story and its EcoSite for phones, listed under Places on the stories page.

## v2.13.0 (2026-12-04)

- **Preset map views on the map's search page.** Add a `MAP_THEMES.md` to a portal and each `## Title` in it becomes a card under the search ("Or start from a view"). A card puts its layers on in order, each at its own opacity and in its own colours, and flies to its place if it has one. A view with an `interpret:` gets a pulsing "Learn about this map" button at the foot of the map that opens how to read it. Left out, nothing changes. docs/NEW-PORTAL.md, "Preset map views".
- **Name a legend colour in the words of a view or a story with `<layer:Entry>`.** `<Freshwater>` still finds the entry in the top layer that has it; `<land-cover:Freshwater>` says which layer (its id or name). In a view's words the tag is the colour box alone, with its name on hover and a click to pick the colour out on the map; write the name beside it.
- **Nature Squamish and the demo portal have starter views.**

## v2.12.0 (2026-12-04)

- **Count how the site is used, in your own Umami (optional).** Add `analytics:` with a `site:` id to `portal.md` and the Map and stories report a few named events (layers put on, tools used, how far a story is read, reports made, links followed). No cookies, nothing about who someone is, Do Not Track is honoured, and the Director and the photo review are never counted. Left out, nothing loads and nothing changes. Which events, and how to set it up: docs/NEW-PORTAL.md, "Counting how the site is used".
- **Which map files are used (optional).** Bind an Analytics Engine dataset to the Pages project as `ANALYTICS` and the site's worker counts each map file it serves, inside the request it was already answering, so it uses none of the free allowance. Without the binding nothing is written. docs/NEW-PORTAL.md.
- **Nature Squamish: counting is switched on** with its own Umami site.

## v2.11.5 (2026-12-04)

- The web shows the ring to everyone. Pressing W on the web shows or hides a switch to try-out views: Network, 3D, Graph and a new Floating 3D view.
- Floating 3D view: every map a floating node, no threads at rest, broad hub maps kept to the outside, and a map's threads light up when pointed at.

## v2.11.4 (2026-12-03)

- **Legend tags in a story's words.** Write a colour from the map's legend between `<` and `>`, like `<Freshwater>`, and readers see a small box in that colour. Hovering shows its legend entry, and clicking it fades the rest of the layer back so only that colour stands out. In the Story Director, typing `<` lists the legend entries of the card's layers, and a name no layer has is flagged.
- **"Interpret this layer".** A chapter or section can have an `interpret:` line, shown under its words with that heading, to explain how to read its map. Left blank, nothing is added. The Story Director has a box for it.
- **A streamed layer can keep its parts together.** `"together": true` in a `.stream.json` means the Map's legend has no "show only this" for its parts, a link's `only=` is ignored, and a story's legend tag names the colour without picking it out. For Native Land's overlapping territories, so no one Nation is shown alone.

## v2.11.3 (2026-12-03)

- **License and Credits in the Metadata tabs.** The Map's (i) and a story card's Metadata tab show each layer's licence rows (its licence, what is allowed and restricted, and what EcoScapes changed) under a **License** heading, then its References. A story card also ends with **Credits**: who made each map showing, and the base map and relief under them. A portal with documentation no longer needs its name in the story map's credits (the ⓘ stays for the base map). The help tours mention the Metadata tab. docs/CONTENT.md.
- **A None choice when three or more maps are compared.** The first button is now None, and the default: every map shows as it is, with no circle. Filter and Pizza are the other two.
- **What's here names every overlapping part of a streamed layer.** Where territories overlap, the pin's tag lists each one by its own name (before, only the top one), and its opened card names the layer once.
- **Nature Squamish: the seven per-Nation territory layers are taken off.** Their makers' terms allow live display only, which the streamed Land-Based Stewardship layer already does for all of them. Their files are deleted from the map's storage. The portal's documentation is the 3 December copy.

## v2.11.2 (2026-12-03)

- **The Map's legend has an (i) by each layer with documentation.** It opens a card with a tab each for the layer's Context, Methods, Metadata and References, and one for the section above it. A story card shows the same Metadata as a last tab for each map layer it shows. A portal with no documentation has neither. docs/CONTENT.md.
- **Nature Squamish: all 128 layers are on the map.** The 12 layers taken off for licensing are back, built again. Soils, hydrology, human disturbance, the BEC layers and land cover have their colours from the data's ArcGIS styles, which the QGIS ones lacked. The non-CPCAD conservation level reads Very Low, Low and Moderate, the garter snake and alligator lizard have styles, and the duplicate "gentle slope" class in the macro-landforms is merged. Credits and descriptions come from the newer documentation.

## v2.11.1 (2026-12-02)

- **An EcoSite's export zip is described as it is.** Export to Mobile's `<tour>-site.zip` holds the site's `site.md`, its 360° photo and card, and the clips in `phone/`, not the whole folder: a photo wall's photos (`wall:`) and the hero still (made by the build) aren't in it. The Director's steps after an export, its Opening page note, docs/SITES.md and docs/RUNNING-A-PORTAL.md now say so, and to unzip it over the site's folder rather than replace it.
- **Nature Squamish: Feather Park filmed again, and its demo photo wall gone.** The EcoSite's phone clips are re-filmed from the updated tour (with the new Eagle eye view card). Its `wall:` and the 20 demo photos behind it are removed, so the last panel has no scrolling photos and the Gallery shows only photos people send.
- **The story tour from an opening card** (in 2.11.0, missed from its notes). Using EcoScapes (or Help?) on the Introduction or a part's opening now runs the tour over the first Section after it, with its card, key and buttons showing. Before, if the next card was another part's opening, the tour ran over that title card instead. If the tour has to pass another part to reach its Section, the reader is taken back to the card they were on afterwards, with no Start here.

## v2.11.0 (2026-12-02)

- **Streamed layers.** A layer whose makers let us show it but not store it, or one best read live from a map service, is now drawn from that service each time a page shows it. Nothing of it is built or uploaded. Four kinds of service: GeoJSON shapes (Native Land), WMS (BC's openmaps, in our own colours or the service's style), picture tiles (GBIF) and vector tiles. In the data folder it's a `<id>.stream.json` (its format, the service's address, the key's setting's name, and its parts) and a `<id>.qlr` (its title, words, credit and colours), in place of the GeoTIFF. `npm run layer -- sync` reads both into `layers.index.json`. A service that needs a key comes through the site's own address (`/streams/...`), which adds it, so the key is never in the repo or the built site; one that doesn't is asked straight from the browser. docs/LAYER-SPEC.md, "A streamed layer".
- **Where it shows.** On the Map (switch on, fade, compare; for shapes, the key's pick-one-part and "what's here"), in stories and the Story Director, each part in its colour with its edges, and the makers' link and note in the key and credits. Not yet: a card's chart of it says it's on its way, a report says "data coming", and it can't be in the Data Sandbox.
- **Nature Squamish: Land-Based Stewardship is the first.** `soi-indigenous-lands` now streams the seven Nations' territories from Native Land Digital, in the colours the data's authors chose (Squamish, St'át'imc and Shíshálh drawn on top). Its id is unchanged, so the Home cards, tours and connections stay as they are. Its old GeoTIFF and style are in the data folder's `archive/`. **Before deploying:** add `NATIVE_LAND_KEY` to the Pages project as a secret (docs/RUNNING-A-PORTAL.md, "Streamed layers"), and redeploy. Its 8 Home cards lose their charts until stream charts are built.
- **The worker's daily limit.** Streams through the site count towards Cloudflare's free 100,000 requests a day, with the map files: one a page view for shapes, one a tile for a tiled service with a key. A stream's `cache` lets browsers and Cloudflare keep it, where the service's terms allow. docs/RUNNING-A-PORTAL.md, "Streamed layers".
- **Tools.** Sync refuses a vector style beside a GeoTIFF (as before) and a stream with its key written in. `npm run check:data` accepts streamed layers. `npm run dev` reads a stream's key from the shell or `~/.config/ecoscapes/*.env`.
- **Write with AI knows the site's maps and places.** The Story Director's prompt can now list the portal's maps (id, name, years and a line about each) and its towns and landmarks with their positions, so the assistant writes each card's `map:`, `years:`, view and closer look's `pin:` itself, as a first guess to check and frame. A tick box in Write with AI turns it on or off (on by default, remembered in the browser); off, the prompt is as before, with map ideas in notes. docs/CONTENT.md, "The story, and other stories".
- **Photos in the Story Director.** A card's **Photo** button now opens your computer's files, and photos and videos can be dropped on a card's words. Photos are made 1600 px wide in the browser (their location and camera notes left behind); videos go in as they are, with a warning over 25 MB. They're kept in the browser and show in the preview at once. **Download** gives a zip of the story and its photos, laid out as the portal's folders are, so unzipping it into the portal folder puts everything in place. The Story Viewer opens the zip too, photos and all, and "Fix in the Story Director" takes them with it. docs/CONTENT.md, "Photos and videos in a story".
- **Save to portal (dev only).** Under `npm run dev`, the Story Director has a **Save to portal** button that writes the story and its photos straight into the portal folder (`ecotour/<name>.md` and `media/stories/<name>/`, or Home's), for git to see, with no zip. It asks before replacing a story that's there. The built site has neither the button nor its route. docs/CONTENT.md, "Photos and videos in a story".
- **360° photos in the Story Director.** A chapter, section or closer look now has a **360° photo** section: pick one of the portal's EcoSites and the card shows it in place of the map (the camera flies to where it was taken and fades in; a slider brings the card's map back over it), with an optional height. Its View section steps aside, as the photo sets the view. **Fixed:** the Director's preview and the Story Viewer only knew the panoramas Home's own story uses, so a 360° photo in any other story was ignored and the map flew and played its years behind the card; the preview now has every site's. **Fixed:** opening a closer look on a 360° card (or resetting the view) flew the map behind the photo, which stayed in front; every move off a 360° card now fades the photo back into the map first, a closer look with no view of its own closes in on its pin, and reset puts the photo back. **Smoother fly-in:** the flight to a 360° photo took 7 seconds wherever it started, then held 1.5 seconds, and the photo then snapped in at the end (the slider's quick fade cut the dissolve short). Now the flight is timed like the story's others (3 to 6 seconds by distance), and the photo dissolves in over 1.6 seconds. The camera also lurched as it landed: the map's field of view was meant to widen to the photo's during the flight, but a MapLibre flight keeps the one it set off with, so it snapped wide at the end. It now widens just after landing, with the camera held at the drone, and narrows again the same way before flying off (before, every card after a 360° photo stayed wide-angle). **360° photos on phones.** A 360° card in an EcoSite's phone story now plays its flight in, then fades into the real photo, which opens out to its own lens and can be dragged round (no slider). Filming (render:story and the Director's Export to Mobile) no longer makes a second clip for it. A card not filmed yet goes straight to the photo. docs/CONTENT.md.
- **Each story is a folder (breaking for a portal's files).** A tour is `ecotour/<name>/`, its words in a file of the same name (`<name>.md`) and its photos and videos beside them; Home is `home/` (`home.md`, its backdrop, film, photos and `phone/` clips). A folder starting with `_` is a draft. The flagship tour is `ecotour/home/home.md`. Addresses don't change: pages stay at `/ecotour/<name>/`, and photos at `/media/stories/<name>/` and `/media/home/`, so nothing written in a story changes. A portal's `media/` folder is now only for anything else. The Director's **Download** is always a zip of the story's folder, **Save to portal** writes into it, and the Story Viewer opens both kinds of zip. docs/CONTENT.md.
- **EcoSites made from tours (breaking for a portal's files).** A story is always a tour, in `ecotour/`. A tour is also an EcoSite when `ecosite/` has a folder of its name: `ecosite/<tour>/site.md` (the opening page), `pano.jpg`, `pano-card.jpg`, `hero.jpg` and `phone/` (the cards filmed for phones), served at `/media/sites/<tour>/`. The site is at `/ecosite/<tour>/`. **Gone:** `ecosite/<post>.md` with its media in `media/<post>/`, `ecosite/stories/`, the `story:` line, `/ecosite/story/<name>/` (the full story is always `/ecotour/<name>/`), and a site's clips in `media/stories/<name>/phone/` (Home's stay there). No redirects: nothing was printed yet. `pano:` on a card now names a site's folder. `npm run check:data` stops on a site with no tour of its name. docs/SITES.md.
- **The EcoSite switch in the Story Director.** Under a tour's name, **EcoSite** adds an **Opening page** above the cards: add the drone's 360° photo (made 4096 x 2048 and 1200 x 600 in the browser; its GPS places the site), say where it is (the photo's GPS, a click on the map, or another site's spot), write its title, place line, opening words and caption, and, in the photo laid over the story, set which way is north, the view it opens on (and the hero still with it) and its markers. Kept with the draft; a tour the portal has a site for opens with that site's settings, and what the Director doesn't set (photo wall, Raven, photo prompt) is kept as it was. **Export to Mobile** with EcoSite on downloads the site's folder (`<tour>-site.zip`: `site.md`, the 360° photo and its card, the clips) to unzip into `ecosite/` over the one there; without the photo, the spot and the words it says which are missing. A tour with EcoSite off isn't filmed (Home still is). **Save to portal** (dev) writes the site's `site.md` and photos too. docs/SITES.md.
- **Nature Squamish cleared out.** Its stories are folders now, and its `media/` folder is gone. It has three stories: Home, the 2026 AGM tour, and the new Feather Park tour with its EcoSite, `ecosite/sp-awk-us-feature-park-the-past-the-future/` (its clips moved in). The Tantalus site and tour were taken out to be rebuilt in the Director. Also removed: the AGM tour's phone clips (only Home and EcoSites play clips now), the old Feather Park post and story, and the tours wildlife-corridors, urban-forest, ecoscapes-taxonomy and pano-test. The stories page lists the AGM tour and Feather Park.
- **The demo portal and `portals/example`** have their tours as folders (`ecotour/the-valley/`, `ecotour/tantalus-range/`), and Tantalus as an EcoSite folder, `ecosite/tantalus-range/`.

## v2.10.3 (2026-11-30)

- **A performance and bug-fix release.** Lighter pages, fewer downloads, less memory and GPU work, and a round of fixes across the map, the stories, the Sandbox, the Story Director, the report, the photos and the tools. Nothing for portals to change, except where noted below.
- **A menu joining up EcoScapes' parts.** A menu button with links to Home, the Map, EcoTours, EcoSites and the Sandbox, each only where the portal has it: top left on the Map, top right on a tour's own page, a Menu pill top left over a post's cards, and above the Home button on a post's last page. For a portal with no website of its own around it; nothing to set.
- **A post's last page** has More Stories (the EcoSites list) and, where `closing: about_link:` is set in `portal.md`, an About Us button. Their words are `closing: stories:` and `closing: about:`; left out, the house words are used.
- **The map's tour on a phone.** The Map no longer puts the tour's layers (portal.md's `tour: map:`) on by itself on a phone or a small window, where the tour can't run, on every visit.
- **The map offline in Chrome and Edge on Windows.** The offline worker now keeps the map's tiles there too; before, every pan in those browsers fetched again, and counted against the site's daily worker limit.
- **Home on a computer** no longer downloads the phone's version of the story (its card pictures and film). On a phone the card pictures load as they're reached, and the films stay still where the reader has asked for less motion or less data.
- **Story pages.** A link to a card far down the story glides there without loading every card on the way. The map stops turning and playing its years while it's out of sight (scrolled up to the top, under the Connections graph, or in another tab). The overview map, charts, What's here and the panorama viewer use less memory and GPU. A trackpad's long glide no longer runs past the 1.2 second hold at the end of a long card. Starting Present mode during the tour no longer shows Start here on the slides. The story pages' script is about 115 KB smaller on Nature Squamish (the boundaries are thinned when the site is built).
- **Less blur over the moving maps.** Panels that are already nearly solid (85% or more) no longer blur the map behind them, which the eye couldn't see but the graphics card redrew every frame: the Map's legend, bars, tags and tool pads, the Sandbox's panels, the Director's menus, a phone story card's words, the photo sheet and the report's loader. The see-through ones keep their glass.
- **Home's opening on a phone** no longer flashes the film unshaded as each screen slides in: the shade is the film's own now, not each screen's.
- **Phone stories** slide to the next card smoothly: the next two cards' pictures are fetched ahead, and the far cards' films are let go once a card has settled, not during the slide. Letting those far films go means a long story no longer makes an iPhone reload the page.
- **The Map.** Faster after a quick zoom or a fly, as tiles no longer wanted give way at once. Drawn at twice the screen's pixels at most, and layers switched off hold less GPU memory. The compare maps are lighter, and those not in use are let go. Day and night switch without a pause. Saving a picture no longer freezes the page. "What's under you" recovers after a dropped connection.
- **Data Sandbox.** The map no longer keeps fetching tiles with many layers on a big screen. Show all after showing one layer alone draws at once. Tiles the map has moved away from are no longer fetched in full. "See it" on a phone can't hang. When the figures can't be counted, it says so rather than "Counting…" for ever.
- **The map files' worker.** A moment's trouble at the bucket no longer stops a file being cached for the rest of the visit, and versioned files are kept a year by browsers.
- **Photos at the posts.** Uploads that are too big are refused before they're read, and each photo's real pixel size is checked. The review page shows each photo whole, with its thumbnail in the corner, opens it full size over the page, and approves or removes at once without reloading. A photo sent again after a dropped connection makes no second copy, and Try again doesn't make the photo ready again. Captions in any language save properly. On iPhones photos are made ready faster and with less memory. The camera button is put away while a photo is checked, and a check gives up after 20 seconds rather than hanging. Gallery lists and photos are cached at Cloudflare's edge (on a custom domain), a removed photo leaves browsers within a day, and Play fetches far less. Only published posts take photos, and posts with a `slug:` now work. **For portals with photos on:** docs/RUNNING-A-PORTAL.md now says plainly that the distance and time checks are the phone's word, and recommends two Cloudflare rate-limiting rules (on `/photos/up/*` and on the review addresses).
- **Story Director.** Opens faster: its first script is about 85 KB, down from about 700 KB, the Markdown editor loading the first time it's opened. Typing is lighter on long stories, a video playing in the preview keeps playing while you type, and History keeps fewer copies of a very long story so that saving never stops when the browser is full. Export to Mobile uses less memory.
- **The report** shows sooner (its counts run four at a time), uses less memory, recovers from a dropped connection, and saves its PDF with less memory.
- **Tools.**
  - `npm run render:story` now deletes the clips of cards no longer in the story, and films faster, encoding as it goes. `npm run check:data` warns about such clips. **Nature Squamish:** re-run `npm run render:story -- home` and `-- agm-2026` to drop about 80 MB from every build.
  - Layer builds use about a tenth of the memory and are about four times faster, with the same output. A layer built again may differ from its current files by a few pixels at its very edge (GDAL's exact pixel positions are now used).
  - `npm run build:basemap` and `build:terrain` cut to the portal's own `limit` (or `--bbox`), so set `PORTAL_DIR` for the portal you mean, as with the other tools.
  - `npm run hero` works in folders with spaces in their names; a CRLF `portal.md` reads properly; `layers.index.json` is never left half written.

## v2.10.2 (2026-11-30)

- **Phone stories: the words in a card at the foot.** On a phone, a story card's title and words sit in a card of their own across the foot, a set height, with the arrows and the animal pill just above it. The words scroll inside it (a small button takes you on) and fade at its edges, and a button folds it down to its title, so the film can be seen full screen; folding one folds them all. Home's cards also say where they are (4 of 23), with a line filling as the story goes.
- **Home's film plays on as you swipe.** On a phone, Welcome and the big ideas now share one film behind them, the words sliding over it, rather than each starting it again. Its still shows at once on phones and computers, so the first screen is never a plain colour while the film loads.
- **Start here after the tour.** No stray yellow dot before the arrow is drawn, and the words, arrow and yellow box now fade away with the grey.
- **The version line on a phone** is a thin strip along the very foot, in place of the small </> button, with the controls moved up a little to clear it.
- **An EcoSite's first page offers two ways in**: EcoSite Story, or Submit Photo straight to adding a photograph (its back arrow then goes back to the start), for people who've come from the post's QR code only to share a photo.
- **Buttons.** The blue buttons, and the yellow ones on a post's last page and the EcoSites and EcoTours lists, are now dark glass edged in their colour, as the others are.
- Nothing for portals to change.

## v2.10.1 (2026-11-29)

- **The Raven only while years play.** On a story page the pill is the Raven while the map plays through years, a card's own or a closer look's, and the Eagle otherwise: a card showing one year of a layer that has years is the Eagle's. On a phone, a card is the Raven where its film plays through years. Nothing for portals to change.
- **The animal in the card's place.** On a computer, the Eagle's or Raven's page now opens where the story card is, its photo filling the card and the words over it, with the overview, What's here and the pill still beside it. An X at its top closes it, and so does its pill. Phones keep the full-screen page.
- **The pill goes where the overview goes.** It no longer floats on its own on a part's opening card; it slides away with Hide, stands aside for a closer look's words, and is left out of present mode.

## v2.10.0 (2026-11-29)

- **Photos at the posts.** Add your photograph now really sends the photo. The phone first turns it the right way up and makes it 2500 px on its long edge, with a 480 px thumbnail, as WebP (JPEG in Safari). The photo's location and camera details are removed before it leaves the phone. The site's worker keeps it in an R2 bucket bound to the Pages project as `PHOTOS`. Turned on by `photos:` in `portal.md`; without it, nothing leaves the phone, as before. Setting up the bucket and the review key: docs/RUNNING-A-PORTAL.md, *Photos people add at the posts*.
- **Only a photo taken there and then.** The camera's time must be within the last 15 minutes, and the phone within `radius` metres of the post (300 by default). The location is checked on the phone and never sent; the site is told only how far and how long ago, and refuses anything past the limits. In `npm run dev` the location isn't asked.
- **A privacy notice before the first photo.** It says where the photo goes, who may use it, what's removed, and how to ask for one to be taken down (linked to `org: contact`). Agreed to once per phone. `photos: privacy:` replaces the house words, which are drafts for each organisation to check.
- **A review queue.** With `photos: review: true` (the default), each photo waits at `/ecosite/review/` for Approve or Remove; photos already up can be removed there too. The page asks for the key set on the Pages project as the secret `PHOTOS_KEY`, and the worker checks it.
- **A new Gallery.** One photo at a time, whole, with its date and caption; swipe or the arrow keys to move, a strip of thumbnails along the foot, and Play for the timelapse. The post's own record and visitors' photos sit together by date, and a photo just sent shows at once on the phone that sent it. It replaces the old player, scrubber and list.
- **The story animals.** With `eagle:` and `raven:` in `portal.md`, each story and site card is seen through the Eagle, or the Raven where its map has a layer with years, one at a time. On a computer the pill sits beside the overview map; on a phone, in the middle of the card's foot. The Raven is off Add your photograph. On a wide screen an animal's page shows its portrait beside the words.
- **A post's last page from `portal.md`.** `closing:` in `portal.md` is every post's Take this with you page; a post's own `closing:` replaces any field of it. Posts that already have their own keep working.
- **Using EcoScapes on every part card.** Each part's opening card has a Using EcoScapes button, and the tour now runs on the card you're on, with no page change. After the tour, the card is lit with a Start here note; the first time a part opens, a note points to the button. The guide opens only from Story overview on the tour's last stop. `tour: story:` in `portal.md` is no longer used; `tour: map:` now only names layers to put on.
- **The Map's tour runs in place.** Learn how to use EcoScapes and Jump straight in on the Map's opening, the tour putting its layers on over the map as it is and taking them off after. The tour's words are rewritten, and its Back and Next look the same on every page.
- **Home.** Welcome to EcoScapes; the big idea cards with a Part chip, a thin edge in their colour, and Pick up the story at any part, or From the Beginning, under them, on the phone's opening too. A `media/home/film.mp4` (with `film.hevc.mp4` and `film.jpg`) plays one film behind both the hero and the intro. Part cards' words are wider.
- **Smaller things.** A long card's scroll is held for 1.2 seconds at its end before moving on. Safari no longer drops the story bar's blur when its flag shows. Posts and Stories cards have a thin colour edge and a tidier phone layout. The version line folds into a small `</>` on a phone.

## v2.9.1 (2026-11-29)

- **A bug-fix release, with lighter loading.** Fixes across the map, the Sandbox, the Story Director, the report, Home and the story pages, plus less memory and fewer downloads. Nothing for portals to change, except where noted below.
- **Links in stories are checked.** A story's links may go to web addresses (http, https), email (mailto), phone (tel) or a page on the site. Any other kind is shown as plain text. The allowed kinds are listed in docs/CONTENT.md. A Director colour that isn't a real colour is ignored.
- **Pasted links open.** Pasting a share link into a /map or Sandbox tab that's already open now opens it, rather than the link being ignored and overwritten.
- **Sandbox.** Old counts no longer show, or go into exports, under a new model. Share links carry the drawn-area setting and say when a layer they name is gone. Long links no longer stop sheets from saving. "This view" is right when the map is turned. The CSV opens properly in Excel.
- **Story Director.** Tilt, Turn and Centre accept numbers only, and tilt stays within range. Two cards with the same name no longer fold together. A card whose only change is its tilt or turn is filmed again. The draft is saved when the tab is closed or hidden.
- **Report.** The data note says where figures come from the 200 m sample. The area figure uses a layer's counting copy. Tall sections are split across PDF pages. The map and PDF code load only when they're used.
- **Panoramas** that fail to load give up after 20 seconds, rather than leaving the story stuck.
- **Home.** Widening a narrow window (or narrowing a wide one) reloads into the right layout. The phone menu resets, and Escape closes the menus. The hero film isn't downloaded on phones.
- **A real 404 page.** A missing address now gets "This page isn't here" (`src/pages/404.astro`) instead of the home page. With it, the offline worker can no longer keep a page in place of a missing clip or map file.
- **Caching.** Built scripts and styles are cached for a year (`public/_headers`). The offline worker keeps only whole, correct answers, which should stop the rare "could not be decoded" terrain error. Uploading a layer no longer makes every visitor download the basemap and terrain again: only value and outline tiles carry the version. A PMTiles file that fails to load is tried again, rather than failing until the page is reloaded.
- **Stories told only by unpublished posts are hidden.** `ecosite/tools/unpublished.mjs` also removes the story's `media/stories/<story>/` folder.
- **Tools.** `npm run release` pushes in one all-or-nothing step, and says what to do if it fails. `layer_sync` reads `.tiff` year files. The layers app runs one job per portal at a time and no longer hangs or replays its console. `ontology.py` keeps theme names set by hand.
- **For portals with filmed stories:** cards with a tilt, turn or centre now film them. Re-run `npm run render:story` (or Export to Mobile) for those stories to bring the phone clips up to date.

## v2.9.0 (2026-11-28)

- **Export to Mobile in the Story Director.** A new button beside Download films the story for phones in the browser and downloads a zip (`<story>-phone.zip`) holding `<story>/phone/`, ready to put in `<portal>/media/stories/`. It makes the same clips, posters and `clips.json` as `npm run render:story`, which is still there; give it the last `clips.json` and only the cards that changed are filmed. Chrome or Safari on a computer. Where the browser can't make HEVC (most browsers off a Mac) it makes the H.264 clips only, and the phone pages now play those without asking for an HEVC file that isn't there. `npm run render:story` also knows better when a card's flight has ended (it listens once the flight has begun). Nothing for portals to change.
- **Home on a phone opens like Home on a computer.** Before the story's filmed cards, a phone now gets Welcome over the hero film, then a screen for each big idea in `home-concepts.md` (Landscapes, Biodiversity, Connectivity for Nature Squamish) over the turning backdrop, each with Start here, then one more swipe into the story. Without `home-concepts.md`, one screen of A Connected Landscape. Nothing for portals to change.
- **The header follows WordPress's new menus.** Where the WordPress header has Landscapes, Biodiversity and Connectivity menus of its own, Home makes each from the story (its chapters, linking into the story on this site) and leaves the rest as WordPress has it, Learning's menus within menus included; an older header is changed as before. Each menu (desktop and phone) is handled on its own, as WordPress keeps the phone's apart. `portal/tools/extract-wp-nav.py` now takes off the saved page's "current page" mark and keeps our logo fix in `wp-nav.css`. Nature Squamish's `header/wp-nav.html` is updated from the live site.
- **A dropdown no longer overlaps the header bar.** It starts where the bar ends, so there's no darker line between them.
- **Home's big idea cards float a little when pointed at.**

## v2.8.2 (2026-11-28)

- **The whole study area as a report's area.** On the Map's area tool, the boundaries to pick from now start with the whole study area (`study-area` in `boundaries.geojson`), so a report can be made for all of it. Nothing for portals to change.
- **A measure read against another.** In `reports/biodiversity-profile.md`, a measure can now say `reads: within` and `within: <another measure>`: it reads as the share of that measure's ground that's in its own classes, counted where both layers have data. Nature Squamish's T2 uses it to show restoration potential, the share of degraded ground (BC's Cumulative Effects disturbance) flagged as a restoration priority, until there's a map of restoration underway. The tag list and settings notes at the foot and top of the report file say how.
- **Footnotes on the radar.** `{{radar … T2* …}}`: a measure written with a `*` after it is labelled with it on the chart, for a footnote in the words below.
- **The target table folds away.** In the report, the table of targets (here, across the study area, and the boxes to set your own) sits under its own heading, closed until opened, and opens with the rest when the report is printed.
- **Tables in a report's words.** Lines starting with `|` in `reports/biodiversity-profile.md` make a table (markdown style: the first row its heading, a `|---|` row under it), with tags working in its cells. Nature Squamish's 30x30 section uses one for its figures.
- **A mark for where each target stands.** Beside each section's reading (31% of 30%): a diamond more than a tenth past its target, a tick at it, amber within a tenth short, rust further short. The gauges' words now start with their reading, and the line under each names its target without the gap (the section's words say it).
- **Reports download as a PDF file.** Save report (the Map's panel) and Save as PDF (the report's own page) now make a .pdf and download it, instead of opening the print dialog: a cover, then each section on its pages, white, in the panel's look, with the title, the EcoScapes version and when it was made at the foot of every page. The pages are pictures of the report, so their words can't be selected. Two new libraries: modern-screenshot and jsPDF (both MIT); run `npm install` after updating.
- **When and with what.** The report's cover, the foot of every PDF page and a new `{{made}}` tag say when it was made and with which EcoScapes version ("November 28, 2026 at 2:32 p.m., with EcoScapes 2.8.1, build 189").
- **A contents page in the PDF.** After the cover: each section and the page it starts on, each line a link to it. Pages are numbered from the contents.
- **Reports ride out an empty tile.** A tile a busy server sends back with no bytes is asked for again, instead of stopping the report with "The source image could not be decoded".
- **Lists in a report's words.** Lines starting with `- ` (or `* `) make a bulleted list in `reports/biodiversity-profile.md`, and `1. ` a numbered one, straight after a paragraph or on their own.
- **A locator map.** A new `{{area-map}}` tag: the whole study area as large as a page's map, the report's area boxed on it and shown close up in a call-out. Nature Squamish's report gives it a page of its own, Report area, in place of the small inset in At a glance.
- **The PDF keeps the portal's font.** Its pages are drawn with the portal's own font embedded, so a browser can't swap in a stand-in font (which left paragraphs unevenly spaced).
- **Something to watch while you wait.** While a report is counted, and while its PDF is made, a little map of squares lights up as if being counted, with a line that changes every couple of seconds ("Counting the pixels", "Building the gauges", "Binding the PDF"…) and, under it, where it's really got to.
- **When there is nothing to count.** If an area has none of the ground a target counts (no degraded land for T2, none of the best habitat for T3), its reading is no longer a red 0%: its pill says "Not counted here", the table's gap says n/a, and a note under the gauge explains. Each measure can give its own note as `none:` in `reports/biodiversity-profile.md`.
- **More maps.** A new `{{extra-maps …}}` tag puts a chooser in the report: the layers it names as chips to tick, and a search of every other layer. Each map added is drawn a page of its own, centred on the area with its edge drawn clear (not filled), with its key and source, at the report's end and in its PDF; they're kept in the report's address (`x=`). Nature Squamish's report has a More maps section at its end. The report page now carries every layer's details (for the search), so it's larger.
- **The PDF's footer in the page's font.** Drawn as part of the page, so a name like Átl'ḵa7tsem shows as it is (Safari spread the old one out); a long title is cut short, never the version or the date.
- **The analysis panel's X closes it in Safari.** The map now hears the X directly, not only by message.

## v2.8.1 (2026-11-28)

- **Area reports: how much protected land is the best habitat.** Two new tags for `reports/biodiversity-profile.md`: `{{of-protected M}}` is the share of the area's protected ground that lies in a measure's classes, and `{{region-of-protected M}}` the same across the study area. It's the other way round from `{{protected M}}`, and the one a 30x30 reading needs beside it: protected land counts towards the target whatever it holds. Nature Squamish's T3 section uses it with a new top-class measure (`both-at-least: high`). See the tag list at the foot of the report file.
- **Fixes.** The report's land cover chart now lists every kind of land cover the area holds, not only those over half a percent, so its shares add up.

## v2.8.0 (2026-11-27)

- **EcoScapes is open source.** The core is released under the MIT licence, © 2026 Nature Squamish (`LICENSE`). Map data isn't part of it: it belongs to its sources, and each portal's own words, pictures and data stay its own. Nothing for portals to change.
- **Catalogue pages for stories and posts.** `/ecotour/` and `/ecosite/` now show their stories in themes, each a row of cards that scrolls sideways, with a picture (a story's first photo, else a poster of its phone clips, whose clip plays when a card is pointed at) and an orbiting 3D map of the region down the right. A portal sets the themes in `ecotour.md` and `ecosite.md` in its root: a `#` title and a line or two, then a `##` heading per theme with its stories' addresses under it (docs/CONTENT.md). Without the file, every listed story shows in one row, as before.
- **Home's big ideas.** A portal can replace the network of concepts on Home's second screen with a few cards of its own big ideas, from `home-concepts.md` in its root (a `##` heading per idea, `go:` the card it opens, `colour:`). Without it, the network shows as before.
- **Story arcs in the Story Director.** A card with a concept number gets a Story arc section listing what threatens it and what protects it, each a link to its card, and the preview shows Explore Its Arc as the live page does.
- **Maps still to come.** A card can say `map: coming <its name>`: readers see the bare land and a note saying "Map coming: …" instead of "Map data pending". A map that fails to load now says which layer, and why. The Director reads and keeps the line.
- **Connections from the ontology.** Where a portal's ontology workbook has a Connections sheet (each concept's "Vulnerable to", "Adaptive Capacity" and "Related Concepts"), `npm run ontology` now writes `connections.json`'s links from it: every layer linked to the layers of those concepts. Its names and starts are kept as written. Run it after updating the workbook.
- **Learn more goes deeper.** A story section's Learn more can now come from a `####` heading of the documentation, so cards about a single layer (Elevation, Grizzly Bear) find their words.
- **Faster links into a story.** Opening a story at a card's address (`/#s-1-1`) goes straight there, without racing through every card before it and loading their maps.
- **The Map's first-visit tour** now waits until the visitor is on the map itself (past the search, and the location question), and the search offers "or take a tour of the map".
- **Fixes.** A story arc's card no longer has the story's own card showing through it; the story bar's arc title is cut short instead of running into its dots. Nature Squamish's header menu reads Biodiversity, not Biology.

## v2.7.2 (2026-11-27)

- **One set of map tools everywhere.** The Map, Home and every tour have the same buttons in the bottom right: 3D, the light map, Save, a pad to move the map (hold it to glide) and zoom in and out. On tours, previous and next sit above them, with a line between. On a touch screen the pad and zoom are left out, as fingers do that.
- **Advanced tools on the Map.** Satellite, Inspect, Measure, Locate, the area report and Clear are behind an **Advanced** button, which shows them up the column (beside it on a short screen) and then reads **Basic** to put them away. It's remembered in each browser.
- **Save on tours.** The same choices as the Map: a finished map of the whole area or of what's on screen, with the card's keys, a screengrab, or a link to the card.
- **Help tours.** The first time someone opens the Map or a story on a computer, a short tour lights up each part of the screen with a few words on it. It sets the page up first, so everything it points at is showing, then goes back to where the person was. The Map's **?** button, a story's **Help?** and the **?** key bring it back. A portal can choose the page each tour sets up with `tour:` in its `portal.md` (`map:` and `story:` addresses; docs/NEW-PORTAL.md); without it, a tour shows the page as it is.
- **What's here opens in place.** Clicking the What's here chip on the Map now opens it upwards, over the pin, with the layer's description and where its data is from, instead of opening a side card with every class listed.
- **Area reports count the data's own pixels.** Each layer now has a counting copy (`<id>.count.pmtiles`) on the grid of its own data, such as 30 m BC Albers, and reports count every pixel of it at the area its authors give it (0.09 ha a 30 m pixel), so a report's numbers match the data's own analysis. Layers on another grid are fitted onto it. Large areas are counted from each piece's totals, so they're quick. Portals: run `npm run layer -- sync` to make and upload the counting copies (only the copies are made, no tiles are rebuilt), then commit `layers.index.json`; until then, reports count as before. The CLI sync now uploads with the portal's own Cloudflare token (`~/.config/ecoscapes/<id>.env`), as the layers app does.
- **Smooth edges on the Map (S).** Press S to round off a layer's square pixels when zoomed right in: 2x finer at the data's deepest zoom, then 4x and 8x deeper, never blending classes; S again shows the raw data. Off to start with, and remembered.
- **Fixes.** Layers of many categories (Forest Ecosystems, IUCN categories, wetland classes) now draw each category in its own colour; their colours had been blended. The logo's shadow no longer shows as a square behind it.

## v2.7.1 (2026-11-27)

- The address bar now follows the reader through a story: each card's own address (`/#s-1-1`) as it comes into view, and the story's plain address back at the top. A copied address links to the card being read. The browser's Back still leaves the story rather than stepping through its cards. Nothing for portals to change. How card addresses are made: docs/CONTENT.md, "Linking to a card".

## v2.7.0 (2026-11-26)

- **A new Story Director, at `/director/`.** It's rebuilt from the ground up to be easier to use. The story's cards are on the left, the story as readers will see it is in the middle, and the card you're working on is on the right. One toolbar across the top has everything else. Stories you saved in the old Director open straight away, and nothing changes in the story files themselves.
- **Set a card's view on the map itself.** Press **Frame it**, move the map until it looks right, then **Use this view**. No more typing in coordinates.
- **Easier maps.** Search for a layer by name, see which years it has, reorder layers, pick colours from swatches, and use **Same as previous** to carry a map over from the card before.
- **Presentation text is easy to find.** The Text section has a **Main text / Presentation text** toggle, so you can write the line that shows on the projector right beside the card's text. There's a word count too.
- **See problems as you go.** The toolbar shows whether the story is up to date or has errors (like a map that doesn't exist), and cards with a problem get an orange dot. **View as: Presentation** shows the cards as they'll look on a projector.
- **Stories** opens a panel with the portal's own stories and your saved history, side by side, with a search box. A **?** button explains how everything works.
- **Write with AI.** Under Stories, copy a prompt for ChatGPT, Claude, Gemini or another assistant. It explains the story format and asks you for your content. Paste the story it writes back in, then add the maps and views yourself.
- **Plan a story offline.** Under the cards, **Prefer to work offline?** has a planning template to copy in Google Docs or download for Word.
- **New: the Story Viewer, at `/director/viewer/`.** Drop any story file in and it checks it the way the site would. It can then show the story as readers will see it, or present it (slides in one window, your notes in the other), or open it in the Director with the problems marked.
- **The version line at the foot of every page links to its release notes** on GitHub, using the repo named in the portal's `core.json`.
- **Fix for `npm run dev`:** a map download cut off part way can no longer stop the dev server. It was happening often while the Director refreshed.

## v2.6.0 (2026-11-26)

- **New: Present mode, for showing a story to a room.** Press **P** on any story page (Home, a tour, a site's story). The slides open in a pop-up window of their own (no tabs or bookmarks bar), at the card you're on, and the window you pressed it in becomes the presenter's notes. Move the slides to the projector and press **F** for full screen. The slides keep the map, each card's title and the years, and put away the menu, the story line, the overview, What's here, the map's buttons, the key and the card's words. How: docs/CONTENT.md, "Presenting a story".
- **The presenter's notes** (`/presenter/`): the card's full words, what's next, back and on, a timer, and the map's key. Click colours in the key to pick them out on the screen, the rest faded back. A clicker works in either window. Both windows must be in one browser on one computer; allow pop-ups for the site if the browser blocks them. **Shift+P** presents in one window, with no notes.
- **From the notes, the map on the screen:** big buttons (and keys) to zoom, turn, tilt, and fly back to the card's own view.
- **A countdown clock for the talk**, top right of the notes: the talk and the card showing, into minus when over, and how far ahead or behind you are. Its ▾ opens the plan: the talk's length (15 minutes to start), and a row for each chapter and section with − time +; give one more or less and the rest share what's left. A card's name takes the slides there.
- **New, optional card setting: `present:`.** One short line the screen shows under a card's title in Present mode, in place of its words (which go to the notes). Any card, closer look or pinned card; the Story Director has a box for it ("On the screen when presenting"). Without one, the card shows its title alone, so existing stories present as they are. The demo's tour, `ecotour/the-valley.md`, has examples.
- **The map's legend fits the screen.** A long key, such as a layer with dozens of classes, scrolls inside the legend instead of running off the bottom of the screen, and the legend's heading stays put. A list of more than 12 categories shows its first 8 and a **Show all** button. Categories you've picked stay in the short list.
- **The area report is marked Beta**, on the map's Area report popout and at the top of the report's panel, until its numbers have been checked.
- **For developers:** `npm run dev` no longer stops when the bucket cuts off a map file part way. That one request fails instead.
- No portal has to do anything.

## v2.5.2 (2026-11-25)

- **New, for the people who edit a portal:** the demo portal, which new portals start from, has a contributing guide, `CONTRIBUTING.md`. It covers making a branch, opening a pull request into `dev`, checking the preview, and the mistakes that stop a build (a `map:` line naming a file instead of a layer id, `chart: yes` on a card with no map). GitHub shows it as a tab beside the README. An existing portal can copy it from the demo and change the names and addresses to its own. How: docs/NEW-PORTAL.md, step 3.
- Nothing changes on any portal's site, and no portal has to do anything.

## v2.5.1 (2026-11-25)

- **Bug fix:** in a story, a closer look's card near the edge of the screen no longer jumps into view when the map stops moving. It's held on the screen on the way there.
- **Security:** packages the build uses are updated, for 29 security alerts. Nothing changes on any portal, and no portal has to do anything.

## v2.5.0 (2026-11-25)

- **Bug fixes:** Fixed documentation issues and type check bugs. On phones, Home's menu opens its submenus, and a link into its story (such as `/#s-1-1`) goes to that card instead of staying at the start.
- **Home's WordPress header** (Nature Squamish only): the map portal's link in the menu opens the portal's own Map, in the same tab, and the phone menu now has the Map too. The search icon is hidden, as it did nothing there; its space is kept, so the menu lines up with the WordPress pages. Nothing to do.
- **New, optional:** choose when search engines may list your portal. Add `search-engines: true` to `portal.md` and the first page, the Map, the tours and EcoPLAN can be found by search. Without it nothing changes: those pages ask not to be listed, as before. Tours with `listed: no`, the Director and the report are never listed; field sites always can be. How: docs/NEW-PORTAL.md, the settings table.
- **New, optional:** a portal can open on its flagship story. Name a tour `ecotour/home.md` and it becomes the first page, at `/` and `/home`. Without one, the portal opens on the Map, as before. Phones can't play a tour, so there they're offered the Map too. If you already have a tour named `ecotour/home.md`, it becomes your first page: rename it if you don't want that. A portal with its own `home.md` is unchanged. How: docs/NEW-PORTAL.md, "Your first page".

## v2.4.1 (2026-11-25)

- The releases guide says how to write a release's notes by hand: put them in a file and add `--notes` to the release command.
- Nothing changes on any portal, and no portal has to do anything.

## v2.4.0 (2026-11-23)

- Layers are made one way: sync, from a data folder of GeoTIFFs and QGIS styles. The older layer commands (`new`, `build`, `style`, `fill` and the rest), `layers.built.json`, `tiles-manifest.json` and borrowing layers are gone. Every portal in use is on sync and needs no change; a portal from before it needs one sync first (docs/LAYER-SPEC.md).
- `npm run layer -- upload` sends a base map, terrain or outlines file on any portal, and records it in `layers.index.json`.
- The bug list is now this repo's issues. `/bugs` goes to the first page.
- `npm run check:docs` checks the documentation against the code, and that nothing personal is committed. Every release runs it, and GitHub does on every push.
- The guides are rewritten for sync; `docs/FILES.md` is written from the code; CONTRIBUTING.md says how to make a change.

## v2.3.1 (2026-11-23)

- The example portal's satellite credit
- The example portal on the sharper base map
- The example portal's layers by sync, in a folder of their own; a new README; the new-portal guide's layers steps are sync; field sites have their own guide (docs/SITES.md)
- sync sends only files this portal built: one of the same name from another portal on the same Mac (or a missing one) is built again first

## v2.3.0 (2026-11-23)

- The protected areas layer is named in portal.md (protected:); the Sandbox's examples are the portal's (sandbox-presets.json); reports read two-measure classes written Low X/Med Y
- sync uploads a few files at once, tries each three times, and saves the index as each lands
- A layer may be called landcover (the base map's own is renamed); bands of one colour share a key entry; Home's documentation is the one portal.md's ontology: names
- sync reads each GeoTIFF through before building it, so Drive for desktop has fetched it all (it can hand over a file still downloading, which GDAL reads as corrupt part way)
- sync saves the index after each layer it builds, so a long run stopped part way keeps what it built
- The layers app is a face on sync: Look first (sync --dry-run), Sync (asks before uploading, then writes layers.index.json), Check everything; the layers listed from the index under their headings, each with whether it's in the bucket, its picture and its accuracy check. The step-by-step buttons and run records go (layer-runs/ gives way to the index's git history)
- sync: opens a GeoTIFF only to tell a picture (no style) by its bands, so a dry run over a Drive folder fetches nothing; a folder name's ' (1)' (Drive for desktop's mark for two folders of one name) isn't part of the heading
- The ontology as a portal's choice: portal.md ontology: (workbook, documentation) and npm run ontology, which writes ontology/ontology.json and the map headings' descriptions (themes.json, by chapter number) and checks the layers' concepts; with it on, sync gives a layer without a concept keyword its sub-theme's; the data check warns of a concept the ontology lacks
- Pages read a synced portal's layers.index.json: its layers, with layers.json's changes by id (sandbox, words, groups, role, hide, order), its headings (themes.json now only their descriptions), and what's in its bucket (the map files' version); a portal without an index reads layers.json as before, unchanged. layers.json optional; the data check and portal check read the index too; the old layer commands say to use sync on a synced portal
- layer sync: a portal's data folder (GeoTIFF + .qlr in part/theme/sub-theme folders) to the map; lists what's not to the spec, builds what's new or its GeoTIFF changed, re-reads a changed style without building, uploads what the bucket hasn't got (asks), and writes <portal>/layers.index.json (layers and headings). Build makes its output folder before the area sample
- Layer styles from QGIS: shared/tools/qlr.py reads a .qlr (name, line, credit, concept, colours, labels, opacity), says what's missing, and fills in empty metadata; docs/LAYER-SPEC.md, how to prepare a layer (a GeoTIFF and a .qlr in its part/theme/sub-theme folder)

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

