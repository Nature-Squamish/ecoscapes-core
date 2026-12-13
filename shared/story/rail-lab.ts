// In short: The story bar, the whole story along the foot of the screen,
// its parts and chapters named across it, a block a card. It's the default
// way to show where you are in a story; press 1 for the old line down the
// left instead and 0 to come back (?rail=1 in the address does the same).
// Small screens keep the line.
//
// Kept apart from the page: it draws from what the page hands it (LabHost)
// and is told of changes by a 'story:at' event (the lines marked "rail lab"
// in portal/HomePage.astro).

/** A card of the story: a part's title, a chapter or a section. */
export type LabStation = {
  /** Its step in the story. */
  i: number;
  kind: 'act' | 'chapter' | 'section';
  id: string;
  name: string;
  colour: string;
  /** A part's number; 0 for one without (the Introduction). */
  no: number;
  /** Its story arc, as names: what threatens it and what protects it. Null for none. */
  arc: { press: string[]; help: string[] } | null;
};
type Pt = { name: string; kind: 'root' | 'press' | 'help' | 'back' };

/** What the Storyboard's ? opens, in two columns: the bar, said in words,
 *  with its own marks; and beside it, the card's tabs and what's under it. */
const HELP = `<dialog class="lab-help" aria-labelledby="lh-title"><div class="lh-body">
<button type="button" class="lh-close" aria-label="Close">×</button>
<div class="lh-cols"><section>
<h2 id="lh-title">The story bar</h2>
<p class="lh-lead">The bar along the bottom is the whole story at a glance, start to finish, left to right.</p>
<dl>
<dt><span class="lh-part"><i>2</i>Part name</span></dt>
<dd><b>Parts.</b> The story comes in a few parts, each with its own number, name and colour. The line over a part lights up once you reach it.</dd>
<dt><span class="lh-cells"><i class="act"></i><i class="ch gap"></i><i></i><i></i><i class="ch gap"></i><i></i></span></dt>
<dd><b>Cards.</b> Each block is one card, and its height shows its level. The tallest block opens a part, a middle one opens a chapter, and the short ones are the cards inside a chapter. Small gaps split the chapters apart.</dd>
<dt><span class="lh-cells"><i class="ch done"></i><i class="done"></i><i class="now"></i><i></i><i class="ch gap"></i></span></dt>
<dd><b>Where you are.</b> The white block is the card you're on. Blocks in colour are behind you; faint ones are still ahead. The count on the right says how far through you are.</dd>
<dt><span class="lh-dots"><i class="press"></i><i class="press"></i><i class="help"></i></span></dt>
<dd><b>Story arcs.</b> Some cards open a short side story: what <span class="lh-press">threatens</span> the place and what <span class="lh-protect">protects</span> it. While you follow one, its stops sit just above the bar. Press × to come back to where you left off.</dd>
<dt><span class="lh-look"><svg viewBox="0 0 60 24" aria-hidden="true"><path d="M2 12 H40"/><circle class="ring" cx="48" cy="12" r="7"/><circle class="pin" cx="48" cy="12" r="2.5"/></svg></span></dt>
<dd><b>Closer looks.</b> Some cards list a few places or species to look at more closely. They aren't on the bar: they live inside their card. Pick one and the map flies there, its words beside the card with a line to its spot on the map. Put it away and just a ring is left on the map; click the ring to bring it back.</dd>
</dl>
<p class="lh-tip">Point at any block to see its name, chapter and section, and click it to go straight there.</p>
</section><section>
<h2>On and under the card</h2>
<p class="lh-lead">The story card on the left, and what sits under it.</p>
<dl>
<dt><span class="lh-tabs"><i class="on">Story</i><i>Legend</i><i>Chart</i></span></dt>
<dd><b>The card's tabs.</b> Along the top of each card. <b>Story</b> is the card's words. <b>Legend</b> shows what the map's colours mean, every one of them. <b>Chart</b>, on cards that have one, shows how much of the area each colour covers; click a bar to pick that class out on the map.</dd>
<dt><span class="lh-under"><i class="map"><b></b></i><i class="key"><b></b><b></b><b></b></i></span></dt>
<dd><b>Under the card.</b> On the left, a small map of where you're looking. Its buttons take you back to Squamish if you're lost, keep the map facing north, or follow the camera. On the right, <b>What's here</b>: click anywhere on the map and a small marker drops there, with what each of the map's layers holds at that spot.</dd>
</dl>
</section></div>
</div></dialog>`;
/** The arc being followed: the card it left from, its stops, the one showing. */
export type LabArc = { from: number; k: number; name: string; pts: Pt[] };
export type LabHost = {
  stations: LabStation[];
  /** The step showing (-1 before the story, past the last at its end). */
  current: () => number;
  arc: () => LabArc | null;
  /** To a card, off any arc. */
  go: (i: number) => void;
  arcAt: (k: number) => void;
  endArc: () => void;
  /** Help?: the page's help tour (shared/lib/help-tour.ts), where it has
   *  one; else the bar's own words on how it works. */
  help?: () => void;
};

/** Keys 0 and 1: the bar, the line. */
const NAMES = ['Story bar', 'The line down the left'];
// A new name: under the old one, 1 meant the bar.
const STORE = 'ecoscapes:story-rail';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function railLab(host: LabHost) {
  const S = host.stations, n = S.length;
  if (!n) return;
  /** Where each part starts along the cards, and each card's part and chapter. */
  const acts = S.flatMap((s, k) => (s.kind === 'act' ? [k] : []));
  const partOf = (k: number) => acts.findLast((a) => a <= k) ?? -1;
  const chapterOf = (k: number) => {
    if (S[k].kind !== 'section') return -1;
    for (let j = k - 1; j >= 0 && S[j].kind !== 'act'; j--) if (S[j].kind === 'chapter') return j;
    return -1;
  };
  const partName = (k: number) => {
    const a = S[partOf(k)];
    return !a ? '' : a.no ? `Part ${a.no} · ${a.name}` : a.name;
  };
  /** A card's place in its part, as on its card: "Chapter 3 · Section 4"
   *  (the Introduction's cards, unnumbered, have none). */
  const placeOf = (k: number) => {
    const a = partOf(k);
    if (a < 0 || !S[a].no || S[k].kind === 'act') return '';
    const ch = S[k].kind === 'chapter' ? k : chapterOf(k);
    if (ch < 0) return '';
    const out = [`Chapter ${S.slice(a + 1, ch + 1).filter((x) => x.kind === 'chapter').length}`];
    if (S[k].kind === 'section') out.push(`Section ${S.slice(ch + 1, k + 1).filter((x) => x.kind === 'section').length}`);
    return out.join(' · ');
  };
  /** The story's shape: each part, its title card, and its chapters with their sections. */
  const parts = acts.map((a, j) => {
    const end = acts[j + 1] ?? n;
    const chapters: { k: number; cards: number[] }[] = [];
    for (let k = a + 1; k < end; k++) S[k].kind === 'chapter' || !chapters.length ? chapters.push({ k, cards: [k] }) : chapters.at(-1)!.cards.push(k);
    return { a, end, chapters };
  });
  /** The card showing: the last at or before the step the page is on. */
  const cardAt = () => S.findLastIndex((s) => s.i <= host.current());
  const state = (k: number, at: number) => (k === at ? ' now' : k < at ? ' done' : '');
  const arcTag = (s: LabStation) => (s.arc ? `<span class="lab-tag" aria-hidden="true"><i class="press">${s.arc.press.length}</i><i class="help">${s.arc.help.length}</i></span>` : '');
  const arcWords = (s: LabStation) => (s.arc ? `Story arc: ${s.arc.press.length} ${s.arc.press.length === 1 ? 'threat' : 'threats'}, ${s.arc.help.length} ${s.arc.help.length === 1 ? 'protection' : 'protections'}` : '');

  const root = document.createElement('div');
  root.className = 'rail-lab';
  root.innerHTML = '<div class="lab-view"></div><div class="lab-flag" hidden></div><div class="lab-toast" hidden role="status"></div>' + HELP;
  document.body.append(root);
  const view = root.querySelector<HTMLElement>('.lab-view')!;
  const flag = root.querySelector<HTMLElement>('.lab-flag')!;
  const toast = root.querySelector<HTMLElement>('.lab-toast')!;
  const help = root.querySelector<HTMLDialogElement>('.lab-help')!;
  // While the help is up, the keys and the wheel are its, not the story's.
  const hold = (e: Event) => help.open && !(e instanceof KeyboardEvent && /^(Escape|Tab|Enter| )$/.test(e.key)) && e.stopImmediatePropagation();
  addEventListener('keydown', hold, true);
  addEventListener('wheel', hold, { capture: true, passive: true });
  help.addEventListener('click', (e) => (e.target === help || (e.target as Element).closest('.lh-close')) && help.close());

  /** The bar showing (not on a small screen, or with the line chosen). */
  let bar = false;

  // ---- The Storyboard ------------------------------------------------------------------
  // The whole story along the foot of the screen, read left to right: a band a
  // part with its number and name, under it a block a card, as tall as its
  // level (part, chapter, card), its chapters split by gaps. The chapters' names come up by the pointer. Nothing slides or opens;
  // what's lit is done.
  function storyboard(at: number, arc: LabArc | null) {
    const here = S[Math.max(0, at)], partNow = partOf(Math.max(0, at)), chNow = S[Math.max(0, at)].kind === 'chapter' ? at : chapterOf(Math.max(0, at));
    const cell = (k: number) => `<a class="sb-cell ${S[k].kind}${state(k, at)}" href="#${esc(S[k].id)}" data-k="${k}" aria-label="${esc(S[k].name)}"${k === at ? ' aria-current="step"' : ''}></a>`;
    const dots = (kind: Pt['kind'], label: string) => {
      const list = arc!.pts.flatMap((p, k) => (p.kind === kind ? [`<button type="button" class="sa-dot ${p.kind}${state(k, arc!.k)}" data-arc-k="${k}" aria-label="${esc(p.name)}"${k === arc!.k ? ' aria-current="step"' : ''}></button>`] : []));
      return list.length ? `<span class="sa-g ${kind}"><em>${label}</em><span>${list.join('')}</span></span>` : '';
    };
    return (
      (arc
        ? `<div class="lab-sarc lab-panel"><span class="sa-title">Story arc · ${esc(arc.name)}<b>${esc(arc.pts[arc.k].kind === 'back' ? `Back to ${arc.name}` : arc.pts[arc.k].name)}</b></span><div class="sa-dots" role="group" aria-label="This story arc">${dots('root', 'The idea')}${dots('press', 'Threats')}${dots('help', 'Protections')}${dots('back', 'Back')}</div><button type="button" class="lab-end" title="Back to the story" aria-label="Back to the story">×</button><i class="sa-stem" aria-hidden="true"></i></div>`
        : '') +
      `<nav class="lab-sboard lab-panel${arc ? ' on-arc' : ''}" style="--c:${here.colour}" aria-label="The story, card by card">` +
      parts
        .map(
          (p) =>
            `<div class="sb-part${p.a === partNow ? ' here' : ''}${p.end <= at ? ' done' : ''}" style="flex:${p.end - p.a};--c:${S[p.a].colour}">` +
            `<a class="sb-pname" href="#${esc(S[p.a].id)}" data-k="${p.a}">${S[p.a].no ? `<i>${S[p.a].no}</i>` : ''}<span>${esc(S[p.a].name)}</span></a>` +
            '<div class="sb-groups">' +
            `<div class="sb-g title" style="flex:1"><div class="sb-cells">${cell(p.a)}</div></div>` +
            p.chapters.map((c) => `<div class="sb-g${c.k === chNow ? ' here' : ''}" style="flex:${c.cards.length}"><div class="sb-cells">${c.cards.map(cell).join('')}</div></div>`).join('') +
            '</div></div>',
        )
        .join('') +
      `<div class="sb-end"><button type="button" class="sb-help" title="How this bar and the cards work" aria-haspopup="dialog">Quick Start Guide</button><span class="sb-count"><b>${Math.max(0, at) + 1}</b> of ${n}</span></div>` +
      '</nav>'
    );
  }

  // ---- Drawing, and what's pressed ------------------------------------------------------
  function render() {
    // Its styles key off these (rail-lab.css).
    document.body.classList.toggle('rail-alt', bar);
    document.body.classList.toggle('rail-1', bar);
    flag.hidden = true;
    if (!bar) return void (view.innerHTML = '');
    const at = cardAt(), arc = host.arc();
    view.innerHTML = storyboard(at, arc);
    if (arc) {
      // The arc's panel over the card it left from, a stem down to it.
      const box = view.querySelector<HTMLElement>('.lab-sarc')!, cell = view.querySelector<HTMLElement>(`.sb-cell[data-k="${S.findLastIndex((s) => s.i <= arc.from)}"]`);
      if (cell) {
        const c = cell.getBoundingClientRect(), x = c.left + c.width / 2, w = box.offsetWidth;
        const left = clamp(x - w / 2, 16, innerWidth - w - 16);
        box.style.left = `${left}px`;
        box.style.setProperty('--tx', `${clamp(x - left, 14, w - 14)}px`);
      }
    }
  }
  /** The name over a block of the Storyboard: its part, its chapter, its arc. */
  /** The cell the flag was last drawn for: the pointer moving within one
   *  cell (every pointermove) changes nothing, so draws nothing. */
  let flagFor: HTMLElement | null = null;
  function showFlag(a: HTMLElement | null) {
    if (a && a === flagFor && !flag.hidden) return;
    flagFor = a;
    if (!a) return void (flag.hidden = true);
    const k = Number(a.dataset.k), s = S[k], ch = chapterOf(k);
    flag.style.setProperty('--c', s.colour);
    const place = placeOf(k);
    flag.innerHTML = `<small>${esc(partName(k))}</small>` + (place ? `<i class="lf-place">${esc(place)}</i>` : '') + `<b>${esc(s.name)}</b>` + (ch >= 0 ? `<span>in ${esc(S[ch].name)}</span>` : '') + (s.arc ? `<em>${arcTag(s)}${esc(arcWords(s))}</em>` : '');
    flag.hidden = false;
    const r = a.getBoundingClientRect(), w = flag.offsetWidth, top = view.querySelector<HTMLElement>('.lab-sarc, .lab-sboard')!.getBoundingClientRect().top;
    flag.style.left = `${clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8)}px`;
    flag.style.top = `${top - flag.offsetHeight - 8}px`;
  }
  root.addEventListener('click', (e) => {
    const t = e.target as Element;
    const arcK = t.closest<HTMLElement>('[data-arc-k]');
    if (arcK) return host.arcAt(Number(arcK.dataset.arcK));
    if (t.closest('.lab-end')) return host.endArc();
    if (t.closest('.sb-help')) return (showFlag(null), host.help ? host.help() : help.showModal());
    const a = t.closest<HTMLElement>('a[data-k]');
    if (a) {
      e.preventDefault();
      const i = S[Number(a.dataset.k)].i;
      if (host.arc() || i !== host.current()) host.go(i);
    }
  });
  root.addEventListener('pointermove', (e) => bar && showFlag((e.target as Element).closest<HTMLElement>('.sb-cell')));
  root.addEventListener('pointerleave', () => showFlag(null));
  root.addEventListener('focusin', (e) => bar && showFlag((e.target as Element).closest<HTMLElement>('.sb-cell')));
  root.addEventListener('focusout', () => showFlag(null));

  // ---- Which one ------------------------------------------------------------------------
  const wide = matchMedia('(min-width: 901px)');
  /** The key chosen: 0 the bar, 1 the line. */
  let wanted = 0, toastTimer = 0;
  function set(m: number, say = true) {
    wanted = m;
    // A small screen keeps the line: the bar isn't drawn for one yet.
    bar = wide.matches && m === 0;
    try { localStorage.setItem(STORE, String(m)); } catch {}
    render();
    // The page lays itself out again round it (the cards' place, the old line's).
    dispatchEvent(new Event('resize'));
    if (!say) return;
    toast.innerHTML = `<b>${m}</b>${esc(NAMES[m])}<span>${wide.matches ? 'Press 0 or 1 to switch' : 'Needs a wider screen'}</span>`;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toast.hidden = true), 2600);
  }
  wide.addEventListener('change', () => set(wanted, false));
  addEventListener('keydown', (e: KeyboardEvent) => {
    if (!/^[01]$/.test(e.key) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if ((e.target as Element).closest?.('input, textarea, select, [contenteditable]')) return;
    set(Number(e.key));
  });
  // The page says when the card or the arc's stop has changed.
  addEventListener('story:at', render);
  let resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => bar && render(), 120);
  });
  const asked = new URLSearchParams(location.search).get('rail');
  let saved = 0;
  try { saved = Number(localStorage.getItem(STORE)) || 0; } catch {}
  set(asked !== null && /^[01]$/.test(asked) ? Number(asked) : saved, false);
}
