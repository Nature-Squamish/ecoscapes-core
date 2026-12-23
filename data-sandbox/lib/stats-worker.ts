// In short: Counts how much area scores above a cut-off. Runs in the background so the
// page doesn't freeze while it works.
import { MAX_CRITERIA, RUNS, STEADY, VARIATIONS } from '../../shared/lib/model';
import { groundScale } from '../../shared/lib/area-count';
import { grey, readsAsBuilt } from '../../shared/lib/grey';
import { latAt } from '../../shared/lib/mercator';
import { changedBytes, effectIndex, type Effect } from '../../shared/lib/whatif';

// The worker's own, said here: the "webworker" types would take the place of
// the page's (addEventListener, for one) in every file.
declare function postMessage(message: unknown, transfer?: Transferable[]): void;
/** Areas for the Data Sandbox: how much of the study area -- or of the view
 *  -- the current model scores at or above a cut-off, the spread of its
 *  scores, and with two scores the area in each of the nine cells.
 *
 *  Counted from each layer's area sample (shared/README.md):
 *  real full-detail values, one every ~200 m on a grid all layers share, so
 *  these are areas at full detail, not of the pixels the zoomed-out map
 *  draws. Each point is weighted by the ground it stands for, which shrinks
 *  northward on a Mercator grid.
 *
 *  Scored with the very lookup tables the map's shader uses (model.ts), so
 *  the numbers and the map always agree. The whole area is counted when the
 *  model changes; the view, over just its own rectangle, when the view
 *  changes -- so panning never recounts the region. */

export type Grid = { x0: number; y0: number; w: number; h: number; step: number; z: number };
/** `miss`: no data left out (0), scored as the layer's absent value -- its
 *  table's entry 0 -- (1), or ruling the place out (2): model.ts missCode. */
/** `check`: what its sample's bytes add up to as built (grey.ts readsAsBuilt).
 *  `built`: how a site or road changes it (whatif.ts builtCode); none is 0,
 *  which never changes. */
export type StatsLayer = { src: string; weight: number; axis: 0 | 1; miss: 0 | 1 | 2; check?: number; built?: number };
export type Kind = 'region' | 'view' | 'area' | 'compare' | 'change';
export type StatsRequest = {
  seq: number;
  kind: Kind;
  grid: Grid;
  layers: StatsLayer[];
  /** Each layer's score for each byte, 256 apiece (model.ts criterionLut). */
  luts: Uint8Array;
  op: 'mean' | 'and' | 'or';
  cut: number;
  /** The view, in sample cells: [col0, row0, col1, row1). */
  view: [number, number, number, number] | null;
  /** A drawn area, as a ring of points in sample cells (kind 'area'). */
  area?: [number, number][];
  /** Two scores: each axis's low/high breaks. Null for one score. */
  breaks: [[number, number], [number, number]] | null;
  /** Also count how steady the result is (one score, weighted mean). */
  steady?: boolean;
  /** Which count the person is looking at: done first when several wait. */
  scope?: Kind;
  /** Kind 'compare': setup A. The request itself is setup B. */
  against?: CompareSide;
  /** What a sketch would do to this request's layers (the layers of each
   *  side only: A's is `against.what`). Counted as the layers would be with it. */
  what?: Effect | null;
  /** Kind 'change': each layer's bytes over just the ground a sketch touches,
   *  laid out on `grid` (step 1 or more), in `layers` order. Used for both
   *  sides instead of loading samples. */
  patch?: Uint8Array[];
};
/** One setup, as compare counts it: what scores a place, and what counts as a
 *  good fit there. */
export type CompareSide = Pick<StatsRequest, 'layers' | 'luts' | 'op' | 'cut' | 'breaks' | 'what'>;
/** A hotspot: the middle of a block, in z-pixel coordinates, and its
 *  strength (0..1). */
export type Spot = { x: number; y: number; v: number };
/** Areas in km². `cells` is the two-score grid, row-major from low/low: row =
 *  second axis, column = first. `points` is how many samples went in.
 *  `best` are the strongest places, a few blocks apart. */
export type Tally = {
  total: number;
  above: number;
  mean: number;
  hist: number[];
  cells: number[];
  points: number;
  best: Spot[];
  /** How steady: the area clearing the cut-off in all, most (STEADY.mostly
   *  or more), some, and none of the weight variations. Empty unless asked. */
  steady: number[];
};
/** Compare, in km² over the same sample points: for each setup the area it
 *  scores, how much is a good fit, and the area-weighted mean score; then the
 *  good fits in both, and in only A or only B. */
export type CompareTally = {
  a: { total: number; good: number; mean: number };
  b: { total: number; good: number; mean: number };
  both: number;
  onlyA: number;
  onlyB: number;
};
export type StatsResponse =
  | { seq: number; kind: Exclude<Kind, 'compare' | 'change'>; tally: Tally; ms: number }
  | { seq: number; kind: 'compare'; compare: CompareTally; ms: number }
  /** `touched`: km² the sketch's effects reach; `under`: km² under the thing
   *  itself. Counted over the patch, not the samples. */
  | { seq: number; kind: 'change'; compare: CompareTally; touched: number; under: number; ms: number }
  | { seq: number; kind: Kind; loading: true }
  /** Can't be counted in this browser: a sample didn't read back as built. */
  | { seq: number; kind: Kind; failed: 'check' };

const BINS = 20;
/** Hotspots are found in blocks of this many samples a side (~3 km), and
 *  kept at least SPREAD blocks apart, so five are five different places. */
const BLOCK = 16;
const SPREAD = 4;
const BEST = 5;
/** How long (ms) before a count whose samples would not load is tried again:
 *  doubled each time round, up to RETRY_MAX. */
const RETRY = 5000;
const RETRY_MAX = 5 * 60 * 1000;
/** Each sample that would not load: how many times over, and when its wait is
 *  up. A fetch that fails before then (the model changed) doesn't count. */
const fails = new Map<string, { n: number; at: number }>();
/** The retry waiting, one for each kind of count. */
const retries = new Map<Kind, { timer: ReturnType<typeof setTimeout>; go: () => void }>();
function dropRetry(kind: Kind) {
  clearTimeout(retries.get(kind)?.timer);
  retries.delete(kind);
}
const samples = new Map<string, Promise<Uint8Array>>();
/** What each sample's bytes should add up to (area-count.ts sampleCheck), as
 *  the page says when it warms them. */
const checks = new Map<string, number>();

/** Samples that didn't read back as built in this browser. */
const badRead = new Set<string>();
function load(src: string) {
  if (badRead.has(src)) return Promise.reject(new Error(`${src}: values don't read back as built`));
  let p = samples.get(src);
  if (!p) {
    p = (async () => {
      // After the map's own tiles: the numbers can wait a moment, the map
      // should not.
      const res = await fetch(src, { priority: 'low' } as RequestInit);
      if (!res.ok) throw new Error(`${res.status} ${src}`);
      const out = await grey(await res.blob());
      // Not the bytes that were built (grey.ts readsAsBuilt): not counted from.
      if (!readsAsBuilt(out, checks.get(src))) {
        console.error(`${src}: its values don't read back as they were built; not counted`);
        // Kept as failed for the visit: the same browser reads it the same
        // way, so fetching and decoding it again every few seconds is waste.
        badRead.add(src);
        throw new Error(`${src}: values don't read back as built`);
      }
      return out;
    })();
    // A failed fetch is forgotten, so the next count asks again rather than
    // failing on the same dropped connection for the rest of the visit.
    p.then(
      () => fails.delete(src),
      () => {
        samples.delete(src);
        const was = fails.get(src), now = performance.now();
        if (was && now < was.at) return;
        const n = (was?.n ?? 0) + 1;
        fails.set(src, { n, at: now + Math.min(RETRY_MAX, RETRY * 2 ** (n - 1)) });
      },
    );
    samples.set(src, p);
  }
  return p;
}

/** Ground area of one sample cell in each row, km². */
const areaCache = new Map<string, Float64Array>();
function rowAreas(g: Grid) {
  const key = `${g.y0}/${g.h}/${g.step}/${g.z}`;
  let out = areaCache.get(key);
  if (out) return out;
  const n = 2 ** g.z * 256;
  const side = (2 * Math.PI * 6378137) / n; // metres a z-pixel at the equator
  out = new Float64Array(g.h);
  for (let r = 0; r < g.h; r++) {
    const y = g.y0 + (r + 0.5) * g.step;
    out[r] = ((g.step * side) ** 2 * groundScale(latAt(y, n))) / 1e6;
  }
  areaCache.set(key, out);
  return out;
}

// One slot per kind: a newer request replaces an older one not yet started.
const latest: Record<Kind, StatsRequest | null> = { region: null, view: null, area: null, compare: null, change: null };
let busy = false;
/** The scope on screen, as the page last said. */
let viewing: Kind = 'region';

self.onmessage = (e: MessageEvent<StatsRequest | { warm: string[]; checks?: (number | undefined)[] } | { online: true }>) => {
  // Back online: what's waiting is tried now, and the waits start over.
  if ('online' in e.data) {
    fails.clear();
    for (const [kind, r] of [...retries]) (dropRetry(kind), r.go());
    return;
  }
  // Load these samples ahead of their first count.
  if ('warm' in e.data) {
    const { warm, checks: sums } = e.data;
    warm.forEach((src, k) => sums?.[k] !== undefined && checks.set(src, sums[k]!));
    for (const src of warm) load(src).catch(() => {});
    return;
  }
  // Every layer's check known before its sample is read, however it was added
  // (not only the examples warmed on a hover).
  for (const l of sidesLayers(e.data)) if (l.check !== undefined) checks.set(l.src, l.check);
  // A newer request: the older one's retry is not wanted.
  dropRetry(e.data.kind);
  latest[e.data.kind] = e.data;
  if (e.data.scope) viewing = e.data.scope;
  if (!busy) run();
};

async function run() {
  busy = true;
  for (;;) {
    // A turn of the event loop first, so requests sent meanwhile are in
    // `latest` and a count already out of date is skipped, not run in full.
    await new Promise((ok) => setTimeout(ok, 0));
    // What is on screen first; the rest, the region included, still follow.
    // A change, then a compare, come right after that, before the other counts.
    const req = latest[viewing] ?? latest.change ?? latest.compare ?? latest.region ?? latest.area ?? latest.view;
    if (!req) break;
    latest[req.kind] = null;
    // A change is counted from the patch it brings: nothing to load, so it
    // can't be left loading or failed.
    if (req.kind === 'change') {
      const t0 = performance.now();
      const { compare, touched, under } = changeOf(req);
      postMessage({ seq: req.seq, kind: 'change', compare, touched, under, ms: performance.now() - t0 } satisfies StatsResponse);
      continue;
    }
    const layers = sidesLayers(req);
    if (layers.some((l) => !samples.has(l.src)))
      postMessage({ seq: req.seq, kind: req.kind, loading: true } satisfies StatsResponse);
    let arrays: Uint8Array[];
    try {
      // Each sample is loaded once, however many sides use it.
      arrays = await Promise.all(layers.map((l) => load(l.src)));
    } catch {
      // One that read wrongly won't read right next time: said so, not tried again.
      if (layers.some((l) => badRead.has(l.src))) {
        postMessage({ seq: req.seq, kind: req.kind, failed: 'check' } satisfies StatsResponse);
        continue;
      }
      // A sample would not load. Not counted, but the loop carries on: a throw
      // here would leave `busy` set and no count would ever run again. Tried
      // again in a while, unless a newer request has come in meanwhile, so the
      // numbers are not left dimmed as loading until something else changes.
      if (latest[req.kind]) continue;
      const now = performance.now();
      const due = Math.max(0, ...layers.map((l) => fails.get(l.src)?.at ?? 0));
      const go = () => {
        retries.delete(req.kind);
        if (latest[req.kind]) return;
        latest[req.kind] = req;
        if (!busy) run();
      };
      dropRetry(req.kind);
      retries.set(req.kind, { timer: setTimeout(go, (due > now ? due - now : RETRY) + 50), go });
      continue;
    }
    // A newer request of this kind came in while loading: count that instead.
    if (latest[req.kind]) continue;
    const t0 = performance.now();
    if (req.kind === 'compare') {
      const m = req.layers.length;
      const compare = compareSides(
        req,
        req.against,
        withWhat(req.against, req.grid, arrays.slice(m)),
        withWhat(req, req.grid, arrays.slice(0, m)),
      );
      postMessage({ seq: req.seq, kind: 'compare', compare, ms: performance.now() - t0 } satisfies StatsResponse);
    } else {
      const tally = count(req, withWhat(req, req.grid, arrays));
      postMessage({ seq: req.seq, kind: req.kind, tally, ms: performance.now() - t0 } satisfies StatsResponse);
    }
  }
  busy = false;
}

/** The layers a request needs read: its own (setup B first), then, for a
 *  compare, setup A's. */
function sidesLayers(req: StatsRequest): StatsLayer[] {
  return req.kind === 'compare' && req.against ? [...req.layers, ...req.against.layers] : req.layers;
}

/** A side's samples with its sketch on them. The loaded arrays are shared
 *  between counts and are never changed: a changed layer is a copy. Cell (c, r)
 *  has its middle at z-pixel x0 + (c + 0.5) * step, as everywhere else. */
function withWhat(side: { layers: StatsLayer[]; what?: Effect | null } | undefined, g: Grid, arrays: Uint8Array[]) {
  if (!side?.what) return arrays;
  const n = 2 ** g.z * 256;
  const at = { x: (g.x0 + g.step / 2) / n, y: (g.y0 + g.step / 2) / n, step: g.step / n, w: g.w, h: g.h };
  return arrays.map((a, k) => changedBytes(a, side.layers[k].built ?? 0, side.what, at));
}

/** Before and after for a sketch, over just the cells it has an effect on. */
function changeOf(req: StatsRequest) {
  const g = req.grid, fx = req.what, patch = req.patch ?? [];
  const n = 2 ** g.z * 256;
  const areas = rowAreas(g);
  // The effect's two bytes under a cell's middle, or -1 off its picture.
  const at = (r: number, c: number) => (fx ? effectIndex(fx, (g.x0 + (c + 0.5) * g.step) / n, (g.y0 + (r + 0.5) * g.step) / n) : -1);
  let touched = 0, under = 0;
  for (let r = 0; r < g.h; r++)
    for (let c = 0; c < g.w; c++) {
      const k = at(r, c);
      if (k < 0 || !(fx!.data[k] || fx!.data[k + 1])) continue;
      touched += areas[r];
      if (fx!.data[k] === 255 || fx!.data[k + 1] === 255) under += areas[r];
    }
  const compare = compareSides(
    req,
    req.against,
    withWhat(req.against, g, patch),
    withWhat(req, g, patch),
    (r, c) => {
      const k = at(r, c);
      return k >= 0 && (fx!.data[k] > 0 || fx!.data[k + 1] > 0);
    },
  );
  return { compare, touched, under };
}

function count(req: StatsRequest, arrays: Uint8Array[]): Tally {
  const { grid: g, layers, op, cut, breaks } = req;
  const two = !!breaks;
  const areas = rowAreas(g);
  const n = layers.length;
  // Scores as fractions, straight from the shader's tables.
  const lut = Float32Array.from(req.luts, (v) => v / 255);
  const w = layers.map((l) => l.weight);
  // Each score times its layer's weight, and each weight times its nudge, once
  // here rather than for every cell (the same products, so the same sums).
  const lw = new Float64Array(n * 256);
  for (let k = 0; k < n; k++) for (let b = 0; b < 256; b++) lw[k * 256 + b] = lut[k * 256 + b] * w[k];
  const wvs = new Float64Array(RUNS * n);
  for (let v = 0; v < RUNS; v++) for (let k = 0; k < n; k++) wvs[v * n + k] = w[k] * VARIATIONS[v * MAX_CRITERIA + k];
  const ax = layers.map((l) => (two ? l.axis : 0));
  const miss = layers.map((l) => l.miss ?? 0);
  // Which cells to count, row by row: everything, the view's rectangle, or
  // the spans of each row inside a drawn area.
  const spans = spansFor(req, g);
  const t: Tally = {
    total: 0,
    above: 0,
    mean: 0,
    hist: new Array(BINS).fill(0),
    cells: new Array(9).fill(0),
    points: 0,
    best: [],
    steady: [],
  };
  const steady = !!req.steady && !two && op === 'mean';
  if (steady) t.steady = [0, 0, 0, 0];
  const sk = new Float32Array(n), hk = new Uint8Array(n);
  // Per block: the area with data, and the strength -- the score (one score)
  // or high on both (two scores) -- summed by area.
  const bw = Math.ceil(g.w / BLOCK), bh = Math.ceil(g.h / BLOCK);
  const bArea = new Float64Array(bw * bh), bStrength = new Float64Array(bw * bh);
  let sSum = 0;
  const sum = [0, 0], wsum = [0, 0], lo = [1, 1], hi = [0, 0], seen = [0, 0];
  const combine = (k: number) => (op === 'and' ? lo[k] : op === 'or' ? hi[k] : wsum[k] > 0 ? sum[k] / wsum[k] : 0);
  const bandOf = (s: number, [l, h]: [number, number]) => (s < l ? 0 : s < h ? 1 : 2);

  for (const [r, c0, c1] of spans) {
    const a = areas[r];
    const base = r * g.w;
    const rowBlock = ((r / BLOCK) | 0) * bw;
    for (let c = c0; c < c1; c++) {
      const i = base + c;
      sum[0] = sum[1] = wsum[0] = wsum[1] = hi[0] = hi[1] = seen[0] = seen[1] = 0;
      lo[0] = lo[1] = 1;
      // As the shader: somewhere some layer has data, and none that must
      // have it lacks it.
      let real = 0, out = false;
      for (let k = 0; k < n; k++) {
        const b = arrays[k][i];
        if (b) real++;
        else if (miss[k] === 2) out = true;
        hk[k] = b || miss[k] === 1 ? 1 : 0;
        if (!hk[k]) continue;
        const s = lut[k * 256 + b];
        sk[k] = s;
        const x = ax[k];
        sum[x] += lw[k * 256 + b];
        wsum[x] += w[k];
        if (s < lo[x]) lo[x] = s;
        if (s > hi[x]) hi[x] = s;
        seen[x]++;
      }
      if (out || !real) continue;
      let score: number, strength: number;
      if (two) {
        // Like the map: a place needs both scores to have a cell.
        if (!seen[0] || !seen[1]) continue;
        score = combine(0);
        const cell = bandOf(combine(1), breaks![1]) * 3 + bandOf(score, breaks![0]);
        t.cells[cell] += a;
        strength = cell === 8 ? 1 : 0;
      } else {
        if (!seen[0]) continue;
        score = combine(0);
        strength = score;
      }
      const bi = rowBlock + ((c / BLOCK) | 0);
      bArea[bi] += a;
      bStrength[bi] += strength * a;
      if (steady) {
        // As the shader does it: the same scores, each weight nudged, RUNS times.
        let pass = 0;
        for (let v = 0; v < RUNS; v++) {
          let sm = 0, ws = 0;
          for (let k = 0; k < n; k++) {
            if (!hk[k]) continue;
            const wv = wvs[v * n + k];
            sm += sk[k] * wv;
            ws += wv;
          }
          if (ws > 0 && sm / ws >= cut) pass++;
        }
        t.steady[pass === STEADY.always ? 0 : pass >= STEADY.mostly ? 1 : pass > 0 ? 2 : 3] += a;
      }
      t.total += a;
      t.points++;
      t.hist[Math.min(BINS - 1, Math.floor(score * BINS))] += a;
      sSum += score * a;
      if (score >= cut) t.above += a;
    }
  }
  t.mean = t.total ? sSum / t.total : 0;
  t.best = hotspots(g, bw, bh, bArea, bStrength);
  return t;
}

/** Scores places for one setup, for compare. `at(i)` is the score of sample
 *  point i (the first axis, with two scores), or -1 where the setup scores
 *  nothing there; `good` then says whether it is a good fit: at or above the
 *  cut-off, or, with two scores, the high/high cell. The rules for missing data
 *  are count()'s, kept in step by hand: it is not shared so count() stays as
 *  it is. */
function sideScorer(side: CompareSide, arrays: Uint8Array[]) {
  const { layers, op, cut, breaks } = side;
  const two = !!breaks;
  const n = layers.length;
  const lut = Float32Array.from(side.luts, (v) => v / 255);
  const lw = new Float64Array(n * 256);
  for (let k = 0; k < n; k++) for (let b = 0; b < 256; b++) lw[k * 256 + b] = lut[k * 256 + b] * layers[k].weight;
  const ax = layers.map((l) => (two ? l.axis : 0));
  const miss = layers.map((l) => l.miss ?? 0);
  const sum = [0, 0], wsum = [0, 0], lo = [1, 1], hi = [0, 0], seen = [0, 0];
  const combine = (k: number) => (op === 'and' ? lo[k] : op === 'or' ? hi[k] : wsum[k] > 0 ? sum[k] / wsum[k] : 0);
  const bandOf = (s: number, [l, h]: [number, number]) => (s < l ? 0 : s < h ? 1 : 2);
  const me = {
    good: false,
    at(i: number): number {
      sum[0] = sum[1] = wsum[0] = wsum[1] = hi[0] = hi[1] = seen[0] = seen[1] = 0;
      lo[0] = lo[1] = 1;
      me.good = false;
      let real = 0, out = false;
      for (let k = 0; k < n; k++) {
        const b = arrays[k][i];
        if (b) real++;
        else if (miss[k] === 2) out = true;
        if (!b && miss[k] !== 1) continue;
        const s = lut[k * 256 + b];
        const x = ax[k];
        sum[x] += lw[k * 256 + b];
        wsum[x] += layers[k].weight;
        if (s < lo[x]) lo[x] = s;
        if (s > hi[x]) hi[x] = s;
        seen[x]++;
      }
      if (out || !real) return -1;
      if (two) {
        if (!seen[0] || !seen[1]) return -1;
        const score = combine(0);
        me.good = bandOf(combine(1), breaks![1]) * 3 + bandOf(score, breaks![0]) === 8;
        return score;
      }
      if (!seen[0]) return -1;
      const score = combine(0);
      me.good = score >= cut;
      return score;
    },
  };
  return me;
}

/** Setup A against setup B (the request itself) over the same sample points.
 *  A place a setup doesn't score is not a good fit for it. `arraysB` and
 *  `arraysA` are the samples of each side's layers, in order. */
function compareSides(
  req: StatsRequest,
  against: CompareSide | undefined,
  arraysA: Uint8Array[],
  arraysB: Uint8Array[],
  /** Only the cells this says yes to are counted (change). */
  only?: (r: number, c: number) => boolean,
): CompareTally {
  const A = sideScorer(against ?? { layers: [], luts: new Uint8Array(0), op: 'mean', cut: 0, breaks: null }, arraysA);
  const B = sideScorer(req, arraysB);
  const g = req.grid;
  const areas = rowAreas(g);
  const t: CompareTally = {
    a: { total: 0, good: 0, mean: 0 },
    b: { total: 0, good: 0, mean: 0 },
    both: 0,
    onlyA: 0,
    onlyB: 0,
  };
  let sa = 0, sb = 0;
  for (const [r, c0, c1] of spansFor(req, g)) {
    const a = areas[r];
    const base = r * g.w;
    for (let c = c0; c < c1; c++) {
      if (only && !only(r, c)) continue;
      const i = base + c;
      const x = A.at(i), y = B.at(i);
      const ga = x >= 0 && A.good, gb = y >= 0 && B.good;
      if (x >= 0) {
        t.a.total += a;
        sa += x * a;
        if (ga) t.a.good += a;
      }
      if (y >= 0) {
        t.b.total += a;
        sb += y * a;
        if (gb) t.b.good += a;
      }
      if (ga && gb) t.both += a;
      else if (ga) t.onlyA += a;
      else if (gb) t.onlyB += a;
    }
  }
  t.a.mean = t.a.total ? sa / t.a.total : 0;
  t.b.mean = t.b.total ? sb / t.b.total : 0;
  return t;
}

/** [row, col0, col1) runs to count. A drawn area is filled scanline by
 *  scanline: where each row's middle crosses the outline, in pairs. */
function spansFor(req: StatsRequest, g: Grid): [number, number, number][] {
  const out: [number, number, number][] = [];
  // A compare counts a drawn area if there is one, else the view, else all.
  if ((req.kind === 'area' || req.kind === 'compare') && req.area && req.area.length > 2) {
    const ring = req.area;
    const ys = ring.map((p) => p[1]);
    const r0 = Math.max(0, Math.floor(Math.min(...ys))), r1 = Math.min(g.h, Math.ceil(Math.max(...ys)));
    for (let r = r0; r < r1; r++) {
      const yc = r + 0.5;
      const xs: number[] = [];
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if (yi > yc !== yj > yc) xs.push(xi + ((yc - yi) / (yj - yi)) * (xj - xi));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        // Cells whose middles lie between the two crossings.
        const c0 = Math.max(0, Math.ceil(xs[k] - 0.5)), c1 = Math.min(g.w, Math.floor(xs[k + 1] - 0.5) + 1);
        if (c1 > c0) out.push([r, c0, c1]);
      }
    }
    return out;
  }
  const [c0, r0, c1, r1] = (req.kind === 'view' || req.kind === 'compare') && req.view ? req.view : [0, 0, g.w, g.h];
  for (let r = r0; r < r1; r++) out.push([r, c0, c1]);
  return out;
}

/** The strongest blocks, mostly covered by data, each at least SPREAD blocks
 *  from any stronger one already taken. */
function hotspots(g: Grid, bw: number, bh: number, area: Float64Array, strength: Float64Array): Spot[] {
  let full = 0;
  for (let i = 0; i < area.length; i++) if (area[i] > full) full = area[i];
  const order: number[] = [];
  for (let i = 0; i < area.length; i++) if (area[i] > full * 0.6 && strength[i] > 0) order.push(i);
  order.sort((a, b) => strength[b] / area[b] - strength[a] / area[a]);
  const picked: number[] = [];
  for (const i of order) {
    const x = i % bw, y = (i / bw) | 0;
    if (picked.some((j) => Math.max(Math.abs((j % bw) - x), Math.abs(((j / bw) | 0) - y)) < SPREAD)) continue;
    picked.push(i);
    if (picked.length === BEST) break;
  }
  return picked.map((i) => ({
    x: g.x0 + ((i % bw) * BLOCK + BLOCK / 2) * g.step,
    y: g.y0 + (((i / bw) | 0) * BLOCK + BLOCK / 2) * g.step,
    v: strength[i] / area[i],
  }));
}
