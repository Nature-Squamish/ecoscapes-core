// In short: The study area's outline and the grid the layers' samples share,
// for the pages that count ground inside an area (the story charts, the map's
// area reports). Read when the site is built.
import boundariesJson from '@portal/boundaries.geojson?raw';
import { LAYERS } from './layers';
import { simplify, type Grid, type Shape } from './area-count';

const outline = ((JSON.parse(boundariesJson).features as { properties: { id: string }; geometry: { coordinates: Shape } }[]).find((f) => f.properties.id === 'study-area')
  ?.geometry.coordinates ?? []) as Shape;
/** The study area (<portal>/boundaries.geojson), as it is, to the
 *  metre: it follows the shore, so a site on the coast needs it whole (Howe
 *  Sound's water, and the Mamquam Blind Channel into Squamish, lie outside). */
export const studyArea: Shape = simplify(outline, 0);
/** The same, thinned to points no more than about 300 m off it: a
 *  twentieth of a percent off its area, a quarter of its size to send with a
 *  page. For counting the whole study area, or a wide view of it. */
export const studyOutline: Shape = simplify(outline, 0.004);

/** The grid every layer's area sample is on (shared/tools/layer.py). */
export const sampleGrid: Grid | null = (() => {
  const s = LAYERS.find((e) => e.built?.sample)?.built!.sample;
  return s ? { x0: s.x0, y0: s.y0, w: s.w, h: s.h, step: s.step, z: s.z } : null;
})();
