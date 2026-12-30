// In short: Shaded hills on every map, and the ground actually rising when you tilt
// the map.
import type { Map as MlMap } from 'maplibre-gl';

/** The ground's shape, from one file of Mapterhorn elevation
 *  (shared/tools/extract-terrain.py): shaded relief on every map, and on /map/ and
 *  /data-sandbox/ the ground raised whenever the map is tilted.
 *
 *  Two sources on the one file, as MapLibre advises: the relief and the 3D
 *  mesh want their tiles at different zooms, and sharing a source would have
 *  each evict the other's. */

/** The base map and relief under every map, as the credits say them in words. */
export const BASEMAP_CREDIT = 'Base map © OpenStreetMap, Protomaps · Relief © Mapterhorn';
export const TERRAIN_ATTRIBUTION = '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>';

/** How much taller than life the 3D ground stands. The corridor's relief is
 *  dramatic already; a little more reads better from above at a slant. */
export const EXAGGERATION = 1.3;
const PITCH = 60;
/** How far over it can be tilted by hand: down near the ground, looking along
 *  the valleys rather than into them. (MapLibre's own limit is 85.) */
const MAX_PITCH = 80;

const dem = (url: string) =>
  ({ type: 'raster-dem', url: `pmtiles://${url}`, encoding: 'terrarium', tileSize: 512, attribution: TERRAIN_ATTRIBUTION }) as const;

/** Shaded relief over the land, under the water and everything after it --
 *  lakes and the sound stay flat, and every layer drawn later sits over the
 *  shading rather than being muddied by it. Call on 'load'. */
export function addRelief(map: MlMap, url: string, light = false) {
  map.addSource('relief', dem(url));
  const before = map.getLayersOrder().find((l) => l === 'water');
  map.addLayer(
    {
      id: 'relief',
      type: 'hillshade',
      source: 'relief',
      paint: {
        // Lit from the north-west, as relief is read.
        'hillshade-method': 'igor',
        'hillshade-exaggeration': 0.55,
        'hillshade-illumination-direction': 315,
        ...reliefColours(light),
      },
    },
    before,
  );
}

/** The relief's shading. By night, shadows down toward the ground's own
 *  near-black and highlights a faint lift: the mountains show without the
 *  dark map turning grey. By day, soft green-grey shadows and white sunlit
 *  slopes. */
export const reliefColours = (light: boolean) =>
  light
    ? { 'hillshade-shadow-color': 'rgba(52, 70, 60, 0.6)', 'hillshade-highlight-color': 'rgba(255, 255, 255, 0.55)', 'hillshade-accent-color': 'rgba(52, 70, 60, 0.35)' }
    : { 'hillshade-shadow-color': 'rgba(2, 5, 4, 0.85)', 'hillshade-highlight-color': 'rgba(214, 232, 222, 0.16)', 'hillshade-accent-color': 'rgba(2, 5, 4, 0.5)' };

/** Below this pitch the map counts as flat: the ground goes up as a tilt
 *  passes it, and comes down as a levelling map falls through it -- in the
 *  middle of the move either way (see tilting). A map left tilted less than
 *  this settles back to level. */
const LEVEL = 3;

/** One map, flat or tilted, with nothing to switch between them: tilting it
 *  by hand -- a right- or ctrl-drag with a mouse, two fingers up or down the
 *  screen on a touch one -- raises the ground into 3D as it goes, and bringing
 *  it back level lays it flat and north-up again, as it always was.
 *
 *  The 3D button and the tilt slider that slides out of it are shortcuts to
 *  the same thing, and follow the map however it got there: the button is lit
 *  whenever the map is tilted, and a tap on it levels it; unlit, a tap tilts
 *  it over. Turning with two fingers only while tilted, so a pinch on the flat
 *  map never twists it. */
export function tilting(map: MlMap, url: string, button: HTMLElement, tilt: HTMLElement) {
  const input = tilt.querySelector('input')!;
  let raised = false;
  /** Kept up while level (hold): the 3D ground seen from straight above. */
  let held = false;
  /** Brought level by the tilt slider: still 3D, at no tilt, until the map
   *  is tilted again or the 3D button pressed. */
  let kept = false;

  const show = (on: boolean) => {
    button.setAttribute('aria-pressed', String(on));
    tilt.classList.toggle('open', on);
    tilt.setAttribute('aria-hidden', String(!on));
    input.tabIndex = on ? 0 : -1;
  };

  // The ground up the moment the map leaves level, so it rises with the tilt
  // rather than arriving at the end of it.
  const raise = () => {
    if (raised) return;
    // Throws before the map has loaded: not raised then, so it can be asked for again.
    if (!map.getSource('terrain')) map.addSource('terrain', dem(url));
    raised = true;
    map.setTerrain({ source: 'terrain', exaggeration: EXAGGERATION });
    map.touchZoomRotate.enableRotation();
    show(true);
  };
  // ...and down once it is level again: kept up until then, so it lowers with
  // the camera rather than dropping out from under it.
  const lower = () => {
    if (!raised || held || kept) return;
    raised = false;
    map.setTerrain(null);
    map.touchZoomRotate.disableRotation();
    show(false);
  };

  map.setMaxPitch(MAX_PITCH);
  map.dragRotate.enable();
  map.touchPitch.enable();
  map.keyboard.enableRotation();
  map.touchZoomRotate.disableRotation();

  // Up and down in the middle of a move, never at rest: with the ground
  // raised, high ground sits a few pixels off where the flat map draws it,
  // and that shift is only seen as a jump when nothing else is moving.
  let last = 0;
  map.on('pitch', () => {
    const p = map.getPitch();
    if (p > LEVEL) {
      kept = false;
      raise();
    } else if (p < last) lower();
    last = p;
    if (document.activeElement !== input) input.value = String(Math.round(p));
  });
  /** The middle button held (below): each step of it ends a move, and the
   *  map is only settled once it is let go. */
  let wheeling = false;
  const settle = () => {
    if (wheeling || kept || map.getPitch() > LEVEL) return;
    // Near enough level, or turned while flat (a mouse drag turns as it
    // tilts): eased onto level and north.
    if (map.getPitch() !== 0 || map.getBearing() !== 0) map.easeTo({ pitch: 0, bearing: 0, duration: 400 });
    else lower();
  };
  // (Not between the steps of a story's flyover: it isn't there yet.)
  map.on('moveend', (e) => (e as { flyover?: true }).flyover || settle());

  // The wheel held down and dragged turns and tilts as a right-drag does
  // (MapLibre's own rates: 0.8 degrees a pixel across, 0.5 up and down).
  // MapLibre leaves the middle button alone, and the browser would scroll.
  const canvas = map.getCanvasContainer();
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    wheeling = true;
    const x0 = e.clientX, y0 = e.clientY, b0 = map.getBearing(), p0 = map.getPitch();
    const move = (m: MouseEvent) =>
      map.jumpTo({
        bearing: b0 + (m.clientX - x0) * 0.8,
        pitch: Math.min(MAX_PITCH, Math.max(0, p0 - (m.clientY - y0) * 0.5)),
      });
    // Let go -- or the window lost (the button let go over another window,
    // or the tab changed), when no mouseup will ever come.
    const up = (u?: MouseEvent) => {
      if (u && u.button !== 1) return;
      removeEventListener('mousemove', move);
      removeEventListener('mouseup', up);
      removeEventListener('blur', lost);
      wheeling = false;
      settle();
    };
    const lost = () => up();
    addEventListener('mousemove', move);
    addEventListener('mouseup', up);
    addEventListener('blur', lost);
  });

  button.addEventListener('click', () => {
    kept = false;
    // The tilt raises the ground as it goes, as a hand's would.
    if (raised) map.easeTo({ pitch: 0, bearing: 0, duration: 700 });
    else map.easeTo({ pitch: PITCH, duration: 900 });
  });
  input.addEventListener('input', () => {
    const p = Number(input.value);
    // Slid down to level, the ground stays up: 3D seen from straight above.
    if (p <= LEVEL) kept = true;
    map.setPitch(p);
  });

  return {
    /** The ground kept raised however level the map goes -- for a picture
     *  of the 3D ground from straight above, which reads better than the flat
     *  map -- or, false, back to following the tilt. Set before levelling. */
    hold(on: boolean) {
      held = on;
      if (on) raise();
      else if (map.getPitch() <= LEVEL) lower();
    },
  };
}

/** The sky and haze a tilted view looks out into: the ground's own dark at
 *  the top, a little green at the horizon, and the far hills fading into it.
 *  Nothing shows while the map is flat. */
export function addSky(map: MlMap) {
  map.setSky({
    'sky-color': '#0b100e',
    'horizon-color': '#1f2b25',
    'fog-color': '#0b100e',
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.7,
    'fog-ground-blend': 0.35,
    'atmosphere-blend': 0,
  });
}
