// In short: A dialog listing every map by chapter and section, with a search box and tick boxes, to add many at once.
/** Used by the Map's search page (map/lib/explore.ts) and by a story's search under the overview
 *  (portal/story-page.ts). It brings its own styles, so it looks the same on both. */

/** The little (i) beside a map's name, if the page can say more about it. */
export type PickInfo = (id: string, name: string) => void;
export type PickLayer = { id: string; name: string; chapter: string; section: string; /** More words to find it by. */ extra?: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Lower-case words, for matching what is typed against the start of each. */
const bits = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The "Works well with" bar of pills, built but held back for now: the stars in the list say it. */
const SHOW_WITH = false;

const STYLE = `
.lp { position: fixed; inset: 0; z-index: 100; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(0, 0, 0, 0.55); font-family: inherit; }
/* The foot clear of the version line (--ver-h) and a phone's or iPad's home bar, so Cancel and Add to map aren't under them. */
.lp { padding-bottom: calc(1rem + var(--ver-h, 14px) + env(safe-area-inset-bottom, 0px)); }
.lp-card { display: flex; flex-direction: column; width: min(92rem, 100%); max-height: min(46rem, 100%); min-height: 0; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 1.2rem; background: rgba(var(--glass, 5, 12, 18), 0.98); color: var(--ink, #fff); box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
.lp-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.9rem 1.1rem 0.6rem; }
.lp-head h3 { margin: 0; font-size: 1.15rem; }
.lp-find { flex: 1; max-width: 22rem; margin-left: auto; padding: 0.45rem 0.9rem; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 999px; background: rgba(255, 255, 255, 0.05); color: inherit; font: inherit; font-size: 0.9rem; }
.lp-find:focus { outline: none; border-color: var(--ink-dim, #aab); }
.lp-x { appearance: none; display: grid; place-items: center; width: 2rem; height: 2rem; border: 0; border-radius: 50%; background: none; color: var(--ink-dim, #aab); cursor: pointer; }
.lp-x:hover { color: var(--ink, #fff); background: rgba(255, 255, 255, 0.08); }
.lp-x svg { width: 16px; height: 16px; }
.lp-body { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr)); align-items: start; gap: 0 1.6rem; padding: 0 1.1rem 0.6rem; }
.lp-none { grid-column: 1 / -1; margin: 1rem 0; color: var(--ink-dim, #aab); }
.lp-body h4 { margin: 0.9rem 0 0.2rem; padding-bottom: 0.4rem; border-bottom: 1px solid var(--line, rgba(255,255,255,.2)); font-size: 0.8rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent, #fc3); }
.lp-body h5 { margin: 0.7rem 0 0.15rem; font-size: 0.72rem; font-weight: 600; color: var(--ink-dim, #aab); }
.lp-body [hidden] { display: none; }
.lp-pick { display: flex; align-items: center; gap: 0.6rem; padding: 0.35rem 0.4rem; border-radius: 0.5rem; font-size: 0.95rem; cursor: pointer; }
.lp-pick:hover { background: rgba(255, 255, 255, 0.06); }
.lp-pick.is-on { opacity: 0.55; cursor: default; }
.lp-pick input { flex: none; width: 1.05rem; height: 1.05rem; accent-color: var(--accent, #fc3); }
.lp-pick { position: relative; }
.lp-pick > span { flex: 1; min-width: 0; }
.lp-info { appearance: none; flex: none; display: grid; place-items: center; width: 1.35rem; height: 1.35rem; margin-left: auto; padding: 0; border: 1px solid var(--line, rgba(255,255,255,.3)); border-radius: 50%; background: none; color: var(--ink-dim, #aab); font: italic 700 0.72rem/1 Georgia, serif; cursor: pointer; }
.lp-info:hover, .lp-info:focus-visible { color: var(--ink, #fff); border-color: var(--accent, #fc3); outline: none; }
.lp-swatch { appearance: none; flex: none; width: 1.1rem; height: 1.1rem; padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; }
.lp-swatch::-webkit-color-swatch-wrapper { padding: 0; }
.lp-swatch::-webkit-color-swatch { border: 1px solid rgba(255,255,255,.35); border-radius: 50%; }
.lp-swatch::-moz-color-swatch { border: 1px solid rgba(255,255,255,.35); border-radius: 50%; }
.lp-pick i { flex: none; width: 0.65rem; height: 0.65rem; border-radius: 50%; }
.lp-key { margin: 0 auto 0 0; font-size: 0.85rem; line-height: 1.4; opacity: 0.85; }
.lp-key[hidden] { display: none; }
.lp-key b { color: var(--gold, #fdd205); margin-right: 0.3rem; }
.lp-star { margin-left: 0.4rem; font-style: normal; font-size: 0.85em; color: var(--gold, #fdd205); cursor: help; }
.lp-star[hidden] { display: none; }
.lp-pick.is-link { background: rgba(253, 210, 5, 0.14); box-shadow: inset 0 0 0 1px var(--gold, #fdd205); border-radius: 0.5rem; }
.lp-with { display: flex; align-items: center; gap: 0.6rem; padding: 0.55rem 1.1rem; border-top: 1px solid var(--line, rgba(255,255,255,.2)); }
.lp-with[hidden] { display: none; }
.lp-with > span { flex: none; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-dim, #aab); }
.lp-with ul { display: flex; gap: 0.4rem; margin: 0; padding: 0 0 2px; list-style: none; overflow-x: auto; scrollbar-width: thin; }
.lp-with button { appearance: none; display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.3rem 0.75rem; border: 1px solid var(--line, rgba(255,255,255,.3)); border-radius: 999px; background: none; color: var(--ink, #fff); font: inherit; font-size: 0.82rem; white-space: nowrap; cursor: pointer; }
.lp-with button:hover, .lp-with button:focus-visible { border-color: var(--accent, #fc3); outline: none; }
.lp-with button i { width: 0.55rem; height: 0.55rem; border-radius: 50%; }
.lp-with button::before { content: '+'; color: var(--accent, #fc3); font-weight: 700; }
.lp-focus { display: flex; align-items: center; gap: 0.6rem; margin-right: auto; font-size: 0.88rem; color: var(--ink-dim, #aab); cursor: pointer; user-select: none; }
.lp-focus input { position: absolute; opacity: 0; pointer-events: none; }
.lp-sw { position: relative; flex: none; width: 2.4rem; height: 1.35rem; border-radius: 999px; background: rgba(255,255,255,.18); transition: background 0.15s; }
.lp-sw::after { content: ''; position: absolute; top: 0.17rem; left: 0.17rem; width: 1.01rem; height: 1.01rem; border-radius: 50%; background: #fff; transition: transform 0.15s; }
.lp-focus input:checked + .lp-sw { background: var(--accent, #fc3); }
.lp-focus input:checked + .lp-sw::after { transform: translateX(1.05rem); background: var(--bg, #0b1620); }
.lp-focus input:focus-visible + .lp-sw { outline: 2px solid var(--ink, #fff); outline-offset: 2px; }
.lp-focus svg { flex: none; width: 1.15rem; height: 1.15rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.lp-focus .eye-on { display: none; }
.lp-focus input:checked ~ .eye-on { display: block; color: var(--accent, #fc3); }
.lp-focus input:checked ~ .eye-off { display: none; }
.lp-focus input:checked ~ span:last-child { color: var(--ink, #fff); }
.lp-main { flex: 1; min-height: 0; display: flex; }
.lp-main > .lp-body { min-width: 0; }
.bs { flex: none; width: 23rem; overflow-y: auto; padding: 0 1.1rem 0.6rem 0.8rem; border-left: 1px solid var(--line, rgba(255,255,255,.2)); }
.bs h4 { margin: 0.9rem 0 0.2rem; font-size: 0.8rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent, #fc3); }
.bs p { margin: 0.2rem 0 0.6rem; font-size: 0.78rem; color: var(--ink-dim, #aab); }
.bs ul { margin: 0; padding: 0; list-style: none; }
.bs-row { margin-bottom: 0.4rem; border: 1px solid var(--line, rgba(255,255,255,.2)); border-radius: 0.6rem; background: rgba(255, 255, 255, 0.04); }
.bs-row.is-drag { border-color: var(--accent, #fc3); background: rgba(255, 255, 255, 0.11); }
.bs-head { display: flex; align-items: center; gap: 0.45rem; padding: 0.35rem; font-size: 0.9rem; cursor: grab; user-select: none; -webkit-user-select: none; }
.is-drag .bs-head { cursor: grabbing; }
.bs-name { flex: 1; min-width: 0; }
.bs-chip { flex: none; width: 1.1rem; height: 1.1rem; border-radius: 0.3rem; border: 2px solid; }
.bs-btn { appearance: none; flex: none; display: grid; place-items: center; width: 1.8rem; height: 1.8rem; padding: 0; border: 0; border-radius: 0.4rem; background: none; color: var(--ink-dim, #aab); cursor: pointer; }
.bs-btn:hover, .bs-btn[aria-expanded="true"] { color: var(--ink, #fff); background: rgba(255, 255, 255, 0.1); }
.bs-btn svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.bs-grip { width: 1.3rem; cursor: grab; touch-action: none; }
.bs-style { display: grid; grid-template-columns: 3rem 1fr; align-items: center; gap: 0.5rem 0.6rem; padding: 0.5rem 0.7rem 0.6rem; border-top: 1px solid var(--line, rgba(255,255,255,.2)); font-size: 0.78rem; color: var(--ink-dim, #aab); }
.bs-style[hidden] { display: none; }
.bs-line { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
.bs-line button { appearance: none; padding: 0.2rem 0.55rem; border: 1px solid var(--line, rgba(255,255,255,.3)); border-radius: 999px; background: none; color: var(--ink, #fff); font: inherit; cursor: pointer; }
.bs-line button[aria-pressed="true"] { border-color: var(--accent, #fc3); background: var(--accent, #fc3); color: var(--bg, #0b1620); }
.bs-line input[type="range"] { flex: 1; min-width: 5rem; accent-color: var(--accent, #fc3); }
.bs-line output { width: 2.6rem; text-align: right; font-variant-numeric: tabular-nums; }
.lp-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.7rem; padding: 0.7rem 1.1rem; border-top: 1px solid var(--line, rgba(255,255,255,.2)); }
.lp-count { margin-right: auto; font-size: 0.85rem; color: var(--ink-dim, #aab); }
.lp-cancel { appearance: none; padding: 0.5rem 1rem; border: 0; background: none; color: var(--ink-dim, #aab); font: inherit; font-size: 0.9rem; cursor: pointer; }
.lp-cancel:hover { color: var(--ink, #fff); }
.lp-add { appearance: none; flex: none; padding: 0.5rem 1.3rem; border: 0; border-radius: 999px; background: var(--accent, #fc3); color: var(--bg, #0b1620); font: inherit; font-size: 0.9rem; font-weight: 600; cursor: pointer; }
.lp-add:disabled { opacity: 0.4; cursor: default; }
/* A phone: a card of its own, smaller. The title and the close on one line, the search under them across the width; the rows lighter, each name on one line. */
@media (max-width: 56.24rem) {
  .lp { padding: 0.5rem;  padding-bottom: calc(0.6rem + var(--ver-h, 14px) + env(safe-area-inset-bottom, 0px)); }
  .lp-card { border-radius: 1rem; max-height: 100%; }
  .lp-head { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 0.5rem 0.5rem; padding: 0.7rem 0.8rem 0.4rem; }
  .lp-head h3 { font-size: 1rem; white-space: nowrap; }
  .lp-find { grid-column: 1 / -1; grid-row: 2; max-width: none; margin: 0; padding: 0.4rem 0.8rem; font-size: 0.85rem; }
  .lp-x { grid-column: 2; grid-row: 1; width: 1.8rem; height: 1.8rem; }
  .lp-x svg { width: 14px; height: 14px; }
  .lp-body { padding: 0 0.8rem 0.4rem; }
  .lp-main { flex-direction: column; }
  .bs { width: auto; max-height: 45%; padding: 0 0.8rem 0.3rem; border-left: 0; border-bottom: 1px solid var(--line, rgba(255,255,255,.2)); order: -1; }
  .lp-body h4 { margin: 0.6rem 0 0.15rem; padding-bottom: 0.3rem; font-size: 0.7rem; }
  .lp-body h5 { margin: 0.45rem 0 0.1rem; font-size: 0.66rem; }
  .lp-pick { gap: 0.5rem; padding: 0.22rem 0.3rem; font-size: 0.82rem; }
  .lp-pick input { width: 0.9rem; height: 0.9rem; }
  .lp-pick i { width: 0.5rem; height: 0.5rem; }
  .lp-pick > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lp-info { width: 1.15rem; height: 1.15rem; font-size: 0.7rem; }
  .lp-foot { gap: 0.5rem; padding: 0.5rem 0.8rem; }
  .lp-count { font-size: 0.75rem; }
  .lp-cancel { padding: 0.4rem 0.7rem; font-size: 0.82rem; }
  .lp-add { padding: 0.42rem 1rem; font-size: 0.82rem; }
}
/* An iPad: the laptop's list at about two thirds the size, in the room the tablet gives it. */
@media (min-width: 56.25rem) and (max-width: 1304px) and (pointer: coarse) {
  .lp { padding: 0.6rem;  padding-bottom: calc(0.6rem + var(--ver-h, 14px) + env(safe-area-inset-bottom, 0px)); }
  .lp-card { width: min(60rem, 100%); max-height: min(34rem, 100%); border-radius: 0.9rem; }
  .lp-head { padding: 0.6rem 0.8rem 0.4rem; }
  .lp-head h3 { font-size: 0.9rem; }
  .lp-find { max-width: 16rem; padding: 0.3rem 0.7rem; font-size: 0.75rem; }
  .lp-x { width: 1.5rem; height: 1.5rem; }
  .lp-x svg { width: 12px; height: 12px; }
  .lp-body { grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 0 1.1rem; padding: 0 0.8rem 0.4rem; }
  .lp-body h4 { margin: 0.6rem 0 0.15rem; padding-bottom: 0.3rem; font-size: 0.62rem; }
  .lp-body h5 { margin: 0.45rem 0 0.1rem; font-size: 0.58rem; }
  .lp-pick { gap: 0.45rem; padding: 0.22rem 0.3rem; font-size: 0.72rem; }
  .lp-pick input { width: 0.8rem; height: 0.8rem; }
  .lp-pick i { width: 0.5rem; height: 0.5rem; }
  .lp-info { width: 1rem; height: 1rem; font-size: 0.6rem; }
  .lp-with { padding: 0.4rem 0.8rem; }
  .bs { width: 18rem; }
  .bs-head { font-size: 0.75rem; }
  .lp-with > span { font-size: 0.6rem; }
  .lp-with button { padding: 0.2rem 0.55rem; font-size: 0.7rem; }
  .lp-foot { gap: 0.5rem; padding: 0.5rem 0.8rem; }
  .lp-count { font-size: 0.7rem; }
  .lp-cancel { padding: 0.35rem 0.7rem; font-size: 0.75rem; }
  .lp-add { padding: 0.35rem 1rem; font-size: 0.75rem; }
}
`;

/** Puts the dialog's styles on the page, once: other dialogs (the Map's Reports) borrow its look. */
export function ensurePickerStyle() {
  if (document.getElementById('lp-style')) return;
  const st = document.createElement('style');
  st.id = 'lp-style';
  st.textContent = STYLE;
  document.head.append(st);
}

/** The list up over the page (`host`, or the body): ticks added with the button, `onAdd` told which. Layers in `on` are ticked and fixed. */
export function openLayerPicker(o: {
  layers: PickLayer[];
  on: Set<string>;
  colourOf?: (id: string) => string;
  onAdd: (ids: string[]) => void;
  /** Given, the ones in `on` can be unticked too, and the button then also tells it which were taken off (boundaries). */
  onRemove?: (ids: string[]) => void;
  /** Given, stands in a column right of the list, told what is ticked as it opens and at every tick (the boundaries' order and styles). */
  side?: { el: HTMLElement; ticked: (ids: string[]) => void };
  /** Given, a "Focus on this boundary" switch in the foot (an eye, struck through when off): dims everything outside the boundary. Changing it lights up the button; told when that is pressed (after the ticks), not before. */
  focus?: { on: boolean; onChange: (on: boolean) => void };
  /** The button's words ("Add to map"). */
  addLabel?: string;
  /** The title ("All maps"), the search box's words ("Search the maps") and what's said when none match ("No maps match."). */
  title?: string;
  findLabel?: string;
  noneLabel?: string;
  /** Whatever had the page's focus before, to give it back. */
  returnFocus?: HTMLElement | null;
  host?: HTMLElement;
  /** Given, each map gets an (i) that calls it (to open the map's documentation). */
  onInfo?: PickInfo;
  /** The maps that connect with one (the web's links): those of the maps picked are offered in a "Works well with" bar. */
  related?: (id: string) => string[];
}) {
  ensurePickerStyle();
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
    `<div class="lp-head"><h3 id="lp-title">${esc(o.title ?? 'All maps')}</h3>` +
    `<input class="lp-find" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(o.findLabel ?? 'Search the maps')}" aria-label="${esc(o.findLabel ?? 'Search the maps')}" />` +
    `<button type="button" class="lp-x" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg></button></div>` +
    `<div class="lp-main"><div class="lp-body">` +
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
                      `<label class="lp-pick${o.on.has(l.id) && !o.onRemove ? ' is-on' : ''}" data-find="${esc(bits(`${l.name} ${l.extra ?? ''} ${sec} ${chapter}`).join(' '))}"><input type="checkbox" value="${esc(l.id)}"${o.on.has(l.id) ? (o.onRemove ? ' checked' : ' checked disabled') : ''} />` +
                      `<i data-col="${esc(l.id)}" style="background:${esc(o.colourOf?.(l.id) ?? 'var(--ink-dim, #aab)')}"></i><span>${esc(l.name)}<em class="lp-star" role="img" hidden>★</em></span>${o.onInfo ? `<button type="button" class="lp-info" data-info="${esc(l.id)}" aria-label="About ${esc(l.name)}" title="About this map">i</button>` : ''}</label>`,
                  )
                  .join('') +
                `</div>`,
            )
            .join('') +
          `</section>`,
      )
      .join('') +
    `<p class="lp-none" hidden>${esc(o.noneLabel ?? 'No maps match.')}</p></div></div>` +
    (o.related && SHOW_WITH ? `<div class="lp-with" hidden><span>Works well with</span><ul></ul></div>` : '') +
    `<div class="lp-foot">` + (o.related ? `<p class="lp-key" hidden><b aria-hidden="true">★</b> Works well with the maps you’ve picked or have on</p>` : '') + (o.focus ? `<label class="lp-focus"><input type="checkbox" role="switch"${o.focus.on ? ' checked' : ''} aria-label="Focus on this boundary: dim everything outside it" /><span class="lp-sw" aria-hidden="true"></span>` +
      `<svg class="eye-on" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>` +
      `<svg class="eye-off" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>` +
      `<span>Focus on this boundary</span></label>` : '') + `<span class="lp-count" aria-live="polite"></span><button type="button" class="lp-cancel" data-x>Cancel</button>` +
    `<button type="button" class="lp-add" disabled>${esc(o.addLabel ?? 'Add to map')}</button></div></div>`;
  (o.host ?? document.body).append(el);
  const add = el.querySelector<HTMLButtonElement>('.lp-add')!, count = el.querySelector<HTMLElement>('.lp-count')!;
  const ticked = () => [...el.querySelectorAll<HTMLInputElement>('.lp-pick input:checked:not(:disabled)')].map((i) => i.value).filter((v) => !o.on.has(v));
  const dropped = () => (o.onRemove ? [...el.querySelectorAll<HTMLInputElement>('.lp-pick input:not(:checked)')].map((i) => i.value).filter((v) => o.on.has(v)) : []);
  const focusSw = el.querySelector<HTMLInputElement>('.lp-focus input');
  const focusChanged = () => !!o.focus && !!focusSw && focusSw.checked !== o.focus.on;
  if (o.side) el.querySelector('.lp-main')!.append(o.side.el);
  const sync = () => {
    o.side?.ticked([...el.querySelectorAll<HTMLInputElement>('.lp-pick input[type="checkbox"]:checked')].map((i) => i.value));
    const n = ticked().length, off = dropped().length;
    add.disabled = !n && !off && !focusChanged();
    // A star by the maps that work well with the ones picked (or already on), saying which.
    if (o.related) {
      const from = [...o.on, ...ticked()], names = new Map(o.layers.map((l) => [l.id, l.name]));
      el.querySelectorAll<HTMLInputElement>('.lp-pick input').forEach((i) => {
        const row = i.closest<HTMLElement>('.lp-pick')!, star = row.querySelector<HTMLElement>('.lp-star')!;
        const with_ = i.checked || i.disabled ? [] : from.filter((id) => names.has(id) && o.related!(id).includes(i.value));
        row.classList.toggle('is-rel', !!with_.length);
        star.hidden = !with_.length;
        star.dataset.from = with_.join(' ');
        const said = with_.length ? `Works well with ${with_.map((id) => names.get(id)).join(', ')}` : '';
        star.title = said;
        star.setAttribute('aria-label', said);
      });
      // What the stars mean, while there are any.
      el.querySelector<HTMLElement>('.lp-key')!.hidden = !el.querySelector('.lp-pick.is-rel');
    }
    // A bar of the maps that work well with the ones picked: each a pill that ticks it.
    const bar = el.querySelector<HTMLElement>('.lp-with');
    if (bar && o.related) {
      const picks = ticked(), seen = new Set<string>();
      const names = new Map(o.layers.map((l) => [l.id, l.name]));
      for (const id of picks) for (const r of o.related(id)) if (names.has(r) && !picks.includes(r) && !o.on.has(r)) seen.add(r);
      bar.hidden = !seen.size;
      bar.querySelector('ul')!.innerHTML = [...seen]
        .map((id) => `<li><button type="button" data-with="${esc(id)}"><i style="background:${esc(o.colourOf?.(id) ?? 'var(--ink-dim, #aab)')}"></i>${esc(names.get(id)!)}</button></li>`)
        .join('');
    }
    count.textContent = [n ? `${n} to add` : '', off ? `${off} to remove` : ''].filter(Boolean).join(', ');
  };
  el.addEventListener('change', (e) => {
    if (o.side?.el.contains(e.target as Node)) return;
    sync();
  });
  sync();
  // Over a star, the maps it works well with are lit.
  const light = (star: Element | null) => {
    const from = new Set((star as HTMLElement | null)?.dataset.from?.split(' '));
    el.querySelectorAll<HTMLInputElement>('.lp-pick input').forEach((i) => i.closest('.lp-pick')!.classList.toggle('is-link', from.has(i.value)));
  };
  el.addEventListener('mouseover', (e) => light((e.target as Element).closest('.lp-star')));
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
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    e.stopPropagation();
    close();
  };
  addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => {
    const t = e.target as Element;
    const w = t.closest<HTMLElement>('[data-with]');
    if (w) {
      const box = [...el.querySelectorAll<HTMLInputElement>('.lp-pick input')].find((x) => x.value === w.dataset.with);
      if (box && !box.disabled) {
        box.checked = true;
        box.closest('.lp-pick')?.scrollIntoView({ block: 'nearest' });
        sync();
      }
      return;
    }
    const i = t.closest<HTMLElement>('[data-info]');
    if (i) {
      e.preventDefault();
      o.onInfo?.(i.dataset.info!, o.layers.find((x) => x.id === i.dataset.info)?.name ?? '');
      return;
    }
    if (t === el || t.closest('[data-x]')) close();
  });
  add.addEventListener('click', () => {
    const ids = ticked(), gone = dropped(), focusNow = focusChanged() ? focusSw!.checked : null;
    close();
    if (gone.length) o.onRemove?.(gone);
    o.onAdd(ids);
    if (focusNow !== null) o.focus!.onChange(focusNow);
  });
  // Not on a touch screen: the search taking the focus would bring the keyboard up over the list.
  if (!matchMedia('(pointer: coarse)').matches) find.focus({ preventScroll: true });
  return { close, isOpen: () => el.isConnected };
}
