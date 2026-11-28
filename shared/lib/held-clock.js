// In short: A clock that can be stopped, for filming a page a frame at a time.
// Put in place (inline, before any module runs) on a page opened with
// ?render&clock: Date, performance.now, requestAnimationFrame, setTimeout and
// setInterval all run on it. It keeps up with real time until hold() is
// called; from then on time moves only by runFor(ms). The Story Director's
// Export to Mobile uses it (director/film.ts), as render-story.mjs uses
// Playwright's page.clock. Plain JS, read as text and inlined
// (portal/HomePage.astro).
(() => {
  if (!/[?&]clock\b/.test(location.search)) return;
  const real = {
    now: performance.now.bind(performance),
    raf: requestAnimationFrame.bind(window),
    setTimeout: setTimeout.bind(window),
    Date,
  };
  const start = real.now(), dateStart = real.Date.now();
  /** Milliseconds since the page opened, on this clock. */
  let t = 0;
  let held = false;
  let nextId = 1;
  /** Waiting to run: { id, at, fn, args, every (interval ms), frame (an animation frame) }. */
  const queue = new Map();
  const FRAME = 1000 / 60;
  let nextFrame = FRAME;

  function add(fn, delay, args, every, frame) {
    const id = nextId++;
    queue.set(id, { id, at: frame ? Math.max(nextFrame, t) : t + Math.max(0, Number(delay) || 0), fn, args, every, frame });
    return id;
  }
  const clear = (id) => void queue.delete(id);
  /** Everything due by `to`, in order; animation frames together, at each frame's turn. */
  function runTo(to) {
    for (let guard = 0; guard < 100000; guard++) {
      let first = null;
      for (const q of queue.values()) if (q.at <= to && (!first || q.at < first.at || (q.at === first.at && q.id < first.id))) first = q;
      if (!first) break;
      t = Math.max(t, first.at);
      if (first.frame) {
        const due = [...queue.values()].filter((q) => q.frame && q.at <= t);
        for (const q of due) queue.delete(q.id);
        nextFrame = t + FRAME;
        const stamp = t;
        for (const q of due) try { q.fn(stamp); } catch (e) { console.error(e); }
        continue;
      }
      if (first.every != null) first.at += Math.max(1, first.every);
      else queue.delete(first.id);
      try {
        if (typeof first.fn === 'function') first.fn(...(first.args ?? []));
      } catch (e) {
        console.error(e);
      }
    }
    t = Math.max(t, to);
  }
  // Keeping up with real time until held.
  const follow = () => {
    if (held) return;
    runTo(real.now() - start);
    real.raf(follow);
  };
  real.raf(follow);
  // A tab in the background gets no animation frames: still keep going.
  const nudge = () => {
    if (held) return;
    runTo(real.now() - start);
    real.setTimeout(nudge, 100);
  };
  real.setTimeout(nudge, 100);

  performance.now = () => t;
  window.requestAnimationFrame = (fn) => add(fn, 0, null, null, true);
  window.cancelAnimationFrame = clear;
  window.setTimeout = (fn, delay, ...args) => add(fn, delay, args, null, false);
  window.clearTimeout = clear;
  window.setInterval = (fn, delay, ...args) => add(fn, delay, args, Number(delay) || 0, false);
  window.clearInterval = clear;
  class HeldDate extends real.Date {
    constructor(...a) {
      a.length ? super(...a) : super(dateStart + t);
    }
    static now() {
      return Math.floor(dateStart + t);
    }
  }
  window.Date = HeldDate;

  window.__clock = {
    /** Time stops where it is. */
    hold() {
      held = true;
    },
    /** Time moved on by ms, everything due run as it comes. */
    runFor(ms) {
      runTo(t + ms);
    },
    now: () => t,
  };
})();
