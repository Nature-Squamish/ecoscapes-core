// In short: The legend for the layers that are on, the sheet a place's words open in, and the credits and keyboard keys.
/** The Map's page, part 8 of 19: the legend, the sheet, credits and keys.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { timeSeries } from './time';
import { FIRST, readLevel } from '../../shared/lib/reader';
import { snapOpacity } from '../lib/lens';
import { abs, esc } from '../../shared/lib/save';
import { BASEMAP_CREDIT } from '../../shared/lib/terrain';
import { splitLook } from '../../shared/lib/palettes';
import { config, el, type Layer, embed } from './setup';
import { boundaryKeys, fewer, groupsOf, looks, only, relook, saveAddress, setFewer, setLook, shownKey, specOf, themesFor, toggleOnly } from './colours';
import { sampleBytes, type Sample } from '../../shared/lib/area-count';
import { classTable } from '../../shared/story/chart';
import { ownTable } from '../../shared/lib/value-tiles';
import { pixel } from '../../shared/lib/mercator';
import { map } from './address';
import { byStack, cmpSoon, fadeHeld, legendStale, setFadeHeld, setLegendStale, shownOpacity, state, swatch } from './layers';
import { syncLight } from './light';
import { lensUi, setLayer } from './lens';
import { following, recentre } from './follow';
import { sweep } from './compare';
import { hereAgain } from './under-you';

// ---- The legend ----------------------------------------------------------
// Plain version: The key in the corner: for each layer that's on, its name and
// what its colours mean.
// Every layer that is on, top of the stack first: its name, a line saying
// what it is, and its key -- a ramp, lowest class first, for classes or a
// continuous surface; a swatch list for categories, which have no order
// between them.
const legendEl = document.getElementById('legend')!;
export const legendBody = document.getElementById('legend-body')!;
const legendToggle = document.getElementById('legend-toggle')!;
const legendDots = document.getElementById('legend-dots')!;
// A layer with years: switched to them from its legend entry, and its
// entry then names the year and keys the years' classes.
// Looked at through time, a layer is looked at alone: the others that were
// on are put away while its years show, and back when the bar is closed --
// those still off by then, not ones switched off or on in the meantime.
// When the layer itself is taken off some other way (the lens's rim, the
// list), what replaced it stays as it is.
let alone: string | null = null;
let putAway: string[] = [];
const tickRow = (id: string, on: boolean) => {
  const row = document.querySelector<HTMLElement>(`#sheet-body [data-layer="${id}"]`);
  if (!row) return;
  row.classList.toggle('on', on);
  row.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked = on;
};
export const years = timeSeries(map, {
  root: document.getElementById('ts-bar')!,
  series: config.series,
  abs,
  opacityOf: (id) => shownOpacity(id),
  onChange: (ended) => {
    const now = years.active()?.series.layer ?? null;
    if (now !== alone) {
      const back = ended === 'dropped' ? [] : putAway.filter((id) => !state.get(id)!.on);
      alone = now;
      putAway = now ? config.layers.filter((l) => l.id !== now && state.get(l.id)!.on).map((l) => l.id) : [];
      for (const id of putAway) (setLayer(id, false), tickRow(id, false));
      if (!now) for (const id of back) (setLayer(id, true), tickRow(id, true));
    }
    renderLegend();
    hereAgain();
  },
});
legendBody.addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest('[data-fade]')) return;
  setFadeHeld(true);
  const up = () => {
    setFadeHeld(false);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    if (legendStale) {
      setLegendStale(false);
      renderLegend();
    }
  };
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
});
// A layer's opacity from its slider. Not drawn again as it goes, so the
// slider under the finger stays the one being dragged.
legendBody.addEventListener('input', (e) => {
  const r = (e.target as HTMLElement).closest<HTMLInputElement>('[data-fade]');
  if (!r) return;
  const id = r.dataset.fade!;
  const v = Number(r.value);
  sweep(0);
  setOpacity(id, v);
  cmpSoon();
});
legendBody.addEventListener('change', (e) => {
  const pick = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-look]');
  if (pick) setLook(pick.dataset.look!, pick.value || null);
});
legendBody.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-close]')) return foldLegend(false);
  const doc = (e.target as HTMLElement).closest<HTMLElement>('[data-doc]');
  if (doc) return void showDocs(doc.dataset.doc!, doc.dataset.name ?? '');
  const off = (e.target as HTMLElement).closest<HTMLElement>('[data-off]');
  if (off) return setLayer(off.dataset.off!, false);
  const few = (e.target as HTMLElement).closest<HTMLElement>('[data-fewer]');
  if (few) return setFewer(few.dataset.fewer!, !fewer.has(few.dataset.fewer!));
  const all = (e.target as HTMLElement).closest<HTMLElement>('[data-only-all]');
  if (all) {
    only.delete(all.dataset.onlyAll!);
    return relook(all.dataset.onlyAll!);
  }
  const more = (e.target as HTMLElement).closest<HTMLElement>('[data-more]');
  if (more) {
    const id = more.dataset.more!;
    allShown.has(id) ? allShown.delete(id) : allShown.add(id);
    renderLegend();
    // Its button is drawn again: focus back on it, for the keyboard, and
    // in sight once the list it ends is shorter.
    const again = legendBody.querySelector<HTMLElement>(`[data-more="${CSS.escape(id)}"]`);
    again?.focus({ preventScroll: true });
    if (!allShown.has(id)) again?.scrollIntoView({ block: 'nearest' });
    return;
  }
  const one = (e.target as HTMLElement).closest<HTMLElement>('[data-only]');
  if (one) return toggleOnly(one.dataset.only!, one.dataset.label!);
  // A layer's years: the bar along the foot of the map, or back to the one map.
  const ts = (e.target as HTMLElement).closest<HTMLElement>('[data-series]');
  if (ts) {
    years.toggle(ts.dataset.series!);
    // Drawn again, its button is new: focus back on it, for the keyboard.
    legendBody.querySelector<HTMLElement>(`[data-series="${CSS.escape(ts.dataset.series!)}"]`)?.focus({ preventScroll: true });
  }
});
// A long list of categories (a layer of tree species has dozens) is cut to
// its first few, and a button shows the rest; any picked to show alone stay
// in it either way. The panel scrolls as well, for when the list is opened.
// On a phone the list is cut sooner: with less room, fewer at first.
const small = matchMedia('(max-width: 56.24rem)');
const LONG = () => (small.matches ? 10 : 12);
const SHORT = () => (small.matches ? 6 : 8);
const allShown = new Set<string>();
type Key = { label: string; colour: string };
function shortList<K extends Key>(id: string, key: K[]): K[] {
  if (key.length <= LONG() || allShown.has(id)) return key;
  const picked = only.get(id);
  return key.filter((k, i) => i < SHORT() || picked?.has(k.label));
}
const moreButton = (id: string, n: number) =>
  n <= LONG()
    ? ''
    : `<button class="lg-fewer lg-more" type="button" data-more="${esc(id)}" aria-expanded="${allShown.has(id)}">${allShown.has(id) ? 'Show fewer' : `Show all ${n}`}</button>`;
/** The layers the legend keys, top of the map first: a year's name, words
 *  and key for a layer through time. */
export function legendLayers() {
  const now = years.active();
  const lensId = lensUi?.showing();
  return byStack(
    config.layers
      // A layer with years keeps its card even where it has no key of its own
      // (a satellite picture): its card carries the switch to its years. Only
      // on the map, that -- the lens alone shows what it shows, no years.
      .filter((l) => ((state.get(l.id)?.on || l.id === lensId) && l.legend.length) || (state.get(l.id)?.on && !!years.of(l.id)))
      .map((l) => (now?.series.layer === l.id ? { ...l, name: `${l.name}, ${now.year}`, about: now.series.about.replace('{year}', String(now.year)), legend: now.series.legend } : l))
      .map((l) => ({ ...l, legend: shownKey(l.id, l.legend) })),
  )
    // The lens's layer first: it is drawn over everything, where it is.
    .sort((a, b) => Number(b.id === lensId) - Number(a.id === lensId));
}
/** A key whose entries are ranges in order (< 300 m, 300 - 900 m, > 1,800 m), few enough for one bar in the panel. */
const ordered = (key: Key[]) => key.length >= 3 && key.length <= 6 && key.every((k) => /^\s*[<>≤≥]?\s*[\d,.]+/.test(k.label));
const docIds = new Set(config.docs.ids);
/** In Act: the layers whose explanation has been opened. */
const opened = new Set<string>();
export function renderLegend() {
  // Observe (Eagle, and every phone) reads the map and doesn't restyle it: no
  // colours to change, no (i), and its explanation headed in words.
  const level = readLevel() ?? FIRST;
  const observing = level === 'eagle';
  // Act: a layer's explanation waits behind Show more, so more layers fit, and the
  // foot of the map has one button for the rest (MapPage.astro).
  const acting = level === 'bear';
  document.querySelector('.map-page')?.classList.toggle('acting', acting);
  // Whenever what is on changes, so does whether there are two to compare.
  cmpSoon();
  // A slider in it held: drawn once it is let go, not swapped from under
  // the finger mid-drag (a year landing redraws the legend).
  if (fadeHeld) return void (setLegendStale(true));
  years.sync((id) => state.get(id)?.on === true);
  syncLight();
  const lensId = lensUi?.showing();
  const on = legendLayers();
  const edges = boundaryKeys.list();
  legendEl.hidden = !on.length && !edges.length;
  // No map on: a button to get started (it opens the search).
  const start = document.getElementById('start-btn');
  if (start) start.hidden = on.length > 0;
  legendDots.innerHTML = [...on.map(swatch), ...edges.map((b) => b.edge)].map((c) => `<i style="background:${esc(c)}"></i>`).join('');
  // The boundaries' card, above the layers' as their lines are drawn over them.
  const edgeCard = edges.length
    ? '<div class="lg-card"><div class="lg-name"><b>Boundaries</b></div>' +
      edges
        .map((b) => `<div class="lg-one"><i style="box-sizing:border-box;border-radius:3px;border:2px ${b.dashed ? 'dashed' : 'solid'} ${esc(b.edge)};background:color-mix(in srgb, ${esc(b.fill)} ${Math.round(b.opacity * 100)}%, transparent)"></i>${esc(b.name)}</div>`)
        .join('') +
      '</div>'
    : '';
  // A long key scrolls: drawn again, it stays where it was scrolled to.
  const scrolled = legendBody.scrollTop;
  // On a phone the key has an X of its own, to close it (the trash by each layer takes it off the map).
  const bar = `<div class="lg-bar"><span>Legend</span><button class="lg-close" type="button" data-close aria-label="Close the legend" title="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg></button></div>`;
  legendBody.innerHTML = bar + edgeCard + on
    .map((l) => {
      const key = l.legend;
      // A unit every range ends with, as (CAD/pixel): said once under the bar, not under each colour. (Not dB(A)'s: a space comes before a unit.)
      const unitOf = (label: string) => /\s+\(([^()]+)\)$/.exec(label)?.[1] ?? '';
      const unit = key.length > 1 && key.every((k) => unitOf(k.label) === unitOf(key[0].label)) ? unitOf(key[0].label) : '';
      const range = (label: string) => (unit ? label.replace(/\s+\([^()]+\)$/, '') : label).replace(/_/g, ' ');
      const body =
        l.kind === 'imagery'
          ? ''
          : (l.kind === 'categories' || l.kind === 'classes') && !l.stream?.together && ordered(key)
          ? // Ranges in order: one bar, each part a colour to pick, its range under it.
            `<p class="lg-hint">Click a colour to see it on the map.</p><div class="lg-seg">${key
              .map((k) => {
                const picked = only.get(l.id);
                const dim = picked && !picked.has(k.label);
                return `<button class="lg-sg${dim ? ' lg-dim' : ''}" type="button" data-only="${esc(l.id)}" data-label="${esc(k.label)}" aria-pressed="${!!picked && !dim}" title="${picked ? (dim ? 'Show this too' : 'Hide this') : 'Show only this'}"><i style="background:${esc(k.colour)}"></i><span>${esc(range(k.label))}</span></button>`;
              })
              .join('')}</div>` + (unit ? `<div class="lg-note">In ${esc(unit.replace(/_/g, ' '))}</div>` : '') + (only.has(l.id) ? `<button class="lg-fewer" type="button" data-only-all="${esc(l.id)}">Show all</button>` : '')
          : l.kind === 'categories' || (l.kind === 'classes' && key.length > 1 && !l.stream?.together)
          ? (l.stream?.together ? '' : '<p class="lg-hint">Click a colour to see it on the map.</p>') + `<div class="lg-cats">${shortList(l.id, key)
              .map((k) => {
                // A streamed layer that says its parts show together (together: true; Native Land's territories overlap, and one alone would read as the whole): plain rows, nothing to pick.
                if (l.stream?.together) return `<div class="lg-one"><i style="background:${esc(k.colour)}"></i>${esc(k.label)}</div>`;
                // A category to show alone, or among a few; the rest dimmed.
                const picked = only.get(l.id);
                const dim = picked && !picked.has(k.label);
                return `<button class="lg-one lg-pick${dim ? ' lg-dim' : ''}" type="button" data-only="${esc(l.id)}" data-label="${esc(k.label)}" aria-pressed="${!!picked && !dim}" title="${picked ? (dim ? 'Show this too' : 'Hide this') : 'Show only this'}"><i style="background:${esc(k.colour)}"></i>${esc(k.label)}</button>`;
              })
              .join('')}</div>` + moreButton(l.id, key.length) + (only.has(l.id) ? `<button class="lg-fewer" type="button" data-only-all="${esc(l.id)}">Show all categories</button>` : '')
          : l.kind === 'continuous' && key.length > 1
            ? `<div class="lg-ramp">${key.map((k) => `<i style="background:${esc(k.colour)}" title="${esc(k.label)}"></i>`).join('')}</div>` +
              `<div class="lg-ends"><span>${esc(key[0].label)}</span><span>${esc(key.at(-1)!.label)}</span></div>`
            : `<div class="lg-one"><i style="background:${esc(key[0].colour)}"></i>${esc(key[0].label)}</div>`;
      // Only in the lens, not on the map: said so, and no years for it --
      // those are for the map.
      const lensOnly = l.id === lensId && !state.get(l.id)!.on;
      // Off from here: the one place a layer is switched off, now the search
      // only puts them on. Not in the lens, which chooses its own.
      const off =
        lensOnly
          ? ''
          : `<button class="lg-off" type="button" data-off="${esc(l.id)}" aria-label="Take ${esc(l.name)} off the map" title="Take off the map">` +
            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" /></svg></button>`;
      // The documentation's words for it, in a card with tabs (not where it has none).
      const about = docIds.has(l.id) && !observing
        ? `<button class="lg-about" type="button" data-doc="${esc(l.id)}" data-name="${esc(l.name)}" aria-label="About ${esc(l.name)}" title="About this layer">` +
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg></button>`
        : '';
      // A layer with years: the switch to them, beside its name -- the bar
      // along the foot of the map. Not in the lens only: those are for the map.
      const through =
        !lensOnly && years.of(l.id)
          ? `<button class="lg-time" type="button" data-series="${esc(l.id)}" aria-pressed="${years.active()?.series.layer === l.id}" aria-label="See ${esc(l.name)} through time" title="Through time">` +
            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>` +
            `<span>Through time</span></button>`
          : '';
      const name =
        `<div class="lg-name"><b>${esc(l.name)}</b>` +
        through +
        about +
        off +
        `</div>`;
      // How much of it shows: a small slider under its key, to let the base
      // map through (the same opacity the layer has everywhere).
      const fade = lensOnly
        ? ''
        : `<label class="lg-fade"><span>Opacity</span><input type="range" min="0" max="1" step="0.05" value="${state.get(l.id)!.opacity}" data-fade="${esc(l.id)}" aria-label="${esc(l.name)} opacity" /></label>`;
      // Its colours: its own, or a theme, for anyone the makers' colours
      // do not work for.
      // (A streamed layer keeps its makers' colours: its parts are named by them.)
      const look = observing || lensOnly || l.kind === 'imagery' || l.stream
        ? ''
        : `<label class="lg-look"><span>Colours</span><select data-look="${esc(l.id)}" aria-label="${esc(l.name)} colours">` +
          `<option value="">Original</option>` +
          themesFor(l)
            .map((t) => `<option value="${t.id}"${splitLook(looks.get(l.id) ?? '').id === t.id ? ' selected' : ''}>${esc(t.name)}</option>`)
            .join('') +
          `</select></label>`;
      // Fewer colours, for a layer with groups: its classes gathered up.
      const few = groupsOf(l.id)
        ? `<button class="lg-fewer" type="button" data-fewer="${esc(l.id)}" aria-pressed="${fewer.has(l.id)}">${fewer.has(l.id) ? 'Show every class' : 'Fewer colours'}</button>`
        : '';
      const open = opened.has(l.id);
      const words = !l.about
        ? ''
        : acting
          ? `<button class="lg-words" type="button" data-words="${esc(l.id)}" aria-expanded="${open}">${open ? 'Show less' : 'Show more'}</button>` + (open ? `<p>${esc(l.about)}</p>` : '')
          : `${observing ? '<h4 class="lg-what">What is this data?</h4>' : ''}<p>${esc(l.about)}</p>`;
      return `<div class="lg-card${through ? ' lg-ts' : ''}">${lensOnly ? '<span class="lg-where">In the lens</span>' : ''}${name}` + words + body + few + look + fade + streamNote(l) + `</div>`;
    })
    .join('');
  legendBody.scrollTop = scrolled;
  // A scrollbar that takes room comes off the right padding (MapPage.astro).
  legendBody.style.setProperty('--sb', `${legendBody.offsetWidth - legendBody.clientWidth}px`);
}
/** On a wide screen the legend shares its corner with the sheet: moved to
 *  just below it while it is open, or faded out if it would not fit. */
function placeLegend() {
  const wide = matchMedia('(min-width: 56.25rem) and (min-height: 30.01rem)').matches;
  if (!wide || sheet.hidden) {
    legendEl.style.removeProperty('--below');
    legendEl.classList.remove('tucked');
    return;
  }
  const top = sheet.offsetTop + sheet.offsetHeight + 12;
  legendEl.style.setProperty('--below', `${top - legendEl.offsetTop}px`);
  // It is shortened to the room below the sheet, and scrolls in it; faded
  // out only when that room is too little to be any use.
  const room = el.clientHeight - 16 - top;
  const want = legendToggle.offsetHeight + (legendBody.hidden ? 0 : legendBody.scrollHeight);
  legendEl.classList.toggle('tucked', room < Math.min(want, 160));
}
const phoneBar = matchMedia('(max-width: 56.24rem)');
// The tab bar's width and left edge, for what hangs from it (the legend, the view options).
const tabsEl = document.getElementById('view-tabs');
if (tabsEl) {
  const place = () => {
    const r = tabsEl.getBoundingClientRect();
    const root = tabsEl.parentElement!;
    root.style.setProperty('--tabs-w', `${Math.round(r.width)}px`);
    root.style.setProperty('--tabs-l', `${Math.round(r.left)}px`);
  };
  new ResizeObserver(place).observe(tabsEl);
  addEventListener('resize', place);
  place();
}
/** Only one of them hangs open at a time: each says when it opens, and the other shuts. */
export const dropOpened = (who: string) => document.dispatchEvent(new CustomEvent('drop-opened', { detail: who }));
document.addEventListener('drop-opened', (e) => {
  if ((e as CustomEvent).detail !== 'legend' && legendToggle.getAttribute('aria-expanded') === 'true' && phoneBar.matches) foldLegend(false);
});
const foldLegend = (open: boolean, place = true) => {
  legendToggle.setAttribute('aria-expanded', String(open));
  // A phone: as wide as the tab bar it hangs from, and drawn back up into it.
  if (open && phoneBar.matches) dropOpened('legend');
  if (!open && phoneBar.matches && !legendBody.hidden) {
    legendBody.classList.add('lifting');
    setTimeout(() => {
      legendBody.classList.remove('lifting');
      if (legendToggle.getAttribute('aria-expanded') !== 'true') legendBody.hidden = true;
    }, 220);
    return;
  }
  legendBody.hidden = !open;
  // Taller or shorter, it may now fit below the sheet or not.
  if (place && !sheet.hidden) placeLegend();
};
legendToggle.addEventListener('click', () => foldLegend(legendToggle.getAttribute('aria-expanded') !== 'true'));
// A phone: a tap anywhere off the key and its tab shuts it.
// Listened for in the capture phase, on touch as well, so the map's own touch handling can't swallow it.
for (const type of ['pointerdown', 'touchstart', 'click'])
  addEventListener(
    type,
    (e) => {
      if (!phoneBar.matches || legendToggle.getAttribute('aria-expanded') !== 'true') return;
      if ((e.target as Element).closest?.('#legend, #view-tabs, #sheet, #info, #cmp-bar')) return;
      foldLegend(false);
    },
    { capture: true, passive: true },
  );
// A phone: the legend is a tab at the top left, there while there is a legend.
const legendTab = document.querySelector<HTMLElement>('#view-tabs [data-tab="legend"]');
if (legendTab) {
  const syncTab = () => {
    legendTab.hidden = legendEl.hidden;
    legendTab.setAttribute('aria-selected', String(legendToggle.getAttribute('aria-expanded') === 'true'));
  };
  new MutationObserver(syncTab).observe(legendEl, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(syncTab).observe(legendToggle, { attributes: true, attributeFilter: ['aria-expanded'] });
  legendTab.addEventListener('click', () => legendToggle.click());
  // The Map tab, or any other, takes you off the legend: back to the map.
  document.querySelectorAll<HTMLElement>('#view-tabs [data-tab]:not([data-tab="legend"])').forEach((t) =>
    t.addEventListener('click', () => legendToggle.getAttribute('aria-expanded') === 'true' && foldLegend(false)),
  );
  syncTab();
}
// Open on a wide screen; folded to its title on a phone.
// Not placed yet: at this point the sheet is further down the script, and
// shut in any case.
foldLegend(matchMedia(embed ? '(min-width: 36rem) and (min-height: 20rem)' : '(min-width: 56.25rem) and (min-height: 30.01rem)').matches, false);
// On a phone the legend's pill stands on the Bear's, however tall that is.
const bearPill = document.querySelector<HTMLElement>('.animal-btn');
const measurePill = () => bearPill && legendEl.style.setProperty('--pill-h', `${bearPill.offsetHeight}px`);
measurePill();
addEventListener('resize', measurePill);
renderLegend();
export const setOpacity = (id: string, opacity: number) => {
  state.get(id)!.opacity = opacity;
  // Snapped, not faded: in 3D the layers are painted onto the ground once
  // for a change, and a fade's first frame is what stayed there.
  if (map.getLayer(id)) snapOpacity(map, id, shownOpacity(id));
  years.opacity(id);
  // Every slider for it (the legend's, the opacity card's) follows, unless
  // it is the one under the finger.
  for (const r of document.querySelectorAll<HTMLInputElement>(`input[data-fade="${CSS.escape(id)}"]`)) if (r !== document.activeElement) r.value = String(opacity);
  saveAddress();
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let gliding = 0;
/** Opacities eased to their new values (`to`, by id) over a third of a
 *  second, not jumped: the map and every slider glide together. */
export const glide = (to: Map<string, number>, done?: () => void) => {
  cancelAnimationFrame(gliding);
  const from = new Map([...to.keys()].map((id) => [id, state.get(id)!.opacity]));
  const t0 = performance.now();
  const step = (now: number) => {
    const k = reduced.matches ? 1 : Math.min((now - t0) / 350, 1);
    const e = k * (2 - k);
    for (const [id, v] of to) setOpacity(id, from.get(id)! + (v - from.get(id)!) * e);
    if (k < 1) gliding = requestAnimationFrame(step);
    else done?.();
  };
  gliding = requestAnimationFrame(step);
};
map.on('moveend', saveAddress);

// ---- The sheet -----------------------------------------------------------
// Plain version: The panel that slides up with more about whatever you tapped.
export const main = el.parentElement!;
export const sheet = document.getElementById('sheet')!;
export const body = document.getElementById('sheet-body')!;
export let sheetFor: string | null = null;


export const openSheet = (key: string, html: string) => {
  sheetFor = key;
  body.innerHTML = html;
  sheet.hidden = false;
  sheet.scrollTop = 0;
  // The Bear's is a picture with its words laid over, not a card.
  sheet.classList.toggle('sheet-hero', key === 'bear');
  // Once it has its size.
  requestAnimationFrame(placeLegend);
  main.classList.add('sheet-open');
};
/** Called as the sheet closes (a view's colour picked out from its words is put back). */
export const sheetClosed: (() => void)[] = [];
export const closeSheet = () => {
  const was = sheetFor;
  sheet.hidden = true;
  main.classList.remove('sheet-open');
  sheetFor = null;
  if (was === 'theme') for (const h of sheetClosed) h();
  placeLegend();
  // Following you: with the sheet gone, back to the middle of the screen.
  if (following) recentre();
};

// The emblem: a tap opens the logo on a touch screen, where there is no
// pointing at it; the next tap, or one anywhere else, closes it.
const brand = document.getElementById('brand')!;
brand.addEventListener('click', (e) => {
  e.stopPropagation();
  brand.classList.toggle('open');
});
document.addEventListener('click', () => brand.classList.remove('open'));

// ---- Credits and keys, from the foot of the left column -------------------
// Plain version: The credits box, who made each map that's on.
// Credits: whoever made the maps on now, and the base map and relief under
// them, as each file names itself -- what MapLibre's own (i) showed.
const info = document.getElementById('info') as HTMLDialogElement;
const infoBody = document.getElementById('info-body')!;
let infoFor: string | null = null;
const openInfo = (key: string, html: string) => {
  if (info.open && infoFor === key) return info.close();
  infoFor = key;
  info.classList.toggle('info-docs', key.startsWith('doc:') || key === 'methods');
  infoBody.innerHTML = html;
  if (!info.open) info.showModal();
  info.scrollTop = 0;
};
info.addEventListener('close', () => (infoFor = null));

// ---- A layer's (i): the documentation's words, a tab each ------------------
// Context, Methods (with its References) and Metadata (with its License) of the layer, and its section's
// own Context, Relevance and Connections: read from /map-docs.json the first
// time one is opened, made at build from the portal's documentation.
type DocPart = { name: string; context: string[]; relevance: string[]; connections: { label: string; items: string[] }[] };
type LayerDoc = { name: string; context: string[]; methods: string[]; tables: [string, string][][]; refs: string[]; license?: [string, string][]; parent?: DocPart };
let docsFile: Promise<{ docs: LayerDoc[]; of: Record<string, number> }> | null = null;
const loadDocs = () => (docsFile ??= fetch(abs(config.docs.url)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).catch((err) => {
  // Not kept: the next (i) asks again.
  docsFile = null;
  throw err;
}));
const paras = (a: string[]) => a.map((t) => `<p>${esc(t)}</p>`).join('');
/** How the layer reaches the map, from how the site holds it: streamed live from
 *  its makers' service (its `stream`), or hosted by the site, built into tiles. */
function hostingOf(id: string) {
  const l = config.layers.find((x) => x.id === id);
  if (!l) return '';
  if (l.stream?.format === 'pmtiles') return 'Hosted by this site, drawn as shapes';
  if (l.stream) return `Streamed from its makers (${l.stream.format === 'wms' || l.stream.format === 'xyz' ? 'map tiles' : l.stream.format === 'mvt' ? 'vector tiles' : 'vector shapes'})`;
  return `Hosted by the site (${l.kind === 'imagery' ? 'raster picture' : 'raster'} tiles)`;
}
function docsHtml(name: string, d: LayerDoc, hosting: string, id: string) {
  const tabs: [string, string, string][] = [];
  if (d.context.length) tabs.push(['Context', 'Context', paras(d.context)]);
  // Methods: the words, then the references under their own heading.
  if (d.methods.length || d.refs.length) tabs.push(['Methods', 'Methods',
    paras(d.methods) + (d.refs.length ? `<h3>References</h3>${d.refs.map((r) => `<p class="doc-ref">${r}</p>`).join('')}` : '')]);
  // Metadata: the table(s), then the licence under its own heading.
  if (d.tables.length || d.license?.length) tabs.push(['Metadata', 'Metadata',
    d.tables.map((t, ti) => `<table class="doc-table"><thead><tr><th>Type</th><th>Description</th></tr></thead><tbody>${t.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}${ti === d.tables.length - 1 ? `<tr><th scope="row">Layer ID</th><td><code>${esc(id)}</code></td></tr>` : ''}${ti === d.tables.length - 1 && hosting ? `<tr><th scope="row">Hosting</th><td>${esc(hosting)}</td></tr>` : ''}</tbody></table>`).join('') +
    (d.license?.length ? `<h3>License</h3><table class="doc-table"><tbody>${d.license.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>` : '')]);
  const p = d.parent;
  if (p) {
    tabs.push([p.name, p.name,
      (p.context.length ? `<h3>Context</h3>${paras(p.context)}` : '') +
      (p.relevance.length ? `<h3>Relevance</h3>${paras(p.relevance)}` : '') +
      (p.connections.length ? `<h3>Connections</h3><dl class="doc-conn">${p.connections.map((c) => `<dt>${esc(c.label)}</dt><dd>${c.items.map(esc).join(', ')}</dd>`).join('')}</dl>` : '')]);
  }
  return `<div class="doc-layout"><figure class="doc-map" data-doc-map="${esc(id)}" hidden></figure><div class="doc-main"><h2>${esc(name)}</h2>` +
    `<div class="doc-tabs" role="tablist">${tabs.map(([, label], i) => `<button type="button" role="tab" data-doc-tab="${i}" aria-selected="${i === 0}">${esc(label)}</button>`).join('')}</div>` +
    tabs.map(([, , html], i) => `<div class="doc-panel" role="tabpanel" data-doc-panel="${i}"${i ? ' hidden' : ''}>${html}</div>`).join('') + '</div></div>';
}
/** The layer over the whole study area, small, in its own colours, beside its words: from its area sample (a byte
 *  a point, the same grid for every layer), so nothing is loaded but that one file. Classes and categories only. */
async function drawDocMap(id: string) {
  const l = config.layers.find((x) => x.id === id) as (Layer & { sample?: Sample }) | undefined;
  const fig = infoBody.querySelector<HTMLElement>(`[data-doc-map="${CSS.escape(id)}"]`);
  if (!l?.sample || !fig) return;
  // Classes and categories by their legend; a continuous layer (a ramp) by its makers' own colours, byte by byte.
  const byLegend = l.kind === 'classes' || l.kind === 'categories';
  try {
    const data = await sampleBytes(l.sample);
    if (!fig.isConnected) return;
    const spec = specOf(id, false);
    const table = byLegend ? classTable({ ...spec, name: l.name }) : null;
    const own = byLegend ? null : ownTable(spec);
    const rgb = spec.legend.map((k) => {
      const m = /^#([0-9a-f]{6})$/i.exec(k.colour);
      const n = m ? parseInt(m[1], 16) : 0x7d8a94;
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    });
    const { w, h } = l.sample;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${l.name} across the whole study area`);
    const img = new ImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      if (table) {
        const c = table[data[i]];
        if (c < 0 || !rgb[c]) continue;
        img.data.set([...rgb[c], 255], i * 4);
      } else if (own && own[data[i] * 4 + 3]) img.data.set([own[data[i] * 4], own[data[i] * 4 + 1], own[data[i] * 4 + 2], 255], i * 4);
    }
    const ctx = canvas.getContext('2d')!;
    ctx.putImageData(img, 0, 0);
    // The study area's edge over it: each ring through the sample's own grid (a point at its pixel's middle).
    const s = l.sample, n = 2 ** s.z * 256;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(2, w / 220);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const poly of config.study) {
      for (const ring of poly) {
        ring.forEach(([lng, lat], k) => {
          const [px, py] = pixel(lng, lat, n);
          const x = (px - s.x0) / s.step, y = (py - s.y0) / s.step;
          if (k) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.closePath();
      }
    }
    ctx.stroke();
    // Open on map: the layer put on the map and the windows put away (the list it was opened from too).
    const open = Object.assign(document.createElement('button'), { type: 'button', className: 'doc-open', textContent: 'Open on map' });
    open.addEventListener('click', () => {
      setLayer(id, true);
      tickRow(id, true);
      info.close();
      document.querySelector<HTMLElement>('.lp [data-x]')?.click();
      // From the opening page, as Jump straight in does.
      document.querySelector<HTMLElement>('.ex-skip')?.click();
    });
    fig.replaceChildren(canvas, Object.assign(document.createElement('figcaption'), { textContent: 'The whole study area' }), open);
    fig.hidden = false;
  } catch {
    // Not drawn: the words stand without it.
  }
}
export async function showDocs(id: string, name: string) {
  const key = `doc:${id}`;
  openInfo(key, `<h2>${esc(name)}</h2><p>Loading…</p>`);
  if (infoFor !== key) return;
  try {
    const { docs, of } = await loadDocs();
    if (infoFor === key) {
      infoBody.innerHTML = docsHtml(name, docs[of[id]], hostingOf(id), id);
      void drawDocMap(id);
    }
  } catch {
    if (infoFor === key) infoBody.innerHTML = `<h2>${esc(name)}</h2><p>Couldn't read its description just now.</p>`;
  }
}
infoBody.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-doc-tab]');
  if (!b) return;
  for (const t of infoBody.querySelectorAll<HTMLElement>('[data-doc-tab]')) t.setAttribute('aria-selected', String(t === b));
  for (const p of infoBody.querySelectorAll<HTMLElement>('[data-doc-panel]')) p.hidden = p.dataset.docPanel !== b.dataset.docTab;
});
info.querySelector('.info-close')!.addEventListener('click', () => info.close());
// A click on the dimmed map round it closes it too.
info.addEventListener('click', (e) => e.target === info && info.close());
// Its Escape is its own: not on to what else Escape closes.
info.addEventListener('keydown', (e) => e.key === 'Escape' && e.stopPropagation());
/** A streamed layer's makers, linked, and what they ask to be said with it
 *  (Native Land: not official or legal boundaries). */
// A function, not a const: the legend is first drawn before this line runs.
function streamNote(l: Layer) {
  return l.stream && (l.stream.note || l.stream.link)
    ? `<p class="lg-note">${l.stream.note ? esc(l.stream.note) + ' ' : ''}${l.stream.link ? `<a href="${esc(l.stream.link)}" target="_blank" rel="noopener">${esc(l.source || l.stream.link)}</a>` : ''}</p>`
    : '';
}
// A phone: the credits button is put away; the small "Credits" after the version line (in the page's HTML) opens the same card.
document.getElementById('credits-link')?.addEventListener('click', () => document.getElementById('credits-btn')!.click());
document.getElementById('credits-btn')!.addEventListener('click', () => {
  const on = config.layers.filter((l) => state.get(l.id)!.on);
  const under = [
    ...new Set(
      map.getLayersOrder()
        .map((id) => map.getLayer(id)?.source)
        .filter((id): id is string => !!id && !state.has(id) && !id.includes('@'))
        .map((id) => (map.getSource(id) as { attribution?: string } | undefined)?.attribution)
        .filter((a): a is string => !!a),
    ),
  ];
  openInfo(
    'credits',
    `<h2 id="info-title">Map credits</h2>` +
      (on.length
        ? `<h3>The current maps enabled</h3>` + on.map((l) => `<p><b>${esc(l.name)}</b><br />${esc(l.source ?? 'EcoScapes')}</p>${streamNote(l)}`).join('')
        : '') +
      `<h3>The map under them</h3><p>${under.join(' · ') || BASEMAP_CREDIT}</p>`,
  );
});
// The keys: everything the page answers to. ? opens it as well.
const KEYS: [string, string][] = [
  ['/', 'Search the maps'],
  ['T', 'Hide or show the dots, pins and names on the map'],
  ['U', 'Pick which buttons and panels show, for a clean view'],
  ['Shift + U', 'Hide or show all the buttons and panels at once'],
  ['P', 'Sweep the top map from clear to solid and back. Each press goes faster (0.5x, 1x, 2x, 5x), then off'],
  ['L', 'The light: the sun across the day'],
  ['S', 'Smooth edges: round off the square pixels when zoomed right in'],
  ['Esc', 'Close what is open'],
  ['H', 'Label everything on screen'],
  ['?', 'Quick Start Guide'],
  ['← ↑ → ↓', 'Move the map (click it first)'],
  ['+ −', 'Zoom in and out'],
  ['Shift + ←→', 'Turn the map'],
  ['Shift + ↑↓', 'Tilt it into 3D and back'],
];
export const showKeys = () => {
  openInfo('keys', `<h2 id="info-title">Keyboard shortcuts</h2><ul class="keys">${KEYS.map(([k, what]) => `<li><kbd>${k}</kbd><span>${what}</span></li>`).join('')}</ul>`);
};
document.getElementById('keys-btn')!.addEventListener('click', showKeys);

// Add a layer to get started: the search opens.
document.getElementById('start-btn')?.addEventListener('click', () => document.getElementById('search-btn')?.click());

// Set from other modules (an import can be read, not written to).

// The mode changed: its cards drawn again.
addEventListener('reader:level', () => renderLegend());

// Act's Show more, on a layer's explanation.
legendBody.addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-words]')?.dataset.words;
  if (!id) return;
  if (!opened.delete(id)) opened.add(id);
  renderLegend();
  legendBody.querySelector<HTMLElement>(`[data-words="${CSS.escape(id)}"]`)?.focus();
});
// Act's one button at the foot: a card with the guide, the keys and the credits,
// each pressing its own button.
const MORE: [string, string][] = [['tour-btn', 'Quick Start Guide'], ['keys-btn', 'Keyboard shortcuts'], ['credits-btn', 'Map credits']];
document.getElementById('more-btn')!.addEventListener('click', () => {
  openInfo('more', `<h2 id="info-title">More</h2><div class="more-list">${MORE.map(([id, what]) => `<button type="button" data-press="${id}">${document.getElementById(id)!.innerHTML}<span>${what}</span></button>`).join('')}</div>`);
});
document.getElementById('info')!.addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-press]')?.dataset.press;
  if (!id) return;
  (document.getElementById('info') as HTMLDialogElement).close();
  document.getElementById(id)!.click();
});

// Act's Copy link: the same as Save > Copy link.
document.getElementById('foot-link')!.addEventListener('click', (e) => {
  e.stopPropagation();
  document.querySelector<HTMLElement>('[data-save="link"]')?.click();
});
/** Where the whole documentation is published for a map (portal.md's ontology:
 *  published:, by the map's part, or `all`), else the card behind its (i). */
const full = (l: Layer) => {
  const at = config.docs.published;
  const url = at?.[l.theme.split('-')[0]] ?? at?.all;
  if (url) return `<a class="method-full" href="${esc(url)}" target="_blank" rel="noopener">Full documentation</a>`;
  return docIds.has(l.id) ? `<button type="button" data-doc="${esc(l.id)}" data-name="${esc(l.name)}">Full documentation</button>` : '';
};
// Act's Methods and data: for each map that is on, how it was made and what it
// is, out of the documentation, with the rest of its words a click away.
const FACTS = ['Resolution/Scale', 'Temporal Range', 'Source', 'License Type'];
document.getElementById('foot-methods')!.addEventListener('click', async () => {
  const head = '<h2 id="info-title">Methods and data</h2>';
  const on = legendLayers();
  openInfo('methods', head + '<p>Loading…</p>');
  if (infoFor !== 'methods') return;
  try {
    const { docs, of } = await loadDocs();
    if (infoFor !== 'methods') return;
    infoBody.innerHTML = head + (on.length ? on.map((l) => {
      const d = docs[of[l.id]];
      const rows = d ? [...d.tables.flat(), ...(d.license ?? [])].filter(([k]) => FACTS.includes(k)) : [];
      return `<section class="method"><h3>${esc(l.name)}</h3>` +
        (rows.length ? `<table class="doc-table"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>` : `<p>Data: ${esc(l.source ?? 'not recorded')}</p>`) +
        (d?.methods.length ? `<details><summary>How it was made</summary>${paras(d.methods)}</details>` : '<p>No methods written for this map yet.</p>') +
        full(l) +
        `</section>`;
    }).join('') : '<p>Add a map to see how it was made.</p>');
  } catch {
    if (infoFor === 'methods') infoBody.innerHTML = head + "<p>Couldn't read the documentation just now.</p>";
  }
});
infoBody.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.method [data-doc]');
  if (b) void showDocs(b.dataset.doc!, b.dataset.name!);
});
