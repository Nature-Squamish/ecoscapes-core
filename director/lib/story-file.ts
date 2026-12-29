// In short: The story file, the one copy, as the director keeps it: plain
// text until Edit as Markdown is first opened, then the editor
// (./editor, CodeMirror), loaded only then. The same few calls either way.
import type { Change } from './build';
import type { Editor } from './editor';

type On = { change: () => void; cursor: (line: number) => void; allow: (was: string, next: string) => boolean };
/** A change in characters, as CodeMirror makes it. */
type Edit = { from: number; to: number; insert: string };

/** A line-by-line change (lines from..to, 0-based, become `insert`) in
 *  characters: as the editor's own `apply` places it, a heading on the
 *  file's last line getting its settings on new lines after it. */
export function editOf(text: string, c: Change): Edit {
  const starts = [0];
  for (let k = text.indexOf('\n'); k >= 0; k = text.indexOf('\n', k + 1)) starts.push(k + 1);
  const lines = starts.length;
  const past = c.from >= lines;
  const from = past ? text.length : starts[c.from];
  const to = c.to >= lines ? text.length : starts[c.to];
  return { from, to, insert: (past ? '\n' : '') + c.insert.map((l) => `${l}\n`).join('') };
}

/** Most changes kept to hand to the editor's undo when it opens: as many as
 *  it keeps itself (CodeMirror's history, 100 at least). Older ones are
 *  folded into the text it starts from. */
const KEEP = 100;

/** The Markdown editor is most of the director's code (CodeMirror), and it's
 *  hidden until asked for, so it's loaded then. Until it is, the text is
 *  kept here, and each change the cards and the form make is kept too, to
 *  be made again in the editor when it opens, so Undo there still steps
 *  back through them, as it would have with the editor there all along. */
export function createStoryFile(parent: HTMLElement, text: string, on: On) {
  let ed: Editor | null = null;
  let loading: Promise<Editor> | null = null;
  let base = text;
  const edits: Edit[] = [];
  let mark: { from: number; to: number } | null = null;
  const change = (e: Edit) => {
    text = text.slice(0, e.from) + e.insert + text.slice(e.to);
    edits.push(e);
    while (edits.length > KEEP) {
      const o = edits.shift()!;
      base = base.slice(0, o.from) + o.insert + base.slice(o.to);
    }
    on.change();
  };
  const file = {
    text: () => (ed ? ed.text() : text),
    lines: () => file.text().split('\n'),
    /** All of it replaced (a new story, a file opened): undo kept. */
    setText(next: string) {
      if (ed) return ed.setText(next);
      change({ from: 0, to: text.length, insert: next });
    },
    /** Another version of the story: Undo doesn't go back to the one before. */
    swapText(next: string) {
      if (ed) return ed.swapText(next);
      text = base = next;
      edits.length = 0;
      on.change();
    },
    /** Lines from..to (0-based) become `insert`, the cursor left on the card. */
    apply(c: Change) {
      if (ed) return ed.apply(c);
      change(editOf(text, c));
    },
    cursorLine: () => (ed ? ed.cursorLine() : 1),
    hasFocus: () => !!ed?.view.hasFocus,
    /** To line n (from 1), shown near the top; the cursor there too if `place`. */
    goTo: (n: number, place = true) => ed?.goTo(n, place),
    /** Lines from..to (from 1) lit as the card on show; null for none. */
    mark(range: { from: number; to: number } | null) {
      if (ed) ed.mark(range);
      else mark = range;
    },
    focus: () => ed?.focus(),
    /** The editor, loaded and shown (the first time, with the text and the
     *  changes made so far). */
    open(): Promise<Editor> {
      if (ed) {
        ed.view.requestMeasure();
        return Promise.resolve(ed);
      }
      return (loading ??= import('./editor').then(
        ({ createEditor }) => {
          const made = createEditor(parent, base, on, edits.splice(0));
          if (mark) made.mark(mark);
          ed = made;
          return made;
        },
        (err) => {
          // Not loaded (offline, or a new release since the page opened):
          // asked for again the next time.
          loading = null;
          throw err;
        },
      ));
    },
  };
  return file;
}
export type StoryFile = ReturnType<typeof createStoryFile>;
