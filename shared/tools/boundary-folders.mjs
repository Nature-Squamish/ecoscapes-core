// In short: Reads a portal's boundaries/ folder: folders of GeoJSON files, each
// one boundary, with an optional QGIS style (.qlr) of the same name beside it,
// and gives them as features to add to boundaries.geojson's (the study area),
// each marked with its folder and how to draw it. Used by the build (shared/tools/portal-files.mjs)
// and by `npm run portal -- check`'s twin in portal.py.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { portalPath } from '../portal-dir.mjs';

/** A name as a words-label: "howe-sound_core" -> "Howe sound core". */
const words = (s) => {
  const t = s.replace(/[-_]+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** A QGIS colour ("255,0,0,255") as #rrggbb, and its alpha (0-1). */
function colour(raw) {
  const n = String(raw ?? '').split(',').slice(0, 4).map((x) => parseInt(x, 10));
  if (n.length < 3 || n.slice(0, 3).some((x) => Number.isNaN(x))) return null;
  return { hex: '#' + n.slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join(''), alpha: n[3] === undefined || Number.isNaN(n[3]) ? 1 : n[3] / 255 };
}

/** One symbol's settings, from QGIS 3.26+ (<Option name= value=>) or older (<prop k= v=>). */
function symbolProps(xml) {
  const out = {};
  for (const m of xml.matchAll(/<Option\s+name="([^"]+)"\s+value="([^"]*)"/g)) out[m[1]] ??= m[2];
  for (const m of xml.matchAll(/<prop\s+k="([^"]+)"\s+v="([^"]*)"/g)) out[m[1]] ??= m[2];
  return out;
}

/** How a symbol draws a boundary: its edge colour and width, and its fill (null for none). */
function drawn(xml) {
  const p = symbolProps(xml);
  const edge = colour(p.outline_color ?? p.line_color);
  const fill = colour(p.color);
  const noFill = p.style === 'no' || !fill || fill.alpha === 0;
  return {
    color: (edge ?? fill)?.hex ?? null,
    width: Number(p.outline_width ?? p.line_width) || null,
    fill: noFill ? null : fill.hex,
    fillOpacity: noFill ? 0 : Math.round(fill.alpha * 100) / 100,
  };
}

/** A .qlr's style: { single } for one symbol, or { field, by: {value: style} } for categories. */
export function readStyle(text) {
  const symbols = {};
  for (const m of text.matchAll(/<symbol\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g)) symbols[m[1]] ??= drawn(m[2]);
  const r = text.match(/<renderer-v2\b[^>]*>/)?.[0] ?? '';
  const type = r.match(/\btype="([^"]+)"/)?.[1];
  if (type === 'categorizedSymbol') {
    const by = {};
    for (const c of text.matchAll(/<category\b[^>]*>/g)) {
      const sym = symbols[c[0].match(/\bsymbol="([^"]*)"/)?.[1]];
      if (sym && !/render="false"/.test(c[0])) by[c[0].match(/\bvalue="([^"]*)"/)?.[1] ?? ''] = sym;
    }
    return { field: r.match(/\battr="([^"]*)"/)?.[1] ?? '', by, single: null };
  }
  const first = Object.values(symbols)[0];
  return first ? { single: first, field: '', by: {} } : null;
}

/** Every .geojson under a folder, as [relative path parts], sorted. */
function files(dir, parts = []) {
  const here = path.join(dir, ...parts);
  return readdirSync(here)
    .sort((a, b) => a.localeCompare(b))
    .flatMap((n) => {
      if (n.startsWith('.')) return [];
      if (statSync(path.join(here, n)).isDirectory()) return files(dir, [...parts, n]);
      return n.endsWith('.geojson') ? [[...parts, n]] : [];
    });
}

/** The portal's boundaries/ folder as features: each with an id (folder/file,
 Also the files read, for watching. */
export function boundaryFolders(portal = portalPath()) {
  const dir = path.join(portal, 'boundaries');
  const features = [];
  const read = [];
  const problems = [];
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return { features, read, problems };
  for (const parts of files(dir)) {
    const rel = parts.join('/');
    const file = path.join(dir, ...parts);
    const stem = parts[parts.length - 1].replace(/\.geojson$/, '');
    const folder = parts.length > 1 ? parts.slice(0, -1).map(words).join(' / ') : '';
    let fc;
    try {
      fc = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      problems.push(`boundaries/${rel} isn't JSON (${e.message})`);
      continue;
    }
    read.push(file);
    const list = fc.type === 'FeatureCollection' ? fc.features ?? [] : fc.type === 'Feature' ? [fc] : [];
    const qlr = file.replace(/\.geojson$/, '.qlr');
    let style = null;
    if (existsSync(qlr)) {
      read.push(qlr);
      style = readStyle(readFileSync(qlr, 'utf8'));
      if (!style) problems.push(`boundaries/${rel.replace(/\.geojson$/, '.qlr')} has no symbol the map can read (save it from QGIS as Single symbol or Categorized)`);
    }
    // A file is one boundary: all its polygons together, whatever it has
    // (a zone's thousands of pieces, a coastline's islands). Its name is the
    // file's `name` (beside "type"), else its file name; `label_at` likewise.
    const polys = [];
    let left = 0;
    for (const f of list) {
      const t = f.geometry?.type;
      if (t === 'Polygon') polys.push(f.geometry.coordinates);
      else if (t === 'MultiPolygon') polys.push(...f.geometry.coordinates);
      else left++;
    }
    if (left) problems.push(`boundaries/${rel}: ${left} feature${left > 1 ? 's' : ''} that aren't polygons left out`);
    if (!polys.length) {
      problems.push(`boundaries/${rel} has no polygons`);
      continue;
    }
    // Drawn as its style's one symbol, or (a Categorized style) the first category's.
    const drawnAs = style ? (style.single ?? Object.values(style.by)[0] ?? null) : null;
    const spot = fc.label_at ?? list[0]?.properties?.label_at;
    const name = typeof fc.name === 'string' && fc.name ? fc.name : words(stem);
    features.push({
      type: 'Feature',
      properties: { id: [...parts.slice(0, -1), stem].map(slug).join('/'), name, folder, ...(spot ? { label_at: spot } : {}), ...(drawnAs ? { style: drawnAs } : {}) },
      geometry: { type: 'MultiPolygon', coordinates: polys },
    });
  }
  // Those in no folder first, then each folder's (the Boundaries list's columns).
  features.sort((x, y) => (x.properties.folder ? 1 : 0) - (y.properties.folder ? 1 : 0));
  return { features, read, problems };
}

/** boundaries.geojson's text with the folders' features after its own. */
export function mergedBoundaries(rootText, portal = portalPath()) {
  const fc = JSON.parse(rootText);
  const { features, read, problems } = boundaryFolders(portal);
  fc.features = [...(fc.features ?? []), ...features];
  return { text: JSON.stringify(fc), read, problems };
}
