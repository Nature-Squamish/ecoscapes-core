// In short: The changes the director makes to a story file for you: a card's
// camera from the preview (Use in story), a layer onto its map, a colour
// scheme onto that layer. Each works on the card a line is in, rewriting just
// the settings under its heading, and leaves the rest of the file as written.

import { INVERTED, splitLook } from '../../shared/lib/palettes';

const HEADING = /^#{1,4}\s/;
const SETTING = /^(map|chart-desc|chart|years|at|pitch|bearing|doc|pin|orbit|centre|colour|story|lightbox|tuck|area|label|label-at|label-style|display|pano|present):/;

/** The card line `line` (from 1) is in: its heading's line, and the lines of
 *  its settings -- those straight under the heading, blank lines between them
 *  allowed, up to its first words. Null above the first heading. */
export function cardAt(lines: string[], line: number) {
  let head = -1;
  for (let k = Math.min(line, lines.length) - 1; k >= 0; k--)
    if (HEADING.test(lines[k]) && !inComment(lines, k)) {
      head = k;
      break;
    }
  if (head < 0) return null;
  let end = head + 1;
  for (let k = head + 1; k < lines.length; k++) {
    if (SETTING.test(lines[k])) end = k + 1;
    else if (lines[k].trim()) break;
  }
  return { head, start: head + 1, end, name: lines[head].replace(/^#+\s*/, '').replace(/\s*\{#[^}]*\}\s*$/, '') };
}

/** Whether line k sits inside a <!-- note -->. */
function inComment(lines: string[], k: number) {
  let open = false;
  for (let j = 0; j <= k; j++) {
    const l = lines[j];
    if (j === k) return open && !l.includes('-->');
    if (l.lastIndexOf('<!--') > l.lastIndexOf('-->')) open = true;
    else if (l.includes('-->')) open = false;
  }
  return false;
}

/** A change to the file: lines from..to (0-based, `to` not included) become `insert`. */
export type Change = { from: number; to: number; insert: string[] };

/** The settings of a card rewritten by `edit`, given them without blank lines. */
function rewrite(lines: string[], line: number, edit: (set: string[]) => string[] | string): Change | string {
  const card = cardAt(lines, line);
  if (!card) return 'Put the cursor in a card first: under a heading.';
  const set = lines.slice(card.start, card.end).filter((l) => l.trim());
  const out = edit(set);
  if (typeof out === 'string') return out;
  return { from: card.start, to: card.end, insert: out };
}

/** The camera lines (at:, pitch:, bearing:, and pin: if given) put on the card,
 *  in place of any it had, where its first one was. */
export function setView(lines: string[], line: number, view: string): Change | string {
  const fresh = view.split('\n').filter(Boolean);
  const keys = new Set(fresh.map((l) => l.split(':')[0]));
  return rewrite(lines, line, (set) => {
    const at = set.findIndex((l) => keys.has(l.split(':')[0]));
    const kept = set.filter((l) => !keys.has(l.split(':')[0]));
    const k = at < 0 ? kept.length : set.slice(0, at).filter((l) => !keys.has(l.split(':')[0])).length;
    return [...kept.slice(0, k), ...fresh, ...kept.slice(k)];
  });
}

/** A layer on the card's map: alone (`set`, any others taken off) or laid
 *  over those it has (`add`). */
export function setLayer(lines: string[], line: number, id: string, mode: 'set' | 'add'): Change | string {
  return rewrite(lines, line, (set) => {
    const maps = set.map((l, k) => (l.startsWith('map:') ? k : -1)).filter((k) => k >= 0);
    if (mode === 'add' && maps.length && !set[maps.at(-1)!].trim().endsWith('none')) {
      const after = maps.at(-1)! + 1;
      return [...set.slice(0, after), `map: ${id}`, ...set.slice(after)];
    }
    const first = maps.length ? maps[0] : set.filter((l) => l.startsWith('doc:')).length;
    const kept = set.filter((l) => !l.startsWith('map:'));
    return [...kept.slice(0, first), `map: ${id}`, ...kept.slice(first)];
  });
}

/** A colour scheme on the card's top layer (its last map: line), in place of
 *  any it had; its year and opacity kept. */
export function setScheme(lines: string[], line: number, scheme: string): Change | string {
  return rewrite(lines, line, (set) => {
    const k = set.map((l) => l.startsWith('map:')).lastIndexOf(true);
    if (k < 0 || set[k].trim() === 'map: none') return 'This card has no layer to colour yet: add one from Layers first.';
    const [id, ...more] = set[k].slice(4).trim().split(/\s+/);
    const year = more.find((x) => /^\d{4}$/.test(x)), op = more.find((x) => x !== year && /^[\d.]+$/.test(x));
    // An inverted scheme stays inverted when another is picked.
    const was = more.find((x) => x !== year && x !== op);
    const look = was && splitLook(was).inverted ? scheme + INVERTED : scheme;
    return [...set.slice(0, k), ['map:', id, year, op, look].filter(Boolean).join(' '), ...set.slice(k + 1)];
  });
}

/** A new story, to start from: one of each kind of card, saying what goes where. */
export const STARTER = `<!--
  A new story. Headings make the cards:
    # Part        a title over the whole map
    ## Chapter    a card listing its sections
    ### Section   a card with one idea and its own map
    #### Closer look   a row in its section's (or chapter's) card that flies the map somewhere
  Straight under a heading, before its words: map:, at:, pitch:, bearing:,
  orbit:, centre:, lightbox:, story:, pin:, chart: (true or false for a switch;
  orbit: true a turns anticlockwise, orbit: true c clockwise, the usual way).
  display: false, first under a heading, leaves the card and all under it out. Point the camera in director mode (x) and press Use in story.
-->

# Introduction {#ROOT}

A few words to welcome readers before the story starts.

# The First Part

What this part of the story is about.

## A Chapter

What this chapter covers.

### A Section
map: habitat-cores
at: -123.15, 49.75, 10.5
pitch: 45
bearing: 0

One idea, with its own map.

#### A Closer Look
at: -123.13, 49.70, 12.5
pitch: 55
bearing: 20

A place worth a closer look.
`;
