// In short: The ontology as a living constellation: every concept a dot, laid out
// as a radial tree (the root in the middle, the three acts round it, their parts
// further out), drifting gently. Touch a dot and its story arc lights up --
// what it's under pressure from, what helps -- flowing along curved threads.
// Runs in the browser.
import { forceCollide, forceLink, forceManyBody, forceSimulation, type Simulation, type SimulationNodeDatum } from 'd3-force';
import type { Arc, Concept, Role } from './story';

export const ROLE_COLOUR: Record<Role, string> = { root: '#FDD205', value: '#8FAD3D', stressor: '#F2A33A', capacity: '#8AC3C7' };
/** The roles as the story names them: the ontology's three levels. */
export const ROLE_WORDS: Record<Role, string> = {
  root: 'The whole picture',
  value: 'Value',
  stressor: 'Threat',
  capacity: 'Protection',
};
const RADIUS = [15, 11, 7.5, 5.5, 3.6];
const SVG = 'http://www.w3.org/2000/svg';

type N = SimulationNodeDatum & Concept & { tx: number; ty: number; phase: number; el?: SVGGElement };
type L = { source: N; target: N };

export type GraphOpts = {
  /** Asked when "In the Main Story" is pressed for a concept. */
  open: (id: string) => void;
  /** Asked when "Story Arc" is pressed: walk that concept's arc. */
  arc: (id: string) => void;
  /** The card that tells you about the chosen dot. */
  card: HTMLElement;
  /** The buttons under a concept's card, as HTML, in place of its arc and its
   *  place in the main story (a story's own web, story-page.ts). */
  ways?: (id: string) => string;
};

const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Graph {
  private nodes: N[];
  private links: L[];
  private byId: Map<string, N>;
  private sim: Simulation<N, L>;
  private svg: SVGSVGElement;
  private root: SVGGElement;
  private linkLayer: SVGGElement;
  private arcLayer: SVGGElement;
  private nodeLayer: SVGGElement;
  private linkEls: SVGLineElement[] = [];
  private w = 0;
  private h = 0;
  private placed = false;
  private ticks = 0;
  private chosen: string | null = null;
  private hovered: string | null = null;
  private running = false;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private host: HTMLElement, concepts: Concept[], private arcs: Record<string, Arc>, private opts: GraphOpts) {
    this.nodes = concepts.map((c, i) => ({ ...c, tx: 0, ty: 0, phase: (i * 2.399) % (Math.PI * 2) }));
    this.byId = new Map(this.nodes.map((n) => [n.id, n]));
    this.links = this.nodes.filter((n) => n.parent && this.byId.has(n.parent)).map((n) => ({ source: this.byId.get(n.parent!)!, target: n }));

    this.svg = el('svg', { class: 'graph-svg', role: 'img', 'aria-label': 'How every part of the EcoScapes story connects' });
    const defs = el('defs');
    defs.innerHTML = `<radialGradient id="halo-${host.id}"><stop offset="0" stop-color="#FDD205" stop-opacity="0.16"/><stop offset="1" stop-color="#FDD205" stop-opacity="0"/></radialGradient>`;
    this.svg.append(defs);
    this.root = el('g');
    this.svg.append(this.root);
    this.root.append(el('circle', { class: 'halo', r: 10, fill: `url(#halo-${host.id})` }));
    this.linkLayer = el('g', { class: 'g-links' });
    this.arcLayer = el('g', { class: 'g-arcs' });
    this.nodeLayer = el('g', { class: 'g-nodes' });
    this.root.append(this.linkLayer, this.arcLayer, this.nodeLayer);
    host.prepend(this.svg);

    for (const _ of this.links) this.linkEls.push(this.linkLayer.appendChild(el('line')));
    // Deepest first, so the big dots sit on top.
    for (const n of [...this.nodes].sort((a, b) => b.depth - a.depth)) {
      const g = el('g', { class: `g-node d${n.depth} r-${n.role}`, tabindex: n.depth <= 3 ? 0 : -1, role: 'button', 'aria-label': `${n.name}: ${ROLE_WORDS[n.role]}` });
      g.dataset.id = n.id;
      const r = RADIUS[n.depth] ?? 3;
      g.append(el('circle', { class: 'pulse', r: r + 5, fill: ROLE_COLOUR[n.role] }));
      // A soft ring for the big dots' glow: a blur filter would be redrawn
      // every frame as they drift.
      if (n.depth <= 2) g.append(el('circle', { class: 'glow', r: r * 1.9, fill: ROLE_COLOUR[n.role] }));
      g.append(el('circle', { class: 'dot', r, fill: ROLE_COLOUR[n.role] }));
      const label = el('text', { dy: -(r + 6), 'text-anchor': 'middle' });
      // "WIldland" in the ontology: shown as it's meant.
      label.textContent = n.depth === 0 ? 'EcoScapes' : n.name.replace(/\s*\((T\d+\w?)\)/, '').replace(/\b([A-Z])([A-Z])([a-z])/g, (_, a, b, c) => a + b.toLowerCase() + c);
      g.append(label);
      this.nodeLayer.append(g);
      n.el = g;
    }

    this.sim = forceSimulation<N, L>(this.nodes)
      .force('link', forceLink<N, L>(this.links).distance((l) => 18 + 30 / (l.target.depth || 1)).strength(0.25))
      .force('charge', forceManyBody<N>().strength((n) => -14 - 30 / (n.depth + 1)))
      .force('collide', forceCollide<N>((n) => (RADIUS[n.depth] ?? 3) + 4))
      // Each dot pulled to its place on the radial tree, swaying round it. Its
      // own force rather than forceX/Y, which read the place only once.
      .force('home', (alpha: number) => {
        const k = 0.12 * Math.max(alpha, 0.1);
        for (const n of this.nodes) {
          n.vx! += (n.tx + this.sway(n, 'x') - n.x!) * k;
          n.vy! += (n.ty + this.sway(n, 'y') - n.y!) * k;
        }
      })
      .alphaDecay(0.03)
      .on('tick', () => (this.sim.alpha() > 0.05 || (this.ticks++ & 1) === 0) && this.draw());
    this.sim.stop();

    this.svg.addEventListener('pointerover', (e) => this.hover((e.target as Element).closest<SVGGElement>('.g-node')?.dataset.id ?? null));
    this.svg.addEventListener('pointerleave', () => this.hover(null));
    this.svg.addEventListener('click', (e) => {
      const g = (e.target as Element).closest<SVGGElement>('.g-node');
      this.choose(g ? g.dataset.id! : null);
    });
    this.svg.addEventListener('keydown', (e) => {
      const g = (e.target as Element).closest<SVGGElement>('.g-node');
      if (g && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), this.choose(g.dataset.id!));
    });
    opts.card.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-go], [data-walk-arc], [data-pick], [data-close]');
      if (!b) return;
      if (b.dataset.walkArc) opts.arc(b.dataset.walkArc);
      else if (b.dataset.go) opts.open(b.dataset.go);
      else if (b.dataset.pick) this.choose(b.dataset.pick);
      else this.choose(null);
    });
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  /** How far a dot drifts from its place: not at all. The graph holds still,
   *  as a figure does; kept as a hook should a little movement be wanted. */
  private sway(_n: N, _axis: 'x' | 'y') {
    return 0;
  }

  /** The radial tree: leaves spread evenly round the circle in story order, a
   *  parent at the middle of its children's angles, rings by depth. */
  private place() {
    const size = Math.min(this.w, this.h);
    // Room left round the outside for the outer ring's labels.
    const ring = (d: number) => [0, 0.18, 0.3, 0.39, 0.43][d] * size;
    const kids = new Map<string, N[]>();
    for (const n of this.nodes) if (n.parent) (kids.get(n.parent) ?? kids.set(n.parent, []).get(n.parent)!).push(n);
    const leaves: N[] = [];
    const walk = (n: N) => {
      const k = kids.get(n.id);
      if (!k?.length) leaves.push(n);
      k?.forEach(walk);
    };
    const top = this.nodes.find((n) => n.depth === 0)!;
    walk(top);
    const angle = new Map<string, number>();
    leaves.forEach((n, i) => angle.set(n.id, (i / leaves.length) * Math.PI * 2 - Math.PI / 2));
    const fill = (n: N): number => {
      if (angle.has(n.id)) return angle.get(n.id)!;
      const a = kids.get(n.id)!.map(fill);
      const m = (a[0] + a[a.length - 1]) / 2;
      angle.set(n.id, m);
      return m;
    };
    fill(top);
    const cx = this.w / 2, cy = this.h / 2;
    for (const n of this.nodes) {
      const a = angle.get(n.id)!, r = ring(n.depth);
      n.tx = cx + Math.cos(a) * r;
      n.ty = cy + Math.sin(a) * r;
      // The first time, each dot starts near the middle and blooms out to its place.
      if (!this.placed) (n.x = cx + Math.cos(a) * r * 0.15), (n.y = cy + Math.sin(a) * r * 0.15);
      // Labels outside the circle read along it, never over the middle.
      const label = n.el!.querySelector('text')!;
      if (n.depth >= 3) {
        const right = Math.cos(a) >= 0;
        label.setAttribute('text-anchor', right ? 'start' : 'end');
        label.setAttribute('dx', String((right ? 1 : -1) * ((RADIUS[n.depth] ?? 3) + 5)));
        label.setAttribute('dy', '0.35em');
      }
    }
    this.placed = true;
    this.root.querySelector('.halo')!.setAttribute('r', String(size * 0.55));
    this.root.querySelector('.halo')!.setAttribute('cx', String(cx));
    this.root.querySelector('.halo')!.setAttribute('cy', String(cy));
  }

  private resize() {
    const r = this.host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.w = r.width;
    this.h = r.height;
    this.svg.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`);
    // The pushes and pulls between dots sized to the graph: set for one about
    // 830px across, they'd shove a smaller one's dots off their rings, and it
    // would never settle into its circle.
    const k = Math.min(1, Math.min(this.w, this.h) / 830);
    (this.sim.force('charge') as ReturnType<typeof forceManyBody<N>>).strength((n) => (-14 - 30 / (n.depth + 1)) * k * k);
    (this.sim.force('link') as ReturnType<typeof forceLink<N, L>>).distance((l) => (18 + 30 / (l.target.depth || 1)) * k);
    this.place();
    this.sim.alpha(0.6);
    if (this.running) this.sim.restart();
    else this.draw();
  }

  /** Only while it can be seen: the map wants the frames the rest of the time. */
  run(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    if (on) {
      // Settled and then still (the dots don't sway): no frames spent once
      // it's at rest. A resize warms it again (a choice only relights it).
      this.sim.alphaTarget(0).alpha(Math.max(this.sim.alpha(), 0.3)).restart();
    } else this.sim.stop();
  }

  private draw() {
    this.links.forEach((l, i) => {
      const e = this.linkEls[i];
      e.setAttribute('x1', String(l.source.x));
      e.setAttribute('y1', String(l.source.y));
      e.setAttribute('x2', String(l.target.x));
      e.setAttribute('y2', String(l.target.y));
    });
    for (const n of this.nodes) n.el!.setAttribute('transform', `translate(${n.x!.toFixed(1)},${n.y!.toFixed(1)})`);
    this.drawArc();
  }

  /** The threads of the concept in focus: curving in from its pressures, and
   *  in from what helps -- the arc of its story. */
  private arcIds(id: string) {
    const a = this.arcs[id];
    if (!a) return { press: [] as string[], help: [] as string[] };
    const help = [...new Set([...a.buffered_by, ...a.reinforces])].filter((x) => x !== id);
    return { press: a.vulnerable_to.filter((x) => x !== id), help };
  }
  private drawArc() {
    const id = this.hovered ?? this.chosen;
    const n = id ? this.byId.get(id) : null;
    if (!n) {
      if (this.arcLayer.firstChild) this.arcLayer.replaceChildren();
      return;
    }
    const { press, help } = this.arcIds(n.id);
    const want = [...press.map((p) => ['press', p]), ...help.map((h) => ['help', h])];
    const cx = this.w / 2, cy = this.h / 2;
    const paths = this.arcLayer.children;
    want.forEach(([kind, oid], i) => {
      const o = this.byId.get(oid);
      if (!o) return;
      // Bowed toward the middle, so threads round the ring don't lie on it.
      const mx = (o.x! + n.x!) / 2, my = (o.y! + n.y!) / 2;
      const qx = mx + (cx - mx) * 0.45, qy = my + (cy - my) * 0.45;
      const d = `M${o.x!.toFixed(1)},${o.y!.toFixed(1)} Q${qx.toFixed(1)},${qy.toFixed(1)} ${n.x!.toFixed(1)},${n.y!.toFixed(1)}`;
      let p = paths[i] as SVGPathElement | undefined;
      if (!p || p.dataset.key !== `${kind}${oid}`) {
        p = el('path', { class: `thread ${kind}` });
        p.dataset.key = `${kind}${oid}`;
        if (paths[i]) this.arcLayer.replaceChild(p, paths[i]);
        else this.arcLayer.append(p);
      }
      p.setAttribute('d', d);
    });
    while (paths.length > want.length) paths[paths.length - 1].remove();
  }

  /** The dots on show: the one in focus, its arc and its line up to the root,
   *  everything else faded back. */
  private light() {
    const id = this.hovered ?? this.chosen;
    this.svg.classList.toggle('focused', !!id);
    const on = new Set<string>();
    if (id) {
      on.add(id);
      const { press, help } = this.arcIds(id);
      press.forEach((x) => on.add(x));
      help.forEach((x) => on.add(x));
      for (let p = this.byId.get(id)?.parent; p; p = this.byId.get(p)?.parent) on.add(p);
    }
    for (const n of this.nodes) {
      n.el!.classList.toggle('on', on.has(n.id));
      n.el!.classList.toggle('here', n.id === id);
    }
    this.links.forEach((l, i) => this.linkEls[i].classList.toggle('on', on.has(l.source.id) && on.has(l.target.id)));
    this.drawArc();
  }

  private hover(id: string | null) {
    if (id === this.hovered) return;
    this.hovered = id;
    this.light();
  }

  /** Picks a concept (or none): lit, and told about in the card. */
  choose(id: string | null) {
    this.chosen = id && this.byId.has(id) ? id : null;
    this.hovered = null;
    this.light();
    const card = this.opts.card;
    const n = this.chosen ? this.byId.get(this.chosen)! : null;
    card.hidden = !n;
    if (!n) return;
    const trail: string[] = [];
    for (let p = n.parent; p && p !== 'ROOT'; p = this.byId.get(p)?.parent ?? null) trail.unshift(this.byId.get(p)!.name);
    const { press, help } = this.arcIds(n.id);
    const chips = (ids: string[], kind: string) =>
      ids.map((x) => this.byId.get(x)).filter(Boolean).map((o) => `<button type="button" class="pill ${kind}" data-pick="${o!.id}">${esc(o!.name)}</button>`).join('');
    card.style.setProperty('--c', ROLE_COLOUR[n.role]);
    card.innerHTML = `
      <button type="button" class="x" data-close aria-label="Close">×</button>
      <span class="role"><i></i>${ROLE_WORDS[n.role]}</span>
      <h3>${esc(n.name.replace(/\b([A-Z])([A-Z])([a-z])/g, (_, a, b, c) => a + b.toLowerCase() + c))}</h3>
      ${trail.length ? `<p class="trail">${trail.map(esc).join(' › ')}</p>` : ''}
      ${press.length ? `<h4>Threats</h4><div class="chips">${chips(press, 'press')}</div>` : ''}
      ${help.length ? `<h4>Protections</h4><div class="chips">${chips(help, 'help')}</div>` : ''}
      ${this.opts.ways ? this.opts.ways(n.id) : `${this.arcs[n.id] ? `<button type="button" class="go" data-walk-arc="${n.id}">Follow Its Story Arc</button>` : ''}
      <button type="button" class="go plain" data-go="${n.id}">In the Main Story</button>`}`;
  }
}
