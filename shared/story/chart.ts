// In short: A story card's chart: how much of the area each of a map's
// classes covers, as bars in the map key's own colours, worked out from the
// counts in shared/lib/area-count.ts.
import { entryOf, type Spec } from '../lib/value-tiles';
import type { Counts } from '../lib/area-count';
import { esc } from './parse';

/** What the chart needs of a layer: how its bytes read and its key, and the
 *  codes its categories stand for, where it has them. */
export type ChartLayer = Spec & { name: string; kind: string; source?: string };
export type Bar = { label: string; colour: string; ha: number; share: number; of: number[] };

/** Each byte's entry in the layer's key, -1 for none: as the map names it
 *  (value-tiles.ts entryOf) -- by the code the byte stands for where the
 *  layer has codes, else by the key's colour nearest the byte's own. */
export function classTable(l: ChartLayer) {
  const t = new Int16Array(256).fill(-1);
  for (let b = 1; b < 256; b++) t[b] = entryOf(l, b);
  return t;
}

/** A two-score (bivariate) layer's two axes, read from its key: nine
 *  entries, each "<level> <first>, <level> <second>" for the levels low,
 *  moderate and high ("High sensitivity, low climate buffering"). Each
 *  entry's place in the grid, row (the first, high at the top) and column
 *  (the second, high on the right); or null for any other layer. */
const LEVELS = ['low', 'moderate', 'high'];
export function bivariateOf(legend: { label: string }[]) {
  if (legend.length !== 9) return null;
  const parts = legend.map((k) => k.label.match(/^(low|moderate|high) (.+?), (low|moderate|high) (.+)$/i));
  if (parts.some((m) => !m)) return null;
  const y = parts[0]![2].toLowerCase(), x = parts[0]![4].toLowerCase();
  if (parts.some((m) => m![2].toLowerCase() !== y || m![4].toLowerCase() !== x)) return null;
  const cells = parts.map((m) => ({ row: 2 - LEVELS.indexOf(m![1].toLowerCase()), col: LEVELS.indexOf(m![3].toLowerCase()) }));
  return new Set(cells.map((c) => c.row * 3 + c.col)).size === 9 ? { y, x, cells } : null;
}

/** Most bars a chart shows; categories past it are gathered as Other. */
const MOST = 7;

/** The bars: each key entry's hectares and share of the area, in the key's
 *  order for classes (they have one), largest first for categories. `key` is
 *  the legend in the colours the map draws it in. */
export function barsOf(l: ChartLayer, key: Spec['legend'], c: Counts) {
  const t = classTable(l);
  const ha = new Float64Array(key.length);
  for (let b = 1; b < 256; b++) if (t[b] >= 0) ha[t[b]] += c.ha[b];
  let bars: Bar[] = key.map((k, i) => ({ label: k.label, colour: k.colour, ha: ha[i], share: c.area ? ha[i] / c.area : 0, of: [i] }));
  // A bivariate layer's nine cells all kept, in the key's order: its grid.
  if (l.kind === 'categories' && !bivariateOf(key)) {
    bars = bars.filter((b) => b.ha > 0).sort((a, b) => b.ha - a.ha);
    if (bars.length > MOST) {
      const rest = bars.slice(MOST - 1);
      bars = [...bars.slice(0, MOST - 1), { label: `Other (${rest.length})`, colour: '#7d8a94', ha: rest.reduce((a, b) => a + b.ha, 0), share: rest.reduce((a, b) => a + b.share, 0), of: rest.flatMap((b) => b.of) }];
    }
  }
  // Counted from the sample, and from few of its points (a close view): the
  // shares are rough, a small class's most of all.
  const rough = !(c as { fine?: boolean }).fine && c.n < ROUGH;
  return { bars, mapped: ha.reduce((a, b) => a + b, 0), area: c.area, rough };
}
/** Fewer sample points than this in an area, and its chart says it's rough
 *  (the Sandbox's own line, for the same reason). */
const ROUGH = 2000;

export const pct = (x: number) => (x <= 0 ? '0%' : x < 0.001 ? '<0.1%' : x < 0.0995 ? `${(x * 100).toFixed(1)}%` : `${Math.round(x * 100)}%`);
/** An area in words: hectares under 1 km², then km² -- to a tenth under
 *  10 km², so 149 ha reads 1.5 km² rather than 1 km². */
export const ground = (ha: number) =>
  ha >= 1000 ? `${Math.round(ha / 100).toLocaleString('en-CA')} km²`
  : Math.round(ha) >= 100 ? `${(ha / 100).toFixed(1)} km²` // 99.6 ha too: not "100 ha"
  : `${ha < 10 ? ha.toFixed(1) : Math.round(ha).toLocaleString('en-CA')} ha`;

/** The chart, as the inside of its card: the layer's name and the area
 *  counted, a bar a class -- or, for a layer of one class, its share as one
 *  figure -- and a line underneath that tells a bar's ground when it's
 *  picked. Every value is written out, not left to the colours. */
export function chartHtml(l: ChartLayer, scope: string, r: ReturnType<typeof barsOf>) {
  const head = `<div class="chart-head"><strong>${esc(l.name)}</strong><span>Share of ${esc(scope)} · ${ground(r.area)}</span></div>`;
  const covers = r.area && r.mapped / r.area < 0.98 ? `Mapped on ${pct(r.mapped / r.area)} of it` : '';
  const foot = (text: string) => `<p class="chart-foot" data-rest="${esc(text)}">${esc(text)}</p>`;
  const source = [r.rough ? 'Approximate: few sample points this close in' : '', l.source ? `Source: ${l.source}` : ''].filter(Boolean).join(' · ');
  if (r.bars.length === 1) {
    const b = r.bars[0];
    return (
      head +
      `<div class="chart-figure"><b>${pct(b.share)}</b><span>is ${esc(b.label.toLowerCase())}: ${ground(b.ha)}</span></div>` +
      foot(source)
    );
  }
  const bi = bivariateOf(r.bars);
  const hint = (what: string) => `<p class="chart-hint">✨ Click any ${what} to filter the map.</p>`;
  if (bi) return head + hint('square') + gridHtml(r, bi, scope, covers) + foot([covers, source].filter(Boolean).join(' · '));
  const most = Math.max(...r.bars.map((b) => b.share)) || 1;
  const rows = r.bars
    .map(
      (b) =>
        `<li><button type="button" class="bar" aria-pressed="false" data-k="${b.of.join(',')}" data-tell="${esc(`${b.label}: ${ground(b.ha)}, ${pct(b.share)} of ${scope}${covers ? `, ${pct(r.mapped ? b.ha / r.mapped : 0)} of what's mapped` : ''}`)}">` +
        `<span class="bar-name">${esc(b.label)}</span>` +
        `<span class="bar-track"><i style="width:${((b.share / most) * 100).toFixed(1)}%;--k:${esc(b.colour)}"></i></span>` +
        `<span class="bar-val">${pct(b.share)}</span></button></li>`,
    )
    .join('');
  return head + hint('bar') + `<ul class="chart-bars">${rows}</ul>` + foot([covers, source].filter(Boolean).join(' · '));
}

/** A bivariate layer's chart: its nine combinations as a 3x3 grid, one
 *  score up the side (high at the top) and the other along the bottom (high
 *  on the right), each square in the map's colour with its share written in
 *  it. Each a bar as the others are: clicked, picked out on the map. */
function gridHtml(r: ReturnType<typeof barsOf>, bi: NonNullable<ReturnType<typeof bivariateOf>>, scope: string, covers: string) {
  const cells: string[] = new Array(9);
  r.bars.forEach((b, i) => {
    const { row, col } = bi.cells[i];
    const [cr, cg, cb] = [1, 3, 5].map((k) => parseInt(b.colour.slice(k, k + 2), 16));
    const dark = 0.299 * cr + 0.587 * cg + 0.114 * cb < 140;
    cells[row * 3 + col] =
      `<button type="button" class="bar bi-cell${dark ? ' dark' : ''}" aria-pressed="false" style="--k:${esc(b.colour)}" data-k="${b.of.join(',')}" aria-label="${esc(`${b.label}: ${pct(b.share)}`)}" data-tell="${esc(`${b.label}: ${ground(b.ha)}, ${pct(b.share)} of ${scope}${covers ? `, ${pct(r.mapped ? b.ha / r.mapped : 0)} of what's mapped` : ''}`)}">${pct(b.share)}</button>`;
  });
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return (
    `<div class="chart-bi"><span class="bi-y">${esc(cap(bi.y))} <i>→</i></span>` +
    `<div class="bi-grid" role="group" aria-label="${esc(`${cap(bi.y)} against ${bi.x}`)}">${cells.join('')}</div>` +
    `<span class="bi-x">${esc(cap(bi.x))} <i>→</i></span></div>`
  );
}
