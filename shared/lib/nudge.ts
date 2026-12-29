// In short: The nudge: once someone has got going in one mode, ask if they'd like the next one.
/** Observe is offered Appreciate, and Appreciate is offered Act; Act nothing.
 *  It goes by what the reader has done, not by the clock:
 *  - on the Map, a new map put on counts 1, a click on the map 1, a layer's
 *    (i) 2. Observe is asked at 4, Appreciate at 8;
 *  - a story read to its end is enough by itself.
 *  And it keeps out of the way: never on a phone, in an embed, over another
 *  card or window, in a page's first 45 seconds (but at a story's end), or
 *  after the guide was put away this visit; once a visit at most; "Not now"
 *  waits two weeks, and twice is for good. Ignored, the card goes by itself.
 *  The card is the guide's (guide.ts). Kept in this browser only. */
import { FIRST, readLevel, setLevel, type Level } from './reader';
import { PHONE } from './phone';
import { pageId, track } from './track';
import type { Ask } from './guide';

type Helper = { nudge(ask: Ask, no: () => void): boolean };
const KEY = 'ecoscapes:nudge';
const HOUR = 60 * 60 * 1000;
const TO: Partial<Record<Level, { next: Level; need: number; title: string; words: string; onMap?: string; yes: string }>> = {
  eagle: { next: 'raven', need: 4, title: 'Ready for a closer look?', words: 'Appreciate lets you explore the maps as you go.', onMap: 'Appreciate gives you more tools to look at these maps in detail.', yes: 'Try Appreciate' },
  raven: { next: 'bear', need: 8, title: 'Ready to dig in?', words: 'Act accordingly adds methods and data, links to share and comments.', yes: 'Try Act' },
};
/** `score`: what's been done at `level`; `asked`: when last asked; `noes`: the "Not now"s, by level. */
type State = { level: Level; score: number; seen: string[]; asked: number; wait: number; noes: Partial<Record<Level, number>> };
const read = (level: Level): State => {
  let s: Partial<State> = {};
  try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* private mode */ }
  const same = s.level === level;
  return { level, score: same ? s.score ?? 0 : 0, seen: same ? s.seen ?? [] : [], asked: s.asked ?? 0, wait: s.wait ?? 0, noes: s.noes ?? {} };
};
const write = (s: State) => {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
};

export function nudger(helper: Helper) {
  const began = Date.now();
  let timer = 0, atEnd = false;
  const level = () => readLevel() ?? FIRST;

  const ask = () => {
    const now = level(), to = TO[now];
    if (!to || matchMedia(PHONE).matches || document.body.classList.contains('embed')) return;
    const s = read(now);
    if ((!atEnd && s.score < to.need) || (s.noes[now] ?? 0) >= 2 || Date.now() < s.wait || Date.now() - s.asked < 4 * HOUR) return;
    // Not yet: too soon on this page, or something else has the reader's eye.
    const early = !atEnd && Date.now() - began < 45_000;
    if (early || document.hidden || document.querySelector('.guide-card, .help-tour, .lp, dialog[open]')) return later(early ? 45_000 - (Date.now() - began) : 20_000);
    const count = (answer: 'shown' | 'yes' | 'no') => track('mode_nudge', { to: to.next, page: pageId(), answer });
    const no = () => {
      count('no');
      const s = read(now);
      write({ ...s, noes: { ...s.noes, [now]: (s.noes[now] ?? 0) + 1 }, wait: Date.now() + 14 * 24 * HOUR });
    };
    const yes = () => (count('yes'), setLevel(to.next));
    const shown = helper.nudge({ title: to.title, words: (pageId() === 'map' && to.onMap) || to.words, acts: [{ label: to.yes, run: yes }, { label: 'Not now', run: no }] }, no);
    if (shown) {
      write({ ...s, asked: Date.now() });
      count('shown');
    }
  };
  const later = (ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(ask, ms);
  };

  return {
    /** Something done: `worth` points, once only for a `what` that has a name. */
    did(worth: number, what?: string) {
      const s = read(level());
      if (what && s.seen.includes(what)) return;
      write({ ...s, score: s.score + worth, seen: what ? [...s.seen, what].slice(-40) : s.seen });
      later(2500);
    },
    /** A story read to its end. */
    finished() {
      atEnd = true;
      later(1500);
    },
  };
}
