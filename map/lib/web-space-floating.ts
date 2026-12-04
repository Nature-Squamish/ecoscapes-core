// In short: The floating-nodes 3D web (press W on the 3D view): every map a node in open space, no threads at rest, its threads lit on pointing.
/** The web, fourth way: the same maps and links as the network view, but
 *  hung in open space with no balls, bands or boxes. Every map is a node of
 *  its own. Maps linked as Life drift into loose neighbourhoods; Pressures and
 *  Protection pull far more gently, and a map that links to nearly everything
 *  pulls less for each link, so it cannot gather the whole web into a knot.
 *
 *  Drag to turn it, scroll or pinch to come closer, arrow keys to move. It
 *  turns slowly by itself until first touched, and every node breathes a
 *  little. At rest no thread is drawn at all (1,800 of them are a hairball):
 *  closeness is the only sign of kinship until a map is pointed at.
 *
 *  Pointing at a map, or picking one, dims the rest and lights its own
 *  threads (the broad ties of hubs, maps that link to nearly everything, are
 *  kept faint so the near companions show first, and hubs sit on the outside): steady where the two link each way, and a pulse running from one
 *  to the other where the link goes one way only. Links are read both ways, so
 *  a map others link to (and has no list of its own) still shows what it is
 *  tied to. The maps the network starts from (`starts`) glow and are named at
 *  rest. A dashed trail follows the maps picked, one after another. The three
 *  strands at the bottom are lenses: switch one off and the web is read
 *  without it (one always stays on).
 *
 *  Escape steps back: the find box cleared, then the panel shut, then on to
 *  the page (which shuts the web).
 *
 *  Same layers and network as web-network.ts, and the same `pick` and `fit`.
 *  Drawn on a canvas with its own perspective, so nothing more loads. */
import type { WebNet } from './web';

type NetLayer = { id: string; name: string; theme?: string; subtheme?: string };
type Theme = { id: string; name: string; subthemes?: { id: string; name: string }[] };
type V3 = [number, number, number];
type Node = { i: number; id: string; name: string; role: number; colour: string; deg: number; start: boolean; hub: boolean; p: V3; v: V3; ph: V3 };
/** One tie between two maps, a < b. `fwd` / `rev` are the strands (bits) each way it was listed. */
type Edge = { a: number; b: number; fwd: number; rev: number; off: V3; ph: number; spd: number };
type Near = { e: number; o: number };
type Scr = { x: number; y: number; z: number; s: number };

/** How far the eye is from the middle, in layout units; less is more perspective. */
const EYE = 1500;
/** How hard each strand pulls maps together. Life is the main one. */
const PULL: Record<string, number> = { life: 1 };
const PULL_OTHER = 0.12;
/** A map linked to at least this share of the others is a hub: it links to nearly everything. */
const HUB = 0.25;
/** How far hubs are pushed out from the middle, so they ring the web instead of sitting in it. */
const HUB_OUT = 1.3;
/** How far a node drifts as it breathes, in layout units. */
const DRIFT = 3;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a: V3, f: number): V3 => [a[0] * f, a[1] * f, a[2] * f];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
/** A slug made readable: wetland-riparian-habitat -> Wetland riparian habitat. */
const tidy = (id: string) => {
  const s = id.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** Small repeatable random numbers, so the layout is the same each time. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hex = (c: string, a: number) =>
  /^#[0-9a-f]{6}$/i.test(c) ? c + Math.round(clamp(a, 0, 1) * 255).toString(16).padStart(2, '0') : c;
const quad = (a: Scr, c: Scr, b: Scr, t: number) => {
  const u = 1 - t;
  return [u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y] as const;
};

export function webSpaceFloating(opts: { layers: NetLayer[]; themes?: Theme[]; net: WebNet; onPick: (id: string) => void }) {
  const { net } = opts;
  const roles = Object.keys(net.roles);
  const roleIx = new Map(roles.map((r, i) => [r, i]));
  const roleOf = new Map<string, number>();
  roles.forEach((r, i) => { for (const id of net.roles[r].layers) if (!roleOf.has(id)) roleOf.set(id, i); });
  const layerName = new Map(opts.layers.map((l) => [l.id, l.name]));
  const nameOf = (id: string) => {
    const n = net.names?.[id] ?? layerName.get(id);
    return n && n !== id ? n : tidy(id);
  };

  // ---- The nodes: every map that is in the network, with or without a list of its own.
  const byId = new Map<string, Node>();
  const nodes: Node[] = [];
  const rand = seeded(20241);
  const add = (id: string, role: number) => {
    if (byId.has(id)) return byId.get(id)!;
    const n: Node = { i: nodes.length, id, name: nameOf(id), role, colour: net.roles[roles[role]]?.colour ?? '#9aa8a0', deg: 0, start: false, hub: false, p: [0, 0, 0], v: [0, 0, 0], ph: [rand() * 6.28, rand() * 6.28, rand() * 6.28] };
    byId.set(id, n);
    nodes.push(n);
    return n;
  };
  for (const [id, r] of roleOf) add(id, r);
  const links = net.links ?? {};
  for (const [id, by] of Object.entries(links)) {
    const strands = Object.keys(by).filter((s) => roleIx.has(s));
    if (!strands.length) continue;
    add(id, roleOf.get(id) ?? roleIx.get(strands[0])!);
    for (const s of strands) for (const o of by[s]) add(o, roleOf.get(o) ?? roleIx.get(s)!);
  }
  const N = nodes.length;
  for (const id of (net as WebNet & { starts?: string[] }).starts ?? []) {
    const n = byId.get(id);
    if (n) n.start = true;
  }

  // ---- The ties, read both ways: A listing B and B listing A are one tie.
  const edges: Edge[] = [];
  const edgeAt = new Map<number, number>();
  const near: Near[][] = nodes.map(() => []);
  for (const [id, by] of Object.entries(links)) {
    const x = byId.get(id);
    if (!x) continue;
    for (const [s, list] of Object.entries(by)) {
      const bit = roleIx.get(s);
      if (bit === undefined) continue;
      for (const oid of list) {
        const y = byId.get(oid);
        if (!y || y === x) continue;
        const a = Math.min(x.i, y.i), b = Math.max(x.i, y.i), key = a * N + b;
        let k = edgeAt.get(key);
        if (k === undefined) {
          k = edges.length;
          edgeAt.set(key, k);
          edges.push({ a, b, fwd: 0, rev: 0, off: [0, 0, 0], ph: rand(), spd: 0.6 + rand() * 0.8 });
          near[a].push({ e: k, o: b });
          near[b].push({ e: k, o: a });
        }
        if (x.i === a) edges[k].fwd |= 1 << bit;
        else edges[k].rev |= 1 << bit;
      }
    }
  }
  for (const n of nodes) {
    n.deg = near[n.i].length;
    n.hub = n.deg >= HUB * (N - 1);
  }
  const bitsOf = (e: Edge) => e.fwd | e.rev;
  const pullOf = (e: Edge) => {
    let w = 0;
    roles.forEach((r, i) => { if (bitsOf(e) & (1 << i)) w += PULL[r] ?? PULL_OTHER; });
    return w;
  };

  // ---- The layout: Life ties draw maps into loose neighbourhoods; the rest tug lightly; hubs tug less for each tie.
  {
    nodes.forEach((n, i) => {
      const y = 1 - (2 * i + 1) / Math.max(1, N), rr = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.399963, r = 260 * (0.6 + rand() * 0.6);
      n.p = [Math.cos(a) * rr * r, y * r, Math.sin(a) * rr * r];
    });
    const w = edges.map(pullOf);
    const hubDamp = nodes.map((n) => 1 / Math.sqrt(1 + n.deg));
    const ITER = 420;
    for (let it = 0; it < ITER; it++) {
      const cool = 1 - it / ITER, f = nodes.map((): V3 => [0, 0, 0]);
      for (let i = 0; i < N; i++)
        for (let j = i + 1; j < N; j++) {
          const d = sub3(nodes[j].p, nodes[i].p), dist = Math.max(1, len3(d));
          if (dist > 600) continue;
          const g = 7000 / (dist * dist) + (dist < 34 ? (34 - dist) * 0.4 : 0);
          const u = mul3(d, g / dist);
          f[i] = sub3(f[i], u);
          f[j] = add3(f[j], u);
        }
      edges.forEach((e, k) => {
        const d = sub3(nodes[e.b].p, nodes[e.a].p), dist = Math.max(1, len3(d));
        const rest = 60 + 130 * (1 - Math.min(1, w[k])), g = 0.05 * Math.min(1.4, w[k]) * (dist - rest);
        const u = mul3(d, 1 / dist);
        f[e.a] = add3(f[e.a], mul3(u, g * hubDamp[e.a]));
        f[e.b] = sub3(f[e.b], mul3(u, g * hubDamp[e.b]));
      });
      nodes.forEach((n, i) => {
        f[i] = sub3(f[i], mul3(n.p, 0.006));
        const step = mul3(f[i], 0.5 * cool + 0.04);
        const m = len3(step);
        n.p = add3(n.p, m > 24 ? mul3(step, 24 / m) : step);
      });
    }
    const mid = mul3(nodes.reduce((s, n) => add3(s, n.p), [0, 0, 0] as V3), 1 / Math.max(1, N));
    for (const n of nodes) n.p = sub3(n.p, mid);
    // Hubs tie to nearly everything, so they sit out on the edge of the web, not in the middle of it.
    for (const n of nodes) if (n.hub) n.p = mul3(n.p, HUB_OUT);
    // Each thread bows a little to one side, the same way every time.
    for (const e of edges) {
      const d = sub3(nodes[e.b].p, nodes[e.a].p);
      const r: V3 = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
      const c: V3 = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
      const cl = len3(c) || 1;
      e.off = mul3(c, (0.16 * len3(d)) / cl);
    }
  }
  const reachOut = Math.max(100, ...nodes.map((n) => len3(n.p)));

  // ---- The page.
  const el = document.createElement('div');
  el.className = 'wg';
  el.innerHTML =
    `<canvas class="wg-canvas" tabindex="0" role="application" aria-label="The maps of the web floating in three dimensions. Drag to turn it, scroll to zoom, pick a map to follow its connections."></canvas>` +
    `<div class="wg-tools">` +
    `<input class="wg-find" type="search" placeholder="Find a map" aria-label="Find a map" autocomplete="off" spellcheck="false" />` +
    `<button type="button" class="wg-zoom" data-z="in" aria-label="Zoom in">+</button>` +
    `<button type="button" class="wg-zoom" data-z="out" aria-label="Zoom out">−</button>` +
    `<button type="button" class="wg-zoom" data-z="fit" aria-label="Show the whole network">⤢</button>` +
    `<button type="button" class="wg-back" hidden>← All maps</button></div>` +
    `<div class="wg-key">${roles.map((r, i) => `<button type="button" class="wg-lens" data-lens="${i}" aria-pressed="true" title="Show or hide ${esc(net.roles[r].name)} connections"><i style="background:${net.roles[r].colour}"></i>${esc(net.roles[r].name)}</button>`).join('')}` +
    `<span class="wg-note">Drag to turn it. Scroll to zoom.</span></div>` +
    `<aside class="wg-panel" hidden></aside>`;
  const canvas = el.querySelector<HTMLCanvasElement>('.wg-canvas')!;
  const ctx = canvas.getContext('2d')!;
  const panel = el.querySelector<HTMLElement>('.wg-panel')!;
  const find = el.querySelector<HTMLInputElement>('.wg-find')!;
  const back = el.querySelector<HTMLButtonElement>('.wg-back')!;
  const tools = el.querySelector<HTMLElement>('.wg-tools')!;
  const key = el.querySelector<HTMLElement>('.wg-key')!;

  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1;
  let colour = { ink: '#eef3ee', dim: '#9aa8a0' };
  let picked: number | null = null;
  let hover: number | null = null;
  let active = (1 << roles.length) - 1;
  const trail: number[] = [];

  const cam = { yaw: 0.6, pitch: -0.32, k: 1, at: [0, 0, 0] as V3, shift: 0 };
  const goal = { k: 1, at: [0, 0, 0] as V3, shift: 0, yaw: null as number | null, pitch: null as number | null };
  let vYaw = 0, vPitch = 0;
  let spin = !still;
  let running = false;

  const fitK = () => (0.45 * Math.min(W, H * 1.1)) / (reachOut + 20);
  const shiftFor = () => (picked !== null && W > 640 ? -(panel.offsetWidth + 20) / 2 : 0);

  const project = (p: V3): Scr => {
    const x = p[0] - cam.at[0], y = p[1] - cam.at[1], z = p[2] - cam.at[2];
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const s = EYE / Math.max(200, EYE + z2);
    return { x: W / 2 + cam.shift + x1 * cam.k * s, y: H / 2 + 12 + y2 * cam.k * s, z: z2, s };
  };
  const depth = (z: number) => clamp(1 - ((z + reachOut) / (2 * reachOut)) * 0.6, 0.35, 1);

  // Where each node and thread-bend is right now (breathing included).
  const pos: V3[] = nodes.map((n) => [...n.p] as V3);
  let ns: Scr[] = [];
  let cs: Scr[] = [];
  const place = (t: number) => {
    nodes.forEach((n, i) => {
      pos[i] = still ? n.p : [n.p[0] + Math.sin(t * 0.00061 + n.ph[0]) * DRIFT, n.p[1] + Math.sin(t * 0.00047 + n.ph[1]) * DRIFT, n.p[2] + Math.sin(t * 0.00073 + n.ph[2]) * DRIFT];
    });
    ns = pos.map(project);
    cs = edges.map((e) => project(add3(mul3(add3(pos[e.a], pos[e.b]), 0.5), e.off)));
  };
  const shown = (e: Edge) => (bitsOf(e) & active) !== 0;
  /** The strand an edge is drawn as: the first of the three it carries that is switched on. */
  const strandOf = (e: Edge) => {
    const m = bitsOf(e) & active;
    for (let i = 0; i < roles.length; i++) if (m & (1 << i)) return i;
    return 0;
  };

  // ---- Drawing.
  type Box = [number, number, number, number];
  let placed: Box[] = [];
  const free = (b: Box) => !placed.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  const label = (text: string, x: number, y: number, size: number, o: { bold?: boolean; fill?: string; alpha?: number; force?: boolean } = {}) => {
    ctx.font = `${o.bold ? '600 ' : ''}${size}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width;
    const box: Box = [x - 2, y - size / 2 - 1, x + w + 2, y + size / 2 + 1];
    if (!o.force && !free(box)) return false;
    placed.push(box);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(8,12,10,0.85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = o.fill ?? colour.ink;
    ctx.fillText(text, x, y);
    ctx.globalAlpha = 1;
    return true;
  };
  const radius = (n: Node) => (2.6 + Math.min(3, Math.sqrt(n.deg) / 4)) * (n.start ? 1.5 : 1);

  const draw = (t: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!W) return;
    placed = [];
    place(t);
    const focus = hover ?? picked;
    const nb = focus !== null ? near[focus].filter((q) => shown(edges[q.e])) : [];
    const lit = new Set<number>(nb.map((q) => q.o));
    const phase = still ? 0.35 : t / 1000;

    // The trail of maps visited: a dashed, softly glowing path.
    if (trail.length > 1) {
      ctx.save();
      ctx.setLineDash([3, 7]);
      ctx.lineDashOffset = -phase * 8;
      ctx.lineCap = 'round';
      ctx.shadowColor = colour.ink;
      ctx.shadowBlur = 8;
      for (let i = 1; i < trail.length; i++) {
        const a = ns[trail[i - 1]], b = ns[trail[i]];
        ctx.globalAlpha = 0.18 + 0.5 * (i / trail.length);
        ctx.strokeStyle = colour.ink;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - 18, b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // The threads of the map in focus, bright: steady for both ways, a travelling pulse for one way.
    for (const q of nb) {
      const e = edges[q.e], i = q.e, a = ns[e.a], c = cs[i], b = ns[e.b];
      const fw = e.fwd & active, rv = e.rev & active, mutual = !!fw && !!rv;
      const colr = net.roles[roles[strandOf(e)]].colour;
      ctx.lineCap = 'round';
      ctx.strokeStyle = colr;
      // Ties through a hub are broad, not local: faint, so the nearer companions read first (unless the hub itself is in focus).
      const broad = nodes[q.o].hub && !nodes[focus!].hub ? 0.3 : nodes[focus!].hub ? Math.min(1, 14 / nb.length) : 1;
      ctx.globalAlpha = (mutual ? 0.85 : 0.45) * broad;
      ctx.lineWidth = mutual ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
      ctx.stroke();
      if (!mutual && broad > 0.5) {
        // The pulse runs from the map that lists the other, to the one listed.
        const dir = fw ? 1 : -1;
        for (let k = 0; k < 3; k++) {
          const f = (phase * 0.45 + k / 3 + e.ph) % 1, tt = dir > 0 ? f : 1 - f;
          const [x, y] = quad(a, c, b, tt);
          const [x2, y2] = quad(a, c, b, clamp(tt - dir * 0.05, 0, 1));
          ctx.globalAlpha = 0.9 * Math.sin(Math.PI * f);
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = colr;
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.fillStyle = colour.ink;
          ctx.beginPath();
          ctx.arc(x, y, 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;

    // The nodes, far ones first.
    const order = nodes.map((n) => n.i).sort((x, y) => ns[y].z - ns[x].z);
    const sq = Math.sqrt(cam.k);
    for (const i of order) {
      const n = nodes[i], p = ns[i];
      const on = i === focus, near1 = lit.has(i);
      const dim = focus === null ? 1 : on ? 1 : near1 ? (n.hub && !nodes[focus].hub ? 0.4 : 1) : n.start ? 0.3 : 0.14;
      const r = radius(n) * p.s * sq * (on ? 1.7 : near1 ? 1.25 : 1);
      const a = dim * depth(p.z);
      if (n.start || on) {
        const R = r * (n.start ? 4.2 : 3.2) * (1 + (still ? 0 : 0.12 * Math.sin(phase * 1.4 + n.ph[0])));
        const g = ctx.createRadialGradient(p.x, p.y, r * 0.6, p.x, p.y, R);
        g.addColorStop(0, hex(n.colour, 0.55));
        g.addColorStop(1, hex(n.colour, 0));
        ctx.globalAlpha = a;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = n.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      if (i === picked) {
        ctx.strokeStyle = colour.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (trail.includes(i)) {
        ctx.strokeStyle = hex(colour.ink, 0.5);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Names over everything, none over another: the one in focus first, then what it links to, then the trailheads.
    const named = (i: number, o: { force?: boolean; bold?: boolean; fill?: string } = {}) => {
      const n = nodes[i], p = ns[i];
      label(n.name, p.x + radius(n) * p.s * sq + 6, p.y, n.start || o.bold ? 13 : 12, { ...o, bold: o.bold || n.start, alpha: depth(p.z) });
    };
    if (focus !== null) {
      named(focus, { force: true, bold: true, fill: nodes[focus].colour });
      if (nb.length <= 28) [...lit].filter((i) => !nodes[i].hub || nodes[focus].hub).sort((x, y) => ns[x].z - ns[y].z).forEach((i) => named(i));
      for (const tr of trail) if (tr !== focus && !lit.has(tr)) named(tr);
    } else {
      for (const n of nodes) if (n.start) named(n.i);
      for (const tr of trail) named(tr);
      if (cam.k > fitK() * 2.4) [...nodes].sort((x, y) => ns[x.i].z - ns[y.i].z).forEach((n) => named(n.i));
    }
  };

  // ---- Moving: always a little alive; the camera eases and turns with a flick.
  const step = (t: number) => {
    running = false;
    if (el.closest('[hidden]') || !el.isConnected) return;
    const e = 0.14;
    cam.k += (goal.k - cam.k) * e;
    cam.shift += (goal.shift - cam.shift) * e;
    cam.at = add3(cam.at, mul3(sub3(goal.at, cam.at), e));
    if (goal.yaw !== null) {
      cam.yaw += (goal.yaw - cam.yaw) * e;
      if (Math.abs(goal.yaw - cam.yaw) < 1e-3) goal.yaw = null;
    }
    if (goal.pitch !== null) {
      cam.pitch += (goal.pitch - cam.pitch) * e;
      if (Math.abs(goal.pitch - cam.pitch) < 1e-3) goal.pitch = null;
    }
    cam.yaw += vYaw + (spin ? 0.0014 : 0);
    cam.pitch = clamp(cam.pitch + vPitch, -1.45, 1.45);
    vYaw *= 0.93;
    vPitch *= 0.93;
    draw(t);
    // Reduced motion: only keep drawing while something is moving.
    const moving = Math.abs(vYaw) > 1e-4 || Math.abs(vPitch) > 1e-4 || spin || goal.yaw !== null || goal.pitch !== null || Math.abs(goal.k - cam.k) > cam.k * 2e-3 || Math.abs(goal.shift - cam.shift) > 0.5 || len3(sub3(goal.at, cam.at)) > 0.5;
    if (!still || moving) kick();
  };
  const kick = () => {
    if (running) return;
    running = true;
    requestAnimationFrame(step);
  };
  const stopSpin = () => {
    spin = false;
  };

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = w;
    H = h;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const cs2 = getComputedStyle(el);
    colour = { ink: cs2.getPropertyValue('--ink').trim() || colour.ink, dim: cs2.getPropertyValue('--ink-dim').trim() || colour.dim };
    return true;
  };
  const aim = () => {
    goal.shift = shiftFor();
    if (picked !== null) {
      goal.at = [...nodes[picked].p] as V3;
      goal.k = Math.max(fitK() * 1.7, Math.min(goal.k, fitK() * 3));
    } else {
      goal.at = [0, 0, 0];
      goal.k = fitK();
    }
  };
  const reset = () => {
    picked = null;
    trail.length = 0;
    renderPanel();
    back.hidden = true;
    aim();
    goal.yaw = 0.6;
    goal.pitch = -0.32;
    vYaw = vPitch = 0;
    kick();
  };

  // ---- The panel: what is picked and what it connects to, both ways.
  const renderPanel = () => {
    back.hidden = picked === null;
    if (picked === null) {
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }
    const m = nodes[picked];
    const per = roles.map(() => [] as { o: number; out: boolean; inn: boolean }[]);
    for (const q of near[picked]) {
      const e = edges[q.e], mineIsA = picked === e.a;
      const out = mineIsA ? e.fwd : e.rev, inn = mineIsA ? e.rev : e.fwd;
      roles.forEach((_, r) => {
        const bit = 1 << r;
        if ((out | inn) & bit) per[r].push({ o: q.o, out: !!(out & bit), inn: !!(inn & bit) });
      });
    }
    const groups = roles
      .map((r, i) => {
        const list = per[i].sort((a, b) => nodes[a.o].name.localeCompare(nodes[b.o].name));
        if (!list.length) return '';
        const arrow = (q: { out: boolean; inn: boolean }) => (q.out && q.inn ? '↔' : q.out ? '→' : '←');
        return (
          `<h4><i style="background:${net.roles[r].colour}"></i>${esc(net.roles[r].name)} <span>${list.length}</span></h4>` +
          `<ul>${list.map((q) => `<li><button type="button" data-go="${esc(nodes[q.o].id)}" title="${q.out && q.inn ? 'Linked both ways' : q.out ? 'Listed by this map' : 'Lists this map'}"><i style="background:${nodes[q.o].colour}"></i>${esc(nodes[q.o].name)} <span>${arrow(q)}</span></button></li>`).join('')}</ul>`
        );
      })
      .join('');
    const total = near[picked].length;
    panel.innerHTML =
      `<button type="button" class="wg-x" aria-label="Close">×</button>` +
      `<p class="wg-eyebrow" style="color:${m.colour}">${esc(net.roles[roles[m.role]]?.name ?? '')}</p>` +
      `<h3>${esc(m.name)}</h3>` +
      `<p class="wg-count">${total ? `Connected to ${total} map${total === 1 ? '' : 's'}` : 'Not connected to other maps yet.'}</p>` +
      `<button type="button" class="wg-show">Show on the map</button>` +
      `<div class="wg-groups">${groups}</div>`;
    panel.hidden = false;
    panel.scrollTop = 0;
  };
  const pick = (id: string | null) => {
    const n = id ? byId.get(id) : undefined;
    picked = n ? n.i : null;
    if (n) {
      const at = trail.indexOf(n.i);
      if (at >= 0) trail.splice(at, 1);
      trail.push(n.i);
      if (trail.length > 7) trail.shift();
    }
    renderPanel();
    aim();
    kick();
  };

  // ---- Pointers.
  const pts = new Map<number, { x: number; y: number }>();
  let drag: { moved: boolean; sx: number; sy: number; lx: number; ly: number } | null = null;
  let pinch = 0;
  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const hit = (px: number, py: number): number | null => {
    let best: number | null = null, bz = Infinity;
    nodes.forEach((n, i) => {
      const p = ns[i];
      if (!p) return;
      const r = Math.max(9, radius(n) * p.s * Math.sqrt(cam.k) + 5);
      if (Math.hypot(p.x - px, p.y - py) <= r && p.z < bz) (best = i), (bz = p.z);
    });
    return best;
  };
  const zoom = (f: number) => {
    goal.k = clamp(goal.k * f, fitK() * 0.5, fitK() * 8);
    kick();
  };
  canvas.addEventListener('pointerdown', (e) => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* A pointer already gone. */
    }
    stopSpin();
    const [x, y] = local(e);
    pts.set(e.pointerId, { x, y });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      drag = null;
      return;
    }
    vYaw = vPitch = 0;
    drag = { moved: false, sx: x, sy: y, lx: x, ly: y };
  });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = local(e);
    const had = pts.has(e.pointerId);
    if (had) pts.set(e.pointerId, { x, y });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoom(d / pinch);
      pinch = d;
      return;
    }
    if (drag && had) {
      if (Math.hypot(x - drag.sx, y - drag.sy) > 4) drag.moved = true;
      if (drag.moved) {
        const dx = x - drag.lx, dy = y - drag.ly;
        cam.yaw += dx * 0.0075;
        cam.pitch = clamp(cam.pitch + dy * 0.0075, -1.45, 1.45);
        goal.yaw = goal.pitch = null;
        vYaw = dx * 0.0075;
        vPitch = dy * 0.0075;
        drag.lx = x;
        drag.ly = y;
        kick();
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      const h = hit(x, y);
      if (h !== hover) {
        hover = h;
        canvas.style.cursor = h !== null ? 'pointer' : 'grab';
        kick();
      }
    }
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = 0;
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved) {
      if (e.type !== 'pointerup') vYaw = vPitch = 0;
      return;
    }
    if (e.type !== 'pointerup') return;
    const h = hit(d.sx, d.sy);
    if (h !== null) pick(nodes[h].id);
    else if (picked !== null) pick(null);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => {
    if (hover !== null) {
      hover = null;
      kick();
    }
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      stopSpin();
      zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    },
    { passive: false },
  );
  canvas.addEventListener('keydown', (e) => {
    const s = 0.12;
    if (e.key === 'ArrowLeft') cam.yaw -= s;
    else if (e.key === 'ArrowRight') cam.yaw += s;
    else if (e.key === 'ArrowUp') cam.pitch = clamp(cam.pitch - s, -1.45, 1.45);
    else if (e.key === 'ArrowDown') cam.pitch = clamp(cam.pitch + s, -1.45, 1.45);
    else if (e.key === '+' || e.key === '=') zoom(1.25);
    else if (e.key === '-') zoom(0.8);
    else return;
    stopSpin();
    e.preventDefault();
    kick();
  });
  // Escape steps back one thing at a time, heard before the page's own Escape (map/page/start.ts, which shuts the web).
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !el.isConnected || el.closest('[hidden]')) return;
      if (document.activeElement === find && find.value) find.value = '';
      else if (picked !== null) pick(null);
      else return;
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    true,
  );
  tools.addEventListener('click', (e) => {
    const t = e.target as Element, z = t.closest<HTMLElement>('.wg-zoom')?.dataset.z;
    stopSpin();
    if (z === 'in') zoom(1.3);
    else if (z === 'out') zoom(1 / 1.3);
    else if (z === 'fit') reset();
    else if (t.closest('.wg-back')) pick(null);
  });
  key.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.wg-lens');
    if (!b) return;
    const bit = 1 << Number(b.dataset.lens);
    const next = active ^ bit;
    if (!next) return; // One strand always stays on.
    active = next;
    b.setAttribute('aria-pressed', String(!!(active & bit)));
    kick();
  });
  panel.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('.wg-x')) pick(null);
    else if (t.closest('.wg-show') && picked !== null) opts.onPick(nodes[picked].id);
    else {
      const g = t.closest<HTMLElement>('[data-go]')?.dataset.go;
      if (g) pick(g);
    }
  });
  const match = () => {
    const q = find.value.trim().toLowerCase();
    if (!q) return undefined;
    return nodes.find((m) => m.name.toLowerCase().startsWith(q)) ?? nodes.find((m) => m.name.toLowerCase().includes(q));
  };
  find.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const m = match();
    if (m) (stopSpin(), pick(m.id));
  });
  new ResizeObserver(() => {
    if (!resize()) return;
    aim();
    if (picked === null) cam.k = goal.k;
    kick();
  }).observe(canvas);

  return Object.assign(el, {
    /** Sized to where it is, and the whole in view. Needs it on screen, where the canvas has a size. */
    fit() {
      if (!resize()) return;
      aim();
      cam.k = goal.k;
      cam.at = [...goal.at] as V3;
      cam.shift = goal.shift;
      kick();
    },
    /** Keep this map picked (null: none, with the find box empty). */
    pick(id: string | null) {
      if (id) return pick(id);
      find.value = '';
      hover = null;
      if (picked !== null) pick(null);
    },
  });
}
