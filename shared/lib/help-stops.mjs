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
    { title: 'Welcome to EcoScapes', words: '<p>Welcome to the EcoScapes story viewer. This interface is central to EcoScapes and is where we use maps to share knowledge of the land. We do this in the form of short stories, similar to a self-guided, interactive, slide show. This quick tour walks through how EcoScapes works and can be opened at any time.</p>' },
    { at: ['.beat.now .card', '.beat.now .act-words'], title: 'The story cards', words: '<p>Move between story cards by scrolling or tapping the arrow keys (<kbd>←</kbd> <kbd>→</kbd>). The <b>Hide</b> button tucks the card away so you can see the whole map.</p>', say: 'Move between story cards by scrolling, or with the left and right arrow keys. The Hide button tucks the card away, so you can see the whole map.' },
    { at: ['.beat.now .card-tabs'], try: ['.beat.now .card-tabs [data-tab]'], title: 'Story card tabs', words: '<p><b>Legend</b> shows the current map\'s legend, answering what do the colours mean. Some cards also have a <b>Chart</b> tab which shows how each colour on the map is distributed. <b>Methods</b> tells you how each map was made, with its references, and the last tab, <b>Metadata</b>, tells you where its data comes from and who may use it and how.</p>' },
    { at: ['.lab-sboard', '#progress'], title: 'The storyline', words: '<p>This shows the entire story, start to finish. The white mark is your current spot. Click any marker on the storyline to jump to that card. Hover reveals the card\'s title.</p>' },
    { at: ['#minimap'], title: 'Minimap', words: '<p>The small map in the corner shows where you\'re currently looking. Use buttons at the bottom to head back to the story location, face north, or follow the camera (show where the camera is not where you\'re looking.)</p>' },
    { at: ['#probe'], title: 'What\'s here', words: '<p>Click anywhere on the map at anytime and this box tells you what\'s there. It depends on the map being shown and can be used at any time.</p>' },
    { at: ['.map-tools [data-walk]'], title: 'Story navigation', words: '<p>Handy buttons to move forward & back in the story. These work in addition to the scroll & arrow keys.</p>' },
    { at: ['.map-tools #view-wrap', '.map-tools #view-menu'], shows: '.map-tools #view-btn', try: ['.map-tools #view-menu'], title: 'Map view', words: '<p><b>Map view</b> changes how the map looks. Choose a dark, light or satellite base map, and show contour lines, and tick the names you want written on it, such as towns, rivers and lakes.</p>' },
    { at: ['.map-tools #tool-3d', '.map-tools #goto-wrap', '.map-tools .tool-save-wrap', '.map-tools .tool-pad', '.map-tools .tool-zoom'], try: ['.map-tools #tool-3d', '.map-tools .tool-pad', '.map-tools .tool-zoom'], title: 'Map tools', words: '<p>Switch between a 3D and top-down view, find where you are or go to coordinates, save a picture, or move and zoom the map. You can also drag and scroll the map itself.</p>' },
    { title: 'Closer looks and story arcs', words: '<p>Some cards have places to look at more closely. Others let you <b>Explore Its Story Arc</b>, a short detour about what threatens an idea, and what protects it. These are optional but recommended.</p>' },
    { at: ['.sb-help'], title: 'You\'re ready to go!', words: '<p>That\'s EcoScapes! Press <b>Quick Start Guide</b> any time to see this again. Or refresh your memory with the button shown on each of the story Parts.</p><p><button type="button" class="help-quiet" data-overview>Story overview</button></p>', say: 'That is EcoScapes. Press Quick Start Guide any time to see this again.' },
  ],
  map: [
    { title: 'Welcome to the EcoScapes Map Portal', words: '<p>The Map Portal brings every EcoScapes dataset together in one place for you to explore freely. Here\'s a quick look around the page.</p>', say: 'Welcome to EcoScapes. An ecoscape is a place where people and nature shape each other: the mountains, rivers, wildlife and towns, all together. EcoScapes maps them, so anyone can see what is changing and what we can do about it. This map brings every one of those maps together, for you to explore. Here is a quick look around.' },
    { at: ['#ways'], title: 'Finding a map', words: '<p>Use <b>Search</b> to find a map by name or topic, or open the <b>Web</b> to see how all the maps connect to one another. Clicking a map here opens it up.</p>' },
    { at: ['.legend'], try: ['.legend'], title: 'The legend', words: '<p>This shows the maps you have switched on, answering what do the colours mean? Click a colour to show just that variable, or change how see-through a map is with the slider. The <b>ⓘ</b> beside a map opens its Context, Methods (with its references) and Metadata (with its license).</p>' },
    { at: ['.here-tag'], title: 'What\'s here', words: '<p>Click anywhere on the map at any time and this tells you what\'s there, from each map you have on. Click the tooltip to read more.</p>' },
    { at: ['#adv-btn', '#side-advanced'], title: 'More tools', words: '<p><b>Advanced</b> adds handy extras: inspect, measure, load a GPX file, your location, EcoProfile Reports, and clear layers. <b>Basic</b> tucks them away again.</p>' },
    { at: ['#view-wrap', '#view-menu'], shows: '#view-btn', try: ['#view-menu'], title: 'Map view', words: '<p><b>Map view</b> changes how the map looks. Choose a dark, light or satellite base map, and show contour lines, and tick the names you want written on it, such as towns, rivers and lakes. Press <kbd>T</kbd> to hide the names, and again to bring them back.</p>' },
    { at: ['.tilt-wrap', '#goto-wrap', '#save-wrap', '.map-side .tool-pad', '.map-side .tool-zoom'], try: ['#three-d', '.map-side .tool-pad', '.map-side .tool-zoom'], title: 'Map tools', words: '<p>Switch between a 3D and top-down view, find where you are or go to coordinates, save a picture, or move and zoom the map. You can also drag and scroll the map itself.</p>' },
    { at: ['.animal-btn'], title: 'Animal use profile', words: '<p>Each part of EcoScapes invites users to interact with the landscapes like one of our iconic species. The Map Portal embodies the bear.</p>' },
    { at: ['.foot-left'], title: 'Help and credits', words: '<p>Find this tour again, the keyboard shortcuts, and who made each map.</p>' },
    { at: ['#tour-btn'], title: 'You\'re ready to go!', words: '<p>That\'s the Map! Press the <b>?</b> button any time to see this tour again.</p>' },
  ],
};
