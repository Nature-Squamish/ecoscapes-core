// In short: The tiles of one kind of ground in one or two colours (render.ts SplitAsk): drawn into the report's
// maps (snapshot.ts) and, for the part one figure counts, on the live map (map/page/area.ts).
import type { Protocol } from 'pmtiles';
import { grey } from '../../shared/lib/area-count';
import type { SplitAsk } from './render';
import { SPLIT } from './plain';

/** One kind of ground in two colours (render.ts SplitAsk): each pixel of the first layer that is it, by whether
 *  the second layer has it too. pmsplit://<n>/z/x/y, n its place in `splits`. */
export const splits: (SplitAsk & { file: string; byFile: string })[] = [];
export function splitProtocol(protocol: Protocol) {
  const rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  return async (params: { url: string }, ac?: AbortController) => {
    const m = params.url.match(/^pmsplit:\/\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/);
    if (!m) throw new Error(`not a split map: ${params.url}`);
    const s = splits[Number(m[1])];
    const read = async (file: string) => {
      const t = await protocol.tilev4({ url: `pmtiles://${file}/${m[2]}/${m[3]}/${m[4]}`, type: 'arrayBuffer' } as Parameters<Protocol['tilev4']>[0], ac ?? new AbortController());
      const data = t.data as ArrayBuffer | Uint8Array | null;
      return data?.byteLength ? grey(new Blob([data as BlobPart], { type: 'image/webp' })) : null;
    };
    const [a, b] = await Promise.all([read(s.file), read(s.byFile)]);
    if (!a && !(b && s.rest)) return { data: null };
    const S = Math.round(Math.sqrt((a ?? b)!.length)), px = new Uint8ClampedArray(S * S * 4);
    const isIt = new Uint8Array(256), isBy = new Uint8Array(256);
    s.bytes.forEach((v) => (isIt[v] = 1));
    s.byBytes.forEach((v) => (isBy[v] = 1));
    const [yes, no, rest] = [rgb(SPLIT[s.palette].yes), rgb(SPLIT[s.palette].no), rgb(SPLIT[s.palette].rest)];
    for (let k = 0; k < S * S; k++) {
      let it = !!(a && isIt[a[k]]);
      const by = !!(b && isBy[b[k]]);
      // `only`: just the part asked for (protected or not, or all of it).
      if (it && ((s.only === 'yes' && !by) || (s.only === 'no' && by))) it = false;
      const c = it ? (by || s.only === 'all' ? yes : no) : by && s.rest ? rest : null;
      if (c) px.set([c[0], c[1], c[2], it ? 255 : 170], k * 4);
    }
    return { data: await createImageBitmap(new ImageData(px, S, S)) };
  };
}
