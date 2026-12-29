// In short: Makes the WordPress header's Landscapes, Biodiversity and Connectivity menus the
// three main stories, each opening onto its parts (from an older header without
// Landscapes, its Biodiversity and Connectivity swapped for them, Learning folded into
// Resources), drops Share, hides the search, points the logo at this site and the map portal's
// link at the Map, adds Stories (the list of them) after the three, and the Map to the phone
// menu. A menu the portal's menu.md names drops as a full-width panel, and its
// `## Search` turns the hidden magnifying glass into a search box.

import { moduleHref, portalHas, portalText } from '../../shared/lib/portal';
import { megaMenu, parseMenuFile, type MegaIntro } from './mega-menu';
import { searchBox } from './search-box';
import { parseStory, storyIntro } from '../../shared/story/parse';
import { previewOf } from '../../shared/lib/catalogue';
import { listStories, type StoryFile } from '../../shared/story/files';

/** One menu: a story and its parts, each with where it links to. */
export type Section = { name: string; href: string; /** Its welcome, to read it from the top. */ start?: string; topics: { name: string; href: string; about?: string; photo?: string }[] };

/** Each story a menu, its parts the items (its chapters, for a story with no
 *  parts but its title). An item opens its story's
 *  welcome, which then starts there (?welcome#, story-page.ts), the page's own
 *  story too. `here`: the story the page is, whose title stays on it
 *  (`first`, its first card). */
export function menuSections(stories: StoryFile[], here?: { slug: string; first: string }): Section[] {
  return stories.map((s) => {
    const story = moduleHref('stories', `${s.slug}/`);
    const page = s.slug === here?.slug ? '' : story;
    const { steps } = parseStory(s.text), parts = steps.filter((c) => c.kind === 'act' && c.node !== 'ROOT' && c.node !== 'END');
    const items = parts.length ? parts : steps.filter((c) => c.kind === 'chapter');
    // A stand-in for each one's card until menu.md names a photo of its own.
    const photo = previewOf(s.slug, s.text, `/media/stories/${s.slug}/`).image;
    return {
      name: s.name,
      href: page || `#${here!.first}`,
      start: `${story}?welcome`,
      topics: items.map((c) => ({ name: c.name.split(':')[0], href: `${story}?welcome#${c.id}`, about: c.name.split(':').slice(1).join(':').trim(), photo })),
    };
  });
}

/** The stories menu.md features under Stories (`- /story/<name>/: a line`), as
 *  its cards. One not made yet is left out until it is. */
function featured(intro?: MegaIntro) {
  const stories = intro?.stories.length ? listStories() : [];
  return (intro?.stories ?? []).flatMap((key) => {
    const s = stories.find((x) => x.slug === key);
    if (!s) return console.warn(`[menu] menu.md features /story/${key}/, which isn't here yet: left out`), [];
    return [{ name: s.name, href: moduleHref('stories', `${s.slug}/`), about: intro!.about[key] ?? storyIntro(s.text)[0], photo: intro!.photo[key] ?? previewOf(s.slug, s.text, `/media/stories/${s.slug}/`).image }];
  });
}

/** The acts' short names, in the story's order: the header's menus. */
export const SHORT = ['Landscapes', 'Biodiversity', 'Connectivity'];

/** Each top-level item of the menus (the desktop header's two and the phone's):
 *  where its <li> starts and its </li> ends, sub-menus (however deep) and all,
 *  and its name. */
function topItems(html: string) {
  const items: { start: number; end: number; label: string }[] = [];
  const open: { start: number; top: boolean }[] = [];
  let ul = 0, menu = -1;
  for (const m of html.matchAll(/<(\/?)(ul|li)\b[^>]*>/g)) {
    const close = m[1] === '/', at = m.index!;
    if (m[2] === 'ul') {
      if (!close && ++ul && menu < 0 && /\bmain-header-menu\b/.test(m[0])) menu = ul;
      if (close && ul-- === menu) menu = -1;
    } else if (menu > 0) {
      if (!close) open.push({ start: at, top: ul === menu });
      else {
        const o = open.pop();
        if (!o?.top) continue;
        const end = at + m[0].length;
        const name = html.slice(o.start, end).match(/<a\b[^>]*>([\s\S]*?)(?:<span|<\/a>)/)?.[1] ?? '';
        items.push({ start: o.start, end, label: name.replace(/<[^>]+>/g, '').trim() });
      }
    }
  }
  return items;
}
/** The header's top-level menus as plain links, for a burger menu where the
 *  full header isn't worn. A menu with no address of its own takes its first
 *  item's. */
export function topLinks(html: string) {
  const seen = new Set<string>();
  return topItems(html).flatMap(({ start, end, label }) => {
    const href = [...html.slice(start, end).matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1]).find((h) => h && h !== '#');
    // Once each: the desktop and phone copies, and two menus to one place.
    if (!label || !href || seen.has(label) || seen.has(href)) return [];
    seen.add(label).add(href);
    return [{ name: label.replace(/&amp;/g, '&'), href: href.replace(/&#0?38;|&amp;/g, '&') }];
  });
}

/** Each top-level menu called `label`, in every copy of the header, made over by `fn`. */
function eachTop(html: string, label: string, fn: (item: string, k: number) => string) {
  const found = topItems(html).filter((x) => x.label === label);
  let out = html;
  found.reverse().forEach((x, j) => (out = out.slice(0, x.start) + fn(html.slice(x.start, x.end), found.length - 1 - j) + out.slice(x.end)));
  return out;
}
const hasTop = (html: string, label: string) => topItems(html).some((x) => x.label === label);
/** Each menu (<ul class="main-header-menu">, the desktop header's two and the
 *  phone's): where it starts and ends. WordPress keeps the phone's menu apart,
 *  so it may not be the desktop's. */
function menus(html: string) {
  const out: { start: number; end: number }[] = [];
  let ul = 0, at = -1, depth = 0;
  for (const m of html.matchAll(/<(\/?)ul\b[^>]*>/g)) {
    if (!m[1]) {
      ul++;
      if (at < 0 && /\bmain-header-menu\b/.test(m[0])) (at = m.index!), (depth = ul);
      continue;
    }
    if (at >= 0 && ul === depth) out.push({ start: at, end: m.index! + m[0].length }), (at = -1);
    ul--;
  }
  return out;
}

/** `menu` re-made for one act: the same markup, its own link, name and
 *  chapters. */
/** Text for the menu's HTML. */
const escHtml = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
function remake(menu: string, s: Section, name: string) {
  // A menu already made is copied for another (Stories from Connectivity's), so without its chapter's line.
  const sub = menu.match(/<li[^>]*><a href="[^"]*"[^>]*>[\s\S]*?<\/li>/)![0].replace(/ id="menu-item-\d+"| data-(?:about|photo)="[^"]*"/g, '');
  const items = s.topics
    .map((t) =>
      sub
        // Replaced by function, so a $ in a name or address is kept as it is.
        .replace(/href="[^"]*"/, () => `href="${escHtml(t.href)}"${t.about ? ` data-about="${escHtml(t.about)}"` : ''}${t.photo ? ` data-photo="${escHtml(t.photo)}"` : ''}`)
        .replace(/(<\/svg><\/span>)[^<]*(<\/a>)/, (_, a: string, b: string) => `${a}${escHtml(t.name)}${b}`),
    )
    .join('\n');
  return menu
    .replace(/ id="menu-item-\d+"/, '')
    .replace(/(<a role="button"[^>]*href=")[^"]*("[^>]*>)[^<]*/, (_, a: string, b: string) => `${a}${escHtml(s.href)}${b}${escHtml(name)}`)
    .replace(/(<ul class="sub-menu">)[\s\S]*(<\/ul>)/, (_, a: string, b: string) => `${a}\n${items}\n${b}`);
}

/** Learning's dropdown folded into Resources' (after Resources' own), and
 *  Learning gone: each copy of the header in turn. */
function foldLearning(html: string) {
  // WordPress's own Learning now holds Resources: left as it is.
  if (!hasTop(html, 'Resources')) return html;
  const learning: string[] = [];
  const without = eachTop(html, 'Learning', (m) => (learning.push(m.match(/<ul class="sub-menu">([\s\S]*)<\/ul>/)?.[1] ?? ''), ''));
  return eachTop(without, 'Resources', (m, k) => m.replace(/<\/ul>(\s*<\/li>)$/, `${learning[k] ?? ''}</ul>$1`));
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

/** The Map added at the end of the phone menu, which WordPress gives no Data
 *  menu; not where it has a map link of its own. */
function phoneMap(html: string, map: string) {
  const at = html.indexOf('id="ast-mobile-header"');
  const end = html.lastIndexOf('</ul></div></nav>');
  if (at < 0 || end < at || html.slice(at).includes(`href="${map}"`)) return html;
  return `${html.slice(0, end)}<li class="menu-item"><a href="${map}" class="menu-link">Map</a></li>\n${html.slice(end)}`;
}

/** The reader's mode (Eagle, Raven or Bear) at the end of a
 *  menu, to see and change: worked by shared/lib/reader-picker.ts,
 *  which writes the level in. */
const addLevel = (menu: string) => menu.replace(/<\/ul>\s*$/, '<li class="menu-item reader-level"><a href="#" class="menu-link">Mode</a></li></ul>');

/** Stories, a menu of its own after the acts' (after Connectivity's <li>,
 *  made as it is): itself the list of stories, and under it All stories, the
 *  same list, then the photo galleries where the portal has them; the stories
 *  menu.md features (`picks`) ahead of both. Not where
 *  WordPress has a Stories item of its own. */
const addStories = (menu: string, stories: string, galleries?: string, picks: Section['topics'] = []) => {
  if (hasTop(menu, 'Stories')) return menu;
  const topics = [...picks, { name: picks.length ? 'View all stories' : 'All stories', href: stories }, ...(galleries ? [{ name: 'Photo Galleries', href: galleries }] : [])];
  return eachTop(menu, SHORT[2], (m) => {
    // Without a chapter to copy a line from, a plain link.
    const made = /<ul class="sub-menu">[\s\S]*class="menu-link"/.test(m)
      ? remake(m, { name: 'Stories', href: stories, start: stories, topics }, 'Stories')
      : `<li class="menu-item"><a href="${escHtml(stories)}" class="menu-link">Stories</a></li>`;
    return `${m}\n${made}`;
  });
};

/** The header's logo, sent to this site's own front page (`home`), so it stays
 *  here in dev as on the live site. */
const toHome = (html: string, home: string) =>
  html.replace(/<a\b[^>]*\bcustom-logo-link\b[^>]*>/g, (a) => a.replace(/href="[^"]*"/, () => `href="${home}"`));

/** The header with the acts' menus made from the story (in place of an
 *  older header's Biodiversity and Connectivity, Learning inside Resources), no Share, the search hidden, and the map portal's
 *  link going to the Map (its address, `map`), in both its desktop and its
 *  mobile copy; Stories (`stories`, the list of them) after the acts' menus; and
 *  the Map in the mobile one's menu. */
export function sectionNav(html: string, sections: Section[], map: string, home: string, stories?: string, galleries?: string) {
  const intros = portalHas('menu.md') ? parseMenuFile(portalText('menu.md')) : {};
  const picks = featured(intros.Stories);
  const make = (menu: string, i: number) => {
    const s = sections[i], name = SHORT[i] ?? s?.name;
    // The parts menu.md says to hide, left out on phones too.
    return s ? remake(menu, { ...s, topics: s.topics.filter((t) => !intros[name]?.hide.includes(t.name)) }, name) : '';
  };
  /** One menu made over. Where WordPress has the acts' menus (linking into
   *  the story here), each made from the story, so its chapters and links are
   *  this site's; an older menu has its Biodiversity and Connectivity swapped
   *  for the three. */
  const oneMenu = (menu: string) => {
    let out = eachTop(foldLearning(menu), 'Share', () => '');
    if (hasTop(out, SHORT[0])) {
      SHORT.forEach((name, i) => (out = eachTop(out, name, (m) => make(m, i))));
    } else {
      out = eachTop(out, 'Biodiversity', (m) => `${make(m, 0)}\n${make(m, 1)}`);
      out = eachTop(out, 'Connectivity', (m) => make(m, 2));
    }
    return stories ? addStories(out, stories, galleries, picks) : out;
  };
  let out = phoneMap(toMap(toHome(html, home), map), map);
  for (const r of menus(out).reverse()) out = out.slice(0, r.start) + oneMenu(out.slice(r.start, r.end)) + out.slice(r.end);
  // In the desktop's last menu (by the search), and the phone's.
  if (stories) {
    const phone = out.indexOf('id="ast-mobile-header"'), all = menus(out);
    const desk = all.filter((r) => phone < 0 || r.start < phone).at(-1), hand = phone < 0 ? undefined : all.find((r) => r.start > phone);
    for (const r of [hand, desk]) if (r) out = out.slice(0, r.start) + addLevel(out.slice(r.start, r.end)) + out.slice(r.end);
  }
  if (portalHas('menu.md')) {
    const starts = Object.fromEntries(sections.map((s, i) => [SHORT[i] ?? s.name, s.start]));
    out = megaMenu(out, portalText('menu.md'), topItems(out), starts, picks.map((p) => p.href));
    out = searchBox(out, portalText('menu.md'));
  }
  return out.replace(POPUP, '<li aria-hidden="true" style="visibility:hidden"');
}
