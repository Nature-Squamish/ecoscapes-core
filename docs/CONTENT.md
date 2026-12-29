# Updating the content

Which files control what the site says and shows, how to update each, and the
format each one has to be in. For every file in the repo see `FILES.md`; for
running the site see the [README](../README.md).

All of these but the GeoTIFFs are the portal's, in
`<portal>/` (or the folder `PORTAL_DIR` names). A file named on its own
below (`layers.json`, `home/home.md`) is in that folder.

## 1. The files

| What | File | Read by | Written by |
| --- | --- | --- | --- |
| The ontology (optional) | The workbook `portal.md`'s `ontology:` names → `<portal>/ontology/ontology.json` | Home (graph, story arcs, card tags), layer roles | By its authors; `npm run ontology` makes the JSON |
| The documentation (optional) | The markdown file `portal.md`'s `ontology:` names | Home ("Learn more" on every card); the map's headings | By its authors |
| The map's headings | The data folder's folders; descriptions in `<portal>/themes.json` | Map | `npm run layer -- sync`; `npm run ontology` writes the descriptions, or by hand |
| The map layers | A data folder of GeoTIFFs and styles → `<portal>/layers.index.json` and the bucket | Every map page | `npm run layer -- sync` |
| Changes to layers | `<portal>/layers.json` | Map, Home, Data Sandbox | By hand |
| Home's story (needs an ontology) | `<portal>/home/home.md`, its photos beside it | Home, at `/` | By hand, or in the Story Director (`/director/`) |
| The area report | `<portal>/reports/biodiversity-profile.md` | `/ecoprofile/` (Area, then Make the report, on the Map) | By hand (the guide is at its foot) |
| Other stories | `<portal>/story/<name>/eagle-<name>.md`, its photos beside it | Each its own page, `/story/<name>/` | In the Story Director, then a pull request |
| The flagship story (optional) | `<portal>/story/home/eagle-home.md` | `/`, in a portal without its own `home/home.md` (else the Map is there), and `/story/home/` | As any other story |
| Map connections | `<portal>/connections.json` | Map (the web, and short names in the search) | Its links: `npm run ontology`, from the workbook's Connections sheet, where it has one; its names and starts, by hand. The Map offers the web only with links here and an ontology |
| Home's big ideas (optional) | `<portal>/home-concepts.md` | Home's second screen, in place of the network of concepts | By hand |
| The stories page (optional) | `<portal>/stories.md` | `/story/`: its themes, a row of stories each | By hand |
| The list pages' photos (optional) | `<portal>/media/banners/<page>.jpg` | Across the top of `/story/` and `/galleries/` | By hand |
| The tab icon (optional) | `<portal>/media/favicon.png` | Every page's browser tab, and a saved page on an iPhone; square, 512px. Without it, EcoScapes's mark | By hand |
| A hidden extra (optional) | `<portal>/media/logo-mark.png` | The mark that swells and bursts like a balloon when a closer look's ring is tapped on a phone; square, transparent. Without it, the tab icon | By hand |
| Sandbox (i) text | `<portal>/layer-descriptions.md` | Data Sandbox | By hand |
| Study area and "you are here" words | `<portal>/portal.md` | Map, Sandbox, `layer.py` | By hand |
| Field sites (optional) | `<portal>/story/<name>/site.md` and `pano.jpg` | That story's page, `/story/<name>/` | The Story Director's Site switch ([SITES.md](SITES.md)) |

## 2. How to update each

Run everything from the repo root. You'll need `brew install gdal pmtiles` and
`pip install -r requirements.txt` (which includes `openpyxl` for the ontology).
`npm run dev` shows changes at http://localhost:4321.

### A new ontology or documentation

1. Put the workbook and the documentation in `<portal>/ontology/`, and name
   them in `portal.md` under `ontology:`.
   Where the documentation is also published (a Zenodo record, say),
   `published:` under `ontology:` gives its address by part (`1:`, `2:`, the
   first number of a map's heading) or for every map (`all:`): **Full
   documentation** in the Map's Methods and data (Act) then links there.
2. `npm run ontology`. It writes `ontology/ontology.json` and `themes.json`, and
   checks every layer's concept. Where the workbook has a Connections sheet
   (each concept's "Vulnerable to", "Adaptive Capacity" and "Related
   Concepts"), it also writes `connections.json`'s links: each layer linked to
   the layers of those concepts (a concept no layer has stands for up to three
   of its sub-concepts' layers), under the linked layer's role. Its names and
   starts are kept as written.
3. `npm run build`. If a card in `home/home.md` names a concept (`{#1.1.2}`) or a
   heading that's gone, the build stops and names the line: fix the number, or
   add a `doc: <heading>` line under the card.
4. `npm run check:data` warns where a concept was renamed under a card; once
   you've checked them, `npm run layer -- check --accept`.
5. If you want them to follow the new text, update the Sandbox (i) paragraphs
   in `<portal>/layer-descriptions.md`. They are copies.
6. Commit the lot, and delete the old files.

### A new or changed map layer

Put its GeoTIFF and style in the data folder and sync:
[LAYER-SPEC.md](LAYER-SPEC.md). Then, as you like, add it to `layers.json`
(below), `connections.json` (its links), `layer-descriptions.md` (if it's in the
Sandbox), `home/home.md` (`map: <id>` on a card) and `portal.md` `here:` (what someone
standing in it is told).

### The story, and other stories

Write stories in the Story Director, `/director/` (with `npm run dev`, or
on the deployed site). The story's cards are down the left: pick one to edit
it, drag one (with its child cards) to move it, **+ Add a card** for a part,
chapter or section. The story is in the middle, as
readers will see it, kept on the card you're working on, and changes show
in it as you make them. The card picked is on the right, under five tabs:
**Words** (on the card, with a word count; **Presenting**, the one line
Present mode shows; **Spoken**, the narration; references and "Interpret this
layer"), **Map** (layers, each with its year, opacity and colours, or a post's
360° photo in its place), **View** (its view, and what marks its place: a pin
or an area), **Sound** (its narration) and **More** (a chart, turning, photos, Hide). Frame a card's view on
the map itself: **Frame it**, move the map, then **Use this view** (`X`). The
bar above has the story's name, the arrows from card to card, **Desktop**
(1920 × 1080), **iPad** or **Phone** (the last two turn with the rotate button) and **Story** or **Explore** to see it each way, at that screen's
shape (phones have only Story view), **Preview**, and **⋯** for the
rest: other stories, **Download**, **Edit as Markdown** (`E`, to edit the file
by hand; notes in `<!-- -->` are kept), **Present mode**, the draft stamp, the
stories page, a 360° site opening, copying or deleting the card, the Story
Viewer and Help. The chip by the name says whether the story is up to date,
refreshing, or has errors (a map layer the site doesn't have is one); a click
refreshes it. Work is kept in
the browser as it's written, with earlier versions under **Stories** (the
last 5, fewer for a very long story, so they leave room in the browser);
**Download** gives the file, or, when the story has photos or videos added
here, a zip of the story and its files (see "Photos and videos in a story").
The **?** at the end of the toolbar (or the `?`
key) explains it all, step by step.

The **Story Viewer**, `/director/viewer/`, opens any story file, or the
Director's zip of one with its photos (drop it in):
it checks it as the site would, then shows it as readers will see it, or
presents it. A story with errors goes to the Story Director to fix, the
errors marked on its cards.

To plan a story away from the screen, the Director's **Prefer to work
offline?** (under Add a card) offers a planning template, to copy in
Google Docs or download for Word
(`public/downloads/ecoscapes-story-template.docx`). It's for planning only:
the story is copied into the Director, card by card, when it's ready.

**Stories** lists the portal's stories in groups: **Main stories** (Home's, and
the first theme in `stories.md`, in its order), **Other stories**, **Sites**
(those with a `site.md`) and **Pages**. A group with nothing in it isn't shown.

To draft with an AI assistant (ChatGPT, Claude, Gemini…), **Stories**, **Write
with AI** copies a prompt that explains the cards and the file format, and
asks the assistant to work only from what the writer gives it (and, if the
writer likes, from a list of the portal's maps for its map ideas). The story it writes is pasted back into the same window and opens in the
Director. With **Include this site's maps and places** ticked (the default,
remembered in the browser), the prompt ends with the portal's maps (each
one's id, name, years and first line about it, under its chapter) and
places (`places.json`'s towns and landmarks, with their positions), and the
assistant writes `map:`, `years:`, `at:`, `pitch:`, `bearing:` and a closer
look's `pin:` itself, as a first guess for the writer to check and frame.
Unticked, it leaves out `map:` and the views, suggesting them in `<!-- -->`
notes, for the writer to add.

- **Home's story** is `<portal>/home/home.md`, with its backdrop, film,
  photos beside it. Open it from Stories, Portal stories, and
  the download's `home.md` replaces it in a pull request. Home adds what the
  ontology and documentation give it (arcs, tags, Learn more), which the
  Director's story leaves out.
- **Any other story** is a folder in `<portal>/story/`, named for it, with
  its words in a file of the same name and its photos and videos beside them
  (`story/<name>/eagle-<name>.md`). It becomes its own page, `/story/<name>/`:
  the story over its map with just the logo above it, no ontology needed. Its
  name is the `title:` line at the top, which the director writes on
  download. A folder starting with `_` is a draft, left out. The one named
  `story/home/` is also the portal's first page, at `/`, in a portal
  without its own Home (the director's download is named after the story's
  title: rename the folder and its file).
  A tour's page opens on a welcome screen, ahead of its first card: the
  story's name ("An EcoScapes Story" small above it), its **intro**, about how
  long it takes (and "narrated" where its cards have `audio:`), a small story
  bar with a piece for each part to jump to (left out for a story with one
  part), and the choice below. The intro is written above the first heading,
  an `intro:` line to a paragraph (`intro: What the story is about.`; bold,
  italics and links work), or in the Story Director's **Intro** row. Without
  one the welcome shows the first card's words. Nothing on the welcome is read
  aloud: the story starts on its opening card (`{#ROOT}`), which is narrated
  like any other. A Back to welcome page button by the story's name goes back
  to it from anywhere, and the story ends on the other stories and the list of
  them all. Its film is the portal's `home/film.mp4` or `home/backdrop.mp4`,
  where it has one. A link to the first card opens on the welcome, a link to
  any later card goes straight there, and Home, the director's preview and
  phones don't show it.
  The Intro row also has the credit lines below (Written by, Narrated by and
  the second voice).
  Every story's welcome, the home story's too, asks **Which
  sounds most like you?** with three modes, after the teaching to observe,
  appreciate and act accordingly: Eagle (Story view), Raven (Explore view) or
  Bear (Explore view, with the Map and the data offered beside the story).
  On the Map, an Eagle starts with the basic tools and the others with the
  Advanced ones out too; the button there still shows or hides them for anyone.
  A phone is always Eagle: it asks nothing, and says to use a computer to
  explore more.
  Eagle is already picked for someone who hasn't said. The answer is
  remembered and used by every story, and can be changed at any time: on any
  welcome, or from the header, by its search (on a phone, in its menu). The
  story's end page offers what suits it: Resources and more stories; the Map
  and more stories; or the Map, the data and the documentation. A story can
  also be written differently for each ("A story for each mode", below). Keep the line to one claim a newcomer should care about, and the
  words under it to two or three short sentences.
  A reader who scrolls past the welcome without pressing one of its ways in
  (so the browser won't play sound) is offered the narration by the guide's
  card, or as soon as they press Next, and once more at Part 2 if they still
  aren't listening ("The guide",
  under Read and Explore below). Only a story with narration offers it.
  A portal can give the story in `story/home/` a landing screen ahead of
  its welcome, in `home/landing.md`: `title:`, `text:` and up to a few
  `cards:` (each `title:`, `text:`, `link:`, and `icon:` of book, map,
  library or compass), between `---` lines. `end_cards:`, written the same
  way, puts cards at the end of that story in place of its list of more
  stories. It shows over the portal's
  `home/film.mp4` or `home/backdrop.mp4` (without one it's skipped), under the
  organisation's own header (`header/`). The first card is the one way in, a
  big button with its text under it; the others are small links below.
  `docs:` is the portal's documentation, offered there to decision makers and
  researchers; without it they're given the data and the Map's methods.
  `resources:` is the learning library, offered at a story's end to someone new
  to maps.
  `data:` is where the data can be downloaded, offered to planners and
  scientists on a story's welcome. The Story Director edits these words and
  cards under **Stories**, **Front page**, leaving the file's notes as they
  are.
  Without the file, `/` opens on the standard welcome. Its `menus:` names up
  to three stories, behind the header's Landscapes, Biodiversity and
  Connectivity menus: each story's parts are its menu's items (its chapters, if it has no parts), and the
  story wears that header too. Every other story wears it as well, its menus
  leading to those stories (the slim header, with the menus folded into a button,
  is left to the Story Director's preview). The header also gets a Stories menu (Stories, the
  list of them all; and Photo Galleries where the portal has sites and takes
  photos). That list, the galleries and the Map wear the header as well.
  A story's card on the stories list shows the `cover.jpg` (or `cover.webp`)
  in its folder, about 16 by 10; without one, its first photo. In the Story
  Director, **⋯** → **Story page** → **Use this view** takes the preview's map as a
  960 × 600 `cover.jpg` (the area on it too), names it in a `cover:` line above
  the first heading, and puts it in the download.
  `footer.md`, in the portal's own folder, gives the pages that scroll (the
  stories list, the galleries) the organisation's foot.
  `menu.md`, beside it, makes the header menus it names full-width panels on a
  desktop: the menu's intro on the left, its links beside it. A `## Landscapes`
  heading per menu, then `### A title`, a paragraph or two, and
  `- Link name: a line about it` for any link wanting one (a story part's
  line comes from after the colon in its name). The name has to match the
  link's exactly, so rename the line when a chapter is renamed. A chapter's
  card shows a photo: its story's cover, or one of its own, named after its
  line as a story names a photo (`![]` then the file in brackets), by its path
  inside `story/`. `- Part name: hide` leaves a story's part out of the menu, on
  phones too; it stays in the story. A story's menu has a **From the start** link
  under its words, to its welcome, and **Or jump in here** over its parts.
  Other menus with photos keep a blank line there, so they all open to one height.
  Under `## Stories`, `- /story/<name>/: a line about it` features that story as a
  card (up to four look best), with the story's intro and cover where the line or
  its photo is left out; one that isn't made yet is left out until it is.
  A `draft: yes` line above the first heading stamps the story "DRAFT STORY -
  THIS IS NOT FINAL CONTENT" along the bottom (the Director's **⋯** → Draft
  stamp writes it).
  Every story has a card on the list at `/story/`, unless a `listed: no`
  line sits above its first heading (its page stays up, for those sent it).
  A `category: Start here` line there puts its card in that row of the list
  (the Director's **⋯** → Story page writes both). Stories with the same
  category share a row, the rows run A to Z, and those with none come last
  as "More stories". Without any category, every story is in one row.
  For a pin on the Map, with a card that floats open over it, add above the
  first heading: `pin: -123.16, 49.72` (where, as a card's `at:`),
  `pin-title: Its heading` (else the story's name) and `pin-text: A line or
  two.` A site gets a pin with its own icon, at its post, without these.
  In the Story Director it's **Pin**, under **Intro**, **On the maps**.
  On the stories map (`/story/`) a site sits at its post too: the `lat` and
  `lng` in its `site.md`, whatever its `pin:` says.
  `icon: tree-pine` there picks the story's icon on the stories map (a
  [Lucide](https://lucide.dev) name from `shared/story/story-icons.ts`; a
  name we don't have stops the build and lists the ones we do). Without it, a
  map pin.
  To credit who wrote it, add `written-by: Their Name` there as well; the
  welcome says "Written by Their Name" under its length. Likewise
  `narrated-by: Their Name` for whoever narrates it ("Narrated by Their Name").
  With a second voice recorded by someone else, `narrated-by-2: Another Name`
  does the same for that voice, and the welcome shows whichever the reader has
  picked. Without the line, no one is credited.
- **A site** is a story with a `site.md` and a 360° photo in its folder: the
  photo takes the welcome's place and sharing a photo takes the closing's. The
  Story Director makes it (the Site switch, [SITES.md](SITES.md)).

  A `## Search` section there makes the header's 🔎 open a search box: its
  `### Title`, its words, and `- Send to:` with a WordPress site's address,
  whose query (`?post_type=post`) goes with each search.

Editing `home/home.md` by hand still works: with `npm run dev` the page
updates on save, and on the page `d` shows the file beside it.

### Everything else

Edit the file and run `npm run dev` / `npm run build`.

### Before pushing

```bash
npm run check:data && npm run build
```

Pushing to `main` deploys through Cloudflare Pages, which runs the same two
commands.

## 3. Formats

### Ontology workbook (`.xlsx`)

The script only reads two sheets, and only these columns. The header row is
the one that starts `Node ID` / `Edge ID`, and the rows above it are ignored.

**`1-Viz Nodes`**: one row per concept.

| Column | Format |
| --- | --- |
| `Node ID` | Dotted number, `1.1.2`. This is what `{#1.1.2}` in `home/home.md` refers to |
| `Label` | Name |
| `Taxonomy Depth` | Whole number (0 = root) |
| `Parent Node ID` | Parent's Node ID, blank for the root |
| `Role` | `Root`, `Ecosystem Value`, `Stressor` or `Adaptive Capacity` (anything else counts as a value) |

**`2-Viz Edges`**: one row per link. Only rows with `Edge Group` = `Causal` are read.

| Column | Format |
| --- | --- |
| `Relationship` | `vulnerable_to`, `buffered_by` or `reinforces` |
| `Source ID`, `Target ID` | Node IDs |
| `Context Node ID` | The concept whose story arc this link belongs to |

Rows whose ids aren't in the nodes sheet are skipped silently.

### Documentation (`.md`)

| Heading | Is | Used as |
| --- | --- | --- |
| `#` | Part (the first one, about the documentation itself, is skipped) | Home part cards, in order; the Map's numbering 1–3 |
| `##` | Chapter | Map theme (`1-1-physiography`); Home chapter "Learn more" |
| `###` | Section | Map subtheme (`1-1-3-landscape`); Home section "Learn more" |
| `####` | Data layer | Listed under its section on Home |

Under each heading, the paragraphs that are read start with a bold-italic
label: `***Context:***`, `***Relevance:***` or `***Methods:***`. Anything
else is ignored by those, except that a heading's `**Metadata**` table and
`**References:**` paragraphs are shown on a story card's Methods tab (the heading's methods, then its References) and Metadata tab (the last
tab) for each map layer the card shows, with the table's licence rows (`License Type`,
`Allowed & Restricted Uses`, `EcoScapes Modifications`) taken out of it and shown under a **License**
heading, then a **Credits** block: who made each
map showing (the style's `Rights`) and the base map and relief under them. A portal with documentation no longer
needs its name in the map's top-right credits, so that shows only what the maps' own sources say. A layer finds its heading by its
file name (the table's `Layer Name`), else by its concept's name. A portal
with no documentation has no Metadata tab. The Map's legend has an (i) by each of those layers, opening a card with a tab each for its Context, Methods (the methods, then References) and Metadata (the table, then a License heading with those licence rows), and one named for the heading above it (Context, Relevance and Connections); a portal with no documentation has no (i). Themes are numbered by the
order headings appear in, so inserting a chapter renumbers the ones after it.
A target suffix on a heading, such as `(Target 3)` or `(Target T11)`, is
dropped from the theme's name.

### `<portal>/layers.json`

Changes to the layers in `layers.index.json`, by id: what a style can't say.
Every key but `id` is optional. The types, with notes, are in
`shared/lib/layers.ts` (`LayerEntry`).

```jsonc
[
  {
    "id": "ecosystem-services",
    "words": ["forest", "carbon"],            // extra search words
    "groups": [{ "label": "Forest", "colour": "#22aa66", "of": ["..."] }],   // fewer colours
    "scale": ["Poor", "Fair", "Good"],        // the legend's words, lowest first (or { "unit": "m" })
    "role": "life",                           // "life" | "pressures" | "protection", where it isn't its concept's
    "order": 0,                               // its place in the list (0 first)
    "hide": true,                             // leave it off the pages
    "sandbox": {                              // put it in the Data Sandbox
      "name": "Ecosystem services",           // optional; must match its ## in layer-descriptions.md
      "group": "Conservation opportunities",
      "higher": "better",                     // "better" | "worse"
      "about": "One sentence.",
      "unit": "$/pixel/yr",
      "categorical": true,                    // classes scored one by one
      "absent": { "value": 0, "label": "None" },   // what no data counts as
      "scores": { "1": 1, "2": 0.5 },         // starting score for each class value
      "built": "disturbed",                   // how a sketched site or road changes it (see below)
      "corridor": true                        // a route wildlife uses
    }
  }
]
```

In the Sandbox, a person can sketch a site (houses, say) or a road, choose how
far its effects reach, and see what would change. `built` says how a layer
takes it: `"cleared"` is lost under the thing itself and no further,
`"disturbed"` is lost under it and fades back over the reach, `"raised"` goes
to its highest under it and fades the same way (for resistance layers). To
limit it to one kind, give `{ "how": "raised", "by": ["road"] }`; `by` lists
`"site"`, `"road"` or both. Left out, building doesn't change the layer. A
layer of kinds (`categorical`) can only be cleared, and only where it has an
`absent` to become, so `check:data` stops on anything else. `corridor: true`
marks a route wildlife uses, which the Sandbox says a sketched site or road
crosses. These are the portal's judgement, for exploring ideas, not measured
effects. The distance is chosen by the person using the page, not set here.

A legend of number ranges is shown in words, "Very low" to "Very high",
everywhere it appears: the story cards, the map's legend, what's here, charts
and saved pictures. `scale` changes that for one layer. Give your own words,
one for each class, lowest first, or `{ "unit": "species" }` to keep the
numbers, rounded, where they're a real measurement. Which colour goes with
which word follows the layer's colours, reversed or not.

`layers.index.json` is written by sync: never edit it.

### `<portal>/reports/biodiversity-profile.md`

The report the Map makes for an area drawn on it. A settings block at the top
(`---`): its `title`, the layers still to come (`pending`, which show "data
coming" until they're built), and the `measures`, each a target's layer and
which of its classes count (`at-least: Moderate`, `both-at-least: moderate`
for a nine-class layer, or `classes: [...]`). Then the report in markdown,
with `{{tags}}` for every number, map and chart; the tags are listed in the
note at the foot of the file. `npm run build` stops on a tag, layer, class,
measure or documentation heading that doesn't exist, naming the line. A
layer it counts needs an area sample (the layer build makes one).

It can also be written as questions and answers, a page each, with
`layout: questions` in its settings: each `## CODE: Question?` is a section,
the line under it starting with `>` is its answer, and `{{answers}}` lists
them all at the front. `colours` gives each code its colour, and `credits`
says who made a layer where the layer's own credit leaves someone out.
`{{when A < B}}`, `{{else}}` and `{{end}}` choose the words by the area's
figures (join two comparisons with `and`; one `{{when}}` can't go inside
another). Every percentage among its words is written with the km² it stands
for. `{{needed T3 30}}` writes what's still to protect for a measure to reach
a percentage. Each large figure and each of the front list's has a **Show on
map** button, on screen only, which shows just the land it counts: on the map
beside the panel, or in its section's picture on the report's own page. Beside
the map, one question is open at a time and the map shows its layers.

### `home/home.md` and `story/<name>/eagle-<name>.md`

The full guide is in the comment at the top of `home/home.md`. A story in
`story/` is written the same way, except the `{#…}` numbers are optional
(`# Introduction {#ROOT}` still marks an introduction before the parts) and
it can start with `title: Its Name`. In short:

```markdown
# Part {#1}
colour: moss                     (a part only: its colour on its cards, the
                                  rail and its title. yellow, moss, glacier,
                                  orange, white or a hex code (#3572a8);
                                  left out, yellow, moss, glacier in turn)
## Chapter {#1.1}
### Section {#1.1.1}
map: land-cover                  (a layers.json id, or none; an outline
                                  can take a line colour and a fill:
                                  map: study-area-outline #ffffff fill 0.2)
map: coming BEC zones            (a map not here yet: bare land, and the
                                  note over the map says "Map coming: BEC
                                  zones"; a map that fails to load says
                                  which layer, and why)
at: -123.14, 49.68, 12.5         (lon, lat, zoom)
pitch: 55
bearing: -30
orbit: yes                       (turns slowly once there, clockwise; orbit: yes a
                                  turns anticlockwise, orbit: no holds still)
view-at: 8 | -123.15, 49.7, 13 | 55 | -30 | Estuary
view-pin: -123.152, 49.701       (another view on the same card, and what it
view-card: Where salmon fatten.   shows: see "More views on a card" below.
                                  Parts, chapters and sections)
doc: Topography                  (force the "Learn more" heading)
chart: yes                       (a chart on the card's Chart tab (under the
                                  card on a phone): its map's top layer, or a
                                  layers.json id; "in view" after it counts
                                  what's on screen. Chapters and sections)
chart-desc: What to read in it   (a line or two over the chart, saying what it
                                  shows for this card; **bold**, *italic* and
                                  links work. Only with a chart:)
interpret: Darker means denser   (a line or two on how to read this card's map,
                                  shown under its words with the heading
                                  "Interpret this layer"; left out, nothing
                                  is added. Chapters and sections. Legend
                                  tags work in it too)
reference: The data's authors, 2024   (a source the card draws on. One line for
                                  each, the line repeated for more. Director's
                                  References box writes them a line apiece.
                                  On a computer they're in small at the card's
                                  foot, over the map's key, a line each. In
                                  full: the story bar's References button
                                  (Explore), or More (Read, and on a phone).
                                  Links live. Parts, chapters and sections)
years: yes                       (its map played through its layers' years,
                                  1985 to 2022 for the satellite pictures; or
                                  name them: years: 1985, 2005, 2022. Readers
                                  get a timeline under the caption saying
                                  which year is showing. Not on a closer look)
pano: tantalus-range            (a site's 360° photo in place of the map:
                                  the camera flies to where it was taken and
                                  fades into it; readers drag to look round,
                                  and a slider fades the card's map back in.
                                  A site's name (its folder in story/), then
                                  if wanted the height it's seen from, in
                                  metres above the ground; left out, the
                                  drone's own. The card's at:, pitch: and
                                  bearing: aren't used: the photo is its
                                  view. On to any other card, or one of its
                                  closer looks, the photo fades back into the
                                  map and the camera flies there (a closer
                                  look with no at: of its own closes in on
                                  its pin). On a phone, the card's clip flies
                                  in, then the photo itself fades in to drag
                                  round (no slider, and no second clip is
                                  filmed for it). In the Story Director, a
                                  card's 360° photo section)
present: The valley is mostly forest.
                                 (Present mode: one short line the screen
                                  shows under the title, in place of the
                                  words, which go to the presenter's notes.
                                  Any card, closer look or pinned card; left
                                  out, the title alone)
audio: land.mp3                  (narration: a small player on the card,
                                  with replay.
                                  In Read it plays by itself from the press
                                  that starts the story, card after card
                                  (Auto play, on by default) until the reader
                                  pauses; in Explore it waits for
                                  play. More says the voice is
                                  AI-generated. A file named alone is in
                                  the story's folder, as a photo is; .mp3,
                                  .m4a, .ogg, .opus or .wav. A part,
                                  chapter, section or closer look.
                                  npm run narrate makes them, below)
narration: Look for the green.   (what the voice says, where it isn't the
                                  card's own words: plain text, all on one
                                  line. The captions on a phone follow it,
                                  and npm run narrate reads it, without the
                                  title. Parts, chapters, sections and
                                  closer looks; the Director's Narration
                                  tab)
cues: 0.3 4.2                    (when each caption sentence starts in the
                                  clip, seconds. npm run narrate writes it;
                                  left out, it's guessed from their lengths)
action: Can you find one near you?
                                 (something to try on the map, asked in
                                  Explore as the reader presses Next: Try
                                  it near me finds them, in their browser,
                                  and frees the map round them; Next goes
                                  on. Once a card a visit. Not in Read. A
                                  part, chapter or section)

Two or three short sentences. **bold**, *italic* and [links](https://…) work
(web, `mailto:` and `tel:` links, or a path on the site; any other kind shows
as plain words).

**More views on a card: `view-at:`.** A card can have more places for the
camera to go while the reader stays on it, so a narrator can say "here" and
show the place. The words, the map's layers and the story line stay as they
are. One line for each view, and under it anything it shows there:

```markdown
at: -123.10, 49.72, 11
view-at: 8 | -123.15, 49.7, 13 | 55 | -30 | Estuary
view-pin: -123.152, 49.701
view-card: Where the river meets the sound.
view-photo: estuary.webp
view-size: large
view-at: 17 | -123.14, 49.68, 12.5 | 60 | 40 | Stawamus
view-at: - | -122.95, 50.11, 12 | 50 | 0 | Whistler
```

The parts of a `view-at:` line, between `|`, are: the second of the card's
narration (or of its `hold:` time) when the camera goes there, or `-` for a view
only picked by hand; the place (longitude, latitude, zoom); the tilt; the turn;
then, each of which can be left out, `orbit` (turn slowly round the place once
there, clockwise; `orbit a` anticlockwise) and a name. The card's `orbit:` is
for its own view only.

The other lines each belong to the `view-at:` above them, and each can be left
out. `view-pin:` (longitude, latitude) is a pin on the map while the view is up.
`view-card:` is a few words and `view-photo:` a photo from the story's media
folder (or a web address), on a small card pinned there (with no pin, at the
middle of the view). `view-size: large` makes that photo and its card bigger, for a
photo worth a proper look; left out, it's small. On a computer the card stands
above its pin, or under it where the header leaves no room. On a phone the pin stays on the map and the card sits above
the narration. A reader can close the card, and press the pin to have it back.

A view at second `0` or `1` is where the card opens: the map goes straight to it,
and the card's own view (`at:`) isn't shown. To start on the card's own view, give
the first `view-at:` a later second.

The card has a previous and next control for its views, the one it opens on
first; on a phone it's across the top of the map. A reader who moves the map by
hand is left where they are: the narration moves the camera again once they step
to a view or go to another card. Not on a closer look, or a card with a 360°
photo.

In the Story Director they're on the **View** tab, under **More views**: **Add
view**, frame it on the map, then **Use this view**. Press a view in the list to
name it, add its pin, card and photo (**Photo size** makes it large), set it turning or frame it again
(**Same as card** gives it the card's own view). Drag a
view by its grip to reorder the list (the times stay with their views). The
timeline under the preview sets when each comes on.

**Flying through the views: `flyover:`.** With `flyover: yes` the camera doesn't
hop from view to view and wait at each: it flies through all of them in one
smooth move, gliding over the mountains between them rather than rising and
falling with the ground. It sets off from the first timed view, is at each of the others as
its second comes, and stops at the last (turning slowly there, if that view has
`orbit`). It needs two or more `view-at:` lines with seconds; ones with `-` are
left out of the flight. It waits when the narration is paused, and a reader who
moves the map takes over, as above. A reader whose device asks for less motion
gets the views one at a time. In the Story Director it's the **Flyover** button
beside **Views** on the timeline.

```markdown
view-at: 5 | -123.14, 49.73, 11 | 50 | -34 | Squamish
view-at: 12 | -123.17, 49.88, 12 | 36 | 20 | The bridge
view-at: 20 | -123.3, 49.61, 10 | 60 | 16 | Howe Sound
flyover: yes
```

**Legend tags.** Put a colour from the map's legend between `<` and `>` and
readers see a small box in that colour, so they know what to look for:

```markdown
Look for <Freshwater> along the valley floor and <Old forest> on the slopes.
```

To say which layer, put its id or its name and a colon first:
`<land-cover:Freshwater>` (the Director's check knows this form too). In a story the box keeps its name beside it; on the map's preset views it is the box alone. The same tags work in a preset map view's
`interpret:` (`MAP_THEMES.md`, [NEW-PORTAL.md](NEW-PORTAL.md)).

The name is an entry of the legend of a layer on the card's map (or, in a
closer look or an arc's words, the map showing), found from the top layer
down; capitals and spacing don't matter. Hovering the box shows its legend
entry (the colour, its label and the layer); clicking it fades the rest of
that layer back so only that colour stands out, and a second click puts it
back (not for a streamed layer set to `together`, whose box names the colour and
shows the tip, with no click). Moving to another card puts it back too. A name no layer has stays as
typed, in its brackets, and the Story Director warns about it. Layers with a
ramp (elevation, temperature) have only their end labels to name, so tags
suit layers with classes or categories. In the Story Director, typing `<` in
the words lists the entries of the card's layers to pick from. The boxes take
the colour scheme the card's map is drawn in.

![What it shows](grizzly-hwy99.mp4 "Video: who made it")
                                 (a photo or video, a paragraph of its own, in
                                  any card, closer look or pinned card: see below)

#### Closer look (no number)
at: …
pin: -122.93, 50.14              (lon, lat of the ring)

##### Pinned card                  (under a closer look; as many as wanted)
pin: -122.95, 50.12              (its own ring; it shares the closer look's
                                  view)
map: land-cover                  (if wanted, its own map, as a card's;
                                  left out, the closer look's)
tuck: true                       (a closer look or pinned card comes tucked
                                  into its dot on the map; a click opens it)
area: -123.1, 49.7; -123.0, 49.7; -123.0, 49.8
                                 (an area drawn on the map in place of a
                                  pin: three or more corners, lon, lat, with
                                  ; between. Any card, a part's title too.
                                  A closer look with no area of its own
                                  leaves its card's showing; a pinned card
                                  with none takes its closer look's.
                                  Or a boundary by name: area: biosphere-region
                                  or area: study-area, from
                                  the portal's boundaries.geojson or
                                  boundaries/ folder. In the
                                  director, "Import a GeoJSON file" writes
                                  this line from a small file, thinned to
                                  400 corners. | between outlines: a second
                                  part, or a hole (the fill goes in and out
                                  at each): area: <part> | <hole> | <part>.
                                  Or the outline from a GeoJSON file kept
                                  in the story's folder, beside its .md:
                                  area: parks.geojson. All its areas and
                                  holes, in full (up to 1 MB). The
                                  director's "Use a GeoJSON file" keeps it
                                  and its Download puts it in the zip.
                                  Stories only, not Home)
area-colour: #5fd4d0             (the area's own colour: a colour name (yellow,
                                  moss, glacier, orange, white) or a hex code;
                                  left out, the card's, which is its part's)
area-fill: 0.35                  (how solid the area's fill is, 0 (the outline
                                  alone) to 1; left out, light, 0.16)
label: Eagle run                 (its label on the map; left out, none)
label-style: heading             (big and bold; left out, a small label)
label-at: -123.05, 49.76         (where the label goes; left out, the
                                  middle of the area)
```

Closer looks and their pinned cards still work in stories that have them, and
the Director still edits them, but it no longer offers new ones: give a card
more views instead (above). A closer look goes under a section, or under a
chapter before its first
section (not the Introduction's chapters). Every heading except a closer look
needs an ontology number. `{#ROOT}` is for
cover cards that have no concept (the Introduction). Settings go straight
under the heading, one per line, before the words.

#### Photos and videos in a story

A paragraph that is just `![what it shows](file "credit")` becomes a photo or
a video across the card, the credit under it. A photo opens larger when
clicked; a video (`.mp4`, `.webm`, `.mov`, `.m4v`) is shown 16:9 with no
controls, a click pausing it and playing it again. A video plays by itself, muted and on a
loop, once the camera has flown to its card or closer look (browsers only start a video by
itself muted, so a story's videos are silent), one at a time, and stops when the story
moves on or its closer look is closed. A closer look with a photo or video
widens to up to 560 px, keeping clear of the key down the right: the best
place for one is a closer look pinned to the spot it shows.

- In the Story Director, a card's **Photo** button (or a file dropped on
  its words) adds a photo or video from the computer. A photo is made 1600 px
  on its long side (WebP, or JPEG where the browser can't write WebP), its
  camera notes and location left behind; a video goes in as it is, with a
  warning over 25 MB. Each is kept in the browser (IndexedDB,
  `shared/story/local-media.ts`) under a name of its own, written into the
  card as a file named alone, and the preview shows the kept copy at once.
  **Download** then gives a zip of the story's folder (`story/<name>/`, or
  Home's `home/`), with its words and the files the story names: copied into
  the portal folder, it's all in place. Kept files no story in the browser (or its
  History) names, a site's 360° photo included, are let go when the Director
  opens, unless the last save failed.
- Under `npm run dev`, the Director also has **Save to portal**: the story
  and the photos and videos it names are written straight into the portal
  folder, in the same places the zip has them (the story's own folder), for git to see, with no zip to
  unzip (`shared/tools/dev-director.mjs`). A portal story keeps its own
  folder, whatever its title. Replacing a story file that's
  there asks first. The route only exists on the dev server, takes only
  those paths and file names, and only from a page of the same server; the
  built site has neither it nor the button.
- A file named alone lives in the story's folder, beside its words
  (`<portal>/story/<name>/`, served at `/media/stories/<name>/`; Home's:
  `<portal>/home/`, at `/media/home/`). A path from `/`, or a web address, is
  used as written.
- Photos: about 1600 px wide, JPEG or WebP, a few hundred KB.
- Videos: landscape 16:9, H.264 MP4, 720p or 1080p, with
  `-movflags +faststart` so they start before they've all arrived. Cloudflare
  Pages won't serve a file over 25 MiB: a longer clip goes on the tile host
  and is linked by its address.

#### Linking to a card

Each card has an address of its own: the story's, then `#s-` and its
number with dashes for dots (the section `{#1.1.2}` is `#s-1-1-2`; the
Introduction's chapters go by their titles). The
address bar follows the reader, so copying it links to the card they're on;
back at the top it's the story's own address again. It's replaced as they
go, not added to, so the browser's Back leaves the story instead of stepping
back through its cards.

#### The closing

A story ends on a screen that hands the reader on. Write your own as a last
part named `{#END}`: its heading, a line or two, then a list of links, each
a card (the first edged in gold; its icon from where it goes: the map, the
stories, another site, or a book for anything else):

```markdown
# Where to next? {#END}

You've seen how the land, the life on it and the way it moves fit together.

- [Discover more stories](/story/) Explore the region through Stories.
- [Find your own corner](/map/) Every map in this story, and many more.
```

It isn't a part: it's left out of the overview, the story bar and the count.
Without one, the story ends on its name, a line about the Map, and the other
stories. The Story Director doesn't show it yet.

#### Narration

A card is read aloud from a recording beside the story. Three things do it:

1. A `narration:` line under the card's heading: what the voice says, all on
   one line, written for the ear. It's what you give your voice tool.
2. The recording, in the story's folder, named for the card: its title and
   its number, `narration-climate-zones-and-ecosystems-2-1.mp3` for
   `## Climate Zones and Ecosystems {#2.1}` (the title alone where there's no
   number).
3. A WebVTT file of the same name (`.vtt`): the captions and when each
   starts. One sentence an entry is best (longer ones are shared out, parts
   of one joined), the words spelt as they should be read on screen.

No other lines are needed: each page finds the two files as it's made. The
captions are the `.vtt`'s words. Edit a `narration:` line and record it again:
until then the old recording plays, the build's log says so, and it says too
of a recording no card goes by (a renamed card). An `audio:` line names a
clip of any other name.

**The opening card.** A recording for the title card (`{#ROOT}`), named like
any other (`narration-regional-biodiversity-root.mp3`, with its `.vtt`), is
read as the story starts. The welcome screen before it is silent. A site's
photo, standing in for that card on a phone, plays it on a small player.

**Highlighting the key in time.** A `legend:` line under a card's `map:` picks
out entries of that map's key while the card is narrated, each from one second
of the recording to another, in whole seconds:

```markdown
map: human-footprint
legend: Moderate 3-8, High 8-12
```

Here Moderate shows alone from 3 to 8 seconds, then High until 12, then the
whole map again. Entries whose times overlap show together. Names are as the
key has them (capitals don't matter). Without a recording, these seconds count
from the card's `hold:` time (below), and the line does nothing if the card
has neither; the build's log names an entry the map's key hasn't got. A reader can
also press any entry of a key to pick it out. To find the seconds, press **U** on the
story and tick **Narration seconds**: the card's time shows in the corner as
it plays.

**Showing only one entry.** Put `only` after an entry's seconds and its layer
is hidden the rest of the time, so the whole layer never shows:

```markdown
map: human-footprint
map: aster-30m-elevation
legend: < 300 m 10-20 only
```

Here the low ground comes on at 10 seconds and goes off at 20, over the human
footprint. `only` on one entry goes for its whole layer; give each entry you
want its own seconds. With no narration playing, a reader sees just those
entries. A `layers-at:` time for the same layer (below) still shows it whole
then. In the Director, press the highlight's bar and set **Before and after**
to **Hide the layer**.

**The Director's timeline.** Under the preview is one timeline for the card:
its views, its layers, its key highlights and its years, on one clock as long as
its recording, or as long as the time you give a card with none (**Show this
card for … seconds**). **+ Add** puts something on at the playhead. Drag a bar,
or its ends, to when it comes on and goes off, and drag a view's number to when
the camera moves. Press a bar to see its times, its opacity (a layer's), what
shows before and after (a highlight's) and **Remove**. Arrow keys move an end a second at a time. **Play** works the
preview's own player, so the map shows each change as it comes, and a bar
dragged near the playhead snaps to it. The lines are written for you.

**A pause after the narration: `pause:`.** When a card has been read, the story
waits a second and moves on. `pause: 5` makes it wait that long instead (whole
seconds, 0 to 60), so readers can take in what was said. It works on a card
with a recording or a `hold:` time, not a closer look. Readers can press
**Next** sooner, and nothing moves on by itself if they've turned that off. A
video export waits the same. In the Director it's on the **Sound** tab, under
**Pause afterwards**.

**Showing a whole layer in time.** A `layers-at:` line holds back layers of
the card's map until the narration reaches them:

```markdown
map: human-footprint
map: habitat-cores
layers-at: habitat-cores 8-20, habitat-cores 20-30@0.5
```

Here the cores are hidden until 8 seconds, shown until 20, then half solid
until 30. A layer is named by its id and must be on the card's `map:` line;
`@0.5` is how solid it is in that time (left out, as the map has it). Layers
not named show all along, and when the recording is over every layer is back.
In the Director, **+ Add** has a button for each layer, under **Show a layer**.

**Making narration in the Director.** A card's Sound tab has **Make
narration**, or **Record again** where it has a clip. The voice is Kokoro, read a little slower than its own pace (0.9), run
in the browser: about 330 MB is fetched the first time, and a card takes a
little while to read. The clip is kept with the story's photos, goes in the
download, and the card gets its `audio:` and `cues:` lines. It's AAC (`.m4a`),
or a WAV, six times the size or more, where the browser can't make AAC. Opening another
story while it's being made drops it (the Director asks first). A recording made
elsewhere keeps its file: the new clip has a name of its own, and taking the
`audio:` line out brings the recording back.
**Upload a recording**, under it, is for one you made yourself: pick the audio
file and its `.vtt` together. The card gets its `audio:` line, and from the
`.vtt` its `narration:` and `cues:` lines; both files go in the download and
with **Save to portal**.
**Record all narration** in the ⋯ menu does every card in turn. **Record new
narration** does only the cards whose words have changed since they were
recorded, and **Record missing narration** only those with no clip (or whose
clip isn't in the story's folder). Each can be stopped between cards. Keep the
tab open while it runs.

Words the voice says wrongly go in the portal's `pronunciations.txt`, one to
a line, `word = sounds` (IPA, as Kokoro writes it) or `word = ~respelling`;
a word matches with any capitals and either apostrophe (`'` or `’`).
In a card's `narration:` the word in square brackets, followed by its sounds
between slashes in round ones, does that one place only. The Director
starts from that file, and keeps changes made there in the browser.

**A card with no recording: `hold:`.** A card with no narration can be given
a time, in whole seconds (1 to 600):

```markdown
map: human-footprint
hold: 12
legend: Moderate 3-8, High 8-12
```

With Auto on, the story moves on to the next card by itself after that time,
as it does when a recording ends. The card's `legend:` and `years-at:` seconds
count from the moment it comes up, just as they do against a recording, so a
card with no voice can still walk through its key. Leave `hold:` out and the
card stays until the reader moves on. A recording, where there is one, always
takes the place of `hold:`. A reader sees the card's time in the player, as
for a recording. In the Director, a card with no recording has
**Show this card for … seconds** on its Sound tab;
the key's highlights are timed there with the same buttons as for a recording,
playing the card's time instead of its voice. Exporting to video holds the card
for its `hold:` time too.

**Holding the years in time.** On a map with years, a `years-at:` line holds it
at a year while the narration says it, counted in seconds as `legend:` is.
Between those times, and once the recording is over, the map plays through its
years:

```markdown
map: true-colour
years-at: 1985 3-8, 2022 12-18
```

It brings `years: yes` with it; a `years:` line naming years limits what plays
and what can be held. A reader can still press any year, or pause. In the
Director, the same panel as the legend's has a button for each year.

**Reading speed.** The reader can have the narration read at 0.8×, 1×, 1.25×
or 1.5×, from the player, the ⋯ menu or the welcome's player. It's the one
recording played faster or slower, so there's nothing to make, and the choice
is remembered. A card held with no voice (`hold:`) keeps its time.

**A second voice.** Put a second recording of a card beside the first, named
with `-voice2` (`narration-title.mp3` and `narration-title-voice2.mp3`, each
with its `.vtt`), and the story offers **Voice 1 / Voice 2**: in the player and in the ⋯ menu. The reader's choice is remembered. A card
without a second recording is read in the first voice.

**In the Story Director**, a card's Text, **Narration** tab is where the
`narration:` line is written. Under it the card's recording can be played,
and it says when there's none yet (and the name to give it) or when the words
have changed since. A card out of date is marked in the card list.

For drafts, `npm run narrate -- story/<story>/<story>.md` makes clips with
macOS's own voice (or any command, `--cmd`, with `{text}`, `{text_file}` and
`{out}`; `--ext wav` for its kind), adds each card's `audio:` line, and times
the captions from the clip's pauses (ffmpeg) as a `cues:` line.
`narration.json` beside the story keeps a fingerprint of the words each clip
was made from, so only changed cards are made again; `--check` lists them. A
card whose `audio:` names a recording it didn't make (the Director's, or your
own) is left alone, unless you add `--force`; one with no `cues:` is timed.
Two cards with the same title get a clip each. `--cues` times every clip again
and makes none.

`npm run narrate -- --tour map` does the same for the Map's audio tour, from
its stops (`shared/lib/help-stops.mjs`, each stop's `say:` or its words),
into `public/media/help/`. A first visit to the Map asks whether to take it;
Skip shows the same tour in words alone.

#### Read and Explore

On a computer a story has two views. **Read** is the one a visitor lands on:
the map, the card with the key to its map under it, closer looks and a **Map
Metadata** pill (the map's methods, references, credits and licence) and, where
the card has a chart, a **Chart** one, one row of controls (Back, play and
replay where the card is narrated, how far along they are, More and Next), and
the years or the photo slider where a card has them. More holds Auto play, Back
to welcome page and **Explore view**, which swaps to the whole screen:
the story bar, the overview and What's here, the map's tools, story arcs,
the **Web** button (how the portal's concepts connect, lit at what the card's map
shows, where the portal has an ontology), and the Methods and Metadata tabs. The same row of controls sits
at the foot of the open map there, with **Story view** in it to swap back. The
choice is remembered in the browser; `?view=explore` or `?view=read` in an
address picks one (the home story always opens in Read). A reader who moves the
map stays on that card: its narration plays out, auto play doesn't go on, and
Next pulses, reading **Resume** once a narration has been heard out. Going back
up to the welcome stops the narration. While a card is narrated, the sentence being said shows at the
foot of the map.

In Explore view the player has a speaker button that turns narration off,
captions and all, leaving one button to turn it back on. The choice is
remembered; Story view, being the narrated one, isn't affected.

A story that starts reading itself aloud offers **Turn narration off** on its
first card. That stops it in either view, with the words still on screen, and
no other story starts reading in that tab until play is pressed.

While a narration plays the screen is kept from sleeping, where the browser
allows it (some refuse on low battery).

**Before Part 1.** A portal can say a few words on how each view works, heard
once in each browser, the first time someone presses Start the story:
`home/intro-story-view.md` for Story view and `home/intro-explore-view.md` for
Explore view. The words show over the map and Next skips them. Each is written
like one card (a `# Title`, then `narration:` on one line and `audio:`, named
like the file: `audio: intro-story-view.mp3`), with its recording and `.vtt`
beside it, and a `-voice2` pair for a second voice. Until a clip is there the
words show without a player. Without a file there's no intro in that view (an
older `home/intro.md` still serves Story view). Add `?intro` to the story's
address to hear it again. In the Story Director, **Before
the story starts** (under **Stories**) edits the Story view one.

**The guide.** A small card at the foot of the page that offers the narration
and a tour of the screen, on stories and the Map. It never dims or holds the
page. There's nothing to write for it; its rules are in `shared/lib/guide.ts`:

- **First visit.** On a story, a moment after the reader settles on their first
  card (after the intro, where there is one): **Listen**, if the narration isn't
  playing, and **Show me around**. On the Map, once they've closed the opening
  search and had a few seconds: **Audio tour** or **At my own pace**.
- **At Next.** Someone who scrolled past the welcome and presses **Next** with
  the narration never started is asked **Enable narration?** straight away, once
  a page, if it hasn't been offered there yet. The story goes on as they pressed.
- **One reminder.** At Part 2 of a story, if they still aren't listening; on the
  Map, after about four minutes of use.
- **Put away** (the ×, or a tour left early), it shrinks into the help button,
  which says where to find it, and nothing more is offered that visit, on
  stories or the Map, in any tab. A visit ends after four hours away. After
  three visits that end that way it isn't offered again.
- **Finished**, a tour isn't offered again on that kind of page.
- **Left alone**, the card goes after 40 seconds, and that isn't a no.
- **Any time**, the Quick Start Guide button (a **?** at the end of Story view's
  bar) and the **?** key open the same card.

There are three tours: Story view's short one, Explore view's and the Map's.
Each can be heard or read, with a button to turn the sound on or off as it goes.
Phones have no tour, so there the card offers only the narration.

**The quick reference.** On a computer's screen, **H** dims the page and labels
every part showing, on a story and on the Map, for someone who has forgotten
what a button does. Any key or click closes it. The labels are `REF` in
`shared/lib/help-stops.mjs`: a new button or panel needs its line there.

On a phone the story is heard and watched, in Read, under a slim header: the
map has the screen, with no card. The words are captions in small type over its
foot (a sentence at a time: the one being said while its narration plays; with
no voice, a tap on the words shows the next; a thin card at their foot names the map's
layers that are on, on a computer's captions too), and under them one row that stays
as it is: Back, play, replay, one button for what's over the row, More and Next. The
card's number and the time left (2 of 13 · 5:55 left) are small at the top right of the captions.
A press on that button goes round the words, the colour key, the card's photos and
its chart (skipping what the card hasn't got), and it names what the next press
brings up (Key, Photo, Chart, Text). Each card starts on its words. The key, photos,
chart and More each take the captions' place in a small panel over the row: the
key to what's on the map; and Explore view (a computer), Auto play, References,
Reduce map detail, and on a phone Back to welcome page, with a note that the voice
is AI-generated. On a computer a round house button at the left of the row is the way back
to the welcome page. A swipe goes on or back, and a
line of parts runs across the top. The camera sits further back than a card's
saved view, so the narrower screen still takes it in. Closer looks are walked through in turn, as
on a computer, each with its caption and clip; one with a picture or video
shows its pop-up too. The one button has a ✨ while the card has a photo, a video
or a chart not yet opened; a chart's bars
pick out the map as ever. A phone has this one view: no Explore view.

#### Presenting a story

Any story page (Home, a tour, a site's story) can be shown to a room. Press
**P** on it: the slides open in a window of their own (a pop-up, with no tabs
or bookmarks bar), at the card you're on, and the window you pressed it in
becomes the **presenter's notes**. Move the slides to the projector and press
**F** there for full screen; keep the notes on the laptop.

- **The slides** keep the map, each card's title, its `present:` line and
  the years, and put away the rest: the menu, the story line, the overview,
  What's here, the map's buttons, the map's key and the card's words. Full
  screen and Close, top right, fade when the mouse is still.
- **The notes** (`/presenter/`) show the card's full words, what's on the
  screen, what's next, back and on, a timer (start, pause, reset) and the
  time. The map's key is here, every entry: click colours to pick them out on
  the screen, the rest of the layer faded back, and click again to put them
  back; moving on puts them all back. Open the slides, if they were closed or
  the browser stopped them: they open at the card last shown. **/** lists every shortcut. Back to the story
  (above Next) asks first, then closes the slides.
- **The story's timeline**, beside Next up: a bar for each card in its
  part's colour, the one showing lit. Hover for where it is (part, chapter,
  section); click once to arm it ("click again to jump"), and again within a
  few seconds to take the slides there, so a slip mid-talk doesn't jump.
- **The map on the screen**, from the notes: big buttons (and keys) to zoom
  in and out (`+` `−`), turn left and right (`[` `]`), look down or across
  (`,` `.`), and fly back to the card's own view (`0`). Moving the map stops
  its slow turn, so it stays where you put it.
- **The clock**, top right (Full talk, and This chapter or This section,
  for the card showing), counts down, past zero into minus (red and
  blinking in the last 15 seconds), for the whole talk and for the chapter
  or section showing (a closer look counts as its card), ticking together, and says how far ahead or behind you
  are. Its ▾ opens the plan: the talk's length at the top (15 minutes to
  start, a minute at a time), then a row for each chapter and section (not
  the parts' titles), its name and − time +. The talk is shared equally
  between them; give one more or less (30 seconds at a time) and the others
  share what's left, so it still adds up. Make the talk shorter and a card
  given its own time keeps it while the others can still have 15 seconds
  each; past that it's cut back, and past even that every card shares
  equally again. A name takes the slides to that
  card. Even out puts every card back to an equal share. The times are kept
  for each story in that browser, and a reload of the notes keeps the clock
  running.
- Back and on work from either window, and from a clicker (it sends Page
  Down and Page Up). The two windows stay in step through the browser itself
  (no server, no internet needed once loaded), so they must be windows of one
  browser on one computer. If the browser blocks pop-ups, allow them for the
  site.
- **Shift+P** presents in the window you're in, with no notes (as does
  `?present` on the end of the story's address); **P** leaves it.

Write a `present:` line for any card whose title alone doesn't say enough
(in the Story Director: Words, **Presenting**). A card without one
shows its title, and its text is still in the notes.

#### Upright screenshot

**Save** then **Screenshot 9:16** saves the map as it is on screen as a
1080 × 1920 picture, with none of the words or buttons over it. It takes a
column the height of the window, from where the view is centred.

#### Export to video

One card, a few cards or a whole story can be saved as an upright video
(1080 × 1920, 30 a second), for a reel or a post. On a computer, on the story's page, press
**Save** (under the map's tools) and choose **Export to video**.

- **What to film** is the card on screen, a run of cards you pick, or the whole
  story. **Start with the flight in** opens the video on the way to its first
  card; turn it off to open already there.
- The map flies from card
  to card as it does for a reader, then is held. A card with a narration
  recording is held while it plays, and the recording is laid into the video
  beside it, so the sound and the picture stay together. Years that the
  narration holds (`years-at:`) and key highlights (`legend:`) follow the
  recording. A card with no recording is held for its `hold:` time, else
  for a few seconds (5 by default; the window offers 3, 5, 8 and 12). A card with nothing else moving
  creeps slowly in, and a card with a slow turn turns.
- The video is the map only: the card's words aren't drawn on it, so words can
  be added in an editing program. Closer looks and their pins aren't filmed,
  and a 360° photo's card is held on the map for two seconds.
- A window shows how far it has got, with a small view of the story being
  filmed, and a stop button. It takes about as long as the video lasts. Keep
  the tab in front. Chrome and Edge ask where to put the file first and write
  it as they go; Safari keeps the video in memory until it's done and then
  downloads it, so a long story needs room.
- When it's done, **When each card starts** saves a text file of the times,
  to find the cards in an editing program.
- Needs a browser that can make H.264 video (Chrome, Edge or Safari on a
  computer). Narration is added where the browser can make AAC sound; without
  it the video is silent. It isn't there on phones or in the Story Director's
  preview.

#### A story for each mode

One story can be told differently for each mode. `story/<name>/eagle-<name>.md` is
the Eagle story. Beside it, add a file for Raven or Bear where they should read
something different:

```
story/landscapes/eagle-landscapes.md         # the story, as an Eagle reads it
story/landscapes/raven-landscapes.md         # what a Raven reads instead
story/landscapes/bear-landscapes.md          # what a Bear reads instead
```

- A portal that hasn't renamed its main files may still call them `<name>.md`.
- A mode with no file of its own reads `eagle-<name>.md`, which has to be there.
- It's still one story: one card on the list, one pin, one set of menus, all
  from `eagle-<name>.md`. A reader who opens it is sent to their own version, at
  `/story/<name>/raven/` and so on.
- The parts are the same in every mode: the Director keeps a version's part
  cards as Eagle's are and won't let them be changed, added, moved or deleted
  there. Change the chapters and sections in them. The menus find their place by the
  headings, and a reader who changes mode part way is taken to the start of the
  part they were in, the map staying on screen while the other version opens. A link to a card the reader's own
  version hasn't got opens the version it was made in.
- Each file is a whole story, written as any other. Left out above the first
  heading, `title:`, `intro:` and the credits are taken from `eagle-<name>.md`. Photos
  and recordings sit in the same folder, so versions can share them. Two cards
  with the same heading but different words need an `audio:` line each.
- In the Story Director, open the story and pick a version above its cards:
  **Eagle** (`eagle-<name>.md`), **Raven** or **Bear**. One
  with a + isn't written yet: pressing it starts it, from a copy of the whole
  Eagle story or of just its parts. Each version keeps its own changes as you
  switch between them. **Download** has all of them in the zip, and **Save to portal**
  writes the one open and any others that have changed. The story's name,
  pin and place on the stories page are set in **Eagle**. **Remove the …
  version** (under **⋯**) takes one out of your copy; the portal's file is
  deleted by hand.

### `<portal>/stories.md`

The stories page (`/story/`): a `#` title
and a line or two, then a `##` heading for each theme, a line about it if
wanted, and its stories by their address or file name, one to a
line starting `- `. Each theme is a row of cards that scrolls sideways. A
story can be in more than one theme, and the file can name one with
`listed: no`. One it names that isn't there stops the build. Without the
file, the stories' own `category:` lines make the rows (or, with none, every
listed story is in one row). Rows written in this file keep their stories and
their order; a story with a `category:` this file doesn't name is added to the
row of that name, or to a new row after the others.

Under `npm run dev`, the Story Director edits it: **Stories**, **Stories page**.
Add, name, order and remove groups and the stories in them, then **Save to
portal**. Notes (`<!-- -->`) in the file are kept. It isn't on the live site.

```markdown
# Stories
Each story walks you through part of the landscape.

## Start here
The big picture.
- /story/agm-2026/
- wildlife-corridors
```

A card's picture is the `cover.jpg` in the story's folder, else its first
photo, else its site's still (`hero.jpg`), else its colour.

#### The photo across the top

`/story/` and `/galleries/` each open with a short photo
under the title. It is the portal's own, in `<portal>/media/banners/`, named for
the page: `stories.jpg`, `galleries.jpg`. A wide photo,
1600 pixels across or more, looks best. Without it the page opens on its title
alone.

### `<portal>/home-concepts.md`

Home's big ideas, on the screen after its opening, in place of the network of
concepts: a `#` title and a line or two, then a `##` heading for each idea
with its words, `go:` the part of the story it opens (its heading's words, or
`#s-...`) and `colour:` as a part's. A heading that starts `Part 1:` shows
"Part 1" as a chip beside the rest. Without it, the network shows.

### `<portal>/home/film.*`

One film behind Home's opening and its big ideas, the words sliding over it,
in place of the hero's own film and the turning backdrop: `film.mp4`, and if
you have them `film.hevc.mp4` (smaller, for Safari) and `film.jpg` (the still
shown until it plays). A short, calm loop works best, wide shots with no hard
cuts, under about 10 MB.
Without it, the hero film and `backdrop.*` as before.

### `<portal>/connections.json`

```jsonc
{
  "roles":  { "life": { "name": "Fellow Life", "colour": "#9fd36b", "layers": ["land-cover"] },
              "pressures": { … }, "protection": { … } },
  "names":  { "land-cover": "Land cover" },        // short names in the web and search
  "links":  { "land-cover": { "life": [], "pressures": [], "protection": ["protected-areas"] } }
}
```

Every id must be a layer with `map` in `layers.json`.

### `<portal>/layer-descriptions.md`

A `##` heading per layer, written exactly as the Sandbox names it
(`sandbox.name`, or else `name`). Then plain paragraphs, and last a
`Source:` line. A heading that matches no layer stops the build. A layer
left out just has no (i).

### `<portal>/sandbox-presets.json`

The Data Sandbox's examples. `op` is how the layers combine: `mean`, `and`
(the weakest) or `or` (the strongest). With `axes`, two scores: each layer's
`axis` is 0 (the first) or 1. A layer the Sandbox doesn't offer stops the build.

```jsonc
[{ "name": "Value × protection", "about": "One sentence.", "op": "mean",
   "axes": ["Value", "Protection"],
   "layers": [{ "id": "critical-habitat", "weight": 2, "axis": 0 },
              { "id": "protected-areas", "weight": 1, "axis": 1 }] }]
```

### `<portal>/portal.md`

YAML front matter. `limit: [[w, s], [e, n]]` is the study area, which the
basemap and `layer.py` are cut to. `here:` takes a layer id, with a
`label` and a `what` for each: what someone standing in that layer is told.

`photos:` takes the photos people add at a site and shows them in
`/galleries/`; `review: true` (the default) holds each one for a
yes on `/galleries/review/` first; `radius` is how near the post (in metres,
300 by default) a phone must be to send one; `privacy` replaces the words
said before the first send, a line each (the house words are drafts for
the organisation to check). The last line, on taking a photo down, is
always there, linked to `org: contact`. Left out, the post still asks for a photo,
but nothing leaves the phone. Setting it up: RUNNING-A-PORTAL.md, *Photos
people add at the posts*.

`comments:` puts an *Add a comment* button in What's here, on a story's map
and on the Map page (in the opened What's here card, with a pin dropped or
you located). It opens a box that says what comments are for and who sees them, with one
text box. `contact` is the email address its "get in touch" writes to (left
out, it's plain words). The comment is kept with where on the map it was
left, the page's address, how the story was being read (`story`, `read` or
`present`), the map's camera, each layer showing with its look and year, and
the window's size (on the Map page the `mode` is `map`). No name, email or
IP address is kept.
It has a bucket of its own. Setting it up and
collecting what's left: RUNNING-A-PORTAL.md, *Comments on the map*.

`bear:` is the Bear's page on the map (`title`, `body`, an optional
`image`). Add `eagle:` and `raven:` in the same shape and every story and
site wears the animals, one at a time: each card shows the Eagle, or the
Raven while the card, or a closer look open on it, plays its map through
years (a `years:` line, with more than one year its layers have). A card
showing one year of a layer that has years is still the Eagle's. The Bear stays the map's alone.
Leave them out (the demo does) and a site keeps only its own Eagle (the
view) and Raven (the end).
