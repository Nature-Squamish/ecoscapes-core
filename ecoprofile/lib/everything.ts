// In short: Writes the "Everything we know" report template -- a section for every layer that can be counted, in the report template's own format -- from the portal's layers and documentation, so it never drifts from them.
/** The same format as a portal's own report (reports/*.md, read by ./template.ts):
 *  a section for each theme, a part for each layer with its map, its chart and the
 *  documentation's words on it. Written when the site is built, so a layer added to
 *  the portal is in it with no one editing a file. The report page (ReportPage.astro,
 *  at /ecoprofile/everything/) can show it whole, or only some of its layers (the
 *  map's preset and custom reports: #layers=a,b,c, picked by `pickLayers`). */
import type { Block } from './template';

export type EverythingLayer = {
  id: string;
  name: string;
  /** The theme it is listed under. */
  theme: string;
  about?: string;
  /** The documentation's heading for it, and which of its words it has. */
  docs?: { heading: string; parts: ('context' | 'relevance' | 'methods')[] };
};

/** Words safe to put in the template: no tag or comment starts in them. */
const plain = (s: string) => s.replace(/\{\{|\}\}|<!--|-->/g, ' ').replace(/\s+/g, ' ').trim();

export function everythingTemplate(layers: EverythingLayer[]) {
  const themes = [...new Set(layers.map((l) => l.theme))];
  const out = [
    '---',
    'title: Everything We Know',
    'unfolded:',
    '  - Report area',
    '  - Sources',
    '---',
    '',
    '## Report area',
    '',
    '{{area-map}}',
    '',
    'Every layer EcoScapes can count, across this area: what it shows, its map and chart, and what the documentation says about it and how it was made. Open a theme to read its layers.',
    '',
  ];
  for (const t of themes) {
    out.push(`## ${plain(t)}`, '');
    for (const l of layers.filter((x) => x.theme === t)) {
      out.push(`### ${plain(l.name)}`, '');
      if (l.about) out.push(plain(l.about), '');
      out.push(`{{map ${l.id}}}`, '', `{{bars ${l.id}}}`, '');
      for (const part of l.docs?.parts ?? []) out.push(`{{docs ${l.docs!.heading} ${part}}}`, '');
    }
  }
  out.push('## Sources', '', '{{sources}}', '');
  return out.join('\n');
}

/** The report's blocks with only the layers in `keep`: a layer's part (its ### heading to the next) stays when its
 *  map or chart is one of them; a theme (##) when any of its layers does, or when it holds no layers at all
 *  (Report area, The data). Words before the first heading stay. */
export function pickLayers(blocks: Block[], keep: Set<string>): Block[] {
  const chunks: { level: number; blocks: Block[] }[] = [];
  for (const b of blocks) {
    if (b.kind === 'heading' && (b.level === 2 || b.level === 3)) chunks.push({ level: b.level, blocks: [b] });
    else if (chunks.length) chunks.at(-1)!.blocks.push(b);
    else chunks.push({ level: 0, blocks: [b] });
  }
  const wanted = (c: { blocks: Block[] }) => c.blocks.some((b) => b.kind === 'tag' && ['map', 'bars'].includes(b.tag.name) && b.tag.args.some((a) => keep.has(a)));
  return rebuild(chunks, wanted);
}

/** The report's blocks with the layers `short` says are kept brief: the
 *  documentation's words under each left out, and its own map unless `maps`. */
export function shortened(blocks: Block[], short: (id: string) => boolean, maps = false): Block[] {
  let brief = false;
  return blocks.filter((b) => {
    if (b.kind === 'heading') brief = false;
    if (b.kind !== 'tag') return true;
    if (b.tag.name === 'map' && b.tag.args.length === 1 && short(b.tag.args[0])) return (brief = true) && maps;
    return !(brief && b.tag.name === 'docs');
  });
}

function rebuild(chunks: { level: number; blocks: Block[] }[], wanted: (c: { blocks: Block[] }) => boolean): Block[] {
  const out: Block[] = [];
  let k = 0;
  while (k < chunks.length) {
    const c = chunks[k];
    if (c.level !== 2) {
      if (c.level === 0) out.push(...c.blocks);
      k++;
      continue;
    }
    let end = k + 1;
    while (end < chunks.length && chunks[end].level === 3) end++;
    const kids = chunks.slice(k + 1, end);
    const kept = kids.filter(wanted);
    if (!kids.length || kept.length) out.push(...c.blocks, ...kept.flatMap((x) => x.blocks));
    k = end;
  }
  return out;
}
