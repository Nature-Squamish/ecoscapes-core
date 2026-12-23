// In short: The report as a PDF file, made in the browser: its cover and then
// its pages, each drawn as a picture of the paper report (modern-screenshot)
// and put on a US Letter page (jsPDF), with a line at the foot of each. Pages
// break between paragraphs, charts and table rows, never through one; each
// section starts a page of its own, and a target's map and chart start the
// next.
import { createContext, destroyContext, domToCanvas } from 'modern-screenshot';
import { jsPDF } from 'jspdf';

/** US Letter in points, and the margins around the report's words. */
const PAGE = { w: 612, h: 792 };
const MARGIN = { x: 36, top: 36, bottom: 48 };
/** CSS pixels to a point (96 to the inch, 72 points). */
const PT = 0.75;
/** How sharp: two pixels drawn to every CSS pixel. */
const SCALE = 2;
/** The tallest slice of the report drawn at once, in CSS pixels: at SCALE,
 *  under the 16-million-pixel canvas Safari allows. */
const CHUNK = 5400;
/** A picture of nothing, one pixel: what a picture outside the part of the
 *  report being drawn is drawn as. */
const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** What a page never breaks through. A table breaks between its rows. */
const BLOCKS = 'h1, h2, h3, p, figure, .r-beside, .r-align, .r-gauge, .r-docs, ul, ol, summary, thead, tr, .r-head, .r-set-note';

/** Where each page of `page` starts and ends, in CSS pixels down it: the
 *  blocks kept whole, a heading kept with what follows it, and a page of its
 *  own for each section after the first. */
function cuts(page: HTMLElement, height: number) {
  const top = page.getBoundingClientRect().top;
  const all = [...page.querySelectorAll<HTMLElement>(BLOCKS)].filter((e) => e.offsetParent !== null);
  // Only the outermost: a figure's own list goes with the figure.
  const set = new Set(all);
  const blocks = all
    .filter((e) => {
      for (let p = e.parentElement; p && p !== page; p = p.parentElement) if (set.has(p)) return false;
      return true;
    })
    .map((e) => {
      const r = e.getBoundingClientRect();
      return { e, y0: r.top - top, y1: r.bottom - top, head: /^(H1|H2|H3|SUMMARY)$/.test(e.tagName) };
    })
    .sort((a, b) => a.y0 - b.y0);
  // A page of its own for each section after the first, and in each target's
  // section for its map and chart (the heading over the map, Reading the
  // map), so a section is its words on one page and its pictures on the next.
  const sections = [
    ...[...page.querySelectorAll<HTMLElement>('.r-section')].slice(1),
    ...[...page.querySelectorAll<HTMLElement>('.r-fold h3')].filter((h) => h.nextElementSibling?.matches('.r-map')),
    // Each map the reader added a page of its own (the first under the
    // section's heading).
    ...page.querySelectorAll<HTMLElement>('.r-extra ~ .r-extra'),
  ]
    .map((s) => s.getBoundingClientRect().top - top)
    .sort((a, b) => a - b);
  const end = page.scrollHeight;
  const starts = [0];
  let from = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const forced = sections.some((y) => Math.abs(y - b.y0) < 2 || (y > from + 1 && y <= b.y0));
    if (!forced && b.y1 - from <= height) continue;
    // Break before this block; but a heading straight before it comes too.
    let at = b.y0;
    let k = i - 1;
    while (k >= 0 && blocks[k].head && blocks[k].y0 > from + 1) at = blocks[k--].y0;
    if (forced) at = Math.min(at, sections.find((y) => y > from + 1 && y <= b.y0 + 2) ?? at);
    if (at > from + 1) {
      starts.push(at);
      from = at;
    }
    // A block taller than a page (a long list, a map with a long legend) is
    // cut where the page ends, rather than its middle left out.
    while (b.y1 - from > height + 1) starts.push((from += height));
  }
  while (end - from > height + 1) starts.push((from += height));
  return starts.map((y, k) => ({ y, h: Math.min(height, (starts[k + 1] ?? end) - y) })).filter((p) => p.h > 4);
}

/** The page's own fonts as CSS with the files inside it, for the drawings:
 *  left to find them itself, a browser can draw the pages in a stand-in font,
 *  and with the page laid out in the real one, every paragraph keeps the
 *  real one's height and the spacing goes uneven. The Latin faces of the
 *  stylesheets the page links (the portal's font, from Google Fonts). */
let fontsMade: Promise<string> | null = null;
/** Made once a visit (they don't change), every file fetched at once. */
function fontCss() {
  fontsMade ??= fontCssNow().catch((e) => {
    fontsMade = null;
    throw e;
  });
  return fontsMade;
}
async function fontCssNow() {
  const blob64 = (b: Blob) => new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });
  const css: string[] = [];
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]')) {
    const text = await (await fetch(link.href)).text();
    // Each face: its subset's comment, then the rule. The Latin ones only.
    const faces = [...text.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*{[^}]*})/g)];
    const keep = faces.length ? faces.filter((f) => f[1] === 'latin' || f[1] === 'latin-ext').map((f) => f[2]) : [...text.matchAll(/@font-face\s*{[^}]*}/g)].map((f) => f[0]);
    css.push(
      ...(await Promise.all(
        keep.map(async (face) => {
          const urls = [...face.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]);
          const data = await Promise.all(urls.map(async (url) => blob64(await (await fetch(url.replace(/^['"]|['"]$/g, ''))).blob())));
          urls.forEach((url, k) => (face = face.replace(url, `"${data[k]}"`)));
          return face;
        }),
      )),
    );
  }
  return css.join('\n');
}

/** The report as a PDF: `cover` drawn edge to edge on the first page, then
 *  `page` (the paper report, laid out at the page's width) in pages. `say`
 *  hears how far it's got; `footLines` (the area's name, or none for a drawn
 *  area, over the report's title, the EcoScapes and when) go at the foot of
 *  every page. `contents: false`: no contents page (a short report whose
 *  first page is its own). `text`: its words laid over the pictures unseen, so
 *  they can be searched, copied and read aloud. */
export async function reportPdf(cover: HTMLElement | null, page: HTMLElement, title: string, footLines: [string, string], say: (text: string) => void, o: { contents?: boolean; text?: boolean } = {}) {
  const pdf = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  // The fonts, once, for every drawing; none found, and it's left to try.
  const css = await fontCss().catch(() => '');
  const font = css ? { cssText: css } : undefined;
  // Safari loads a drawing's fonts late, and draws without them if it's
  // hurried: a small drawing first, in the font, to have it ready before the
  // pages. (Safari redraws each finished drawing once for every picture in
  // it, a pause before each: at 500 ms, 60 maps in a drawing was half a
  // minute a drawing and the report minutes. The redraws still add up to
  // seconds at 100 ms, time enough for the fonts.)
  const safari = /^((?!chrome|chromium|android).)*safari/i.test(navigator.userAgent);
  const slow = safari ? { drawImageInterval: 100 } : {};
  if (safari && font) {
    const warm = Object.assign(document.createElement('p'), { textContent: 'EcoScapes Biodiversity Profile Report 0123456789' });
    warm.style.cssText = 'position:fixed;left:0;top:0;margin:0;font:600 14px var(--brand-font);';
    document.body.append(warm);
    try {
      for (let k = 0; k < 2; k++) (await domToCanvas(warm, { font, ...slow })).width = 0;
    } finally {
      warm.remove();
    }
  }
  pdf.setProperties({ title, creator: 'EcoScapes' });
  const add = (c: HTMLCanvasElement, x: number, y: number, w: number, h: number) => pdf.addImage(c.toDataURL('image/jpeg', 0.85), 'JPEG', x, y, w, h, undefined, 'FAST');
  /** The foot of a page: the area's name over the report's line (its title,
   *  the EcoScapes and when), its number at the right. Drawn as a picture in
   *  the page's own font, not as PDF text: the PDF's built-in fonts have none
   *  of a name's other letters (the ḵ in Átl'ḵa7tsem), and Safari's viewer
   *  spread such a line out over itself. A line too long is cut short. */
  let total = 0;
  const footFont = getComputedStyle(page).fontFamily || 'sans-serif';
  const foot = (n: number) => {
    const [top, bottom] = footLines;
    const w = PAGE.w - MARGIN.x * 2, h = 20, k = 4;
    const c = document.createElement('canvas');
    c.width = w * k;
    c.height = h * k;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.scale(k, k);
    g.textBaseline = 'middle';
    g.font = `400 7.5px ${footFont}`;
    const num = `${n} of ${total}`;
    const room = w - g.measureText(num).width - 16;
    const fit = (t: string) => {
      while (t.length > 4 && g.measureText(t).width > room) t = `${t.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
      return t;
    };
    g.fillStyle = '#787878';
    if (top) {
      g.font = `600 7.5px ${footFont}`;
      g.fillStyle = '#4a5560';
      g.fillText(fit(top), 0, 5);
      g.font = `400 7.5px ${footFont}`;
      g.fillStyle = '#787878';
      g.fillText(fit(bottom), 0, 14.5);
    } else g.fillText(fit(bottom), 0, h / 2);
    g.textAlign = 'right';
    g.fillText(num, w, h / 2);
    pdf.addImage(c.toDataURL('image/png'), 'PNG', MARGIN.x, PAGE.h - 22 - h / 2, w, h, undefined, 'FAST');
    c.width = c.height = 0;
  };
 if (cover) {
    say('Making the PDF: the cover');
    const c = await domToCanvas(cover, { scale: SCALE, backgroundColor: '#0a0d0c', font, ...slow });
    add(c, 0, 0, PAGE.w, PAGE.h);
    if (o.text) hiddenText(pdf, cover, 0, cover.getBoundingClientRect().height, 0, 0);
    // Let go at once (Safari holds canvases' memory until their size is 0).
    c.width = c.height = 0;
  }
  const height = (PAGE.h - MARGIN.top - MARGIN.bottom) / PT;
  const width = page.getBoundingClientRect().width;
  const pages = cuts(page, height);
  // The contents, after the cover: a line for each section, the page it starts
  // on. Numbered from the contents, so the report's pages are 2 on.
  const first = o.contents === false ? 1 : 2;
  total = pages.length + first - 1;
  const pageTop = page.getBoundingClientRect().top;
  const entries = [...page.querySelectorAll<HTMLElement>('.r-section')].filter((sec) => sec.offsetParent !== null).map((sec) => {
    const y = sec.getBoundingClientRect().top - pageTop;
    let at = 0;
    pages.forEach((p, k) => p.y <= y + 2 && (at = k));
    const h2 = sec.querySelector('h2');
    return { name: h2?.textContent?.trim() ?? '', page: at + first };
  });
  if (o.contents !== false) {
    say('Making the PDF: the contents');
    const toc = contents(entries, width);
    page.parentElement!.append(toc);
    try {
      const c = await domToCanvas(toc, { scale: SCALE, width, backgroundColor: '#ffffff', font, ...slow });
      if (cover) pdf.addPage('letter');
      add(c, MARGIN.x, MARGIN.top, width * PT, (c.height / SCALE) * PT);
      // Each line a link to its page (the report's pages come after this one).
      const tTop = toc.getBoundingClientRect().top;
      toc.querySelectorAll<HTMLElement>('li').forEach((li, k) => {
        const r = li.getBoundingClientRect();
        pdf.link(MARGIN.x, MARGIN.top + (r.top - tTop) * PT, width * PT, r.height * PT, { pageNumber: entries[k].page + (cover ? 1 : 0) });
      });
      c.width = c.height = 0;
      foot(1);
    } finally {
      toc.remove();
    }
  }
  // Drawing the report is the slow part (each drawing copies all of it, its
  // maps and fonts with it), so several pages are drawn at once and cut
  // apart: as many as fit under CHUNK pixels tall, a size every browser's
  // canvas can hold.
  const chunks: { y: number; h: number; pages: number[] }[] = [];
  for (const [k, p] of pages.entries()) {
    const c = chunks.at(-1);
    if (c && p.y + p.h - c.y <= CHUNK) {
      c.h = p.y + p.h - c.y;
      c.pages.push(k);
    } else chunks.push({ y: p.y, h: p.h, pages: [k] });
  }
  // One drawing context for every chunk: the fonts, the pictures' data and
  // the page's styles worked out once, not again for each. And in each
  // chunk, every picture outside it (a dozen maps, each a large JPEG) drawn
  // as a dot of nothing the same size, so the copy of the report each
  // drawing makes carries only the pictures that chunk shows.
  const away = new Set<HTMLImageElement>();
  const ctx = await createContext(page, {
    scale: SCALE,
    width,
    backgroundColor: '#ffffff',
    font,
    ...slow,
    onCloneEachNode: (n) => {
      if (!(n instanceof HTMLImageElement) || !n.dataset.pdfAway) return;
      const [w, h] = n.dataset.pdfAway.split(' ');
      n.removeAttribute('srcset');
      n.src = NOTHING;
      n.style.setProperty('width', `${w}px`, 'important');
      n.style.setProperty('height', `${h}px`, 'important');
    },
  });
  const imgs = [...page.querySelectorAll('img')];
  try {
    for (const c of chunks) {
      say(`Making the PDF: pages ${c.pages[0] + 1}${c.pages.length > 1 ? `–${c.pages.at(-1)! + 1}` : ''} of ${pages.length}`);
      const top = page.getBoundingClientRect().top;
      for (const img of imgs) {
        const r = img.getBoundingClientRect(), y0 = r.top - top, y1 = r.bottom - top;
        if (y1 < c.y || y0 > c.y + c.h) {
          img.dataset.pdfAway = `${r.width} ${r.height}`;
          away.add(img);
        }
      }
      // The chunk's slice of the report: the whole drawn, moved up and cut.
      ctx.height = c.h;
      ctx.style = { transform: `translateY(${-c.y}px)`, margin: '0' };
      let all: HTMLCanvasElement;
      try {
        all = await domToCanvas(ctx);
      } finally {
        for (const img of away) delete img.dataset.pdfAway;
        away.clear();
      }
      for (const k of c.pages) {
        const p = pages[k];
        const one = document.createElement('canvas');
        one.width = all.width;
        one.height = Math.round(p.h * SCALE);
        // On white: anything the drawing left clear would be black in a JPEG.
        const g = one.getContext('2d')!;
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, one.width, one.height);
        g.drawImage(all, 0, Math.round((p.y - c.y) * SCALE), all.width, one.height, 0, 0, one.width, one.height);
        if (cover || k || first > 1) pdf.addPage('letter');
        add(one, MARGIN.x, MARGIN.top, width * PT, p.h * PT);
        if (o.text) hiddenText(pdf, page, p.y, p.h, MARGIN.x, MARGIN.top);
        foot(k + first);
        // Let go at once (Safari holds canvases' memory until their size is 0).
        one.width = one.height = 0;
      }
      all.width = all.height = 0;
    }
  } finally {
    destroyContext(ctx);
  }
  return pdf.output('blob');
}

/** The words of `el` between `y` and `y + h` down it, put on the PDF's page unseen where the picture has them, so
 *  a reader can search and copy them and a screen reader read them. The PDF's own font has the Latin letters
 *  only: one it hasn't (the ḵ in Átl'ḵa7tsem) goes in as its plain letter. */
function hiddenText(pdf: jsPDF, el: HTMLElement, y: number, h: number, left: number, top: number) {
  const box = el.getBoundingClientRect(), range = document.createRange();
  const plain = (t: string) =>
    [...t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...')].map((c) => (c.charCodeAt(0) < 256 ? c : c.normalize('NFD').replace(/[^\x20-\x7e]/g, ''))).join('');
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  pdf.setFont('helvetica', 'normal');
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    const at = n.parentElement;
    if (!at || !n.data.trim() || at.closest('style, script, [hidden], [aria-hidden="true"]') || !at.getClientRects().length) continue;
    for (const m of n.data.matchAll(/\S+/g)) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const r = range.getBoundingClientRect(), y0 = r.top - box.top;
      const word = plain(m[0]);
      if (!r.width || !word || y0 < y - 1 || y0 >= y + h - 1) continue;
      const size = parseFloat(getComputedStyle(at).fontSize) * PT;
      pdf.setFontSize(size);
      const wide = pdf.getTextWidth(word);
      // A space after each, so words read apart; stretched to the width they're drawn at.
      pdf.text(`${word} `, left + (r.left - box.left) * PT, top + (y0 - y + r.height * 0.76) * PT, { renderingMode: 'invisible', horizontalScale: wide ? (r.width * PT) / wide : 1 });
    }
  }
}

/** A file's name from the report's: no characters a file can't have. */
/** The contents page, as the report's own HTML (styled by ReportPage.astro's
 *  .r-toc): a line a section, dotted to its page. */
function contents(entries: { name: string; page: number }[], width: number) {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const el = document.createElement('div');
  el.className = 'r-toc';
  el.style.width = `${width}px`;
  el.innerHTML =
    '<h1>Contents</h1><ol>' +
    entries.map((e) => `<li><span class="r-toc-name">${esc(e.name)}</span><span class="r-toc-dots"></span><span class="r-toc-page">${e.page}</span></li>`).join('') +
    '</ol>';
  return el;
}

export const pdfName = (title: string) => `${title.replace(/[\\/:*?"<>|]+/g, ' -').replace(/\s+/g, ' ').trim()}.pdf`;

/** Hands the file to the reader, as a download. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
