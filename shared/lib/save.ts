// In short: What the map and the Sandbox share for saving a picture of the map.
import type { Map as MlMap } from 'maplibre-gl';
import { brandColour, brandRgba } from './brand-colour';

// What the map and the Data Sandbox share when they save a picture of the
// map, and in making markup from words: one copy, so a fix lands in both.

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Words from a content file made safe to put into markup built in a script. */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A site path as a full address. MapLibre fetches tiles and glyphs from a
 *  worker, which has no page to resolve a relative path against. Joined as
 *  strings: new URL() would escape the {fontstack} and {range} placeholders
 *  in the glyphs template. */
export const abs = (p: string) => (/^https?:/.test(p) ? p : location.origin + p);

/** A file to the visitor's downloads. */
export const download = (name: string, href: string) => {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  // A made file's address let go once the download has had its start.
  if (href.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(href), 60000);
};

/** A canvas to the visitor's downloads, made into a file off the main
 *  thread (toBlob) rather than as a data address: a large map's PNG as text
 *  was a long freeze and a string a third bigger than the file. Resolves
 *  once the file is made, so the canvas can be emptied after. */
export const downloadCanvas = (name: string, canvas: HTMLCanvasElement, type = 'image/png', quality?: number) =>
  new Promise<void>((done, fail) =>
    canvas.toBlob(
      (b) => (b ? (download(name, URL.createObjectURL(b)), done()) : fail(new Error('The picture could not be made.'))),
      type,
      quality,
    ),
  );

/** Today, for a saved file's name and its credits line: 2026-10-05. */
export const stamp = () => new Date().toISOString().slice(0, 10);

/** The type a saved picture is set in. */
export const SAVE_FONT = `system-ui, -apple-system, 'Segoe UI', sans-serif`;

/** Once the map has stopped and drawn every tile it wants, three checks in
 *  a row, or after 30 seconds regardless. `ready` adds a page's own wait
 *  (the Sandbox's scoring still drawing). */
export const settled = (map: MlMap, ready: () => boolean = () => true) =>
  new Promise<void>((done) => {
    const until = Date.now() + 30000;
    let calm = 0;
    const check = () => {
      calm = !map.isMoving() && map.areTilesLoaded() && ready() ? calm + 1 : 0;
      if (calm >= 3 || Date.now() > until) return done();
      map.triggerRepaint();
      setTimeout(check, 150);
    };
    map.once('render', () => setTimeout(check, 150));
    map.triggerRepaint();
  });

/** Text broken into lines no wider than `w`, in the font set on `ctx` now. */
export const wrapText = (ctx: Ctx, text: string, w: number) => {
  const rows: string[] = [];
  let row = '';
  for (const word of text.split(' ')) {
    const next = row ? `${row} ${word}` : word;
    if (row && ctx.measureText(next).width > w) {
      rows.push(row);
      row = word;
    } else row = next;
  }
  return row ? [...rows, row] : rows;
};

/** A scale bar on a saved picture, its left end at (x, y): a round distance
 *  near a fifth of `width`. `pxPerCss` is the picture's pixels to one of the
 *  screen's; `u` the picture's unit; `font` sets the type at a size. Only for
 *  a flat view: a tilted one's scale changes from the near edge to the far. */
export function drawScale(
  ctx: Ctx,
  o: { lat: number; zoom: number; pxPerCss: number; width: number; x: number; y: number; u: number; font: (size: number) => void },
) {
  const { u, x: sx, y: sy } = o;
  const metresPerPx = (40075016.686 * Math.cos((o.lat * Math.PI) / 180)) / (512 * 2 ** o.zoom) / o.pxPerCss;
  const want = (o.width / 5) * metresPerPx;
  const step = 10 ** Math.floor(Math.log10(want));
  const dist = [5, 2, 1].map((f) => f * step).find((d) => d <= want)!;
  const barW = dist / metresPerPx;
  ctx.fillStyle = brandRgba('bg', 0.75);
  ctx.fillRect(sx - 12 * u, sy - 28 * u, barW + 24 * u, 44 * u);
  ctx.fillStyle = brandColour('ink');
  ctx.fillRect(sx, sy, barW / 2, 6 * u);
  ctx.strokeStyle = brandColour('ink');
  ctx.lineWidth = 1.5 * u;
  ctx.strokeRect(sx, sy, barW, 6 * u);
  o.font(12);
  ctx.fillText('0', sx, sy - 8 * u);
  ctx.textAlign = 'right';
  ctx.fillText(`${dist >= 1000 ? dist / 1000 : dist} ${dist >= 1000 ? 'km' : 'm'}`, sx + barW, sy - 8 * u);
  ctx.textAlign = 'left';
}
