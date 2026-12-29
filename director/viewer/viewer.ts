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
import { allFiles, dropFiles, putFile } from '../../shared/story/local-media';
import { inlineAreaFiles, keepAreaFile, keptAreaFiles } from '../../shared/story/area-files';
import { keepCopy } from '../state';

type Config = { layers: Record<string, { sample: boolean; stream?: boolean; years: number[] }>; schemes: string[]; preview: string; director: string; presenter: string };
const cfg: Config = JSON.parse(document.getElementById('app')!.dataset.config!);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Everything wrong with the story, by line, as the site would find it. */
function check(text: string): { problems: Problem[]; cards: number } {
  const { steps, problems } = parseStory(inlineAreaFiles(text, (n) => keptAreaFiles()[n]));
  const ids = new Set(Object.keys(cfg.layers));
  const countable = new Set(Object.entries(cfg.layers).filter(([, l]) => l.sample || l.stream).map(([id]) => id));
  const years = Object.fromEntries(Object.entries(cfg.layers).map(([id, l]) => [id, l.years]));
  const all = [...problems, ...(steps.length ? mapProblems(steps, shownOf(steps), ids, cfg.schemes, countable, years) : [])];
  if (!steps.length) all.push({ line: 1, message: 'There are no cards: a story needs headings (# for a part, ## a chapter, ### a section).' });
  return { problems: all.sort((a, b) => a.line - b.line), cards: steps.length };
}

const drop = document.getElementById('drop')!;
const result = document.getElementById('result')!;
let story: Draft | null = null;

async function open(f: File) {
  if (/\.zip$/i.test(f.name)) return openZip(f);
  if (!/\.(md|markdown|txt)$/i.test(f.name)) return show(null, `“${f.name}” isn’t a story file. Stories end in .md, or come in a zip from the Story Director.`);
  // A story on its own: any photos kept from an earlier zip let go.
  await clearKept();
  read(f.name, await f.text());
}
const clearKept = async () => dropFiles('viewer', (await allFiles('viewer')).map((k) => k.name)).catch(() => {});
/** A zip from the Story Director's Download: the story's folder, its words
 *  and its photos and videos, these kept in this browser for the preview to show. */
async function openZip(f: File) {
  const { unzipSync, strFromU8 } = await import('fflate');
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(await f.arrayBuffer()));
  } catch {
    return show(null, `“${f.name}” couldn’t be opened. Is it a zip from the Story Director?`);
  }
  const paths = Object.keys(files).filter((p) => !p.endsWith('/') && !p.split('/').some((x) => x.startsWith('.') || x === '__MACOSX'));
  // Eagle's, where the zip has a story's other versions too.
  const md = paths.find((p) => /(^|\/)eagle-[^/]*\.md$/i.test(p)) ?? paths.find((p) => /\.md$/i.test(p));
  if (!md) return show(null, `There’s no story (.md) in “${f.name}”.`);
  await clearKept();
  try {
    // Its photos and videos: beside the story in its folder (or, in an older zip, under media/).
    for (const p of paths.filter((p) => p !== md && typeOf(p))) await putFile('viewer', p.split('/').pop()!, new Blob([files[p] as BlobPart], { type: typeOf(p) }));
    // An area drawn from a file beside the story: its text kept for the preview to read.
    for (const p of paths.filter((p) => /\.(geojson|json)$/i.test(p))) {
      const n = p.split('/').pop()!;
      keepAreaFile(n, strFromU8(files[p]));
      await putFile('viewer', n, new Blob([files[p] as BlobPart], { type: 'application/geo+json' }));
    }
  } catch {
    return show(null, 'Your browser couldn’t hold onto the photos. It may be out of space, or saving may be turned off.');
  }
  read(md.split('/').pop()!, strFromU8(files[md]));
}
/** A file's type from its ending, so Safari plays a video kept without one. */
const TYPES: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };
const typeOf = (p: string) => TYPES[p.split('.').pop()!.toLowerCase()] ?? '';
function read(file: string, raw: string) {
  const text = raw.replace(/\r\n?/g, '\n'); // Windows line endings as plain ones
  const name = storyTitle(text) ?? file.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' ');
  story = { name, text, saved: Date.now() };
  show(file);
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
    if (was && was.text !== story.text && !keepCopy({ ...was, saved: Date.now() }) &&
      !confirm('Your browser is full, so a copy of the story now in the Story Director couldn’t be kept in History. Replace it anyway? You can’t get it back.')) return;
    if (!keep(DRAFT_KEY, story)) return alert('Your browser couldn’t hold onto the story. It may be out of space, or saving may be turned off.');
    // Its photos go with it, for the Director to show and download.
    const kept = allFiles('viewer').then((fs) => Promise.all(fs.map((k) => putFile('draft', k.name, k.blob)))).catch(() => {});
    return void kept.then(() => location.assign(`${cfg.director}?from=viewer`));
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
