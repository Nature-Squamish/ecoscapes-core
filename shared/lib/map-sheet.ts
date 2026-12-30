// In short: Saving a map as a picture: the view as it is, or a finished map with its keys.
/** A map saved as a picture, for any page with a MapLibre map (/map's Save,
 *  a story's): the view as it is with a line of words under it
 *  (screengrab), or a finished map (drawSheet) -- the picture framed, a
 *  north arrow, the emblem and a scale on it, and under it the logo, the
 *  title with what's on, each layer's key and words, and the credits. The page says
 *  which layers are on and what their keys are (SheetInfo); everything else
 *  is the same everywhere. */
import type * as maplibregl from 'maplibre-gl';
import { stamp, settled, SAVE_FONT, downloadCanvas, wrapText, drawScale } from './save';
import { brandColour, brandRgba } from './brand-colour';
import { asset } from './paths';

/** A layer on a saved map: its name, its words, its kind and its key (a
 *  categories layer's swatches, else a ramp from its first entry to its
 *  last), and where its data is from. */
export type SheetLayer = { name: string; about?: string; kind: string; legend: { colour: string; label: string }[]; source?: string };
/** A boundary on a saved map: its name, and its edge and fill as drawn. */
export type SheetBoundary = { id: string; name: string; edge: string; dashed: boolean; fill: string; opacity: number };
/** What a saved map says: its title, the layers and boundaries on it (the
 *  top one first), and the logo's address. */
export type SheetInfo = { title: string; layers: SheetLayer[]; boundaries?: SheetBoundary[]; logo: string; /** Whose satellite picture is under them, if one is. */ imagery?: string };
export type Shot = { shot: HTMLCanvasElement; crop: { x: number; y: number; w: number; h: number }; zoom: number; lat: number; bearing: number; pitch: number; pxPerCss: number };

/** Who the layers are from, and the satellite picture and map under them. */
export const credits = (layers: SheetLayer[], imagery?: string) => {
  const from = [...new Set(layers.map((l) => l.source).filter(Boolean))].join('; ');
  return `${stamp()} · ${from ? `Layers: ${from} · ` : ''}${imagery ? `${imagery} · ` : ''}Relief © Mapterhorn · Base map © OpenStreetMap, Protomaps`;
};

/** The map's canvas as it is drawn next: it is only readable during a render. */
export const grab = (map: maplibregl.Map) =>
  new Promise<HTMLCanvasElement>((done) => {
    map.once('render', () => {
      const src = map.getCanvas();
      const c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      c.getContext('2d')!.drawImage(src, 0, 0);
      done(c);
    });
    map.triggerRepaint();
  });

/** The view as it is, with the layers' names and the credits under it. */
export async function screengrab(map: maplibregl.Map, info: SheetInfo) {
  const emblem = await emblemImage();
  const src = await grab(map);
  const dpr = src.width / map.getContainer().clientWidth;
  const names = [...info.layers, ...(info.boundaries ?? [])].map((l) => l.name);
  const pad = 18 * dpr, line = 17 * dpr;
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height + pad * 2 + line * 2.2;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = brandColour('bg');
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, 0, 0);
  drawMark(ctx, emblem, pad, src.height - pad, 44 * dpr);
  ctx.fillStyle = brandColour('ink');
  ctx.font = `600 ${14 * dpr}px ${SAVE_FONT}`;
  let y = src.height + pad + line * 0.8;
  ctx.fillText(`${info.title}${names.length ? `: ${names.join(', ')}` : ''}`, pad, y);
  ctx.font = `${12 * dpr}px ${SAVE_FONT}`;
  ctx.fillStyle = brandColour('ink-dim');
  ctx.fillText(credits(info.layers, info.imagery), pad, (y += line * 1.2));
  try {
    await downloadCanvas(`ecoscapes-map-${stamp()}.png`, out);
  } finally {
    // The canvases emptied, not left for the page to hold.
    out.width = src.width = 0;
  }
}

/** The map drawn complete and copied, sharper than the screen: about
 *  `long` pixels on the long side of `box` (CSS pixels of the map), within
 *  what the graphics card takes. */
export async function shoot(map: maplibregl.Map, box: { x: number; y: number; w: number; h: number }, long: number): Promise<Shot> {
  const el = map.getContainer();
  const ratio = map.getPixelRatio();
  try {
    const gl = map.getCanvas().getContext('webgl2');
    const maxSide = Math.min(8192, gl ? (gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number) : 4096);
    map.setPixelRatio(Math.max(ratio, Math.min(4, long / Math.max(box.w, box.h), maxSide / Math.max(el.clientWidth, el.clientHeight))));
    await settled(map);
    const shot = await grab(map);
    const k = shot.width / el.clientWidth;
    const x0 = Math.round(box.x * k), y0 = Math.round(box.y * k);
    const crop = { x: x0, y: y0, w: Math.round((box.x + box.w) * k) - x0, h: Math.round((box.y + box.h) * k) - y0 };
    return { shot, crop, zoom: map.getZoom(), lat: map.getCenter().lat, bearing: map.getBearing(), pitch: map.getPitch(), pxPerCss: k };
  } finally {
    map.setPixelRatio(ratio);
  }
}

// The logo, fetched the first time a sheet is saved, and waited for.
const logos = new Map<string, HTMLImageElement>();
export const logoImage = async (src: string) => {
  let img = logos.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    logos.set(src, img);
  }
  const i = img;
  if (!i.complete) await new Promise((r) => (i.onload = i.onerror = r));
  return i;
};

/** The EcoScapes emblem, for a saved map's bottom left corner. */
export const emblemImage = () => logoImage(asset('/img/ecoscapes-emblem.png'));
/** The emblem as a watermark, `size` across: its left edge at `x`, its foot at `foot`. Faint, so the map reads through it, with
 *  a soft shadow so it shows on a pale map too. */
export function drawMark(ctx: CanvasRenderingContext2D, emblem: HTMLImageElement, x: number, foot: number, size: number) {
  if (!emblem.naturalWidth) return;
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  // A shadow is in the canvas's own pixels, whatever its scale.
  ctx.shadowBlur = size * 0.12 * ctx.getTransform().a;
  ctx.drawImage(emblem, x, foot - size, size, size);
  ctx.restore();
}

/** The words under a finished map `width` wide, measured on `ctx` and laid
 *  out in thousandths of that width (u): the logo and title, each layer's
 *  key, the credits -- and how tall they come to. */
export function sheetWords(ctx: CanvasRenderingContext2D, width: number, info: SheetInfo) {
  const u = width / 1000;
  const font = (size: number, weight = 400) => (ctx.font = `${weight} ${size * u}px ${SAVE_FONT}`);
  const wrap = (text: string, w: number) => wrapText(ctx, text, w);

  // Each layer's key: its name, its words, and its ramp or its swatches, in
  // two columns when there is more than one, each to the shorter column.
  const shown = info.layers;
  const gap = 30 * u, lh = 15 * u;
  const bounds = info.boundaries ?? [];
  const cols = shown.length + (bounds.length ? 1 : 0) > 1 ? 2 : 1;
  const colW = (width - gap * (cols - 1)) / cols;
  const catW = 150 * u;
  const blocks = shown.map((l) => {
    font(10.5);
    const about = l.about ? wrap(l.about, colW) : [];
    const cats = l.kind === 'categories' || l.legend.length === 1;
    const perRow = Math.max(1, Math.floor(colW / catW));
    const cellW = colW / perRow;
    // A satellite picture has no key: its name and words alone.
    const keyH = !l.legend.length ? 0 : cats ? Math.ceil(l.legend.length / perRow) * 17 * u : 12 * u + 18 * u;
    return { l, about, cats, perRow, cellW, h: 20 * u + about.length * lh + 8 * u + keyH + 22 * u };
  });
  const colH = Array(cols).fill(0) as number[];
  /** Into the shorter column. */
  const put = (h: number) => {
    const col = colH.indexOf(Math.min(...colH));
    const at = { col, y: colH[col] };
    colH[col] += h;
    return at;
  };
  const placed = blocks.map((b) => ({ ...b, ...put(b.h) }));
  // The boundaries' key: one block, a row each.
  const edges = bounds.length ? { list: bounds, ...put(20 * u + 8 * u + bounds.length * 17 * u + 22 * u) } : null;
  font(10);
  const sources = wrap(credits(info.layers, info.imagery), width);
  const headH = 50 * u;
  const keysH = Math.max(...colH) ? 20 * u + Math.max(...colH) : 0;
  const footH = 24 * u + headH + 20 * u + keysH + 10 * u + sources.length * lh + 6 * u;
  return { u, font, shown, gap, lh, colW, placed, edges, colH, sources, headH, footH };
}

/** A finished map's map box, width over height, for the whole picture to
 *  come out 4:5 upright: the map gets what the words under it leave -- less,
 *  the more layers are on (never under 45% of the width, when the picture
 *  is taller than 4:5 instead). */
export const sheetAspect = (info: SheetInfo) => {
  const { footH } = sheetWords(document.createElement('canvas').getContext('2d')!, 1000, info);
  return 1000 / Math.max(450, ((1000 + 72) * 5) / 4 - 72 - footH);
};

/** A north arrow about `ax`, `ay`, turned with the map; `u` its scale. */
export function drawNorth(ctx: CanvasRenderingContext2D, ax: number, ay: number, u: number, bearing: number) {
  ctx.fillStyle = brandRgba('bg', 0.75);
  ctx.beginPath();
  ctx.arc(ax, ay, 28 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate((-bearing * Math.PI) / 180);
  ctx.translate(-ax, -ay);
  ctx.fillStyle = brandColour('ink');
  ctx.beginPath();
  ctx.moveTo(ax, ay - 2 * u);
  ctx.lineTo(ax + 8 * u, ay + 21 * u);
  ctx.lineTo(ax, ay + 16 * u);
  ctx.lineTo(ax - 8 * u, ay + 21 * u);
  ctx.closePath();
  ctx.fill();
  ctx.font = `700 ${12 * u}px ${SAVE_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('N', ax, ay - 8 * u);
  ctx.textAlign = 'left';
  ctx.restore();
}

/** A finished map: the picture framed, a north arrow and a scale on it, and
 *  under it the logo, the title with what is on, each layer's key and words,
 *  and the credits. Saved as `name`. */
export async function drawSheet({ shot, crop, zoom, lat, bearing, pitch, pxPerCss }: Shot, info: SheetInfo, name: string) {
  const [logo, emblem] = await Promise.all([logoImage(info.logo), emblemImage()]);
  const out = document.createElement('canvas');
  const ctx = out.getContext('2d')!;
  const { u, font, shown, gap, lh, colW, placed, edges, colH, sources, headH, footH } = sheetWords(ctx, crop.w, info);
  const M = 36 * u;
  out.width = Math.round(crop.w + M * 2);
  out.height = Math.round(crop.h + M * 2 + footH);

  ctx.fillStyle = brandColour('bg');
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(shot, crop.x, crop.y, crop.w, crop.h, M, M, crop.w, crop.h);

  // North, top right, inside the edge.
  drawNorth(ctx, M + crop.w - 44 * u, M + 44 * u, u, bearing);

  // The emblem, bottom left, as tall as the scale's box beside it.
  const mark = 44 * u;
  drawMark(ctx, emblem, M + 18 * u, M + crop.h - 14 * u, mark);

  // A scale, beside it: a round distance near a fifth of the width. Not
  // on a tilted view, whose scale changes from the near edge to the far.
  if (pitch < 1) {
    drawScale(ctx, { lat, zoom, pxPerCss, width: crop.w, x: M + 30 * u + (emblem.naturalWidth ? mark + 10 * u : 0), y: M + crop.h - 30 * u, u, font });
  }

  // The head: the logo, and the title with what is on the map.
  let y = M + crop.h + 24 * u;
  const lw = logo.naturalWidth ? (logo.naturalWidth / logo.naturalHeight) * headH : 0;
  if (lw) ctx.drawImage(logo, M, y, lw, headH);
  ctx.fillStyle = brandColour('line');
  ctx.fillRect(M + lw + 20 * u, y + 4 * u, 1.5 * u, headH - 8 * u);
  const tx = M + lw + 40 * u;
  ctx.fillStyle = brandColour('ink');
  font(23, 650);
  ctx.fillText(info.title, tx, y + 22 * u, M + crop.w - tx);
  ctx.fillStyle = brandColour('ink-dim');
  font(13);
  const on = [...shown, ...(info.boundaries ?? [])];
  const sub = on.length ? on.map((l) => l.name).join(' · ') : 'The base map';
  let fitted = sub;
  while (ctx.measureText(fitted).width > M + crop.w - tx && fitted.length > 4) fitted = fitted.slice(0, -2);
  ctx.fillText(fitted === sub ? sub : `${fitted}…`, tx, y + 44 * u);

  // The keys.
  y += headH + 20 * u;
  if (placed.length || edges) {
    ctx.fillStyle = brandColour('line');
    ctx.fillRect(M, y, crop.w, 1.5 * u);
    y += 20 * u;
    for (const b of placed) {
      const bx = M + b.col * (colW + gap);
      let by = y + b.y;
      ctx.fillStyle = brandColour('ink');
      font(12, 650);
      ctx.fillText(b.l.name, bx, (by += 12 * u));
      font(10.5);
      ctx.fillStyle = brandColour('ink-dim');
      by += 8 * u;
      for (const row of b.about) ctx.fillText(row, bx, (by += lh));
      by += 8 * u;
      const key = b.l.legend;
      if (b.cats) {
        font(10.5);
        key.forEach((c, i) => {
          const cx = bx + (i % b.perRow) * b.cellW, cy = by + Math.floor(i / b.perRow) * 17 * u;
          ctx.fillStyle = c.colour;
          ctx.fillRect(cx, cy + 1 * u, 11 * u, 11 * u);
          ctx.fillStyle = '#c9d2cc';
          let t = c.label;
          while (ctx.measureText(t).width > b.cellW - 22 * u && t.length > 4) t = t.slice(0, -2);
          ctx.fillText(t === c.label ? t : `${t}…`, cx + 17 * u, cy + 10.5 * u);
        });
      } else if (key.length) {
        const rw = Math.min(colW, 320 * u), cw = rw / key.length;
        key.forEach((c, i) => {
          ctx.fillStyle = c.colour;
          ctx.fillRect(bx + i * cw, by, Math.ceil(cw), 12 * u);
        });
        font(10.5);
        ctx.fillStyle = brandColour('ink-dim');
        ctx.fillText(key[0].label, bx, by + 12 * u + 15 * u);
        ctx.textAlign = 'right';
        ctx.fillText(key.at(-1)!.label, bx + rw, by + 12 * u + 15 * u);
        ctx.textAlign = 'left';
      }
    }
    if (edges) {
      const bx = M + edges.col * (colW + gap);
      let by = y + edges.y;
      ctx.fillStyle = brandColour('ink');
      font(12, 650);
      ctx.fillText('Boundaries', bx, (by += 12 * u));
      by += 8 * u;
      font(10.5);
      for (const b of edges.list) {
        // Its fill as solid as on the map, its edge round it.
        ctx.globalAlpha = b.opacity;
        ctx.fillStyle = b.fill;
        ctx.fillRect(bx + u, by + 2 * u, 15 * u, 11 * u);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = b.edge;
        ctx.lineWidth = 2 * u;
        ctx.setLineDash(b.dashed ? [4 * u, 2.5 * u] : []);
        ctx.strokeRect(bx + u, by + 2 * u, 15 * u, 11 * u);
        ctx.setLineDash([]);
        ctx.fillStyle = '#c9d2cc';
        let t = b.name;
        while (ctx.measureText(t).width > colW - 26 * u && t.length > 4) t = t.slice(0, -2);
        ctx.fillText(t === b.name ? t : `${t}…`, bx + 23 * u, by + 11.5 * u);
        by += 17 * u;
      }
    }
    y += Math.max(...colH);
  }

  ctx.fillStyle = brandColour('line');
  ctx.fillRect(M, y, crop.w, 1.5 * u);
  y += 10 * u;
  font(10);
  ctx.fillStyle = '#7d8a83';
  for (const row of sources) ctx.fillText(row, M, (y += lh));
  try {
    await downloadCanvas(name, out);
  } finally {
    out.width = shot.width = 0;
  }
}
