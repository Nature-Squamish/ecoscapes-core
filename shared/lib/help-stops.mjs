// In short: The help tours' stops, for stories and /map: what each part of the screen is, and where.
/** The help tours (shared/lib/help-tour.ts): for each page kind, its stops,
 *  each a title, a few words, and the parts of the screen it lights up (`at`,
 *  CSS selectors, every match's box joined; none: the words alone). A stop
 *  whose parts aren't showing is passed over: the tour sets the page up to
 *  show them first (portal.md's tour:). `shows` is the button of a panel to
 *  have open while the stop is up, and closed again after. `try` is what may
 *  be pressed while it's up, to have a go: only things that can be put back
 *  (never ones that save, leave the page or take a map off). `say` is what
 *  the audio tour reads aloud in place of the words, where they'd read badly
 *  (its clips: public/media/help/<kind>-<n>.m4a, npm run narrate -- --tour). */

/** @typedef {{ title: string, words: string, say?: string, at?: string[], shows?: string, try?: string[] }} HelpStop */

/** @type {Record<'story' | 'map', HelpStop[]>} */
export const HELP = {
  story: [
    { title: 'Welcome to EcoScapes', words: '<p>Welcome to the EcoScapes story viewer. Stories are at the heart of EcoScapes: it’s where we use maps to share what we know about the land. Each one is short, a bit like a slide show you move through at your own pace, with a voice to guide you. This quick tour shows you around, and you can open it again at any time with the <b>Quick Start Guide</b> button.</p>' },
    { at: ['.read-bar:not([hidden])', '.read-cap:not([hidden])'], title: 'Listening to the story', words: '<p>A voice can read each card to you, with captions just above these controls. Play and pause it, or hear the card again. When it finishes, the story moves on by itself. <b>Next</b> and the back arrow move you along yourself, and the speaker button turns the voice and captions off. The <b>Story view</b> button gives you a simpler screen, with just the story and its map.</p>', say: 'A voice can read each card to you, with captions just above these controls. Play and pause it, or hear the card again. When it finishes, the story moves on by itself. Next and the back arrow let you move along yourself, and the speaker button turns the voice and captions off. The Story view button gives you a simpler screen, with just the story and its map.' },
    { at: ['.beat.now .card', '.beat.now .act-words'], title: 'The story cards', words: '<p>The story is told one card at a time. Scroll, or use the arrow keys (<kbd>←</kbd> <kbd>→</kbd>), to move between cards. <b>Hide</b> tucks the card away, so you can see the whole map.</p>', say: 'The story is told one card at a time. Scroll, or use the left and right arrow keys, to move between cards. Hide tucks the card away, so you can see the whole map.' },
    { at: ['.beat.now .read-legend:not([hidden])'], try: ['.beat.now .read-legend li'], title: 'The legend', words: '<p>Under the card, the <b>legend</b> explains what the colours on the map mean. Click a colour to see just that one on the map, and click it again to put it back.</p>' },
    { at: ['.beat.now .card-tabs'], try: ['.beat.now .card-tabs [data-tab]'], title: 'Card tabs', words: '<p>The tabs tell you more about the map behind the card. Some cards also have a <b>Chart</b>, showing how much of the map each colour covers. <b>Methods</b> explains how the map was made, with its references, and <b>Metadata</b> says where the data comes from and how it may be used.</p>' },
    { at: ['.lab-sboard', '#progress'], title: 'The storyline', words: '<p>This is the whole story, part by part, with the name of the card you’re on above it. The red marker shows where you are, and fills as the voice reads. Point at any marker to see its title, click it to jump there, or open <b>All chapters</b> for the full list.</p>' },
    { at: ['.sb-all', '#lab-list'], shows: '.sb-all', title: 'All chapters', words: '<p><b>All chapters</b> lists every card in the story by name, with the ones you’ve seen lit up and a red marker where you are. Click any name to jump straight there. <b>Back to welcome page</b>, beside it, takes you back to the start.</p>' },
    { at: ['.sb-refs', '#lab-refs'], shows: '.sb-refs', title: 'References', words: '<p><b>References</b> lists the sources behind the card you’re on: the reports, datasets and people its words draw on. Links open in a new tab. In Story view, you’ll find them under the <b>⋯</b> button.</p>', say: 'References lists the sources behind the card you’re on: the reports, datasets and people its words draw on. Links open in a new tab. In Story view, you’ll find them under the more button.' },
    { at: ['#minimap'], title: 'The small map', words: '<p>This shows where you’re looking, at the top right. The buttons along the bottom take you back home, keep north at the top, or make the small map follow the camera instead of the place you’re looking at. Click anywhere on the map and it becomes <b>What’s here</b>, telling you what’s at that spot, before turning back into the small map after a few seconds. <b>Back to map</b> brings it back sooner.</p>' },
    { at: ['.map-tools [data-walk]'], title: 'Story arrows', words: '<p>These buttons also move you forward and back through the story.</p>' },
    { at: ['.map-tools #view-wrap', '.map-tools #view-menu'], shows: '.map-tools #view-btn', try: ['.map-tools #view-menu'], title: 'Map view', words: '<p><b>Map view</b> changes how the map looks. Choose a dark, light or satellite base map, add contour lines, and pick which names to show, such as towns, rivers and lakes.</p>' },
    { at: ['.map-tools #tool-3d', '.map-tools #goto-wrap', '.map-tools .tool-save-wrap', '.map-tools .tool-pad', '.map-tools .tool-zoom'], try: ['.map-tools #tool-3d', '.map-tools .tool-pad', '.map-tools .tool-zoom'], title: 'Map tools', words: '<p>Switch between 3D and a view from above, find where you are or go to a set of coordinates, save a picture, and move or zoom the map. You can also simply drag and scroll the map.</p>' },
    { at: ['.tour-sample', '.beat.now .explore-arc'], title: 'Closer looks and story arcs', words: '<p>Some cards list places to look at more closely. Others have an <b>Explore Its Arc</b> button, like the one lit up on this card: a short side trip into what threatens an idea and what protects it. They’re optional, but well worth it.</p>' },
    { at: ['.sb-help'], title: 'You’re ready to go!', words: '<p>That’s EcoScapes! To see this tour again, press <b>Quick Start Guide</b> here, or on the opening card of each part of the story. And if you forget what a button does, press <kbd>H</kbd> to label everything on screen.</p><p><button type="button" class="help-quiet" data-overview>Story overview</button></p>', say: 'That’s EcoScapes! To see this tour again, press Quick Start Guide, at the bottom of the screen or on the opening card of each part of the story. And if you forget what a button does, press H to label everything on screen.' },
  ],
  map: [
    { title: 'Welcome to the EcoScapes Map', words: '<p>An ecoscape is a place where people and nature shape each other: the mountains, rivers, wildlife and towns, all together. EcoScapes maps them, so anyone can see what is changing and what we can do about it.</p><p>This map brings every one of those maps together, for you to explore. Here’s a quick look around.</p>' },
    { at: ['#ways'], title: 'Finding a map', words: '<p>Use <b>Search</b> to find a map by name or topic, or open the <b>Web</b> to see how the maps connect to one another. Click any map to open it.</p>' },
    { at: ['.legend'], try: ['.legend'], title: 'The legend', words: '<p>This lists the maps you have switched on, and what their colours mean. Click a colour to show just that one, or use the slider to make a map more see-through. The <b>ⓘ</b> beside a map tells you about it: its background, how it was made and its licence.</p>', say: 'This lists the maps you have switched on, and what their colours mean. Click a colour to show just that one, or use the slider to make a map more see-through. The information button beside a map tells you about it: its background, how it was made and its licence.' },
    { at: ['#cmp-bar'], try: ['#cmp-bar'], title: 'Comparing maps', words: '<p>With two or more maps on, this bar lets you look at them together. <b>None</b> shows them all as they are. <b>Filter</b> opens a circle that shows one map through another, and <b>Swipe</b> (or <b>Pizza</b>, with three or more maps) splits the screen between them. <b>Opacity</b> lets you fade each map, and drag them into a new order.</p>' },
    { at: ['.here-tag'], title: 'What’s here', words: '<p>Click anywhere on the map, at any time, and this tells you what’s there on each map you have on. Click the box to read more.</p>' },
    { at: ['#adv-btn', '#side-advanced'], title: 'More tools', words: '<p><b>Advanced</b> adds some handy extras: inspect, measure, load a GPX file, find your location, make an EcoProfile report and clear the maps. <b>Basic</b> tucks them away again.</p>' },
    { at: ['#view-wrap', '#view-menu'], shows: '#view-btn', try: ['#view-menu'], title: 'Map view', words: '<p><b>Map view</b> changes how the map looks. Choose a dark, light or satellite base map, add contour lines, and pick which names to show, such as towns, rivers and lakes. Press <kbd>T</kbd> to hide the names, and again to bring them back.</p>' },
    { at: ['.tilt-wrap', '#goto-wrap', '#save-wrap', '.map-side .tool-pad', '.map-side .tool-zoom'], try: ['#three-d', '.map-side .tool-pad', '.map-side .tool-zoom'], title: 'Map tools', words: '<p>Switch between 3D and a view from above, find where you are or go to a set of coordinates, save a picture, and move or zoom the map. You can also simply drag and scroll the map.</p>' },
    { at: ['.animal-btn'], title: 'Animal use profile', words: '<p>Each part of EcoScapes invites you to see the land as one of its best-known animals does. Here on the Map, it’s the bear.</p>' },
    { at: ['.foot-left'], title: 'Help and credits', words: '<p>Here you can find this tour again, the keyboard shortcuts, and who made each map.</p>' },
    { at: ['#tour-btn'], title: 'You’re ready to go!', words: '<p>That’s the Map! Press the <b>?</b> button at any time to see this tour again. And if you forget what a button does, press <kbd>H</kbd> to label everything on screen.</p>', say: 'That’s the Map! Press the question mark button at any time to see this tour again. And if you forget what a button does, press H to label everything on screen.' },
  ],
};

/** The quick reference (quick-ref.ts, the H key): each part's selectors and,
 *  in a few words, what it does. Only the parts showing are labelled. Nothing
 *  reads these aloud. @type {Record<'story' | 'map', [string[], string][]>} */
export const REF = {
  story: [
    [['.beat.now .card', '.beat.now .act-words'], 'The story card. Scroll or ← → to move on'],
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
    [['.sb-help'], 'The guided tour'],
    [['#minimap'], 'Where you are looking. Click the map and it shows what’s there'],
    [['#probe', '.probe-back'], 'Click the map to see what’s there. Back to map returns the small map'],
    [['#dock-find'], 'Search for any dataset'],
    [['#dock-all'], 'Browse all the datasets'],
    [['#dock-open'], 'Open this view in the Map'],
    [['.map-tools [data-walk]'], 'Previous and next card'],
    [['.map-tools #tool-3d'], '3D view'],
    [['.map-tools #view-btn'], 'Base maps, labels and satellite'],
    [['.map-tools #goto-btn'], 'Find a place'],
    [['.map-tools #tool-save'], 'Save a picture or a link'],
    [['.map-tools .tool-pad', '.map-tools .tool-zoom'], 'Move and zoom the map'],
  ],
  map: [
    [['#ways'], 'Search the maps, or see how they connect'],
    [['#summary-btn'], 'A summary of what’s in view'],
    [['#adv-btn'], 'Inspect, measure, GPX and reports'],
    [['#three-d'], '3D view'],
    [['#view-btn'], 'Base maps, labels and satellite'],
    [['#goto-btn'], 'Find a place'],
    [['#save-btn'], 'Save a picture or a link'],
    [['.map-side .tool-pad', '.map-side .tool-zoom'], 'Move and zoom the map'],
    [['.legend'], 'The maps you have on, and their colours'],
    [['#cmp-bar'], 'Compare the maps on'],
    [['.here-tag'], 'What’s here. Click to read more'],
    [['.animal-btn'], 'See the land as a bear does'],
    [['#tour-btn'], 'The guided tour'],
    [['#keys-btn'], 'Keyboard shortcuts'],
    [['#credits-btn'], 'Who made each map'],
    [['.ex-input'], 'Search for a map to start with'],
    [['.ex-theme'], 'Or pick a theme'],
  ],
};
