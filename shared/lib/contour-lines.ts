// In short: Turns a grid of heights into contour lines.

/** The lines of equal height, every `step` metres, through a grid of heights
 *  (`w` × `h`, row by row; NaN where there's none). Each line is its height
 *  and its points, in grid steps. */
export function contourLines(z: Float32Array, w: number, h: number, step: number) {
  // Each level's segments, joined up by the grid edge each end sits on.
  const levels = new Map<number, { ends: Map<number, number[]>; at: Map<number, [number, number]> }>();
  const across = (x: number, y: number) => (y * w + x) * 2;
  const down = (x: number, y: number) => (y * w + x) * 2 + 1;
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const i = y * w + x;
      const a = z[i], b = z[i + 1], c = z[i + w + 1], d = z[i + w];
      const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
      if (!(lo <= hi)) continue;
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
        if (v <= 0) continue; // The sea's edge is the base map's to draw.
        const crossed: [number, number, number][] = [];
        const edge = (p: number, q: number, key: number, x0: number, y0: number, dx: number, dy: number) => {
          if (p < v === q < v) return;
          const t = (v - p) / (q - p);
          crossed.push([key, x0 + dx * t, y0 + dy * t]);
        };
        edge(a, b, across(x, y), x, y, 1, 0);
        edge(b, c, down(x + 1, y), x + 1, y, 0, 1);
        edge(d, c, across(x, y + 1), x, y + 1, 1, 0);
        edge(a, d, down(x, y), x, y, 0, 1);
        let level = levels.get(v);
        if (!level) levels.set(v, (level = { ends: new Map(), at: new Map() }));
        // Two crossings are one segment; a saddle's four are two.
        for (let k = 0; k + 1 < crossed.length; k += 2) {
          const [p, q] = [crossed[k], crossed[k + 1]];
          for (const [from, to] of [[p, q], [q, p]]) {
            level.at.set(from[0], [from[1], from[2]]);
            const list = level.ends.get(from[0]);
            if (list) list.push(to[0]);
            else level.ends.set(from[0], [to[0]]);
          }
        }
      }
    }
  const lines: { height: number; points: [number, number][] }[] = [];
  for (const [height, { ends, at }] of levels) {
    const walk = (start: number) => {
      const points = [at.get(start)!];
      let from = start;
      for (;;) {
        const next = ends.get(from)?.pop();
        if (next === undefined) break;
        const back = ends.get(next)!;
        back.splice(back.indexOf(from), 1);
        points.push(at.get(next)!);
        from = next;
      }
      if (points.length > 1) lines.push({ height, points });
    };
    // Open lines from their ends first, then the closed ones.
    for (const [k, list] of ends) if (list.length === 1) walk(k);
    for (const [k, list] of ends) if (list.length) walk(k);
  }
  return lines;
}
