// In short: The Story Viewer's workings: a story file dropped or chosen, read
// in this browser, checked as the site would check it (the story's own
// problems, and its maps: layers, colours, years and charts the site has);
// then the story shown as readers see it, or in Present mode (the story page
// in preview, drawing the file kept here under its own name, apart from the
// Story Director's), or put into the Story Director to fix.
import { parseStory, storyTitle, type Problem } from '../../shared/story/parse';
import { mapProblems, shownOf } from '../../shared/story/views';
import { DRAFT_KEY, VIEWER_KEY, readDraft, type Draft } from '../../shared/story/preview';
import { openSlides, slidesUrl } from '../../shared/story/present';

type Config = { layers: Record<string, { sample: boolean; years: number[] }>; schemes: string[]; preview: string; director: string; presenter: string };
const cfg: Config = JSON.parse(document.getElementById('app')!.dataset.config!);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const VERSIONS = 'ecoscapes-director-versions';

/** Everything wrong with the story, by line, as the site would find it. */
function check(text: string): { problems: Problem[]; cards: number } {
  const { steps, problems } = parseStory(text);
  const ids = new Set(Object.keys(cfg.layers));
  const countable = new Set(Object.entries(cfg.layers).filter(([, l]) => l.sample).map(([id]) => id));
  const years = Object.fromEntries(Object.entries(cfg.layers).map(([id, l]) => [id, l.years]));
  const all = [...problems, ...(steps.length ? mapProblems(steps, shownOf(steps), ids, cfg.schemes, countable, years) : [])];
  if (!steps.length) all.push({ line: 1, message: 'There are no cards: a story needs headings (# for a part, ## a chapter, ### a section).' });
  return { problems: all.sort((a, b) => a.line - b.line), cards: steps.length };
}

const drop = document.getElementById('drop')!;
const result = document.getElementById('result')!;
let story: Draft | null = null;

async function open(f: File) {
  if (!/\.(md|markdown|txt)$/i.test(f.name)) return show(null, `“${f.name}” isn’t a story file. Stories end in .md.`);
  const text = (await f.text()).replace(/\r\n?/g, '\n'); // Windows line endings as plain ones
  const name = storyTitle(text) ?? f.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' ');
  story = { name, text, saved: Date.now() };
  show(f.name);
}
/** Back to the drop zone, for another file: beside the story's name. */
const again = '<button type="button" class="link" data-go="again">Open another file</button>';
function show(file: string | null, error?: string) {
  drop.hidden = true;
  result.hidden = false;
  if (!story || error) {
    result.innerHTML = `<div class="r-head"><h2>That didn’t work</h2>${again}</div><div class="status bad">${esc(error ?? 'Something went wrong reading that file. Try opening it again.')}</div>`;
    return;
  }
  const { problems, cards } = check(story.text);
  const n = problems.length;
  result.innerHTML =
    `<div class="r-head"><h2>${esc(story.name)}</h2>${again}</div><p class="meta">${esc(file ?? '')} · ${cards} card${cards === 1 ? '' : 's'}</p>` +
    (n
      ? `<div class="status bad"><div><b>${n === 1 ? 'There’s 1 thing' : `There are ${n} things`} to fix before it’s ready</b><ul>${problems.map((p) => `<li><small>Line ${p.line}</small>${esc(p.message)}</li>`).join('')}</ul></div></div>` +
        '<div class="acts"><button type="button" class="pill gold" data-go="fix">Fix in the Story Director</button><button type="button" class="pill" data-go="view">View it anyway</button></div>' +
        '<p class="hint">We’ll open it in the Story Director and mark the cards that need fixing. Don’t worry about anything you have open there, it’s saved in History.</p>'
      : '<div class="status ok"><b>All good. This story is ready to go.</b></div>' +
        '<div class="acts"><button type="button" class="pill gold" data-go="view">View the story</button><button type="button" class="pill blue" data-go="present">Present it</button><button type="button" class="pill" data-go="fix">Edit in the Story Director</button></div>' +
        '<p class="hint">Present it opens your slides in a new window. Drag that onto the projector and press <b>F</b> for full screen. This window becomes your speaker notes. If nothing opens, allow pop-ups for this site.</p>' +
        '<p class="hint blocked" hidden>Your browser blocked the slides window. Allow pop-ups for this site, then press Present it again.</p>');
}
function keep(key: string, d: Draft) {
  try {
    localStorage.setItem(key, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}
result.addEventListener('click', (e) => {
  const go = (e.target as Element).closest<HTMLElement>('[data-go]')?.dataset.go;
  if (!go) return;
  if (go === 'again') {
    story = null;
    result.hidden = true;
    drop.hidden = false;
    return;
  }
  if (!story) return;
  if (go === 'fix') {
    // The story open in the director kept as an earlier version, then this one put in its place.
    const was = readDraft();
    if (was && was.text !== story.text) {
      try {
        const all = JSON.parse(localStorage.getItem(VERSIONS) ?? '[]') as Draft[];
        localStorage.setItem(VERSIONS, JSON.stringify([{ ...was, saved: Date.now() }, ...all].slice(0, 20)));
      } catch {}
    }
    if (!keep(DRAFT_KEY, story)) return alert('Your browser couldn’t hold onto the story. It may be out of space, or saving may be turned off.');
    return location.assign(`${cfg.director}?from=viewer`);
  }
  if (!keep(VIEWER_KEY, story)) return alert('Your browser couldn’t hold onto the story. It may be out of space, or saving may be turned off.');
  const page = `${cfg.preview}?story=viewer`;
  if (go === 'present') {
    // As P on a story does (shared/story/present.ts): the slides in a pop-up
    // window of their own, and this one the presenter's notes, kept in step.
    if (!openSlides(slidesUrl(page))) return void (result.querySelector<HTMLElement>('.blocked')!.hidden = false);
    const notes = new URL(cfg.presenter, location.href);
    notes.searchParams.set('story', page);
    return location.assign(notes.toString());
  }
  location.assign(page);
});

const input = document.getElementById('file') as HTMLInputElement;
input.addEventListener('change', () => {
  const f = input.files?.[0];
  input.value = '';
  if (f) open(f);
});
// Dropped anywhere on the page.
let depth = 0;
addEventListener('dragenter', (e) => (e.preventDefault(), depth++, document.body.classList.add('dragging')));
addEventListener('dragleave', () => --depth <= 0 && ((depth = 0), document.body.classList.remove('dragging')));
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  depth = 0;
  document.body.classList.remove('dragging');
  const f = e.dataTransfer?.files?.[0];
  if (f) open(f);
});
