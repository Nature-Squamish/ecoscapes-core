// In short: The dashboard's Export as PNG: a picture of each indicator's chart, with the EcoScapes logo and "Created with EcoScapes" at its foot.
/** Each chart on the dashboard drawn on a canvas of its own (the title, the
 *  area it is of, the bars or the pie with their shares and ground), and
 *  saved as a PNG. Drawn by hand, not copied from the page, so it comes out
 *  the same size and look whatever the box on screen is. */
import { barsOf, ground, pct } from '../../shared/story/chart';
import { downloadCanvas, SAVE_FONT } from '../../shared/lib/save';
import { logoImage } from '../../shared/lib/map-sheet';
import type { DashLayer, DashView } from './dashboard';

const W = 1200;
const PAD = 56;
const ROW = 64;
const MOST = 5;

/** One chart's picture. */
async function draw(l: DashLayer, o: { where: string; size: string; view: DashView; bg: string; logo: HTMLImageElement | null }) {
  const r = barsOf(l.layer, l.key, l.counts);
  const bars = r.bars.filter((b) => b.ha > 0).slice(0, MOST);
  const pie = o.view === 'pie';
  const body = pie ? Math.max(bars.length * ROW, 360) : bars.length * ROW;
  const head = 150;
  const foot = 110;
  const H = head + body + foot;
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H * 2;
  const g = c.getContext('2d')!;
  g.scale(2, 2);
  g.fillStyle = o.bg;
  g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';
  // Title, and what it is of.
  g.fillStyle = '#fff';
  g.font = `700 44px ${SAVE_FONT}`;
  g.fillText(l.layer.name, PAD, PAD + 38, W - 2 * PAD);
  g.fillStyle = 'rgba(255,255,255,0.62)';
  g.font = `400 26px ${SAVE_FONT}`;
  const sub = [o.where, o.size, r.area && r.mapped / r.area < 0.9 ? `mapped on ${pct(r.mapped / r.area)}` : ''].filter(Boolean).join('  ·  ');
  g.fillText(sub, PAD, PAD + 80, W - 2 * PAD);
  const top = head;
  const most = Math.max(...bars.map((b) => b.share), 0.0001);
  // The rows, to the right of the pie when it's a pie.
  const left = pie ? PAD + 380 : PAD;
  const nameW = pie ? 300 : 330;
  bars.forEach((b, i) => {
    const y = top + i * ROW + ROW / 2;
    g.fillStyle = '#fff';
    g.font = `400 27px ${SAVE_FONT}`;
    let x = left;
    if (pie) {
      g.fillStyle = b.colour;
      g.beginPath();
      g.arc(x + 9, y - 2, 9, 0, Math.PI * 2);
      g.fill();
      x += 30;
      g.fillStyle = '#fff';
    }
    g.textAlign = 'left';
    g.fillText(b.label.replace(/_/g, ' '), x, y + 9, nameW);
    if (!pie) {
      const tx = left + nameW + 24, tw = 330;
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.beginPath();
      g.roundRect(tx, y - 9, tw, 18, 9);
      g.fill();
      g.fillStyle = b.colour;
      g.beginPath();
      g.roundRect(tx, y - 9, Math.max((b.share / most) * tw, 18), 18, 9);
      g.fill();
    }
    g.textAlign = 'right';
    g.fillStyle = '#fff';
    g.font = `700 27px ${SAVE_FONT}`;
    g.fillText(pct(b.share), W - PAD - 190, y + 9);
    g.fillStyle = 'rgba(255,255,255,0.62)';
    g.font = `400 24px ${SAVE_FONT}`;
    g.fillText(ground(b.ha), W - PAD, y + 9);
  });
  g.textAlign = 'left';
  if (pie) {
    const cx = PAD + 150, cy = top + body / 2, R = 128;
    g.lineWidth = 56;
    g.lineCap = 'butt';
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
    let a = -Math.PI / 2;
    for (const b of bars) {
      const span = Math.min(b.share, 0.9999) * Math.PI * 2;
      g.strokeStyle = b.colour;
      g.beginPath();
      g.arc(cx, cy, R, a, a + Math.max(span - (span > 0.04 ? 0.012 : 0), 0.002));
      g.stroke();
      a += span;
    }
  }
  // The foot: a line, the logo small, and who made it.
  const fy = H - foot + 22;
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.fillRect(PAD, fy, W - 2 * PAD, 2);
  let x = PAD;
  if (o.logo?.naturalWidth) {
    const h = 40, w = (o.logo.naturalWidth / o.logo.naturalHeight) * h;
    g.drawImage(o.logo, x, fy + 28, w, h);
    x += w + 16;
  }
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.font = `400 24px ${SAVE_FONT}`;
  g.fillText('Created with EcoScapes', x, fy + 28 + 28);
  return c;
}

/** Every chart saved, one PNG each. */
export async function exportCharts(layers: DashLayer[], o: { where: string; size: string; view: DashView; logo: string; bg: string }) {
  await document.fonts?.ready;
  const logo = await logoImage(o.logo).catch(() => null);
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  for (const l of layers) {
    const c = await draw(l, { ...o, logo });
    await downloadCanvas(`ecoscapes-${slug(l.layer.name)}.png`, c);
    c.width = c.height = 0;
  }
}
