// In short: Captions from a subtitle file beside a recording, read at build time.
/** A card's narration clip is found by its name (narration-<card>.mp3 beside
 *  the story), with a WebVTT file of the same name (intro.mp3, intro.vtt). Read
 *  here as each page is made, so dropping the two files in is all it takes.
 *  The file's words are the captions and its times are theirs; the card's
 *  narration: line is what the voice was given to read. The same rules as
 *  `npm run narrate` (shared/tools/narrate.py, read_vtt). */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** `secs`: how long the recording speaks, its last caption's end. */
export type Captions = { narration: string; cues: number[]; secs: number };

const TIMING = /^\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (s: string) =>
  s.replace(/<\/?[^<>]+>/g, '')
    .replace(/&(#\d+|\w+);/g, (all, e) => (e[0] === '#' ? String.fromCodePoint(Number(e.slice(1))) : (ENTITIES[e] ?? all)))
    .replace(/\s+/g, ' ')
    .trim();
const sentences = (s: string) => s.split(/(?<=[.!?])\s+/).filter(Boolean);

/** A sentence a caption, and when each starts; null where the file has none. */
export function readVtt(text: string): Captions | null {
  const entries: { start: number; end: number; words: string }[] = [];
  for (const block of text.replace(/^﻿/, '').replace(/\r\n/g, '\n').split(/\n[ \t]*\n/)) {
    const rows = block.trim().split('\n');
    const i = rows.findIndex((r) => TIMING.test(r));
    if (i < 0) continue;
    const m = rows[i].match(TIMING)!;
    const at = (k: number) => Number(m[k] ?? 0) * 3600 + Number(m[k + 1]) * 60 + Number(m[k + 2]) + Number(`0.${m[k + 3]}`);
    const words = plain(rows.slice(i + 1).join(' '));
    if (words) entries.push({ start: at(1), end: at(5), words });
  }
  const said: string[] = [], cues: number[] = [];
  let held = '', since = 0;
  entries.forEach((e, n) => {
    if (!held) since = e.start;
    held = `${held} ${e.words}`.trim();
    const next = entries[n + 1];
    if (!/[.!?]$/.test(held)) {
      // Part of a sentence runs on; a line of its own (a heading), with a
      // pause and then a capital, is given its full stop.
      if (next && (next.start - e.end <= 0.4 || /^\p{Ll}/u.test(next.words))) return;
      held += '.';
    }
    // Several sentences in one: its time shared out by their lengths.
    const found = sentences(held);
    const total = found.reduce((sum, s) => sum + s.length, 0);
    let done = 0;
    for (const one of found) {
      said.push(one);
      cues.push(Math.round((since + ((e.end - since) * done) / total) * 100) / 100);
      done += one.length;
    }
    held = '';
  });
  return said.length ? { narration: said.join(' '), cues, secs: Math.round(entries.at(-1)!.end) } : null;
}

/** A clip's captions, where its folder has both it and its .vtt. */
export function captionsBeside(folder: string, clip: string): Captions | null {
  const vtt = join(folder, clip.replace(/\.\w+$/, '.vtt'));
  return existsSync(join(folder, clip)) && existsSync(vtt) ? readVtt(readFileSync(vtt, 'utf8')) : null;
}

/** The names a card's clip may go by with no audio: line: its title and its
 *  id ({#2.1}, narration-title-2-1.mp3), or its title alone. */
export function clipNames(title: string, node = '') {
  const slug = (t: string) => t.toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'card';
  const bases = [...(node ? [slug(`${title} ${node}`)] : []), slug(title)];
  return bases.flatMap((b) => ['mp3', 'm4a', 'ogg', 'opus', 'wav'].map((e) => `narration-${b}.${e}`));
}

/** The words alone, to tell whether a recording still says what's written. */
export const wordsOf = (t: string) => t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
