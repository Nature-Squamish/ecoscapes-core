// In short: The story as readers will see it, in the middle of the director:
// the story page in preview (/director/preview/), drawing the story kept in
// this browser. Words go straight into the one showing; any other change (a
// map, a view, a card) has it drawn again a moment later, a fresh one loaded
// behind and swapped in once its map is in, at the same card and camera, so
// nothing flashes. Its messages (where the reader is, what's wrong, a view
// framed, a pin placed) are handed on. The reader's overview, What's here
// and Help are always put away (tidy). It can also be seen as Present mode
// lays it out, or in Story view, on a laptop-sized or a phone-sized screen.
import { parseStory, type Problem } from '../shared/story/parse';
import { shownOf } from '../shared/story/views';
import { storyShape, type FromPreview } from '../shared/story/preview';

export type Mode = 'desktop' | 'presentation' | 'simple' | 'phone';
/** Story view's screens, in CSS pixels (a laptop; an iPhone, upright): the
 *  preview's own size there, scaled to fit the space. */
const SCREENS: Partial<Record<Mode, { w: number; h: number }>> = { simple: { w: 1440, h: 900 }, phone: { w: 390, h: 844 } };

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
  let front: HTMLIFrameElement | null = null, back: HTMLIFrameElement | null = null, again = false;
  let where: Where = { at: 0, line: 1, cam: '' };
  /** A card's view was just changed: the next one goes to it, not to where the camera is. */
  let freshView = false;
  let drawnShape = '';
  let drawnViews: string[] = [];
  let mode: Mode = 'desktop';
  const simple = () => mode === 'simple' || mode === 'phone';
  /** The next one drawn plays the words before Part 1, from the first card. */
  let introNext = false;
  const fit = () => {
    const s = SCREENS[mode];
    el.classList.toggle('sized', !!s);
    el.classList.toggle('phone', mode === 'phone');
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
    send({ type: 'words', fly: freshView });
    freshView = false;
    h.state('ok');
    return true;
  }
  /** The story changed: in place, or drawn again in a moment. */
  function changed() {
    if (inPlace()) return;
    h.state('soon');
    clearTimeout(soon);
    soon = window.setTimeout(redraw, 500);
  }
  function redraw(force = false) {
    clearTimeout(soon);
    if (back) return void (again = true);
    if (!force && inPlace()) return;
    h.save();
    const text = h.text();
    drawnShape = storyShape(text);
    drawnViews = viewsOf(text);
    h.state('drawing');
    const intro = introNext;
    introNext = false;
    const at = intro ? 0 : h.wantAt();
    const cam = freshView ? '' : where.cam;
    freshView = false;
    const resume = at >= 0 && at !== where.at ? `at=${at}` : `at=${where.at}${cam ? `&cam=${cam}` : ''}`;
    const f = document.createElement('iframe');
    f.title = 'The story, as readers will see it';
    f.src = `${src}?${resume}&tidy${mode === 'presentation' ? '&presenting' : ''}${simple() ? '&read' : ''}${intro ? '&intro' : ''}`;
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
    if (again) return void ((again = false), redraw(introNext));
    if (!inPlace()) changed();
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
    /** How the story is shown. Story view is drawn afresh: the page sets it up as it loads. */
    setMode(next: Mode) {
      const was = mode;
      mode = next;
      fit();
      if (!front && !back) return;
      if (simple() || was === 'simple' || was === 'phone') {
        if (next !== was) redraw(true);
      } else send({ type: 'presenting', on: mode === 'presentation' });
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
