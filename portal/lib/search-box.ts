// In short: The header's search: WordPress's magnifying glass opens a box here,
// which sends the words to the organisation's own site. A portal asks for it
// with a `## Search` section in its menu.md.

import { parseMenuFile } from './mega-menu';

/** Lucide's "search". */
const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg>';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The header with each magnifying glass made a button, a Search line added to a
 *  phone menu without one, and the box itself. `## Search` gives the box's
 *  `### Title`, its words, and `- Send to: <address>`: a WordPress site, whose
 *  own query (`?post_type=post`) goes with each search. */
export function searchBox(html: string, menuMd: string) {
  const box = parseMenuFile(menuMd).Search;
  const to = box?.about['Send to'];
  if (!to) return html;
  const url = new URL(to);
  const name = box.title || 'Search';
  const open = (cls: string, inner: string) =>
    `<li class="menu-item ${cls}"><button type="button" class="menu-link search-open" aria-label="Search" aria-haspopup="dialog">${inner}</button></li>`;
  let out = html.replace(/<li\b(?=[^>]*\bpopmake-\d)[^>]*>\s*<a\b[^>]*>\s*🔎\s*<\/a>\s*<\/li>/g, () => open('search-item', ICON));
  const phone = out.indexOf('id="ast-mobile-header"');
  const end = out.lastIndexOf('</ul></div></nav>');
  if (phone >= 0 && end > phone && !out.slice(phone).includes('search-open')) out = `${out.slice(0, end)}${open('', 'Search')}\n${out.slice(end)}`;
  const hidden = [...url.searchParams].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
  return `${out}
<dialog class="search-box" aria-label="${esc(name)}">
<div class="search-inside">
<form method="dialog"><button class="search-close">Close</button></form>
<h2>${esc(name)}</h2>
${box.text.map((p) => `<p>${esc(p)}</p>`).join('')}
<form class="search-form-row" method="get" action="${esc(url.origin + url.pathname)}" role="search">
<input type="search" name="s" required autofocus placeholder="Search..." aria-label="Search words">${hidden}
<button type="submit">Search</button>
</form>
</div>
</dialog>`;
}
