// In short: Reads the layer list (layers.index.json) and gives each page the layers it
// needs.
/** Every data layer, as <portal>/layers.index.json has it: one entry a layer,
 *  everything a page needs to show it -- what its values mean, how its makers
 *  coloured it, where it sits on the map and in the Data Sandbox, its years --
 *  and what its file holds.
 *
 *  A layer's file is values, one byte a pixel (0 no data), not colours:
 *  /tiles/values/<id>.pmtiles, and /tiles/values/<id>/<year>.pmtiles for its
 *  years. Each page colours them its own way. A satellite picture (kind
 *  "imagery") is values too: each pixel its place in the layer's palette. */
// Read off disk with layers.json's changes (shared/layers-file.mjs); in dev,
// saving either file redraws the page (shared/tools/story-reload.mjs).
import { readCountGrid, readLayers } from '../layers-file.mjs';
import type { CountGrid } from './area-count';
import outlinesRaw from '@portal/outlines.json';
import { sampleCheck } from './grey';
import type { StreamFormat, StreamInfo, StreamPart } from './streams';
import type { Built } from './whatif';
import { throughSite, tileAddress } from '../tools/streams-handler.mjs';
import { asset } from './paths';

type Key = { colour: string; label: string }[];

export type LayerEntry = {
  id: string;
  name: string;
  /** Classes and continuous values have an order, low to high; categories do
   *  not. Imagery is a satellite picture: its values are places in its
   *  palette (its `colours`, 255 of them), with no key, themes or chart. */
  kind: 'classes' | 'categories' | 'continuous' | 'imagery';
  /** Who made it, as the map credits it. */
  credit?: string;
  /** The ontology concept it shows (<portal>/ontology/ontology.json: 3.3.1.1 is
   *  Grizzly Bear). From its style's keyword or its folder (layer sync); its role on the map
   *  and its words in the documentation come from it. */
  concept?: string;
  /** Its role on the web, where it isn't its concept's (shared/layer-roles.mjs). */
  role?: 'life' | 'pressures' | 'protection';
  /** Where its values come from, for the layer build: its GeoTIFF, a path in
   *  the data folder, and how to read it (shared/tools/layer.py). */
  build?: { source: string; lo?: number; hi?: number; mode?: boolean; scale?: number };
  /** A vector layer's (docs/LAYER-SPEC.md, "A vector layer"): vector tiles of
   *  our own, built by sync from its GeoPackage. Its parts are its kinds;
   *  `outline`: polygons drawn as their edges alone. */
  vector?: { geometry: 'polygon' | 'line' | 'point'; parts: StreamPart[]; outline?: boolean };
  /** A streamed layer's: drawn from its makers' service each time
   *  (docs/LAYER-SPEC.md, "A streamed layer"), never built or stored. Its
   *  format, the service's address ({key} where its key goes: only the
   *  site's worker fills it in, shared/tools/streams-handler.mjs), and its
   *  parts, its kinds, bottom first. */
  stream?: {
    format?: StreamFormat;
    url: string;
    key?: string;
    field?: string;
    name?: string;
    layer?: string;
    geometry?: 'polygon' | 'line' | 'point';
    style?: string;
    sld?: string;
    filter?: string;
    zoom?: [number, number];
    tileSize?: number;
    cache?: number;
    proxy?: boolean;
    /** Its parts always show together: none picked out alone (the Map's legend, a story's legend tag). */
    together?: boolean;
    parts: StreamPart[];
    link?: string;
    note?: string;
  };
  /** What its values mean, where they are codes. */
  labels?: { value: number; label: string }[];
  /** How its legend reads, from layers.json: its own words, or its numbers
   *  with a unit (shared/layers-file.mjs, plainLegend). */
  scale?: string[] | { unit: string };
  /** Its makers' colours: [value, colour] stops, drawn in a straight line
   *  between them (two stops at one colour make a flat band). */
  colours?: [number, string][];
  /** The map's key, lowest class first. */
  legend?: Key;
  /** Its fewer colours: classes gathered into groups. */
  groups?: { label: string; colour: string; of: string[] }[];
  /** Other words the map's search finds it by. */
  words?: string[];
  /** On the map: where it is listed, a line about it, how strongly it shows. */
  map?: { theme: string; subtheme: string; indicators?: string[]; about: string; opacity: number };
  /** In the Data Sandbox: its name there if not the map's, its group, which
   *  way is usually good, a line about it. */
  sandbox?: {
    name?: string;
    group: string;
    higher: 'better' | 'worse';
    about: string;
    unit?: string;
    categorical?: boolean;
    /** Where no data means none (no protected area, no record): the value it
     *  stands for, and its name. A place with no data then counts as that,
     *  unless the person chooses otherwise; without it, a place with no data
     *  on this layer is ruled out (it is unknown there). */
    absent?: { value: number; label: string };
    /** A categorical layer's starting score for each kind (class value ->
     *  0, 0.5 or 1), where every kind at 0.5 would be no start at all. */
    scores?: Record<string, number>;
    /** How it takes something being built (a sketched site or road): lost
     *  under it, fading back over the reach, or raised (resistance). Left
     *  out, building doesn't change it. A portal's judgement, not a measure. */
    built?: Built;
    /** A route wildlife uses, which the Sandbox says a sketched road or site
     *  crosses. */
    corridor?: true;
  };
  /** Its years: each its own file, its values places in the legend (its own,
   *  or the layer's). */
  series?: {
    name: string;
    about: string;
    years: [number, number];
    step?: number;
    /** The years it was made in, where not every `step` from first to last. */
    at?: number[];
    legend?: Key;
    /** Its files, `{year}` for the year: a path in the data folder. */
    build?: { source: string };
    built?: number[];
  };
  /** What its file holds: values from `lo` to `hi` (byte 1 to 255) -- or, for
   *  `index`, places in its legend -- their histogram, and the grid of the
   *  area sample the Sandbox counts from. */
  built?: {
    lo: number;
    hi: number;
    hist: number[];
    /** The area sample's count for each byte 1..255: the exact steps its
     *  values are held in, which the thresholds start from. */
    bytes?: number[];
    sample: { x0: number; y0: number; w: number; h: number; step: number; z: number };
    index?: boolean;
    /** For a layer of a few set values: the exact value each byte stands for. */
    values?: Record<string, number>;
    /** Each of its files as built, by its path under public/tiles: a hash of
     *  its bytes, which the tile host's must match (check-data.mjs). */
    files?: Record<string, string>;
    /** Its counting copy (countFile), which the reports count from: its
     *  pieces' zoom in the file, and whether its GeoTIFF had to be fitted
     *  onto the counting grid (not the grid's own pixels). */
    count?: { z: number; fitted?: boolean };
  };
};

export const LAYERS = readLayers() as unknown as LayerEntry[];

export const valuesFile = (id: string) => `/tiles/values/${id}.pmtiles`;
export const sampleFile = (id: string) => `/tiles/values/${id}.sample.webp`;
export const countFile = (id: string) => `/tiles/values/${id}.count.pmtiles`;
/** The portal's counting grid (layers.index.json `count`), or null before
 *  any layer has a counting copy. */
export const COUNT_GRID = readCountGrid() as CountGrid | null;
export const vectorFile = (id: string) => `/tiles/values/${id}.vector.pmtiles`;
export const yearsFile = (id: string) => `/tiles/values/${id}/{year}.pmtiles`;
/** A streamed layer's shapes, or its tiles, from the site itself (shared/streams.mjs). */
export const streamFile = (id: string) => asset(`/streams/${id}`);
/** How a page draws a streamed layer: a tiled one from its service, or
 *  through the site where it needs the key (or `proxy`). */
const streamInfo = (e: LayerEntry): StreamInfo => {
  const s = e.stream!, format = s.format ?? 'geojson';
  return {
    format,
    ...(format !== 'geojson' ? { tiles: throughSite({ ...s, format }) ? `${streamFile(e.id)}/{z}/{x}/{y}` : tileAddress({ ...s, format }) } : {}),
    ...(s.layer && format === 'mvt' ? { layer: s.layer } : {}),
    ...(s.field ? { field: s.field } : {}),
    ...(s.geometry ? { geometry: s.geometry } : {}),
    ...(s.zoom ? { zoom: s.zoom } : {}),
    ...(s.tileSize ? { tileSize: s.tileSize } : {}),
    ...(s.together ? { together: true } : {}),
    parts: s.parts,
    ...(s.link ? { link: s.link } : {}),
    ...(s.note ? { note: s.note } : {}),
  };
};

/** A vector layer is drawn the way a streamed one is, from our own tiles. */
const vectorInfo = (e: LayerEntry): StreamInfo => ({
  format: 'pmtiles',
  layer: e.id,
  field: 'part',
  geometry: e.vector!.geometry,
  ...(e.vector!.outline ? { outline: true } : {}),
  parts: e.vector!.parts,
});

/** A layer's entry, which must have been built. */
export function built(e: LayerEntry) {
  if (!e.built) throw new Error(`${__PORTAL_DIR__}/layers.json: ${e.id} is not built yet`);
  return e.built;
}

/** How much of the study area a layer has data for, 0..1: its pixels
 *  against the most any Sandbox layer has (the study area's own outline,
 *  burned in full by the habitat cores). Some map-only layers reach well
 *  beyond it, so they are not the measure. */
const coverage = (() => {
  const n = (e: LayerEntry) => (e.built ? e.built.hist.reduce((a, c) => a + c, 0) : 0);
  const most = Math.max(...LAYERS.filter((e) => e.sandbox).map(n));
  return (e: LayerEntry) => Math.min(1, n(e) / most);
})();

/** The Data Sandbox's layers, as it reads them. */
export const sandboxLayers = () =>
  LAYERS.filter((e) => e.sandbox).map((e) => {
    const b = built(e);
    const s = e.sandbox!;
    // A categorical layer's "none" is one more kind to score.
    const classes = e.labels && s.absent && s.categorical ? [{ value: s.absent.value, label: s.absent.label }, ...e.labels] : e.labels;
    return {
      id: e.id,
      // Its own name in the Sandbox, where it has one ("Grizzly bear").
      name: s.name ?? e.name,
      group: s.group,
      src: valuesFile(e.id),
      lo: b.lo,
      hi: b.hi,
      unit: s.unit ?? '',
      higher: s.higher,
      about: s.about,
      hist: b.hist,
      ...(b.bytes ? { bytes: b.bytes } : {}),
      ...(b.values ? { values: b.values as Record<number, number> } : {}),
      coverage: coverage(e),
      ...(s.absent ? { absent: s.absent.value, absentLabel: s.absent.label } : {}),
      sampleSrc: sampleFile(e.id),
      sample: b.sample,
      ...(b.bytes ? { sampleCheck: sampleCheck(b.bytes) } : {}),
      ...(classes ? { classes } : {}),
      ...(s.categorical ? { categorical: true } : {}),
      ...(s.built ? { built: s.built } : {}),
      ...(s.corridor ? { corridor: true } : {}),
      ...(s.scores ? { startScores: Object.fromEntries(Object.entries(s.scores).map(([k, v]) => [Number(k), v])) } : {}),
    };
  });

/** The map's layers, as it reads them: the last drawn on top. A streamed
 *  layer has `stream` and no file of values (no years, sample or counting
 *  copy): each page draws it as its shapes (shared/lib/streams.ts). */
export const mapLayers = () =>
  LAYERS.filter((e) => e.map).map((e) => {
    const b = e.stream || e.vector ? { lo: 0, hi: 1 } as NonNullable<LayerEntry['built']> : built(e);
    const stream: StreamInfo | undefined = e.stream ? streamInfo(e) : e.vector ? vectorInfo(e) : undefined;
    return {
      id: e.id,
      name: e.name,
      src: e.vector ? vectorFile(e.id) : stream ? streamFile(e.id) : valuesFile(e.id),
      source: e.credit ?? '',
      opacity: e.map!.opacity,
      resampling: 'nearest' as const,
      kind: e.kind,
      /** A satellite picture: coloured by its palette, with no key. */
      imagery: e.kind === 'imagery',
      /** Its years, each a file of its own (yearsFile). */
      years: e.series?.built ?? [],
      yearsSrc: yearsFile(e.id),
      legend: e.legend ?? [],
      indicators: e.map!.indicators ?? [],
      theme: e.map!.theme,
      subtheme: e.map!.subtheme,
      about: e.map!.about,
      enc: { lo: b.lo ?? 0, hi: b.hi ?? 1, ...(b.index ? { index: true } : {}) },
      ...(e.colours ? { colours: e.colours } : {}),
      ...(e.labels ? { labels: e.labels } : {}),
      // A measurement's unit (layers.json scale), said with its value.
      ...(e.scale && !Array.isArray(e.scale) ? { unit: e.scale.unit } : {}),
      ...(b.values ? { values: b.values as Record<number, number> } : {}),
      // Its area sample, which the story's charts count from.
      ...(b.sample ? { sample: { src: sampleFile(e.id), ...b.sample, ...(b.bytes ? { check: sampleCheck(b.bytes) } : {}) } } : {}),
      // Its counting copy, which the reports count from.
      ...(b.count ? { count: { src: countFile(e.id), ...b.count } } : {}),
      ...(stream ? { stream } : {}),
    };
  });

// ---- Outlines --------------------------------------------------------------------
/** Areas drawn as their edges, not coloured in (<portal>/outlines.json):
 *  each a layer of a vector file, /tiles/outlines/<file>.pmtiles, built by
 *  shared/tools/build-outlines.py. A story's map: line lays one over any
 *  layer as it would a layer ("map: protected-areas-outline"); its opacity
 *  is the line's, and it has no colour schemes, years, key entries or chart. */
export type OutlineEntry = {
  id: string;
  name: string;
  credit?: string;
  about: string;
  /** Its file (outlines.json's "files"), and its layer in it. */
  file: string;
  layer: string;
  build: { layer: string; geometry?: string; where?: string };
  /** What a click on one shows: each field as its label. */
  fields: { field: string; label: string }[];
  colour: string;
  width: number;
  opacity: number;
  theme: string;
  subtheme: string;
  words?: string[];
};

export const OUTLINES = (outlinesRaw as unknown as { outlines: OutlineEntry[] }).outlines;
export const outlineFile = (file: string) => `/tiles/outlines/${file}.pmtiles`;

/** The outlines as the story page reads them: shaped as its layers are (no
 *  years, no key entries), with `outline` saying how to draw the line. */
export const outlineLayers = () =>
  OUTLINES.map((o) => ({
    id: o.id,
    name: o.name,
    src: outlineFile(o.file),
    source: o.credit ?? '',
    opacity: o.opacity,
    resampling: 'nearest' as const,
    kind: 'outline' as const,
    imagery: false,
    years: [] as number[],
    yearsSrc: outlineFile(o.file),
    legend: [] as Key,
    indicators: [] as string[],
    theme: o.theme,
    subtheme: o.subtheme,
    about: o.about,
    enc: { lo: 0, hi: 1 },
    outline: { layer: o.layer, colour: o.colour, width: o.width, fields: o.fields },
  }));
