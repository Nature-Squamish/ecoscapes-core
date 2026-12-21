#!/usr/bin/env node
// In short: A safety check before a build. Makes sure every layer id agrees across the
// files and that its map file is on the host.
/**
 * Every layer id checked against every file that names one, and every
 * layer's files against the tile host, before the site builds: a typo, or a
 * layer added in one place and not another, stops the deploy with what to fix
 * rather than quietly leaving a map out.
 *
 *   npm run check:data
 *
 * <portal>/layers.json is the list: one entry a layer, built by
 * the layer build (shared/README.md) into /tiles/values/<id>.pmtiles (and
 * <id>.sample.webp for the Data Sandbox, <id>/<year>.pmtiles for its years).
 * <portal>/connections.json points into it. Every file a page reads must
 * be in the bucket (<portal>/layers.index.json).
 */
import { readFileSync } from 'node:fs';
import { portalPath } from '../portal-dir.mjs';
import { portalHas, portalText } from './portal-files.mjs';
import { webRoles } from '../layer-roles.mjs';
import { portalTiles } from '../tiles.mjs';

const tiles = portalTiles();
import { hostedFiles, readLayers } from '../layers-file.mjs';

const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const problems = [];
const say = (file, what) => problems.push(`${file}: ${what}`);
const FILE = portalPath('layers.json');

const layers = readLayers();
const ids = new Set();
for (const l of layers) {
  if (ids.has(l.id)) say(FILE, `"${l.id}" is listed twice`);
  ids.add(l.id);
  if (!l.map && !l.sandbox) say(FILE, `"${l.id}" is on no page: give it "map" or "sandbox"`);
  // A streamed layer is drawn from its makers' service: nothing built, its
  // colours its parts' (docs/LAYER-SPEC.md, "A streamed layer").
  if (l.stream) {
    if (!l.stream.parts?.length) say(FILE, `"${l.id}" is streamed, with no parts to draw`);
    if (l.sandbox) say(FILE, `"${l.id}" is streamed, which the Sandbox can't weigh (it has no values)`);
  }
  if (!l.built && !l.stream) say(FILE, `"${l.id}" is not built`);
  // Imagery (the satellite pictures) is coloured by its palette: no key.
  if (l.map && l.kind !== 'imagery' && !l.legend?.length) say(FILE, `"${l.id}" is on the map with no legend`);
  if (l.vector && l.sandbox) say(FILE, `"${l.id}" is a vector layer, which the Sandbox can't weigh (it has no values)`);
  if (l.map && !l.colours && !l.built?.index && !l.stream && !l.vector) say(FILE, `"${l.id}" is on the map with no colours of its own`);
  if (l.kind === 'imagery' && l.sandbox) say(FILE, `"${l.id}" is imagery, which the Sandbox can't weigh`);
  if (l.sandbox?.built !== undefined) {
    const b = l.sandbox.built;
    const hows = ['cleared', 'disturbed', 'raised'];
    const how = typeof b === 'string' ? b : b?.how;
    const by = typeof b === 'object' && b ? b.by : ['site', 'road'];
    if (!hows.includes(how) || (typeof b === 'object' && (!Array.isArray(by) || !by.length || by.some((x) => x !== 'site' && x !== 'road'))))
      say(FILE, `"${l.id}": sandbox "built" is cleared, disturbed or raised, or { "how": ..., "by": ["site", "road"] }`);
    else if (l.sandbox.categorical && how === 'raised') say(FILE, `"${l.id}": a layer of kinds can't be "raised" by building (it can only be cleared)`);
    else if (l.sandbox.categorical && !l.sandbox.absent) say(FILE, `"${l.id}": a layer of kinds can only be cleared to its "none", so it needs "absent" for "built" to do anything`);
  }
  if (l.sandbox?.corridor !== undefined && l.sandbox.corridor !== true) say(FILE, `"${l.id}": sandbox "corridor" is true or left out`);
  // A layer of codes: each key entry is one of its codes, by name (the two
  // lists needn't be in the same order; a code may be left out of the key).
  // The pages name a value by its code, then find that name in the key.
  if (l.labels && l.legend) {
    const names = l.labels.map((x) => x.label);
    for (const k of l.legend) if (!names.includes(k.label)) say(FILE, `"${l.id}": its legend has "${k.label}", which none of its labels is (${names.join(', ')})`);
    for (const n of new Set(names)) if (names.filter((x) => x === n).length > 1) say(FILE, `"${l.id}": two of its labels are "${n}"`);
    const values = l.labels.map((x) => x.value);
    if (new Set(values).size !== values.length) say(FILE, `"${l.id}": two of its labels have the same value`);
  }
  // Without codes, a value is named by its colour, which two key entries the
  // same colour would share: one would take the other's ground.
  if (!l.labels && l.kind !== 'imagery' && !l.built?.index && l.legend) {
    const seen = new Map();
    for (const k of l.legend) {
      const c = k.colour.toLowerCase();
      if (seen.has(c)) say(FILE, `"${l.id}": "${seen.get(c)}" and "${k.label}" are both ${c} in its legend: give it labels (its values' codes), or one of them another colour`);
      else seen.set(c, k.label);
    }
  }
  if (l.series) {
    const [first, last] = l.series.years;
    const step = l.series.step ?? 1;
    const built = new Set(l.series.built ?? []);
    const want = l.series.at ?? Array.from({ length: Math.floor((last - first) / step) + 1 }, (_, i) => first + i * step);
    const missing = want.filter((y) => !built.has(y));
    if (missing.length) say(FILE, `"${l.id}" has no file for ${missing.length > 4 ? `${missing.length} of its years` : missing.join(', ')}`);
  }
}
const onMap = new Set(layers.filter((l) => l.map).map((l) => l.id));

// A map layer's id is its MapLibre layer's id too, alongside the basemap's
// own: one called "water" would be the basemap's, and never draw. (Its
// "landcover" is renamed in study-style.ts, so a layer may be called that.)
const basemapIds = new Set(
  [
    readFileSync('node_modules/@protomaps/basemaps/dist/basemaps.js', 'utf8'),
    readFileSync('shared/lib/study-style.ts', 'utf8'),
    readFileSync('shared/lib/terrain.ts', 'utf8'),
  ].flatMap((s) => [...s.matchAll(/id: ?['"]([a-z0-9_-]+)['"]/g)].map((m) => m[1])),
);
basemapIds.delete('landcover');
for (const id of onMap) if (basemapIds.has(id)) say(FILE, `"${id}" is also a basemap layer's id: give the layer another`);

const known = (file, id, where = '') => onMap.has(id) || say(file, `${where}"${id}" is not a layer on the map in ${FILE}`);
const netFile = portalPath('connections.json');
const net = JSON.parse(portalText('connections.json'));
for (const id of Object.keys(net.names)) known(netFile, id, 'names: ');
for (const s of net.starts) known(netFile, typeof s === 'string' ? s : s.id, 'starts: ');
// Every layer on the map gets a role from the ontology (or its own `role`),
// where the portal has an ontology: none is a layer the web leaves out.
if (portalHas('ontology/ontology.json')) {
  const roles = webRoles(layers.filter((l) => l.map));
  const placed = new Set(Object.values(roles).flatMap((r) => r.layers));
  for (const id of onMap) if (!placed.has(id)) say(FILE, `"${id}" has no role: its concept has none in the ontology; give it "role" (life, pressures or protection)`);
}
for (const [id, thirds] of Object.entries(net.links)) {
  known(netFile, id, 'links: ');
  const linked = Array.isArray(thirds) ? thirds : Object.values(thirds).flat();
  for (const x of linked) known(netFile, typeof x === 'string' ? x : x.id, `links of ${id}: `);
}

// On the tile host.
const manifest = hostedFiles();
const onHost = (key) => key in manifest || say(FILE, `/tiles/${key} is not in the bucket: run npm run layer -- sync`);
for (const l of layers) {
  if (!l.built) continue;
  onHost(`${tiles.folder}values/${l.id}${l.vector ? '.vector' : ''}.pmtiles`);
  // Its area sample: the Sandbox counts from it, and the map's charts and reports.
  if (l.sandbox || l.built.sample) onHost(`${tiles.folder}values/${l.id}.sample.webp`);
  // Its counting copy: a report counts from it, so missing, every report fails.
  if (l.built.count) onHost(`${tiles.folder}values/${l.id}.count.pmtiles`);
  for (const y of l.series?.built ?? []) onHost(`${tiles.folder}values/${l.id}/${y}.pmtiles`);
  // And the very files that were built: layers.json holds what each one's
  // values mean (lo, hi, its sample's grid), which is only true of the file
  // it was written from. A layer built again and not uploaded would be read
  // on the live site with the wrong settings.
  const stale = Object.entries(l.built.files ?? {}).filter(([f, hash]) => `${tiles.folder}${f}` in manifest && manifest[`${tiles.folder}${f}`] !== hash);
  if (stale.length) say(FILE, `"${l.id}" was built again since it was uploaded (${stale.length} file${stale.length > 1 ? 's' : ''}): run npm run layer -- sync`);
}

if (problems.length) {
  console.error(`${problems.length} problem${problems.length > 1 ? 's' : ''} in the layer files:\n  ` + problems.slice(0, 40).join('\n  ') + (problems.length > 40 ? `\n  …and ${problems.length - 40} more` : ''));
  process.exit(1);
}
const withYears = layers.filter((l) => l.series).length;
console.log(`Layer files agree: ${layers.length} layers (${onMap.size} on the map, ${layers.filter((l) => l.sandbox).length} in the Data Sandbox), ${withYears} with years.`);
