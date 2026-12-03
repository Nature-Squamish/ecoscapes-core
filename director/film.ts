// In short: Films the story being written for phones, in this browser: the
// Story Director's Export to Mobile. What shared/tools/render-story.mjs does
// with Playwright and ffmpeg, done here: the story's preview opened in a
// frame at a phone's size with its clock stopped (?render&clock,
// shared/lib/held-clock.js), each card in turn flown to and held, a frame at
// a time with every tile in, the map drawn straight into the videos
// (mediabunny), and the lot zipped (fflate) as <story>/phone/, with the
// EcoSite's own files beside it (site.md, its 360° photo: ./site), ready for
// <portal>/ecosite/ (Home's: home/phone/, for <portal>/). Same files, same clips.json and the same keys as
// the script, so either can carry on from the other.
export const FPS = 30;
/** The page at half size, drawn at twice the pixels: a phone's layout (the
 *  map framed above the card), as the script films it. */
export const VIEW = { width: 540, height: 960 }, SCALE = 2;
/** The clips' size: what the phone pages play (ecosite/lib/story-cards.ts). */
const W = 720, H = 1280;
const TURN_SECONDS = 12;
const MOST_FRAMES = FPS * 20;

type Step = { i: number; id: string; kind: string; node?: string; map?: unknown; years?: unknown; orbit?: unknown; orbitDir?: number; pano?: string | null; at?: unknown; pitch?: number; bearing?: number; centre?: boolean };
type State = { ready: boolean; current: number; arrived: boolean; moving: boolean; tiles: boolean; loading: boolean; year: number | null; years: number[] };
type Render = {
  steps(): Step[];
  go(i: number): void;
  state(): State;
  canvas(): HTMLCanvasElement;
  ratio(r: number): void;
};
type Clock = { hold(): void; runFor(ms: number): void };
type Years = { t: number; year: number }[];
export type Entry = {
  key: string;
  i: number;
  kind: string;
  arrive: { duration: number; years: Years; sizes: Record<string, number> };
  hold?: { duration: number; loop: boolean; years?: Years; sizes: Record<string, number> };
};
export type Manifest = { story: string; steps: Record<string, Entry> };

/** Where it's got to; `left`, the time it should still take (ms), once there's a guess. */
export type Progress = { card: number; of: number; name: string; phase: 'opening' | 'arrive' | 'hold' | 'saving' | 'skipped'; seconds?: number; left?: number };
export type FilmOpts = {
  /** The story's file name: "home" for Home's own. */
  story: string;
  /** The preview's address (/director/preview/). */
  preview: string;
  /** Where the frame goes while filming: it's watched there. */
  host: HTMLElement;
  /** clips.json from the last time, if given: cards unchanged since are left out. */
  had?: Manifest | null;
  /** Just these cards (by their place, from 0), as the script's --only. */
  only?: number[];
  progress(p: Progress): void;
  cancelled(): boolean;
  /** The EcoSite's own files (site.md, pano.jpg, pano-card.jpg), put in <story>/ beside phone/. */
  site?: { name: string; data: Uint8Array }[];
};
export type Film = { zip: Blob; file: string; made: number; kept: number; hevc: boolean; bytes: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The next frame the browser paints (or a moment, if it's not painting). */
const paint = () => new Promise<void>((r) => (requestAnimationFrame(() => r()), setTimeout(r, 50)));
class Cancelled extends Error {}

/** As the script's viewOf: what a card's clip depends on. */
const viewOf = (s?: Step) => s && { map: s.map, years: s.years, orbit: s.orbit, ...(s.orbitDir === -1 ? { orbitDir: -1 } : {}), pano: s.pano, at: s.at, kind: s.kind, ...(s.pitch != null ? { pitch: s.pitch } : {}), ...(s.bearing != null ? { bearing: s.bearing } : {}), ...(s.centre ? { centre: true } : {}) };
/** The script's key: the first 12 of a SHA-1 of the card, the one before and how it's filmed. */
async function keyOf(prev: Step | undefined, step: Step) {
  const text = JSON.stringify([viewOf(prev), viewOf(step), FPS, VIEW, SCALE]);
  const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

/** How hard each is squeezed: set so the files come out near the script's
 *  (x265 CRF 30, x264 CRF 32). A browser's H.264 at 'medium' came out over
 *  half as big again, so it's given a bitrate. */
const quality = (mb: typeof import('mediabunny'), codec: 'avc' | 'hevc') => new mb.Quality(codec === 'avc' ? { bitrate: 750_000 } : 'medium');

/** Can this browser make the clips: H.264 always needed, HEVC if it can. */
export async function canFilm() {
  if (typeof VideoEncoder === 'undefined') return { ok: false, hevc: false };
  const mb = await import('mediabunny');
  const ok = await mb.canEncodeVideo('avc', { width: W, height: H, quality: quality(mb, 'avc') });
  const hevc = ok && (await mb.canEncodeVideo('hevc', { width: W, height: H, quality: quality(mb, 'hevc') }));
  return { ok, hevc };
}

export async function film(o: FilmOpts): Promise<Film> {
  const mb = await import('mediabunny');
  const { Zip, ZipDeflate, ZipPassThrough } = await import('fflate');
  const { hevc } = await canFilm();
  // The zip made as the cards are filmed: each card's files put in as soon
  // as they're made and let go, the zip's bytes kept as they come, a piece
  // at a time (as Blobs, which the browser can keep out of the page's
  // memory). Not every file kept to the end and zipped then, which held the
  // whole film two or three times over (some 260 MB for Home).
  const dir = `${o.story}/phone/`;
  const parts: Blob[] = [];
  let bytes = 0, zipFailed: Error | null = null, zipDone = false;
  let zipped: () => void = () => {};
  const finished = new Promise<void>((r) => (zipped = r));
  const zip = new Zip((err, chunk, final) => {
    if (err) return void ((zipFailed = err), zipped());
    parts.push(new Blob([chunk as BlobPart]));
    bytes += chunk.byteLength;
    if (final) ((zipDone = true), zipped());
  });
  /** A file into the zip. Videos are packed already: stored, not squeezed again. */
  const put = (name: string, data: Uint8Array, at = dir) => {
    const f = /\.(json|md)$/.test(name) ? new ZipDeflate(at + name, { level: 6 }) : new ZipPassThrough(at + name);
    zip.add(f);
    f.push(data, true);
    if (zipFailed) throw zipFailed;
  };
  const frame = document.createElement('iframe');
  frame.className = 'film-frame';
  frame.title = 'The story being filmed for phones';
  frame.width = String(VIEW.width);
  frame.height = String(VIEW.height);
  frame.src = `${o.preview}?render&clock&tidy`;
  o.host.replaceChildren(frame);
  const check = () => {
    if (o.cancelled()) throw new Cancelled();
  };
  try {
    o.progress({ card: 0, of: 0, name: '', phase: 'opening' });
    const win = await new Promise<Window & { __render?: Render; __clock?: Clock }>((ok, no) => {
      frame.addEventListener('load', () => ok(frame.contentWindow as Window & { __render?: Render; __clock?: Clock }), { once: true });
      setTimeout(() => no(new Error('The story didn’t open.')), 60000);
    });
    const waitFor = async (test: () => boolean, ms: number, what: string) => {
      for (const end = performance.now() + ms; !test(); ) {
        check();
        if (performance.now() > end) throw new Error(what);
        await sleep(100);
      }
    };
    await waitFor(() => !!win.__render?.state().ready, 60000, 'The story’s map didn’t load.');
    const r = win.__render!, clock = win.__clock;
    if (!clock) throw new Error('The preview has no stopped clock: is the site up to date?');
    r.ratio(SCALE);
    const steps = r.steps();
    // Settled on its first view with time running, then time stopped.
    await waitFor(() => { const s = r.state(); return s.tiles && !s.loading; }, 60000, 'The story’s map didn’t finish loading.');
    await sleep(1500);
    clock.hold();

    /** One frame on: the clock moved a frame, then the map drawn until every tile is in. */
    let clockMs = 0;
    const tick = async (wait = true) => {
      const next = clockMs + 1000 / FPS;
      clock.runFor(Math.round(next) - Math.round(clockMs));
      clockMs = next;
      if (!wait) return r.state();
      for (let k = 0; ; k++) {
        r.canvas();
        const s = r.state();
        if ((s.tiles && !s.loading) || k > 600) return s;
        if (k % 25 === 24) check();
        await sleep(20);
      }
    };

    // The picture the clips are made from: the map, read in the same task it's drawn.
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    /** The map as it is: drawn fresh, or (`drawn`) just drawn by tick, in this
     *  same task, so its picture is still there to read. Drawing it twice a
     *  frame at 1080 x 1920 was half the time. */
    const mapCanvas = r.canvas();
    const draw = (drawn = false) => ctx.drawImage(drawn ? mapCanvas : r.canvas(), 0, 0, W, H);

    /** A clip being made: H.264 and, if it can, HEVC, from the same frames. */
    const clip = (name: string) => {
      const tracks = [{ file: `${name}.720.mp4`, codec: 'avc' as const }, ...(hevc ? [{ file: `${name}.720.hevc.mp4`, codec: 'hevc' as const }] : [])].map((t) => {
        const target = new mb.BufferTarget();
        const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
        const source = new mb.CanvasSource(out, { codec: t.codec, quality: quality(mb, t.codec), keyFrameInterval: 1 });
        output.addVideoTrack(source, { frameRate: FPS });
        return { ...t, target, output, source, started: false };
      });
      let frames = 0;
      return {
        async add() {
          draw(true);
          for (const t of tracks) {
            if (!t.started) (await t.output.start(), (t.started = true));
            await t.source.add(frames / FPS, 1 / FPS);
          }
          frames++;
        },
        /** Done: its files, or none if nothing was filmed. */
        async end(): Promise<{ seconds: number; files: Record<string, Uint8Array> }> {
          if (!frames) return { seconds: 0, files: {} };
          const files: Record<string, Uint8Array> = {};
          for (const t of tracks) {
            await t.output.finalize();
            files[t.file] = new Uint8Array(t.target.buffer!);
          }
          return { seconds: frames / FPS, files };
        },
        cancel: () => Promise.all(tracks.map((t) => t.started && t.output.cancel())),
      };
    };
    type Clip = ReturnType<typeof clip>;

    /** To step i, filmed or not: until it's arrived. */
    const arrive = async (i: number, rec: Clip | null) => {
      const was = r.state().current;
      r.go(i);
      // Until the page has it: it learns which card is in view from the
      // browser's paint (IntersectionObserver), which a loop that never lets
      // go would hold back (Playwright's round trips gave the script this).
      // The frames before would be the step before standing still. Only
      // here: a paint a frame would make filming two or three times slower.
      for (let k = 0; k < 60 && was !== i && r.state().current === was; k++) await paint();
      let still = 0, s: State = r.state();
      const years: Years = [];
      for (let f = 0; f < MOST_FRAMES; f++) {
        check();
        s = await tick(!!rec);
        if (s.year != null && years.at(-1)?.year !== s.year) years.push({ t: +(f / FPS).toFixed(3), year: s.year });
        if (rec) await rec.add();
        still = s.moving ? 0 : still + 1;
        if ((s.arrived && f > 2) || still > FPS * 0.7) break;
      }
      if (!rec) for (let k = 0; k < 400 && !((s = r.state()).tiles && !s.loading); k++) (r.canvas(), await sleep(25));
      const yearsSeen = s.years?.length > 1 ? years.filter((y) => s.years.includes(y.year)).filter((y, k, all) => k === 0 || y.year !== all[k - 1].year) : [];
      return yearsSeen;
    };

    /** Held on a step: its years once round, back to the first, so it loops; else its slow turn; else nothing.
     *  Not on a 360° photo's card: the phone shows the photo itself once landed (StoryCard.astro). */
    const hold = async (step: Step, rec: Clip) => {
      if (step.pano) return null;
      let s = r.state();
      const years: Years = [];
      if (s.years.length > 1) {
        const first = s.year;
        let left = false;
        for (let f = 0; f < FPS * 120; f++) {
          check();
          if (!years.length || years.at(-1)!.year !== s.year) years.push({ t: +(f / FPS).toFixed(3), year: s.year! });
          s = await tick();
          if (s.year !== first) left = true;
          if (left && s.year === first && !s.loading) break;
          await rec.add();
        }
        return { loop: true, years };
      }
      if (step.orbit) {
        for (let f = 0; f < FPS * TURN_SECONDS; f++) (check(), await tick(), await rec.add());
        return { loop: false };
      }
      return null;
    };

    const manifest: Manifest = { story: o.story, steps: { ...(o.had?.steps ?? {}) } };
    // Cards no longer in the story aren't kept.
    for (const id of Object.keys(manifest.steps)) if (!steps.some((s) => s.id === id)) delete manifest.steps[id];
    let made = 0, kept = 0;
    // The time left: each card still to film guessed at in seconds of film (a
    // flight of about three, a turn of TURN_SECONDS; years can't be known
    // before), times how long a second of film has really taken so far. A
    // guess that runs short (a story full of years) corrects itself as it goes.
    const keys = await Promise.all(steps.map((st) => keyOf(steps[st.i - 1], st)));
    const todo = steps.filter((st) => (!o.only || o.only.includes(st.i)) && o.had?.steps[st.id]?.key !== keys[st.i]);
    const guess = (st: Step) => 3 + (st.orbit ? TURN_SECONDS : 0);
    let guessedDone = 0, spent = 0;
    /** Real ms a guessed second of film takes: a first guess (about what a
     *  Mac's Chrome takes) until a card's been filmed. */
    const rate = () => (guessedDone ? spent / guessedDone : 1200);
    const timeLeft = (from: number) => rate() * todo.filter((st) => st.i >= from).reduce((n, st) => n + guess(st), 0);
    for (const step of steps) {
      const i = step.i, of = steps.length;
      if (o.only && !o.only.includes(i)) continue;
      const key = keys[i];
      if (o.had?.steps[step.id]?.key === key) {
        kept++;
        manifest.steps[step.id] = { ...o.had.steps[step.id], i };
        o.progress({ card: i + 1, of, name: step.id, phase: 'skipped' });
        continue;
      }
      // From the step before, as a reader comes: the camera put there first, unfilmed.
      const began = performance.now();
      o.progress({ card: i + 1, of, name: step.id, phase: 'arrive', left: timeLeft(i) });
      if (i > 0) await arrive(i - 1, null);
      const a = clip(`${step.id}.arrive`);
      let poster: Blob | null = null;
      const yearsSeen = await arrive(i, a).catch(async (e) => (await a.cancel(), Promise.reject(e)));
      // The poster: the flight's last frame, what shows until the clip plays.
      draw();
      poster = await new Promise<Blob | null>((ok) => out.toBlob(ok, 'image/jpeg', 0.8));
      const arrived = await a.end();
      o.progress({ card: i + 1, of, name: step.id, phase: 'hold', left: timeLeft(i) - rate() * 3 });
      const h = clip(`${step.id}.hold`);
      const held = await hold(step, h).catch(async (e) => (await h.cancel(), Promise.reject(e)));
      const holding = await h.end();
      o.progress({ card: i + 1, of, name: step.id, phase: 'saving', seconds: arrived.seconds + holding.seconds, left: timeLeft(i + 1) });
      const sizes = (f: Record<string, Uint8Array>) => Object.fromEntries(Object.entries(f).map(([n, b]) => [n, b.byteLength]));
      const entry: Entry = { key, i, kind: step.kind, arrive: { duration: +arrived.seconds.toFixed(3), years: yearsSeen, sizes: sizes(arrived.files) } };
      if (held && holding.seconds > 0) entry.hold = { duration: +holding.seconds.toFixed(3), loop: held.loop, ...(held.years ? { years: held.years } : {}), sizes: sizes(holding.files) };
      for (const [n, b] of Object.entries({ ...arrived.files, ...holding.files })) put(n, b);
      if (poster) put(`${step.id}.poster.jpg`, new Uint8Array(await poster.arrayBuffer()));
      manifest.steps[step.id] = entry;
      made++;
      spent += performance.now() - began;
      guessedDone += guess(step);
    }
    // clips.json last, as the script writes it.
    put('clips.json', new TextEncoder().encode(JSON.stringify(manifest, null, 2) + '\n'));
    for (const f of o.site ?? []) put(f.name, f.data, `${o.story}/`);
    zip.end();
    await finished;
    if (zipFailed) throw zipFailed;
    return { zip: new Blob(parts, { type: 'application/zip' }), file: `${o.story}-${o.site ? 'site' : 'phone'}.zip`, made, kept, hevc, bytes };
  } finally {
    // Stopped part-way (cancelled, or a card that failed): the zip let go.
    if (!zipDone) zip.terminate();
    frame.src = 'about:blank';
    frame.remove();
  }
}
export const isCancel = (e: unknown) => e instanceof Cancelled;
