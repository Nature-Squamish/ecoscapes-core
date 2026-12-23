// In short: A story's photos and videos in the Story Director: added from a
// file picker or dropped on a card's words, a photo made about 1600 px wide
// on the way in (docs/CONTENT.md), kept in this browser
// (shared/story/local-media.ts) and named in the story as they will be in
// its media folder. Download puts the ones the story names into a zip with
// the story, laid out as the portal's folders are.

import { shrinkPhoto } from '../site/lib/photo-prep';
import { allFiles, cleanName, dropFiles, freeName, namedFiles, putFile } from '../shared/story/local-media';
import { VIDEO } from '../shared/story/parse';
import { areaFileNames, renameAreaFiles, tidyAreaFiles } from '../shared/story/area-files';
import { keptNames, type Site } from './site';

/** A story's photos on their long side, as docs/CONTENT.md asks. */
const EDGE = 1600;
/** Cloudflare Pages won't serve a file over 25 MiB. */
const MAX = 25 * 1024 * 1024;
export const ACCEPT = 'image/*,video/mp4,video/webm,video/quicktime,.m4v';

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/** The files kept, each under a name of its own (made from its own name, a
 *  photo's ending .webp or .jpg as it was made), and anything to tell the
 *  writer: a file that isn't a photo or video, or a video too big for the site. */
export async function addMedia(files: File[]): Promise<{ names: string[]; warn: string[] }> {
  const taken = new Set((await allFiles('draft')).map((f) => f.name));
  const names: string[] = [], warn: string[] = [];
  for (const f of files) {
    const video = f.type.startsWith('video/') || VIDEO.test(f.name);
    if (!video && !f.type.startsWith('image/')) {
      warn.push(`“${f.name}” isn’t a photo or a video, so it wasn’t added.`);
      continue;
    }
    try {
      let blob: Blob = f, ext: string | undefined;
      if (video) {
        if (f.size > MAX) warn.push(`“${f.name}” is ${mb(f.size)}. The site can’t serve a file over 25 MB, so make it shorter or smaller before you send the story in.`);
      } else if (!/\.svg$/i.test(f.name) && f.type !== 'image/gif') {
        blob = await shrinkPhoto(f, EDGE);
        ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
      }
      const name = freeName(cleanName(f.name, ext), taken);
      await putFile('draft', name, blob);
      taken.add(name);
      names.push(name);
    } catch (e) {
      const why = (e as Error).message || (e as Error).name || 'the browser couldn’t read it';
      warn.push(`“${f.name}” couldn’t be added: ${why.replace(/\.$/, '')}.`);
    }
  }
  return { names, warn };
}

/** An address to show a story's photo from: the copy kept here, else the one
 *  in the story's media folder (`base`). */
const urls = new Map<string, { url: string; added: number }>();
export async function mediaUrl(src: string, base: string) {
  if (/^(https?:)?\/\//.test(src) || src.startsWith('/')) return src;
  const f = (await allFiles('draft')).find((k) => k.name === src);
  if (!f) return `${base}${src}`;
  let u = urls.get(src);
  if (!u || u.added !== f.added) {
    if (u) URL.revokeObjectURL(u.url);
    urls.set(src, (u = { url: URL.createObjectURL(f.blob), added: f.added }));
  }
  return u.url;
}

/** The kept files the story names, for its download. */
export async function keptFor(text: string) {
  const named = new Set(namedFiles(text));
  return (await allFiles('draft')).filter((f) => named.has(f.name));
}

/** Area files with exactly the same contents made one: the story's lines name the first, the others
 *  are let go. Null if none were doubled. */
export async function mergeAreaFiles(text: string): Promise<string | null> {
  const names = areaFileNames(text);
  if (names.length < 2) return null;
  const have = new Map((await allFiles('draft')).filter((f) => names.includes(f.name)).map((f) => [f.name, f]));
  const first = new Map<string, string>(), to: Record<string, string> = {};
  for (const n of names) {
    const f = have.get(n);
    if (!f) continue;
    const body = await f.blob.text();
    const was = first.get(body);
    if (was) to[n] = was;
    else first.set(body, n);
  }
  if (!Object.keys(to).length) return null;
  await dropFiles('draft', Object.keys(to)).catch(() => {});
  return renameAreaFiles(text, to);
}

/** Kept files no story in this browser names any more (the one being
 *  written, or its History) let go, so they don't pile up: its photos and
 *  videos, and the 360° photos of their sites. */
export async function tidyKept(texts: string[], sites: (Site | undefined)[]) {
  const photos = new Set(sites.flatMap((s) => (s?.photo === 'kept' ? keptNames(s) : [])));
  const old = (await allFiles('site')).filter((f) => !photos.has(f.name)).map((f) => f.name);
  if (old.length) await dropFiles('site', old).catch(() => {});
  tidyAreaFiles(texts);
  const named = new Set(texts.flatMap(namedFiles));
  const gone = (await allFiles('draft')).filter((f) => !named.has(f.name)).map((f) => f.name);
  if (gone.length) await dropFiles('draft', gone).catch(() => {});
}

/** The story and its kept files as one zip, laid out as the portal's
 *  folders are: unzipped into the portal folder, everything lands in place. */
export async function zipStory(storyPath: string, text: string, mediaDir: string, files: { name: string; blob: Blob }[]) {
  const { zipSync, strToU8 } = await import('fflate');
  const entries: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = { [storyPath]: strToU8(text) };
  // Photos and videos are already squeezed: stored as they are, not deflated again.
  for (const f of files) entries[`${mediaDir}/${f.name}`] = [new Uint8Array(await f.blob.arrayBuffer()), { level: 0 }];
  return new Blob([zipSync(entries)], { type: 'application/zip' });
}
