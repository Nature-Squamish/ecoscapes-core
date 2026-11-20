// In short: Swaps the WordPress header's Biodiversity and Connectivity menus for the
// story's three acts (Landscapes, Biology, Connectivity), each opening onto its
// chapters, folds Learning into Resources and drops Share. Until WordPress has the
// same menus.

/** One menu: an act and its chapters, each with where it links to. */
export type Section = { name: string; href: string; topics: { name: string; href: string }[] };

/** The acts' short names, in the story's order: the header's menus. */
export const SHORT = ['Landscapes', 'Biology', 'Connectivity'];

/** One top-level menu with a dropdown, as WordPress writes it: from its <li> to
 *  the </li> after its sub-menu (sub-menus go only one deep). */
const block = (label: string) => new RegExp(`<li[^>]*menu-item-has-children[^>]*><a role="button"[^>]*>${label}<[\\s\\S]*?</ul>\\s*</li>`, 'g');

/** `menu` re-made for one act: the same markup, its own link, name and
 *  chapters. */
function remake(menu: string, s: Section, name: string) {
  const sub = menu.match(/<li[^>]*><a href="[^"]*" class="menu-link">[\s\S]*?<\/li>/)![0].replace(/ id="menu-item-\d+"/, '');
  const items = s.topics
    .map((t) =>
      sub
        .replace(/href="[^"]*"/, `href="${t.href}"`)
        .replace(/(<\/svg><\/span>)[^<]*(<\/a>)/, `$1${t.name.replace(/&/g, '&amp;')}$2`),
    )
    .join('\n');
  return menu
    .replace(/ id="menu-item-\d+"/, '')
    .replace(/(<a role="button"[^>]*href=")[^"]*("[^>]*>)[^<]*/, `$1${s.href}$2${name}`)
    .replace(/(<ul class="sub-menu">)[\s\S]*(<\/ul>)/, `$1\n${items}\n$2`);
}

/** Learning's dropdown folded into Resources' (after Resources' own), and
 *  Learning gone: each copy of the header in turn. */
function foldLearning(html: string) {
  const learning = [...html.matchAll(block('Learning'))].map((m) => m[0].match(/<ul class="sub-menu">([\s\S]*)<\/ul>/)![1]);
  let k = 0;
  return html
    .replace(block('Learning'), '')
    .replace(block('Resources'), (m) => m.replace(/<\/ul>(\s*<\/li>)$/, `${learning[k++] ?? ''}</ul>$1`));
}

/** The header with the acts in place of Biodiversity and Connectivity,
 *  Learning inside Resources and no Share, in both its desktop and its mobile
 *  copy. */
export function sectionNav(html: string, sections: Section[]) {
  const make = (menu: string, i: number) => (sections[i] ? remake(menu, sections[i], SHORT[i] ?? sections[i].name) : '');
  return foldLearning(html)
    .replace(block('Share'), '')
    .replace(block('Biodiversity'), (m) => `${make(m, 0)}\n${make(m, 1)}`)
    .replace(block('Connectivity'), (m) => make(m, 2));
}
