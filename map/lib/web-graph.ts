// In short: The web as an explorable graph: every map a dot, pulled together by its links, to pan, zoom, pick and follow.
/** The web, second way: a graph to explore. Every map is a dot in its third's
 *  colour (Life, Pressures, Protection), drawn together by the links the
 *  network has (<portal>/connections.json), so the maps that bear on each
 *  other end up close and the weave shows its clusters. Pan and zoom it,
 *  point at a dot to light its links and the maps at their ends, pick one to
 *  read what it connects to (and follow from there), and a button puts the
 *  one picked on the map.
 *
 *  It stands beside lib/web.ts (the ring) while the two are tried side by
 *  side: it takes the same layers and network, and answers to the same
 *  `pick` and `fit`. Drawn on a canvas, so a few hundred links stay light. */
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import type { WebLayer, WebNet } from './web';

type Node = SimulationNodeDatum & { id: string; name: string; role: string; colour: string; r: number; deg: number };
type Link = SimulationLinkDatum<Node>;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function webGraph(opts: { layers: WebLayer[]; net: WebNet; onPick: (id: string) => void }) {
  const { net } = opts;
  const roles = Object.keys(net.roles);
  const roleOf = new Map<string, string>();
  for (const r of roles) for (const id of net.roles[r].layers) roleOf.set(id, r);
  const known = new Set(opts.layers.map((l) => l.id));
  const nameOf = (id: string) => net.names[id] ?? opts.layers.find((l) => l.id === id)?.name ?? id;

  // Each pair linked, once. A map's own connections, though, are its own
  // list only (as the ring counts them): the ones it names, by third.
  const pairKeys = new Set<string>();
  const links: Link[] = [];
  const own = new Map<string, Record<string, string[]>>();
  const near = new Map<string, Set<string>>();
  const touch = (a: string, b: string) => {
    if (!near.has(a)) near.set(a, new Set());
    near.get(a)!.add(b);
  };
  for (const [id, by] of Object.entries(net.links)) {
    if (!known.has(id)) continue;
    own.set(id, by);
    for (const other of Object.values(by).flat()) {
      if (!known.has(other) || other === id) continue;
      const key = [id, other].sort().join('|');
      touch(id, other);
      touch(other, id);
      if (!pairKeys.has(key)) {
        pairKeys.add(key);
        links.push({ source: id, target: other });
      }
    }
  }

  const nodes: Node[] = opts.layers
    .filter((l) => roleOf.has(l.id))
    .map((l) => {
      const role = roleOf.get(l.id)!;
      const deg = near.get(l.id)?.size ?? 0;
      return { id: l.id, name: nameOf(l.id), role, colour: net.roles[role].colour, deg, r: 3.5 + Math.sqrt(deg) * 0.7 };
    });
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // ---- The layout: links pull together, dots push apart, and each third has
  // its own corner of the space to settle round, so the three read as three.
  const focus = new Map(roles.map((r, i) => {
    const a = (i / roles.length) * Math.PI * 2 - Math.PI / 2;
    return [r, [Math.cos(a) * 330, Math.sin(a) * 330] as const];
  }));
  const sim = forceSimulation(nodes)
    .force('link', forceLink<Node, Link>(links).id((n) => n.id).distance(90).strength(0.015))
    .force('charge', forceManyBody<Node>().strength(-160).distanceMax(380))
    .force('collide', forceCollide<Node>((n) => n.r + 24).iterations(3))
    .force('x', forceX<Node>((n) => focus.get(n.role)![0]).strength(0.07))
    .force('y', forceY<Node>((n) => focus.get(n.role)![1]).strength(0.07))
    .stop();
  // Settled before it is seen, so it opens still; a dot dragged wakes it.
  for (let i = 0; i < 500; i++) sim.tick();
  // A few maps with few links drift far out and would shrink everything to fit them: drawn back in.
  {
    const cx = nodes.reduce((s, n) => s + n.x!, 0) / nodes.length, cy = nodes.reduce((s, n) => s + n.y!, 0) / nodes.length;
    const ds = nodes.map((n) => Math.hypot(n.x! - cx, n.y! - cy)).sort((a, b) => a - b);
    const cap = ds[Math.floor(ds.length * 0.9)] * 1.25;
    for (const n of nodes) {
      const d = Math.hypot(n.x! - cx, n.y! - cy);
      if (d > cap) (n.x = cx + ((n.x! - cx) * cap) / d), (n.y = cy + ((n.y! - cy) * cap) / d);
    }
  }

  // ---- The page: the canvas, the controls, the panel.
  const el = document.createElement('div');
  el.className = 'wg';
  el.innerHTML =
    `<canvas class="wg-canvas" tabindex="0" role="application" aria-label="Every map and its connections. Drag to move, scroll or pinch to zoom, pick a map to see what it connects to."></canvas>` +
    `<div class="wg-tools">` +
    `<input class="wg-find" type="search" placeholder="Find a map" aria-label="Find a map" autocomplete="off" spellcheck="false" />` +
    `<button type="button" class="wg-zoom" data-z="in" aria-label="Zoom in">+</button>` +
    `<button type="button" class="wg-zoom" data-z="out" aria-label="Zoom out">−</button>` +
    `<button type="button" class="wg-zoom" data-z="fit" aria-label="Show the whole web">⤢</button></div>` +
    `<div class="wg-key">${roles.map((r) => `<span><i style="background:${net.roles[r].colour}"></i>${esc(net.roles[r].name)}</span>`).join('')}</div>` +
    `<aside class="wg-panel" hidden></aside>`;
  const canvas = el.querySelector<HTMLCanvasElement>('.wg-canvas')!;
  const ctx = canvas.getContext('2d')!;
  const panel = el.querySelector<HTMLElement>('.wg-panel')!;
  const find = el.querySelector<HTMLInputElement>('.wg-find')!;

  // The view: a scale and where the middle of the graph sits on the canvas.
  let k = 1;
  let tx = 0;
  let ty = 0;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let picked: string | null = null;
  let hover: string | null = null;
  let colour = { ink: '#eef3ee', dim: '#9aa8a0' };

  const toWorld = (px: number, py: number) => [(px - tx) / k, (py - ty) / k] as const;
  const hit = (px: number, py: number) => {
    const [x, y] = toWorld(px, py);
    let best: Node | undefined;
    let bestD = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n.x! - x, n.y! - y);
      // Room a finger can hit, whatever the zoom.
      if (d < Math.max(n.r + 3, 14 / k) && d < bestD) {
        best = n;
        bestD = d;
      }
    }
    return best;
  };

  const focusId = () => hover ?? picked;
  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(k, k);
    const f = focusId();
    const lit = f ? near.get(f) ?? new Set<string>() : null;
    // The weave: faint, so a hundred and more lines read as a texture; the
    // lit map's own lines in its colour over it.
    ctx.lineWidth = 1 / k;
    ctx.strokeStyle = f ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    for (const l of links) {
      const a = l.source as Node;
      const b = l.target as Node;
      if (f && (a.id === f || b.id === f)) continue;
      ctx.moveTo(a.x!, a.y!);
      ctx.lineTo(b.x!, b.y!);
    }
    ctx.stroke();
    if (f) {
      const me = byId.get(f)!;
      ctx.lineWidth = 1.4 / k;
      ctx.strokeStyle = me.colour;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      for (const l of links) {
        const a = l.source as Node;
        const b = l.target as Node;
        if (a.id !== f && b.id !== f) continue;
        ctx.moveTo(a.x!, a.y!);
        ctx.lineTo(b.x!, b.y!);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const n of nodes) {
      const dim = f && n.id !== f && !lit!.has(n.id);
      ctx.globalAlpha = dim ? 0.22 : 1;
      ctx.fillStyle = n.colour;
      ctx.beginPath();
      ctx.arc(n.x!, n.y!, n.id === f ? n.r + 2 : n.r, 0, Math.PI * 2);
      ctx.fill();
      if (n.id === picked) {
        ctx.lineWidth = 2 / k;
        ctx.strokeStyle = colour.ink;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    // Names: the lit map's and those it reaches; otherwise as many as fit
    // without lying over each other, the busiest first, more the closer in
    // it is zoomed.
    const size = 11 / Math.sqrt(k);
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const order = f
      ? [byId.get(f)!, ...[...lit!].map((i) => byId.get(i)!).filter(Boolean).sort((a, b) => b.deg - a.deg)]
      : [...nodes].sort((a, b) => b.deg - a.deg);
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const n of order) {
      const main = n.id === f;
      ctx.font = `${main ? '600 ' : ''}${size * (main ? 1.2 : 1)}px system-ui, sans-serif`;
      const w = ctx.measureText(n.name).width;
      const x = n.x! + n.r + 4;
      const h = size * 1.3;
      const box = { x0: x, y0: n.y! - h / 2, x1: x + w, y1: n.y! + h / 2 };
      if (!main && placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue;
      // Off the screen, not worth the pen.
      const sx = box.x0 * k + tx;
      const sy = n.y! * k + ty;
      if (sx > W || sx + w * k < 0 || sy < -10 || sy > H + 10) continue;
      placed.push(box);
      ctx.lineWidth = 3 / Math.sqrt(k);
      ctx.strokeStyle = 'rgba(8,12,10,0.75)';
      ctx.fillStyle = main || f ? colour.ink : colour.dim;
      ctx.strokeText(n.name, x, n.y!);
      ctx.fillText(n.name, x, n.y!);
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
  sim.on('tick', redraw);

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width;
    H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const cs = getComputedStyle(el);
    colour = { ink: cs.getPropertyValue('--ink').trim() || colour.ink, dim: cs.getPropertyValue('--ink-dim').trim() || colour.dim };
    return true;
  };
  /** Once, the first time the whole graph is shown: spread to the screen's shape (wider on a wide
   *  screen, taller on a tall one), so it fills the room instead of standing in the middle of it. */
  let shaped = false;
  const shape = () => {
    shaped = true;
    const xs = nodes.map((n) => n.x!), ys = nodes.map((n) => n.y!);
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    if (!bw || !bh) return;
    const a = Math.max(0.6, Math.min(2.2, W / H / (bw / bh)));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    for (const n of nodes) {
      if (a >= 1) n.x = cx + (n.x! - cx) * a;
      else n.y = cy + (n.y! - cy) / a;
    }
  };
  /** The whole graph in view, or `id` and its neighbours. */
  const fitTo = (ids?: string[]) => {
    if (!ids?.length && !shaped && W && H) shape();
    const ns = ids?.length ? ids.map((i) => byId.get(i)!).filter(Boolean) : nodes;
    if (!ns.length || !W) return;
    const xs = ns.map((n) => n.x!);
    const ys = ns.map((n) => n.y!);
    // Names run to the right of their dots: room for them at the sides, and the tools and key above and below.
    const w = Math.max(...xs) - Math.min(...xs) + 230;
    const h = Math.max(...ys) - Math.min(...ys) + 190;
    k = Math.min(W / w, H / h, ids ? 2.2 : 1.6);
    tx = W / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * k;
    ty = H / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * k;
    redraw();
  };
  const zoomAt = (px: number, py: number, factor: number) => {
    const nk = Math.min(6, Math.max(0.25, k * factor));
    const [x, y] = toWorld(px, py);
    k = nk;
    tx = px - x * k;
    ty = py - y * k;
    redraw();
  };

  // ---- The panel: what is picked, and what it connects to, to follow.
  const renderPanel = () => {
    if (!picked) {
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }
    const n = byId.get(picked)!;
    const by = own.get(picked) ?? {};
    const groups = roles
      .map((r) => {
        const ids = (by[r] ?? []).filter((i) => byId.has(i));
        if (!ids.length) return '';
        return (
          `<h4><i style="background:${net.roles[r].colour}"></i>${esc(net.roles[r].name)} <span>${ids.length}</span></h4>` +
          `<ul>${ids.map((i) => `<li><button type="button" data-go="${esc(i)}"><i style="background:${byId.get(i)!.colour}"></i>${esc(nameOf(i))}</button></li>`).join('')}</ul>`
        );
      })
      .join('');
    const total = Object.values(by).flat().filter((i) => byId.has(i)).length;
    panel.innerHTML =
      `<button type="button" class="wg-x" aria-label="Close">×</button>` +
      `<p class="wg-eyebrow" style="color:${n.colour}">${esc(net.roles[n.role].name)}</p>` +
      `<h3>${esc(n.name)}</h3>` +
      `<p class="wg-count">${total ? `Connects to ${total} map${total === 1 ? '' : 's'}` : 'No connections of its own. Other maps connect to it.'}</p>` +
      `<button type="button" class="wg-show">Show on the map</button>` +
      `<div class="wg-groups">${groups}</div>`;
    panel.hidden = false;
  };
  const pick = (id: string | null, fitView = false) => {
    picked = id && byId.has(id) ? id : null;
    renderPanel();
    if (picked && fitView) fitTo([picked, ...(near.get(picked) ?? [])]);
    redraw();
  };

  // ---- Pointers: a drag on the background moves the view, on a dot moves
  // the dot; two fingers pinch; a tap picks.
  const pts = new Map<number, { x: number; y: number }>();
  let drag: { node?: Node; moved: boolean; sx: number; sy: number } | null = null;
  let pinch = 0;
  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = local(e);
    pts.set(e.pointerId, { x, y });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      drag = null;
      return;
    }
    drag = { node: hit(x, y), moved: false, sx: x, sy: y };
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
        if (drag.node) {
          const [wx, wy] = toWorld(x, y);
          drag.node.fx = wx;
          drag.node.fy = wy;
          sim.alphaTarget(0.25).restart();
        } else {
          tx += x - prev.x;
          ty += y - prev.y;
          redraw();
        }
      }
      return;
    }
    // Resting over a dot, with a mouse: its links light.
    if (e.pointerType === 'mouse') {
      const n = hit(x, y);
      const id = n?.id ?? null;
      if (id !== hover) {
        hover = id;
        canvas.style.cursor = id ? 'pointer' : 'grab';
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
    if (d.node) {
      d.node.fx = null;
      d.node.fy = null;
      sim.alphaTarget(0);
    }
    if (!d.moved && e.type === 'pointerup') pick(d.node?.id ?? null);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => {
    if (hover) {
      hover = null;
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
    const step = 40;
    if (e.key === 'ArrowLeft') tx += step;
    else if (e.key === 'ArrowRight') tx -= step;
    else if (e.key === 'ArrowUp') ty += step;
    else if (e.key === 'ArrowDown') ty -= step;
    else if (e.key === '+' || e.key === '=') zoomAt(W / 2, H / 2, 1.25);
    else if (e.key === '-') zoomAt(W / 2, H / 2, 0.8);
    else return;
    e.preventDefault();
    redraw();
  });
  el.querySelector('.wg-tools')!.addEventListener('click', (e) => {
    const z = (e.target as Element).closest<HTMLElement>('.wg-zoom')?.dataset.z;
    if (z === 'in') zoomAt(W / 2, H / 2, 1.3);
    else if (z === 'out') zoomAt(W / 2, H / 2, 1 / 1.3);
    else if (z === 'fit') fitTo();
  });
  panel.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('.wg-x')) pick(null);
    else if (t.closest('.wg-show') && picked) opts.onPick(picked);
    else {
      const go = t.closest<HTMLElement>('[data-go]')?.dataset.go;
      if (go) pick(go, true);
    }
  });
  // Find a map by name: the first match lit as you type, picked on Enter.
  const match = () => {
    const q = find.value.trim().toLowerCase();
    return q ? nodes.find((n) => n.name.toLowerCase().includes(q)) : undefined;
  };
  find.addEventListener('input', () => {
    hover = match()?.id ?? null;
    redraw();
  });
  find.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const n = match();
      if (n) {
        hover = null;
        pick(n.id, true);
      }
    } else if (e.key === 'Escape' && find.value) {
      e.stopPropagation();
      find.value = '';
      hover = null;
      redraw();
    }
  });
  new ResizeObserver(() => resize() && redraw()).observe(canvas);

  return Object.assign(el, {
    /** Sized to where it is, and the whole graph in view. Needs it on
     *  screen, where the canvas has a size. */
    fit() {
      if (resize()) fitTo();
    },
    /** Keep this map picked (null: none). */
    pick(id: string | null) {
      pick(id, !!id);
    },
  });
}
