// In short: Reads a portal's MAP_THEMES.md: the preset map views shown as cards on the map's search page.
/** The preset views on /map/'s search page, written in `<portal>/MAP_THEMES.md`.
 *  Each `## Title` is one card; under it, a line each:
 *
 *      ## Where the forests are
 *      about: The forests, and what is left of the old growth.
 *      map: land-cover 0.7 forrest       (a layers.json id, then if wanted an
 *      map: old-growth                    opacity, 0 to 1, and a colour scheme;
 *                                         the first line is at the bottom)
 *      only: land-cover: Forest | Wetland   (if wanted: a layer's legend entries to show
 *                                         alone, split by |; the layer is one of the map: lines)
 *      at: -123.14, 49.68, 11             (if wanted: longitude, latitude, zoom)
 *      pitch: 40                          (if wanted)
 *      bearing: -20                       (if wanted)
 *      interpret: How to read it, in a few lines. A blank line starts a new paragraph.
 *                 <Freshwater> or <land-cover:Freshwater> shows that legend entry's colour.
 *
 *  Read at build time (map/MapPage.astro), so a mistake stops the build and says
 *  where. The `map:` lines are a story's (docs/CONTENT.md), less years and
 *  outlines. */
import { PALETTES, COLOUR_SETS, splitLook } from '../../shared/lib/palettes';

export type MapThemeLayer = { id: string; opacity?: number; look?: string };
export type MapTheme = {
  id: string;
  title: string;
  about: string;
  layers: MapThemeLayer[];
  /** A layer's legend entries to show alone, by layer id. */
  only?: Record<string, string[]>;
  at?: [number, number, number];
  pitch?: number;
  bearing?: number;
  /** How to read the map, a paragraph each. */
  interpret: string[];
};

const KEYS = ['about', 'map', 'only', 'at', 'pitch', 'bearing', 'interpret'] as const;
const LOOKS = [...PALETTES.map((p) => p.id), ...COLOUR_SETS.map((s) => s.id)];

/** What a layer's name and legend labels are, for checking the tags in `interpret:`. */
export type LayerInfo = { name: string; labels: string[] };
const key = (s: string) => s.normalize('NFKD').toLowerCase().replace(/\s+/g, ' ').trim();

export function parseMapThemes(text: string, hasLayer: (id: string) => boolean, info: (id: string) => LayerInfo | undefined, file = 'MAP_THEMES.md'): MapTheme[] {
  const themes: MapTheme[] = [];
  const ids = new Set<string>();
  let cur: MapTheme | null = null;
  let multi: 'about' | 'interpret' | null = null;
  // A line's number in the message, so a mistake can be found.
  const fail = (n: number, why: string): never => {
    throw new Error(`${file}, line ${n}: ${why}`);
  };
  // The text above the first heading, and <!-- notes -->, are left out.
  const lines = text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, '')).split(/\r?\n/);
  const add = (field: 'about' | 'interpret', s: string) => {
    if (!cur) return;
    if (field === 'about') cur.about = [cur.about, s].filter(Boolean).join(' ');
    else if (s) cur.interpret.push(s);
  };
  lines.forEach((raw, i) => {
    const n = i + 1;
    const line = raw.trim();
    const h = line.match(/^##\s+(.+?)(?:\s+\{#([\w-]+)\})?$/);
    if (h) {
      const id = h[2] ?? h[1].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (!id || ids.has(id)) fail(n, `"${h[1]}" needs a name of its own (two themes would be "${id}")`);
      ids.add(id);
      cur = { id, title: h[1], about: '', layers: [], interpret: [] };
      themes.push(cur);
      multi = null;
      return;
    }
    if (!cur) return;
    if (line.startsWith('#')) fail(n, 'only "## Title" headings are used here, one for each theme');
    const k = line.match(/^([a-z]+):\s*(.*)$/);
    if (k && (KEYS as readonly string[]).includes(k[1])) {
      const [key, v] = [k[1] as (typeof KEYS)[number], k[2].trim()];
      multi = null;
      if (key === 'about' || key === 'interpret') {
        multi = key;
        add(key, v);
      } else if (key === 'map') {
        const [id, ...rest] = v.split(/\s+/);
        if (!hasLayer(id)) fail(n, `no layer "${id}" on the map (its id is in layers.json)`);
        if (cur.layers.some((l) => l.id === id)) fail(n, `"${id}" is in "${cur.title}" twice`);
        const layer: MapThemeLayer = { id };
        for (const w of rest) {
          if (/^\d{4}$/.test(w)) fail(n, `"map:" takes no year here: a layer shows its newest`);
          else if (/^[\d.]+$/.test(w)) {
            if (layer.opacity !== undefined || !(Number(w) >= 0 && Number(w) <= 1)) fail(n, `"map:" wants one opacity, from 0 to 1`);
            layer.opacity = Number(w);
          } else if (LOOKS.includes(splitLook(w.toLowerCase()).id)) {
            if (layer.look) fail(n, `"map:" wants one colour scheme`);
            layer.look = w.toLowerCase();
          } else fail(n, `"${w}" is not an opacity or a colour scheme (${LOOKS.join(', ')}; add -inverted to run one the other way)`);
        }
        cur.layers.push(layer);
      } else if (key === 'only') {
        const [id, ...rest] = v.split(':');
        const want = rest.join(':').split('|').map((x) => x.trim()).filter(Boolean);
        if (!cur.layers.some((l) => l.id === id.trim())) fail(n, `"only:" names "${id.trim()}", which has no "map:" line above it in "${cur.title}"`);
        if (!want.length) fail(n, '"only:" wants a layer id, a colon, then legend entries split by |');
        const labels = info(id.trim())?.labels ?? [];
        for (const w of want) if (!labels.some((x) => x === w)) fail(n, `"${w}" isn't an entry in the legend of "${id.trim()}"`);
        (cur.only ??= {})[id.trim()] = want;
      } else if (key === 'at') {
        const p = v.split(',').map(Number);
        if (p.length !== 3 || p.some((x) => !Number.isFinite(x))) fail(n, '"at:" wants longitude, latitude, zoom');
        cur.at = p as [number, number, number];
      } else {
        const x = Number(v);
        if (!v || !Number.isFinite(x)) fail(n, `"${key}:" wants a number`);
        cur[key as 'pitch' | 'bearing'] = x;
      }
      return;
    }
    // A line that goes on from about: or interpret:.
    if (multi && line) add(multi, line);
    else if (multi === 'interpret') cur.interpret.push('');
    else if (line) fail(n, `"${line.slice(0, 40)}" is not a line a theme has (${KEYS.join(':, ')}:)`);
  });
  // Paragraphs: a blank line splits, so the empty strings pushed above join the ones around.
  for (const t of themes) {
    const paras: string[] = [];
    let open = false;
    for (const s of t.interpret) {
      if (!s) open = false;
      else if (open) paras[paras.length - 1] += ` ${s}`;
      else (paras.push(s), (open = true));
    }
    t.interpret = paras;
    if (!t.layers.length) throw new Error(`${file}: "${t.title}" has no "map:" line`);
    // A tag, <Freshwater> or <land-cover:Freshwater>, names an entry of one of its layers' legends.
    const mine = t.layers.map((l) => ({ id: l.id, ...info(l.id)! }));
    for (const name of t.interpret.join('\n').matchAll(/<([A-Za-z](?:[^\n<>]{0,58}[^\s<>])?)>/g).map((m) => m[1])) {
      const want = key(name);
      const plain = mine.some((l) => l.labels.some((x) => key(x) === want));
      const [from, ...rest] = want.split(':');
      const l = rest.length ? mine.find((x) => key(x.id) === from.trim() || key(x.name) === from.trim()) : undefined;
      const qualified = !!l && l.labels.some((x) => key(x) === rest.join(':').trim());
      if (!plain && !qualified)
        throw new Error(`${file}: <${name}> in "${t.title}" isn't an entry in the legend of its layers (${mine.map((x) => x.id).join(', ')}); to name the layer, write <layer-id:entry>`);
    }
  }
  return themes;
}
