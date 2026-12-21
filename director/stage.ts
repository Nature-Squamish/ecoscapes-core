// In short: The story as readers will see it, in the middle of the director:
// the story page in preview (/director/preview/), drawing the story kept in
// this browser. Words go straight into the one showing; any other change (a
// map, a view, a card) has it drawn again a moment later, a fresh one loaded
// behind and swapped in once its map is in, at the same card and camera, so
// nothing flashes. Its messages (where the reader is, what's wrong, a view
// framed, a pin placed) are handed on. The reader's overview, What's here
// and Help are always put away (tidy). Seen in Story view or Explore view on
// a desktop screen or an iPad's, in Story view on a phone-sized one (phones
// have no other), or as Present mode lays it out.
import { parseStory, type Problem } from '../shared/story/parse';
import { shownOf } from '../shared/story/views';
import { mapsOf, storyShape, type FromPreview } from '../shared/story/preview';

/** Explore view or Story view (simple) on a desktop or an iPad, a phone, or Present mode. */
export type Mode = 'desktop' | 'presentation' | 'simple' | 'phone' | 'ipad' | 'ipad-simple';
/** Story view, on either screen. */
export const isStory = (m: Mode) => m === 'simple' || m === 'phone' || m === 'ipad-simple';
export type Screen = 'desktop' | 'ipad' | 'phone';
export const screenOf = (m: Mode): Screen => (m === 'phone' ? 'phone' : m.startsWith('ipad') ? 'ipad' : 'desktop');
/** The screens, in CSS pixels (a 1920 by 1080 monitor; an iPad, on its side;
 *  an iPhone, upright): the preview's own size, scaled to fit the space.
 *  Present mode takes all of it. */
const SCREENS: Record<Screen, { w: number; h: number }> = { desktop: { w: 1920, h: 1080 }, ipad: { w: 1180, h: 820 }, phone: { w: 390, h: 844 } };

export type Where = { at: number; line: number; cam: string };
export type Hooks = {
  /** The story as it is now, and it kept in this browser for the preview to read. */
  text(): string;
  save(): void;
  /** The step to open a fresh one at, if not where the reader is (-1). */
  wantAt(): number;
  where(m: Where): void;
  problems(list: Problem[]): void;
  key(k: string): void;
  /** Where the preview's player has got to. */
  sound(m: { t: number; d: number; paused: boolean }): void;
  /** The page changed view by its own button. */
  looked(): void;
  view(line: number, text: string): void;
  directing(on: boolean): void;
  pin(at: [number, number], done: boolean): void;
  area(m: { area?: [number, number][]; also?: [number, number][][]; labelAt?: [number, number]; done: boolean }): void;
  /** The view as a picture, or null if it couldn't be made. */
  captured(data: string | null, error?: string): void;
  /** A fresh one is showing: told again what it's in the middle of (framing, a pin, an area). */
  swapped(): void;
  /** Drawing, waiting to, or up to date. */
  state(s: 'drawing' | 'soon' | 'ok'): void;
};

export function createStage(el: HTMLElement, src: string, h: Hooks) {
  let front: HTMLIFrameElement | null = null, back: HTMLIFrameElement | null = null;
  /** Asked to draw again while one was loading: forced (the view changed), or not. */
  let again: boolean | null = null;
  let where: Where = { at: 0, line: 1, cam: '' };
  /** A card's view was just changed: the next one goes to it, not to where the camera is. */
  let freshView = false;
  let drawnShape = '';
  let drawnViews: string[] = [];
  /** What each card's map showed when last drawn or sent. */
  let drawnMaps: string[] = [];
  let mode: Mode = 'desktop';
  /** The iPad and the phone turned the other way up. */
  let turned = false;
  /** The screen's size in the preview, or null in Present mode. */
  const size = () => {
    if (mode === 'presentation') return null;
    const on = screenOf(mode), s = SCREENS[on];
    return turned && on !== 'desktop' ? { w: s.h, h: s.w } : s;
  };
  /** Story view: picked, or all a screen this narrow has (as the page itself has it). */
  const story = () => isStory(mode) || (size()?.w ?? Infinity) <= 900;
  /** The next one drawn plays the words before Part 1, from the first card. */
  let introNext = false;
  const fit = () => {
    const s = size();
    el.classList.toggle('sized', !!s);
    el.classList.toggle('phone', mode === 'phone');
    el.classList.toggle('ipad', screenOf(mode) === 'ipad');
    if (!s) return;
    el.style.setProperty('--screen-w', `${s.w}px`);
    el.style.setProperty('--screen-h', `${s.h}px`);
    el.style.setProperty('--screen-scale', String(Math.min(1, (el.clientHeight - 24) / s.h, (el.clientWidth - 24) / s.w)));
  };
  new ResizeObserver(fit).observe(el);
  /** A step asked for while a fresh one was loading. */
  let queued = -1;
  /** The step just asked for, and when: what the page says on its way there isn't where it got to. */
  let going: { at: number; t: number } | null = null;
  let soon = 0;
  const viewsOf = (text: string) => shownOf(parseStory(text).steps).map((s) => JSON.stringify([s.at, s.pitch, s.bearing, s.centre, s.orbit, s.orbitDir]));
  const send = (m: object, to = front) => to?.contentWindow?.postMessage(m, location.origin);

  /** The words and views put into the one showing, if nothing else changed. */
  function inPlace() {
    const text = h.text();
    if (storyShape(text) !== drawnShape || !front || back) return false;
    h.save();
    const views = viewsOf(text);
    if (views[where.at] !== drawnViews[where.at]) freshView = true;
    drawnViews = views;
    const maps = mapsOf(text), remap = maps[where.at] !== drawnMaps[where.at];
    drawnMaps = maps;
    send({ type: 'words', fly: freshView, remap });
    freshView = false;
    // Where one waited on a redraw turns out to need none, this is the end of it.
    el.classList.remove('refreshing');
    h.state('ok');
    return true;
  }
  /** The story changed: in place, or drawn again in a moment. */
  function changed() {
    if (inPlace()) return;
    h.state('soon');
    clearTimeout(soon);
    soon = window.setTimeout(redraw, 200);
  }
  function redraw(force = false) {
    clearTimeout(soon);
    if (back) return void (again = force || again === true);
    if (!force && inPlace()) return;
    h.save();
    const text = h.text();
    drawnShape = storyShape(text);
    drawnViews = viewsOf(text);
    drawnMaps = mapsOf(text);
    h.state('drawing');
    // Greyed out under "Refreshing…" till the fresh one's in, so it isn't
    // taken for broken while it doesn't answer.
    el.classList.add('refreshing');
    const intro = introNext;
    introNext = false;
    const at = intro ? 0 : h.wantAt();
    const cam = freshView ? '' : where.cam;
    freshView = false;
    const resume = at >= 0 && at !== where.at ? `at=${at}` : `at=${where.at}${cam ? `&cam=${cam}` : ''}`;
    const f = document.createElement('iframe');
    f.title = 'The story, as readers will see it';
    f.src = `${src}?${resume}&tidy${mode === 'presentation' ? '&presenting' : ''}${story() ? '&read' : ''}${intro ? '&intro' : ''}`;
    if (front) f.className = 'next';
    el.append(f);
    back = f;
    window.setTimeout(() => back === f && swap(), 9000);
  }
  function swap() {
    const f = back!;
    back = null;
    const old = front;
    if (old) {
      // Its maps shut down now (Safari is slow to let WebGL go), then it's taken away.
      send({ type: 'bye' }, old);
      window.setTimeout(() => ((old.src = 'about:blank'), old.remove()), 60);
    }
    front = f;
    f.classList.remove('next');
    h.swapped();
    if (queued >= 0) {
      const q = queued;
      queued = -1;
      go(q, true);
    }
    if (again !== null) {
      const force = again || introNext;
      again = null;
      return redraw(force);
    }
    el.classList.remove('refreshing');
    if (!inPlace()) changed();
  }
  /** Drawn afresh for a new view or screen. */
  function switching() {
    if (front || back) redraw(true);
  }
  function go(at: number, force = false) {
    if (at < 0) return;
    if (!front || back) return void (queued = at);
    if (at === where.at && !force) return;
    where = { ...where, at, cam: '' };
    going = { at, t: performance.now() };
    send({ type: 'go', at });
  }
  addEventListener('message', (e: MessageEvent<FromPreview>) => {
    if (e.origin !== location.origin) return;
    const m = e.data;
    if (m.type === 'ready' && e.source === back?.contentWindow) swap();
    if (m.type === 'problems' && (e.source === front?.contentWindow || e.source === back?.contentWindow)) return h.problems(m.problems);
    if (e.source !== front?.contentWindow) return;
    if (m.type === 'where') {
      if (going && m.at !== going.at && performance.now() - going.t < 2000) return;
      going = null;
      where = m;
      h.where(m);
    }
    if (m.type === 'key') h.key(m.key);
    if (m.type === 'sound') h.sound(m);
    if (m.type === 'look' && m.story !== story() && !back && mode !== 'presentation') {
      mode = screenOf(mode) === 'ipad' ? (m.story ? 'ipad-simple' : 'ipad') : m.story ? 'simple' : 'desktop';
      h.looked();
    }
    if (m.type === 'view') h.view(m.line, m.text);
    if (m.type === 'directing') h.directing(m.on);
    if (m.type === 'pin') h.pin(m.at, m.done);
    if (m.type === 'area') h.area(m);
    if (m.type === 'captured' && e.source === front?.contentWindow) h.captured(m.data, m.error);
  });

  return {
    redraw,
    changed,
    go,
    send: (m: object) => send(m),
    where: () => where,
    /** The view on a card was just changed: the camera goes to it. */
    freshView: () => (freshView = true),
    mode: () => mode,
    story,
    /** A fresh one is on its way. */
    loading: () => !!back,
    turned: () => turned,
    /** The iPad or phone turned: drawn afresh, as its new shape has it. */
    turn(on: boolean) {
      if (on === turned) return;
      turned = on;
      if (screenOf(mode) === 'desktop') return;
      fit();
      switching();
    },
    /** How the story is shown: drawn afresh, the page setting itself up for it as it loads. */
    setMode(next: Mode) {
      if (next === mode) return;
      // Story to Explore and back on the same screen: the page does it itself.
      const same = front && !back && !introNext && next !== 'presentation' && mode !== 'presentation' && screenOf(next) === screenOf(mode);
      mode = next;
      fit();
      if (same) send({ type: 'read', on: story() });
      else switching();
    },
    /** Story view's few words before Part 1, played over the first card:
     *  in the next one drawn (queue it), or drawn now. */
    queueIntro: () => (introNext = true),
    showIntro() {
      introNext = true;
      redraw(true);
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
