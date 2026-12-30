// In short: How a boundary's figures are worded: its area, perimeter, extents, elevations and furthest points, the same in Boundary stats and the Summary's PDF.
/** The sums are area-stats.ts's; this is only what they are called and how
 *  they are rounded (map/page/boundary-stats.ts, map/lib/summary-pdf.ts). */
import type { BoundaryStats, GroundStats, Spot } from './area-stats';
import { distance } from './measure';

export const whole = (v: number) => Math.round(v).toLocaleString('en-CA');
export const metres = (v: number) => `${whole(v)} m`;
const areaText = (ha: number) => (ha < 100 ? `${ha.toFixed(ha < 10 ? 2 : 1)} ha` : `${(ha / 100).toLocaleString('en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km²`);
export const lngLat = ([lng, lat]: [number, number]) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

/** The figures, as rows of a name and a value; its elevations only if they've been read. */
export const figures = (s: BoundaryStats, heights: GroundStats | null): [string, string][] => [
  ['Area', areaText(s.ha)],
  ['Perimeter', distance(s.perimeter / 1000)],
  ['North to south', distance(s.northSouth / 1000)],
  ['East to west', distance(s.eastWest / 1000)],
  ...(heights
    ? ([
        ['Elevation', `${whole(heights.low)} to ${metres(heights.high)}`],
        ['Median elevation', metres(heights.median)],
        ['Mean slope', `${heights.slope.toFixed(1)}°`],
      ] as [string, string][])
    : []),
];
export const spots = (s: BoundaryStats): { mark: string; name: string; spot: Spot }[] => [
  { mark: 'N', name: 'Northernmost', spot: s.north },
  { mark: 'E', name: 'Easternmost', spot: s.east },
  { mark: 'S', name: 'Southernmost', spot: s.south },
  { mark: 'W', name: 'Westernmost', spot: s.west },
  { mark: 'C', name: s.centre.inside ? 'Centre' : 'Centre (outside it)', spot: s.centre },
];
/** What the elevations rest on, or why there are none. */
export const heightsNote = (heights: GroundStats | 'none' | 'failed') =>
  heights === 'none' ? 'No elevations: it is too small, or outside the terrain file.'
  : heights === 'failed' ? "Couldn't read the elevations just now."
  : `Elevations are read every ${whole(heights.cell)} m, so a sharp summit can stand higher. Water counts at its surface.` +
    (heights.covered < 0.995 ? ` The terrain file covers ${Math.floor(heights.covered * 100)}% of this boundary.` : '');
