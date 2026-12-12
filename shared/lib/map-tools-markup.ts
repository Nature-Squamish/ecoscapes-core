// In short: The markup of the map's basic buttons (map-tools.ts), for a page's server side as well as its script.
const svg = (d: string, w = 2) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

/** The basic buttons' icons. */
export const ICONS = {
  sun: svg('<circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />', 1.8),
  // Lucide "layers" (ISC licence: README.md, Licence)
  layers: svg('<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />', 1.8),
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

