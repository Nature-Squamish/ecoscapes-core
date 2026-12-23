// In short: The Area report button's dialog: preset reports and a custom one on the left, the indicators of the one picked on the right, and one button to go on to choosing the area.
/** Opens as the layers' and boundaries' lists do (shared/lib/layer-picker.ts, whose
 *  styles it borrows). Left, the preset reports and a custom one, each a small
 *  card; right, the indicators (layers) of the one picked, as cards with an (i)
 *  for more, or for the custom one a searchable list of them in groups that
 *  fold open, to tick. Below, one button, Select report area: the dialog is put
 *  away and the area's own (area-dialog.ts) opens, so two are never stacked. It
 *  hands the report picked to the page (map/page/area.ts). */
import { ensurePickerStyle } from '../../shared/lib/layer-picker';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const bits = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The preset reports, and the layers (by id) each counts. The 30x30 is the full report (map/page/area.ts opens it
 *  beside the map), its layers the ones it reads; the others are counted in the area as a
 *  custom report is. A layer a portal hasn't is left out. */
export const PRESETS: { id: string; name: string; text: string; ids?: string[]; all?: boolean; example?: boolean; /** Kept, but left out of the list. */ archived?: boolean }[] = [
  { id: '30x30', name: '30x30 report', text: 'One plain question for each target, answered for your area with a figure or two and a map. Read it here and save it as a PDF.', ids: ['iucn-categories', 'landcover', 'priority-linkages-maxws', 't12-ripariannetworks-biv', 'cef-resource-development', 't2-habitatrestoration-biv', 't3-habitatprotection-biv', 't8-climateregugia-biv', 't11a-esv'] },
  { id: 'connectivity', archived: true, name: 'Wildlife connectivity', text: 'The corridors and barriers in the area, and how well animals can move through it.', ids: ['priority-linkages-maxws', 'long-range-carnivore-linkages', 'composite-habitat-cores', 'habitat-core-permeability', 'landscape-features', 'wildlife-collisions'] },
  { id: 'land-cover', archived: true, name: 'Land cover and change', text: 'What the ground is made of, and how it has changed over the years.', ids: ['landcover', 'dominant-tree-species', 'wetland-riparian-classes', 'forest-40yr-trend', 'forest-habitat-change', 'urban-ag-lands'] },
  { id: 'everything', name: 'Everything we know', text: 'Every layer EcoScapes can count, across the area: what each shows, its map and chart, and what the documentation says about it. One long report.', all: true },
];

export type ReportChoice = { kind: 'preset'; id: string } | { kind: 'custom'; layers: string[] };
export type Indicator = { id: string; name: string; group: string; about?: string; /** The documentation has more on it: an (i) is shown. */ doc?: boolean };

export function openReportsDialog(o: {
  /** The layers a report can count. */
  indicators: Indicator[];
  /** An (i) pressed: the layer's documentation. */
  onInfo: (id: string, name: string) => void;
  /** The report picked, and on to choosing the area (this dialog is already put away). */
  choose: (report: ReportChoice) => void;
  returnFocus?: HTMLElement | null;
  /** What the button says, where the area is already chosen. */
  action?: string;
}) {
  ensurePickerStyle();
  if (!document.getElementById('rd-style')) {
    const st = document.createElement('style');
    st.id = 'rd-style';
    st.textContent = `
.rd-dialog { height: min(46rem, 100%); }
.rd-body { overflow: hidden; grid-template-columns: minmax(15rem, 0.8fr) minmax(0, 1.6fr); grid-template-rows: minmax(0, 1fr); align-items: stretch; gap: 0 2rem; padding-bottom: 0.6rem; }
.rd-col { min-width: 0; min-height: 0; overflow-y: auto; padding-right: 0.4rem; scrollbar-width: thin; }
.rd-note { margin: 0.5rem 0 0.2rem; font-size: 0.82rem; color: var(--ink-dim, #aab); }
.rd-card { appearance: none; display: grid; gap: 0.25rem; width: 100%; margin: 0.45rem 0; padding: 0.7rem 0.8rem; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 0.8rem; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.rd-card b { font-size: 0.98rem; }
.rd-card span { font-size: 0.8rem; line-height: 1.4; color: var(--ink-dim, #aab); }
.rd-card:hover, .rd-card:focus-visible { border-color: var(--accent, #fc3); outline: none; }
.rd-card[aria-pressed="true"] { border-color: var(--accent, #fc3); background: rgba(255,255,255,.06); }
.rd-card small { font-size: 0.68rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent, #fc3); }
.rd-ics { display: grid; grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr)); gap: 0.45rem; margin-top: 0.6rem; }
.rd-ic { position: relative; display: grid; gap: 0.15rem; align-content: start; padding: 0.5rem 0.65rem; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 0.65rem; background: rgba(255,255,255,.03); }
.rd-ic small { padding-right: 1.6rem; font-size: 0.58rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent, #fc3); }
.rd-ic b { font-size: 0.82rem; line-height: 1.3; }
.rd-ic p { margin: 0; font-size: 0.72rem; line-height: 1.35; color: var(--ink-dim, #aab); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.rd-ic .lp-info { position: absolute; top: 0.4rem; right: 0.4rem; }
.rd-find { width: 100%; box-sizing: border-box; margin: 0.5rem 0 0.4rem; padding: 0.45rem 0.9rem; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 999px; background: rgba(255,255,255,.05); color: inherit; font: inherit; font-size: 0.9rem; }
.rd-find:focus { outline: none; border-color: var(--ink-dim, #aab); }
.rd-chips { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0 0 0.5rem; }
.rd-chips:empty { display: none; }
.rd-chip { appearance: none; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.2rem 0.55rem 0.2rem 0.7rem; border: 1px solid var(--accent, #fc3); border-radius: 999px; background: none; color: inherit; font: inherit; font-size: 0.78rem; cursor: pointer; }
.rd-chip::after { content: '×'; color: var(--ink-dim, #aab); font-size: 1rem; line-height: 1; }
.rd-chip:hover::after { color: var(--ink, #fff); }
.rd-grp { border-bottom: 1px solid var(--line, rgba(255,255,255,.2)); }
.rd-grp > summary { display: flex; align-items: center; gap: 0.6rem; padding: 0.6rem 0.2rem; font-size: 0.95rem; font-weight: 600; cursor: pointer; list-style: none; }
.rd-grp > summary::-webkit-details-marker { display: none; }
.rd-grp > summary::before { content: '›'; width: 0.7rem; color: var(--ink-dim, #aab); font-size: 1.1rem; transition: transform 0.12s; }
.rd-grp[open] > summary::before { transform: rotate(90deg); }
.rd-grp > summary em { margin-left: auto; font-style: normal; font-size: 0.75rem; font-weight: 500; color: var(--ink-dim, #aab); }
.rd-grp.has > summary em { color: var(--accent, #fc3); }
.rd-ind { display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: 0 1.2rem; padding: 0 0 0.6rem 1.3rem; }
@media (max-width: 56.24rem) { .rd-body { grid-template-columns: 1fr; grid-template-rows: none; overflow-y: auto; } .rd-col { overflow: visible; padding-right: 0; } }`;
    document.head.append(st);
  }
  const groups = [...new Set(o.indicators.map((i) => i.group))];
  const byId = new Map(o.indicators.map((i) => [i.id, i]));
  const info = (i: Indicator) => (i.doc ? `<button type="button" class="lp-info" data-info="${esc(i.id)}" aria-label="About ${esc(i.name)}" title="About this layer">i</button>` : '');
  const el = document.createElement('div');
  el.className = 'lp';
  el.innerHTML =
    `<div class="lp-card rd-dialog" role="dialog" aria-modal="true" aria-labelledby="rd-title">` +
    `<div class="lp-head"><h3 id="rd-title">Area report</h3>` +
    `<button type="button" class="lp-x" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg></button></div>` +
    `<div class="lp-body rd-body">` +
    `<section class="rd-col"><h4>Reports</h4>` +
    PRESETS.filter((p) => !p.archived).map((p) => `<button type="button" class="rd-card" data-preset="${p.id}" aria-pressed="false"><b>${esc(p.name)}</b><span>${esc(p.text)}</span></button>`).join('') +
    `<button type="button" class="rd-card" data-preset="custom" aria-pressed="false"><b>Custom report</b><span>Choose the layers, or indicators, to report on.</span></button>` +
    `</section>` +
    // The indicators of the preset picked.
    `<section class="rd-col rd-view" data-view="preset"><h4></h4><p class="rd-note"></p><div class="rd-ics"></div></section>` +
    // The custom report's list to tick.
    `<section class="rd-col rd-view" data-view="custom" hidden><h4>Choose indicators</h4>` +
    `<input class="rd-find" type="search" autocomplete="off" spellcheck="false" placeholder="Search the layers" aria-label="Search the layers for a custom report" />` +
    `<div class="rd-chips" aria-label="Layers chosen"></div>` +
    groups
      .map(
        (g, k) =>
          `<details class="rd-grp" data-g="${k}"><summary>${esc(g)}<em></em></summary><div class="rd-ind">` +
          o.indicators.filter((i) => i.group === g).map((i) => `<label class="lp-pick" data-g="${k}" data-find="${esc(bits(`${i.name} ${g}`).join(' '))}"><input type="checkbox" value="${esc(i.id)}" /><span>${esc(i.name)}</span>${info(i)}</label>`).join('') +
          `</div></details>`,
      )
      .join('') +
    `<p class="lp-none" hidden>No layers match.</p></section></div>` +
    `<div class="lp-foot"><span class="lp-count" aria-live="polite"></span><button type="button" class="lp-cancel" data-x>Cancel</button><button type="button" class="lp-add" disabled>${esc(o.action ?? 'Select report area')}</button></div></div>`;
  document.body.append(el);

  const add = el.querySelector<HTMLButtonElement>('.lp-add')!, count = el.querySelector<HTMLElement>('.lp-count')!;
  const find = el.querySelector<HTMLInputElement>('.rd-find')!, none = el.querySelector<HTMLElement>('.lp-none')!, chips = el.querySelector<HTMLElement>('.rd-chips')!;
  const view = (v: string) => el.querySelector<HTMLElement>(`[data-view="${v}"]`)!;
  /** The report picked: a preset's id, or 'custom'. */
  let sel = '30x30';
  const ticked = () => [...el.querySelectorAll<HTMLInputElement>('.rd-ind input:checked')].map((i) => i.value);
  const boxes = () => [...el.querySelectorAll<HTMLInputElement>('.rd-ind input')];
  /** The layers a preset counts, in the order it lists them. */
  const idsOf = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    return p.all ? o.indicators.map((i) => i.id) : (p.ids ?? []).filter((x) => byId.has(x));
  };
  /** The preset's indicators, as cards. */
  const drawPreset = () => {
    const p = PRESETS.find((x) => x.id === sel)!;
    const ids = idsOf(sel);
    view('preset').querySelector('h4')!.textContent = `In the ${p.name}`;
    view('preset').querySelector('.rd-note')!.textContent = ids.length
      ? p.id === '30x30'
        ? `30x30 is the global goal to protect 30% of land and water by 2030. This report checks your area against that goal and the targets that go with it, using the ${ids.length} layers below.`
        : `${ids.length} layer${ids.length === 1 ? '' : 's'}, each counted across the area you choose.`
      : "This portal doesn't have the layers for this report.";
    view('preset').querySelector('.rd-ics')!.innerHTML = ids
      .map((id) => byId.get(id)!)
      .map((i) => `<div class="rd-ic"><small>${esc(i.group)}</small><b>${esc(i.name)}</b>${i.about ? `<p>${esc(i.about)}</p>` : ''}${info(i)}</div>`)
      .join('');
  };
  /** The groups the reader had open, put back when a search is cleared. */
  let was: boolean[] | null = null;
  const show = () => {
    const qs = bits(find.value), searching = qs.length > 0;
    const groupsEl = [...el.querySelectorAll<HTMLDetailsElement>('.rd-grp')];
    if (searching && !was) was = groupsEl.map((d) => d.open);
    let any = false;
    el.querySelectorAll<HTMLElement>('.rd-ind .lp-pick').forEach((p) => {
      const have = (p.dataset.find ?? '').split(' ');
      p.hidden = !qs.every((q) => have.some((w) => w.startsWith(q)));
      any ||= !p.hidden;
    });
    groupsEl.forEach((d, k) => {
      const some = !!d.querySelector('.lp-pick:not([hidden])');
      d.hidden = !some;
      if (searching) d.open = some;
      else if (was) d.open = was[k];
    });
    if (!searching) was = null;
    none.hidden = any;
  };
  const nameOf = new Map(o.indicators.map((i) => [i.id, i.name]));
  const sync = () => {
    const custom = sel === 'custom', n = ticked().length;
    el.querySelectorAll<HTMLElement>('[data-preset]').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.preset === sel)));
    view('preset').hidden = custom;
    view('custom').hidden = !custom;
    if (!custom) drawPreset();
    el.querySelectorAll<HTMLElement>('.rd-grp').forEach((d) => {
      const all = d.querySelectorAll('input').length, on = d.querySelectorAll('input:checked').length;
      d.classList.toggle('has', on > 0);
      d.querySelector('em')!.textContent = on ? `${on} of ${all}` : String(all);
    });
    chips.innerHTML = ticked().map((id) => `<button type="button" class="rd-chip" data-off="${esc(id)}" title="Take off">${esc(nameOf.get(id) ?? id)}</button>`).join('');
    count.textContent = custom ? `${n} layer${n === 1 ? '' : 's'} chosen` : '';
    add.disabled = custom && !n;
  };
  sync();
  show();
  el.addEventListener('change', sync);
  find.addEventListener('input', show);
  const close = () => {
    el.remove();
    removeEventListener('keydown', onKey, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    e.stopPropagation();
    close();
    o.returnFocus?.focus({ preventScroll: true });
  };
  addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => {
    const t = e.target as Element;
    const i = t.closest<HTMLElement>('[data-info]');
    if (i) {
      e.preventDefault();
      return o.onInfo(i.dataset.info!, nameOf.get(i.dataset.info!) ?? '');
    }
    const off = t.closest<HTMLElement>('[data-off]');
    if (off) {
      const box = boxes().find((x) => x.value === off.dataset.off);
      if (box) box.checked = false;
      return sync();
    }
    const card = t.closest<HTMLElement>('[data-preset]');
    if (card) {
      sel = card.dataset.preset!;
      return sync();
    }
    if (t === el || t.closest('[data-x]')) {
      close();
      o.returnFocus?.focus({ preventScroll: true });
    }
  });
  add.addEventListener('click', () => {
    const report: ReportChoice = sel === 'custom' ? { kind: 'custom', layers: ticked() } : { kind: 'preset', id: sel };
    close();
    // From this click, so an upload's file box is let open further on.
    o.choose(report);
  });
  return { close };
}
