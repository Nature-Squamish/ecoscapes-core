// In short: Fills a report template in for one area, in the browser: counts
// each layer it names inside the area (and across the study area, to compare),
// then writes its words, numbers and charts, and leaves a place for each map.
/** The report for an area, from its template (template.ts, read when the
 *  site was built) and the area's shape.
 *
 *  Every count is made once and kept: a layer inside the area, a layer across
 *  the study area, a layer against protected areas inside the area, and land
 *  cover against ecosystem services' value (shared/lib/area-count.ts). Each
 *  is counted from the layers' counting copies: every pixel of the data's
 *  own grid, at the area its authors give it (0.09 ha a 30 m pixel). A layer
 *  without one is counted as before: a small area pixel by pixel from the
 *  map's full-detail tiles, a large one from the layer's sample.
 *
 *  A layer the template lists as pending writes "data coming" wherever it is
 *  asked for, so the report reads whole while the layers come in.
 *
 *  Each measure is read against its policy target (the template's, or one
 *  the reader sets): the radar's outer ring, the gauges' marks, the gaps.
 *  The counts are kept, so a changed target writes the report again at
 *  once. */
import { PMTiles } from 'pmtiles';
import { countAll, type CountGrid, type Joint, type Sample, type Shape, type Source } from '../../shared/lib/area-count';
import { barsOf, classTable, ground, pct, type ChartLayer } from '../../shared/story/chart';
import { valueOf } from '../../shared/lib/model';
import { esc, inline } from '../../shared/story/parse';
import { paired } from './paired';
import type { Block, Tag } from './template';

export type ReportLayer = ChartLayer & {
  id: string;
  src: string;
  sample?: Sample;
  values?: Record<number, number>;
  /** Its counting copy: what the report counts from, on `grid`. */
  count?: { src: string; z: number; fitted?: boolean };
};
export type ReportTarget = { id: string; name: string; text: string; national?: { target: string; text: string }; global?: { target: string; text: string } };
export type ReportConfig = {
  title: string;
  blocks: Block[];
  /** Each measure: its layer, the places in its key that count, its words,
   *  how it's read and the target it's read against. */
  measures: Record<string, ReportMeasure>;
  unfolded: string[];
  pending: string[];
  layers: Record<string, ReportLayer>;
  docs: Record<string, string[]>;
  targets: Record<string, ReportTarget>;
  study: Shape;
  /** The grid the layers' counting copies are on (area-count.ts CountGrid). */
  grid?: CountGrid;
};
/** A map the report shows, for snapshot.ts to draw: its layers, bottom first
 *  (those `over` it drawn as outlines, protected areas hatched), and whether
 *  it's the inset (the whole study area, the area marked on it). */
export type MapAsk = { layers: string[]; over: string[]; inset?: boolean };
export type ReportMeasure = {
  layer: string;
  classes: number[];
  says: string;
  pending: boolean;
  reads: 'share' | 'protected' | 'within';
  /** For `reads: within`: the measure whose ground it's read as a share of. */
  within?: string;
  indicator: string;
  target?: number;
  targetFrom?: string;
};
/** Targets the reader set, by measure, as percentages. */
export type Targets = Record<string, number>;

const PROTECTED = __PROTECTED_LAYER__;

/** How the area's numbers were counted, for the report's notes on its data. */
const howCounted = (c: Joint) => {
  const g = c.grid;
  if (!g) return `Counted ${c.fine ? 'from every pixel of the full-detail maps (about 25 m)' : 'from a grid of points about 200 m apart across each map'}, each weighted by the ground it covers.`;
  if (!g.ha) return 'Counted from every pixel of the layers\' own data, each at the ground it covers.';
  const [sx, sy] = g.size;
  const px = sx === sy ? `${+sx.toFixed(2)} m` : `${+sx.toFixed(2)} by ${+sy.toFixed(2)} m`;
  return `Counted from every ${px} pixel of the layers' own data (${+g.ha.toFixed(4)} ha each), as the data's authors count it.`;
};
const COMING = '<span class="r-coming">data coming</span>';

/** The report for an area: `render` writes it, with the targets given (any
 *  not given are the template's), counting on the first call only. */
export function makeReport(cfg: ReportConfig, area: Shape, name: string) {
  const pending = new Set(cfg.pending);
  const built = (id: string) => !pending.has(id) && !!cfg.layers[id];
  // One source a layer for the report's life: its decoded tiles are kept
  // with it (area-count.ts), so each is fetched once however many counts
  // read it.
  const sources = new Map<string, Source>();
  const source = (id: string): Source => {
    let s = sources.get(id);
    if (!s) {
      const l = cfg.layers[id], pm = new PMTiles(l.src);
      const cp = l.count && cfg.grid ? new PMTiles(l.count.src) : null;
      let totals: Promise<Record<string, number[]>> | undefined;
      s = {
        sample: l.sample!,
        tile: async (x, y) => {
          const t = await pm.getZxy(12, x, y);
          return t?.data ?? null;
        },
        ...(cp
          ? {
              count: {
                piece: async (x: number, y: number) => (await cp.getZxy(l.count!.z, x, y))?.data ?? null,
                totals: () =>
                  (totals ??= cp.getMetadata().then((m) => ((m as { counting?: { totals?: Record<string, number[]> } }).counting?.totals ?? {}))),
              },
            }
          : {}),
      };
      sources.set(id, s);
    }
    return s;
  };
  // ---- Counting, once each -------------------------------------------------
  const kept = new Map<string, Promise<Joint>>();
  const counted = (key: string, ids: string[], within: Shape[]) => {
    let p = kept.get(key);
    if (!p) {
      kept.set(key, (p = countAll(ids.map(source), within, cfg.grid)));
      // One that failed (a dropped connection) is forgotten: asked for again
      // the next time the report is written.
      p.catch(() => kept.get(key) === p && kept.delete(key));
    }
    return p;
  };
  const here = (id: string) => counted(`here:${id}`, [id], [cfg.study, area]);
  const whole = (id: string) => counted(`whole:${id}`, [id], [cfg.study]);
  const both = (a: string, b: string, of: 'here' | 'whole' = 'here') =>
    counted(`${of === 'here' ? 'both' : 'bothw'}:${a}:${b}`, [a, b], of === 'here' ? [cfg.study, area] : [cfg.study]);
  const tables = new Map<string, Int16Array>();
  const table = (id: string) => tables.get(id) ?? tables.set(id, classTable(cfg.layers[id])).get(id)!;

  /** The share of the counted ground in a measure's classes, or (no
   *  classes) wherever the layer has data. */
  const shareIn = (c: Joint, id: string, classes?: number[]) => {
    const t = table(id);
    let ha = 0;
    for (let b = 1; b < 256; b++) if (!classes || classes.includes(t[b])) ha += c.ha[b];
    return c.area ? ha / c.area : 0;
  };
  /** A measure's or a layer's share, here or across the study area. */
  async function share(what: string, of: 'here' | 'whole') {
    const m = cfg.measures[what];
    const id = m ? m.layer : what;
    if (!built(id) || (m && m.pending)) return null;
    return shareIn(await (of === 'here' ? here : whole)(id), id, m?.classes);
  }
  /** How much of a measure's ground, here or across the study area, is in
   *  protected areas. */
  async function protectedShare(mid: string, of: 'here' | 'whole' = 'here') {
    const m = cfg.measures[mid];
    if (!m || m.pending || !built(m.layer) || !built(PROTECTED)) return null;
    const c = await both(m.layer, PROTECTED, of);
    const t = table(m.layer);
    let all = 0, safe = 0;
    for (let a = 1; a < 256; a++) {
      if (!m.classes.includes(t[a])) continue;
      for (let b = 0; b < 256; b++) {
        const ha = c.ha[a * 256 + b];
        all += ha;
        if (b) safe += ha;
      }
    }
    return all ? safe / all : 0;
  }
  /** The other way round: how much of the protected ground, here or across
   *  the study area, is in a measure's classes (of the protected ground
   *  where its layer has data). */
  async function ofProtected(mid: string, of: 'here' | 'whole' = 'here') {
    const m = cfg.measures[mid];
    if (!m || m.pending || !built(m.layer) || !built(PROTECTED)) return null;
    const c = await both(m.layer, PROTECTED, of);
    const t = table(m.layer);
    let all = 0, inIt = 0;
    for (let a = 1; a < 256; a++) {
      if (t[a] < 0) continue;
      for (let b = 1; b < 256; b++) {
        const ha = c.ha[a * 256 + b];
        all += ha;
        if (m.classes.includes(t[a])) inIt += ha;
      }
    }
    return all ? inIt / all : 0;
  }
  /** How much of another measure's ground (`within`), here or across the
   *  study area, is in a measure's classes: of the degraded ground, the
   *  share flagged for restoration. Counted where both layers have data. */
  async function withinShare(mid: string, of: 'here' | 'whole') {
    const m = cfg.measures[mid], w = m && m.within ? cfg.measures[m.within] : undefined;
    if (!m || !w || m.pending || w.pending || !built(m.layer) || !built(w.layer)) return null;
    const c = await both(m.layer, w.layer, of);
    const t = table(m.layer), u = table(w.layer);
    let all = 0, inIt = 0;
    for (let a = 1; a < 256; a++) {
      if (t[a] < 0) continue;
      for (let b = 1; b < 256; b++) {
        if (!w.classes.includes(u[b])) continue;
        const ha = c.ha[a * 256 + b];
        all += ha;
        if (m.classes.includes(t[a])) inIt += ha;
      }
    }
    return all ? inIt / all : 0;
  }
  /** A measure as it's read against its target. */
  const read = (mid: string, of: 'here' | 'whole') => {
    const r = cfg.measures[mid]?.reads;
    return r === 'protected' ? protectedShare(mid, of) : r === 'within' ? withinShare(mid, of) : share(mid, of);
  };
  const haOf = async (id: string) => {
    const c = await here(id);
    let ha = 0;
    for (let b = 1; b < 256; b++) ha += c.ha[b];
    return ha;
  };

  return { render };
  async function render(set: Targets = {}) {
    /** A measure's target as a share (0-1), or null with none. */
    const targetOf = (mid: string) => {
      const t = set[mid] ?? cfg.measures[mid]?.target;
      return t === undefined ? null : t / 100;
    };
    const changed = (mid: string) => set[mid] !== undefined && set[mid] !== cfg.measures[mid]?.target;
    // ---- The words -----------------------------------------------------------
    // The ground counted, here and across the study area: any layer's counts
    // carry it.
    const any = Object.keys(cfg.layers).find(built)!;
    const studyArea = (await whole(any)).area;
    const counts = await here(any);
    async function inlineTag(t: Tag): Promise<string> {
      const [a] = t.args;
      switch (t.name) {
        case 'title':
          return esc(cfg.title);
        case 'date':
          return new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
        case 'area':
          return a === 'name' ? esc(name) : a === 'hectares' ? ground(counts.area) : pct(counts.area / studyArea);
        case 'says':
          return esc(cfg.measures[a]?.says ?? '');
        case 'share':
        case 'region-share': {
          const s = await share(a, t.name === 'share' ? 'here' : 'whole');
          return s === null ? COMING : `<b>${pct(s)}</b>`;
        }
        case 'protected': {
          const s = await protectedShare(a);
          return s === null ? COMING : `<b>${pct(s)}</b>`;
        }
        case 'of-protected':
        case 'region-of-protected': {
          const s = await ofProtected(a, t.name === 'of-protected' ? 'here' : 'whole');
          return s === null ? COMING : `<b>${pct(s)}</b>`;
        }
        case 'value':
        case 'region-value': {
          const s = await read(a, t.name === 'value' ? 'here' : 'whole');
          return s === null ? COMING : `<b>${pct(s)}</b>`;
        }
        case 'target': {
          const g = targetOf(a);
          return g === null ? '' : `<b>${pct(g)}</b>`;
        }
        case 'gap': {
          const s = await read(a, 'here'), g = targetOf(a);
          return s === null || g === null ? COMING : gapWords(s, g);
        }
      }
      return '';
    }
    async function words(text: string, line: number) {
      const parts = text.split(/(\{\{[^}]*\}\})/);
      const out: string[] = [];
      for (const p of parts) {
        const m = p.match(/^\{\{\s*([^}]*?)\s*\}\}$/);
        if (m) {
          const [name, ...args] = m[1].split(/\s+/);
          out.push(await inlineTag({ name, args, line }));
        } else out.push(inline(p));
      }
      return out.join('');
    }

    // ---- What draws ------------------------------------------------------------
    const maps: MapAsk[] = [];
    async function blockTag(t: Tag): Promise<string> {
      const a = t.args;
      switch (t.name) {
        case 'inset-map':
          maps.push({ layers: [], over: [], inset: true });
          return `<figure class="r-map r-inset" data-map="${maps.length - 1}"><div class="r-shot"></div><figcaption>The area, in the EcoScapes study area.</figcaption></figure>`;
        case 'map': {
          const k = a.indexOf('over');
          const main = (k < 0 ? a : a.slice(0, k)).filter(built), over = (k < 0 ? [] : a.slice(k + 1)).filter(built);
          if (!(k < 0 ? a : a.slice(0, k)).every(built)) return `<figure class="r-map r-pending"><p>${esc(cfg.layers[a[0]]?.name ?? a[0])}: ${COMING}</p></figure>`;
          maps.push({ layers: main, over });
          // Two measures against each other: their grid (below) is the key.
          const nine = (l: ReportLayer) => l.legend.length === 9 && l.legend.every((e) => paired(e.label));
          const key = main
            .map((id) => cfg.layers[id])
            .map((l) => `<div class="r-key"><b>${esc(l.name)}</b>${nine(l) ? '<span>Coloured as in the grid below.</span>' : `<ul>${l.legend.map((e) => `<li><i style="--k:${esc(e.colour)}"></i>${esc(e.label)}</li>`).join('')}</ul>`}</div>`)
            .join('');
          const overKey = over.length ? `<ul class="r-over">${over.map((id) => `<li class="${id === PROTECTED ? 'hatch' : 'edge'}"><i></i>${esc(cfg.layers[id].name)}</li>`).join('')}</ul>` : '';
          return `<figure class="r-map" data-map="${maps.length - 1}"><div class="r-shot"></div><figcaption>${key}${overKey}</figcaption></figure>`;
        }
        case 'gauge': {
          const m = cfg.measures[a[0]];
          const s = await read(a[0], 'here'), w = await read(a[0], 'whole');
          if (s === null) return `<div class="r-gauge r-pending"><p><b>${esc(label(a[0]))}</b>: ${esc(m.indicator)}, ${COMING}</p></div>`;
          return gauge(s, w, targetOf(a[0]), m, changed(a[0]));
        }
        case 'radar': {
          // A measure written with a * after it (T2*) is labelled so, for a
          // footnote the words below the chart give.
          const rows = await Promise.all(
            a.map(async (arg) => {
              const m = arg.replace(/\*+$/, '');
              return { m: label(m) + arg.slice(m.length), here: await read(m, 'here'), target: targetOf(m) };
            }),
          );
          return radar(rows);
        }
        case 'target-table': {
          // The targets are the reader's to change, under Set your own
          // targets below the table (folded until opened): each a box, and
          // the report written again when one changes (ReportPage.astro).
          const rows = await Promise.all(a.map(async (m) => ({ m, here: await read(m, 'here'), whole: await read(m, 'whole'), target: targetOf(m) })));
          const any = a.some(changed);
          return (
            '<table class="r-table"><thead><tr><th>Target</th><th>Indicator</th><th>Here</th><th>Study area</th><th>Target</th><th>Gap</th></tr></thead><tbody>' +
            rows
              .map(({ m, here: h, whole: w, target: g }) => {
                const me = cfg.measures[m], t = cfg.targets[m.replace(/-.*/, '')];
                const from = changed(m) ? 'Set for this report' : me.targetFrom ?? '';
                const box = g === null ? '' : `<span class="r-tgt${changed(m) ? ' mine' : ''}">${pct(g)}</span>`;
                return (
                  `<tr><td><b>${esc(label(m))}</b> ${esc(t?.name ?? '')}</td><td>${esc(me.indicator)}${from ? `<small>Target: ${esc(from)}</small>` : ''}</td>` +
                  `<td>${h === null ? COMING : `<b>${pct(h)}</b>`}</td><td>${w === null ? '' : pct(w)}</td><td>${box}</td><td>${h === null || g === null ? '' : gapCell(h, g)}</td></tr>`
                );
              })
              .join('') +
            '</tbody></table>' +
            `<details class="r-targets"><summary>Set your own targets</summary>` +
            `<p class="r-set-note">${any ? 'Some targets here are your own, not the framework\'s; the report reads against them throughout. <button type="button" class="r-reset" data-reset>Back to the framework\'s targets</button>' : 'The targets are the Kunming-Montreal Global Biodiversity Framework\'s where it sets a number, and placeholders (30%) where it doesn\'t. Change any to one that fits this place; the report reads against yours throughout, and keeps them in its link.'}</p>` +
            `<div class="r-set-boxes">` +
            rows
              .filter((r) => r.target !== null)
              .map(({ m, target: g }) => `<label class="r-set${changed(m) ? ' mine' : ''}"><b>${esc(label(m))}</b><input type="number" min="0" max="100" step="1" inputmode="numeric" data-target="${esc(m)}" value="${Math.round(g! * 100)}" aria-label="${esc(`${label(m)} target, percent`)}" />%</label>`)
              .join('') +
            `</div></details>`
          );
        }
        case 'bars': {
          if (!built(a[0])) return `<p>${esc(a[0])}: ${COMING}</p>`;
          const l = cfg.layers[a[0]], c = await here(a[0]);
          const r = barsOf(l, l.legend, c);
          const most = Math.max(...r.bars.map((b) => b.share)) || 1;
          return (
            `<figure class="r-bars"><figcaption><b>${esc(l.name)}</b>: share of the area</figcaption><ul>` +
            r.bars.map((b) => `<li><span>${esc(b.label)}</span><span class="r-track"><i style="width:${((b.share / most) * 100).toFixed(1)}%;--k:${esc(b.colour)}"></i></span><span>${pct(b.share)}</span></li>`).join('') +
            '</ul></figure>'
          );
        }
        case 'grid':
          return built(a[0]) ? grid(cfg.layers[a[0]], await here(a[0])) : `<p>${esc(a[0])}: ${COMING}</p>`;
        case 'value-by':
          return built(a[0]) && built(a[1]) ? valueBy(cfg.layers[a[0]], cfg.layers[a[1]], await both(a[1], a[0])) : `<p>${COMING}</p>`;
        case 'docs': {
          const paras = cfg.docs[`${a.slice(0, -1).join(' ')}|${a.at(-1)}`] ?? [];
          return paras.length ? `<div class="r-docs"><p class="r-docs-head">From the EcoScapes documentation</p>${paras.map((p) => `<p>${esc(p)}</p>`).join('')}</div>` : '';
        }
        case 'align': {
          const t = cfg.targets[a[0]];
          if (!t) return '';
          return (
            `<div class="r-align"><p><b>${esc(t.name)}.</b> ${esc(t.text)}</p>` +
            [t.national && `<li>Canada's 2030 Nature Strategy, Target ${esc(t.national.target)}: ${esc(t.national.text)}</li>`, t.global && `<li>Kunming-Montreal Global Biodiversity Framework, Target ${esc(t.global.target)}: ${esc(t.global.text)}</li>`]
              .filter(Boolean)
              .join('')
              .replace(/^(.+)$/, '<ul>$1</ul>') +
            '</div>'
          );
        }
        case 'sources': {
          const used = [...new Set([...kept.keys()].flatMap((k) => k.split(':').slice(1)))].filter(built).map((id) => cfg.layers[id]);
          return (
            '<div class="r-sources"><p class="r-docs-head">The data</p><ul>' +
            used.map((l) => `<li><b>${esc(l.name)}</b>${l.source ? `: ${esc(l.source)}` : ''}</li>`).join('') +
            (cfg.pending.length ? `<li>Coming: ${cfg.pending.map(esc).join(', ')}</li>` : '') +
            `</ul><p>${howCounted(counts)}</p></div>`
          );
        }
      }
      return '';
    }

    async function blocks(bs: Block[]): Promise<string> {
      const out: string[] = [];
      let open: '' | 'section' | 'details' = '';
      let folds = 0;
      // A chart straight before the documentation's words, or a paragraph
      // reading it: side by side.
      const beside = ['bars', 'grid', 'value-by'];
      const pairs = (b: Block, next?: Block) => b.kind === 'tag' && beside.includes(b.tag.name) && !!next && ((next.kind === 'tag' && next.tag.name === 'docs') || next.kind === 'para');
      for (const [i, b] of bs.entries()) {
        const next = bs[i + 1];
        if (pairs(b, next)) {
          const right = next.kind === 'para' ? `<p>${await words(next.text, next.line)}</p>` : await blockTag((next as { tag: Tag }).tag);
          out.push(`<div class="r-beside">${await blockTag((b as { tag: Tag }).tag)}<div>${right}</div></div>`);
          continue;
        }
        if (i > 0 && pairs(bs[i - 1], b)) continue;
        if (b.kind === 'heading') {
          const h = await words(b.text, b.line);
          // Each section on a page of its own, after the overview; but a ##
          // straight under the title is its subtitle (the area's name). Every
          // section but those `unfolded` is a focus, folded until opened, with
          // its gauge's reading beside its heading.
          if (b.level === 2 && !(i > 0 && bs[i - 1].kind === 'heading' && (bs[i - 1] as { level: number }).level === 1)) {
            if (open) out.push(`</div></${open}>`);
            if (cfg.unfolded.includes(b.text)) {
              out.push(`<section class="r-section"><h2>${h}</h2><div>`);
              open = 'section';
            } else {
              let badge = '';
              const end = bs.findIndex((x, k) => k > i && x.kind === 'heading' && x.level === 2);
              const g = bs.slice(i + 1, end < 0 ? undefined : end).find((x) => x.kind === 'tag' && x.tag.name === 'gauge') as { tag: Tag } | undefined;
              if (g) {
                const s = await read(g.tag.args[0], 'here'), t = targetOf(g.tag.args[0]);
                badge = s === null ? '<span class="r-badge">data coming</span>' : `<span class="r-badge${t !== null && gapOf(s, t) >= 0 ? ' met' : ''}"><b>${pct(s)}</b>${t === null ? '' : ` of ${pct(t)}`}</span>`;
              }
              out.push(`<details class="r-section r-fold" data-fold="${folds++}"><summary><h2>${h}</h2>${badge}</summary><div>`);
              open = 'details';
            }
            continue;
          }
          out.push(`<h${b.level}>${h}</h${b.level}>`);
        } else if (b.kind === 'para') out.push(`<p>${await words(b.text, b.line)}</p>`);
        else if (b.kind === 'tag') out.push(await blockTag(b.tag));
        else if (b.kind === 'if') {
          const there = b.layers.every(built) && (await Promise.all(b.layers.map(haOf))).every((ha) => ha > 0);
          if (there) out.push(await blocks(b.blocks));
        }
      }
      if (open) out.push(`</div></${open}>`);
      return out.join('');
    }
    // The sources last, once everything else has been counted.
    const sourcesAt: Tag[] = [];
    const hold = (bs: Block[]) => bs.map((b) => (b.kind === 'tag' && b.tag.name === 'sources' ? (sourcesAt.push(b.tag), { kind: 'para', text: '\u0000sources', line: b.tag.line } as Block) : b));
    let html = await blocks(hold(cfg.blocks));
    for (const t of sourcesAt) html = html.replace('<p>\u0000sources</p>', await blockTag(t));
    return { html, maps };
  }
}

/** A measure's name on the radar and in the table: its target's ("T1S"). */
const label = (mid: string) => mid.replace(/-.*/, '');
/** Points between a reading and its target, as the two are shown, so "30%
 *  of 30%" is met everywhere it's said: whole percents, or tenths where
 *  either is under 10% and written with one ("4.6% of 5%" is short). */
const gapOf = (s: number, g: number) =>
  Math.min(s, g) < 0.1 && Math.min(s, g) > 0 ? (Math.round(s * 1000) - Math.round(g * 1000)) / 10 : Math.round(s * 100) - Math.round(g * 100);
/** How far a reading is from its target, in words. */
function gapWords(s: number, g: number) {
  const d = gapOf(s, g);
  const pts = (n: number) => `<b>${n} point${n === 1 ? '' : 's'}</b>`;
  return d >= 0 ? (d === 0 ? 'right at the target' : `${pts(d)} past the target`) : `${pts(-d)} short of the target`;
}
function gapCell(s: number, g: number) {
  const d = gapOf(s, g);
  return d >= 0 ? '<span class="r-met">Met</span>' : `<span class="r-short">${d}</span>`;
}

// ---- The charts ---------------------------------------------------------------
const NAVY = '#0b4577', BLUE = '#1f75a6', SKY = '#88c3c7', LINE = '#d5dde3';

const GOLD = '#d9a400';

/** The half-circle gauge: the reading here, its target marked on the
 *  arc in gold, and how far off it is; the study area's in the words. */
function gauge(s: number, whole: number | null, g: number | null, m: ReportMeasure, mine: boolean) {
  const r = 70, cx = 90, cy = 86;
  const at = (f: number, rr = r) => [cx - rr * Math.cos(Math.PI * Math.min(1, f)), cy - rr * Math.sin(Math.PI * Math.min(1, f))];
  const [x1, y1] = at(Math.min(0.9999, s));
  const mark = g === null ? '' : (() => {
    const [ix, iy] = at(g, r - 15), [ox, oy] = at(g, r + 15), [tx, ty] = at(g, r + 24);
    return `<line x1="${ix.toFixed(1)}" y1="${iy.toFixed(1)}" x2="${ox.toFixed(1)}" y2="${oy.toFixed(1)}" stroke="${GOLD}" stroke-width="3.5" stroke-linecap="round" />` +
      `<text x="${tx.toFixed(1)}" y="${(ty + 3).toFixed(1)}" text-anchor="${g < 0.4 ? 'end' : g > 0.6 ? 'start' : 'middle'}" class="r-gauge-t">${pct(g)}</text>`;
  })();
  const met = g !== null && gapOf(s, g) >= 0;
  return (
    `<figure class="r-gauge${met ? ' met' : ''}"><svg viewBox="-14 -8 208 108" role="img" aria-label="${esc(`${pct(s)} ${m.indicator}${g === null ? '' : `, against a target of ${pct(g)}`}.`)}">` +
    `<path class="r-g-bg" d="M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}" fill="none" stroke="${LINE}" stroke-width="22" />` +
    (s > 0 ? `<path class="r-g-val" d="M${cx - r},${cy} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}" fill="none" stroke="${met ? '#2f7d4a' : NAVY}" stroke-width="22" />` : '') +
    mark +
    `<text x="${cx}" y="${cy - 6}" text-anchor="middle" class="r-gauge-n">${pct(s)}</text></svg>` +
    `<figcaption>${esc(m.indicator)}` +
    (g === null ? '' : `<span><i></i><span>Target ${pct(g)}${mine ? ' (yours)' : m.targetFrom ? `: ${esc(m.targetFrom)}` : ''}. This area is ${gapWords(s, g)}.</span></span>`) +
    (whole === null ? '' : `<span class="w">Across the study area: ${pct(whole)}</span>`) +
    `</figcaption></figure>`
  );
}

/** One axis a measure: the inner shape each reading here, the outer ring
 *  each target. Scaled to the largest of them, so a ring of 30% targets
 *  isn't a speck in the middle. */
function radar(rows: { m: string; here: number | null; target: number | null }[]) {
  const n = rows.length, cx = 140, cy = 128, R = 88;
  const top = Math.min(1, Math.ceil((Math.max(0.1, ...rows.flatMap((r) => [r.here ?? 0, r.target ?? 0])) * 1.1) / 0.1) * 0.1);
  const pt = (k: number, v: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
    return [cx + (R * Math.min(v, top)) / top * Math.cos(a), cy + (R * Math.min(v, top)) / top * Math.sin(a)];
  };
  const poly = (vs: (number | null)[]) => vs.map((v, k) => pt(k, v ?? 0).map((x) => x.toFixed(1)).join(',')).join(' ');
  const steps = [0.25, 0.5, 0.75, 1].map((f) => f * top);
  const rings = steps.map((f) => `<polygon class="r-r-ring" points="${poly(rows.map(() => f))}" fill="none" stroke="${LINE}" />`).join('');
  const ticks = steps.map((f) => `<text x="${cx + 3}" y="${(pt(0, f)[1] - 2).toFixed(1)}" class="r-radar-s">${pct(f)}</text>`).join('');
  const spokes = rows.map((_, k) => `<line class="r-r-ring" x1="${cx}" y1="${cy}" x2="${pt(k, top)[0].toFixed(1)}" y2="${pt(k, top)[1].toFixed(1)}" stroke="${LINE}" />`).join('');
  const labels = rows
    .map(({ m, here, target }, k) => {
      const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
      const [x, y] = [cx + R * 1.24 * Math.cos(a), cy + R * 1.2 * Math.sin(a)];
      return `<text x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="middle" class="r-radar-l">${esc(m)}<tspan x="${x.toFixed(1)}" dy="12" class="r-radar-v">${here === null ? 'coming' : pct(here)}${target === null ? '' : ` / ${pct(target)}`}</tspan></text>`;
    })
    .join('');
  const hasTargets = rows.every((r) => r.target !== null);
  return (
    `<figure class="r-radar"><svg viewBox="0 0 280 262" role="img" aria-label="${esc(rows.map((r) => `${r.m}: ${r.here === null ? 'data coming' : pct(r.here)}${r.target === null ? '' : ` of a ${pct(r.target)} target`}`).join('; '))}">` +
    rings + spokes + ticks +
    (hasTargets ? `<polygon points="${poly(rows.map((r) => r.target))}" fill="${GOLD}" fill-opacity="0.08" stroke="${GOLD}" stroke-width="2" stroke-dasharray="5 3" />` : '') +
    `<polygon class="r-r-here" points="${poly(rows.map((r) => r.here))}" fill="${SKY}" fill-opacity="0.6" stroke="${BLUE}" stroke-width="2" />` +
    rows.map((r, k) => (r.here === null ? '' : `<circle class="r-r-dot" cx="${pt(k, r.here)[0].toFixed(1)}" cy="${pt(k, r.here)[1].toFixed(1)}" r="2.6" fill="${BLUE}" />`)).join('') +
    labels +
    `</svg><figcaption><span class="here"><i></i>This area today</span>${hasTargets ? '<span class="whole"><i></i>The targets</span>' : ''}</figcaption></figure>`
  );
}

/** A nine-class layer as its 3x3 key, each cell its share of the area: the
 *  first measure across, low to high, the second up. */
function grid(l: ReportLayer, c: Joint) {
  const r = barsOf({ ...l, kind: 'classes' }, l.legend, c);
  const cells = r.bars.map((b) => {
    const p = paired(b.label);
    return p ? { ...p, b } : null;
  });
  if (cells.some((c) => !c)) return '';
  const [xName, yName] = [cells[0]!.xName, cells[0]!.yName];
  const at = (x: number, y: number) => cells.find((c) => c!.x === x && c!.y === y)!.b;
  let rows = '';
  for (let y = 2; y >= 0; y--)
    for (let x = 0; x < 3; x++) {
      const b = at(x, y);
      rows += `<div class="r-cell" style="--k:${esc(b.colour)}" title="${esc(b.label)}"><b>${pct(b.share)}</b></div>`;
    }
  return (
    `<figure class="r-grid"><div class="r-grid-y">${esc(yName)} <span>low → high</span></div><div class="r-cells">${rows}</div>` +
    `<div class="r-grid-x">${esc(xName)} <span>low → high</span></div><figcaption>Each square's share of the area. The top-right four are moderate to high on both.</figcaption></figure>`
  );
}

/** For each class of `by` (land cover), its share of the area beside its
 *  share of `value`'s worth (ecosystem services, in dollars a hectare). */
function valueBy(value: ReportLayer, by: ReportLayer, c: Joint) {
  const t = classTable(by);
  const area = new Float64Array(by.legend.length), worth = new Float64Array(by.legend.length);
  for (let a = 1; a < 256; a++) {
    if (t[a] < 0) continue;
    for (let b = 1; b < 256; b++) {
      const ha = c.ha[a * 256 + b];
      if (!ha) continue;
      area[t[a]] += ha;
      worth[t[a]] += ha * valueOf({ lo: value.enc.lo, hi: value.enc.hi, values: value.values }, b);
    }
  }
  const A = area.reduce((s, x) => s + x, 0), W = worth.reduce((s, x) => s + x, 0);
  const rows = by.legend
    .map((e, i) => ({ e, a: A ? area[i] / A : 0, w: W ? worth[i] / W : 0 }))
    .filter((r) => r.a > 0 || r.w > 0)
    .sort((p, q) => q.w - p.w);
  const most = Math.max(...rows.flatMap((r) => [r.a, r.w]), 0.01);
  return (
    `<figure class="r-value"><figcaption><span class="w"><i></i>Share of the value</span><span class="a"><i></i>Share of the area</span></figcaption><ul>` +
    rows
      .map((r) => `<li><span>${esc(r.e.label)}</span><span class="r-pair"><i class="w" style="width:${((r.w / most) * 100).toFixed(1)}%"></i><i class="a" style="width:${((r.a / most) * 100).toFixed(1)}%"></i></span><span>${pct(r.w)}<small>${pct(r.a)}</small></span></li>`)
      .join('') +
    `</ul></figure>`
  );
}
