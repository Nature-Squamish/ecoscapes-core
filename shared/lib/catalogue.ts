// In short: The catalogue of stories (/story/): themes, each a row of cards, from a file in the portal.
/** A module's catalogue page: its stories (or posts) grouped into themes, a
 *  row of cards each, from a markdown file in the portal's root --
 *  `stories.md` for /story/:
 *
 *      # Stories                          the page's title
 *      A line or two under it.
 *
 *      ## Wildlife and corridors           a theme: a row of cards
 *      A line about the theme (optional).
 *      - /story/wildlife-corridors/      each story by its address (or its
 *      - /story/agm-2026/                file's name, wildlife-corridors)
 *
 *  A story can be in more than one theme. One the file names that the portal
 *  hasn't got stops the build, saying which. Without the file, every story is
 *  in one row, by name. */
import { portalHas, portalText } from './portal';
import { inline, paras } from '../story/parse';

/** One card: where it goes, its name and few words, what's over its name
 *  (its kind and length, a post's place), its picture and, pointed at, its
 *  clip; its colour, for its edge and a card with no picture. */
export type CatalogueItem = { href: string; key: string; name: string; blurb: string; over: string; image?: string; video?: string; colour: string; listed?: boolean; category?: string; /** Who wrote and narrated it, a line each. */ credit?: [label: string, who: string][] };
export type CatalogueRow = { title: string; html: string; items: CatalogueItem[] };
export type Catalogue = { title: string; lede: string; rows: CatalogueRow[] };

/** An address or name, as the key its item is found by: its last part. */
const keyOf = (s: string) => s.trim().replace(/^[-*]\s+/, '').replace(/^https?:\/\/[^/]+/, '').replace(/[#?].*$/, '').replace(/\/+$/, '').split('/').pop() ?? '';

/** The page's catalogue: from `<file>` in the portal, which can name any of
 *  `items`; else one row of those `shown` (the listed ones), as given.
 *  `leftOut`: names that are real but not shown in this build (a post marked
 *  published: false), passed over rather than failing the build. */
export function readCatalogue(file: string, items: CatalogueItem[], fallback: { title: string; lede: string; row: string }, shown = items, leftOut: ReadonlySet<string> = new Set(), grouped?: CatalogueRow[]): Catalogue {
  const all = (): Catalogue => ({ title: fallback.title, lede: fallback.lede, rows: grouped ?? (shown.length ? [{ title: fallback.row, html: '', items: shown }] : []) });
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
  // A story with a category the file doesn't name joins that row (matched by name, A or a), or starts one: its own file is enough.
  const named = new Set(rows.flatMap((r) => r.items.map((x) => x.key)));
  for (const x of shown) {
    if (!x.category || named.has(x.key) || leftOut.has(x.key)) continue;
    const row = rows.find((r) => r.title.toLowerCase() === x.category!.toLowerCase());
    if (row) row.items.push(x);
    else rows.push({ title: x.category, html: '', items: [x] });
  }
  // A file with a title and lede but no rows of its own leaves the rows to the stories' own categories.
  return { title, lede: lede ? inline(lede) : '', rows: !blocks.length && grouped ? grouped : rows.filter((r) => r.items.length) };
}

/** A story's preview: the cover.jpg (or .webp) in its folder, else its own
 *  first photo, else its site's opening still (hero.jpg), if it has one. */
export function previewOf(slug: string, text: string, media: string): { image?: string; video?: string } {
  const cover = ['cover.jpg', 'cover.webp'].find((f) => portalHas(`story/${slug}/${f}`));
  if (cover) return { image: `${media}${cover}` };
  const photo = text.match(/!\[[^\]]*\]\(([^)\s]+\.(?:jpe?g|png|webp|avif))\)/i)?.[1];
  if (photo) return { image: /^(https?:)?\//.test(photo) ? photo : `${media}${photo}` };
  return portalHas(`story/${slug}/hero.jpg`) ? { image: `${media}hero.jpg` } : {};
}
