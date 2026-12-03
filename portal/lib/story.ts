// In short: Reads the story (<portal>/home/home.md) and the portal's ontology
// (<portal>/ontology/ontology.json) into the steps the home page scrolls through: acts,
// chapters, sections and stops, each tied to a concept in the ontology and
// given the documentation's words. The reading itself is any story's
// (shared/story/parse.ts); this adds what only Home has.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DOCS_FILE, readDocs } from './docs';
import { HAS_HOME, portalRel, portalText } from '../../shared/lib/portal';
import { esc, parseStory, type Step } from '../../shared/story/parse';

export const STORY_FILE = portalRel('home/home.md');
export const ONTOLOGY_FILE = portalRel('ontology/ontology.json');

/** A concept in the ontology. Its role is how the graph colours it: a thing
 *  we value, a pressure on it, or what helps. */
export type Role = 'root' | 'value' | 'stressor' | 'capacity';
export type Concept = { id: string; name: string; depth: number; parent: string | null; role: Role };
/** A concept's story arc: what it is vulnerable to, what buffers those
 *  pressures, and what reinforces it. Lists of concept ids. */
export type Arc = { vulnerable_to: string[]; buffered_by: string[]; reinforces: string[] };
export type Ontology = { source: string; nodes: Concept[]; arcs: Record<string, Arc> };

export type { DocWords, Step, View, Walked } from '../../shared/story/parse';

export function readOntology(): Ontology {
  return JSON.parse(portalText('ontology/ontology.json'));
}

/** Home's story: the file read as any story is (shared/story/parse.ts), every
 *  heading tied to a concept in the ontology, and the documentation's words
 *  for each. Anything wrong stops the build, saying where. */
export function readStory(ont: Ontology, media = ''): Step[] {
  // None, in a portal without a Home: the director's preview then draws
  // only the story being written.
  if (!HAS_HOME) return [];
  const ids = new Map(ont.nodes.map((n) => [n.id, n]));
  const { steps, problems } = parseStory(readFileSync(resolve(STORY_FILE), 'utf8'), (id) => ids.has(id), { media });
  if (problems.length) throw new Error(`${STORY_FILE}:${problems[0].line}: ${problems[0].message}`);
  attachDocs(steps, ids);
  return steps;
}

/** The words that name a heading, for matching the ontology's names with the
 *  documentation's: lower case, no "(Target 2)" or "(T8)", no plurals. */
const nameWords = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .match(/[a-z]+/g)
      ?.filter((w) => !['and', 'the', 'of', 'to', 'for'].includes(w))
      .map((w) => w.replace(/s$/, '')) ?? [],
  );
/** How alike two names are: the share of words they have in common. */
const alike = (a: string, b: string) => {
  const x = nameWords(a), y = nameWords(b);
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.max(x.size, y.size, 1);
};

/** Each act, chapter and section given the documentation's words for it:
 *  an act the documentation's section in the same place ("#" headings in
 *  order), a chapter or section the "##", "###" or "####" heading with most in common
 *  with its concept's name in the ontology -- or the one its doc: line names.
 *  One the documentation has nothing for stops the build, so a renamed
 *  heading there is noticed. */
function attachDocs(steps: Step[], ids: Map<string, Concept>) {
  const doc = readDocs();
  const words = (w: { context: string[]; relevance: string[] }) => ({ context: w.context.map(esc), relevance: w.relevance.map(esc) });
  const topics = doc.flatMap((d) => d.topics);
  const parts = topics.flatMap((t) => t.parts);
  for (const s of steps) {
    // A stop, and the Introduction (the site's own words), have none.
    if (s.kind === 'stop' || s.node === 'ROOT') continue;
    // A section's concept may be a part's ("###") or one under it ("####":
    // Elevation, Grizzly Bear).
    const pool: { name: string; context: string[]; relevance: string[] }[] = s.kind === 'act' ? doc : s.kind === 'chapter' ? topics : parts.flatMap((p) => [p, ...p.layers]);
    let found = s.doc ? pool.find((d) => d.name.toLowerCase() === s.doc!.toLowerCase()) : undefined;
    if (!found && !s.doc && s.kind === 'act') found = doc[Number(s.node) - 1];
    if (!found && !s.doc) {
      const name = ids.get(s.node)!.name;
      const best = pool.map((d) => ({ d, n: alike(name, d.name) })).sort((a, b) => b.n - a.n)[0];
      if (best && best.n >= 0.5) found = best.d;
    }
    if (!found) throw new Error(`${STORY_FILE}: "${s.name}" has no heading in ${DOCS_FILE}${s.doc ? ` called "${s.doc}"` : ''}: name one with a doc: line`);
    s.docs = { name: found.name, ...words(found) };
  }
}
