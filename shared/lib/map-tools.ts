// In short: The map's basic buttons, the same on every map page: zoom, move, 3D, light map, save.
/** The basic map buttons, one set for /map, Home and every tour, in the
 *  bottom right, top to bottom: 3D, the light map, Save, a pad to move the
 *  map, and zoom in and out. Each page puts them in its own column and
 *  says what 3D, the light map and Save do there; zooming and moving are
 *  the same everywhere (wireMove). /map adds its Advanced tools above them
 *  (map/MapPage.astro); a tour, its previous and next card.
 *
 *  The pad and the zoom are for a mouse: a touch screen has its fingers,
 *  so they don't show there (map-tools.css). */
import type * as maplibregl from 'maplibre-gl';
import './map-tools.css';

export { ICONS, MOVE_HTML } from './map-tools-markup';

/** How far the pad moves the map, as a share of the shorter side of the
 *  screen: one press, and held, each second. */
const STEP = 0.25;
const PER_SECOND = 0.6;
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;

/** The pad and the zoom inside `root` made to work on `map`: a click on a
 *  wedge moves it a step that way; held, it glides on until let go. */
export function wireMove(map: maplibregl.Map, root: HTMLElement) {
  root.addEventListener('click', (e) => {
    const z = (e.target as Element).closest<HTMLElement>('[data-zoom]');
    if (z) map.zoomTo(Math.round(map.getZoom() + Number(z.dataset.zoom)), { duration: 300 });
  });
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-pad]')) {
    const [dx, dy] = DIRS[b.dataset.pad as keyof typeof DIRS];
    const side = () => Math.min(map.getContainer().clientWidth, map.getContainer().clientHeight);
    let frame = 0, last = 0, held = false, timer = 0;
    const glide = (t: number) => {
      const s = (side() * PER_SECOND * Math.min(0.05, (t - last) / 1000));
      last = t;
      map.panBy([dx * s, dy * s], { duration: 0 });
      frame = requestAnimationFrame(glide);
    };
    const stop = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
    };
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      held = false;
      // Held past a moment: it glides; let go sooner, it was a click.
      timer = window.setTimeout(() => {
        held = true;
        last = performance.now();
        frame = requestAnimationFrame(glide);
      }, 250);
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(end, stop);
    b.addEventListener('click', () => {
      if (held) return void (held = false);
      const s = side() * STEP;
      map.panBy([dx * s, dy * s], { duration: 350 });
    });
  }
}
