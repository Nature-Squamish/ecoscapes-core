// In short: Draws the Sandbox's coloured score map, using the graphics card to score
// every pixel at once.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap, OverscaledTileID } from 'maplibre-gl';
import { MAX_CRITERIA, RUNS, VARIATIONS, combineScores, criterionLut, missCode, valueOf, type Bivariate, type Criterion, type Op } from './model';
import type { TileReply, TileRequest } from './tile-worker';
import { PALETTES } from './palettes';
import { mercX, mercY } from './mercator';
import { builtCode, changedByte, effectIndex, type Built, type Effect } from './whatif';

export { MAX_CRITERIA, combineScores, scoreOf, criterionLut, band, valueOf, missCode } from './model';
export type { Bivariate, Criterion, Missing, Op, ValueLayer } from './model';

/** The Data Sandbox's scored surface: a MapLibre custom layer that scores
 *  every pixel of up to eight layers' value tiles on the GPU.
 *
 *  - Each layer's tiles are fetched and decoded in a worker (tile-worker.ts)
 *    and kept as one small texture per layer per tile. Adding, removing or
 *    re-weighting a layer never touches the others' textures.
 *  - Each criterion's scoring is a 256-entry lookup table (model.ts), one row
 *    of a small texture. A slider changes that row and some uniforms: the map
 *    recolours on the next frame with no fetch and no decode.
 *  - A tile not yet loaded is drawn from the nearest ancestor that is, per
 *    layer, over just its own square -- never a blank while panning, and
 *    never two layers of colour on one spot. A tile is drawn only once every
 *    layer has something for it, so a half-loaded model never shows a score
 *    it does not have.
 *  - Requests are made nearest the middle of the view first, and dropped when
 *    the view moves on before they are answered. Behind them, a ring of tiles
 *    just outside the view, so a pan finds its new edge already loaded.
 *
 *  - In 3D the surface is laid on the terrain itself: drawn over MapLibre's
 *    own terrain tiles, on the same grid of points with the same triangles,
 *    lifted by the same elevation texture through the same matrix -- so it
 *    lies exactly on the ground, hidden behind a ridge as the ground is. The
 *    scoring is untouched, so the sliders are as quick as flat.
 *
 *  Mercator only. */

const TILE = 256;
const MINZ = 6;
const MAXZ = 12;
/** Requests in flight to the tile worker at once. */
const INFLIGHT = 24;
/** Textures kept (64 KB each on the GPU); the least recently drawn go first. */
const KEEP = 700;
/** How long (ms) a tile whose fetch failed is left before it is asked for
 *  again: doubled each time it fails again, up to RETRY_MAX, so a file that's
 *  missing isn't asked for every few seconds for as long as the tab is open. */
const RETRY = 4000;
const RETRY_MAX = 5 * 60 * 1000;
/** Textures uploaded per frame, at most about this long (ms): a burst of
 *  tiles arriving is spread over a few frames rather than landing in one. */
const UPLOAD_MS = 4;
/** Evicted textures kept to be written over, rather than deleted and made again. */
const FREE = 32;

/** Units across a tile in MapLibre's tile space, and the points across one
 *  of its terrain tiles (Terrain.meshSize). */
const EXTENT = 8192;
const MESH = 128;
/** Terrain tiles are drawn four times the size of a score tile (a 512 px
 *  source, one zoom down: TerrainTileManager.deltaZoom), so each is covered
 *  by scores from two zooms finer. */
const GROUND_DZ = 2;
/** Texture unit for the terrain's elevation, clear of the layers' and the
 *  lookup table's. */
const DEM_UNIT = MAX_CRITERIA + 1;
/** Texture unit for the sketched effects. */
const FX_UNIT = MAX_CRITERIA + 2;
/** What a sketch does to a layer (whatif.ts). */
const codeOf = (c: Criterion) => builtCode(c.layer as Criterion['layer'] & { built?: Built });

type Want = { key: string; src: string; z: number; x: number; y: number };
/** A square to score: a tile of the value layers, and in 3D the terrain tile
 *  it is drawn on and where in it. */
type Quad = {
  z: number;
  x: number;
  y: number;
  wrap: number;
  ground?: { id: OverscaledTileID; ox: number; oy: number; size: number; seg: number };
};

const VERT = `#version 300 es
uniform mat4 u_matrix;
uniform vec3 u_tile;   // mercator x, y, size
in vec2 a_pos;
out vec2 v_pos;
void main() {
  v_pos = a_pos;
  gl_Position = u_matrix * vec4(u_tile.xy + a_pos * u_tile.z, 0.0, 1.0);
}`;

// In 3D: a grid over part of a terrain tile, each point lifted as MapLibre's
// terrain shader lifts it (get_elevation in its prelude, copied here with
// plain uniforms) and projected with that tile's matrix.
const VERT3D = `#version 300 es
uniform mat4 u_matrix;
uniform vec3 u_quad;   // in the terrain tile: x, y, size (tile units)
uniform sampler2D u_terrain;
uniform mat4 u_terrain_matrix;
uniform vec4 u_terrain_unpack;
uniform float u_terrain_dim;
uniform float u_terrain_exaggeration;
in vec2 a_pos;
out vec2 v_pos;
float ele(ivec2 p) {
  vec4 rgb = (texelFetch(u_terrain, p, 0) * 255.0) * u_terrain_unpack;
  return rgb.r + rgb.g + rgb.b - u_terrain_unpack.a;
}
float elevation(vec2 pos) {
  vec2 coord = (u_terrain_matrix * vec4(pos, 0.0, 1.0)).xy * u_terrain_dim + 1.5;
  vec2 f = fract(coord);
  ivec2 c = ivec2(floor(coord));
  ivec2 hi = textureSize(u_terrain, 0) - 1;
  float tl = ele(clamp(c, ivec2(0), hi));
  float tr = ele(clamp(c + ivec2(1, 0), ivec2(0), hi));
  float bl = ele(clamp(c + ivec2(0, 1), ivec2(0), hi));
  float br = ele(clamp(c + ivec2(1, 1), ivec2(0), hi));
  return mix(mix(tl, tr, f.x), mix(bl, br, f.x), f.y) * u_terrain_exaggeration;
}
void main() {
  v_pos = a_pos;
  vec2 p = u_quad.xy + a_pos * u_quad.z;
  gl_Position = u_matrix * vec4(p, elevation(p), 1.0);
}`;

// One block per layer, written out rather than looped: GLSL ES 3.00 only
// indexes an array of samplers with a constant. No data (byte 0) is left out,
// scored as the layer's absent value (its table's entry 0), or rules the
// place out, as the layer's u_miss says (model.ts missCode).
const slot = (i: number) => `
  if (u_n > ${i}) {
    float b = floor(texture(u_v[${i}], u_uv[${i}].xy + v_pos * u_uv[${i}].z).r * 255.0 + 0.5);
    if (u_built[${i}] > 0) b = changed(u_built[${i}], b, fx);
    if (b > 0.5) real++;
    else if (u_miss[${i}] == 2) out_ = true;
    if (b > 0.5 || u_miss[${i}] == 1) {
      float s = texelFetch(u_lut, ivec2(int(b), ${i}), 0).r;
      sv[${i}] = s;
      hv[${i}] = true;
      int k = u_mode == 1 && u_axis[${i}] > 0.5 ? 1 : 0;
      sum[k] += s * u_w[${i}];
      wsum[k] += u_w[${i}];
      lo[k] = min(lo[k], s);
      hi[k] = max(hi[k], s);
      seen[k]++;
    }
  }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_v[${MAX_CRITERIA}];
uniform sampler2D u_lut;       // 256 x ${MAX_CRITERIA}: each criterion's score for each byte
uniform vec3 u_uv[${MAX_CRITERIA}];     // where in its texture this tile's square is
uniform int u_n;
uniform int u_op;              // 0 weighted mean, 1 and (min), 2 or (max)
uniform float u_w[${MAX_CRITERIA}];
uniform float u_axis[${MAX_CRITERIA}];
uniform int u_miss[${MAX_CRITERIA}];   // no data: 0 left out, 1 counted as absent, 2 rules the place out
uniform int u_built[${MAX_CRITERIA}];  // what a sketch does to the layer (whatif.ts builtCode)
uniform sampler2D u_fx;        // the sketches' effects: r a site's, g a road's
uniform vec4 u_fxAt;           // where v_pos is in that picture: x, y at 0, and across it
uniform float u_opacity;
uniform float u_cut;           // one score: below this, nothing drawn (0 = all)
uniform int u_mode;            // 0 one score, 1 two scores (bivariate)
uniform vec4 u_brk;            // first axis low/high break, second axis low/high
uniform vec3 u_pal[9];
uniform int u_only;            // two scores: the one cell to draw, or -1
uniform int u_steady;          // 1: how steady, not the score (one score, weighted mean)
uniform float u_steadyCut;     // the cut-off each variation is judged against
uniform vec4 u_var[${RUNS * 2}];       // the ${RUNS} weight variations, ${MAX_CRITERIA} a run in two vec4s
in vec2 v_pos;
out vec4 frag;
uniform vec3 u_ramp[5];         // the palette (palettes.ts), low to high
vec3 ramp(float s) {
  // From near the ground's own dark to bright: a low score recedes into the
  // basemap, a high one stands out of it.
  vec3 c0 = u_ramp[0], c1 = u_ramp[1], c2 = u_ramp[2], c3 = u_ramp[3], c4 = u_ramp[4];
  s = clamp(s, 0.0, 1.0) * 4.0;
  if (s < 1.0) return mix(c0, c1, s);
  if (s < 2.0) return mix(c1, c2, s - 1.0);
  if (s < 3.0) return mix(c2, c3, s - 2.0);
  return mix(c3, c4, s - 3.0);
}
float combine(int op, float sum, float wsum, float lo, float hi) {
  return op == 1 ? lo : op == 2 ? hi : (wsum > 0.0 ? sum / wsum : 0.0);
}
int band(float s, float lo, float hi) {
  return s < lo ? 0 : s < hi ? 1 : 2;
}
vec2 effect(vec2 at) {
  if (at.x < 0.0 || at.y < 0.0 || at.x >= 1.0 || at.y >= 1.0) return vec2(0.0);
  return floor(textureLod(u_fx, at, 0.0).rg * 255.0 + 0.5);
}
// A layer's byte with a sketch on it: whatif.ts changedByte, change both together.
float changed(int code, float b, vec2 fx) {
  float e = max((code & 4) != 0 ? fx.x : 0.0, (code & 8) != 0 ? fx.y : 0.0);
  if (e < 0.5) return b;
  int how = code & 3;
  if (how == 1) return e < 254.5 || b < 0.5 ? b : (code & 16) != 0 ? 0.0 : 1.0;
  if (how == 2) return b < 0.5 ? 0.0 : 1.0 + floor((b - 1.0) * (255.0 - e) / 255.0 + 0.5);
  return max(b, 1.0 + floor(254.0 * e / 255.0 + 0.5));
}
void main() {
  vec2 fx = vec2(0.0);
  vec2 at = u_fxAt.xy + v_pos * u_fxAt.zw;
  vec2 px = max(abs(dFdx(at)), abs(dFdy(at))) * 1.2;
  if (u_fxAt.z > 0.0) {
    fx = effect(at);
    // Where the effects stop: a dashed line, just outside them.
    if (fx.x + fx.y < 0.5 && mod(gl_FragCoord.x + gl_FragCoord.y, 14.0) < 8.0) {
      vec2 n = effect(at + vec2(px.x, 0.0)) + effect(at - vec2(px.x, 0.0)) + effect(at + vec2(0.0, px.y)) + effect(at - vec2(0.0, px.y));
      if (n.x + n.y > 0.5) { frag = vec4(vec3(0.95) * 0.85, 0.85); return; }
    }
  }
  // Both scores in one pass; with one score everything counts as the first.
  float sum[2] = float[2](0.0, 0.0), wsum[2] = float[2](0.0, 0.0);
  float lo[2] = float[2](1.0, 1.0), hi[2] = float[2](0.0, 0.0);
  int seen[2] = int[2](0, 0);
  float sv[${MAX_CRITERIA}];
  bool hv[${MAX_CRITERIA}];
  for (int i = 0; i < ${MAX_CRITERIA}; i++) { sv[i] = 0.0; hv[i] = false; }
  int real = 0;
  bool out_ = false;
${Array.from({ length: MAX_CRITERIA }, (_, i) => slot(i)).join('')}
  // Somewhere some layer has data, and none that must have it lacks it.
  if (out_ || real == 0) discard;
  if (u_mode == 1) {
    // A place needs both scores to have a cell.
    if (seen[0] == 0 || seen[1] == 0) discard;
    int cell = band(combine(u_op, sum[1], wsum[1], lo[1], hi[1]), u_brk.z, u_brk.w) * 3 +
               band(combine(u_op, sum[0], wsum[0], lo[0], hi[0]), u_brk.x, u_brk.y);
    if (u_only >= 0 && cell != u_only) discard;
    float a = u_opacity * 0.92;
    frag = vec4(u_pal[cell] * a, a);
    return;
  }
  if (seen[0] == 0) discard;
  if (u_steady == 1) {
    // The same model with each weight nudged, ${RUNS} times: in how many does
    // this place still clear the cut-off?
    int pass = 0;
    for (int v = 0; v < ${RUNS}; v++) {
      vec4 a = u_var[v * 2], c = u_var[v * 2 + 1];
      float nudge[${MAX_CRITERIA}] = float[${MAX_CRITERIA}](a.x, a.y, a.z, a.w, c.x, c.y, c.z, c.w);
      float sm = 0.0, ws = 0.0;
      for (int i = 0; i < ${MAX_CRITERIA}; i++) {
        if (i >= u_n) break;
        if (!hv[i]) continue;
        float w = u_w[i] * nudge[i];
        sm += sv[i] * w;
        ws += w;
      }
      if (ws > 0.0 && sm / ws >= u_steadyCut) pass++;
    }
    float f = float(pass) / ${RUNS}.0;
    float a = u_opacity * mix(0.55, 0.95, f);
    frag = vec4(ramp(f) * a, a);
    return;
  }
  float score = combine(u_op, sum[0], wsum[0], lo[0], hi[0]);
  if (score < u_cut) discard;
  float a = u_opacity * mix(0.55, 0.95, score);
  frag = vec4(ramp(score) * a, a);
}`;

type Tex = { tex: WebGLTexture; used: number };
/** What each square of a frame draws from: its textures and where in them. */
type Draw = { texs: Tex[]; uv: Float32Array; ok: boolean };

/** What the loader needs of each layer using it. */
interface TileUser {
  /** A reply from the worker; one for another layer's request is ignored. */
  reply(m: TileReply): void;
  /** Fail everything this layer is waiting on, as a dropped connection would. */
  failAll(): void;
}

/** The tile worker, and who is using it. Two maps side by side share one, so
 *  a tile both want is fetched and decoded once (the worker keeps the decoded
 *  tiles). Request ids come from here, so they are unique across the layers:
 *  every reply goes to every layer and each keeps only the ones it asked for.
 *  The worker goes when the last layer does. */
class TileLoader {
  private users = new Set<TileUser>();
  private worker: Worker | null = null;
  /** How many times the worker has been made again after dying. */
  private remade = 0;
  private nextId = 1;

  id() {
    return this.nextId++;
  }
  attach(u: TileUser) {
    // The first layer, or one coming back after every layer had gone.
    if (!this.users.size || !this.worker) {
      this.remade = 0;
      this.worker ??= this.makeWorker();
    }
    this.users.add(u);
  }
  detach(u: TileUser) {
    this.users.delete(u);
    if (this.users.size) return;
    this.worker?.terminate();
    this.worker = null;
  }
  post(m: TileRequest) {
    this.worker?.postMessage(m);
  }
  /** One that dies (its script didn't load -- a tab left open across a
   *  release -- or it ran out of memory) answers nothing again: everything
   *  waiting on it, in every layer, is failed, as a dropped connection is, so
   *  the map isn't left "loading" for ever nor a tap's "why" unanswered, and
   *  it's made again (twice at most) for the retries. */
  private makeWorker() {
    const w = new Worker(new URL('./tile-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<TileReply>) => {
      for (const u of [...this.users]) u.reply(e.data);
    };
    w.onerror = w.onmessageerror = () => {
      if (w !== this.worker) return;
      for (const u of [...this.users]) u.failAll();
      this.worker = this.remade++ < 2 ? this.makeWorker() : null;
    };
    return w;
  }
}

export class ScoreLayer implements CustomLayerInterface, TileUser {
  id: string;
  type = 'custom' as const;
  /** In 3D, MapLibre's depth test and range for 3D -- the ones the terrain
   *  was drawn with, so the surface matches it depth for depth. */
  get renderingMode() {
    return this.map?.terrain ? ('3d' as const) : ('2d' as const);
  }

  private map!: MlMap;
  private gl!: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private prog3!: WebGLProgram;
  private loc3: Record<string, WebGLUniformLocation | null> = {};
  /** Grids for 3D, by points across: an array, its vertices and indices. */
  private meshes = new Map<number, { vao: WebGLVertexArrayObject; bufs: WebGLBuffer[]; count: number }>();
  private vao!: WebGLVertexArrayObject;
  private buf!: WebGLBuffer;
  private lutTex!: WebGLTexture;
  private empty!: WebGLTexture;
  private loc: Record<string, WebGLUniformLocation | null> = {};

  private criteria: Criterion[] = [];
  private op: Op = 'mean';
  private opacity = 0.85;
  private cut = 0;
  private bi: Bivariate | null = null;
  /** How steady, against this cut-off (0..1), or null for the score. */
  private steady: number | null = null;
  private lut = new Uint8Array(256 * MAX_CRITERIA);
  private ramp = new Float32Array(PALETTES[0].stops.flat().map((v) => v / 255));
  private lutDirty = true;

  /** The tile worker, shared with the other layer of a side-by-side pair. */
  private loader: TileLoader;
  /** Textures by `layer id/z/x/y`; a tile with no data shares `empty`. */
  private textures = new Map<string, Tex>();
  /** Requests in flight, by key, with the id the worker knows them by. */
  private inflight = new Map<string, number>();
  private queue: Want[] = [];
  /** Tiles whose fetch failed, and when each may be tried again: left a while,
   *  rather than asked for on every frame while there is no signal. */
  private failed = new Map<string, number>();
  /** How many times in a row each has failed. */
  private tries = new Map<string, number>();
  private byId = new Map<number, { key: string; resolve?: (b: number) => void; patch?: (d: Uint8Array | null) => void }>();
  private frame = 0;

  /** `share`: another layer whose tile worker this one uses too, so the two
   *  fetch each tile once. */
  constructor(id: string, share?: ScoreLayer) {
    this.id = id;
    this.loader = share ? share.loader : new TileLoader();
    this.loader.attach(this);
  }

  // ---- State ---------------------------------------------------------------
  /** Tiles still to come for the view itself (not the ring round it): 0 once
   *  everything in view is drawn. */
  get pending() {
    return this.missing;
  }
  private visible = new Set<string>();
  /** How many of `visible` have no texture yet, counted as each frame is drawn. */
  private missing = 0;
  /** Tiles that have come from the worker and wait for their upload. */
  private arrived: { key: string; data: Uint8Array | null }[] = [];
  private arrivedKeys = new Set<string>();
  /** Textures taken out of use, to be written over. */
  private free: WebGLTexture[] = [];
  /** Bumped whenever a texture is added or taken away. */
  private texVer = 0;
  private retryTimer = 0;
  /** When that timer goes off. */
  private retryAt = 0;
  /** Back online: every failed tile is asked for again straight away. */
  private online = () => {
    this.failed.clear();
    this.tries.clear();
    clearTimeout(this.retryTimer);
    this.retryTimer = 0;
    this.map?.triggerRepaint();
  };
  /** The last frame's list of wanted tiles, drawing plan and uniforms. */
  private listCache: { sig: string; crit: Criterion[]; order: number[]; list: Want[]; seen: Set<string>; visible: Set<string>; keys: Set<string> | null } | null = null;
  private drawCache: { key: string; crit: Criterion[]; draws: Draw[] } | null = null;
  private wBuf = new Float32Array(MAX_CRITERIA);
  private axBuf = new Float32Array(MAX_CRITERIA);
  private missBuf = new Int32Array(MAX_CRITERIA);
  private builtBuf = new Int32Array(MAX_CRITERIA);
  /** What's sketched on the map, and its texture. */
  private fx: Effect | null = null;
  private fxTex: WebGLTexture | null = null;
  private fxDirty = false;
  private palFrom: string[] | null = null;
  private palBuf = new Float32Array(0);
  private tm = new Float32Array(16);
  /** Tiles asked of the worker or waiting to be, and textures held. */
  get loading() {
    return this.inflight.size + this.queue.length;
  }
  get held() {
    return this.textures.size;
  }

  /** `keep`: every layer in the model, where `criteria` is fewer of them (one
   *  shown alone): their tiles are kept for when they're all shown again. */
  setModel(criteria: Criterion[], op: Op, keep?: string[]) {
    this.criteria = criteria.slice(0, MAX_CRITERIA);
    this.op = op;
    this.criteria.forEach((c, i) => this.lut.set(criterionLut(c), i * 256));
    this.lutDirty = true;
    const ids = new Set([...this.criteria.map((c) => c.layer.id), ...(keep ?? [])]);
    // Only when a layer has gone: not on every slider move.
    const key = [...ids].sort().join(' ');
    if (key !== this.modelIds) {
      this.modelIds = key;
      this.dropUnused(ids);
    }
    this.map?.triggerRepaint();
  }
  private modelIds = '';
  /** The tiles of layers taken out of the model let go now, rather than held
   *  until 700 tiles have built up. Keys are <layer id>/<z>/<x>/<y>. */
  private dropUnused(ids: Set<string>) {
    let dropped = false;
    for (const [k, t] of this.textures) {
      if (ids.has(k.split('/').slice(0, -3).join('/'))) continue;
      if (t.tex !== this.empty) {
        if (this.free.length < FREE) this.free.push(t.tex);
        else this.gl.deleteTexture(t.tex);
      }
      this.textures.delete(k);
      dropped = true;
    }
    if (dropped) this.texVer++;
  }
  /** Two scores (bivariate) with these settings, or one score with null. */
  setBivariate(bi: Bivariate | null) {
    this.bi = bi;
    this.map?.triggerRepaint();
  }
  /** The colours one score is drawn in: five stops, low to high, 0..255. */
  setPalette(stops: number[][]) {
    this.ramp = new Float32Array(stops.flat().map((v) => v / 255));
    this.map?.triggerRepaint();
  }
  /** The effects of what's sketched on the map (whatif.ts), or null. */
  setEffect(fx: Effect | null) {
    this.fx = fx;
    this.fxDirty = true;
    this.map?.triggerRepaint();
  }
  setOpacity(o: number) {
    this.opacity = o;
    this.map?.triggerRepaint();
  }
  /** Show how steady the result is -- in how many of the weight variations
   *  each place clears `cut` -- or null to show the score. */
  setSteady(cut: number | null) {
    this.steady = cut;
    this.map?.triggerRepaint();
  }
  /** Draw only places scoring at least this (0..1); 0 draws everything. */
  setCut(c: number) {
    this.cut = c;
    this.map?.triggerRepaint();
  }

  /** Get these layers' files ready (their headers and directories), so their
   *  first tiles are one request each when they are wanted. */
  warm(srcs: string[]) {
    this.post({ type: 'warm', srcs });
  }

  // ---- Tiles ---------------------------------------------------------------
  private post(m: TileRequest) {
    this.loader.post(m);
  }

  /** Fail everything waiting, when the worker has died. */
  failAll() {
    for (const [id, r] of [...this.byId]) this.reply(r.patch ? { type: 'patch', id, data: null, failed: true } : r.resolve ? { type: 'value', id, byte: 0, failed: true } : { type: 'tile', id, data: null, failed: true });
  }

  reply(m: TileReply) {
    const r = this.byId.get(m.id);
    this.byId.delete(m.id);
    if (!r) return;
    if (m.type === 'value') {
      r.resolve?.(m.failed ? -1 : m.byte);
      return;
    }
    if (m.type === 'patch') {
      r.patch?.(m.data);
      return;
    }
    this.inflight.delete(r.key);
    if (m.failed) {
      // Not drawn as empty: asked for again once the pause is up.
      const n = (this.tries.get(r.key) ?? 0) + 1;
      this.tries.set(r.key, n);
      this.failed.set(r.key, performance.now() + Math.min(RETRY_MAX, RETRY * 2 ** (n - 1)));
      this.pump();
      this.nudge();
      return;
    }
    this.tries.delete(r.key);
    if (!this.gl) return;
    // Uploaded at the next frame (render), a few at a time.
    this.arrived.push({ key: r.key, data: m.data });
    this.arrivedKeys.add(r.key);
    this.pump();
    this.map.triggerRepaint();
  }

  /** A still map draws nothing new of its own accord, so once the pause on the
   *  soonest failed tile is up it is nudged to. One timer for all of them,
   *  brought forward if a newer failure is due sooner than it. */
  private nudge() {
    if (!this.failed.size) return;
    let at = Infinity;
    for (const t of this.failed.values()) if (t < at) at = t;
    if (this.retryTimer && this.retryAt <= at) return;
    clearTimeout(this.retryTimer);
    this.retryAt = at;
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = 0;
      this.map?.triggerRepaint();
    }, Math.max(0, at - performance.now()) + 50);
  }

  /** Upload what has arrived, until the frame's share of time is spent; the
   *  rest waits for the next frame. */
  private drain() {
    if (!this.arrived.length) return;
    const t0 = performance.now();
    let n = 0;
    while (n < this.arrived.length) {
      if (n && performance.now() - t0 > UPLOAD_MS) break;
      const a = this.arrived[n++];
      this.arrivedKeys.delete(a.key);
      this.textures.set(a.key, { tex: a.data ? this.upload(a.data) : this.empty, used: this.frame });
    }
    this.arrived.splice(0, n);
    this.texVer++;
    if (this.arrived.length) this.map.triggerRepaint();
  }

  private upload(data: Uint8Array) {
    const gl = this.gl;
    let tex = this.free.pop();
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (tex) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
    } else {
      tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, TILE, TILE);
      this.nearest();
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TILE, TILE, gl.RED, gl.UNSIGNED_BYTE, data);
    return tex;
  }

  private nearest() {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Send queued requests, nearest the middle first, up to the limit. */
  private pump() {
    while (this.inflight.size < INFLIGHT && this.queue.length) {
      const q = this.queue.shift()!;
      if (this.textures.has(q.key) || this.arrivedKeys.has(q.key) || this.inflight.has(q.key)) continue;
      const id = this.loader.id();
      this.inflight.set(q.key, id);
      this.byId.set(id, { key: q.key });
      this.post({ type: 'tile', id, src: q.src, z: q.z, x: q.x, y: q.y });
    }
  }

  /** The tiles this view wants, in order: the queue is rebuilt from them, and
   *  anything in flight they no longer include is called off. */
  private want(list: Want[]) {
    // The same list as last frame has the same keys.
    const lc = this.listCache;
    const keys = lc && lc.list === list ? (lc.keys ??= new Set(list.map((q) => q.key))) : new Set(list.map((q) => q.key));
    // Everything wanted counts as used this frame, drawn or not: the ring
    // round the view is never drawn, and nor are the layers after one still
    // missing in a square, and taken as unused they were evicted, asked for
    // again, uploaded and evicted again, round and round with the map still.
    for (const key of keys) {
      const t = this.textures.get(key);
      if (t) t.used = this.frame;
    }
    const drop: number[] = [];
    for (const [key, id] of this.inflight)
      if (!keys.has(key)) {
        drop.push(id);
        this.inflight.delete(key);
        this.byId.delete(id);
      }
    if (drop.length) this.post({ type: 'cancel', ids: drop });
    const now = performance.now();
    for (const [key, at] of this.failed) if (now >= at) this.failed.delete(key);
    this.queue = list.filter(
      (q) => !this.textures.has(q.key) && !this.arrivedKeys.has(q.key) && !this.inflight.has(q.key) && !this.failed.has(q.key),
    );
    this.pump();
  }

  /** The best texture for a layer's tile: its own, or the nearest ancestor's
   *  with where in it this tile sits. */
  private find(layerId: string, z: number, x: number, y: number) {
    for (let az = z, ax = x, ay = y; az >= MINZ; az--, ax >>= 1, ay >>= 1) {
      const t = this.textures.get(`${layerId}/${az}/${ax}/${ay}`);
      if (t) {
        const k = 2 ** (z - az);
        return { t, u: (x - ax * k) / k, v: (y - ay * k) / k, s: 1 / k };
      }
    }
    return null;
  }

  // ---- Explaining a point ------------------------------------------------------
  /** The byte at a point at full detail; -1 where its tile wouldn't load. */
  private byteAt(src: string, lng: number, lat: number) {
    const n = 2 ** MAXZ;
    const fx = mercX(lng, n), fy = mercY(lat, n);
    const x = Math.floor(fx), y = Math.floor(fy);
    const px = Math.min(TILE - 1, Math.floor((fx - x) * TILE));
    const py = Math.min(TILE - 1, Math.floor((fy - y) * TILE));
    return new Promise<number>((resolve) => {
      const id = this.loader.id();
      this.byId.set(id, { key: '', resolve });
      this.post({ type: 'value', id, src, z: MAXZ, x, y, px, py });
    });
  }

  /** A layer's bytes over a rectangle of full-detail pixels, one every `step`:
   *  null where a tile wouldn't load. */
  patch(src: string, g: { x0: number; y0: number; w: number; h: number; step: number }) {
    return new Promise<Uint8Array | null>((patch) => {
      const id = this.loader.id();
      this.byId.set(id, { key: '', patch });
      this.post({ type: 'patch', id, src, z: MAXZ, ...g });
    });
  }

  /** Every criterion's value and score at a point at full detail, and the
   *  combined score -- from the same lookup tables as the map, so the number
   *  a tap gives is the one the map draws. A layer with no data here is
   *  `none` -- counted as its absent value ('count'), left out ('skip') or
   *  ruling the place out ('exclude') -- and `out` says the place is not
   *  scored: ruled out, or no layer has data here at all. */
  async explain(lng: number, lat: number) {
    const cs = this.criteria;
    const lut = this.lut.slice();
    const NONE = ['skip', 'count', 'exclude'] as const;
    // With whatever is sketched here on them, as the map draws them.
    const fx = this.fx;
    const k = fx ? effectIndex(fx, mercX(lng), mercY(lat)) : -1;
    let failed = false;
    const rows = await Promise.all(
      cs.map(async (c, i) => {
        const was = await this.byteAt(c.layer.src, lng, lat);
        if (was < 0) failed = true;
        const b = was >= 0 && k >= 0 ? changedByte(codeOf(c), was, fx!.data[k], fx!.data[k + 1]) : was;
        const none = b > 0 ? null : NONE[missCode(c)];
        if (none === 'count') return { c, value: c.layer.absent!, score: lut[i * 256] / 255, none };
        if (b <= 0) return { c, value: null as number | null, score: null as number | null, none };
        return { c, value: valueOf(c.layer, b), score: lut[i * 256 + b] / 255, none };
      }),
    );
    const out = rows.some((r) => r.none === 'exclude') || rows.every((r) => r.none !== null);
    // One score, or with two scores one for each axis.
    const total = (axis?: 0 | 1) =>
      out
        ? null
        : combineScores(
            rows
              .filter((r) => r.score !== null && (axis === undefined || (r.c.axis ?? 0) === axis))
              .map((r) => ({ score: r.score!, weight: r.c.weight })),
            this.op,
          );
    return this.bi ? { rows, out, total: total(0), second: total(1), failed } : { rows, out, total: total(), second: null, failed };
  }

  // ---- GL ------------------------------------------------------------------
  onAdd(map: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    addEventListener('online', this.online);
    this.map = map;
    // A layer put back after being removed has let go of the worker.
    this.loader.attach(this);
    if (!('texStorage3D' in context)) throw new Error('The Data Sandbox needs WebGL2');
    const gl = (this.gl = context);
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const link = (vert: string, loc: Record<string, WebGLUniformLocation | null>, extra: string[]) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vert));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.bindAttribLocation(p, 0, 'a_pos');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      for (const u of ['u_matrix', 'u_ramp', 'u_v', 'u_lut', 'u_uv', 'u_n', 'u_op', 'u_w', 'u_axis', 'u_miss', 'u_built', 'u_fx', 'u_fxAt', 'u_opacity',
        'u_cut', 'u_mode', 'u_brk', 'u_pal', 'u_only', 'u_steady', 'u_steadyCut', 'u_var', ...extra])
        loc[u] = gl.getUniformLocation(p, u);
      return p;
    };
    const p = (this.prog = link(VERT, this.loc, ['u_tile']));
    this.prog3 = link(VERT3D, this.loc3, ['u_quad', 'u_terrain', 'u_terrain_matrix', 'u_terrain_unpack',
      'u_terrain_dim', 'u_terrain_exaggeration']);

    // Its own vertex array, so nothing here touches MapLibre's.
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(p, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // The lookup tables, and one pixel of "no data" for tiles that have none.
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.lutTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, MAX_CRITERIA, 0, gl.RED, gl.UNSIGNED_BYTE, this.lut);
    this.nearest();
    this.empty = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.empty);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
    this.nearest();
  }

  onRemove() {
    removeEventListener('online', this.online);
    const gl = this.gl;
    for (const t of this.textures.values()) if (t.tex !== this.empty) gl.deleteTexture(t.tex);
    this.textures.clear();
    for (const t of this.free) gl.deleteTexture(t);
    this.free = [];
    this.arrived = [];
    this.arrivedKeys.clear();
    this.texVer++;
    gl.deleteTexture(this.lutTex);
    gl.deleteTexture(this.empty);
    if (this.fxTex) gl.deleteTexture(this.fxTex);
    this.fxTex = null;
    this.fxDirty = !!this.fx;
    gl.deleteProgram(this.prog);
    gl.deleteProgram(this.prog3);
    for (const m of this.meshes.values()) {
      gl.deleteVertexArray(m.vao);
      for (const b of m.bufs) gl.deleteBuffer(b);
    }
    this.meshes.clear();
    gl.deleteBuffer(this.buf);
    gl.deleteVertexArray(this.vao);
    // Its own requests called off, for a worker the other layer goes on using;
    // the worker itself goes only with the last layer.
    const ids = [...this.inflight.values()];
    if (ids.length) this.post({ type: 'cancel', ids });
    this.loader.detach(this);
    // Its retry let go (it would ask a removed map to draw), and any "why"
    // reading still waiting answered as nothing, rather than never.
    clearTimeout(this.retryTimer);
    this.retryTimer = 0;
    for (const w of this.byId.values()) (w.resolve?.(0), w.patch?.(null));
    this.byId.clear();
    this.inflight.clear();
  }

  /** Least recently drawn textures go once there are too many. */
  private evict() {
    if (this.textures.size <= KEEP) return;
    const old = [...this.textures.entries()]
      .filter(([, t]) => t.used < this.frame)
      .sort((a, b) => a[1].used - b[1].used)
      .slice(0, this.textures.size - KEEP + 100);
    if (!old.length) return;
    for (const [k, t] of old) {
      // Kept to be written over, up to a few; the rest are let go.
      if (t.tex !== this.empty) {
        if (this.free.length < FREE) this.free.push(t.tex);
        else this.gl.deleteTexture(t.tex);
      }
      this.textures.delete(k);
      if (this.visible.has(k)) this.missing++;
    }
    this.texVer++;
  }

  /** A grid `seg` squares across over 0..1, split into triangles as the
   *  terrain's own mesh is (Terrain.getTerrainMesh): each square from its
   *  top left to its bottom right. */
  private mesh(seg: number) {
    const have = this.meshes.get(seg);
    if (have) return have;
    const gl = this.gl;
    const n = seg + 1;
    const pos = new Float32Array(n * n * 2);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) pos.set([x / seg, y / seg], (y * n + x) * 2);
    const idx = new Uint16Array(seg * seg * 6);
    let k = 0;
    for (let y = 0; y < seg; y++)
      for (let x = 0; x < seg; x++) {
        const a = y * n + x;
        idx.set([a, a + n, a + n + 1, a, a + n + 1, a + 1], k);
        k += 6;
      }
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const m = { vao, bufs: [vb, ib], count: idx.length };
    this.meshes.set(seg, m);
    return m;
  }

  /** The squares to score in 3D: every terrain tile MapLibre is drawing, cut
   *  into the score tiles two zooms finer (or coarser, at the ends of the
   *  layers' zoom range). Each gets the part of the terrain tile's grid it
   *  covers, so its points are the terrain's own. */
  private onGround(terrain: NonNullable<MlMap['terrain']>): Quad[] {
    const quads: Quad[] = [];
    for (const tile of terrain.tileManager.getRenderableTiles()) {
      if (!tile) continue;
      const id = tile.tileID;
      const { z, x, y } = id.canonical;
      const cz = Math.min(MAXZ, Math.max(MINZ, z + GROUND_DZ));
      const d = Math.min(Math.log2(MESH), Math.max(0, cz - z));
      const n = 1 << d;
      const size = EXTENT / n;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++)
          quads.push({
            z: z + d, x: x * n + i, y: y * n + j, wrap: id.wrap,
            ground: { id, ox: i * size, oy: j * size, size, seg: MESH >> d },
          });
    }
    return quads;
  }

  /** Drawn only between these two x's, in CSS pixels across the map (a
   *  swipe between two maps), or everywhere with null. */
  private clip: [number, number] | null = null;
  setClip(clip: [number, number] | null) {
    this.clip = clip;
    this.map?.triggerRepaint();
  }

  render(gl: WebGLRenderingContext | WebGL2RenderingContext, opts: CustomRenderMethodInput) {
    const clip = this.clip;
    if (!clip) return this.paint(gl, opts);
    const g = gl as WebGL2RenderingContext;
    const canvas = this.map.getCanvas();
    const k = canvas.width / canvas.clientWidth;
    const x0 = Math.max(0, Math.round(clip[0] * k)), x1 = Math.min(canvas.width, Math.round(clip[1] * k));
    g.enable(g.SCISSOR_TEST);
    g.scissor(x0, 0, Math.max(0, x1 - x0), g.drawingBufferHeight);
    try {
      this.paint(gl, opts);
    } finally {
      g.disable(g.SCISSOR_TEST);
    }
  }

  private paint(gl: WebGLRenderingContext | WebGL2RenderingContext, opts: CustomRenderMethodInput) {
    const g = gl as WebGL2RenderingContext;
    this.drain();
    const cs = this.criteria;
    if (!cs.length) {
      this.visible = new Set();
      this.missing = 0;
      this.want([]);
      return;
    }
    this.frame++;
    const terrain = this.map.terrain;
    const quads: Quad[] = terrain
      ? this.onGround(terrain)
      : this.map.coveringTiles({ tileSize: TILE, minzoom: MINZ, maxzoom: MAXZ }).map((t) => ({
          z: t.canonical.z, x: t.canonical.x, y: t.canonical.y, wrap: t.wrap,
        }));

    // What this view needs, nearest the middle first -- measured across the
    // world, as in 3D the squares are of many zooms.
    const c = this.map.getCenter();
    const mx = mercX(c.lng), my = mercY(c.lat);
    const dist = (z: number, x: number, y: number) => ((x + 0.5) / 2 ** z - mx) ** 2 + ((y + 0.5) / 2 ** z - my) ** 2;
    const add = (list: Want[], seen: Set<string>, z: number, x: number, y: number) => {
      // Past the layers' finest zoom, the tile there that holds this one.
      if (z > MAXZ) [x, y, z] = [x >> (z - MAXZ), y >> (z - MAXZ), MAXZ];
      const k = `${z}/${x}/${y}`;
      if (seen.has(k)) return;
      seen.add(k);
      for (const cr of cs) list.push({ key: `${cr.layer.id}/${z}/${x}/${y}`, src: cr.layer.src, z, x, y });
    };
    // The squares as a string, and nearest-first as an order: the same two
    // as last frame means the same list, so it is not built again.
    let sig = '';
    for (const q of quads) sig += `${q.z}/${q.x}/${q.y}/${q.wrap},`;
    const d = quads.map((q) => dist(q.z, q.x, q.y));
    const order = quads.map((_, i) => i).sort((a, b) => d[a] - d[b]);
    let lc = this.listCache;
    if (!lc || lc.sig !== sig || lc.crit !== cs || lc.order.length !== order.length || lc.order.some((v, i) => v !== order[i])) {
      const list: Want[] = [];
      const seen = new Set<string>();
      for (const i of order) add(list, seen, quads[i].z, quads[i].x, quads[i].y);
      lc = this.listCache = { sig, crit: cs, order, list, seen, visible: new Set(list.map((q) => q.key)), keys: null };
    }
    this.visible = lc.visible;
    let missing = 0;
    for (const q of lc.list) if (!this.textures.has(q.key)) missing++;
    this.missing = missing;
    let list = lc.list;
    // The ring round the view, once everything in it has come -- so it never
    // competes with what can be seen -- and not while zoomed far out, where
    // the view is most of the study area already. Flat only: tilted, the
    // view already reaches to the horizon.
    const z = quads[0]?.z ?? MINZ;
    if (!terrain && !missing && z >= 9 && quads.length) {
      list = list.slice();
      const seen = new Set(lc.seen);
      const xs = quads.map((t) => t.x), ys = quads.map((t) => t.y);
      const [x0, x1, y0, y1] = [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...ys) - 1, Math.max(...ys) + 1];
      const ring: [number, number][] = [];
      for (let x = x0; x <= x1; x++) ring.push([x, y0], [x, y1]);
      for (let y = y0 + 1; y < y1; y++) ring.push([x0, y], [x1, y]);
      ring.sort((a, b) => dist(z, a[0], a[1]) - dist(z, b[0], b[1]));
      for (const [x, y] of ring) if (x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z) add(list, seen, z, x, y);
    }
    this.want(list);
    this.nudge();

    const loc = terrain ? this.loc3 : this.loc;
    g.useProgram(terrain ? this.prog3 : this.prog);
    g.activeTexture(g.TEXTURE0 + MAX_CRITERIA);
    g.bindTexture(g.TEXTURE_2D, this.lutTex);
    if (this.lutDirty) {
      g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 256, MAX_CRITERIA, g.RED, g.UNSIGNED_BYTE, this.lut);
      this.lutDirty = false;
    }
    if (!terrain) g.uniformMatrix4fv(loc.u_matrix, false, opts.defaultProjectionData.mainMatrix as Float32Array);
    g.uniform1iv(loc.u_v, UNITS);
    // The layers' slots past the model's own given the empty texture: the
    // shader names all of them, and one left with whatever MapLibre had bound
    // there can be refused by some drivers (a texture also being drawn to).
    for (let i = cs.length; i < MAX_CRITERIA; i++) {
      g.activeTexture(g.TEXTURE0 + i);
      g.bindTexture(g.TEXTURE_2D, this.empty);
    }
    g.uniform1i(loc.u_lut, MAX_CRITERIA);
    g.uniform3fv(loc.u_ramp, this.ramp);
    g.uniform1i(loc.u_n, cs.length);
    g.uniform1i(loc.u_op, this.op === 'and' ? 1 : this.op === 'or' ? 2 : 0);
    this.wBuf.fill(0);
    this.axBuf.fill(0);
    this.builtBuf.fill(0);
    this.missBuf.fill(0);
    cs.forEach((c, i) => {
      this.wBuf[i] = c.weight;
      this.axBuf[i] = c.axis ?? 0;
      this.missBuf[i] = missCode(c);
      this.builtBuf[i] = this.fx ? codeOf(c) : 0;
    });
    g.uniform1iv(loc.u_built, this.builtBuf);
    g.uniform1i(loc.u_fx, FX_UNIT);
    g.activeTexture(g.TEXTURE0 + FX_UNIT);
    if (this.fx && this.fxDirty) {
      this.fxTex ??= g.createTexture()!;
      g.bindTexture(g.TEXTURE_2D, this.fxTex);
      g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
      g.texImage2D(g.TEXTURE_2D, 0, g.RG8, this.fx.w, this.fx.h, 0, g.RG, g.UNSIGNED_BYTE, this.fx.data);
      this.nearest();
    }
    this.fxDirty = false;
    g.bindTexture(g.TEXTURE_2D, this.fx ? this.fxTex : this.empty);
    g.uniform1fv(loc.u_w, this.wBuf);
    g.uniform1fv(loc.u_axis, this.axBuf);
    g.uniform1iv(loc.u_miss, this.missBuf);
    g.uniform1f(loc.u_opacity, this.opacity);
    g.uniform1f(loc.u_cut, this.cut);
    const steady = this.steady !== null && !this.bi && this.op === 'mean';
    g.uniform1i(loc.u_steady, steady ? 1 : 0);
    if (steady) {
      g.uniform1f(loc.u_steadyCut, this.steady!);
      g.uniform4fv(loc.u_var, VARIATIONS);
    }
    const bi = this.bi;
    g.uniform1i(loc.u_mode, bi ? 1 : 0);
    if (bi) {
      g.uniform4f(loc.u_brk, bi.breaks[0][0], bi.breaks[0][1], bi.breaks[1][0], bi.breaks[1][1]);
      if (this.palFrom !== bi.palette) {
        this.palFrom = bi.palette;
        this.palBuf = new Float32Array(bi.palette.flatMap(rgb01));
      }
      g.uniform3fv(loc.u_pal, this.palBuf);
      g.uniform1i(loc.u_only, bi.only);
    }

    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    g.disable(g.STENCIL_TEST);
    if (terrain) {
      // Tested against the ground MapLibre has drawn (its depth test and
      // range, from renderingMode) but not written: the layers drawn after
      // this one still lie on the ground rather than behind the scores. Drawn
      // a hair toward the eye so the two surfaces never fight.
      g.depthMask(false);
      g.enable(g.POLYGON_OFFSET_FILL);
      g.polygonOffset(-1, -2);
      g.uniform1i(loc.u_terrain, DEM_UNIT);
    } else {
      g.bindVertexArray(this.vao);
      g.disable(g.DEPTH_TEST);
    }

    // Which texture each square draws from, kept until the squares, the
    // criteria or the textures held change.
    const dkey = `${sig}|${this.texVer}`;
    let dc = this.drawCache;
    if (!dc || dc.key !== dkey || dc.crit !== cs) {
      const draws: Draw[] = quads.map((q) => {
        const texs: Tex[] = [];
        const uv = new Float32Array(3 * MAX_CRITERIA);
        for (let i = 0; i < cs.length; i++) {
          const f = this.find(cs[i].layer.id, q.z, q.x, q.y);
          // Every layer needs something here before the square is drawn.
          if (!f) return { texs, uv, ok: false };
          texs.push(f.t);
          uv[i * 3] = f.u;
          uv[i * 3 + 1] = f.v;
          uv[i * 3 + 2] = f.s;
        }
        return { texs, uv, ok: true };
      });
      dc = this.drawCache = { key: dkey, crit: cs, draws };
    }
    let on: OverscaledTileID | null = null;
    for (let qi = 0; qi < quads.length; qi++) {
      const q = quads[qi], dr = dc.draws[qi];
      for (const t of dr.texs) t.used = this.frame;
      if (!dr.ok) continue;
      for (let i = 0; i < cs.length; i++) {
        g.activeTexture(g.TEXTURE0 + i);
        g.bindTexture(g.TEXTURE_2D, dr.texs[i].tex);
      }
      g.uniform3fv(loc.u_uv, dr.uv);
      // Where this square falls in the picture of the effects, worked out here
      // in full precision: a float in the shader is good to only a few metres.
      const f = this.fx;
      if (f) {
        const s = 1 / 2 ** q.z, W = f.w * f.cell, H = f.h * f.cell;
        g.uniform4f(loc.u_fxAt, (q.x * s - f.x) / W, (q.y * s - f.y) / H, s / W, s / H);
      } else g.uniform4f(loc.u_fxAt, 0, 0, 0, 0);
      const gr = q.ground;
      if (!gr || !terrain) {
        const size = 1 / 2 ** q.z;
        g.uniform3f(loc.u_tile, q.x * size + q.wrap, q.y * size, size);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        continue;
      }
      // The terrain tile's elevation and matrix, once for all its squares.
      if (on !== gr.id) {
        on = gr.id;
        const td = terrain.getTerrainData(gr.id);
        g.activeTexture(g.TEXTURE0 + DEM_UNIT);
        g.bindTexture(g.TEXTURE_2D, td.texture);
        this.tm.set(td.u_terrain_matrix as ArrayLike<number>);
        g.uniformMatrix4fv(loc.u_terrain_matrix, false, this.tm);
        g.uniform4fv(loc.u_terrain_unpack, td.u_terrain_unpack);
        g.uniform1f(loc.u_terrain_dim, td.u_terrain_dim);
        g.uniform1f(loc.u_terrain_exaggeration, td.u_terrain_exaggeration);
        const pd = opts.getProjectionData({ tileID: { wrap: gr.id.wrap, canonical: gr.id.canonical }, applyTerrainMatrix: false });
        g.uniformMatrix4fv(loc.u_matrix, false, pd.mainMatrix as Float32Array);
      }
      g.uniform3f(loc.u_quad, gr.ox, gr.oy, gr.size);
      const m = this.mesh(gr.seg);
      g.bindVertexArray(m.vao);
      g.drawElements(g.TRIANGLES, m.count, g.UNSIGNED_SHORT, 0);
    }
    g.bindVertexArray(null);
    g.disable(g.POLYGON_OFFSET_FILL);
    g.depthMask(true);
    g.activeTexture(g.TEXTURE0);
    this.evict();
  }
}

const UNITS = Array.from({ length: MAX_CRITERIA }, (_, i) => i);
const rgb01 = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
