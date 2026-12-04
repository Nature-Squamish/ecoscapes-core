// In short: Reads the EcoScapes documentation (the markdown file in the project root) into
// the levels the home page shows: sections, their topics, each topic's parts, and
// the data layers under each part.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { portalFile, portalRel } from '../../shared/lib/portal';
import { portalSettings } from '../../shared/tools/portal-files.mjs';

/** The words kept for one heading: the paragraphs under "Context:", "Relevance:"
 *  and (where a heading has one instead) "Methods:". What follows them -- the
 *  Metadata and Geospatial Attributes tables, References, Connections -- is
 *  not read here, and no table row ever is. */
export type Words = { context: string[]; relevance: string[]; methods: string[] };
/** A data layer under a part (a "####" heading: Bedrock Geology, Slope...),
 *  with its words, for a story's section about it. */
export type DataLayer = Words & { id: string; name: string };
/** A part of a topic (a "###" heading: Geology, Topography...), with its data layers. */
export type Part = Words & { id: string; name: string; layers: DataLayer[] };
/** A topic (a "##" heading: Physiography...), with its parts. */
export type Topic = Words & { id: string; name: string; parts: Part[] };
/** A section (a "#" heading: Mountain Landscapes...), with its topics. */
export type Section = Words & { id: string; name: string; topics: Topic[] };

/** Where the content lives: the documentation portal.md's ontology: names
 *  (docs/LAYER-SPEC.md); else the newest of the portal's
 *  EcoScapes-documentation-v*.md; none, in a portal without an ontology. */
export const DOCS_FILE = portalRel(portalSettings().ontology?.documentation ?? `ontology/${(() => {
  const dir = portalFile('ontology');
  const docs = existsSync(dir) ? readdirSync(dir).filter((f) => /^EcoScapes-documentation-v.*\.md$/.test(f)).sort() : [];
  return docs.at(-1) ?? 'EcoScapes-documentation-v0.md';
})()}`);
/** Whether the portal has the documentation. */
const hasDocs = () => existsSync(resolve(DOCS_FILE));

const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Markdown out of a paragraph: asterisks, link wrappers, the escaped bars. */
const plain = (s: string) =>
  s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\\\|/g, '|')
    .replace(/\\([*_#\[\]()])/g, '$1')
    .replace(/\*+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The Context and Relevance paragraphs in the lines under a heading. */
function wordsOf(lines: string[]): Words {
  const out: Words = { context: [], relevance: [], methods: [] };
  let into: keyof Words | null = null;
  for (const para of lines.join('\n').split(/\n\s*\n/)) {
    const raw = para.trim();
    if (!raw) continue;
    // The label, however it's written: ***Context:***, ***Context***: or **Context.**
    const head = raw.match(/^\**\s*(Context|Relevance|Methods)\s*\**\s*[:.]\s*\**/i);
    if (head) {
      into = head[1].toLowerCase() as keyof Words;
      const rest = plain(raw.slice(head[0].length));
      if (rest) out[into].push(rest);
    } else if (/^\**\s*(Geospatial Data|Geospatial Attributes|Map Symbology|Metadata|References|Connections)\b/i.test(raw) || raw.startsWith('|')) {
      into = null;
    } else if (into) {
      const text = plain(raw);
      if (text) out[into].push(text);
    }
  }
  return out;
}

export function readDocs(): Section[] {
  if (!hasDocs()) return [];
  const text = readFileSync(resolve(DOCS_FILE), 'utf8');
  const sections: Section[] = [];
  const used = new Set<string>();
  const unique = (s: string) => {
    let id = slug(s) || 'part', n = 2;
    const base = id;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id);
    return id;
  };
  // Each heading with the lines under it, down to the next heading.
  type Node = { level: number; name: string; lines: string[] };
  const nodes: Node[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^(#{1,4})\s+(.*)$/);
    if (m) nodes.push({ level: m[1].length, name: plain(m[2]), lines: [] });
    else nodes.at(-1)?.lines.push(line);
  }
  let section: Section | null = null;
  let topic: Topic | null = null;
  for (const n of nodes) {
    if (!n.name) continue;
    // A data layer: only its name, under the part it sits in.
    if (n.level === 4) {
      topic?.parts.at(-1)?.layers.push({ id: unique(n.name), name: n.name, ...wordsOf(n.lines) });
      continue;
    }
    const words = wordsOf(n.lines);
    if (n.level === 1) {
      section = { id: unique(n.name), name: n.name, ...words, topics: [] };
      sections.push(section);
      topic = null;
    } else if (n.level === 2 && section) {
      topic = { id: unique(n.name), name: n.name, ...words, parts: [] };
      section.topics.push(topic);
    } else if (n.level === 3 && topic) {
      topic.parts.push({ id: unique(n.name), name: n.name, ...words, layers: [] });
    }
  }
  // A section that is only a heading (none here today) is left out.
  return sections.filter((s) => s.topics.length);
}

/** The words under any one heading, at any level, by its name as written
 *  there (asterisks and all left out); null if the documentation has no such
 *  heading. For the map's area reports, which quote it a heading at a time. */
export function wordsUnder(name: string): Words | null {
  if (!hasDocs()) return null;
  const text = readFileSync(resolve(DOCS_FILE), 'utf8');
  const want = plain(name).toLowerCase();
  let lines: string[] | null = null;
  for (const line of text.split('\n')) {
    const m = line.match(/^#{1,4}\s+(.*)$/);
    if (m) {
      if (lines) break;
      if (plain(m[1]).toLowerCase() === want) lines = [];
    } else lines?.push(line);
  }
  return lines ? wordsOf(lines) : null;
}

/** A heading's words as the Map's (i) shows them: its Context, Relevance and
 *  Connections (the "Values: ... | Vulnerable to: ..." line, one entry per kind). */
export type DocPart = { name: string; context: string[]; relevance: string[]; connections: { label: string; items: string[] }[] };
/** One layer's documentation, as the documentation has it under its heading:
 *  Context, Methods, the Metadata table(s) and References, and the heading
 *  above it (its section) as a DocPart. Cells and references are HTML (text
 *  escaped, links kept); `files` are the "Layer Name" values (lower case,
 *  letters and digits only, no .tif or [year]). `license` is the Metadata table's
 *  licence rows (License Type, Allowed & Restricted Uses, EcoScapes Modifications),
 *  kept out of `tables` and shown on their own. */
export type LayerMeta = { name: string; files: string[]; context: string[]; methods: string[]; tables: [string, string][][]; refs: string[]; license: [string, string][]; parent?: DocPart };

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A cell or reference as safe HTML: [text](address) and <address> become links. */
function cellHtml(raw: string): string {
  const parts: string[] = [];
  const src = raw
    .replace(/\\\|/g, '|')
    .replace(/\[([^\]]*)\]\((https?:[^)\s]+)\)/g, (_m, t, u) => `\u0001${parts.push(`<a href="${escHtml(u)}" target="_blank" rel="noopener">${escHtml(t.replace(/\\([_*#\[\]()])/g, '$1'))}</a>`) - 1}\u0002`)
    .replace(/<(https?:[^>\s]+)>/g, (_m, u) => `\u0001${parts.push(`<a href="${escHtml(u)}" target="_blank" rel="noopener">${escHtml(u)}</a>`) - 1}\u0002`);
  const text = escHtml(src.replace(/\\([_*#\[\]()\\])/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/\s+/g, ' ').trim());
  return text.replace(/\u0001(\d+)\u0002/g, (_m, i) => parts[Number(i)]);
}
export const fileKey = (s: string) => s.toLowerCase().replace(/\\/g, '').replace(/\[year\]/g, '').replace(/\.(tiff?|gpkg)$/, '').replace(/[^a-z0-9]/g, '');

/** The words that name a heading, for matching names with the ontology's:
 *  lower case, no "(Target 2)" or "(T8)", no plurals. */
export const nameWords = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .match(/[a-z]+/g)
      ?.filter((w) => !['and', 'the', 'of', 'to', 'for'].includes(w))
      .map((w) => w.replace(/s$/, '')) ?? [],
  );
/** How alike two names are: the share of words they have in common. */
export const alike = (a: string, b: string) => {
  const x = nameWords(a), y = nameWords(b);
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.max(x.size, y.size, 1);
};

/** A heading's "**Connections:** Values: A; B | Vulnerable to: C" line, by kind. */
function connectionsOf(lines: string[]): DocPart['connections'] {
  const line = lines.map((l) => l.trim()).find((l) => /^\**\s*Connections\s*:?\s*\**\s*:?/i.test(l));
  if (!line) return [];
  return plain(line.replace(/^\**\s*Connections\s*:?\s*\**\s*:?/i, ''))
    .split(/\s\|\s/)
    .map((seg) => {
      const at = seg.indexOf(':');
      return { label: at < 0 ? '' : seg.slice(0, at).trim(), items: (at < 0 ? seg : seg.slice(at + 1)).split(';').map((x) => x.trim().replace(/\.$/, '')).filter(Boolean) };
    })
    .filter((c) => c.label && c.items.length);
}

/** Every heading that has a Metadata table, with its words, the table and its References. */
export function readLayerMeta(): LayerMeta[] {
  if (!hasDocs()) return [];
  const nodes: { level: number; name: string; lines: string[] }[] = [];
  for (const line of readFileSync(resolve(DOCS_FILE), 'utf8').split('\n')) {
    const m = line.match(/^(#{1,4})\s+(.*)$/);
    if (m) nodes.push({ level: m[1].length, name: plain(m[2]), lines: [] });
    else nodes.at(-1)?.lines.push(line);
  }
  const out: LayerMeta[] = [];
  nodes.forEach((cur, at) => {
    const tables: [string, string][][] = [], refs: string[] = [], files: string[] = [], license: [string, string][] = [];
    let mode: 'meta' | 'refs' | null = null, rows: [string, string][] | null = null;
    for (const line of cur.lines) {
      const t = line.trim();
      if (/^\**\s*Metadata\s*:?\s*\**(\s+Notes?:.*)?$/i.test(t)) { mode = 'meta'; rows = null; continue; }
      // A table with the Type / Description header counts as Metadata even with no label above it.
      if (/^\|\s*Type\s*\|\s*Description\s*\|/.test(t) && mode !== 'meta') { mode = 'meta'; rows = null; continue; }
      if (/^\**\s*References\s*:?\s*\**$/i.test(t)) { mode = 'refs'; continue; }
      if (/^\**\s*(Connections|Geospatial|Map Symbology|Growing|Natural)/i.test(t) || (/^\*\*[^*]+\*\*$/.test(t) && mode !== null)) { mode = null; rows = null; continue; }
      if (mode === 'meta' && t.startsWith('|')) {
        const cells = t.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
        if (cells.length < 2 || /^-+$/.test(cells[0]) || cells[0] === 'Type') continue;
        if (!rows) { rows = []; tables.push(rows); }
        const label = cells[0].replace(/:$/, '');
        if (/^Layer Names?(\(s\))?$/i.test(label)) for (const f of cells[1].split(/[,;]|\s\/\s/)) files.push(fileKey(f));
        if (!label && !cells[1]) continue;
        const row: [string, string] = [escHtml(label), cellHtml(cells.slice(1).join(' | '))];
        if (/^(License|Licence)( Type)?$|^Allowed (&|and) Restricted Uses$|^EcoScapes Modifications$/i.test(label)) license.push(row);
        else rows.push(row);
      } else if (mode === 'refs' && t && !t.startsWith('|')) refs.push(cellHtml(t.replace(/\s*\\\|\s*/g, ' \u2014 ')));
    }
    if (!tables.length && !license.length) return;
    const words = wordsOf(cur.lines);
    // The heading above it (its section): Context, Relevance and Connections.
    const up = nodes.slice(0, at).reverse().find((n) => n.level < cur.level);
    const upWords = up ? wordsOf(up.lines) : null;
    const parent = up && upWords && (upWords.context.length || upWords.relevance.length)
      ? { name: up.name, context: upWords.context, relevance: upWords.relevance, connections: connectionsOf(up.lines) }
      : undefined;
    out.push({ name: cur.name, files, context: words.context, methods: words.methods, tables, refs: refs.filter(Boolean), license, parent });
  });
  return out;
}

/** Each ontology concept's name, by id (<portal>/ontology/ontology.json); none without one. */
export function conceptNames(): Map<string, string> {
  const file = portalFile('ontology/ontology.json');
  if (!existsSync(file)) return new Map();
  return new Map((JSON.parse(readFileSync(file, 'utf8')).nodes as { id: string; name: string }[]).map((n) => [n.id, n.name]));
}

/** The documentation entry for each of the layers that has one: the heading
 *  whose "Layer Name" is the layer's file, else the one named most like its
 *  concept in the ontology (or its own name). */
export function docsFor(layers: { id: string; name: string; concept?: string; build?: { source?: string } }[]): Record<string, LayerMeta> {
  const all = readLayerMeta();
  if (!all.length) return {};
  const names = conceptNames();
  const out: Record<string, LayerMeta> = {};
  for (const e of layers) {
    const file = fileKey((e.build?.source ?? '').split('/').pop() ?? '');
    const concept = (e.concept && names.get(e.concept)) || e.name;
    const best = (file && all.find((m) => m.files.includes(file))) ||
      all.map((m) => ({ m, n: alike(concept, m.name) })).filter((x) => x.n >= 0.5).sort((a, b) => b.n - a.n)[0]?.m;
    if (best) out[e.id] = best;
  }
  return out;
}
