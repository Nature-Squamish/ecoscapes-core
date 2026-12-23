// In short: The Story Director's timeline, under the preview: one clock for
// everything a card does as it's read. Its views are markers; its map's whole
// layers, key highlights and years are bars, dragged to when they come on and
// go off. + Add puts something on at the playhead. The times are written in
// the card's view-at:, layers-at:, legend: and years-at: lines. A card with no
// recording has a clock instead, as long as the time it's held for (hold:).
import type * as B from './lib/build';
import { editViews, viewsIn } from '../shared/story/view-at';
import { esc } from './state';

export type Entry = { name: string; colour: string; layer: string };
/** The card's line a time is written on. */
export type Line = 'legend' | 'years-at' | 'layers-at';
type Time = { name: string; from: number; to: number; op?: number; only?: boolean };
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
  /** The card as the file has it now; null if it's gone. */
  now(c: B.Card): B.Card | null;
  /** Anything still being typed in the card panel, written first. */
  settle(): void;
  note(html: string): void;
  /** One of the card's lines set, or (null) taken out. */
  write(c: B.Card, key: Line | 'hold' | 'view-at' | 'flyover', value: string | null): void;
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
const EACH = /\s*(.+?)\s+(\d+)\s*-\s*(\d+)(?:\s*@\s*(\d*\.?\d+))?(\s+only(?=\s|,|$))?(?:\s*,|\s+|$)/gy;
const read = (v = ''): Time[] => [...v.trim().matchAll(EACH)].map((m) => ({ name: m[1], from: Number(m[2]), to: Number(m[3]), ...(m[4] ? { op: Number(m[4]) } : {}), ...(m[5] ? { only: true } : {}) }));
const same = (a: string, b: string) => a.replace(/[_\s]+/g, ' ').toLowerCase() === b.replace(/[_\s]+/g, ' ').toLowerCase();
const isOn = (v?: string) => /^(yes|on|true)$/i.test(v?.trim() ?? '');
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
  /** The bar or view marker picked, whose times and choices show under the timeline. */
  let picked: { line: Line | 'view'; i: number } | null = null;
  /** The bar being dragged: the timeline isn't placed again under it. */
  let dragging = false;
  /** The card as it was last drawn, to tell when it needs drawing again. */
  let drawnAs = '';
  const asDrawn = (c: B.Card) => JSON.stringify([c.name, c.num, c.set, c.map]);

  /** The card worked on, as the file has it now (never as it was when the
   *  timeline was drawn: its words and settings may have changed since). */
  function cur() {
    const c = card && o.now(card);
    if (c) card = c;
    return c;
  }
  /** The same before a change is written, anything being typed written first.
   *  `of` is the card a drag began on, should another be drawn meanwhile. */
  function fresh(of = card) {
    if (!of) return null;
    o.settle();
    const c = o.now(of);
    if (!c) o.note('That card has changed or gone, so nothing was changed. Pick it again.');
    return c;
  }

  const length = () => (Number.isFinite(sound.duration) ? Math.ceil(sound.duration) : 0);
  /** The timeline's length: the recording's, or (not yet known) the last time set. */
  const span = () => {
    const c = cur();
    return length() || Math.max(10, ...LINES.flatMap((l) => read(c?.set[l]).map((t) => t.to)), ...viewsIn(c?.set['view-at']).map((v) => v.from ?? 0));
  };
  const pc = (s: number) => `${Math.min(100, (s / span()) * 100)}%`;
  /** A bar put where its times say, and said under its row. */
  function place(bar: HTMLElement, from: number, to: number) {
    bar.style.left = pc(from);
    bar.style.width = `calc(${pc(to)} - ${pc(from)})`;
    for (const h of bar.querySelectorAll<HTMLElement>('[data-edge]')) h.setAttribute('aria-valuenow', String(h.dataset.edge === 'from' ? from : to));
    if (picked?.line === bar.dataset.line && picked?.i === Number(bar.dataset.i)) {
      const said = bar.closest('.lt')?.querySelector('[data-said]');
      if (said) said.textContent = `${from}–${to} s`;
    }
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
    const c = cur();
    if (dragging || !c) return;
    const views = viewsIn(c.set['view-at']);
    for (const m of box.querySelectorAll<HTMLElement>('.lt-mark')) m.style.left = pc(views[Number(m.dataset.k)]?.from ?? 0);
    const way = box.querySelector<HTMLElement>('.lt-way'), froms = views.flatMap((v) => v.from ?? []);
    if (way && froms.length) (way.style.left = pc(Math.min(...froms))), (way.style.width = `calc(${pc(Math.max(...froms))} - ${pc(Math.min(...froms))})`);
    for (const bar of box.querySelectorAll<HTMLElement>('.lt-bar-on')) {
      const t = read(c.set[bar.dataset.line as Line])[Number(bar.dataset.i)];
      if (t) place(bar, t.from, t.to);
    }
  }
  /** A line written, on the card `fresh` gave. */
  const save = (c: B.Card, line: Line, times: Time[]) => {
    times.sort((a, b) => a.from - b.from);
    o.write(c, line, times.map((t) => `${t.name} ${t.from}-${t.to}${t.op === undefined ? '' : `@${t.op}`}${t.only ? ' only' : ''}`).join(', ') || null);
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
    const c = bar && cur();
    if (!bar || !c || e.button) return;
    e.preventDefault();
    const line = bar.dataset.line as Line, i = Number(bar.dataset.i), times = read(c.set[line]);
    const edge = t.closest<HTMLElement>('[data-edge]')?.dataset.edge;
    const each = bar.parentElement!.getBoundingClientRect().width / span();
    let now = times[i] && { from: times[i].from, to: times[i].to };
    if (!now) return;
    pick({ line, i });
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
      const was = times[i];
      if (now.from === was.from && now.to === was.to) return;
      // The same bar, found in the lines as they are now.
      const on = fresh(c);
      if (!on) return;
      const latest = read(on.set[line]), at = latest.find((t) => t.name === was.name && t.from === was.from && t.to === was.to);
      if (!at) return o.note('That bar changed while it was being dragged, so it was left as it is.');
      Object.assign(at, now);
      save(on, line, latest);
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
    const bar = h.closest<HTMLElement>('.lt-bar-on')!, line = bar.dataset.line as Line, i = Number(bar.dataset.i);
    const c = fresh(), times = read(c?.set[line]);
    if (!c || !times[i]) return;
    Object.assign(times[i], moved(times, i, h.dataset.edge, by));
    save(c, line, times);
    document.querySelector<HTMLElement>(`.lt-bar-on[data-line="${line}"][data-i="${i}"] [data-edge="${h.dataset.edge}"]`)?.focus();
  });

  /** View k timed to a second (or, with none, left to be picked by hand). */
  function timeView(k: number, from: number | undefined, of = card) {
    const c = fresh(of);
    if (!c) return;
    o.write(c, 'view-at', editViews(c.set['view-at'], k, (v) => {
      if (!v) return null;
      const { from: _was, ...rest } = v;
      return from === undefined ? rest : { from: Math.max(0, Math.min(Math.max(0, span() - 1), Math.round(from))), ...rest };
    }));
  }
  /** A view's marker dragged to its second, caught by the playhead as a bar's end is. */
  if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => {
    const m = (e.target as Element).closest?.<HTMLElement>('.lt-mark');
    const c = m && cur();
    if (!m || !c || e.button) return;
    e.preventDefault();
    const k = Number(m.dataset.k), was = viewsIn(c.set['view-at'])[k]?.from;
    if (was === undefined) return;
    pick({ line: 'view', i: k });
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
      if (now === was) return;
      // Only if that view is still where it was picked up from.
      const on = o.now(c);
      if (on && viewsIn(on.set['view-at'])[k]?.from !== was) return o.note('That view changed while it was being dragged, so it was left as it is.');
      timeView(k, now, c);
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
    const k = Number(m.dataset.k), from = viewsIn(cur()?.set['view-at'])[k]?.from;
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
  const player = (clipSrc: string, more: string) =>
    '<div class="lt-bar"><div><button type="button" class="pill sm" data-nar="lt-play">Play</button><b class="lt-now">0 s</b></div>' +
    `<input type="range" data-lt="seek" min="0" max="1" step="0.1" value="0" aria-label="${clipSrc ? 'Where in the recording' : 'Where in the card’s time'}" />${more}</div>`;

  /** The layer a class of the key belongs to. */
  const layerOf = (c: B.Card, name: string) => o.entries(c).find((e) => same(e.name, name))?.layer;

  /** Another bar for `name`: in the first free stretch from where the clock is, else from the start. */
  function add(line: Line, name: string) {
    const c = fresh();
    if (!c) return;
    const times = read(c.set[line]), mine = times.filter((t) => same(t.name, name)), end = span();
    const free = (a: number) => !mine.some((t) => a >= t.from && a < t.to) && a < end;
    const secs = Array.from({ length: end }, (_, k) => k);
    const from = [...secs.slice(Math.floor(sound.currentTime)), ...secs].find(free);
    if (from === undefined) return;
    const next = Math.min(end, ...mine.filter((t) => t.from > from).map((t) => t.from));
    // A whole layer comes on and stays; a highlight, a few seconds.
    const layer = layerOf(c, name), only = line === 'legend' && times.some((t) => t.only && layerOf(c, t.name) === layer);
    const bar: Time = { name, from, to: line === 'layers-at' ? next : Math.min(next, from + 4), ...(only ? { only } : {}) };
    // Picked, where it will be once they're written in order.
    picked = { line, i: [...times, bar].sort((a, b) => a.from - b.from).indexOf(bar) };
    save(c, line, [...times, bar]);
  }

  /** A layer's, class's or year's name as the timeline says it, and its colour. */
  function named(c: B.Card, line: Line, name: string) {
    const layer = line === 'layers-at' ? o.layers(c).find((l) => l.id === name) : undefined;
    const colour = o.entries(c).find((e) => same(e.name, name))?.colour;
    const known = line === 'layers-at' ? !!layer : line === 'legend' ? colour !== undefined : o.years(c).includes(Number(name));
    return { shown: layer?.name ?? name, colour: colour ?? '#8ab4f8', known };
  }
  const viewName = (c: B.Card, k: number) => viewsIn(c.set['view-at'])[k]?.name || `View ${k + 2}`;
  /** What can be done with the bar or marker picked. */
  function foot() {
    const c = cur();
    if (!c || !picked) return '';
    const { line, i } = picked;
    if (line === 'view') {
      const v = viewsIn(c.set['view-at'])[i];
      if (v?.from === undefined) return '';
      return `<b>${esc(viewName(c, i))}</b><span>${v.from} s</span><button type="button" class="pill sm" data-nar="lt-view-off" data-k="${i}">Take off the timeline</button>`;
    }
    const times = read(c.set[line]), t = times[i];
    if (!t) return '';
    const opacity = line !== 'layers-at' ? '' : `<label>Opacity <select data-lt="op" data-i="${i}"><option value="">As on the map</option>` +
      [...new Set([...SOLID, ...(t.op === undefined ? [] : [t.op])])].sort((a, b) => b - a).map((v) => `<option value="${v}"${v === t.op ? ' selected' : ''}>${Math.round(v * 100)}%</option>`).join('') + '</select></label>';
    const rest = line !== 'legend' ? '' : `<label>Before and after <select data-lt="only" data-i="${i}"><option value="">Show the whole layer</option><option value="only"${t.only ? ' selected' : ''}>Hide the layer</option></select></label>`;
    return `<b>${esc(named(c, line, t.name).shown)}</b><span data-said>${t.from}–${t.to} s</span>${opacity}${rest}<button type="button" class="pill sm" data-nar="lt-del" data-line="${line}" data-i="${i}">Remove</button>`;
  }
  function pick(p: typeof picked) {
    picked = p;
    const box = document.querySelector('.lt');
    if (!box) return;
    box.querySelector('.lt-foot')!.innerHTML = foot();
    for (const el of box.querySelectorAll<HTMLElement>('.lt-bar-on, .lt-mark'))
      el.classList.toggle('on', el.classList.contains('lt-mark') ? p?.line === 'view' && p.i === Number(el.dataset.k) : p?.line === el.dataset.line && p?.i === Number(el.dataset.i));
  }
  if (typeof document !== 'undefined') document.addEventListener('focusin', (e) => {
    const el = (e.target as Element).closest?.<HTMLElement>('.lt-h, .lt-mark');
    if (!el) return;
    const bar = el.closest<HTMLElement>('.lt-bar-on');
    pick(bar ? { line: bar.dataset.line as Line, i: Number(bar.dataset.i) } : { line: 'view', i: Number(el.dataset.k) });
  });
  /** The + Add list shut by a press anywhere else, or Escape. */
  const shut = () => {
    const menu = document.querySelector<HTMLElement>('.lt-menu');
    if (menu) menu.hidden = true;
    document.querySelector('[data-nar="lt-menu"]')?.setAttribute('aria-expanded', 'false');
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', (e) => (e.target as Element).closest?.('.lt-menu, [data-nar="lt-menu"]') || shut());
    document.addEventListener('keydown', (e) => e.key === 'Escape' && shut());
  }

  /** The timeline for a card, '' where there's nothing on it to time.
   *  `clipSrc` is its recording; with none, `held` seconds is the time it's held for. */
  function html(c: B.Card, clipSrc: string, held = 0) {
    const entries = o.entries(c), years = o.years(c), layers = o.layers(c), list = viewsIn(c.set['view-at']);
    if ((!entries.length && !years.length && !layers.length && !list.length) || (!clipSrc && !(held > 0))) return '';
    if (card && (card.name !== c.name || card.num !== c.num)) picked = null;
    take(c, clipSrc, held);
    drawnAs = asDrawn(c);
    const row = (label: string, track: string, extra = '', end = '') => `<li class="lt-row"${extra}><div class="lt-name">${label}</div><div class="lt-track">${track}</div>${end}</li>`;
    const on = (line: Line | 'view', i: number) => (picked?.line === line && picked.i === i ? ' on' : '');
    const marks = list.map((v, k) => v.from === undefined ? '' :
      `<span class="lt-mark${on('view', k)}" data-k="${k}" role="slider" tabindex="0" title="${esc(viewName(c, k))}" aria-label="${esc(viewName(c, k))} comes on, seconds" aria-valuemin="0" aria-valuenow="${v.from}" style="left:${pc(v.from)}">${k + 2}</span>`).join('');
    // Flown over in one go (flyover:), offered once there are two to fly between.
    const flown = isOn(c.set.flyover), froms = list.flatMap((v) => v.from ?? []);
    const fly = froms.length > 1 || flown ? `<button type="button" class="lt-fly" data-nar="lt-fly" aria-pressed="${flown}" title="${flown ? 'Flying smoothly through the views, first to last. Press to go to each in turn instead.' : 'Fly smoothly through the views, first to last, instead of going to each in turn.'}">Flyover</button>` : '';
    const way = flown && froms.length > 1 ? `<span class="lt-way" style="left:${pc(Math.min(...froms))};width:calc(${pc(Math.max(...froms))} - ${pc(Math.min(...froms))})"></span>` : '';
    const rows = (line: Line) => {
      const times = read(c.set[line]);
      return [...new Set(times.map((t) => t.name))].map((name) => {
        const { shown, colour, known } = named(c, line, name);
        const end = (edge: 'from' | 'to', at: number) =>
          `<span class="lt-h" data-edge="${edge}" role="slider" tabindex="0" aria-label="${esc(shown)} ${edge === 'from' ? 'comes on' : 'goes off'}, seconds" aria-valuemin="0" aria-valuenow="${at}"></span>`;
        const bars = times.flatMap((t, i) => (t.name !== name ? [] : [`<div class="lt-bar-on${on(line, i)}" data-line="${line}" data-i="${i}" title="${t.from}–${t.to} s" style="left:${pc(t.from)};width:calc(${pc(t.to)} - ${pc(t.from)})">${end('from', t.from)}${end('to', t.to)}</div>`])).join('');
        return row(`<i></i><span title="${esc(shown)}">${esc(shown)}${known ? '' : ' <em>(not on this map)</em>'}</span>` +
          `<button type="button" data-nar="lt-drop" data-line="${line}" data-name="${esc(name)}" title="Take it off the timeline" aria-label="Take ${esc(shown)} off the timeline">${CROSS}</button>`, bars, ` style="--k:${esc(colour)}"`);
      }).join('');
    };
    const chip = (act: string, attrs: string, label: string, dot = '') => `<button type="button" data-nar="${act}" ${attrs}>${dot && `<i style="background:${esc(dot)}"></i>`}${esc(label)}</button>`;
    const group = (title: string, chips: string) => (chips ? `<h4>${title}</h4><div class="lt-chips">${chips}</div>` : '');
    const listed = (list.length ? row('<span>Views</span>', way + marks, '', fly) : '') + rows('layers-at') + rows('legend') + rows('years-at');
    const choices =
      group('Move to a view', list.map((v, k) => (v.from === undefined ? chip('lt-view-set', `data-k="${k}"`, viewName(c, k)) : '')).join('')) +
      group('Show a layer', layers.map((l) => chip('lt-add', `data-line="layers-at" data-name="${esc(l.id)}"`, l.name)).join('')) +
      group('Highlight in the key', entries.map((e) => chip('lt-add', `data-line="legend" data-name="${esc(e.name)}"`, e.name, e.colour)).join('')) +
      group('Hold a year', years.map((y) => chip('lt-add', `data-line="years-at" data-name="${y}"`, String(y))).join(''));
    setTimeout(tick);
    return `<div class="lt">${player(clipSrc, choices ? '<button type="button" class="pill sm gold" data-nar="lt-menu" aria-expanded="false">+ Add</button>' : '')}` +
      (listed ? `<ul>${listed}</ul>` : '') +
      `<div class="lt-foot">${foot()}</div>` +
      (choices ? `<div class="lt-menu" hidden><p>Added where the playhead is.</p>${choices}${LINES.some((l) => c.set[l]) ? '<button type="button" class="pill sm" data-nar="lt-clear">Clear all bars</button>' : ''}</div>` : '') + '</div>';
  }

  /** A press in the timeline; true if it was one of these. */
  function click(b: HTMLElement) {
    const act = b.dataset.nar!, line = b.dataset.line as Line;
    if (!act.startsWith('lt-') || !card) return false;
    if (act === 'lt-menu') {
      const menu = document.querySelector<HTMLElement>('.lt-menu')!;
      menu.hidden = !menu.hidden;
      b.setAttribute('aria-expanded', String(!menu.hidden));
      return true;
    }
    if (act === 'lt-play') return ((sound.paused ? sound.play() : sound.pause()), true);
    shut();
    const k = Number(b.dataset.k), i = Number(b.dataset.i);
    if (act === 'lt-view-set') ((picked = { line: 'view', i: k }), timeView(k, Math.floor(sound.currentTime)));
    else if (act === 'lt-fly') {
      const c = fresh();
      if (c) o.write(c, 'flyover', isOn(c.set.flyover) ? null : 'yes');
    } else if (act === 'lt-view-off') ((picked = null), timeView(k, undefined));
    else if (act === 'lt-add') add(line, b.dataset.name!);
    else if (act === 'lt-drop' || act === 'lt-del') {
      picked = null;
      const c = fresh();
      if (c) save(c, line, read(c.set[line]).filter((t, n) => (act === 'lt-drop' ? t.name !== b.dataset.name : n !== i)));
    } else if (act === 'lt-clear') {
      picked = null;
      // The card again for each line: the one before has just been taken out.
      for (const l of LINES) {
        const c = fresh();
        if (c?.set[l]) save(c, l, []);
      }
    }
    return true;
  }

  /** The recording dragged along. */
  function input(t: HTMLInputElement) {
    if (t.dataset.lt === 'seek') sound.currentTime = Number(t.value);
    if (t.dataset.lt === 'only' && card) {
      const c = fresh(), times = read(c?.set.legend), at = times[Number(t.dataset.i)];
      if (!c || !at) return;
      // The layer's, so the same for every bar of its key.
      for (const x of times) if (x === at || layerOf(c, x.name) === layerOf(c, at.name)) x.only = t.value === 'only';
      return save(c, 'legend', times);
    }
    if (t.dataset.lt !== 'op' || !card) return;
    const c = fresh(), times = read(c?.set['layers-at']), at = times[Number(t.dataset.i)];
    if (!c || !at || String(at.op ?? '') === t.value) return;
    at.op = t.value === '' ? undefined : Number(t.value);
    save(c, 'layers-at', times);
  }

  return { html, click, input, heard: (m: Heard) => sound.heard(m), stop: () => sound.pause(), dragging: () => dragging, shows: (c: B.Card) => drawnAs === asDrawn(c) };
}
