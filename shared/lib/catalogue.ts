// In short: The catalogue of stories or posts (/ecotour/, /ecosite/): themes, each a row of cards, from a file in the portal.
/** A module's catalogue page: its stories (or posts) grouped into themes, a
 *  row of cards each, from a markdown file in the portal's root --
 *  `ecotour.md` for /ecotour/, `ecosite.md` for /ecosite/:
 *
 *      # Stories                          the page's title
 *      A line or two under it.
 *
 *      ## Wildlife and corridors           a theme: a row of cards
 *      A line about the theme (optional).
 *      - /ecotour/wildlife-corridors/      each story by its address (or its
 *      - /ecotour/agm-2026/                file's name, wildlife-corridors)
 *
 *  A story can be in more than one theme. One the file names that the portal
 *  hasn't got stops the build, saying which. Without the file, every story is
 *  in one row, by name. */
import { portalHas, portalText } from './portal';
import { inline, paras } from '../story/parse';

/** One card: where it goes, its name and few words, what's over its name
 *  (its kind and length, a post's place), its picture and, pointed at, its
 *  clip; its colour, for its edge and a card with no picture. */
export type CatalogueItem = { href: string; key: string; name: string; blurb: string; over: string; image?: string; video?: string; colour: string; listed?: boolean };
export type CatalogueRow = { title: string; html: string; items: CatalogueItem[] };
export type Catalogue = { title: string; lede: string; rows: CatalogueRow[] };

/** An address or name, as the key its item is found by: its last part. */
const keyOf = (s: string) => s.trim().replace(/^[-*]\s+/, '').replace(/^https?:\/\/[^/]+/, '').replace(/[#?].*$/, '').replace(/\/+$/, '').split('/').pop() ?? '';

/** The page's catalogue: from `<file>` in the portal, which can name any of
 *  `items`; else one row of those `shown` (the listed ones), as given.
 *  `leftOut`: names that are real but not shown in this build (a post marked
 *  published: false), passed over rather than failing the build. */
export function readCatalogue(file: string, items: CatalogueItem[], fallback: { title: string; lede: string; row: string }, shown = items, leftOut: ReadonlySet<string> = new Set()): Catalogue {
  const all = (): Catalogue => ({ title: fallback.title, lede: fallback.lede, rows: shown.length ? [{ title: fallback.row, html: '', items: shown }] : [] });
  if (!portalHas(file)) return all();
  const by = new Map(items.map((x) => [x.key, x]));
  const text = portalText(file).replace(/<!--[\s\S]*?-->/g, '');
  const [head, ...blocks] = text.split(/^## /m);
  const hl = head.trim().split('\n');
  const title = (hl.find((l) => l.startsWith('# ')) ?? `# ${fallback.title}`).slice(2).trim();
  const lede = hl.filter((l) => !l.startsWith('# ')).join(' ').trim();
  const rows = blocks.map((b) => {
    const [name, ...lines] = b.split('\n');
    const list = lines.filter((l) => /^\s*[-*]\s+\S/.test(l));
    const words = lines.filter((l) => !/^\s*[-*]\s+\S/.test(l)).join('\n').trim();
    return {
      title: name.trim(),
      html: words ? paras(words.split(/\n\s*\n/).map(inline)) : '',
      items: list.filter((l) => !leftOut.has(keyOf(l))).map((l) => {
        const k = keyOf(l), x = by.get(k);
        if (!x) throw new Error(`${file}: "${l.trim()}" is in "${name.trim()}", but there is no such story here (${[...by.keys()].join(', ')})`);
        return x;
      }),
    };
  });
  return { title, lede: lede ? inline(lede) : '', rows: rows.filter((r) => r.items.length) };
}

/** A story's preview: the cover.jpg (or .webp) in its folder, else its own
 *  first photo, else a poster of its phone clips
 *  (npm run render:story) -- its first section's -- with that clip to play
 *  when pointed at. */
export function previewOf(slug: string, text: string, media: string): { image?: string; video?: string } {
  const cover = ['cover.jpg', 'cover.webp'].find((f) => portalHas(`ecotour/${slug}/${f}`));
  if (cover) return { image: `${media}${cover}` };
  const photo = text.match(/!\[[^\]]*\]\(([^)\s]+\.(?:jpe?g|png|webp|avif))\)/i)?.[1];
  if (photo) return { image: /^(https?:)?\//.test(photo) ? photo : `${media}${photo}` };
  // Its EcoSite's phone clips, if it has one (<portal>/ecosite/<name>/phone/).
  const clips = `ecosite/${slug}/phone/clips.json`;
  if (!portalHas(clips)) return {};
  try {
    const steps = Object.entries(JSON.parse(portalText(clips)).steps as Record<string, { kind: string; hold?: { sizes: Record<string, number> } }>);
    const [id, s] = steps.find(([, s]) => s.kind === 'section') ?? steps[0] ?? [];
    if (!id) return {};
    const dir = `/media/sites/${slug}/phone/`;
    const hold = Object.keys(s?.hold?.sizes ?? {}).find((f) => f.endsWith('.720.mp4'));
    return { ...(portalHas(`ecosite/${slug}/phone/${id}.poster.jpg`) ? { image: `${dir}${id}.poster.jpg` } : {}), ...(hold ? { video: `${dir}${hold}` } : {}) };
  } catch {
    return {};
  }
}
