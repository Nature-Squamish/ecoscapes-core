// In short: A story card that is a panorama, not a map (pano:). The map's camera
// flies to where the drone was -- its spot, its height, the way the photo
// faces, the same field of view, the ground at its true height -- holds
// there a moment, then dissolves into the photo itself, which can be looked
// around. The map follows the photo underneath, so a slider can bring the
// card's own map back through the photo (the data over the real view), and
// leaving fades back into the map wherever you were looking.
//
// The two views agree because both are cameras at the same place pointing
// the same way: the post's `north` turns the sphere so the viewer's yaw is a
// compass bearing (site/components/Panorama.astro), which is the map's
// bearing; a pitch above or below level is the map's pitch less 90; and
// both are given the same vertical field of view. What can't agree -- trees
// and buildings the map doesn't have, the 30 m ground up close -- is what the
// dissolve is for. The far ridgelines are what line up.
//
// Smooth by keeping the heavy work out of the flight: the photo is loaded
// and handed to its viewer a card early (prepare), the ground's height and
// the ground's height is eased frame by frame with the flight rather than
// switched, and the camera's end is worked out before it sets off, on the
// ground it will end with, so it lands without a jump. The field of view
// can't change in the flight (MapLibre's flight puts back the one it set
// off with, every frame), so it's widened to the photo's once there, the
// camera held at the drone: the lens opening out, not a lurch.
import type { Map as MapLibre } from 'maplibre-gl';

/** A post's panorama, as the page has it (HomePage.astro's panos): its photo,
 *  where it was taken (and how high, above sea level, where the drone's own
 *  data says), where north sits on it, and the way it opens facing. */
export type PanoSpot = { src: string; lng: number; lat: number; alt?: number; north: number; yaw: number; pitch: number };
/** Vertical field of view, in degrees, both views share on arrival. */
export const PANO_FOV = 60;
/** The map's steepest tilt on a panorama: past level (90), so it can look
 *  up a little, which MapLibre allows with the view's centre not held to the
 *  ground. The photo is held to the same, so the map can always follow it:
 *  from straight down to 10 degrees above the horizon. */
const MAP_PITCH = 100;
const LOOK_UP = MAP_PITCH - 90, LOOK_DOWN = -89;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const smooth = (t: number) => t * t * (3 - 2 * t);
const NO_PAD = { top: 0, bottom: 0, left: 0, right: 0 };

type Opts = {
  map: MapLibre;
  /** Where the photo goes: over the map, under the words. */
  el: HTMLElement;
  /** The reader's slider between the photo and the map behind it. */
  mix: HTMLElement;
  /** The ground's usual exaggeration, put back on leaving. */
  exaggeration: number;
  reduce: boolean;
};

export function panoStage({ map, el, mix, exaggeration, reduce }: Opts) {
  /** The flight in, the moment held on the map, the dissolve, and the fade
   *  back out. */
  const HOLD = reduce ? 0 : 300, WIDEN = reduce ? 0 : 900, DISSOLVE = reduce ? 0 : 1600, OUT = reduce ? 0 : 1400;
  /** The flight in: as the story's other flights (portal/story-page.ts),
   *  longer the further it zooms, 3s for a short hop, at most 6s. */
  const flyFor = (zoom: number) => (reduce ? 0 : Math.min(6000, 3000 + 500 * Math.max(0, Math.abs(zoom - map.getZoom()) - 2)));
  const baseFov = map.getVerticalFieldOfView();
  // The photo's viewer, made once and given each panorama in turn.
  let viewer: any = null, loaded = '', making: Promise<any> | null = null, queue: Promise<unknown> = Promise.resolve();
  /** The card being shown: its spot and the story's height (if it gives
   *  one), whether the photo is up, and a count to drop stale steps. */
  let spot: PanoSpot | null = null, height: number | undefined, on = false, token = 0;
  /** The tuning panel's nudges (?aim), and how much of the photo shows (the
   *  reader's slider: 1 the photo, 0 the map). */
  const tune = { east: 0, south: 0, height: 0, north: 0, tilt: 0, fov: PANO_FOV };
  let photo = 1;
  /** When the photo's last fade-out ends (performance.now()). */
  let fadedAt = 0;

  // The reader looking round the photo (dragged, or zoomed) counts as moving
  // the map does: the player waits, and doesn't go on to the next card.
  const moved = () => on && dispatchEvent(new Event('story:moved'));
  let pressed: [number, number] | null = null;
  el.addEventListener('pointerdown', (e) => (pressed = [e.clientX, e.clientY]), true);
  addEventListener('pointerup', () => (pressed = null), true);
  addEventListener('pointercancel', () => (pressed = null), true);
  el.addEventListener('pointermove', (e) => {
    if (pressed && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 6) (pressed = null), moved();
  }, true);
  el.addEventListener('wheel', moved, { capture: true, passive: true });

  // ---- The photo's viewer ------------------------------------------------
  /** How long a panorama has to load before it's given up on, in ms. */
  const PANO_WAIT = 20000;
  const timed = <T>(job: Promise<T>) =>
    Promise.race([job, new Promise<never>((_, no) => setTimeout(() => no(new Error('Panorama took too long')), PANO_WAIT))]);
  /** The viewer, with this panorama in it, its photo loaded. One at a time:
   *  a second asked for waits for the first. */
  function viewerFor(p: PanoSpot): Promise<any> {
    const next = queue.then(async () => {
      if (!viewer) {
        making ??= (async () => {
          const [{ Viewer }] = await Promise.all([import('@photo-sphere-viewer/core'), import('@photo-sphere-viewer/core/index.css')]);
          // Laid out (unseen) so it can size itself.
          el.hidden = false;
          viewer = new Viewer({
            container: el,
            panorama: p.src,
            navbar: false,
            loadingTxt: '',
            mousewheel: false,
            touchmoveTwoFingers: false,
            moveSpeed: 1.1,
            minFov: 30,
            maxFov: 100,
            defaultYaw: rad(p.yaw),
            defaultPitch: rad(p.pitch),
            defaultZoomLvl: 50,
            sphereCorrection: { pan: rad(p.north) },
          });
          // Loaded, or given up on: a photo that won't come (gone, or the
          // signal lost) mustn't hold every panorama after it in the queue.
          await timed(
            new Promise<void>((ok, no) => {
              viewer.addEventListener('panorama-loaded', () => ok(), { once: true });
              viewer.addEventListener('panorama-error', (e: any) => no(e.error ?? new Error(`Panorama ${p.src}`)), { once: true });
            }),
          );
          // Held to what the map can show, so the map behind it can follow.
          viewer.addEventListener('before-rotate', (e: any) => (e.position.pitch = Math.max(rad(LOOK_DOWN), Math.min(rad(LOOK_UP), e.position.pitch))));
          loaded = p.src;
          // Looking round the photo, the map looks round with it underneath.
          viewer.addEventListener('position-updated', () => on && follow());
          viewer.addEventListener('zoom-updated', () => on && follow());
        })().catch((err) => {
          // Started again next time, from nothing.
          viewer?.destroy();
          viewer = null;
          making = null;
          loaded = '';
          throw err;
        });
        await making;
      } else if (loaded !== p.src) {
        el.hidden = false;
        loaded = '';
        await timed(viewer.setPanorama(p.src, { showLoader: false, transition: false, position: { yaw: rad(p.yaw), pitch: rad(p.pitch) }, sphereCorrection: { pan: rad(p.north) } }));
        loaded = p.src;
      }
      return viewer;
    });
    queue = next.catch(() => {});
    return next;
  }
  /** A panorama made ready ahead, while another card is up and the map is
   *  still: its photo fetched, decoded and given to the viewer now, so none
   *  of that lands in the middle of the flight to it. */
  function prepare(p: PanoSpot) {
    if (spot || loaded === p.src) return;
    // The photo before still fading out: readied once it's gone, rather than
    // the fade cut short and the new picture swapped in under it.
    const fading = fadedAt - performance.now();
    if (fading > 0) return void setTimeout(() => prepare(p), fading + 20);
    el.style.transition = 'none';
    el.style.opacity = '0';
    // Put away after, loaded or not: left up, unseen, it would sit over the
    // map and take its clicks and drags.
    const away = () => !spot && (el.hidden = true);
    viewerFor(p).then(away, away);
  }

  // ---- The map's camera at the drone ---------------------------------------
  /** The ground's height under the spot (0 if its elevation isn't in yet). */
  const groundAt = (p: PanoSpot) => map.queryTerrainElevation([p.lng, p.lat]) ?? 0;
  /** Metres above sea level: the drone's own (its photos' data), else the
   *  story's height over the ground (100 m if neither says). */
  const altitude = (p: PanoSpot) => (height === undefined && p.alt !== undefined ? p.alt : groundAt(p) + (height ?? 100)) + tune.height;
  /** The map's camera standing where the drone was, looking where the photo
   *  looks (a compass bearing, degrees above or below level). */
  const cameraAt = (p: PanoSpot, yaw: number, pitch: number) =>
    map.calculateCameraOptionsFromCameraLngLatAltRotation(spotOf(p), altitude(p), yaw, Math.max(0, Math.min(MAP_PITCH, 90 + pitch + tune.tilt)));
  /** Where the drone was, moved by the tuning panel's metres east and south. */
  const spotOf = (p: PanoSpot): [number, number] => [p.lng + tune.east / (111320 * Math.cos(rad(p.lat))), p.lat - tune.south / 111320];
  /** The ground's exaggeration, set in place: read by the map every frame,
   *  so it can be eased (setTerrain rebuilds the ground, so it jumps). */
  const ground = (x: number) => {
    const t = (map as any).terrain;
    if (t) (t.exaggeration = x), map.triggerRepaint();
  };
  const groundNow = () => (map as any).terrain?.exaggeration ?? exaggeration;
  /** The camera at the drone as it will be once there: worked out with the
   *  true ground, then the ground put back. */
  function endCamera(p: PanoSpot) {
    const ex = groundNow();
    ground(1);
    const cam = cameraAt(p, p.yaw, p.pitch);
    ground(ex);
    return cam;
  }
  /** The field of view eased to `fov` over `ms` with the camera held at the
   *  drone each frame: widened to the photo's once landed, and back to the
   *  map's own before flying off (in a flight it can't change). */
  function lens(p: PanoSpot, fov: number, ms: number) {
    cancelAnimationFrame(easing);
    const from = map.getVerticalFieldOfView(), t0 = performance.now();
    // Facing the way it is now (where the reader has looked round to).
    const yaw = map.getBearing(), pitch = map.getPitch() - 90 - tune.tilt;
    return new Promise<void>((done) => {
      const step = (now: number) => {
        const t = ms ? smooth(Math.min(1, (now - t0) / ms)) : 1;
        map.setVerticalFieldOfView(from + (fov - from) * t);
        map.jumpTo({ ...cameraAt(p, yaw, pitch), padding: NO_PAD });
        if (t < 1) easing = requestAnimationFrame(step);
        else done();
      };
      easing = requestAnimationFrame(step);
    });
  }
  /** The ground's height and the field of view eased together to `to` over
   *  `ms`, alongside whatever the camera is doing. */
  let easing = 0;
  function ease(to: { ground: number; fov: number }, ms: number) {
    cancelAnimationFrame(easing);
    const from = { ground: groundNow(), fov: map.getVerticalFieldOfView() }, t0 = performance.now();
    const step = (now: number) => {
      const t = ms ? smooth(Math.min(1, (now - t0) / ms)) : 1;
      ground(from.ground + (to.ground - from.ground) * t);
      map.setVerticalFieldOfView(from.fov + (to.fov - from.fov) * t);
      if (t < 1) easing = requestAnimationFrame(step);
    };
    easing = requestAnimationFrame(step);
  }
  /** The map put where the photo is looking now. */
  function follow() {
    if (!spot || !viewer) return;
    const pos = viewer.getPosition();
    map.setVerticalFieldOfView(viewer.state.vFov);
    map.jumpTo({ ...cameraAt(spot, (deg(pos.yaw) + 360) % 360, deg(pos.pitch)), padding: NO_PAD });
  }

  // ---- Showing it ----------------------------------------------------------
  /** The photo shown (as much of it as the slider says) or not, over `ms`. */
  function show(yes: boolean, ms: number) {
    el.hidden = false;
    el.style.transition = `opacity ${ms}ms ease-in-out`;
    el.style.opacity = yes ? String(photo) : '0';
    el.classList.toggle('live', yes);
    mix.hidden = !yes;
  }
  const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  /** The flight over: its time up and the camera still. (Not just the next
   *  moveend: easing the field of view fires one every frame.) */
  async function landed(ms: number) {
    await wait(ms);
    while (map.isMoving()) await new Promise<void>((ok) => map.once('moveend', () => ok()));
  }

  /** A panorama card come to: the flight to the drone, a moment held on the
   *  map there, then the dissolve into the photo. */
  async function enter(p: PanoSpot, h: number | undefined, fast: boolean, covered?: () => void) {
    const me = ++token;
    spot = p;
    height = h;
    on = false;
    tune.east = tune.south = tune.height = tune.north = tune.tilt = 0;
    tune.fov = PANO_FOV;
    photo = 1;
    el.classList.remove('live');
    el.style.transition = 'none';
    el.style.opacity = '0';
    const ready = viewerFor(p);
    // The camera stood in the air where the drone was: the view's centre not
    // held to the ground (held, it's set back on the ground as the flight
    // ends or the ground's detail comes in, and the camera lurches), and the
    // map able to tilt past level. Held again once the story flies on.
    map.setCenterClampedToGround(false);
    map.setMaxPitch(MAP_PITCH);
    const cam = endCamera(p);
    const fly = fast ? 0 : flyFor(cam.zoom ?? map.getZoom());
    ease({ ground: 1, fov: map.getVerticalFieldOfView() }, fly);
    map.flyTo({ ...cam, padding: NO_PAD, duration: fly, essential: false, curve: 1.2 });
    await landed(fly);
    if (me !== token) return;
    // (A story height, over the ground, is surer now the ground is in close:
    // the camera is put at it as the lens widens.)
    await lens(p, PANO_FOV, fast ? 0 : WIDEN);
    if (me !== token) return;
    // There, on the map, a moment before the photo (and the photo in hand).
    let vw: any;
    try {
      vw = await Promise.all([ready, wait(fast ? 0 : HOLD)]).then(([v]) => v);
    } catch (err) {
      // No photo: the card stays on the map at the drone's spot, with its
      // own map put on, rather than an empty view waiting for ever.
      console.warn(err);
      if (me !== token) return;
      el.hidden = true;
      covered?.();
      return;
    }
    if (me !== token) return;
    vw.rotate({ yaw: rad(p.yaw), pitch: rad(Math.max(LOOK_DOWN, Math.min(LOOK_UP, p.pitch))) });
    vw.zoom(vw.dataHelper.fovToZoomLevel(PANO_FOV));
    // The slider to the photo end before it shows (set after, it cut the
    // dissolve short to the slider's own quick fade: the photo jumped in).
    setMix(1);
    on = true;
    show(true, fast ? 0 : DISSOLVE);
    panel?.update();
    // The photo over all of it now: the card's own map put on behind it
    // (heavy, low and looking out to the horizon, but out of sight).
    await wait(fast ? 0 : DISSOLVE);
    if (me === token) covered?.();
  }
  /** Off the panorama: the photo fades back into the map (where it was
   *  looking), then `then` -- the next flight -- with the ground and the view
   *  eased back as it goes. */
  function leave(then: () => void) {
    if (!spot) return then();
    const me = ++token, was = spot;
    on = false;
    spot = null;
    show(false, OUT);
    fadedAt = performance.now() + OUT;
    panel?.update();
    setTimeout(() => {
      if (me !== token) return;
      el.hidden = true;
      // The lens back to the map's own, still at the drone, then the flight
      // on with the ground eased back as it goes. (The steepest tilt goes
      // back once that flight has landed, the camera brought down within
      // it: put back now, it would snap.)
      void lens(was, baseFov, reduce ? 0 : WIDEN * 0.7).then(() => {
        if (me !== token) return;
        ease({ ground: exaggeration, fov: baseFov }, reduce ? 0 : 1600);
        then();
      });
    }, OUT);
  }

  // ---- The reader's slider: the photo, or the map behind it -------------------
  const range = mix.querySelector<HTMLInputElement>('input')!;
  /** How much of the photo shows, 1 to 0; the slider runs the other way,
   *  Photo at its left end and Map at its right. */
  function setMix(v: number) {
    photo = v;
    range.value = String(Math.round((1 - v) * 100));
    if (on) (el.style.transition = 'opacity 0.15s'), (el.style.opacity = String(photo));
  }
  range.addEventListener('input', () => setMix(1 - Number(range.value) / 100));
  // The words at its ends set it there too.
  mix.addEventListener('click', (e) => {
    const end = (e.target as HTMLElement).closest<HTMLElement>('[data-mix]');
    if (end) (el.style.transition = 'opacity 0.6s'), setMix(Number(end.dataset.mix)), (el.style.opacity = String(photo));
  });

  // ---- Tuning: lining the photo up with the map (?aim) ---------------------
  // Where the map's camera stands (moved east, south and up), which way is
  // north on the photo, and a tilt for a horizon stitched not quite level,
  // with the reader's slider to see through, so the ridgelines can be
  // matched by eye; what to write in the post read off underneath. Zoom
  // moves both views together -- they must share a field of view to agree --
  // so it doesn't line anything up; it's for a closer look while matching.
  let panel: { update: () => void } | null = null;
  if (new URLSearchParams(location.search).has('aim')) {
    const box = document.createElement('div');
    box.className = 'pano-tune';
    box.innerHTML =
      '<b>Line up the panorama</b>' +
      '<label>East <input type="range" data-t="east" min="-150" max="150" step="1"><span></span></label>' +
      '<label>South <input type="range" data-t="south" min="-150" max="150" step="1"><span></span></label>' +
      '<label>Height <input type="range" data-t="height" min="-150" max="300" step="1"><span></span></label>' +
      '<label>North <input type="range" data-t="north" min="-20" max="20" step="0.1"><span></span></label>' +
      '<label>Tilt <input type="range" data-t="tilt" min="-5" max="5" step="0.1"><span></span></label>' +
      '<label>Zoom (both) <input type="range" data-t="fov" min="30" max="100" step="1"><span></span></label>' +
      '<pre></pre>';
    document.body.append(box);
    const read = () => {
      if (!spot) return;
      const asl = altitude(spot), agl = asl - groundAt(spot);
      const [lng, lat] = spotOf(spot);
      box.querySelector('pre')!.textContent =
        `${Math.round(agl)} m above the ground here\nIn the post (pano:):\n  north: ${(spot.north + tune.north).toFixed(1)}\n  drone: { lat: ${lat.toFixed(6)}, lng: ${lng.toFixed(6)}, altitude: ${asl.toFixed(1)} }` +
        (tune.tilt ? `\nTilted ${tune.tilt > 0 ? '+' : ''}${tune.tilt.toFixed(1)}° (the photo's horizon isn't level)` : '');
    };
    const sign = (x: number, d = 0) => `${x >= 0 ? '+' : ''}${x.toFixed(d)}`;
    const label = (k: keyof typeof tune) =>
      k === 'fov' ? `${tune.fov}°` : k === 'north' || k === 'tilt' ? `${sign(tune[k], 1)}°` : `${sign(tune[k])} m`;
    box.addEventListener('input', (e) => {
      const i = e.target as HTMLInputElement, k = i.dataset.t as keyof typeof tune;
      tune[k] = Number(i.value);
      i.nextElementSibling!.textContent = label(k);
      if (!spot || !viewer || !on) return;
      if (k === 'north') viewer.setOption('sphereCorrection', { pan: rad(spot.north + tune.north) });
      if (k === 'fov') viewer.zoom(viewer.dataHelper.fovToZoomLevel(tune.fov));
      follow();
      read();
    });
    panel = {
      update() {
        box.hidden = !spot;
        for (const i of box.querySelectorAll<HTMLInputElement>('input')) {
          const k = i.dataset.t as keyof typeof tune;
          i.value = String(tune[k]);
          i.nextElementSibling!.textContent = label(k);
        }
        read();
      },
    };
    panel.update();
  }

  /** The viewer let go -- its GL context, its photo on the GPU (tens of MB)
   *  and its own drawing loop, which runs every frame while it lives --
   *  when no panorama is near. Made again from nothing the next time one
   *  is. In the queue, so it never pulls a viewer from under one loading. */
  function destroy() {
    queue = queue.then(() => {
      if (spot || !viewer) return;
      try {
        viewer.destroy();
      } catch {}
      viewer = null;
      making = null;
      loaded = '';
      el.hidden = true;
    });
  }
  return { enter, leave, prepare, destroy, active: () => !!spot, showing: (p: PanoSpot) => spot === p, OUT };
}
