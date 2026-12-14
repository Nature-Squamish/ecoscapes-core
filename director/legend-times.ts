// In short: Timing a card's legend: highlights in the Story Director. Play the
// card's recording and press a class of its map's key as the voice names it;
// the times are written as the card's legend: line.
import type * as B from './lib/build';
import { esc } from './state';

export type Entry = { name: string; colour: string };
type Time = { name: string; from: number; to: number };
type Ctx = {
  /** The classes of the key of the card's map. */
  entries(c: B.Card): Entry[];
  /** The card's legend: line set, or (null) taken out. */
  write(c: B.Card, value: string | null): void;
};

// The same reading as shared/story/parse.ts.
const EACH = /\s*(.+?)\s+(\d+)\s*-\s*(\d+)(?:\s*,|\s+|$)/gy;
const read = (v = ''): Time[] => [...v.trim().matchAll(EACH)].map((m) => ({ name: m[1], from: Number(m[2]), to: Number(m[3]) }));
const same = (a: string, b: string) => a.replace(/[_\s]+/g, ' ').toLowerCase() === b.replace(/[_\s]+/g, ' ').toLowerCase();
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>';

export function createLegendTimes(o: Ctx) {
  const sound = typeof Audio === 'undefined' ? null : new Audio();
  let src = '';
  /** A highlight begun and not yet ended. */
  let open: { name: string; from: number } | null = null;
  let card: B.Card | null = null;

  const now = () => Math.floor(sound?.currentTime ?? 0);
  function tick() {
    const box = document.querySelector<HTMLElement>('.lt');
    if (!box || !sound) return;
    const d = sound.duration || 0;
    box.querySelector('[data-nar="lt-play"]')!.textContent = sound.paused ? 'Play' : 'Pause';
    const seek = box.querySelector<HTMLInputElement>('[data-lt="seek"]')!;
    seek.max = String(d || 1);
    seek.value = String(sound.currentTime);
    box.querySelector('.lt-now')!.textContent = `${now()} of ${Math.ceil(d)} s`;
  }
  const save = (times: Time[]) => {
    if (!card) return;
    times.sort((a, b) => a.from - b.from);
    o.write(card, times.map((t) => `${t.name} ${t.from}-${t.to}`).join(', ') || null);
  };
  /** The highlight begun, ended at `at` seconds. */
  function close(at: number) {
    if (!open || !card) return;
    const done = { name: open.name, from: open.from, to: Math.max(at, open.from + 1) };
    open = null;
    save([...read(card.set.legend), done]);
  }
  for (const e of ['play', 'pause', 'timeupdate', 'seeked', 'loadedmetadata']) sound?.addEventListener(e, tick);
  sound?.addEventListener('ended', () => (close(Math.ceil(sound.duration)), tick()));

  /** The panel under the card's narration, '' where its map has no key. */
  function html(c: B.Card, clip: string) {
    const entries = o.entries(c);
    if (!entries.length || !sound) return '';
    // Another card: its own recording, nothing left half done.
    if (src !== clip) (sound.pause(), (src = clip), (sound.src = clip), (open = null));
    card = c;
    const colour = (name: string) => entries.find((e) => same(e.name, name))?.colour;
    const rows = read(c.set.legend).map((t, i) =>
      `<li><i style="background:${esc(colour(t.name) ?? 'transparent')}"></i><span>${esc(t.name)}${colour(t.name) ? '' : ' <em>(not in this map’s key)</em>'}</span>` +
      `<input type="number" min="0" data-lt="from" data-i="${i}" value="${t.from}" aria-label="${esc(t.name)} from, seconds" /> to ` +
      `<input type="number" min="1" data-lt="to" data-i="${i}" value="${t.to}" aria-label="${esc(t.name)} to, seconds" />` +
      `<button type="button" data-nar="lt-del" data-i="${i}" aria-label="Remove ${esc(t.name)}">${CROSS}</button></li>`).join('');
    setTimeout(tick);
    return '<div class="lt"><h4>Highlight the legend</h4>' +
      '<p>Play, then press a class as the voice names it. Press the next one to switch, or the same one again to stop.</p>' +
      '<div class="lt-bar"><button type="button" class="pill sm" data-nar="lt-play">Play</button>' +
      '<input type="range" data-lt="seek" min="0" max="1" step="0.1" value="0" aria-label="Where in the recording" /><b class="lt-now">0 s</b></div>' +
      '<div class="lt-chips">' + entries.map((e) =>
        `<button type="button" data-nar="lt-mark" data-name="${esc(e.name)}" aria-pressed="${open?.name === e.name}"><i style="background:${esc(e.colour)}"></i>${esc(e.name)}</button>`).join('') + '</div>' +
      (open ? `<p class="lt-open">${esc(open.name)} from ${open.from} s…</p>` : '') +
      (rows ? `<ul>${rows}</ul><button type="button" class="pill sm" data-nar="lt-clear">Clear all</button>` : '') + '</div>';
  }

  /** A press in the panel; true if it was one of these, so the form is redrawn. */
  function click(b: HTMLElement) {
    const act = b.dataset.nar!;
    if (!sound || !act.startsWith('lt-') || !card) return false;
    if (act === 'lt-play') (sound.paused ? void sound.play() : sound.pause());
    else if (act === 'lt-mark') {
      const name = b.dataset.name!, was = open?.name, at = now();
      const next = was === name ? null : { name, from: at };
      if (was) close(at);
      open = next;
      document.querySelectorAll<HTMLElement>('.lt-chips button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.name === open?.name)));
      let line = document.querySelector<HTMLElement>('.lt-open');
      if (!open) line?.remove();
      else {
        if (!line) document.querySelector('.lt-chips')?.after((line = Object.assign(document.createElement('p'), { className: 'lt-open' })));
        line!.textContent = `${open.name} from ${open.from} s…`;
      }
    } else if (act === 'lt-del') save(read(card.set.legend).filter((_, i) => i !== Number(b.dataset.i)));
    else if (act === 'lt-clear') ((open = null), save([]));
    return true;
  }

  /** A time typed, or the recording dragged along. */
  function input(t: HTMLInputElement, done: boolean) {
    const what = t.dataset.lt;
    if (!sound || !what || !card) return;
    if (what === 'seek') return void (sound.currentTime = Number(t.value));
    if (!done) return;
    const times = read(card.set.legend), x = times[Number(t.dataset.i)], n = Math.round(Number(t.value));
    if (!x || !Number.isFinite(n) || n < 0) return;
    x[what as 'from' | 'to'] = n;
    if (x.to <= x.from) x.to = x.from + 1;
    save(times);
  }

  return { html, click, input, stop: () => sound?.pause() };
}
