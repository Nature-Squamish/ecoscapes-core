// In short: The dark, green-tinged look of the basemap, used by the map and the
// Sandbox; a light one beside it, the same map by day; and Protomaps' own
// looks, to choose between.
import type { Map as MlMap, StyleSpecification } from 'maplibre-gl';
import { layers as basemapLayers, namedFlavor } from '@protomaps/basemaps';
import { reliefColours } from './terrain';

type LngLat = [number, number];

/** The grounds to choose from, each dark or light: ours, and Protomaps' own. */
export const BASEMAPS = [
  { id: 'ecoscapes-dark', name: 'EcoScapes Dark', light: false },
  { id: 'protomaps-dark', name: 'Protomaps Dark', light: false },
  { id: 'protomaps-black', name: 'Protomaps Black', light: false },
  { id: 'ecoscapes-light', name: 'EcoScapes Light', light: true },
  { id: 'protomaps-light', name: 'Protomaps Light', light: true },
  { id: 'protomaps-white', name: 'Protomaps White', light: true },
  { id: 'protomaps-grayscale', name: 'Protomaps Grayscale', light: true },
] as const;
export type Basemap = (typeof BASEMAPS)[number]['id'];

/** The study-area map's ground: the Protomaps dark style taken toward the
 *  site's greens, the towns and nothing else written on it, and the area's
 *  edge drawn with the world beyond it darkened. Shared by /map/ and
 *  /data-sandbox/. */
export function studyStyle(opts: { basemap: string; glyphs: string; limit: [LngLat, LngLat]; base?: Basemap }): StyleSpecification {
  const base = opts.base ?? 'ecoscapes-dark';
  const light = BASEMAPS.find((b) => b.id === base)!.light;
  // Protomaps' own, as they come; else ours. By day: the Protomaps light
  // style taken toward the same greens, soft enough that the data layers
  // drawn over it still read.
  const flavor = base.startsWith('protomaps-') ? namedFlavor(base.slice('protomaps-'.length)) : light ? {
    ...namedFlavor('light'),
    background: '#e4e9e2',
    earth: '#edf0ea',
    park_a: '#dfe8d8',
    park_b: '#dfe8d8',
    wood_a: '#d4e2cb',
    wood_b: '#d4e2cb',
    scrub_a: '#e1e8d9',
    scrub_b: '#e1e8d9',
    glacier: '#fbfcfc',
    water: '#a8c6d4',
    buildings: '#cfd4cd',
    other: '#c4cbc5',
    minor_a: '#ffffff',
    minor_b: '#ffffff',
    major: '#ffffff',
    highway: '#f4e8c8',
  } : {
    ...namedFlavor('dark'),
    background: '#0b100e',
    earth: '#141b17',
    park_a: '#16201a',
    park_b: '#16201a',
    wood_a: '#1b2c20',
    wood_b: '#1b2c20',
    scrub_a: '#18221b',
    scrub_b: '#18221b',
    glacier: '#9aa8a4',
    water: '#0f344a',
    buildings: '#2e3833',
    other: '#48524d',
    minor_a: '#5a6560',
    minor_b: '#5a6560',
    major: '#838d88',
    highway: '#b0b8b3',
  };
  const [[w, s], [e, n]] = opts.limit;
  const ring: LngLat[] = [[w, s], [e, s], [e, n], [w, n], [w, s]];
  // Beyond the edge: the world darkened, then faded out to the ground's own
  // dark over the margin the map files carry round the area (BUFFER, the
  // extract scripts' BBOX), evenly on every side. Stacked rings, each a
  // little further out and darker, the last opaque before the files end.
  const BUFFER = [0.3, 0.2];
  const SEE = 0.07; // how much of the world shows just past the edge
  const RINGS = 6;
  const beyond = Array.from({ length: RINGS + 1 }, (_, k) => {
    const f = (k / RINGS) * 0.85;
    const [dx, dy] = [BUFFER[0] * f, BUFFER[1] * f];
    const hole: LngLat[] = [[w - dx, s - dy], [w - dx, n + dy], [e + dx, n + dy], [e + dx, s - dy], [w - dx, s - dy]];
    // Through ring k the world shows SEE * (1 - k / RINGS).
    const before = k ? SEE * (1 - (k - 1) / RINGS) : 1;
    const after = SEE * (1 - k / RINGS);
    return {
      type: 'Feature' as const,
      properties: { o: 1 - after / before },
      geometry: {
        type: 'Polygon' as const,
        coordinates: [[[w - 5, s - 5], [e + 5, s - 5], [e + 5, n + 5], [w - 5, n + 5], [w - 5, s - 5]], hole],
      },
    };
  });
  return {
    version: 8,
    glyphs: opts.glyphs,
    sources: {
      // The rings and the edge in one source, cut no finer than zoom 12 --
      // it is only straight lines. As nine sources, each re-cut at every zoom,
      // they were most of the work of a flyover over mountains.
      beyond: {
        type: 'geojson',
        maxzoom: 12,
        data: {
          type: 'FeatureCollection',
          features: [...beyond, { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }],
        },
      },
      protomaps: {
        type: 'vector',
        url: `pmtiles://${opts.basemap}`,
        attribution:
          '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    },
    layers: [
      // Its land cover under another id: "landcover" is a likely name for one
      // of a portal's own layers, and two layers can't share an id.
      ...basemapLayers('protomaps', flavor, { lang: 'en' }).filter(
        (l) => l.type !== 'symbol' && !l.id.startsWith('boundaries') && l.id !== 'buildings',
      ).map((l) => (l.id === 'landcover' ? { ...l, id: 'base_landcover' } : l)),
      // The buildings stood up, over the roads (and the satellite) rather
      // than flat under them: their OSM height where it is tagged, which in
      // the corridor it seldom is, else 6 m, about a two-storey house. They
      // rise from zoom 14 to 15, so a zoomed-out town is not a field of boxes.
      {
        id: 'buildings',
        type: 'fill-extrusion',
        source: 'protomaps',
        'source-layer': 'buildings',
        minzoom: 14,
        filter: ['in', ['get', 'kind'], ['literal', ['building', 'building_part']]],
        paint: {
          'fill-extrusion-color': flavor.buildings,
          'fill-extrusion-height': [
            'interpolate', ['linear'], ['zoom'],
            14, 0,
            15, ['coalesce', ['get', 'height'], 6],
          ],
          'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
          'fill-extrusion-opacity': 0.9,
        },
      },
      {
        id: 'towns',
        type: 'symbol',
        source: 'protomaps',
        'source-layer': 'places',
        filter: [
          'all',
          ['==', ['get', 'kind'], 'locality'],
          [
            'any',
            ['in', ['get', 'kind_detail'], ['literal', ['city', 'town']]],
            ['all', ['==', ['get', 'kind_detail'], 'village'], ['>=', ['zoom'], 10]],
          ],
        ],
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Noto Sans Medium'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            8, ['match', ['get', 'kind_detail'], 'village', 11, 12.5],
            13, ['match', ['get', 'kind_detail'], 'village', 13, 16],
          ],
          'text-letter-spacing': 0.02,
          'text-anchor': 'bottom',
          'text-offset': [0, -0.7],
          'text-max-width': 8,
          'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'population'], 0]],
        },
        paint: {
          'text-color': light ? ['match', ['get', 'kind_detail'], 'village', '#4a5650', '#1d2622'] : ['match', ['get', 'kind_detail'], 'village', '#b9c3be', '#e6ece9'],
          'text-halo-color': light ? 'rgba(244, 247, 243, 0.9)' : 'rgba(11, 16, 14, 0.9)',
          'text-halo-width': 1.5,
          'text-halo-blur': 0.5,
        },
      },
      // One layer: the rings overlap, so each darkens on top of those inside it.
      {
        id: 'beyond',
        type: 'fill',
        source: 'beyond',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': flavor.background, 'fill-opacity': ['get', 'o'] },
      },
      {
        id: 'edge',
        type: 'line',
        source: 'beyond',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': light ? '#5d6b63' : '#9aa79f', 'line-width': 1.2, 'line-opacity': 0.8, 'line-dasharray': [4, 3] },
      },
    ],
  };
}

/** The ground of a map already drawn changed to another look: the style
 *  built again for it, with everything added over the ground (sources,
 *  layers, the 3D ground) carried across where it was, and the relief
 *  shaded to match. Built whole rather than recoloured in place: over 3D
 *  ground, recolouring left tiles drawn in the old colours. */
export function setStudyBase(map: MlMap, opts: Parameters<typeof studyStyle>[0], base: Basemap) {
  const next = studyStyle({ ...opts, base });
  const light = BASEMAPS.find((b) => b.id === base)!.light;
  const ours = new Map(next.layers.map((l) => [l.id, l]));
  map.setStyle(next, {
    diff: false,
    transformStyle: (was, _) => ({
      ...was!,
      ...next,
      sources: { ...was!.sources, ...next.sources },
      layers: was!.layers.map((l) =>
        ours.get(l.id) ?? (l.id === 'relief' && l.type === 'hillshade' ? { ...l, paint: { ...l.paint, ...reliefColours(light) } } : l),
      ),
      terrain: was!.terrain,
      sky: was!.sky,
      light: was!.light,
      projection: was!.projection,
    }),
  });
}
