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
import { paired, parts } from './paired';
import { answerList, codeChip, headingOf, keyFigure, km2, kmOf, listOf, protectedBars, SPLIT, valueTop, type Answer, type Palette } from './plain';
import type { Block, Tag, Term } from './template';

export type ReportLayer = ChartLayer & {
  id: string;
  src: string;
  sample?: Sample;
  values?: Record<number, number>;
  /** The documentation has more on it: the panel puts an (i) by its map's button. */
  doc?: boolean;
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
  /** The EcoScapes version it was made with ("2.8.1, build 189"). */
  version: string;
  /** The grid the layers' counting copies are on (area-count.ts CountGrid). */
  grid?: CountGrid;
  /** The question-and-answer report (template.ts Settings), its targets' colours and its layers' credits. */
  layout?: 'questions';
  colours?: Record<string, string>;
  credits?: Record<string, string>;
};
/** A map the report shows, for snapshot.ts to draw: its layers, bottom first
 *  (those `over` it drawn as outlines, protected areas hatched), and whether
 *  it's the inset (the whole study area, the area marked on it), or the
 *  locator (the whole study area large, the area boxed, a call-out of it
 *  close up). */
export type MapAsk = { layers: string[]; over: string[]; inset?: boolean; locator?: boolean; page?: boolean; split?: SplitAsk };
/** A map of one kind of ground in two colours: a layer's bytes that are it, and another's that part it
 *  (the land protected, say). `rest`: the second's ground outside the first drawn too, faintly. */
export type SplitAsk = { layer: string; bytes: number[]; by: string; byBytes: number[]; palette: Palette; rest: boolean; only?: 'yes' | 'no' | 'all' };
export type ReportMeasure = {
  layer: string;
  classes: number[];
  says: string;
  pending: boolean;
  reads: 'share' | 'protected' | 'within';
  /** For `reads: within`: the measure whose ground it's read as a share of. */
  within?: string;
  indicator: string;
  /** Its words for when the area has none of what it counts. */
  none?: string;
  target?: number;
  targetFrom?: string;
  name?: string;
};
/** Targets the reader set, by measure, as percentages. */
export type Targets = Record<string, number>;

const PROTECTED = __PROTECTED_LAYER__;
/** The measure of the protected areas' layer that counts parks and reserves, apart from other conserved land
 *  ({{protected-bars}}): the template's, by this name. */
const STRICT = 'parks';
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How the area's numbers were counted, for the report's notes on its data. */
const howCounted = (c: Joint) => {
  const g = c.grid;
  if (!g) return `Counted ${c.fine ? 'from every pixel of the full-detail maps (about 25 m)' : 'from a grid of points about 200 m apart across each map'}, each weighted by the ground it covers.`;
  if (!g.ha) return 'Counted from every pixel of the layers\' own data, each at the ground it covers.';
  const [sx, sy] = g.size;
  const px = sx === sy ? `${+sx.toFixed(2)} m` : `${+sx.toFixed(2)} by ${+sy.toFixed(2)} m`;
  return `Counted from every ${px} pixel of the layers' own data (${+g.ha.toFixed(4)} ha each), as the data's authors count it. Figures that set two maps against each other (the protected share, what lies within another map) over a large area are counted from a grid of points about 200 m apart instead.`;
};
const COMING = '<span class="r-coming">data coming</span>';
/** A list item's line, as template.ts keeps it ("- ", "* " or "1. "): here
 *  too, so the page doesn't load the template reader (and its YAML). */
const LIST_ITEM = /^(?:[-*]|\d+\.)\s+/;

/** A tile, asked for again (up to three times, a moment apart) when it comes
 *  back empty or cut short: a server under load can answer a range with too
 *  few bytes, which would stop the whole report as a picture that can't be
 *  decoded. A WebP says its own length (RIFF, then the size of the rest). */
const whole = (d: ArrayBuffer) => {
  if (d.byteLength < 12) return false;
  const v = new DataView(d);
  return v.getUint32(0) !== 0x52494646 /* not RIFF: not ours to judge */ || v.getUint32(4, true) + 8 === d.byteLength;
};
async function getTile(pm: PMTiles, z: number, x: number, y: number) {
  for (let k = 0; ; k++) {
    const t = await pm.getZxy(z, x, y);
    if (!t || whole(t.data) || k === 3) return t;
    await new Promise((r) => setTimeout(r, 200 * (k + 1)));
  }
}

/** The report for an area: `render` writes it, with the targets given (any
 *  not given are the template's), counting on the first call only. */
export function makeReport(cfg: ReportConfig, area: Shape, name: string) {
  const pending = new Set(cfg.pending);
  const built = (id: string) => !pending.has(id) && !!cfg.layers[id];
  // One source a layer while the report is counting: its decoded tiles are
  // kept with it (area-count.ts), so each is fetched once however many
  // counts read it. Let go once the report is written (render, below): the
  // counts themselves are kept, and a whole study area's decoded pieces are
  // some 15 MB a layer.
  const sources = new Map<string, Source>();
  const source = (id: string): Source => {
    let s = sources.get(id);
    if (!s) {
      const l = cfg.layers[id], pm = new PMTiles(l.src);
      const cp = l.count && cfg.grid ? new PMTiles(l.count.src) : null;
      let totals: Promise<Record<string, number[]>> | undefined;
      // PMTiles keeps a file's header as a promise, failed or not, so one
      // dropped connection would fail this layer for the rest of the visit.
      // A failed read drops the layer's source instead: the count is asked
      // for again the next time the report is written (counted, below), and
      // makes a fresh one that reads the header again.
      const mended = <T>(p: Promise<T>) =>
        p.catch((err) => {
          if (sources.get(id) === me) sources.delete(id);
          throw err;
        });
      const me: Source = {
        sample: l.sample!,
        tile: async (x, y) => (await mended(getTile(pm, 12, x, y)))?.data ?? null,
        ...(cp
          ? {
              count: {
                piece: async (x: number, y: number) => (await mended(getTile(cp, l.count!.z, x, y)))?.data ?? null,
                totals: () =>
                  (totals ??= mended(cp.getMetadata().then((m) => ((m as { counting?: { totals?: Record<string, number[]> } }).counting?.totals ?? {})))),
              },
            }
          : {}),
      };
      sources.set(id, (s = me));
    }
    return s;
  };
  // ---- Counting, once each -------------------------------------------------
  // No more than a few counts at once: each fetches and decodes its pieces
  // all together, and dozens at once would hold every one of them in memory
  // together and crowd the connection. The rest wait their turn, in order.
  const AT_ONCE = 4;
  let running = 0;
  const queue: (() => void)[] = [];
  const turn = <T>(f: () => Promise<T>) =>
    new Promise<void>((go) => (running < AT_ONCE ? (running++, go()) : queue.push(go)))
      .then(f)
      .finally(() => {
        // The slot handed straight to the next waiting, so none jumps in.
        const next = queue.shift();
        if (next) next();
        else running--;
      });
  const kept = new Map<string, Promise<Joint>>();
  const counted = (key: string, ids: string[], within: Shape[]) => {
    let p = kept.get(key);
    if (!p) {
      kept.set(key, (p = turn(() => countAll(ids.map(source), within, cfg.grid))));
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
  /** What a measure counts from, if the area has (next to) none of it: the
   *  ground it's a share of (for T3, its best habitat; for T2, the degraded
   *  ground). Then its reading is 0% for want of anything to count, not
   *  because the area falls short, and the report says so. Null when there's
   *  enough to count. */
  async function nothing(mid: string): Promise<string | null> {
    const m = cfg.measures[mid];
    if (!m || m.pending) return null;
    const base = m.reads === 'within' ? m.within : m.reads === 'protected' ? mid : null;
    if (!base) return null;
    const s = await share(base, 'here');
    return s !== null && s < 0.0005 ? cfg.measures[base].says : null;
  }
  /** How much of a measure's ground is protected by one kind of protection: the classes another measure, of the
   *  protected areas' layer, counts (parks and reserves, say). */
  async function secured(mid: string, by: string, of: 'here' | 'whole' = 'here') {
    const m = cfg.measures[mid], k = cfg.measures[by];
    if (!m || !k || m.pending || k.pending || !built(m.layer) || !built(k.layer)) return null;
    const c = await both(m.layer, k.layer, of);
    const t = table(m.layer), u = table(k.layer);
    let all = 0, safe = 0;
    for (let a = 1; a < 256; a++) {
      if (!m.classes.includes(t[a])) continue;
      for (let b = 0; b < 256; b++) {
        const ha = c.ha[a * 256 + b];
        all += ha;
        if (b && k.classes.includes(u[b])) safe += ha;
      }
    }
    return all ? safe / all : 0;
  }
  /** Each class of `by` (land cover): its share of the ground and of a layer's worth (dollars). */
  async function worths(value: string, by: string, of: 'here' | 'whole' = 'here') {
    if (!built(value) || !built(by)) return null;
    const c = await both(by, value, of), l = cfg.layers[value], t = table(by);
    const legend = cfg.layers[by].legend, area = new Float64Array(legend.length), worth = new Float64Array(legend.length);
    for (let a = 1; a < 256; a++) {
      if (t[a] < 0) continue;
      for (let b = 1; b < 256; b++) {
        const ha = c.ha[a * 256 + b];
        if (!ha) continue;
        area[t[a]] += ha;
        worth[t[a]] += ha * valueOf({ lo: l.enc.lo, hi: l.enc.hi, values: l.values }, b);
      }
    }
    const W = worth.reduce((x, y) => x + y, 0);
    return legend.map((e, i) => ({ label: e.label, ha: area[i], worth: W ? worth[i] / W : 0 }));
  }
  /** The share of a layer's worth that comes from a measure's kinds of land. */
  async function worthOf(value: string, kinds: string, of: 'here' | 'whole' = 'here') {
    const v = cfg.measures[value], k = cfg.measures[kinds];
    if (!v || !k || v.pending || k.pending) return null;
    const rows = await worths(v.layer, k.layer, of);
    return rows && rows.reduce((s, r, i) => s + (k.classes.includes(i) ? r.worth : 0), 0);
  }
  /** A measure's ground in the area, in hectares. */
  async function groundOf(mid: string, of: 'here' | 'whole' = 'here') {
    const m = cfg.measures[mid], s = await share(mid, of);
    return s === null ? null : s * (await (of === 'here' ? here : whole)(m.layer)).area;
  }
  /** What protecting the rest of a measure's ground would add: the share of the area that is that ground, and
   *  isn't protected. */
  async function moreOf(mid: string, of: 'here' | 'whole' = 'here') {
    const s = await share(mid, of), safe = await protectedShare(mid, of);
    return s === null || safe === null ? null : s * (1 - safe);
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

  /** When the report was made: the day and the time. */
  const made = new Date().toLocaleString('en-CA', { dateStyle: 'long', timeStyle: 'short' });
  return { render, made };
  /** `extras`: the maps the reader added at its end (`{{extra-maps}}`), by
   *  layer id, in the order added. */
  async function render(set: Targets = {}, extras: string[] = []) {
    /** A measure's target as a share (0-1), or null with none. */
    const targetOf = (mid: string) => {
      const t = set[mid] ?? cfg.measures[mid]?.target;
      return t === undefined ? null : t / 100;
    };
    const changed = (mid: string) => set[mid] !== undefined && set[mid] !== cfg.measures[mid]?.target;
    // ---- The words -----------------------------------------------------------
    // The ground counted, here and across the study area: any layer's counts
    // carry it.
    // One with a counting copy where there is one, so the area is counted as
    // the gauges are (pixel by pixel), not from a sample.
    const ids = Object.keys(cfg.layers).filter(built);
    const any = ids.find((id) => cfg.layers[id].count) ?? ids[0];
    if (!any) throw new Error('None of the report\'s layers is ready yet');
    // Every count the report will want, started now (a few at a time, see
    // `turn`), so writing it below reads counts already on their way rather
    // than asking for each in turn: dozens of round trips one after another.
    const area0 = whole(any), counts0 = here(any);
    warm(cfg.blocks);
    const studyArea = (await area0).area;
    const counts = await counts0;
    const isWhole = counts.area / studyArea > 0.995;
    /** The measures less protected than the area as a whole, or (`worse` false) at least as well: at the whole
     *  percents shown. Those with no ground here are in neither. */
    async function against(mids: string[], worse: boolean) {
      const all = (await share(PROTECTED, 'here')) ?? 0;
      const out: string[] = [];
      for (const m of mids) {
        const s = await protectedShare(m);
        if (s !== null && !(await nothing(m)) && gapOf(s, all) < 0 === worse) out.push(cfg.measures[m].name ?? cfg.measures[m].says);
      }
      return out;
    }
    /** A figure by its tag's name and arguments: a share, and the ground it's a share of in hectares (null for a
     *  share of dollars). `rest`: what a value leaves, so the two add up to all of it. Null while its layer is to come. */
    async function figure(what: string, [a, b]: string[], of: 'here' | 'whole' = 'here'): Promise<{ share: number; ground: number | null } | null> {
      const s =
        what === 'value' ? await read(a, of)
        : what === 'rest' ? await read(a, of).then((v) => (v === null ? null : 1 - v))
        : what === 'share' ? await share(a, of)
        : what === 'secured' ? await secured(a, b, of)
        : what === 'of-protected' ? await ofProtected(a, of)
        : what === 'more' ? await moreOf(a, of)
        : what === 'worth' ? await worthOf(a, b, of)
        : null;
      if (s === null) return null;
      if (what === 'worth') return { share: s, ground: null };
      // The protected ground it's a share of, so that its km² are the ones the measure's own protected share gives.
      if (what === 'of-protected') return { share: s, ground: s ? (((await groundOf(a, of)) ?? 0) * ((await protectedShare(a, of)) ?? 0)) / s : 0 };
      const m = cfg.measures[a];
      const base = what === 'secured' ? a : what === 'share' || what === 'more' ? undefined : m?.reads === 'protected' ? a : m?.reads === 'within' ? m.within : undefined;
      return { share: s, ground: base ? await groundOf(base, of) : (of === 'here' ? counts : await area0).area };
    }
    /** A figure among the words. With `layout: questions` its ground comes with it, always in km²: "22% (693 km²)". */
    const written = (f: { share: number; ground: number | null } | null) =>
      f === null ? COMING : `<b>${pct(f.share)}</b>${cfg.layout === 'questions' && f.ground !== null ? ` (${km2(f.share * f.ground)})` : ''}`;
    /** One side of a {{when}}: a percentage as it's shown (0 for next to nothing), or a count of measures. */
    async function valueOfTerm(t: Term): Promise<number> {
      if (typeof t === 'number') return t;
      const [a] = t.args;
      if (t.name === 'better' || t.name === 'worse') return (await against(t.args, t.name === 'worse')).length;
      const s =
        t.name === 'value' ? await read(a, 'here')
        : t.name === 'of-protected' ? await ofProtected(a)
        : t.name === 'more' ? await moreOf(a)
        : t.name === 'mapped' ? shareIn(await here(a), a)
        : t.name === 'area-share' ? counts.area / studyArea
        : await share(a, 'here');
      const v = s ?? 0;
      return v < 0.0005 ? 0 : v < 0.0995 ? Math.round(v * 1000) / 10 : Math.round(v * 100);
    }
    async function holds(b: Extract<Block, { kind: 'when' }>) {
      for (const { a, op, b: c } of b.tests) {
        const [x, y] = [await valueOfTerm(a), await valueOfTerm(c)];
        if (!(op === '<' ? x < y : op === '<=' ? x <= y : op === '=' ? x === y : op === '>=' ? x >= y : x > y)) return false;
      }
      return true;
    }
    async function inlineTag(t: Tag): Promise<string> {
      const [a] = t.args;
      switch (t.name) {
        case 'ground': {
          const ha = await groundOf(a);
          return ha === null ? COMING : `<b>${cfg.layout === 'questions' ? km2(ha) : ground(ha)}</b>`;
        }
        case 'needed': {
          // What would have to be protected for a measure to reach a percentage: of its ground, and in km².
          const s = await protectedShare(a), all = await groundOf(a);
          return written(s === null || all === null ? null : { share: Math.max(0, Number(t.args[1]) / 100 - s), ground: all });
        }
        case 'rest':
        case 'more':
        case 'secured':
        case 'worth':
        case 'region-secured':
          return written(await figure(t.name.replace('region-', ''), t.args, t.name.startsWith('region-') ? 'whole' : 'here'));
        case 'better':
        case 'worse':
          return esc(listOf(await against(t.args, t.name === 'worse')));
        case 'title':
          return esc(cfg.title);
        case 'date':
          return new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
        case 'made':
          return `${esc(made)}, with EcoScapes ${esc(cfg.version)}`;
        case 'area':
          return a === 'name' ? esc(name) : a === 'hectares' ? (cfg.layout === 'questions' ? km2(counts.area) : ground(counts.area)) : pct(counts.area / studyArea);
        case 'says':
          return esc(cfg.measures[a]?.says ?? '');
        case 'share':
        case 'region-share': {
          return written(await figure('share', t.args, t.name === 'share' ? 'here' : 'whole'));
        }
        case 'protected': {
          const s = await protectedShare(a);
          return s === null ? COMING : `<b>${pct(s)}</b>`;
        }
        case 'of-protected':
        case 'region-of-protected': {
          return written(await figure('of-protected', t.args, t.name === 'of-protected' ? 'here' : 'whole'));
        }
        case 'value':
        case 'region-value': {
          return written(await figure('value', t.args, t.name === 'value' ? 'here' : 'whole'));
        }
        case 'target': {
          const g = targetOf(a);
          return g === null ? '' : `<b>${pct(g)}</b>`;
        }
        case 'gap': {
          const s = await read(a, 'here'), g = targetOf(a);
          if (await nothing(a)) return 'not measured against this target: it has none of the ground the target counts';
          return s === null || g === null ? COMING : gapWords(s, g);
        }
      }
      return '';
    }
    /** A markdown table: its first row the heading, a |---| row under it
     *  left out, every cell's words and tags written as a paragraph's are. */
    async function table(text: string, line: number) {
      const rows = text
        .split('\n')
        .filter((r) => !/^\|[\s:|-]+\|?$/.test(r))
        .map((r) => r.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim()));
      const cells = async (r: string[], tag: 'th' | 'td') => (await Promise.all(r.map(async (c) => `<${tag}>${await words(c, line)}</${tag}>`))).join('');
      const [head, ...body] = rows;
      return `<table class="r-words-table"><thead><tr>${await cells(head, 'th')}</tr></thead><tbody>${(await Promise.all(body.map(async (r) => `<tr>${await cells(r, 'td')}</tr>`))).join('')}</tbody></table>`;
    }
    /** A paragraph with a list in it: its words before the list as a
     *  paragraph, then the items (bulleted, or numbered where they're 1., 2.),
     *  every item's words and tags written as a paragraph's are. */
    async function listed(text: string, line: number) {
      const [lead, ...rest] = text.split('\n');
      const items = LIST_ITEM.test(lead) ? [lead, ...rest] : rest;
      const numbered = /^\d+\./.test(items[0]);
      const lis = await Promise.all(items.map(async (i) => `<li>${await words(i.replace(LIST_ITEM, ''), line)}</li>`));
      return (LIST_ITEM.test(lead) ? '' : `<p>${await words(lead, line)}</p>`) + `<${numbered ? 'ol' : 'ul'} class="r-list">${lis.join('')}</${numbered ? 'ol' : 'ul'}>`;
    }
    async function words(text: string, line: number) {
      const parts = text.split(/(\{\{[^}]*\}\})/);
      const out: string[] = [];
      for (const p of parts) {
        const m = p.match(/^\{\{\s*([^}]*?)\s*\}\}$/);
        if (m) {
          const [name, ...args] = m[1].split(/\s+/);
          let v = await inlineTag({ name, args, line });
          // A name starting "The" (the area drawn) mid-sentence: "the".
          if (name === 'area' && args[0] === 'name' && /^The\s/.test(v) && /[^.!?:\s]\s*$/.test(out.join('').replace(/<[^>]*>/g, ''))) v = `t${v.slice(1)}`;
          out.push(v);
        } else out.push(inline(p));
      }
      return out.join('');
    }

    /** Starts the counts a run of blocks will ask for, the same ones the
     *  writing below asks for (and no others, as "The data" lists every layer
     *  counted). Not waited on: a failure here is met again, and said, when
     *  the block is written. */
    function warm(bs: Block[]) {
      const go = (p: Promise<unknown>) => void p.catch(() => {});
      const measure = (m: string) => (go(read(m, 'here')), go(read(m, 'whole')), go(nothing(m)));
      const tags = (text: string) => {
        for (const [, inside] of text.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) {
          const [name, a] = inside.split(/\s+/);
          if (name === 'share' || name === 'region-share') go(share(a, name === 'share' ? 'here' : 'whole'));
          else if (name === 'protected') go(protectedShare(a));
          else if (name === 'of-protected' || name === 'region-of-protected') go(ofProtected(a, name === 'of-protected' ? 'here' : 'whole'));
          else if (name === 'value' || name === 'region-value') go(read(a, name === 'value' ? 'here' : 'whole'));
          else if (name === 'gap') (go(read(a, 'here')), go(nothing(a)));
        }
      };
      for (const b of bs) {
        if (b.kind === 'heading' || b.kind === 'para') tags(b.text);
        else if (b.kind === 'when') go(holds(b).then((yes) => warm(yes ? b.blocks : b.otherwise)));
        else if (b.kind === 'if') {
          // Its blocks only once it's known they're shown.
          if (b.layers.every(built)) go(Promise.all(b.layers.map(haOf)).then((has) => has.every((ha) => ha > 0) && warm(b.blocks)));
        } else if (b.kind === 'tag') {
          const a = b.tag.args;
          switch (b.tag.name) {
            case 'gauge':
              // As the gauge asks: whether there's nothing to count only
              // once it has a reading.
              go(read(a[0], 'whole'));
              go(read(a[0], 'here').then((s) => (s === null ? null : nothing(a[0]))));
              break;
            case 'target-table':
              a.forEach((m) => measure(m));
              break;
            case 'key': {
              const [name, ...of] = parts(a)[0].split(' ');
              go(figure(name, of));
              go(figure(name, of, 'whole'));
              break;
            }
            case 'protected-bars':
              a.slice(1).forEach((m) => m !== 'all' && (go(protectedShare(m)), go(secured(m, STRICT))));
              break;
            case 'value-top':
              go(worths(a[0], a[1]));
              break;
            case 'radar':
              a.forEach((arg) => go(read(arg.replace(/\*+$/, ''), 'here')));
              break;
            case 'bars':
            case 'grid':
              if (built(a[0])) go(here(a[0]));
              // A continuous map's chart is also set against the whole region.
              if (built(a[0]) && cfg.layers[a[0]].kind === 'continuous') go(whole(a[0]));
              break;
            case 'value-by':
              if (built(a[0]) && built(a[1])) go(both(a[1], a[0]));
              break;
          }
        }
      }
    }

    // ---- What draws ------------------------------------------------------------
    const maps: MapAsk[] = [];
    /** The ground behind each large figure, for its "Show on map" button. */
    const parts_: SplitAsk[] = [];
    /** What a figure counts, as ground to draw: a measure's, the protected or unprotected part of it, or the
     *  part inside another measure's. Null where there is none to draw (its layer still to come). */
    function partOf(what: string, [a, b]: string[], palette: Palette): number | null {
      const all = Array.from({ length: 255 }, (_, k) => k + 1);
      const of = (mid: string) => ({ layer: cfg.measures[mid].layer, bytes: bytesOf(mid) });
      const m = cfg.measures[what === 'worth' ? b : a];
      if (!m || m.pending || !built(m.layer)) return null;
      const guarded = (mid: string, only: 'yes' | 'no') => ({ ...of(mid), by: PROTECTED, byBytes: all, only });
      const inside = (it: string, by: string, only: 'yes' | 'no') => ({ ...of(it), by: cfg.measures[by].layer, byBytes: bytesOf(by), only });
      const whole = (mid: string) => ({ ...of(mid), by: cfg.measures[mid].layer, byBytes: all, only: 'all' as const });
      const s =
        what === 'share' ? whole(a)
        : what === 'worth' ? whole(b)
        : what === 'secured' ? inside(a, b, 'yes')
        : what === 'of-protected' ? guarded(a, 'yes')
        : what === 'more' ? guarded(a, 'no')
        : what === 'value' ? (m.reads === 'within' ? inside(a, m.within!, 'yes') : m.reads === 'protected' ? guarded(a, 'yes') : whole(a))
        : what === 'rest' ? (m.reads === 'within' ? inside(m.within!, a, 'no') : m.reads === 'protected' ? guarded(a, 'no') : null)
        : null;
      return s ? parts_.push({ ...s, palette, rest: false }) - 1 : null;
    }
    /** A map's key: each layer's colours (a two-measure layer's are its
     *  grid, below), then what's drawn over it. */
    const keyOf = (main: string[], over: string[]) => {
      const nine = (l: ReportLayer) => l.legend.length === 9 && l.legend.every((e) => paired(e.label));
      const key = main
        .map((id) => cfg.layers[id])
        .map((l) => `<div class="r-key"><b>${esc(l.name)}</b>${nine(l) && main.length && maps.at(-1)?.page !== true ? '<span>Coloured as in the grid below.</span>' : `<ul>${l.legend.map((e) => `<li><i style="--k:${esc(e.colour)}"></i>${esc(e.label)}</li>`).join('')}</ul>`}</div>`)
        .join('');
      const overKey = over.length ? `<ul class="r-over">${over.map((id) => `<li class="${id === PROTECTED ? 'hatch' : 'edge'}"><i></i>${esc(cfg.layers[id].name)}</li>`).join('')}</ul>` : '';
      return key + overKey;
    };
    /** The bytes of a layer's that a measure counts. */
    const bytesOf = (mid: string) => {
      const m = cfg.measures[mid], t = classTable(cfg.layers[m.layer]);
      return Array.from({ length: 255 }, (_, k) => k + 1).filter((b) => m.classes.includes(t[b]));
    };
    async function blockTag(t: Tag): Promise<string> {
      const a = t.args;
      switch (t.name) {
        case 'answers':
          return '<p>\u0000answers</p>';
        case 'key': {
          // `yes` or `no`: the map's colour for that ground beside it (`calm`: the two blues). `front: words`: the
          // figure the list at the front shows, and what it is.
          const [what, says = '', ...how] = parts(a);
          const [name, ...of] = what.split(' ');
          const s = await figure(name, of), front = how.find((x) => x.startsWith('front:'));
          const part = s && s.share > 0 ? partOf(name, of, how.includes('calm') ? 'calm' : 'gap') : null;
          if (inSection && front && s) (inSection.figure = pct(s.share)), (inSection.says = front.slice(6).trim()), (inSection.part = part);
          const w = isWhole ? null : await figure(name, of, 'whole');
          const side = how.includes('yes') ? 'yes' : how.includes('no') ? 'no' : null;
          return keyFigure(s ? pct(s.share) : COMING, inline(says), s && s.ground !== null ? kmOf(s.share * s.ground, s.ground) : null, w && pct(w.share), side && SPLIT[how.includes('calm') ? 'calm' : 'gap'][side], part);
        }
        case 'split-map': {
          // One kind of ground in two colours: protected or not (or two kinds of it), its key in the template's words.
          const [what, yes = 'Protected', no = 'Not protected', ...how] = parts(a);
          const [mid, , by] = what.split(' ');
          const m = cfg.measures[mid], prot = by === 'protected', byLayer = prot ? PROTECTED : cfg.measures[by].layer;
          if (m.pending || !built(m.layer) || !built(byLayer)) return `<figure class="r-map r-pending"><p>${COMING}</p></figure>`;
          const pal: Palette = how.includes('calm') ? 'calm' : 'gap';
          const split: SplitAsk = { layer: m.layer, bytes: bytesOf(mid), by: byLayer, byBytes: prot ? Array.from({ length: 255 }, (_, k) => k + 1) : bytesOf(by), palette: pal, rest: prot };
          maps.push({ layers: [m.layer], over: prot ? [PROTECTED] : [], split });
          const li = (k: string, w: string) => `<li><i style="--k:${k}"></i>${esc(w)}</li>`;
          return `<figure class="r-map r-split" data-map="${maps.length - 1}"><div class="r-shot"></div><figcaption><div class="r-key"><ul>${li(SPLIT[pal].yes, yes)}${li(SPLIT[pal].no, no)}${prot ? li(SPLIT[pal].rest, 'Other protected land') : ''}</ul></div></figcaption></figure>`;
        }
        case 'protected-bars': {
          // The area as a whole ("all"), and each measure's ground: how much is in parks and reserves, how much otherwise conserved.
          const rows = await Promise.all(
            a.slice(1).map(async (m) => {
              const all = m === 'all' ? await share(PROTECTED, 'here') : (await nothing(m)) ? null : await protectedShare(m);
              const strict = m === 'all' ? await share(STRICT, 'here') : await secured(m, STRICT);
              return all === null || strict === null ? null : { name: m === 'all' ? 'All the land here' : upper(cfg.measures[m].name ?? cfg.measures[m].says), strict, other: Math.max(0, all - strict), ground: m === 'all' ? counts.area : ((await groundOf(m)) ?? 0) };
            }),
          );
          const overall = await share(PROTECTED, 'here'), goal = targetOf(a.slice(1).find((m) => m !== 'all') ?? '');
          const shown = rows.filter((r) => r !== null);
          if (!shown.length) return '';
          return protectedBars(shown, a[0] === 'goal' ? (goal === null ? null : { at: goal, says: `The ${pct(goal)} goal` }) : overall === null ? null : { at: overall, says: `All the land here: ${pct(overall)}` });
        }
        case 'value-top': {
          const rows = await worths(a[0], a[1]);
          return rows ? valueTop(rows, counts.area) : `<p>${COMING}</p>`;
        }
        case 'credits': {
          const used = [...new Set([...kept.keys()].flatMap((k) => k.split(':').slice(1)))].filter(built).map((id) => cfg.layers[id]);
          return `<div class="r-sources"><ul>${used.map((l) => `<li><b>${esc(l.name)}</b>: ${esc(cfg.credits?.[l.id] ?? l.source ?? '')}</li>`).join('')}</ul><p>${howCounted(counts)}</p></div>`;
        }
        case 'area-map':
          maps.push({ layers: [], over: [], inset: true, locator: true });
          return `<figure class="r-map r-locator" data-map="${maps.length - 1}"><div class="r-shot"></div><figcaption>The report area (boxed, and close up) in the EcoScapes study area.</figcaption></figure>`;
        case 'inset-map':
          maps.push({ layers: [], over: [], inset: true });
          return `<figure class="r-map r-inset" data-map="${maps.length - 1}"><div class="r-shot"></div><figcaption>The area, in the EcoScapes study area.</figcaption></figure>`;
        case 'extra-maps': {
          // The reader's own maps, a page each at the report's end: a few
          // featured layers to tick, a search of every other, and the maps
          // added so far, each with a way to take it out again.
          const on = new Set(extras);
          const chip = (id: string) =>
            `<button type="button" class="r-chip${on.has(id) ? ' on' : ''}" data-extra-toggle="${esc(id)}" aria-pressed="${on.has(id)}">${on.has(id) ? '✓ ' : '+ '}${esc(cfg.layers[id].name)}</button>`;
          const featured = a.filter((id) => built(id));
          const others = Object.values(cfg.layers)
            .filter((l) => built(l.id) && l.sample)
            .sort((p, q) => p.name.localeCompare(q.name));
          const pick =
            `<div class="r-extra-pick"><p>Add a full-page map of any layer, centred on this area. They go at the end of the report and in its PDF.</p>` +
            (featured.length ? `<div class="r-chips">${featured.map(chip).join('')}</div>` : '') +
            `<div class="r-extra-search"><input type="search" placeholder="Search every map layer" aria-label="Search every map layer" data-extra-search autocomplete="off" />` +
            `<ul class="r-extra-results" hidden>${others.map((l) => `<li data-name="${esc(l.name.toLowerCase())}">${chip(l.id)}</li>`).join('')}</ul></div></div>`;
          const pages = extras
            .filter((id) => built(id))
            .map((id) => {
              maps.push({ layers: [id], over: [], page: true });
              return (
                `<figure class="r-map r-extra" data-map="${maps.length - 1}"><div class="r-extra-head"><h3>${esc(cfg.layers[id].name)}</h3>` +
                `<button type="button" class="r-extra-remove" data-extra-toggle="${esc(id)}">Remove</button></div>` +
                `<div class="r-shot"></div><figcaption>${keyOf([id], [])}<p class="r-extra-note">Centred on ${esc(name)}, outlined.${cfg.layers[id].source ? ` Data: ${esc(cfg.layers[id].source!)}.` : ''}</p></figcaption></figure>`
              );
            })
            .join('');
          return pick + pages;
        }
        case 'map': {
          const k = a.indexOf('over');
          const main = (k < 0 ? a : a.slice(0, k)).filter(built), over = (k < 0 ? [] : a.slice(k + 1)).filter(built);
          if (!(k < 0 ? a : a.slice(0, k)).every(built)) return `<figure class="r-map r-pending"><p>${esc(cfg.layers[a[0]]?.name ?? a[0])}: ${COMING}</p></figure>`;
          maps.push({ layers: main, over });
          return `<figure class="r-map" data-map="${maps.length - 1}"><div class="r-shot"></div><figcaption>${keyOf(main, over)}</figcaption></figure>`;
        }
        case 'gauge': {
          const m = cfg.measures[a[0]];
          const s = await read(a[0], 'here'), w = await read(a[0], 'whole');
          if (s === null) return `<div class="r-gauge r-pending"><p><b>${esc(label(a[0]))}</b>: ${esc(m.indicator)}, ${COMING}</p></div>`;
          return gauge(s, w, targetOf(a[0]), m, changed(a[0]), await nothing(a[0]));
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
          // The targets are the reader's to change, here: each a box, and the
          // report written again when one changes (ReportPage.astro). The
          // whole table folds away under its heading, closed until opened
          // (open when printed).
          const rows = await Promise.all(a.map(async (m) => ({ m, here: await read(m, 'here'), whole: await read(m, 'whole'), target: targetOf(m), none: await nothing(m) })));
          const any = a.some(changed);
          return (
            '<details class="r-targets"><summary>Targets: here, across the study area, and your own</summary><table class="r-table"><thead><tr><th>Target</th><th>Indicator</th><th>Here</th><th>Study area</th><th>Target</th><th>Gap</th></tr></thead><tbody>' +
            rows
              .map(({ m, here: h, whole: w, target: g, none }) => {
                const me = cfg.measures[m], t = cfg.targets[m.replace(/-.*/, '')];
                const from = changed(m) ? 'Set for this report' : me.targetFrom ?? '';
                const box = g === null ? '' : `<label class="r-set${changed(m) ? ' mine' : ''}"><input type="number" min="0" max="100" step="1" inputmode="numeric" data-target="${esc(m)}" value="${Math.round(g * 100)}" aria-label="${esc(`${label(m)} target, percent`)}" />%</label>`;
                return (
                  `<tr><td><b>${esc(label(m))}</b> ${esc(t?.name ?? '')}</td><td>${esc(me.indicator)}${from ? `<small>Target: ${esc(from)}</small>` : ''}</td>` +
                  `<td>${h === null ? COMING : `<b>${pct(h)}</b>`}</td><td>${w === null ? '' : pct(w)}</td><td>${box}</td><td>${none ? `<span class="r-na" title="This area has none of the ground this target counts">n/a</span>` : h === null || g === null ? '' : gapCell(h, g)}</td></tr>`
                );
              })
              .join('') +
            '</tbody></table>' +
            `<p class="r-set-note">${any ? 'Some targets here are your own, not the framework\'s; the report reads against them throughout. <button type="button" class="r-reset" data-reset>Back to the framework\'s targets</button>' : 'The targets are the Kunming-Montreal Global Biodiversity Framework\'s where it sets a number, and placeholders (30%) where it doesn\'t. Change any to one that fits this place; the report reads against yours throughout, and keeps them in its link.'}</p></details>`
          );
        }
        case 'bars': {
          if (!built(a[0])) return `<p>${esc(a[0])}: ${COMING}</p>`;
          const l = cfg.layers[a[0]], c = await here(a[0]);
          const r = barsOf(l, l.legend, c);
          if (l.kind === 'continuous') return spread(l, r, c, await whole(a[0]));
          const most = Math.max(...r.bars.map((b) => b.share)) || 1;
          return (
            `<figure class="r-bars"><figcaption><b>${esc(l.name)}</b>: how much of the area each one covers</figcaption><ul>` +
            r.bars.map((b) => `<li${picks(l, b.of)}><span>${esc(b.label)}</span><span class="r-track"><i style="width:${((b.share / most) * 100).toFixed(1)}%;--k:${esc(b.colour)}"></i></span><span>${pct(b.share)}</span></li>`).join('') +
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

    /** The question-and-answer report's sections: each question with its answer and first figure, for its front page. */
    const answers: Answer[] = [];
    let inSection: Answer | null = null;
    async function blocks(bs: Block[]): Promise<string> {
      const out: string[] = [];
      let open: '' | 'section' | 'details' = '';
      let folds = 0;
      let ofSection = '';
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
            ofSection = h;
            if (open) out.push(`</div></${open}>`);
            if (cfg.layout === 'questions') {
              const { code, says } = headingOf(h);
              const key = !cfg.unfolded.includes(b.text);
              if (key) answers.push((inSection = { code, question: says, answer: '', figure: '', says: '' }));
              else inSection = null;
              out.push(key ? `<details class="r-section r-fold r-q" data-fold="${folds++}"><summary>${codeChip(code, cfg.colours ?? {})}<h2>${says}</h2></summary><div>` : `<section class="r-section r-q"><h2>${h}</h2><div>`);
              open = key ? 'details' : 'section';
            } else if (cfg.unfolded.includes(b.text)) {
              out.push(`<section class="r-section"><h2>${h}</h2><div>`);
              open = 'section';
            } else {
              let badge = '';
              const end = bs.findIndex((x, k) => k > i && x.kind === 'heading' && x.level === 2);
              const g = bs.slice(i + 1, end < 0 ? undefined : end).find((x) => x.kind === 'tag' && x.tag.name === 'gauge') as { tag: Tag } | undefined;
              if (g) {
                const s = await read(g.tag.args[0], 'here'), t = targetOf(g.tag.args[0]);
                badge = (await nothing(g.tag.args[0])) ? '<span class="r-badge none" title="This area has none of the ground this target counts">Not counted here</span>' : s === null ? '<span class="r-badge">data coming</span>' : `<span class="r-badge${t === null ? '' : ` ${standingOf(s, t)}`}">${t === null ? '' : standing(s, t)}<b>${pct(s)}</b>${t === null ? '' : ` of ${pct(t)}`}</span>`;
              }
              out.push(`<details class="r-section r-fold" data-fold="${folds++}"><summary><h2>${h}</h2>${badge}</summary><div>`);
              open = 'details';
            }
            continue;
          }
          // A map's or chart's heading says which section it belongs to: on
          // a page of its own, it would otherwise read as something new.
          const of = b.level === 3 && ofSection && /^Reading the (map|chart)$/i.test(b.text.trim()) ? `<span class="r-of">${ofSection}</span>` : '';
          out.push(`<h${b.level}>${of}${h}</h${b.level}>`);
        } else if (b.kind === 'para' && /^>>? /.test(b.text)) {
          // The section's answer: large under its question, and (one >) in the list at the front.
          const says = await words(b.text.replace(/^>>? /, ''), b.line);
          if (inSection && !b.text.startsWith('>>')) inSection.answer += (inSection.answer ? ' ' : '') + says;
          out.push(`<p class="r-answer">${says}</p>`);
        } else if (b.kind === 'para' && b.text.startsWith('|')) out.push(await table(b.text, b.line));
        else if (b.kind === 'para' && b.text.split('\n').some((l) => LIST_ITEM.test(l))) out.push(await listed(b.text, b.line));
        else if (b.kind === 'para') out.push(`<p>${await words(b.text, b.line)}</p>`);
        else if (b.kind === 'tag') {
          // Large figures one after another: a row of them.
          const isKey = (x?: Block) => x?.kind === 'tag' && x.tag.name === 'key';
          out.push((isKey(b) && !isKey(bs[i - 1]) ? '<div class="r-keys">' : '') + (await blockTag(b.tag)) + (isKey(b) && !isKey(next) ? '</div>' : ''));
        } else if (b.kind === 'when') out.push(await blocks((await holds(b)) ? b.blocks : b.otherwise));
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
    const hold = (bs: Block[]) => bs.map((b) => (b.kind === 'tag' && (b.tag.name === 'sources' || b.tag.name === 'credits') ? (sourcesAt.push(b.tag), { kind: 'para', text: '\u0000sources', line: b.tag.line } as Block) : b));
    let html = await blocks(hold(cfg.blocks));
    for (const t of sourcesAt) html = html.replace('<p>\u0000sources</p>', await blockTag(t));
    // Answers one after another run on as one paragraph, as they'd be said.
    html = html.replace(/(?:<p class="r-answer">(?:(?!<\/p>).)*<\/p>){2,}/gs, (run) => run.replaceAll('</p><p class="r-answer">', ' '));
    html = html.replace('<p>\u0000answers</p>', () => answerList(answers, cfg.colours ?? {}));
    if (cfg.layout === 'questions') html = beside(html);
    // Written: every count it needs is kept, so the layers' decoded pieces
    // can go (see `sources`). One asked for later makes its source afresh.
    sources.clear();
    return { html, maps, parts: parts_ };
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
/** Where a reading stands against its target, as a mark before it: a
 *  diamond more than a tenth past it (past 33% for 30%), a tick at it or up
 *  to a tenth past, amber within a tenth short (27% for 30%), rust further
 *  short. Read at the whole percents shown, as gapOf is. */
function standingOf(s: number, g: number) {
  const v = Math.round(s * 100), t = Math.round(g * 100);
  return gapOf(s, g) >= 0 ? (v > t * 1.1 ? 'over' : 'met') : v >= t * 0.9 ? 'near' : 'short';
}
const STANDING = { over: ['💎', 'Well past the target'], met: ['✓', 'Target met'], near: ['▲', 'Close to the target'], short: ['▼', 'Short of the target'] };
function standing(s: number, g: number) {
  const k = standingOf(s, g), [mark, says] = STANDING[k];
  // Well past it: three glints of light about the diamond (ReportPage.astro).
  const glints = k === 'over' ? '<span class="r-glint a"></span><span class="r-glint b"></span><span class="r-glint c"></span>' : '';
  return `<i class="r-stand ${k}" role="img" aria-label="${says}" title="${says}">${mark}${glints}</i>`;
}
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
function gauge(s: number, whole: number | null, g: number | null, m: ReportMeasure, mine: boolean, none: string | null = null) {
  const r = 70, cx = 90, cy = 86;
  const at = (f: number, rr = r) => [cx - rr * Math.cos(Math.PI * Math.min(1, f)), cy - rr * Math.sin(Math.PI * Math.min(1, f))];
  const [x1, y1] = at(Math.min(0.9999, s));
  const mark = g === null ? '' : (() => {
    const [ix, iy] = at(g, r - 15), [ox, oy] = at(g, r + 15), [tx, ty] = at(g, r + 30);
    return `<line x1="${ix.toFixed(1)}" y1="${iy.toFixed(1)}" x2="${ox.toFixed(1)}" y2="${oy.toFixed(1)}" stroke="${GOLD}" stroke-width="3.5" stroke-linecap="round" />` +
      `<text x="${tx.toFixed(1)}" y="${(ty + 7).toFixed(1)}" text-anchor="${g < 0.4 ? 'end' : g > 0.6 ? 'start' : 'middle'}" class="r-gauge-t">${pct(g)}</text>`;
  })();
  const met = g !== null && gapOf(s, g) >= 0;
  return (
    // Coloured by where it stands, as its heading's mark is: green at or
    // past the target, amber close, rust short.
    `<figure class="r-gauge${none ? ' none' : g === null ? '' : ` ${standingOf(s, g)}`}${met && !none ? ' met' : ''}"><svg viewBox="-30 -22 240 122" role="img" aria-label="${esc(`${pct(s)} ${m.indicator}${g === null ? '' : `, against a target of ${pct(g)}`}.`)}">` +
    `<path class="r-g-bg" d="M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}" fill="none" stroke="${LINE}" stroke-width="22" />` +
    (s > 0 ? `<path class="r-g-val" d="M${cx - r},${cy} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}" fill="none" stroke="${met ? '#2f7d4a' : NAVY}" stroke-width="22" />` : '') +
    mark +
    `<text x="${cx}" y="${cy - 6}" text-anchor="middle" class="r-gauge-n">${pct(s)}</text></svg>` +
    `<figcaption><b>${pct(s)}</b> ${esc(m.indicator)}` +
    // The target's own name ("Kunming-Montreal Target 3, 30% by 2030"), its
    // number added where the name hasn't one; the gap is said in the words.
    (g === null ? '' : `<span><i></i><span>${mine ? `Your target, ${pct(g)}` : !m.targetFrom ? `Target ${pct(g)}` : m.targetFrom.includes('%') ? esc(m.targetFrom) : `Target ${pct(g)}, ${esc(m.targetFrom)}`}</span></span>`) +
    (whole === null ? '' : `<span class="w">Across the study area: ${pct(whole)}</span>`) +
    // A 0% for want of anything to count, said so.
    (none ? `<span class="r-none">${inline(m.none ?? "This area has none of the ground this target counts (see the table below), so there's nothing here to measure. Its 0% doesn't mean it falls short.")}</span>` : '') +
    `</figcaption></figure>`
  );
}

/** One axis a measure: the inner shape each reading here, the outer ring
 *  each target. Scaled to the largest of them, so a ring of 30% targets
 *  isn't a speck in the middle. */
function radar(rows: { m: string; here: number | null; target: number | null }[]) {
  const n = rows.length, cx = 140, cy = 128, R = 88;
  // A fifth at a time, so its quarter rings land on whole percents (5%, 10%...)
  // and their labels say exactly where they're drawn.
  const top = Math.min(1, Math.ceil(Math.round((Math.max(0.1, ...rows.flatMap((r) => [r.here ?? 0, r.target ?? 0])) * 1.1) / 0.2 * 1e9) / 1e9) * 0.2);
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

/** A bar, or a strip's part: which of its layer's key it counts, for the panel to show that alone on the map. */
const picks = (l: ReportLayer, of: number[]) => ` data-pick="${esc(l.id)}" data-of="${of.join(',')}"`;

/** A continuous layer, kept short: its legend's bands as one strip, the share
 *  of the area in each written under it, and a line setting the area against
 *  the whole region. */
function spread(l: ReportLayer, r: ReturnType<typeof barsOf>, here: Joint, whole: Joint) {
  const shown = r.bars.filter((b) => b.ha > 0);
  const title = '<figcaption>How much of the area falls in each range</figcaption>';
  if (!shown.length) return `<figure class="r-bars r-spread">${title}<p>No data here.</p></figure>`;
  const strip = shown.map((b) => `<i${picks(l, b.of)} title="${esc(b.label)}" style="width:${(b.share * 100).toFixed(2)}%;--k:${esc(b.colour)}"></i>`).join('');
  const key = shown.map((b) => `<li${picks(l, b.of)}><i style="--k:${esc(b.colour)}"></i>${esc(b.label)} <b>${pct(b.share)}</b></li>`).join('');
  const covers = r.area && r.mapped / r.area < 0.98 ? `Mapped on ${pct(r.mapped / r.area)} of the area.` : '';
  const note = [compared(l, here, whole), covers].filter(Boolean).join(' ');
  return `<figure class="r-bars r-spread">${title}<div class="r-strip">${strip}</div><ul>${key}</ul>${note ? `<p>${note}</p>` : ''}</figure>`;
}

/** The area's typical value (the one half its mapped ground is under) against
 *  the region's ground: how much of it is lower, or higher. Said of nothing
 *  where the values go round in a circle (a compass bearing: one colour at
 *  both ends), as none is then higher than another. */
function compared(l: ReportLayer, here: Joint, whole: Joint) {
  const colours = (l.colours ?? []).map(([, c]) => c.toLowerCase()).filter((c, i, all) => c !== all[i - 1]);
  if (new Set(colours).size < colours.length) return '';
  let mapped = 0, all = 0;
  for (let b = 1; b < 256; b++) (mapped += here.ha[b]), (all += whole.ha[b]);
  if (!mapped || !all) return '';
  let typical = 1;
  for (let sum = here.ha[1]; sum < mapped / 2 && typical < 255; ) sum += here.ha[++typical];
  let below = 0;
  for (let b = 1; b < typical; b++) below += whole.ha[b];
  const above = all - below - whole.ha[typical];
  // Much of the region at the very same value: neither higher nor lower says it.
  if (Math.max(below, above) < all / 2 && whole.ha[typical] > all / 4) return 'Typically about the same as much of the region.';
  return below >= above ? `Typically higher than ${pct(below / all)} of the region.` : `Typically lower than ${pct(above / all)} of the region.`;
}

/** A nine-class layer as its 3x3 key, each cell its share of the area: the
 *  first measure across, low to high, the second up. */
/** An axis's name as its key writes it ("RipSensitivity", "Buffer"), made
 *  readable: words split, the short ones spelled out, sentence case. */
const SHORT: Record<string, string> = { rip: 'riparian', med: 'moderate', eco: 'ecosystem', hab: 'habitat' };
function axisName(n: string) {
  const w = n.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase().split(/\s+/).map((x) => SHORT[x] ?? x).join(' ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}
/** Whether a colour is light enough to want dark words on it. */
function light(c: string) {
  const m = c.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.72;
}
function grid(l: ReportLayer, c: Joint) {
  const r = barsOf({ ...l, kind: 'classes' }, l.legend, c);
  const cells = r.bars.map((b) => {
    const p = paired(b.label);
    return p ? { ...p, b } : null;
  });
  if (cells.some((c) => !c)) return '';
  const [xName, yName] = [axisName(cells[0]!.xName), axisName(cells[0]!.yName)];
  const at = (x: number, y: number) => cells.find((c) => c!.x === x && c!.y === y)!.b;
  let rows = '';
  for (let y = 2; y >= 0; y--)
    for (let x = 0; x < 3; x++) {
      const b = at(x, y);
      rows += `<div class="r-cell${light(b.colour) ? ' light' : ''}" style="--k:${esc(b.colour)}" title="${esc(b.label)}"><b>${pct(b.share)}</b></div>`;
    }
  return (
    `<figure class="r-grid"><div class="r-grid-y">${esc(yName)} <span>low → high</span></div><div class="r-cells">${rows}</div>` +
    `<div class="r-grid-x">${esc(xName)} <span>low → high</span></div></figure>`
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

/** A question's map on the left, and beside it what is said before the first chart; the charts and notes under both. */
function beside(html: string) {
  const t = document.createElement('template');
  t.innerHTML = html;
  for (const body of t.content.querySelectorAll('.r-q > div')) {
    const map = body.querySelector(':scope > figure.r-split');
    if (!map) continue;
    const cols = document.createElement('div'), words = document.createElement('div');
    cols.className = 'r-cols';
    words.className = 'r-words';
    for (const el of [...body.children]) {
      if (el.matches('.r-split, .r-prot, .r-top')) break;
      words.append(el);
    }
    cols.append(map, words);
    body.prepend(cols);
  }
  return t.innerHTML;
}
