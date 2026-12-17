// In short: The markup of the map's basic buttons (map-tools.ts), for a page's server side as well as its script.
const svg = (d: string, w = 2) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

/** The basic buttons' icons. */
export const ICONS = {
  sun: svg('<circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />', 1.8),
  // Lucide "map" (ISC licence: README.md, Licence)
  map: svg('<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z" /><path d="M15 5.764v15" /><path d="M9 3.236v15" />'),
  // Lucide "layers-2" (ISC licence: README.md, Licence)
  layers: svg('<path d="M13 13.74a2 2 0 0 1-2 0L2.5 8.87a1 1 0 0 1 0-1.74L11 2.26a2 2 0 0 1 2 0l8.5 4.87a1 1 0 0 1 0 1.74z" /><path d="m20 14.285 1.5.845a1 1 0 0 1 0 1.74L13 21.74a2 2 0 0 1-2 0l-8.5-4.87a1 1 0 0 1 0-1.74l1.5-.845" />', 1.8),
  save: svg('<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />', 1.8),
  plus: svg('<path d="M12 5v14M5 12h14" />'),
  minus: svg('<path d="M5 12h14" />'),
  up: svg('<path d="M7 14l5-5 5 5" />'),
  down: svg('<path d="M7 10l5 5 5-5" />'),
  left: svg('<path d="M14 7l-5 5 5 5" />'),
  right: svg('<path d="M10 7l5 5-5 5" />'),
  advanced: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" />', 1.8),
};

/** The pad and the zoom, as markup: the pad a disc in four wedges, each a
 *  button that moves the map that way (held, it keeps going); the zoom one
 *  pill of two halves. */
export const MOVE_HTML =
  `<div class="tool-pad" role="group" aria-label="Move the map">` +
  (['up', 'right', 'down', 'left'] as const)
    .map((d) => `<button type="button" class="pad-${d}" data-pad="${d}" aria-label="Move the map ${d}" title="Move the map ${d} (or the arrow keys)">${ICONS[d]}</button>`)
    .join('') +
  `</div>` +
  `<div class="tool-zoom" role="group" aria-label="Zoom">` +
  `<button type="button" data-zoom="1" aria-label="Zoom in" title="Zoom in (+)">${ICONS.plus}</button>` +
  `<button type="button" data-zoom="-1" aria-label="Zoom out" title="Zoom out (−)">${ICONS.minus}</button>` +
  `</div>`;


/** The button that turns the ground through dark, light and satellite: it
 *  shows the one it is on (data-ground), whichever page wires it. */
export const GROUND_BUTTON =
  `<button type="button" class="step" id="ground-btn" data-ground="dark" aria-label="Dark map" title="Base map: press to turn through dark, light and satellite">` +
  svg('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />', 1.8).replace('<svg ', '<svg class="g-dark" ') +
  svg("<circle cx=\"12\" cy=\"12\" r=\"4\" /><path d=\"M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4\" />", 1.8).replace('<svg ', '<svg class="g-light" ') +
  svg('<path d="M13 7 9 3 5 7l4 4" /><path d="m17 11 4 4-4 4-4-4" /><path d="m8 12 4 4 6-6-4-4Z" /><path d="m16 8 3-3" /><path d="M9 21a6 6 0 0 0-6-6" />', 1.8).replace('<svg ', '<svg class="g-satellite" ') +
  `</button>`;

/** The goo filter the blob behind an opened-out tool is melted with. */
export const GOO_FILTER =
  `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><filter id="goo" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b" /><feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" /></filter></svg>`;
