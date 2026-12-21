// In short: The Director's narration voice, in a worker so the page stays
// usable: Kokoro (kokoro-js, the model kept by the browser once fetched) reads
// a card a sentence at a time, saying the words in the pronunciation list as
// written there, and hands back the sound and when each sentence starts.

const LIBRARY = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm';
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const RATE = 24000;
/** How fast it reads: a little under Kokoro's own pace, which is brisk. */
const SPEED = 0.9;

export type Ask = { id: number; lead: string; said: string[]; list: string; voice: string };
export type Answer =
  | { id: number; say: string }
  | { id: number; audio: Float32Array; cues: number[]; lost: string[] }
  | { id: number; error: string };

let tts: any = null;
/** Whether the library has already saved the voice's model in this browser. */
async function saved() {
  try {
    const kept = await (await caches.open('transformers-cache')).keys();
    return kept.some((r) => r.url.includes(MODEL) && r.url.endsWith('.onnx'));
  } catch {
    return false; // No cache to look in (some private windows).
  }
}
async function load(say: (t: string) => void) {
  if (tts) return;
  const here = await saved();
  const doing = here ? 'Loading the saved voice' : 'Downloading the voice (about 330 MB)';
  say(`${doing}…`);
  const { KokoroTTS } = await import(/* @vite-ignore */ LIBRARY);
  tts = await KokoroTTS.from_pretrained(MODEL, {
    // The full model, on the processor (the graphics chip proved slower).
    dtype: 'fp32', device: 'wasm',
    progress_callback: (p: any) => p.status === 'progress' && p.file.endsWith('.onnx') && say(`${doing}… ${Math.round(p.progress)}%`),
  });
}

/** The sounds Kokoro itself would make of `text`: its own generate(), stopped before the voice. */
async function ownSounds(text: string, voice: string): Promise<string> {
  const { tokenizer, generate_from_ids } = tts;
  let got = '';
  tts.tokenizer = (p: string) => ((got = p), { input_ids: null });
  tts.generate_from_ids = async () => null;
  try {
    await tts.generate(text, { voice });
  } finally {
    tts.tokenizer = tokenizer;
    tts.generate_from_ids = generate_from_ids;
  }
  return got;
}

/** The list's lines (word = sounds, or ~respelling), longest first, so a phrase is taken before a word in it. */
const wordsOf = (list: string) =>
  list.split('\n').map((l) => l.split('#')[0]).filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim().normalize(), l.slice(l.indexOf('=') + 1).trim()] as const)
    .filter(([w, s]) => w && s).sort((a, b) => b[0].length - a[0].length);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A word as looked up: any capitals, and either apostrophe. */
const keyOf = (w: string) => w.toLowerCase().replace(/’/g, "'");

/** A sentence as sounds: listed words and [word](/sounds/) as written, the rest Kokoro's own. */
async function sounds(sentence: string, list: ReturnType<typeof wordsOf>, voice: string) {
  const found = list.map(([w]) => escape(w).replace(/['’]/g, "['’]"));
  const each = new RegExp(`\\[([^\\]\\n]+)\\]\\(([/~][^)\\n]*)\\)${found.length ? `|(?<![\\p{L}\\p{N}_])(?:${found.join('|')})(?![\\p{L}\\p{N}_])` : ''}`, 'giu');
  const listed = new Map(list.map(([w, s]) => [keyOf(w), s]));
  let out = '', from = 0;
  const plain = async (t: string) => {
    if (!t.trim()) return void (out += t ? ' ' : '');
    out += (/^\s/.test(t) ? ' ' : '') + (await ownSounds(t.trim(), voice)) + (/\s$/.test(t) ? ' ' : '');
  };
  for (const m of sentence.matchAll(each)) {
    await plain(sentence.slice(from, m.index));
    const how: string = m[2] ?? listed.get(keyOf(m[0]))!;
    out += how.startsWith('~') ? await ownSounds(how.slice(1), voice) : how.replace(/^\/|\/$/g, '');
    from = m.index + m[0].length;
  }
  await plain(sentence.slice(from));
  return out.replace(/\s+/g, ' ').trim();
}

/** The silence Kokoro leaves at both ends trimmed off, so captions are exact. */
function trimmed(a: Float32Array) {
  let i = 0, j = a.length - 1;
  while (i < j && Math.abs(a[i]) < 0.01) i++;
  while (j > i && Math.abs(a[j]) < 0.01) j--;
  const edge = 0.03 * RATE;
  return a.slice(Math.max(0, i - edge), Math.min(a.length, j + edge));
}

async function read({ id, lead, said, list, voice }: Ask) {
  const say = (t: string) => postMessage({ id, say: t } satisfies Answer);
  await load(say);
  const words = wordsOf(list);
  // Symbols in the list's sounds the model has no place for: silent, so said.
  const used = new Set(words.filter(([, s]) => !s.startsWith('~')).flatMap(([, s]) => [...s.replace(/\//g, '')]));
  const lost = [...used].filter((c) => c.trim() && tts.tokenizer(c).input_ids.dims.at(-1) <= 2);
  const all = [...(lead ? [{ text: lead, cue: false }] : []), ...said.map((text) => ({ text, cue: true }))];
  const clips: Float32Array[] = [new Float32Array(0.25 * RATE)], cues: number[] = [];
  let samples = clips[0].length, before = '';
  const add = (c: Float32Array) => (clips.push(c), (samples += c.length));
  for (const [n, s] of all.entries()) {
    say(`Reading ${n + 1} of ${all.length}…`);
    const { input_ids } = tts.tokenizer(await sounds(s.text, words, voice), { truncation: true });
    const clip = await tts.generate_from_ids(input_ids, { voice, speed: SPEED });
    if (n) add(new Float32Array(Math.round((/(…|\.\.)\s*$/.test(before) ? 0.94 : 0.64) * RATE)));
    if (s.cue) cues.push(Math.round((samples / RATE) * 100) / 100);
    add(trimmed(clip.audio));
    before = s.text;
  }
  add(new Float32Array(0.3 * RATE));
  const audio = new Float32Array(samples);
  clips.reduce((at, c) => (audio.set(c, at), at + c.length), 0);
  postMessage({ id, audio, cues, lost } satisfies Answer, { transfer: [audio.buffer] });
}

// One at a time: ownSounds() borrows the voice's own steps while it works.
let queue = Promise.resolve();
addEventListener('message', (e: MessageEvent<Ask>) => {
  queue = queue.then(() => read(e.data)).catch((x) => void postMessage({ id: e.data.id, error: String(x?.message ?? x) } satisfies Answer));
});
