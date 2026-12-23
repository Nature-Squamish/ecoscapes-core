// In short: Each boundary's outline for the Map (/map-boundaries/<id>.json), read when it's first ticked, reported on or measured.
// As thinned for the map: to about 10 m (30 m for one in a folder), the study
// area to about 100 m, as it's large and its report counts from the samples
// anyway. The page itself carries only their names, styles and figures
// (map/MapPage.astro); map/lib/outlines.ts fetches these.
import type { APIRoute, GetStaticPaths } from 'astro';
import boundariesJson from '@portal/boundaries.geojson?raw&all';
import { simplify, type Shape } from '../../../shared/lib/area-count';

type Boundary = { properties: { id: string; folder?: string }; geometry: { coordinates: Shape } };

export const getStaticPaths = (() =>
  (JSON.parse(boundariesJson).features as Boundary[]).map(({ properties: p, geometry }) => ({
    params: { id: p.id },
    props: { shape: simplify(geometry.coordinates, p.id === 'study-area' ? 0.001 : p.folder ? 0.0003 : 0.0001) },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(props.shape), { headers: { 'Content-Type': 'application/json' } });
