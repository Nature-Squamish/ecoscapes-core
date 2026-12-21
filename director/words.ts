// In short: The box a card's words are written in, in the Story Director.
// It reads and writes the story's markdown, but shows each photo or video
// (and the ((caption)) under it) as a chip; clicking one opens a dialog to
// change the file, what it shows, who took it and its caption. It answers to
// value, selectionStart, setRangeText and the like, as a textarea does.

import { MEDIA, VIDEO } from '../shared/story/parse';
import { esc } from './state';

export type Photo = { alt: string; src: string; credit: string; caption: string };
export type WordsBox = HTMLDivElement & {
  value: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  setSelectionRange(a: number, b: number): void;
  setRangeText(text: string, a: number, b: number): void;
};
export type PhotoTools = {
  /** An address to show the file from; '' if there's none. */
  url(src: string): Promise<string>;
  /** A file picked from the computer, kept; its name, or null if none was. */
  pick(): Promise<string | null>;
};

/** A photo or video as written, with the caption line under it if it has one. */
const WRITTEN = new RegExp(`${MEDIA.source}(?:[ \\t]*\\n[ \\t]*\\(\\((.+)\\)\\)[ \\t]*(?=\\n|$))?`, 'g');
/** A line of the story: a photo or video as it's written there. */
export function photoLine({ alt, src, credit, caption }: Photo) {
  const one = (s: string) => s.replace(/\s+/g, ' ').trim();
  const by = one(credit).replace(/"/g, '’'), cap = one(caption);
  return `![${one(alt).replace(/[[\]]/g, '')}](${src}${by ? ` "${by}"` : ''})${cap ? `\n((${cap}))` : ''}`;
}

// Lucide (ISC): image, film.
const ICON = (video: boolean) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${video ? '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M3 7.5h4M3 12h18M3 16.5h4M17 3v18M17 7.5h4M17 16.5h4"/>' : '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>'}</svg>`;

export function wordsBox(box: HTMLDivElement, words: string, tools: PhotoTools): WordsBox {
  const photos = new WeakMap<Element, Photo>();
  const md = new WeakMap<Element, string>();

  function chip(written: string, p: Photo) {
    const el = document.createElement('span');
    el.className = 'pchip';
    el.contentEditable = 'false';
    el.draggable = true;
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    const video = VIDEO.test(p.src);
    const label = p.alt || p.caption || p.src.split('/').pop()!;
    el.title = `${video ? 'Video' : 'Photo'}: ${label}. Click to change it, or drag it between paragraphs.`;
    el.innerHTML = `<i>${ICON(video)}</i><span>${esc(label)}</span>${p.alt && p.credit ? '' : '<em>Add details</em>'}`;
    photos.set(el, p);
    md.set(el, written);
    if (!video) void tools.url(p.src).then((url) => {
      if (!url) return;
      const img = Object.assign(new Image(), { src: url, alt: '', draggable: false });
      img.onload = () => el.querySelector('i')!.replaceChildren(img);
    });
    return el;
  }

  function draw(text: string) {
    const out: Node[] = [];
    let last = 0;
    for (const m of text.matchAll(WRITTEN)) {
      if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)));
      // The words the Director once wrote in for you to replace are blanks.
      const [written, alt, src, credit = '', caption = ''] = m;
      out.push(chip(written, { alt: alt === 'what it shows' ? '' : alt, src, credit: credit === 'credit' ? '' : credit, caption }));
      last = m.index + written.length;
    }
    if (last < text.length) out.push(document.createTextNode(text.slice(last)));
    // A line break at the very end needs something after it to show.
    if (text.endsWith('\n')) out.push(document.createElement('br'));
    box.replaceChildren(...out);
  }

  /** The words under `node`, up to (`stop`, `at`) if given. */
  function read(node: Node, stop?: Node, at = 0) {
    let out = '', done = false;
    const walk = (n: Node) => {
      if (done) return;
      if (n.nodeType === Node.TEXT_NODE) {
        out += n === stop ? (n as Text).data.slice(0, at) : (n as Text).data;
        done = n === stop;
        return;
      }
      const el = n as Element, written = md.get(el);
      if (written !== undefined) {
        out += written;
        // A cursor inside a chip counts as after it.
        done = !!stop && el.contains(stop);
        return;
      }
      if (el.tagName === 'BR') {
        // The last one only holds its line open.
        if (el !== box.lastChild) out += '\n';
        return;
      }
      if (n !== node && /^(DIV|P)$/.test(el.tagName) && out && !out.endsWith('\n')) out += '\n';
      const kids = [...n.childNodes];
      for (let k = 0; k < kids.length && !done; k++) {
        if (n === stop && k === at) done = true;
        else walk(kids[k]);
      }
      if (n === stop) done = true;
    };
    walk(node);
    return out;
  }

  /** Where the cursor was last in the box: kept, as a press elsewhere moves it. */
  let sel: [number, number] | null = null;
  const live = (): [number, number] | null => {
    const s = getSelection();
    if (!s?.rangeCount) return null;
    const r = s.getRangeAt(0);
    if (!box.contains(r.startContainer) || !box.contains(r.endContainer)) return null;
    return [read(box, r.startContainer, r.startOffset).length, read(box, r.endContainer, r.endOffset).length];
  };
  const where = () => live() ?? sel ?? [read(box).length, read(box).length];
  const keep = () => (sel = live() ?? sel);
  for (const e of ['keyup', 'mouseup', 'input', 'focusout']) box.addEventListener(e, keep);

  /** The place in the box that's `n` characters into the words. */
  function point(n: number): [Node, number] {
    const kids = [...box.childNodes];
    for (let k = 0; k < kids.length; k++) {
      const len = md.get(kids[k] as Element)?.length ?? (kids[k].nodeType === Node.TEXT_NODE ? (kids[k] as Text).length : null);
      if (len === null) continue;
      if (kids[k].nodeType === Node.TEXT_NODE && n <= len) return [kids[k], n];
      if (n <= 0) return [box, k];
      n -= len;
      if (n <= 0) return [box, k + 1];
    }
    return [box, box.childNodes.length - (box.lastChild?.nodeName === 'BR' ? 1 : 0)];
  }
  function select(a: number, b: number) {
    sel = [a, b];
    const r = document.createRange();
    r.setStart(...point(a));
    r.setEnd(...point(b));
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(r);
  }

  Object.defineProperties(box, {
    value: { get: () => read(box), set: (v: string) => draw(v) },
    selectionStart: { get: () => where()[0] },
    selectionEnd: { get: () => where()[1] },
  });
  const w = box as WordsBox;
  w.setSelectionRange = select;
  w.setRangeText = (text, a, b) => {
    const v = w.value;
    draw(v.slice(0, a) + text + v.slice(b));
    select(a + text.length, a + text.length);
  };
  const changed = () => ['input', 'change'].forEach((e) => box.dispatchEvent(new Event(e, { bubbles: true })));

  // Copied and pasted as written, so a chip survives being moved.
  for (const e of ['copy', 'cut'] as const) box.addEventListener(e, (ev) => {
    const s = live();
    if (!s || s[0] === s[1]) return;
    ev.preventDefault();
    ev.clipboardData?.setData('text/plain', w.value.slice(...s));
    if (e === 'cut') (w.setRangeText('', ...s), changed());
  });
  box.addEventListener('paste', (ev) => {
    const text = ev.clipboardData?.getData('text/plain'), s = live();
    if (!text || !s) return;
    ev.preventDefault();
    w.setRangeText(text.replace(/\r\n?/g, '\n'), ...s);
    changed();
  });

  // A chip dragged goes between paragraphs: to the line end nearest the drop.
  let dragged: Element | null = null;
  /** The words with the dragged chip moved to (x, y), and where it then starts; null for nowhere new. */
  function moved(x: number, y: number) {
    const p = document.caretPositionFromPoint?.(x, y);
    const r = p ? null : document.caretRangeFromPoint?.(x, y);
    const node = p?.offsetNode ?? r?.startContainer, offset = p?.offset ?? r?.startOffset ?? 0;
    if (!dragged || !node || !box.contains(node)) return null;
    const v = w.value, written = md.get(dragged)!;
    const s = read(box, box, [...box.childNodes].indexOf(dragged as ChildNode)).length, e = s + written.length;
    const d = read(box, node, offset).length;
    if (d >= s && d <= e) return null;
    const before = v.slice(0, s).replace(/\n+$/, ''), after = v.slice(e).replace(/^\n+/, '');
    const rest = before && after ? `${before}\n\n${after}` : before || after;
    const cut = v.length - e - after.length;
    const at = d < s ? Math.min(d, before.length) : Math.max(0, rest.length - after.length + d - e - cut);
    const ends = [0, ...[...rest.matchAll(/\n/g)].map((m) => m.index), rest.length];
    const to = ends.reduce((best, n) => (Math.abs(n - at) < Math.abs(best - at) ? n : best));
    const head = rest.slice(0, to).replace(/\n+$/, ''), tail = rest.slice(to).replace(/^\n+/, '');
    return { words: [head, written, tail].filter(Boolean).join('\n\n'), start: head ? head.length + 2 : 0 };
  }
  box.addEventListener('dragstart', (e) => {
    const t = e.target as Node;
    dragged = (t instanceof Element ? t : t.parentElement)?.closest('.pchip') ?? null;
    if (!dragged || !e.dataTransfer) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', md.get(dragged)!);
  });
  box.addEventListener('dragend', () => (dragged = null));
  box.addEventListener('dragover', (e) => dragged && e.preventDefault());
  box.addEventListener('drop', (e) => {
    if (!dragged) return;
    e.preventDefault();
    const next = moved(e.clientX, e.clientY);
    dragged = null;
    if (!next) return;
    draw(next.words);
    box.focus();
    select(next.start, next.start);
    changed();
  });

  function open(el: Element) {
    const p = photos.get(el);
    if (!p) return;
    photoDialog(p, tools, (next) => {
      if (!el.isConnected) return;
      if (next) {
        const written = photoLine(next);
        el.replaceWith(chip(written, next));
      } else el.remove();
      changed();
    });
  }
  box.addEventListener('click', (e) => {
    const el = (e.target as Element).closest('.pchip');
    if (el) (e.preventDefault(), open(el));
  });
  box.addEventListener('keydown', (e) => {
    const el = e.target as Element;
    if (el.classList.contains('pchip') && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), open(el));
  });

  draw(words);
  return w;
}

/** A photo or video's details, to change; `done` given them, or null to take it out. */
function photoDialog(was: Photo, tools: PhotoTools, done: (p: Photo | null) => void) {
  let src = was.src;
  const dlg = document.createElement('dialog');
  dlg.className = 'dlg photo';
  dlg.innerHTML =
    '<form class="d-in" method="dialog">' +
    `<h2>${VIDEO.test(src) ? 'Video' : 'Photo'}</h2>` +
    '<div class="ph-view"></div>' +
    '<button type="button" class="pill sm" data-ph="replace">Choose another file</button>' +
    `<label class="field"><span>What it shows <small>(read aloud to people who can’t see it)</small></span><input type="text" name="alt" value="${esc(was.alt)}" autocomplete="off" /></label>` +
    `<label class="field"><span>Credit</span><input type="text" name="credit" value="${esc(was.credit)}" placeholder="Credit: who took it" autocomplete="off" /></label>` +
    `<label class="field"><span>Caption</span><input type="text" name="caption" value="${esc(was.caption)}" placeholder="Leave blank for none" autocomplete="off" /></label>` +
    '<div class="d-btns"><button type="button" class="link danger" data-ph="remove">Remove from card</button><button type="button" class="pill" data-ph="cancel">Cancel</button><button type="submit" class="pill gold">Done</button></div></form>';
  const view = dlg.querySelector('.ph-view')!;
  async function show() {
    const url = await tools.url(src);
    const m = document.createElement(VIDEO.test(src) ? 'video' : 'img');
    m.src = url;
    if (m instanceof HTMLVideoElement) m.controls = true;
    else m.alt = '';
    m.onerror = () => (view.textContent = `${src} couldn’t be shown.`);
    if (url) view.replaceChildren(m);
    else view.textContent = `${src} couldn’t be shown.`;
  }
  void show();
  const close = () => (dlg.close(), dlg.remove());
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => {
    const what = (e.target as Element).closest<HTMLElement>('[data-ph]')?.dataset.ph;
    if (what === 'cancel') close();
    if (what === 'remove') (close(), done(null));
    if (what === 'replace') void tools.pick().then((name) => {
      if (name && dlg.isConnected) ((src = name), void show());
    });
  });
  dlg.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const at = (n: string) => dlg.querySelector<HTMLInputElement>(`[name="${n}"]`)!.value.trim();
    close();
    done({ src, alt: at('alt'), credit: at('credit'), caption: at('caption') });
  });
  document.body.append(dlg);
  dlg.showModal();
}
