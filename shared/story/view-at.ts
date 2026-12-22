// In short: A card's extra camera views (view-at: lines): reading one and writing it back.
// A line is  seconds | longitude, latitude, zoom | tilt | turn | orbit | name
// where "-" for the seconds means a view only picked by hand, "orbit" (or
// "orbit a", anticlockwise) turns slowly round the place once there, and it
// and the name can each be left out. The story page, the parser and the Story Director all read it here.

export type ViewAt = {
  /** The second of the card's narration (or of its hold:) the camera goes there; left out, only by hand. */
  from?: number;
  at: [number, number, number];
  pitch: number;
  bearing: number;
  /** Turns slowly once there: 1 clockwise, -1 anticlockwise; left out, holds still. */
  orbit?: 1 | -1;
  name?: string;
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

/** The view due `t` seconds in: the last one whose time has come, by its place in the list; -1 none (the card's own). */
export function viewDue(views: ViewAt[], t: number) {
  let due = -1;
  views.forEach((v, k) => {
    if (v.from !== undefined && v.from <= t && (due < 0 || v.from >= views[due].from!)) due = k;
  });
  return due;
}

/** A card's view-at: lines (as the Director keeps them, one to a line) that can be read. */
export const viewsIn = (text = '') => text.split('\n').flatMap((l) => readViewAt(l) ?? []);

/** Those lines with view `k` (counting the readable ones) changed by `to`,
 *  taken out where it says null, or (k -1) one added at the end. A line that
 *  can't be read is left as written. */
export function editViews(text = '', k: number, to: (v?: ViewAt) => ViewAt | null) {
  const lines = text.split('\n').filter((l) => l.trim());
  const at = k < 0 ? -1 : lines.flatMap((l, n) => (readViewAt(l) ? [n] : []))[k];
  const next = to(at === undefined || at < 0 ? undefined : readViewAt(lines[at])!);
  if (k < 0) next && lines.push(writeViewAt(next));
  else if (at !== undefined) lines.splice(at, 1, ...(next ? [writeViewAt(next)] : []));
  return lines.join('\n') || null;
}
