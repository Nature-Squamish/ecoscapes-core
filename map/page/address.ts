// In short: Reads the page's address (which layers, what view), makes the map, and writes the address back as things change.
/** The Map's page, part 3 of 19: the address, and the map itself.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { fewer, looks, only, panLimit } from './colours';
import * as maplibregl from 'maplibre-gl';
import { studyStyle } from '../../shared/lib/study-style';
import { abs } from '../../shared/lib/save';
import { PALETTES, splitLook } from '../../shared/lib/palettes';
import { config, el, embed, type LngLat } from './setup';
import { trackError } from '../../shared/lib/track';

// ---- The address ---------------------------------------------------------
// Plain version: The web address remembers what you've got on screen (layers,
// opacity, where you're looking), so sending the link shows someone else the
// same map.
// The map as it is, kept in the address after the #, so a link opens it the
// same: the layers on, any opacity moved off its own, the layers showing
// fewer colours, the view (centre, zoom, then turn and tilt if any), and the
// Summary if it's open (summary=, page/area.ts).
//   /map/#layers=a,b&opacity=a:0.6&fewer=a&boundaries=study-area&view=-123.15,49.7,11.2,30,55
// A link is anyone's to write: an id the map does not have is dropped, and
// a number out of range is put back in it.
// The page writes its own address with replaceState, which fires no
// hashchange: one is a link pasted or followed into this tab, read afresh.
addEventListener('hashchange', () => location.reload());
export const shared = (() => {
  const q = new URLSearchParams(location.hash.slice(1));
  const ids = new Set(config.layers.map((l) => l.id));
  const list = (k: string) => (q.get(k) ?? '').split(',').filter(Boolean);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const opacity = new Map<string, number>();
  for (const pair of list('opacity')) {
    const [id, v] = pair.split(':');
    if (ids.has(id) && Number.isFinite(Number(v))) opacity.set(id, clamp(Number(v), 0, 1));
  }
  const v = list('view').map(Number);
  const view =
    v.length >= 3 && v.every(Number.isFinite)
      ? {
          center: [clamp(v[0], panLimit[0][0], panLimit[1][0]), clamp(v[1], panLimit[0][1], panLimit[1][1])] as LngLat,
          zoom: clamp(v[2], 0, 22),
          bearing: v[3] ?? 0,
          pitch: clamp(v[4] ?? 0, 0, 80),
        }
      : undefined;
  return {
    layers: q.has('layers') ? new Set(list('layers').filter((id) => ids.has(id))) : undefined,
    opacity,
    fewer: list('fewer').filter((id) => config.fewerColours[id]),
    // only=a:Snow%20%26%20ice|Barren -- the categories a layer shows alone.
    only: list('only')
      .map((p) => {
        const [id, ls = ''] = p.split(':');
        const labels = ls.split('|').filter(Boolean).flatMap((x) => { try { return [decodeURIComponent(x)]; } catch { return []; } });
        return [id, new Set(labels)] as const;
      })
      // Not a layer whose parts show together (together: true).
      .filter(([id, ls]) => ids.has(id) && ls.size && !config.layers.find((l) => l.id === id)?.stream?.together),
    // look=a:gold,b:distinct -- a layer in a theme, not its own colours.
    looks: list('look')
      .map((p) => p.split(':') as [string, string])
      .filter(([id, theme]) => ids.has(id) && theme && [...PALETTES.map((x) => x.id), 'distinct', 'bold', 'soft'].includes(splitLook(theme).id)),
    // boundaries=biosphere-region,study-area -- outlines added from the Map view panel, the top one last (checked against the portal's own in boundaries.ts).
    boundaries: list('boundaries'),
    // focus=biosphere/biosphere-boundary -- everything outside that boundary dimmed (checked against the portal's own in boundaries.ts).
    focus: q.get('focus') ?? '',
    // area=... -- whether the link is to an area someone drew (page/area.ts reads the area itself).
    area: !!q.get('area'),
    // bcolor=biosphere-region:ff8800 -- the colour picked for a boundary's outline.
    bcolor: list('bcolor').map((p) => p.split(':') as [string, string]).filter(([, c]) => /^[0-9a-f]{6}$/i.test(c ?? '')),
    // bline=biosphere-region:5:1 -- the width picked for a boundary's outline, and 1 if dashed.
    bline: list('bline').map((p) => p.split(':') as [string, string, string]).filter(([, w]) => Number(w) >= 0.5 && Number(w) <= 8),
    // bfill=biosphere-region:ff8800:0.3 -- the colour picked to fill a boundary, and how solid (0 for no fill).
    bfill: list('bfill').map((p) => p.split(':') as [string, string, string]).filter(([, c, a]) => /^[0-9a-f]{6}$/i.test(c ?? '') && Number(a) >= 0 && Number(a) <= 1),
    view,
  };
})();
for (const id of shared.fewer) fewer.add(id);
for (const [id, ls] of shared.only) only.set(id, ls);
for (const [id, theme] of shared.looks) looks.set(id, theme);

export const map = new maplibregl.Map({
  container: el,
  // A shared view opens flat and turns and tilts once loaded, so the 3D
  // ground rises with it (terrain.ts).
  ...(shared.view ? { center: shared.view.center, zoom: shared.view.zoom } : { bounds: config.bounds }),
  fitBoundsOptions: { padding: 20 },
  attributionControl: false,
  dragRotate: false,
  boxZoom: false,
  // Framed in an article, the wheel and one finger still scroll the article.
  cooperativeGestures: embed,
  // Drawn at twice the screen's pixels at most: a 3x phone would otherwise
  // draw nine times the map, every frame, for a sharpness nobody sees on a
  // map of 30 m pixels. Saving a picture raises it for the shot (save.ts).
  pixelRatio: Math.min(devicePixelRatio, 2),
  // Each source keeps at most this many tiles it isn't showing, GPU memory
  // and all. A layer switched off keeps its source (to come back at once),
  // and MapLibre's own allowance, several screens' worth a source, would
  // add up to hundreds of MB after a handful tried -- enough for an iPhone
  // to lose the map.
  maxTileCacheSize: 96,
  style: studyStyle({ basemap: abs(config.basemap), glyphs: abs(config.glyphs), limit: config.limit }),
});
/** The map held to panLimit, but zoomed out as far as shows the whole of it.
 *  (MapLibre's maxBounds stops where it fills the screen, so a wide screen
 *  never saw it top to bottom.) The site's header lies over the top of the
 *  map, so the fit is to what shows below it. On the axis with room to
 *  spare, it's centred. */
export const holdToLimit: maplibregl.TransformConstrainFunction = (center, zoom) => {
  const M = maplibregl.MercatorCoordinate;
  const a = M.fromLngLat(panLimit[0]), b = M.fromLngLat(panLimit[1]), at = M.fromLngLat(center);
  // The header's height, as portal/lib/wp-header.ts sets it; none framed.
  const nav = document.body.classList.contains('embed') ? 0 : parseFloat(document.documentElement.style.getPropertyValue('--nav-h')) || 0;
  const w = el.clientWidth || 1, h = (el.clientHeight || 1) - nav;
  // 512 px is the whole world at zoom 0; y runs southwards.
  const z = Math.max(zoom, Math.log2(Math.min(w / (b.x - a.x), h / (a.y - b.y)) / 512));
  const hold = (v: number, lo: number, hi: number, size: number) => {
    const half = size / (512 * 2 ** z) / 2;
    return hi - lo <= 2 * half ? (lo + hi) / 2 : Math.min(hi - half, Math.max(lo + half, v));
  };
  // The middle of what shows is half the header below the map's own middle.
  const drop = nav / 2 / (512 * 2 ** z);
  return { center: new M(hold(at.x, a.x, b.x, w), hold(at.y + drop, b.y, a.y, h) - drop).toLngLat(), zoom: z };
};
map.setTransformConstrain(holdToLimit);
// Counted (shared/lib/track.ts): what the map couldn't load or draw.
map.on('error', (e) => (console.error(e.error), trackError('map', e.error)));
// In dev only, the map to the console, for looking into what is drawn.
if (import.meta.env.DEV) (window as unknown as { __map: maplibregl.Map }).__map = map;
