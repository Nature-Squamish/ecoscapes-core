// In short: Photos and videos added to a story in the Story Director (or in
// a zip opened in the Story Viewer), kept in this browser until the story is
// downloaded. They live in IndexedDB, which holds far more than the
// localStorage the story's words are kept in. The story names each one alone
// (![what it shows](eagle.webp "credit")), as it will once the file is in
// its media folder; the preview shows the kept copy in its place, and the
// Director's Download puts the ones the story uses into its zip.

import { MEDIA, storyCover } from './parse';
import { areaFileNames } from './area-files';

/** Whose files: the story being written in the Director, or the one open in
 *  the Story Viewer (kept apart, as their words are), or the 360° photo of the
 *  site being made in the Director (director/site.ts). */
export type Scope = 'draft' | 'viewer' | 'site';
export type LocalFile = { key: string; scope: Scope; name: string; blob: Blob; added: number };

const DB = 'ecoscapes-story-media', STORE = 'files';
let opening: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  opening ??= new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' }).createIndex('scope', 'scope');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
  opening.catch(() => (opening = null));
  return opening;
}
/** One request in a transaction, its answer when the transaction is done. */
async function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const t = (await db()).transaction(STORE, mode);
  const r = ask(t.objectStore(STORE));
  return new Promise((ok, fail) => {
    t.oncomplete = () => ok(r ? r.result : undefined);
    // While a request's error is on its way up, the transaction has none yet:
    // the reason is the request's own.
    t.onerror = t.onabort = (e) => fail((e.target as IDBRequest).error ?? t.error ?? new Error('The browser could not keep the file.'));
  });
}

/** A file as it's kept: its Blob, or (where the browser won't keep one) its bytes. */
type Kept = Omit<LocalFile, 'blob'> & { blob?: Blob; bytes?: ArrayBuffer; type?: string };
const write = (file: Kept) => run('readwrite', (s) => void s.put(file));
export async function putFile(scope: Scope, name: string, blob: Blob) {
  const file = { key: `${scope}/${name}`, scope, name, added: Date.now() };
  try {
    await write({ ...file, blob });
  } catch {
    // Safari can refuse a Blob it would take as bytes.
    await write({ ...file, bytes: await blob.arrayBuffer(), type: blob.type });
  }
}
export async function allFiles(scope: Scope): Promise<LocalFile[]> {
  try {
    const kept = ((await run('readonly', (s) => s.index('scope').getAll(scope))) as Kept[] | undefined) ?? [];
    return kept.map(({ bytes, type, ...f }) => ({ ...f, blob: f.blob ?? new Blob([bytes!], { type }) }));
  } catch {
    return []; // No IndexedDB here (a private window in some browsers): no kept files.
  }
}
export const dropFiles = (scope: Scope, names: string[]) => run('readwrite', (s) => names.forEach((n) => s.delete(`${scope}/${n}`)));

/** The files a story names alone (not a path from / or a web address), as
 *  written, each once. */
export function namedFiles(text: string): string[] {
  const out = new Set<string>();
  for (const [, , src] of text.matchAll(MEDIA)) if (!/^(https?:)?\/\//.test(src) && !src.startsWith('/') && !src.includes('/')) out.add(src);
  for (const n of areaFileNames(text)) out.add(n);
  // A card's narration clip (audio:), made or added in the Director, and the
  // captions file beside it, where there is one.
  for (const [, f] of text.matchAll(/^audio:\s*(\S+)\s*$/gm)) if (!f.includes('/')) (out.add(f), out.add(f.replace(/\.\w+$/, '.vtt')));
  for (const [, f] of text.matchAll(/^view-photo:\s*(\S+)\s*$/gm)) if (!f.includes('/')) out.add(f);
  const cover = storyCover(text);
  if (cover && !cover.includes('/')) out.add(cover);
  return [...out];
}

/** A file's name as the story will use it: lower case, dashes for spaces
 *  and anything a web address would trip on, its own extension kept. */
export function cleanName(name: string, ext?: string) {
  const dot = name.lastIndexOf('.');
  const stem = (dot > 0 ? name.slice(0, dot) : name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'photo';
  return `${stem}.${(ext ?? (dot > 0 ? name.slice(dot + 1) : 'jpg')).toLowerCase()}`;
}
/** `name`, or name-2, name-3… if a file already has it. */
export function freeName(name: string, taken: Set<string>) {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  for (let k = 2; ; k++) {
    const n = `${name.slice(0, dot)}-${k}${name.slice(dot)}`;
    if (!taken.has(n)) return n;
  }
}

/** Addresses made for kept files, by key: made once, kept while the file is
 *  the same one (a file added again under its name gets a fresh address). */
const urls = new Map<string, { url: string; added: number }>();
/** Each photo and video on the page named alone in the story's media folder
 *  (`base`, as the story was drawn with it) that's kept here: shown from the
 *  kept copy, as it will be once the file is in the folder. */
export async function showKept(root: ParentNode, base: string | undefined, scope: Scope) {
  const kept = await allFiles(scope);
  shown = { base, byName: new Map(kept.map((f) => [f.name, f])) };
  if (!kept.length) return;
  swapIn(root);
  // Photos drawn later (a closer look opened) swapped as they come.
  if (!watching && typeof MutationObserver !== 'undefined') {
    watching = new MutationObserver((rs) => rs.forEach((r) => r.addedNodes.forEach((n) => n instanceof Element && swapIn(n))));
    watching.observe(document.body, { childList: true, subtree: true });
  }
}
/** The same from what's already been read, at once: for a page just redrawn. */
export const swapKept = (root: ParentNode) => swapIn(root);
let shown: { base: string | undefined; byName: Map<string, LocalFile> } = { base: undefined, byName: new Map() };
let watching: MutationObserver | null = null;
const addressOf = (f: LocalFile) => {
  let u = urls.get(f.key);
  if (!u || u.added !== f.added) {
    if (u) URL.revokeObjectURL(u.url);
    u = { url: URL.createObjectURL(f.blob), added: f.added };
    urls.set(f.key, u);
  }
  return u.url;
};
const nameIn = (src: string) => (shown.base && src.startsWith(shown.base) ? src.slice(shown.base.length) : !src.includes('/') ? src : '');
/** A file's address as the story has it, or its kept copy's if there is one:
 *  for what isn't on the page to be swapped (a closer look's narration). */
export function keptAddress(src: string | undefined) {
  const f = src && shown.byName.size ? shown.byName.get(decodeURIComponent(nameIn(src))) : undefined;
  return f ? addressOf(f) : src;
}
function swapIn(root: ParentNode) {
  const { byName } = shown;
  if (!byName.size) return;
  // Narration clips the same way: each card's data-audio.
  for (const el of [...(root instanceof HTMLElement && root.dataset.audio ? [root] : []), ...root.querySelectorAll<HTMLElement>('[data-audio]')]) {
    const f = byName.get(decodeURIComponent(nameIn(el.dataset.audio!)));
    if (f) el.dataset.audio = addressOf(f);
  }
  const all = root instanceof Element && root.matches('figure.media img, figure.media video') ? [root] : [];
  all.push(...root.querySelectorAll<Element>('figure.media img, figure.media video'));
  (all as (HTMLImageElement | HTMLVideoElement)[]).forEach((m) => {
    const src = m.getAttribute('src') ?? '';
    const name = nameIn(src);
    const f = name ? byName.get(decodeURIComponent(name)) : undefined;
    if (!f) return;
    const url = addressOf(f);
    if (m.src !== url) {
      m.dataset.kept = name;
      m.src = url;
    }
  });
}
