// In short: A subtitle file (.vtt) read into a card's captions: a sentence each
// and when it starts. Used as a page is built (./captions) and by the Story
// Director for a recording added there.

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
