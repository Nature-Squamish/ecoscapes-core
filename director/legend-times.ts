// In short: Timing a card's legend: highlights and years in the Story Director.
// Pick a class of its map's key, or a year, and it gets a row on a timeline as
// long as the card's recording: drag the ends of its bar to when it comes on
// and goes off, or add more bars. The times are written as the card's legend:
// and years-at: lines. A card with no recording has a clock instead, as long
// as the time it's held for (hold:), and is timed the same way.
import type * as B from './lib/build';
import { editViews, viewsIn } from '../shared/story/view-at';
import { esc } from './state';

export type Entry = { name: string; colour: string };
/** The card's line a time is written on. */
export type Line = 'legend' | 'years-at' | 'layers-at';
type Time = { name: string; from: number; to: number; op?: number };
/** What the preview's player is asked to do, and what it says it's doing. */
export type Drive = 'play' | 'pause' | 'seek' | 'state';
export type Heard = { t: number; d: number; paused: boolean };
type Ctx = {
  /** The classes of the key of the card's map. */
  entries(c: B.Card): Entry[];
  /** The years its map can be held at, none if it has no run of them. */
  years(c: B.Card): number[];
  /** The layers of the card's map, each by id. */
  layers(c: B.Card): { id: string; name: string }[];
  /** One of the card's lines set, or (null) taken out. */
  write(c: B.Card, key: Line | 'hold' | 'view-at', value: string | null): void;
  /** The preview's player told what to do. */
  sound(act: Drive, t?: number): void;
};

/** The preview's own player, worked from here: the card's recording (or, with
 *  none, the silence it's held for) heard and seen in the preview, and where
 *  it has got to shown on the timeline. */
class Remote extends EventTarget {
  paused = true;
  duration = 0;
  private at = 0;
  private tell: (act: Drive, t?: number) => void;
  constructor(tell: (act: Drive, t?: number) => void) {
    super();
    this.tell = tell;
  }
  get currentTime() {
    return this.at;
  }
  set currentTime(v: number) {
    this.at = Math.max(0, this.duration ? Math.min(v, this.duration) : v);
    this.tell('seek', this.at);
    this.changed();
  }
  play() {
    this.tell('play');
  }
  pause() {
    this.tell('pause');
  }
  heard({ t, d, paused }: Heard) {
    (this.at = t), (this.duration = d || this.duration), (this.paused = paused);
    this.changed();
  }
  /** Another card: nothing known until the preview says. */
  reset(held: number) {
    (this.at = 0), (this.duration = held), (this.paused = true);
    this.tell('state');
  }
  private changed() {
    this.dispatchEvent(new Event('change'));
  }
}

// The same reading as shared/story/parse.ts.
const EACH = /\s*(.+?)\s+(\d+)\s*-\s*(\d+)(?:\s*@\s*(\d*\.?\d+))?(?:\s*,|\s+|$)/gy;
const read = (v = ''): Time[] => [...v.trim().matchAll(EACH)].map((m) => ({ name: m[1], from: Number(m[2]), to: Number(m[3]), ...(m[4] ? { op: Number(m[4]) } : {}) }));
const same = (a: string, b: string) => a.replace(/[_\s]+/g, ' ').toLowerCase() === b.replace(/[_\s]+/g, ' ').toLowerCase();
const LINES: Line[] = ['legend', 'years-at', 'layers-at'];
/** How solid a whole layer can be while its bar is on. */
const SOLID = [1, 0.75, 0.5, 0.25];
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>';
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>';

export function createLegendTimes(o: Ctx) {
  const sound = new Remote(o.sound);
  /** The recording (or held card) the panel is timing. */
  let src = '';
  let card: B.Card | null = null;
  /** The bar being dragged: the timeline isn't placed again under it. */
  let dragging = false;

  const length = () => (Number.isFinite(sound.duration) ? Math.ceil(sound.duration) : 0);
  /** The timeline's length: the recording's, or (not yet known) the last time set. */
  const span = () => length() || Math.max(10, ...LINES.flatMap((l) => read(card?.set[l]).map((t) => t.to)), ...viewsIn(card?.set['view-at']).map((v) => v.from ?? 0));
  const pc = (s: number) => `${Math.min(100, (s / span()) * 100)}%`;
  /** A bar put where its times say, and said under its row. */
  function place(bar: HTMLElement, from: number, to: number) {
    bar.style.left = pc(from);
    bar.style.width = `calc(${pc(to)} - ${pc(from)})`;
    for (const h of bar.querySelectorAll<HTMLElement>('[data-edge]')) h.setAttribute('aria-valuenow', String(h.dataset.edge === 'from' ? from : to));
    const said = bar.closest('.lt-row')?.querySelector(`[data-said="${bar.dataset.i}"]`);
    if (said) said.textContent = `${from}–${to} s`;
  }
  function tick() {
    const box = document.querySelector<HTMLElement>('.lt');
    if (!box) return;
    const d = sound.duration || 0;
    box.querySelector('[data-nar="lt-play"]')!.textContent = sound.paused ? 'Play' : 'Pause';
    const seek = box.querySelector<HTMLInputElement>('[data-lt="seek"]')!;
    seek.max = String(d || 1);
    seek.value = String(sound.currentTime);
    box.querySelector('.lt-now')!.textContent = `${Math.floor(sound.currentTime)} of ${Math.ceil(d)} s`;
    box.style.setProperty('--head', pc(sound.currentTime));
    if (dragging || !card) return;
    const views = viewsIn(card.set['view-at']);
    for (const m of box.querySelectorAll<HTMLElement>('.lt-mark')) m.style.left = pc(views[Number(m.dataset.k)]?.from ?? 0);
    for (const bar of box.querySelectorAll<HTMLElement>('.lt-bar-on')) {
      const t = read(card.set[bar.dataset.line as Line])[Number(bar.dataset.i)];
      if (t) place(bar, t.from, t.to);
    }
  }
  const save = (line: Line, times: Time[]) => {
    if (!card) return;
    times.sort((a, b) => a.from - b.from);
    o.write(card, line, times.map((t) => `${t.name} ${t.from}-${t.to}${t.op === undefined ? '' : `@${t.op}`}`).join(', ') || null);
  };
  sound.addEventListener('change', tick);

  /** Room for bar `i` of a line to move in: between its neighbours of the same name. */
  function room(times: Time[], i: number) {
    const mine = times[i], others = times.filter((t, k) => k !== i && same(t.name, mine.name));
    return {
      low: Math.max(0, ...others.filter((t) => t.from < mine.from).map((t) => t.to)),
      high: Math.min(span(), ...others.filter((t) => t.from >= mine.from).map((t) => t.from)),
    };
  }
  /** Bar `i` moved by `by` seconds: one end of it, or (no edge) all of it. */
  function moved(times: Time[], i: number, edge: string | undefined, by: number) {
    const { from, to } = times[i], { low, high } = room(times, i);
    const hold = (v: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, v)));
    if (edge === 'from') return { from: hold(from + by, low, to - 1), to };
    if (edge === 'to') return { from, to: hold(to + by, from + 1, high) };
    const at = hold(from + by, low, high - (to - from));
    return { from: at, to: at + (to - from) };
  }
  /** A bar, or one of its ends, dragged; written when it's let go. */
  if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => {
    const t = e.target as Element, bar = t.closest?.<HTMLElement>('.lt-bar-on');
    if (!bar || !card || e.button) return;
    e.preventDefault();
    const line = bar.dataset.line as Line, i = Number(bar.dataset.i), times = read(card.set[line]);
    const edge = t.closest<HTMLElement>('[data-edge]')?.dataset.edge;
    const each = bar.parentElement!.getBoundingClientRect().width / span();
    let now = times[i] && { from: times[i].from, to: times[i].to };
    if (!now) return;
    dragging = true;
    const move = (m: PointerEvent) => {
      let by = (m.clientX - e.clientX) / each;
      // Caught by the playhead, so a time is set by pausing there and dragging to it.
      const head = Math.floor(sound.currentTime), was = edge === 'to' ? times[i].to : times[i].from;
      // (Its handle sits just inside the bar's end, hence the reach.)
      if (head > 0 && Math.abs(was + by - head) * each < 14) by = head - was;
      now = moved(times, i, edge, by);
      place(bar, now.from, now.to);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      dragging = false;
      if (now.from === times[i].from && now.to === times[i].to) return;
      Object.assign(times[i], now);
      save(line, times);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  });
  /** The same with the arrow keys, an end at a time. */
  if (typeof document !== 'undefined') document.addEventListener('keydown', (e) => {
    const h = (e.target as Element).closest?.<HTMLElement>('.lt-bar-on [data-edge]');
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!h || !by || !card) return;
    e.preventDefault();
    e.stopPropagation();
    const bar = h.closest<HTMLElement>('.lt-bar-on')!, line = bar.dataset.line as Line, i = Number(bar.dataset.i), times = read(card.set[line]);
    Object.assign(times[i], moved(times, i, h.dataset.edge, by));
    save(line, times);
    document.querySelector<HTMLElement>(`.lt-bar-on[data-line="${line}"][data-i="${i}"] [data-edge="${h.dataset.edge}"]`)?.focus();
  });

  /** View k timed to a second (or, with none, left to be picked by hand). */
  function timeView(k: number, from: number | undefined) {
    if (!card) return;
    o.write(card, 'view-at', editViews(card.set['view-at'], k, (v) => {
      if (!v) return null;
      const { from: _was, ...rest } = v;
      return from === undefined ? rest : { from: Math.max(0, Math.min(Math.max(0, span() - 1), Math.round(from))), ...rest };
    }));
  }
  /** A view's marker dragged to its second, caught by the playhead as a bar's end is. */
  if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => {
    const m = (e.target as Element).closest?.<HTMLElement>('.lt-mark');
    if (!m || !card || e.button) return;
    e.preventDefault();
    const k = Number(m.dataset.k), was = viewsIn(card.set['view-at'])[k]?.from;
    if (was === undefined) return;
    const each = m.parentElement!.getBoundingClientRect().width / span();
    let now = was;
    dragging = true;
    const move = (p: PointerEvent) => {
      let by = (p.clientX - e.clientX) / each;
      const head = Math.floor(sound.currentTime);
      if (Math.abs(was + by - head) * each < 14) by = head - was;
      now = Math.round(Math.max(0, Math.min(span() - 1, was + by)));
      m.style.left = pc(now);
      m.setAttribute('aria-valuenow', String(now));
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      dragging = false;
      if (now !== was) timeView(k, now);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  });
  if (typeof document !== 'undefined') document.addEventListener('keydown', (e) => {
    const m = (e.target as Element).closest?.<HTMLElement>('.lt-mark');
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!m || !by || !card) return;
    e.preventDefault();
    e.stopPropagation();
    const k = Number(m.dataset.k), from = viewsIn(card.set['view-at'])[k]?.from;
    if (from === undefined) return;
    timeView(k, from + by);
    document.querySelector<HTMLElement>(`.lt-mark[data-k="${k}"]`)?.focus();
  });

  /** The card whose clock the panel works: its recording's, or its held time's. */
  function take(c: B.Card, clipSrc: string, held: number) {
    card = c;
    const key = `${c.name}|${c.num}|${clipSrc || held}`;
    if (src === key) return;
    src = key;
    sound.reset(clipSrc ? 0 : held);
  }
  const player = (clipSrc: string) =>
    '<div class="lt-bar"><button type="button" class="pill sm" data-nar="lt-play">Play</button>' +
    `<input type="range" data-lt="seek" min="0" max="1" step="0.1" value="0" aria-label="${clipSrc ? 'Where in the recording' : 'Where in the card’s time'}" /><b class="lt-now">0 s</b></div>`;

  /** On the View tab: when the camera goes to each of the card's extra views. */
  function views(c: B.Card, clipSrc: string, held = 0) {
    const list = viewsIn(c.set['view-at']);
    if (!list.length || (!clipSrc && !(held > 0))) return '';
    take(c, clipSrc, held);
    const rows = list.map((v, k) => {
      const name = esc(`${k + 2}${v.name ? ` ${v.name}` : ''}`);
      return `<li class="lt-row"><div class="lt-name"><span>${name}</span>` +
        (v.from === undefined
          ? `<button type="button" class="lt-text" data-nar="lt-view-set" data-k="${k}">Set to playhead</button></div>`
          : `<b>${v.from} s</b><button type="button" data-nar="lt-view-off" data-k="${k}" title="Only pick it by hand" aria-label="Take the time off view ${k + 2}">${CROSS}</button></div>` +
            `<div class="lt-track"><span class="lt-mark" data-k="${k}" role="slider" tabindex="0" aria-label="View ${k + 2} comes on, seconds" aria-valuemin="0" aria-valuenow="${v.from}" style="left:${pc(v.from)}"></span></div>`) +
        '</li>';
    }).join('');
    setTimeout(tick);
    return `<div class="lt"><h4>When the camera moves</h4>${player(clipSrc)}<ul>${rows}</ul>` +
      '<p>Play, pause where you want a view to come on, then press <b>Set to playhead</b>. Drag its marker to adjust. Views with no time are only picked by hand.</p></div>';
  }

  /** Another bar for `name`: in the first free stretch from where the clock is, else from the start. */
  function add(line: Line, name: string) {
    if (!card) return;
    const times = read(card.set[line]), mine = times.filter((t) => same(t.name, name)), end = span();
    const free = (a: number) => !mine.some((t) => a >= t.from && a < t.to) && a < end;
    const secs = Array.from({ length: end }, (_, k) => k);
    const from = [...secs.slice(Math.floor(sound.currentTime)), ...secs].find(free);
    if (from === undefined) return;
    const next = Math.min(end, ...mine.filter((t) => t.from > from).map((t) => t.from));
    // A whole layer comes on and stays; a highlight, a few seconds.
    save(line, [...times, { name, from, to: line === 'layers-at' ? next : Math.min(next, from + 4) }]);
  }

  /** The panel under the card's narration, '' where its map has no key or years.
   *  `clipSrc` is its recording; with none, `held` seconds is the time it's held for. */
  function html(c: B.Card, clipSrc: string, held = 0) {
    const entries = o.entries(c), years = o.years(c), layers = o.layers(c);
    if ((!entries.length && !years.length && !layers.length) || (!clipSrc && !(held > 0))) return '';
    take(c, clipSrc, held);
    /** How solid the layer is while that bar is on; left alone, as the map has it. */
    const solid = (t: Time & { i: number }) =>
      `<select data-lt="op" data-i="${t.i}" aria-label="Opacity from ${t.from} to ${t.to} seconds"><option value="">As on the map</option>` +
      [...new Set([...SOLID, ...(t.op === undefined ? [] : [t.op])])].sort((a, b) => b - a).map((v) => `<option value="${v}"${v === t.op ? ' selected' : ''}>${Math.round(v * 100)}%</option>`).join('') + '</select>';
    const colour = (name: string) => entries.find((e) => same(e.name, name))?.colour;
    /** A row for each name timed on a line. */
    const rows = (line: Line) => {
      const times = read(c.set[line]);
      return [...new Set(times.map((t) => t.name))].map((name) => {
        const layer = line === 'layers-at' ? layers.find((l) => l.id === name) : undefined;
        const known = line === 'layers-at' ? !!layer : line === 'legend' ? colour(name) !== undefined : years.includes(Number(name));
        const shown = layer?.name ?? name;
        const mine = times.flatMap((t, i) => (t.name === name ? [{ ...t, i }] : []));
        const where = `data-line="${line}" data-name="${esc(name)}"`;
        const end = (edge: 'from' | 'to', at: number) =>
          `<span class="lt-h" data-edge="${edge}" role="slider" tabindex="0" aria-label="${esc(shown)} ${edge === 'from' ? 'comes on' : 'goes off'}, seconds" aria-valuemin="0" aria-valuenow="${at}"></span>`;
        return `<li class="lt-row" style="--k:${esc(colour(name) ?? '#8ab4f8')}"><div class="lt-name"><i></i><span>${esc(shown)}${known ? '' : ` <em>(not in this map’s ${line === 'legend' ? 'key' : line === 'years-at' ? 'years' : 'layers'})</em>`}</span>` +
          `<button type="button" data-nar="lt-add" ${where} title="Add another time" aria-label="Add another time for ${esc(shown)}">${PLUS}</button>` +
          `<button type="button" data-nar="lt-drop" ${where} title="Take it off the timeline" aria-label="Take ${esc(shown)} off the timeline">${CROSS}</button></div>` +
          '<div class="lt-track">' +
          mine.map((t) => `<div class="lt-bar-on" data-line="${line}" data-i="${t.i}" style="left:${pc(t.from)};width:calc(${pc(t.to)} - ${pc(t.from)})">${end('from', t.from)}${end('to', t.to)}</div>`).join('') +
          '</div><div class="lt-times">' +
          mine.map((t) => `<span><b data-said="${t.i}">${t.from}–${t.to} s</b>${line === 'layers-at' ? solid(t) : ''}${mine.length > 1 ? `<button type="button" data-nar="lt-del" data-line="${line}" data-i="${t.i}" aria-label="Remove ${t.from} to ${t.to} seconds">${CROSS}</button>` : ''}</span>`).join('') +
          '</div></li>';
      }).join('');
    };
    const chip = (line: Line, name: string, dot = '', label = name) =>
      read(c.set[line]).some((t) => same(t.name, name)) ? '' :
      `<button type="button" data-nar="lt-add" data-line="${line}" data-name="${esc(name)}">${dot && `<i style="background:${esc(dot)}"></i>`}${esc(label)}</button>`;
    const chips = entries.map((e) => chip('legend', e.name, e.colour)).join('') + years.map((y) => chip('years-at', String(y))).join('');
    const whole = layers.map((l) => chip('layers-at', l.id, '', l.name)).join('');
    const listed = rows('layers-at') + rows('legend') + rows('years-at');
    setTimeout(tick);
    return `<div class="lt"><h4>Time the map</h4>` +
      player(clipSrc) +
      (listed ? `<ul>${listed}</ul>` : '') +
      (chips ? `<p>Pick what to highlight, then drag the ends of its bar.${years.length ? ' Between the years you time, the map plays through them.' : ''}</p><div class="lt-chips">${chips}</div>` : '') +
      (whole ? `<p>Or pick a whole layer to show only during its bar: it stays hidden until then.</p><div class="lt-chips">${whole}</div>` : '') +
      (listed ? '<button type="button" class="pill sm" data-nar="lt-clear">Clear all</button>' : '') + '</div>';
  }

  /** A press in the panel; true if it was one of these, so the form is redrawn. */
  function click(b: HTMLElement) {
    const act = b.dataset.nar!, line = b.dataset.line as Line;
    if (!act.startsWith('lt-') || !card) return false;
    if (act === 'lt-play') (sound.paused ? sound.play() : sound.pause());
    else if (act === 'lt-view-set') timeView(Number(b.dataset.k), Math.floor(sound.currentTime));
    else if (act === 'lt-view-off') timeView(Number(b.dataset.k), undefined);
    else if (act === 'lt-add') add(line, b.dataset.name!);
    else if (act === 'lt-drop') save(line, read(card.set[line]).filter((t) => t.name !== b.dataset.name));
    else if (act === 'lt-del') save(line, read(card.set[line]).filter((_, i) => i !== Number(b.dataset.i)));
    else if (act === 'lt-clear') for (const l of LINES) if (card.set[l]) save(l, []);
    return true;
  }

  /** The recording dragged along. */
  function input(t: HTMLInputElement) {
    if (t.dataset.lt === 'seek') sound.currentTime = Number(t.value);
    if (t.dataset.lt !== 'op' || !card) return;
    const times = read(card.set['layers-at']), at = times[Number(t.dataset.i)];
    if (!at || String(at.op ?? '') === t.value) return;
    at.op = t.value === '' ? undefined : Number(t.value);
    save('layers-at', times);
  }

  return { html, views, click, input, heard: (m: Heard) => sound.heard(m), stop: () => sound.pause() };
}
