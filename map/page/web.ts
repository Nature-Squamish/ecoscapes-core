// In short: The web of connections drawn over the map.
/** The Map's page, part 12 of 19: the web over the map.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './compare';
import { esc } from '../../shared/lib/save';
import { web } from '../lib/web';
import { config } from './setup';
import { map } from './address';
import { state } from './layers';
import { setLayer } from './lens';
import { closeSheet, main, sheet, years } from './legend';
import { closeWeb, emblemMark, lensBtn, openWeb, roleColour } from './start';
import { search } from './landing';

// ---- The web over the map -------------------------------------------------
// Plain version: The web view (every map in a circle, with lines between
// linked ones) laid over the map.
// The web's circle over the map: every map round it,
// and the one picked on the map under it, one at a time, its connections
// kept lit. Whatever was on is put away while it is out and back after.
// Put away by a hand on the map, it shrinks into the top corner. "Step
// through" leaves the map picked on, as the map.
const wmRoot = document.getElementById('webmap')!;
const wmBtn = document.getElementById('web-btn')!;
export let wmOn = false;
let wmMini = false;
let wmPick: string | undefined;
let wmSaved: string[] = [];
wmRoot.innerHTML = `<div class="wm-ring"><div class="wm-disc"><div class="wm-face"></div></div><div class="wm-bar"></div></div>`;
const wmRing = wmRoot.querySelector<HTMLElement>('.wm-ring')!;
const wmDisc = wmRoot.querySelector<HTMLElement>('.wm-disc')!;
const wmBar = wmRoot.querySelector<HTMLElement>('.wm-bar')!;
// Made when first wanted, not at load: nothing opens it for now.
let wmWebMade: ReturnType<typeof web> | undefined;
const wmWeb = () => {
  if (!wmWebMade) {
    wmWebMade = web({ layers: config.layers, net: config.network, emblem: emblemMark, onPick: (id) => wmShow(id) });
    wmDisc.append(wmWebMade);
  }
  return wmWebMade;
};

const wmRenderBar = () => {
  const l = wmPick ? config.layers.find((x) => x.id === wmPick) : undefined;
  wmBar.innerHTML =
    `<span class="wm-showing">` +
    (l ? `<i style="background:${roleColour.get(l.id) ?? 'var(--ink-dim)'}"></i>` : '') +
    `<span><span class="wm-which">On the map</span>${l ? esc(l.name) : 'Pick a map on the web'}</span></span>` +
    (l ? `<button type="button" class="chip wm-step">Step through</button>` : '') +
    `<button type="button" class="wm-hide" aria-label="Put the web away">` +
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>`;
};
export function wmShow(id: string) {
  if (!wmOn) return;
  if (wmPick && wmPick !== id) setLayer(wmPick, false);
  wmPick = id;
  if (!state.get(id)!.on) setLayer(id, true);
  wmWeb().pick(id);
  wmRenderBar();
}
/** Where the circle shrinks to: its top right corner to the map's, from
 *  where it sits unshrunk (its box in the ring, which no move touches). */
const wmCorner = () => {
  const ring = wmRing.getBoundingClientRect();
  const host = wmRoot.getBoundingClientRect();
  const right = parseFloat(getComputedStyle(wmRoot).getPropertyValue('--mini-right')) || 12;
  wmDisc.style.setProperty('--mx', `${host.right - right - (ring.left + wmDisc.offsetLeft + wmDisc.offsetWidth)}px`);
  wmDisc.style.setProperty('--my', `${host.top + 40 - (ring.top + wmDisc.offsetTop)}px`);
  wmDisc.style.setProperty('--s', '0.25');
};
const wmSetMini = (mini: boolean) => {
  wmMini = mini;
  if (mini) wmCorner();
  wmRing.classList.toggle('mini', mini);
  if (mini) {
    wmDisc.setAttribute('role', 'button');
    wmDisc.tabIndex = 0;
    wmDisc.setAttribute('aria-label', 'Open the web');
  } else {
    wmDisc.removeAttribute('role');
    wmDisc.removeAttribute('tabindex');
    wmDisc.removeAttribute('aria-label');
  }
};
export const wmCollapse = () => wmOn && !wmMini && wmSetMini(true);
/** On or off. Off with `keep`, the map picked stays on as the map. */
export const wmToggle = (on: boolean, keep = false) => {
  if (on === wmOn) return;
  wmOn = on;
  wmRoot.hidden = !on;
  wmBtn.setAttribute('aria-pressed', String(on));
  main.classList.toggle('wm-on', on);
  if (on) {
    if (lensBtn.getAttribute('aria-pressed') === 'true') lensBtn.click();
    if (!sheet.hidden) closeSheet();
    years.close();
    search.close();
    closeWeb();
    wmSaved = config.layers.filter((l) => state.get(l.id)!.on).map((l) => l.id);
    for (const id of wmSaved) setLayer(id, false);
    wmPick = undefined;
    wmWeb().pick(null);
    wmSetMini(false);
    wmRenderBar();
    // Once on screen, where its names have a length to fit to.
    wmWeb().fit();
  } else {
    if (!keep) {
      if (wmPick) setLayer(wmPick, false);
      for (const id of wmSaved) setLayer(id, true);
    }
    wmPick = undefined;
  }
};
// The Web button: the web large in the middle, as the landing has it,
// over the map, which it closes back to. (The web as a circle over the
// map, above, is put by for now: nothing opens it.)
wmBtn.addEventListener('click', () => {
  if (!sheet.hidden) closeSheet();
  if (wmOn) wmToggle(false);
  openWeb('map');
});
// The ways in: pointed at (or reached by a key), one opens out with its
// name; the pointer gone from them, search again.
const waysEl = document.querySelector<HTMLElement>('.map-side')!;
const widen = (b: Element | null) => {
  // 3D on, its tilt slides out beside it: left as a circle then.
  if (b?.id === 'three-d' && b.getAttribute('aria-pressed') === 'true') b = document.getElementById('search-btn');
  waysEl.querySelectorAll('.way').forEach((w) => w.classList.toggle('wide', w === b));
};
// Over something in the column that isn't a way (the fold chevron, the
// tilt), search stays open.
waysEl.addEventListener(
  'pointerover',
  (e) => (e as PointerEvent).pointerType === 'mouse' && widen((e.target as Element).closest('.way') ?? document.getElementById('search-btn')),
);
waysEl.addEventListener('pointerleave', () => widen(document.getElementById('search-btn')));
waysEl.addEventListener('focusin', (e) => (e.target as Element).matches(':focus-visible') && widen(e.target as Element));
waysEl.addEventListener('focusout', () => widen(document.getElementById('search-btn')));
wmBar.addEventListener('click', (e) => {
  const t = e.target as Element;
  if (t.closest('.wm-hide')) wmCollapse();
  else if (t.closest('.wm-step') && wmPick) wmToggle(false, true);
});
wmDisc.addEventListener('click', (e) => {
  if (!wmMini) return;
  e.stopPropagation();
  wmSetMini(false);
});
// With a mouse, resting on the shrunk circle opens it -- after a moment,
// so passing over the corner on the way elsewhere doesn't.
let wmHover: ReturnType<typeof setTimeout> | undefined;
wmDisc.addEventListener('pointerenter', (e) => {
  if (!wmMini || e.pointerType !== 'mouse') return;
  wmHover = setTimeout(() => wmMini && wmSetMini(false), 180);
});
wmDisc.addEventListener('pointerleave', () => clearTimeout(wmHover));
wmDisc.addEventListener('keydown', (e) => {
  if (wmMini && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    wmSetMini(false);
  }
});
addEventListener('keydown', (e) => e.key === 'Escape' && wmCollapse());
addEventListener('resize', () => wmMini && wmCorner());
map.on('dragstart', wmCollapse);
map.on('zoomstart', (e) => e.originalEvent && wmCollapse());
map.on('rotatestart', (e) => e.originalEvent && wmCollapse());
map.on('pitchstart', (e) => e.originalEvent && wmCollapse());
map.on('click', wmCollapse);
// The lens pressed while the web is out: out of the web, the map picked
// kept on for the lens to look through from (capture phase).
lensBtn.addEventListener('click', () => wmOn && wmToggle(false, true), true);
