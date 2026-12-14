// In short: The two views of a story on a computer. Read, the one a visitor
// lands on, keeps the map, the card, Back and Next and how far along they are.
// Explore is the whole screen: the story bar, the overview, the map's tools.
// One button swaps them, and the choice is remembered. What Read puts away is
// listed in story.css (body.reading).
//
// A card with narration (audio:) has a small player at the top of the bar,
// under the card's words: play, how far through, Auto (on to the next card
// when it ends, and its narration on), and a note that the voice is an AI's.
// Read narrates by default: each card's clip plays as it comes up, until the
// reader pauses. In Explore the player floats by the map's buttons and waits
// for a press.

import { trackOnce } from '../lib/track';

const STORE = 'ecoscapes:story-view';

/** Where the reader is: the part they're in, the card's number and how many.
 *  Null before the story starts and past its end. */
export type ReadPlace = { part: string; at: number; of: number; colour: string } | null;
type Options = {
  place: () => ReadPlace;
  step: (dir: 1 | -1) => void;
  /** Told after the view changes, so the page can tidy what Read can't show
   *  and lay itself out again. */
  changed: (reading: boolean) => void;
  /** The narration of the card showing (audio:), if it has one. */
  audio?: () => string | null;
  /** The view this story always opens in, whatever was chosen before (the
   *  home story's Read). */
  force?: 'read' | 'explore';
};

const AUTO = 'ecoscapes:narration-auto';
/** Lucide "play" and "pause" (ISC licence: README.md, Licence). */
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></svg>';
/** A moment of silence, played from the reader's press to start the story so
 *  the browser lets the narration that follows play too (Safari asks this). */
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
const time = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

export function readView({ place, step, changed, audio, force }: Options) {
  const bar = document.createElement('nav');
  bar.className = 'read-bar';
  bar.setAttribute('aria-label', 'Move through the story');
  bar.innerHTML =
    '<div class="read-audio" hidden>' +
    `<button type="button" class="ra-play" aria-label="Listen to this card">${PLAY}</button>` +
    '<div class="ra-track" role="slider" tabindex="0" aria-label="How far through" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>' +
    '<span class="ra-time">0:00</span>' +
    '<button type="button" class="ra-auto" aria-pressed="true" title="When a card\'s narration ends, go on to the next">Auto</button>' +
    '<button type="button" class="ra-ai" aria-expanded="false" aria-controls="ra-pop">AI voice</button>' +
    '<div class="ra-pop" id="ra-pop" role="note" hidden><b>About this voice</b>This narration is an AI-generated voice reading the card\'s own words. Everything it says is on the card.</div>' +
    '</div>' +
    '<button type="button" class="read-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Back</button>' +
    '<p class="read-where"><span></span><i aria-hidden="true"><b></b></i></p>' +
    '<button type="button" class="read-next">Next<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>' +
    '<div class="read-row"></div>';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'view-toggle';
  const row = bar.querySelector<HTMLElement>('.read-row')!;
  // The page's Back to welcome page, where it has one, kept with the rest in Read.
  const home = document.querySelector('.story-welcome');
  if (home) {
    const link = home.cloneNode(true) as HTMLElement;
    link.classList.remove('story-welcome', 'on-nav');
    link.classList.add('read-home');
    row.append(link);
  }
  document.body.append(bar);
  const words = bar.querySelector<HTMLElement>('.read-where span')!;
  const fill = bar.querySelector<HTMLElement>('.read-where b')!;

  // ---- Narration ---------------------------------------------------------------------
  const box = bar.querySelector<HTMLElement>('.read-audio')!;
  const play = box.querySelector<HTMLButtonElement>('.ra-play')!;
  const track = box.querySelector<HTMLElement>('.ra-track')!;
  const clock = box.querySelector<HTMLElement>('.ra-time')!;
  const autoB = box.querySelector<HTMLButtonElement>('.ra-auto')!;
  const ai = box.querySelector<HTMLButtonElement>('.ra-ai')!;
  const pop = box.querySelector<HTMLElement>('.ra-pop')!;
  // Explore's place for the player: by the map's buttons.
  const float = document.createElement('div');
  float.className = 'ra-float';
  document.body.append(float);
  const sound = new Audio();
  sound.preload = 'none';
  /** The reader chose to listen: each card's narration plays as it comes up,
   *  until they pause. */
  let listening = false, nextTimer = 0;
  /** The reader paused: Read stops narrating until they press play again. */
  let hushed = false;
  let auto = true;
  try { auto = localStorage.getItem(AUTO) !== 'off'; } catch { /* private mode */ }
  const showAuto = () => autoB.setAttribute('aria-pressed', String(auto));
  showAuto();
  const showPlay = () => {
    const on = !sound.paused;
    play.innerHTML = on ? PAUSE : PLAY;
    play.setAttribute('aria-label', on ? 'Pause' : 'Listen to this card');
  };
  const showTime = () => {
    const d = sound.duration, t = sound.currentTime, pc = d ? (t / d) * 100 : 0;
    track.querySelector('i')!.style.width = `${pc}%`;
    track.setAttribute('aria-valuenow', String(Math.round(pc)));
    clock.textContent = d ? `${time(t)} / ${time(d)}` : time(t);
  };
  sound.addEventListener('timeupdate', showTime);
  sound.addEventListener('loadedmetadata', showTime);
  sound.addEventListener('play', () => {
    showPlay();
    if (src) trackOnce('story_narration', { view: reading ? 'read' : 'explore' });
  });
  sound.addEventListener('pause', showPlay);
  sound.addEventListener('ended', () => {
    showPlay();
    // A moment's quiet, then on, the next card's narration starting as it comes up.
    if (auto && listening) nextTimer = window.setTimeout(() => step(1), 900);
  });
  play.addEventListener('click', () => {
    clearTimeout(nextTimer);
    if (sound.paused) (listening = true), (hushed = false), void sound.play().catch(() => {});
    else (listening = false), (hushed = true), sound.pause();
  });
  autoB.addEventListener('click', () => {
    auto = !auto;
    showAuto();
    try { localStorage.setItem(AUTO, auto ? 'on' : 'off'); } catch { /* private mode */ }
  });
  const seek = (x: number) => {
    const r = track.getBoundingClientRect();
    if (sound.duration) sound.currentTime = Math.max(0, Math.min(1, (x - r.left) / r.width)) * sound.duration;
  };
  track.addEventListener('click', (e) => seek(e.clientX));
  track.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    sound.currentTime = Math.max(0, sound.currentTime + (e.key === 'ArrowRight' ? 5 : -5));
  });
  const openPop = (on: boolean) => ((pop.hidden = !on), ai.setAttribute('aria-expanded', String(on)));
  ai.addEventListener('click', () => openPop(pop.hidden === true));
  document.addEventListener('pointerdown', (e) => !box.contains(e.target as Node) && openPop(false));
  /** The card's narration, put in the player as the card comes up. */
  let src: string | null = null;
  function narrate() {
    const want = place() ? (audio?.() ?? null) : null;
    box.hidden = !want;
    float.hidden = reading || !want;
    (reading ? bar : float).prepend(box);
    document.body.classList.toggle('read-narrated', !!want);
    if (want === src) return;
    clearTimeout(nextTimer);
    sound.pause();
    src = want;
    openPop(false);
    if (!want) return void sound.removeAttribute('src');
    sound.src = want;
    sound.currentTime = 0;
    showTime();
    // Not let to play (the page was opened partway through, with no press
    // yet): the play button waits instead.
    if (listening) void sound.play().catch(() => { listening = false; showPlay(); });
  }
  /** From the reader's press to start the story: wakes the sound so Read's
   *  narration can play as the first card comes up. */
  function listen() {
    hushed = false;
    if (!reading) return;
    listening = true;
    if (!sound.src || sound.paused) {
      const was = sound.src;
      sound.src = SILENT;
      void sound.play().then(() => { if (sound.src === SILENT) (was ? (sound.src = was) : sound.removeAttribute('src')); }).catch(() => {});
    }
  }

  let reading = true;
  const draw = () => {
    const p = place();
    // Neither shows on the welcome or past the end, where there's no map to read.
    bar.hidden = toggle.hidden = !p;
    if (!p) return;
    words.textContent = `${p.part ? `${p.part} · ` : ''}${p.at} of ${p.of}`;
    fill.style.width = `${(p.at / p.of) * 100}%`;
    bar.style.setProperty('--c', p.colour);
  };
  addEventListener('story:at', () => narrate());
  /** `remember` false for a change the reader didn't ask for. */
  function set(want: boolean, remember = true) {
    reading = want;
    document.body.classList.toggle('reading', reading);
    toggle.textContent = reading ? 'Read with more detail' : 'Simple view';
    // With Back and Next in Read; on its own in Explore, which has no bar.
    (reading ? row : document.body).append(toggle);
    toggle.title = reading ? 'All the map tools and the whole story bar' : 'Just the story and its map';
    if (remember) {
      try { localStorage.setItem(STORE, reading ? 'read' : 'explore'); } catch { /* private mode */ }
      // Their choice, not the address's, on the next load.
      const url = new URL(location.href);
      if (url.searchParams.has('view')) (url.searchParams.delete('view'), history.replaceState(history.state, '', url));
    }
    draw();
    listening = reading && !hushed;
    narrate();
    changed(reading);
  }

  bar.querySelector('.read-back')!.addEventListener('click', () => step(-1));
  bar.querySelector('.read-next')!.addEventListener('click', () => step(1));
  toggle.addEventListener('click', () => set(!reading));
  addEventListener('story:at', draw);

  // ?view=explore (or read) in the address wins over what was chosen before.
  let asked = new URLSearchParams(location.search).get('view') ?? force ?? null;
  if (!asked) try { asked = localStorage.getItem(STORE); } catch { /* private mode */ }
  set(asked !== 'explore', false);
  return { set, listen, reading: () => reading };
}
