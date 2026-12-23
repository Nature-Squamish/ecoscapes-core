// In short: A card's extra camera views (view-at: lines): reading one and writing it back.
// A line is  seconds | longitude, latitude, zoom | tilt | turn | orbit | name
// where "-" for the seconds means a view only picked by hand, "orbit" (or
// "orbit a", anticlockwise) turns slowly round the place once there, and it
// and the name can each be left out. Under a view's line may go what it shows there:
//   view-pin: longitude, latitude      a pin on the map while the view is up
//   view-card: a few words             a small card pinned to it
//   view-photo: file.jpg               the card's photo
//   view-size: large                   that photo, and its card, shown bigger
// The story page, the parser and the Story Director all read it here.

export type ViewAt = {
  /** The second of the card's narration (or of its hold:) the camera goes there; left out, only by hand. */
  from?: number;
  at: [number, number, number];
  pitch: number;
  bearing: number;
  /** Turns slowly once there: 1 clockwise, -1 anticlockwise; left out, holds still. */
  orbit?: 1 | -1;
  name?: string;
  /** A pin shown on the map while this view is up. */
  pin?: [number, number];
  /** Its card's words and photo, pinned there: as written, and as the parser reads them for the page. */
  card?: string;
  photo?: string;
  /** The card wider and its photo taller; left out, the usual small card. */
  size?: 'large';
};

/** The orbit part of a line; "orbit no" only keeps a view named like one from being read as one. */
const ORBIT = /^orbit(?:\s+(c|cw|clockwise|a|acw|anticlockwise|no))?$/i;

export const VIEW_AT_WANTS = '"view-at:" wants seconds (or -), then the place, tilt, turn and a name, like: view-at: 8 | -123.15, 49.7, 13 | 55 | -30 | Estuary';

export function readViewAt(v: string): ViewAt | null {
  const [when = '', place = '', tilt = '', turn = '', ...rest] = v.split('|').map((x) => x.trim());
  const at = place.split(',').map((x) => Number(x.trim()));
  if (at.length !== 3 || !at.every(Number.isFinite)) return null;
  const from = when === '-' || !when ? undefined : Number(when);
  const pitch = tilt ? Number(tilt) : 45, bearing = turn ? Number(turn) : 0;
  if ((from !== undefined && !(Number.isFinite(from) && from >= 0)) || !Number.isFinite(pitch) || !Number.isFinite(bearing)) return null;
  const orbit = ORBIT.exec(rest[0] ?? '');
  if (orbit) rest.shift();
  const way = (orbit?.[1] ?? '').toLowerCase();
  const name = rest.join('|').trim();
  return { ...(from !== undefined ? { from } : {}), at: at as [number, number, number], pitch: Math.max(0, Math.min(75, pitch)), bearing, ...(orbit && way !== 'no' ? { orbit: way.startsWith('a') ? -1 as const : 1 as const } : {}), ...(name ? { name } : {}) };
}

export const writeViewAt = (v: ViewAt) => {
  const name = v.name?.trim();
  const orbit = v.orbit ? [v.orbit < 0 ? 'orbit a' : 'orbit'] : name && ORBIT.test(name) ? ['orbit no'] : [];
  return [v.from ?? '-', v.at.join(', '), v.pitch, v.bearing, ...orbit, ...(name ? [name] : [])].join(' | ');
};

/** A view timed this early (seconds) is where its card opens. */
const OPENS = 1;
/** The view a card opens on in place of its own (its first timed one, if that comes at
 *  its very start), by its place in the list; -1 none. The map goes straight there,
 *  rather than to the card's own view and off again a second later. */
export function openerOf(views: ViewAt[]) {
  let first = -1;
  views.forEach((v, k) => {
    // Two at the same second: the later one, as viewDue has it.
    if (v.from !== undefined && v.from <= OPENS && (first < 0 || v.from <= views[first].from!)) first = k;
  });
  return first;
}

/** The view due `t` seconds in: the last one whose time has come, by its place in the list; before any has, the one it opens on (-1 the card's own). */
export function viewDue(views: ViewAt[], t: number) {
  let due = openerOf(views);
  views.forEach((v, k) => {
    if (v.from !== undefined && v.from <= t && (due < 0 || v.from >= views[due].from!)) due = k;
  });
  return due;
}

/** What can go under a view's line. */
export const VIEW_EXTRAS = ['view-pin', 'view-card', 'view-photo', 'view-size'] as const;
const EXTRA = /^(view-pin|view-card|view-photo|view-size):\s*(.*)$/;

export function readPin(v: string): [number, number] | null {
  const p = v.split(',').map((x) => Number(x.trim()));
  return p.length === 2 && v.trim() && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90 ? [p[0], p[1]] : null;
}
/** One of those lines added to the view above it; false if it can't be read. */
export function addExtra(view: ViewAt, key: string, v: string) {
  if (key === 'view-pin') {
    const pin = readPin(v);
    if (pin) view.pin = pin;
    return !!pin;
  }
  if (key === 'view-size') {
    const size = v.toLowerCase();
    if (size === 'large') view.size = 'large';
    else delete view.size;
    return size === 'large' || size === 'normal';
  }
  if (key === 'view-card') view.card = v;
  else view.photo = v;
  return !!v;
}

/** A card's views as the Director keeps them: one string, a view's line as it
 *  is written after view-at:, its other lines whole under it. Split into a
 *  view apiece, each with its lines. */
function blocks(text: string) {
  const out: { view: ViewAt | null; lines: string[] }[] = [];
  for (const l of text.split('\n').filter((x) => x.trim())) {
    if (EXTRA.test(l) && out.length) out.at(-1)!.lines.push(l);
    else out.push({ view: readViewAt(l), lines: [l] });
  }
  for (const b of out)
    if (b.view)
      for (const l of b.lines.slice(1)) {
        const [, key, v] = EXTRA.exec(l)!;
        addExtra(b.view, key, v.trim());
      }
  return out;
}
const linesOf = (v: ViewAt) => [writeViewAt(v), ...(v.pin ? [`view-pin: ${v.pin.join(', ')}`] : []), ...(v.card?.trim() ? [`view-card: ${v.card.replace(/\s+/g, ' ').trim()}`] : []), ...(v.photo ? [`view-photo: ${v.photo}`] : []), ...(v.photo && v.size ? [`view-size: ${v.size}`] : [])];

/** The views in those lines that can be read. */
export const viewsIn = (text = '') => blocks(text).flatMap((b) => b.view ?? []);

/** Those lines with view `from` moved to place `to` (both counting the readable
 *  ones), its other lines with it. */
export function moveView(text = '', from: number, to: number) {
  const all = blocks(text), read = all.filter((x) => x.view);
  const b = read[from], at = read[to];
  if (b && at && b !== at) {
    const i = all.indexOf(at);
    all.splice(all.indexOf(b), 1);
    all.splice(i, 0, b);
  }
  return all.flatMap((x) => x.lines).join('\n') || null;
}

/** Those lines with view `k` (counting the readable ones) changed by `to`,
 *  taken out where it says null, or (k -1) one added at the end. A view that
 *  can't be read is left as written. */
export function editViews(text = '', k: number, to: (v?: ViewAt) => ViewAt | null) {
  const all = blocks(text);
  const b = k < 0 ? undefined : all.filter((x) => x.view)[k];
  const next = to(b?.view ?? undefined);
  if (k < 0) next && all.push({ view: next, lines: linesOf(next) });
  else if (b) all.splice(all.indexOf(b), 1, ...(next ? [{ view: next, lines: linesOf(next) }] : []));
  return all.flatMap((x) => x.lines).join('\n') || null;
}
