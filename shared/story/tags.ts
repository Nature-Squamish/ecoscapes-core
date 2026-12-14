// In short: Legend tags in a story's words: <Freshwater> becomes a small box in that legend entry's colour, with its entry shown on hover and the colour picked out on the map when clicked.
/** A story's words can name a colour from the map's legend between < and >,
 *  so a reader knows what to look for: <Freshwater>, or <land-cover:Freshwater> to say which layer. parse.ts writes each as
 *  a `.lg-tag` with its name; this fills in the colour from the legend of the
 *  layers the card's map has (the first layer, from the top, with an entry of
 *  that name), shows the entry as a tip on hover or focus, and on a click
 *  asks the page to pick that colour out on the map (and a second click to
 *  put it back). A name no layer has is left as typed, in its brackets. */

/** A layer's key as the map draws it: its name and each entry's colour and label. */
export type TagLayer = { id: string; name: string; legend: { colour: string; label: string }[];
  /** Its parts always show together (a streamed layer): the box names the colour but can't pick it out. */
  together?: boolean };
export type TagHost = {
  /** The layers a tag's words are read against, top of the map first: the card's own, or what the map is showing. */
  layersFor(tag: Element): TagLayer[];
  /** Pick a layer's key entry out on the map, or put the map back (k null). */
  pick(layer: string, k: number | null): void;
  /** What's picked out now. */
  picked(): { id: string; k: number } | null;
};

/** The same name however it's cased, spaced or punctuated: <wetland> finds "Wetland". */
export const tagKey = (s: string) => s.normalize('NFKD').toLowerCase().replace(/&amp;/g, '&').replace(/[_\s]+/g, ' ').trim();

/** The entry a tag names, in the first of `layers` that has one. */
export function findEntry(name: string, layers: TagLayer[]) {
  const want = tagKey(name);
  for (const l of layers) {
    const k = l.legend.findIndex((e) => tagKey(e.label) === want);
    if (k >= 0) return { layer: l, k, entry: l.legend[k] };
  }
  // <land-cover:Freshwater>: the layer (its id or its name) named first, then its entry.
  const [from, ...rest] = want.split(':');
  if (!rest.length) return null;
  const entry = rest.join(':').trim();
  const l = layers.find((x) => tagKey(x.id) === from.trim() || tagKey(x.name) === from.trim());
  const k = l ? l.legend.findIndex((e) => tagKey(e.label) === entry) : -1;
  return l && k >= 0 ? { layer: l, k, entry: l.legend[k] } : null;
}

export function wireTags(host: TagHost) {
  let tip: HTMLElement | null = null;
  const tipEl = () => (tip ??= Object.assign(document.body.appendChild(document.createElement('div')), { className: 'lg-tip', role: 'tooltip', hidden: true }));
  const showTip = (t: HTMLElement) => {
    const el = tipEl();
    el.innerHTML = `<i style="background:${t.dataset.colour}"></i><span><b></b><em></em></span>`;
    el.querySelector('b')!.textContent = t.dataset.label ?? '';
    el.querySelector('em')!.textContent = t.dataset.layerName ?? '';
    el.hidden = false;
    const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    el.style.top = `${r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8}px`;
  };
  const hideTip = () => tip && (tip.hidden = true);

  /** Tags not yet read, in `root`: coloured where a layer has the entry. */
  function resolve(root: ParentNode = document) {
    for (const t of root.querySelectorAll<HTMLElement>('.lg-tag:not([data-ok])')) {
      const found = findEntry(t.dataset.tag ?? '', host.layersFor(t));
      if (!found) continue;
      const { layer, k, entry } = found;
      t.dataset.ok = '1';
      Object.assign(t.dataset, { layer: layer.id, k: String(k), colour: entry.colour, label: entry.label, layerName: layer.name });
      if (layer.together) t.dataset.together = '1';
      else {
        t.tabIndex = 0;
        t.setAttribute('role', 'button');
        t.setAttribute('aria-pressed', 'false');
        t.setAttribute('aria-label', `${entry.label}, ${layer.name}. Show only this colour on the map.`);
      }
      const sw = document.createElement('i');
      sw.className = 'lg-sw';
      sw.style.background = entry.colour;
      t.prepend(sw);
    }
    mark();
  }
  /** Which tags are the one picked out. */
  function mark() {
    const p = host.picked();
    for (const t of document.querySelectorAll<HTMLElement>('.lg-tag[data-ok]:not([data-together])'))
      t.setAttribute('aria-pressed', String(!!p && t.dataset.layer === p.id && Number(t.dataset.k) === p.k));
  }
  /** Tags read again: the map under a card has changed, so what they name may have. */
  function again() {
    for (const t of document.querySelectorAll<HTMLElement>('.lg-tag[data-ok]')) {
      t.querySelector('.lg-sw')?.remove();
      for (const a of ['ok', 'layer', 'k', 'colour', 'label', 'layerName', 'together']) delete t.dataset[a];
      t.removeAttribute('tabindex'), t.removeAttribute('role'), t.removeAttribute('aria-pressed'), t.removeAttribute('aria-label');
    }
    resolve();
  }

  const press = (t: HTMLElement) => {
    const id = t.dataset.layer!, k = Number(t.dataset.k), p = host.picked();
    host.pick(id, p && p.id === id && p.k === k ? null : k);
    mark();
  };
  document.addEventListener('click', (e) => {
    const t = (e.target as Element).closest<HTMLElement>('.lg-tag[data-ok]:not([data-together])');
    if (t) press(t);
  });
  document.addEventListener('keydown', (e) => {
    const t = (e.target as Element).closest?.<HTMLElement>('.lg-tag[data-ok]:not([data-together])');
    if (t && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), press(t));
  });
  document.addEventListener('mouseover', (e) => {
    const t = (e.target as Element).closest?.<HTMLElement>('.lg-tag[data-ok]');
    if (t) showTip(t);
  });
  document.addEventListener('mouseout', (e) => {
    if ((e.target as Element).closest?.('.lg-tag[data-ok]')) hideTip();
  });
  document.addEventListener('focusin', (e) => {
    const t = (e.target as Element).closest?.<HTMLElement>('.lg-tag[data-ok]');
    if (t) showTip(t);
  });
  document.addEventListener('focusout', hideTip);
  // Words arrive after the page does (a closer look opened, the director's draft): each batch read as it comes.
  let soon = 0;
  new MutationObserver((muts) => {
    if (muts.every((m) => [...m.addedNodes].every((n) => !(n instanceof Element) || (!n.matches('.lg-tag, :has(.lg-tag)') && !n.closest('.lg-tag'))))) return;
    clearTimeout(soon);
    soon = window.setTimeout(() => resolve(), 30);
  }).observe(document.body, { childList: true, subtree: true });
  resolve();
  return { resolve, again, mark };
}
