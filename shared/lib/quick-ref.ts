// In short: H labels everything on screen at once, for a story or /map: a box round each part, what it does, and an arrow.
import { REF } from './help-stops.mjs';
import './quick-ref.css';

type Box = { left: number; top: number; right: number; bottom: number };
const SVG = 'http://www.w3.org/2000/svg';

/** What is showing of a part's selectors, as one box; null where none is. */
function boxOf(at: string[]): Box | null {
  const rs = at.flatMap((sel) =>
    [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight),
  );
  if (!rs.length) return null;
  return {
    left: Math.max(2, Math.min(...rs.map((r) => r.left))), top: Math.max(2, Math.min(...rs.map((r) => r.top))),
    right: Math.min(innerWidth - 2, Math.max(...rs.map((r) => r.right))), bottom: Math.min(innerHeight - 2, Math.max(...rs.map((r) => r.bottom))),
  };
}

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Where a label goes: beside its part, at the first clear spot going out from
 *  it, over no other label and as little of the other parts as it can. */
function spot(w: number, h: number, part: Box, parts: Box[], taken: Box[]): Box {
  const cx = (part.left + part.right) / 2, cy = (part.top + part.bottom) / 2;
  let best: Box | null = null, least = Infinity;
  for (const gap of [28, 56, 96, 150, 220]) {
    for (const slide of [0, -0.6, 0.6, -1.2, 1.2, -2, 2]) {
      for (const [x, y] of [
        [cx - w / 2 + slide * w, part.top - gap - h], [cx - w / 2 + slide * w, part.bottom + gap],
        [part.left - gap - w, cy - h / 2 + slide * h * 1.4], [part.right + gap, cy - h / 2 + slide * h * 1.4],
      ]) {
        const left = clamp(x, 8, innerWidth - w - 8), top = clamp(y, 8, innerHeight - h - 8);
        const b = { left, top, right: left + w, bottom: top + h };
        const room = { left: left - 6, top: top - 6, right: b.right + 6, bottom: b.bottom + 6 };
        const lx = left + w / 2, ly = top + h / 2;
        const cost = taken.reduce((s, t) => s + overlap(room, t) * 50, 0) + parts.reduce((s, p) => s + overlap(room, p) * (p === part ? 20 : 3), 0) + Math.hypot(lx - cx, ly - cy);
        if (cost < least) (least = cost), (best = b);
      }
    }
  }
  return best!;
}

let shown: HTMLElement | null = null;

function close() {
  if (!shown) return;
  shown.remove();
  shown = null;
  dispatchEvent(new CustomEvent('story:tour', { detail: false }));
}

function open() {
  const kind = document.querySelector('.beat') ? 'story' : 'map';
  const found = REF[kind].flatMap(([at, words]) => {
    const box = boxOf(at);
    return box ? [{ box, words }] : [];
  });
  const el = document.createElement('div');
  el.className = 'quick-ref';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'What each part of the screen does');
  const lines = document.createElementNS(SVG, 'svg');
  lines.innerHTML = '<defs><marker id="qr-head" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L8 4L0 8z"/></marker>' +
    '<mask id="qr-holes"><rect width="100%" height="100%" fill="#fff"/></mask></defs><rect class="qr-dim" width="100%" height="100%" mask="url(#qr-holes)"/>';
  const holes = lines.querySelector('mask')!;
  const hint = document.createElement('p');
  hint.className = 'qr-hint';
  hint.textContent = 'Press H or click anywhere to close';
  el.append(lines, hint);
  // The narration waits while it's up, as it does for the tour.
  dispatchEvent(new CustomEvent('story:tour', { detail: true }));
  document.body.append((shown = el));
  const h = hint.getBoundingClientRect();
  const parts = found.map((f) => f.box), taken: Box[] = [h];
  // The small parts first: they have the fewest places a label can sit.
  const order = [...found].sort((a, b) => (a.box.right - a.box.left) * (a.box.bottom - a.box.top) - (b.box.right - b.box.left) * (b.box.bottom - b.box.top));
  for (const { box, words } of order) {
    const ring = document.createElement('div');
    ring.className = 'qr-box';
    Object.assign(ring.style, { left: `${box.left - 3}px`, top: `${box.top - 3}px`, width: `${box.right - box.left + 6}px`, height: `${box.bottom - box.top + 6}px` });
    // The part itself shows through the dimming, as bright as ever.
    const hole = document.createElementNS(SVG, 'rect');
    for (const [k, v] of Object.entries({ x: box.left - 3, y: box.top - 3, width: box.right - box.left + 6, height: box.bottom - box.top + 6, rx: 10, fill: '#000' })) hole.setAttribute(k, String(v));
    holes.append(hole);
    const label = document.createElement('p');
    label.className = 'qr-label';
    label.textContent = words;
    el.append(ring, label);
    const at = spot(label.offsetWidth, label.offsetHeight, box, parts, taken);
    taken.push(at);
    Object.assign(label.style, { left: `${at.left}px`, top: `${at.top}px` });
    // From the label's nearest edge to the part's.
    const x2 = clamp((at.left + at.right) / 2, box.left, box.right), y2 = clamp((at.top + at.bottom) / 2, box.top, box.bottom);
    const x1 = clamp(x2, at.left, at.right), y1 = clamp(y2, at.top, at.bottom);
    if (Math.hypot(x2 - x1, y2 - y1) < 6) continue;
    const line = document.createElementNS(SVG, 'line');
    for (const [k, v] of Object.entries({ x1, y1, x2, y2, 'marker-end': 'url(#qr-head)' })) line.setAttribute(k, String(v));
    lines.append(line);
  }
  el.addEventListener('click', close);
  el.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
}

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
  if (shown) {
    // Any key closes it, and does nothing else.
    e.preventDefault();
    e.stopImmediatePropagation();
    return close();
  }
  if (e.key.toLowerCase() !== 'h' || e.repeat) return;
  if ((e.target as Element | null)?.closest?.('input:not([type="range"]), textarea, select, [contenteditable]')) return;
  if (document.querySelector('.help-tour, .guide-offer, .tour-offer') || document.body.classList.contains('presenting')) return;
  // A computer's screen, like the tour.
  if (!matchMedia('(min-width: 900px) and (min-height: 560px)').matches) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  open();
}, true);
addEventListener('resize', close);
