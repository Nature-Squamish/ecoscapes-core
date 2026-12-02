// In short: The portal's streamed layers (docs/LAYER-SPEC.md, "A streamed
// layer"): drawn from their makers' services each time. Those with a key come
// through the site's own address, which adds it. Read the same way by the
// build (the site's worker), the dev server and the pages.
import { readLayers } from './layers-file.mjs';

/** Where the streams' addresses start, under the site's base. */
export const STREAMS_PATH = '/streams/';

/** What the worker needs of each streamed layer, by its id: everything in
 *  its index entry's `stream` but the words for readers, its parts by id
 *  alone. Only these are ever asked for, so the address isn't a way to send
 *  the key anywhere else. */
export function portalStreams() {
  const out = {};
  for (const e of readLayers()) {
    if (!e.stream) continue;
    const { link, note, parts, ...rest } = e.stream;
    out[e.id] = { ...rest, format: rest.format || 'geojson', parts: parts.map((p) => p.id) };
  }
  return out;
}
