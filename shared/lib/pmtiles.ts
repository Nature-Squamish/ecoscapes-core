// In short: The map files' reader for the pages (PMTiles), mended so a file
// whose first piece failed to arrive is asked for again, not failed for the
// rest of the visit.
/** PMTiles keeps a file's header -- its first piece, read before any tile --
 *  as a promise, and keeps it even when the fetch failed (a dropped
 *  connection, a moment offline). Every tile of that file then fails until
 *  the page is reloaded. Here, a fetch that fails (and wasn't just cancelled)
 *  drops the file's reader, so the next tile makes a fresh one that asks for
 *  the header again. The workers do the same for themselves
 *  (shared/lib/tile-worker.ts).
 *
 *  Hand MapLibre pmtilesAction(protocol) (its promise-based tilev4); not
 *  `protocol.tile`, which holds the unmended one. */
import type { AddProtocolAction } from 'maplibre-gl';
import { Protocol } from 'pmtiles';

export function pmtilesProtocol(): Protocol {
  const protocol = new Protocol();
  const tilev4 = protocol.tilev4;
  protocol.tilev4 = async (params, ac) => {
    try {
      return await tilev4(params, ac);
    } catch (err) {
      if (!ac.signal.aborted) {
        const file = params.type === 'json' ? params.url.slice('pmtiles://'.length) : /^pmtiles:\/\/(.+)\/\d+\/\d+\/\d+$/.exec(params.url)?.[1];
        if (file) protocol.tiles.delete(file);
      }
      throw err;
    }
  };
  return protocol;
}

/** The mended reader as MapLibre takes it: maplibregl.addProtocol('pmtiles', pmtilesAction(protocol)). */
export const pmtilesAction = (protocol: Protocol) => protocol.tilev4 as unknown as AddProtocolAction;
