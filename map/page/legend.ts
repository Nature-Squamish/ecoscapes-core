// In short: The legend for the layers that are on, the sheet a place's words open in, and the credits and keyboard keys.
/** The Map's page, part 8 of 19: the legend, the sheet, credits and keys.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { timeSeries } from './time';
import { snapOpacity } from '../lib/lens';
import { abs, esc } from '../../shared/lib/save';
import { splitLook } from '../../shared/lib/palettes';
import { config, el, type Layer } from './setup';
import { fewer, groupsOf, looks, only, relook, saveAddress, setFewer, setLook, shownKey, themesFor, toggleOnly } from './colours';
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
});
// A long list of categories (a layer of tree species has dozens) is cut to
// its first few, and a button shows the rest; any picked to show alone stay
// in it either way. The panel scrolls as well, for when the list is opened.
const LONG = 12;
const SHORT = 8;
const allShown = new Set<string>();
type Key = { label: string; colour: string };
function shortList<K extends Key>(id: string, key: K[]): K[] {
  if (key.length <= LONG || allShown.has(id)) return key;
  const picked = only.get(id);
  return key.filter((k, i) => i < SHORT || picked?.has(k.label));
}
const moreButton = (id: string, n: number) =>
  n <= LONG
    ? ''
    : `<button class="lg-fewer lg-more" type="button" data-more="${esc(id)}" aria-expanded="${allShown.has(id)}">${allShown.has(id) ? 'Show fewer' : `Show all ${n}`}</button>`;
/** The layers the legend keys, top of the map first: a year's name, words
 *  and key for a layer through time. */
export function legendLayers() {
  const now = years.active();
  const lensId = lensUi?.showing();
  return byStack(
    config.layers
      .filter((l) => (state.get(l.id)?.on || l.id === lensId) && l.legend.length)
      .map((l) => (now?.series.layer === l.id ? { ...l, name: `${l.name}, ${now.year}`, about: now.series.about.replace('{year}', String(now.year)), legend: now.series.legend } : l))
      .map((l) => ({ ...l, legend: shownKey(l.id, l.legend) })),
  )
    // The lens's layer first: it is drawn over everything, where it is.
    .sort((a, b) => Number(b.id === lensId) - Number(a.id === lensId));
}
export function renderLegend() {
  // Whenever what is on changes, so does whether there are two to compare.
  cmpSoon();
  // A slider in it held: drawn once it is let go, not swapped from under
  // the finger mid-drag (a year landing redraws the legend).
  if (fadeHeld) return void (setLegendStale(true));
  years.sync((id) => state.get(id)?.on === true);
  syncLight();
  const lensId = lensUi?.showing();
  const on = legendLayers();
  legendEl.hidden = on.length === 0;
  legendDots.innerHTML = on.map((l) => `<i style="background:${esc(swatch(l))}"></i>`).join('');
  // A long key scrolls: drawn again, it stays where it was scrolled to.
  const scrolled = legendBody.scrollTop;
  legendBody.innerHTML = on
    .map((l) => {
      const key = l.legend;
      const body =
        l.kind === 'imagery'
          ? ''
          : l.kind === 'categories'
          ? `<div class="lg-cats">${shortList(l.id, key)
              .map((k) => {
                // A category to show alone, or among a few; the rest dimmed.
                const picked = only.get(l.id);
                const dim = picked && !picked.has(k.label);
                return `<button class="lg-one lg-pick${dim ? ' lg-dim' : ''}" type="button" data-only="${esc(l.id)}" data-label="${esc(k.label)}" aria-pressed="${!!picked && !dim}" title="${picked ? (dim ? 'Show this too' : 'Hide this') : 'Show only this'}"><i style="background:${esc(k.colour)}"></i>${esc(k.label)}</button>`;
              })
              .join('')}</div>` + moreButton(l.id, key.length) + (only.has(l.id) ? `<button class="lg-fewer" type="button" data-only-all="${esc(l.id)}">Show every category</button>` : '')
          : key.length > 1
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
          : `<button class="lg-off" type="button" data-off="${esc(l.id)}" aria-label="Turn off ${esc(l.name)}" title="Turn off">` +
            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg></button>`;
      const name =
        `<div class="lg-name"><b>${esc(l.name)}</b>` +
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
      const look = lensOnly || l.kind === 'imagery' || l.stream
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
      return `<div>${lensOnly ? '<span class="lg-where">In the lens</span>' : ''}${name}` + (l.about ? `<p>${esc(l.about)}</p>` : '') + body + few + look + fade + streamNote(l) + `</div>`;
    })
    .join('');
  legendBody.scrollTop = scrolled;
}
/** On a wide screen the legend shares its corner with the sheet: moved to
 *  just below it while it is open, or faded out if it would not fit. */
function placeLegend() {
  const wide = matchMedia('(min-width: 48rem) and (min-height: 30.01rem)').matches;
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
const foldLegend = (open: boolean, place = true) => {
  legendToggle.setAttribute('aria-expanded', String(open));
  legendBody.hidden = !open;
  // Taller or shorter, it may now fit below the sheet or not.
  if (place && !sheet.hidden) placeLegend();
};
legendToggle.addEventListener('click', () => foldLegend(legendToggle.getAttribute('aria-expanded') !== 'true'));
// Open on a wide screen; folded to its title on a phone.
// Not placed yet: at this point the sheet is further down the script, and
// shut in any case.
foldLegend(matchMedia('(min-width: 48rem) and (min-height: 30.01rem)').matches, false);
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
  saveAddress();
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
export const closeSheet = () => {
  sheet.hidden = true;
  main.classList.remove('sheet-open');
  sheetFor = null;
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
  infoBody.innerHTML = html;
  if (!info.open) info.showModal();
  info.scrollTop = 0;
};
info.addEventListener('close', () => (infoFor = null));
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
      `<h3>The map under them</h3><p>${under.join(' · ') || 'Base map © OpenStreetMap, Protomaps · Relief © Mapterhorn'}</p>`,
  );
});
// The keys: everything the page answers to. ? opens it as well.
const KEYS: [string, string][] = [
  ['/', 'Search the maps'],
  ['T', 'Hide or show the dots, pins and town names on the map'],
  ['U', 'Pick which buttons and panels show, for a clean view'],
  ['Shift + U', 'Hide or show all the buttons and panels at once'],
  ['P', 'Sweep the top map from clear to solid and back. Each press goes faster (0.5x, 1x, 2x, 5x), then off'],
  ['L', 'The light: the sun across the day'],
  ['S', 'Smooth edges: round off the square pixels when zoomed right in'],
  ['Esc', 'Close what is open'],
  ['?', 'These shortcuts'],
  ['← ↑ → ↓', 'Move the map (click it first)'],
  ['+ −', 'Zoom in and out'],
  ['Shift + ←→', 'Turn the map'],
  ['Shift + ↑↓', 'Tilt it into 3D and back'],
];
const showKeys = () => {
  openInfo('keys', `<h2 id="info-title">Keyboard shortcuts</h2><ul class="keys">${KEYS.map(([k, what]) => `<li><kbd>${k}</kbd><span>${what}</span></li>`).join('')}</ul>`);
};
document.getElementById('keys-btn')!.addEventListener('click', showKeys);
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.key !== '?' || e.metaKey || e.ctrlKey || e.altKey || t.closest('input:not([type="range"]), textarea, select, [contenteditable]')) return;
  showKeys();
});

// Set from other modules (an import can be read, not written to).
