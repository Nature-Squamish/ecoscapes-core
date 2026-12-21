// In short: Keeps the Sandbox setups a visitor has saved and named, in their own
// browser, and reads and writes them as a file.
import type { Saved } from './share';

/** One saved setup: the same model a link carries (share.ts), with a name. */
export type Setup = { id: string; name: string; saved: string; model: Saved };

const KEY = 'sandbox-setups';
const KIND = 'ecoscapes-sandbox-setups';
export const NAME_MAX = 60;
/** More than anyone keeps, and few enough for the browser's own storage. */
export const SETUPS_MAX = 200;
/** A file bigger than this isn't one of ours. */
export const FILE_MAX = 2 << 20;

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();

/** Whatever was stored or in a file, kept only where it has a setup's shape.
 *  What's inside each model is checked by the page as it opens it, just as
 *  a link's is. */
function clean(list: unknown): Setup[] {
  if (!Array.isArray(list)) return [];
  const ids = new Set<string>();
  return list.flatMap((x) => {
    const name = typeof x?.name === 'string' ? cleanName(x.name) : '';
    if (!name || x.model?.v !== 1 || !Array.isArray(x.model.i)) return [];
    const id = typeof x.id === 'string' && x.id && !ids.has(x.id) ? x.id : newId();
    ids.add(id);
    return [{ id, name, saved: typeof x.saved === 'string' ? x.saved.slice(0, 10) : '', model: x.model as Saved }];
  });
}

/** The saved setups, newest first. None where the browser keeps nothing. */
export function readSetups(): Setup[] {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
}

/** False where the browser wouldn't keep them (private browsing, or full). */
export function writeSetups(list: Setup[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A setup saved under a name: in place of the one with that name, or first. */
export function withSetup(list: Setup[], name: string, model: Saved, today: string): Setup[] {
  const at = list.findIndex((s) => sameName(s.name, name));
  const one = { id: at < 0 ? newId() : list[at].id, name, saved: today, model };
  return at < 0 ? [one, ...list] : list.map((s, i) => (i === at ? one : s));
}

export const setupsFile = (list: Setup[]) =>
  JSON.stringify({ kind: KIND, v: 1, setups: list.map(({ name, saved, model }) => ({ name, saved, model })) }, null, 2);

/** The setups in a file, or null if it isn't a setups file. */
export function parseSetupsFile(text: string): Setup[] | null {
  try {
    const f = JSON.parse(text);
    return f?.kind === KIND && f.v === 1 && Array.isArray(f.setups) ? clean(f.setups) : null;
  } catch {
    return null;
  }
}

/** A file's setups added to the ones here. Nothing here is written over: one
 *  that's already here is skipped, and a different one with a name that's
 *  taken gets a number after it. */
export function mergeSetups(have: Setup[], more: Setup[]) {
  const list = [...have];
  let added = 0;
  let noRoom = 0;
  for (const s of more) {
    const model = JSON.stringify(s.model);
    const base = s.name.replace(/ \(\d+\)$/, '');
    const twin = (o: Setup) => sameName(o.name.replace(/ \(\d+\)$/, ''), base) && JSON.stringify(o.model) === model;
    if (list.some(twin)) continue;
    if (list.length >= SETUPS_MAX) {
      noRoom++;
      continue;
    }
    let name = s.name;
    for (let n = 2; list.some((o) => sameName(o.name, name)); n++) {
      const end = ` (${n})`;
      name = base.slice(0, NAME_MAX - end.length) + end;
    }
    list.push({ ...s, id: newId(), name });
    added++;
  }
  return { list, added, noRoom };
}
