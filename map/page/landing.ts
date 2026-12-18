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
import { config, el, embed, type LngLat } from './setup';
import { map } from './address';
import { layersAsked, state, swatch } from './layers';
import { layerHooks, setLayer } from './lens';
import { only, relook, setLook, shownKey } from './colours';
import { tagKey, wireTags, type TagLayer } from '../../shared/story/tags';
import { closeSheet, openSheet, showDocs, setOpacity, sheet, sheetFor, years } from './legend';
import { setFollowing } from './follow';
import { closeWeb, lensBtn, openWeb, roleColour, whereOf } from './start';
import { gpx, ruler } from './tools';

// ---- Preset views (MAP_THEMES.md) -----------------------------------------
// A card on the search page sets the map up: what is on put away, the view's
// layers on bottom first, each at its opacity and in its colours, and the map
// taken to its place. Its "Learn about this map" button then waits at the foot
// of the map, until one of its layers is taken off or Clear is pressed.
const learn = document.getElementById('learn-btn') as HTMLButtonElement;
// Came from a story's Open View in Map (?back=<the story's own address>): a Back to story button
// where Learn about this map sits, which doesn't show then. Only an address on this site counts.
const backTo = (() => {
  const b = new URLSearchParams(location.search).get('back');
  return b && b.startsWith('/') && !b.startsWith('//') && !b.includes('\\') ? b : null;
})();
const backBtn = document.getElementById('back-btn') as HTMLAnchorElement;
if (backTo) {
  backBtn.href = backTo;
  backBtn.hidden = false;
}
let theme: (typeof config.mapThemes)[number] | null = null;
let applying = false;
// "Learn about this map" opens in its own card at the top of the map, the legend left where it is.
const card = document.getElementById('learn-card')!;
const cardBody = document.getElementById('learn-body')!;
const page = card.closest('.map-page')!;
const dock = document.getElementById('learn-dock') as HTMLButtonElement;
/** Closed by the reader, the button at the foot zips into the help buttons at the left and stays there, so it is
 *  known to be still there. (A new view brings the button back to the foot: applyTheme.) */
const zipToDock = () => {
  if (learn.hidden || learn.classList.contains('docked')) return;
  const from = learn.getBoundingClientRect();
  dock.hidden = false;
  const to = dock.getBoundingClientRect();
  learn.classList.add('docked');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !from.width || !to.width) return;
  const ghost = learn.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('id');
  ghost.classList.remove('docked');
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, { position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, margin: '0', bottom: 'auto', transform: 'none', transformOrigin: 'top left', animation: 'none', zIndex: '30', pointerEvents: 'none', display: 'grid', placeItems: 'center' });
  document.body.append(ghost);
  dock.style.opacity = '0';
  // Its top left goes to the dock button's, shrinking to its size (the origin is the top left).
  const dx = to.left - from.left, dy = to.top - from.top;
  const sx = to.width / from.width, sy = to.height / from.height;
  // A little lift first, then it shrinks into the button as it goes.
  ghost
    .animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1, offset: 0 },
        { transform: `translate(${dx * 0.1}px, ${dy * 0.1 - 14}px) scale(0.92)`, opacity: 1, offset: 0.2 },
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.25, offset: 1 },
      ],
      { duration: 650, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' },
    )
    .finished.catch(() => {})
    .finally(() => {
      ghost.remove();
      dock.style.opacity = '';
      dock.classList.add('arrive');
      setTimeout(() => dock.classList.remove('arrive'), 600);
    });
};
/** `byReader`: closed by them (the button then goes to the dock), not because the view changed. */
const closeLearn = (byReader = false) => {
  if (card.hidden) return;
  card.hidden = true;
  page.classList.remove('learn-open');
  // What its words picked out put back as the view had it.
  unpick();
  syncLearnTab();
  if (byReader) zipToDock();
};
const learnHide = () => {
  closeLearn();
  unpick();
  theme = null;
  learn.hidden = true;
  learn.classList.remove('docked');
  dock.hidden = true;
};
layerHooks.push(() => {
  if (theme && !applying && !theme.layers.every((l) => state.get(l.id)!.on)) learnHide();
});
function applyTheme(id: string) {
  const t = config.mapThemes.find((x) => x.id === id);
  if (!t) return;
  applying = true;
  unpick();
  if (!sheet.hidden) closeSheet();
  closeLearn();
  learn.classList.remove('docked');
  dock.hidden = true;
  for (const l of config.layers) if (state.get(l.id)!.on) setLayer(l.id, false);
  for (const l of t.layers) {
    if (l.opacity !== undefined) setOpacity(l.id, l.opacity);
    // Showing alone only what the view names (else all of it).
    if (t.only?.[l.id]) only.set(l.id, new Set(t.only[l.id]));
    else only.delete(l.id);
    setLayer(l.id, true);
    // Its colours once it is on the map, as the legend's own picker does.
    if (l.look) setLook(l.id, l.look);
  }
  applying = false;
  if (t.at) {
    setFollowing(false);
    map.flyTo({ center: [t.at[0], t.at[1]], zoom: t.at[2], pitch: t.pitch ?? map.getPitch(), bearing: t.bearing ?? map.getBearing(), duration: 2400, essential: true });
  }
  theme = t;
  learn.hidden = !t.interpret.length || !!backTo;
}
// <Freshwater> or <land-cover:Freshwater> in a view's words (shared/story/tags.ts): a box in that legend
// entry's colour, as the map draws it now, read against the view's layers (top first). Clicked, it
// picks that colour out on the map, as the legend's own picker does, and again to put it back.
const tagLayers = (): TagLayer[] =>
  [...(theme?.layers ?? [])].reverse().flatMap((x): TagLayer[] => {
    const l = config.layers.find((y) => y.id === x.id);
    return l && l.legend.length ? [{ id: l.id, name: l.name, legend: shownKey(l.id, l.legend), together: !!l.stream?.together }] : [];
  });
const tags = wireTags({
  layersFor: () => tagLayers(),
  pick: (id, k) => {
    // One colour at a time: any other put back first.
    for (const l of tagLayers()) if (l.id !== id) restore(l.id);
    const label = k === null ? null : shownKey(id, config.layers.find((y) => y.id === id)!.legend)[k]?.label;
    if (label) only.set(id, new Set([label]));
    else restore(id);
    relook(id);
  },
  picked: () => {
    for (const l of tagLayers()) {
      const set = only.get(l.id);
      if (set?.size === 1) {
        const k = l.legend.findIndex((e) => tagKey(e.label) === tagKey([...set][0]));
        if (k >= 0) return { id: l.id, k };
      }
    }
    return null;
  },
});
/** A layer's colours as the view itself has them: its own `only:` (MAP_THEMES.md), else every colour. */
const restore = (id: string) => {
  const want = theme?.only?.[id];
  const now = only.get(id);
  const same = want ? !!now && now.size === want.length && want.every((w) => now.has(w)) : !now;
  if (same) return;
  if (want) only.set(id, new Set(want));
  else only.delete(id);
  relook(id);
};
/** Whatever a tag picked out put back (to the view's own colours, not to all of them). */
const unpick = () => {
  for (const l of tagLayers()) restore(l.id);
  tags.mark();
};
// A layer's tags are `<Name>` or `<layer:Name>` in the words, made into boxes (the same as a story's).
const withTags = (p: string) =>
  esc(p).replace(/&lt;([A-Za-z](?:(?:(?!&[lg]t;)[^\n<]){0,58}[^\s<])?)&gt;/g, '<span class="lg-tag" data-tag="$1">$1</span>');
// A phone: Learn about this map is a tab at the top left, there while the button would be.
const learnTab = document.querySelector<HTMLElement>('#view-tabs [data-tab="learn"]');
const syncLearnTab = () => {
  if (!learnTab) return;
  learnTab.hidden = learn.hidden;
  learnTab.setAttribute('aria-selected', String(!card.hidden));
};
new MutationObserver(syncLearnTab).observe(learn, { attributes: true, attributeFilter: ['hidden'] });
learnTab?.addEventListener('click', () => {
  learn.click();
  syncLearnTab();
});
syncLearnTab();
learn.addEventListener('click', () => {
  if (!theme) return;
  if (!card.hidden) return closeLearn(true);
  cardBody.innerHTML = `<p class="eyebrow">About this map</p><h2 id="learn-title">${esc(theme.title)}</h2>` + theme.interpret.map((p) => `<p>${withTags(p)}</p>`).join('');
  card.hidden = false;
  card.scrollTop = 0;
  page.classList.add('learn-open');
  syncLearnTab();
});
document.getElementById('learn-close')!.addEventListener('click', () => closeLearn(true));
document.addEventListener('keydown', (e) => e.key === 'Escape' && !card.hidden && closeLearn(true));
// From the dock it opens the same way.
dock.addEventListener('click', () => learn.click());

export const search = explore({
  root: document.getElementById('explore')!,
  logo: config.logo,
  layers: config.layers,
  names: config.network.names,
  searchWords: config.searchWords,
  colourOf: (id) => roleColour.get(id) ?? 'var(--ink-dim)',
  whereOf,
  open: !embed && !layersAsked.size && ![...state.values()].some((s) => s.on),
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
  themes: config.mapThemes.map((t) => ({
    id: t.id,
    title: t.title,
    about: t.about,
    preview: config.themePreviews[t.id],
    colours: t.layers.slice(0, 4).map((l) => roleColour.get(l.id) ?? swatch(config.layers.find((x) => x.id === l.id)!)),
    layers: t.layers.map((l) => ({ name: config.layers.find((x) => x.id === l.id)!.name, colour: roleColour.get(l.id) ?? swatch(config.layers.find((x) => x.id === l.id)!) })),
  })),
  onTheme: applyTheme,
  onInfo: showDocs,
  related: (() => {
    // The web's links, both ways: a map's own and the maps that name it.
    const near = new Map<string, Set<string>>();
    const add = (a: string, b: string) => (near.get(a) ?? near.set(a, new Set()).get(a)!).add(b);
    for (const [id, by] of Object.entries(config.network.links))
      for (const to of Object.values(by).flat()) (add(id, to), add(to, id));
    return (id: string) => [...(near.get(id) ?? [])];
  })(),
});
document.getElementById('search-btn')!.addEventListener('click', () => {
  if (!sheet.hidden) closeSheet();
  wmCollapse();
  search.open(false);
});
document.getElementById('all-btn')!.addEventListener('click', () => {
  if (!sheet.hidden) closeSheet();
  wmCollapse();
  search.all();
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
    if (!matchMedia('(min-width: 56.25rem) and (min-height: 30.01rem)').matches) {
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

// Clear: every map off (and the boundaries, in page/boundaries.ts) and whatever is open over the map put away -- the
// web, the lens, a map's years -- leaving the base map. Not the landing.
document.getElementById('clear-btn')!.addEventListener('click', () => {
  if (wmOn) wmToggle(false, true);
  if (lensBtn.getAttribute('aria-pressed') === 'true') lensBtn.click();
  years.close();
  learnHide();
  closeWeb();
  search.close();
  if (!sheet.hidden) closeSheet();
  for (const l of config.layers) if (state.get(l.id)!.on) setLayer(l.id, false);
  ruler.clear();
  gpx.clear();
});
