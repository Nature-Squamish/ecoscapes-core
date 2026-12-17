// In short: Boundaries added to the map from the Map view panel: a drop-down of
// the portal's own (the study area, the biosphere region, and the portal's
// report areas), each drawn as an outline in its own colour, with a button
// to take it off again. What is added is kept for next time.
// Runs after this one: keep it the first import (see ./index.ts).
import './phone';
import * as maplibregl from 'maplibre-gl';
import { map } from './address';
import { config } from './setup';

const KEPT = 'ecoscapes-boundaries';
const COLOURS = ['#fdd205', '#6fd0c0', '#f08a6c', '#9bb7f0', '#d6a0e8', '#a8d86e'];
const panel = document.getElementById('view-menu');
const list = config.boundaries;

if (panel && list.length) {
  const on = new Set<string>();
  try {
    for (const id of JSON.parse(localStorage.getItem(KEPT) ?? '[]') as string[]) if (list.some((b) => b.id === id)) on.add(id);
  } catch { /* private mode, or a bad value */ }
  const colour = (id: string) => COLOURS[list.findIndex((b) => b.id === id) % COLOURS.length];
  const layerId = (id: string) => `boundary-${id}`;

  // The section, before the names.
  const box = document.createElement('div');
  box.className = 'view-boundaries';
  box.innerHTML =
    '<p class="view-title">Boundaries</p>' +
    '<select class="view-select" aria-label="Add a boundary"></select>' +
    '<ul class="view-chips"></ul>';
  const names = [...panel.querySelectorAll('.view-title')].find((t) => t.textContent === 'Names');
  names ? names.before(box) : panel.append(box);
  const select = box.querySelector('select')!;
  const chips = box.querySelector('ul')!;

  const keep = () => {
    try { localStorage.setItem(KEPT, JSON.stringify([...on])); } catch { /* private mode */ }
  };
  const refresh = () => {
    select.innerHTML = '<option value="">Add a boundary…</option>' + list.filter((b) => !on.has(b.id)).map((b) => `<option value="${b.id}">${b.name}</option>`).join('');
    select.value = '';
    select.hidden = on.size === list.length;
    chips.innerHTML = [...on]
      .map((id) => `<li><i style="background:${colour(id)}"></i><span>${list.find((b) => b.id === id)!.name}</span><button type="button" data-off="${id}" aria-label="Remove ${list.find((b) => b.id === id)!.name}">×</button></li>`)
      .join('');
  };
  const draw = (id: string) => {
    if (map.getLayer(layerId(id))) return;
    const b = list.find((x) => x.id === id)!;
    map.addSource(layerId(id), { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: b.shape } } as GeoJSON.Feature });
    map.addLayer({ id: layerId(id), type: 'line', source: layerId(id), layout: { 'line-join': 'round' }, paint: { 'line-color': colour(id), 'line-width': 2.5 } });
  };
  const undraw = (id: string) => {
    if (map.getLayer(layerId(id))) map.removeLayer(layerId(id));
    if (map.getSource(layerId(id))) map.removeSource(layerId(id));
  };
  const frame = (id: string) => {
    const pts = list.find((b) => b.id === id)!.shape.flatMap((p) => p[0]);
    const bounds = new maplibregl.LngLatBounds(pts[0], pts[0]);
    for (const p of pts) bounds.extend(p);
    map.fitBounds(bounds, { padding: { top: 80, bottom: 80, left: 90, right: 90 }, duration: 700 });
  };

  select.addEventListener('change', () => {
    const id = select.value;
    if (!id) return;
    on.add(id);
    keep();
    draw(id);
    frame(id);
    refresh();
  });
  chips.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-off]')?.dataset.off;
    if (!id) return;
    on.delete(id);
    keep();
    undraw(id);
    refresh();
  });
  const drawAll = () => on.forEach(draw);
  map.loaded() || map.isStyleLoaded() ? drawAll() : map.once('load', drawAll);
  refresh();
}
