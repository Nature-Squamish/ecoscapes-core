// In short: A portal's layers as every page and check reads them: its
// layers.json (what people write) joined by id with layers.built.json (what
// the layer build recorded: shared/tools/layer.py), and any it borrows from
// another portal ({"from": "nature-squamish", "pick": [ids]}) taken from that
// portal's own, as they are there.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PORTAL_ABS } from './portal-dir.mjs';

const read = (p, empty) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : empty);

/** The layers of the portal in a folder (this one's when not given). */
export function readLayers(dir = PORTAL_ABS, seen = []) {
  if (seen.includes(dir)) throw new Error(`layers.json: ${[...seen, dir].map((d) => path.basename(d)).join(' borrows from ')}, round in a circle`);
  const entries = read(path.join(dir, 'layers.json'), []);
  const built = read(path.join(dir, 'layers.built.json'), {});
  return entries.flatMap((e) => (e.from ? borrowed(dir, e, [...seen, dir]) : [own(e, built[e.id])]));
}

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

/** The portals this one borrows layers from: their folders. */
export function lendersOf(dir = PORTAL_ABS) {
  const entries = read(path.join(dir, 'layers.json'), []);
  return [...new Set(entries.filter((e) => e.from).map((e) => path.resolve(dir, '..', e.from)))];
}

/** The tile manifests a portal's layers are on: its own and its lenders'
 *  (their files stay on their host, as they are), joined. */
export function allManifests(dir = PORTAL_ABS) {
  return Object.assign({}, ...[...lendersOf(dir), dir].map((d) => read(path.join(d, 'tiles-manifest.json'), {})));
}
