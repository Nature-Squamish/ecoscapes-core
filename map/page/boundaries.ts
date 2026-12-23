// In short: Boundaries added to the map from the Map view's Boundaries button (the
// fourth of its blob): a dialog like the layers' (shared/lib/layer-picker.ts)
// with a column for each folder the portal's boundaries are in
// (boundaries/<folder>/), ticked on and off. Each is drawn as an outline in the
// colour its .qlr gives it, else one of its own. What is on is kept in the
// address (boundaries=), so a shared link opens with them. Those ticked are
// listed in a column on the dialog's right in the order they're stacked: dragged
// to reorder, each with a button for its edge (bcolor=, bline=) and fill
// (bfill=) and one to take it off. The same dialog's Focus choice dims everything outside one boundary (focus=). The Clear button
// takes both off with the layers.
// Runs after this one: keep it the first import (see ./index.ts).
import './phone';
import * as maplibregl from 'maplibre-gl';
import { map } from './address';
import { config } from './setup';
import { boundaryColour, boundaryFill, boundaryFocus, boundaryKeys, boundaryLine, boundaryOn as on, writeAddress } from './colours';
import { shared } from './address';
import { renderLegend } from './legend';
import { say } from './here';
import { keepUnder, outlineOf } from '../lib/outlines';
import { openLayerPicker } from '../../shared/lib/layer-picker';
import { esc } from '../../shared/lib/save';

const COLOURS = ['#fdd205', '#6fd0c0', '#f08a6c', '#9bb7f0', '#d6a0e8', '#a8d86e'];
const button = document.getElementById('boundaries-btn') as HTMLButtonElement | null;
const list = config.boundaries;

if (button && list.length) {
  // From the address: the ones the portal has.
  for (const id of shared.boundaries) if (list.some((b) => b.id === id)) on.add(id);
  const style = (id: string) => list.find((b) => b.id === id)?.style;
  for (const [id, c] of shared.bcolor) if (list.some((b) => b.id === id)) boundaryColour.set(id, `#${c.toLowerCase()}`);
  const colour = (id: string) => boundaryColour.get(id) || style(id)?.color || COLOURS[list.findIndex((b) => b.id === id) % COLOURS.length];
  for (const [id, c, a] of shared.bfill) if (list.some((b) => b.id === id)) boundaryFill.set(id, { colour: `#${c.toLowerCase()}`, opacity: Number(a) });
  /** Its fill: the one picked, else its .qlr's, else none (its edge's colour, ready to be turned up). */
  const fill = (id: string) => {
    const st = style(id);
    return boundaryFill.get(id) ?? (st?.fill && st.fillOpacity > 0 ? { colour: st.fill, opacity: st.fillOpacity } : { colour: colour(id), opacity: 0 });
  };
  for (const [id, w, d] of shared.bline) if (list.some((b) => b.id === id)) boundaryLine.set(id, { width: Number(w), dashed: d === '1' });
  /** Its edge: the one picked, else as wide as its .qlr says (QGIS's millimetres, about 3 pixels each), else 2.5; solid. */
  const line = (id: string) => {
    const w = style(id)?.width;
    return boundaryLine.get(id) ?? { width: w ? Math.min(8, Math.max(1, w * 3)) : 2.5, dashed: false };
  };
  const DASH = [3, 2];
  boundaryKeys.list = () =>
    [...on].reverse().map((id) => ({ id, name: list.find((b) => b.id === id)!.name, edge: colour(id), dashed: line(id).dashed, fill: fill(id).colour, opacity: fill(id).opacity }));
  /** A change to them: kept in the address, and the legend's key brought up to date. */
  const changed = () => {
    writeAddress();
    renderLegend();
  };
  const layerId = (id: string) => `boundary-${id}`;

  /** Their outlines fetched, those not here yet: the ones that came, and any that didn't taken off again. */
  const bring = async (ids: string[]) => {
    const got = await Promise.allSettled(ids.map((id) => outlineOf(list.find((b) => b.id === id)!)));
    const lost = ids.filter((id, i) => got[i].status === 'rejected' && on.has(id));
    if (lost.length) {
      lost.forEach((id) => on.delete(id));
      changed();
      say(`Couldn't load ${lost.length > 1 ? `${lost.length} boundaries` : list.find((b) => b.id === lost[0])!.name}. Check your connection and add ${lost.length > 1 ? 'them' : 'it'} again.`);
    }
    return ids.filter((id, i) => got[i].status === 'fulfilled' && on.has(id));
  };
  const draw = (id: string) => {
    if (map.getLayer(layerId(id))) return;
    const b = list.find((x) => x.id === id)!;
    if (!b.shape) return;
    map.addSource(layerId(id), { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: b.shape } } as GeoJSON.Feature });
    // Its fill under the edge, there even at nothing so it can be turned up.
    const f = fill(id), l = line(id);
    map.addLayer({ id: `${layerId(id)}-fill`, type: 'fill', source: layerId(id), paint: { 'fill-color': f.colour, 'fill-opacity': f.opacity, 'fill-antialias': false } });
    map.addLayer({ id: layerId(id), type: 'line', source: layerId(id), layout: { 'line-join': 'round' }, paint: { 'line-color': colour(id), 'line-width': l.width, ...(l.dashed ? { 'line-dasharray': DASH } : {}) } });
  };
  const undraw = (id: string) => {
    if (map.getLayer(`${layerId(id)}-fill`)) map.removeLayer(`${layerId(id)}-fill`);
    if (map.getLayer(layerId(id))) map.removeLayer(layerId(id));
    if (map.getSource(layerId(id))) map.removeSource(layerId(id));
  };
  /** The boundaries on the map put in the order of `on`, the last on top, each
   *  fill just under its own edge. They stay where they were among the other layers. */
  const restack = () => {
    const mine = [...on].flatMap((id) => [`${layerId(id)}-fill`, layerId(id)]).filter((l) => map.getLayer(l));
    const order = map.getLayersOrder();
    const above = order[Math.max(...mine.map((l) => order.indexOf(l))) + 1];
    for (const l of mine) map.moveLayer(l, above);
  };
  const frame = async (id: string) => {
    const shape = await outlineOf(list.find((b) => b.id === id)!).catch(() => null);
    if (!shape) return;
    const pts = shape.flatMap((p) => p[0]);
    const bounds = new maplibregl.LngLatBounds(pts[0], pts[0]);
    for (const p of pts) bounds.extend(p);
    map.fitBounds(bounds, { padding: { top: 80, bottom: 80, left: 90, right: 90 }, duration: 700 });
  };

  // Focus: a dark veil over everything but the boundary (the world with the
  // boundary cut out), kept just under the boundaries' own outlines so a layer
  // switched on later doesn't end up above it.
  const FOCUS = 'boundary-focus';
  const WORLD = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  const undim = () => {
    if (map.getLayer(FOCUS)) map.removeLayer(FOCUS);
    if (map.getSource(FOCUS)) map.removeSource(FOCUS);
  };
  const firstOutline = () => map.getLayersOrder().find((l) => l.startsWith('boundary-') && l !== FOCUS);
  const dim = async (id: string) => {
    undim();
    const b = list.find((x) => x.id === id);
    if (!b) return;
    const shape = await outlineOf(b).catch(() => null);
    // Another focused, or none, while its outline was coming.
    if (boundaryFocus.id !== id) return;
    if (!shape) {
      boundaryFocus.id = '';
      changed();
      return say(`Couldn't load ${b.name} to focus on. Check your connection and try again.`);
    }
    undim();
    // The boundary's outer edges are the holes; an island in it is a veil again.
    const coordinates = [[WORLD, ...shape.map((p) => p[0])], ...shape.flatMap((p) => p.slice(1)).map((h) => [h])];
    map.addSource(FOCUS, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates } } as GeoJSON.Feature });
    map.addLayer({ id: FOCUS, type: 'fill', source: FOCUS, paint: { 'fill-color': '#02070b', 'fill-opacity': 0.8 } }, firstOutline());
  };
  map.on('styledata', () => {
    if (!boundaryFocus.id || !map.getLayer(FOCUS)) return;
    keepUnder(map, FOCUS, firstOutline());
  });
  if (shared.focus && list.some((b) => b.id === shared.focus)) boundaryFocus.id = shared.focus;

  const recolour = (id: string, c: string) => {
    boundaryColour.set(id, c);
    if (map.getLayer(layerId(id))) map.setPaintProperty(layerId(id), 'line-color', c);
    refill(id);
    changed();
  };
  /** Its edge's width or dashes changed. */
  const restyle = (id: string, change: { width?: number; dashed?: boolean }) => {
    const l = { ...line(id), ...change };
    boundaryLine.set(id, l);
    if (map.getLayer(layerId(id))) {
      map.setPaintProperty(layerId(id), 'line-width', l.width);
      map.setPaintProperty(layerId(id), 'line-dasharray', l.dashed ? DASH : undefined);
    }
    changed();
  };
  /** The fill on the map brought up to date (one never picked follows its edge). */
  const refill = (id: string) => {
    const l = `${layerId(id)}-fill`;
    if (!map.getLayer(l)) return;
    map.setPaintProperty(l, 'fill-color', fill(id).colour);
    map.setPaintProperty(l, 'fill-opacity', fill(id).opacity);
  };

  /** Lucide icons (ISC licence: README.md, Licence): grip-vertical, paintbrush, x. */
  const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const GRIP = svg('<circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>');
  const BRUSH = svg('<path d="m14.622 17.897-10.68-2.913"/><path d="M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z"/><path d="M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15"/>');
  const CROSS = svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');
  const WIDTHS = [['Thin', 1.5], ['Medium', 2.5], ['Thick', 5]] as const;

  /** The dialog's right column: the boundaries ticked, the top one first. A row
   *  is dragged to reorder (or its grip given the up and down keys); its brush
   *  opens its edge and fill, its cross unticks it. A change to one on the map
   *  shows at once; `order` is also what Apply puts new ones on in. */
  const stack = () => {
    const el = document.createElement('aside');
    el.className = 'bs';
    el.setAttribute('aria-label', 'Chosen boundaries');
    /** Bottom first, as `on` is. */
    let order = [...on];
    /** The row whose style is open. */
    let open = '';
    const hex = (c: string) => (c.length === 7 ? c : '#aaaaaa');
    const pct = (id: string) => Math.round(fill(id).opacity * 100);
    const nearest = (w: number) => WIDTHS.reduce((a, b) => (Math.abs(b[1] - w) < Math.abs(a[1] - w) ? b : a))[1];
    /** The square by a name: its edge and fill as they are now. */
    const chip = (id: string) => `border-color:${hex(colour(id))};border-style:${line(id).dashed ? 'dashed' : 'solid'};background:${hex(fill(id).colour)}${Math.round(fill(id).opacity * 255).toString(16).padStart(2, '0')}`;
    const render = () => {
      const pill = (attr: string, label: string, yes: boolean) => `<button type="button" ${attr} aria-pressed="${yes}">${label}</button>`;
      el.innerHTML =
        '<h4>On the map</h4>' +
        (order.length
          ? `<p>${order.length > 1 ? 'Drag to reorder. The top one is drawn over the rest.' : 'Use the brush to style it.'}</p><ul>` +
            [...order]
              .reverse()
              .map((id) => {
                const name = esc(list.find((b) => b.id === id)!.name), at = esc(id), l = line(id);
                return (
                  `<li class="bs-row" data-id="${at}"><div class="bs-head">` +
                  `<button type="button" class="bs-btn bs-grip" aria-label="Move ${name} (up and down arrow keys)" title="Drag to reorder">${GRIP}</button>` +
                  `<span class="bs-chip" style="${chip(id)}"></span><span class="bs-name">${name}</span>` +
                  `<button type="button" class="bs-btn" data-style aria-expanded="${open === id}" aria-label="Style ${name}" title="Style">${BRUSH}</button>` +
                  `<button type="button" class="bs-btn" data-off aria-label="Remove ${name}" title="Remove">${CROSS}</button></div>` +
                  `<div class="bs-style"${open === id ? '' : ' hidden'}>` +
                  `<span>Edge</span><div class="bs-line"><input type="color" class="lp-swatch" data-edge value="${esc(hex(colour(id)))}" aria-label="Edge colour of ${name}" />` +
                  WIDTHS.map(([label, w]) => pill(`data-width="${w}"`, label, nearest(l.width) === w)).join('') +
                  `</div><span>Line</span><div class="bs-line">${pill('data-dash="0"', 'Solid', !l.dashed)}${pill('data-dash="1"', 'Dashed', l.dashed)}</div>` +
                  `<span>Fill</span><div class="bs-line"><input type="color" class="lp-swatch" data-fill value="${esc(hex(fill(id).colour))}" aria-label="Fill colour of ${name}" />` +
                  `<input type="range" min="0" max="100" step="5" value="${pct(id)}" aria-label="Fill opacity of ${name}" /><output>${pct(id)}%</output></div></div></li>`
                );
              })
              .join('') +
            '</ul>'
          : '<p>Tick a boundary to add it here.</p>');
    };
    const rows = () => [...el.querySelectorAll<HTMLElement>('.bs-row')];
    const row = (e: Event) => (e.target as Element).closest<HTMLElement>('.bs-row')!;
    const rowOf = (id: string) => rows().find((r) => r.dataset.id === id)!;
    el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement, r = row(e), id = r.dataset.id!;
      const swatch = r.querySelector<HTMLInputElement>('[data-fill]')!, solid = r.querySelector<HTMLInputElement>('[type="range"]')!;
      if (t.matches('[data-edge]')) {
        recolour(id, t.value);
        swatch.value = hex(fill(id).colour);
        // Its dot in the list on the left.
        el.parentElement?.querySelectorAll<HTMLElement>('.lp-pick i').forEach((i) => i.dataset.col === id && (i.style.background = t.value));
      } else {
        // A colour picked for a fill that isn't there: turned up enough to see.
        if (t === swatch && solid.value === '0') solid.value = '30';
        boundaryFill.set(id, { colour: swatch.value, opacity: Number(solid.value) / 100 });
        r.querySelector('output')!.textContent = `${solid.value}%`;
        refill(id);
        changed();
      }
      r.querySelector('.bs-chip')!.setAttribute('style', chip(id));
    });
    el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!b) return;
      const id = row(e).dataset.id!;
      if (b.matches('[data-off]')) {
        // Unticked in the list, as if clicked there: taken off with Apply.
        const box = [...el.parentElement!.querySelectorAll<HTMLInputElement>('.lp-pick input')].find((i) => i.value === id)!;
        box.click();
        return;
      }
      if (b.matches('[data-style]')) {
        open = open === id ? '' : id;
        render();
        rowOf(id).querySelector<HTMLButtonElement>('[data-style]')!.focus();
        return;
      }
      const { width, dash } = b.dataset;
      if (!width && dash === undefined) return;
      restyle(id, width ? { width: Number(width) } : { dashed: dash === '1' });
      render();
      rowOf(id).querySelector<HTMLButtonElement>(width ? `[data-width="${width}"]` : `[data-dash="${dash}"]`)!.focus();
    });
    /** The ones on the map, in this order. */
    const place = () => {
      const sorted = order.filter((id) => on.has(id));
      // One unticked but not yet taken off keeps its place at the foot.
      const rest = [...on].filter((id) => !order.includes(id));
      on.clear();
      [...rest, ...sorted].forEach((id) => on.add(id));
      restack();
      changed();
    };
    /** `order` read back from the rows, after they've been moved. */
    const moved = () => {
      order = rows().map((r) => r.dataset.id!).reverse();
      place();
    };
    el.addEventListener('keydown', (e) => {
      if (!(e.target as Element).matches('.bs-grip') || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const r = row(e), other = e.key === 'ArrowUp' ? r.previousElementSibling : r.nextElementSibling;
      if (!other) return;
      e.key === 'ArrowUp' ? other.before(r) : other.after(r);
      (e.target as HTMLElement).focus();
      moved();
    });
    // Dragging: a mouse takes a row anywhere on its top line, a finger by its
    // grip (elsewhere it scrolls). The row moves among the others as it goes.
    el.addEventListener('pointerdown', (e) => {
      const t = e.target as Element;
      if (e.button || !t.closest('.bs-head') || (t.closest('button') && !t.closest('.bs-grip'))) return;
      if (e.pointerType !== 'mouse' && !t.closest('.bs-grip')) return;
      const r = row(e), from = e.clientY;
      let going = false;
      const move = (m: PointerEvent) => {
        if (!going && Math.abs(m.clientY - from) < 4) return;
        going = true;
        r.classList.add('is-drag');
        const next = rows().find((x) => x !== r && m.clientY < x.getBoundingClientRect().top + x.offsetHeight / 2);
        if (next) next !== r.nextElementSibling && next.before(r);
        else if (r.nextElementSibling) r.parentElement!.append(r);
        // Near the column's top or foot: scrolled along.
        const box = el.getBoundingClientRect();
        el.scrollTop += m.clientY < box.top + 30 ? -10 : m.clientY > box.bottom - 30 ? 10 : 0;
      };
      const drop = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', drop);
        removeEventListener('pointercancel', drop);
        r.classList.remove('is-drag');
        if (going) moved();
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', drop);
      addEventListener('pointercancel', drop);
    });
    return {
      el,
      ticked: (ids: string[]) => {
        order = [...order.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.includes(id))];
        render();
      },
      place,
    };
  };

  // The list opens as a dialog: a column for each folder, the loose ones under "Boundaries".
  button.addEventListener('click', () => {
    const side = stack();
    openLayerPicker({
      side,
      layers: list.map((b) => ({ id: b.id, name: b.name, chapter: b.folder || 'Boundaries', section: '' })),
      on,
      colourOf: (id) => (colour(id).length === 7 ? colour(id) : '#aaaaaa'),
      title: 'Boundaries',
      findLabel: 'Search the boundaries',
      noneLabel: 'No boundaries match.',
      addLabel: 'Apply',
      returnFocus: button,
      // Focus on this boundary: the one applied last (the one the map is framed on); pressed with Apply.
      focus: {
        on: !!boundaryFocus.id,
        onChange: (yes) => {
          const id = yes ? [...on].pop() ?? '' : '';
          boundaryFocus.id = id;
          void dim(id);
          changed();
          if (id) void frame(id);
        },
      },
      onRemove: (ids) => {
        ids.forEach((id) => {
          on.delete(id);
          undraw(id);
          if (boundaryFocus.id === id) (boundaryFocus.id = ''), undim();
        });
        changed();
      },
      onAdd: (ids) => {
        if (!ids.length) return changed();
        ids.forEach((id) => on.add(id));
        side.place();
        // Focus already on: a boundary applied is the one focused.
        if (boundaryFocus.id) {
          boundaryFocus.id = ids[ids.length - 1];
          void dim(boundaryFocus.id);
        }
        changed();
        // Drawn once their outlines are here, in the order they're listed.
        void bring(ids).then((here) => {
          here.forEach(draw);
          restack();
          if (here.length) void frame(here[here.length - 1]);
        });
      },
    });
  });
  // Clear (landing.ts) is the clear-the-map button: the boundaries go with the layers.
  document.getElementById('clear-btn')?.addEventListener('click', () => {
    if (!on.size && !boundaryFocus.id && !boundaryColour.size && !boundaryLine.size && !boundaryFill.size) return;
    [...on].forEach(undraw);
    on.clear();
    boundaryFocus.id = '';
    boundaryColour.clear();
    boundaryLine.clear();
    boundaryFill.clear();
    undim();
    changed();
  });
  const drawAll = () => {
    void bring([...on]).then((here) => {
      here.forEach(draw);
      restack();
    });
    if (boundaryFocus.id) void dim(boundaryFocus.id);
    renderLegend();
  };
  map.loaded() || map.isStyleLoaded() ? drawAll() : map.once('load', drawAll);
}
