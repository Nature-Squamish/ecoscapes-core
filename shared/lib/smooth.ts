// In short: A value tile, or a part of one, drawn finer, its square pixels smoothed away.
/** A value tile (a byte a pixel, shared/README.md), or a square part of one,
 *  drawn finer and smoothed, so zoomed in the data reads as shapes -- slopes
 *  and curves -- rather than its square pixels. Used by the painter
 *  (paint-worker.ts) when the Map's smooth edges are on (S,
 *  map/page/tools.ts). Always drawn twice the tile's side (512 for a 256
 *  tile), so every tile costs the same whatever the zoom:
 *  - at the file's deepest zoom, the whole tile, each old pixel 2 by 2;
 *  - a zoom deeper, a quarter of it, each old pixel 4 by 4;
 *  - two deeper, a sixteenth, 8 by 8 (value-tiles.ts asks for no more).
 *  Still drawn crisp, never blurred.
 *
 *  Each new pixel looks at the 5x5 old ones round it, weighted by how near
 *  they are (a Gaussian about an old pixel wide): wide enough that a long
 *  step in an edge becomes a slope and a blocky patch becomes round. How it
 *  uses them depends on what the bytes are:
 *  - "classes" (categories, classes, a ramp in steps): the byte with the most
 *    weight wins. Never a blend: there is no class between two classes, so
 *    the map only ever shows its legend's colours. A thin thing -- an old
 *    pixel with no more than 3 of its 8 neighbours its own class, as in a
 *    stream a pixel wide or a lone patch -- is kept as it is, so smoothing
 *    never rubs it out.
 *  - "values" (a continuous layer): the bytes themselves smoothed, then
 *    coloured. Clear where clear pixels have most of the weight.
 *  - "picture" (satellite imagery, its bytes a palette): colours smoothed.
 *
 *  A part of a tile reads the pixels round it from the rest of the tile, so
 *  parts join up; at the tile's own edges the outer pixels are taken again. */

export type Smoothing = 'classes' | 'values' | 'picture';

/** How a layer's bytes are smoothed: by its kind, and whether its bytes are
 *  places in its legend (an index) rather than values. */
export const smoothingOf = (kind: string, index?: boolean): Smoothing =>
  kind === 'imagery' ? 'picture' : kind === 'continuous' && !index ? 'values' : 'classes';

// The window: R old pixels each way of the one a new pixel sits in.
const R = 2;
const TAPS = 2 * R + 1;
// The Gaussian's width, in old pixels: wider is smoother, and loses more.
const SIGMA = 1;
// At most this many of an old pixel's 3x3 its own class (itself included)
// and it is thin, kept as it is.
const THIN = 4;

/** Along one side: for each new pixel, the old pixel it sits in and the
 *  weights of the window's old pixels. `from` is the part's first old
 *  pixel, `f` how many new pixels an old one becomes. */
const axis = (out: number, from: number, f: number) => {
  const own = new Int32Array(out);
  const w = new Float64Array(out * TAPS);
  for (let o = 0; o < out; o++) {
    // The new pixel's centre, in old pixels (an old pixel's centre at k).
    const s = from + (o + 0.5) / f - 0.5;
    const k = Math.round(s);
    own[o] = k;
    for (let i = 0; i < TAPS; i++) w[o * TAPS + i] = Math.exp(-((k - R + i - s) ** 2) / (2 * SIGMA * SIGMA));
  }
  return { own, w };
};

/** The tile `v` (side x side bytes), or the part of it `f / 2` times smaller
 *  starting at old pixel (x0, y0), drawn at 2 x side, coloured through `t`
 *  (256 RGBA). `f`: how many new pixels an old one becomes (2, 4 or 8). */
export function smoothTile(v: Uint8Array, side: number, t: Uint8ClampedArray, how: Smoothing, f = 2, x0 = 0, y0 = 0) {
  const out = side * 2;
  const px = new Uint8ClampedArray(out * out * 4);
  const cl = (n: number) => Math.min(side - 1, Math.max(0, n));
  const at = (x: number, y: number) => v[cl(y) * side + cl(x)];
  // Each old pixel: all its window one byte (drawn as it is, quickly), or
  // thin (drawn as it is, to keep it).
  const plain = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const b = v[y * side + x];
      let same = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (at(x + i, y + j) === b) same++;
      if (how === 'classes' && same <= THIN) { plain[y * side + x] = 1; continue; }
      let all = true;
      for (let j = -R; j <= R && all; j++) for (let i = -R; i <= R; i++) if (at(x + i, y + j) !== b) { all = false; break; }
      if (all) plain[y * side + x] = 1;
    }
  const X = axis(out, x0, f);
  const Y = axis(out, y0, f);
  const cls = new Uint8Array(TAPS * TAPS);
  const wt = new Float64Array(TAPS * TAPS);
  const put = (o: number, b: number) => {
    const k = b * 4;
    px[o] = t[k]; px[o + 1] = t[k + 1]; px[o + 2] = t[k + 2]; px[o + 3] = t[k + 3];
  };
  for (let oy = 0; oy < out; oy++) {
    const ny = Y.own[oy];
    const wy = oy * TAPS;
    for (let ox = 0; ox < out; ox++) {
      const nx = X.own[ox];
      const wx = ox * TAPS;
      const o = (oy * out + ox) * 4;
      if (plain[cl(ny) * side + cl(nx)]) {
        put(o, at(nx, ny));
        continue;
      }
      if (how === 'classes') {
        let n = 0;
        for (let j = 0; j < TAPS; j++)
          for (let i = 0; i < TAPS; i++) {
            const b = at(nx - R + i, ny - R + j);
            const w = X.w[wx + i] * Y.w[wy + j];
            let c = 0;
            while (c < n && cls[c] !== b) c++;
            if (c === n) { cls[n] = b; wt[n++] = 0; }
            wt[c] += w;
          }
        let best = 0;
        for (let c = 1; c < n; c++) if (wt[c] > wt[best]) best = c;
        put(o, cls[best]);
      } else if (how === 'values') {
        let sum = 0, got = 0, all = 0;
        for (let j = 0; j < TAPS; j++)
          for (let i = 0; i < TAPS; i++) {
            const b = at(nx - R + i, ny - R + j);
            const w = X.w[wx + i] * Y.w[wy + j];
            all += w;
            if (!b) continue;
            sum += b * w;
            got += w;
          }
        if (got < all / 2) continue;
        put(o, Math.min(255, Math.max(1, Math.round(sum / got))));
      } else {
        // Colours, weighted by how solid they are, so clear pixels don't
        // darken the edge.
        let r = 0, g = 0, b2 = 0, a = 0, all = 0;
        for (let j = 0; j < TAPS; j++)
          for (let i = 0; i < TAPS; i++) {
            const k = at(nx - R + i, ny - R + j) * 4;
            const w0 = X.w[wx + i] * Y.w[wy + j];
            const w = w0 * t[k + 3];
            all += w0;
            r += t[k] * w; g += t[k + 1] * w; b2 += t[k + 2] * w; a += w;
          }
        if (!a) continue;
        px[o] = r / a; px[o + 1] = g / a; px[o + 2] = b2 / a;
        px[o + 3] = a / all;
      }
    }
  }
  return { px, side: out };
}
