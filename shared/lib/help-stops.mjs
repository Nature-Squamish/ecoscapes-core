// In short: The help tours' stops, for stories and /map: what each part of the screen is, and where.
/** The help tours (shared/lib/help-tour.ts): for each page kind, its stops,
 *  each a title, a few words, and the parts of the screen it lights up (`at`,
 *  CSS selectors, every match's box joined; none: the words alone). A stop
 *  whose parts aren't showing is passed over: the tour sets the page up to
 *  show them first (portal.md's tour:). `shows` is the button of a panel to
 *  have open while the stop is up, and closed again after. `try` is what may
 *  be pressed while it's up, to have a go: only things that can be put back
 *  (never ones that save, leave the page or take a map off). `say` is what
 *  the tour reads aloud in place of the words, where they'd read badly
 *  (its clips: public/media/help/<kind>-<n>.m4a, npm run narrate -- --tour). */

/** @typedef {{ title: string, words: string, say?: string, at?: string[], shows?: string, try?: string[] }} HelpStop */

/** @type {Record<'story' | 'read' | 'map', HelpStop[]>} */
export const HELP = {
  story: [
    { title: 'Welcome to EcoScapes', words: '<p>Welcome to the EcoScapes story viewer. Stories are at the heart of EcoScapes: it’s where we use maps to share what we know about the land. Each one is short, a bit like a slide show you move through at your own pace, with a voice to guide you. This quick tour shows you around, and you can open it again at any time with the <b>Quick Start Guide</b> button.</p>' },
    { at: ['.read-bar:not([hidden])', '.read-cap:not([hidden])'], title: 'Listening to the story', words: '<p>A voice can read each card to you, with captions just above these controls. Play and pause it, or hear the card again. When it finishes, the story moves on by itself. <b>Next</b> and the back arrow move you along yourself, and the speaker button turns the voice and captions off. The <b>Story view</b> button gives you a simpler screen, with just the story and its map.</p>', say: 'A voice can read each card to you, with captions just above these controls. Play and pause it, or hear the card again. When it finishes, the story moves on by itself. Next and the back arrow let you move along yourself, and the speaker button turns the voice and captions off. The Story view button gives you a simpler screen, with just the story and its map.' },
    { at: ['.beat.now .card', '.beat.now .act-words'], title: 'The story cards', words: '<p>The story is told one card at a time. Press <b>Next</b>, or use the arrow keys (<kbd>←</kbd> <kbd>→</kbd>), to move between cards. <b>Hide</b> tucks the card away, so you can see the whole map.</p>', say: 'The story is told one card at a time. Press Next, or use the left and right arrow keys, to move between cards. Hide tucks the card away, so you can see the whole map.' },
    { at: ['.beat.now .read-legend:not([hidden])'], try: ['.beat.now .read-legend li'], title: 'The legend', words: '<p>Under the card, the <b>legend</b> explains what the colours on the map mean. Click a colour to see just that one on the map, and click it again to put it back.</p>' },
    { at: ['.beat.now .card-tabs'], try: ['.beat.now .card-tabs [data-tab]'], title: 'Card tabs', words: '<p>The tabs tell you more about the map behind the card. Some cards also have a <b>Chart</b>, showing how much of the map each colour covers. <b>Methods</b> explains how the map was made, with its references, and <b>Metadata</b> says where the data comes from and how it may be used.</p>' },
    { at: ['.lab-sboard', '#progress'], title: 'The storyline', words: '<p>This is the whole story, part by part, with the name of the card you’re on above it. The red marker shows where you are, and fills as the voice reads. Point at any marker to see its title, click it to jump there, or open <b>All chapters</b> for the full list.</p>' },
    { at: ['.sb-all', '#lab-list'], shows: '.sb-all', title: 'All chapters', words: '<p><b>All chapters</b> lists every card in the story by name, with the ones you’ve seen lit up and a red marker where you are. Click any name to jump straight there. <b>Back to welcome page</b>, beside it, takes you back to the start.</p>' },
    { at: ['.sb-refs', '#lab-refs'], shows: '.sb-refs', title: 'References', words: '<p><b>References</b> lists the sources behind the card you’re on: the reports, datasets and people its words draw on. Links open in a new tab. In Story view, you’ll find them under the <b>⋯</b> button.</p>', say: 'References lists the sources behind the card you’re on: the reports, datasets and people its words draw on. Links open in a new tab. In Story view, you’ll find them under the more button.' },
    { at: ['#minimap'], title: 'The small map', words: '<p>This shows where you’re looking, at the top right. The buttons along the bottom take you back home, keep north at the top, or make the small map follow the camera instead of the place you’re looking at. Click anywhere on the map and it becomes <b>What’s here</b>, telling you what’s at that spot, before turning back into the small map after a few seconds. <b>Back to map</b> brings it back sooner.</p>' },
    { at: ['.map-tools [data-walk]'], title: 'Story arrows', words: '<p>These buttons also move you forward and back through the story.</p>' },
    { at: ['.map-tools #pair-mapview'], title: 'Map view', words: '<p><b>Map view</b> opens out into three buttons. The middle one turns the base map through dark, light and satellite. <b>Base map</b> opens a card to choose the base map, add contour lines, and pick which names to show, such as towns, rivers and lakes. <b>3D</b> tilts the map over the shape of the land.</p>' },
    { at: ['.map-tools .tool-save-wrap', '.map-tools #goto-wrap', '.map-tools .tool-pad', '.map-tools .tool-zoom'], try: ['.map-tools .tool-pad', '.map-tools .tool-zoom'], title: 'Map tools', words: '<p>Save a picture, find where you are, and move or zoom the map. You can also simply drag and scroll the map.</p>' },
    { at: ['.tour-sample', '.beat.now .explore-arc'], title: 'Closer looks and story arcs', words: '<p>Some cards list places to look at more closely. Others have an <b>Explore Its Arc</b> button, like the one lit up on this card: a short side trip into what threatens an idea and what protects it. They’re optional, but well worth it.</p>' },
    { at: ['.sb-help'], title: 'You’re ready to go!', words: '<p>That’s EcoScapes! To see this tour again, press <b>Quick Start Guide</b> here, or on the opening card of each part of the story. And if you forget what a button does, press <kbd>H</kbd> to label everything on screen.</p><p><button type="button" class="help-quiet" data-overview>Story overview</button></p>', say: 'That’s EcoScapes! To see this tour again, press Quick Start Guide, at the bottom of the screen or on the opening card of each part of the story. And if you forget what a button does, press H to label everything on screen.' },
  ],
  // Story view's few controls (story, above, is Explore view's).
  read: [
    { title: 'Welcome to EcoScapes', words: '<p>This is a story told over a map. It moves along one card at a time, and a voice can read it to you. Here’s a quick look at the controls.</p>' },
    { at: ['.read-bar:not([hidden])'], title: 'Moving through the story', words: '<p>Press play to hear the story, and pause whenever you like. When a card finishes, the story moves on by itself. You can also move along yourself, with <b>Next</b> and the back arrow or the arrow keys (<kbd>←</kbd> <kbd>→</kbd>). The house takes you back to the welcome page.</p>', say: 'Press play to hear the story, and pause whenever you like. When a card finishes, the story moves on by itself. You can also move along yourself, with Next and the back arrow, or the arrow keys on your keyboard. The house takes you back to the welcome page.' },
    { at: ['.beat.now .read-legend:not([hidden])'], try: ['.beat.now .read-legend li'], title: 'What the colours mean', words: '<p>The map changes with every card. This explains its colours. Click one to see just that colour on the map, and click it again to put it back.</p>' },
    { at: ['.read-panel', '.ra-more'], shows: '.ra-more', title: 'More to explore', words: '<p>Here you’ll find the sources behind each card, and a few settings. <b>Explore view</b> opens up the full screen, with every map tool. You can move and zoom the map in either view, and the story will wait for you.</p>', say: 'Here you’ll find the sources behind each card, and a few settings. Explore view opens up the full screen, with every map tool. You can move and zoom the map in either view, and the story will wait for you.' },
    { at: ['.ra-help'], title: 'You’re ready to go!', words: '<p>Press this button at any time to see the tour again. And if you forget what a button does, press <kbd>H</kbd> to label everything on screen.</p>', say: 'Press this button at any time to see the tour again. And if you forget what a button does, press H to label everything on screen.' },
  ],
  map: [
    { title: 'Welcome to the Map Portal', words: '<p>Between 2023 and 2026, the Wildlife Connectivity Project mapped, analysed, and modelled this landscape in incredible detail.</p><p>The EcoScapes Map Portal makes all those maps and datasets available for you to explore. Here’s a quick look around.</p>' },
    { at: ['#ways'], title: 'Finding a map', words: '<p>Use <b>Search</b> to find a map by name or topic, or open the <b>Web</b> to see how the maps connect to one another. Click any map to open it.</p>' },
    { at: ['.legend'], try: ['.legend'], title: 'The legend', words: '<p>This lists the maps you have switched on, and what their colours mean. Click a colour to highlight only those areas on the map, or use the slider to change its opacity. The <b>ⓘ</b> beside a map tells you everything you need to know: its background, how it was made, and its licence.</p>', say: 'This lists the maps you have switched on, and what their colours mean. Click a colour to show just that one, or use the slider to make a map more see-through. The information button beside a map tells you about it: its background, how it was made and its licence.' },
    { at: ['#cmp-bar'], try: ['#cmp-bar'], title: 'Comparing maps', words: '<p>With two or more maps on, this bar lets you look at them together. <b>None</b> shows them all as they are. <b>Filter</b> opens a circle that shows one map through another, and <b>Swipe</b> (or <b>Pizza</b>, with three or more maps) splits the screen between them. <b>Opacity</b> lets you fade each map, and drag them into a new order.</p>' },
    { at: ['.here-tag'], title: 'What’s here', words: '<p>Click anywhere on the map, at any time, and this tells you what’s there on each map you have on. Click the box to read more.</p>' },
    { at: ['#adv-btn', '#side-advanced'], title: 'More tools', words: '<p><b>Advanced</b> adds some handy extras. <b>Interpret</b> opens out into <b>Inspect</b>, to see what is at a place, <b>Measure</b>, for distances, and (where the portal takes them) <b>Comment</b>, to leave a comment at a place. <b>Reports</b> opens out into a <b>Summary</b> of what is in view and an <b>Area report</b>: pick a report, then draw a place, upload one, or pick a boundary, and press <b>Generate report</b>. <b>Places</b> opens out into <b>Go to</b>, for coordinates, and <b>GPX</b>, to draw your track on the map. There is also a way to save a picture. <b>Basic</b> tucks them away again.</p>' },
    { at: ['#pair-mapview'], title: 'Map view', words: '<p><b>Map view</b> opens out into three buttons. The middle one turns the base map through dark, light and satellite. <b>Base map</b> opens a card that changes how the map looks: choose a dark, light or satellite base map, add contour lines, and pick which names to show, such as towns, rivers and lakes. Press <kbd>T</kbd> to hide the names, and again to bring them back. <b>3D</b> tilts the map over the shape of the land.</p>' },
    { at: ['#locate', '.map-side .tool-pad', '.map-side .tool-zoom', '#clear-btn'], try: ['.map-side .tool-pad', '.map-side .tool-zoom'], title: 'Map tools', words: '<p><b>Locate</b> shows where you are, then follows you, then stops. Use the arrows to move the map and the plus and minus to zoom. You can also simply drag and scroll the map. The red bin clears every map, back to the base map.</p>' },
    { at: ['.animal-btn'], title: 'Animal use profile', words: '<p>Each part of EcoScapes invites you to see the land as one of its best-known animals does. Here on the Map, it’s the bear.</p>' },
    { at: ['.foot-left'], title: 'Help and credits', words: '<p>Here you can find this tour again, the keyboard shortcuts, and who made each map.</p>' },
    { at: ['#tour-btn', '#more-btn'], title: 'You’re ready to go!', words: '<p>That’s the Map! Press the <b>?</b> button at any time to see this tour again. And if you forget what a button does, press <kbd>H</kbd> to label everything on screen.</p>', say: 'That’s the Map! Press the question mark button at any time to see this tour again. And if you forget what a button does, press H to label everything on screen.' },
  ],
};

/** The quick reference (quick-ref.ts, the H key): each part's selectors and,
 *  in a few words, what it does. Only the parts showing are labelled. Nothing
 *  reads these aloud. @type {Record<'story' | 'map', [string[], string][]>} */
export const REF = {
  story: [
    [['.beat.now .card', '.beat.now .act-words'], 'The story card. Next or ← → to move on'],
    [['.beat.now .card-tabs'], 'What the colours mean, and where the map comes from'],
    [['.beat.now .look-item'], 'Closer looks at places'],
    [['.beat.now .explore-arc'], 'A side story, then back here'],
    [['.read-bar .ra-off'], 'Narration on or off'],
    [['.read-bar .ra-play', '.read-bar .ra-replay'], 'Pause, or hear this card again'],
    [['.read-bar .read-back', '.read-bar .read-next'], 'Back and Next'],
    [['.read-bar .ra-home'], 'Back to the welcome page'],
    [['.read-bar .ra-more'], 'More: References, Explore view, Auto play and map detail'],
    [['.read-bar .view-toggle'], 'Swap to Story view'],
    [['.lab-sboard', '#progress'], 'The whole story. Click a line to jump there'],
    [['.sb-credit'], 'Credits for the map and its data'],
    [['.sb-all'], 'List every chapter, to jump to one'],
    [['.sb-refs'], 'The sources behind this card'],
    [['.sb-home'], 'Back to the welcome page'],
    [['.beat.now .read-legend'], 'What the colours mean. Click one to pick it out'],
    [['.sb-help', '.read-bar .ra-help'], 'The guided tour'],
    [['#minimap'], 'Where you are looking. Click the map and it shows what’s there'],
    [['#probe', '.probe-back'], 'Click the map to see what’s there. Back to map returns the small map'],
    [['#dock-find'], 'Search for any dataset'],
    [['#dock-all'], 'Browse all the datasets'],
    [['#dock-open'], 'Open this view in the Map'],
    [['.map-tools [data-walk]'], 'Previous and next card'],
    [['.map-tools #pair-mapview'], 'Map view: base maps, labels, satellite and 3D'],
    [['.map-tools #goto-btn'], 'Show where you are'],
    [['.map-tools #tool-save'], 'Save a picture or a link'],
    [['.map-tools .tool-pad', '.map-tools .tool-zoom'], 'Move and zoom the map'],
  ],
  map: [
    [['#ways'], 'Search the maps, or see how they connect'],
    [['#adv-btn'], 'Reports, GPX, interpret and more'],
    [['#pair-reports'], 'Reports: a summary of what’s in view, or an area report'],
    [['#pair-interpret'], 'Interpret: inspect a place, or measure'],
    [['#pair-mapview'], 'Map view: base maps, labels, satellite and 3D'],
    [['#locate'], 'Show where you are, and follow you'],
    [['#pair-places'], 'Places: go to coordinates, or load a GPX track'],
    [['#save-btn'], 'Save a picture or a link'],
    [['.map-side .tool-pad', '.map-side .tool-zoom'], 'Move and zoom the map'],
    [['.legend'], 'The maps you have on, and their colours'],
    [['#cmp-bar'], 'Compare the maps on'],
    [['.here-tag'], 'What’s here. Click to read more'],
    [['.animal-btn'], 'See the land as a bear does'],
    [['#more-btn'], 'The guide, the shortcuts and the credits'],
    [['#foot-link'], 'Copy a link to this view'],
    [['#foot-methods'], 'Methods and data'],
    [['#foot-comment'], 'Add a comment'],
    [['#tour-btn'], 'The guided tour'],
    [['#keys-btn'], 'Keyboard shortcuts'],
    [['#credits-btn'], 'Who made each map'],
    [['.ex-input'], 'Search for a map to start with'],
    [['.ex-theme'], 'Or pick a theme'],
  ],
};
