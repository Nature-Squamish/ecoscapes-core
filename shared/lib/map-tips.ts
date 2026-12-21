// In short: Tips and features of the EcoScapes map, each with the icon of the button it is about, for the ticker shown while a report is made.
/** Each tip: a few friendly words (`<b>` marks a button's name), and the inner
 *  shapes of its Lucide icon (24 x 24, stroked; ISC licence) where it is about
 *  a function behind a button. Kept to what the help tour (help-stops.mjs)
 *  already says the map does. */
export type Tip = { text: string; icon?: string };

const I = {
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  web: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
  sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  split: '<path d="M8 19H5c-1 0-2-1-2-2V7c0-1 1-2 2-2h3"/><path d="M16 5h3c1 0 2 1 2 2v10c0 1-1 2-2 2h-3"/><line x1="12" x2="12" y1="4" y2="20"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  ruler: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>',
  map: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  locate: '<circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/>',
  bin: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  keyboard: '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  shape: '<path d="M10.83 2.38a2 2 0 0 1 2.34 0l8 5.74a2 2 0 0 1 .73 2.25l-3.04 9.26a2 2 0 0 1-1.9 1.37H7.04a2 2 0 0 1-1.9-1.37L2.1 10.37a2 2 0 0 1 .73-2.25z"/>',
  save: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
};

export const TIPS: Tip[] = [
  { icon: I.search, text: '<b>Search</b> finds a map by name or topic. Try “grizzly bear”.' },
  { icon: I.web, text: 'Open <b>The Web</b> to see how the maps connect to one another.' },
  { icon: I.sliders, text: 'In the legend, click a colour to show only those areas, or use the slider to fade the map.' },
  { icon: I.info, text: 'The <b>ⓘ</b> beside a map tells you its background, how it was made, and its licence.' },
  { icon: I.split, text: 'With two or more maps on, you can look at them together: <b>Filter</b>, <b>Swipe</b> or fade one over another.' },
  { icon: I.pin, text: 'Click anywhere on the map to see what is there, on every map you have on.' },
  { icon: I.ruler, text: '<b>Measure</b> finds distances along a line you draw on the map.' },
  { icon: I.map, text: '<b>Map view</b> turns the base map through dark, light and satellite, and <b>3D</b> tilts it over the shape of the land.' },
  { icon: I.locate, text: '<b>Locate</b> shows where you are, then follows you, then stops.' },
  { icon: I.bin, text: 'The red bin clears every map, back to the base map. <b>Delete area</b> takes away just your area.' },
  { icon: I.shape, text: 'Draw a place, upload a shape or pick a boundary, and get a report on what EcoScapes knows about it.' },
  { icon: I.save, text: '<b>Save report</b> makes the whole report as a PDF to keep or share.' },
  { icon: I.keyboard, text: 'Forgotten what a button does? Press <b>H</b> to label everything on screen.' },
  { icon: I.help, text: 'The <b>?</b> button plays the quick tour again, any time.' },
  { text: 'Press <b>T</b> to hide the place names on the map, and again to bring them back.' },
  { text: 'Stories are short, with a voice to guide you. Each one uses maps to share what we know about the land.' },
];
