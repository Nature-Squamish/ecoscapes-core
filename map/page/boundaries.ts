// In short: Boundaries added to the map from the Map view's Boundaries button (the
// fourth of its blob): a dialog like the layers' (shared/lib/layer-picker.ts)
// with a column for each folder the portal's boundaries are in
// (boundaries/<folder>/), ticked on and off. Each is drawn as an outline in the
// colour its .qlr gives it, else one of its own. What is on is kept in the
// address (boundaries=), so a shared link opens with them. The Clear button
// takes them off with the layers.
// Runs after this one: keep it the first import (see ./index.ts).
import './phone';
import * as maplibregl from 'maplibre-gl';
import { map } from './address';
import { config } from './setup';
import { boundaryOn as on, writeAddress } from './colours';
import { shared } from './address';
import { openLayerPicker } from '../../shared/lib/layer-picker';

const COLOURS = ['#fdd205', '#6fd0c0', '#f08a6c', '#9bb7f0', '#d6a0e8', '#a8d86e'];
const button = document.getElementById('boundaries-btn') as HTMLButtonElement | null;
const list = config.boundaries;

if (button && list.length) {
  // From the address: the ones the portal has.
  for (const id of shared.boundaries) if (list.some((b) => b.id === id)) on.add(id);
  const style = (id: string) => list.find((b) => b.id === id)?.style;
  const colour = (id: string) => style(id)?.color || COLOURS[list.findIndex((b) => b.id === id) % COLOURS.length];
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

  // The list opens as a dialog: a column for each folder, the loose ones under "Boundaries".
  button.addEventListener('click', () => {
    openLayerPicker({
      layers: list.map((b) => ({ id: b.id, name: b.name, chapter: b.folder || 'Boundaries', section: '' })),
      on,
      colourOf: colour,
      title: 'Boundaries',
      findLabel: 'Search the boundaries',
      noneLabel: 'No boundaries match.',
      addLabel: 'Apply',
      returnFocus: button,
      onRemove: (ids) => {
        ids.forEach((id) => {
          on.delete(id);
          undraw(id);
        });
        writeAddress();
      },
      onAdd: (ids) => {
        ids.forEach((id) => {
          on.add(id);
          draw(id);
        });
        writeAddress();
        if (ids.length) frame(ids[ids.length - 1]);
      },
    });
  });
  // Clear (landing.ts) is the clear-the-map button: the boundaries go with the layers.
  document.getElementById('clear-btn')?.addEventListener('click', () => {
    if (!on.size) return;
    [...on].forEach(undraw);
    on.clear();
    writeAddress();
  });
  const drawAll = () => on.forEach(draw);
  map.loaded() || map.isStyleLoaded() ? drawAll() : map.once('load', drawAll);
}
