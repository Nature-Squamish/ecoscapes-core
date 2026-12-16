// In short: An area drawn on a story's map in place of a pin: its outline
// and a light fill in the card's colour, and its label (small, or set as a
// big bold heading) at its middle or where it's placed. Drawn over the map
// as it moves, as the pins and the closer looks' lines are. In the
// director, drawn there too: a box dragged out, or a shape clicked corner by
// corner, its corners and its label dragged after, each change told back.
import type * as maplibregl from 'maplibre-gl';
import type { Area } from './parse';
import { BOUNDARIES } from './boundaries';

type P = [number, number];
/** How it's being drawn: a box dragged out, a shape clicked corner by corner,
 *  the label put where the map's clicked, or just its corners and label
 *  dragged (edit). Null: not being drawn. */
export type AreaHow = 'box' | 'shape' | 'label' | 'edit' | null;
/** Told back as it's drawn: its corners or its label's place, `done` once let go. */
export type AreaChange = { area?: P[]; also?: P[][]; labelAt?: P; done: boolean };

const NS = 'http://www.w3.org/2000/svg';
const r5 = (x: number) => Number(x.toFixed(5));
/** The middle of an area: its corners' average (near enough for a label or a line to it). */
export const areaCentre = (pts: P[]): P => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
/** Where a line to an area goes, and its label if it's not placed: the
 *  middle of its corners, or a boundary's own spot inside it. */
export const areaSpot = (a: Area): P | null => (a.area ? areaCentre(a.area) : (a.spot ?? null));
/** Its outlines: its corners, or a boundary's every part. */
const ringsOf = (a: Area | null): P[][] => (a?.area ? [a.area, ...(a.also ?? [])] : (a?.rings ?? []));
/** An area's corners as an area: line writes them (geojson-ring.ts, which has no map in it). */
export { areaText } from './geojson-ring';

export function areaOverlay(map: maplibregl.Map, tell?: (m: AreaChange) => void) {
  const box = map.getContainer();
  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('story-area');
  const shape = document.createElementNS(NS, 'path');
  const band = document.createElementNS(NS, 'polyline');
  band.classList.add('band');
  svg.append(shape, band);
  const label = document.createElement('div');
  label.className = 'story-area-label';
  const handles = document.createElement('div');
  handles.className = 'story-area-handles';
  box.append(svg, label, handles);

  /** The area the story shows here, and the one being drawn (the same, changed as it goes). */
  let shown: Area | null = null, drawn: Area | null = null;
  let how: AreaHow = null;
  /** A shape's corners so far, a box's first corner, and where the mouse is. */
  let clicks: P[] = [], from: { x: number; y: number } | null = null, hover: { x: number; y: number } | null = null;
  const now = () => (how ? drawn : shown);
  const xy = (p: P) => map.project(p);
  const ll = (x: number, y: number): P => {
    const l = map.unproject([x, y]);
    return [r5(l.lng), r5(l.lat)];
  };
  const at = (e: { clientX: number; clientY: number }) => {
    const r = box.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  let frame = 0;
  function draw() {
    frame = 0;
    const a = now();
    const pts = a?.area ?? [];
    const rings = ringsOf(a);
    shape.setAttribute('d', rings.map((r) => 'M' + r.map((p) => { const q = xy(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join('L') + 'Z').join(''));
    // A shape being clicked out: its corners so far and on to the mouse; a box: its outline to the mouse.
    let b = '';
    if (how === 'shape' && clicks.length) b = [...clicks.map(xy), ...(hover ? [hover] : [])].map((q) => `${q.x},${q.y}`).join(' ');
    if (how === 'box' && from && hover) b = [[from.x, from.y], [hover.x, from.y], [hover.x, hover.y], [from.x, hover.y], [from.x, from.y]].map((q) => q.join(',')).join(' ');
    band.setAttribute('points', b);
    svg.classList.toggle('on', !!rings.length || !!b);
    const spot = a?.labelAt ?? (a ? areaSpot(a) : null);
    label.hidden = !a?.label || !spot || !rings.length;
    if (!label.hidden) {
      const q = xy(spot!);
      label.textContent = a!.label!;
      label.classList.toggle('heading', a!.labelStyle === 'heading');
      label.style.transform = `translate(${q.x}px, ${q.y}px) translate(-50%, -50%)`;
    }
    label.classList.toggle('editing', !!how);
    // Its corners to drag, while it's being drawn.
    const corners = how && how !== 'box' && how !== 'shape' ? pts : [];
    while (handles.children.length > corners.length) handles.lastElementChild!.remove();
    while (handles.children.length < corners.length) handles.append(handle(handles.children.length));
    corners.forEach((p, k) => {
      const q = xy(p);
      (handles.children[k] as HTMLElement).style.transform = `translate(${q.x}px, ${q.y}px)`;
    });
  }
  const soon = () => frame || (frame = requestAnimationFrame(draw));
  map.on('move', () => (shown || how) && soon());
  addEventListener('resize', soon);

  /** The map held still (its panning off) while something's dragged or a box
   *  drawn, and let go as it was. */
  let panWas: boolean | null = null, zoomWas: boolean | null = null;
  function holdMap(on: boolean) {
    if (on && panWas === null) (panWas = map.dragPan.isEnabled()), map.dragPan.disable();
    if (!on && panWas !== null) (panWas && map.dragPan.enable(), (panWas = null));
  }
  /** A corner to drag. */
  function handle(k: number) {
    const el = document.createElement('div');
    el.className = 'corner';
    drag(el, (p, done) => {
      if (!drawn?.area) return;
      drawn.area = drawn.area.map((q, j) => (j === k ? p : q));
      tell?.({ area: drawn.area, also: drawn.also, done });
    });
    return el;
  }
  /** Something dragged about the map, the map held still meanwhile: each place told. */
  function drag(el: HTMLElement, moved: (p: P, done: boolean) => void) {
    for (const t of ['mousedown', 'touchstart', 'click', 'dblclick'] as const) el.addEventListener(t, (e) => how && e.stopPropagation());
    el.addEventListener('pointerdown', (e) => {
      if (!how) return;
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      el.classList.add('dragging');
      holdMap(true);
    });
    el.addEventListener('pointermove', (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const q = at(e);
      moved(ll(q.x, q.y), false);
      soon();
    });
    const up = (e: PointerEvent) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      el.releasePointerCapture(e.pointerId);
      el.classList.remove('dragging');
      holdMap(false);
      const q = at(e);
      moved(ll(q.x, q.y), true);
      soon();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  drag(label, (p, done) => {
    if (!drawn) return;
    drawn.labelAt = p;
    tell?.({ labelAt: p, done });
  });

  // A box: pressed, dragged out and let go, the map held still.
  const canvas = map.getCanvasContainer();
  canvas.addEventListener('pointerdown', (e) => {
    if (how !== 'box') return;
    e.preventDefault();
    e.stopPropagation();
    canvas.setPointerCapture(e.pointerId);
    from = hover = at(e);
  }, true);
  canvas.addEventListener('pointermove', (e) => {
    if (how !== 'box' && how !== 'shape') return;
    hover = at(e);
    soon();
  }, true);
  canvas.addEventListener('pointerup', (e) => {
    if (how !== 'box' || !from) return;
    canvas.releasePointerCapture(e.pointerId);
    const to = at(e);
    const f = from;
    from = null;
    // A click, not a drag: nothing drawn.
    if (Math.abs(to.x - f.x) < 6 || Math.abs(to.y - f.y) < 6) return soon();
    finish([ll(f.x, f.y), ll(to.x, f.y), ll(to.x, to.y), ll(f.x, to.y)]);
  }, true);
  // A shape: a click each corner, then on its first corner (or a double click) to close it.
  map.on('click', (e) => {
    if (how === 'label') {
      drawn = { ...drawn, labelAt: [r5(e.lngLat.lng), r5(e.lngLat.lat)] };
      tell?.({ labelAt: drawn.labelAt, done: true });
      return use('edit');
    }
    if (how !== 'shape') return;
    const p: P = [r5(e.lngLat.lng), r5(e.lngLat.lat)];
    const first = clicks[0] && xy(clicks[0]);
    if (clicks.length >= 3 && first && Math.hypot(first.x - e.point.x, first.y - e.point.y) < 14) return finish(clicks);
    clicks.push(p);
    soon();
  });
  map.on('dblclick', (e) => {
    if (how !== 'shape') return;
    e.preventDefault();
    // The double click's own two clicks each added a corner: one's enough.
    if (clicks.length >= 2 && clicks.at(-1)![0] === clicks.at(-2)![0] && clicks.at(-1)![1] === clicks.at(-2)![1]) clicks.pop();
    if (clicks.length >= 3) finish(clicks);
  });
  addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' && (how === 'box' || how === 'shape' || how === 'label')) (e.stopPropagation(), use(drawn?.area ? 'edit' : null));
  }, true);
  function finish(pts: P[]) {
    drawn = { ...drawn, area: pts, also: undefined, boundary: undefined, rings: undefined, spot: undefined };
    tell?.({ area: pts, done: true });
    use('edit');
  }
  /** Drawn a new way (or not at all). */
  function use(h: AreaHow) {
    how = h;
    clicks = [];
    from = hover = null;
    map.getCanvas().style.cursor = h === 'box' || h === 'shape' || h === 'label' ? 'crosshair' : '';
    if (h === 'shape' && zoomWas === null) (zoomWas = map.doubleClickZoom.isEnabled()), map.doubleClickZoom.disable();
    if (h !== 'shape' && zoomWas !== null) (zoomWas && map.doubleClickZoom.enable(), (zoomWas = null));
    holdMap(h === 'box');
    soon();
  }

  return {
    /** The area the story shows now (null: none). Its colour: the card's. */
    show(a: Area | null, colour?: string) {
      shown = a?.area || a?.rings ? a : null;
      const c = a?.areaColour ?? colour;
      if (c) box.style.setProperty('--area', c);
      box.style.setProperty('--area-fill', `${Math.round((a?.areaFill ?? 0.16) * 100)}%`);
      soon();
    },
    /** Drawn in the director: `a` as written, drawn `h` (null: done drawing). */
    edit(h: AreaHow, a: Area | null) {
      drawn = a ? { ...a } : {};
      // A boundary by name: its outlines, to place its label on.
      const b = drawn.boundary && !drawn.area ? BOUNDARIES[drawn.boundary] : undefined;
      if (b) Object.assign(drawn, { rings: b.rings, spot: b.spot });
      use(h);
    },
    /** The area as shown now, painted on a picture of the map: `k` the picture's pixels to one of the screen's, (ox, oy) the screen point at its corner. */
    paint(ctx: CanvasRenderingContext2D, k: number, ox: number, oy: number) {
      const rings = ringsOf(now());
      if (!rings.length) return;
      const css = getComputedStyle(box), colour = css.getPropertyValue('--area').trim() || '#fdd205', fill = parseFloat(css.getPropertyValue('--area-fill')) / 100;
      ctx.save();
      ctx.beginPath();
      for (const r of rings) r.forEach((p, i) => { const q = xy(p); (i ? ctx.lineTo : ctx.moveTo).call(ctx, (q.x - ox) * k, (q.y - oy) * k); }), ctx.closePath();
      ctx.globalAlpha = isNaN(fill) ? 0.16 : fill;
      ctx.fillStyle = colour;
      ctx.fill('evenodd');
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2.5 * k;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    },
    /** Whether it's being drawn: the map's clicks are for it. */
    drawing: () => !!how,
  };
}
