// In short: The story file's editor in the director (CodeMirror): markdown with
// the headings, settings and notes picked out, the card the preview shows
// lit, and the few calls the page needs -- the text, changes to it, the line
// the cursor's on, going to a line.
import { basicSetup } from 'codemirror';
import { EditorView, Decoration, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { markdown } from '@codemirror/lang-markdown';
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

/** map:, at:, pitch: and the rest, in their own colour. */
const settings = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    m = new MatchDecorator({ regexp: /^(map|chart-desc|chart|years|at|pitch|bearing|doc|pin|orbit|centre|center|colour|color|story|lightbox|tuck|area|label|label-at|label-style|display|pano|present):.*$/g, decoration: Decoration.mark({ class: 'cm-setting' }) });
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
 *  not its readers. Found across the whole file, as a note runs over many lines. */
const notes = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.find(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged) this.decorations = this.find(u.view);
    }
    find(view: EditorView) {
      const mark = Decoration.mark({ class: 'cm-note' });
      const text = view.state.doc.toString();
      return Decoration.set([...text.matchAll(/<!--[\s\S]*?(-->|$)/g)].filter((m) => m[0].length).map((m) => mark.range(m.index!, m.index! + m[0].length)));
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

export function createEditor(parent: HTMLElement, text: string, on: { change: (text: string) => void; cursor: (line: number) => void }) {
  let last = -1;
  const listen = EditorView.updateListener.of((u) => {
    if (u.docChanged) on.change(u.state.doc.toString());
    if (u.selectionSet || u.docChanged) {
      const line = u.state.doc.lineAt(u.state.selection.main.head).number;
      if (line !== last && u.view.hasFocus) on.cursor((last = line));
    }
  });
  const extensions: Extension[] = [basicSetup, markdown(), theme, syntaxHighlighting(highlight), settings, notes, cardField, listen, EditorView.lineWrapping];
  const view = new EditorView({ parent, state: EditorState.create({ doc: text, extensions }) });
  return {
    view,
    text: () => view.state.doc.toString(),
    /** All of it replaced (a new story, a file opened): undo kept. */
    setText(next: string) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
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
