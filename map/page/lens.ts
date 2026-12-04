// In short: The lens: a circle of another layer over the map, moved and turned.
/** The Map's page, part 6 of 19: the lens.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './light';
import { studyStyle } from '../../shared/lib/study-style';
import { lens, snapOpacity, whenDrawn, fadeOpacity, FADE } from '../lib/lens';
import { abs } from '../../shared/lib/save';
import { config } from './setup';
import { saveAddress } from './colours';
import { map } from './address';
import { addToMap, onOrder, raise, shownOpacity, state } from './layers';
import { main, renderLegend } from './legend';
import { hereAgain } from './under-you';
import { collect, trackOnce } from '../../shared/lib/track';

// ---- The lens ------------------------------------------------------------
// Plain version: The old circle you dragged around to look through to another
// layer. Switched off for now.
// Down the stack from the top; opened on the layer under the topmost one
// that is on, so it looks through what is showing to what lies beneath.
const stack = [...config.layers].reverse();
// The lens is put by (2026-09-28): its button stays hidden and its code is
// left out of the build. LENS = true brings it back, wired as it was.
const LENS = false as boolean;
export const lensUi = LENS ? lens(map, {
  root: document.getElementById('lens')!,
  button: document.getElementById('lens-btn')!,
  layers: stack,
  groups: config.lensGroups,
  style: () => studyStyle({ basemap: abs(config.basemap), glyphs: abs(config.glyphs), limit: config.limit }),
  terrain: config.terrain,
  abs,
  start: () => {
    const top = stack.findIndex((l) => state.get(l.id)!.on);
    return top < 0 ? 0 : top + 1;
  },
  // The layers list and its button put away while the lens is out: the
  // lens has its own way through the layers, and the two clash.
  onToggle: (on) => {
    main.classList.toggle('lens-open', on);
    renderLegend();
    hereAgain();
  },
  // What is in the lens is being looked at too: in the legend, and named
  // by where-you-are.
  onShown: () => {
    renderLegend();
    hereAgain();
  },
  mainTop: () => stack.find((l) => state.get(l.id)!.on)?.id,
  mainSwap: (off, on) => swap(off, on),
}) : { refresh() {}, showing: (): string | undefined => undefined };

/** One layer faded into the next: the new one on, clear, and brought up
 *  once its tiles are drawn, the old one taken down under it and only then
 *  switched off. The lens's rim and the network both swap this way. */
const swap = (off: string | undefined, on: string) => {
  const layer = config.layers.find((l) => l.id === on)!;
  state.get(on)!.on = true;
  if (!map.getLayer(on)) addToMap(layer);
  if (map.getLayer(on)) {
    snapOpacity(map, on, 0);
    map.setLayoutProperty(on, 'visibility', 'visible');
  }
  if (off) {
    state.get(off)!.on = false;
    forgetTile(off);
  }
  renderLegend();
  lensUi.refresh();
  hereAgain();
  whenDrawn(map, () => {
    // Turned off again before its tiles were in: left at its own
    // opacity, for the next time it is switched on.
    if (map.getLayer(on)) (state.get(on)!.on ? fadeOpacity : snapOpacity)(map, on, shownOpacity(on));
    if (!off || !map.getLayer(off) || state.get(off)!.on) return;
    fadeOpacity(map, off, 0);
    setTimeout(() => {
      if (state.get(off)!.on || !map.getLayer(off)) return;
      map.setLayoutProperty(off, 'visibility', 'none');
      snapOpacity(map, off, shownOpacity(off));
    }, FADE);
  });
  // The layers list, if it is open, ticked to match.
  for (const [id, v] of [[off, false], [on, true]] as const) {
    const row = id && document.querySelector<HTMLElement>(`#sheet-body [data-layer="${id}"]`);
    if (!row) continue;
    row.classList.toggle('on', v);
    row.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked = v;
  }
};

// The last tile decoded for each layer: walking about, you stay on the same
// one for a long time, and decoding it again for every fix would be waste.
export const decoded = new Map<string, { key: string; pixels: Uint8Array; size: number } | null>();
/** A layer's last decoded tile dropped (its years' too): it is read again if asked. */
function forgetTile(id: string) {
  for (const k of [...decoded.keys()]) if (k === id || k.startsWith(`${id}@`)) decoded.delete(k);
}
/** Called after any layer is put on or taken off (the preset view's "Learn about this map" button watches them). */
export const layerHooks: (() => void)[] = [];
export const setLayer = (id: string, on: boolean) => {
  const was = state.get(id)!.on;
  state.get(id)!.on = on;
  // Put on: to the top. Taken off: out of the order.
  if (onOrder.includes(id) && (!on || !was)) onOrder.splice(onOrder.indexOf(id), 1);
  if (on && !onOrder.includes(id)) onOrder.push(id);
  if (!on) forgetTile(id);
  // Counted (shared/lib/track.ts): the layers put on this visit, and the first.
  if (on && !was) {
    collect('map_layers', 'layers', id);
    trackOnce('map_layer_first', { layer: id }, 'first');
  }
  if (map.getLayer(id)) {
    map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    if (on && !was) raise(id);
  } else if (on) addToMap(config.layers.find((l) => l.id === id)!);
  renderLegend();
  lensUi.refresh();
  hereAgain();
  saveAddress();
  for (const h of layerHooks) h();
};
