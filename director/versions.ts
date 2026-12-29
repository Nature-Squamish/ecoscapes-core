// In short: A story's versions in the Story Director: the main one and the story itself for Eagle, and those written for Raven and Bear (raven-<name>.md, bear-<name>.md), which there are, and a new one started from the main story.
import { FIRST, LEVELS, type Level } from '../shared/lib/reader';
import type { Other, Others, VersionKey } from '../shared/story/preview';
import { readCards } from './lib/build';
import type { Config } from './state';

/** The switch's three, in order. Eagle is the story itself (eagle-<name>.md, kept
 *  as 'main'); Raven and Bear have files of their own beside it. */
export const VERSION_KEYS: VersionKey[] = ['main', ...LEVELS.filter((l) => l.id !== FIRST).map((l) => l.id)];
export const versionName = (k: VersionKey) => LEVELS.find((l) => l.id === (k === 'main' ? FIRST : k))!.name;
/** A story version's file in its folder: eagle-<name>.md for the main one, or
 *  <level>-<name>.md beside it. Home's own (home/home.md) has no versions. */
export const versionFile = (name: string, k: VersionKey) => `${k === 'main' ? FIRST : k}-${name}.md`;

/** A story as the portal has it: its main version and any for a level, by the
 *  story's name. Empty for one the portal hasn't got. */
export function portalVersions(stories: Config['stories'], name: string): Partial<Record<VersionKey, string>> {
  const s = stories.find((x) => x.kind === 'Tour' && x.name === name);
  return s ? { main: s.text, ...s.levels } : {};
}
/** Those versions but the one open, as a draft keeps them. */
export function othersOf(had: Partial<Record<VersionKey, string>>, open: VersionKey): Others {
  return Object.fromEntries(Object.entries(had).filter(([k]) => k !== open).map(([k, text]): [string, Other] => [k, { text }]));
}

/** Lines above the first heading that are the whole story's, not a version's:
 *  read from eagle-<name>.md whichever version is on show (shared/story/files.ts). */
const WHOLE = /^(title|intro|listed|category|pin|pin-title|pin-text|icon|cover|written-by|narrated-by|narrated-by-2):/;

/** A level's version to start from, made from the main story: all its cards,
 *  or (`parts`) only the title cards every version shares. */
export function levelCopy(main: string, parts: boolean) {
  const lines = main.split('\n'), cards = readCards(main);
  const top = lines.slice(0, cards[0]?.head ?? 0).filter((l) => !WHOLE.test(l)).join('\n').trim();
  const body = (parts ? cards.filter((c) => c.kind === 'part') : cards).map((c) => lines.slice(c.head, c.end).join('\n').trim()).join('\n\n');
  return `${top ? `${top}\n\n` : ''}${body}\n`;
}

// ---- The parts, which Raven and Bear share with Eagle ----

/** A story cut at its part cards: what's above the first, then each part's own
 *  card and everything under it. */
function byPart(text: string) {
  const lines = text.split('\n'), parts = readCards(text).filter((c) => c.kind === 'part');
  return {
    top: lines.slice(0, parts[0]?.head ?? lines.length),
    parts: parts.map((c, k) => ({
      name: c.name,
      card: lines.slice(c.head, c.end).join('\n').trim(),
      under: lines.slice(c.end, parts[k + 1]?.head ?? lines.length).join('\n').trim(),
    })),
  };
}
/** The part cards alone: unchanged by any edit a Raven or Bear version allows. */
export const partsKey = (text: string) => JSON.stringify(byPart(text).parts.map((p) => p.card));

/** A version with its part cards as Eagle's are now, each keeping the cards it
 *  had under it (found by the part's name, or its place where there are as
 *  many). Cards under a part Eagle no longer has stay with the one before. */
export function withParts(main: string, text: string) {
  if (partsKey(main) === partsKey(text)) return text;
  const m = byPart(main), v = byPart(text), same = m.parts.length === v.parts.length;
  const from = m.parts.map((p, k) => {
    const named = v.parts.findIndex((q) => q.name === p.name);
    return named >= 0 ? named : same ? k : -1;
  });
  const under = from.map((k) => (k < 0 ? [] : [v.parts[k].under]));
  v.parts.forEach((q, k) => {
    if (from.includes(k)) return;
    const before = from.reduce((best, f, i) => (f >= 0 && f < k && (best < 0 || f > from[best]) ? i : best), -1);
    under[Math.max(0, before)]?.push(q.under);
  });
  const body = m.parts.flatMap((p, k) => [p.card, ...under[k]]).filter(Boolean).join('\n\n');
  const top = v.top.join('\n').trim();
  return `${top ? `${top}\n\n` : ''}${body}\n`;
}
