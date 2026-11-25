// In short: Swaps the WordPress header's Biodiversity and Connectivity menus for the
// story's three acts (Landscapes, Biology, Connectivity), each opening onto its
// chapters, folds Learning into Resources, drops Share, hides the search, and points the
// map portal's link at the Map. Until WordPress has the same menus.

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

/** A menu item that opens a WordPress pop-up (the search, a magnifying glass):
 *  the pop-up and its script are WordPress's, so here it would do nothing.
 *  Hidden, its space kept, so the other items sit where WordPress has them. */
const POPUP = /<li\b(?=[^>]*\bpopmake-\d)/g;

/** The map portal's link, sent to the Map: part of this site now, so in the
 *  same tab, without the mark that says it leaves. */
const toMap = (html: string, map: string) =>
  html.replace(/<a\b([^>]*)>((?:(?!<\/a>)[\s\S])*?Map Portal)\s*(?:<i\b[^>]*><\/i>)?\s*<\/a>/g, (_, attrs: string, inner: string) =>
    `<a${attrs.replace(/\s*target="[^"]*"/, '').replace(/href="[^"]*"/, `href="${map}"`)}>${inner}</a>`);

/** The header with the acts in place of Biodiversity and Connectivity,
 *  Learning inside Resources, no Share, the search hidden, and the map portal's
 *  link going to the Map (its address, `map`), in both its desktop and its
 *  mobile copy. */
export function sectionNav(html: string, sections: Section[], map: string) {
  const make = (menu: string, i: number) => (sections[i] ? remake(menu, sections[i], SHORT[i] ?? sections[i].name) : '');
  return toMap(foldLearning(html), map)
    .replace(POPUP, '<li aria-hidden="true" style="visibility:hidden"')
    .replace(block('Share'), '')
    .replace(block('Biodiversity'), (m) => `${make(m, 0)}\n${make(m, 1)}`)
    .replace(block('Connectivity'), (m) => make(m, 2));
}
