// In short: The portal's towns and landmarks with their positions, for search
// and for naming places. The list itself is the portal's places.json.
import places from '@portal/places.json';

/** The towns and settlements in and round the portal's area: name,
 *  longitude, latitude. Approximate positions, enough for "near" (the Data
 *  Sandbox names its best places by the nearest) and for flying the map to
 *  one found by the search. */
export const TOWNS = places.towns as [string, number, number][];

/** The main mountains and lakes, for the map's search to find by name: name,
 *  kind, longitude, latitude (for Nature Squamish, as the BC Geographical
 *  Names Office has them). Kept apart from TOWNS, which the Data Sandbox names
 *  places by. */
export const LANDMARKS = places.landmarks as [string, 'mountain' | 'lake', number, number][];
