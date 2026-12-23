// In short: The camera's way through a card's timed views (view-at:) when it
// flies over them (flyover: yes) rather than going to each in turn: one smooth
// path, at each view as its second comes, setting off from the first and
// stopping at the last. The story page (portal/story-page.ts) flies it.
import type { ViewAt } from './view-at';

/** Where the camera is: the middle as Mercator x and y (0 to 1), and the rest in degrees. */
export type Aim = { x: number; y: number; zoom: number; pitch: number; bearing: number };
const PARTS = ['x', 'y', 'zoom', 'pitch', 'bearing'] as const;

/** How long the flight to the first view takes, seconds, before the way on from it. */
const TO_FIRST = 1.8;

const shotOf = (v: ViewAt): Aim => {
  const [lng, lat, zoom] = v.at;
  return { x: (lng + 180) / 360, y: (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2, zoom, pitch: v.pitch, bearing: v.bearing };
};
export const placeOf = (s: Aim): [number, number] => [s.x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * s.y))) * 180) / Math.PI];

/** `to`, the way round that's nearest `from`. */
export const nearest = (from: number, to: number) => from + ((((to - from + 180) % 360) + 360) % 360) - 180;

export type Flyover = {
  /** The second the first view comes up; the one the camera leaves it; the one it stops at the last. */
  first: number;
  leaves: number;
  ends: number;
  at(t: number): Aim;
  /** The views flown through, in order: their places, longitude and latitude. */
  stops: [number, number][];
  /** The height of the way `t` seconds in, given the ground's at each of `stops`: from one
   *  to the next as smoothly as the rest, whatever mountains lie between. */
  height(t: number, grounds: number[]): number;
};

/** The way through the views that have a time; null with fewer than two of them. */
export function flyover(views: ViewAt[]): Flyover | null {
  const timed = new Map<number, ViewAt>();
  // Two at the same second: the later one, as viewDue has it.
  for (const v of views) if (v.from !== undefined) timed.set(v.from, v);
  const stops = [...timed].sort((a, b) => a[0] - b[0]);
  if (stops.length < 2) return null;
  const first = stops[0][0], leaves = first + Math.min(TO_FIRST, (stops[1][0] - first) / 2);
  const ts = [leaves, ...stops.slice(1).map(([t]) => t)], shots = stops.map(([, v]) => shotOf(v));
  shots.forEach((s, k) => k && (s.bearing = nearest(shots[k - 1].bearing, s.bearing)));
  // Each part's speed at each view: none at the ends, and between them never so
  // much that it swings past a view and back (Fritsch and Butland's).
  const speedsOf = (vs: number[]) => vs.map((v, k) => {
    if (!k || k === vs.length - 1) return 0;
    const before = ts[k] - ts[k - 1], after = ts[k + 1] - ts[k];
    const a = (v - vs[k - 1]) / before, b = (vs[k + 1] - v) / after;
    if (a * b <= 0) return 0;
    const wa = 2 * after + before, wb = after + 2 * before;
    return (wa + wb) / (wa / a + wb / b);
  });
  /** One part of the shots, `t` seconds in. */
  const along = (t: number, vs: number[], speeds: number[]) => {
    const now = Math.max(ts[0], Math.min(ts.at(-1)!, t));
    const k = Math.max(0, Math.min(ts.length - 2, ts.findLastIndex((x) => x <= now)));
    const long = ts[k + 1] - ts[k], u = (now - ts[k]) / long, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * vs[k] + (u3 - 2 * u2 + u) * long * speeds[k] + (3 * u2 - 2 * u3) * vs[k + 1] + (u3 - u2) * long * speeds[k + 1];
  };
  const lines = PARTS.map((p) => shots.map((s) => s[p])), speeds = lines.map(speedsOf);
  return {
    first, leaves, ends: ts.at(-1)!,
    at(t) {
      const out = {} as Aim;
      PARTS.forEach((p, n) => (out[p] = along(t, lines[n], speeds[n])));
      return out;
    },
    stops: shots.map(placeOf),
    height: (t, grounds) => along(t, grounds, speedsOf(grounds)),
  };
}

/** Part of the way (0 to 1) from one shot to another, easing in and out. */
export function between(a: Aim, b: Aim, k: number): Aim {
  const e = k * k * (3 - 2 * k), out = {} as Aim;
  for (const p of PARTS) out[p] = a[p] + ((p === 'bearing' ? nearest(a[p], b[p]) : b[p]) - a[p]) * e;
  return out;
}
