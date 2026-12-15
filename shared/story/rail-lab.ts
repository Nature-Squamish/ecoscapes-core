// In short: The story bar, the whole story along the foot of the screen: the
// card's name, a line a card with each part named under its stretch, and all
// its chapters in a list. It's the default way to show where you are in a story; press 1 for the old line down the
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
  /** The references of the card at step `i` (reference:), as HTML, a line each. */
  refs: (i: number) => string[];
  /** The map's credits (its attribution), as HTML. */
  credits: () => string;
  /** Quick Start Guide: the page's help tour (shared/lib/help-tour.ts). */
  help: () => void;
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
  root.innerHTML = '<div class="lab-view"></div><div class="lab-flag" hidden></div><div class="lab-toast" hidden role="status"></div>';
  document.body.append(root);
  const view = root.querySelector<HTMLElement>('.lab-view')!;
  const flag = root.querySelector<HTMLElement>('.lab-flag')!;
  const toast = root.querySelector<HTMLElement>('.lab-toast')!;
  /** The bar showing (not on a small screen, or with the line chosen). */
  let bar = false;

  // ---- The Storyboard ------------------------------------------------------------------
  // The whole story along the foot of the screen, read left to right: the card's
  // name, then a line a card, all one size, each part's name under its stretch.
  // Lit is done; red is where you are, filling as its narration plays (--played,
  // read-view.ts). All chapters lists every card by name, indented by level.
  /** The list of chapters open. */
  let listOpen = false;
  /** The card's references open (in the same place, so one or the other). */
  let refsOpen = false;
  /** The credits open (the same place again). */
  let creditsOpen = false;
  function creditsList(at: number) {
    return (
      `<div class="lab-list lab-refs lab-panel" id="lab-credits" role="group" aria-label="Credits" style="--c:${S[Math.max(0, at)].colour}">` +
      `<strong>Credits</strong><small>The map and its data</small><p>${host.credits() || 'Nature Squamish'}</p></div>`
    );
  }
  function refsList(at: number) {
    const here = S[Math.max(0, at)], found = host.refs(here.i);
    return (
      `<div class="lab-list lab-refs lab-panel" id="lab-refs" role="group" aria-label="References" style="--c:${here.colour}">` +
      `<strong>References</strong><small>${esc(here.name)}</small>` +
      (found.length ? `<ul>${found.map((r) => `<li>${r}</li>`).join('')}</ul>` : '<p>This card has none.</p>') +
      '</div>'
    );
  }
  function chapterList(at: number) {
    return (
      `<div class="lab-list lab-panel" id="lab-list" role="group" aria-label="All chapters" style="--c:${S[Math.max(0, at)].colour}">` +
      parts
        .map(
          (p) =>
            `<div class="sl-part" style="--c:${S[p.a].colour}">` +
            S.slice(p.a, p.end)
              .map((s, j) => {
                const k = p.a + j;
                return `<a class="sl-${s.kind}${state(k, at)}" href="#${esc(s.id)}" data-k="${k}"${k === at ? ' aria-current="step"' : ''}><span>${esc(s.name)}</span></a>`;
              })
              .join('') +
            '</div>',
        )
        .join('') +
      '</div>'
    );
  }
  function storyboard(at: number, arc: LabArc | null) {
    const now = Math.max(0, at), here = S[now], partNow = partOf(now);
    const cell = (k: number) => `<a class="sb-cell${state(k, at)}" href="#${esc(S[k].id)}" data-k="${k}" aria-label="${esc(S[k].name)}"${k === at ? ' aria-current="step"' : ''}></a>`;
    const dots = (kind: Pt['kind'], label: string) => {
      const list = arc!.pts.flatMap((p, k) => (p.kind === kind ? [`<button type="button" class="sa-dot ${p.kind}${state(k, arc!.k)}" data-arc-k="${k}" aria-label="${esc(p.name)}"${k === arc!.k ? ' aria-current="step"' : ''}></button>`] : []));
      return list.length ? `<span class="sa-g ${kind}"><em>${label}</em><span>${list.join('')}</span></span>` : '';
    };
    return (
      (arc
        ? `<div class="lab-sarc lab-panel"><span class="sa-title">Story arc · ${esc(arc.name)}<b>${esc(arc.pts[arc.k].kind === 'back' ? `Back to ${arc.name}` : arc.pts[arc.k].name)}</b></span><div class="sa-dots" role="group" aria-label="This story arc">${dots('root', 'The idea')}${dots('press', 'Threats')}${dots('help', 'Protections')}${dots('back', 'Back')}</div><button type="button" class="lab-end" title="Back to the story" aria-label="Back to the story">×</button><i class="sa-stem" aria-hidden="true"></i></div>`
        : '') +
      (listOpen ? chapterList(at) : '') +
      (refsOpen ? refsList(at) : '') +
      (creditsOpen ? creditsList(at) : '') +
      `<nav class="lab-sboard lab-panel${arc ? ' on-arc' : ''}" style="--c:${here.colour}" aria-label="The story, card by card">` +
      `<div class="sb-top"><p class="sb-title"><b>${esc(here.name)}</b><span>· ${now + 1} of ${n}</span></p>` +
      `<button type="button" class="sb-credit" aria-expanded="${creditsOpen}" aria-controls="lab-credits" aria-label="Credits" title="Credits"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg></button>` +
      `<button type="button" class="sb-all" aria-expanded="${listOpen}" aria-controls="lab-list">All chapters</button>` +
      `<button type="button" class="sb-refs" aria-expanded="${refsOpen}" aria-controls="lab-refs">References${(() => { const c = host.refs(here.i).length; return c ? ` <b>${c}</b>` : ''; })()}</button>` +
      // The way back to the welcome, where the story has one (the page's own link hides while this is up).
      (document.querySelector('.story-welcome') ? '<a class="sb-home" href="#welcome">Back to welcome page</a>' : '') +
      '<button type="button" class="sb-help" title="A short tour of the screen" aria-haspopup="dialog">Quick Start Guide</button></div>' +
      '<div class="sb-parts">' +
      parts
        .map(
          (p) =>
            `<div class="sb-part${p.a === partNow ? ' here' : ''}" style="flex:${p.end - p.a};--c:${S[p.a].colour}">` +
            `<div class="sb-cells">${Array.from({ length: p.end - p.a }, (_, j) => cell(p.a + j)).join('')}</div>` +
            `<a class="sb-pname" href="#${esc(S[p.a].id)}" data-k="${p.a}">${esc(S[p.a].name)}</a>` +
            '</div>',
        )
        .join('') +
      '</div></nav>'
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
    if (t.closest('.sb-help')) return (showFlag(null), showList(false), showRefs(false), showCredits(false), host.help());
    if (t.closest('.sb-all')) return (showRefs(false), showCredits(false), showList(!listOpen));
    if (t.closest('.sb-refs')) return (showList(false), showCredits(false), showRefs(!refsOpen));
    if (t.closest('.sb-credit')) return (showList(false), showRefs(false), showCredits(!creditsOpen));
    const a = t.closest<HTMLElement>('a[data-k]');
    if (a) {
      e.preventDefault();
      showList(false);
      const i = S[Number(a.dataset.k)].i;
      if (host.arc() || i !== host.current()) host.go(i);
    }
  });
  function showList(open: boolean) {
    if (listOpen === open) return;
    listOpen = open;
    showFlag(null);
    render();
    view.querySelector<HTMLElement>(open ? '.lab-list .now, .lab-list a' : '.sb-all')?.focus({ preventScroll: open });
    if (open) view.querySelector('.lab-list .now')?.scrollIntoView({ block: 'nearest' });
  }
  function showRefs(open: boolean) {
    if (refsOpen === open) return;
    refsOpen = open;
    showFlag(null);
    render();
    view.querySelector<HTMLElement>(open ? '.lab-refs a, .lab-refs' : '.sb-refs')?.focus({ preventScroll: true });
  }
  function showCredits(open: boolean) {
    if (creditsOpen === open) return;
    creditsOpen = open;
    showFlag(null);
    render();
    view.querySelector<HTMLElement>(open ? '.lab-refs' : '.sb-credit')?.focus({ preventScroll: true });
  }
  // Put away by Escape (before the story hears it) or a press elsewhere.
  addEventListener('keydown', (e) => (listOpen || refsOpen || creditsOpen) && e.key === 'Escape' && (e.stopImmediatePropagation(), showList(false), showRefs(false), showCredits(false)), true);
  addEventListener('pointerdown', (e) => {
    if ((listOpen || refsOpen || creditsOpen) && !(e.target as Element).closest('.lab-list, .sb-all, .sb-refs, .sb-credit')) (showList(false), showRefs(false), showCredits(false));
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
  addEventListener('story:at', () => ((listOpen = false), (refsOpen = false), (creditsOpen = false), render()));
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
