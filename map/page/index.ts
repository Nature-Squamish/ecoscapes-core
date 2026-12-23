// In short: The Map page's script, in order: this file starts it.
/** map/MapPage.astro's script is these modules, one for each part of the page.
 *
 *  THE ORDER MATTERS. They were one long script, run top to bottom, and each
 *  part sets things up that the parts after it use as they start. The order
 *  below is that order, and it's kept by one rule:
 *
 *    each module's FIRST import is the module before it in this list.
 *
 *  A browser runs a module's imports before the module, first import first.
 *  So starting from the last module, it walks back up that chain to the
 *  first, and runs them first to last. Modules import each other freely
 *  beyond that (the legend needs the layers, the layers redraw the legend):
 *  those imports are of things used later, once everything has started.
 *
 *  Put another import above a module's first, or leave a new module out of
 *  the chain, and the page stops as it loads with "Cannot access '...' before
 *  initialization". map/tools/check-page-order.mjs (npm run check) checks the
 *  chain against this list.
 *
 *  A new part: a module of its own, its first import the module it should
 *  run after, the next module's first import changed to it, and a line here.
 *
 *   1. setup.ts                   what the page is given, and the things every part reads
 *   2. colours.ts                 how each layer is coloured
 *   3. address.ts                 the address, and the map itself
 *   4. layers.ts                  the layers on the map
 *   5. light.ts                   the light, 3D, satellite, day or night
 *   6. lens.ts                    the lens
 *   7. time.ts                    a layer through its years
 *   8. legend.ts                  the legend, the sheet, credits and keys
 *   9. follow.ts                  following you
 *  10. start.ts                   the web, and what the ways in share
 *  11. compare.ts                 comparing layers: the swipe, the dial, the filter
 *  12. web.ts                     the web over the map
 *  13. landing.ts                 the landing's search, Clear
 *  14. here.ts                    pins, and where you are
 *  15. tools.ts                   the inspector, the ruler, picking points
 *  16. under-you.ts               what is under you, and which way you face
 *  17. save.ts                    saving the map, and the years as a video
 *  18. area.ts                    an area, and its report
 *  19. phone.ts                   a phone's folded controls
 *  20. boundaries.ts              boundaries added from the Map view panel
 *  21. boundary-stats.ts          the figures for a boundary
 */
import './boundary-stats';
// Every part has started: the controls, drawn faded out until now, come in together (the style in MapPage.astro).
document.querySelector('.map-page')?.classList.add('ready');
