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
import { closeSheet, openSheet, showDocs, setOpacity, sheet, sheetClosed, sheetFor, years } from './legend';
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
const learnHide = () => {
  unpick();
  theme = null;
  learn.hidden = true;
  if (sheetFor === 'theme') closeSheet();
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
  for (const l of config.layers) if (state.get(l.id)!.on) setLayer(l.id, false);
  for (const l of t.layers) {
    if (l.opacity !== undefined) setOpacity(l.id, l.opacity);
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
    for (const l of tagLayers()) if (only.has(l.id) && l.id !== id) (only.delete(l.id), relook(l.id));
    const label = k === null ? null : shownKey(id, config.layers.find((y) => y.id === id)!.legend)[k]?.label;
    if (label) only.set(id, new Set([label]));
    else only.delete(id);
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
/** Whatever a tag picked out put back. */
const unpick = () => {
  for (const l of tagLayers()) if (only.has(l.id)) (only.delete(l.id), relook(l.id));
  tags.mark();
};
sheetClosed.push(unpick);
// A layer's tags are `<Name>` or `<layer:Name>` in the words, made into boxes (the same as a story's).
const withTags = (p: string) =>
  esc(p).replace(/&lt;([A-Za-z](?:(?:(?!&[lg]t;)[^\n<]){0,58}[^\s<])?)&gt;/g, '<span class="lg-tag" data-tag="$1">$1</span>');
// A phone: Learn about this map is a tab at the top left, there while the button would be.
const learnTab = document.querySelector<HTMLElement>('#view-tabs [data-tab="learn"]');
const syncLearnTab = () => {
  if (!learnTab) return;
  learnTab.hidden = learn.hidden;
  learnTab.setAttribute('aria-selected', String(!sheet.hidden && sheetFor === 'theme'));
};
new MutationObserver(syncLearnTab).observe(learn, { attributes: true, attributeFilter: ['hidden'] });
sheetClosed.push(syncLearnTab);
learnTab?.addEventListener('click', () => {
  learn.click();
  syncLearnTab();
});
syncLearnTab();
learn.addEventListener('click', () => {
  if (!theme) return;
  if (sheetFor === 'theme') return closeSheet();
  openSheet(
    'theme',
    `<p class="eyebrow">About this map</p><h2 id="sheet-title">${esc(theme.title)}</h2>` + theme.interpret.map((p) => `<p>${withTags(p)}</p>`).join(''),
  );
});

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
  learnHide();
  closeWeb();
  search.close();
  if (!sheet.hidden) closeSheet();
  for (const l of config.layers) if (state.get(l.id)!.on) setLayer(l.id, false);
  ruler.clear();
  gpx.clear();
});
