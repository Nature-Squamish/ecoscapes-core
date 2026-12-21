// In short: Captions from a subtitle file beside a recording, read at build time.
/** A card's narration clip is found by its name (narration-<card>.mp3 beside
 *  the story), with a WebVTT file of the same name (intro.mp3, intro.vtt). Read
 *  here as each page is made, so dropping the two files in is all it takes.
 *  The file's words are the captions and its times are theirs; the card's
 *  narration: line is what the voice was given to read. The same rules as
 *  `npm run narrate` (shared/tools/narrate.py, read_vtt). */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readVtt, type Captions } from './vtt';
export { readVtt, type Captions };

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
