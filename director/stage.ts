// In short: The story as readers will see it, in the middle of the director:
// the story page in preview (/director/preview/), drawing the story kept in
// this browser. Words go straight into the one showing; any other change (a
// map, a view, a card) has it drawn again a moment later, a fresh one loaded
// behind and swapped in once its map is in, at the same card and camera, so
// nothing flashes. Its messages (where the reader is, what's wrong, a view
// framed, a pin placed) are handed on. The reader's overview, What's here
// and Help are always put away (tidy); Presenter view lays the cards out as
// Present mode does.
import { parseStory, type Problem } from '../shared/story/parse';
import { shownOf } from '../shared/story/views';
import { storyShape, type FromPreview } from '../shared/story/preview';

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
  area(m: { area?: [number, number][]; labelAt?: [number, number]; done: boolean }): void;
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
  let presenting = false;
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
    const at = h.wantAt();
    const cam = freshView ? '' : where.cam;
    freshView = false;
    const resume = at >= 0 && at !== where.at ? `at=${at}` : `at=${where.at}${cam ? `&cam=${cam}` : ''}`;
    const f = document.createElement('iframe');
    f.title = 'The story, as readers will see it';
    f.src = `${src}?${resume}&tidy${presenting ? '&presenting' : ''}`;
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
    if (again) return void ((again = false), redraw());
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
  });

  return {
    redraw,
    changed,
    go,
    send: (m: object) => send(m),
    where: () => where,
    /** The view on a card was just changed: the camera goes to it. */
    freshView: () => (freshView = true),
    /** The cards as Present mode shows them on a projector. */
    setPresenting(on: boolean) {
      presenting = on;
      send({ type: 'presenting', on });
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
