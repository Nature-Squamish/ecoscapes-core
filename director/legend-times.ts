// In short: Timing a card's legend: highlights and years in the Story Director.
// Play the card's recording and press a class of its map's key, or a year, as
// the voice names it; the times are written as the card's legend: and
// years-at: lines.
import type * as B from './lib/build';
import { esc } from './state';

export type Entry = { name: string; colour: string };
/** The card's line a time is written on. */
export type Line = 'legend' | 'years-at';
type Time = { name: string; from: number; to: number };
type Ctx = {
  /** The classes of the key of the card's map. */
  entries(c: B.Card): Entry[];
  /** The years its map can be held at, none if it has no run of them. */
  years(c: B.Card): number[];
  /** One of the card's lines set, or (null) taken out. */
  write(c: B.Card, key: Line, value: string | null): void;
};

// The same reading as shared/story/parse.ts.
const EACH = /\s*(.+?)\s+(\d+)\s*-\s*(\d+)(?:\s*,|\s+|$)/gy;
const read = (v = ''): Time[] => [...v.trim().matchAll(EACH)].map((m) => ({ name: m[1], from: Number(m[2]), to: Number(m[3]) }));
const same = (a: string, b: string) => a.replace(/[_\s]+/g, ' ').toLowerCase() === b.replace(/[_\s]+/g, ' ').toLowerCase();
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>';

export function createLegendTimes(o: Ctx) {
  const sound = typeof Audio === 'undefined' ? null : new Audio();
  let src = '';
  /** What's begun and not yet ended: one of each line at most. */
  let open: Partial<Record<Line, { name: string; from: number }>> = {};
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
  const save = (line: Line, times: Time[]) => {
    if (!card) return;
    times.sort((a, b) => a.from - b.from);
    o.write(card, line, times.map((t) => `${t.name} ${t.from}-${t.to}`).join(', ') || null);
  };
  /** The one begun on a line, ended at `at` seconds. */
  function close(line: Line, at: number) {
    const was = open[line];
    if (!was || !card) return;
    delete open[line];
    save(line, [...read(card.set[line]), { name: was.name, from: was.from, to: Math.max(at, was.from + 1) }]);
  }
  for (const e of ['play', 'pause', 'timeupdate', 'seeked', 'loadedmetadata']) sound?.addEventListener(e, tick);
  sound?.addEventListener('ended', () => {
    for (const line of Object.keys(open) as Line[]) close(line, Math.ceil(sound.duration));
    tick();
  });

  const begun = () => Object.values(open).map((x) => `${x.name} from ${x.from} s…`).join(' ');

  /** The panel under the card's narration, '' where its map has no key or years. */
  function html(c: B.Card, clip: string) {
    const entries = o.entries(c), years = o.years(c);
    if ((!entries.length && !years.length) || !sound) return '';
    // Another card: its own recording, nothing left half done.
    if (src !== clip) (sound.pause(), (src = clip), (sound.src = clip), (open = {}));
    card = c;
    const colour = (name: string) => entries.find((e) => same(e.name, name))?.colour;
    const rows = (line: Line) => read(c.set[line]).map((t, i) => {
      const known = line === 'legend' ? colour(t.name) !== undefined : years.includes(Number(t.name));
      const where = `data-line="${line}" data-i="${i}"`;
      return `<li><i style="background:${esc(colour(t.name) ?? 'transparent')}"></i><span>${esc(t.name)}${known ? '' : ` <em>(not in this map’s ${line === 'legend' ? 'key' : 'years'})</em>`}</span>` +
        `<input type="number" min="0" data-lt="from" ${where} value="${t.from}" aria-label="${esc(t.name)} from, seconds" /> to ` +
        `<input type="number" min="1" data-lt="to" ${where} value="${t.to}" aria-label="${esc(t.name)} to, seconds" />` +
        `<button type="button" data-nar="lt-del" ${where} aria-label="Remove ${esc(t.name)}">${CROSS}</button></li>`;
    }).join('');
    const chip = (line: Line, name: string, dot = '') =>
      `<button type="button" data-nar="lt-mark" data-line="${line}" data-name="${esc(name)}" aria-pressed="${open[line]?.name === name}">${dot && `<i style="background:${esc(dot)}"></i>`}${esc(name)}</button>`;
    const listed = rows('legend') + rows('years-at');
    setTimeout(tick);
    return `<div class="lt"><h4>Highlight the ${[entries.length ? 'legend' : '', years.length ? 'years' : ''].filter(Boolean).join(' and ')}</h4>` +
      `<p>Play, then press one as the voice names it. Press the next to switch, or the same one again to stop.${years.length ? ' Between the years you time, the map plays through them.' : ''}</p>` +
      '<div class="lt-bar"><button type="button" class="pill sm" data-nar="lt-play">Play</button>' +
      '<input type="range" data-lt="seek" min="0" max="1" step="0.1" value="0" aria-label="Where in the recording" /><b class="lt-now">0 s</b></div>' +
      (entries.length ? `<div class="lt-chips">${entries.map((e) => chip('legend', e.name, e.colour)).join('')}</div>` : '') +
      (years.length ? `<div class="lt-chips">${years.map((y) => chip('years-at', String(y))).join('')}</div>` : '') +
      (begun() ? `<p class="lt-open">${esc(begun())}</p>` : '') +
      (listed ? `<ul>${listed}</ul><button type="button" class="pill sm" data-nar="lt-clear">Clear all</button>` : '') + '</div>';
  }

  /** A press in the panel; true if it was one of these, so the form is redrawn. */
  function click(b: HTMLElement) {
    const act = b.dataset.nar!, line = b.dataset.line as Line;
    if (!sound || !act.startsWith('lt-') || !card) return false;
    if (act === 'lt-play') (sound.paused ? void sound.play() : sound.pause());
    else if (act === 'lt-mark') {
      const name = b.dataset.name!, was = open[line]?.name, at = now();
      if (was) close(line, at);
      if (was !== name) open[line] = { name, from: at };
      document.querySelectorAll<HTMLElement>('.lt-chips button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.name === open[x.dataset.line as Line]?.name)));
      let said = document.querySelector<HTMLElement>('.lt-open');
      if (!begun()) said?.remove();
      else {
        if (!said) [...document.querySelectorAll('.lt-chips')].at(-1)?.after((said = Object.assign(document.createElement('p'), { className: 'lt-open' })));
        said!.textContent = begun();
      }
    } else if (act === 'lt-del') save(line, read(card.set[line]).filter((_, i) => i !== Number(b.dataset.i)));
    else if (act === 'lt-clear') {
      open = {};
      for (const l of ['legend', 'years-at'] as const) if (card.set[l]) save(l, []);
    }
    return true;
  }

  /** A time typed, or the recording dragged along. */
  function input(t: HTMLInputElement, done: boolean) {
    const what = t.dataset.lt;
    if (!sound || !what || !card) return;
    if (what === 'seek') return void (sound.currentTime = Number(t.value));
    if (!done) return;
    const line = t.dataset.line as Line;
    const times = read(card.set[line]), x = times[Number(t.dataset.i)], n = Math.round(Number(t.value));
    if (!x || !Number.isFinite(n) || n < 0) return;
    x[what as 'from' | 'to'] = n;
    if (x.to <= x.from) x.to = x.from + 1;
    save(line, times);
  }

  return { html, click, input, stop: () => sound?.pause() };
}
