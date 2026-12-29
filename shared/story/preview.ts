// In short: The director's side of a story page in preview: the story being
// written (kept in this browser by the director) drawn in place of the page's
// own before its script starts, and the messages between the page and the
// director around it -- where the reader is, what's wrong with the story,
// and the director asking it to go somewhere.
import type { Level } from '../lib/reader';
import { areaOf, mapProblems, readConfig, shownOf, storyConfig, viewOf, type ShownView } from './views';
import { esc, interpretBox, paras, parseStory, slug, type Problem, type Step, storyDraft } from './parse';
import { AUDIO_DATA, audioData, renderBeats, renderRail, storyModel } from './render';
import { showKept, swapKept } from './local-media';
import { inlineAreaFiles, keptAreaFiles } from './area-files';

/** The story being written, as the director keeps it in this browser. */
export const DRAFT_KEY = 'ecoscapes-director-draft';
/** A story opened in the Story Viewer (/director/viewer/), kept apart from the
 *  one being written; the preview draws it with ?story=viewer. */
export const VIEWER_KEY = 'ecoscapes-viewer-story';
/** `site`: its site add-on, as the Director keeps it (director/site.ts). */
export type Draft = { name: string; text: string; saved: number; site?: import('../../director/site').Site;
  /** The version open, if it's one for a level of reader; none, the main story. */
  level?: Level;
  /** Whether it's been changed since it was opened or last saved to the portal. */
  edited?: boolean;
  /** The story's other versions, as they were left (director/versions.ts). */
  others?: Others };
/** A story's versions: the main one, and one for each level that has its own. */
export type VersionKey = 'main' | Level;
export type Other = { text: string; edited?: boolean };
export type Others = Partial<Record<VersionKey, Other>>;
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
  /** Where the player has got to (the director works it: type 'sound'). */
  | { type: 'sound'; t: number; d: number; paused: boolean }
  /** Story view or Explore, as the page now is. */
  | { type: 'look'; story: boolean }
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
 *  (place, tilt, turn, framing, turning), its pin or area (the closer
 *  looks' are all in cfg.looks, put in afresh), its map and years, and its
 *  narration with what's timed to it (the beat's data-*). Two texts with the same
 *  shape differ only in those, which wordsInPlace puts on the page without
 *  drawing it again. */
export function storyShape(text: string) {
  const { steps } = parseStory(text);
  return JSON.stringify(steps.map(({ text: _t, line: _l, name: _nm, id: _id, node: _nd, references: _rf, present: _pr, chartDesc: _cd, at: _a, map: _m, years: _y, yearsAt: _ya, layersAt: _ly, views: _v, legend: _lg, hold: _h, pause: _pa, narration: _n, audio: _au, cues: _cu, cues2: _c2, secs: _se, action: _ac, pitch: _p, bearing: _b, centre: _c, orbit: _o, orbitDir: _od, pin: _pin, area: _ar, boundary: _bd, label: _lb, labelAt: _la, labelStyle: _ls, pins, ...s }) =>
    ({ ...s, pins: pins?.map(({ text: _p, line: _pl, pin: _pin, area: _ar, boundary: _bd, label: _lb, labelAt: _la, labelStyle: _ls, ...q }) => q) })));
}
/** What each card's map shows, for telling whether the one on screen has to be put on again. */
export const mapsOf = (text: string) => shownOf(parseStory(text).steps).map((s) => JSON.stringify([s.map, s.years, s.chart]));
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
  nameStory(draft.name);
  // Each card's camera as it's written now (the same cards, in the same order).
  // A side path's view is its node's first card's, as applyDraft makes it.
  const toldDone = new Set<string>();
  conf.steps.forEach((v, i) => {
    const s = cfg.steps[i];
    if (!s) return;
    Object.assign(s, { map: v.map, years: v.years, chart: v.chart, at: v.at, pitch: v.pitch, bearing: v.bearing, centre: v.centre, orbit: v.orbit, orbitDir: v.orbitDir, area: undefined, boundary: undefined, rings: undefined, spot: undefined, label: undefined, labelAt: undefined, labelStyle: undefined }, areaOf(v));
    const t = (v.kind !== 'stop' && !toldDone.has(v.node) ? cfg.told?.[v.node] : null) as Partial<ShownView> | null;
    if (v.kind !== 'stop') toldDone.add(v.node);
    if (t) {
      const { map: _m, ...view } = viewOf(conf.steps, i);
      delete t.centre;
      delete t.orbitDir;
      Object.assign(t, view);
    }
  });
  const arcs = (cfg as { arcs?: Parameters<typeof extrasOf>[0] }).arcs ?? {};
  const fresh = cardsOf(storyModel(steps), arcs);
  steps.forEach((s, i) => {
    // Its narration and what's timed to it: read from the beat as it plays.
    const beat = document.querySelector(`.beat[data-i="${i}"]`), data = audioData(s);
    for (const k of AUDIO_DATA) {
      if (data[k] === undefined) beat?.removeAttribute(`data-${k}`);
      else beat?.setAttribute(`data-${k}`, data[k]!);
    }
    const was = drawn.get(String(i)), now = fresh.get(String(i));
    if (beat && was && now) patchCard(beat, was, now);
    const box = wordsBox(i, s), html = paras(s.text) + interpretBox(s);
    const head = box?.querySelector(':scope > h2, :scope > h3');
    // Only a card whose words changed: the rest left as they are, so a video
    // playing on the card on show isn't put back to its start (or blanked),
    // and a long story's 170-odd cards aren't all written again each pause.
    if (!box || !head || shownWords.get(box) === html) return;
    box.querySelectorAll(':scope > p:not(.present-line), :scope > figure.media, :scope > .interpret').forEach((p) => p.remove());
    (box.querySelector(':scope > .present-line') ?? head).insertAdjacentHTML('afterend', html);
    shownWords.set(box, html);
  });
  drawn = fresh;
  // The line down the left (three copies of it) and the names the page reads.
  steps.forEach((s, i) => {
    if (s.kind === 'stop') return;
    for (const a of document.querySelectorAll<HTMLAnchorElement>(`.track a[data-i="${i}"]`)) {
      a.href = `#${s.id}`;
      (a.querySelector('.nm') ?? a).textContent = s.name;
    }
  });
  const c = cfg as unknown as { steps: { id: string; node: string }[]; names: string[]; told: Record<string, object>; anchorOf?: Record<string, string> };
  c.names = conf.names;
  conf.steps.forEach((v, i) => Object.assign(c.steps[i] ?? {}, { id: v.id, node: v.node }));
  steps.forEach((s, i) => {
    if (s.kind === 'stop') return;
    (c.anchorOf ??= {})[s.node] ??= s.id;
    Object.assign((c.told[s.node] ??= { ...viewOf(conf.steps, i), anchor: s.id }), { name: s.name, html: paras(s.text), anchor: s.id });
  });
  cfg.looks = conf.looks;
  cfg.story = conf.story;
  tellProblems(steps, problems, conf, cfg.layers, schemes);
  // Photos and videos added in the Director, kept in this browser, in place of the files to come.
  // Those already known swapped in at once, so a clip that's playing isn't
  // taken for another one. Once any new ones are in, the player is told again.
  swapKept(document);
  void showKept(document, mediaOf(cfg, draft.name), keptScope()).then(() => dispatchEvent(new Event('story:words')));
  dispatchEvent(new Event('story:tags')); // legend tags read again against the draft's maps
}

/** The draft drawn into the page: its part titles and cards in place of the
 *  page's (the closing one kept), its rail map, and the config the page's
 *  script reads, with every layer the page has to hand. Story arcs come
 *  through where the page has the ontology's; its tags and Learn more are
 *  left out.
 *  Problems with the story, the maps included, go to the director. */
/** The story's name in the preview's header. */
const nameStory = (name: string) => document.querySelectorAll('.story-name').forEach((e) => e.textContent !== name && (e.textContent = name));

/** What the cards are drawn with beyond the story: its arcs' buttons, where the page has them. */
function extrasOf(arcs: Record<string, { vulnerable_to: string[]; buffered_by: string[]; reinforces: string[] }>) {
  const arcStops = (node: string) => {
    const a = arcs[node];
    if (!a) return 0;
    const n = a.vulnerable_to.filter((x) => x !== node).length + new Set([...a.buffered_by, ...a.reinforces].filter((x) => x !== node)).size;
    return n ? n + 2 : 0;
  };
  return Object.keys(arcs).length ? { arcStops, connections: true } : {};
}

/** The cards as last drawn from the draft, each as renderBeats made it (before
 *  the page added to them), by step number: what a change is told against. */
let drawn = new Map<string, Element>();
function cardsOf(m: ReturnType<typeof storyModel>, arcs: Parameters<typeof extrasOf>[0]) {
  const t = document.createElement('template');
  t.innerHTML = renderBeats(m, extrasOf(arcs));
  return new Map([...t.content.children].map((c) => [(c as HTMLElement).dataset.i!, c]));
}
/** The parts of a card that are put in afresh when they change, and where each
 *  goes if the card had none: after the last thing `after` finds, or before
 *  the first `before` does. */
const PARTS: { sel: string; after?: string; before?: string }[] = [
  { sel: '.over.where', before: 'h2, h3' },
  { sel: '.place', before: 'h2, h3' },
  { sel: '.present-line', after: 'h2, h3' },
  { sel: '.toc', before: '.looks, .actions, .explore-arc, .card-legend' },
  { sel: '.looks', before: '.actions, .explore-arc, .card-legend' },
  { sel: '.card-chart > .chart-desc', before: '.card-chart > figure' },
  { sel: 'figure.chart:not(.in-card) > .chart-desc', before: 'figure.chart:not(.in-card) > .chart-toggle' },
  { sel: '.read-refs' },
];
/** A card's heading, references and the rest brought up to date, only what
 *  changed: the card itself, and what the page has put in it, left be. */
function patchCard(beat: Element, was: Element, now: Element) {
  for (const a of ['id', 'data-node', 'style']) {
    const v = now.getAttribute(a);
    if (v !== was.getAttribute(a) && v !== null) beat.setAttribute(a, v);
  }
  const head = now.querySelector('h2, h3'), live = beat.querySelector('h2, h3');
  if (head && live && head.innerHTML !== was.querySelector('h2, h3')?.innerHTML) live.innerHTML = head.innerHTML;
  const html = (el: Element, sel: string) => [...el.querySelectorAll(sel)].map((x) => x.outerHTML).join('');
  for (const { sel, after, before } of PARTS) {
    if (html(was, sel) === html(now, sel)) continue;
    const old = [...beat.querySelectorAll(sel)], fresh = [...now.querySelectorAll(sel)].map((x) => x.cloneNode(true));
    if (old.length) old[0].before(...fresh);
    else if (after) [...beat.querySelectorAll(after)].at(-1)?.after(...fresh);
    else if (before) beat.querySelector(before)?.before(...fresh);
    else (beat.querySelector(':scope > .stack, :scope > .act-words') ?? beat).append(...fresh);
    old.forEach((x) => x.remove());
  }
}

export function applyDraft(story: HTMLElement, schemes: string[]) {
  const draft = readDraft(true);
  if (!draft) return;
  markDraft(draft.text);
  const cfg = readConfig(story.dataset.config!);
  const { steps, problems } = parseStory(draft.text, undefined, { media: mediaOf(cfg, draft.name) });
  withRecordings(steps, mediaOf(cfg, draft.name));
  const m = storyModel(steps);
  const conf = storyConfig(m, draft.name, draft.text);
  nameStory(draft.name);
  tellProblems(steps, problems, conf, cfg.layers, schemes);
  if (!steps.length) return;
  const beats = story.querySelector('.steps')!;
  beats.querySelectorAll('.beat:not(.outro)').forEach((b) => b.remove());
  // Story arcs, where the page has the ontology's (a portal with one): each
  // card with a concept's number shows Explore Its Arc, as the page will.
  const arcs: Record<string, { vulnerable_to: string[]; buffered_by: string[]; reinforces: string[] }> = cfg.arcs ?? {};
  beats.insertAdjacentHTML('afterbegin', renderBeats(m, extrasOf(arcs)));
  drawn = cardsOf(m, arcs);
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
