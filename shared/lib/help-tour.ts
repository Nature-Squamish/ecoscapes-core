// In short: The help tour: the page set up with everything showing, and a light moved over its parts.
/** A help tour for a page kind (shared/lib/help-stops.mjs), over the live
 *  page: the rest of the screen dimmed, a light that moves from part to
 *  part, and in the middle of the screen a few words on each.
 *
 *  First the page is set up to show everything a tour points at (its
 *  `setup`: a pin dropped, its chip opened). When it's offered, and the card
 *  that asks, is guide.ts. A computer's only: a phone's screen is laid out
 *  differently.
 *
 *  Each stop has a clip (public/media/help/<kind>-<n>.m4a, n its place in
 *  HELP from 1). With the sound on, the clip plays as the stop comes up and
 *  the tour goes on by itself when it ends; the button in the box turns it
 *  on or off, whichever way the tour was begun. */
import { keepAwake } from './keep-awake';
import type { Map as MlMap } from 'maplibre-gl';
import { HELP, type HelpStop } from './help-stops.mjs';
import { asset } from './paths';
import './help-tour.css';
import './quick-ref';

type Kind = keyof typeof HELP;
/** Gone through to its end. (Left early isn't: guide.ts.) */
const SEEN = (kind: Kind) => `ecoscapes-help-${kind}`;

/** Big enough for the tour: a computer's screen, or an iPad across (no mouse needed). */
export const helpFits = () => matchMedia('(min-width: 900px) and (min-height: 560px)').matches;
export function helpSeen(kind: Kind) {
  try {
    return localStorage.getItem(SEEN(kind)) === '1';
  } catch {
    return true;
  }
}
const open = () => !!document.querySelector('.help-tour');
/** The page's own setup for its tour; it hands back its map, so a view moved
 *  while trying the controls can be put back. */
type Setup = () => Promise<MlMap | void>;

/** Never pressed from the tour, whatever a stop lets be tried: these save,
 *  leave the page or take a map off. */
const NEVER = 'a[href], [data-save], .lg-off, .lg-about, #clear-btn';

/** The page's switches and its view as they are now; the answer puts them
 *  back, by pressing what has changed. */
function keep(map: MlMap | void) {
  const all = <T extends Element>(sel: string) => [...document.querySelectorAll<T>(sel)];
  const view = map && { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
  const pressed = all<HTMLElement>('#three-d, #tool-3d, [data-ground]').map((b) => [b, b.getAttribute('aria-pressed')] as const);
  const ticks = all<HTMLInputElement>('.view-menu input[type="checkbox"]').map((t) => [t, t.checked] as const);
  const sliders = all<HTMLInputElement>('.legend input[data-fade]').map((s) => [s.dataset.fade!, s.value] as const);
  const tab = document.querySelector<HTMLElement>('.beat.now .card-tabs [aria-selected="true"]');
  const narrowed = !!document.querySelector('.legend [data-only-all]');
  const colours = all<HTMLSelectElement>('.legend select[data-look]').map((s) => [s.dataset.look!, s.value] as const);
  const fewer = all<HTMLElement>('.legend [data-fewer]').map((b) => [b.dataset.fewer!, b.getAttribute('aria-pressed')] as const);
  // The legend itself, folded or open.
  const fold = document.querySelector<HTMLElement>('.legend > button[aria-expanded]');
  const unfolded = fold?.getAttribute('aria-expanded');
  return () => {
    for (const [b, was] of pressed)
      // A base map is one of three: only the one that was on is pressed.
      if (b.getAttribute('aria-pressed') !== was && (!b.dataset.ground || was === 'true')) b.click();
    for (const [t, was] of ticks) if (t.checked !== was) t.click();
    for (const [id, was] of sliders) {
      const s = document.querySelector<HTMLInputElement>(`.legend input[data-fade="${CSS.escape(id)}"]`);
      if (s && s.value !== was) (s.value = was), s.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (!narrowed) document.querySelector<HTMLElement>('.legend [data-only-all]')?.click();
    // By layer, found afresh each time: the legend is drawn again as it changes.
    for (const [id, was] of colours) {
      const s = document.querySelector<HTMLSelectElement>(`.legend select[data-look="${CSS.escape(id)}"]`);
      if (s && s.value !== was) (s.value = was), s.dispatchEvent(new Event('change', { bubbles: true }));
    }
    for (const [id, was] of fewer) {
      const b = document.querySelector<HTMLElement>(`.legend [data-fewer="${CSS.escape(id)}"]`);
      if (b && b.getAttribute('aria-pressed') !== was) b.click();
    }
    if (fold && fold.getAttribute('aria-expanded') !== unfolded) fold.click();
    if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
    if (view) map.easeTo({ ...view, duration: 500 });
  };
}

/** A moment of silence, played from the press that asks for the tour, so the
 *  browser lets the clips that follow the set-up play too (Safari asks this). */
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

/** A skipped tour's set-up still under way: the next tour's waits for it. */
let winding: Promise<void> | null = null;

/** The tour for `kind`, over the page as `setup` leaves it. `done` is told
 *  if it was left early; `aloud`, whether it starts with the sound on. */
export function startHelp(kind: Kind, setup: Setup, done?: (early: boolean) => void, aloud = false) {
  if (!helpFits() || open()) return;
  void run(kind, setup, done, aloud);
}

/** The parts a stop lights, as they are on screen: every match of its
 *  selectors that shows, as one box; null where none do. */
function boxOf(s: HelpStop) {
  if (!s.at) return null;
  const rs = s.at.flatMap((sel) =>
    [...document.querySelectorAll<HTMLElement>(sel)]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight),
  );
  if (!rs.length) return null;
  const left = Math.max(0, Math.min(...rs.map((r) => r.left))), top = Math.max(0, Math.min(...rs.map((r) => r.top)));
  const right = Math.min(innerWidth, Math.max(...rs.map((r) => r.right))), bottom = Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)));
  return { left, top, right, bottom };
}

async function run(kind: Kind, setup: Setup, done?: (early: boolean) => void, aloud = false) {
  const sound = new Audio();
  keepAwake(sound);
  if (aloud) (sound.src = SILENT), void sound.play().catch(() => {});
  // The page's own sound stops for the tour (shared/story/read-view.ts).
  dispatchEvent(new CustomEvent('story:tour', { detail: true }));
  const el = document.createElement('div');
  el.className = 'help-tour';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'help-title');
  el.innerHTML =
    `<div class="help-light"></div>` +
    `<div class="help-box"><span class="help-n"></span><h3 id="help-title"></h3><div class="help-words"></div>` +
    `<p class="help-try" hidden>Have a go now. Next puts things back.</p>` +
    `<p class="help-voice"><button type="button" class="help-sound"></button><span>An AI voice reads each stop.</span></p>` +
    `<div class="help-actions"><button type="button" class="help-skip">Skip</button><span class="help-grow"></span>` +
    `<button type="button" class="button blue small" data-help="-1">Back</button><button type="button" class="button gold small" data-help="1">Next</button></div></div>`;
  // Up at once, saying so, while the page is set up under it.
  el.classList.add('bare', 'setting');
  document.body.append(el);
  const light = el.querySelector<HTMLElement>('.help-light')!;
  const box = el.querySelector<HTMLElement>('.help-box')!;
  box.querySelector('h3')!.textContent = 'Setting up the tour…';
  const from = document.activeElement as HTMLElement | null;
  let stops: HelpStop[] = [];
  let at = 0;
  /** Puts the page back, once something on this stop has been tried. */
  let undo: (() => void) | null = null;
  let tried = false;
  let map: MlMap | void;
  const putBack = () => {
    if (tried) undo?.();
    tried = false;
    undo = null;
  };
  // The page under the tour takes nothing from the person but what the stop
  // lets them try; the tour's own clicks (to set the page up) pass.
  const guard = (e: Event) => {
    if (!e.isTrusted || !el.isConnected) return;
    const t = e.target;
    if (t instanceof Element) {
      if (box.contains(t)) return;
      // Not the wheel: on a story it would walk on to another card.
      const scroll = e.type === 'wheel' || e.type === 'touchmove';
      if (!scroll && !t.closest(NEVER) && stops[at]?.try?.some((sel) => t.closest(sel))) {
        tried = true;
        // What was pressed may have changed size: the light fitted again.
        if (e.type === 'click') setTimeout(place, 80);
        return;
      }
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // Not the releases: a button held on (an arrow of the pan pad) must hear it's been let go.
  const GUARDED = ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'touchstart', 'wheel', 'touchmove'];
  for (const ev of GUARDED) addEventListener(ev, guard, { capture: true, passive: false });
  /** The cover, its guard and its sound taken off. */
  const lift = () => {
    sound.pause();
    for (const ev of GUARDED) removeEventListener(ev, guard, { capture: true });
    el.classList.add('going');
    setTimeout(() => el.remove(), 200);
  };
  /** What the set-up put on the page for the tour, taken off again, the page
   *  told it's over, and the focus back where it was. */
  const handBack = () => {
    dispatchEvent(new CustomEvent('story:tour', { detail: false }));
    from?.focus?.({ preventScroll: true });
  };
  const tidy = (early: boolean) => {
    try {
      done?.(early);
    } catch {}
  };
  // Skip and Escape work while it's setting up too, so Skip shows (alone).
  const actions = box.querySelector<HTMLElement>('.help-actions')!;
  const steppers = [...actions.querySelectorAll<HTMLElement>('[data-help]')];
  actions.style.display = 'flex';
  for (const b of steppers) b.style.display = 'none';
  let left = false;
  // A set-up that throws still leaves the tour to go on.
  const setUp = (async () => {
    if (winding) await winding;
    return left ? undefined : await setup();
  })().catch(() => {});
  // Set up, or given ten seconds: a set-up that stalls mustn't leave the
  // cover up with no way out.
  const ready = Promise.race([setUp, new Promise<void>((r) => setTimeout(r, 10000))]);
  /** Left before it's set up: gone at once. The set-up can't be stopped, so
   *  what it puts on the page is taken off once it's finished. */
  const quit = () => {
    if (left) return;
    left = true;
    removeEventListener('keydown', escape, true);
    lift();
    handBack();
    const after: Promise<void> = ready.then(() => {
      tidy(true);
      if (winding === after) winding = null;
    });
    winding = after;
  };
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    quit();
  };
  const skip = (e: Event) => (e.target as Element).closest('.help-skip') && quit();
  addEventListener('keydown', escape, true);
  el.addEventListener('click', skip);
  map = await ready;
  if (left) return;
  removeEventListener('keydown', escape, true);
  el.removeEventListener('click', skip);
  actions.style.display = '';
  for (const b of steppers) b.style.display = '';
  el.classList.remove('setting');
  // The stops whose parts show now; the words-only ones as well.
  stops = (HELP[kind] as HelpStop[]).filter((s) => !s.at || boxOf(s));

  /** The light on the stop's part. The words stay put in the middle of the
   *  screen, one size, so only the light moves. */
  const place = () => {
    const r = boxOf(stops[at]);
    el.classList.toggle('bare', !r);
    if (!r) return;
    const pad = 8;
    Object.assign(light.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.right - r.left + pad * 2}px`, height: `${r.bottom - r.top + pad * 2}px` });
  };
  /** The button of the panel this tour has open, if it has one. */
  let shown: HTMLElement | null = null;
  const panel = (sel?: string) => {
    const btn = sel ? document.querySelector<HTMLElement>(sel) : null;
    if (shown && shown !== btn && shown.getAttribute('aria-expanded') === 'true') shown.click();
    shown = btn;
    if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
  };
  // With the sound on: the stop's clip, then on to the next a moment after it ends.
  let voiceOn = aloud, onTimer = 0;
  const soundB = box.querySelector<HTMLButtonElement>('.help-sound')!;
  const showSound = () => (soundB.textContent = voiceOn ? 'Turn sound off' : 'Turn sound on');
  showSound();
  const goOn = (after: number) => {
    clearTimeout(onTimer);
    if (voiceOn && at < stops.length - 1) onTimer = window.setTimeout(() => show(at + 1), after);
  };
  sound.addEventListener('ended', () => sound.src !== SILENT && goOn(800));
  // No clip for this stop: time to read it, then on, not a tour gone quiet.
  sound.addEventListener('error', () => {
    if (sound.src !== SILENT) goOn(Math.max(4000, (box.querySelector('.help-words')!.textContent!.split(/\s+/).length / 200) * 60_000));
  });
  soundB.addEventListener('click', () => {
    voiceOn = !voiceOn;
    showSound();
    if (voiceOn) return speak(stops[at]);
    sound.pause();
    clearTimeout(onTimer);
  });
  const speak = (s: HelpStop) => {
    clearTimeout(onTimer);
    sound.pause();
    if (!voiceOn) return;
    sound.src = asset(`/media/help/${kind}-${(HELP[kind] as HelpStop[]).indexOf(s) + 1}.m4a`);
    void sound.play().catch(() => {});
  };
  const show = (k: number) => {
    putBack();
    at = Math.max(0, Math.min(stops.length - 1, k));
    const s = stops[at];
    // A thing drawn on the page to show what some cards have: only on its stop.
    for (const x of document.querySelectorAll('.tour-sample')) x.classList.toggle('on', !!s.at?.includes('.tour-sample'));
    speak(s);
    panel(s.shows);
    box.querySelector('.help-n')!.textContent = `${at + 1} of ${stops.length}`;
    box.querySelector('h3')!.textContent = s.title;
    box.querySelector('.help-words')!.innerHTML = s.words;
    box.querySelector<HTMLElement>('.help-try')!.hidden = !s.try;
    // As it is now, its panel open, to go back to.
    if (s.try) undo = keep(map);
    box.querySelector<HTMLButtonElement>('[data-help="-1"]')!.disabled = at === 0;
    box.querySelector('[data-help="1"]')!.textContent = at === stops.length - 1 ? 'Done' : 'Next';
    place();
  };
  /** `cut`: by Skip or Escape. On the last stop there's nothing left to miss,
   *  so that's the tour done all the same. */
  const end = (cut = false) => {
    const early = cut && at < stops.length - 1;
    voiceOn = false;
    clearTimeout(onTimer);
    putBack();
    lift();
    panel();
    removeEventListener('resize', place);
    removeEventListener('keydown', keys, true);
    if (!early) try {
      localStorage.setItem(SEEN(kind), '1');
    } catch {}
    tidy(early);
    handBack();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') end(true);
    // Enter on a button (Skip, Back) presses that button, not Next.
    else if (e.key === 'Enter' && (e.target as Element | null)?.closest?.('button')) return;
    else if (e.key === 'ArrowRight' || e.key === 'Enter') at === stops.length - 1 ? end() : show(at + 1);
    else if (e.key === 'ArrowLeft') show(at - 1);
    else return;
    // The page under it isn't told.
    e.preventDefault();
    e.stopPropagation();
  };
  el.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-help], .help-skip');
    if (!b) return;
    if (b.classList.contains('help-skip')) return end(true);
    const k = at + Number(b.dataset.help);
    k >= stops.length ? end() : show(k);
  });
  addEventListener('resize', place);
  addEventListener('keydown', keys, true);
  show(0);
  box.querySelector<HTMLElement>('[data-help="1"]')!.focus();
}
