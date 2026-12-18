// In short: Keeping the map on where you are as you move.
/** The Map's page, part 9 of 19: following you.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { closeSheet, sheet } from './legend';
import { el } from './setup';
import { map } from './address';
import { here, locateBtn } from './here';
import { startCompass, stopCompass } from './under-you';

// ---- Following you -------------------------------------------------------
// Plain version: Once the map knows where you are, it keeps you in view as you
// walk. Dragging the map lets go.
// It is a map for walking with: once it knows where you are it keeps you in
// view as you go -- in the middle of the screen, or of the map a sheet
// leaves showing. Dragging the map lets go, to look about; the locate button
// takes hold again (it shows lit while following). Tapping a story or a post
// lets go too, so the map is not pulled out from under what you are reading.
export let following = false;
export type Mode = 'off' | 'track' | 'compass';
export let mode: Mode = 'off';
const LABELS: Record<Mode, string> = {
  off: 'Follow me',
  track: 'Following you. Tap to show which way you face',
  compass: 'Following you with the compass. Tap to stop',
};
// The name that slides out beside the button says what a press does next.
const NAMES: Record<Mode, string> = { off: 'Locate', track: 'Following you', compass: 'Following with compass' };
const showMode = () => {
  const name = locateBtn.querySelector('.way-label');
  if (name) name.textContent = following || mode === 'off' ? NAMES[mode] : 'Follow you again';
  locateBtn.dataset.mode = mode;
  locateBtn.toggleAttribute('data-following', following);
  locateBtn.setAttribute('aria-label', following || mode === 'off' ? LABELS[mode] : 'Paused. Tap to follow you again');
};
/** Following on or off, keeping the mode: a drag or a story pauses it. On
 *  from off means tracking. */
export const setFollowing = (on: boolean) => {
  following = on;
  if (on && mode === 'off') mode = 'track';
  showMode();
};
export const setMode = (m: Mode) => {
  mode = m;
  following = m !== 'off';
  if (m === 'compass') startCompass();
  else stopCompass();
  showMode();
};
// While flying in on the first fix, fixes that land mid-flight must not
// re-aim the map at the zoom it is passing through -- on an iPhone they
// come every second, and each one stopped the flight short.
export let arriving = false;
/** Where the middle of the visible map is, as an offset from the middle of
 *  the screen: above the sheet on a phone, right of the panel on a wide one. */
const sheetOffset = (): [number, number] => {
  if (sheet.hidden) return [0, 0];
  if (!matchMedia('(min-width: 56.25rem) and (min-height: 30.01rem)').matches) return [0, -(el.clientHeight - sheet.offsetTop) / 2];
  return [(sheet.offsetLeft + sheet.offsetWidth + 16) / 2, 0];
};
export const recentre = (zoom?: number) => {
  if (here) map.easeTo({ center: here, zoom: zoom ?? map.getZoom(), offset: sheetOffset(), duration: 450 });
};
// Only a hand on the map: easeTo and flyTo do not start a drag.
map.on('dragstart', () => setFollowing(false));
document.getElementById('sheet-close')!.addEventListener('click', closeSheet);
addEventListener('keydown', (e) => {
  // The Bear's page closes itself first, on the capture phase.
  if (e.key === 'Escape' && !sheet.hidden) closeSheet();
});
// A tap on the map itself, not on a pin, puts the sheet away.
map.on('click', closeSheet);

// Set from other modules (an import can be read, not written to).
export const setArriving = (v: typeof arriving) => (arriving = v);
