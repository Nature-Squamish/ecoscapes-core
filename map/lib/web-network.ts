// In short: The web as a network of themes: each ontology theme one big node, the strongest links between themes as ribbons, and a click opens a theme into its maps.
/** The web, third way: a network of the ontology's themes, so the weave reads
 *  as a few groups and the pathways between them, not a hundred and more
 *  lines. Each theme (Physiography, Wildlife Focal Species, ...) is one node,
 *  sized by how many maps it holds and coloured by the role most of its maps
 *  have (Life, Pressures, Protection). Between them run ribbons, only the
 *  strongest drawn, so the node-and-pathway shape shows. Each pair of maps
 *  counts once. A few maps link to nearly every other map (hubs); they would
 *  make every ribbon look alike, so ribbon widths leave them out, while the
 *  numbers count every link. The key says so. Ribbons bend round the themes
 *  they would cross. Pointing at a theme lights its ribbons and says how many
 *  links each carries; a click opens it.
 *
 *  Open, a theme is a ring of its own maps in the middle with every other
 *  theme round it (on a tall screen, in rows above and below), and a ribbon
 *  to each, starting past the maps' names. The
 *  names sit level beside the ring, nudged apart so none overlap, with a thin
 *  line back to their dot when nudged far. Pointing at a map (its dot or its
 *  name) draws just its links: thin lines to the maps in its own theme, and a
 *  fibre to each other theme it reaches, as thick as how many maps it reaches
 *  there. A map picked opens the same panel as the graph's: what it connects
 *  to, to follow, and a button to put it on the map.
 *
 *  Escape steps back: the find box cleared, then the panel shut, then back to
 *  all themes, and only then on to the page (which shuts the web).
 *
 *  It takes the same layers and network as web.ts (the ring) and web-graph.ts
 *  (the graph), and answers to the same `pick` and `fit`. Drawn on a canvas. */
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import type { WebNet } from './web';

type NetLayer = { id: string; name: string; theme?: string; subtheme?: string };
type Theme = { id: string; name: string; subthemes?: { id: string; name: string }[] };
type Th = SimulationNodeDatum & { id: string; name: string; role: string; colour: string; ids: string[]; r: number };
type Dot = { id: string; name: string; th: Th; role: string; colour: string; deg: number; sub: number };
type Pt = [number, number];
/** A map on the open ring: its dot, and where its name goes (lx is the name's inner end, ly its middle). */
type Slot = { m: Dot; x: number; y: number; lx: number; ly: number; right: boolean; lines: string[]; w: number; h: number };
/** What a view holds: where each theme sits, and for an open theme its ring's radius and the half-size of the ring with its names. */
type Layout = { at: Map<string, Pt>; R: number; hw: number; hh: number };

/** A map linked to at least this share of all the others is a hub: it links to nearly everything. */
const HUB = 0.6;
/** Room kept clear at the sides of the drawing, in screen pixels. Above and below, the tools and the key say how much they need. */
const PAD_X = 24;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** A point along a curve from a to b, bent towards c. */
const along = (a: Pt, c: Pt, b: Pt, t: number): Pt => [
  (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
  (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
];
/** The bend of a ribbon from a to b: `f` of its length out to the side. */
const bendPoint = (a: Pt, b: Pt, f: number): Pt => [(a[0] + b[0]) / 2 - (b[1] - a[1]) * f, (a[1] + b[1]) / 2 + (b[0] - a[0]) * f];
/** A theme's name in lines of about fourteen letters. */
const wrap = (s: string) => {
  if (s.length <= 15) return [s];
  const lines = [''];
  for (const w of s.split(' ')) {
    if (lines.at(-1)!.length + w.length > 14 && lines.at(-1)) lines.push(w);
    else lines[lines.length - 1] = `${lines.at(-1)} ${w}`.trim();
  }
  return lines;
};
/** A map's long name on two lines, broken at the space nearest its middle. */
const split = (s: string) => {
  if (s.length <= 24) return [s];
  let at = -1;
  for (let i = 0; i < s.length; i++) if (s[i] === ' ' && (at < 0 || Math.abs(i - s.length / 2) < Math.abs(at - s.length / 2))) at = i;
  return at < 0 ? [s] : [s.slice(0, at), s.slice(at + 1)];
};
/** Names in a column (wished-for middles `ys` in order, heights `hs`), each as near its wish as it can be without overlapping. Returns their middles. */
const spread = (ys: number[], hs: number[]) => {
  type Run = { i: number; n: number; top: number; h: number };
  const runs: Run[] = [];
  for (let i = 0; i < ys.length; i++) {
    let run: Run = { i, n: 1, top: ys[i] - hs[i] / 2, h: hs[i] };
    // Overlapping the run above: the two become one, centred on what they all wish for.
    while (runs.length && runs.at(-1)!.top + runs.at(-1)!.h > run.top) {
      const up = runs.pop()!;
      run = { i: up.i, n: up.n + run.n, top: 0, h: up.h + run.h };
      let sum = 0, above = 0;
      for (let j = run.i; j < run.i + run.n; j++) {
        sum += ys[j] - above - hs[j] / 2;
        above += hs[j];
      }
      run.top = sum / run.n;
    }
    runs.push(run);
  }
  const out: number[] = [];
  for (const run of runs) {
    let y = run.top;
    for (let j = run.i; j < run.i + run.n; j++) {
      out.push(y + hs[j] / 2);
      y += hs[j];
    }
  }
  return out;
};
/** Where a line from c towards a point leaves a rounded box of half-size hw by hh round c. */
const edge = (c: Pt, hw: number, hh: number, toward: Pt): Pt => {
  const dx = toward[0] - c[0], dy = toward[1] - c[1], d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  const r = 1 / Math.pow(Math.pow(Math.abs(ux) / hw, 4) + Math.pow(Math.abs(uy) / hh, 4), 0.25);
  return [c[0] + ux * r, c[1] + uy * r];
};

export function webNetwork(opts: { layers: NetLayer[]; themes: Theme[]; net: WebNet; onPick: (id: string) => void }) {
  const { net } = opts;
  const roles = Object.keys(net.roles);
  const roleOf = new Map<string, string>();
  for (const r of roles) for (const id of net.roles[r].layers) roleOf.set(id, r);
  const nameOf = (id: string) => net.names[id] ?? opts.layers.find((l) => l.id === id)?.name ?? id;

  // ---- The data: themes, their maps, and how the links fall between them.
  const themes: Th[] = [];
  const dots = new Map<string, Dot>();
  for (const t of opts.themes) {
    const mine = opts.layers.filter((l) => l.theme === t.id && roleOf.has(l.id));
    if (!mine.length) continue;
    const tally = new Map<string, number>();
    for (const l of mine) tally.set(roleOf.get(l.id)!, (tally.get(roleOf.get(l.id)!) ?? 0) + 1);
    const role = [...tally].sort((a, b) => b[1] - a[1])[0][0];
    const th: Th = { id: t.id, name: t.name, role, colour: net.roles[role].colour, ids: mine.map((l) => l.id), r: 16 + Math.sqrt(mine.length) * 5 };
    themes.push(th);
    const subs = t.subthemes?.map((s) => s.id) ?? [];
    for (const l of mine)
      dots.set(l.id, { id: l.id, name: nameOf(l.id), th, role: roleOf.get(l.id)!, colour: net.roles[roleOf.get(l.id)!].colour, deg: 0, sub: Math.max(0, subs.indexOf(l.subtheme ?? '')) });
  }
  const themeById = new Map(themes.map((t) => [t.id, t]));
  /** A map's own list of links (what the panel shows), and every map it is linked with either way. */
  const own = new Map<string, Record<string, string[]>>();
  const near = new Map<string, Set<string>>();
  const touch = (a: string, b: string) => {
    if (!near.has(a)) near.set(a, new Set());
    near.get(a)!.add(b);
  };
  for (const [id, by] of Object.entries(net.links)) {
    if (!dots.has(id)) continue;
    own.set(id, by);
    for (const other of Object.values(by).flat()) {
      if (!dots.has(other) || other === id) continue;
      touch(id, other);
      touch(other, id);
    }
  }
  for (const m of dots.values()) m.deg = near.get(m.id)?.size ?? 0;
  const hubs = [...dots.values()].filter((m) => m.deg >= HUB * (dots.size - 1)).sort((a, b) => b.deg - a.deg);
  const isHub = new Set(hubs.map((m) => m.id));
  // Between each two themes: every link (each pair of maps once), and the ones not through a hub, which size the ribbons.
  const links = new Map<string, number>(), firm = new Map<string, number>();
  for (const [a, others] of near)
    for (const b of others) {
      if (a >= b) continue;
      const ta = dots.get(a)!.th.id, tb = dots.get(b)!.th.id;
      if (ta === tb) continue;
      const key = pairKey(ta, tb);
      links.set(key, (links.get(key) ?? 0) + 1);
      if (!isHub.has(a) && !isHub.has(b)) firm.set(key, (firm.get(key) ?? 0) + 1);
    }
  const maxFirm = Math.max(1, ...firm.values());
  const linksOf = (a: string, b: string) => links.get(pairKey(a, b)) ?? 0;
  /** How strong a pathway is, 0 to 1, from its links not through a hub. */
  const strength = (a: string, b: string) => Math.sqrt((firm.get(pairKey(a, b)) ?? 0) / maxFirm);
  /** How many of `id`'s links reach each theme. */
  const reach = (id: string) => {
    const r = new Map<string, number>();
    for (const o of near.get(id) ?? []) r.set(dots.get(o)!.th.id, (r.get(dots.get(o)!.th.id) ?? 0) + 1);
    return r;
  };
  /** The ribbons the overview draws, weakest first so the strong lie on top: each theme's strongest two, and any pair strong on its own. */
  const shown: string[] = [];
  {
    const byStrength = [...links.keys()].sort((a, b) => (firm.get(b) ?? 0) - (firm.get(a) ?? 0) || links.get(b)! - links.get(a)!);
    const keep = new Set(byStrength.filter((key) => (firm.get(key) ?? 0) >= maxFirm * 0.3));
    for (const t of themes) byStrength.filter((key) => key.split('|').includes(t.id)).slice(0, 2).forEach((key) => keep.add(key));
    shown.push(...byStrength.filter((key) => keep.has(key)).reverse());
  }

  // ---- The overview's layout: themes that share many links settle near each other.
  const wl = [...links.keys()].map((key) => ({ source: key.split('|')[0], target: key.split('|')[1], w: (firm.get(key) ?? 0) / maxFirm }));
  const sim = forceSimulation(themes)
    .force('link', forceLink<Th, SimulationLinkDatum<Th> & { w: number }>(wl).id((n) => n.id).distance((l) => 340 - 220 * l.w).strength((l) => 0.04 + 0.5 * l.w))
    .force('charge', forceManyBody<Th>().strength(-1400))
    .force('collide', forceCollide<Th>((n) => n.r + 90).iterations(3))
    .force('x', forceX<Th>(0).strength(0.03))
    .force('y', forceY<Th>(0).strength(0.03))
    .stop();
  for (let i = 0; i < 500; i++) sim.tick();
  /** Where the themes settled, and where they sit in the overview: that, stretched to the screen's shape. */
  const settled = new Map(themes.map((t) => [t.id, [t.x!, t.y!] as Pt]));
  const home = new Map(settled);

  // ---- The page: the canvas, the controls, the panel.
  const el = document.createElement('div');
  el.className = 'wg';
  const hubNote = hubs.length
    ? `<span class="wg-note" title="${esc(hubs.map((m) => m.name).join(', '))}">Ribbon widths leave out the ${hubs.length} maps that link to nearly everything.</span>`
    : '';
  el.innerHTML =
    `<canvas class="wg-canvas" tabindex="0" role="application" aria-label="The themes of the web and the links between them. Pick a theme to open it into its maps."></canvas>` +
    `<div class="wg-tools">` +
    `<input class="wg-find" type="search" placeholder="Find a map" aria-label="Find a map" autocomplete="off" spellcheck="false" />` +
    `<button type="button" class="wg-zoom" data-z="in" aria-label="Zoom in">+</button>` +
    `<button type="button" class="wg-zoom" data-z="out" aria-label="Zoom out">−</button>` +
    `<button type="button" class="wg-zoom" data-z="fit" aria-label="Show the whole network">⤢</button>` +
    `<button type="button" class="wg-back" hidden>← All themes</button></div>` +
    `<div class="wg-key">${roles.map((r) => `<span><i style="background:${net.roles[r].colour}"></i>${esc(net.roles[r].name)}</span>`).join('')}${hubNote}</div>` +
    `<aside class="wg-panel" hidden></aside>`;
  const canvas = el.querySelector<HTMLCanvasElement>('.wg-canvas')!;
  const ctx = canvas.getContext('2d')!;
  const panel = el.querySelector<HTMLElement>('.wg-panel')!;
  const find = el.querySelector<HTMLInputElement>('.wg-find')!;
  const back = el.querySelector<HTMLButtonElement>('.wg-back')!;
  const tools = el.querySelector<HTMLElement>('.wg-tools')!;
  const key = el.querySelector<HTMLElement>('.wg-key')!;

  let k = 1, tx = 0, ty = 0, W = 0, H = 0, dpr = 1;
  let colour = { ink: '#eef3ee', dim: '#9aa8a0' };
  /** The theme open, or null for the overview; and the map picked or pointed at. */
  let open: string | null = null;
  let picked: string | null = null;
  let hoverMap: string | null = null;
  let hoverTheme: string | null = null;
  /** The theme whose ring is drawn (the open one, or the one just shut while its ring fades), and the ring's radius and half-size with its names. */
  let ringTheme: string | null = null;
  let ring = { R: 0, hw: 0, hh: 0 };
  /** The open ring's maps as last drawn, for pointing at. */
  let slots: Slot[] = [];

  // Where everything is: themes glide between the overview and the open view, and the view glides with them.
  const pos = new Map<string, Pt>(themes.map((t) => [t.id, [...home.get(t.id)!] as Pt]));
  let from = new Map(pos), to = new Map(pos);
  let ringAlpha = 0, ringFrom = 0, ringTo = 0;
  let viewFrom = { k, tx, ty }, viewTo = { k, tx, ty };
  let started = 0, frame = 0;
  /** The screen's shape the overview was last stretched to. */
  let shape = 0;

  const sz = (n: number) => n / Math.sqrt(k);
  const ringDots = new Map(themes.map((t) => [t.id, t.ids.map((i) => dots.get(i)!).sort((a, b) => a.sub - b.sub || a.name.localeCompare(b.name))]));
  /** A ring just big enough for its maps' names at size s (two-line names counting twice), and for the theme's own name inside it. */
  const ringR = (t: Th, s: number) => {
    ctx.font = `600 ${(s * 16) / 12}px system-ui, sans-serif`;
    const inside = Math.max(...wrap(t.name).map((l) => ctx.measureText(l).width)) / 2 + s * 2;
    return Math.max(6 * s, inside, (ringDots.get(t.id)!.reduce((n, m) => n + split(m.name).length, 0) * s * 1.45) / Math.PI);
  };
  /** The open ring's maps round c: dots evenly round it, names level beside them, nudged apart so none overlap. */
  const slotsOf = (t: Th, c: Pt, R: number, s: number): Slot[] => {
    const ds = ringDots.get(t.id)!, n = ds.length, off = s * 0.9, lh = s * 1.2;
    ctx.font = `${s}px system-ui, sans-serif`;
    const out = ds.map((m, i): Slot => {
      // Half a step round from the top, so no dot sits right at the top or the foot.
      const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2;
      const lines = split(m.name);
      return { m, x: c[0] + Math.cos(a) * R, y: c[1] + Math.sin(a) * R, right: Math.cos(a) >= 0, lines, w: Math.max(...lines.map((l) => ctx.measureText(l).width)), h: lines.length * lh + s * 0.25, lx: 0, ly: 0 };
    });
    for (const right of [true, false]) {
      const side = out.filter((q) => q.right === right).sort((p, q) => p.y - q.y);
      const ys = spread(side.map((q) => q.y), side.map((q) => q.h));
      side.forEach((q, i) => {
        q.ly = ys[i];
        const dy = q.ly - c[1], far = R + off;
        q.lx = c[0] + (right ? 1 : -1) * Math.max(R * 0.3, Math.sqrt(Math.max(0, far * far - dy * dy)));
      });
    }
    return out;
  };
  /** Half the width and height of a ring with its names. */
  const boxOf = (ss: Slot[], c: Pt, R: number, s: number) => ({
    hw: Math.max(R, ...ss.map((q) => Math.abs(q.lx - c[0]) + q.w)) + s,
    hh: Math.max(R, ...ss.map((q) => Math.abs(q.ly - c[1]) + q.h / 2)) + s,
  });
  /** A map's dot on the open ring, as last drawn. */
  const slotOf = (id: string) => slots.find((q) => q.m.id === id);

  /** Where each theme sits with `id` open, its names at size s: it in the middle, the rest round it in the order they lay in the overview. */
  const openLayout = (id: string, s: number): Layout => {
    const t = themeById.get(id)!, R = ringR(t, s);
    const { hw, hh } = boxOf(slotsOf(t, [0, 0], R, s), [0, 0], R, s);
    const c = home.get(id)!;
    const angle = (o: Th) => Math.atan2(home.get(o.id)![1] - c[1], home.get(o.id)![0] - c[0]);
    const others = themes.filter((o) => o !== t).sort((a, b) => angle(a) - angle(b));
    const at = new Map<string, Pt>([[id, [0, 0]]]);
    const big = Math.max(...others.map((o) => o.r)), named = s * 4.2;
    if (W / H < 0.9) {
      // Tall screens: the other themes in a row above the ring and a row below it, every other one a step further out so their names have room side by side.
      const top = others.slice(0, Math.ceil(others.length / 2)), foot = others.slice(top.length).reverse();
      const step = big * 2 + named;
      for (const [row, y, out] of [[top, -(hh + big + named + s * 3), -1], [foot, hh + big + s * 3, 1]] as const) {
        const span = Math.max(hw * 1.6, row.length * s * 6.5);
        row.forEach((o, i) => at.set(o.id, [-span / 2 + (span * (i + 0.5)) / row.length, y + (i % 2) * step * out]));
      }
    } else {
      // Wide screens: round the ring on a rounded box, evenly spaced along it, turned to where each lay in the overview.
      const rx = hw + big + s * 7, ry = hh + big + s * 3, steps = 720;
      const pts: Pt[] = [], len = [0];
      for (let i = 0; i <= steps; i++) {
        const a = -Math.PI + (i / steps) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        pts.push([rx * Math.sign(ca) * Math.sqrt(Math.abs(ca)), ry * Math.sign(sa) * Math.sqrt(Math.abs(sa))]);
        if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      }
      const pointAt = (f: number): Pt => {
        const want = (((f % 1) + 1) % 1) * len[steps];
        let i = len.findIndex((l) => l >= want);
        if (i < 0) i = steps;
        return pts[i];
      };
      let best = Infinity, turn = 0;
      for (let r = 0; r < others.length; r++) {
        let cost = 0;
        others.forEach((o, i) => {
          const p = pointAt((i + r + 0.5) / others.length), d = Math.abs(Math.atan2(p[1], p[0]) - angle(o));
          cost += Math.min(d, Math.PI * 2 - d);
        });
        if (cost < best) (best = cost), (turn = r);
      }
      others.forEach((o, i) => {
        const p = pointAt((i + turn + 0.5) / others.length);
        // Names hang below the themes, so those above the ring sit a little higher.
        at.set(o.id, [p[0], p[1] < 0 ? p[1] - named * Math.min(1, -p[1] / ry) : p[1]]);
      });
    }
    return { at, R, hw, hh };
  };
  const overviewLayout = (): Layout => ({ at: new Map(themes.map((t) => [t.id, [...home.get(t.id)!] as Pt])), R: 0, hw: 0, hh: 0 });
  /** The overview stretched to the screen's shape, so it fills the room. */
  const stretch = () => {
    shape = W / H;
    bends.clear();
    const xs = themes.map((t) => settled.get(t.id)![0]), ys = themes.map((t) => settled.get(t.id)![1]);
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    if (!bw || !bh) return;
    const a = Math.max(0.6, Math.min(2.2, W / H / (bw / bh)));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    for (const t of themes) {
      const [x, y] = settled.get(t.id)!;
      home.set(t.id, a >= 1 ? [cx + (x - cx) * a, y] : [x, cy + (y - cy) / a]);
    }
  };
  /** How far each overview ribbon bends, worked out once: the least bend that keeps it clear of the other themes and their names. */
  const bends = new Map<string, number>();
  const bendOf = (key: string) => {
    let f = bends.get(key);
    if (f !== undefined) return f;
    const [a, b] = key.split('|'), p = home.get(a)!, q = home.get(b)!;
    let best = Infinity;
    f = 0;
    for (const tryF of [0.08, -0.08, 0.18, -0.18, 0.3, -0.3, 0.42, -0.42]) {
      const c = bendPoint(p, q, tryF);
      let cost = Math.abs(tryF) * 300;
      for (const t of themes) {
        if (t.id === a || t.id === b) continue;
        const o = home.get(t.id)!;
        for (let i = 1; i < 20; i++) {
          const pt = along(p, c, q, i / 20);
          const disc = t.r + 22 - Math.hypot(pt[0] - o[0], pt[1] - o[1]);
          const name = 34 - Math.hypot(pt[0] - o[0], pt[1] - o[1] - t.r - 26);
          if (disc > 0) cost += disc * disc;
          if (name > 0) cost += name * name * 0.5;
        }
      }
      if (cost < best) (best = cost), (f = tryF);
    }
    bends.set(key, f);
    return f;
  };

  /** The area a layout's drawing takes, names included, with names at size s. */
  const extent = (l: Layout, target: string | null, s: number) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const add = (x: number, y: number) => ((x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)));
    const ts = (s * 13) / 12;
    for (const t of themes) {
      const [x, y] = l.at.get(t.id)!;
      if (t.id === target) {
        add(x - l.hw, y - l.hh);
        add(x + l.hw, y + l.hh);
        continue;
      }
      const ls = wrap(t.name), half = Math.max(t.r, Math.max(...ls.map((n) => n.length)) * ts * 0.3);
      add(x - half, y - t.r);
      add(x + half, y + t.r + ts * 1.25 * (ls.length + 1) + ts * 0.4);
    }
    return { x0, x1, y0, y1 };
  };
  /** Room on the right: the panel's width, while it shows beside the drawing on a wide screen. */
  const padRight = () => (picked && W > 640 ? panel.offsetWidth + 28 : PAD_X);
  /** The zoom and place that show an area whole, clear of the tools above and the key below. */
  const viewOf = (e: ReturnType<typeof extent>) => {
    const top = tools.offsetTop + tools.offsetHeight + 12, foot = (key.offsetHeight || 20) + 24;
    const pr = padRight(), aw = Math.max(60, W - PAD_X - pr), ah = Math.max(60, H - top - foot);
    const kk = Math.min(aw / (e.x1 - e.x0), ah / (e.y1 - e.y0), 1.4);
    return { k: kk, tx: PAD_X + aw / 2 - ((e.x0 + e.x1) / 2) * kk, ty: top + ah / 2 - ((e.y0 + e.y1) / 2) * kk };
  };
  /** A view's layout and the zoom that fits it. Names grow as the zoom shrinks, so the two are settled together. */
  const plan = (target: string | null) => {
    let s = 12, l = overviewLayout(), v = { k, tx, ty };
    for (let i = 0; i < 4; i++) {
      l = target ? openLayout(target, s) : overviewLayout();
      v = viewOf(extent(l, target, s));
      s = 12 / Math.sqrt(v.k);
    }
    return { l, v };
  };
  /** The zoom that fits a layout already made (as when the panel comes or goes, and the themes stay put). */
  const viewFor = (l: Layout) => {
    let v = viewOf(extent(l, open, 12));
    for (let i = 0; i < 3; i++) v = viewOf(extent(l, open, 12 / Math.sqrt(v.k)));
    return v;
  };

  const toWorld = (px: number, py: number) => [(px - tx) / k, (py - ty) / k] as const;
  /** The theme or map under a point: a theme's disc or name, a map's dot or name. */
  const hit = (px: number, py: number): { map?: Dot; theme?: Th } | null => {
    const [x, y] = toWorld(px, py);
    const slack = 10 / k;
    if (open && ringAlpha > 0.5) {
      let best: Dot | undefined, bd = Infinity;
      for (const q of slots) {
        const d = Math.hypot(q.x - x, q.y - y);
        if (d < Math.max(7, slack) && d < bd) (best = q.m), (bd = d);
      }
      if (best) return { map: best };
      const named = slots.find((q) => Math.abs(y - q.ly) <= q.h / 2 && (q.right ? x >= q.lx - 4 && x <= q.lx + q.w + 4 : x <= q.lx + 4 && x >= q.lx - q.w - 4));
      if (named) return { map: named.m };
    }
    for (const t of themes) {
      const p = pos.get(t.id)!;
      if (t.id === open) {
        if (Math.hypot(p[0] - x, p[1] - y) < ring.R * 0.8) return { theme: t };
        continue;
      }
      if (Math.hypot(p[0] - x, p[1] - y) < Math.max(t.r + 6, slack)) return { theme: t };
      const ts = sz(13), ls = wrap(t.name);
      if (Math.abs(x - p[0]) < Math.max(...ls.map((n) => n.length)) * ts * 0.3 && y > p[1] && y < p[1] + t.r + ts * 1.25 * (ls.length + 1)) return { theme: t };
    }
    return null;
  };

  // ---- Drawing.
  const stroke = (a: Pt, c: Pt, b: Pt, style: string | CanvasGradient, width: number, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(c[0], c[1], b[0], b[1]);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const label = (text: string, x: number, y: number, size: number, o: { align?: CanvasTextAlign; bold?: boolean; fill?: string; alpha?: number } = {}) => {
    ctx.font = `${o.bold ? '600 ' : ''}${size}px system-ui, sans-serif`;
    ctx.textAlign = o.align ?? 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.5, size * 0.3);
    ctx.strokeStyle = 'rgba(8,12,10,0.85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = o.fill ?? colour.ink;
    ctx.fillText(text, x, y);
    ctx.globalAlpha = 1;
  };
  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(k, k);
    const focus = hoverTheme ?? (open && !hoverMap && !picked ? open : null);
    const mapFocus = hoverMap ?? picked;
    const rt = ringTheme ? themeById.get(ringTheme)! : null;
    const rc = rt ? pos.get(rt.id)! : null;
    slots = rt && rc && ringAlpha > 0.01 ? slotsOf(rt, rc, ring.R, sz(12)) : [];
    // The ring with its names, as drawn now (names at this zoom's size).
    const box = rt && rc ? boxOf(slots, rc, ring.R, sz(12)) : null;

    // Ribbons between themes: in the overview bent round the others, from an open ring starting past its names.
    const drawRibbon = (a: string, b: string) => {
      const ta = themeById.get(a)!, tb = themeById.get(b)!, on = !!focus && (a === focus || b === focus);
      const st = strength(a, b);
      const alpha = mapFocus ? 0.06 : focus && !on ? 0.06 : on ? 0.62 : 0.16 + 0.34 * st;
      let pa = pos.get(a)!, pb = pos.get(b)!, c: Pt, at = 0.5;
      if (open && box && rc && ringAlpha > 0.5 && (a === open || b === open)) {
        // From the open ring's names to the other theme's edge, its number near the ring, clear of the theme's name.
        // A theme above the ring is met below its name, which hangs between it and the ring.
        const [far, farT] = a === open ? [pb, tb] : [pa, ta];
        const above = far[1] < rc[1] - box.hh * 0.6 && Math.abs(far[0] - rc[0]) < box.hw;
        const aim: Pt = above ? [far[0], far[1] + farT.r + sz(13) * 1.25 * (wrap(farT.name).length + 1)] : far;
        const start = edge(rc, box.hw, box.hh, aim), d = Math.hypot(aim[0] - start[0], aim[1] - start[1]) || 1;
        const gap = above ? sz(4) : farT.r + 3;
        const end: Pt = [aim[0] - ((aim[0] - start[0]) / d) * gap, aim[1] - ((aim[1] - start[1]) / d) * gap];
        [pa, pb] = a === open ? [start, end] : [end, start];
        at = a === open ? 0.3 : 0.7;
        c = bendPoint(pa, pb, 0);
      } else c = bendPoint(pa, pb, open ? 0 : bendOf(pairKey(a, b)));
      const g = ctx.createLinearGradient(pa[0], pa[1], pb[0], pb[1]);
      g.addColorStop(0, ta.colour);
      g.addColorStop(1, tb.colour);
      stroke(pa, c, pb, g, 1.5 + 18 * st, alpha);
      if (on && !mapFocus) {
        const m = along(pa, c, pb, at);
        label(String(linksOf(a, b)), m[0], m[1], sz(12), { bold: true });
      }
    };
    if (open) {
      for (const t of themes) if (t.id !== open && linksOf(open, t.id)) drawRibbon(open, t.id);
    } else {
      for (const key of shown) drawRibbon(...(key.split('|') as [string, string]));
      // The pathways the focus has but the overview leaves out, while it is pointed at.
      if (focus) for (const t of themes) if (t.id !== focus && linksOf(focus, t.id) && !shown.includes(pairKey(focus, t.id))) drawRibbon(...(pairKey(focus, t.id).split('|') as [string, string]));
    }

    // The ring, and the links of the map pointed at: thin lines within the theme, a fibre to each other theme from the end of its name.
    if (rt && rc && ringAlpha > 0.01) {
      ctx.globalAlpha = ringAlpha;
      ctx.strokeStyle = 'rgba(255,255,255,0.13)';
      ctx.lineWidth = 1 / k;
      ctx.beginPath();
      ctx.arc(rc[0], rc[1], ring.R, 0, Math.PI * 2);
      ctx.stroke();
      const me = mapFocus ? slotOf(mapFocus) : undefined;
      if (me) {
        ctx.strokeStyle = me.m.colour;
        ctx.lineWidth = 1.2 / k;
        ctx.globalAlpha = ringAlpha * 0.75;
        ctx.beginPath();
        for (const o of near.get(me.m.id) ?? []) {
          const q = slotOf(o);
          if (!q) continue;
          ctx.moveTo(me.x, me.y);
          ctx.quadraticCurveTo(rc[0] + (me.x + q.x - 2 * rc[0]) * 0.08, rc[1] + (me.y + q.y - 2 * rc[1]) * 0.08, q.x, q.y);
        }
        ctx.stroke();
        const start: Pt = [me.right ? me.lx + me.w + sz(4) : me.lx - me.w - sz(4), me.ly];
        const out = Math.hypot(start[0] - rc[0], start[1] - rc[1]) || 1;
        for (const [tid, n] of reach(me.m.id)) {
          if (tid === rt.id) continue;
          const u = pos.get(tid)!, d = Math.hypot(u[0] - start[0], u[1] - start[1]);
          // Out from the ring first, then round to the theme.
          const c: Pt = [start[0] + ((start[0] - rc[0]) / out) * d * 0.35, start[1] + ((start[1] - rc[1]) / out) * d * 0.35];
          stroke(start, c, u, me.m.colour, 1 + n * 1.3, ringAlpha * 0.85);
          const m = along(start, c, u, 0.8);
          label(`${n}`, m[0], m[1], sz(12), { bold: true, fill: me.m.colour, alpha: ringAlpha });
        }
      }
      ctx.globalAlpha = 1;
    }

    // The themes, their names below them; the open one's name in its ring.
    const lit = mapFocus ? reach(mapFocus) : null;
    for (const t of themes) {
      const p = pos.get(t.id)!;
      if (t.id === ringTheme && ringAlpha > 0.01) {
        ctx.fillStyle = t.colour;
        ctx.globalAlpha = 0.07 + 0.1 * (1 - ringAlpha);
        ctx.beginPath();
        ctx.arc(p[0], p[1], ring.R, 0, Math.PI * 2);
        ctx.fill();
        const ls = wrap(t.name);
        ls.forEach((s, i) => label(s, p[0], p[1] + (i - (ls.length - 1) / 2) * sz(20), sz(16), { bold: true, alpha: ringAlpha }));
        label(`${t.ids.length} maps`, p[0], p[1] + (ls.length / 2) * sz(20) + sz(8), sz(11), { fill: colour.dim, alpha: ringAlpha });
      }
      const dim = lit && !lit.has(t.id) ? 0.25 : focus && t.id !== focus && t.id !== open && !linksOf(focus, t.id) ? 0.35 : 1;
      // The ring's own theme fades its disc as the ring comes in.
      ctx.globalAlpha = dim * (t.id === ringTheme ? 1 - ringAlpha : 1);
      const g = ctx.createRadialGradient(p[0], p[1], t.r * 0.2, p[0], p[1], t.r * 1.7);
      g.addColorStop(0, `${t.colour}55`);
      g.addColorStop(1, `${t.colour}00`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p[0], p[1], t.r * 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = t.colour;
      ctx.beginPath();
      ctx.arc(p[0], p[1], t.id === focus ? t.r + 3 : t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (t.id === ringTheme && ringAlpha > 0.5) continue;
      const ls = wrap(t.name), y0 = p[1] + t.r + sz(16);
      ls.forEach((s, i) => label(s, p[0], y0 + i * sz(16), sz(13), { bold: true, alpha: dim === 1 ? 1 : 0.6 }));
      label(`${t.ids.length} maps`, p[0], y0 + ls.length * sz(16) + sz(1), sz(11), { fill: colour.dim, alpha: dim === 1 ? 1 : 0.5 });
    }

    // The ring's maps: dots on it, names level beside it, with a thin line back to the dot when a name was nudged far.
    if (slots.length) {
      const mine = mapFocus ? near.get(mapFocus) : null;
      const s = sz(12), lh = s * 1.2;
      for (const q of slots) {
        const m = q.m, dim = mapFocus && m.id !== mapFocus && !mine?.has(m.id) ? 0.3 : 1;
        ctx.globalAlpha = ringAlpha * dim;
        const nx = q.right ? q.lx - s * 0.3 : q.lx + s * 0.3;
        if (Math.abs(q.ly - q.y) > s * 0.6) {
          ctx.strokeStyle = colour.dim;
          ctx.lineWidth = 0.8 / k;
          ctx.globalAlpha = ringAlpha * dim * 0.5;
          ctx.beginPath();
          ctx.moveTo(q.x, q.y);
          ctx.lineTo(nx, q.ly);
          ctx.stroke();
          ctx.globalAlpha = ringAlpha * dim;
        }
        ctx.fillStyle = m.colour;
        ctx.beginPath();
        ctx.arc(q.x, q.y, m.id === mapFocus ? 7 : 4.5 + Math.min(3, m.deg / 20), 0, Math.PI * 2);
        ctx.fill();
        if (m.id === picked) {
          ctx.strokeStyle = colour.ink;
          ctx.lineWidth = 2 / k;
          ctx.stroke();
        }
        q.lines.forEach((line, i) =>
          label(line, q.lx, q.ly + (i - (q.lines.length - 1) / 2) * lh, s, { align: q.right ? 'left' : 'right', bold: m.id === mapFocus, fill: dim === 1 ? colour.ink : colour.dim, alpha: ringAlpha * dim }),
        );
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  };

  let queued = false;
  const redraw = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      draw();
    });
  };
  /** Themes and the view glide to where the view they are going to wants them. */
  const tween = (now: number) => {
    const t = Math.min(1, (now - started) / 520), e = ease(t);
    for (const [id, p] of pos) {
      const a = from.get(id)!, b = to.get(id)!;
      p[0] = a[0] + (b[0] - a[0]) * e;
      p[1] = a[1] + (b[1] - a[1]) * e;
    }
    k = viewFrom.k + (viewTo.k - viewFrom.k) * e;
    tx = viewFrom.tx + (viewTo.tx - viewFrom.tx) * e;
    ty = viewFrom.ty + (viewTo.ty - viewFrom.ty) * e;
    ringAlpha = ringFrom + (ringTo - ringFrom) * (ringTo > ringFrom ? Math.max(0, (e - 0.35) / 0.65) : Math.min(1, e / 0.5));
    if (ringAlpha <= 0.01 && !open) ringTheme = null;
    draw();
    frame = t < 1 ? requestAnimationFrame(tween) : 0;
  };
  const glide = (v: { k: number; tx: number; ty: number }) => {
    from = new Map([...pos].map(([id, p]) => [id, [...p] as Pt]));
    viewFrom = { k, tx, ty };
    viewTo = v;
    started = performance.now();
    if (!frame) frame = requestAnimationFrame(tween);
  };
  /** To a theme opened (or null, the overview), gliding. */
  const go = (target: string | null) => {
    open = target;
    if (target) ringTheme = target;
    // Shown or hidden first, as the tools may take another row for it.
    back.hidden = !target;
    const { l, v } = plan(target);
    if (target) ring = { R: l.R, hw: l.hw, hh: l.hh };
    to = l.at;
    ringFrom = ringAlpha;
    ringTo = target ? 1 : 0;
    glide(v);
  };
  /** The view settled again where it is (after a resize, or the fit button), with no glide. */
  const settle = () => {
    if (!W) return;
    const { l, v } = plan(open);
    if (open) ring = { R: l.R, hw: l.hw, hh: l.hh };
    to = l.at;
    if (frame) return glide(v);
    for (const [id, p] of to) pos.set(id, [...p]);
    ({ k, tx, ty } = v);
    ringAlpha = open ? 1 : 0;
    ringTheme = open;
    redraw();
  };

  const resize = () => {
    // Its size as laid out, not as shown: the card grows in as it opens, which would size it small.
    if (!canvas.clientWidth || !canvas.clientHeight) return false;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const cs = getComputedStyle(el);
    colour = { ink: cs.getPropertyValue('--ink').trim() || colour.ink, dim: cs.getPropertyValue('--ink-dim').trim() || colour.dim };
    // Stretched again only when the screen's shape has changed a good deal (a phone turned, a window much resized).
    if (!shape || Math.abs(Math.log(W / H / shape)) > 0.25) stretch();
    return true;
  };
  const zoomAt = (px: number, py: number, factor: number) => {
    const nk = Math.min(5, Math.max(0.25, k * factor));
    const [x, y] = toWorld(px, py);
    k = nk;
    tx = px - x * k;
    ty = py - y * k;
    redraw();
  };

  // ---- The panel, as the graph's: what is picked and what it connects to.
  const renderPanel = () => {
    if (!picked) {
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }
    const m = dots.get(picked)!, by = own.get(picked) ?? {};
    const groups = roles
      .map((r) => {
        const ids = (by[r] ?? []).filter((i) => dots.has(i));
        if (!ids.length) return '';
        return (
          `<h4><i style="background:${net.roles[r].colour}"></i>${esc(net.roles[r].name)} <span>${ids.length}</span></h4>` +
          `<ul>${ids.map((i) => `<li><button type="button" data-go="${esc(i)}"><i style="background:${dots.get(i)!.colour}"></i>${esc(nameOf(i))}</button></li>`).join('')}</ul>`
        );
      })
      .join('');
    const total = Object.values(by).flat().filter((i) => dots.has(i)).length;
    panel.innerHTML =
      `<button type="button" class="wg-x" aria-label="Close">×</button>` +
      `<p class="wg-eyebrow" style="color:${m.colour}">${esc(net.roles[m.role].name)} · ${esc(m.th.name)}</p>` +
      `<h3>${esc(m.name)}</h3>` +
      `<p class="wg-count">${total ? `Connects to ${total} map${total === 1 ? '' : 's'}` : 'No connections of its own. Other maps connect to it.'}</p>` +
      `<button type="button" class="wg-show">Show on the map</button>` +
      `<div class="wg-groups">${groups}</div>`;
    panel.hidden = false;
    panel.scrollTop = 0;
  };
  /** A map picked (or none): its theme opened first if it isn't, the panel read, and the view making room for the panel. */
  const pick = (id: string | null) => {
    const was = !!picked;
    picked = id && dots.has(id) ? id : null;
    renderPanel();
    if (picked && open !== dots.get(picked)!.th.id) go(dots.get(picked)!.th.id);
    else if (was !== !!picked && W > 640) glide(viewFor({ at: to, ...ring }));
    else redraw();
  };
  /** Back to the overview, nothing picked. */
  const overview = () => {
    picked = null;
    renderPanel();
    go(null);
  };

  // ---- Pointers: a drag on the background moves the view; a tap opens a theme, or picks a map.
  const pts = new Map<number, { x: number; y: number }>();
  let drag: { moved: boolean; sx: number; sy: number } | null = null;
  let pinch = 0;
  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  canvas.addEventListener('pointerdown', (e) => {
    // Kept on the canvas while held (a pointer already gone can't be, which is fine).
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    const [x, y] = local(e);
    pts.set(e.pointerId, { x, y });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      drag = null;
      return;
    }
    drag = { moved: false, sx: x, sy: y };
  });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = local(e);
    const prev = pts.get(e.pointerId);
    if (prev) pts.set(e.pointerId, { x, y });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
      pinch = d;
      return;
    }
    if (drag && prev) {
      if (Math.hypot(x - drag.sx, y - drag.sy) > 4) drag.moved = true;
      if (drag.moved) {
        tx += x - prev.x;
        ty += y - prev.y;
        redraw();
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      const h = hit(x, y);
      const hm = h?.map?.id ?? null, ht = h?.theme?.id ?? null;
      if (hm !== hoverMap || ht !== hoverTheme) {
        hoverMap = hm;
        hoverTheme = ht === open ? null : ht;
        canvas.style.cursor = h ? 'pointer' : 'grab';
        redraw();
      }
    }
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = 0;
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved || e.type !== 'pointerup') return;
    const h = hit(d.sx, d.sy);
    if (h?.map) pick(h.map.id);
    else if (h?.theme && h.theme.id !== open) {
      picked = null;
      renderPanel();
      go(h.theme.id);
    } else if (open) overview(); // The open theme's middle, or the background: back to all themes.
    else redraw();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => {
    if (hoverMap || hoverTheme) {
      hoverMap = hoverTheme = null;
      redraw();
    }
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    },
    { passive: false },
  );
  canvas.addEventListener('keydown', (e) => {
    const s = 40;
    if (e.key === 'ArrowLeft') tx += s;
    else if (e.key === 'ArrowRight') tx -= s;
    else if (e.key === 'ArrowUp') ty += s;
    else if (e.key === 'ArrowDown') ty -= s;
    else if (e.key === '+' || e.key === '=') zoomAt(W / 2, H / 2, 1.25);
    else if (e.key === '-') zoomAt(W / 2, H / 2, 0.8);
    else return;
    e.preventDefault();
    redraw();
  });
  // Escape steps back one thing at a time. Listened for on the window's way down, and made before the
  // page's own Escape (map/page/start.ts, which shuts the web), so it is heard first.
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !el.isConnected || el.closest('[hidden]')) return;
      if (document.activeElement === find && find.value) find.value = '';
      else if (picked) pick(null);
      else if (open) overview();
      else return;
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    true,
  );
  tools.addEventListener('click', (e) => {
    const t = e.target as Element, z = t.closest<HTMLElement>('.wg-zoom')?.dataset.z;
    if (z === 'in') zoomAt(W / 2, H / 2, 1.3);
    else if (z === 'out') zoomAt(W / 2, H / 2, 1 / 1.3);
    else if (z === 'fit') settle();
    else if (t.closest('.wg-back')) overview();
  });
  panel.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('.wg-x')) pick(null);
    else if (t.closest('.wg-show') && picked) opts.onPick(picked);
    else {
      const g = t.closest<HTMLElement>('[data-go]')?.dataset.go;
      if (g) pick(g);
    }
  });
  /** The map the find box means: a name starting with what is typed, or else holding it. */
  const match = () => {
    const q = find.value.trim().toLowerCase();
    if (!q) return undefined;
    const all = [...dots.values()];
    return all.find((m) => m.name.toLowerCase().startsWith(q)) ?? all.find((m) => m.name.toLowerCase().includes(q));
  };
  find.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const m = match();
    if (m) pick(m.id);
  });
  new ResizeObserver(() => resize() && settle()).observe(canvas);

  return Object.assign(el, {
    /** Sized to where it is, and everything in view. Needs it on screen, where the canvas has a size. */
    fit() {
      if (resize()) settle();
    },
    /** Keep this map picked (null: none, back to the overview with the find box empty). */
    pick(id: string | null) {
      if (id) return pick(id);
      find.value = '';
      hoverMap = hoverTheme = null;
      if (open || picked) overview();
    },
  });
}
