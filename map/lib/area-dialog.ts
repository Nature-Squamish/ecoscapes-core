// In short: The dialog for choosing the area a report is on: draw it, upload a shape, the one already on the map, or a boundary EcoScapes has; and what to call it.
/** Opens after the reports dialog is put away (reports-dialog.ts), never over it.
 *  Draw and upload go straight to the map, and the dialog comes back once the
 *  area is there; one already there is picked, then Generate report. The choice is handed to the page
 *  (map/page/area.ts). A name typed here is what the report calls an area drawn
 *  or uploaded (a boundary has its own). Borrows the layer picker's styles. */
import { ensurePickerStyle } from '../../shared/lib/layer-picker';

/** The area chosen. `name` is what the report calls one drawn, uploaded or already on the map. */
export type AreaChoice = ({ at: 'draw' } | { at: 'upload' } | { at: 'drawn' }) & { name?: string } | { at: 'boundary'; id: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function openAreaDialog(o: {
  boundaries: { id: string; name: string; folder?: string }[];
  /** Given, an area already on the map (its name, or a stand-in). */
  drawn?: string;
  /** That area's own name, if it has one. */
  named?: string;
  choose: (at: AreaChoice) => void;
  /** Back to the reports. */
  back?: () => void;
  returnFocus?: HTMLElement | null;
}) {
  ensurePickerStyle();
  if (!document.getElementById('ad-style')) {
    const st = document.createElement('style');
    st.id = 'ad-style';
    st.textContent = `
.ad-card { width: min(30rem, 100%); }
.ad-body { display: grid; gap: 0.6rem; align-content: start; min-height: 0; overflow-y: auto; padding: 0.3rem 1.2rem 1rem; }
.ad-body label { display: grid; gap: 0.3rem; font-size: 0.78rem; color: var(--ink-dim, #aab); }
.ad-body input { padding: 0.5rem 0.8rem; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 0.7rem; background: rgba(255,255,255,.05); color: var(--ink, #fff); font: inherit; font-size: 0.9rem; }
.ad-body input:focus { outline: none; border-color: var(--ink-dim, #aab); }
.ad-way { appearance: none; display: grid; gap: 0.15rem; width: 100%; padding: 0.6rem 0.8rem; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 0.8rem; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.ad-way b { font-size: 0.92rem; }
.ad-way span { font-size: 0.78rem; color: var(--ink-dim, #aab); }
.ad-way:hover, .ad-way:focus-visible { border-color: var(--accent, #fc3); outline: none; }
.ad-way[aria-pressed="true"] { border-color: var(--accent, #fc3); box-shadow: inset 0 0 0 1px var(--accent, #fc3); }
.ad-body h5 { margin: 0.4rem 0 0; font-size: 0.68rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent, #fc3); }
.ad-bounds { display: grid; gap: 0.3rem; max-height: 14rem; overflow-y: auto; }
.ad-bounds .ad-way { padding: 0.45rem 0.8rem; }`;
    document.head.append(st);
  }
  const el = document.createElement('div');
  el.className = 'lp';
  el.innerHTML =
    `<div class="lp-card ad-card" role="dialog" aria-modal="true" aria-labelledby="ad-title">` +
    `<div class="lp-head"><h3 id="ad-title">Select report area</h3>` +
    `<button type="button" class="lp-x" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg></button></div>` +
    `<div class="ad-body">` +
    `<label>Name it (shown in the report, optional)<input type="text" class="ad-name" maxlength="80" autocomplete="off" placeholder="e.g. North lot" /></label>` +
    (o.drawn ? `<button type="button" class="ad-way" data-at="drawn" aria-pressed="true"><b>The area on the map</b><span>${esc(o.drawn)}</span></button>` : '') +
    `<button type="button" class="ad-way" data-at="draw"><b>Draw on the map</b><span>Click the corners of the place.</span></button>` +
    `<button type="button" class="ad-way" data-at="upload"><b>Upload a shape</b><span>A GeoJSON, KML or zipped shapefile.</span></button>` +
    (o.boundaries.length ? `<h5>Or a boundary we have</h5><div class="ad-bounds">` + o.boundaries.map((x) => `<button type="button" class="ad-way" data-b="${esc(x.id)}" aria-pressed="false"><b>${esc(x.name)}</b>${x.folder ? `<span>${esc(x.folder)}</span>` : ''}</button>`).join('') + `</div>` : '') +
    `</div><div class="lp-foot">${o.back ? '<button type="button" class="lp-cancel" data-back style="margin-right:auto">Back</button>' : ''}<button type="button" class="lp-cancel" data-x>Cancel</button><button type="button" class="lp-add" data-go${o.drawn ? '' : ' hidden'}>Generate report</button></div></div>`;
  document.body.append(el);
  const nameIn = el.querySelector<HTMLInputElement>('.ad-name')!;
  nameIn.value = o.named ?? '';
  nameIn.focus();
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
    if (t.closest('[data-back]')) {
      close();
      return o.back?.();
    }
    let way = t.closest<HTMLElement>('[data-at], [data-b]');
    // An area there already (on the map, or a boundary) is only picked: Generate report goes on.
    if (way && (way.dataset.b || way.dataset.at === 'drawn')) {
      el.querySelectorAll('[aria-pressed]').forEach((x) => x.setAttribute('aria-pressed', String(x === way)));
      el.querySelector<HTMLElement>('[data-go]')!.hidden = false;
      return;
    }
    if (t.closest('[data-go]')) way = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (way) {
      const name = nameIn.value.trim();
      const at: AreaChoice = way.dataset.b ? { at: 'boundary', id: way.dataset.b } : ({ at: way.dataset.at, name } as AreaChoice);
      close();
      // From this click, so an upload's file box is let open.
      return o.choose(at);
    }
    if (t === el || t.closest('[data-x]')) {
      close();
      o.returnFocus?.focus({ preventScroll: true });
    }
  });
  return { close };
}
