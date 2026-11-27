// In short: Present mode on a story page: P opens the story laid out for a
// projector in a pop-up window of its own (no tabs or bookmarks to show), and
// turns this window into the presenter's notes (/presenter/,
// portal/PresenterPage.astro); Shift+P, or ?present in the address, lays this
// window out instead, with no notes. The two windows are kept in step over a
// BroadcastChannel: the story walks itself as it always does and tells the
// notes what's showing; the notes only ask it to go on or back. Both are in
// one browser on one computer, so no server, and no internet once loaded.

/** What's on the screen, as the notes show it. */
export type Shot = {
  /** Above the title: where it is (Part 1 · Chapter 2), or "Closer look", or the arc. */
  over: string;
  title: string;
  /** Its present: line, as HTML, if it has one. */
  present?: string;
  /** Its words, as HTML: the presenter's notes. */
  notes: string;
  /** The key to the map showing, as HTML, every entry: on the notes, not the
   *  screen, so the presenter can point the colours out. '' for no map. */
  key: string;
  /** The key entries picked out on the map, by their place in its layer's key. */
  picked: { id: string; ks: number[] } | null;
  /** What the next step shows, or null at the end. */
  next: string | null;
  /** Which card of how many (the cards, not counting closer looks). */
  at: number;
  of: number;
  /** The cards the talk's time is shared between, in order: the chapters
   *  and sections (not the parts' titles); and the one showing, by its
   *  anchor (a closer look or an arc counts as its card), or null. */
  plan: { id: string; name: string; kind: 'chapter' | 'section' }[];
  card: string | null;
  /** The story's line, for the notes' timeline: every card in order (parts'
   *  titles, chapters, sections), where it sits and its part's colour; and
   *  the one showing (a closer look or an arc counts as its card). */
  line: { id: string; name: string; place: string; kind: 'act' | 'chapter' | 'section'; colour: string }[];
  lineAt: string | null;
};
/** Told to the notes. */
export type ToNotes = { kind: 'shot'; story: string; shot: Shot } | { kind: 'gone' };
/** Told to the story. */
export type ToStory = { kind: 'hello' } | { kind: 'step'; dir: 1 | -1 } | { kind: 'pick'; id: string; k: number } | { kind: 'map'; how: Steer } | { kind: 'go'; id: string } | { kind: 'close' };
/** The presenter moving the map on the screen: in and out, round, the tilt,
 *  and back to the view the story has there. */
export type Steer = 'in' | 'out' | 'left' | 'right' | 'down' | 'across' | 'view';

/** The channel between a story and its notes: one per story page, so two
 *  stories open in two tabs don't hear each other. */
export const channelOf = (path: string) => `ecoscapes-present:${path}`;
/** The pop-up the slides are shown in: named, so presenting again reuses it. */
export const SLIDES = 'ecoscapes-slides';
/** The story's address as slides: Present mode on, at card `id` if given. */
export const slidesUrl = (path: string, id?: string) => `${path}${path.includes('?') ? '&' : '?'}present${id ? `#${id}` : ''}`;
/** A pop-up as big as the screen it opens on: dragged to the projector, F fills it. */
export const openSlides = (url: string) => window.open(url, SLIDES, `popup=yes,width=${screen.availWidth},height=${screen.availHeight},left=0,top=0`);

type Options = {
  /** The story's name, for the notes' title. */
  name: string;
  /** The presenter page's address (/presenter/, under the site's base). */
  notesUrl: string;
  /** What's showing now, and a cheap key for it that changes when it does. */
  shot: () => Shot;
  where: () => string;
  /** The card showing, by its anchor, for the slides to open at. */
  here: () => string | undefined;
  /** Back or on a step, as the keys do. */
  step: (dir: 1 | -1) => void;
  /** Entry k of layer id's key picked out on the map, or put back. */
  pick: (id: string, k: number) => void;
  /** The map moved from the notes. */
  steer: (how: Steer) => void;
  /** To a card, by its anchor (the notes' clock, a card's name clicked). */
  go: (id: string) => void;
  /** Told when Present mode starts or stops. */
  changed?: (on: boolean) => void;
  /** Not now: the director, or a key typed into a box. */
  busy?: () => boolean;
};

export function presentMode(o: Options) {
  // A story opened in the Story Viewer keeps its ?story=viewer, so the slides draw it too.
  const path = location.pathname + (new URLSearchParams(location.search).get('story') === 'viewer' ? '?story=viewer' : '');
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel(channelOf(path)) : null;
  /** This window is the slides, opened by P from the story (or the notes). */
  const isSlides = window.name === SLIDES;
  let on = false;
  let last = '';
  let poll = 0;

  // The few controls Present mode keeps, in the top right: they show when
  // the mouse moves and fade after a moment, so the projector shows only the
  // story. The card count sits in the bottom right.
  const bar = document.createElement('div');
  bar.className = 'present-bar';
  bar.hidden = true;
  bar.innerHTML =
    '<button type="button" data-p="full" title="Full screen (F)">Full screen</button>' +
    `<button type="button" data-p="exit" title="${isSlides ? 'Close the slides (P)' : 'Leave Present mode (P)'}">${isSlides ? 'Close' : 'Exit'}</button>`;
  const count = document.createElement('div');
  count.className = 'present-count';
  count.hidden = true;
  const blocked = document.createElement('p');
  blocked.className = 'present-blocked';
  blocked.hidden = true;
  blocked.textContent = 'The browser stopped the slides opening in a window of their own. Allow pop-ups for this site, then press P again. Shift+P presents in this window instead.';
  document.body.append(bar, count, blocked);

  let idle = 0;
  const wake = () => {
    if (!on) return;
    document.body.classList.remove('present-idle');
    clearTimeout(idle);
    idle = window.setTimeout(() => !bar.matches(':hover') && document.body.classList.add('present-idle'), 2500);
  };
  addEventListener('mousemove', wake, { passive: true });

  const send = (m: ToNotes) => channel?.postMessage(m);
  /** What's showing, to the notes and the count, whenever it changes. The
   *  story moves in many ways (keys, clicks, closer looks, arcs, the
   *  lightbox, the years), so rather than hook each one, a cheap key is
   *  checked a few times a second while presenting. */
  const tick = (force = false) => {
    const w = o.where();
    if (!force && w === last) return;
    last = w;
    const shot = o.shot();
    count.textContent = shot.at ? `${shot.at} / ${shot.of}` : '';
    send({ kind: 'shot', story: o.name, shot });
  };

  /** This window laid out for the projector, or back as it was. */
  function present(want: boolean) {
    if (want === on) return;
    on = want;
    document.body.classList.toggle('presenting', on);
    bar.hidden = count.hidden = !on;
    blocked.hidden = true;
    // Kept in the address, so a reload (or a link) comes back to it.
    const url = new URL(location.href);
    if (on) url.searchParams.set('present', '');
    else url.searchParams.delete('present');
    history.replaceState(history.state, '', url.toString().replace(/present=(&|$|#)/, 'present$1'));
    clearInterval(poll);
    if (on) {
      last = '';
      tick(true);
      poll = window.setInterval(tick, 250);
      wake();
    } else {
      document.body.classList.remove('present-idle');
      send({ kind: 'gone' });
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
    o.changed?.(on);
    // The map and cards lay themselves out again for the new sizes.
    dispatchEvent(new Event('resize'));
  }
  /** P: the slides in a pop-up, at the card showing, and this window the
   *  presenter's notes. Blocked, it says so and stays as it is. */
  function startPresenting() {
    const w = openSlides(slidesUrl(path, o.here()));
    if (!w) return void (blocked.hidden = false);
    const notes = new URL(o.notesUrl, location.href);
    notes.searchParams.set('story', path);
    location.assign(notes.toString());
  }
  /** Out of Present mode: the slides window closes (the notes say so). */
  function stop() {
    present(false);
    if (isSlides) window.close();
  }
  const fullScreen = () =>
    document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : document.documentElement.requestFullscreen?.().catch(() => {});

  bar.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-p]');
    if (b?.dataset.p === 'full') fullScreen();
    if (b?.dataset.p === 'exit') stop();
  });

  addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || o.busy?.()) return;
    if ((e.target as Element).closest('input, textarea, select, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (k === 'p' && on) stop();
    else if (k === 'p' && e.shiftKey) present(true);
    else if (k === 'p') startPresenting();
    else if (on && k === 'f') fullScreen();
  });

  channel?.addEventListener('message', (e: MessageEvent<ToStory>) => {
    const m = e.data;
    if (m?.kind === 'hello' && on) tick(true);
    // Only while presenting: a notes window left open doesn't drive a story
    // someone is reading.
    if (m?.kind === 'step' && on) o.step(m.dir);
    if (m?.kind === 'pick' && on) o.pick(m.id, m.k);
    if (m?.kind === 'map' && on) o.steer(m.how);
    if (m?.kind === 'go' && on) o.go(m.id);
    // The notes gone back to the story: the slides close (or, presenting in
    // one window, Present mode ends).
    if (m?.kind === 'close' && on) stop();
  });
  addEventListener('pagehide', () => on && send({ kind: 'gone' }));

  if (new URLSearchParams(location.search).has('present')) present(true);
  return { present, on: () => on };
}
