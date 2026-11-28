// In short: The help tours' stops, for stories and /map: what each part of the screen is, and where.
/** The help tours (shared/lib/help-tour.ts): for each page kind, its stops,
 *  each a title, a few words, and the parts of the screen it lights up (`at`,
 *  CSS selectors, every match's box joined; none: the words alone). A stop
 *  whose parts aren't showing is passed over: the tour sets the page up to
 *  show them first (portal.md's tour:). */

/** @typedef {{ title: string, words: string, at?: string[] }} HelpStop */

/** @type {Record<'story' | 'map', HelpStop[]>} */
export const HELP = {
  story: [
    { title: 'Welcome', words: '<p>Stories are told in cards that move over a living map. Here\'s a quick look around.</p>' },
    { at: ['.beat.now .card', '.beat.now .act-words'], title: 'The cards', words: '<p>Scroll, or use the arrow keys, to move from card to card. <b>Hide</b> tucks them away so you can see the whole map.</p>' },
    { at: ['.beat.now .card-tabs'], title: 'Tabs', words: '<p><b>Legend</b> shows what the map\'s colours mean. Some cards also have a <b>Chart</b>: click a bar to pick it out on the map.</p>' },
    { at: ['.lab-sboard', '#progress'], title: 'The whole story', words: '<p>Every card, start to finish. The white mark is where you are. Click anywhere along it to jump there.</p>' },
    { at: ['#minimap'], title: 'Where you are', words: '<p>The small map shows where you\'re looking. Use its buttons to head home, face north, or follow the camera.</p>' },
    { at: ['#probe'], title: 'What\'s here', words: '<p>Click anywhere on the map and this box tells you what\'s there.</p>' },
    { at: ['.map-tools [data-walk]'], title: 'Back and next', words: '<p>Step to the previous or next card.</p>' },
    { at: ['.map-tools #tool-3d', '.map-tools #light-btn', '.map-tools .tool-save-wrap', '.map-tools .tool-pad', '.map-tools .tool-zoom'], title: 'Map tools', words: '<p>Switch between 3D and flat, try the light map, save a picture, or move and zoom the map. You can also drag and scroll the map itself.</p>' },
    { title: 'Closer looks and arcs', words: '<p>Some cards have places to look at more closely. Others let you <b>Explore Its Arc</b>: what threatens an idea, and what protects it.</p>' },
    { at: ['.sb-help'], title: 'You\'re ready', words: '<p>That\'s it. Press <b>Help?</b> any time to see this again.</p>' },
  ],
  map: [
    { title: 'Welcome to the Map', words: '<p>Every map EcoScapes has, in one place. Here\'s a quick look around.</p>' },
    { at: ['#ways'], title: 'Find a map', words: '<p><b>Search</b> by name or topic, or open the <b>Web</b> to see how all the maps connect.</p>' },
    { at: ['.legend'], title: 'The legend', words: '<p>The maps you have on, with their keys. Click a colour to show just that, or change how see-through a map is.</p>' },
    { at: ['.here-tag'], title: 'What\'s here', words: '<p>What the maps say about a spot. Click it to read more.</p>' },
    { at: ['#adv-btn', '#side-advanced'], title: 'More tools', words: '<p><b>Advanced</b> adds satellite, inspect, measure, your location, area reports and clear. <b>Basic</b> puts them away.</p>' },
    { at: ['.tilt-wrap', '#light-btn', '#save-wrap', '.map-side .tool-pad', '.map-side .tool-zoom'], title: 'Map tools', words: '<p>Switch to 3D, try the light map, save a picture, or move and zoom the map. You can also drag and scroll the map itself.</p>' },
    { at: ['.animal-btn'], title: 'The Bear', words: '<p>See the valley the way a bear might: food, cover and safe ways through.</p>' },
    { at: ['.foot-left'], title: 'Help and credits', words: '<p>This tour, keyboard shortcuts, and who made each map.</p>' },
    { at: ['#tour-btn'], title: 'You\'re ready', words: '<p>That\'s it. The <b>?</b> button brings this tour back any time.</p>' },
  ],
};
