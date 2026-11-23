// In short: A portal's layers as every page and check reads them. A portal
// that syncs its layers (npm run layer -- sync, docs/LAYER-SPEC.md) has
// layers.index.json: every layer and the map's headings, written from its data
// folder; its layers.json, if it has one, is then only changes to them. A
// portal without an index has the older pair: layers.json (what people write)
// joined by id with layers.built.json (what the layer build recorded), and any
// it borrows from another portal ({"from": "nature-squamish", "pick": [ids]}).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PORTAL_ABS } from './portal-dir.mjs';

const read = (p, empty) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : empty);

const INDEX = 'layers.index.json';
export const hasIndex = (dir = PORTAL_ABS) => existsSync(path.join(dir, INDEX));
const readIndex = (dir) => read(path.join(dir, INDEX), { layers: [], themes: [], files: {} });

/** The layers of the portal in a folder (this one's when not given). */
export function readLayers(dir = PORTAL_ABS, seen = []) {
  if (hasIndex(dir)) return fromIndex(dir);
  if (seen.includes(dir)) throw new Error(`layers.json: ${[...seen, dir].map((d) => path.basename(d)).join(' borrows from ')}, round in a circle`);
  const entries = read(path.join(dir, 'layers.json'), []);
  const built = read(path.join(dir, 'layers.built.json'), {});
  return entries.flatMap((e) => (e.from ? borrowed(dir, e, [...seen, dir]) : [own(e, built[e.id])]));
}

// ---- A synced portal ----------------------------------------------------------
// Its layers.json changes the index's layers by id: anything a style can't say
// (the Data Sandbox's `sandbox`, search `words`, `groups`, a `role`), or
// `hide: true` to leave one off the pages, or `order` to move one (its place
// in the list: 0 first).

/** A layer from the index with its changes: each key replaced, `map` and
 *  `series` a key at a time. */
function changed(e, o) {
  const out = { ...e, ...o };
  for (const k of ['map', 'series']) if (e[k] && o[k]) out[k] = { ...e[k], ...o[k] };
  delete out.order;
  return out;
}

function fromIndex(dir) {
  const index = readIndex(dir);
  const changes = read(path.join(dir, 'layers.json'), []);
  const by = new Map(changes.map((o) => [o.id, o]));
  const unknown = changes.filter((o) => !index.layers.some((e) => e.id === o.id)).map((o) => o.id);
  if (unknown.length) throw new Error(`${path.basename(dir)}/layers.json changes ${unknown.join(', ')}, which ${INDEX} doesn't have (not synced yet, or renamed?)`);
  return index.layers
    .map((e, i) => ({ e, o: by.get(e.id), i }))
    .filter(({ o }) => !o?.hide)
    .sort((a, b) => (a.o?.order ?? a.i) - (b.o?.order ?? b.i))
    .map(({ e, o }) => (o ? changed(e, o) : e));
}

/** The map's headings: a synced portal's from its index (the data folder's
 *  folders), each with its description, or another name, from themes.json
 *  where that has one; otherwise themes.json as it is. */
export function readThemes(dir = PORTAL_ABS) {
  const own = read(path.join(dir, 'themes.json'), []);
  if (!hasIndex(dir)) return own;
  const words = new Map(own.map((t) => [t.id, t]));
  return readIndex(dir).themes.map((t) => {
    const w = words.get(t.id) || {};
    const { id, name, ...rest } = t;
    return { id, name: w.name || name, ...(w.description ? { description: w.description } : {}), ...rest };
  });
}

// ---- The older pair -----------------------------------------------------------

/** An entry of a portal's own, with its build's record put back. */
function own(e, rec) {
  if (!rec) return e;
  const out = { ...e };
  if (rec.built && !out.built) out.built = rec.built;
  if (rec.years && out.series && !out.series.built) out.series = { ...out.series, built: rec.years };
  return out;
}

/** The layers an entry borrows: another portal's (a folder beside this
 *  one's), the ones it picks, in its order, each marked with where it's from. */
function borrowed(dir, e, seen) {
  const from = path.resolve(dir, '..', e.from);
  if (!existsSync(path.join(from, 'layers.json'))) throw new Error(`layers.json: borrows from "${e.from}", but there's no portal at ${from}`);
  const theirs = new Map(readLayers(from, seen).map((l) => [l.id, l]));
  const pick = e.pick ?? [...theirs.keys()];
  const missing = pick.filter((id) => !theirs.has(id));
  if (missing.length) throw new Error(`layers.json: "${e.from}" has no layer ${missing.join(', ')}`);
  return pick.map((id) => ({ ...theirs.get(id), from: e.from }));
}

/** The portals this one borrows layers from: their folders (none for a synced portal). */
export function lendersOf(dir = PORTAL_ABS) {
  if (hasIndex(dir)) return [];
  const entries = read(path.join(dir, 'layers.json'), []);
  return [...new Set(entries.filter((e) => e.from).map((e) => path.resolve(dir, '..', e.from)))];
}

/** What's on the tile host for a portal's layers (path -> hash of its bytes):
 *  a synced portal's index says; otherwise its tiles-manifest.json, and its
 *  lenders' (their files stay on their host, as they are), joined. */
export function allManifests(dir = PORTAL_ABS) {
  if (hasIndex(dir)) return readIndex(dir).files;
  return Object.assign({}, ...[...lendersOf(dir), dir].map((d) => read(path.join(d, 'tiles-manifest.json'), {})));
}

/** The manifest's text, as the build hashes it for the files' version. */
export const manifestText = (dir = PORTAL_ABS) =>
  hasIndex(dir) ? JSON.stringify(readIndex(dir).files) : null;
