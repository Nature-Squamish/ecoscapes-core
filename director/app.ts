// In short: The Story Director's workings: the story file (the one copy, kept
// as plain text until Edit as Markdown first opens its editor), saved in this browser as
// it changes, with earlier versions; the cards (./tree), the card picked
// (./form) and the story itself (./stage) kept in step with it and each
// other; framing a card's view on the map; opening, starting and
// downloading a story, with its site add-on if it has one (./site); and the
// keys.
import { createStoryFile, editOf } from './lib/story-file';
import type { Change } from './lib/build';
import * as B from './lib/build';
import { DRAFT_KEY, readDraft, type Draft, type Others, type VersionKey } from '../shared/story/preview';
import { areaFileNames } from '../shared/story/area-files';
import { parseStory, slug, storyCategory, storyCover, storyCredit, storyDraft, storyIntro, storyListed, storyTitle, withCategory, withCover, withCredit, withDraft, withIntro, withListed, withTitle, readPlace, storyPinLine, withPinLine, type CreditKey, type Problem } from '../shared/story/parse';
import { allFiles, dropFiles, putFile } from '../shared/story/local-media';
import { createStage, isStory, screenOf, type Mode } from './stage';
import { RECORDINGS_KEY } from '../shared/story/preview';
import { createPop, type Opt } from './pop';
import { createForm, stepLine, layersShown } from './form';
import { createTree } from './tree';
import './tip';
import { keptFor, mergeAreaFiles, tidyKept, zipStory } from './media';
import { createNarration, stale, type Which } from './narration';
import { editViews, viewsIn } from '../shared/story/view-at';
import { createPages } from './pages';
import { createSite, siteFiles, siteFrom, siteMissing, type Site } from './site';
import { othersOf, portalVersions, VERSION_KEYS, versionFile, versionName, levelCopy, partsKey, withParts } from './versions';
import { LEVELS, type Level } from '../shared/lib/reader';
import { aiPrompt, day, esc, keepCopy, markSaved, savedStories, starter, store, time, VERSIONS, type Config } from './state';

const app = document.getElementById('app')!;
const cfg: Config = JSON.parse(app.dataset.config!);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const home = cfg.hasHome ? cfg.stories[0] : null;

// ---- A word about what just happened ----
const toast = $('toast');
let toastOff = 0;
function note(html: string) {
  toast.innerHTML = html;
  toast.hidden = false;
  clearTimeout(toastOff);
  toastOff = window.setTimeout(() => (toast.hidden = true), 5000);
}

// ---- Kept in this browser ----
const nameEl = $<HTMLTextAreaElement>('name');
/** The name box as tall as its lines: the whole name, never cut short. */
const showName = () => {
  nameEl.style.height = 'auto';
  nameEl.style.height = `${nameEl.scrollHeight + 2}px`;
};
addEventListener('resize', showName);
/** Saved, said quietly (on the name, pointed at); not saved, said out loud, once. */
let saveFailed = false;
const savedSay = (t: number) => (nameEl.title = `Your story’s name. Last saved at ${time(t)}, in this browser only. Download it to share it.`);
const firstVisit = !readDraft();
let draft: Draft = readDraft() ?? (home ? { name: home.name, text: home.text, saved: 0 } : { name: 'A new story', text: starter(cfg.layers), saved: 0 });
/** The version open (none: the main story), whether it's been changed, and the
 *  story's others as they were left. A draft from before there were versions
 *  has the portal's. */
let level: Level | undefined = draft.level;
let edited = draft.edited ?? true;
let others: Others = draft.others ?? othersOf(portalVersions(cfg.stories, draft.name), draft.level ?? 'main');
// Photos kept in this browser that neither this story nor its History names
// any more, let go.
const stories = savedStories();
if (stories) void tidyKept(stories.flatMap((v) => [v.text, ...Object.values(v.others ?? {}).map((o) => o.text)]), stories.map((v) => v.site));
let lastVersion = 0, versionTried = 0;
function save() {
  // Whatever was waiting to save, saved now: not saved again after.
  clearTimeout(saveSoon);
  saveSoon = 0;
  const site = siteUi?.get();
  const text = editor.text();
  if (text !== draft.text) edited = true;
  draft = { name: nameEl.value.trim() || 'Untitled story', text, saved: Date.now(), edited, others: { ...others }, ...(level ? { level } : {}), ...(site ? { site } : {}) };
  showDraft();
  narration.refresh();
  const ok = store.set(DRAFT_KEY, draft);
  markSaved(ok);
  if (ok) ((saveFailed = false), savedSay(draft.saved));
  else if (!saveFailed) ((saveFailed = true), note('Your browser couldn’t save your work, so please <b>Download</b> it now to be safe.'));
  // A copy every five minutes; one that couldn't be kept tried again in a
  // minute, not on every pause in typing.
  if (Date.now() - lastVersion > 5 * 60_000 && Date.now() - versionTried > 60_000) keepVersion();
}
/** A copy of the story kept in History (keepCopy); false if it couldn't be. */
function keepVersion() {
  versionTried = Date.now();
  if (!keepCopy({ ...draft, saved: Date.now() })) return false;
  lastVersion = Date.now();
  listVersions();
  return true;
}
/** When a copy was kept: today and yesterday by name, earlier by date; and the time. */
function when(t: number) {
  const d = new Date(t), now = new Date(), days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : day(t)}, ${time(t)}`;
}
function listVersions() {
  const all = store.get<Draft[]>(VERSIONS, []);
  $('versions').innerHTML = all.length
    ? all.map((v, k) => `<button type="button" data-version="${k}"><span class="nm">${esc(v.name)}${v.level ? ` (${versionName(v.level)})` : ''}</span><span class="when">${when(v.saved)}</span></button>`).join('')
    : '<p class="none">Nothing here yet. A copy is saved every few minutes while you write.</p>';
}

// ---- The story file: the one copy ----
let saveSoon = 0, showSoon = 0;
// Leaving (the tab closed, reloaded or put away) inside the wait before a
// save: saved now, so the last few words typed aren't lost.
const saveNow = () => saveSoon && (clearTimeout(saveSoon), (saveSoon = 0), save());
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveNow());
const editor = createStoryFile($('editor'), draft.text, {
  allow: (was, next) => !level || partsKey(was) === partsKey(next) || (note(PARTS_SAY), false),
  change() {
    clearTimeout(saveSoon);
    saveSoon = window.setTimeout(save, 300);
    clearTimeout(showSoon);
    showSoon = window.setTimeout(() => stage.changed(), 120);
    refresh();
  },
  cursor(line) {
    // Typing in the file: the card it's in picked, and shown.
    const c = [...cards].reverse().find((x) => x.head + 1 <= line);
    if (c && c.n !== sel) pick(c.n);
  },
});
nameEl.value = draft.name;
showName();
// One line of words, wrapped over two: Enter is done, and a pasted line break is a space.
nameEl.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), nameEl.blur()));
nameEl.addEventListener('input', () => {
  if (/\n/.test(nameEl.value)) nameEl.value = nameEl.value.replace(/\s*\n\s*/g, ' ');
  showName();
  clearTimeout(saveSoon);
  saveSoon = window.setTimeout(save, 300);
});
if (draft.saved) savedSay(draft.saved);
listVersions();

// ---- Its site add-on: the 360° photo that opens the story at a post (./site) ----
const siteOn = $<HTMLInputElement>('site-on'), siteRow = $('site-row');
const siteUi = createSite({
  form: $('site-form'),
  view: $('site-view'),
  sites: cfg.sites,
  base: cfg.base,
  changed() {
    clearTimeout(saveSoon);
    saveSoon = window.setTimeout(save, 300);
    showSite();
  },
  note,
  pinMode: (on, at) => stage.send({ type: 'pin', on, at }),
});
siteUi.set(draft.site);
showSite();
/** The switch, and the opening page's row (marked when it's missing something), as the site is. */
function showSite() {
  const s = siteUi.get(), on = !!s?.on && !whose().isHome;
  siteOn.checked = on;
  siteOn.closest('label')!.hidden = whose().isHome;
  siteRow.hidden = !on;
  $('site-bad').hidden = !s || !siteMissing(s).length;
  if (!on && app.classList.contains('siting')) siting(false);
}
/** The opening page in the panel, in place of the card picked; or back. */
function siting(on: boolean) {
  if (on) introducing(false);
  if (on === app.classList.contains('siting')) return;
  app.classList.toggle('siting', on);
  siteRow.setAttribute('aria-selected', String(on));
  $('form').hidden = on;
  $('site-form').hidden = !on;
  siteUi.show(on);
  if (on) (frame(null), form.stop(), tree.draw());
}
siteOn.addEventListener('change', () => {
  siteUi.switched(siteOn.checked, whose().name);
  showSite();
  siting(siteOn.checked);
  if (siteOn.checked && siteUi.has(whose().name)) note('This story’s site is open, as the portal has it.');
});
siteRow.addEventListener('click', () => siting(true));

// ---- Intro: the welcome page's words (intro: lines above the first heading) ----
const introRow = $('intro-row'), introWords = $<HTMLTextAreaElement>('intro-words');
const introPin = $<HTMLInputElement>('intro-pin');
const credits = [...$('intro-form').querySelectorAll<HTMLInputElement>('[data-credit]')];
const INTRO_BLANK = introWords.placeholder;
/** The intro in the panel, in place of the card picked; or back. */
function introducing(on: boolean) {
  if (on === app.classList.contains('introducing')) return;
  if (on) (siting(false), toggleFile(false), frame(null), form.stop());
  app.classList.toggle('introducing', on);
  introRow.setAttribute('aria-selected', String(on));
  $('intro-form').hidden = !on;
  $('form').hidden = on;
  if (on) {
    introWords.value = storyIntro(editor.text()).join('\n');
    for (const f of credits) f.value = storyCredit(editor.text(), f.dataset.credit as CreditKey);
    introPin.value = storyPinLine(editor.text());
    // A level's version left blank has the main story's; the pin is the story's alone.
    const main = level ? (others.main?.text ?? '') : '';
    introWords.placeholder = storyIntro(main).join('\n') || INTRO_BLANK;
    for (const f of credits) f.placeholder = storyCredit(main, f.dataset.credit as CreditKey) || 'No one';
    $('intro-maps').hidden = !!level;
    $('intro-pin-say').textContent = '';
  }
  tree.draw();
}
introRow.addEventListener('click', () => (introducing(true), app.classList.remove('cards-open')));
/** The intro or a credit typed: written into the story's lines. */
function topChanged(text: string) {
  editor.setText(text);
  cards = B.readCards(editor.text());
  clearTimeout(introSave);
  introSave = window.setTimeout(save, 300);
}
introWords.addEventListener('input', () => topChanged(withIntro(editor.text(), introWords.value)));
for (const f of credits) f.addEventListener('input', () => topChanged(withCredit(editor.text(), f.dataset.credit as CreditKey, f.value)));
// Written once the field is left, so half a number is never in the story.
introPin.addEventListener('change', () => {
  const typed = introPin.value.trim(), place = readPlace(typed);
  $('intro-pin-say').textContent = typed && !place ? 'That doesn’t look like a place. Try something like -123.16, 49.72.' : '';
  if (typed && !place) return;
  introPin.value = place ?? '';
  topChanged(withPinLine(editor.text(), place));
});
let introSave = 0;

let cards: B.Card[] = B.readCards(draft.text);
let sel = cards.length ? 0 : -1;
let problems: Problem[] = [];
/** The heading line of the card the story's showing. */
let shownLine = 0;
/** The card being framed, by its place; -1 none. And the line to start framing at, once the story's there. */
let framingN = -1, frameAt = 0;
/** Which of its extra views is being framed (-1 one to be added); undefined: the card's own. */
let framingView: number | undefined;
/** A change the form or the cards are making: the form isn't drawn again for it. */
let own = false;

/** The steps' lines, read once for each version of the text. */
let stepLines = { text: '\0', lines: [] as number[] };
function steps() {
  const text = editor.text();
  if (text !== stepLines.text) stepLines = { text, lines: parseStory(text).steps.map((s) => s.line) };
  return stepLines.lines;
}
/** The step a line of the file is in; -1 above the first. */
function stepAt(line: number) {
  let at = -1;
  steps().forEach((l, i) => l <= line && (at = i));
  return at;
}
const picked = () => cards[sel] ?? null;
const problemsOf = (c: B.Card) => problems.filter((p) => p.line >= c.head + 1 && p.line <= c.end);

function refresh() {
  cards = B.readCards(editor.text());
  if (sel >= cards.length) sel = cards.length - 1;
  if (sel < 0 && cards.length) sel = 0;
  tree.draw();
  // Not while it's hidden (Edit as Markdown): it's drawn when it shows.
  if (!own && !form.typing() && !$('form').hidden) form.draw();
  // The timeline kept true even where the form isn't drawn (typing, Markdown).
  else if (picked() && !$('timeline').hidden && !narration.shows(picked()!)) drawTimeline();
}
const PARTS_SAY = 'Parts are the same in every mode. Change them in the <b>Eagle</b> story.';
/** A part card can only be looked at in Raven and Bear: its form, its timeline
 *  and the buttons that copy or delete it are off. */
function showLock() {
  const lock = !!level && picked()?.kind === 'part';
  for (const id of ['form', 'timeline']) $(id).inert = lock;
  for (const id of ['dup-btn', 'del-btn']) $<HTMLButtonElement>(id).disabled = lock;
}
/** A change from the form or the cards, made in the file. */
function apply(c: Change) {
  const lines = editor.lines();
  if (c.to - c.from === c.insert.length && c.insert.every((l, k) => l === lines[c.from + k])) return false;
  if (level) {
    const was = editor.text(), e = editOf(was, c);
    if (partsKey(was.slice(0, e.from) + e.insert + was.slice(e.to)) !== partsKey(was)) {
      note(PARTS_SAY);
      form.draw();
      return false;
    }
  }
  own = true;
  try {
    editor.apply(c);
  } finally {
    own = false;
  }
  cards = B.readCards(editor.text());
  return true;
}
function make(c: Change | string | null, o: { form?: boolean; done?: string; view?: boolean } = {}) {
  if (!c) return;
  if (typeof c === 'string') return note(c);
  if (o.view) stage.freshView();
  if (!apply(c)) return;
  tree.draw();
  if (o.form) form.draw();
  if (o.done) note(o.done);
}
function pick(n: number, go = true) {
  introducing(false);
  siting(false);
  if (framingN >= 0 && framingN !== n) frame(null);
  form.picked(n);
  sel = n;
  const c = picked();
  if (c) tree.reveal(c);
  tree.draw();
  form.draw();
  app.classList.remove('cards-open');
  if (c && go) {
    const at = stepAt(stepLine(cards, c));
    stage.go(at);
    showAt(at);
  }
}
/** Picked after a change moved it: the card whose heading is now at `head`. */
function pickAt(head: number, go = false) {
  const c = cards.find((x) => x.head === head);
  if (c) pick(c.n, go);
}

/** Said after a save, across the reload the saved file brings (tools/story-reload.mjs). */
const SAVED = 'ecoscapes-director-saved';

// ---- The pop-up ----
const pop = createPop($('pop'));
addEventListener('blur', () => pop.close());

// ---- Its narration clips (./narration) ----
const narration = createNarration({
  words: cfg.pronunciations ?? '',
  sound: (act, t) => stage.send({ type: 'sound', do: act, t }),
  made: (was, audio, cues, narration) => {
    form.flush();
    const c = B.cardNow(cards, was);
    if (!c) return false;
    make(B.setSettings(editor.lines(), c, { audio, cues, ...(narration ? { narration } : {}) }), { form: true });
    return true;
  },
  url: cfg.devNarrate,
  text: () => editor.text(),
  where: place,
  note,
  // The key's classes on the card's map, the layer on top first.
  entries: (c) => [...layersShown(cards, c)].reverse().flatMap((l) => {
    const d = cfg.layers.find((x) => x.id === l.id);
    return d && !d.outline ? (d.legend ?? []).map((e) => ({ name: e.label.replace(/_/g, ' '), colour: e.colour, layer: l.id })) : [];
  }),
  layers: (c) => layersShown(cards, c).map((l) => ({ id: l.id, name: cfg.layers.find((x) => x.id === l.id)?.name ?? l.id })),
  // The years the card's map can be held at: its years: line's, or all.
  years: (c) => {
    const all = [...new Set(layersShown(cards, c).flatMap((l) => cfg.layers.find((x) => x.id === l.id)?.years ?? []))].sort((a, b) => a - b);
    const named = /^\d{4}/.test(c.set.years ?? '') ? c.set.years!.split(',').map(Number) : all;
    return all.length > 1 ? all.filter((y) => named.includes(y)) : [];
  },
  // Written to the card as it is now, after anything still being typed.
  write: (c, key, value) => {
    form.flush();
    const now = B.cardNow(cards, c);
    if (!now) return note('That card has changed or gone, so nothing was changed. Pick it again.');
    make(B.setSetting(editor.lines(), now, key, value), { form: true });
  },
  now: (c) => B.cardNow(cards, c),
  settle: () => form.flush(),
  story: () => storyNo,
  drawn() {
    tellRecordings();
    tree.draw();
    // Only its own lines: the box above may be being typed in.
    const at = $('form').querySelector('.nar'), c = picked();
    if (at && c) at.outerHTML = narration.html(c);
    drawTimeline();
  },
});
/** The timeline under the preview, for the card picked; not under a drag. */
function drawTimeline() {
  if (narration.dragging()) return;
  const c = picked();
  const timeline = c && !/#END\b/.test(c.num) && c.kind !== 'pinned' ? narration.timing(c) : '';
  $('timeline').innerHTML = timeline;
  $('timeline').hidden = !timeline;
}
for (const id of ['form', 'timeline']) {
  $(id).addEventListener('click', (e) => narration.click(e, picked()));
  for (const kind of ['input', 'change']) $(id).addEventListener(kind, (e) => narration.input(e.target as HTMLInputElement, kind === 'change', picked()));
}
/** The recordings with captions, for the preview (it can't read their files). */
function tellRecordings() {
  const got: Record<string, { clip: string; narration: string; cues: number[] }> = {};
  for (const c of cards) {
    const s = narration.status(c);
    if (s?.state === 'recording') got[c.name] = { clip: s.clip, narration: s.said!, cues: s.cues! };
  }
  const next = { story: place().media, cards: got };
  if (JSON.stringify(store.get(RECORDINGS_KEY, null)) === JSON.stringify(next)) return;
  store.set(RECORDINGS_KEY, next);
  if (stage.story()) stage.redraw(true);
}

// ---- The card picked ----
const cardActions: Parameters<typeof createForm>[1] = {
  mediaBase: () => place().media,
  cfg,
  pop,
  cards: () => cards,
  picked,
  lines: () => editor.lines(),
  make,
  note,
  problemsOf,
  clip: (c) => narration.html(c),
  timing: (c) => narration.timing(c),
  framingN: () => framingN,
  framingView: () => framingView,
  frame: (c, k) => frame(c, k),
  show: (c) => stage.go(stepAt(stepLine(cards, c))),
  send: (m) => stage.send(m),
  go: (n) => cards[n] && pickAt(cards[n].head, true),
  duplicate(c) {
    const { change, head } = B.duplicateCard(editor.lines(), c);
    apply(change);
    pickAt(head, true);
    focusTitle();
  },
  remove(c) {
    const under = cards.filter((x) => x.head > c.head && x.head < c.treeEnd).length;
    if (!confirm(`Delete “${c.name}”${under ? ` and its ${under} child card${under === 1 ? '' : 's'}` : ''}?\n\nThe story as it was is kept under Stories, Earlier versions.`)) return;
    keepVersion();
    apply(B.removeCard(c));
    pick(Math.max(0, Math.min(c.n - 1, cards.length - 1)));
  },
};
const form = createForm($('form'), cardActions);
new MutationObserver(showLock).observe($('form'), { childList: true, subtree: true });
function focusTitle() {
  const t = document.querySelector<HTMLInputElement>('#form [data-f="name"]');
  t?.focus();
  t?.select();
}

// ---- The cards ----
const tree = createTree($('tree'), {
  cards: () => cards,
  sel: () => sel,
  pick,
  lines: () => editor.lines(),
  shownLine: () => shownLine,
  bad: (c) => problemsOf(c).length > 0,
  stale: (c) => stale(narration.status(c)),
  moved(m) {
    apply(m.change);
    pickAt(m.head, true);
  },
  note,
  fixed: (c) => !!level && c.kind === 'part',
});
const KIND_SAY: Record<B.Kind, string> = {
  part: 'A title card that starts a new theme',
  chapter: 'A topic, with sections inside it',
  section: 'One idea, with its own map',
  look: 'Zooms the map in on one place',
  pinned: 'Points out a spot inside a closer look',
};
const KIND_NEEDS: Record<B.Kind, string> = { part: '', chapter: 'Select a part first', section: 'Select a chapter first', look: 'Select a chapter or section first', pinned: 'Select a closer look first' };
$('add-btn').addEventListener('click', (e) => {
  const at = e.currentTarget as HTMLElement, lines = editor.lines();
  // Closer looks aren't offered any more (a view with a card does it); the ones
  // a story has are still edited and moved.
  const opts: Opt[] = B.KINDS.filter((k) => k !== 'look' && k !== 'pinned').map((k) => {
    const shared = k === 'part' && !!level;
    const ok = !shared && B.addAt(cards, picked(), k, lines.length) !== null;
    const why = shared ? 'Add parts in the Eagle story' : KIND_NEEDS[k];
    return { value: k, off: ok ? undefined : why, html: `<span class="nm"><b>${B.KIND_NAME[k]}</b><small>${ok ? KIND_SAY[k] : why}</small></span>` };
  });
  pop.open(at, [{ title: picked() ? `Add after “${picked()!.name}”` : undefined, opts }], (k) => {
    const kind = k as B.Kind, lines = editor.lines();
    const where = B.addAt(cards, picked(), kind, lines.length);
    if (where === null) return;
    apply(B.addCard(lines, where, kind));
    const made = cards.find((x) => x.head >= where);
    if (made) pick(made.n);
    focusTitle();
  }, { width: 320 });
});

// ---- The story ----
const drawChip = $('draw-chip');
/** The refresh chip: refreshing (or about to), the story's errors (its maps' too), or up to date. A click refreshes. */
let drawing: 'drawing' | 'soon' | 'ok' = 'ok';
function showDrawing() {
  const n = problems.length, busy = drawing !== 'ok';
  drawChip.dataset.state = busy ? 'busy' : n ? 'bad' : 'ok';
  drawChip.querySelector('.chip-say')!.textContent = busy ? 'Refreshing…' : n ? `${n} error${n === 1 ? '' : 's'}` : 'Up to date';
  drawChip.title = `${busy ? 'Updating the story with your latest changes…' : n ? `${n === 1 ? 'There’s 1 thing' : `There are ${n} things`} to fix, like a map that doesn’t exist. Look for the orange dots in your cards` : 'The story is showing all your changes'}. Click to refresh (⌘↵).`;
}
const atN = $('at-n');
/** Over the story: the card showing, and which of how many. */
/** The step the label shows: what the arrows count on from (the story may still be on its way there). */
let atNow = 0;
function showAt(at: number) {
  if (at >= 0) atNow = at;
  atN.textContent = at >= 0 ? `${at + 1} of ${steps().length}` : '';
}
const VIEW_KEY = 'ecoscapes-director-view';
const stage = createStage($('stage'), cfg.preview, {
  looked: () => (store.set(VIEW_KEY, stage.mode()), drawToggles()),
  text: () => editor.text(),
  save,
  wantAt: () => (editor.hasFocus() ? stepAt(editor.cursorLine()) : picked() ? stepAt(stepLine(cards, picked()!)) : -1),
  where(m) {
    shownLine = m.line;
    const n = steps().length, c = cards.find((x) => x.head + 1 === m.line);
    if (c) showAt(m.at);
    if (frameAt && m.line === frameAt) (startFraming(), (frameAt = 0));
    // Picked here too, unless it's being typed in, framed, or a pinned card under it is picked.
    const p = picked();
    if (form.typing() || framingN >= 0 || (p && stepLine(cards, p) === m.line) || !c) return tree.draw();
    sel = c.n;
    form.picked(c.n);
    tree.reveal(c);
    tree.draw();
    form.draw();
  },
  problems(list) {
    problems = list;
    showDrawing();
    tree.draw();
    if (!form.typing()) form.draw();
  },
  sound: (m) => narration.heard(m),
  key(k) {
    if (k === 'd') toggleFile();
  },
  view(line, text) {
    const c = cards[framingN] ?? cards.find((x) => x.head + 1 === line);
    if (!c) return;
    const get = (k: string) => text.match(new RegExp(`^${k}:\\s*(.*)$`, 'm'))?.[1];
    if (framingView !== undefined && framingN >= 0) return viewFramed(c, framingView, get);
    const pin = c.kind === 'look' ? (get('pin') ?? c.set.pin) : c.set.pin;
    make(B.setView(editor.lines(), c, { at: get('at'), pitch: get('pitch'), bearing: get('bearing'), pin }), { done: `View saved to <b>${esc(c.name)}</b>.` });
    // The story told now, so it comes back to the new view as framing ends.
    clearTimeout(showSoon);
    stage.changed();
    frame(null);
  },
  directing(on) {
    // Started or stopped in the story itself (X there, or Escape).
    if (!on && framingN >= 0) return framed(-1);
    if (on && framingN < 0) {
      const c = cards.find((x) => x.head + 1 === shownLine);
      framed(c ? c.n : -1);
    }
  },
  pin: (at, done) => (siteUi.placing() ? siteUi.pinFrom(at, done) : form.pinFrom(at, done)),
  area: (m) => form.areaFrom(m),
  captured: (d, why) => coverCaptured(d, why),
  swapped() {
    stage.send({ type: 'sound', do: 'state' });
    form.swapped();
    if (siteUi.placing()) stage.send({ type: 'pin', on: true, at: null });
    if (framingN >= 0) startFraming();
  },
  state(s) {
    drawing = s;
    showDrawing();
  },
});
document.querySelector('.stage-bar')!.addEventListener('click', (e) => {
  const d = Number((e.target as Element).closest<HTMLElement>('[data-step]')?.dataset.step);
  if (!d) return;
  const at = Math.max(0, Math.min(steps().length - 1, atNow + d));
  stage.go(at);
  const c = cards.find((x) => x.head + 1 === steps()[at]);
  if (c) showAt(at);
});
drawChip.addEventListener('click', () => stage.redraw(true));
// View as: how the story in the middle is shown.
const viewAs = $('view-as');
const VIEW = VIEW_KEY;
const MODES: Mode[] = ['desktop', 'simple', 'ipad', 'ipad-simple', 'phone', 'presentation'];
function setView(mode: Mode) {
  if (!MODES.includes(mode)) mode = 'desktop';
  store.set(VIEW, mode);
  stage.setMode(mode);
  drawToggles();
}
/** The toggles as the preview now is. */
function drawToggles() {
  const mode = stage.mode(), on = mode !== 'presentation';
  viewAs.querySelectorAll<HTMLElement>('[data-screen]').forEach((b) => b.setAttribute('aria-pressed', String(on && b.dataset.screen === screenOf(mode))));
  viewAs.querySelectorAll<HTMLElement>('[data-look]').forEach((b) => b.setAttribute('aria-pressed', String(on && (b.dataset.look === 'story') === stage.story())));
  // A narrow screen has no Explore view, for readers or here.
  const explore = viewAs.querySelector<HTMLButtonElement>('[data-look="explore"]')!;
  explore.disabled = on && screenOf(mode) !== 'desktop' && (screenOf(mode) === 'phone' || stage.turned());
  explore.title = explore.disabled ? 'A screen this narrow only has Story view' : 'Every tool, with the map free to explore';
  const rotate = $<HTMLButtonElement>('rotate-btn');
  rotate.disabled = !on || screenOf(mode) === 'desktop';
  rotate.setAttribute('aria-pressed', String(!rotate.disabled && stage.turned()));
  $('present-btn').setAttribute('aria-pressed', String(!on));
}
const TURNED = 'ecoscapes-director-turned';
stage.turn(store.get<boolean>(TURNED, false));
setView(store.get<Mode>(VIEW, 'desktop'));
$('rotate-btn').addEventListener('click', () => {
  store.set(TURNED, !stage.turned());
  stage.turn(!stage.turned());
  drawToggles();
});
viewAs.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  const { screen, look } = b.dataset, now = stage.mode();
  const story = look ? look === 'story' : isStory(now), on = screen ?? screenOf(now);
  setView(on === 'phone' ? 'phone' : on === 'ipad' ? (story ? 'ipad-simple' : 'ipad') : story ? 'simple' : 'desktop');
});
$('present-btn').addEventListener('click', () => setView(stage.mode() === 'presentation' ? 'desktop' : 'presentation'));

// ---- The ⋯ menu ----
const moreMenu = $('more-menu'), moreBtn = $('more-btn');
const openMore = (on: boolean) => ((moreMenu.hidden = !on), moreBtn.setAttribute('aria-expanded', String(on)));
moreBtn.addEventListener('click', () => openMore(moreMenu.hidden !== false));
moreMenu.addEventListener('click', (e) => (e.target as Element).closest('button') && openMore(false));
addEventListener('pointerdown', (e) => !moreMenu.hidden && !(e.target as Element).closest('#more-menu, #more-btn') && openMore(false));
addEventListener('keydown', (e) => e.key === 'Escape' && openMore(false));
addEventListener('blur', () => openMore(false));
$('dup-btn').addEventListener('click', () => { const c = picked(); if (c) cardActions.duplicate(c); });
$('del-btn').addEventListener('click', () => { const c = picked(); if (c) cardActions.remove(c); });

// ---- Narration for every card ----
const recBar = $('rec-bar'), recSay = recBar.querySelector('p')!, recStop = recBar.querySelector('button')!;
let recStopped = false;
recStop.addEventListener('click', () => {
  recStopped = true;
  recStop.disabled = true;
  recSay.textContent = 'Stopping after this card…';
});
/** What each menu button asks before it starts, and says if there's nothing to do. */
const RECORD: Record<Which, { ask: (n: number) => string; none: string }> = {
  all: { ask: () => 'Make narration for every card, one after another?', none: 'No card here can be narrated.' },
  new: { ask: (n) => `Make new narration for the ${n === 1 ? 'card' : `${n} cards`} whose words have changed?`, none: 'No card’s words have changed since it was recorded.' },
  missing: { ask: (n) => `Make narration for the ${n === 1 ? 'card' : `${n} cards`} without any?`, none: 'Every card already has narration.' },
};
async function recordCards(which: Which) {
  if (narration.busy() || !recBar.hidden) return note('Narration is already being made. Please wait for it to finish.');
  const due = narration.toRecord(cards, which);
  if (!due.length) return note(RECORD[which].none);
  const kept = which === 'missing' ? '' : ' Cards will use the new clips. Recordings you already have are left in their files.';
  const own = which === 'new' ? due.filter(narration.own).length : 0;
  const theirs = own ? ` ${own === 1 ? 'One of them uses' : `${own} of them use`} a recording you added, which a voice made here will replace.` : '';
  if (!confirm(`${RECORD[which].ask(due.length)}${kept}${theirs}`)) return;
  recStopped = recStop.disabled = false;
  recBar.hidden = false;
  const got = await narration.record(which, () => cards, (t) => !recStopped && (recSay.textContent = t), () => recStopped);
  recBar.hidden = true;
  if (!got.failed) note(`${got.done} of ${got.of} cards recorded. Keep this tab’s story safe: <b>Download</b> it, or save it to the portal.`);
}
for (const which of ['all', 'new', 'missing'] as const) $(`record-${which}`).addEventListener('click', () => void recordCards(which));

/** One of a card's extra views framed: written to its view-at: lines, and the preview left on it. */
function viewFramed(c: B.Card, k: number, get: (k: string) => string | undefined) {
  const at = (get('at') ?? '').split(',').map(Number) as [number, number, number];
  if (at.length !== 3 || !at.every(Number.isFinite)) return;
  const shot = { at, pitch: Number(get('pitch') ?? 45), bearing: Number(get('bearing') ?? 0) };
  const next = editViews(c.set['view-at'], k, (v) => ({ ...v, ...shot }));
  const n = k < 0 ? viewsIn(c.set['view-at']).length : k;
  make(B.setSetting(editor.lines(), c, 'view-at', next), { form: true, done: `View ${n + 2} saved to <b>${esc(c.name)}</b>.` });
  clearTimeout(showSoon);
  stage.changed();
  frame(null);
  stage.send({ type: 'card-view', k: n });
}

// ---- Framing a view on the map ----
const frameBar = $('frame-bar');
/** Framing card `c` on the map, or (null) not. */
function frame(c: B.Card | null, k?: number) {
  if (!c) {
    framingView = undefined;
    frameAt = 0;
    if (framingN >= 0) stage.send({ type: 'direct', on: false });
    return framed(-1);
  }
  form.stop();
  framingView = k;
  const line = stepLine(cards, c);
  // Views are framed on a laptop's screen in Explore view.
  if (stage.story()) setView(screenOf(stage.mode()) === 'ipad' && !stage.turned() ? 'ipad' : 'desktop');
  if (shownLine === line && !stage.loading()) startFraming();
  else ((frameAt = line), stage.go(stepAt(line)));
  framed(c.n);
}
/** The preview set to be moved about; a view being framed again is flown to first. */
function startFraming() {
  stage.send({ type: 'direct', on: true });
  if (framingView !== undefined && framingView >= 0) stage.send({ type: 'card-view', k: framingView });
}
/** Framing card n now (-1: not): the bar and the form to say so. */
function framed(n: number) {
  framingN = n;
  app.classList.toggle('framing', n >= 0);
  frameBar.hidden = n < 0;
  $('fb-card').textContent = n < 0 ? '' : framingView === undefined ? `Setting the view for “${cards[n]?.name}”` : framingView < 0 ? `Adding a view to “${cards[n]?.name}”` : `Setting view ${framingView + 2} of “${cards[n]?.name}”`;
  if (n >= 0 && sel !== n) ((sel = n), tree.draw());
  form.draw();
}
frameBar.addEventListener('click', (e) => {
  const what = (e.target as Element).closest<HTMLElement>('[data-fb]')?.dataset.fb;
  if (!what) return;
  if (what === 'cancel') return frame(null);
  stage.send({ type: 'dir', what });
});

// ---- Opening and starting stories ----
/** Which story is open, counted up as another takes its place. */
let storyNo = 0;
/** Before another story takes this one's place: asked first if a clip is being
 *  made for this one (it would be dropped), or if History can't keep a copy. */
function mayReplace() {
  form.flush();
  saveNow();
  if (narration.busy() && !confirm('A narration clip is still being made. If you open another story now, it won’t be added. Open it anyway?')) return false;
  return keepVersion() || confirm('Your browser is full, so a copy of the story you have here couldn’t be kept in History. Replace it anyway? You can’t get it back, so Download it first if you want it.');
}
/** The story replaced (a new one, a file, a site story, a version), the one
 *  there was kept as a version first (mayReplace asked before); false if it
 *  couldn't be. */
function replace(name: string, text: string, site?: Site, version: { level?: Level; others?: Others; edited?: boolean } = {}) {
  frame(null);
  const kept = keepVersion();
  level = version.level;
  others = { ...(version.others ?? othersOf(portalVersions(cfg.stories, name), level ?? 'main')) };
  siteUi.set(site ? structuredClone(site) : undefined);
  showSite();
  nameEl.value = name;
  showName();
  const fit = level && others.main ? withParts(others.main.text, text) : text;
  editor.setText(fit);
  putUp(fit, version.edited ?? true);
  return kept;
}
/** The words just put in the editor shown as the story open: on the card named, or the first. */
function putUp(text: string, changed: boolean, card?: string) {
  storyNo++;
  introducing(false);
  siting(false);
  draft.text = text;
  edited = changed;
  cards = B.readCards(text);
  sel = cards.length ? Math.max(0, cards.findIndex((c) => c.name === card)) : -1;
  save();
  tree.draw();
  form.draw();
  stage.redraw(true);
}

// ---- The story's versions: the main one, and one for each mode (./versions) ----
const versionsOf = $('versions-of');
const versionOpen = (): VersionKey => level ?? 'main';
/** The switch as the story is: those written, the one open, and those to start. Home has only the one. */
function drawVersions() {
  versionsOf.hidden = whose().isHome;
  versionsOf.querySelectorAll<HTMLElement>('[data-of]').forEach((b) => {
    const k = b.dataset.of as VersionKey, on = k === versionOpen(), there = on || !!others[k];
    b.setAttribute('aria-pressed', String(on));
    b.classList.toggle('none', !there);
    b.title = k === 'main' ? 'The story itself: what Eagles read, and every mode without a version of its own' : there ? `What readers see in ${versionName(k)} mode` : `No ${versionName(k)} version yet. Click to start one.`;
  });
  $('version-remove').hidden = !level;
  $('version-remove').textContent = level ? `Remove the ${versionName(level)} version` : '';
}
/** Before the version open is left: what's being typed kept, and asked first if a clip is being made for it. */
function mayLeave() {
  form.flush();
  saveNow();
  return !narration.busy() || confirm('A narration clip is still being made. If you change version now, it won’t be added. Change anyway?');
}
/** Another version opened, the one open left as it is (unless it's being removed). */
function openVersion(k: VersionKey, next: { text: string; edited?: boolean }, keep = true) {
  frame(null);
  const card = picked()?.name;
  if (keep) others[versionOpen()] = { text: editor.text(), edited };
  delete others[k];
  level = k === 'main' ? undefined : k;
  // Its parts as Eagle has them now.
  const text = level && others.main ? withParts(others.main.text, next.text) : next.text;
  editor.swapText(text);
  putUp(text, !!next.edited || text !== next.text, card);
}
versionsOf.addEventListener('click', (e) => {
  const k = (e.target as Element).closest<HTMLElement>('[data-of]')?.dataset.of as VersionKey | undefined;
  if (!k || k === versionOpen() || !mayLeave()) return;
  const there = others[k];
  if (there) openVersion(k, there);
  else if (k !== 'main') startVersion(k);
});
/** A level with no version yet: started from the main story. */
function startVersion(k: Level) {
  const name = versionName(k);
  dlg.innerHTML =
    `<div class="d-in"><h2>Start the ${name} version</h2><p>This story has no ${name} version yet, so ${name} readers see the Eagle story. Start with a copy and change what you like. The Eagle story stays as it is.</p>` +
    '<div class="d-choices"><button type="button" data-from="all"><b>Copy the whole story</b><small>Every card, ready to trim or rewrite</small></button>' +
    '<button type="button" data-from="parts"><b>Copy just the parts</b><small>The same title cards, with room for your own chapters</small></button></div>' +
    '<div class="d-btns"><button type="button" class="pill" data-close>Cancel</button></div></div>';
  dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
  dlg.querySelector('.d-choices')!.addEventListener('click', (e) => {
    const from = (e.target as Element).closest<HTMLElement>('[data-from]')?.dataset.from;
    if (!from) return;
    dlg.close();
    openVersion(k, { text: levelCopy(level ? (others.main?.text ?? '') : editor.text(), from === 'parts'), edited: true });
    note(`The <b>${name}</b> version is ready to edit. Keep the part titles the same, so readers can change mode part way through.`);
  });
  dlg.showModal();
}
$('version-remove').addEventListener('click', () => {
  if (!level || !others.main || !mayLeave()) return;
  const name = versionName(level), file = place().path, there = !!portalVersions(cfg.stories, draft.name)[level];
  if (!confirm(`Remove the ${name} version?\n\n${name} readers will see the Eagle story. A copy is kept in History.${there ? `\n\nThe portal still has it until ${cfg.portalDir}/${file} is deleted there.` : ''}`)) return;
  if (!keepVersion() && !confirm('Your browser is full, so a copy couldn’t be kept in History. Remove it anyway? You can’t get it back.')) return;
  openVersion('main', others.main, false);
  note(`The ${name} version is gone. You’re back in the Eagle story.`);
});
const menu = $('story-menu'), menuBtn = $('story-btn');
const findEl = $<HTMLInputElement>('story-find');
/** The stories filtered to those whose name has every word typed, in both columns. */
function find() {
  const words = findEl.value.toLowerCase().split(/\s+/).filter(Boolean);
  menu.querySelectorAll<HTMLElement>('.st-list').forEach((list) => {
    let any = false;
    list.querySelectorAll<HTMLElement>('[data-site], [data-version]').forEach((b) => {
      const text = b.textContent!.toLowerCase();
      any = !(b.hidden = !words.every((w) => text.includes(w))) || any;
    });
    let none = list.querySelector<HTMLElement>('.none.unfound');
    if (!any && words.length && list.querySelector('[data-site], [data-version]')) {
      if (!none) list.insertAdjacentHTML('beforeend', '<p class="none unfound">No stories match.</p>');
    } else none?.remove();
  });
}
findEl.addEventListener('input', find);
findEl.addEventListener('keydown', (e) => e.key === 'Escape' && (e.preventDefault(), openMenu(false), menuBtn.focus()));
const openMenu = (on: boolean) => {
  menu.hidden = !on;
  menuBtn.setAttribute('aria-expanded', String(on));
  if (on) ((findEl.value = ''), find(), findEl.focus());
};
menuBtn.addEventListener('click', () => openMenu(menu.hidden !== false));
addEventListener('pointerdown', (e) => !menu.hidden && !(e.target as Element).closest('.menu-wrap') && openMenu(false));
addEventListener('blur', () => openMenu(false));
menu.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b || b.classList.contains('q')) return;
  openMenu(false);
  if (b.dataset.page === 'front') return pages.front();
  if (b.dataset.page === 'intro') return pages.intro();
  if (b.dataset.page === 'list') return pages.list();
  if (b.dataset.m === 'new') return askNew();
  if (b.dataset.m === 'open') return $<HTMLInputElement>('open').click();
  if (b.dataset.m === 'ai') return writeWithAi();
  if (b.dataset.site !== undefined) return openSite(Number(b.dataset.site));
  if (b.dataset.version !== undefined) {
    const v = store.get<Draft[]>(VERSIONS, [])[Number(b.dataset.version)];
    if (!v || !mayReplace()) return;
    const kept = replace(v.name, v.text, v.site, v);
    note(`You’re back to <b>${esc(v.name)}</b> from ${time(v.saved)}.${kept ? ' What you had before is saved in History too.' : ''}`);
  }
});
function openSite(k: number) {
  const st = cfg.stories[k];
  if (!st || !mayReplace()) return;
  const own = cfg.sites.find((x) => st.kind === 'Tour' && x.name === folderOf(st.file));
  replace(st.name, st.text, own ? siteFrom(own, cfg.base) : undefined, { edited: false });
  note(`Opened <b>${esc(st.name)}</b>. When you’re happy with your changes, download it to send them in.`);
}
$<HTMLInputElement>('open').addEventListener('change', async (e) => {
  const inp = e.target as HTMLInputElement, f = inp.files?.[0];
  inp.value = '';
  if (!f) return;
  const text = await f.text();
  if (!mayReplace()) return;
  // One of a portal story's versions, by its file's name: opened as that.
  const [, l, of] = f.name.match(/^([a-z]+)-(.+)\.(?:md|markdown|txt)$/i) ?? [];
  const as = LEVELS.find((x) => x.id === l?.toLowerCase())?.id, st = as && cfg.stories.find((s) => s.kind === 'Tour' && folderOf(s.file) === of);
  if (as && st) replace(st.name, text, undefined, { level: as });
  else replace(storyTitle(text) ?? f.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' '), text);
  note(`Opened <b>${esc(f.name)}</b>.`);
});
const dlg = $<HTMLDialogElement>('dlg');
function askNew() {
  dlg.innerHTML =
    '<form method="dialog" class="d-in"><h2>Create a new story</h2><p>Load a template story which contains one of each kind to get you started. All stories autosave in your browser, view <b>History</b> to go back or recover an earlier session. Download often to prevent data loss.</p>' +
    '<input type="text" name="name" placeholder="story title..." aria-label="The story’s name" required />' +
    '<div class="d-btns"><button type="button" class="pill" value="cancel" data-close>Cancel</button><button class="pill gold" value="go">Start writing</button></div></form>';
  dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
  dlg.querySelector('form')!.addEventListener('submit', (e) => {
    // Said no: the box left open.
    if (!mayReplace()) return e.preventDefault();
    const name = dlg.querySelector<HTMLInputElement>('input')!.value.trim() || 'Create a new story';
    replace(name, starter(cfg.layers));
    note(`<b>${esc(name)}</b> is ready. Pick a card on the left to start writing.`);
  });
  dlg.showModal();
}
/** The first time here: where to start. */
function welcome() {
  dlg.innerHTML =
    '<div class="d-in"><h2>Welcome to the Story Director</h2><p>Stories here are a series of cards that play over the map. You’ll see your cards on the left, the story as readers will see it in the middle, and whichever card you’re working on to the right. Your work saves in this browser as you go.</p>' +
    '<div class="d-choices"><button type="button" data-go="new"><b>Start a new story</b><small>We’ll give you some example cards to write over</small></button>' +
    cfg.stories.slice(0, 6).map((s, k) => `<button type="button" data-go="${k}"><b>Open “${esc(s.name)}”</b><small>A ${esc(s.kind.toLowerCase())} story on the site</small></button>`).join('') +
    '</div></div>';
  dlg.querySelector('.d-choices')!.addEventListener('click', (e) => {
    const go = (e.target as Element).closest<HTMLElement>('[data-go]')?.dataset.go;
    if (go === undefined) return;
    dlg.close();
    if (go === 'new') askNew();
    else openSite(Number(go));
  });
  dlg.showModal();
}

// ---- The front page and the words before Part 1 (./pages) ----
const pages = createPages({
  cfg,
  dlg,
  note,
  saved(said) {
    try {
      sessionStorage.setItem(SAVED, said);
    } catch {}
  },
  showIntro() {
    if (stage.story()) return stage.showIntro();
    stage.queueIntro();
    setView('simple');
  },
});

// ---- Draft story ----
function showDraft() {
  const on = storyDraft(draft.text), b = $('draft-toggle');
  b.setAttribute('aria-pressed', String(on));
  b.querySelector('b')!.textContent = on ? 'On' : 'Off';
  showListing();
  drawVersions();
}
// ---- On the stories page ----
/** The chip (its state in a word), and the pop-over's fields, as the story has them; not for Home's story, which isn't on the list. */
function showListing() {
  const on = storyListed(draft.text), cat = storyCategory(draft.text), chip = $('listing-chip');
  // The list is the whole story's: set in the main version.
  chip.hidden = whose().isHome || !!level;
  chip.querySelector('b')!.textContent = !on ? 'Off' : (cat ?? 'On');
  const box = $<HTMLInputElement>('listing-cat'), sw = $<HTMLInputElement>('listing-on');
  sw.checked = on;
  box.disabled = !on;
  if (document.activeElement !== box) box.value = cat ?? '';
  void showCover();
}
/** The story's image, as kept (cover.jpg): its thumbnail in the pop-over. */
const COVER = 'cover.jpg';
let coverShown = { added: 0, url: '' };
async function showCover() {
  const named = storyCover(draft.text);
  const f = named ? (await allFiles('draft')).find((k) => k.name === named) : undefined;
  const img = $<HTMLImageElement>('cover-img');
  if (f && f.added !== coverShown.added) {
    if (coverShown.url) URL.revokeObjectURL(coverShown.url);
    coverShown = { added: f.added, url: URL.createObjectURL(f.blob) };
    img.src = coverShown.url;
  }
  if (!f && coverShown.url) (URL.revokeObjectURL(coverShown.url), (coverShown = { added: 0, url: '' }), img.removeAttribute('src'));
  img.hidden = !f;
  $('cover-clear').hidden = !f;
  $('cover-capture').textContent = f ? 'Use this view instead' : 'Use this view';
}
$('cover-capture').addEventListener('click', () => {
  $<HTMLButtonElement>('cover-capture').disabled = true;
  $('cover-capture').textContent = 'Taking the picture…';
  // Asked again every two seconds until it answers: a preview that's still drawing, or being swapped for a fresh one, misses the first.
  coverBusy = true;
  const ask = () => stage.send({ type: 'capture' });
  ask();
  clearInterval(coverAsk);
  coverAsk = window.setInterval(ask, 2000);
  // No answer at all (an old page that doesn't know the question): let go of the button.
  clearTimeout(coverWait);
  coverWait = window.setTimeout(() => coverCaptured(null, 'the preview didn’t answer in 30 seconds. Reload the page, so the preview is the newest one, and try again.'), 30_000);
});
let coverWait = 0, coverAsk = 0, coverBusy = false;
/** The picture came back from the preview: kept as cover.jpg, and the story told to use it. */
async function coverCaptured(data: string | null, why?: string) {
  clearTimeout(coverWait);
  clearInterval(coverAsk);
  // Asked more than once, answered more than once: the first is the picture.
  if (!coverBusy) return;
  coverBusy = false;
  $<HTMLButtonElement>('cover-capture').disabled = false;
  if (!data) {
    void showCover();
    return note(`The picture couldn’t be made: ${esc(why ?? 'the preview didn’t answer in 30 seconds. Reload the page, so the preview is the newest one, and try again.')}`);
  }
  try {
    const bin = atob(data.slice(data.indexOf(',') + 1));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    await putFile('draft', COVER, new Blob([bytes], { type: 'image/jpeg' }));
  } catch (e) {
    void showCover();
    return note(`The picture was made, but this browser couldn’t keep it: ${esc((e as Error)?.message || 'it is out of space, or saving is turned off')}.`);
  }
  listingChanged(withCover(editor.text(), COVER));
  note('The story’s image is this view. It goes in the download.');
}
$('cover-clear').addEventListener('click', async () => {
  await dropFiles('draft', [COVER]).catch(() => {});
  listingChanged(withCover(editor.text(), null));
});
/** A change made to the lines above the first heading. */
function listingChanged(text: string) {
  editor.setText(text);
  cards = B.readCards(text);
  save();
  form.draw();
  stage.changed();
}
$('listing-chip').addEventListener('click', () => {
  const pop = $('listing-pop'), open = pop.hidden;
  pop.hidden = !open;
  $('listing-chip').setAttribute('aria-expanded', String(open));
});
$('listing-on').addEventListener('change', () => listingChanged(withListed(editor.text(), $<HTMLInputElement>('listing-on').checked)));
$('listing-cat').addEventListener('change', () => listingChanged(withCategory(editor.text(), $<HTMLInputElement>('listing-cat').value)));
$('listing-cat').addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), ($('listing-cat') as HTMLInputElement).blur()));
addEventListener('pointerdown', (e) => {
  if ($('listing-pop').hidden || (e.target as Element).closest('#listing-pop, #listing-chip')) return;
  $('listing-pop').hidden = true;
  $('listing-chip').setAttribute('aria-expanded', 'false');
});
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || $('listing-pop').hidden) return;
  $('listing-pop').hidden = true;
  $('listing-chip').setAttribute('aria-expanded', 'false');
  $('listing-chip').focus();
});
$('draft-toggle').addEventListener('click', () => {
  const text = withDraft(editor.text(), !storyDraft(editor.text()));
  editor.setText(text);
  cards = B.readCards(text);
  save();
  form.draw();
  stage.changed();
});
showDraft();

// ---- Watching it, and sending it in ----
$('watch-btn').addEventListener('click', () => (save(), window.open(cfg.preview, '_blank')));
$('viewer-btn').addEventListener('click', () => window.open(cfg.viewer, '_blank'));
/** A tour's folder, which is its name, from its file's path. */
const folderOf = (file: string) => file.split('/').at(-2) ?? '';
/** Home's own story, or one of the site's, and its folder's name. */
function whose() {
  const isHome = !!home && !level && (draft.text === home.text || (draft.name === home.name && storyTitle(draft.text) === null));
  // A portal story keeps its own folder, whatever its title says.
  const there = cfg.stories.find((s) => s.kind === 'Tour' && s.name === draft.name);
  return { isHome, name: isHome ? 'home' : (there && folderOf(there.file)) ?? (slug(draft.name) || 'story') };
}
/** Where the story's file is in the portal, and where its media is served. */
function place() {
  const { isHome, name } = whose(), dir = isHome ? 'home' : `story/${name}`;
  return { path: `${dir}/${isHome ? 'home.md' : versionFile(name, versionOpen())}`, media: `${cfg.base.replace(/\/$/, '')}/media/${isHome ? 'home' : `stories/${name}`}/` };
}
/** The story as it goes into the portal: its file, where it goes, its media
 *  folder, and the photos and videos added here that it names (kept in this browser). */
async function bundle() {
  save();
  // The same GeoJSON kept under two names (picked twice before): one, and the cards that named the other named it.
  // Not where another version names files too: they may be the same ones.
  const merged = Object.values(others).some((o) => areaFileNames(o.text).length) ? null : await mergeAreaFiles(draft.text);
  if (merged !== null) {
    editor.setText(merged);
    cards = B.readCards(merged);
    save();
    form.draw();
    stage.changed();
  }
  const { isHome, name } = whose();
  // The story's name is in its main version; a level's has it from there.
  const asFile = (k: VersionKey, t: string) => (isHome || k !== 'main' ? t : withTitle(t, draft.name));
  const text = asFile(versionOpen(), draft.text);
  // A story is a folder, its words in a file of the same name, its photos and videos beside them.
  const mediaDir = isHome ? 'home' : `story/${name}`;
  // Its other versions, and whether each has anything the portal hasn't.
  const had = portalVersions(cfg.stories, draft.name);
  const also = isHome ? [] : VERSION_KEYS.flatMap((k) => (others[k] ? [{ file: versionFile(name, k), text: asFile(k, others[k]!.text), had: had[k], fresh: !!others[k]!.edited || had[k] === undefined }] : []));
  return { isHome, name, text, storyPath: `${mediaDir}/${isHome ? 'home.md' : versionFile(name, versionOpen())}`, mediaDir, also, had: had[versionOpen()], kept: await keptFor([text, ...also.map((a) => a.text)].join('\n')) };
}
$('download-btn').addEventListener('click', async () => {
  const { isHome, name, text, storyPath, mediaDir, also, kept } = await bundle();
  // The story's folder, zipped: its words and the photos and videos added here.
  // With its site add-on, once that has all it needs: site.md and the 360° photo.
  const site = siteUi.get();
  const siteToo = !isHome && site?.on && !siteMissing(site).length;
  let more: { name: string; blob: Blob }[] = [];
  try {
    if (siteToo) more = (await siteFiles(site!, name)).map((f) => ({ name: f.name, blob: new Blob([f.data as BlobPart]) }));
  } catch (e) {
    return note(esc((e as Error).message));
  }
  const zip = await zipStory(storyPath, text, mediaDir, [...also.map((a) => ({ name: a.file, blob: new Blob([a.text]) })), ...kept, ...more]);
  const got = `${name}.zip`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(zip);
  a.download = got;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // long enough for a big file to start saving (Safari)
  const live = `<li>Once it’s merged, your story will be live at <code>${isHome ? '/' : `/story/${esc(name)}/`}</code>.</li></ol>`;
  dlg.innerHTML =
    `<div class="d-in"><h2>Downloaded ${esc(got)}</h2><p>Your story is saved to your computer. Nobody else can see it until it’s added to the site. Here’s how:</p><ol>` +
    `<li>Unzip it. You’ll get the story’s folder, <code>${esc(mediaDir)}/</code>, with its words (${[storyPath.replace(/^.*\//, ''), ...also.map((a) => a.file)].map((f) => `<code>${esc(f)}</code>`).join(', ')})${kept.length ? ` and ${kept.length === 1 ? 'its photo' : `its ${kept.length} photos and videos`}` : ''}${siteToo ? ', plus the site’s words and 360° photo' : ''}.</li>` +
    `<li>In a pull request on GitHub, copy what’s in it into <code>${esc(cfg.portalDir)}/${esc(mediaDir)}/</code>${isHome ? ', replacing home.md (its backdrop and film stay as they are)' : ', making the folder if it’s new'}.</li>` +
    live +
    `<p>Not on GitHub? Just send the zip to whoever looks after the site.</p><div class="d-btns"><button type="button" class="pill gold" data-close>Got it</button></div></div>`;
  dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
  dlg.showModal();
});

// ---- Save to portal: npm run dev only (shared/tools/dev-director.mjs) ----
try {
  const said = sessionStorage.getItem(SAVED);
  if (said) (sessionStorage.removeItem(SAVED), note(said));
} catch {}
if (cfg.devSave) {
  const btn = $<HTMLButtonElement>('save-btn');
  btn.hidden = false;
  btn.addEventListener('click', async () => {
    const { isHome, name, text, storyPath, mediaDir, also, had, kept } = await bundle();
    const there = isHome ? home!.text : (had ?? (level ? undefined : cfg.stories.find((st) => st.kind === 'Tour' && folderOf(st.file) === name)?.text));
    // The other versions go too, those with anything new in them.
    const send = also.filter((a) => a.fresh);
    const over = [...(there !== undefined && there !== text ? [storyPath] : []), ...send.filter((a) => a.had !== undefined && a.had !== a.text).map((a) => `${mediaDir}/${a.file}`)];
    if (over.length && !confirm(`This replaces ${over.map((f) => `${cfg.portalDir}/${f}`).join(' and ')} with what you have here. Git keeps what’s there now, so you can get it back. Save it?`)) return;
    const form = new FormData();
    form.set('path', storyPath);
    form.set('story', text);
    for (const a of send) form.append('version', new Blob([a.text.endsWith('\n') ? a.text : `${a.text}\n`]), a.file);
    for (const f of kept) form.append('file', f.blob, f.name);
    // Its site add-on too, once that has all it needs.
    const site = siteUi.get();
    const siteToo = !isHome && site?.on && !siteMissing(site).length;
    btn.disabled = true;
    try {
      if (siteToo) {
        for (const f of await siteFiles(site!, name)) form.append('site-file', new Blob([f.data as BlobPart]), f.name);
      }
      const r = await fetch(cfg.devSave!, { method: 'POST', body: form });
      const got = await r.json().catch(() => ({ error: `The dev server answered ${r.status}.` }));
      if (!r.ok || got.error) return note(esc(got.error ?? `The dev server answered ${r.status}.`));
      const wrote = got.wrote as string[], own = /\/(site\.md|pano\.jpg|pano-card\.jpg)$/;
      const siteWrote = wrote.some((w) => own.test(w));
      const words = wrote.filter((w) => w === storyPath || send.some((a) => w === `${mediaDir}/${a.file}`));
      const media = wrote.filter((w) => !words.includes(w) && !own.test(w)).length;
      // All in the portal now: nothing to send again until it's changed.
      edited = false;
      for (const o of Object.values(others)) o.edited = false;
      save();
      const root = location.pathname.replace(/director\/?$/, '');
      const said = wrote.length
        ? `Saved ${(words.length ? words : [storyPath]).map((w) => `<code>${esc(`${got.portal}/${w}`)}</code>`).join(' and ')}${media ? ` and ${media === 1 ? '1 photo' : `${media} photos and videos`} in <code>${esc(mediaDir)}/</code>` : ''}${siteWrote ? ', with its site’s words and 360° photo' : ''}. ${isHome ? 'Home' : `<a href="${esc(`${root}story/${name}/${level ? `${level}/` : ''}`)}" target="_blank">Its page</a>`} shows it now.`
        : 'Nothing to save: the portal already has this story and its photos.';
      try {
        sessionStorage.setItem(SAVED, said);
      } catch {}
      note(said);
    } catch {
      note('Couldn’t reach the dev server. Is <code>npm run dev</code> still running?');
    } finally {
      btn.disabled = false;
    }
  });
}

// ---- Writing with AI: a prompt to copy, and the story it writes pasted back ----
function writeWithAi() {
  /** Whether the prompt lists the site's maps and places, so the assistant
   *  can write the maps and rough views itself. Remembered in this browser. */
  const LISTS = 'ecoscapes-director-ai-lists';
  let lists = store.get(LISTS, true);
  const site = { layers: cfg.layers, places: cfg.places ?? [] };
  let prompt = aiPrompt(lists ? site : undefined);
  const step4 = () =>
    lists
      ? '<b>Check the maps and views</b>, card by card. The assistant picks them from your site’s list, but it can’t see the maps, so frame each view and check what it says is there.'
      : '<b>Add the maps and views</b> yourself, card by card. The assistant leaves notes with its ideas.';
  dlg.innerHTML =
    '<div class="d-in"><h2>Write with AI</h2>' +
    '<p>Using ChatGPT, Claude, Gemini or another AI assistant? This prompt tells it how EcoScapes stories work, so it can help you shape your ideas into cards. You bring the content. It’ll ask you for what it needs.</p>' +
    '<ol><li><b>Copy the prompt</b> and paste it into a new chat with your assistant.</li>' +
    '<li><b>Answer its questions</b> and give it your content: your topic, key points, places and facts.</li>' +
    '<li><b>Paste the story it writes</b> into the box below, and we’ll open it here.</li>' +
    `<li data-step4>${step4()}</li></ol>` +
    `<label class="ai-lists"><input type="checkbox" data-lists${lists ? ' checked' : ''}> Include this site’s maps and places, so the assistant can choose maps and rough views</label>` +
    '<div class="d-gets"><button type="button" class="pill gold" data-copy>Copy prompt</button></div>' +
    `<details class="ai-peek"><summary>See the prompt</summary><pre class="ai-prompt">${esc(prompt)}</pre></details>` +
    '<h3 class="ai-h">Paste the story here</h3>' +
    '<textarea class="ai-paste" placeholder="Paste what your assistant wrote. It starts with title:" aria-label="The story your assistant wrote" spellcheck="false"></textarea>' +
    '<p class="d-note">Please check everything it writes. It’s your story, so make sure the facts are right before you share it.</p>' +
    '<div class="d-btns"><button type="button" class="pill" data-close>Close</button><button type="button" class="pill gold" data-open disabled>Open this story</button></div></div>';
  const copyBtn = dlg.querySelector<HTMLButtonElement>('[data-copy]')!, paste = dlg.querySelector<HTMLTextAreaElement>('.ai-paste')!, openBtn = dlg.querySelector<HTMLButtonElement>('[data-open]')!;
  dlg.querySelector<HTMLInputElement>('[data-lists]')!.addEventListener('change', (e) => {
    lists = (e.target as HTMLInputElement).checked;
    store.set(LISTS, lists);
    prompt = aiPrompt(lists ? site : undefined);
    dlg.querySelector('.ai-prompt')!.textContent = prompt;
    dlg.querySelector('[data-step4]')!.innerHTML = step4();
  });
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      copyBtn.textContent = 'Copied! Now paste it into your assistant';
    } catch {
      // No clipboard here: the prompt shown and picked, to copy by hand.
      const peek = dlg.querySelector<HTMLDetailsElement>('.ai-peek')!;
      peek.open = true;
      getSelection()?.selectAllChildren(peek.querySelector('pre')!);
      copyBtn.textContent = 'Press ⌘C (or Ctrl+C) to copy it';
    }
    setTimeout(() => (copyBtn.textContent = 'Copy prompt'), 4000);
  });
  /** What was pasted, without the code block's fences round it. */
  const pasted = () => paste.value.trim().replace(/^```[a-z]*\s*\n/i, '').replace(/\n```\s*$/, '').trim() + '\n';
  paste.addEventListener('input', () => (openBtn.disabled = !/^#\s|\n#\s/.test(pasted())));
  openBtn.addEventListener('click', () => {
    const text = pasted();
    // Said no: the box left open, with what was pasted.
    if (!mayReplace()) return;
    dlg.close();
    replace(storyTitle(text) ?? 'A new story', text);
    note(`Opened <b>${esc(storyTitle(text) ?? 'your story')}</b>. Now pick each card and ${lists ? 'check' : 'add'} its map and view.`);
  });
  dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
  dlg.showModal();
  dlg.scrollTop = 0;
}

// ---- Planning offline: the template ----
$('offline-btn').addEventListener('click', () => {
  dlg.innerHTML =
    '<div class="d-in"><h2>Plan your story offline</h2>' +
    '<p>Prefer to draft in Word or Google Docs, or with other people? Use our planning template. It has a space for each card, with room for the text, the map and where the camera should look.</p>' +
    '<div class="d-gets">' +
    `<a class="pill gold d-get" href="${esc(cfg.templateDoc)}" target="_blank" rel="noopener">Make a copy in Google Docs</a>` +
    `<a class="pill d-get" href="${esc(cfg.template)}" download="EcoScapes-Story-Template.docx">Download for Word (.docx)</a></div>` +
    '<ol><li><b>Plan</b> your story in the template. Start with its name and summary, then write each card. If you know which map and view you want, jot them down.</li>' +
    '<li><b>Come back here</b> when you’re done and start a new story from <b>⋯</b>, <b>Open another story</b>.</li>' +
    '<li><b>Add your cards</b> in the same order, copying each title and text across.</li>' +
    '<li><b>Choose the maps and frame the views</b> here, using your notes as a guide.</li></ol>' +
    '<p class="d-note">Just so you know, the template is only for planning. You can’t open it in the Director or the Story Viewer, so you’ll need to copy your story in, card by card, when it’s ready.</p>' +
    '<div class="d-btns"><button type="button" class="pill" data-close>Close</button></div></div>';
  dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
  dlg.showModal();
});

// ---- The file, by hand ----
function toggleFile(on = app.classList.contains('filing') === false) {
  if (on) introducing(false);
  app.classList.toggle('filing', on);
  $('file').hidden = !on;
  $('form').hidden = on;
  $('file-toggle').setAttribute('aria-pressed', String(on));
  $('file-toggle').textContent = on ? 'Back to the card editor' : 'Edit as Markdown';
  if (on) {
    // The editor loaded the first time it's asked for (story-file.ts).
    void editor.open().then(() => {
      if (!app.classList.contains('filing')) return;
      const c = picked();
      if (c) editor.goTo(c.head + 1);
      editor.focus();
    }, () => note('The Markdown editor couldn’t load. Please check your connection, then try again.'));
  } else form.draw();
}
$('file-toggle').addEventListener('click', () => toggleFile());
$('cards-toggle').addEventListener('click', () => app.classList.toggle('cards-open'));

// ---- How it works: the ? at the end of the toolbar ----
function guide() {
  dlg.className = 'dlg guide';
  dlg.innerHTML =
    '<div class="d-in"><h2>How the Story Director works</h2>' +
    '<p class="g-lede">Each story is a series of cards that plays over the map. You’ll find your cards on the left, the story as readers will see it in the middle, and whichever card you’re working on to the right. Everything saves as you go.</p>' +
    '<div class="g-grid">' +
    '<section><h3><i>1</i>Plan your cards</h3><p>Stories are made of three kinds of card. A <b>part</b> starts a new theme. A <b>chapter</b> is a topic within it. A <b>section</b> is a single idea with its own map. To point at places while a card is read, add views on its <b>View</b> tab, each with a pin or a small card if you like. Use <b>+ Add a card</b> to add one, and drag cards around to reorder them.</p></section>' +
    '<section><h3><i>2</i>Write each card</h3><p>Click a card to open it on the right. Write it under <b>Words</b>, pick a layer under <b>Map</b> to sit behind it, and look in <b>More</b> for the extras. Not sure what something does? The little <b>?</b> next to each heading will tell you.</p></section>' +
    '<section><h3><i>3</i>Set the view</h3><p>Press <b>Frame it</b> under View, then move the map until it looks right. Drag to pan, scroll to zoom, and right-drag (or Ctrl-drag) to tilt and turn. When you’re happy, press <b>Use this view</b>.</p></section>' +
    '<section><h3><i>4</i>Fix any problems</h3><p>Keep an eye on the button in the toolbar. It says <b>Up to date</b> when all’s well, and tells you if there are errors, like a map that doesn’t exist. Cards with a problem get an orange dot, and the details are at the top of the card.</p></section>' +
    '<section><h3><i>5</i>See how it looks</h3><p>Switch between <b>Desktop</b>, <b>iPad</b> and <b>Phone</b>, and <b>Story</b> and <b>Explore</b> view, at the top, or choose <b>Present mode</b> under <b>⋯</b>. A card’s <b>Sound</b> tab plays and makes its clip. <b>Preview</b> opens the whole story in a new tab, just as readers will see it. Press <b>P</b> there to present it with speaker notes.</p></section>' +
    '<section><h3><i>6</i>Save and share it</h3><p>Your work saves in this browser automatically, and you can find older copies under <b>⋯</b>, <b>Open another story</b>, in History. When you’re ready, <b>Download</b> your story (also under <b>⋯</b>) and send in the file. It’s only on your computer until you do.</p></section>' +
    '<section class="g-wide"><h3><i>✎</i>Rather type it out?</h3><p>Choose <b>Edit as Markdown</b> under <b>⋯</b> to work on the story file directly. Headings make the cards (<code># Part</code>, <code>## Chapter</code>, <code>### Section</code>), and settings like <code>map:</code> go just under each heading. If you’d like to plan on paper first, there’s a template under <b>Prefer to work offline?</b>, and <b>Write with AI</b> (in Open another story) gives you a prompt for ChatGPT, Claude or another assistant.</p></section>' +
    '<section class="g-wide"><h3><i>⌘</i>Shortcuts</h3><div class="g-keys">' +
    '<kbd>X</kbd><span>Set the card’s view</span><kbd>E</kbd><span>Switch to Markdown and back</span>' +
    '<kbd>↑ ↓</kbd><span>Move through your cards</span><kbd>⌘ ↵</kbd><span>Refresh the story</span>' +
    '<kbd>Esc</kbd><span>Stop setting a view or pin</span><kbd>⌘ S</kbd><span>Save (it saves anyway)</span>' +
    '<kbd>?</kbd><span>Open this guide</span><kbd>F</kbd><span>Full screen</span>' +
    '</div></section></div>' +
    '<div class="d-btns"><button type="button" class="pill gold" data-close>Got it</button></div></div>';
  dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
  dlg.showModal();
  // Opened at the top, not scrolled down to its one button.
  dlg.querySelector<HTMLElement>('.d-in')!.tabIndex = -1;
  dlg.querySelector<HTMLElement>('.d-in')!.focus();
  dlg.scrollTop = 0;
}
$('help-btn').addEventListener('click', guide);
// The other dialogs wear the plain look.
dlg.addEventListener('close', () => (dlg.className = 'dlg'));
// A click on the dimmed page round a pop-up closes it. Only one that starts
// there too: a drag out of it (selecting text, say) leaves it open.
// (Outside its edges, so its own scrollbar doesn't count.)
const outside = (e: MouseEvent) => {
  const r = dlg.getBoundingClientRect();
  return e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
};
let downOutside = false;
dlg.addEventListener('pointerdown', (e) => (downOutside = outside(e)));
dlg.addEventListener('click', (e) => {
  if (downOutside && outside(e)) dlg.close();
  downOutside = false;
});

// ---- Keys ----
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') return void (e.preventDefault(), e.stopPropagation(), stage.redraw(true));
  if ((e.metaKey || e.ctrlKey) && e.key === 's') return void (e.preventDefault(), save(), note('Saved. Remember to <b>Download</b> your story when you want to share it.'));
  if (e.key === 'Escape' && !pop.isOpen() && !dlg.open) {
    if (framingN >= 0) return frame(null);
    if (form.stop()) return form.draw();
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if ((e.target as Element).closest('input, textarea, select, [contenteditable], .cm-editor')) return;
  // Not behind an open dialog or menu: the keys are for the page.
  if (document.querySelector('dialog[open]') || pop.isOpen()) return;
  if (e.key === 'x' || e.key === 'X') (e.preventDefault(), framingN >= 0 ? frame(null) : picked() && picked()!.kind !== 'pinned' && frame(picked()));
  if (e.key === 'e' || e.key === 'E') (e.preventDefault(), toggleFile());
  if (e.key === '?' && !dlg.open) (e.preventDefault(), guide());
}, true);

// ---- Off we go ----
if (firstVisit) save();
narration.refresh(100);
tree.draw();
form.draw();
if (picked()) showAt(stepAt(stepLine(cards, picked()!)));
stage.redraw();
// Sent here from the Story Viewer to fix: said so, the errors on the cards.
const from = new URLSearchParams(location.search).get('from');
if (from === 'viewer') {
  history.replaceState(null, '', location.pathname);
  note(`We’ve opened <b>${esc(draft.name)}</b> from the Story Viewer. Look for the orange dots to find what needs fixing. Your previous story is saved in History.`);
} else if (firstVisit) welcome();
