// In short: Boundaries added to the map from the Map view's Boundaries button (the
// fourth of its blob): a dialog like the layers' (shared/lib/layer-picker.ts)
// with a column for each folder the portal's boundaries are in
// (boundaries/<folder>/), ticked on and off. Each is drawn as an outline in the
// colour its .qlr gives it, else one of its own. What is on is kept in the
// address (boundaries=), so a shared link opens with them. Its colour dot is a
// picker (bcolor=). The same dialog's Focus choice dims everything outside one boundary (focus=). The Clear button
// takes both off with the layers.
// Runs after this one: keep it the first import (see ./index.ts).
import './phone';
import * as maplibregl from 'maplibre-gl';
import { map } from './address';
import { config } from './setup';
import { boundaryColour, boundaryFocus, boundaryOn as on, writeAddress } from './colours';
import { shared } from './address';
import { openLayerPicker } from '../../shared/lib/layer-picker';

const COLOURS = ['#fdd205', '#6fd0c0', '#f08a6c', '#9bb7f0', '#d6a0e8', '#a8d86e'];
const button = document.getElementById('boundaries-btn') as HTMLButtonElement | null;
const list = config.boundaries;

if (button && list.length) {
  // From the address: the ones the portal has.
  for (const id of shared.boundaries) if (list.some((b) => b.id === id)) on.add(id);
  const style = (id: string) => list.find((b) => b.id === id)?.style;
  for (const [id, c] of shared.bcolor) if (list.some((b) => b.id === id)) boundaryColour.set(id, `#${c.toLowerCase()}`);
  const colour = (id: string) => boundaryColour.get(id) || style(id)?.color || COLOURS[list.findIndex((b) => b.id === id) % COLOURS.length];
  const layerId = (id: string) => `boundary-${id}`;

  const draw = (id: string) => {
    if (map.getLayer(layerId(id))) return;
    const b = list.find((x) => x.id === id)!;
    map.addSource(layerId(id), { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: b.shape } } as GeoJSON.Feature });
    // Its .qlr's fill under the edge, if it has one; the edge as wide as the
    // style says (QGIS's millimetres, about 3 pixels each), else 2.5.
    const st = style(id);
    if (st?.fill && st.fillOpacity > 0) map.addLayer({ id: `${layerId(id)}-fill`, type: 'fill', source: layerId(id), paint: { 'fill-color': st.fill, 'fill-opacity': st.fillOpacity } });
    map.addLayer({ id: layerId(id), type: 'line', source: layerId(id), layout: { 'line-join': 'round' }, paint: { 'line-color': colour(id), 'line-width': st?.width ? Math.min(8, Math.max(1, st.width * 3)) : 2.5 } });
  };
  const undraw = (id: string) => {
    if (map.getLayer(`${layerId(id)}-fill`)) map.removeLayer(`${layerId(id)}-fill`);
    if (map.getLayer(layerId(id))) map.removeLayer(layerId(id));
    if (map.getSource(layerId(id))) map.removeSource(layerId(id));
  };
  const frame = (id: string) => {
    const pts = list.find((b) => b.id === id)!.shape.flatMap((p) => p[0]);
    const bounds = new maplibregl.LngLatBounds(pts[0], pts[0]);
    for (const p of pts) bounds.extend(p);
    map.fitBounds(bounds, { padding: { top: 80, bottom: 80, left: 90, right: 90 }, duration: 700 });
  };

  // Focus: a dark veil over everything but the boundary (the world with the
  // boundary cut out), kept just under the boundaries' own outlines so a layer
  // switched on later doesn't end up above it.
  const FOCUS = 'boundary-focus';
  const WORLD = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  const undim = () => {
    if (map.getLayer(FOCUS)) map.removeLayer(FOCUS);
    if (map.getSource(FOCUS)) map.removeSource(FOCUS);
  };
  const firstOutline = () => map.getLayersOrder().find((l) => l.startsWith('boundary-') && l !== FOCUS);
  const dim = (id: string) => {
    undim();
    const b = list.find((x) => x.id === id);
    if (!b) return;
    // The boundary's outer edges are the holes; an island in it is a veil again.
    const coordinates = [[WORLD, ...b.shape.map((p) => p[0])], ...b.shape.flatMap((p) => p.slice(1)).map((h) => [h])];
    map.addSource(FOCUS, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates } } as GeoJSON.Feature });
    map.addLayer({ id: FOCUS, type: 'fill', source: FOCUS, paint: { 'fill-color': '#02070b', 'fill-opacity': 0.8 } }, firstOutline());
  };
  map.on('styledata', () => {
    if (!boundaryFocus.id || !map.getLayer(FOCUS)) return;
    const order = map.getLayersOrder();
    if (order.slice(order.indexOf(FOCUS) + 1).some((l) => !l.startsWith('boundary-'))) map.moveLayer(FOCUS, firstOutline());
  });
  if (shared.focus && list.some((b) => b.id === shared.focus)) boundaryFocus.id = shared.focus;

  // The list opens as a dialog: a column for each folder, the loose ones under "Boundaries".
  button.addEventListener('click', () => {
    openLayerPicker({
      layers: list.map((b) => ({ id: b.id, name: b.name, chapter: b.folder || 'Boundaries', section: '' })),
      on,
      colourOf: (id) => (colour(id).length === 7 ? colour(id) : '#aaaaaa'),
      onColour: (id, c) => {
        boundaryColour.set(id, c);
        if (map.getLayer(layerId(id))) map.setPaintProperty(layerId(id), 'line-color', c);
        writeAddress();
      },
      title: 'Boundaries',
      findLabel: 'Search the boundaries',
      noneLabel: 'No boundaries match.',
      addLabel: 'Apply',
      returnFocus: button,
      // Focus on this boundary: the one applied last (the one the map is framed on); pressed with Apply.
      focus: {
        on: !!boundaryFocus.id,
        onChange: (yes) => {
          const id = yes ? [...on].pop() ?? '' : '';
          boundaryFocus.id = id;
          dim(id);
          writeAddress();
          if (id) frame(id);
        },
      },
      onRemove: (ids) => {
        ids.forEach((id) => {
          on.delete(id);
          undraw(id);
          if (boundaryFocus.id === id) (boundaryFocus.id = ''), undim();
        });
        writeAddress();
      },
      onAdd: (ids) => {
        ids.forEach((id) => {
          on.add(id);
          draw(id);
        });
        // Focus already on: a boundary applied is the one focused.
        if (ids.length && boundaryFocus.id) {
          boundaryFocus.id = ids[ids.length - 1];
          dim(boundaryFocus.id);
        }
        writeAddress();
        if (ids.length) frame(ids[ids.length - 1]);
      },
    });
  });
  // Clear (landing.ts) is the clear-the-map button: the boundaries go with the layers.
  document.getElementById('clear-btn')?.addEventListener('click', () => {
    if (!on.size && !boundaryFocus.id && !boundaryColour.size) return;
    [...on].forEach(undraw);
    on.clear();
    boundaryFocus.id = '';
    boundaryColour.clear();
    undim();
    writeAddress();
  });
  const drawAll = () => {
    on.forEach(draw);
    if (boundaryFocus.id) dim(boundaryFocus.id);
  };
  map.loaded() || map.isStyleLoaded() ? drawAll() : map.once('load', drawAll);
}
