// In short: A dialog listing every map by chapter and section, with a search box and tick boxes, to add many at once.
/** Used by the Map's search page (map/lib/explore.ts) and by a story's search under the overview
 *  (portal/story-page.ts). It brings its own styles, so it looks the same on both. */

export type PickLayer = { id: string; name: string; chapter: string; section: string; /** More words to find it by. */ extra?: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Lower-case words, for matching what is typed against the start of each. */
const bits = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

const STYLE = `
.lp { position: fixed; inset: 0; z-index: 100; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(0, 0, 0, 0.55); font-family: inherit; }
.lp-card { display: flex; flex-direction: column; width: min(74rem, 100%); max-height: min(46rem, 100%); min-height: 0; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 1.2rem; background: rgba(var(--glass, 5, 12, 18), 0.98); color: var(--ink, #fff); box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
.lp-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.9rem 1.1rem 0.6rem; }
.lp-head h3 { margin: 0; font-size: 1.15rem; }
.lp-find { flex: 1; max-width: 22rem; margin-left: auto; padding: 0.45rem 0.9rem; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 999px; background: rgba(255, 255, 255, 0.05); color: inherit; font: inherit; font-size: 0.9rem; }
.lp-find:focus { outline: none; border-color: var(--ink-dim, #aab); }
.lp-x { appearance: none; display: grid; place-items: center; width: 2rem; height: 2rem; border: 0; border-radius: 50%; background: none; color: var(--ink-dim, #aab); cursor: pointer; }
.lp-x:hover { color: var(--ink, #fff); background: rgba(255, 255, 255, 0.08); }
.lp-x svg { width: 16px; height: 16px; }
.lp-body { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); align-items: start; gap: 0 1.6rem; padding: 0 1.1rem 0.6rem; }
.lp-none { grid-column: 1 / -1; margin: 1rem 0; color: var(--ink-dim, #aab); }
.lp-body h4 { margin: 0.9rem 0 0.2rem; padding-bottom: 0.4rem; border-bottom: 1px solid var(--line, rgba(255,255,255,.2)); font-size: 0.8rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent, #fc3); }
.lp-body h5 { margin: 0.7rem 0 0.15rem; font-size: 0.72rem; font-weight: 600; color: var(--ink-dim, #aab); }
.lp-body [hidden] { display: none; }
.lp-pick { display: flex; align-items: center; gap: 0.6rem; padding: 0.35rem 0.4rem; border-radius: 0.5rem; font-size: 0.95rem; cursor: pointer; }
.lp-pick:hover { background: rgba(255, 255, 255, 0.06); }
.lp-pick.is-on { opacity: 0.55; cursor: default; }
.lp-pick input { flex: none; width: 1.05rem; height: 1.05rem; accent-color: var(--accent, #fc3); }
.lp-pick i { flex: none; width: 0.65rem; height: 0.65rem; border-radius: 50%; }
.lp-foot { display: flex; align-items: center; justify-content: flex-end; gap: 0.7rem; padding: 0.7rem 1.1rem; border-top: 1px solid var(--line, rgba(255,255,255,.2)); }
.lp-count { margin-right: auto; font-size: 0.85rem; color: var(--ink-dim, #aab); }
.lp-cancel { appearance: none; padding: 0.5rem 1rem; border: 0; background: none; color: var(--ink-dim, #aab); font: inherit; font-size: 0.9rem; cursor: pointer; }
.lp-cancel:hover { color: var(--ink, #fff); }
.lp-add { appearance: none; flex: none; padding: 0.5rem 1.3rem; border: 0; border-radius: 999px; background: var(--accent, #fc3); color: var(--bg, #0b1620); font: inherit; font-size: 0.9rem; font-weight: 600; cursor: pointer; }
.lp-add:disabled { opacity: 0.4; cursor: default; }
`;

/** The list up over the page (`host`, or the body): ticks added with the button, `onAdd` told which. Layers in `on` are ticked and fixed. */
export function openLayerPicker(o: {
  layers: PickLayer[];
  on: Set<string>;
  colourOf?: (id: string) => string;
  onAdd: (ids: string[]) => void;
  /** The button's words ("Add to map"). */
  addLabel?: string;
  /** Whatever had the page's focus before, to give it back. */
  returnFocus?: HTMLElement | null;
  host?: HTMLElement;
}) {
  if (!document.getElementById('lp-style')) {
    const st = document.createElement('style');
    st.id = 'lp-style';
    st.textContent = STYLE;
    document.head.append(st);
  }
  // Each chapter its own column, its sections under it.
  const groups = new Map<string, Map<string, PickLayer[]>>();
  for (const l of o.layers) {
    const chapter = l.chapter || 'Other';
    if (!groups.has(chapter)) groups.set(chapter, new Map());
    const secs = groups.get(chapter)!;
    if (!secs.has(l.section)) secs.set(l.section, []);
    secs.get(l.section)!.push(l);
  }
  const el = document.createElement('div');
  el.className = 'lp';
  el.innerHTML =
    `<div class="lp-card" role="dialog" aria-modal="true" aria-labelledby="lp-title">` +
    `<div class="lp-head"><h3 id="lp-title">All maps</h3>` +
    `<input class="lp-find" type="search" autocomplete="off" spellcheck="false" placeholder="Search the maps" aria-label="Search the maps" />` +
    `<button type="button" class="lp-x" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg></button></div>` +
    `<div class="lp-body">` +
    [...groups]
      .map(
        ([chapter, secs]) =>
          `<section class="lp-col"><h4>${esc(chapter)}</h4>` +
          [...secs]
            .map(
              ([sec, ls]) =>
                `<div class="lp-sec">${sec ? `<h5>${esc(sec)}</h5>` : ''}` +
                ls
                  .map(
                    (l) =>
                      `<label class="lp-pick${o.on.has(l.id) ? ' is-on' : ''}" data-find="${esc(bits(`${l.name} ${l.extra ?? ''} ${sec} ${chapter}`).join(' '))}"><input type="checkbox" value="${esc(l.id)}"${o.on.has(l.id) ? ' checked disabled' : ''} />` +
                      `<i style="background:${esc(o.colourOf?.(l.id) ?? 'var(--ink-dim, #aab)')}"></i><span>${esc(l.name)}</span></label>`,
                  )
                  .join('') +
                `</div>`,
            )
            .join('') +
          `</section>`,
      )
      .join('') +
    `<p class="lp-none" hidden>No maps match.</p></div>` +
    `<div class="lp-foot"><span class="lp-count" aria-live="polite"></span><button type="button" class="lp-cancel" data-x>Cancel</button>` +
    `<button type="button" class="lp-add" disabled>${esc(o.addLabel ?? 'Add to map')}</button></div></div>`;
  (o.host ?? document.body).append(el);
  const add = el.querySelector<HTMLButtonElement>('.lp-add')!, count = el.querySelector<HTMLElement>('.lp-count')!;
  const ticked = () => [...el.querySelectorAll<HTMLInputElement>('input:checked:not(:disabled)')].map((i) => i.value);
  const sync = () => {
    const n = ticked().length;
    add.disabled = !n;
    count.textContent = n ? `${n} selected` : '';
  };
  el.addEventListener('change', sync);
  // The search narrows the list: a map stays when every word typed is the start of a word of its own.
  const find = el.querySelector<HTMLInputElement>('.lp-find')!, none = el.querySelector<HTMLElement>('.lp-none')!;
  find.addEventListener('input', () => {
    const qs = bits(find.value);
    el.querySelectorAll<HTMLElement>('.lp-pick').forEach((p) => {
      const have = (p.dataset.find ?? '').split(' ');
      p.hidden = !qs.every((q) => have.some((w) => w.startsWith(q)));
    });
    el.querySelectorAll<HTMLElement>('.lp-sec').forEach((s) => (s.hidden = !s.querySelector('.lp-pick:not([hidden])')));
    el.querySelectorAll<HTMLElement>('.lp-col').forEach((c) => (c.hidden = !c.querySelector('.lp-pick:not([hidden])')));
    none.hidden = !!el.querySelector('.lp-pick:not([hidden])');
  });
  const close = () => {
    el.remove();
    removeEventListener('keydown', onKey, true);
    o.returnFocus?.focus({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  };
  addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t === el || t.closest('[data-x]')) close();
  });
  add.addEventListener('click', () => {
    const ids = ticked();
    close();
    o.onAdd(ids);
  });
  find.focus({ preventScroll: true });
  return { close, isOpen: () => el.isConnected };
}
