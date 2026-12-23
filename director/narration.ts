// In short: A card's narration recording in the Story Director: play it, and
// say when the card's narration words have changed since it was made. One is
// made here, in the browser (./voice), with the pronunciation list; or made
// elsewhere and put beside the story (mp3 and vtt), and never made over.
import * as B from './lib/build';
import { createLegendTimes, type Drive, type Entry, type Heard, type Line } from './legend-times';
import { esc } from './state';
import { createVoice, VOICES } from './voice';

export type ClipStatus = {
  /** The card's heading line, from 0, and its title. */
  line: number;
  title: string;
  clip: string;
  state: 'none' | 'missing' | 'ok' | 'changed' | 'recording' | 'own' | 'elsewhere';
  /** A recording's captions file, and its words. */
  off?: boolean;
  captions?: string;
  said?: string;
  cues?: number[];
};
/** Where the story's file and its clips are. */
export type Where = { path: string; media: string };

type Ctx = {
  /** Under npm run dev only. */
  url?: string;
  text(): string;
  where(): Where;
  note(html: string): void;
  /** For timing the key's highlights (./legend-times). */
  entries(c: B.Card): Entry[];
  years(c: B.Card): number[];
  write(c: B.Card, key: Line | 'hold' | 'view-at' | 'flyover', value: string | null): void;
  now(c: B.Card): B.Card | null;
  settle(): void;
  /** Which story is open: it changes when another takes its place. */
  story(): number;
  /** The layers of the card's map, for the same. */
  layers(c: B.Card): { id: string; name: string }[];
  /** The preview's player, for the legend's timeline. */
  sound(act: Drive, t?: number): void;
  /** The statuses changed: the cards' marks and the clip's place drawn again. */
  drawn(): void;
  /** The portal's pronunciation list. */
  words: string;
  /** A clip made or added for the card: its lines written (narration: only
   *  from a recording's .vtt). False if the card has gone. */
  made(c: B.Card, audio: string, cues: string | null, narration?: string): boolean;
};

/** Which cards a run over the story records: every one, those whose words have
 *  changed since their clip (new), or those with no clip (missing). */
export type Which = 'all' | 'new' | 'missing';
const spoken = (c: B.Card) => c.kind !== 'pinned' && !/#END\b/.test(c.num);
export const stale = (s?: ClipStatus) => s?.state === 'changed' || s?.state === 'missing' || !!s?.off;
const words = (t: string) => t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
/** The name a card's recording goes by (shared/tools/narrate.py's). */
const fileFor = (c: B.Card) => `narration-${`${c.name} ${c.num}`.toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'card'}.mp3`;

/** Ask the dev server how the story's clips stand. */
export async function askNarration(url: string, path: string, story: string) {
  const form = new FormData();
  form.set('path', path);
  form.set('story', story);
  const r = await fetch(url, { method: 'POST', body: form });
  const got = await r.json().catch(() => ({ error: `The dev server answered ${r.status}.` }));
  if (!r.ok || got.error) throw new Error(got.error ?? `The dev server answered ${r.status}.`);
  return got;
}

/** One clip at a time, played or stopped by the same button. */
const sound = typeof Audio === 'undefined' ? null : new Audio();
let playing = '';
export function playClip(src: string, b: HTMLElement, note: (h: string) => void) {
  if (!sound) return;
  if (playing === src && !sound.paused) return void sound.pause();
  playing = src;
  sound.onplay = () => (b.textContent = 'Stop');
  sound.onpause = sound.onended = () => (b.textContent = 'Play the clip');
  sound.src = src.startsWith('blob:') ? src : `${src}?t=${Date.now()}`;
  void sound.play().catch(() => note('That clip couldn’t be played. Is its file in the story’s folder?'));
}

export function createNarration(o: Ctx) {
  const times = createLegendTimes(o);
  let list: ClipStatus[] = [];
  /** The story and place the list was read from. */
  let read = '';
  let soon = 0;
  /** Why the last check didn't work, if it didn't. */
  let failed = '';

  function refresh(wait = 700) {
    if (!o.url) return;
    clearTimeout(soon);
    soon = window.setTimeout(async () => {
      const text = o.text(), path = o.where().path;
      if (read === `${path}\n${text}`) return;
      try {
        const got = await askNarration(o.url!, path, text);
        if (text !== o.text()) return void refresh();
        list = got.cards;
        failed = '';
        read = `${path}\n${text}`;
        o.drawn();
      } catch (e) {
        // No server, or the tool stopped: no marks, rather than wrong ones.
        list = [];
        read = '';
        failed = (e as Error).message;
        o.drawn();
      }
    }, wait);
  }

  const voice = createVoice(o.words, o.drawn);
  /** The clip being made, and what to say of it. */
  let making: { card: string; say: string } | null = null;
  let wordsOpen = false;
  const keyOf = (c: B.Card) => `${c.name}|${c.num}`;
  const said = (t: string) => {
    const at = document.querySelector('.nar-say');
    if (at) at.textContent = t;
  };

  /** The card's status: by its line, else (mid-edit) by its title. */
  function status(c: B.Card): ClipStatus | undefined {
    if (!spoken(c)) return undefined;
    const here = voice.clip(c);
    if (here) return { line: c.head, title: c.name, clip: here.name, state: here.changed ? 'changed' : 'ok' };
    // The tool leaves a dotted number ({#1.1}) on the title.
    const named = (s: ClipStatus) => s.title.replace(/\s*\{#[^}]*\}$/, '') === c.name;
    const s = list.find((s) => s.line === c.head && named(s)) ?? list.find(named);
    return s && s.state === 'recording' && c.set.narration && words(c.set.narration) !== words(s.said ?? '') ? { ...s, off: true } : s;
  }

  const say = (s: ClipStatus, c: B.Card) =>
    s.off
      ? `<b>Out of date.</b> These words have changed since <code>${esc(s.clip)}</code> was recorded. Record it again.`
      : {
          none: `No recording yet. Put <code>${esc(fileFor(c))}</code> and its <code>.vtt</code> in the story’s folder.`,
          missing: `Its clip, <code>${esc(s.clip)}</code>, isn’t in the story’s folder.`,
          ok: 'Its clip is up to date.',
          changed: '<b>Out of date.</b> The words have changed since the clip was made.',
          recording: `Your recording, <code>${esc(s.clip)}</code>, with its captions from <code>${esc(s.captions ?? '')}</code>.`,
          own: `Your own clip, <code>${esc(s.clip)}</code>.`,
          elsewhere: 'Its clip is on another site.',
        }[s.state];

  /** For a card with no recording: how long it stays up, and the timeline as long. */
  function held(c: B.Card) {
    const n = Number(c.set.hold) || 0;
    const tip = n ? 'With no recording, it moves on by itself after this, as it does when a recording ends.' : 'With no recording, the story stays on this card until the reader moves on. Give it a time and it moves on by itself, and things can be timed to it.';
    return `<div class="hold" title="${tip}"><label>No recording. Show this card for ` +
      `<input type="number" min="1" max="600" step="1" data-lt="hold" value="${n || ''}" placeholder="–" aria-label="Seconds this card is shown for" /> seconds</label></div>` +
      times.html(c, '', n);
  }

  /** Making a clip here: the voice, the button, and how words are said. */
  function maker(c: B.Card, again: boolean, recorded = false) {
    const busy = making?.card === keyOf(c);
    return '<div class="make"><div class="btns">' +
      `<button type="button" class="pill sm${again ? '' : ' gold'}" data-nar="make"${recorded ? ' data-recorded' : ''}${making ? ' disabled' : ''}>${recorded ? 'Record again' : again ? 'Make it again' : 'Make narration'}</button>` +
      `<button type="button" class="pill sm" data-nar="upload"${making ? ' disabled' : ''}>Upload a recording</button>` +
      `<select data-voice aria-label="Voice">${VOICES.map((v) => `<option value="${v}"${v === voice.voice() ? ' selected' : ''}>${v.slice(3)[0].toUpperCase() + v.slice(4)} (${v[0] === 'a' ? 'US' : 'UK'})</option>`).join('')}</select></div>` +
      '<p>Recorded it yourself? Pick the audio file and its <code>.vtt</code> captions together.</p>' +
      `<p class="nar-say" role="status">${busy ? esc(making!.say) : ''}</p>` +
      `<details class="more-help" data-words${wordsOpen ? ' open' : ''}><summary>Pronunciation</summary>` +
      '<div class="say-add"><input type="text" data-say="word" placeholder="Word" aria-label="Word" /><input type="text" data-say="how" placeholder="Sounds like" aria-label="How it sounds" />' +
      '<button type="button" class="pill sm" data-nar="hear">Hear</button><button type="button" class="pill sm" data-nar="add">Add</button></div>' +
      '<p>Type how it sounds in ordinary letters, or as sounds between slashes: <code>/skwˈɔmɪʃ/</code>.</p>' +
      `<textarea data-say="list" rows="8" spellcheck="false" aria-label="The pronunciation list">${esc(voice.words())}</textarea></details></div>`;
  }

  /** A word's line for the list: sounds between slashes as they are, else a respelling. */
  const lineFor = (word: string, how: string) => `${word} = ${/^\/.*\/$/.test(how) ? how.slice(1, -1) : `~${how}`}`;
  const fail = (e: unknown) => o.note(`The voice didn’t work: ${esc((e as Error).message)}. Please check your connection, then try again.`);
  const warn = (lost: string[]) => lost.length && o.note(`The voice can’t say ${esc(lost.join(' '))} in your pronunciation list, so those are left silent.`);

  /** Said when a clip is ready for a story no longer open. */
  const moved = (c: B.Card) => o.note(`You opened another story, so the clip for “${esc(c.name)}” wasn’t added.`);
  async function makeClip(c: B.Card) {
    const story = o.story();
    making = { card: keyOf(c), say: 'Starting…' };
    o.drawn();
    try {
      const got = await voice.make(c, (t) => (making && (making.say = t), said(t)));
      making = null;
      if (o.story() !== story) moved(c);
      else if (!o.made(c, got.audio, got.cues)) o.note(`“${esc(c.name)}” has changed its name or gone, so its clip wasn’t added.`);
      warn(got.lost);
    } catch (e) {
      making = null;
      fail(e);
    }
    o.drawn();
  }

  /** A recording and its captions picked together, put on the card. */
  function upload(c: B.Card) {
    const story = o.story();
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'audio/*,.mp3,.m4a,.ogg,.opus,.wav,.vtt';
    input.addEventListener('change', async () => {
      const files = [...(input.files ?? [])];
      const vtt = files.find((f) => /\.vtt$/i.test(f.name)) ?? null;
      const clip = files.find((f) => /\.(mp3|m4a|ogg|opus|wav)$/i.test(f.name));
      if (!clip) return o.note('Pick a recording (mp3, m4a, ogg, opus or wav), with its .vtt at the same time.');
      try {
        const got = await voice.add(c, clip, vtt);
        if (o.story() !== story) moved(c);
        else if (!o.made(c, got.audio, got.cues, got.narration)) o.note(`“${esc(c.name)}” has changed its name or gone, so the recording wasn’t added.`);
        else if (!vtt) o.note('Added without captions. Upload again with its .vtt to have them.');
      } catch (e) {
        o.note(`That recording couldn’t be added: ${esc((e as Error).message.replace(/\.$/, ''))}.`);
      }
      o.drawn();
    });
    input.click();
  }

  /** The cards a run would record. */
  function toRecord(cards: B.Card[], which: Which) {
    return cards.filter((c) => {
      if (!spoken(c)) return false;
      if (which === 'all') return true;
      const s = status(c);
      if (which === 'new') return s?.state === 'changed' || !!s?.off;
      // No status (the built site, or not checked yet): by the card's own line.
      return s ? s.state === 'none' || s.state === 'missing' : !c.set.audio;
    });
  }

  /** Whether the card's clip is one someone added, not one made here. */
  const own = (c: B.Card) => voice.clip(c)?.own ?? ['recording', 'own'].includes(status(c)?.state ?? '');

  /** Those cards read, one after another; `say` is told where it has got to,
   *  and `stopped` asked before each. A card that fails ends it. */
  async function record(which: Which, cards: () => B.Card[], say: (t: string) => void, stopped: () => boolean) {
    // Found again by name each time: the lines move as each card's are written.
    const all = toRecord(cards(), which).map((c) => ({ name: c.name, num: c.num }));
    const lost = new Set<string>(), story = o.story();
    let done = 0;
    /** Another story opened: the run ends, the clip in hand dropped. */
    const left = () => {
      o.note(`You opened another story, so narration stopped. ${done} of ${all.length} cards were recorded in the one before.`);
      o.drawn();
      return { done, of: all.length, failed: true };
    };
    for (const [n, was] of all.entries()) {
      if (o.story() !== story) return left();
      if (stopped()) break;
      const c = cards().find((k) => k.name === was.name && k.num === was.num);
      if (!c) continue;
      const head = `Recording ${n + 1} of ${all.length}: “${c.name}”`;
      making = { card: keyOf(c), say: 'Starting…' };
      o.drawn();
      say(head);
      try {
        const got = await voice.make(c, (t) => (making && (making.say = t), said(t), say(`${head} · ${t}`)));
        making = null;
        if (o.story() !== story) return left();
        if (o.made(c, got.audio, got.cues)) done++;
        got.lost.forEach((x) => lost.add(x));
      } catch (e) {
        making = null;
        o.drawn();
        fail(e);
        return { done, of: all.length, failed: true };
      }
      o.drawn();
    }
    warn([...lost]);
    return { done, of: all.length, failed: false };
  }

  /** The clip's line and buttons, on the Sound tab. */
  function html(c: B.Card) {
    if (!spoken(c)) return '';
    const play = (f: string) => `<div class="btns"><button type="button" class="pill sm" data-nar="play" data-clip="${esc(f)}">Play the clip</button></div>`;
    const here = voice.clip(c);
    if (here) {
      return `<div class="nar${here.changed ? ' stale' : ''}"><p>${here.changed ? `<b>Out of date.</b> The words have changed since the ${here.own ? 'recording was added' : 'clip was made'}.` : `${here.own ? 'Your recording, kept' : 'Made here,'} in this browser. It goes in your download.`}</p>` +
        play(here.url) + maker(c, !here.changed) + '</div>';
    }
    const s = status(c), clip = s?.clip || c.set.audio;
    if (!o.url) return `<div class="nar"><p>${clip ? `Clip: <code>${esc(clip)}</code>` : 'No recording yet.'}</p>${clip ? play(clip) : maker(c, false)}</div>`;
    if (!s) return `<div class="nar"><p>${failed ? `Couldn’t check its clip. If you’ve just updated, restart <code>npm run dev</code>. (${esc(failed)})` : 'Checking its clip…'}</p></div>`;
    const there = !!s.clip && s.state !== 'missing' && s.state !== 'elsewhere';
    return `<div class="nar${stale(s) ? ' stale' : ''}"><p>${say(s, c)}</p>${there ? play(s.clip) : ''}${s.state === 'none' ? maker(c, false) : maker(c, !stale(s), there)}</div>`;
  }

  /** Under the preview: the timeline of the card's recording, or, with none,
   *  how long the card shows and its timeline. '' where there's nothing to set. */
  function timing(c: B.Card) {
    if (!spoken(c)) return '';
    const here = voice.clip(c), s = here ? undefined : status(c);
    let body = '';
    if (here) body = times.html(c, here.url);
    else if (!o.url) body = c.set.audio ? '' : held(c);
    // Its clip still being checked: the place kept, for drawn() to fill.
    else if (!s) return '<div class="nar timing"></div>';
    else if (s.state === 'none') body = held(c);
    else if (s.clip && s.state !== 'missing' && s.state !== 'elsewhere') body = times.html(c, `${o.where().media}${s.clip}`);
    return body && `<div class="nar timing">${body}</div>`;
  }

  function click(e: Event, c: B.Card | null) {
    const b = (e.target as Element).closest<HTMLElement>('[data-nar]');
    if (!b || !c) return;
    if (times.click(b)) return;
    const act = b.dataset.nar;
    if (act === 'upload') return upload(c);
    if (act === 'make') {
      if (b.hasAttribute('data-recorded') && !confirm('This card will use a new clip made here in place of its recording. The recording’s file is left as it is. Make it?')) return;
      return void makeClip(c);
    }
    if (act === 'hear' || act === 'add') {
      const field = (n: string) => b.closest('.make')!.querySelector<HTMLInputElement>(`[data-say="${n}"]`)!.value.trim();
      const word = field('word'), how = field('how');
      if (!word) return;
      if (act === 'hear') {
        const line = how ? (/^\/.*\/$/.test(how) ? `[${word}](${how})` : `[${word}](~${how})`) : word;
        return void voice.hear(line, said).then((lost) => (said(''), warn(lost)), fail);
      }
      if (!how) return;
      // The word's old line out, the new one in.
      const rest = voice.words().split('\n').filter((l) => l.split('=')[0].trim().toLowerCase() !== word.toLowerCase());
      voice.setWords(`${rest.join('\n').trimEnd()}\n${lineFor(word, how)}\n`);
      wordsOpen = true;
      return o.drawn();
    }
    const clip = b.dataset.clip!;
    playClip(clip.startsWith('blob:') ? clip : `${o.where().media}${clip}`, b, o.note);
  }

  /** A time typed, or the recording dragged along; `c` is the card showing. */
  function input(t: HTMLInputElement, done: boolean, c: B.Card | null) {
    if (t.matches('[data-voice]')) return voice.setVoice(t.value);
    if (t.dataset.say === 'list') return voice.setWords(t.value);
    if (t.dataset.say) return;
    if (t.dataset.lt !== 'hold') return times.input(t);
    if (!done || !c) return;
    const n = Math.round(Number(t.value));
    o.write(c, 'hold', !t.value.trim() ? null : String(Number.isFinite(n) ? Math.max(1, Math.min(600, n)) : 1));
  }

  if (typeof document !== 'undefined') document.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement;
    if (d.matches?.('[data-words]')) wordsOpen = d.open;
  }, true);

  return { record, toRecord, own, busy: () => !!making, dragging: times.dragging, shows: times.shows, heard: (m: Heard) => times.heard(m), refresh, status, html, timing, click, input, stop: times.stop };
}
export type Narration = ReturnType<typeof createNarration>;
