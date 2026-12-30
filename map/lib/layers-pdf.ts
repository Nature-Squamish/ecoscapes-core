// In short: Save, Each layer: a PDF of the same place as a map and from space, then once for each layer, with its key.
/** Upright US Letter pages, each drawn on a canvas (jsPDF): the plain map
 *  and the satellite picture large, two across, on the first page, with six
 *  layers under them, three across; then nine layers a page. The view is drawn a
 *  picture at a time as it's needed. Loaded only when asked for
 *  (map/page/save.ts). */
import { jsPDF } from 'jspdf';
import qrcode from 'qrcode-generator';
import { credits, drawMark, drawNorth, emblemImage, logoImage, type SheetInfo, type SheetLayer, type Shot } from '../../shared/lib/map-sheet';
import { brandColour } from '../../shared/lib/brand-colour';
import { download, SAVE_FONT, wrapText } from '../../shared/lib/save';

// In points, as the page is.
const W = 612, H = 792, PAD = 36, WIDE = W - 2 * PAD, GAP = 12;
/** The canvas's pixels to a point. */
const SHARP = 3.5;
/** Layers across, how many on the first page and on the rest. */
const ACROSS = 3, FIRST = 6, REST = 9;
/** Each map's shape, width over height. */
const ASPECT = 4 / 3;
const SMALL = (WIDE - GAP * (ACROSS - 1)) / ACROSS, BIG = (WIDE - GAP) / 2;
const FOOT = 40, HEAD = 53;
const KEY = 9.5;
/** Where the head's words stop, for the scale and north. */
const SIDE = W - PAD - 224;
/** The code back to the map, in the top right corner, and the end of the scale and north beside it. */
const QR = 56, QR_X = W - PAD - QR, QR_Y = 14;

/** A link as a QR code, dark on white with its margin; null where it's too long to scan at the size it's printed. */
function code(link: string) {
  const q = qrcode(0, 'L');
  try {
    q.addData(link);
    q.make();
  } catch {
    return null;
  }
  const n = q.getModuleCount(), edge = 3, k = 8;
  if (n > 105) return null;
  const c = document.createElement('canvas');
  c.width = c.height = (n + edge * 2) * k;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let x = 0; x < n; x++) if (q.isDark(r, x)) g.fillRect((x + edge) * k, (r + edge) * k, k, k);
  return c.toDataURL('image/png');
}

export type LayersInfo = SheetInfo & { /** A word on the keys, under the title. */ note?: string; /** The map itself, and the shorter link its QR code holds. */ link?: { href: string; qr: string }; layers: (SheetLayer & { none?: string })[] };

export async function layersPdf(grounds: { name: string; shot: () => Promise<Shot> }[], shootOne: (i: number) => Promise<Shot>, info: LayersInfo, name: string) {
  const [logo, emblem] = await Promise.all([logoImage(info.logo), emblemImage()]);
  const qr = info.link ? code(info.link.qr) : null, right = qr ? QR_X - 8 : W - PAD;
  const pdf = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait', compress: true });
  const c = document.createElement('canvas');
  c.width = W * SHARP;
  c.height = H * SHARP;
  const g = c.getContext('2d')!;
  g.scale(SHARP, SHARP);
  const font = (size: number, weight = 400) => (g.font = `${weight} ${size}px ${SAVE_FONT}`);
  const n = info.layers.length, pages = 1 + Math.ceil(Math.max(0, n - FIRST) / REST);
  const edges = (info.boundaries ?? []).map((b) => b.name).join(', ');

  const put = (s: Shot, x: number, y: number, w: number) => {
    g.drawImage(s.shot, s.crop.x, s.crop.y, s.crop.w, s.crop.h, x, y, w, w / ASPECT);
    const edge = w === BIG ? 8 : 6;
    drawMark(g, emblem, x + edge, y + w / ASPECT - edge, w === BIG ? 26 : 19);
    s.shot.width = 0;
  };
  /** How many swatches fit side by side, by their names; in the key's type (font set by the caller). */
  const across = (k: SheetLayer['legend']) => Math.max(1, Math.min(3, Math.floor(SMALL / (Math.max(1, ...k.map((e) => g.measureText(e.label).width)) + 16))));
  /** A layer's key, in no more than `rows` lines of swatches. */
  const key = (l: LayersInfo['layers'][number], x: number, y: number, rows: number) => {
    const k = l.legend;
    font(7.5);
    if (!k.length) {
      g.fillStyle = brandColour('ink-dim');
      if (l.none) g.fillText(l.none, x, y + 7);
      return;
    }
    if (l.kind !== 'categories' && k.length > 1) {
      const w = SMALL / k.length;
      k.forEach((e, i) => ((g.fillStyle = e.colour), g.fillRect(x + i * w, y, w + 0.3, 8)));
      g.fillStyle = brandColour('ink-dim');
      g.fillText(k[0].label, x, y + 17, SMALL / 2 - 4);
      g.textAlign = 'right';
      g.fillText(k.at(-1)!.label, x + SMALL, y + 17, SMALL / 2 - 4);
      g.textAlign = 'left';
      return;
    }
    // As many side by side as their names leave room for, and more if they'd run past their lines.
    let per = across(k);
    if (k.length > per * rows) per = Math.max(per, 2);
    const fits = per * rows, shown = k.length > fits ? k.slice(0, fits - 1) : k;
    const w = SMALL / per;
    shown.forEach((e, i) => {
      const kx = x + (i % per) * w, ky = y + Math.floor(i / per) * KEY;
      g.fillStyle = e.colour;
      g.fillRect(kx, ky + 0.5, 7, 7);
      g.fillStyle = '#c9d2cc';
      g.fillText(e.label, kx + 10.5, ky + 7, w - 13);
    });
    if (shown.length < k.length) {
      const i = shown.length;
      g.fillStyle = brandColour('ink-dim');
      g.fillText(`and ${k.length - i} more`, x + (i % per) * w, y + Math.floor(i / per) * KEY + 7);
    }
  };

  /** Which way is up, and how much ground a map covers across (0 when tilted: no one scale holds). */
  let view = { bearing: 0, across: 0 };
  /** North and the scale, at the right of the head, clear of the maps: a bar for each size of map on the page. */
  const compass = (first: boolean) => {
    drawNorth(g, right - 13, 40, 0.53, view.bearing);
    if (!view.across) return;
    // The longest round distance that fits on the smaller maps, so it's the same on both.
    const most = (view.across / SMALL) * 28, ten = 10 ** Math.floor(Math.log10(most));
    const d = [5, 2, 1].map((k) => k * ten).find((v) => v <= most) ?? ten;
    const text = d >= 1000 ? `${d / 1000} km` : `${d} m`;
    const sizes = first ? [{ name: 'Large maps', w: BIG }, { name: 'Small maps', w: SMALL }] : [{ name: '', w: SMALL }];
    const end = right - 32;
    sizes.forEach(({ name, w }, k) => {
      const y = first ? 34 + k * 15 : 42, long = (d / view.across) * w;
      font(7);
      g.textAlign = 'right';
      g.fillStyle = brandColour('ink');
      g.fillText(text, end, y + 2.5);
      const right = end - g.measureText(text).width - 5;
      g.fillRect(right - long, y - 0.6, long, 1.2);
      g.fillRect(right - long, y - 3, 1, 6);
      g.fillRect(right - 1, y - 3, 1, 6);
      g.fillStyle = brandColour('ink-dim');
      if (name) g.fillText(name, right - long - 5, y + 2.5);
      g.textAlign = 'left';
    });
  };

  let i = 0;
  for (let page = 0; page < pages; page++) {
    g.fillStyle = brandColour('bg');
    g.fillRect(0, 0, W, H);
    // The head: the logo, the title and what this is.
    const lw = logo.naturalWidth ? (logo.naturalWidth / logo.naturalHeight) * 28 : 0;
    if (lw) g.drawImage(logo, PAD, 26, lw, 28);
    g.fillStyle = brandColour('line');
    g.fillRect(PAD + lw + 12, 26, 1, 28);
    const tx = PAD + lw + 23;
    g.fillStyle = brandColour('ink');
    font(12.5, 650);
    g.fillText(info.title, tx, 44.5, SIDE - tx);
    // What this is, small, under the logo.
    g.fillStyle = brandColour('ink-dim');
    font(7);
    const sub = [`The same place in ${n} ${n === 1 ? 'layer' : 'layers'}`, edges ? `Boundaries: ${edges}` : '', info.note].filter(Boolean).join(' · ');
    const go = 'Open this map', goW = info.link ? g.measureText(go).width + 14 : 0;
    const subW = Math.min(g.measureText(sub).width, right - PAD - goW);
    g.fillText(sub, PAD, 68, subW);
    if (info.link) {
      g.fillStyle = brandColour('accent');
      g.fillText(go, PAD + subW + 14, 68);
      g.fillRect(PAD + subW + 14, 69.6, goW - 14, 0.5);
    }
    if (page) compass(false);
    let y = 24 + HEAD;

    if (!page) {
      for (const [k, b] of grounds.entries()) {
        const x = PAD + k * (BIG + GAP), s = await b.shot();
        if (!k) {
          const css = s.crop.w / s.pxPerCss;
          view = { bearing: s.bearing, across: s.pitch < 1 ? (css * 40075016.686 * Math.cos((s.lat * Math.PI) / 180)) / (512 * 2 ** s.zoom) : 0 };
          compass(true);
        }
        put(s, x, y, BIG);
        g.fillStyle = brandColour('ink');
        font(9.5, 650);
        g.fillText(b.name, x, y + BIG / ASPECT + 12);
      }
      y += BIG / ASPECT + 24;
    }

    const here = info.layers.slice(i, i + (page ? REST : FIRST));
    const rows = Array.from({ length: Math.ceil(here.length / ACROSS) }, (_, r) => here.slice(r * ACROSS, (r + 1) * ACROSS));
    // Each row as tall as its longest key needs; if they'd run off the page, the keys share what there is.
    const plain = SMALL / ASPECT + 3 + 19 + 5 + 16;
    font(7.5);
    const need = rows.map((r) => Math.max(KEY, ...r.map((l) => (l.kind !== 'categories' && l.legend.length > 1 ? 20 : Math.ceil(l.legend.length / across(l.legend)) * KEY))));
    const room = H - FOOT - y - plain * rows.length, squeeze = Math.min(1, room / need.reduce((a, b) => a + b, 0));
    for (const [r, row] of rows.entries()) {
      const tall = plain + need[r] * squeeze;
      for (const [k, l] of row.entries()) {
        const x = PAD + k * (SMALL + GAP);
        put(await shootOne(i++), x, y, SMALL);
        let by = y + SMALL / ASPECT + 3;
        g.fillStyle = brandColour('ink');
        font(8.5, 650);
        for (const t of wrapText(g, l.name, SMALL).slice(0, 2)) g.fillText(t, x, (by += 9.5));
        by += 5;
        key(l, x, by, Math.max(1, Math.floor((y + tall - 6 - by) / KEY)));
      }
      y += tall;
    }

    // The foot: whose it all is, on every page.
    g.fillStyle = brandColour('line');
    g.fillRect(PAD, H - FOOT + 2, WIDE, 0.75);
    font(6.5);
    g.fillStyle = '#7d8a83';
    wrapText(g, credits(info.layers, info.imagery), WIDE - 60).slice(0, 3).forEach((t, k) => g.fillText(t, PAD, H - FOOT + 12 + k * 8));
    g.textAlign = 'right';
    g.fillText(`Page ${page + 1} of ${pages}`, W - PAD, H - FOOT + 12);
    g.textAlign = 'left';
    if (page) pdf.addPage();
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, W, H, undefined, 'FAST');
    if (info.link) pdf.link(PAD + subW + 12, 60, goW - 10, 12, { url: info.link.href });
    if (qr) {
      // A picture of its own, not the page's: every square stays sharp.
      pdf.addImage(qr, 'PNG', QR_X, QR_Y, QR, QR, 'qr', 'FAST');
      pdf.link(QR_X, QR_Y, QR, QR, { url: info.link!.href });
    }
  }
  c.width = c.height = 0;
  download(name, URL.createObjectURL(pdf.output('blob')));
}
