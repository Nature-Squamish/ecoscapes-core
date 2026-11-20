// In short: Where a longitude and latitude fall on the web map's grid, and
// back again. One copy, for every page and worker that needs it.
/** Web Mercator, as every map here is drawn: the whole world `n` across and
 *  down, from its top left (n = 1: as fractions; n = 2^z: in tiles;
 *  n = 2^z * 256: in pixels). */
const RAD = Math.PI / 180;

export const mercX = (lng: number, n = 1) => ((lng + 180) / 360) * n;
/** (Past 85° the grid has no place for a latitude: held there.) */
export const mercY = (lat: number, n = 1) => {
  const s = Math.sin(Math.max(-85, Math.min(85, lat)) * RAD);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
};
/** A point on the grid, across and down, as fractions of a square. */
export const pixel = (lng: number, lat: number, n = 1): [number, number] => [mercX(lng, n), mercY(lat, n)];

export const lngAt = (x: number, n = 1) => (x / n) * 360 - 180;
/** The latitude at a place down the grid, in radians (most that ask go on to
 *  take its cosine). */
export const latAt = (y: number, n = 1) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
export const latDegAt = (y: number, n = 1) => latAt(y, n) / RAD;
