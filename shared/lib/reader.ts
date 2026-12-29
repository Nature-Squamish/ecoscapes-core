// In short: Who's reading: Eagle, Raven or Bear. The three modes, and the reader's own, kept in their browser.
/** Picked on a story's welcome (portal/WhoChooser.astro) or from the header
 *  (shared/lib/reader-picker.ts), and changed at any time. It sets the view a
 *  story opens in (Eagle: Story view; the others: Explore view), which
 *  version of a story they're given where it has one written for their level
 *  (shared/story/files.ts), and what the story's end offers.
 *
 *  Read at build time too, so nothing here runs by itself. */
import { PHONE } from './phone';
import { atLeave, track, trackOnce } from './track';

export type Level = 'eagle' | 'raven' | 'bear';

/** A head in side view, in whatever colour the words round it are: a solid
 *  shape with the details cut out of it. Drawn as a CSS mask, so what's behind
 *  shows through the cuts, and size it by `.animal`. (Our own drawings.) */
function head(shape: string, cuts: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><path fill="white" d="M0 0h24v24H0z"/>${cuts}</mask><path mask="url(#m)" d="${shape}"/></svg>`;
  const image = `url('data:image/svg+xml,${encodeURIComponent(svg)}') center / contain no-repeat`;
  return `<i class="animal" aria-hidden="true" style="display:inline-block;flex:none;background:currentColor;-webkit-mask:${image};mask:${image}"></i>`;
}
const EAGLE = head(
  'M4 21.5c1.5-4 .5-7.5 1-10.5C6 6.5 9.5 3.5 13.5 3.5c3 0 5 1.2 5.8 3 2.2.6 3.5 3 3.5 6 0 2.2-1 4-2.8 5 .2-2.5-.5-4-2-4h-3.5c-.5 3 0 5 1.5 8z',
    '<g fill="none" stroke="black" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7c-2 1-3.2 3.5-3 6.5"/><path d="M11 8.2l4 1"/><circle cx="13" cy="10.8" r=".4"/><path d="M4.5 16l3.5-1 .5 2.5 2.5-1.5 1.5 2.5"/></g>');
const RAVEN = head(
  'M1.5 21.5C4 18 4.3 14.5 4.5 11.5C4.8 7 7 4.5 10.3 4.5C12 4.5 13.3 5 14.2 5.9C17.5 5.8 21 7 23 10.5L22.8 11.6C20 12.9 17 13.2 13.8 13L13.8 13.8L14.6 15.3L12.8 15L13.6 17L11.8 16.6L12.4 18.8L11 18.3C11.2 19.5 11.8 20.6 12.5 21.5Z',
    '<g fill="none" stroke="black" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9.8C17 9.7 20 10.1 22.8 10.9"/></g><circle cx="10.8" cy="8.7" r="1" fill="black"/>');
const BEAR = head(
  'M2.5 21.5c0-5.5 1-9.5 3-12.5C4 6.5 5 3 8.2 3c2.3 0 3.8 1.6 3.8 3.6 2 .4 3.5 1.4 4.5 3l4.3 1c2.7.8 2.9 5.7 0 6.6l-4 .8c-1.5.5-2.2 1.5-2.3 3.5z',
    '<g fill="none" stroke="black" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 7.2c0-1.1.9-1.9 2-1.5"/><circle cx="12.3" cy="10.8" r=".6"/><path d="M22 12.6h-2.3"/><path d="M19.5 15.6l-3.5-.6"/></g>');

/** Observe, appreciate, act accordingly, in that order. `about` says what it changes. */
export const LEVELS: { id: Level; name: string; about: string; icon: string }[] = [
  { id: 'eagle', name: 'Eagle', about: 'Observe: sit back and watch the story', icon: EAGLE },
  { id: 'raven', name: 'Raven', about: 'Appreciate: explore the maps as you go', icon: RAVEN },
  { id: 'bear', name: 'Bear', about: 'Act accordingly: dig into the maps and data', icon: BEAR },
];
/** The little ? by "How would you like to explore EcoScapes?" and what it opens (the
 *  browser's own popover, so no script). `id` is the box's: one a page. */
export const helpButton = (id: string) => `<button type="button" class="modes-q" popovertarget="${id}" aria-label="About the three modes">?</button>`;
export const helpBox = (id: string) => {
  const way = (level: Level, verb: string, words: string) => {
    const l = LEVELS.find((x) => x.id === level)!;
    return `<li><h4>${l.name} · ${verb}</h4><div>${l.icon}<p>${words}</p></div></li>`;
  };
  return (
    `<div class="modes-help" id="${id}" popover>` +
    `<div class="modes-head"><h3>Three ways to explore</h3><button type="button" class="modes-x" popovertarget="${id}" popovertargetaction="hide" aria-label="Close">×</button></div>` +
    '<p>Each follows a teaching: observe, appreciate, and act accordingly. Choose the one that suits what brings you here today.</p>' +
    '<ul>' +
    way('eagle', 'Observe', 'You are looking for the big picture. Sit back and listen to the story of the land.') +
    way('raven', 'Appreciate', 'You want to get to know these places and how they connect. Explore the maps as you go.') +
    way('bear', 'Act accordingly', 'You want to care for the land, or make decisions about it. Dig into the maps and data.') +
    '</ul>' +
    `<div class="modes-foot"><p>You can change this at any time.</p><button type="button" class="modes-ok" popovertarget="${id}" popovertargetaction="hide">Got it</button></div></div>`
  );
};
/** Someone who hasn't said. */
export const FIRST: Level = 'eagle';

export const READER_KEY = 'ecoscapes:who';
/** The answers there were before the modes, for a browser that kept one. */
export const WAS: Record<string, Level> = {
  resident: 'eagle', manager: 'raven', planner: 'bear', scientist: 'bear',
  beginner: 'eagle', intermediate: 'raven', advanced: 'bear',
};

/** The reader's level, or null if they haven't said. A phone is always Eagle's
 *  (what's chosen on a computer is kept for there). */
export function readLevel(): Level | null {
  if (typeof matchMedia === 'function' && matchMedia(PHONE).matches) return FIRST;
  try {
    const was = localStorage.getItem(READER_KEY) ?? '';
    return LEVELS.find((l) => l.id === (WAS[was] ?? was))?.id ?? null;
  } catch {
    return null; // private mode
  }
}

/** Eagles watch in Story view; the rest have every map tool. */
export const viewOfLevel = (level: Level) => (level === 'eagle' ? 'read' : 'explore');

/** Whether they opened or closed the Map's advanced tools themselves ('1' or
 *  '0', map/page/tools.ts); not said, it goes by their level. */
export const ADVANCED_KEY = 'ecoscapes-advanced';
/** Eagles start with the Map's basic tools; the rest with the advanced
 *  ones out too. Either can press the button for the other. */
export function advancedOut() {
  try {
    const own = localStorage.getItem(ADVANCED_KEY);
    if (own) return own === '1';
  } catch { /* private mode */ }
  return (readLevel() ?? FIRST) !== 'eagle';
}

/** Keeps the reader's level, and the view that goes with it for the next
 *  story, and tells the page (`reader:level`). */
export function setLevel(level: Level) {
  try {
    localStorage.setItem(READER_KEY, level);
    localStorage.setItem('ecoscapes:story-view', viewOfLevel(level));
    // The Map's tools go by the new level, whatever was pressed before.
    localStorage.removeItem(ADVANCED_KEY);
  } catch { /* private mode */ }
  trackOnce('mode_chosen', { to: level });
  dispatchEvent(new CustomEvent<Level>('reader:level', { detail: level }));
}

let timing = false;
/** How long each mode is on screen: counted while the page is showing, and sent
 *  as the reader leaves (or changes mode), ten seconds of it at least. */
export function timeModes() {
  if (timing) return;
  timing = true;
  let mode = readLevel() ?? FIRST, since = document.hidden ? 0 : Date.now();
  const kept: Partial<Record<Level, number>> = {};
  const bank = () => {
    if (since) kept[mode] = (kept[mode] ?? 0) + Date.now() - since;
    since = document.hidden ? 0 : Date.now();
  };
  const send = () => {
    bank();
    for (const [m, ms] of Object.entries(kept) as [Level, number][]) {
      if (ms < 10_000) continue;
      track('mode_time', { mode: m, seconds: Math.round(ms / 1000) });
      delete kept[m];
    }
  };
  addEventListener('reader:level', (e) => (send(), (mode = (e as CustomEvent<Level>).detail)));
  document.addEventListener('visibilitychange', bank);
  atLeave(send);
}
