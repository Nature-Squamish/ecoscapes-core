// In short: The Map view panel's parts, shared by the Map and the stories: the
// satellite picture, its shading, the names' ticks and the panel's buttons.
import type * as maplibregl from 'maplibre-gl';
import { NAME_KINDS, keepNames, type NameKind, type NamesOn } from './map-names';

export type Ground = 'dark' | 'light' | 'satellite';

// Two pictures, each where it's best, faded one into the other as you zoom:
// Sentinel-2 cloudless (EOX) for the region -- a whole year of Copernicus
// pictures with the clouds taken out, one even colour across the corridor,
// but 10 m to a pixel, so soft up close -- and Esri World Imagery close in,
// under a metre to a pixel but a patchwork of flights and seasons that
// shows its seams from further out. Over the base map's water and land (it
// has its own), under the layers, the light and the roads and towns. Off,
// both are taken away entirely, so they aren't fetched or credited.
const SATELLITE = [
  {
    id: 'satellite-region',
    tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'],
    maxzoom: 14,
    attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless 2024</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2024)',
    // Shown until close in, then gone (the close one is over it by then).
    opacity: ['interpolate', ['linear'], ['zoom'], 13.5, 1, 14.5, 0],
    // The forest lifted out of black, the snow held back from glare.
    paint: { 'raster-brightness-min': 0.12, 'raster-brightness-max': 0.96, 'raster-contrast': -0.05, 'raster-saturation': 0.2 },
  },
  {
    id: 'satellite-close',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    maxzoom: 18,
    minzoom: 12,
    attribution: 'Imagery © <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics, and the GIS User Community',
    opacity: ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.5, 1],
    paint: { 'raster-contrast': 0.08, 'raster-saturation': 0.1, 'raster-brightness-min': 0.03 },
  },
] as const;

/** Its credit in plain words, for a saved picture: whichever of the two show at a zoom. */
export const satelliteCredit = (zoom: number) =>
  SATELLITE.filter((l) => (l.id === 'satellite-region' ? zoom < 14.5 : zoom > 12.5)).map((l) => l.attribution.replace(/<[^>]+>/g, '')).join('; ');

/** The satellite picture put on the map, or taken off it. */
export function putSatellite(map: maplibregl.Map, on: boolean) {
  for (const l of SATELLITE) {
    if (!on) {
      if (map.getLayer(l.id)) map.removeLayer(l.id);
      if (map.getSource(l.id)) map.removeSource(l.id);
      continue;
    }
    if (map.getLayer(l.id)) continue;
    map.addSource(l.id, { type: 'raster', tiles: [...l.tiles], tileSize: 256, maxzoom: l.maxzoom, attribution: l.attribution });
    // Just over the water: the layer after it in the order.
    const order = map.getLayersOrder();
    const over = order[order.indexOf('water') + 1];
    map.addLayer(
      {
        id: l.id,
        type: 'raster',
        source: l.id,
        ...('minzoom' in l ? { minzoom: l.minzoom } : {}),
        paint: { 'raster-fade-duration': 200, 'raster-opacity': l.opacity as unknown as number, ...l.paint },
      },
      over,
    );
  }
}

/** The shading over the satellite picture, which is flat on its own: stronger
 *  than over a layer, with light on the faces turned to it as well. */
export const satelliteShade = () => ({
  'hillshade-method': 'combined',
  'hillshade-exaggeration': 0.68,
  'hillshade-illumination-direction': 315,
  'hillshade-illumination-altitude': 40,
  'hillshade-shadow-color': 'rgba(2, 5, 10, 0.95)',
  'hillshade-highlight-color': 'rgba(255, 244, 222, 0.22)',
  'hillshade-accent-color': 'rgba(0, 0, 0, 0.35)',
});

/** The panel's words and buttons. `hasNames`: the portal has map-names.json,
 *  without which the kinds read from it aren't offered. */
export const viewPanelHtml = (hasNames: boolean) =>
  '<p class="view-title">Base map</p>' +
  '<p class="view-note">Basemaps sit below data or configured maps and may not always be visible.</p>' +
  '<div class="view-grounds">' +
  (['dark', 'light', 'satellite'] as const)
    .map((g) => `<button type="button" data-ground="${g}" data-track="map_tool" data-track-tool="${g === 'satellite' ? 'satellite' : 'light'}">${g[0].toUpperCase()}${g.slice(1)}</button>`)
    .join('') +
  '</div><p class="view-title">Terrain</p>' +
  '<label class="view-name"><input type="checkbox" data-contours />Contour lines</label>' +
  '<p class="view-title">Names</p>' +
  NAME_KINDS.filter((k) => hasNames || !k.file)
    .map((k) => `<label class="view-name"><input type="checkbox" data-names="${k.id}" />${k.label}</label>`)
    .join('');

/** The panel made to work: its button opens it, the ground buttons call
 *  `pick`, a tick changes `names` (remembered) and calls `showNames`.
 *  `mark` puts the panel in step after a change made elsewhere. */
export function wireViewPanel(o: {
  button: HTMLElement;
  panel: HTMLElement;
  wrap: string;
  ground: () => Ground;
  pick: (g: Ground) => void;
  names: NamesOn;
  /** Whether names are showing at all (the Map's T puts them away). */
  shown?: () => boolean;
  ticked?: () => void;
  showNames: () => void;
  /** The contour lines (contours.ts). */
  contours: { on: boolean; set: (on: boolean) => void };
}) {
  const grounds = [...o.panel.querySelectorAll<HTMLButtonElement>('[data-ground]')];
  const ticks = [...o.panel.querySelectorAll<HTMLInputElement>('input[data-names]')];
  const lines = o.panel.querySelector<HTMLInputElement>('input[data-contours]')!;
  lines.addEventListener('change', () => o.contours.set(lines.checked));
  const mark = () => {
    lines.checked = o.contours.on;
    for (const b of grounds) b.setAttribute('aria-pressed', String(b.dataset.ground === o.ground()));
    for (const t of ticks) t.checked = (o.shown?.() ?? true) && o.names[t.dataset.names as NameKind];
  };
  const show = (open: boolean) => {
    o.panel.hidden = !open;
    o.button.setAttribute('aria-expanded', String(open));
    if (open) mark();
  };
  o.button.addEventListener('click', () => show(!!o.panel.hidden));
  // The tour's own buttons don't count: it opens the panel to show it.
  document.addEventListener('click', (e) => {
    if (!o.panel.hidden && !(e.target as Element).closest?.(`${o.wrap}, .help-tour`)) show(false);
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !o.panel.hidden && show(false));
  for (const b of grounds)
    b.addEventListener('click', () => {
      if (b.dataset.ground !== o.ground()) o.pick(b.dataset.ground as Ground);
      mark();
    });
  for (const t of ticks)
    t.addEventListener('change', () => {
      o.ticked?.();
      o.names[t.dataset.names as NameKind] = t.checked;
      keepNames(o.names);
      o.showNames();
      mark();
    });
  mark();
  return { mark };
}
