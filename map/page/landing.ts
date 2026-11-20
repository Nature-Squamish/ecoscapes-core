// In short: The landing's search, the side's search button, the Bear's pill and Clear.
/** The Map's page, part 13 of 19: the landing.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { wmCollapse, wmOn, wmShow, wmToggle } from './web';
import { esc } from '../../shared/lib/save';
import { explore } from '../lib/explore';
import { TOWNS, LANDMARKS } from '../../shared/lib/towns';
import { config, el, type LngLat } from './setup';
import { map } from './address';
import { layersAsked, state } from './layers';
import { setLayer } from './lens';
import { closeSheet, openSheet, sheet, sheetFor, years } from './legend';
import { setFollowing } from './follow';
import { closeWeb, lensBtn, openWeb, roleColour, whereOf } from './start';
import { ruler } from './tools';

export const search = explore({
  root: document.getElementById('explore')!,
  logo: config.logo,
  layers: config.layers,
  names: config.network.names,
  searchWords: config.searchWords,
  colourOf: (id) => roleColour.get(id) ?? 'var(--ink-dim)',
  whereOf,
  open: !layersAsked.size && ![...state.values()].some((s) => s.on),
  // Put on, the search staying up to add more (its roster).
  onPick: (id) => {
    if (wmOn) wmShow(id);
    else {
      setLayer(id, true);
      return true;
    }
    return false;
  },
  current: () => config.layers.filter((l) => state.get(l.id)!.on).map((l) => l.id),
  // Where: a town found by name, the map flown there at a town's scale.
  places: [
    ...TOWNS.map(([name, lng, lat]) => ({ name, kind: 'town' as const, lng, lat })),
    ...LANDMARKS.map(([name, kind, lng, lat]) => ({ name, kind, lng, lat })),
  ],
  onPlace: (p) => {
    setFollowing(false);
    map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 12.5), duration: 1800, essential: true });
  },
  onRemove: (id) => setLayer(id, false),
  onWeb: () => openWeb(),
});
document.getElementById('search-btn')!.addEventListener('click', () => {
  if (!sheet.hidden) closeSheet();
  wmCollapse();
  search.open(false);
});
// "/" to search, as on most sites with a search box.
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || search.isOpen() || t.closest('input, textarea, [contenteditable]')) return;
  e.preventDefault();
  search.open(false);
});

/** Slide the map so a point the open sheet is about sits in the middle of
 *  the map the sheet leaves showing -- above it on a phone, so you can read
 *  and still see the place; right of the panel on a wide screen, and there
 *  only if the panel would cover it. An offset pan rather than the map's
 *  padding, so nothing springs back when the sheet closes. A zoom, when
 *  given, is gone to in the same move. */
export const reveal = (at: LngLat, zoom?: number) => {
  // Next frame: the sheet has just been filled and has its height. Its
  // layout box, not its on-screen one, which is mid slide-in.
  requestAnimationFrame(() => {
    const z = zoom ?? map.getZoom();
    if (!matchMedia('(min-width: 48rem) and (min-height: 30.01rem)').matches) {
      const covered = el.clientHeight - sheet.offsetTop;
      map.easeTo({ center: at, zoom: z, offset: [0, -covered / 2], duration: 450 });
      return;
    }
    const clear = sheet.offsetLeft + sheet.offsetWidth + 16;
    if (zoom === undefined && map.project(at).x > clear + 40) return;
    map.easeTo({ center: at, zoom: z, offset: [clear / 2, 0], duration: 450 });
  });
};

// The Bear's pill: its way of looking, in the same sheet as everything else.
const bearBtn = document.querySelector<HTMLElement>('[data-animal="bear"]');
bearBtn?.setAttribute('aria-controls', 'sheet');
bearBtn?.addEventListener('click', () => {
  if (sheetFor === 'bear') return closeSheet();
  const b = config.bear;
  openSheet(
    'bear',
    (b.image ? `<img class="hero-img" src="${esc(b.image)}" alt="">` : '') +
      `<div class="hero-dim" aria-hidden="true"></div>` +
      `<div class="hero-copy"><p class="eyebrow">Explore</p><h2 id="sheet-title">${esc(b.title)}</h2><p>${esc(b.body)}</p></div>`,
  );
});

// Clear: every map off and whatever is open over the map put away -- the
// web, the lens, a map's years -- leaving the base map. Not the landing.
document.getElementById('clear-btn')!.addEventListener('click', () => {
  if (wmOn) wmToggle(false, true);
  if (lensBtn.getAttribute('aria-pressed') === 'true') lensBtn.click();
  years.close();
  closeWeb();
  search.close();
  if (!sheet.hidden) closeSheet();
  for (const l of config.layers) if (state.get(l.id)!.on) setLayer(l.id, false);
  ruler.clear();
});
