// In short: The director's side of a story page in preview: the story being
// written (kept in this browser by the director) drawn in place of the page's
// own before its script starts, and the messages between the page and the
// director around it -- where the reader is, what's wrong with the story,
// and the director asking it to go somewhere.
import { areaOf, mapProblems, storyConfig, viewOf, type ShownView } from './views';
import { esc, interpretBox, paras, parseStory, slug, type Problem, type Step, storyDraft } from './parse';
import { renderBeats, renderRail, storyModel } from './render';
import { showKept } from './local-media';
import { inlineAreaFiles, keptAreaFiles } from './area-files';

/** The story being written, as the director keeps it in this browser. */
export const DRAFT_KEY = 'ecoscapes-director-draft';
/** A story opened in the Story Viewer (/director/viewer/), kept apart from the
 *  one being written; the preview draws it with ?story=viewer. */
export const VIEWER_KEY = 'ecoscapes-viewer-story';
/** `site`: its site add-on, as the Director keeps it (director/site.ts). */
export type Draft = { name: string; text: string; saved: number; site?: import('../../director/site').Site };
/** Whose kept photos the preview shows: the Story Viewer's (?story=viewer) or the Director's. */
const keptScope = () => (typeof location !== 'undefined' && new URLSearchParams(location.search).get('story') === 'viewer' ? 'viewer' : 'draft');
/** The story being written. `inline`: its area: files written out (for the page that draws it; the director keeps the line as written). */
export function readDraft(inline = false): Draft | null {
  try {
    const key = typeof location !== 'undefined' && new URLSearchParams(location.search).get('story') === 'viewer' ? VIEWER_KEY : DRAFT_KEY;
    const d = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!d || typeof d.text !== 'string') return null;
    if (inline) (d.text = inlineAreaFiles(d.text, (n) => keptAreaFiles()[n]));
    return d;
  } catch {
    return null;
  }
}

/** Where the preview picks up after it's redrawn: the step, and the camera
 *  exactly, from its address (?at=12&cam=lng,lat,zoom,pitch,bearing). */
export type Resume = { at: number; cam?: { center: [number, number]; zoom: number; pitch: number; bearing: number } };
export function readResume(): Resume | null {
  const q = new URLSearchParams(location.search);
  if (!q.has('at')) return null;
  const c = q.get('cam')?.split(',').map(Number);
  return {
    at: Number(q.get('at')),
    cam: c && c.length === 5 && !c.some(isNaN) ? { center: [c[0], c[1]], zoom: c[2], pitch: c[3], bearing: c[4] } : undefined,
  };
}

/** Messages to the director around the preview. */
export type FromPreview =
  | { type: 'ready' }
  | { type: 'problems'; problems: Problem[] }
  | { type: 'where'; at: number; line: number; cam: string }
  | { type: 'key'; key: string }
  | { type: 'view'; line: number; text: string }
  | { type: 'directing'; on: boolean; where: string; view: string }
  /** A closer look's pin placed (a click) or dragged on the map, for its
   *  pin: line; `done` once it's let go. */
  | { type: 'pin'; at: [number, number]; done: boolean }
  /** An area being drawn on the map (area.ts): its corners or its label's
   *  place, `done` once let go. */
  | { type: 'area'; area?: [number, number][]; also?: [number, number][][]; labelAt?: [number, number]; done: boolean }
  /** The view as a 960 × 600 JPEG, as a data address (the director asked: type 'capture'); null if it couldn't be made. */
  | { type: 'captured'; data: string | null; error?: string };

/** What a redraw would change, beyond words and views: everything parsed but
 *  the paragraphs, where each heading sits in the file, each card's camera
 *  (place, tilt, turn, framing, turning) and its pin or area (the closer
 *  looks' are all in cfg.looks, put in afresh). Two texts with the same
 *  shape differ only in those, which wordsInPlace puts on the page without
 *  drawing it again. */
export function storyShape(text: string) {
  const { steps } = parseStory(text);
  return JSON.stringify(steps.map(({ text: _t, line: _l, at: _a, pitch: _p, bearing: _b, centre: _c, orbit: _o, orbitDir: _od, pin: _pin, area: _ar, boundary: _bd, label: _lb, labelAt: _la, labelStyle: _ls, pins, ...s }) =>
    ({ ...s, pins: pins?.map(({ text: _p, line: _pl, pin: _pin, area: _ar, boundary: _bd, label: _lb, labelAt: _la, labelStyle: _ls, ...q }) => q) })));
}
export const tellDirector = (m: FromPreview) => parent !== window && parent.postMessage(m, location.origin);

function tellProblems(steps: Step[], problems: Problem[], conf: ReturnType<typeof storyConfig>, layers: Record<string, { name?: string; sample?: unknown; stream?: unknown; years?: number[]; legend?: { label: string }[] }>, schemes: string[]) {
  const countable = new Set(Object.entries(layers).filter(([, l]) => l.sample || l.stream).map(([id]) => id));
  problems.push(...mapProblems(steps, conf.steps, new Set(Object.keys(layers)), schemes, countable, Object.fromEntries(Object.entries(layers).map(([id, l]) => [id, l.years ?? []])), Object.fromEntries(Object.entries(layers).map(([id, l]) => [id, (l.legend ?? []).map((k) => k.label)])), Object.fromEntries(Object.entries(layers).map(([id, l]) => [id, l.name ?? id]))));
  tellDirector({ type: 'problems', problems: problems.sort((a, b) => a.line - b.line) });
}

/** The draft's words put on the page as it is, the map left alone: each
 *  card's paragraphs, the closer looks' words and where each card's heading
 *  now sits in the file (in cfg, the page's own config, changed in place).
 *  Only for a draft with the same shape as the one drawn (storyShape). */
/** Where the draft's photos and videos are: its story's media folder (Home's,
 *  or <portal>/media/stories/<file name>/), a new story's the one its file
 *  will have once it's downloaded (named as the director names it). */
type MediaCfg = { media?: string; mediaByName?: Record<string, string>; mediaRoot?: string };
const mediaOf = (cfg: MediaCfg, name: string) => cfg.mediaByName?.[name] ?? (cfg.mediaRoot ? `${cfg.mediaRoot}${slug(name) || 'story'}/` : cfg.media);

/** Recordings with captions beside them, as the Director found them (npm run
 *  dev): the built page reads each .vtt itself, the preview is told. */
export const RECORDINGS_KEY = 'ecoscapes-director-recordings';
export type Recordings = Record<string, { clip: string; narration: string; cues: number[] }>;
function withRecordings(steps: Step[], media = '') {
  if (keptScope() !== 'draft') return;
  let had: { story: string; cards: Recordings } | null = null;
  try {
    had = JSON.parse(localStorage.getItem(RECORDINGS_KEY) ?? 'null');
  } catch { /* none */ }
  if (!had || had.story !== media) return;
  for (const s of steps) {
    const r = had.cards[s.name];
    if (r) Object.assign(s, { audio: `${media}${r.clip}`, narration: r.narration, cues: r.cues });
  }
}

/** The few words before Part 1 (home/intro-story-view.md) as the Director has them,
 *  put on the page for Story view to play (?intro). */
export const INTRO_KEY = 'ecoscapes-director-intro';
export function introDraft(page: object) {
  const cfg = page as MediaCfg;
  let text = '';
  try {
    text = JSON.parse(localStorage.getItem(INTRO_KEY) ?? 'null')?.text ?? '';
  } catch { /* none */ }
  const key = (k: string) => text.match(new RegExp(`^${k}:[ \\t]*(.+)$`, 'm'))?.[1].trim();
  if (!key('narration') && !key('audio')) return false;
  const home = cfg.mediaByName?.Home ?? `${cfg.mediaRoot?.replace(/stories\/$/, '')}home/`;
  let had: { story: string; cards: Recordings } | null = null;
  try {
    had = JSON.parse(localStorage.getItem(`${INTRO_KEY}-recording`) ?? 'null');
  } catch { /* none */ }
  const rec = had ? Object.values(had.cards)[0] : null;
  const el = document.createElement('div');
  el.id = 'read-intro';
  el.hidden = true;
  Object.assign(el.dataset, {
    title: text.match(/^# (.+)$/m)?.[1].replace(/\s*\{#.*\}\s*$/, '').trim() ?? '',
    narration: rec?.narration ?? key('narration') ?? '',
    ...(rec || key('audio') ? { audio: `${home}${rec?.clip ?? key('audio')}` } : {}),
    cues: rec?.cues.join(' ') ?? key('cues') ?? '',
  });
  document.body.append(el);
  return true;
}

/** The draft stamp, shown as the story in hand says. */
const markDraft = (text: string) => document.getElementById('draft-mark')?.toggleAttribute('hidden', !storyDraft(text));

/** The words each card shows, as last put there (by applyDraft or
 *  wordsInPlace), by the card's box. */
const shownWords = new WeakMap<Element, string>();
const wordsBox = (i: number, s: Step) => document.querySelector(`.beat[data-i="${i}"] ${s.kind === 'act' ? '.act-words' : '.card'}`);

export function wordsInPlace(cfg: { steps: object[]; looks: unknown; told: Record<string, { html: string }>; story: unknown; layers: Record<string, { sample?: unknown }> } & MediaCfg, schemes: string[]) {
  const draft = readDraft(true);
  if (!draft) return;
  markDraft(draft.text);
  const { steps, problems } = parseStory(draft.text, undefined, { media: mediaOf(cfg, draft.name) });
  withRecordings(steps, mediaOf(cfg, draft.name));
  const conf = storyConfig(storyModel(steps), draft.name, draft.text);
  // Each card's camera as it's written now (the same cards, in the same order).
  // A side path's view is its node's first card's, as applyDraft makes it.
  const toldDone = new Set<string>();
  conf.steps.forEach((v, i) => {
    const s = cfg.steps[i];
    if (!s) return;
    Object.assign(s, { at: v.at, pitch: v.pitch, bearing: v.bearing, centre: v.centre, orbit: v.orbit, orbitDir: v.orbitDir, area: undefined, boundary: undefined, rings: undefined, spot: undefined, label: undefined, labelAt: undefined, labelStyle: undefined }, areaOf(v));
    const t = (v.kind !== 'stop' && !toldDone.has(v.node) ? cfg.told?.[v.node] : null) as Partial<ShownView> | null;
    if (v.kind !== 'stop') toldDone.add(v.node);
    if (t) {
      const { map: _m, ...view } = viewOf(conf.steps, i);
      delete t.centre;
      delete t.orbitDir;
      Object.assign(t, view);
    }
  });
  steps.forEach((s, i) => {
    const box = wordsBox(i, s), html = paras(s.text) + interpretBox(s);
    const head = box?.querySelector(':scope > h2, :scope > h3');
    if (s.kind !== 'stop' && cfg.told[s.node]) cfg.told[s.node].html = paras(s.text);
    // Only a card whose words changed: the rest left as they are, so a video
    // playing on the card on show isn't put back to its start (or blanked),
    // and a long story's 170-odd cards aren't all written again each pause.
    if (!box || !head || shownWords.get(box) === html) return;
    box.querySelectorAll(':scope > p, :scope > figure.media, :scope > .interpret').forEach((p) => p.remove());
    head.insertAdjacentHTML('afterend', html);
    shownWords.set(box, html);
  });
  cfg.looks = conf.looks;
  cfg.story = conf.story;
  tellProblems(steps, problems, conf, cfg.layers, schemes);
  // Photos and videos added in the Director, kept in this browser, in place of the files to come.
  void showKept(document, mediaOf(cfg, draft.name), keptScope());
  dispatchEvent(new Event('story:tags')); // legend tags read again against the draft's maps
}

/** The draft drawn into the page: its part titles and cards in place of the
 *  page's (the closing one kept), its rail map, and the config the page's
 *  script reads, with every layer the page has to hand. Story arcs come
 *  through where the page has the ontology's; its tags and Learn more are
 *  left out.
 *  Problems with the story, the maps included, go to the director. */
export function applyDraft(story: HTMLElement, schemes: string[]) {
  const draft = readDraft(true);
  if (!draft) return;
  markDraft(draft.text);
  const cfg = JSON.parse(story.dataset.config!);
  const { steps, problems } = parseStory(draft.text, undefined, { media: mediaOf(cfg, draft.name) });
  withRecordings(steps, mediaOf(cfg, draft.name));
  const m = storyModel(steps);
  const conf = storyConfig(m, draft.name, draft.text);
  tellProblems(steps, problems, conf, cfg.layers, schemes);
  if (!steps.length) return;
  const beats = story.querySelector('.steps')!;
  beats.querySelectorAll('.beat:not(.outro)').forEach((b) => b.remove());
  // Story arcs, where the page has the ontology's (a portal with one): each
  // card with a concept's number shows Explore Its Arc, as the page will.
  const arcs: Record<string, { vulnerable_to: string[]; buffered_by: string[]; reinforces: string[] }> = cfg.arcs ?? {};
  const arcStops = (node: string) => {
    const a = arcs[node];
    if (!a) return 0;
    const n = a.vulnerable_to.filter((x) => x !== node).length + new Set([...a.buffered_by, ...a.reinforces].filter((x) => x !== node)).size;
    return n ? n + 2 : 0;
  };
  beats.insertAdjacentHTML('afterbegin', renderBeats(m, Object.keys(arcs).length ? { arcStops, connections: true } : {}));
  void showKept(beats, mediaOf(cfg, draft.name), keptScope());
  // Each card's words as drawn, so wordsInPlace changes only those that change.
  steps.forEach((s, i) => {
    const box = wordsBox(i, s);
    if (box) shownWords.set(box, paras(s.text) + interpretBox(s));
  });
  const outro = beats.querySelector<HTMLElement>('.outro')!;
  outro.dataset.i = String(steps.length);
  // Any story but Home's ends as a story's own page does (HomePage.astro).
  if (draft.name !== 'Home') {
    const map = outro.querySelector<HTMLAnchorElement>('a.button[href*="/map"]')?.href ?? '/map/';
    outro.querySelector('.act-words')!.innerHTML =
      `<h2>${esc(draft.name)}</h2><p>That's the end of the story. Every map in it, and many more, can be explored in the EcoScapes Map.</p>` +
      `<div class="outro-actions"><a class="button gold" href="${esc(map)}">Open the Map</a><a class="button blue" href="#${esc(steps[0].id)}">Back to the Start</a></div>`;
  }
  document.querySelector('.track')!.innerHTML = renderRail(m);
  // Each card as its own side path (a closer look's heading names its
  // section's); a concept the draft has no card for, as the page told it.
  const drafted: Record<string, ShownView & { name: string; html: string; anchor: string }> = {};
  steps.forEach((s, i) => {
    if (s.kind !== 'stop') drafted[s.node] ??= { name: s.name, html: paras(s.text), ...viewOf(conf.steps, i), anchor: s.id };
  });
  const told = { ...(Object.keys(arcs).length ? cfg.told : {}), ...drafted };
  const anchorOf = { ...(Object.keys(arcs).length ? cfg.anchorOf : {}), ...Object.fromEntries(steps.filter((s) => s.kind !== 'stop').map((s) => [s.node, s.id])) };
  story.dataset.config = JSON.stringify({ ...cfg, ...conf, told, anchorOf, arcs });
  dispatchEvent(new Event('story:tags'));
}
