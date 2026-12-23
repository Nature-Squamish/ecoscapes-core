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

/** Tools that are really several (Map view: 3D, the ground's turn, the base
 *  map card), each one button. Any number: put a button in `.pair-out` and it
 *  takes its place, the column and its blob laid out from the count showing. Pointed at with a mouse, or pressed on a touch
 *  screen, it splits like a cell into its buttons in a column to its left, joined
 *  by a blob (map-tools.css); pointed away from, or the map, or Escape, and they
 *  fold back in. A button that has a card folds them in and opens the card by
 *  the main button. Markup: `.pair` (> `.pair-out` > the buttons, then the cards
 *  `#…-menu`, then `.pair-main`). */
export function wirePairs(root: ParentNode = document) {
  const pairs = [...root.querySelectorAll<HTMLElement>('.pair')];
  const pairMain = (p: HTMLElement) => p.querySelector<HTMLElement>(':scope > .pair-main')!;
  const folding = new WeakMap<HTMLElement, number>();
  /** Counts and numbers the buttons that show, for the CSS to place them by. */
  const lay = (p: HTMLElement) => {
    const shown = [...p.querySelector(':scope > .pair-out')!.children].filter((c): c is HTMLElement => !(c as HTMLElement).hidden && getComputedStyle(c).display !== 'none');
    p.style.setProperty('--n', String(shown.length));
    shown.forEach((c, i) => c.style.setProperty('--i', String(i)));
  };
  pairs.forEach((p) => {
    lay(p);
    // A button added, taken or hidden later moves the rest.
    new MutationObserver(() => lay(p)).observe(p.querySelector(':scope > .pair-out')!, { childList: true, subtree: true, attributeFilter: ['hidden'] });
  });
  // A screen's rules can hide one (the tilt, on a touch screen).
  addEventListener('resize', () => pairs.forEach(lay));
  /** Opens a pair out, or folds it back in: the two buttons slide back into the
   *  middle one, and the blob goes with them, before they're put away. */
  const openPair = (p: HTMLElement, open: boolean) => {
    pairMain(p).setAttribute('aria-expanded', String(open));
    if (open) {
      lay(p);
      clearTimeout(folding.get(p));
      closePairs(p);
      p.classList.remove('closing');
      p.classList.add('open');
    } else if (p.classList.contains('open') && !p.classList.contains('closing')) {
      p.classList.add('closing');
      folding.set(
        p,
        window.setTimeout(() => p.classList.remove('open', 'closing'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150),
      );
    }
  };
  const closePairs = (except?: HTMLElement) => pairs.forEach((p) => p !== except && openPair(p, false));
  /** The card one of a pair's two buttons has open (Base map's, the area report's). */
  const panelOf = (p: HTMLElement) => p.querySelector<HTMLElement>(':scope > [id$="-menu"]:not([hidden])');
  pairs.forEach((p) => {
    // A mouse: pointing at the button opens them out, and moving away folds
    // them back in (a moment later, to cross the gap between them, and not
    // while one of their panels is open).
    let away = 0;
    p.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || panelOf(p)) return;
      clearTimeout(away);
      openPair(p, true);
    });
    p.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(away);
      away = window.setTimeout(() => {
        if (!p.querySelector('.pair-out [aria-expanded="true"]')) openPair(p, false);
      }, 140);
    });
    // A button that opens a card: the two fold back in, and the card hugs the main button.
    p.querySelector('.pair-out')!.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button[aria-controls]')) {
        clearTimeout(away);
        openPair(p, false);
      }
    });
    // A touch screen or the keyboard: the button opens and closes them. A mouse
    // already has them open, so its click keeps them there.
    pairMain(p).addEventListener('click', (e) => {
      // Its card is out: the button puts that away, the two staying folded.
      const card = panelOf(p);
      if (card) return void p.querySelector<HTMLElement>(`[aria-controls="${card.id}"]`)?.click();
      const mouse = (e as PointerEvent).pointerType === 'mouse';
      openPair(p, mouse ? true : !p.classList.contains('open') || p.classList.contains('closing'));
    });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!(e.target as Element).closest('.pair')) closePairs();
  });
  addEventListener('keydown', (e) => e.key === 'Escape' && closePairs());
}
