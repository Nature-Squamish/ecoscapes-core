// In short: A GPX file (a track, route or waypoints from a GPS app) drawn on
// the Map. Read in the browser: the file goes nowhere else.
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';

type Point = [number, number];
/** The most a file may be: a year of tracks is well under it. */
const MOST = 20e6;

/** A GPX file's lines and waypoints, or null if it has none. */
export function readGpx(text: string) {
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  const at = (e: Element): Point | null => {
    const p: Point = [Number(e.getAttribute('lon') ?? NaN), Number(e.getAttribute('lat') ?? NaN)];
    return p.every(Number.isFinite) ? p : null;
  };
  const line = (parent: Element, tag: string) => [...parent.getElementsByTagName(tag)].map(at).filter((p): p is Point => !!p);
  const lines = [
    ...[...xml.getElementsByTagName('trkseg')].map((s) => line(s, 'trkpt')),
    ...[...xml.getElementsByTagName('rte')].map((r) => line(r, 'rtept')),
  ].filter((l) => l.length > 1);
  const points = [...xml.getElementsByTagName('wpt')].flatMap((w) => {
    const p = at(w);
    return p ? [{ at: p, name: w.getElementsByTagName('name')[0]?.textContent?.trim() ?? '' }] : [];
  });
  return lines.length || points.length ? { lines, points } : null;
}

type Track = NonNullable<ReturnType<typeof readGpx>>;
const IDS = ['gpx-casing', 'gpx-line', 'gpx-points', 'gpx-names'];

/** The button that loads a GPX file onto `map`, and takes it off again. */
export function gpxTool(map: MlMap, button: HTMLElement, say: (text: string) => void) {
  let track: Track | null = null;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.gpx,application/gpx+xml';

  const data = (t: Track) => ({
    type: 'FeatureCollection' as const,
    features: [
      ...t.lines.map((coordinates) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates } })),
      ...t.points.map((p) => ({ type: 'Feature' as const, properties: { name: p.name }, geometry: { type: 'Point' as const, coordinates: p.at } })),
    ],
  });
  const draw = () => {
    if (!track) return;
    if (map.getSource('gpx')) return void (map.getSource('gpx') as GeoJSONSource).setData(data(track));
    map.addSource('gpx', { type: 'geojson', data: data(track) });
    map.addLayer({ id: 'gpx-casing', type: 'line', source: 'gpx', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#06121c', 'line-width': 6, 'line-opacity': 0.8 } });
    map.addLayer({ id: 'gpx-line', type: 'line', source: 'gpx', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#4fd8ff', 'line-width': 3 } });
    map.addLayer({ id: 'gpx-points', type: 'circle', source: 'gpx', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#4fd8ff', 'circle-stroke-color': '#06121c', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'gpx-names', type: 'symbol', source: 'gpx', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-offset': [0, 0.9], 'text-anchor': 'top' }, paint: { 'text-color': '#e8fbff', 'text-halo-color': '#06121c', 'text-halo-width': 1.4 } });
  };
  const mark = () => {
    const words = track ? 'Take the GPX track off the map' : 'Load a GPX file: a track or waypoints from your GPS app';
    button.setAttribute('aria-pressed', String(!!track));
    button.setAttribute('aria-label', words);
    button.title = words;
  };
  const clear = () => {
    track = null;
    for (const id of IDS) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource('gpx')) map.removeSource('gpx');
    mark();
  };

  button.addEventListener('click', () => (track ? clear() : input.click()));
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = ''; // The same file can be chosen again.
    if (!file) return;
    const read = file.size <= MOST ? readGpx(await file.text()) : null;
    if (!read) return say(file.size > MOST ? 'That file is too big to show.' : 'No track or waypoints found in that file.');
    clear();
    track = read;
    draw();
    mark();
    const all = [...read.lines.flat(), ...read.points.map((p) => p.at)];
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const least = (a: number[]) => a.reduce((m, v) => Math.min(m, v)), most = (a: number[]) => a.reduce((m, v) => Math.max(m, v));
    map.fitBounds([[least(xs), least(ys)], [most(xs), most(ys)]], { padding: 80, maxZoom: 14 });
    say('Your track is on the map. It stays in this browser.');
  });
  // A new base map takes it with it: put back.
  map.on('idle', () => track && !map.getLayer('gpx-line') && draw());
  mark();
  return { clear };
}
