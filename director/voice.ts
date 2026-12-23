// In short: Narration made in the Story Director: a card's words as they're to
// be read, sent to the voice (./voice-worker), and what comes back made into a
// clip kept with the story's photos, for its preview and download. Also the
// pronunciation list: the portal's (pronunciations.txt), as changed here.
import { allFiles, cleanName, putFile } from '../shared/story/local-media';
import { readVtt } from '../shared/story/vtt';
import type * as B from './lib/build';
import { store } from './state';
import type { Answer, Ask } from './voice-worker';

export const VOICES = ['af_heart', 'af_bella', 'af_nicole', 'af_sarah', 'am_michael', 'am_fenrir', 'am_puck', 'bf_emma', 'bm_george', 'bm_fable'];
const RATE = 24000;
const VOICE = 'ecoscapes-director-voice', WORDS = 'ecoscapes-director-pronunciations', MADE = 'ecoscapes-director-made';

/** How a word sounds, written in the text: [word](/sounds/) or [word](~respelling). */
const SOUND = /\[[^\]\n]+\]\((?:\/(?=[^)\n]*[ˈˌːɐ-ʯ])[^)\n]*\/|~[^)\n]+)\)/g;
/** Markdown into the words to read, the sound tags left in. */
function spoken(text: string) {
  const tags: string[] = [];
  return text.replace(SOUND, (t) => `\0${tags.push(t) - 1}\0`)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<([^<>]+)>/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim()
    .replace(/\0(\d+)\0/g, (_, n) => tags[Number(n)]);
}
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean);
/** What's said first without a caption (the title), and the caption sentences,
 *  as shared/tools/narrate.py's parts() and the page split them. */
function parts(c: B.Card) {
  if (c.set.narration) return { lead: '', said: sentences(spoken(c.set.narration)) };
  const paras = c.words.replace(/<!--[\s\S]*?-->/g, '').split(/\n\s*\n/).map((p) => p.split('\n').filter((l) => !/^\s*(!\[|\(\()/.test(l)).join(' '));
  return { lead: `${spoken(c.name).replace(/[.!?…]$/, '')}.`, said: paras.flatMap((p) => sentences(spoken(p))) };
}
const hash = (t: string) => [...t].reduce((h, ch) => (Math.imul(h, 31) + ch.codePointAt(0)!) | 0, 0).toString(36);
const wordsHash = (c: B.Card) => hash(JSON.stringify(parts(c)));

const loud = (samples: Float32Array) => samples.some((v) => Math.abs(v) > 0.01);
/** A clip read back as it will be heard; null if it can't be, or is silent. */
async function heard(data: ArrayBuffer) {
  try {
    const got = (await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data.slice(0))).getChannelData(0);
    return loud(got) ? got : null;
  } catch {
    return null;
  }
}
/** The rate AAC is made at: browsers' encoders don't take the voice's 24 kHz. */
const AAC_RATE = 48000, AAC = { numberOfChannels: 1, sampleRate: AAC_RATE, bitrate: 96_000 };
async function resampled(audio: Float32Array) {
  const ctx = new OfflineAudioContext(1, audio.length * (AAC_RATE / RATE), AAC_RATE), from = ctx.createBufferSource();
  from.buffer = new AudioBuffer({ numberOfChannels: 1, length: audio.length, sampleRate: RATE });
  from.buffer.copyToChannel(audio as Float32Array<ArrayBuffer>, 0);
  from.connect(ctx.destination);
  from.start();
  return (await ctx.startRendering()).getChannelData(0);
}
async function m4a(mb: typeof import('mediabunny'), audio: Float32Array) {
  const target = new mb.BufferTarget();
  const out = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new mb.AudioBufferSource({ codec: 'aac', bitrate: AAC.bitrate });
  out.addAudioTrack(source);
  await out.start();
  const buffer = new AudioBuffer({ numberOfChannels: 1, length: audio.length, sampleRate: AAC_RATE });
  buffer.copyToChannel(audio as Float32Array<ArrayBuffer>, 0);
  await source.add(buffer);
  await out.finalize();
  return target.buffer!;
}
/** Where the sound starts, in samples. */
const onset = (a: Float32Array) => a.findIndex((v) => Math.abs(v) > 0.01);

async function encode(audio: Float32Array): Promise<{ blob: Blob; ext: string }> {
  if (!loud(audio)) throw new Error('it came out silent');
  const mb = await import('mediabunny').catch(() => null);
  if (mb && typeof AudioEncoder !== 'undefined' && (await mb.canEncodeAudio('aac', AAC))) {
    const up = await resampled(audio);
    let data = await m4a(mb, up), back = await heard(data);
    // Some encoders put a little silence in front, which would leave the sound
    // behind its captions: that much taken off the silence the clip opens with.
    const late = back ? onset(back) - onset(audio) : 0, cut = late * (AAC_RATE / RATE);
    if (late > 0.01 * RATE && cut < onset(up)) {
      data = await m4a(mb, up.subarray(cut));
      back = await heard(data);
    }
    // Some browsers' encoders write a silent file: kept only if it's heard.
    if (back) return { blob: new Blob([data], { type: 'audio/mp4' }), ext: 'm4a' };
  }
  // No AAC encoder here (or a silent one): a plain WAV, bigger but it plays everywhere.
  const w = new DataView(new ArrayBuffer(44 + audio.length * 2)), t = (at: number, x: string) => [...x].forEach((ch, i) => w.setUint8(at + i, ch.charCodeAt(0)));
  t(0, 'RIFF'), w.setUint32(4, 36 + audio.length * 2, true), t(8, 'WAVEfmt '), w.setUint32(16, 16, true), w.setUint16(20, 1, true), w.setUint16(22, 1, true);
  w.setUint32(24, RATE, true), w.setUint32(28, RATE * 2, true), w.setUint16(32, 2, true), w.setUint16(34, 16, true), t(36, 'data'), w.setUint32(40, audio.length * 2, true);
  audio.forEach((v, i) => w.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return { blob: new Blob([w], { type: 'audio/wav' }), ext: 'wav' };
}

export function createVoice(portalWords: string, ready: () => void) {
  let worker: Worker | null = null, asked = 0, idle = 0;
  const waiting = new Map<number, (a: Answer) => void>();
  /** The clips kept in this browser, by name: an address to play each. */
  const urls = new Map<string, string>();
  const made = () => store.get<Record<string, string>>(MADE, {});
  const keep = (name: string, blob: Blob) => {
    URL.revokeObjectURL(urls.get(name) ?? '');
    urls.set(name, URL.createObjectURL(blob));
  };
  if (typeof indexedDB !== 'undefined') void allFiles('draft').then((files) => {
    for (const f of files) if (made()[f.name]) keep(f.name, f.blob);
    if (urls.size) ready();
  });

  /** The worker ended, and the voice's model with it: the next ask starts another. */
  function end() {
    clearTimeout(idle);
    worker?.terminate();
    worker = null;
  }
  function ask(a: Omit<Ask, 'id'>, say: (t: string) => void) {
    clearTimeout(idle);
    worker ??= new Worker(new URL('./voice-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Answer>) => waiting.get(e.data.id)?.(e.data);
    worker.onerror = () => {
      waiting.forEach((f, id) => f({ id, error: 'the voice stopped' }));
      end();
    };
    const id = ++asked;
    return new Promise<Extract<Answer, { audio: Float32Array }>>((ok, fail) => {
      waiting.set(id, (m) => {
        if ('say' in m) return say(m.say);
        waiting.delete(id);
        // Five minutes with nothing to read: let go.
        if (!waiting.size) idle = window.setTimeout(end, 5 * 60_000);
        'error' in m ? fail(new Error(m.error)) : ok(m);
      });
      worker!.postMessage({ id, ...a } satisfies Ask);
    });
  }
  const words = () => store.get<string | null>(WORDS, null) ?? portalWords;
  const voice = () => store.get<string>(VOICE, VOICES[0]);

  return {
    words,
    setWords: (t: string) => store.set(WORDS, t === portalWords ? null : t),
    voice,
    setVoice: (v: string) => store.set(VOICE, v),
    /** The address of a clip made here, and whether the card's words have changed since. */
    clip: (c: B.Card) => {
      const name = c.set.audio ?? '', url = urls.get(name);
      // A recording of one's own is marked 'own:' in the list.
      const was = made()[name] ?? '', own = was.startsWith('own:');
      return url ? { name, url, own, changed: was.replace('own:', '') !== wordsHash(c) } : null;
    },
    /** A word or a line tried out. */
    async hear(text: string, say: (t: string) => void) {
      const got = await ask({ lead: '', said: [text], list: words(), voice: voice() }, say);
      const url = URL.createObjectURL((await encode(got.audio)).blob);
      const a = new Audio(url);
      a.onended = () => URL.revokeObjectURL(url);
      await a.play();
      return got.lost;
    },
    /** A recording made elsewhere, kept for the card with its .vtt: its
     *  audio: line's value, and the captions' words and times where it has them. */
    async add(c: B.Card, clip: File, vtt: File | null) {
      const got = vtt ? readVtt(await vtt.text()) : null;
      if (vtt && !got) throw new Error(`“${vtt.name}” has no captions in it`);
      // Cloudflare Pages won't serve a file over 25 MiB.
      if (clip.size > 25 * 1024 * 1024) throw new Error(`“${clip.name}” is over 25 MB, more than the site can serve`);
      const ext = clip.name.split('.').pop()!.toLowerCase();
      // A name of its own each time, so it never lands on another's .vtt.
      const name = cleanName(`narration-${c.name} ${c.num.replace(/[{}#]/g, '')} ${Date.now().toString(36)}.${ext}`);
      await putFile('draft', name, clip);
      if (vtt) await putFile('draft', name.replace(/\.\w+$/, '.vtt'), vtt);
      store.set(MADE, { ...made(), [name]: `own:${wordsHash(got ? { ...c, set: { ...c.set, narration: got.narration } } : c)}` });
      keep(name, clip);
      return { audio: name, narration: got?.narration, cues: got?.cues.join(' ') ?? null };
    },
    /** The card read and its clip kept: its audio: and cues: lines' values. */
    async make(c: B.Card, say: (t: string) => void) {
      const { lead, said } = parts(c), fingerprint = wordsHash(c), list = words(), by = voice();
      const got = await ask({ lead, said, list, voice: by }, say);
      say('Saving the clip…');
      const { blob, ext } = await encode(got.audio);
      // Named for its words too: never a recording's name, whose .vtt would
      // be read as this clip's captions. And for the voice and pronunciations
      // it was read with, so one made again is a new file, not the old one's
      // address with something else at it.
      const name = cleanName(`narration-${c.name} ${c.num.replace(/[{}#]/g, '')} ${hash(`${fingerprint}|${by}|${list}`)}.${ext}`);
      await putFile('draft', name, blob);
      store.set(MADE, { ...made(), [name]: fingerprint });
      keep(name, blob);
      return { audio: name, cues: got.cues.join(' '), lost: got.lost };
    },
  };
}
