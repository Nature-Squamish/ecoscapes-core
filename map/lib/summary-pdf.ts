// In short: The Summary's Download PDF: a short report of the area, a map of it and each indicator's graph with a line on what it shows.
/** US Letter pages, each drawn on a canvas and put in the file as a picture
 *  (jsPDF): a heading with the area's name and size, its boundary stats (not
 *  the view's: it has no boundary), a map of where it is, then for each indicator
 *  its name, its line from layers.json (`about`), its bars or pie with every
 *  class there is some of, and its source. An indicator is kept whole on a
 *  page. Loaded only when asked for (map/page/area.ts). The long form is the
 *  area report (ecoprofile/lib/pdf.ts). */
import * as maplibregl from 'maplibre-gl';
import { jsPDF } from 'jspdf';
import type { Shape } from '../../shared/lib/area-count';
import { studyStyle } from '../../shared/lib/study-style';
import { addRelief, BASEMAP_CREDIT } from '../../shared/lib/terrain';
import { barsOf, ground, pct } from '../../shared/story/chart';
import { download, SAVE_FONT, stamp } from '../../shared/lib/save';
import { drawMark, emblemImage, logoImage } from '../../shared/lib/map-sheet';
import { figures, heightsNote, lngLat, spots, whole } from './area-figures';
import type { BoundaryStats, GroundStats } from './area-stats';
import type { DashLayer, DashView } from './dashboard';

// In points, as the page is.
const W = 612, H = 792, PAD = 48, WIDE = W - 2 * PAD, FOOT = 46, ROW = 18;
/** The canvas's pixels to a point. */
const SHARP = 2.5;
const INK = '#14212b', DIM = '#5a6872', RULE = '#d5dce1';

export type SummaryLayer = DashLayer & { about?: string };

/** The map page's files, for the area's own map. */
export type MapFiles = { basemap: string; glyphs: string; terrain: string; limit: [[number, number], [number, number]] };
/** The map's height on the page, as wide as the words. */
const MAP_H = 215;

/** The area on the light base map with what's around it, drawn on a map off
 *  the screen: outlined, the rest a little faded. The view itself (`edge`
 *  false) is only framed. Null if it can't be drawn: the PDF goes without. */
async function areaMap(shape: Shape, edge: boolean, o: MapFiles): Promise<HTMLCanvasElement | null> {
  const box = document.createElement('div');
  box.style.cssText = `position:fixed;left:-10000px;top:0;width:${WIDE * 1.5}px;height:${MAP_H * 1.5}px`;
  document.body.append(box);
  let made: maplibregl.Map | undefined;
  /** An event, or given up on: a map that fails to load never says so. */
  const heard = (m: maplibregl.Map, what: 'load' | 'idle', ms: number) =>
    new Promise<boolean>((r) => {
      const late = setTimeout(() => r(false), ms);
      m.once(what, () => (clearTimeout(late), r(true)));
    });
  try {
    const pts = shape.flatMap((p) => p[0]) as [number, number][];
    const bounds = new maplibregl.LngLatBounds(pts[0], pts[0]);
    for (const p of pts) bounds.extend(p);
    const m = (made = new maplibregl.Map({
      container: box,
      style: studyStyle({ basemap: o.basemap, glyphs: o.glyphs, limit: o.limit, base: 'ecoscapes-light' }),
      bounds,
      fitBoundsOptions: { padding: edge ? 60 : 0, maxZoom: 16 },
      interactive: false,
      attributionControl: false,
      pixelRatio: 2,
      fadeDuration: 0,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    }));
    if (!(await heard(m, 'load', 15000))) return null;
    addRelief(m, o.terrain, true);
    if (edge) {
      const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
      const polygon = (id: string, coordinates: GeoJSON.Position[][][]) => m.addSource(id, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates } } });
      polygon('around', [[world, ...shape.map((p) => p[0])], ...shape.flatMap((p) => p.slice(1)).map((h) => [h])]);
      polygon('area', shape);
      m.addLayer({ id: 'around', type: 'fill', source: 'around', paint: { 'fill-color': '#fff', 'fill-opacity': 0.35 } });
      m.addLayer({ id: 'area', type: 'fill', source: 'area', paint: { 'fill-color': '#0b7a4b', 'fill-opacity': 0.12 } });
      m.addLayer({ id: 'area-line', type: 'line', source: 'area', layout: { 'line-join': 'round' }, paint: { 'line-color': '#0b7a4b', 'line-width': 3 } });
    }
    await heard(m, 'idle', 15000);
    const shot = document.createElement('canvas');
    const from = m.getCanvas();
    shot.width = from.width;
    shot.height = from.height;
    shot.getContext('2d')!.drawImage(from, 0, 0);
    return shot;
  } catch (err) {
    console.warn("The summary's map not drawn:", err);
    return null;
  } finally {
    made?.remove();
    box.remove();
  }
}

export async function summaryPdf(layers: SummaryLayer[], o: { where: string; area: number; view: DashView; logo: string; /** The area; and whether it has an edge to draw (not the view on screen). */ shape: Shape; edge: boolean; map: MapFiles; /** Its figures, as Boundary stats gives them. */ stats?: { of: BoundaryStats; heights: GroundStats | 'none' | 'failed' } }) {
  const clip = await areaMap(o.shape, o.edge, o.map);
  const [logo, emblem] = await Promise.all([logoImage(o.logo).catch(() => null), emblemImage()]);
  const pdf = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  const c = document.createElement('canvas');
  c.width = W * SHARP;
  c.height = H * SHARP;
  const g = c.getContext('2d')!;
  g.scale(SHARP, SHARP);
  let page = 0, y = 0;

  const font = (size: number, weight = 400) => (g.font = `${weight} ${size}px ${SAVE_FONT}`);
  /** `text` in lines no wider than `w`, in the font set. */
  const wrap = (text: string, w: number) => {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > w) lines.push(line), (line = word);
      else line = next;
    }
    return line ? [...lines, line] : lines;
  };
  const start = () => {
    page++;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    y = PAD;
  };
  const finish = () => {
    g.fillStyle = RULE;
    g.fillRect(PAD, H - FOOT, WIDE, 0.75);
    font(8.5);
    g.fillStyle = DIM;
    g.fillText(`Created with EcoScapes · ${stamp()}`, PAD, H - FOOT + 17);
    g.textAlign = 'right';
    g.fillText(`Page ${page}`, W - PAD, H - FOOT + 17);
    g.textAlign = 'left';
    if (page > 1) pdf.addPage();
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, W, H, undefined, 'FAST');
  };

  // The heading, on a dark band: the portals' logos are drawn for one.
  start();
  font(22, 700);
  const title = wrap(o.where, WIDE - 150);
  const band = 62 + title.length * 26;
  g.fillStyle = '#08121c';
  g.fillRect(0, 0, W, band);
  g.fillStyle = 'rgba(255,255,255,0.72)';
  font(10);
  g.fillText('Area summary', PAD, 32);
  g.fillStyle = '#fff';
  font(22, 700);
  title.forEach((t, i) => g.fillText(t, PAD, 56 + i * 26, WIDE - 150));
  g.fillStyle = 'rgba(255,255,255,0.72)';
  font(10.5);
  g.fillText(`${ground(o.area)} of ground`, PAD, 50 + title.length * 26 - 2);
  if (logo?.naturalWidth) {
    const k = Math.min(120 / logo.naturalWidth, 38 / logo.naturalHeight);
    g.drawImage(logo, W - PAD - logo.naturalWidth * k, (band - logo.naturalHeight * k) / 2, logo.naturalWidth * k, logo.naturalHeight * k);
  }
  y = band + 26;
  if (o.stats) {
    const { of, heights } = o.stats, got = typeof heights === 'object' ? heights : null;
    font(13.5, 700);
    g.fillStyle = INK;
    g.fillText('Boundary stats', PAD, y + 7);
    y += 22;
    // The figures, four across.
    const all = [...figures(of, got), ...(got ? [['Highest point', lngLat(got.highAt)]] : [])];
    const col = WIDE / 4;
    all.forEach(([k, v], i) => {
      const x = PAD + (i % 4) * col, at = y + Math.floor(i / 4) * 31;
      g.fillStyle = DIM;
      font(8.5);
      g.fillText(k, x, at + 8);
      g.fillStyle = INK;
      font(11.5, 700);
      g.fillText(v, x, at + 22, col - 8);
    });
    y += Math.ceil(all.length / 4) * 31 + 2;
    g.fillStyle = RULE;
    g.fillRect(PAD, y, WIDE, 0.75);
    y += 5;
    // Its furthest points and centre, one beside the other.
    const points = spots(of), wide = WIDE / points.length;
    points.forEach((p, i) => {
      const x = PAD + i * wide;
      g.fillStyle = DIM;
      font(8.5);
      g.fillText(p.name, x, y + 9, wide - 6);
      g.fillStyle = INK;
      font(9, 600);
      g.fillText(`${whole(p.spot.x)}, ${whole(p.spot.y)}`, x, y + 21, wide - 6);
      g.fillStyle = DIM;
      font(8);
      g.fillText(lngLat(p.spot.at), x, y + 32, wide - 6);
    });
    y += 42;
    font(7.5);
    for (const t of wrap(`Points are easting, northing in metres (${of.crs.name}, ${of.crs.code}), with latitude, longitude under them. ${heightsNote(heights)}`, WIDE)) g.fillText(t, PAD, y + 4), (y += 10);
    y += 14;
  }
  if (clip) {
    g.drawImage(clip, PAD, y - 4, WIDE, MAP_H);
    drawMark(g, emblem, PAD + 10, y - 4 + MAP_H - 10, 30);
    g.strokeStyle = RULE;
    g.lineWidth = 0.75;
    g.strokeRect(PAD, y - 4, WIDE, MAP_H);
    font(7.5);
    g.fillStyle = DIM;
    g.fillText(BASEMAP_CREDIT, PAD, y + MAP_H + 7);
    y += MAP_H + 30;
    clip.width = clip.height = 0;
  }

  for (const l of layers) {
    const r = barsOf(l.layer, l.key, l.counts);
    const bars = r.bars.filter((b) => b.ha > 0);
    const pie = o.view === 'pie' && bars.length > 0;
    font(13.5, 700);
    const name = wrap(l.layer.name, WIDE);
    font(10);
    const about = l.about ? wrap(l.about, WIDE) : [];
    font(8.5);
    const notes = wrap(
      [
        r.area && r.mapped / r.area < 0.98 ? `Mapped on ${pct(r.mapped / r.area)} of the area.` : '',
        r.rough ? 'Approximate: few sample points in an area this small.' : '',
        l.layer.source ? `Source: ${l.layer.source}` : '',
      ].filter(Boolean).join(' '),
      WIDE,
    );
    const chart = Math.max(bars.length * ROW, pie ? 104 : ROW);
    const tall = name.length * 17 + about.length * 14 + 8 + chart + 6 + notes.length * 11.5;
    if (y + tall > H - FOOT - 12) {
      finish();
      start();
    }
    g.fillStyle = INK;
    font(13.5, 700);
    for (const t of name) g.fillText(t, PAD, y + 11), (y += 17);
    g.fillStyle = DIM;
    font(10);
    for (const t of about) g.fillText(t, PAD, y + 10), (y += 14);
    y += 8;
    if (!bars.length) {
      g.fillStyle = INK;
      g.fillText('Nothing mapped here.', PAD, y + 12);
    }
    const left = PAD + (pie ? 128 : 0), nameW = pie ? 230 : 190;
    const most = Math.max(...bars.map((b) => b.share), 0.0001);
    bars.forEach((b, i) => {
      const mid = y + i * ROW + ROW / 2;
      g.fillStyle = b.colour;
      // Outlined, so a pale colour shows on the paper.
      g.strokeStyle = 'rgba(20,33,43,0.35)';
      g.lineWidth = 0.6;
      g.beginPath();
      if (pie) g.arc(left + 4, mid, 4, 0, Math.PI * 2);
      else g.roundRect(left + nameW + 10, mid - 4.5, Math.max((b.share / most) * 190, 3), 9, 2);
      g.fill();
      g.stroke();
      g.fillStyle = INK;
      font(10);
      g.fillText(b.label.replace(/_/g, ' '), left + (pie ? 14 : 0), mid + 3.5, nameW);
      g.textAlign = 'right';
      font(10, 700);
      g.fillText(pct(b.share), W - PAD - 62, mid + 3.5);
      g.fillStyle = DIM;
      font(10);
      g.fillText(ground(b.ha), W - PAD, mid + 3.5);
      g.textAlign = 'left';
    });
    if (pie) {
      const cx = PAD + 52, cy = y + 52;
      g.lineWidth = 20;
      g.strokeStyle = '#e9edf0';
      g.beginPath();
      g.arc(cx, cy, 40, 0, Math.PI * 2);
      g.stroke();
      let a = -Math.PI / 2;
      for (const b of bars) {
        const to = a + Math.min(b.share, 1) * Math.PI * 2;
        g.strokeStyle = b.colour;
        g.beginPath();
        g.arc(cx, cy, 40, a, to);
        g.stroke();
        a = to;
      }
      g.lineWidth = 0.6;
      g.strokeStyle = 'rgba(20,33,43,0.35)';
      for (const R of [30, 50]) {
        g.beginPath();
        g.arc(cx, cy, R, 0, Math.PI * 2);
        g.stroke();
      }
    }
    y += chart + 6;
    g.fillStyle = DIM;
    font(8.5);
    for (const t of notes) g.fillText(t, PAD, y + 8), (y += 11.5);
    y += 22;
  }
  finish();
  c.width = c.height = 0;
  const slug = o.where.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'area';
  download(`ecoscapes-summary-${slug}-${stamp()}.pdf`, URL.createObjectURL(pdf.output('blob')));
}
