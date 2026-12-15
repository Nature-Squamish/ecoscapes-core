// In short: A card's narration recording in the Story Director: play it, and
// say when the card's narration words have changed since it was made. The
// recordings are made elsewhere and put beside the story (mp3 and vtt).
import * as B from './lib/build';
import { createLegendTimes, type Entry, type Line } from './legend-times';
import { esc } from './state';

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
  write(c: B.Card, key: Line, value: string | null): void;
  /** The statuses changed: the cards' marks and the clip's place drawn again. */
  drawn(): void;
};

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
  sound.src = `${src}?t=${Date.now()}`;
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

  /** The card's status: by its line, else (mid-edit) by its title. */
  function status(c: B.Card) {
    if (!spoken(c)) return undefined;
    const s = list.find((s) => s.line === c.head && s.title === c.name) ?? list.find((s) => s.title === c.name);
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

  /** The clip's line and button, under the Narration box. */
  function html(c: B.Card) {
    if (!spoken(c)) return '';
    const s = status(c), clip = s?.clip || c.set.audio;
    const play = (f: string) => `<div class="btns"><button type="button" class="pill sm" data-nar="play" data-clip="${esc(f)}">Play the clip</button></div>`;
    if (!o.url) return `<div class="nar"><p>${clip ? `Clip: <code>${esc(clip)}</code>` : 'No recording yet.'}</p>${clip ? play(clip) : ''}</div>`;
    if (!s) return `<div class="nar"><p>${failed ? `Couldn’t check its clip. If you’ve just updated, restart <code>npm run dev</code>. (${esc(failed)})` : 'Checking its clip…'}</p></div>`;
    const there = !!s.clip && s.state !== 'missing' && s.state !== 'elsewhere';
    // With a key on its map, the timing panel plays the recording itself.
    const timing = there ? times.html(c, `${o.where().media}${s.clip}`) : '';
    return `<div class="nar${stale(s) ? ' stale' : ''}"><p>${say(s, c)}</p>${there && !timing ? play(s.clip) : ''}${timing}</div>`;
  }

  function click(e: Event, c: B.Card | null) {
    const b = (e.target as Element).closest<HTMLElement>('[data-nar]');
    if (!b || !c) return;
    if (times.click(b)) return;
    playClip(`${o.where().media}${b.dataset.clip}`, b, o.note);
  }

  return { refresh, status, html, click, input: times.input, stop: times.stop };
}
export type Narration = ReturnType<typeof createNarration>;
