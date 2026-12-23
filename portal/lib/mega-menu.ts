// In short: The header's full-width menus: each menu a portal's menu.md names drops as a
// panel, its intro on the left and the menu's own links beside it (cards, or
// columns under headings where the menu has sub-menus). A card with a photo wears it
// whole, its words at the foot. Desktop only.

/** One menu's intro, and a line and a photo for its links, by the link's name; `hide`, the parts left out of it. */
export type MegaIntro = { title: string; text: string[]; about: Record<string, string>; photo: Record<string, string>; hide: string[]; /** The stories it features, by folder. */ stories: string[] };

/** menu.md: a `## Menu name` for each, then `### Title`, paragraphs, and
 *  `- Link name: a line about it`, with `![](story-folder/photo.jpg)` after it
 *  for a card's own photo, or `- Link name: hide` to leave a story's part out;
 *  under Stories, `- /story/<name>/: a line` to feature that story. */
export function parseMenuFile(md: string) {
  const out: Record<string, MegaIntro> = {};
  let here: MegaIntro | undefined;
  let gap = true;
  for (const raw of md.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      gap = true;
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^## (.+)/))) here = out[m[1]] = { title: '', text: [], about: {}, photo: {}, hide: [], stories: [] };
    else if (!here) continue;
    else if ((m = line.match(/^### (.+)/))) here.title = m[1];
    else if ((m = line.match(/^- ([^:]+):\s*(.*)/))) {
      const story = m[1].trim().match(/^\/story\/([^/]+)\/?$/)?.[1], name = story ?? m[1].trim();
      if (story) here.stories.push(story);
      if (/^hide$/i.test(m[2].trim())) {
        here.hide.push(name);
        continue;
      }
      const photo = m[2].match(/\s*!\[[^\]]*\]\(([^)\s]+)\)\s*$/);
      if (photo) here.photo[name] = /^(https?:)?\//.test(photo[1]) ? photo[1] : `/media/stories/${photo[1]}`;
      const words = m[2].slice(0, photo?.index).trim();
      if (words) here.about[name] = words;
    }
    else if (line.startsWith('#')) continue;
    // Lines one under the other are one paragraph.
    else if (gap || !here.text.length) here.text.push(line);
    else here.text[here.text.length - 1] += ` ${line}`;
    gap = line.startsWith('#') || line.startsWith('- ');
  }
  return out;
}

const esc = (t: string) => t.replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

/** A list's own items: the inside of each <li>, however deep its sub-menus go. */
function children(list: string) {
  const out: string[] = [];
  let depth = 0, at = 0;
  for (const m of list.matchAll(/<(\/?)li\b[^>]*>/g)) {
    if (!m[1]) {
      if (!depth++) at = m.index! + m[0].length;
    } else if (!--depth) out.push(list.slice(at, m.index));
  }
  return out;
}

/** An item's link, and its sub-menu's items if it has one. */
function read(item: string) {
  const a = item.match(/<a\b[^>]*>/)?.[0] ?? '';
  const name = item.slice(item.indexOf(a) + a.length).split('</a>')[0]
    .replace(/<span role="button"[\s\S]*/, '').replace(/<[^>]+>/g, '').trim();
  const sub = item.indexOf('<ul');
  return { a, name, href: attr(a, 'href') ?? '#', subs: sub < 0 ? [] : children(item.slice(sub)) };
}

/** `at`: a card's place along its row. Only a card (not a heading or a list's
 *  line) is given it, and only a card wears a photo. `whole`: the photo is that card's alone, so shown from its middle. */
function link(item: ReturnType<typeof read>, intro: MegaIntro, cls = '', at?: number, whole = false) {
  const [first, ...rest] = item.name.split(':');
  const line = intro.about[item.name] ?? intro.about[first] ?? attr(item.a, 'data-about') ?? rest.join(':').trim();
  const own = intro.photo[item.name] ?? intro.photo[first];
  const photo = at === undefined ? undefined : (own ?? attr(item.a, 'data-photo'));
  // A stand-in is shared by a story's cards, so each shows a different slice of it.
  const slice = own || whole ? '' : ` style="object-position: ${((at ?? 0) % 4) * 33}% center"`;
  const img = photo ? `<img src="${own ? esc(photo) : photo}" alt="" loading="lazy"${slice}>` : '';
  if (photo) cls += ' photo';
  const target = attr(item.a, 'target');
  const open = target ? ` target="${target}" rel="noopener"` : '';
  // A link WordPress gave no address ("#") is only a heading.
  const tag = item.href === '#' ? 'span' : 'a';
  const to = tag === 'a' ? ` href="${item.href}"${open}` : '';
  return `<${tag} class="menu-link ${cls}"${to}>${img}<span class="mega-name">${first.trim()}</span>${line ? `<span class="mega-about">${esc(line.replace(/&quot;/g, '"'))}</span>` : ''}</${tag}>`;
}

const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg>';

/** The panel in place of one menu's sub-menu; `start`, a story's own welcome, linked under its words. */
function panel(subs: string[], intro: MegaIntro, start?: string, picks: string[] = []) {
  const all = subs.map(read), picked = all.filter((i) => picks.includes(i.href));
  // Featured stories are the cards, and the menu's other links go under its words.
  const items = picked.length ? picked : all, others = picked.length ? all.filter((i) => !picked.includes(i)) : [];
  const grouped = items.some((i) => i.subs.length);
  const li = (i: ReturnType<typeof read>, n: number) =>
    grouped
      ? `<li class="menu-item">${link(i, intro, 'mega-head')}${i.subs.length ? `<ul class="mega-list">${i.subs.map((s) => `<li class="menu-item">${link(read(s), intro)}</li>`).join('')}</ul>` : ''}</li>`
      : `<li class="menu-item">${link(i, intro, '', n, !!picked.length)}</li>`;
  const words = `${intro.title ? `<p class="mega-title">${esc(intro.title)}</p>` : ''}${intro.text.map((t) => `<p>${esc(t)}</p>`).join('')}${start ? `<a class="mega-start" href="${esc(start)}" aria-label="${esc(intro.title)}, from the start">From the start${ARROW}</a>` : ''}${others.map((i, n) => `<a class="mega-start${n ? ' more' : ''}" href="${i.href}">${i.name}${n ? '' : ARROW}</a>`).join('')}`;
  const list = `<ul class="${grouped ? 'mega-columns' : 'mega-cards'}" data-n="${items.length}">${items.map(li).join('')}</ul>`;
  // A story's parts, said to be the other way in.
  const over = start ? 'Or jump in here' : picked.length ? 'Featured stories' : '';
  // Photo cards with nothing to say over them keep the line, blank: every photo menu opens to one height.
  const line = over ? `<p class="mega-jump">${over}</p>` : list.includes(' photo"') ? '<p class="mega-jump" aria-hidden="true">&nbsp;</p>' : '';
  const side = line ? `<div class="mega-parts">${line}${list}</div>` : list;
  return `<ul class="sub-menu mega-panel"><li class="mega-inner">${words ? `<div class="mega-intro">${words}</div>` : ''}${side}</li></ul>`;
}

/** The desktop header's menus that `menu` (menu.md) names, made panels.
 *  `tops`: its top-level items (nav.ts); `starts`: where each story's menu starts it from the top; `picks`: the stories featured under Stories, by address. */
export function megaMenu(html: string, menu: string, tops: { start: number; end: number; label: string }[], starts: Record<string, string | undefined> = {}, picks: string[] = []) {
  const intros = parseMenuFile(menu);
  // The phone's copy of the header keeps WordPress's own menu.
  const phone = html.indexOf('id="ast-mobile-header"');
  let out = html;
  for (const t of [...tops].reverse()) {
    const intro = intros[t.label];
    if (!intro || (phone >= 0 && t.start > phone)) continue;
    const item = html.slice(t.start, t.end);
    const sub = item.indexOf('<ul');
    if (sub < 0) continue;
    const made = item.slice(0, sub).replace(/<li\b([^>]*?)class="/, '<li$1class="mega ') + panel(children(item.slice(sub)), intro, starts[t.label], t.label === 'Stories' ? picks : []) + '</li>';
    out = out.slice(0, t.start) + made + out.slice(t.end);
  }
  return out;
}
