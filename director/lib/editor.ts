// In short: The story file's editor in the director (CodeMirror): markdown with
// the headings, settings and notes picked out, the card the preview shows
// lit, and the few calls the page needs -- the text, changes to it, the line
// the cursor's on, going to a line.
import {
  EditorView, Decoration, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate,
  crosshairCursor, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection,
} from '@codemirror/view';
import { EditorState, Prec, StateEffect, StateField, Transaction, type Extension } from '@codemirror/state';
import { HighlightStyle, LanguageSupport, bracketMatching, foldGutter, foldKeymap, foldService, indentOnInput, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { commonmarkLanguage, markdownKeymap, pasteURLAsLink } from '@codemirror/lang-markdown';
import { defaultKeymap, history, historyKeymap, isolateHistory } from '@codemirror/commands';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';
import type { Change } from './build';

/** The panel's dark, the site's gold and greens. */
const theme = EditorView.theme(
  {
    '&': { height: '100%', color: '#dde7ec', backgroundColor: 'transparent', fontSize: '13px' },
    '.cm-scroller': { fontFamily: 'ui-monospace, Menlo, monospace', lineHeight: '1.6' },
    '.cm-content': { caretColor: '#FDD205', padding: '10px 0 40vh' },
    '.cm-gutters': { backgroundColor: 'transparent', color: 'rgba(255,255,255,0.28)', border: 'none' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#FDD205' },
    '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.04)' },
    '&.cm-focused .cm-cursor': { borderLeftColor: '#FDD205' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'rgba(253,210,5,0.22) !important' },
    '.cm-setting': { color: '#8AC3C7' },
    '.cm-note, .cm-note *': { color: 'rgba(255,255,255,0.38) !important', fontWeight: '400 !important' },
    '.cm-card': { backgroundColor: 'rgba(253,210,5,0.07)', boxShadow: 'inset 3px 0 0 #FDD205' },
    '.cm-foldPlaceholder': { backgroundColor: 'rgba(255,255,255,0.1)', border: 'none', color: '#dde7ec' },
    '.cm-panels': { backgroundColor: '#0d1c28', color: '#dde7ec' },
    '.cm-searchMatch': { backgroundColor: 'rgba(138,195,199,0.3)' },
  },
  { dark: true },
);
const highlight = HighlightStyle.define([
  { tag: t.heading1, color: '#FDD205', fontWeight: '800' },
  { tag: t.heading2, color: '#FDD205', fontWeight: '700' },
  { tag: t.heading3, color: '#efe7cf', fontWeight: '700' },
  { tag: t.heading4, color: '#8FAD3D', fontWeight: '700' },
  { tag: t.comment, color: 'rgba(255,255,255,0.38)' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.link, color: '#8AC3C7' },
  { tag: t.url, color: '#8AC3C7' },
  { tag: t.processingInstruction, color: 'rgba(255,255,255,0.38)' },
]);

/** Markdown as the editor reads it: CommonMark, as `markdown()` gives it,
 *  but without the HTML (and with it the CSS and JavaScript) grammars it
 *  reads inside tags, nearly a quarter of the Director's code, or its HTML
 *  tag completion. A story has no HTML to read but its notes, which the
 *  markdown grammar knows itself. Kept: Enter carrying a list on, Backspace
 *  taking a list mark off, a URL pasted over words making a link, and a
 *  heading folding away everything under it (`markdown()`'s own, copied, as
 *  it isn't exported). */
const sectionFold = foldService.of((state, start, end) => {
  const level = (name: string) => {
    const m = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
    return m ? +m[1] : null;
  };
  for (let node = syntaxTree(state).resolveInner(end, -1); node; node = node.parent!) {
    if (node.from < start) break;
    const h = level(node.type.name);
    if (h === null) continue;
    let last = node;
    for (let next = last.nextSibling; next; next = last.nextSibling) {
      const l = level(next.type.name);
      if (l !== null && l <= h) break;
      last = next;
    }
    if (last.to > end) return { from: end, to: last.to };
  }
  return null;
});
const storyMarkdown = new LanguageSupport(commonmarkLanguage, [sectionFold, pasteURLAsLink, Prec.high(keymap.of(markdownKeymap))]);

/** What the editor does, as CodeMirror's basicSetup has it, less what a
 *  story has no use for (word completion, which only offered HTML tags, and
 *  the lint keys, with no linter): line numbers, undo, folding, search,
 *  brackets closed and matched, the selection drawn, the line you're on lit. */
const setup: Extension[] = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightSpecialChars(),
  history(),
  foldGutter(),
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  bracketMatching(),
  closeBrackets(),
  rectangularSelection(),
  crosshairCursor(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap]),
];

/** map:, at:, pitch: and the rest, in their own colour. */
const settings = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    m = new MatchDecorator({ regexp: /^(map|chart-desc|chart|interpret|years|at|pitch|bearing|doc|pin|orbit|centre|center|colour|color|story|lightbox|tuck|area|area-colour|area-color|area-fill|label|label-at|label-style|display|pano|present|action|narration|reference|audio|cues):.*$/g, decoration: Decoration.mark({ class: 'cm-setting' }) });
    constructor(view: EditorView) {
      this.decorations = this.m.createDeco(view);
    }
    update(u: ViewUpdate) {
      this.decorations = this.m.updateDeco(u, this.decorations);
    }
  },
  { decorations: (v) => v.decorations },
);

/** The notes in <!-- -->, dimmed: they're for whoever writes the story,
 *  not its readers. Found across the whole file, as a note runs over many
 *  lines. Found again only when a change could open or close one: a "<!--"
 *  or "-->" in or touching what changed, before or after (a marker is four
 *  characters, so any one a change makes or breaks overlaps the change, give
 *  or take three), or a note left open to the file's end. Otherwise the
 *  notes are where they were, moved along with the text, and each key
 *  pressed costs nothing like a copy of the whole file. */
const NOTE = /<!--[\s\S]*?(-->|$)/g;
const noteMark = Decoration.mark({ class: 'cm-note' });
function findNotes(doc: EditorState['doc']) {
  const text = doc.toString(), ranges = [];
  NOTE.lastIndex = 0;
  for (let m; (m = NOTE.exec(text)); ) ranges.push(noteMark.range(m.index, m.index + m[0].length));
  return Decoration.set(ranges);
}
/** Whether a change could open or close a note (see `notes`). */
export function touchesNotes(before: EditorState['doc'], after: EditorState['doc'], changes: ViewUpdate['changes'], notes: DecorationSet) {
  let open = false;
  // A note running on to the end of the file: what's typed after it is in it.
  notes.between(Math.max(0, before.length - 1), before.length, (_f, to) => void (to === before.length && (open = true)));
  if (open) return true;
  let touches = false;
  const marker = (s: string) => s.includes('<!--') || s.includes('-->');
  changes.iterChanges((fromA, toA, fromB, toB) => {
    if (touches) return;
    touches = marker(before.sliceString(Math.max(0, fromA - 3), Math.min(before.length, toA + 3))) || marker(after.sliceString(Math.max(0, fromB - 3), Math.min(after.length, toB + 3)));
  });
  return touches;
}
const notes = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = findNotes(view.state.doc);
    }
    update(u: ViewUpdate) {
      if (!u.docChanged) return;
      this.decorations = touchesNotes(u.startState.doc, u.state.doc, u.changes, this.decorations) ? findNotes(u.state.doc) : this.decorations.map(u.changes);
    }
  },
  { decorations: (v) => v.decorations },
);

/** The lines of the card the preview shows, lit. */
const markCard = StateEffect.define<{ from: number; to: number } | null>();
const cardField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(markCard)) continue;
      if (!e.value) return Decoration.none;
      const doc = tr.state.doc, line = Decoration.line({ class: 'cm-card' });
      const ranges = [];
      for (let n = e.value.from; n <= Math.min(e.value.to, doc.lines); n++) ranges.push(line.range(doc.line(n).from));
      deco = Decoration.set(ranges);
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** `made`: the changes already made to `text` before the editor opened
 *  (story-file.ts), made again here, each a step of its own to undo, the
 *  page not told of them (it made them). */
export function createEditor(parent: HTMLElement, text: string, on: { change: () => void; cursor: (line: number) => void; allow: (was: string, next: string) => boolean }, made: { from: number; to: number; insert: string }[] = []) {
  let last = -1, replaying = false;
  const listen = EditorView.updateListener.of((u) => {
    if (replaying) return;
    // The text isn't handed over: the page asks for it when it wants it.
    if (u.docChanged) on.change();
    if (u.selectionSet || u.docChanged) {
      const line = u.state.doc.lineAt(u.state.selection.main.head).number;
      if (line !== last && u.view.hasFocus) on.cursor((last = line));
    }
  });
  // What's typed, pasted or dragged in the Markdown, unless it isn't allowed.
  const guard = EditorState.transactionFilter.of((tr) =>
    !tr.docChanged || !['input', 'delete', 'move'].some((e) => tr.isUserEvent(e)) || on.allow(tr.startState.doc.toString(), tr.newDoc.toString()) ? tr : []);
  const extensions: Extension[] = [guard, setup, storyMarkdown, theme, syntaxHighlighting(highlight), settings, notes, cardField, listen, EditorView.lineWrapping];
  const view = new EditorView({ parent, state: EditorState.create({ doc: text, extensions }) });
  replaying = true;
  try {
    for (const c of made) view.dispatch({ changes: c, selection: { anchor: c.from }, annotations: isolateHistory.of('full') });
  } finally {
    replaying = false;
  }
  return {
    view,
    text: () => view.state.doc.toString(),
    /** All of it replaced (a new story, a file opened): undo kept. */
    setText(next: string) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
    },
    /** Another version of the story: Undo doesn't go back to the one before. */
    swapText(next: string) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, annotations: Transaction.addToHistory.of(false) });
    },
    /** Lines from..to (0-based) become `insert`, the cursor left on the card. */
    apply(c: Change) {
      const doc = view.state.doc;
      // A heading on the file's last line: its settings go on new lines after it.
      const past = c.from >= doc.lines;
      const from = past ? doc.length : doc.line(c.from + 1).from;
      const to = c.to >= doc.lines ? doc.length : doc.line(c.to + 1).from;
      const insert = (past ? '\n' : '') + c.insert.map((l) => `${l}\n`).join('');
      view.dispatch({ changes: { from, to, insert }, selection: { anchor: from }, scrollIntoView: true });
    },
    cursorLine: () => view.state.doc.lineAt(view.state.selection.main.head).number,
    lines: () => view.state.doc.toString().split('\n'),
    /** To line n (from 1), shown near the top; the cursor there too if `place`. */
    goTo(n: number, place = true) {
      const line = view.state.doc.line(Math.max(1, Math.min(n, view.state.doc.lines)));
      view.dispatch({ ...(place ? { selection: { anchor: line.from } } : {}), effects: EditorView.scrollIntoView(line.from, { y: 'start', yMargin: 60 }) });
    },
    /** Lines from..to (from 1) lit as the card on show; null for none. */
    mark(range: { from: number; to: number } | null) {
      view.dispatch({ effects: markCard.of(range) });
    },
    focus: () => view.focus(),
  };
}
export type Editor = ReturnType<typeof createEditor>;
