// In short: The director's one pop-up, opened by a button: a list to pick
// from (a layer, its colours, a card to add, a problem to go to), with a
// search box where the list is long. Arrow keys and Enter pick; Escape, or a
// click anywhere else, closes it.
import { esc } from './state';

export type Opt = { value: string; html: string; find?: string; cur?: boolean; off?: string };
export type Group = { title?: string; opts: Opt[] };

export function createPop(el: HTMLElement) {
  let anchor: HTMLElement | null = null;
  let pick: ((v: string) => void) | null = null;

  /** Under its button, or over it where there's more room there; never off the screen. */
  function place() {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth;
    const below = innerHeight - r.bottom - 14, above = r.top - 14;
    el.style.maxHeight = '';
    const want = Math.min(el.offsetHeight, 520);
    const under = below >= want || below >= above;
    el.style.maxHeight = `${Math.max(160, Math.min(want, under ? below : above))}px`;
    const h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`;
    el.style.top = `${under ? r.bottom + 6 : Math.max(8, r.top - h - 6)}px`;
  }
  function close() {
    el.hidden = true;
    anchor?.setAttribute('aria-expanded', 'false');
    anchor = null;
    pick = null;
  }
  const opts = () => [...el.querySelectorAll<HTMLButtonElement>('.opt:not([hidden]):not(.no)')];
  function light(b: HTMLButtonElement | undefined) {
    el.querySelectorAll('.opt.on').forEach((x) => x.classList.remove('on'));
    if (b) (b.classList.add('on'), b.scrollIntoView({ block: 'nearest' }));
  }
  /** Opened under `at` with these groups; `search` puts a box over them. */
  function open(at: HTMLElement, groups: Group[], on: (v: string) => void, o: { search?: string; width?: number; empty?: string } = {}) {
    if (anchor === at) return close();
    close();
    anchor = at;
    pick = on;
    at.setAttribute('aria-expanded', 'true');
    el.style.width = `${o.width ?? 340}px`;
    el.innerHTML =
      (o.search ? `<div class="p-head"><input type="search" placeholder="${esc(o.search)}" aria-label="${esc(o.search)}" /></div>` : '') +
      '<div class="p-list" role="listbox">' +
      (groups.some((g) => g.opts.length)
        ? groups
            .filter((g) => g.opts.length)
            .map((g) => `<div class="p-group">${g.title ? `<h4>${esc(g.title)}</h4>` : ''}${g.opts.map((x) => `<button type="button" role="option" class="opt${x.cur ? ' cur' : ''}${x.off ? ' no' : ''}" data-v="${esc(x.value)}" data-find="${esc((x.find ?? '').toLowerCase())}"${x.off ? ` title="${esc(x.off)}" aria-disabled="true"` : ''}>${x.html}</button>`).join('')}</div>`)
            .join('')
        : `<p class="none">${esc(o.empty ?? 'Nothing here.')}</p>`) +
      '</div>';
    el.hidden = false;
    place();
    const box = el.querySelector<HTMLInputElement>('.p-head input');
    if (box) box.focus();
    light(el.querySelector<HTMLButtonElement>('.opt.cur') ?? undefined);
  }
  el.addEventListener('input', (e) => {
    const q = (e.target as HTMLInputElement).value.trim().toLowerCase();
    el.querySelectorAll<HTMLElement>('.p-group').forEach((g) => {
      let any = false;
      g.querySelectorAll<HTMLElement>('.opt').forEach((b) => (any = !(b.hidden = !!q && !b.dataset.find!.includes(q)) || any));
      g.hidden = !any;
    });
    light(opts()[0]);
  });
  el.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.opt');
    if (!b || b.classList.contains('no') || !pick) return;
    const f = pick;
    close();
    f(b.dataset.v!);
  });
  el.addEventListener('keydown', (e) => {
    const all = opts(), k = all.findIndex((b) => b.classList.contains('on'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      light(all[Math.max(0, Math.min(all.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))]);
    }
    if (e.key === 'Enter' && all[k]) (e.preventDefault(), all[k].click());
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.hidden) (e.stopPropagation(), anchor?.focus(), close());
  }, true);
  addEventListener('pointerdown', (e) => {
    if (el.hidden || el.contains(e.target as Node) || anchor?.contains(e.target as Node)) return;
    close();
  }, true);
  addEventListener('resize', place);
  return { open, close, isOpen: () => !el.hidden };
}
export type Pop = ReturnType<typeof createPop>;
