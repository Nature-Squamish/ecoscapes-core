// In short: The Sandbox's scoring rules, in one place. The map, the area counts and
// tap-to-explain all use this, so they can't disagree.
/** The Data Sandbox's scoring, in one place: what the map's shader
 *  (score-layer.ts), the area counts (stats-worker.ts) and tap-to-explain all
 *  compute from, so the three can never disagree.
 *
 *  Every layer's pixels are bytes (shared/README.md): 0 is no
 *  data, 1..255 a value between the layer's lo and hi. A criterion turns
 *  every possible byte into a 0..1 score once, as a 256-entry lookup table,
 *  and everything downstream reads the table. That is also what lets one
 *  mechanism serve both a straight ramp between two thresholds and a score
 *  chosen per category. */

export type Op = 'mean' | 'and' | 'or';
/** `absent`: the value a place with no data stands for, where no data means
 *  none rather than unknown (no protected area, no record, not built up). */
/** `values`: for a layer of a few set values (ecosystem services' dollars a
 *  hectare), the exact value each byte stands for, as the build found them. */
export type ValueLayer = { id: string; src: string; lo: number; hi: number; absent?: number; values?: Record<number, number> };
/** What a place with no data on a layer gets: `count` scores it as the
 *  layer's `absent` value, `skip` leaves the layer out there (the other
 *  layers' weights fill in), `exclude` rules the place out altogether. */
export type Missing = 'count' | 'skip' | 'exclude';
/** `axis` only matters with two scores: which one a layer feeds (0 across,
 *  1 up). `scores`, when given, scores a categorical layer class by class
 *  (class value -> 0..1) instead of by the two thresholds. */
export type Criterion = {
  layer: ValueLayer;
  weight: number;
  good: number;
  bad: number;
  axis?: 0 | 1;
  scores?: Record<number, number>;
  missing?: Missing;
};

/** How a criterion treats no data, as the shader and the counts take it:
 *  0 leave the layer out, 1 score it as its absent value (the lookup table's
 *  entry 0), 2 rule the place out. Unset is 0, as before there was a choice. */
export const missCode = (c: Criterion) =>
  c.missing === 'count' && c.layer.absent !== undefined ? 1 : c.missing === 'exclude' ? 2 : 0;
/** Two-score (bivariate) settings: where each axis breaks into low / middle /
 *  high (0..1), the nine colours (row = second axis, low to high; column =
 *  first), and one cell to show alone, or -1. */
export type Bivariate = { breaks: [[number, number], [number, number]]; palette: string[]; only: number };

/** Criteria the map takes at once. The limit is what a person can weigh
 *  against each other, not the GPU's. */
export const MAX_CRITERIA = 8;

/** A byte's value in the layer's own units: its place between lo and hi, in
 *  254 even steps -- or, where the layer holds only a few set values, the
 *  exact one the byte stands for (a step is as much as 8% of a small value). */
export const valueOf = (layer: { lo: number; hi: number; values?: Record<number, number> }, byte: number) =>
  layer.values?.[byte] ?? layer.lo + ((byte - 1) / 254) * (layer.hi - layer.lo);

/** A layer's histogram, as the pages have it: `bytes` (the area sample's
 *  count for each byte 1..255, the exact steps values are held in) where the
 *  build wrote one, `hist` (64 even bins of the values) otherwise. */
type Spread = { lo: number; hi: number; hist: number[]; bytes?: number[]; values?: Record<number, number> };

/** A value near the given share of a layer's pixels, from its histogram:
 *  where a new criterion's thresholds start, so the map shows a spread
 *  rather than all-best or all-worst. The Sandbox starts a layer from here,
 *  and the Goals maps draw from here, so the two start alike. `within`
 *  narrows it to the values strictly above (1) or below (-1) `v`. */
export function quantile(l: Spread, q: number, within?: { v: number; side: 1 | -1 }) {
  const fine = !!l.bytes;
  const counts = l.bytes ?? l.hist;
  const at = (i: number) => (fine ? valueOf(l, i + 1) : l.lo + ((i + 0.5) / counts.length) * (l.hi - l.lo));
  const keep = (i: number) => !within || (within.side > 0 ? at(i) > within.v + 1e-9 : at(i) < within.v - 1e-9);
  let total = 0;
  for (let i = 0; i < counts.length; i++) if (keep(i)) total += counts[i];
  if (!total) return null;
  let run = 0;
  for (let i = 0; i < counts.length; i++) {
    if (!keep(i)) continue;
    run += counts[i];
    if (run >= q * total) return at(i);
  }
  return l.hi;
}

/** Where a new layer's two thresholds start, as shares of its area, by
 *  which way is better: from a quarter of the way up the spread to near its
 *  top, so the ordinary scores poorly and only the stand-out places are
 *  brightest. */
export const START: Record<'better' | 'worse', [number, number]> = { better: [0.25, 0.95], worse: [0.05, 0.75] };

/** A new criterion's two thresholds: from START by which way is better, or
 *  from `q` (shares of the layer's area) when an example or a Goals map asks
 *  for somewhere else. A layer of classes steps to the nearest class.
 *
 *  A layer mostly one value (most of the land unchanged in forty years) can
 *  put both shares on that value, and two thresholds at one value have no
 *  way round. Then the common value is the poor end -- the ordinary scores
 *  poorly, as everywhere -- and the best end goes out into the values on the
 *  good side of it, nine-tenths of the way. */
export function startAt(l: Spread & { classes?: { value: number }[] }, up: boolean, q?: [number, number]) {
  const snap = (v: number) => (l.classes ? l.classes.reduce((a, c) => (Math.abs(c.value - v) < Math.abs(a.value - v) ? c : a)).value : v);
  if (l.classes) {
    const a = l.classes[0].value, b = l.classes.at(-1)!.value;
    return { bad: up ? a : b, good: up ? b : a };
  }
  const [qa, qb] = q ?? START[up ? 'better' : 'worse'];
  const a = snap(quantile(l, qa)!);
  const b = snap(quantile(l, qb)!);
  if (Math.abs(a - b) > 1e-9) return { bad: up ? a : b, good: up ? b : a };
  const side = up ? 1 : -1;
  const step = (l.hi - l.lo) / 254;
  const far = quantile(l, up ? 0.9 : 0.1, { v: a, side }) ?? Math.min(l.hi, Math.max(l.lo, a + side * step));
  // The very edge of the range: step back inside it.
  return { bad: Math.abs(far - a) > 1e-9 ? a : a - side * step, good: far };
}

/** A criterion's 0..1 score for a value in the layer's own units: 0 at `bad`,
 *  1 at `good`, straight between, clamped (RRN's fuzzy ramp). `good` below
 *  `bad` means lower is better. */
export function scoreOf(c: Criterion, value: number) {
  if (c.scores) {
    const k = Math.round(value);
    return c.scores[k] ?? 0;
  }
  const d = c.good - c.bad;
  if (Math.abs(d) < 1e-9) return value >= c.good ? 1 : 0;
  return Math.min(1, Math.max(0, (value - c.bad) / d));
}

/** The criterion's score for every byte, 0..255 (quantised to 1/255, which
 *  is how the map's shader holds it -- the area counts use the same table,
 *  quantisation and all). Entry 0, no data, is the score of the layer's
 *  absent value when no data counts as that (missCode 1), and unused
 *  otherwise. */
export function criterionLut(c: Criterion) {
  const lut = new Uint8Array(256);
  for (let b = 1; b < 256; b++) lut[b] = Math.round(scoreOf(c, valueOf(c.layer, b)) * 255);
  if (missCode(c) === 1) lut[0] = Math.round(scoreOf(c, c.layer.absent!) * 255);
  return lut;
}

/** Combine 0..1 scores the way the shader does. */
export function combineScores(scores: { score: number; weight: number }[], op: Op) {
  if (!scores.length) return null;
  if (op === 'and') return Math.min(...scores.map((r) => r.score));
  if (op === 'or') return Math.max(...scores.map((r) => r.score));
  const w = scores.reduce((s, r) => s + r.weight, 0);
  return w ? scores.reduce((s, r) => s + r.score * r.weight, 0) / w : 0;
}

/** Low / middle / high on one axis of the two-score grid. */
export const band = (s: number, [lo, hi]: [number, number]) => (s < lo ? 0 : s < hi ? 1 : 2);

/** How steady a result is: the same model with every weight nudged, sixteen
 *  times over. VARIATIONS[v * MAX_CRITERIA + i] multiplies layer i's weight
 *  in variation v, between about x0.66 and x1.5 -- evenly on a log scale, so
 *  a weight is as likely to shrink by a third as to grow by half. Fixed, not
 *  random each time, so the map, the numbers and a shared link all see the
 *  same sixteen. Only the weighted mean has weights to nudge. */
export const RUNS = 16;
export const VARIATIONS = (() => {
  const out = new Float32Array(RUNS * MAX_CRITERIA);
  let seed = 20260925;
  const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < out.length; i++) out[i] = 2 ** (rand() * 1.2 - 0.6);
  return out;
})();
/** How many of the RUNS count as "always" and "mostly". */
export const STEADY = { always: RUNS, mostly: 12 };
