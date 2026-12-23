// In short: The outlines of the portal's boundaries, each fetched the first time it's needed; and a dark veil kept under one.
import type { Map as MlMap } from 'maplibre-gl';
import type { Shape } from '../../shared/lib/area-count';
import { abs } from '../../shared/lib/save';

/** A boundary as the page carries it: where its outline is, and the outline once it has come. */
export type Outlined = { id: string; url: string; shape?: Shape };

const coming = new Map<string, Promise<Shape>>();
/** A boundary's outline: fetched once. One that failed is asked for again next time. */
export function outlineOf(b: Outlined): Promise<Shape> {
  if (b.shape) return Promise.resolve(b.shape);
  let p = coming.get(b.id);
  if (!p) {
    p = fetch(abs(b.url))
      .then((r) => (r.ok ? (r.json() as Promise<Shape>) : Promise.reject(new Error(String(r.status)))))
      .then((s) => (b.shape = s))
      .finally(() => coming.delete(b.id));
    coming.set(b.id, p);
  }
  return p;
}

/** A layer put just under `anchor` (on top of them all with none), only if it
 *  isn't there already: each move has the map say its style changed, and
 *  answering that with another move would redraw it for ever. */
export function keepUnder(map: MlMap, id: string, anchor?: string) {
  const order = map.getLayersOrder(), at = order.indexOf(id);
  if (at < 0 || (anchor ? order[at + 1] === anchor : at === order.length - 1)) return;
  map.moveLayer(id, anchor);
}
