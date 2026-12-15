// In short: Keeps the screen from sleeping while a narration is playing.
/** A phone left to play a story is not being touched, so it would dim and lock
 *  partway through. While any sound given here plays, the screen is held awake
 *  (the Screen Wake Lock API: where a browser hasn't it, or says no, as some do
 *  on low battery, nothing happens). */
const playing = new Set<HTMLMediaElement>();
let lock: WakeLockSentinel | null = null, asking = false, letGo = 0;

async function hold() {
  clearTimeout(letGo);
  if (lock || asking || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
  asking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
    // The browser takes it back when the page is put away.
    lock.addEventListener('release', () => (lock = null));
    if (!playing.size) release();
  } catch { /* refused */ }
  asking = false;
}

/** Not at once: the next card's narration follows after a short breath. */
function release() {
  clearTimeout(letGo);
  letGo = window.setTimeout(() => void lock?.release().catch(() => {}), 6000);
}

export function keepAwake(sound: HTMLMediaElement) {
  sound.addEventListener('playing', () => (playing.add(sound), void hold()));
  for (const e of ['pause', 'ended', 'emptied']) {
    sound.addEventListener(e, () => {
      playing.delete(sound);
      if (!playing.size) release();
    });
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && playing.size) void hold();
});
