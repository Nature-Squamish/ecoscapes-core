// In short: The story's cards down the left of the director, in order and
// nested as the story has them: click one to pick it (and go to it), fold
// a part or chapter away, drag one (with the cards under it) to a new
// place, ↑ ↓ to move through them. A dot marks a card with something to
// fix, and the card the story is showing.
import * as B from './lib/build';
import { partColour } from '../shared/story/parse';
import { bool, isOpening, kindName, stepLine } from './form';
import { esc, store } from './state';

export type TreeCtx = {
  cards(): B.Card[];
  sel(): number;
  pick(n: number): void;
  lines(): string[];
  /** The line of the card the story's showing. */
  shownLine(): number;
  bad(c: B.Card): boolean;
  /** Its narration clip is out of date, or gone. */
  stale(c: B.Card): boolean;
  /** A card (and those under it) moved in the file: the change, and where its heading lands. */
  moved(m: { change: import('./lib/build').Change; head: number }): void;
  note(html: string): void;
};

const PART_COLOURS = ['#FDD205', '#8FAD3D', '#8AC3C7'];
const CHEV = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** Lucide "volume-2" (ISC licence). */
const SPEAKER = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="Clip out of date"><path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/></svg>';
const SHORT: Record<B.Kind, string> = { part: '', chapter: '', section: '', look: 'look', pinned: 'pin' };

export function createTree(el: HTMLElement, x: TreeCtx) {
  const FOLDED = 'ecoscapes-director-folded';
  const folded = new Set<string>(store.get<string[]>(FOLDED, []));
  // Each card's cards above it, worked out once for each reading of the file
  // (a new list of cards), not once a card each time it's asked.
  let upsOf: { cards: B.Card[]; ups: B.Card[][]; keys: string[] } | null = null;
  const ups = () => {
    const cards = x.cards();
    if (upsOf?.cards !== cards) {
      const ups = B.ancestors(cards);
      upsOf = { cards, ups, keys: cards.map((c, n) => [...ups[n].map((up) => up.name), `${c.kind}|${c.name}`].join(' › ')) };
    }
    return upsOf;
  };
  // By its place as well as its name (the cards it sits under), so two
  // sections both called "Introduction" fold apart.
  const key = (c: B.Card) => {
    const u = ups();
    if (u.cards[c.n] === c) return u.keys[c.n];
    return [...x.cards().filter((up) => up.head < c.head && c.head < up.treeEnd).map((up) => up.name), `${c.kind}|${c.name}`].join(' › ');
  };
  const hasKids = (c: B.Card) => { const cs = x.cards(); return !!cs[c.n + 1] && cs[c.n + 1].head < c.treeEnd; };
  const kidsOf = (c: B.Card) => x.cards().filter((y) => y.head > c.head && y.head < c.treeEnd).length;
  function visible() {
    let until = -1;
    return x.cards().filter((c) => {
      if (c.head < until) return false;
      if (folded.has(key(c)) && hasKids(c)) until = c.treeEnd;
      return true;
    });
  }
  function fold(c: B.Card, on: boolean) {
    on ? folded.add(key(c)) : folded.delete(key(c));
    store.set(FOLDED, [...folded]);
    draw();
  }
  /** The cards above it unfolded, so it shows. */
  function reveal(c: B.Card) {
    let changed = false;
    for (const up of x.cards()) if (up.head < c.head && c.head < up.treeEnd && folded.delete(key(up))) changed = true;
    if (changed) store.set(FOLDED, [...folded]);
  }
  /** Each part's colour, as the story gives it. */
  function colours() {
    const out: Record<number, string> = {};
    let k = 0;
    for (const c of x.cards()) {
      if (c.kind !== 'part') continue;
      // Only a real colour goes into the row's style: anything else on a
      // colour: line is the file's own text, and could close the attribute.
      const own = c.set.colour ? partColour(c.set.colour) : null;
      out[c.n] = own ?? (isOpening(c) ? '#efe7cf' : PART_COLOURS[k % 3]);
      if (!isOpening(c)) k++;
    }
    return out;
  }
  // What was drawn last: drawn again only when it would look different
  // (most keys typed change nothing here), the rows left as they are, and
  // the cards list where it was scrolled to.
  let drawn = '';
  function draw() {
    const cards = x.cards(), sel = x.sel(), shown = x.shownLine(), cols = colours();
    const html = !cards.length ? '<p class="empty">No cards yet. Add one below to start.</p>' : rows(cards, sel, shown, cols);
    if (html === drawn) return;
    el.innerHTML = drawn = html;
    if (cards.length) el.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  function rows(cards: B.Card[], sel: number, shown: number, cols: Record<number, string>) {
    const above = ups().cards === cards ? ups().ups : B.ancestors(cards);
    return visible()
      .map((c) => {
        const kids = hasKids(c), shut = kids && folded.has(key(c));
        // Hidden by itself, or by a card it sits in (as form.ts hiddenBy).
        const off = bool(c.set.display) === 'false' || above[c.n].some((up) => bool(up.set.display) === 'false');
        return (
          `<button type="button" role="option" draggable="true" class="row ${c.kind}${off ? ' off' : ''}${stepLine(cards, c) === shown && c.kind !== 'pinned' ? ' shown' : ''}" data-n="${c.n}" aria-selected="${c.n === sel}"${kids ? ` aria-expanded="${!shut}"` : ''} style="--lvl:${B.KINDS.indexOf(c.kind)}${cols[c.n] ? `;--part:${cols[c.n]}` : ''}" title="${esc(kindName(c))}: ${esc(c.name)}">` +
          (kids ? `<span class="chev${shut ? '' : ' open'}" data-chev title="${shut ? 'Show' : 'Hide'} the cards inside">${CHEV}</span>` : '<span class="chev"></span>') +
          `<span class="nm">${esc(c.name)}</span>` +
          (SHORT[c.kind] ? `<span class="k">${SHORT[c.kind]}</span>` : '') +
          (shut ? `<span class="kids">${kidsOf(c)}</span>` : '') +
          (x.stale(c) ? `<span class="stale" title="Its narration clip is out of date">${SPEAKER}</span>` : '') +
          (x.bad(c) ? '<span class="bad" title="Needs fixing"></span>' : '') +
          '<span class="here" title="On screen now"></span></button>'
        );
      })
      .join('');
  }

  el.addEventListener('click', (e) => {
    const n = (e.target as Element).closest<HTMLElement>('[data-n]')?.dataset.n;
    if (n === undefined) return;
    const c = x.cards()[Number(n)];
    if ((e.target as Element).closest('[data-chev]')) {
      const shut = !folded.has(key(c));
      // Alt: every card of its kind.
      if ((e as MouseEvent).altKey) {
        for (const y of x.cards()) if (y.kind === c.kind && hasKids(y)) shut ? folded.add(key(y)) : folded.delete(key(y));
        store.set(FOLDED, [...folded]);
        return draw();
      }
      return fold(c, shut);
    }
    x.pick(c.n);
  });
  // Dragged: before or after the card it's dropped on (whichever half), where the story can be read.
  let dragged: B.Card | null = null;
  const dropOf = (e: DragEvent) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-n]');
    const target = row && x.cards()[Number(row.dataset.n)];
    if (!row || !target || !dragged) return null;
    const r = row.getBoundingClientRect();
    const where = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
    return { row, where, move: B.dropCard(x.lines(), dragged, target, where) };
  };
  const unmark = () => el.querySelectorAll('.drop-before, .drop-after, .drop-no').forEach((y) => y.classList.remove('drop-before', 'drop-after', 'drop-no'));
  el.addEventListener('dragstart', (e) => {
    const n = (e.target as Element).closest<HTMLElement>('[data-n]')?.dataset.n;
    dragged = n === undefined ? null : x.cards()[Number(n)];
    if (!dragged) return;
    e.dataTransfer!.effectAllowed = 'move';
    e.dataTransfer!.setData('text/plain', dragged.name);
    el.querySelectorAll<HTMLElement>('[data-n]').forEach((r) => {
      const c = x.cards()[Number(r.dataset.n)];
      if (c.head >= dragged!.head && c.head < dragged!.treeEnd) r.classList.add('dragging');
    });
  });
  el.addEventListener('dragover', (e) => {
    const d = dropOf(e);
    unmark();
    if (!d) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = d.move ? 'move' : 'none';
    d.row.classList.add(d.move ? `drop-${d.where}` : 'drop-no');
  });
  el.addEventListener('dragleave', (e) => !el.contains(e.relatedTarget as Node) && unmark());
  el.addEventListener('drop', (e) => {
    const d = dropOf(e);
    unmark();
    if (!d) return;
    e.preventDefault();
    const k = dragged!.kind;
    if (!d.move) return x.note(`“${esc(dragged!.name)}” can’t go there. A ${B.KIND_NAME[k].toLowerCase()} needs to sit inside ${k === 'pinned' ? 'a closer look' : k === 'look' ? 'a chapter or section' : k === 'section' ? 'a chapter' : k === 'chapter' ? 'a part' : 'nothing'}.`);
    x.moved(d.move);
  });
  el.addEventListener('dragend', () => {
    dragged = null;
    unmark();
    el.querySelectorAll('.dragging').forEach((y) => y.classList.remove('dragging'));
  });
  // ↑ ↓ through the cards showing; → unfolds, ← folds (or goes up to its parent).
  el.addEventListener('keydown', (e) => {
    const cards = x.cards(), c = cards[x.sel()];
    if (!c || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const shut = folded.has(key(c)) && hasKids(c);
    const focus = (n: number) => el.querySelector<HTMLElement>(`[data-n="${n}"]`)?.focus();
    if (e.key === 'ArrowRight') return void (shut && fold(c, false), focus(c.n));
    let n = c.n;
    if (e.key === 'ArrowLeft') {
      if (hasKids(c) && !shut) return void (fold(c, true), focus(c.n));
      n = [...cards.slice(0, c.n)].reverse().find((y) => y.treeEnd > c.head)?.n ?? c.n;
    } else {
      const vis = visible(), k = vis.findIndex((y) => y.n === c.n);
      n = vis[Math.max(0, Math.min(vis.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))]?.n ?? c.n;
    }
    if (n === c.n) return;
    x.pick(n);
    focus(n);
  });
  return { draw, reveal };
}
