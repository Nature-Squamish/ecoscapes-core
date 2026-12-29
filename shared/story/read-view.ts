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

import { keepAwake } from '../lib/keep-awake';
import { nextSpeed, setSpeed, speedChosen, speedLabel } from './speed';
import { chooseVoice, inVoice, voiceChosen } from './voice';
import { trackOnce } from '../lib/track';

const STORE = 'ecoscapes:story-view';

/** Where the reader is: the part they're in, the card's number and how many.
 *  Null before the story starts and past its end. */
/** `starts`: the number (from 0) of each part's first card, for the line of
 *  parts across the top of a phone. */
export type ReadPlace = { part: string; at: number; of: number; colour: string; starts?: number[]; secs?: number; after?: number; pause?: number } | null;
type Options = {
  /** Quick Start Guide, from its button at the end of the bar in Read (a computer's). */
  help?: () => void;
  place: () => ReadPlace;
  step: (dir: 1 | -1) => void;
  /** Told after the view changes, so the page can tidy what Read can't show
   *  and lay itself out again. */
  changed: (reading: boolean) => void;
  /** In the Director: told where the player has got to. */
  told?: (s: { t: number; d: number; paused: boolean }) => void;
  /** The narration of the card or closer look showing (audio:), if it has one. */
  audio?: () => string | null;
  /** The closer look open, if one is: its words, for the captions. */
  look?: () => { title: string; html: string; narration?: string; cues?: number[] } | null;
  /** The key to the map showing, and where it opens in the Map. */
  key?: () => { html: string; href?: string } | null;
  /** The lighter map (flat ground, no turning): on or off, under More. */
  lighter?: { on: () => boolean; set: (on: boolean) => void };
  /** The showing card's references (reference:), as HTML, a line each: a row under More. */
  refs?: () => string[];
  /** Counts and draws the showing card's chart. */
  chart?: () => void;
  /** The view this story always opens in, whatever was chosen before (the
   *  home story's Read). */
  force?: 'read' | 'explore';
  /** In the Story Director: the reader's own choices neither read nor kept,
   *  and nothing plays until play is pressed. */
  preview?: boolean;
};

const OFF = 'ecoscapes:narration-off';
/** Turned off from the guide's card: no story reads itself aloud, in either
 *  view, until play is pressed. For this visit (the tab). */
const QUIET = 'ecoscapes:narration-quiet';
// Lucide's volume-2 and volume-x.
const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 5.6a10 10 0 0 1 0 12.8"/></svg>';
const MUTED = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>';
const AUTO = 'ecoscapes:narration-auto';
const INTRO = 'ecoscapes:read-intro';
/** Lucide "play" and "pause" (ISC licence: README.md, Licence). */
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>';
/** Lucide "rotate-ccw" and "ellipsis" (ISC licence: README.md, Licence). */
const REPLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>';
// Lucide (ISC): palette.
const KEY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/><circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/></svg>';
// Lucide (ISC): image, chart-column.
const PHOTO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';
const TEXT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="18" height="14" x="3" y="5" rx="2" ry="2"/><path d="M7 15h4M15 15h2M7 11h2M13 11h4"/></svg>';
const CHART_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>';
const MORE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>';
// Lucide (ISC): circle-help.
const HELP = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></svg>';
/** A moment of silence, played from the reader's press to start the story so
 *  the browser lets the narration that follows play too (Safari asks this). */
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
const time = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

export function readView({ help, place, step, changed, audio, look, key, refs, chart, force, preview, lighter, told }: Options) {
  // ---- Before Part 1, once -------------------------------------------------------
  // A first-time visitor's Start the story: the portal's own few words on how
  // it works (#read-intro in Story view, #explore-intro in Explore;
  // HomePage.astro), heard and read over the first card's map, the card itself
  // waiting. Next skips it.
  let introEl: HTMLElement | null = null;
  let intro = false, introCard = '', arrived = false;
  const bar = document.createElement('nav');
  bar.className = 'read-bar';
  bar.setAttribute('aria-label', 'Move through the story');
  bar.innerHTML =
    '<div class="read-audio" hidden>' +
    `<button type="button" class="ra-play" aria-label="Listen to this card">${PLAY}</button>` +
    `<button type="button" class="ra-replay" aria-label="Play this card again">${REPLAY}</button>` +
    '<div class="ra-track" role="slider" tabindex="0" aria-label="How far through" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>' +
    '<span class="ra-time">0:00</span>' +
    '<button type="button" class="ra-auto" aria-pressed="true" title="When a card\'s narration ends, go on to the next">Auto</button>' +
    '<button type="button" class="ra-speed" title="Change how fast it\'s read"></button>' +
    '<button type="button" class="ra-voice" title="Hear it in the other voice" hidden></button>' +
    '<button type="button" class="ra-off"></button>' +
    '<button type="button" class="ra-ai" aria-expanded="false" aria-controls="ra-pop">AI voice</button>' +
    '<div class="ra-pop" id="ra-pop" role="note" hidden><b>About this voice</b>This narration is an AI-generated voice reading the card\'s own words. Everything it says is on the card.</div>' +
    '</div>' +
    '<button type="button" class="read-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Back</button>' +
    '<p class="read-where"></p>' +
    '<button type="button" class="read-next">Next<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>' +
    `<button type="button" class="ra-more" aria-label="More" aria-expanded="false">${MORE}</button>` +
    (help ? `<button type="button" class="ra-help" title="Quick Start Guide" aria-label="Quick Start Guide">${HELP}</button>` : '') +
    '<div class="read-row"></div>';
  bar.querySelector('.ra-help')?.addEventListener('click', () => help!());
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
    // On a computer its own round button, a house, at the bar's left with the rest of the controls.
    const house = document.createElement('button');
    house.type = 'button';
    house.className = 'ra-home';
    house.title = 'Back to welcome page';
    house.setAttribute('aria-label', 'Back to welcome page');
    house.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
    house.addEventListener('click', () => link.click());
    bar.prepend(house);
  }
  document.body.append(bar);
  // On a phone: a line across the top, a piece for each part, and in the bar one
  // button for what's over it: the words, the colour key, photos, the chart.
  const segs = document.createElement('div');
  segs.className = 'read-segs';
  segs.setAttribute('aria-hidden', 'true');
  const flip = document.createElement('button');
  flip.type = 'button';
  flip.className = 'ra-view';
  bar.querySelector('.ra-more')!.before(flip);
  // And, in the card's place, its words a sentence or so at a time, small.
  const cap = document.createElement('div');
  cap.className = 'read-cap';
  // What stands along the middle of the screen's foot (the caption; on a phone,
  // the bar), for a panorama's slider to sit above (.pano-mix, story.css).
  const foot = () => {
    const mid = innerWidth / 2;
    const up = [cap, bar].map((el) => el.getBoundingClientRect())
      .filter((r) => r.height && r.left < mid + 130 && r.right > mid - 130 && r.top > innerHeight / 2)
      .map((r) => innerHeight - r.top);
    document.documentElement.style.setProperty('--under-mid', `${Math.round(Math.max(0, ...up))}px`);
  };
  const footWatch = new ResizeObserver(foot);
  [cap, bar].forEach((el) => footWatch.observe(el));
  addEventListener('resize', foot);
  cap.innerHTML = '<b></b><p></p><small></small><i class="cap-credit"></i>';
  // What the colour key, photos and chart, and More bring up, over the bar, which stays as it is.
  const panel = document.createElement('div');
  panel.className = 'read-panel';
  panel.hidden = true;
  // On a phone, where the reader is (2 of 13 · 5:55 left) is small at the caption's top right, not in the bar.
  const count = document.createElement('p');
  count.className = 'read-count';
  count.setAttribute('aria-hidden', 'true');
  cap.append(count);
  document.body.append(segs, cap, panel);

  // ---- Narration ---------------------------------------------------------------------
  const box = bar.querySelector<HTMLElement>('.read-audio')!;
  const play = box.querySelector<HTMLButtonElement>('.ra-play')!;
  const track = box.querySelector<HTMLElement>('.ra-track')!;
  const clock = box.querySelector<HTMLElement>('.ra-time')!;
  const autoB = box.querySelector<HTMLButtonElement>('.ra-auto')!;
  const ai = box.querySelector<HTMLButtonElement>('.ra-ai')!;
  const again = box.querySelector<HTMLButtonElement>('.ra-replay')!;
  const pop = box.querySelector<HTMLElement>('.ra-pop')!;
  // Explore's place for the player: by the map's buttons.
  const sound = new Audio();
  keepAwake(sound);
  // In the Director its length is wanted at once, for the timeline.
  sound.preload = preview ? 'auto' : 'none';
  /** The reader chose to listen: each card's narration plays as it comes up,
   *  until they pause. */
  let listening = false, nextTimer = 0;
  /** Played from the Director's timeline: it stays on this card. */
  let driven = false;
  /** The reader paused: Read stops narrating until they press play again. */
  let quieted = false;
  try { quieted = !preview && sessionStorage.getItem(QUIET) === '1'; } catch { /* private mode */ }
  const setQuiet = (on: boolean) => {
    quieted = on;
    try { on ? sessionStorage.setItem(QUIET, '1') : sessionStorage.removeItem(QUIET); } catch { /* private mode */ }
  };
  let hushed = !!preview || quieted;
  let auto = true;
  try { if (!preview) auto = localStorage.getItem(AUTO) !== 'off'; } catch { /* private mode */ }
  const showAuto = () => autoB.setAttribute('aria-pressed', String(auto));
  showAuto();
  // Two voices to hear it in, where the story has them (shared/story/voice.ts).
  const voices = !!document.getElementById('story')?.dataset.voices;
  const voiceB = box.querySelector<HTMLButtonElement>('.ra-voice')!;
  voiceB.hidden = !voices;
  const showVoice = () => (voiceB.textContent = `Voice ${voiceChosen()}`);
  showVoice();
  voiceB.addEventListener('click', () => chooseVoice(voiceChosen() === 1 ? 2 : 1));
  // How fast it's read (shared/story/speed.ts). The Director plays at the
  // recording's own, and so does the silence a card is held with (hold:).
  const speedB = box.querySelector<HTMLButtonElement>('.ra-speed')!;
  speedB.hidden = !!preview;
  const rate = () => (preview || src?.startsWith('blob:') ? 1 : speedChosen());
  const showSpeed = () => {
    speedB.textContent = speedLabel();
    speedB.setAttribute('aria-label', `Reading speed ${speedLabel()}`);
  };
  showSpeed();
  speedB.addEventListener('click', nextSpeed);
  // Narration switched off altogether (Explore's choice; Story view is the
  // narrated one): no voice and no captions until it's switched back on.
  const offB = box.querySelector<HTMLButtonElement>('.ra-off')!;
  let off = false;
  try { if (!preview) off = localStorage.getItem(OFF) === '1'; } catch { /* private mode */ }
  const silenced = () => off && !reading;
  const showOff = () => {
    document.body.classList.toggle('narration-off', silenced());
    offB.innerHTML = off ? `${SPEAKER}<span>Turn narration on</span>` : MUTED;
    offB.title = offB.ariaLabel = off ? 'Turn narration on' : 'Turn narration off, captions too';
    if (silenced()) (clearTimeout(nextTimer), sound.pause());
  };
  offB.addEventListener('click', () => {
    off = !off;
    try { if (!preview) localStorage.setItem(OFF, off ? '1' : '0'); } catch { /* private mode */ }
    if (off) endIntro();
    showOff();
    if (!off) setQuiet(false), (listening = true), (hushed = false), void sound.play().catch(() => {});
  });
  const showPlay = () => {
    const on = !sound.paused;
    play.innerHTML = on ? PAUSE : PLAY;
    play.setAttribute('aria-label', on ? 'Pause' : 'Listen to this card');
  };
  const showTime = () => {
    const d = sound.duration, t = sound.currentTime, pc = d ? (t / d) * 100 : 0;
    track.querySelector('i')!.style.transform = `scaleX(${pc / 100})`;
    track.setAttribute('aria-valuenow', String(Math.round(pc)));
    const now = d ? `${time(t)} / ${time(d)}` : time(t);
    if (clock.textContent !== now) clock.textContent = now;
    // The story bar's red fills with it (rail-lab.css), empty from the moment a
    // card that's going to be read comes up; all red where it isn't being read.
    const root = document.documentElement.style;
    if (!intro && !silenced() && src && (listening || !sound.paused || t > 0)) root.setProperty('--played', `${sound.ended ? 100 : (pc || 0).toFixed(1)}%`);
    else root.removeProperty('--played');
  };
  // timeupdate comes only a few times a second, and the line steps. Drawn each
  // frame it still stutters on a phone busy with the map, so while a clip plays
  // the line is one animation to the end, which the browser runs apart from the
  // page's own work, set going again if the sound gets out of step with it.
  let run: Animation | null = null, began = 0;
  const halt = () => (run?.cancel(), (run = null));
  const glide = () => {
    halt();
    const d = sound.duration;
    if (sound.paused || !Number.isFinite(d) || !d) return;
    began = sound.currentTime;
    run = track.querySelector('i')!.animate([{ transform: `scaleX(${began / d})` }, { transform: 'scaleX(1)' }], { duration: (Math.max(0, d - began) * 1000) / sound.playbackRate, easing: 'linear', fill: 'forwards' });
  };
  for (const e of ['playing', 'seeked', 'durationchange']) sound.addEventListener(e, glide);
  for (const e of ['pause', 'waiting', 'seeking', 'emptied', 'ended']) sound.addEventListener(e, () => (halt(), showTime()));
  sound.addEventListener('timeupdate', () => {
    showTime();
    if (run && Math.abs(began + (Number(run.currentTime) / 1000) * sound.playbackRate - sound.currentTime) > 0.35) glide();
  });
  sound.addEventListener('loadedmetadata', showTime);
  sound.addEventListener('ratechange', glide);
  sound.addEventListener('play', () => {
    showPlay();
    if (!src) return;
    if (!src.startsWith('blob:')) trackOnce('story_narration', { view: reading ? 'read' : 'explore' });
    dispatchEvent(new Event('story:listening'));
  });
  // The reader has moved the map on this card: its narration plays out, but
  // the story stays put, and Next pulses once it's quiet. After a narration
  // heard out that way it says Resume.
  let moved = false;
  const next = bar.querySelector<HTMLButtonElement>('.read-next')!;
  const nudge = () => {
    next.classList.toggle('nudge', moved && (!src || sound.paused || sound.ended));
    next.firstChild!.textContent = moved && !!src && sound.ended ? 'Resume' : 'Next';
  };
  const settle = () => ((moved = false), nudge());
  addEventListener('story:moved', () => {
    moved = true;
    clearTimeout(nextTimer);
    nudge();
  });
  addEventListener('story:at', settle);
  addEventListener('story:look', settle);
  addEventListener('story:followed', settle);
  sound.addEventListener('play', nudge);
  sound.addEventListener('pause', nudge);
  sound.addEventListener('pause', showPlay);
  sound.addEventListener('ended', () => {
    showPlay();
    // The moment of silence (listen) isn't a card's narration: nothing to move on from.
    if (sound.currentSrc === SILENT) return;
    // The intro over, Part 1 starts after a breath.
    if (intro) return void (nextTimer = window.setTimeout(finishIntro, 400));
    // A moment's quiet (the card's pause:, to take in what was said), then on,
    // the next card's narration starting as it comes up.
    // Not from under a reader with the card pulled up.
    const wait = Number(place()?.pause ?? 1) * 1000;
    if (auto && listening && !driven && panel.hidden && !moved) nextTimer = window.setTimeout(() => panel.hidden && !moved && step(1), wait);
    nudge();
  });
  // Where the card's narration has got to, for what's timed to it (the key's
  // entries, legend:): null once it's over.
  const tick = () => {
    if (intro || !src || sound.currentSrc === SILENT || src !== (audio?.() ?? null)) return;
    // Timed lines (legend:) are in the first voice's seconds: the second's, to scale.
    const first = src.includes('-voice2.') && sound.duration ? place()?.secs : undefined;
    dispatchEvent(new CustomEvent('story:clock', { detail: sound.ended ? null : sound.currentTime * (first ? first / sound.duration : 1) }));
  };
  for (const e of ['timeupdate', 'seeked', 'ended']) sound.addEventListener(e, tick);
  play.addEventListener('click', () => {
    clearTimeout(nextTimer);
    driven = false;
    if (sound.paused) setQuiet(false), (listening = true), (hushed = false), void sound.play().catch(() => {});
    else (listening = false), (hushed = true), sound.pause();
  });
  again.addEventListener('click', () => {
    clearTimeout(nextTimer);
    setQuiet(false);
    (listening = true), (hushed = false);
    seekTo = null;
    sound.currentTime = 0;
    void sound.play().catch(() => {});
  });
  autoB.addEventListener('click', () => {
    auto = !auto;
    showAuto();
    try { if (!preview) localStorage.setItem(AUTO, auto ? 'on' : 'off'); } catch { /* private mode */ }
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
  /** How far through (0 to 1) to go once the other voice's recording is in:
   *  one at a time, and dropped when the narration moves to another card. */
  let seekTo: number | null = null;
  sound.addEventListener('loadedmetadata', () => {
    if (seekTo === null || sound.currentSrc === SILENT) return;
    if (sound.duration) sound.currentTime = seekTo * sound.duration;
    seekTo = null;
  });
  function narrate() {
    // Nothing to hear on the welcome, above the story.
    const want = place() && document.body.classList.contains('in-story') ? (intro ? inVoice(introEl!.dataset.audio, introEl!.dataset.cues2) : (audio?.() ?? null)) : null;
    box.hidden = !want;
    bar.prepend(box);
    document.body.classList.toggle('read-narrated', !!want);
    if (want === src) return;
    clearTimeout(nextTimer);
    sound.pause();
    src = want;
    seekTo = null;
    if (driven) (listening = false), (driven = false);
    openPop(false);
    if (!want) return void sound.removeAttribute('src');
    sound.src = want;
    setSpeed(sound, rate());
    sound.currentTime = 0;
    showTime();
    // Not let to play (the page was opened partway through, with no press
    // yet): the play button waits instead.
    if (listening && !silenced()) void sound.play().catch(() => { listening = false; showPlay(); showTime(); });
  }
  // ---- Worked from the Director's timeline ---------------------------------------------
  const report = () => {
    if (!told || intro || sound.currentSrc === SILENT) return;
    told({ t: sound.currentTime, d: Number.isFinite(sound.duration) ? sound.duration : 0, paused: sound.paused });
  };
  if (told) for (const e of ['timeupdate', 'play', 'pause', 'seeked', 'durationchange', 'ended', 'emptied']) sound.addEventListener(e, report);
  function drive(act: 'play' | 'pause' | 'seek' | 'state', t = 0) {
    if (act === 'state') return report();
    if (intro || !src) return;
    clearTimeout(nextTimer);
    if (act === 'seek') return void (sound.currentTime = t);
    driven = true;
    if (act === 'play') (listening = true), (hushed = false), void sound.play().catch(report);
    else (listening = false), (hushed = true), sound.pause();
  }
  addEventListener('story:speed', () => {
    showSpeed();
    setSpeed(sound, rate());
  });
  // The other voice picked: the same card, the same way through it.
  addEventListener('story:voice', () => {
    showVoice();
    captionCard();
    // Switched again before the last one loaded: the place it was going to.
    const through = seekTo ?? (sound.duration ? sound.currentTime / sound.duration : 0), on = !sound.paused;
    src = null;
    narrate();
    // A card with only the one voice is loaded again too, so keeps its place.
    if (!src) return;
    seekTo = through;
    if (on) void sound.play().catch(() => {});
  });
  /** From the reader's press to start the story: wakes the sound so Read's
   *  narration can play as the first card comes up. */
  function listen() {
    if (quieted) return;
    hushed = false;
    listening = true;
    if (!sound.src || sound.paused) {
      const was = sound.src;
      sound.src = SILENT;
      void sound.play().then(() => { if (sound.src === SILENT) (was ? (sound.src = was) : sound.removeAttribute('src')); }).catch(() => {});
    }
  }

  // ---- The panels, on a phone --------------------------------------------------------
  // The card stays off a phone's screen: the colour key, its photos, its chart
  // and More each have a small panel over the bar, in the captions' place. A swipe across the words goes on or back.
  const phone = matchMedia('(max-width: 900px)');
  const more = bar.querySelector<HTMLButtonElement>('.ra-more')!;
  let open: '' | 'key' | 'media' | 'chart' | 'menu' | 'refs' = '';
  // The showing card's photos, videos and chart. (A closer look's pictures
  // show in its own pop-up.)
  const mediaOf = () => {
    const beat = place() && !look?.() ? document.querySelector('.beat.now') : null;
    return {
      pictures: [...(beat?.querySelectorAll<HTMLElement>('.stack > .card figure.media, .act-words figure.media') ?? [])],
      figure: beat?.querySelector<HTMLElement>(':scope > .stack > .chart') ?? null,
    };
  };
  // The chart is lent to the panel (so it's counted and picked from as
  // ever), and put back after.
  let lent: { figure: HTMLElement; home: HTMLElement } | null = null;
  // The cards whose pictures or chart have been opened: the button stops
  // asking to be tapped on those.
  const opened = new Set<string>();
  const cardNow = () => document.querySelector<HTMLElement>('.beat.now')?.dataset.i ?? '';
  const takeBack = () => {
    if (lent) lent.home.append(lent.figure);
    lent = null;
  };
  const row_ = (act: string, label: string, state = '') => `<button type="button" data-act="${act}"><span>${label}</span>${state ? `<b>${state}</b>` : ''}</button>`;
  const fillMedia = () => {
    const { pictures } = mediaOf();
    panel.dataset.kind = 'media';
    panel.replaceChildren(...pictures.map((f) => f.cloneNode(true)));
    for (const v of panel.querySelectorAll('video')) {
      (v.controls = true), (v.muted = true);
      void v.play().catch(() => {});
    }
  };
  const fillChart = () => {
    const { figure } = mediaOf();
    panel.dataset.kind = 'chart';
    panel.replaceChildren();
    if (!figure) return;
    lent = { figure, home: figure.parentElement! };
    const stack = document.createElement('div');
    stack.className = 'stack';
    stack.append(figure);
    panel.append(stack);
    chart?.();
  };
  const fillPanel = () => {
    if (open === 'media') return fillMedia();
    if (open === 'chart') return fillChart();
    // The key's entries are marked once it's in (the story page does that).
    if (open === 'key') queueMicrotask(() => dispatchEvent(new Event('story:keyshown')));
    const k = open === 'key' ? key?.() ?? null : null;
    if (open === 'key' && !k) return show('');
    panel.dataset.kind = open;
    if (open === 'refs') {
      const found = refs?.() ?? [];
      panel.innerHTML = '<button type="button" class="rp-back" data-act="menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>More</button><strong>References</strong>' +
        (found.length ? `<ul>${found.map((r) => `<li>${r}</li>`).join('')}</ul>` : '<p>This card has none.</p>');
      return;
    }
    panel.innerHTML = k
      ? k.html
      : // A computer has the detailed view first.
        (phone.matches || !reading ? '' : row_('detail', 'Explore view')) +
        (box.hidden ? '' : row_('auto', 'Auto play', auto ? 'On' : 'Off')) +
        (box.hidden || preview ? '' : row_('speed', 'Reading speed', speedLabel())) +
        (box.hidden || !voices ? '' : row_('voice', 'Voice', String(voiceChosen()))) +
        (refs ? row_('refs', 'References', String(refs().length || 'None')) : '') +
        // A computer has the welcome page on a button of its own.
        (phone.matches && bar.querySelector('.read-home') ? row_('home', 'Back to welcome page') : '') +
        (lighter ? row_('lighter', 'Reduce map detail', lighter.on() ? 'On' : 'Off') + '<small class="row-hint">Enable if the map is loading slowly.</small>' : '') +
        (box.hidden ? '' : '<p>The voice is AI-generated, reading the story\'s own words.</p>');
  };
  function show(want: typeof open) {
    takeBack();
    open = want;
    panel.hidden = !open;
    document.body.classList.toggle('panel-open', !!open);
    more.setAttribute('aria-expanded', String(open === 'menu' || open === 'refs'));
    showFlip();
    if (!open) return;
    clearTimeout(nextTimer);
    fillPanel();
  }
  more.addEventListener('click', () => show(open === 'menu' ? '' : 'menu'));
  // The one button: the words, then the key, photos and chart where the card
  // has them, and round to the words again. It names what a press brings up.
  const VIEWS = { '': [TEXT_ICON, 'Text', 'Show the words'], key: [KEY_ICON, 'Key', 'Show the colour key'], media: [PHOTO_ICON, 'Photo', 'Show the photos'], chart: [CHART_ICON, 'Chart', 'Show the chart'] } as const;
  const nextView = () => {
    const { pictures, figure } = mediaOf();
    const all = ['' as const, ...(place() && key?.() ? ['key' as const] : []), ...(pictures.length ? ['media' as const] : []), ...(figure || lent ? ['chart' as const] : [])];
    return all[(all.indexOf(open as (typeof all)[number]) + 1) % all.length];
  };
  function showFlip() {
    const to = nextView(), { pictures, figure } = mediaOf();
    const [icon, word, label] = VIEWS[to];
    const html = `${icon}<span>${word}</span>`;
    if (flip.innerHTML !== html) flip.innerHTML = html;
    flip.setAttribute('aria-label', label);
    flip.title = label;
    // With only the words to show there's nothing to press.
    flip.disabled = !open && !to;
    // Photos or a chart not looked at yet: it asks to be pressed.
    flip.classList.toggle('unseen', (pictures.length > 0 || !!figure) && !opened.has(cardNow()));
  }
  flip.addEventListener('click', (e) => {
    const to = nextView();
    if (to === 'media' || to === 'chart') opened.add(cardNow());
    show(to);
    // The button redrawn under the finger: not a tap off the panel.
    e.stopPropagation();
  });
  panel.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'auto') (box.querySelector<HTMLButtonElement>('.ra-auto')!.click(), fillPanel());
    else if (act === 'home') (show(''), bar.querySelector<HTMLElement>('.read-home')!.click());
    else if (act === 'refs') show('refs');
    else if (act === 'menu') show('menu');
    else if (act === 'detail') (show(''), toggle.click());
    else if (act === 'speed') (nextSpeed(), fillPanel());
    else if (act === 'voice') (chooseVoice(voiceChosen() === 1 ? 2 : 1), fillPanel());
    else if (act === 'lighter') (lighter!.set(!lighter!.on()), fillPanel());
    // The button pressed is gone once the panel is redrawn: not a tap off it.
    if (act) e.stopPropagation();
  });

  // ---- Captions ----------------------------------------------------------------------
  // What the card says, a sentence at a time. While its narration plays, the
  // one being said (by the clip's cues, or else by how far through it is, as
  // near as the sentences' lengths tell). With no voice (none made, paused or
  // not let to play), a tap on the words shows the next.
  let lines: string[] = [], cues: number[] = [], lead = 0, said = -1, tapped = -1;
  const [capTitle, capWords, capStep] = [cap.querySelector('b')!, cap.querySelector('p')!, cap.querySelector('small')!];
  const capCredit = cap.querySelector('.cap-credit')!;
  // Under the words, which layers are on the map: the key's own layers (#map-key,
  // which the page keeps), named in a thin card of their own, as they change.
  const capLayers = document.createElement('div');
  capLayers.className = 'cap-layers';
  capLayers.hidden = true;
  cap.append(capLayers);
  const keyBox = document.getElementById('map-key');
  const showLayers = () => {
    const names = keyBox && !keyBox.hidden ? [...keyBox.querySelectorAll('.key-layer > strong')].map((n) => n.textContent?.trim() ?? '').filter(Boolean) : [];
    capLayers.replaceChildren(...(names.length ? [Object.assign(document.createElement('em'), { textContent: names.length > 1 ? 'Layers on' : 'Layer on' }), ...names.map((n) => Object.assign(document.createElement('span'), { textContent: n }))] : []));
    capLayers.hidden = !names.length;
  };
  if (keyBox) new MutationObserver(showLayers).observe(keyBox, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  showLayers();
  const speaking = () => listening && !hushed && !!src && !sound.paused;
  /** The sentence the clip is at. */
  const heard = () => {
    let k = 0;
    if (cues.length) for (; k < lines.length - 1 && sound.currentTime >= cues[k + 1]; k++);
    else {
      const total = lead + lines.reduce((n, l) => n + l.length, 0);
      let at = sound.duration ? (sound.currentTime / sound.duration) * total - lead : 0;
      for (; k < lines.length - 1 && at > lines[k].length; k++) at -= lines[k].length;
    }
    return k;
  };
  const caption = () => {
    if (!lines.length) return;
    const playing = speaking();
    if (playing) tapped = -1;
    const k = playing ? heard() : tapped >= 0 ? tapped : src && sound.currentTime > 0 ? heard() : 0;
    // The count asks for a tap, so only where the voice isn't carrying the words:
    // no recording, voice off, paused part way, or tapped through. Not as a
    // recording starts or ends, where it would only flash up.
    // No count under the words: Next carries on through them (nextWords).
    if (capStep.textContent) capStep.textContent = '';
    if (k === said) return;
    said = k;
    capWords.textContent = lines[k].trim();
    cap.scrollTop = 0;
  };
  /** Next, where the voice isn't carrying the words (a phone's captions): on
   *  to the card's next sentence, and only past the last to the next card.
   *  True where it did. */
  const nextWords = () => {
    if (!reading || !phone.matches || intro || cap.hidden || speaking() || said < 0 || said >= lines.length - 1) return false;
    tapped = said + 1;
    caption();
    return true;
  };
  cap.addEventListener('click', () => {
    if (speaking() || lines.length < 2) return;
    // Round to the first again after the last.
    tapped = (said + 1) % lines.length;
    caption();
  });
  const captionCard = () => {
    const beat = place() ? document.querySelector('.beat.now') : null;
    const body = beat?.querySelector('.stack > .card, :scope > .act-words');
    // A closer look open speaks for itself, in the card's place.
    const open = beat ? look?.() ?? null : null;
    const words = open ? Object.assign(document.createElement('div'), { innerHTML: open.html }) : body;
    const title = open?.title ?? body?.querySelector(':scope > h2, :scope > h3 .leaf, :scope > h3')?.textContent?.trim() ?? '';
    // What's said: its narration (narration:), else its own words.
    const script = intro && beat ? introEl!.dataset.narration : open ? open.narration : (beat as HTMLElement | null)?.dataset.narration;
    lines = (script ? [script] : intro ? [] : [...(words?.querySelectorAll(':scope > p:not(.present-line)') ?? [])].map((p) => p.textContent ?? ''))
      .flatMap((p) => p.trim().split(/(?<=[.!?])\s+/)).filter(Boolean);
    // The card's title is read first, unless the script is its own.
    lead = script ? 0 : title.length;
    const timed = (s?: string) => (s ?? '').split(' ').filter(Boolean).map(Number);
    const spoken = (d?: DOMStringMap) => timed((voiceChosen() === 2 && d?.cues2) || d?.cues);
    cues = intro && beat ? spoken(introEl!.dataset) : open ? open.cues ?? [] : spoken((beat as HTMLElement | null)?.dataset);
    if (cues.length !== lines.length) cues = [];
    (said = -2), (tapped = -1);
    capTitle.textContent = intro && beat ? introEl!.dataset.title! : title;
    // Who wrote and narrated it, from the welcome's credits (the voice picked): the page's first
    // block only, a site having two welcomes in the markup until the one it needs is kept.
    capCredit.textContent = [...(document.querySelector('.welcome-credit')?.children ?? [])].map((row) => {
      const what = row.querySelector('dt')?.textContent ?? '';
      const who = [...row.querySelectorAll('dd > span:not([hidden]), dd:not(:has(span))')].map((d) => d.textContent).join('');
      return /^(Written|Narrated) by$/.test(what) && who ? `${what}: ${who}` : '';
    }).filter(Boolean).join(' · ');
    cap.hidden = !lines.length;
    caption();
  };
  sound.addEventListener('timeupdate', caption);
  sound.addEventListener('pause', caption);
  sound.addEventListener('playing', caption);

  // Greyed, not gone, where there's nothing to show, so the row stays put.
  const showChip = () => {
    showFlip();
    if (open === 'key') fillPanel();
  };
  let from: { x: number; y: number } | null = null;
  addEventListener('touchstart', (e) => {
    const on = (e.target as Element).closest('.arc-pop, .beat, .read-cap');
    const t = e.touches[0];
    from = on && reading && phone.matches && e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  addEventListener('touchend', (e) => {
    if (!from) return;
    const t = e.changedTouches[0], dx = t.clientX - from.x, dy = t.clientY - from.y;
    from = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.6 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  // A tap off a panel puts it away.
  addEventListener('click', (e) => {
    if (open && !(e.target as Element).closest('.read-panel, .read-bar, #lightbox, .help-tour')) show('');
  });

  /** "3 of 12 · 4:20 left": the cards to come, and what's left of this one,
   *  counting down as its narration plays. */
  const showLeft = () => {
    const p = place();
    if (!p) return;
    const playing = !intro && !!src && src === (audio?.() ?? null) && !!sound.duration;
    // Where it's being read to them, at the speed it's read.
    const left = Math.max(0, Math.round(((p.after ?? 0) + (playing ? sound.duration - sound.currentTime : p.secs ?? 0)) / (box.hidden || preview ? 1 : speedChosen())));
    const text = `${p.at} of ${p.of}` + (p.after === undefined ? '' : ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left`);
    const where = bar.querySelector('.read-where')!;
    if (where.textContent !== text) where.textContent = text;
    if (count.textContent !== text) count.textContent = text;
  };
  for (const e of ['timeupdate', 'durationchange', 'ended', 'ratechange']) sound.addEventListener(e, showLeft);

  let reading = true;
  const draw = () => {
    const p = place();
    // Neither shows on the welcome or past the end, where there's no map to read.
    bar.hidden = toggle.hidden = !p;
    segs.hidden = count.hidden = !p;
    if (!p) cap.hidden = true;
    showChip();
    if (!p) return;
    const starts = p.starts?.length ? p.starts : [0];
    while (segs.children.length < starts.length) segs.append(Object.assign(document.createElement('i'), { innerHTML: '<b></b>' }));
    [...segs.children].forEach((s, j) => {
      const a = starts[j], b = starts[j + 1] ?? p.of;
      (s.firstElementChild as HTMLElement).style.width = `${Math.max(0, Math.min(1, (p.at - a) / (b - a))) * 100}%`;
    });
    segs.style.setProperty('--c', p.colour);
    showLeft();
    bar.style.setProperty('--c', p.colour);
  };
  /** Once a browser: the intro, over the card `first` as it's arrived at. */
  function startIntro(first: string) {
    introEl = document.getElementById(reading ? 'read-intro' : 'explore-intro');
    if (!introEl || intro || silenced() || quieted) return;
    // Once for each view; every time in the Director, or with ?intro in the
    // address (to hear it again).
    if (!preview && !new URLSearchParams(location.search).has('intro')) try {
      const seen = reading ? INTRO : `${INTRO}-explore`;
      if (localStorage.getItem(seen)) return;
      localStorage.setItem(seen, '1');
    } catch { return; }
    (intro = true), (introCard = first), (arrived = false);
    document.body.classList.add('read-intro');
    if (place()) (narrate(), captionCard());
  }
  // Heard out or skipped, the handover is in turn: the words fade away, the
  // card fades up, and only then does its narration begin.
  let leaving = 0;
  function finishIntro() {
    if (!intro || leaving) return;
    clearTimeout(nextTimer);
    sound.pause();
    document.body.classList.add('intro-out');
    leaving = window.setTimeout(() => {
      endIntro(false);
      document.body.classList.add('intro-in');
      leaving = window.setTimeout(() => {
        leaving = 0;
        document.body.classList.remove('intro-in');
        dispatchEvent(new Event('story:intro-over'));
        narrate();
      }, 900);
    }, 700);
  }
  /** At once, for a reader who has gone elsewhere (`speak`: the card there
   *  narrates straight away). */
  function endIntro(speak = true) {
    if (!intro) return;
    intro = false;
    clearTimeout(nextTimer);
    clearTimeout(leaving);
    leaving = 0;
    document.body.classList.remove('read-intro', 'intro-out', 'intro-in');
    settle();
    if (speak) narrate();
    // The intro's clip is put down before the card's words are shown.
    else (sound.pause(), sound.removeAttribute('src'), (src = null));
    captionCard();
  }
  // Gone on by some other way (a scroll, a key, a swipe): the intro's over.
  addEventListener('story:at', () => {
    if (!intro) return;
    if (document.querySelector('.beat.now')?.id === introCard) arrived = true;
    else if (arrived) endIntro();
  });
  addEventListener('story:at', () => narrate());
  // The Director put new words in place: a changed recording or hold time is picked up (narrate leaves the same one be).
  addEventListener('story:words', () => {
    narrate();
    captionCard();
    // Paused partway with a time just moved: what's due there, shown at once.
    if (preview && sound.currentTime > 0) tick();
  });
  // Quiet under the guided tour (it has a voice of its own), and on again after.
  let resume = false;
  addEventListener('story:tour', (e) => {
    clearTimeout(nextTimer);
    if ((e as CustomEvent<boolean>).detail) {
      resume = listening && !hushed && !sound.paused;
      listening = false;
      return sound.pause();
    }
    // A moment for the story to be back on the reader's card.
    setTimeout(() => {
      listening = resume;
      narrate();
      if (resume && src && sound.paused && !sound.ended) void sound.play().catch(() => {});
    }, 500);
  });
  addEventListener('story:seen', () => {
    if (document.body.classList.contains('in-story')) return narrate();
    clearTimeout(nextTimer);
    endIntro(false);
    sound.pause();
    sound.removeAttribute('src');
    src = null;
  });
  addEventListener('story:look', () => (narrate(), captionCard(), showChip()));
  /** `remember` false for a change the reader didn't ask for. */
  function set(want: boolean, remember = true) {
    // A phone has the one view: no detailed one, whatever was chosen or asked
    // for, and its choice on a computer is left as it was.
    if (phone.matches) (want = true), (remember = false);
    // Each view has its own intro: a change of view ends the one playing.
    if (intro && want !== reading) endIntro();
    reading = want;
    document.body.classList.toggle('reading', reading);
    toggle.textContent = reading ? 'Explore view' : 'Story view';
    // Under More in Read; a button of its own beside Next in Explore.
    if (reading) row.append(toggle);
    else bar.querySelector('.read-next')!.after(toggle);
    toggle.title = reading ? 'All the map tools and the whole story bar' : 'Just the story and its map, narrated';
    if (remember && !preview) {
      try { localStorage.setItem(STORE, reading ? 'read' : 'explore'); } catch { /* private mode */ }
      // Their choice, not the address's, on the next load.
      const url = new URL(location.href);
      if (url.searchParams.has('view')) (url.searchParams.delete('view'), history.replaceState(history.state, '', url));
    }
    draw();
    // Read narrates as it comes; the detailed view carries on what was playing.
    listening = (reading || listening) && !hushed;
    showOff();
    narrate();
    changed(reading);
  }

  bar.querySelector('.read-back')!.addEventListener('click', () => (endIntro(), step(-1)));
  // Next, during the intro, is Skip: on to Part 1 itself.
  bar.querySelector('.read-next')!.addEventListener('click', () => (intro ? finishIntro() : nextWords() || step(1)));
  toggle.addEventListener('click', () => set(!reading));
  addEventListener('story:at', () => {
    show('');
    draw();
    captionCard();
    // The map's key is put on just after the card comes up.
    setTimeout(showChip, 300);
  });

  // ?view=explore (or read) in the address wins over what was chosen before.
  let asked = preview ? force ?? 'read' : new URLSearchParams(location.search).get('view') ?? force ?? null;
  if (!asked) try { asked = localStorage.getItem(STORE); } catch { /* private mode */ }
  set(asked !== 'explore', false);
  // Narration only starts from a press that means it (Start the story, the audio
  // tour, play): any click earlier on the page lets a browser play sound, but
  // isn't asking for it.
  listening = false;
  // A window narrowed to a phone's width, or a tablet turned.
  // A panel open across the change of width would have the other's rows.
  phone.addEventListener('change', () => (show(''), phone.matches && set(true, false)));
/** From a press while a card is already up (the reader scrolled in, and its
   *  narration was left waiting): play it now. */
  function listenNow() {
    setQuiet(false);
    (hushed = false), (listening = true);
    narrate();
    if (!intro && src && sound.paused && !silenced()) void sound.play().catch(() => { listening = false; showPlay(); showTime(); });
    showPlay();
  }
  /** Turned off from the guide's card: it stops here, and doesn't start again
   *  by itself. The words stay on screen. */
  function quiet() {
    setQuiet(true);
    clearTimeout(nextTimer);
    (listening = false), (hushed = true);
    sound.pause();
  }
  /** How the reader stands with the narration, for the guide (story-page.ts):
   *  hearing it, never started it, paused it, or switched it off for good. */
  const hearing = (): 'on' | 'unheard' | 'paused' | 'off' => (silenced() || quieted ? 'off' : hushed ? 'paused' : listening ? 'on' : 'unheard');
  /** Where the card's narration has got to, in the seconds its timed lines use, asked each frame by a flyover. */
  const heardAt = () => {
    const first = src?.includes('-voice2.') && sound.duration ? place()?.secs : undefined, scale = first ? Number(first) / sound.duration : 1;
    return { t: sound.currentTime * scale, rate: sound.paused ? 0 : sound.playbackRate * scale };
  };
  return { clock: heardAt, drive, set, listen, listenNow, quiet, hearing, intro: startIntro, reading: () => reading };
}
