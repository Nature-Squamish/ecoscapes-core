// In short: What a story's map does at each step, worked out from its steps:
// each card's layers and camera, filled in from the card above where the story
// leaves them out, and each section's closer looks. What the page script
// reads (its config), the same at build time (Home) and in the browser (the
// director).
import { splitLook } from '../lib/palettes';
import outlines from '@portal/outlines.json';

/** The outlines' ids (<portal>/outlines.json): drawn, never counted. */
const OUTLINE_IDS = new Set(outlines.outlines.map((o) => o.id));
import { mapStack, OUTLINE_LOOK } from './map-stack';
import { tagKey } from './tags';
import { BOUNDARIES } from './boundaries';
import { paras, type Area, type Problem, type Step } from './parse';
import type { StoryModel } from './render';

/** A part's title: the bare land, tilted, turning slowly. */
const ACT_VIEW = { pitch: 42, bearing: -15 };
/** How far the map tilts where the story doesn't say: always some, so the
 *  ground stands up in 3D the whole way through. */
export const TILT = 45;

/** A card's chart: the layer it counts, and whether what's on screen
 *  (`view`) or the whole study area. */
export type Chart = { id: string; view: boolean };
export type Shown = Area & Pick<Step, 'kind' | 'id' | 'node' | 'at' | 'pitch' | 'bearing'> & { map: string | null; orbit: boolean; orbitDir?: -1; centre: boolean; lightbox?: boolean; chart: Chart | null; years: string | null; pano: Step['pano'] | null;
  /** Present mode: its line for the screen (present:), and its words as the presenter's notes. */
  present?: string; notes: string };
export type ShownView = { map: string | null; at?: [number, number, number]; pitch: number; bearing: number; orbit: boolean; orbitDir?: -1; centre?: boolean };
/** A closer look's pinned card: its name, words and spot, and its own map
 *  if it has one (left out: the closer look's; null: bare land). */
export type LookPin = Area & { name: string; html: string; pin?: [number, number]; map?: string | null; tuck?: true; present?: string };
export type Look = ShownView & Area & { name: string; html: string; pin?: [number, number]; story?: false; lightbox?: true; tuck?: true; pins?: LookPin[]; years?: string; present?: string; audio?: string; narration?: string; cues?: number[]; cues2?: number[]; layersAt?: Step['layersAt']; yearsAt?: { year: number; from: number; to: number }[]; legend?: { name: string; from: number; to: number }[] };


/** The page's config as written into it: each distinct outline once, in a
 *  list, with its number where it was (one area: is often many cards'). */
export function writeConfig(config: object): string {
  const seen = new Map<string, number>();
  const body = JSON.stringify(config, (k, v) => {
    if ((k !== 'area' && k !== 'also' && k !== 'rings') || !Array.isArray(v)) return v;
    const text = JSON.stringify(v);
    if (!seen.has(text)) seen.set(text, seen.size);
    return { $outline: seen.get(text) };
  });
  return `{"sharedOutlines":[${[...seen.keys()].join(',')}],"config":${body}}`;
}
/** The config read back, the outlines in their places again. One written
 *  plain (the director's preview writes its draft's) is read as it is. */
export function readConfig(text: string): any {
  const read = JSON.parse(text);
  if (!read.sharedOutlines) return read;
  const back = (at: any) => {
    for (const [k, v] of Object.entries<any>(at)) {
      if (!v || typeof v !== 'object') continue;
      if (typeof v.$outline === 'number') at[k] = read.sharedOutlines[v.$outline];
      else back(v);
    }
    return at;
  };
  return back(read.config);
}

/** A step's or pinned card's own area, label and all, if it has one: not
 *  passed down to the cards under it. */
export function areaOf(s: Area): Area {
  const b = s.boundary ? BOUNDARIES[s.boundary] : undefined;
  if (!s.area && !b) return {};
  return {
    ...(s.area ? { area: s.area, ...(s.also ? { also: s.also } : {}) } : { boundary: s.boundary, rings: b!.rings, spot: b!.spot }),
    ...(s.areaColour ? { areaColour: s.areaColour } : {}),
    ...(s.areaFill !== undefined ? { areaFill: s.areaFill } : {}),
    ...(s.label ? { label: s.label } : {}), ...(s.labelAt ? { labelAt: s.labelAt } : {}), ...(s.labelStyle ? { labelStyle: s.labelStyle } : {}),
  };
}

/** Each step's map and view, filled in from the step above it where the story
 *  leaves them out: a section keeps its chapter's map, a stop its card's (its
 *  section's or chapter's) map and place. Turning slowly once there: a part's title and a closer look
 *  unless told not to, anything else if told to (orbit:). */
export function shownOf(steps: Step[]): Shown[] {
  // Each map as it's shown, so a closer look under a section that keeps its
  // chapter's map keeps it too (not the section's own, which it hasn't).
  const maps: (string | null)[] = [];
  return steps.map((s, i) => {
    const up = s.kind === 'section' ? steps[s.chapter] : s.kind === 'stop' ? steps[s.section] : null;
    const upAt = s.kind === 'section' ? s.chapter : s.kind === 'stop' ? s.section : -1;
    const map = (maps[i] = s.kind === 'act' ? (s.map ?? null) : s.map !== undefined ? s.map : (maps[upAt] ?? null));
    const view = s.kind === 'act' ? { ...ACT_VIEW, ...s } : s.kind === 'stop' && !s.at ? { ...up, ...s, at: up?.at } : s;
    return { kind: s.kind, id: s.id, node: s.node, map, at: view.at, pitch: view.pitch ?? TILT, bearing: view.bearing ?? 0, ...areaOf(s), orbit: s.orbit ?? (s.kind === 'act' || s.kind === 'stop'), ...(s.orbitDir ? { orbitDir: s.orbitDir } : {}), centre: view.centre ?? false, ...(s.lightbox ? { lightbox: true } : {}), chart: null as Chart | null, years: s.years ?? (s.yearsAt ? 'yes' : null), pano: s.pano ?? null, ...(s.present ? { present: s.present } : {}), ...(s.coming && !map ? { coming: s.coming } : {}), notes: s.kind === 'stop' ? '' : paras(s.text) };
  }).map((x, i, all) => {
    // A closer look keeps its card's chart (one in view counts where it looks).
    const s = steps[i], c = s.kind === 'stop' ? steps[s.section].chart : s.chart;
    if (!c) return x;
    const [id, ...rest] = c.split(' ');
    // "yes": the card's own map, its top layer (not an outline, which has nothing to count).
    const own = mapStack((s.kind === 'stop' ? all[s.section] : x).map).filter((m) => !OUTLINE_IDS.has(m.id)).at(-1)?.id;
    return { ...x, chart: id === 'yes' ? (own ? { id: own, view: rest.length > 0 } : null) : { id, view: rest.length > 0 } };
  });
}

/** Where the map looks for step i when it's shown on its own (a closer look,
 *  a side path): a part's title level and facing north. */
export const viewOf = (shown: Shown[], i: number): ShownView => ({
  map: shown[i].map,
  at: shown[i].at,
  pitch: shown[i].kind === 'act' ? TILT : (shown[i].pitch ?? TILT),
  bearing: shown[i].kind === 'act' ? 0 : (shown[i].bearing ?? 0),
  orbit: shown[i].orbit,
  ...(shown[i].orbitDir ? { orbitDir: shown[i].orbitDir } : {}),
  ...(shown[i].centre ? { centre: true } : {}),
});

/** The closer looks off each section or chapter, by its node: its stops,
 *  out of the main scroll. */
export function looksOf(steps: Step[], shown: Shown[]) {
  const looks: Record<string, Look[]> = {};
  steps.forEach((s, i) => {
    if (s.kind !== 'stop') return;
    (looks[steps[s.section].node] ??= []).push({ name: s.name, html: paras(s.text), ...viewOf(shown, i), ...(s.pin ? { pin: s.pin } : {}), ...(s.story === false ? { story: false } : {}), ...(s.lightbox ? { lightbox: true as const } : {}), ...(s.tuck ? { tuck: true as const } : {}), ...areaOf(s), ...(s.years ? { years: s.years } : {}), ...(s.present ? { present: s.present } : {}),
      ...(s.audio ? { audio: s.audio } : {}), ...(s.narration ? { narration: s.narration } : {}), ...(s.cues ? { cues: s.cues } : {}), ...(s.cues2 ? { cues2: s.cues2 } : {}), ...(s.legend ? { legend: s.legend } : {}), ...(s.layersAt ? { layersAt: s.layersAt } : {}), ...(s.yearsAt ? { yearsAt: s.yearsAt } : {}),
      ...(s.pins?.length ? { pins: s.pins.map((p) => ({ name: p.name, html: paras(p.text), ...(p.pin ? { pin: p.pin } : {}), ...(p.map !== undefined ? { map: p.map } : {}), ...(p.tuck ? { tuck: true as const } : {}), ...(p.present ? { present: p.present } : {}), ...areaOf(p) })) } : {}) });
  });
  return looks;
}

/** The maps a story asks for that can't be drawn: a layer that isn't one
 *  (`layers`), or a colour scheme that isn't one (`schemes`); and charts that
 *  can't be counted: a layer without an area sample (not in `countable`), or
 *  chart: yes on a card with no map. */
export function mapProblems(steps: Step[], shown: Shown[], layers: Set<string>, schemes: string[], countable: Set<string>, yearsOf: Record<string, number[]> = {}, legends?: Record<string, string[]>, layerNames: Record<string, string> = {}): Problem[] {
  const out: Problem[] = [];
  steps.forEach((s, i) => {
    if (s.years) {
      const have = new Set(mapStack(shown[i].map).flatMap((x) => yearsOf[x.id] ?? []));
      if (!have.size) out.push({ line: s.line, message: `"${s.name}": years: plays its map through its years, and none of its layers has years` });
      else if (s.years !== 'yes') {
        const no = s.years.split(',').filter((y) => !have.has(Number(y)));
        if (no.length) out.push({ line: s.line, message: `"${s.name}": its map has no ${no.join(', ')}: it has ${[...have].sort().join(', ')}` });
      }
    }
    if (s.views && s.pano) out.push({ line: s.line, message: `"${s.name}": view-at: doesn't go on a card with a 360° photo` });
    if (s.flyover && (s.views ?? []).filter((v) => v.from !== undefined).length < 2) out.push({ line: s.line, message: `"${s.name}": flyover: flies between its timed views, and needs two or more view-at: lines with seconds` });
    if (s.yearsAt) {
      const all = mapStack(shown[i].map).flatMap((x) => yearsOf[x.id] ?? []);
      const have = new Set(s.years && s.years !== 'yes' ? s.years.split(',').map(Number) : all);
      const no = [...new Set(s.yearsAt.map((x) => x.year).filter((y) => !have.has(y)))];
      if (!all.length) out.push({ line: s.line, message: `"${s.name}": years-at: holds its map at a year, and none of its layers has years` });
      else if (no.length) out.push({ line: s.line, message: `"${s.name}": years-at: has no ${no.join(', ')} to show: it has ${[...have].sort().join(', ')}` });
    }
    if (s.layersAt) {
      const on = new Set(mapStack(shown[i].map).map((x) => x.id));
      const no = [...new Set(s.layersAt.map((x) => x.id).filter((id) => !on.has(id)))];
      if (no.length) out.push({ line: s.line, message: `"${s.name}": layers-at: times ${no.join(', ')}, which its map doesn't have` });
    }
    // <Freshwater>: a legend entry the card's map has none of (where the layers' keys are known).
    if (legends) {
      const stack = mapStack(shown[i].map);
      const keys = new Set(stack.flatMap((x) => legends[x.id] ?? []).map(tagKey));
      // <land-cover:Freshwater>: the layer (its id, or its name where known), then its entry.
      const named = (n: string) => {
        const [from, ...rest] = tagKey(n).split(':');
        const l = rest.length ? stack.find((x) => tagKey(x.id) === from.trim() || tagKey(layerNames[x.id] ?? '') === from.trim()) : undefined;
        return !!l && (legends[l.id] ?? []).map(tagKey).includes(rest.join(':').trim());
      };
      const names = [...[...s.text, s.interpret ?? ''].join('\n').matchAll(/class="lg-tag" data-tag="([^"]*)"/g)].map((m) => m[1]);
      for (const n of new Set(names))
        if (!keys.has(tagKey(n)) && !named(n)) out.push({ line: s.line, message: `"${s.name}": <${n}> isn't an entry in the legend of its map${keys.size ? '' : ' (it has no layer with a legend)'}` });
    }
    if (s.chartDesc && !s.chart) out.push({ line: s.line, message: `"${s.name}" has a chart-desc: but no chart: to go with it` });
    if (s.chart && s.kind !== 'stop') {
      const c = shown[i].chart;
      if (!c) out.push({ line: s.line, message: `"${s.name}": chart: yes charts the card's map, and it has none` });
      else if (!layers.has(c.id)) out.push({ line: s.line, message: `"${s.name}" asks for a chart of "${c.id}", which /map/ doesn't have` });
      else if (!countable.has(c.id)) out.push({ line: s.line, message: `"${s.name}": "${c.id}" can't be charted yet, as it has no area sample (shared/tools/layer.py makes one when it's built)` });
    }
    // Its map, and its pinned cards' own.
    for (const c of [{ name: s.name, line: s.line, map: shown[i].map }, ...(s.pins ?? []).filter((p) => p.map)])
      for (const { id, look } of mapStack(c.map ?? null)) {
        if (!layers.has(id)) out.push({ line: c.line, message: `"${c.name}" asks for map "${id}", which /map/ doesn't have` });
        if (look && !OUTLINE_LOOK.test(look) && !schemes.includes(splitLook(look).id)) out.push({ line: c.line, message: `"${c.name}" draws "${id}" in "${look}", which isn't a colour scheme: ${schemes.join(', ')}` });
      }
  });
  // Once each: a section's map is its chapter's too.
  return out.filter((p, k) => out.findIndex((q) => q.message === p.message) === k);
}

/** The parts of the page script's config that come from the story itself. */
export function storyConfig(m: StoryModel, file: string, text: string) {
  const shown = shownOf(m.steps);
  return {
    steps: shown,
    names: m.steps.map((s) => s.name),
    acts: m.steps.map((s) => s.act),
    chapters: m.steps.map((s) => s.chapter),
    looks: looksOf(m.steps, shown),
    places: m.steps.map((s) => m.placeOf(s)),
    story: { file, text, lines: m.steps.map((s) => s.line) },
  };
}
