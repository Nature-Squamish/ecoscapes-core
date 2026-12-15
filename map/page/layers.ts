// In short: Turning layers on and off, their order and how strongly each shows.
/** The Map's page, part 4 of 19: the layers on the map.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { map, shared } from './address';
import { addRelief, addSky } from '../../shared/lib/terrain';
import { abs } from '../../shared/lib/save';
import { config, type Layer } from './setup';
import { tileUrl } from './colours';
import { addLight, underLight } from './light';
import { cmpUpdate } from './compare';
import { addStream } from '../../shared/lib/streams';

// ---- Layers --------------------------------------------------------------
// Plain version: Switching a layer on and off. A layer is only loaded onto the
// map the first time it's turned on.
/** A layer's colour in one dot: the strongest end of a ramp, the first of
 *  a list of categories. */
/** A legend opacity slider held, and a redraw of the legend waiting on it
 *  (see renderLegend). Up here: the legend is drawn early. */
export let fadeHeld = false;
export let legendStale = false;
export const swatch = (l: Layer) => (l.kind === 'categories' ? l.legend[0] : l.legend.at(-1))?.colour ?? 'var(--ink)';
// ?layers=a,b opens the map with those layers on -- how a post's "Explore
// the map" lands on the corridors -- while plain /map/ opens with none but
// any portal.md sets `on`. An id the map does not have is ignored.
//   /map/?layers=connectivity-linkages
// A link's own list (the address, above) wins over both.
export const layersAsked = shared.layers ?? new Set((new URLSearchParams(location.search).get('layers') ?? '').split(',').filter((id) => config.layers.some((l) => l.id === id)));
export const state = new Map(
  config.layers.map((l) => [
    l.id,
    { on: shared.layers ? shared.layers.has(l.id) : l.on || layersAsked.has(l.id), opacity: shared.opacity.get(l.id) ?? l.opacity },
  ]),
);
/** Compared through a filter or a swipe, the maps show whole: each layer at
 *  full strength, its own opacity kept for when the cut is put away. */
/** Opacities set aside while something is looked at alone (the What's here
 *  card), so the address and a link keep the maps' own. */
export const heldOpacity = new Map<string, number>();
export let cutOn = false;
export const shownOpacity = (id: string) => (cutOn ? 1 : state.get(id)!.opacity);
/** The layers that are on, in the order they were put on: the last on top
 *  of the map, and first in the legend. A link keeps the order. */
export const onOrder: string[] = [
  ...[...(shared.layers ?? [])].filter((id) => state.get(id)?.on),
  ...config.layers.filter((l) => state.get(l.id)!.on && !shared.layers?.has(l.id)).map((l) => l.id),
];
/** Layers top of the map's stack first: the last put on first. */
export const byStack = <T extends { id: string }>(ls: T[]) => [...ls].sort((a, b) => onOrder.indexOf(b.id) - onOrder.indexOf(a.id));

// Over the land and water, under the road network, so the roads are still
// there to find your way by. (Runways and taxiways, also named roads_*,
// come earlier and stay underneath.) Known once the style has loaded.
export let firstRoad: string | undefined;
export let styled = false;

/** A layer onto the map the first time it is switched on, not before: a
 *  source asks for its file's header as soon as it is added, shown or not,
 *  and on a phone forty of those at once hold up the basemap. Slotted in
 *  under the next layer in the list that is already there, so the stack
 *  comes out the same whatever order they are switched on in. */
/** A layer's lowest place on the map: its own, or, going through time, its
 *  years' copies (drawn just under it, id@year) where lower. What goes
 *  under it goes under those too. */
export const lowestOf = (id: string) => map.getLayersOrder().find((l) => l === id || l.startsWith(`${id}@`)) ?? id;
/** cmpUpdate a frame on, however many ask in the one frame. */
let cmpQueued = false;
export const cmpSoon = () => {
  if (cmpQueued) return;
  cmpQueued = true;
  requestAnimationFrame(() => {
    cmpQueued = false;
    cmpUpdate();
  });
};
/** A layer, and its years, to the top of the map's layers. */
export const raise = (id: string) => {
  if (!styled) return;
  for (const l of map.getLayersOrder().filter((x) => x === id || x.startsWith(`${id}@`))) map.moveLayer(l, underLight());
};
/** A layer onto the map, on top of the others: it is the one just put on. */
export const addToMap = (layer: Layer) => {
  if (!styled || map.getLayer(layer.id)) return;
  // A streamed layer: its shapes, one fill layer by its id like any other.
  if (layer.stream) return addStream(map, layer.id, { src: layer.src, stream: layer.stream }, shownOpacity(layer.id), underLight(), state.get(layer.id)!.on);
  map.addSource(layer.id, {
    type: 'raster',
    url: tileUrl(layer.id, layer.src),
    tileSize: 256,
    ...(layer.source ? { attribution: layer.source } : {}),
  });
  map.addLayer(
    {
      id: layer.id,
      type: 'raster',
      source: layer.id,
      // From the live state, not the config: a switch or slider touched
      // while the map was still loading has already had its say.
      layout: { visibility: state.get(layer.id)!.on ? 'visible' : 'none' },
      paint: { 'raster-opacity': shownOpacity(layer.id), 'raster-resampling': layer.resampling, 'raster-fade-duration': 150 },
    },
    underLight(),
  );
};

map.on('load', () => {
  addRelief(map, abs(config.terrain));
  addSky(map);
  firstRoad = map.getLayersOrder().find((l) => l.startsWith('roads_tunnels'));
  addLight();
  styled = true;
  // In the order they were put on, each over the last.
  for (const id of onOrder) if (state.get(id)!.on) addToMap(config.layers.find((l) => l.id === id)!);
  // Only now on the map to be hidden from it (three or more, compared).
  cmpSoon();
});

// Set from other modules (an import can be read, not written to).
export const setCutOn = (v: typeof cutOn) => (cutOn = v);
export const setFadeHeld = (v: typeof fadeHeld) => (fadeHeld = v);
export const setLegendStale = (v: typeof legendStale) => (legendStale = v);
