// In short: A portal's layers as every page and check reads them. Sync
// (npm run layer -- sync, docs/LAYER-SPEC.md) writes layers.index.json: every
// layer and the map's headings, from the portal's data folder, and what's in its
// bucket. Its layers.json and themes.json, if it has them, are changes to those.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PORTAL_ABS } from './portal-dir.mjs';

const read = (p, empty) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : empty);

const INDEX = 'layers.index.json';
export const hasIndex = (dir = PORTAL_ABS) => existsSync(path.join(dir, INDEX));
const readIndex = (dir) => {
  if (!hasIndex(dir) && existsSync(path.join(dir, 'layers.built.json')))
    throw new Error(`${path.basename(dir)}: its layers are from before sync (layers.built.json). Since 2.4.0 the site reads layers.index.json: put its GeoTIFFs and styles in a data folder and run npm run layer -- sync (docs/LAYER-SPEC.md)`);
  return read(path.join(dir, INDEX), { layers: [], themes: [], files: {} });
};

// ---- The layers ---------------------------------------------------------------
// layers.json changes the index's layers by id: anything a style can't say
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

/** The layers of the portal in a folder (this one's when not given). */
export function readLayers(dir = PORTAL_ABS) {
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

/** The portal's counting grid, which the reports count on (shared/tools/layer.py
 *  "The counting copy"): null before sync has made one. Without its WKT, which
 *  only the layer tool reads. */
export function readCountGrid(dir = PORTAL_ABS) {
  const g = readIndex(dir).count;
  if (!g) return null;
  const { wkt, ...rest } = g;
  return rest;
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

// ---- What's in the bucket ------------------------------------------------------

/** The map files in the portal's bucket (path -> hash of its bytes). */
export const hostedFiles = (dir = PORTAL_ABS) => readIndex(dir).files;
