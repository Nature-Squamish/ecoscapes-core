// In short: The names on the map's ground (peaks and their heights, valleys,
// rivers, lakes, glaciers, villages), each kind switched on or off in the Map view.
import type { Map as MlMap, LayerSpecification, FilterSpecification } from 'maplibre-gl';

/** The kinds of name the Map view offers. `file` ones are read from the
 *  portal's map-names.json (shared/tools/extract-names.py); the rest are in the
 *  basemap already. 'towns' is the basemap style's own layer and the smaller
 *  places added to it here. */
export const NAME_KINDS = [
  { id: 'towns', label: 'Towns and villages', on: true, file: false },
  { id: 'peaks', label: 'Peaks and heights', on: false, file: true },
  { id: 'valleys', label: 'Valleys and passes', on: false, file: true },
  { id: 'rivers', label: 'Rivers and creeks', on: false, file: false },
  { id: 'lakes', label: 'Lakes and inlets', on: false, file: false },
  { id: 'glaciers', label: 'Glaciers', on: false, file: true },
  { id: 'spots', label: 'Meadows, falls and huts', on: false, file: true },
] as const;
export type NameKind = (typeof NAME_KINDS)[number]['id'];
export type NamesOn = Record<NameKind, boolean>;

const KEPT = 'ecoscapes-map-names';

/** What this browser last had on, else the defaults. */
export function keptNames(): NamesOn {
  const on = Object.fromEntries(NAME_KINDS.map((k) => [k.id, k.on])) as NamesOn;
  try {
    const was = JSON.parse(localStorage.getItem(KEPT) ?? '{}');
    for (const k of NAME_KINDS) if (typeof was[k.id] === 'boolean') on[k.id] = was[k.id];
  } catch {}
  return on;
}
export function keepNames(on: NamesOn) {
  try {
    localStorage.setItem(KEPT, JSON.stringify(on));
  } catch {}
}

/** A row of map-names.json: name, kind, longitude, latitude, height (m). */
type Row = [string, 'peak' | 'valley' | 'pass' | 'glacier' | 'lake' | 'spot', number, number, number | null];
let rows: Promise<Row[]> | null = null;
const readRows = () =>
  (rows ??= import('@portal/map-names.json').then((m) => m.default.names as Row[]).catch((e) => {
    rows = null; // offline: asked again next time
    throw e;
  }));

const FONT = ['Noto Sans Medium'];
const NAME = ['coalesce', ['get', 'name:en'], ['get', 'name']] as unknown as string;
const kindIs = (...kinds: string[]) => ['in', ['get', 'kind'], ['literal', kinds]] as unknown as FilterSpecification;

/** Every layer of names, lowest first: MapLibre places the upper ones first,
 *  so where two would overlap the later in this list wins (and the towns,
 *  above them all, over any). */
function layersFor(light: boolean): { kind: NameKind; layer: LayerSpecification }[] {
  const halo = light ? 'rgba(244, 247, 243, 0.92)' : 'rgba(11, 16, 14, 0.92)';
  const paint = (dark: string, day: string) => ({ 'text-color': light ? day : dark, 'text-halo-color': halo, 'text-halo-width': 1.4, 'text-halo-blur': 0.4 });
  const water = paint('#8fc4e0', '#1f5673');
  return [
    {
      kind: 'rivers',
      layer: {
        id: 'name-rivers', type: 'symbol', source: 'protomaps', 'source-layer': 'water', minzoom: 9,
        filter: ['all', kindIs('river', 'stream'), ['step', ['zoom'], ['==', ['get', 'kind'], 'river'], 12, true]] as unknown as FilterSpecification,
        layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 14, 12.5], 'text-letter-spacing': 0.04, 'symbol-spacing': 220, // Rivers here meander: allowed to bend with them, or none is named.
          'text-max-angle': 70 },
        paint: water,
      },
    },
    {
      kind: 'lakes',
      layer: {
        id: 'name-lakes', type: 'symbol', source: 'protomaps', 'source-layer': 'water', minzoom: 8,
        filter: ['all', ['==', ['geometry-type'], 'Point'], kindIs('lake', 'water', 'bay', 'strait', 'fjord', 'sea', 'ocean')] as unknown as FilterSpecification,
        layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 10.5, 14, 13], 'text-letter-spacing': 0.06, 'text-max-width': 7 },
        paint: water,
      },
    },
    {
      // The small ones the basemap doesn't name.
      kind: 'lakes',
      layer: {
        id: 'name-small-lakes', type: 'symbol', source: 'map-names', minzoom: 11, filter: kindIs('lake'),
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11, 'text-max-width': 7 },
        paint: water,
      },
    },
    {
      kind: 'spots',
      layer: {
        id: 'name-spots', type: 'symbol', source: 'map-names', minzoom: 11, filter: kindIs('spot'),
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11, 'text-max-width': 7 },
        paint: paint('#c4d6b4', '#455c33'),
      },
    },
    {
      kind: 'glaciers',
      layer: {
        id: 'name-glaciers', type: 'symbol', source: 'map-names', minzoom: 9.5, filter: kindIs('glacier'),
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11, 'text-letter-spacing': 0.04, 'text-max-width': 7 },
        paint: paint('#cfe8ee', '#41707c'),
      },
    },
    {
      kind: 'valleys',
      layer: {
        id: 'name-passes', type: 'symbol', source: 'map-names', minzoom: 10.5, filter: kindIs('pass'),
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11, 'text-max-width': 7 },
        paint: paint('#c9c2a8', '#6a5f3c'),
      },
    },
    {
      kind: 'valleys',
      layer: {
        id: 'name-valleys', type: 'symbol', source: 'map-names', minzoom: 8.5, filter: kindIs('valley'),
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 11, 13, 14], 'text-transform': 'uppercase', 'text-letter-spacing': 0.18, 'text-max-width': 9 },
        paint: paint('#d5ceb4', '#5e5435'),
      },
    },
    {
      kind: 'towns',
      layer: {
        id: 'name-places', type: 'symbol', source: 'protomaps', 'source-layer': 'places', minzoom: 10,
        filter: [
          'any',
          ['all', ['==', ['get', 'kind'], 'locality'], ['in', ['get', 'kind_detail'], ['literal', ['hamlet', 'locality', 'isolated_dwelling']]], ['step', ['zoom'], false, 11, true]],
          ['all', kindIs('neighbourhood', 'macrohood'), ['step', ['zoom'], false, 11.5, true]],
        ] as unknown as FilterSpecification,
        layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': 11.5, 'text-max-width': 8 },
        paint: paint('#b9c3be', '#4a5650'),
      },
    },
    {
      kind: 'peaks',
      layer: {
        id: 'name-peaks', type: 'symbol', source: 'map-names', minzoom: 8,
        // The highest from far out, the rest as there is room for them.
        filter: ['all', kindIs('peak'), ['>=', ['get', 'height'], ['step', ['zoom'], 2500, 9.5, 2100, 11, 1500, 12, 0]]] as unknown as FilterSpecification,
        layout: {
          'icon-image': 'name-peak',
          'text-field': ['case', ['>', ['get', 'height'], 0],
            ['format', ['get', 'name'], {}, '\n', {}, ['concat', ['to-string', ['get', 'height']], ' m'], { 'font-scale': 0.86 }],
            ['format', ['get', 'name'], {}]],
          'text-font': FONT,
          'text-size': 11.5,
          'text-anchor': 'top',
          'text-offset': [0, 0.5],
          'text-max-width': 8,
          'symbol-sort-key': ['-', 0, ['get', 'height']],
        },
        paint: paint('#e9e4d6', '#33302a'),
      },
    },
  ];
}

/** The peaks' mark: a small triangle. */
function peakMark(light: boolean) {
  const size = 18;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.moveTo(size / 2, 3);
  g.lineTo(size - 2, size - 4);
  g.lineTo(2, size - 4);
  g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = 3;
  g.strokeStyle = light ? '#f4f7f3' : '#0b100e';
  g.stroke();
  g.fillStyle = light ? '#33302a' : '#e9e4d6';
  g.fill();
  return g.getImageData(0, 0, size, size);
}

/** Put the map's names as they should be: the kinds `on`, in the dark ground's
 *  colours or the light's. Safe to call again after anything changes, the
 *  ground's look included. */
export function showNames(map: MlMap, on: NamesOn, light: boolean) {
  if (!map.getLayer('towns')) return;
  map.setLayoutProperty('towns', 'visibility', on.towns ? 'visible' : 'none');
  // Lakes too: the basemap has the big ones, the file the small.
  const fromFile = NAME_KINDS.some((k) => (k.file || k.id === 'lakes') && on[k.id]);
  if (fromFile && !map.getSource('map-names')) {
    map.addSource('map-names', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      attribution: 'Names © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://open.canada.ca/en/open-government-licence-canada">Canadian Geographical Names</a>',
    });
    readRows().then((all) => {
      (map.getSource('map-names') as { setData?: (d: unknown) => void } | undefined)?.setData?.({
        type: 'FeatureCollection',
        features: all.map(([name, kind, lon, lat, height]) => ({ type: 'Feature', properties: { name, kind, height: height ?? 0 }, geometry: { type: 'Point', coordinates: [lon, lat] } })),
      });
    }, () => {});
  }
  if (map.hasImage('name-peak')) map.removeImage('name-peak');
  map.addImage('name-peak', peakMark(light), { pixelRatio: 2 });
  for (const { kind, layer } of layersFor(light)) {
    const there = map.getLayer(layer.id);
    if (!on[kind]) {
      if (there) map.removeLayer(layer.id);
      continue;
    }
    if (!there) {
      // Under whichever of the later names is already on, else under the towns.
      const order = layersFor(light).map((l) => l.layer.id);
      const before = order.slice(order.indexOf(layer.id) + 1).find((id) => map.getLayer(id)) ?? 'towns';
      map.addLayer(layer, before);
    } else {
      for (const [key, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, key as 'text-color', value as string);
    }
  }
}
