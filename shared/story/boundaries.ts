// In short: The boundaries a story's area can be, by name (area: biosphere-region),
// in place of corners drawn by hand: EcoScapes' own, from
// <portal>/boundaries.geojson, each thinned to what the screen shows.
// (Uploaded ones can join them here later.)

// Thinned in the build to the boundaries named here (shared/tools/thin-boundaries.mjs).
import boundariesJson from '@portal/boundaries.geojson?raw&thin';
import { simplify, type Shape } from '../lib/area-count';
import { BOUNDARY_NAMES } from './boundary-names';

type P = [number, number];
type Feature = { properties: { id: string; label_at?: P }; geometry: { type: string; coordinates: Shape | Shape[number] } };
const features = JSON.parse(boundariesJson).features as Feature[];

/** Each boundary as rings to draw (every part's outline and any holes), and
 *  the spot inside it a line goes to: its label's place in the file. */
export const BOUNDARIES: Record<string, { rings: P[][]; spot: P }> = Object.fromEntries(
  Object.keys(BOUNDARY_NAMES).flatMap((id) => {
    const f = features.find((x) => x.properties.id === id);
    if (!f) return [];
    const shape = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as Shape;
    // Thinned to what a view of it shows: the study area, seen whole, to about
    // 300 m (as its charts have it); anything smaller to about 100 m.
    const rings = simplify(shape, id === 'study-area' ? 0.004 : 0.001).flat().map((r) => r.map(([x, y]) => [Number(x.toFixed(5)), Number(y.toFixed(5))] as P));
    return [[id, { rings, spot: f.properties.label_at ?? rings[0][0] }]];
  }),
);
