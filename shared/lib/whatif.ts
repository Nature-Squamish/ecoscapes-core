// In short: Works out what a site or road sketched in the Sandbox would change: how
// far its effects reach, and what they do to each layer's values.
/** The Sandbox's "what if": something sketched on the map, and the layers as
 *  they would be with it there. In one place, as model.ts is for scoring: the
 *  map's shader (score-layer.ts), the area counts and tap-to-explain all
 *  change a value by changedByte, so they can't disagree.
 *
 *  A sketch is kept as its few points, never as edited map files. What it
 *  does is a picture of effects made from those points (makeEffect): full
 *  under the thing itself, fading evenly to nothing at the distance the
 *  person chose. That distance is their assumption, and the page says so. */
import { groundScale } from './area-count';
import { latAt, mercX, mercY } from './mercator';

export type EditKind = 'site' | 'road';
/** `reach`: how far its effects go, in metres from its edge. */
export type Edit = { kind: EditKind; reach: number; pts: [number, number][] };

/** How a layer takes something being built (layers.json, sandbox.built):
 *  `cleared` is lost under it and no further, `disturbed` is lost under it and
 *  fades back over the reach, `raised` goes to its highest under it and fades
 *  the same way (resistance). `by`: only a site, or only a road, does it. */
export type BuiltHow = 'cleared' | 'disturbed' | 'raised';
export type Built = BuiltHow | { how: BuiltHow; by: EditKind[] };

export const EDITS_MAX = 8;
export const EDIT_POINTS_MAX = 100;
/** All the sketches in one link together: its QR code has to hold them. */
export const POINTS_MAX = 300;
export const REACH_MAX = 5000;
/** A road as wide as its clearing, metres. */
export const ROAD_WIDTH = 30;

const HOW: Record<BuiltHow, number> = { cleared: 1, disturbed: 2, raised: 3 };
/** A layer's answer as one number, for the shader and the worker: how in the
 *  low two bits, then 4 a site does it, 8 a road does it, 16 what's lost
 *  becomes no data (the layer's "none") rather than its lowest value. A
 *  layer of kinds has nothing between them to fade through, so it can only
 *  be cleared, and only where it has a "none" to become. */
export function builtCode(l: { built?: Built; categorical?: boolean; absent?: number }) {
  if (!l.built) return 0;
  const { how, by } = typeof l.built === 'string' ? { how: l.built, by: ['site', 'road'] } : l.built;
  if (l.categorical && (l.absent === undefined || how === 'raised')) return 0;
  return HOW[l.categorical ? 'cleared' : how] | (by.includes('site') ? 4 : 0) | (by.includes('road') ? 8 : 0) | (l.absent !== undefined ? 16 : 0);
}

/** A layer's byte with the effects of a site and a road (0..255 each) on it.
 *  score-layer.ts has the same in GLSL: change both together. */
export function changedByte(code: number, b: number, site: number, road: number) {
  const e = Math.max(code & 4 ? site : 0, code & 8 ? road : 0);
  if (!e) return b;
  const how = code & 3;
  if (how === 1) return e < 255 || !b ? b : code & 16 ? 0 : 1;
  if (how === 2) return b ? 1 + Math.floor(((b - 1) * (255 - e)) / 255 + 0.5) : 0;
  if (how === 3) return Math.max(b, 1 + Math.floor((254 * e) / 255 + 0.5));
  return b;
}

/** The effects as a small picture: two bytes a cell, a site's and a road's,
 *  255 under the thing itself. x, y (its top left) and cell are in Mercator
 *  units, 0..1 across the world. */
export type Effect = { x: number; y: number; w: number; h: number; cell: number; data: Uint8Array };

const WORLD = 40075016.686;
const CELL = 10;
const SIDE = 1536;

/** The last one made: reading a link or a setup asks for the same sketches
 *  several times over. Shared by whoever asks, so never written to. */
let lastMade: { key: string; fx: Effect } | null = null;

export function makeEffect(edits: Edit[]): Effect | null {
  const use = edits.filter((e) => e.pts.length >= (e.kind === 'site' ? 3 : 2));
  if (!use.length) return null;
  const key = JSON.stringify(use);
  if (lastMade?.key === key) return lastMade.fx;
  const shapes = use.map((e) => {
    const lat = (Math.min(...e.pts.map((p) => p[1])) + Math.max(...e.pts.map((p) => p[1]))) / 2;
    return { ...e, m: 1 / (WORLD * Math.cos((lat * Math.PI) / 180)), xy: e.pts.map(([lng, la]) => [mercX(lng, 1), mercY(la, 1)] as const) };
  });
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const s of shapes) {
    const pad = (s.reach + ROAD_WIDTH) * s.m;
    for (const [x, y] of s.xy) {
      x0 = Math.min(x0, x - pad), x1 = Math.max(x1, x + pad);
      y0 = Math.min(y0, y - pad), y1 = Math.max(y1, y + pad);
    }
  }
  const cell = Math.max(CELL * shapes[0].m, Math.max(x1 - x0, y1 - y0) / SIDE);
  const w = Math.ceil((x1 - x0) / cell), h = Math.ceil((y1 - y0) / cell);
  const data = new Uint8Array(w * h * 2);
  for (const s of shapes) {
    const ch = s.kind === 'site' ? 0 : 1;
    const p = s.xy.map(([x, y]) => [(x - x0) / cell, (y - y0) / cell] as const);
    const reach = (s.reach * s.m) / cell;
    // Never thinner than the cells, or a road would come out as dashes.
    const half = s.kind === 'road' ? Math.max((ROAD_WIDTH / 2) * s.m / cell, 0.71) : 0;
    const put = (c: number, r: number, v: number) => {
      const i = (r * w + c) * 2 + ch;
      if (v > data[i]) data[i] = v;
    };
    const n = p.length;
    for (let i = 0; i < (ch ? n - 1 : n); i++) {
      const [ax, ay] = p[i], [bx, by] = p[(i + 1) % n];
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const out = half + reach;
      const c0 = Math.max(0, Math.floor(Math.min(ax, bx) - out)), c1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + out));
      const r0 = Math.max(0, Math.floor(Math.min(ay, by) - out)), r1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + out));
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const px = c + 0.5 - ax, py = r + 0.5 - ay;
          const t = len ? Math.min(1, Math.max(0, (px * dx + py * dy) / len)) : 0;
          const d = Math.hypot(px - t * dx, py - t * dy) - half;
          if (d <= 0) put(c, r, ch ? 255 : 254);
          else if (d < reach) put(c, r, Math.round(254 * (1 - d / reach)));
        }
    }
    if (ch) continue;
    // Inside a site: each row between its crossings of the outline, in pairs.
    for (let r = 0; r < h; r++) {
      const yc = r + 0.5, xs: number[] = [];
      for (let i = 0, j = n - 1; i < n; j = i++)
        if (p[i][1] > yc !== p[j][1] > yc) xs.push(p[i][0] + ((yc - p[i][1]) / (p[j][1] - p[i][1])) * (p[j][0] - p[i][0]));
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let c = Math.max(0, Math.ceil(xs[k] - 0.5)); c < Math.min(w, xs[k + 1] - 0.5 + 1e-9); c++) put(c, r, 255);
    }
  }
  const fx = { x: x0, y: y0, w, h, cell, data };
  lastMade = { key, fx };
  return fx;
}

/** Where a place falls in the picture: the index of its two bytes, or -1. */
export function effectIndex(fx: Effect, mx: number, my: number) {
  const c = Math.floor((mx - fx.x) / fx.cell), r = Math.floor((my - fx.y) / fx.cell);
  return c < 0 || r < 0 || c >= fx.w || r >= fx.h ? -1 : (r * fx.w + c) * 2;
}

/** A grid of a layer's bytes with the effects on it: a copy, or the same
 *  array where nothing changes. The grid's first middle is at x, y and its
 *  middles are `step` apart, all in Mercator units. */
export function changedBytes(src: Uint8Array, code: number, fx: Effect | null | undefined, g: { x: number; y: number; step: number; w: number; h: number }) {
  if (!fx || !code) return src;
  const c0 = Math.max(0, Math.ceil((fx.x - g.x) / g.step)), c1 = Math.min(g.w - 1, Math.floor((fx.x + fx.w * fx.cell - g.x) / g.step));
  const r0 = Math.max(0, Math.ceil((fx.y - g.y) / g.step)), r1 = Math.min(g.h - 1, Math.floor((fx.y + fx.h * fx.cell - g.y) / g.step));
  if (c1 < c0 || r1 < r0) return src;
  const out = src.slice();
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const k = effectIndex(fx, g.x + c * g.step, g.y + r * g.step);
      if (k < 0) continue;
      const i = r * g.w + c;
      out[i] = changedByte(code, src[i], fx.data[k], fx.data[k + 1]);
    }
  return out;
}

/** A full-detail rectangle holding the whole of the effects: z12 pixels, one
 *  every `step`, which grows past a thousand a side so it stays quick. */
export function patchGrid(fx: Effect) {
  const z = 12, n = 2 ** z * 256;
  const x0 = Math.floor(fx.x * n), y0 = Math.floor(fx.y * n);
  const across = Math.ceil((fx.x + fx.w * fx.cell) * n) - x0, down = Math.ceil((fx.y + fx.h * fx.cell) * n) - y0;
  const step = Math.max(1, Math.ceil(Math.max(across, down) / 1024));
  return { z, x0, y0, step, w: Math.ceil(across / step), h: Math.ceil(down / step) };
}

/** How much of a corridor the sketches meet, from its bytes on patchGrid:
 *  km² of it under a site, km² of it within reach of anything (what's under
 *  included), and km of road through it. */
export function crossing(edits: Edit[], fx: Effect, bytes: Uint8Array, g: ReturnType<typeof patchGrid>) {
  const n = 2 ** g.z * 256;
  const out = { under: 0, reach: 0, road: 0 };
  for (let r = 0; r < g.h; r++) {
    const y = g.y0 + (r + 0.5) * g.step;
    const a = (((g.step * WORLD) / n) ** 2 * groundScale(latAt(y, n))) / 1e6;
    for (let c = 0; c < g.w; c++) {
      if (!bytes[r * g.w + c]) continue;
      const k = effectIndex(fx, (g.x0 + (c + 0.5) * g.step) / n, y / n);
      if (k < 0) continue;
      if (fx.data[k] || fx.data[k + 1]) out.reach += a;
      if (fx.data[k] === 255) out.under += a;
    }
  }
  for (const e of edits)
    if (e.kind === 'road')
      for (let i = 1; i < e.pts.length; i++) {
        const [a, b] = [e.pts[i - 1], e.pts[i]];
        const km = lengthKm([a, b]), steps = Math.max(1, Math.ceil(km / 0.01));
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps;
          const c = Math.floor((mercX(a[0] + (b[0] - a[0]) * t, n) - g.x0) / g.step), r = Math.floor((mercY(a[1] + (b[1] - a[1]) * t, n) - g.y0) / g.step);
          if (c >= 0 && r >= 0 && c < g.w && r < g.h && bytes[r * g.w + c]) out.road += km / steps;
        }
      }
  return out;
}

const R = 6371.0088;
export function lengthKm(pts: [number, number][]) {
  const rad = Math.PI / 180;
  let km = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const h = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
    km += 2 * R * Math.asin(Math.sqrt(h));
  }
  return km;
}
/** A site's ground, km²: near enough flat at this size. */
export function areaKm2(pts: [number, number][]) {
  const rad = Math.PI / 180, k = Math.cos((pts.reduce((s, p) => s + p[1], 0) / pts.length) * rad);
  let s = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1] - 2 * pts[0][1]);
  return Math.abs((s / 2) * (rad * R) ** 2 * k);
}

/** Sketches as a link carries them: kind, reach, then the points as whole
 *  steps of 0.00001° (about a metre), each from the one before, which packs
 *  into about half the length of plain coordinates. */
export type PackedEdit = [0 | 1, number, number[]];
export const packEdits = (edits: Edit[]): PackedEdit[] =>
  edits.map((e) => {
    let x = 0, y = 0;
    return [
      e.kind === 'site' ? 0 : 1,
      e.reach,
      e.pts.flatMap(([lng, lat]) => {
        const X = Math.round(lng * 1e5), Y = Math.round(lat * 1e5);
        const step = [X - x, Y - y];
        x = X, y = Y;
        return step;
      }),
    ];
  });
/** The sketches in a link, which is anyone's to write: any that isn't whole
 *  and sound is left out, rather than cut short into a different shape. */
export function readEdits(w: unknown): Edit[] {
  if (!Array.isArray(w)) return [];
  let total = 0;
  return w.slice(0, EDITS_MAX).flatMap((e): Edit[] => {
    if (!Array.isArray(e) || !Array.isArray(e[2]) || !e[2].every(Number.isSafeInteger) || !Number.isFinite(e[1])) return [];
    const [k, reach, flat] = e as PackedEdit;
    const n = flat.length / 2;
    if ((k !== 0 && k !== 1) || !Number.isInteger(n) || n < (k ? 2 : 3) || n > EDIT_POINTS_MAX || (total += n) > POINTS_MAX) return [];
    let x = 0, y = 0;
    const pts: [number, number][] = [];
    for (let i = 0; i < flat.length; i += 2) pts.push([(x += flat[i]) / 1e5, (y += flat[i + 1]) / 1e5]);
    if (pts.some(([lng, lat]) => Math.abs(lng) > 180 || Math.abs(lat) > 85)) return [];
    return [{ kind: k ? 'road' : 'site', reach: Math.min(REACH_MAX, Math.max(0, reach)), pts }];
  });
}
