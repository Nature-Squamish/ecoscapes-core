// In short: The reader's choice of narrating voice, where a story has two.
/** A card recorded twice has the second voice's files beside the first's:
 *  narration-title.mp3 and narration-title-voice2.mp3, each with its .vtt. The
 *  choice is remembered, and told to whatever is playing (story:voice). */
const STORE = 'ecoscapes:voice';
let chosen = 1;
try { if (localStorage.getItem(STORE) === '2') chosen = 2; } catch { /* private mode */ }

export const voiceChosen = () => chosen;
export function chooseVoice(n: number) {
  if (n === chosen) return;
  chosen = n;
  try { localStorage.setItem(STORE, String(n)); } catch { /* private mode */ }
  dispatchEvent(new Event('story:voice'));
}
/** The second voice's name for a clip. */
export const secondClip = (url: string) => url.replace(/(\.\w+)$/, '-voice2$1');
/** The clip to play: the second voice's where it's chosen and there is one,
 *  which its captions' timings (`cues2`) say there is. */
export const inVoice = (url: string | null | undefined, cues2: unknown) =>
  url && cues2 && chosen === 2 ? secondClip(url) : (url ?? null);
