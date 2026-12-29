// In short: The Map page's settings as the build wrote them, and the small things every part of the page uses.
/** The Map's page, part 1 of 19: what the page is given, and the things every part reads.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
import type { BoundaryStats } from '../lib/area-stats';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { pmtilesAction, pmtilesProtocol } from '../../shared/lib/pmtiles';
import type { WebNet } from '../lib/web';
import type { Shape, Grid } from '../../shared/lib/area-count';
import { type Series } from './time';
import type { StreamInfo } from '../../shared/lib/streams';
import type { MapTheme } from '../lib/map-themes';

/** Framed in another site's page (/map/?embed): just the map, its legend,
 *  zoom and credits, and a link to the full one (MapPage.astro). */
export const embed = new URLSearchParams(location.search).has('embed');

export type Layer = {
  id: string;
  name: string;
  src: string;
  source?: string;
  /** A line of plain description; the layer search reads it. */
  about?: string;
  opacity: number;
  on: boolean;
  resampling: 'nearest' | 'linear';
  /** How the legend reads: classes and a continuous surface both draw as a
   *  ramp, weakest to strongest, lowest class first; categories have no
   *  order between them, so a swatch list instead. */
  kind: 'classes' | 'categories' | 'continuous' | 'imagery';
  legend: { colour: string; label: string }[];
  theme: string;
  subtheme: string;
  here?: { label: string; what: string; body: string; look?: string[] };
  /** How its file's bytes read, and its makers' colours (How each layer is
   *  coloured, below). */
  enc: { lo: number; hi: number; index?: boolean };
  colours?: [number, string][];
  /** The codes its values stand for, where they are codes. */
  labels?: { value: number; label: string }[];
  /** A streamed layer: its shapes from `src` (shared/lib/streams.ts), no values. */
  stream?: StreamInfo;
};
type Subtheme = { id: string; name: string };
type Theme = { id: string; name: string; subthemes: Subtheme[] };
/** A pin that opens something: a field post, or a story that asks for one. */
export type Spot = { kind: 'post' | 'story'; href: string; title: string; text: string; lat: number; lng: number; image?: string };
export type LngLat = [number, number];
type Config = {
  /** When the portal takes comments (portal.md's comments:): where their addresses start, and the address "get in touch" writes to. */
  comments?: { url: string; contact?: string };
  /** The layers the documentation has words for (the legend's (i)), and the file they're read from. */
  docs: { url: string; published?: Record<string, string>; ids: string[] };
  bounds: [LngLat, LngLat];
  limit: [LngLat, LngLat];
  declination: number;
  basemap: string;
  terrain: string;
  logo: string;
  /** The help tour's demo address (portal.md's tour: map:), if it has one. */
  tourAt?: string;
  glyphs: string;
  layers: Layer[];
  themes: Theme[];
  /** The preset views on the search page (MAP_THEMES.md). */
  mapThemes: MapTheme[];
  /** A picture for each preset view's card, by its id, where it has one. */
  themePreviews: Record<string, string>;
  lensGroups: { id: string; name: string; layers: string[] }[];
  network: WebNet;
  searchWords: Record<string, string[]>;
  series: Series[];
  fewerColours: Record<string, { label: string; colour: string; of: string[] }[]>;
  spots: Spot[];
  bear: { title: string; body: string; image?: string };
  study: Shape;
  grid: Grid | null;
  report: string;
  boundaries: { id: string; name: string; folder?: string; style?: { color: string | null; width: number | null; fill: string | null; fillOpacity: number }; /** Where its outline is; and the outline, once fetched (lib/outlines.ts). */ url: string; shape?: Shape; stats: BoundaryStats }[];
};

export const el = document.getElementById('map')!;
export const config: Config = JSON.parse(el.dataset.config!);

maplibregl.setWorkerUrl(workerUrl);

export const protocol = pmtilesProtocol();
maplibregl.addProtocol('pmtiles', pmtilesAction(protocol));
