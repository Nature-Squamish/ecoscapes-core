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
