// In short: The same view with no layers on it, as a light OpenStreetMap map or a satellite picture: the first two maps of a saved Each layer.
/** Drawn on a second map off the screen, made from the page's own style, so
 *  the page's map is left as it is. Its boundaries, the area drawn and its
 *  names come too; its layers, and Focus's darkening, don't. */
import * as maplibregl from 'maplibre-gl';
import { shoot, type Shot } from '../../shared/lib/map-sheet';
import { keptNames, showNames } from '../../shared/lib/map-names';
import { putSatellite, satelliteShade } from '../../shared/lib/map-view';
import { studyStyle } from '../../shared/lib/study-style';
import { reliefColours } from '../../shared/lib/terrain';

export async function groundShot(
  map: maplibregl.Map,
  kind: 'map' | 'satellite',
  box: { x: number; y: number; w: number; h: number },
  o: { basemap: string; glyphs: string; limit: [[number, number], [number, number]]; /** The layers to leave out, by id. */ without: (id: string) => boolean; long: number },
): Promise<Shot> {
  const el = map.getContainer(), light = kind === 'map';
  const holder = document.createElement('div');
  holder.style.cssText = `position:fixed;left:-20000px;top:0;width:${el.clientWidth}px;height:${el.clientHeight}px`;
  document.body.append(holder);
  let m: maplibregl.Map | undefined;
  try {
    const was = map.getStyle(), next = studyStyle({ ...o, base: light ? 'ecoscapes-light' : 'ecoscapes-dark' });
    const ours = new Map(next.layers.map((l) => [l.id, l]));
    const shade = light ? reliefColours(true) : satelliteShade();
    const layers = was.layers
      .filter((l) => !o.without(l.id) && !l.id.startsWith('satellite-'))
      .map((l) => {
        const base = ours.get(l.id);
        if (base) return base;
        // One shading: under the map's names and roads, or over the satellite picture.
        if (l.type === 'hillshade' && l.id === (light ? 'relief' : 'light')) return { ...l, layout: { visibility: 'visible' as const }, paint: { ...l.paint, ...shade } };
        if (l.id === 'light' || l.id === 'glow') return { ...l, layout: { visibility: 'none' as const } };
        return l;
      }) as maplibregl.LayerSpecification[];
    m = new maplibregl.Map({
      container: holder,
      style: { ...was, ...next, sources: { ...was.sources, ...next.sources }, layers, ...(was.terrain ? { terrain: was.terrain } : {}), ...(was.sky ? { sky: was.sky } : {}) },
      center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), maxPitch: 85,
      interactive: false, attributionControl: false, fadeDuration: 0,
    });
    const made = m;
    await new Promise<void>((done, fail) => {
      const late = setTimeout(() => fail(new Error(`The ${kind} view did not load`)), 20000);
      made.once('load', () => (clearTimeout(late), done()));
    });
    showNames(m, keptNames(), light);
    if (!light) {
      // Until the picture itself is in: a source just added counts as loaded before it has asked for a tile.
      const seen = new Promise<boolean>((done) => {
        const late = setTimeout(() => done(false), 20000);
        made.on('sourcedata', (e) => {
          if (e.sourceId?.startsWith('satellite-') && e.tile && made.isSourceLoaded(e.sourceId)) (clearTimeout(late), done(true));
        });
      });
      putSatellite(m, true);
      if (!(await seen)) throw new Error('The satellite picture did not load');
    }
    return await shoot(m, box, o.long);
  } finally {
    m?.remove();
    holder.remove();
  }
}
