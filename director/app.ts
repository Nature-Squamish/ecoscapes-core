// In short: The Story Director's workings: the story file (the one copy, kept
// as plain text until Edit with: Markdown first opens its editor), saved in this browser as
// it changes, with earlier versions; the cards (./tree), the card picked
// (./form) and the story itself (./stage) kept in step with it and each
// other; framing a card's view on the map; opening, starting and
// downloading a story, and filming it for phones (./film), with its
// EcoSite's opening page if it has one (./site); and the keys.
import { createStoryFile } from './lib/story-file';
import type { Change } from './lib/build';
import * as B from './lib/build';
import { DRAFT_KEY, readDraft, type Draft } from '../shared/story/preview';
import { parseStory, slug, storyDraft, storyTitle, withDraft, withTitle, type Problem } from '../shared/story/parse';
import { createStage, type Mode } from './stage';
import { RECORDINGS_KEY } from '../shared/story/preview';
import { canFilm, film, isCancel, type Manifest } from './film';
import { createPop, type Opt } from './pop';
import { createForm, stepLine } from './form';
import { createTree } from './tree';
import './tip';
import { keptFor, tidyKept, zipStory } from './media';
import { createNarration, stale } from './narration';
import { createPages } from './pages';
import { createSite, siteFiles, siteFrom, siteMissing, type Site } from './site';
import { aiPrompt, day, esc, fitVersions, starter, store, time, VERSIONS, type Config } from './state';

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
// Photos kept in this browser that neither this story nor its History names any more, let go.
void tidyKept([draft.text, ...store.get<Draft[]>(VERSIONS, []).map((v) => v.text)]);
let lastVersion = 0, versionTried = 0;
function save() {
  // Whatever was waiting to save, saved now: not saved again after.
  clearTimeout(saveSoon);
  saveSoon = 0;
  const site = siteUi?.get();
  draft = { name: nameEl.value.trim() || 'Untitled story', text: editor.text(), saved: Date.now(), ...(site ? { site } : {}) };
  showDraft();
  narration.refresh();
  if (store.set(DRAFT_KEY, draft)) ((saveFailed = false), savedSay(draft.saved));
  else if (!saveFailed) ((saveFailed = true), note('Your browser couldn’t save your work, so please <b>Download</b> it now to be safe.'));
  // A copy every five minutes; one that couldn't be kept tried again in a
  // minute, not on every pause in typing.
  if (Date.now() - lastVersion > 5 * 60_000 && Date.now() - versionTried > 60_000) keepVersion();
}
/** A copy of the story kept in History: the newest first, as many as fit in
 *  their share of this browser's room (fitVersions). Should the browser be
 *  full even so, the oldest go, one at a time, until it fits, so History
 *  keeps going and leaves room for the story itself to be saved. */
function keepVersion() {
  versionTried = Date.now();
  const all = store.get<Draft[]>(VERSIONS, []);
  if (all[0]?.text === draft.text) return;
  let list = fitVersions([{ ...draft, saved: Date.now() }, ...all]);
  while (!store.set(VERSIONS, list)) {
    if (list.length <= 1) return;
    list = list.slice(0, -1);
  }
  lastVersion = Date.now();
  listVersions();
}
/** When a copy was kept: today and yesterday by name, earlier by date; and the time. */
function when(t: number) {
  const d = new Date(t), now = new Date(), days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : day(t)}, ${time(t)}`;
}
function listVersions() {
  const all = store.get<Draft[]>(VERSIONS, []);
  $('versions').innerHTML = all.length
    ? all.map((v, k) => `<button type="button" data-version="${k}"><span class="nm">${esc(v.name)}</span><span class="when">${when(v.saved)}</span></button>`).join('')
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

// ---- Its EcoSite: the opening page a phone shows at the site (./site) ----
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
  if (siteOn.checked && siteUi.has(whose().name)) note('This tour’s EcoSite is open, as the portal has it.');
});
siteRow.addEventListener('click', () => siting(true));

let cards: B.Card[] = B.readCards(draft.text);
let sel = cards.length ? 0 : -1;
let problems: Problem[] = [];
/** The heading line of the card the story's showing. */
let shownLine = 0;
/** The card being framed, by its place; -1 none. And the line to start framing at, once the story's there. */
let framingN = -1, frameAt = 0;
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
  // Not while it's hidden (Edit with: Markdown): it's drawn when it shows.
  if (!own && !form.typing() && !$('form').hidden) form.draw();
}
/** A change from the form or the cards, made in the file. */
function apply(c: Change) {
  const lines = editor.lines();
  if (c.to - c.from === c.insert.length && c.insert.every((l, k) => l === lines[c.from + k])) return false;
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
    showAt(at, c.kind === 'pinned' ? cards.find((x) => x.head + 1 === stepLine(cards, c)) ?? c : c);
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
  url: cfg.devNarrate,
  text: () => editor.text(),
  where: place,
  cards: () => cards,
  lines: () => editor.lines(),
  make: (c, o) => make(c, o),
  note,
  drawn() {
    tellRecordings();
    tree.draw();
    // Only its own lines: the box above may be being typed in.
    const at = $('form').querySelector('.nar'), c = picked();
    if (at && c) at.outerHTML = narration.html(c);
  },
});
$('form').addEventListener('click', (e) => narration.click(e, picked()));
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
  if (stage.mode() === 'simple' || stage.mode() === 'phone') stage.redraw(true);
}

// ---- The card picked ----
const form = createForm($('form'), {
  cfg,
  pop,
  cards: () => cards,
  picked,
  lines: () => editor.lines(),
  make,
  note,
  problemsOf,
  clip: (c) => narration.html(c),
  framingN: () => framingN,
  frame: (c) => frame(c),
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
});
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
  const opts: Opt[] = B.KINDS.map((k) => {
    const ok = B.addAt(cards, picked(), k, lines.length) !== null;
    return { value: k, off: ok ? undefined : KIND_NEEDS[k], html: `<span class="nm"><b>${B.KIND_NAME[k]}</b><small>${ok ? KIND_SAY[k] : KIND_NEEDS[k]}</small></span>` };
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
const atLabel = $('at-label'), atN = $('at-n');
/** Over the story: the card showing, and which of how many. */
/** The step the label shows: what the arrows count on from (the story may still be on its way there). */
let atNow = 0;
function showAt(at: number, c: B.Card) {
  if (at >= 0) atNow = at;
  atLabel.textContent = c.name;
  atN.textContent = at >= 0 ? `${at + 1} of ${steps().length}` : '';
}
const stage = createStage($('stage'), cfg.preview, {
  text: () => editor.text(),
  save,
  wantAt: () => (editor.hasFocus() ? stepAt(editor.cursorLine()) : picked() ? stepAt(stepLine(cards, picked()!)) : -1),
  where(m) {
    shownLine = m.line;
    const n = steps().length, c = cards.find((x) => x.head + 1 === m.line);
    if (c) showAt(m.at, c);
    if (frameAt && m.line === frameAt) (stage.send({ type: 'direct', on: true }), (frameAt = 0));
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
  key(k) {
    if (k === 'd') toggleFile();
  },
  view(line, text) {
    const c = cards[framingN] ?? cards.find((x) => x.head + 1 === line);
    if (!c) return;
    const get = (k: string) => text.match(new RegExp(`^${k}:\\s*(.*)$`, 'm'))?.[1];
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
  swapped() {
    form.swapped();
    if (siteUi.placing()) stage.send({ type: 'pin', on: true, at: null });
    if (framingN >= 0) stage.send({ type: 'direct', on: true });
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
  if (c) showAt(at, c);
});
drawChip.addEventListener('click', () => stage.redraw(true));
// View as: how the story in the middle is shown.
const viewAs = $('view-as');
const VIEW = 'ecoscapes-director-view';
const VIEWS: Record<Mode, { name: string; say: string }> = {
  desktop: { name: 'Desktop', say: 'Every tool, as on a computer with More detail on' },
  simple: { name: 'Simple view', say: 'The narrated view readers land on, at laptop size' },
  phone: { name: 'Phone', say: 'Simple view on a phone-sized screen' },
  presentation: { name: 'Presentation', say: 'Present mode, as on a projector' },
};
function setView(mode: Mode) {
  if (!VIEWS[mode]) mode = 'desktop';
  viewAs.innerHTML = `View as: <b>${VIEWS[mode].name}</b>`;
  store.set(VIEW, mode);
  stage.setMode(mode);
}
setView(store.get<Mode>(VIEW, 'desktop'));
viewAs.addEventListener('click', () => {
  const opts: Opt[] = (Object.keys(VIEWS) as Mode[]).map((m) => ({ value: m, cur: m === stage.mode(), html: `<span class="nm"><b>${VIEWS[m].name}</b><small>${VIEWS[m].say}</small></span>` }));
  pop.open(viewAs, [{ opts }], (m) => setView(m as Mode), { width: 320 });
});

// ---- Framing a view on the map ----
const frameBar = $('frame-bar');
/** Framing card `c` on the map, or (null) not. */
function frame(c: B.Card | null) {
  if (!c) {
    frameAt = 0;
    if (framingN >= 0) stage.send({ type: 'direct', on: false });
    return framed(-1);
  }
  form.stop();
  const line = stepLine(cards, c);
  // Views are framed on the whole screen, not in Simple view's smaller one.
  if (stage.mode() === 'simple' || stage.mode() === 'phone') {
    setView('desktop');
    frameAt = line;
    stage.go(stepAt(line));
  } else if (shownLine === line) stage.send({ type: 'direct', on: true });
  else ((frameAt = line), stage.go(stepAt(line)));
  framed(c.n);
}
/** Framing card n now (-1: not): the bar and the form to say so. */
function framed(n: number) {
  framingN = n;
  app.classList.toggle('framing', n >= 0);
  frameBar.hidden = n < 0;
  $('fb-card').textContent = n >= 0 ? `Setting the view for “${cards[n]?.name}”` : '';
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
/** The story replaced (a new one, a file, a site story, a version), the one there was kept as a version first. */
function replace(name: string, text: string, site?: Site) {
  frame(null);
  keepVersion();
  siting(false);
  siteUi.set(site ? structuredClone(site) : undefined);
  showSite();
  nameEl.value = name;
  showName();
  editor.setText(text);
  cards = B.readCards(text);
  sel = cards.length ? 0 : -1;
  save();
  tree.draw();
  form.draw();
  stage.redraw(true);
}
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
  if (b.dataset.m === 'new') return askNew();
  if (b.dataset.m === 'open') return $<HTMLInputElement>('open').click();
  if (b.dataset.m === 'ai') return writeWithAi();
  if (b.dataset.site !== undefined) return openSite(Number(b.dataset.site));
  if (b.dataset.version !== undefined) {
    const v = store.get<Draft[]>(VERSIONS, [])[Number(b.dataset.version)];
    if (!v) return;
    replace(v.name, v.text, v.site);
    note(`You’re back to <b>${esc(v.name)}</b> from ${time(v.saved)}. What you had before is saved in History too.`);
  }
});
function openSite(k: number) {
  const st = cfg.stories[k];
  if (!st) return;
  const own = cfg.sites.find((x) => st.kind === 'Tour' && `${x.name}.md` === st.file.replace(/^.*\//, ''));
  replace(st.name, st.text, own ? siteFrom(own, cfg.base) : undefined);
  note(`Opened <b>${esc(st.name)}</b>. When you’re happy with your changes, download it to send them in.`);
}
$<HTMLInputElement>('open').addEventListener('change', async (e) => {
  const inp = e.target as HTMLInputElement, f = inp.files?.[0];
  inp.value = '';
  if (!f) return;
  const text = await f.text();
  replace(storyTitle(text) ?? f.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' '), text);
  note(`Opened <b>${esc(f.name)}</b>.`);
});
const dlg = $<HTMLDialogElement>('dlg');
function askNew() {
  dlg.innerHTML =
    '<form method="dialog" class="d-in"><h2>Create a new story</h2><p>Load a template story which contains one of each kind to get you started. All stories autosave in your browser, view <b>History</b> to go back or recover an earlier session. Download often to prevent data loss.</p>' +
    '<input type="text" name="name" placeholder="story title..." aria-label="The story’s name" required />' +
    '<div class="d-btns"><button type="button" class="pill" value="cancel" data-close>Cancel</button><button class="pill gold" value="go">Start writing</button></div></form>';
  dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
  dlg.querySelector('form')!.addEventListener('submit', () => {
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
    if (stage.mode() === 'simple' || stage.mode() === 'phone') return stage.showIntro();
    stage.queueIntro();
    setView('simple');
  },
});

// ---- Draft story ----
function showDraft() {
  const on = storyDraft(draft.text), b = $('draft-toggle');
  b.setAttribute('aria-pressed', String(on));
  b.querySelector('b')!.textContent = on ? 'On' : 'Off';
}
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
/** Home's own story, or one of the site's, and its file's name without .md. */
function whose() {
  const isHome = !!home && (draft.text === home.text || (draft.name === home.name && storyTitle(draft.text) === null));
  // A portal story keeps its own folder, whatever its title says.
  const there = cfg.stories.find((s) => s.kind === 'Tour' && s.name === draft.name);
  return { isHome, name: isHome ? 'home' : there?.file.match(/([^/]+)\.md$/)?.[1] ?? (slug(draft.name) || 'story') };
}
/** Where the story's file is in the portal, and where its clips are served. */
function place() {
  const { isHome, name } = whose(), dir = isHome ? 'home' : `ecotour/${name}`;
  return { path: `${dir}/${name}.md`, media: `${cfg.base.replace(/\/$/, '')}/media/${isHome ? 'home' : `stories/${name}`}/` };
}
/** The story as it goes into the portal: its file, where it goes, its media
 *  folder, and the photos and videos added here that it names (kept in this browser). */
async function bundle() {
  save();
  const { isHome, name } = whose();
  const text = isHome ? draft.text : withTitle(draft.text, draft.name);
  // A story is a folder, its words in a file of the same name, its photos and videos beside them.
  const mediaDir = isHome ? 'home' : `ecotour/${name}`;
  return { isHome, name, text, storyPath: `${mediaDir}/${name}.md`, mediaDir, kept: await keptFor(text) };
}
$('download-btn').addEventListener('click', async () => {
  const { isHome, name, text, storyPath, mediaDir, kept } = await bundle();
  // The story's folder, zipped: its words and the photos and videos added here.
  const zip = await zipStory(storyPath, text, mediaDir, kept);
  const got = `${name}.zip`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(zip);
  a.download = got;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // long enough for a big file to start saving (Safari)
  const live = `<li>Once it’s merged, your story will be live at <code>${isHome ? '/' : `/ecotour/${esc(name)}/`}</code>.</li></ol>`;
  dlg.innerHTML =
    `<div class="d-in"><h2>Downloaded ${esc(got)}</h2><p>Your story is saved to your computer. Nobody else can see it until it’s added to the site. Here’s how:</p><ol>` +
    `<li>Unzip it. You’ll get the story’s folder, <code>${esc(mediaDir)}/</code>, with its words (<code>${esc(name)}.md</code>)${kept.length ? ` and ${kept.length === 1 ? 'its photo' : `its ${kept.length} photos and videos`}` : ''}.</li>` +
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
    const { isHome, name, text, storyPath, mediaDir, kept } = await bundle();
    const there = cfg.stories.find((st) => (isHome ? st.kind === 'Home' : st.kind === 'Tour' && st.file.replace(/^.*\//, '') === `${name}.md`));
    if (there && there.text !== text && !confirm(`This replaces ${cfg.portalDir}/${storyPath} with the story you have here. Git keeps the one there now, so you can get it back. Save it?`)) return;
    const form = new FormData();
    form.set('path', storyPath);
    form.set('story', text);
    for (const f of kept) form.append('file', f.blob, f.name);
    // Its EcoSite too, once its opening page is ready.
    const site = siteUi.get();
    const siteToo = !isHome && site?.on && !siteMissing(site).length;
    btn.disabled = true;
    try {
      if (siteToo) {
        form.set('site', `ecosite/${name}`);
        for (const f of await siteFiles(site!, name)) form.append('site-file', new Blob([f.data as BlobPart]), f.name);
      }
      const r = await fetch(cfg.devSave!, { method: 'POST', body: form });
      const got = await r.json().catch(() => ({ error: `The dev server answered ${r.status}.` }));
      if (!r.ok || got.error) return note(esc(got.error ?? `The dev server answered ${r.status}.`));
      const wrote = got.wrote as string[], siteWrote = wrote.some((w) => w.startsWith('ecosite/'));
      const media = wrote.filter((w) => w !== storyPath && !w.startsWith('ecosite/')).length;
      const root = location.pathname.replace(/director\/?$/, '');
      const said = wrote.length
        ? `Saved <code>${esc(`${got.portal}/${storyPath}`)}</code>${media ? ` and ${media === 1 ? '1 photo' : `${media} photos and videos`} in <code>${esc(mediaDir)}/</code>` : ''}${siteWrote ? `, and its EcoSite in <code>ecosite/${esc(name)}/</code> (<a href="${esc(`${root}ecosite/${name}/`)}" target="_blank">its page</a>)` : ''}. ${isHome ? 'Home' : `<a href="${esc(`${root}ecotour/${name}/`)}" target="_blank">Its page</a>`} shows it now.`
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

// ---- Export to Mobile: the story filmed for phones (./film) ----
const close = '<div class="d-btns"><button type="button" class="pill gold" data-close>Got it</button></div>';
const wireClose = () => dlg.querySelector('[data-close]')?.addEventListener('click', () => dlg.close());
$('phone-btn').addEventListener('click', async () => {
  save();
  const { name, isHome } = whose();
  // A tour's clips are for its EcoSite: one with its opening page ready.
  const site = siteUi.get();
  const stopped = (h: string) => ((dlg.innerHTML = `<div class="d-in"><h2>Export to Mobile</h2>${h}${close}</div>`), wireClose(), dlg.showModal());
  if (!isHome && !site?.on) return stopped('<p>Phones show a tour as its EcoSite. Turn on <b>EcoSite</b> under the story’s name, set up its opening page, then export it.</p>');
  const missing = !isHome && site ? siteMissing(site) : [];
  if (missing.length) return (siting(true), stopped(`<p>The EcoSite can’t be exported yet. Its opening page needs ${esc(missing.length < 2 ? missing.join('') : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`)}.</p>`));
  const can = await canFilm();
  if (!can.ok) {
    dlg.innerHTML = '<div class="d-in"><h2>Export to Mobile</h2><p>This browser can’t make videos. Chrome or Safari on a computer can.</p>' + close + '</div>';
    wireClose();
    return dlg.showModal();
  }
  dlg.innerHTML =
    '<form method="dialog" class="d-in"><h2>Export to Mobile</h2>' +
    '<p>On a phone, a story plays as short videos rather than a live map. This films each card as phones show it, then downloads them all in a zip file, ready for the site.</p>' +
    '<p>It takes a little while for each card. Keep this tab open and in front until it’s done.</p>' +
    (can.hevc ? '' : '<p class="d-note">This browser makes the standard video only. Phones play it fine, the files are just a little bigger. Safari or Chrome on a Mac makes the smaller kind too.</p>') +
    `<label class="film-had">Filmed this story before? Add its <code>clips.json</code> to skip the cards that haven’t changed (optional).<input type="file" accept=".json,application/json" /></label>` +
    '<div class="d-btns"><button type="button" class="pill" data-close>Cancel</button><button class="pill gold" value="go">Start filming</button></div></form>';
  wireClose();
  dlg.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    const picked = dlg.querySelector<HTMLInputElement>('.film-had input')!.files?.[0];
    let had: Manifest | null = null;
    if (picked) {
      try {
        had = JSON.parse(await picked.text());
        if (!had?.steps) throw new Error();
      } catch {
        return note('That file isn’t a <b>clips.json</b> from a filmed story.');
      }
    }
    runFilm(name, had, isHome ? undefined : site);
  });
  dlg.showModal();
});
async function runFilm(name: string, had: Manifest | null, site?: Site) {
  let stop = false;
  dlg.innerHTML =
    '<div class="d-in"><h2>Filming for phones</h2><div class="film-host"></div><p class="film-say">Opening your story…</p><div class="film-bar"><i></i></div><p class="film-left"></p>' +
    '<div class="d-btns"><button type="button" class="pill" data-stop>Stop</button></div></div>';
  const say = dlg.querySelector<HTMLElement>('.film-say')!, bar = dlg.querySelector<HTMLElement>('.film-bar i')!, leftEl = dlg.querySelector<HTMLElement>('.film-left')!;
  // The time left, counted down between the filming's own guesses.
  const t0 = performance.now();
  let doneAt = 0;
  const showLeft = () => {
    if (!doneAt || stop) return;
    const now = performance.now(), ms = doneAt - now;
    const m = Math.round(ms / 60000);
    leftEl.textContent = ms < 45000 ? 'Almost done' : m < 2 ? 'About a minute left' : m < 60 ? `About ${m} minutes left` : `About ${Math.floor(m / 60)} h ${m % 60} min left`;
    bar.style.width = `${Math.min(99, ((now - t0) / (doneAt - t0)) * 100)}%`;
  };
  const ticker = window.setInterval(showLeft, 1000);
  const halt = () => ((stop = true), (say.textContent = 'Stopping…'));
  dlg.querySelector('[data-stop]')!.addEventListener('click', halt);
  // Escape stops it rather than shutting the dialog with the filming still going.
  const onCancel = (e: Event) => (e.preventDefault(), halt());
  dlg.addEventListener('cancel', onCancel);
  const doing = { arrive: 'flying in', hold: 'holding', saving: 'saving', skipped: 'unchanged, skipped', opening: '' };
  try {
    const siteOwn = site ? await siteFiles(site, name) : undefined;
    const got = await film({
      site: siteOwn,
      story: name,
      preview: cfg.preview,
      host: dlg.querySelector<HTMLElement>('.film-host')!,
      had,
      cancelled: () => stop,
      progress: (p) => {
        if (stop) return;
        if (p.phase === 'opening') return void (say.textContent = 'Opening your story…');
        say.textContent = `Card ${p.card} of ${p.of}: ${doing[p.phase]}`;
        if (p.left !== undefined) (doneAt = performance.now() + Math.max(0, p.left)), showLeft();
      },
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(got.zip);
    a.download = got.file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // long enough for a big file to start saving (Safari)
    const mb = (got.bytes / 1048576).toFixed(1);
    dlg.innerHTML =
      `<div class="d-in"><h2>Downloaded ${esc(got.file)}</h2>` +
      `<p>${got.made} card${got.made === 1 ? '' : 's'} filmed${got.kept ? `, ${got.kept} unchanged and skipped` : ''} (${mb} MB).</p><ol>` +
      (site
        ? `<li>Unzip it. You’ll get a folder <code>${esc(name)}/</code>, with the site’s opening page, its 360° photo and the clips.</li>` +
          `<li>In a pull request on GitHub, put that folder in <code>${esc(cfg.portalDir)}/ecosite/</code>${got.kept || siteUi.has(name) ? ', over the one that’s there (add its files, don’t replace the folder: a photo wall in it isn’t in the zip)' : ''}, beside the tour’s folder, <code>ecotour/${esc(name)}/</code>.</li>` +
          `<li>Once it’s merged, the EcoSite is live at <code>/ecosite/${esc(name)}/</code>.</li></ol>`
        : `<li>Unzip it. You’ll get a folder <code>${esc(name)}/phone/</code>.</li>` +
          `<li>In a pull request on GitHub, put that folder in <code>${esc(cfg.portalDir)}/</code>, so the clips are in <code>home/phone/</code>${got.kept ? ', over the ones there' : ''}.</li>` +
          '<li>Once it’s merged, phones play your story’s cards as videos.</li></ol>') +
      (got.hevc ? '' : '<p>These are the standard videos only. Phones play them fine.</p>') +
      '<p>Changed a card’s map or view later? Export again, adding the new <code>clips.json</code>, and only that card is filmed.</p>' +
      close + '</div>';
    wireClose();
  } catch (e) {
    dlg.innerHTML = isCancel(e)
      ? '<div class="d-in"><h2>Filming stopped</h2><p>Nothing was downloaded.</p>' + close + '</div>'
      : `<div class="d-in"><h2>Filming didn’t finish</h2><p>${esc((e as Error).message || String(e))}</p><p>Try again, or use <code>npm run render:story</code> on a computer with the site’s code.</p>` + close + '</div>';
    wireClose();
  } finally {
    clearInterval(ticker);
    dlg.removeEventListener('cancel', onCancel);
  }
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
    '<li><b>Come back here</b> when you’re done and start a new story from <b>Stories</b>.</li>' +
    '<li><b>Add your cards</b> in the same order, copying each title and text across.</li>' +
    '<li><b>Choose the maps and frame the views</b> here, using your notes as a guide.</li></ol>' +
    '<p class="d-note">Just so you know, the template is only for planning. You can’t open it in the Director or the Story Viewer, so you’ll need to copy your story in, card by card, when it’s ready.</p>' +
    '<div class="d-btns"><button type="button" class="pill" data-close>Close</button></div></div>';
  dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
  dlg.showModal();
});

// ---- The file, by hand ----
function toggleFile(on = app.classList.contains('filing') === false) {
  app.classList.toggle('filing', on);
  $('file').hidden = !on;
  $('form').hidden = on;
  $('file-toggle').setAttribute('aria-pressed', String(on));
  $('file-toggle').innerHTML = `Edit with: <b>${on ? 'Markdown' : 'Editor'}</b>`;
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
    '<section><h3><i>1</i>Plan your cards</h3><p>Stories are made of four kinds of card. A <b>part</b> starts a new theme. A <b>chapter</b> is a topic within it. A <b>section</b> is a single idea with its own map. A <b>closer look</b> zooms in on one place. Use <b>+ Add a card</b> to add one, and drag cards around to reorder them.</p></section>' +
    '<section><h3><i>2</i>Write each card</h3><p>Click a card to open it on the right. Add your <b>Text</b>, pick a <b>Map</b> to sit behind it, and look in <b>More options</b> for the extras. Not sure what something does? The little <b>?</b> next to each heading will tell you.</p></section>' +
    '<section><h3><i>3</i>Set the view</h3><p>Press <b>Frame it</b> under View, then move the map until it looks right. Drag to pan, scroll to zoom, and right-drag (or Ctrl-drag) to tilt and turn. When you’re happy, press <b>Use this view</b>.</p></section>' +
    '<section><h3><i>4</i>Fix any problems</h3><p>Keep an eye on the button in the toolbar. It says <b>Up to date</b> when all’s well, and tells you if there are errors, like a map that doesn’t exist. Cards with a problem get an orange dot, and the details are at the top of the card.</p></section>' +
    '<section><h3><i>5</i>See how it looks</h3><p>Use <b>View as</b> to see your story in <b>Simple view</b>, on a computer or a phone, or in <b>Presentation</b> on a projector. A card’s <b>Narration</b> tab plays and makes its clip. <b>Preview</b> opens the whole story in a new tab, just as readers will see it. Press <b>P</b> there to present it with speaker notes.</p></section>' +
    '<section><h3><i>6</i>Save and share it</h3><p>Your work saves in this browser automatically, and you can find older copies under <b>Stories</b> in History. When you’re ready, <b>Download</b> your story and send in the file. It’s only on your computer until you do.</p></section>' +
    '<section class="g-wide"><h3><i>✎</i>Rather type it out?</h3><p>Switch <b>Edit with</b> to <b>Markdown</b> to work on the story file directly. Headings make the cards (<code># Part</code>, <code>## Chapter</code>, <code>### Section</code>, <code>#### Closer look</code>), and settings like <code>map:</code> go just under each heading. If you’d like to plan on paper first, there’s a template under <b>Prefer to work offline?</b>, and <b>Write with AI</b> (in Stories) gives you a prompt for ChatGPT, Claude or another assistant.</p></section>' +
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
  if (dlg.open || pop.isOpen()) return;
  if (e.key === 'x' || e.key === 'X') (e.preventDefault(), framingN >= 0 ? frame(null) : picked() && picked()!.kind !== 'pinned' && frame(picked()));
  if (e.key === 'e' || e.key === 'E') (e.preventDefault(), toggleFile());
  if (e.key === '?' && !dlg.open) (e.preventDefault(), guide());
}, true);

// ---- Off we go ----
if (firstVisit) save();
narration.refresh(100);
tree.draw();
form.draw();
if (picked()) showAt(stepAt(stepLine(cards, picked()!)), picked()!);
stage.redraw();
// Sent here from the Story Viewer to fix: said so, the errors on the cards.
const from = new URLSearchParams(location.search).get('from');
if (from === 'viewer') {
  history.replaceState(null, '', location.pathname);
  note(`We’ve opened <b>${esc(draft.name)}</b> from the Story Viewer. Look for the orange dots to find what needs fixing. Your previous story is saved in History.`);
} else if (firstVisit) welcome();
