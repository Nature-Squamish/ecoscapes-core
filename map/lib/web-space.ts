// In short: The web in three dimensions: each theme a glowing ball of its maps, floating with ribbons to the themes it links to, to drag round and look at from any side.
/** The web, fourth way: the same themes and links as the network view, but
 *  hung in space. Each ontology theme is a soft ball with its maps as dots on
 *  its skin (grouped by subtheme, in bands), and the themes that share the most
 *  links sit close together. Drag to turn it, scroll or pinch to come closer,
 *  and it turns slowly by itself until you first touch it.
 *
 *  Ribbons join the themes, as wide as the links they carry (maps that link to
 *  nearly everything are left out of the widths, so the pattern shows). A tap
 *  on a theme flies in to it, shows every ribbon it has with the number of
 *  links, and names its maps. Pointing at a map draws a fine line from it to
 *  every map it links to, wherever they are in space, so the weave can be
 *  seen going through the middle. A tap on a map opens the panel the graph
 *  has: what it connects to, to follow, and a button to put it on the map.
 *
 *  Escape steps back: the find box cleared, then the panel shut, then back out
 *  to all themes, and only then on to the page (which shuts the web).
 *
 *  It takes the same layers and network as web-network.ts and answers to the
 *  same `pick` and `fit`. Drawn on a canvas with its own turning and
 *  perspective, so it needs nothing more to load. */
import type { WebNet } from './web';

type NetLayer = { id: string; name: string; theme?: string; subtheme?: string };
type Theme = { id: string; name: string; subthemes?: { id: string; name: string }[] };
type V3 = [number, number, number];
type Th = { id: string; name: string; role: string; colour: string; ids: string[]; sr: number; p: V3 };
type Dot = { id: string; name: string; th: Th; role: string; colour: string; deg: number; sub: number; off: V3; p: V3 };
/** A point on screen: x, y, how far from the eye (z, bigger is further), and its scale for perspective. */
type Scr = { x: number; y: number; z: number; s: number };

/** A map linked to at least this share of all the others is a hub: it links to nearly everything. */
const HUB = 0.6;
/** How far the eye is from the middle, in the same units as the layout; less is more perspective. */
const EYE = 1500;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const mul3 = (a: V3, f: number): V3 => [a[0] * f, a[1] * f, a[2] * f];
/** A point along a curve from a to b bent towards c. */
const bez = (a: V3, c: V3, b: V3, t: number): V3 => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], u * u * a[2] + 2 * u * t * c[2] + t * t * b[2]];
};
/** The way a curve from a to b bows: out from the middle of the whole, by `f` of its length. */
const bow = (a: V3, b: V3, f: number): V3 => {
  const m = mul3(add3(a, b), 0.5), d = len3(sub3(b, a));
  const n = len3(m) > 1 ? mul3(m, 1 / len3(m)) : ([0, 1, 0] as V3);
  return add3(m, mul3(n, d * f));
};

export function webSpace(opts: { layers: NetLayer[]; themes: Theme[]; net: WebNet; onPick: (id: string) => void }) {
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
    const th: Th = { id: t.id, name: t.name, role, colour: net.roles[role].colour, ids: [], sr: 36 + 6 * Math.sqrt(mine.length), p: [0, 0, 0] };
    themes.push(th);
    const subs = t.subthemes?.map((s) => s.id) ?? [];
    const ordered = [...mine].sort((a, b) => subs.indexOf(a.subtheme ?? '') - subs.indexOf(b.subtheme ?? '') || nameOf(a.id).localeCompare(nameOf(b.id)));
    ordered.forEach((l, i) => {
      th.ids.push(l.id);
      // Even spread over the ball's skin, kept in order so a subtheme lies in a band.
      const y = 1 - (2 * i + 1) / ordered.length, rr = Math.sqrt(1 - y * y), a = i * 2.399963;
      const r = roleOf.get(l.id)!;
      dots.set(l.id, { id: l.id, name: nameOf(l.id), th, role: r, colour: net.roles[r].colour, deg: 0, sub: Math.max(0, subs.indexOf(l.subtheme ?? '')), off: [Math.cos(a) * rr * th.sr, y * th.sr, Math.sin(a) * rr * th.sr], p: [0, 0, 0] });
    });
  }
  const themeById = new Map(themes.map((t) => [t.id, t]));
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
  const hubs = [...dots.values()].filter((m) => m.deg >= HUB * (dots.size - 1));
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
  const strength = (a: string, b: string) => Math.sqrt((firm.get(pairKey(a, b)) ?? 0) / maxFirm);
  const reach = (id: string) => {
    const r = new Map<string, number>();
    for (const o of near.get(id) ?? []) r.set(dots.get(o)!.th.id, (r.get(dots.get(o)!.th.id) ?? 0) + 1);
    return r;
  };
  /** The ribbons the whole view draws: each theme's strongest two, and any pair that is strong on its own. */
  const shown: [Th, Th][] = [];
  {
    const keep = new Set<string>();
    const all = [...firm].sort((a, b) => b[1] - a[1]);
    for (const [k, w] of all) if (w >= maxFirm * 0.3) keep.add(k);
    for (const t of themes) all.filter(([k]) => k.split('|').includes(t.id)).slice(0, 2).forEach(([k]) => keep.add(k));
    for (const k of keep) shown.push([themeById.get(k.split('|')[0])!, themeById.get(k.split('|')[1])!]);
    shown.sort((a, b) => strength(a[0].id, a[1].id) - strength(b[0].id, b[1].id));
  }

  // ---- The layout: themes that share many links drift together, and every pair keeps clear of the rest.
  {
    const n = themes.length;
    themes.forEach((t, i) => {
      const y = 1 - (2 * i + 1) / n, rr = Math.sqrt(1 - y * y), a = i * 2.399963;
      t.p = [Math.cos(a) * rr * 320, y * 320, Math.sin(a) * rr * 320];
    });
    for (let it = 0; it < 700; it++) {
      const cool = 1 - it / 700, f = themes.map((): V3 => [0, 0, 0]);
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const d = sub3(themes[j].p, themes[i].p), dist = Math.max(1, len3(d)), u = mul3(d, 1 / dist);
          const clear = themes[i].sr + themes[j].sr + 130;
          let push = 90000 / (dist * dist);
          if (dist < clear) push += (clear - dist) * 0.5;
          const s = strength(themes[i].id, themes[j].id);
          const want = clear + 380 * (1 - s), pull = s > 0 ? (dist - want) * (0.01 + 0.05 * s) : 0;
          const g = pull - push;
          f[i] = add3(f[i], mul3(u, g));
          f[j] = sub3(f[j], mul3(u, g));
        }
      themes.forEach((t, i) => {
        f[i] = sub3(f[i], mul3(t.p, 0.01));
        t.p = add3(t.p, mul3(f[i], 0.6 * cool + 0.05));
      });
    }
    const mid = mul3(themes.reduce((s, t) => add3(s, t.p), [0, 0, 0] as V3), 1 / n);
    for (const t of themes) t.p = sub3(t.p, mid);
    for (const m of dots.values()) m.p = add3(m.th.p, m.off);
  }
  /** How far out from the middle the whole reaches. */
  const reachOut = Math.max(...themes.map((t) => len3(t.p) + t.sr));

  // ---- The page: the canvas, the controls, the panel.
  const el = document.createElement('div');
  el.className = 'wg';
  const hubNote = hubs.length ? `Ribbon widths leave out the ${hubs.length} maps that link to nearly everything.` : '';
  el.innerHTML =
    `<canvas class="wg-canvas" tabindex="0" role="application" aria-label="The themes of the web in three dimensions. Drag to turn it, scroll to zoom, pick a theme to fly in to it."></canvas>` +
    `<div class="wg-tools">` +
    `<input class="wg-find" type="search" placeholder="Find a map" aria-label="Find a map" autocomplete="off" spellcheck="false" />` +
    `<button type="button" class="wg-zoom" data-z="in" aria-label="Zoom in">+</button>` +
    `<button type="button" class="wg-zoom" data-z="out" aria-label="Zoom out">−</button>` +
    `<button type="button" class="wg-zoom" data-z="fit" aria-label="Show the whole network">⤢</button>` +
    `<button type="button" class="wg-back" hidden>← All themes</button></div>` +
    `<div class="wg-key">${roles.map((r) => `<span><i style="background:${net.roles[r].colour}"></i>${esc(net.roles[r].name)}</span>`).join('')}` +
    `<span class="wg-note">Drag to turn it. Scroll to zoom.</span>${hubNote ? `<span class="wg-note" title="${esc(hubs.map((m) => m.name).join(', '))}">${esc(hubNote)}</span>` : ''}</div>` +
    `<aside class="wg-panel" hidden></aside>`;
  const canvas = el.querySelector<HTMLCanvasElement>('.wg-canvas')!;
  const ctx = canvas.getContext('2d')!;
  const panel = el.querySelector<HTMLElement>('.wg-panel')!;
  const find = el.querySelector<HTMLInputElement>('.wg-find')!;
  const back = el.querySelector<HTMLButtonElement>('.wg-back')!;
  const tools = el.querySelector<HTMLElement>('.wg-tools')!;

  let W = 0, H = 0, dpr = 1;
  let colour = { ink: '#eef3ee', dim: '#9aa8a0' };
  /** The theme flown in to, the map picked, and what the pointer is over. */
  let open: string | null = null;
  let picked: string | null = null;
  let hoverMap: string | null = null;
  let hoverTheme: string | null = null;

  // The camera: turned by yaw and pitch, looking at `at`, `k` times as close as the whole fitting the screen is 1 (before fit() sets it).
  const cam = { yaw: 0.6, pitch: -0.32, k: 1, at: [0, 0, 0] as V3, shift: 0 };
  const goal = { k: 1, at: [0, 0, 0] as V3, shift: 0, yaw: null as number | null, pitch: null as number | null };
  let vYaw = 0, vPitch = 0;
  /** Turning by itself, until the first touch. */
  let spin = true;
  let running = false;

  const fitK = () => (0.45 * Math.min(W, H * 1.1)) / (reachOut + 20);
  const focusK = (t: Th) => clamp((0.3 * Math.min(W, H)) / t.sr, 0.5, 5);
  const shiftFor = () => (picked && W > 640 ? -(panel.offsetWidth + 20) / 2 : 0);

  // ---- Seeing: a point in space onto the screen.
  const project = (p: V3): Scr => {
    const x = p[0] - cam.at[0], y = p[1] - cam.at[1], z = p[2] - cam.at[2];
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const s = EYE / Math.max(200, EYE + z2);
    return { x: W / 2 + cam.shift + x1 * cam.k * s, y: H / 2 + 12 + y2 * cam.k * s, z: z2, s };
  };
  /** Further away is fainter. */
  const depth = (z: number) => clamp(1 - ((z + reachOut) / (2 * reachOut)) * 0.65, 0.3, 1);

  // ---- Drawing.
  type Box = [number, number, number, number];
  let placed: Box[] = [];
  const free = (b: Box) => !placed.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  const label = (text: string, x: number, y: number, size: number, o: { align?: CanvasTextAlign; bold?: boolean; fill?: string; alpha?: number; force?: boolean } = {}) => {
    ctx.font = `${o.bold ? '600 ' : ''}${size}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width, al = o.align ?? 'center';
    const x0 = al === 'center' ? x - w / 2 : al === 'left' ? x : x - w;
    const box: Box = [x0 - 2, y - size / 2 - 1, x0 + w + 2, y + size / 2 + 1];
    if (!o.force && !free(box)) return false;
    placed.push(box);
    ctx.textAlign = al;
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
  const curve = (a: V3, b: V3, f: number, steps = 22) => {
    const c = bow(a, b, f);
    return Array.from({ length: steps + 1 }, (_, i) => project(bez(a, c, b, i / steps)));
  };
  const trace = (pts: Scr[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  };
  const hex = (c: string, a: number) => {
    // Colours here are #rrggbb; fade them with an alpha byte.
    return /^#[0-9a-f]{6}$/i.test(c) ? c + Math.round(clamp(a, 0, 1) * 255).toString(16).padStart(2, '0') : c;
  };

  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!W) return;
    placed = [];
    const focus = hoverTheme ?? open;
    const mapFocus = hoverMap ?? picked;
    const linked = mapFocus ? near.get(mapFocus) : null;
    const reached = mapFocus ? reach(mapFocus) : null;
    const sq = Math.sqrt(cam.k);

    const themeDim = (t: Th) => {
      if (mapFocus) return dots.get(mapFocus)!.th === t || reached!.has(t.id) ? 1 : 0.28;
      if (focus) return t.id === focus || linksOf(focus, t.id) ? 1 : 0.35;
      return 1;
    };
    const dotDim = (m: Dot) => {
      if (mapFocus) return m.id === mapFocus || linked!.has(m.id) ? 1 : 0.16;
      if (open) return m.th.id === open ? 1 : 0.4;
      if (hoverTheme) return m.th.id === hoverTheme ? 1 : 0.35;
      return 0.85;
    };

    const ts = new Map(themes.map((t) => [t.id, project(t.p)]));
    const ds = new Map([...dots.values()].map((m) => [m.id, project(m.p)]));

    // Ribbons between themes: the strong ones, or every one a theme in focus has.
    const ribbon = (a: Th, b: Th, count: boolean) => {
      const str = strength(a.id, b.id), on = !!focus && (a.id === focus || b.id === focus);
      const faint = mapFocus ? 0.07 : on ? 0.7 : focus ? 0.1 : 0.34;
      const pts = curve(a.p, b.p, 0.16);
      const pa = ts.get(a.id)!, pb = ts.get(b.id)!, mid = pts[11];
      const g = ctx.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
      g.addColorStop(0, hex(a.colour, 1));
      g.addColorStop(1, hex(b.colour, 1));
      ctx.globalAlpha = faint * depth(mid.z);
      ctx.strokeStyle = g;
      ctx.lineCap = 'round';
      ctx.lineWidth = (1.5 + 13 * str) * mid.s * Math.min(1.1, sq);
      trace(pts);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (count && on && !mapFocus) pending.push(() => label(String(linksOf(a.id, b.id)), mid.x, mid.y, 13, { bold: true, force: true }));
    };
    const pending: (() => void)[] = [];
    if (focus) {
      for (const [a, b] of shown) if (a.id !== focus && b.id !== focus) ribbon(a, b, false);
      for (const t of themes) if (t.id !== focus && linksOf(focus, t.id)) ribbon(themeById.get(focus)!, t, true);
    } else for (const [a, b] of shown) ribbon(a, b, false);

    // Themes and maps, far ones first so near ones lie over them.
    type Item = { z: number; paint: () => void };
    const items: Item[] = [];
    for (const t of themes) {
      const p = ts.get(t.id)!, dim = themeDim(t);
      items.push({
        z: p.z,
        paint: () => {
          const R = t.sr * cam.k * p.s, on = t.id === focus;
          const g = ctx.createRadialGradient(p.x, p.y, R * 0.1, p.x, p.y, R * 1.25);
          g.addColorStop(0, hex(t.colour, 0.34));
          g.addColorStop(0.7, hex(t.colour, 0.12));
          g.addColorStop(1, hex(t.colour, 0));
          ctx.globalAlpha = dim * depth(p.z);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, R * 1.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = hex(t.colour, on ? 0.75 : 0.3);
          ctx.lineWidth = on ? 2 : 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = t.colour;
          ctx.beginPath();
          ctx.arc(p.x, p.y, (4 + Math.sqrt(t.ids.length)) * p.s * sq, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        },
      });
    }
    for (const m of dots.values()) {
      const p = ds.get(m.id)!, dim = dotDim(m);
      items.push({
        z: p.z,
        paint: () => {
          ctx.globalAlpha = dim * depth(p.z);
          ctx.fillStyle = m.colour;
          const r = (3 + Math.min(2.4, m.deg / 30)) * p.s * sq * (m.id === mapFocus ? 1.9 : linked?.has(m.id) ? 1.4 : 1);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          if (m.id === picked) {
            ctx.strokeStyle = colour.ink;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        },
      });
    }
    items.sort((a, b) => b.z - a.z);
    // The fibres of a map in focus go in the middle of the depth order: over the far, under the near.
    const fibres = () => {
      if (!mapFocus) return;
      const me = dots.get(mapFocus)!, pm = ds.get(mapFocus)!;
      ctx.lineCap = 'round';
      for (const o of linked!) {
        const om = dots.get(o)!, po = ds.get(o)!;
        const pts = curve(me.p, om.p, om.th === me.th ? 0.1 : 0.12, 14);
        ctx.globalAlpha = 0.55 * depth((pm.z + po.z) / 2);
        ctx.strokeStyle = me.colour;
        ctx.lineWidth = Math.min(1.6, 0.9 * Math.sqrt(cam.k));
        trace(pts);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
    const midZ = ds.get(mapFocus ?? '')?.z ?? 0;
    let drewFibres = false;
    for (const it of items) {
      if (!drewFibres && it.z < midZ) {
        fibres();
        drewFibres = true;
      }
      it.paint();
    }
    if (!drewFibres) fibres();
    pending.forEach((f) => f());

    // Names, over everything, none over another.
    for (const t of themes) {
      const p = ts.get(t.id)!, dim = themeDim(t);
      const R = t.sr * cam.k * p.s;
      label(t.name, p.x, p.y - R - 14, t.id === focus ? 15 : 13, { bold: true, alpha: dim === 1 ? 1 : 0.55, force: true });
      if (t.id === open || t.id === hoverTheme) label(`${t.ids.length} maps`, p.x, p.y - R + 1, 11, { fill: colour.dim, force: true });
    }
    const named = (m: Dot, force = false) => {
      const p = ds.get(m.id)!;
      label(m.name, p.x + 9, p.y, 12, { align: 'left', bold: m.id === mapFocus, fill: m.id === mapFocus ? m.colour : colour.ink, alpha: depth(p.z), force });
    };
    if (mapFocus) {
      named(dots.get(mapFocus)!, true);
      const nb = [...linked!].map((o) => dots.get(o)!);
      // Its neighbours' names, if there are few enough to read, nearest the eye first.
      if (nb.length <= 24) nb.sort((a, b) => ds.get(a.id)!.z - ds.get(b.id)!.z).forEach((m) => named(m));
    } else if (open) {
      const t = themeById.get(open)!, c = ts.get(open)!;
      t.ids.map((i) => dots.get(i)!).filter((m) => ds.get(m.id)!.z <= c.z + t.sr * 0.3).sort((a, b) => ds.get(a.id)!.z - ds.get(b.id)!.z).forEach((m) => named(m));
    }
  };

  // ---- Moving: the camera eases to where it is going, turns with a flick, and stops when still.
  const settled = () =>
    Math.abs(vYaw) < 1e-4 && Math.abs(vPitch) < 1e-4 && !spin && goal.yaw === null && goal.pitch === null && Math.abs(goal.k - cam.k) < cam.k * 2e-3 &&
    Math.abs(goal.shift - cam.shift) < 0.5 && len3(sub3(goal.at, cam.at)) < 0.5;
  const step = () => {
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
    cam.yaw += vYaw + (spin ? 0.0016 : 0);
    cam.pitch = clamp(cam.pitch + vPitch, -1.45, 1.45);
    vYaw *= 0.93;
    vPitch *= 0.93;
    draw();
    if (!settled()) kick();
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
    // The layout size, not the drawn one: the card grows in when it opens, and the drawn size would be mid-growth.
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = w;
    H = h;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const cs = getComputedStyle(el);
    colour = { ink: cs.getPropertyValue('--ink').trim() || colour.ink, dim: cs.getPropertyValue('--ink-dim').trim() || colour.dim };
    return true;
  };
  /** The camera's goal for what is open now. */
  const aim = () => {
    goal.shift = shiftFor();
    if (open) {
      const t = themeById.get(open)!;
      goal.at = [...t.p] as V3;
      goal.k = focusK(t) * (picked ? 0.62 : 1);
    } else {
      goal.at = [0, 0, 0];
      goal.k = fitK();
    }
  };
  const go = (target: string | null) => {
    open = target;
    back.hidden = !target;
    aim();
    kick();
  };
  const reset = () => {
    picked = null;
    renderPanel();
    open = null;
    back.hidden = true;
    aim();
    goal.yaw = 0.6;
    goal.pitch = -0.32;
    vYaw = vPitch = 0;
    kick();
  };

  // ---- The panel, as the network's: what is picked and what it connects to.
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
  /** A map picked (or none): its theme flown in to, and the panel read. */
  const pick = (id: string | null) => {
    picked = id && dots.has(id) ? id : null;
    renderPanel();
    open = picked ? dots.get(picked)!.th.id : open;
    back.hidden = !open;
    aim();
    kick();
  };

  // ---- Pointers: a drag turns it; a tap flies in to a theme or picks a map.
  const pts = new Map<number, { x: number; y: number }>();
  let drag: { moved: boolean; sx: number; sy: number; lx: number; ly: number } | null = null;
  let pinch = 0;
  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  /** The map or theme under a point: the nearest to the eye among those it touches. */
  const hit = (px: number, py: number): { map?: Dot; theme?: Th } | null => {
    let best: Dot | undefined, bz = Infinity;
    for (const m of dots.values()) {
      const p = project(m.p), r = Math.max(8, (2.4 + Math.min(2.4, m.deg / 30)) * p.s * Math.sqrt(cam.k) + 4);
      if (Math.hypot(p.x - px, p.y - py) <= r && p.z < bz) (best = m), (bz = p.z);
    }
    if (best) return { map: best };
    let bt: Th | undefined;
    bz = Infinity;
    for (const t of themes) {
      const p = project(t.p);
      if (Math.hypot(p.x - px, p.y - py) <= t.sr * cam.k * p.s && p.z < bz) (bt = t), (bz = p.z);
    }
    return bt ? { theme: bt } : null;
  };
  const zoom = (f: number) => {
    goal.k = clamp(goal.k * f, 0.3, 6);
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
      const hm = h?.map?.id ?? null, ht = h?.theme?.id ?? null;
      if (hm !== hoverMap || ht !== hoverTheme) {
        hoverMap = hm;
        hoverTheme = ht;
        canvas.style.cursor = h ? 'pointer' : 'grab';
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
      // Let go while still moving and it keeps turning a while; let go still and it stays.
      if (e.type !== 'pointerup') vYaw = vPitch = 0;
      return;
    }
    if (e.type !== 'pointerup') return;
    const h = hit(d.sx, d.sy);
    if (h?.map) pick(h.map.id);
    else if (h?.theme) {
      picked = null;
      renderPanel();
      go(h.theme.id === open ? null : h.theme.id);
    } else if (open) {
      picked = null;
      renderPanel();
      go(null);
    }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => {
    if (hoverMap || hoverTheme) {
      hoverMap = hoverTheme = null;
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
  // Escape steps back one thing at a time. Listened for on the window's way down, and made before the
  // page's own Escape (map/page/start.ts, which shuts the web), so it is heard first.
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !el.isConnected || el.closest('[hidden]')) return;
      if (document.activeElement === find && find.value) find.value = '';
      else if (picked) pick(null);
      else if (open) go(null);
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
    else if (t.closest('.wg-back')) {
      picked = null;
      renderPanel();
      go(null);
    }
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
  const match = () => {
    const q = find.value.trim().toLowerCase();
    if (!q) return undefined;
    const all = [...dots.values()];
    return all.find((m) => m.name.toLowerCase().startsWith(q)) ?? all.find((m) => m.name.toLowerCase().includes(q));
  };
  find.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const m = match();
    if (m) (stopSpin(), pick(m.id));
  });
  new ResizeObserver(() => {
    if (!resize()) return;
    aim();
    if (!open) cam.k = goal.k;
    draw();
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
    /** Keep this map picked (null: none, back out to all themes with the find box empty). */
    pick(id: string | null) {
      if (id) return pick(id);
      find.value = '';
      hoverMap = hoverTheme = null;
      if (open || picked) {
        picked = null;
        renderPanel();
        go(null);
      }
    },
  });
}
