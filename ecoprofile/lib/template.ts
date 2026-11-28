// In short: Reads a report template (<portal>/reports/*.md) -- its settings
// block, then its words with {{tags}} for every number, map and chart -- into
// plain data, and lists anything wrong with it by line. Run when the site is
// built, so a mistake stops the build where it is.
import { parse as parseYaml } from 'yaml';
import { paired } from './paired';

/** What a target is measured by: a layer, and which of its classes count;
 *  how it is read (the share of the area in them, the share of them that is
 *  protected, or the share of another measure's ground that is in them), and
 *  the target it is read against. */
export type Measure = {
  layer: string;
  atLeast?: string;
  bothAtLeast?: Level;
  classes?: string[];
  except?: string[];
  says: string;
  reads: Reads;
  /** For `reads: within`: the measure whose ground it's read as a share of. */
  within?: string;
  indicator: string;
  /** Words for when the area has none of the ground the measure counts, so
   *  its 0% isn't a shortfall: some context, not a reason assumed. */
  none?: string;
  /** The policy target, a percentage; and where it comes from. */
  target?: number;
  targetFrom?: string;
};
export type Level = 'low' | 'moderate' | 'high';
export type Reads = 'share' | 'protected' | 'within';
/** `unfolded`: the sections, by heading, that don't fold away (the rest are
 *  focus sections, closed until opened). */
export type Settings = { title: string; pending: string[]; measures: Record<string, Measure>; unfolded: string[] };
export type Tag = { name: string; args: string[]; line: number };
/** The report's words in order: headings, paragraphs (their tags in among
 *  the words), tags on lines of their own (a chart, a map), and sections
 *  shown only when their layers are there. */
export type Block =
  | { kind: 'heading'; level: number; text: string; line: number }
  | { kind: 'para'; text: string; line: number }
  | { kind: 'tag'; tag: Tag }
  | { kind: 'if'; layers: string[]; blocks: Block[]; line: number };
export type Problem = { line: number; message: string };

/** Tags that stand on a line of their own: they draw something. */
export const BLOCK_TAGS = ['inset-map', 'area-map', 'extra-maps', 'radar', 'target-table', 'gauge', 'bars', 'grid', 'value-by', 'map', 'docs', 'align', 'sources'] as const;
/** Tags among the words: they write a number or a few words. */
export const INLINE_TAGS = ['title', 'area', 'date', 'made', 'share', 'region-share', 'says', 'protected', 'of-protected', 'region-of-protected', 'value', 'region-value', 'target', 'gap'] as const;
const AREA = ['name', 'hectares', 'share'];
/** A list item's line: "- ", "* " or "1. " at its start. */
export const LIST_ITEM = /^(?:[-*]|\d+\.)\s+/;
const LEVELS: Level[] = ['low', 'moderate', 'high'];

const tagsIn = (s: string, line: number): Tag[] =>
  [...s.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => {
    const [name, ...args] = m[1].split(/\s+/);
    return { name, args, line };
  });

/** The template's settings and blocks, and what's wrong with its syntax.
 *  What its tags name -- layers, measures, headings -- is checked by
 *  `checkNames`, against what the site has. */
export function readTemplate(text: string) {
  const problems: Problem[] = [];
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) return { settings: null, blocks: [] as Block[], problems: [{ line: 1, message: 'no settings block (--- at the top)' }], tags: [] as Tag[] };
  let raw: Record<string, unknown> = {};
  try {
    raw = parseYaml(fm[1]) ?? {};
  } catch (e) {
    problems.push({ line: 1, message: `the settings don't read: ${(e as Error).message}` });
  }
  const measures: Record<string, Measure> = {};
  for (const [id, m] of Object.entries((raw.measures ?? {}) as Record<string, Record<string, unknown>>)) {
    const ways = ['at-least', 'both-at-least', 'classes', 'except'].filter((k) => m?.[k] !== undefined);
    if (typeof m?.layer !== 'string') problems.push({ line: 1, message: `measure ${id}: no layer` });
    else if (ways.length !== 1) problems.push({ line: 1, message: `measure ${id}: wants one of at-least, both-at-least, classes or except` });
    else if (m.reads !== undefined && !['share', 'protected', 'within'].includes(String(m.reads))) problems.push({ line: 1, message: `measure ${id}: reads is share, protected or within` });
    else if ((m.reads === 'within') !== (typeof m.within === 'string')) problems.push({ line: 1, message: `measure ${id}: reads: within goes with within: <another measure>` });
    else if (m.target !== undefined && !(Number(m.target) >= 0 && Number(m.target) <= 100)) problems.push({ line: 1, message: `measure ${id}: target is a percentage, 0 to 100` });
    else if (m['both-at-least'] !== undefined && !LEVELS.includes(String(m['both-at-least']).toLowerCase() as Level))
      problems.push({ line: 1, message: `measure ${id}: both-at-least is low, moderate or high` });
    else
      measures[id] = {
        layer: m.layer,
        ...(m['at-least'] !== undefined ? { atLeast: String(m['at-least']) } : {}),
        ...(m['both-at-least'] !== undefined ? { bothAtLeast: String(m['both-at-least']).toLowerCase() as Level } : {}),
        ...(m.classes !== undefined ? { classes: (m.classes as unknown[]).map(String) } : {}),
        ...(m.except !== undefined ? { except: (m.except as unknown[]).map(String) } : {}),
        says: String(m.says ?? ''),
        reads: (m.reads ?? 'share') as Reads,
        ...(typeof m.within === 'string' ? { within: m.within } : {}),
        indicator: String(m.indicator ?? m.says ?? ''),
        ...(m.none !== undefined ? { none: String(m.none) } : {}),
        ...(m.target !== undefined ? { target: Number(m.target) } : {}),
        ...(m['target-from'] !== undefined ? { targetFrom: String(m['target-from']) } : {}),
      };
  }
  const settings: Settings = {
    title: String(raw.title ?? 'Report'),
    pending: ((raw.pending ?? []) as unknown[]).map(String),
    measures,
    unfolded: ((raw.unfolded ?? []) as unknown[]).map(String),
  };

  // The body: its lines numbered as in the file, the notes in <!-- --> left out.
  const first = fm[0].split('\n').length;
  const body = text.slice(fm[0].length).replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ''));
  const root: Block[] = [];
  let into = root, open: Extract<Block, { kind: 'if' }> | null = null;
  const paras: { text: string; line: number }[] = [];
  let cur: { text: string[]; line: number } | null = null;
  // A table's lines (each starting with |) kept apart, one row a line.
  // A paragraph's lines run together; but a table's (each starting with |)
  // and a list's items (- , * or 1. ) each keep a line of their own.
  const joined = (ls: string[]) =>
    ls.every((x) => x.startsWith('|')) ? ls.join('\n') : ls.map((x, k) => (k === 0 ? x : `${LIST_ITEM.test(x) ? '\n' : ' '}${x}`)).join('');
  body.split('\n').forEach((l, k) => {
    const line = first + k;
    if (!l.trim()) return void (cur && (paras.push({ text: joined(cur.text), line: cur.line }), (cur = null)));
    // A heading, an {{if}} or {{end}}, or a tag that draws, is a paragraph of its own.
    const alone = /^#{1,3}\s/.test(l) || /^\s*\{\{\s*(if|end)\b/.test(l) || BLOCK_TAGS.some((t) => new RegExp(`^\\s*\\{\\{\\s*${t}\\b[^}]*\\}\\}\\s*$`).test(l));
    if (alone) {
      if (cur) paras.push({ text: joined(cur.text), line: cur.line }), (cur = null);
      paras.push({ text: l.trim(), line });
    } else (cur ??= { text: [], line }).text.push(l.trim());
  });
  if (cur) paras.push({ text: joined((cur as { text: string[] }).text), line: (cur as { line: number }).line });

  for (const { text: p, line } of paras) {
    const h = p.match(/^(#{1,3})\s+(.*)$/);
    const only = p.match(/^\{\{\s*([^}]*?)\s*\}\}$/);
    const [name, ...args] = only ? only[1].split(/\s+/) : [];
    if (h) into.push({ kind: 'heading', level: h[1].length, text: h[2], line });
    else if (name === 'if') {
      if (open) problems.push({ line, message: '{{if}} inside another: close the first with {{end}}' });
      else if (!args.length) problems.push({ line, message: '{{if}} names the layers it waits on' });
      else {
        open = { kind: 'if', layers: args, blocks: [], line };
        root.push(open);
        into = open.blocks;
      }
    } else if (name === 'end') {
      if (!open) problems.push({ line, message: '{{end}} with no {{if}} before it' });
      (open = null), (into = root);
    } else if (only && (BLOCK_TAGS as readonly string[]).includes(name)) into.push({ kind: 'tag', tag: { name, args, line } });
    else into.push({ kind: 'para', text: p, line });
  }
  if (open) problems.push({ line: (open as { line: number }).line, message: '{{if}} with no {{end}}' });

  // Every tag a known one, and a block tag on a line of its own.
  const walk = (bs: Block[]): Tag[] =>
    bs.flatMap((b) => (b.kind === 'tag' ? [b.tag] : b.kind === 'if' ? walk(b.blocks) : tagsIn(b.text, b.line)));
  for (const t of walk(root)) {
    if ((INLINE_TAGS as readonly string[]).includes(t.name)) {
      if (t.name === 'area' && !AREA.includes(t.args[0])) problems.push({ line: t.line, message: `{{area}} is {{area ${AREA.join('}}, {{area ')}}}` });
      continue;
    }
    if ((BLOCK_TAGS as readonly string[]).includes(t.name)) {
      if (!walkBlockTags(root).includes(t)) problems.push({ line: t.line, message: `{{${t.name}}} draws something, so it goes on a line of its own` });
      continue;
    }
    problems.push({ line: t.line, message: `no such tag: {{${t.name}}}` });
  }
  return { settings, blocks: root, problems, tags: walk(root) };
}
const walkBlockTags = (bs: Block[]): Tag[] => bs.flatMap((b) => (b.kind === 'tag' ? [b.tag] : b.kind === 'if' ? walkBlockTags(b.blocks) : []));

/** A layer as the report checks it: its key's labels. */
export type KnownLayer = { labels: string[] };

/** Which of a layer's key entries a measure counts, by their place in its key. */
export function classesOf(m: Measure, labels: string[]): number[] | string {
  const lower = labels.map((l) => l.toLowerCase());
  if (m.atLeast !== undefined) {
    const k = lower.indexOf(m.atLeast.toLowerCase());
    return k < 0 ? `has no class "${m.atLeast}" (its classes: ${labels.join(', ')})` : labels.map((_, i) => i).filter((i) => i >= k);
  }
  if (m.classes || m.except) {
    const named = (m.classes ?? m.except)!;
    const ks = named.map((c) => lower.indexOf(c.toLowerCase()));
    const bad = named.filter((_, i) => ks[i] < 0);
    if (bad.length) return `has no class ${bad.map((b) => `"${b}"`).join(', ')} (its classes: ${labels.join(', ')})`;
    return m.classes ? ks : labels.map((_, i) => i).filter((i) => !ks.includes(i));
  }
  // Both halves of a two-measure class ("Low x, high y") at the level or above.
  const want = LEVELS.indexOf(m.bothAtLeast!);
  const out: number[] = [];
  for (const [i, l] of labels.entries()) {
    const p = paired(l);
    if (!p) return `"${l}" isn't two measures ("Low x, high y" or "Low x/High y"), so both-at-least can't read it`;
    if (p.x >= want && p.y >= want) out.push(i);
  }
  return out;
}

/** What a template's tags name, checked against what the site has: every
 *  layer built (`layers`) or listed as pending, every measure's classes in
 *  its layer's key, every documentation heading there (`docs`), every target
 *  in the Framework (`targets`). */
export function checkNames(
  r: ReturnType<typeof readTemplate>,
  layers: Map<string, KnownLayer>,
  docs: (heading: string, part: string) => boolean,
  targets: Set<string>,
): Problem[] {
  const out: Problem[] = [];
  const s = r.settings!;
  const pending = new Set(s.pending);
  for (const id of s.pending) if (layers.has(id)) out.push({ line: 1, message: `pending: ${id} is built now; take it off the list` });
  for (const [id, m] of Object.entries(s.measures)) {
    if (m.within !== undefined && (!s.measures[m.within] || m.within === id)) out.push({ line: 1, message: `measure ${id}: within: no other measure ${m.within}` });
    if (pending.has(m.layer)) continue;
    const l = layers.get(m.layer);
    if (!l) out.push({ line: 1, message: `measure ${id}: no layer ${m.layer} (and it isn't pending)` });
    else {
      const c = classesOf(m, l.labels);
      if (typeof c === 'string') out.push({ line: 1, message: `measure ${id}: ${m.layer} ${c}` });
    }
  }
  const layer = (t: Tag, id: string) => {
    if (!layers.has(id) && !pending.has(id)) out.push({ line: t.line, message: `{{${t.name}}}: no layer ${id} (and it isn't pending)` });
  };
  const measure = (t: Tag, id: string) => {
    if (!s.measures[id]) out.push({ line: t.line, message: `{{${t.name}}}: no measure ${id} (the measures: ${Object.keys(s.measures).join(', ')})` });
  };
  for (const t of r.tags) {
    if (t.name === 'radar') t.args.forEach((a) => measure(t, a.replace(/\*+$/, '')));
    else if (['gauge', 'says', 'protected', 'of-protected', 'region-of-protected', 'target-table', 'value', 'region-value', 'target', 'gap'].includes(t.name)) t.args.forEach((a) => measure(t, a));
    else if (t.name === 'share' || t.name === 'region-share') t.args.forEach((a) => (s.measures[a] ? null : layer(t, a)));
    else if (['bars', 'grid'].includes(t.name)) t.args.forEach((a) => layer(t, a));
    else if (t.name === 'value-by' || t.name === 'extra-maps') t.args.forEach((a) => layer(t, a));
    else if (t.name === 'map') t.args.filter((a) => a !== 'over').forEach((a) => layer(t, a));
    else if (t.name === 'align') t.args.forEach((a) => !targets.has(a) && out.push({ line: t.line, message: `{{align}}: no target ${a} in ${__PORTAL_DIR__}/targets.json` }));
    else if (t.name === 'docs') {
      const part = t.args.at(-1)!, heading = t.args.slice(0, -1).join(' ');
      if (!['context', 'relevance', 'methods'].includes(part)) out.push({ line: t.line, message: '{{docs}} ends with context, relevance or methods' });
      else if (!docs(heading, part)) out.push({ line: t.line, message: `{{docs}}: the documentation has no "${heading}" with ${part}` });
    }
  }
  for (const b of r.blocks) if (b.kind === 'if') b.layers.forEach((a) => layer({ name: 'if', args: [], line: b.line }, a));
  return out;
}
