// In short: The reader's choice of how fast narration is read.
/** One recording at any of these: the browser keeps the voice at its own pitch.
 *  The choice is remembered, and told to whatever is playing (story:speed). */
const STORE = 'ecoscapes:speed';
const SPEEDS = [1, 1.25, 1.5, 0.8];
let chosen = 1;
try { const kept = Number(localStorage.getItem(STORE)); if (SPEEDS.includes(kept)) chosen = kept; } catch { /* private mode */ }

export const speedChosen = () => chosen;
export const speedLabel = () => `${chosen}\u00d7`;
/** On to the next speed, round to the first again. */
export function nextSpeed() {
  chosen = SPEEDS[(SPEEDS.indexOf(chosen) + 1) % SPEEDS.length];
  try { localStorage.setItem(STORE, String(chosen)); } catch { /* private mode */ }
  dispatchEvent(new Event('story:speed'));
}
/** Set a player's speed, and keep it through the next clip it's given. */
export const setSpeed = (audio: HTMLAudioElement, rate = chosen) => (audio.defaultPlaybackRate = audio.playbackRate = rate);
