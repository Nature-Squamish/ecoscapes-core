// In short: The story file as the Build tab sees it -- its cards in order,
// each with its settings and words -- and the changes the tab makes to it:
// rename, set a setting, set the map's layers, set the words, add, move and
// delete a card. Every change rewrites only the lines it's about, so the
// rest of the file (notes in <!-- -->, the lines before the first heading,
// anything written by hand) stays as it was. The file stays the one copy.
import { OUTLINE_LOOK } from '../../shared/story/map-stack';
import { VIEW_EXTRAS } from '../../shared/story/view-at';
/** A change to the file: lines from..to (0-based, `to` not included) become `insert`. */
export type Change = { from: number; to: number; insert: string[] };

export type Kind = 'part' | 'chapter' | 'section' | 'look' | 'pinned';
export const KINDS: Kind[] = ['part', 'chapter', 'section', 'look', 'pinned'];
export const KIND_NAME: Record<Kind, string> = { part: 'Part', chapter: 'Chapter', section: 'Section', look: 'Closer look', pinned: 'Pinned card' };
const levelOf = (k: Kind) => KINDS.indexOf(k) + 1;

/** The settings, in the order the tab writes them. */
const ORDER = ['display', 'map', 'pano', 'chart', 'chart-desc', 'interpret', 'years', 'years-at', 'at', 'pitch', 'bearing', 'view-at', 'flyover', 'pin', 'orbit', 'centre', 'area', 'area-colour', 'area-fill', 'label', 'label-at', 'label-style', 'story', 'lightbox', 'tuck', 'colour', 'doc', 'present', 'action', 'narration', 'reference', 'audio', 'cues', 'hold', 'pause', 'legend', 'layers-at'] as const;
type Key = (typeof ORDER)[number];
const SETTING = /^(map|chart-desc|chart|interpret|years-at|years|layers-at|view-at|view-pin|view-card|view-photo|view-size|flyover|at|pitch|bearing|doc|pin|orbit|centre|center|colour|color|story|lightbox|tuck|area|area-colour|area-color|area-fill|label|label-at|label-style|display|pano|present|action|narration|reference|audio|cues|hold|pause|legend):\s*(.*)$/;

/** A layer on a card's map; `year`, for a layer with years, the one it shows. */
export type MapLayer = { id: string; year?: number; opacity?: number; look?: string };
export type Card = {
  /** Its place in the file's cards, from 0. */
  n: number;
  kind: Kind;
  /** Lines, 0-based: its heading; its settings' end (not included); its own
   *  words' end, where the next heading is (not included); and the end of it
   *  with everything under it (its subtree). */
  head: number;
  setEnd: number;
  end: number;
  treeEnd: number;
  name: string;
  /** Its ontology number's braces ({#1.1.2}), kept as written. */
  num: string;
  /** Its settings as written: one value each but map, a line a layer. */
  set: Partial<Record<Exclude<Key, 'map'>, string>>;
  /** Its map: null for none written (it keeps the one before), 'none' for the bare land. */
  map: MapLayer[] | 'none' | null;
  /** A map still to come (map: coming <its name>): bare land until then. */
  coming?: string;
  /** Its words as written, notes and all, without the blank lines round them. */
  words: string;
};

/** Each line with its notes (<!-- -->) blanked out, the line count kept: what
 *  the story reads, as parse.ts does. */
function masked(lines: string[]) {
  return lines.join('\n').replace(/<!--[\s\S]*?(-->|$)/g, (c) => c.replace(/[^\n]/g, '')).split('\n');
}

export function readCards(text: string): Card[] {
  const lines = text.split('\n');
  const m = masked(lines);
  const heads: { line: number; level: number; name: string; num: string }[] = [];
  m.forEach((l, k) => {
    const h = l.match(/^(#{1,5})\s+(.*?)\s*(\{#[^}]*\})?\s*$/);
    if (h) heads.push({ line: k, level: h[1].length, name: h[2], num: h[3] ?? '' });
  });
  // Each heading's subtree's end: the next heading as high or higher. Found
  // in one pass, the headings still open on a stack, rather than a search
  // on from each (every card, on every key pressed, on a long story).
  const treeEnds = heads.map(() => lines.length);
  const open: number[] = [];
  heads.forEach((h, n) => {
    while (open.length && heads[open.at(-1)!].level >= h.level) treeEnds[open.pop()!] = h.line;
    open.push(n);
  });
  return heads.map((h, n) => {
    const end = heads[n + 1]?.line ?? lines.length;
    const treeEnd = treeEnds[n];
    // Settings: straight under the heading, blank lines (and notes) between
    // them allowed, up to the first words.
    let setEnd = h.line + 1;
    for (let k = h.line + 1; k < end; k++) {
      if (SETTING.test(m[k])) setEnd = k + 1;
      else if (m[k].trim()) break;
    }
    const set: Card['set'] = {};
    let map: Card['map'] = null, coming: string | undefined;
    for (let k = h.line + 1; k < setEnd; k++) {
      const s = m[k].match(SETTING);
      if (!s) continue;
      const [, key, v] = s;
      if (key === 'map') {
        const [id, ...rest] = v.trim().split(/\s+/);
        const year = rest.find((x) => /^\d{4}$/.test(x)), more = rest.filter((x) => x !== year);
        if (id === 'none') map = 'none';
        else if (id.toLowerCase() === 'coming') {
          map = 'none';
          coming = rest.join(' ');
        } else if (id) {
          // An outline's look (a colour, fill...) kept whole, as parse.ts does.
          const s = more.findIndex((x) => OUTLINE_LOOK.test(x)), plain = s >= 0 ? more.slice(0, s) : more;
          const op = plain.find((x) => /^[\d.]+$/.test(x)), look = s >= 0 ? more.slice(s).join(' ') : plain.find((x) => !/^[\d.]+$/.test(x));
          (map = map === 'none' || !map ? [] : map).push({ id, year: year ? Number(year) : undefined, opacity: op === undefined ? undefined : Number(op), look });
        }
      } else if (key.startsWith('view-') && key !== 'view-at') {
        // What a view shows, kept under its line.
        if (v.trim() && set['view-at']) set['view-at'] += `\n${key}: ${v.trim()}`;
      } else if (key === 'reference' || key === 'view-at') {
        if (v.trim()) set[key] = set[key] ? `${set[key]}\n${v.trim()}` : v.trim(); // one line each, gathered
      } else set[(key === 'center' ? 'centre' : key === 'color' ? 'colour' : key) as Exclude<Key, 'map'>] = v.trim(); // the US spellings read as ours, as parse.ts does
    }
    const words = lines.slice(setEnd, end);
    while (words.length && !words[0].trim()) words.shift();
    while (words.length && !words.at(-1)!.trim()) words.pop();
    return { n, kind: KINDS[h.level - 1], head: h.line, setEnd, end, treeEnd, name: h.name, num: h.num, set, map, ...(coming !== undefined ? { coming } : {}), words: words.join('\n') };
  });
}

/** Each card's cards above it (those it sits inside), outermost first. In
 *  one pass, those still open on a stack: a card's subtree sits wholly
 *  inside each of theirs. */
export function ancestors(cards: Card[]): Card[][] {
  const open: Card[] = [];
  return cards.map((c) => {
    while (open.length && open.at(-1)!.treeEnd <= c.head) open.pop();
    const up = open.slice();
    open.push(c);
    return up;
  });
}

const headLine = (kind: Kind, name: string, num = '') => `${'#'.repeat(levelOf(kind))} ${name.trim() || 'Untitled'}${num ? ` ${num}` : ''}`;

/** The heading renamed, its number kept. */
export function rename(c: Card, name: string): Change {
  return { from: c.head, to: c.head + 1, insert: [headLine(c.kind, name, c.num)] };
}

/** The card's settings written afresh: `set` and `map` as given, in the
 *  tab's order, straight under the heading; any notes among them kept after. */
function writeSettings(lines: string[], c: Card, set: Card['set'], map: Card['map']): Change {
  const out: string[] = [];
  for (const key of ORDER) {
    if (key === 'map') {
      // Still bare land: a map to come keeps its line.
      if (map === 'none') out.push(c.coming !== undefined && c.map === 'none' ? `map: coming ${c.coming}`.trimEnd() : 'map: none');
      else for (const l of map ?? []) out.push(['map:', l.id, l.year, l.opacity, l.look].filter((x) => x !== undefined && x !== '').join(' '));
    } else if (key === 'reference' || key === 'view-at') {
      for (const r of (set[key] ?? '').split('\n')) if (r.trim()) out.push(VIEW_EXTRAS.some((k) => r.startsWith(`${k}:`)) ? r.trim() : `${key}: ${r.trim()}`);
    } else if (set[key] !== undefined && set[key] !== '') out.push(`${key}: ${set[key]}`);
  }
  const m = masked(lines);
  const kept = lines.slice(c.head + 1, c.setEnd).filter((l, k) => !SETTING.test(m[c.head + 1 + k]) && l.trim());
  return { from: c.head + 1, to: c.setEnd, insert: [...out, ...kept] };
}
export function setSetting(lines: string[], c: Card, key: Exclude<Key, 'map'>, value: string | null): Change {
  const set = { ...c.set };
  if (value === null || value === '') delete set[key];
  else set[key] = value;
  return writeSettings(lines, c, set, c.map);
}
export function setMap(lines: string[], c: Card, map: Card['map']): Change {
  return writeSettings(lines, c, c.set, map);
}
/** The map and one setting put on together (one change, one undo): a
 *  layer's year with the card's years: line. */
export function setMapAnd(lines: string[], c: Card, map: Card['map'], key: Exclude<Key, 'map'>, value: string | null): Change {
  const set = { ...c.set };
  if (value === null || value === '') delete set[key];
  else set[key] = value;
  return writeSettings(lines, c, set, map);
}
/** Several settings changed together (one change, one undo): null or ''
 *  takes one off. */
export function setSettings(lines: string[], c: Card, patch: Partial<Record<Exclude<Key, 'map'>, string | null>>): Change {
  const set = { ...c.set };
  for (const [k, v] of Object.entries(patch) as [Exclude<Key, 'map'>, string | null][]) {
    if (v === null || v === '') delete set[k];
    else set[k] = v;
  }
  return writeSettings(lines, c, set, c.map);
}
/** The camera lines put on together (one change, one undo). */
export function setView(lines: string[], c: Card, view: { at?: string; pitch?: string; bearing?: string; pin?: string } | null): Change {
  const set = { ...c.set };
  for (const k of ['at', 'pitch', 'bearing', 'pin'] as const) delete set[k];
  if (view) for (const [k, v] of Object.entries(view)) if (v) set[k as 'at'] = v;
  return writeSettings(lines, c, set, c.map);
}

/** The card's words: a blank line after its settings, the words, a blank line
 *  before the next heading. */
export function setWords(c: Card, words: string): Change {
  const w = words.replace(/\s+$/, '').split('\n');
  return { from: c.setEnd, to: c.end, insert: words.trim() ? ['', ...w, ''] : [''] };
}

/** What a new card of each kind starts with. */
const STARTS: Record<Kind, string[]> = {
  part: ['', 'What this part of the story is about.', ''],
  chapter: ['', 'What this chapter covers.', ''],
  section: ['', 'One idea, with its own map.', ''],
  look: ['', 'A place worth a closer look.', ''],
  pinned: ['pin: -123.15, 49.75', '', 'A spot worth pointing out. Click the map in director mode to put its pin.', ''],
};
const DEFAULT_NAME: Record<Kind, string> = { part: 'New part', chapter: 'New chapter', section: 'New section', look: 'New closer look', pinned: 'New pinned card' };

/** Where a new card of `kind` goes, given the card picked: after the picked
 *  card's own subtree if it's that kind or deeper (a sibling, next in line),
 *  or as the last of its kind under it if it's shallower (a child). A closer
 *  look under a chapter goes before the chapter's first section. Null where
 *  that kind can't go (a pinned card wants a closer look). */
export function addAt(cards: Card[], picked: Card | null, kind: Kind, lineCount: number): number | null {
  const lvl = levelOf(kind);
  if (!picked) return kind === 'part' || kind === 'chapter' || kind === 'section' ? lineCount : null;
  const pl = levelOf(picked.kind);
  if (pl >= lvl) {
    // After the subtree of the picked card's ancestor at this level (itself if same).
    let k = picked.n;
    while (k >= 0 && levelOf(cards[k].kind) > lvl) k--;
    if (k < 0) return null;
    if (kind === 'pinned' && cards[k].kind !== 'pinned') return null;
    return cards[k].treeEnd;
  }
  // A child of the picked card.
  if (kind === 'pinned' && picked.kind !== 'look') return null;
  if (kind === 'look' && !(picked.kind === 'chapter' || picked.kind === 'section')) return null;
  if (kind === 'look' && picked.kind === 'chapter') {
    const firstSection = cards.slice(picked.n + 1).find((x) => x.head < picked.treeEnd && x.kind === 'section');
    return firstSection ? firstSection.head : picked.treeEnd;
  }
  if (lvl - pl > 1 && !(kind === 'look')) return null;
  return picked.treeEnd;
}
export function addCard(lines: string[], at: number, kind: Kind, name = DEFAULT_NAME[kind]): Change {
  // A blank line before it, if the line above isn't one.
  const before = at > 0 && lines[at - 1]?.trim() ? [''] : [];
  return { from: at, to: at, insert: [...before, headLine(kind, name), ...STARTS[kind]] };
}

/** A copy of the card, its settings and words (not the cards under it),
 *  named "… (copy)", straight after it and all under it: the next of its
 *  kind. Where the copy starts, for picking it. */
export function duplicateCard(lines: string[], c: Card): { change: Change; head: number } {
  const own = lines.slice(c.head + 1, c.end);
  while (own.length && !own.at(-1)!.trim()) own.pop();
  const at = c.treeEnd;
  const before = at > 0 && lines[at - 1]?.trim() ? [''] : [];
  const after = at < lines.length && lines[at]?.trim() ? [''] : [];
  return { change: { from: at, to: at, insert: [...before, headLine(c.kind, `${c.name} (copy)`, c.num), ...own, ...after] }, head: at + before.length };
}

/** Whether the cards stand in an order the story can read: a chapter under
 *  a part (or at the top), a section under a chapter, a closer look under a
 *  chapter or a section, a pinned card under a closer look. */
export function orderOk(cards: Card[]): boolean {
  return cards.every((c, n) => {
    const above = n ? levelOf(cards[n - 1].kind) : 0, l = levelOf(c.kind);
    if (c.kind === 'pinned') return above >= 4;
    if (c.kind === 'look') return above >= 2;
    return l <= above + 1 || (n === 0 && l <= 3);
  });
}

/** The card and all under it dragged onto `target`: before it, or after it.
 *  After a card of its own level or shallower, it goes after all under that
 *  card; after a card shallower than itself, it goes in as that card's first
 *  child. Before a card, only one of its own level or deeper (so it never
 *  takes cards that come after it as its own). Null where it can't go: into
 *  itself, nowhere new, or into an order the story can't read. */
export function dropCard(lines: string[], c: Card, target: Card, where: 'before' | 'after'): { change: Change; head: number } | null {
  const lc = levelOf(c.kind), lt = levelOf(target.kind);
  if (where === 'before' && lc < lt) return null;
  const at = where === 'before' ? target.head : lc <= lt ? target.treeEnd : target.end;
  if (at >= c.head && at <= c.treeEnd) return null;
  // The card that would come straight after it: deeper than it, and it would
  // be taken in as its own (a section put after a closer look, with another
  // look of the chapter before still to come). Not a place it can go.
  const m = masked(lines);
  for (let k = at; k < m.length; k++) {
    if (k >= c.head && k < c.treeEnd) continue;
    const h = m[k].match(/^(#{1,5})\s/);
    if (!h) continue;
    if (h[1].length > lc) return null;
    break;
  }
  const block = lines.slice(c.head, c.treeEnd);
  while (block.length && !block.at(-1)!.trim()) block.pop();
  // The lines between, kept; the block put in with a blank line either side.
  const lo = Math.min(at, c.head), hi = Math.max(at, c.treeEnd);
  const mid = at < c.head ? lines.slice(at, c.head) : lines.slice(c.treeEnd, at);
  while (mid.length && !mid.at(-1)!.trim()) mid.pop();
  const gap = (a: string[]) => (a.length && a.at(-1)!.trim() ? [''] : []);
  let insert: string[];
  let head: number;
  if (at < c.head) {
    insert = [...block, '', ...mid, ...(hi < lines.length && lines[hi]?.trim() ? [''] : [])];
    head = lo;
  } else {
    insert = [...mid, ...gap(mid), ...block, ...(hi < lines.length && lines[hi]?.trim() ? [''] : [])];
    head = lo + mid.length + gap(mid).length;
  }
  // The file's last newline kept.
  if (hi === lines.length && lines.at(-1) === '' && insert.at(-1) !== '') insert.push('');
  // Before the block, a blank line if the line above isn't one.
  if (lo > 0 && lines[lo - 1]?.trim()) { insert.unshift(''); head++; }
  const next = [...lines.slice(0, lo), ...insert, ...lines.slice(hi)];
  if (!orderOk(readCards(next.join('\n')))) return null;
  return { change: { from: lo, to: hi, insert }, head };
}

/** The card and everything under it. */
export function removeCard(c: Card): Change {
  return { from: c.head, to: c.treeEnd, insert: [] };
}

/** The card (and all under it) swapped with the one of its kind before or
 *  after it, within the same parent, and the line its heading moves to.
 *  Null at either end. */
export function moveCard(lines: string[], cards: Card[], c: Card, dir: -1 | 1): { change: Change; head: number } | null {
  const lvl = levelOf(c.kind);
  const parentEnd = (() => {
    for (let k = c.n - 1; k >= 0; k--) if (levelOf(cards[k].kind) < lvl) return cards[k].treeEnd;
    return lines.length;
  })();
  const parentStart = (() => {
    for (let k = c.n - 1; k >= 0; k--) if (levelOf(cards[k].kind) < lvl) return cards[k].head;
    return -1;
  })();
  const sibs = cards.filter((x) => x.kind === c.kind && x.head > parentStart && x.head < parentEnd);
  const i = sibs.findIndex((x) => x.n === c.n);
  const o = sibs[i + dir];
  if (!o) return null;
  const [a, b] = dir < 0 ? [o, c] : [c, o];
  // a's block, then what's between, then b's: swapped as b, between, a.
  const block = (x: Card) => {
    const l = lines.slice(x.head, x.treeEnd);
    while (l.length && !l.at(-1)!.trim()) l.pop();
    return [...l, ''];
  };
  const between = lines.slice(a.treeEnd, b.head);
  const change = { from: a.head, to: b.treeEnd, insert: [...block(b), ...between, ...block(a)] };
  return { change, head: dir < 0 ? a.head : a.head + block(b).length + between.length };
}

/** A card held from earlier, as the file has it now: the one at the same
 *  place with the same title and number, else the only one with both. Null if
 *  it's gone (or can't be told apart), so nothing is written to the wrong one. */
export function cardNow(cards: Card[], was: Card): Card | null {
  const same = (c: Card) => c.name === was.name && c.num === was.num;
  if (cards[was.n] && same(cards[was.n])) return cards[was.n];
  const all = cards.filter(same);
  return all.length === 1 ? all[0] : null;
}
