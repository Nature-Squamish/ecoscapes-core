// In short: A card's narration clip in the Story Director: play it, make it
// (the dev server runs shared/tools/narrate.py), and say when the card's words
// have changed since it was made. A recording of your own is left as it is.
// On a built site there's no server to ask, so a clip can only be played.
import * as B from './lib/build';
import type { Change } from './lib/build';
import { esc } from './state';

export type ClipStatus = {
  /** The card's heading line, from 0, and its title. */
  line: number;
  title: string;
  clip: string;
  state: 'none' | 'missing' | 'ok' | 'changed' | 'recording' | 'own' | 'elsewhere';
  /** A recording's captions file, and its words. */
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
  cards(): B.Card[];
  lines(): string[];
  make(c: Change, o?: { form?: boolean; done?: string }): void;
  note(html: string): void;
  /** The statuses changed: the cards' marks and the clip's place drawn again. */
  drawn(): void;
};

const spoken = (c: B.Card) => c.kind !== 'pinned' && !/#(ROOT|END)\b/.test(c.num);
export const stale = (s?: ClipStatus) => s?.state === 'changed' || s?.state === 'missing';

/** Ask the dev server: how the story's clips stand, or (with `line`) one made. */
export async function askNarration(url: string, path: string, story: string, line?: number) {
  const form = new FormData();
  form.set('path', path);
  form.set('story', story);
  if (line !== undefined) form.set('line', String(line));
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
  let list: ClipStatus[] = [];
  /** The story and place the list was read from. */
  let read = '';
  let soon = 0, making: B.Card | null = null;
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
    return list.find((s) => s.line === c.head && s.title === c.name) ?? list.find((s) => s.title === c.name);
  }

  const say = (s: ClipStatus) =>
    ({
      none: 'No clip yet.',
      missing: `Its clip, <code>${esc(s.clip)}</code>, isn’t in the story’s folder.`,
      ok: 'Its clip is up to date.',
      changed: '<b>Out of date.</b> The words have changed since the clip was made.',
      recording: `Your own recording, <code>${esc(s.clip)}</code>. Its captions come from <code>${esc(s.captions ?? '')}</code>, which wins over the words here.`,
      own: `Your own clip, <code>${esc(s.clip)}</code>.`,
      elsewhere: 'Its clip is on another site.',
    })[s.state];

  /** The clip's line and buttons, under the Narration box. */
  function html(c: B.Card) {
    if (!spoken(c)) return '';
    const s = status(c), clip = s?.clip || c.set.audio;
    if (!o.url)
      return `<div class="nar"><p>${clip ? `Clip: <code>${esc(clip)}</code>` : 'No clip yet.'} Clips are made in the Director on your own computer.</p>` +
        (clip ? `<div class="btns"><button type="button" class="pill sm" data-nar="play" data-clip="${esc(clip)}">Play the clip</button></div>` : '') + '</div>';
    if (!s) return `<div class="nar"><p>${failed ? `Couldn’t check its clip. If you’ve just updated, restart <code>npm run dev</code>. (${esc(failed)})` : 'Checking its clip…'}</p></div>`;
    const theirs = s.state === 'recording' || s.state === 'own';
    const busy = making?.name === c.name;
    const label = busy ? 'Making…' : theirs ? 'Use a computer voice instead' : s.state === 'none' ? 'Make the clip' : 'Make it again';
    return `<div class="nar${stale(s) ? ' stale' : ''}"><p>${say(s)}</p><div class="btns">` +
      (s.clip && s.state !== 'missing' && s.state !== 'elsewhere' ? `<button type="button" class="pill sm" data-nar="play" data-clip="${esc(s.clip)}">Play the clip</button>` : '') +
      `<button type="button" class="pill sm${s.state === 'none' || stale(s) ? ' blue' : ''}" data-nar="make"${busy ? ' disabled' : ''}>${label}</button></div></div>`;
  }

  async function make(c: B.Card) {
    if (!o.url || making) return;
    const s = status(c);
    if ((s?.state === 'recording' || s?.state === 'own') && !confirm(`Make a computer voice clip for “${c.name}”?\n\nThe card will play that instead of your recording. Your recording stays in the folder.`)) return;
    making = c;
    o.drawn();
    try {
      const got = await askNarration(o.url, o.where().path, o.text(), c.head);
      // The story may have been edited while the voice was reading.
      const now = o.cards().filter((x) => x.name === c.name && x.kind === c.kind).sort((a, b) => Math.abs(a.head - c.head) - Math.abs(b.head - c.head))[0];
      if (now) o.make(B.setSettings(o.lines(), now, { audio: got.audio, cues: got.cues || null }), { form: true, done: `Clip made for <b>${esc(c.name)}</b>.` });
    } catch (e) {
      o.note(`The clip couldn’t be made. ${esc((e as Error).message)}`);
    } finally {
      making = null;
      read = '';
      o.drawn();
      refresh(100);
    }
  }

  function click(e: Event, c: B.Card | null) {
    const b = (e.target as Element).closest<HTMLElement>('[data-nar]');
    if (!b || !c) return;
    if (b.dataset.nar === 'play') playClip(`${o.where().media}${b.dataset.clip}`, b, o.note);
    else void make(c);
  }

  return { refresh, status, html, click };
}
export type Narration = ReturnType<typeof createNarration>;
