// In short: Typing < in a card's words (or its Interpret this layer line) lists the legend entries of the layers on the card's map to pick from, and writes the one picked as a tag, like <Freshwater>.
import { esc } from './state';

type Entry = { colour: string; label: string };
export type TagSource = () => { name: string; legend: Entry[] }[] | null;

/** Boxes whose words can hold a tag. */
const BOX = 'textarea[data-f="words"], textarea[data-f="present"], textarea[data-f="narration"], textarea[data-f="interpret"]';
/** The few characters after a < still being typed: a tag's name so far. */
const typed = (ta: HTMLTextAreaElement) => {
  const before = ta.value.slice(0, ta.selectionStart);
  const at = before.lastIndexOf('<');
  if (at < 0) return null;
  const q = before.slice(at + 1);
  return /[<>\n]/.test(q) || q.startsWith('!') || q.length > 60 ? null : { at, q };
};

/** The pick-list under any such box in `root`. `source` gives the layers on the card now (null: no card). */
export function tagPick(root: HTMLElement, source: TagSource) {
  const list = Object.assign(document.createElement('div'), { className: 'tag-pick', role: 'listbox', hidden: true });
  document.body.append(list);
  let box: HTMLTextAreaElement | null = null;
  let items: { label: string; html: string }[] = [];
  let on = 0;

  const close = () => ((list.hidden = true), (box = null));
  function light(i: number) {
    on = Math.max(0, Math.min(items.length - 1, i));
    list.querySelectorAll<HTMLElement>('.tp-opt').forEach((o, k) => o.classList.toggle('on', k === on));
    list.querySelector<HTMLElement>('.tp-opt.on')?.scrollIntoView({ block: 'nearest' });
  }
  function open(ta: HTMLTextAreaElement) {
    const t = typed(ta);
    if (!t) return close();
    box = ta;
    const layers = source();
    const q = t.q.trim().toLowerCase();
    let h = '';
    items = [];
    const entries = (layers ?? []).flatMap((l) => l.legend.map((e) => ({ ...e, layer: l.name }))).filter((e) => e.label);
    if (!entries.length) {
      h = `<p class="tp-none">${layers === null ? 'Pick a card to get legend suggestions.' : 'Add a layer to get legend suggestions.'}</p>`;
    } else {
      // The labels that start with what's typed first, then those that hold it; the same name in two layers once.
      const seen = new Set<string>();
      const found = entries.filter((e) => e.label.toLowerCase().includes(q) && !seen.has(e.label.toLowerCase()) && seen.add(e.label.toLowerCase()));
      found.sort((a, b) => Number(!a.label.toLowerCase().startsWith(q)) - Number(!b.label.toLowerCase().startsWith(q)));
      if (!found.length) h = `<p class="tp-none">No legend entry like “${esc(t.q)}”.</p>`;
      for (const e of found.slice(0, 60)) {
        items.push({ label: e.label, html: '' });
        h += `<button type="button" class="tp-opt" role="option" data-i="${items.length - 1}"><i style="background:${esc(e.colour)}"></i><span>${esc(e.label)}</span><em>${esc(e.layer)}</em></button>`;
      }
    }
    list.innerHTML = h;
    list.hidden = false;
    const r = ta.getBoundingClientRect(), w = Math.min(r.width, 360);
    list.style.width = `${w}px`;
    list.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    const under = innerHeight - r.bottom > 200 || innerHeight - r.bottom > r.top;
    list.style.maxHeight = `${Math.max(120, Math.min(240, (under ? innerHeight - r.bottom : r.top) - 16))}px`;
    list.style.top = under ? `${r.bottom + 4}px` : '';
    list.style.bottom = under ? '' : `${innerHeight - r.top + 4}px`;
    light(0);
  }
  function accept(i: number) {
    const ta = box, t = ta && typed(ta), it = items[i];
    if (!ta || !t || !it) return close();
    const to = ta.selectionStart, rest = ta.value.slice(to);
    // A > already there (typed first, or left by closing brackets) isn't doubled.
    const tail = rest.startsWith('>') ? 1 : 0;
    ta.value = `${ta.value.slice(0, t.at)}<${it.label}>${rest.slice(tail)}`;
    const caret = t.at + it.label.length + 2;
    ta.setSelectionRange(caret, caret);
    close();
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  root.addEventListener('input', (e) => {
    const ta = (e.target as Element).closest<HTMLTextAreaElement>(BOX);
    if (ta && (e as InputEvent).inputType !== undefined) open(ta);
  });
  // Moving the cursor away from the tag being typed ends the list.
  root.addEventListener('keyup', (e) => {
    const ta = (e.target as Element).closest<HTMLTextAreaElement>(BOX);
    if (ta && !list.hidden && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) open(ta);
  });
  root.addEventListener('keydown', (e) => {
    if (list.hidden || !items.length && e.key !== 'Escape') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') (e.preventDefault(), light(on + (e.key === 'ArrowDown' ? 1 : -1)));
    else if ((e.key === 'Enter' || e.key === 'Tab') && items.length) (e.preventDefault(), e.stopImmediatePropagation(), accept(on));
    else if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), close());
  }, true);
  list.addEventListener('mousedown', (e) => {
    const o = (e.target as Element).closest<HTMLElement>('.tp-opt');
    e.preventDefault(); // the box keeps its focus
    if (o) accept(Number(o.dataset.i));
  });
  root.addEventListener('focusout', () => setTimeout(() => !list.contains(document.activeElement) && close(), 120));
  root.addEventListener('scroll', close, true);
}
