// In short: Save > Export to video on a story: one card, a run of cards or the
// whole story filmed as one upright video (1080 x 1920, 30 a second) in this
// browser, with its narration laid in where each card is held. The story opens again in a frame with its
// clock stopped (?render&clock, shared/lib/held-clock.js), each card is flown to
// and held a frame at a time with every tile in, the map is drawn straight
// into the video (mediabunny), and a window shows how far it's got. The same
// filming render-story.mjs does with Playwright, here in one file, as one
// piece, for cutting up elsewhere (a reel).
import './story-video.css';

const FPS = 30;
/** The page at half size, drawn at twice the pixels: a phone's layout, as
 *  render-story.mjs films it. */
const VIEW = { width: 540, height: 960 }, SCALE = 2;
const W = 1080, H = 1920;
/** Audio is made at this rate, mono or stereo as the recording is. */
const RATE = 48000;
/** Seconds held after a recording ends, before the next card's flight. */
const AFTER_VOICE = 0.8;
/** A card's turn or years are given this long at least. */
const LEAST_HOLD = 3;
/** Longest a flight can be before giving up on it: a stuck card, not a long one. */
const MOST_FRAMES = FPS * 20;
/** How far a card with nothing else moving creeps in over a held second. */
const DRIFT_PER_SECOND = 0.03;

type Step = { i: number; id: string; kind: string; name: string; orbit?: boolean; pano: string | null; years?: unknown; pause?: number };
type State = { ready: boolean; current: number; arrived: boolean; moving: boolean; tiles: boolean; loading: boolean; year: number | null; years: number[] };
type Render = {
  steps(): Step[];
  go(i: number): void;
  state(): State;
  canvas(): HTMLCanvasElement;
  ratio(r: number): void;
  camera(c?: { zoom?: number }): { zoom: number };
  narration(i: number): string | null;
  /** How long the card is held when it has no recording (hold:), seconds. */
  hold(i: number): number | null;
  heard(t: number | null): void;
  moves(i: number): boolean;
};
type Clock = { hold(): void; runFor(ms: number): void };
type Frame = Window & { __render?: Render; __clock?: Clock };
class Cancelled extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The next frame the browser paints (or a moment, if it's not painting). */
const paint = () => new Promise<void>((r) => (requestAnimationFrame(() => r()), setTimeout(r, 50)));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const minutes = (s: number) => (s < 60 ? 'under a minute' : s < 90 ? 'about a minute' : `about ${Math.round(s / 60)} minutes`);

/** Whether this browser can make the video, and its sound. */
export async function canExport() {
  if (typeof VideoEncoder === 'undefined') return { video: false, audio: false };
  const mb = await import('mediabunny');
  const video = await mb.canEncodeVideo('avc', { width: W, height: H, bitrate: mb.QUALITY_HIGH });
  const audio = video && typeof AudioEncoder !== 'undefined' && (await mb.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, bitrate: 128_000 }));
  return { video, audio };
}

type Say = { card: number; of: number; name: string; at: number; left?: number; saving?: boolean };

/** Films the story at `url` (its cards from step `from` to step `to`), to a file the person chose (`file`, from the
 *  save picker, where the browser has one) or, without one, a download. */
async function film(url: string, o: { narrate: boolean; hold: number; from: number; to: number; flyIn: boolean; host: HTMLElement; file: FileSystemFileHandle | null; progress(s: Say): void; cancelled(): boolean }) {
  const mb = await import('mediabunny');
  const { audio } = await canExport();
  const sound = o.narrate && audio;
  const check = () => {
    if (o.cancelled()) throw new Cancelled();
  };
  const frame = document.createElement('iframe');
  frame.title = 'The story being filmed';
  frame.className = 'sv-frame';
  frame.width = String(VIEW.width);
  frame.height = String(VIEW.height);
  frame.src = `${url}${url.includes('?') ? '&' : '?'}render&clock`;
  o.host.replaceChildren(frame);
  let output: InstanceType<typeof mb.Output> | null = null;
  let writable: FileSystemWritableFileStream | null = null;
  let started = false;
  let ac: AudioContext | null = null;
  const times: { at: number; name: string }[] = [];
  try {
    o.progress({ card: 0, of: 0, name: 'Opening the story', at: 0 });
    const win = await new Promise<Frame>((ok, no) => {
      frame.addEventListener('load', () => ok(frame.contentWindow as Frame), { once: true });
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
    const r = win.__render!, held = win.__clock;
    if (!held) throw new Error('The page has no stopped clock: is the site up to date?');
    r.ratio(SCALE);
    const all = r.steps().filter((s) => s.kind !== 'stop');
    const steps = all.filter((s) => s.i >= o.from && s.i <= o.to);
    /** The card before the first one filmed, where its flight in starts. */
    const before = all.filter((s) => s.i < o.from).pop();
    if (!steps.length) throw new Error('This story has no cards to film.');
    await waitFor(() => { const s = r.state(); return s.tiles && !s.loading; }, 60000, 'The story’s map didn’t finish loading.');
    await sleep(1500);
    held.hold();

    // The recordings' lengths, for the time left; decoded when their card comes.
    const lengths = new Map<number, number>();
    if (sound) {
      await Promise.all(steps.map(async (s) => {
        const src = r.narration(s.i);
        if (!src) return;
        const a = new Audio();
        a.preload = 'metadata';
        const d = await new Promise<number>((ok) => {
          a.addEventListener('loadedmetadata', () => ok(a.duration), { once: true });
          a.addEventListener('error', () => ok(0), { once: true });
          a.src = src;
        });
        if (d && isFinite(d)) lengths.set(s.i, d);
      }));
    }
    const guess = (s: Step) => 3 + (lengths.has(s.i) ? Math.max(LEAST_HOLD, lengths.get(s.i)! + (s.pause ?? AFTER_VOICE)) : s.pano ? 2 : o.hold);

    /** The sound in, and the file out. */
    const format = new mb.Mp4OutputFormat({ fastStart: o.file ? false : 'in-memory' });
    let target: InstanceType<typeof mb.BufferTarget> | null = null;
    if (o.file) {
      writable = await o.file.createWritable();
      output = new mb.Output({ format, target: new mb.StreamTarget(writable as unknown as WritableStream) });
    } else {
      target = new mb.BufferTarget();
      output = new mb.Output({ format, target });
    }
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    // A map's fine detail wants a good rate, but with no file to write to the whole
    // video is kept in memory, so it's kept lower there (10 Mbps is 75 MB a minute).
    const source = new mb.CanvasSource(out, { codec: 'avc', bitrate: o.file ? 16_000_000 : 10_000_000, keyFrameInterval: 2 });
    output.addVideoTrack(source, { frameRate: FPS });
    const voice = sound ? new mb.AudioBufferSource({ codec: 'aac', bitrate: 128_000 }) : null;
    if (voice) output.addAudioTrack(voice);
    await output.start();
    started = true;
    ac = sound ? new AudioContext({ sampleRate: RATE }) : null;

    const mapCanvas = r.canvas();
    /** The map as it's just been drawn (by tick, in this same task), cut to fill the video. */
    const draw = () => {
      const k = Math.max(W / mapCanvas.width, H / mapCanvas.height);
      const w = mapCanvas.width * k, h = mapCanvas.height * k;
      ctx.drawImage(mapCanvas, (W - w) / 2, (H - h) / 2, w, h);
    };

    /** One frame on: the clock moved a frame, then the map drawn until every tile is in. */
    let clockMs = 0;
    const tick = async () => {
      const next = clockMs + 1000 / FPS;
      held.runFor(Math.round(next) - Math.round(clockMs));
      clockMs = next;
      for (let k = 0; ; k++) {
        r.canvas();
        const s = r.state();
        if ((s.tiles && !s.loading) || k > 600) return s;
        if (k % 25 === 24) check();
        await sleep(20);
      }
    };
    let frames = 0;
    const add = async () => {
      draw();
      await source.add(frames / FPS, 1 / FPS);
      frames++;
    };

    /** The sound laid, a card at a time, each card's own length of it, so it stays with the pictures. */
    let samples = 0;
    const lay = async (voiceAt: number, rec: AudioBuffer | null) => {
      if (!voice || !ac) return;
      const total = Math.round((frames / FPS) * RATE) - samples;
      if (total <= 0) return;
      const chans = rec ? Math.min(2, rec.numberOfChannels) : 1;
      const buf = new AudioBuffer({ numberOfChannels: chans, length: total, sampleRate: RATE });
      if (rec) {
        const from = Math.round(voiceAt * RATE);
        for (let c = 0; c < chans; c++) {
          const into = buf.getChannelData(c), src = rec.getChannelData(Math.min(c, rec.numberOfChannels - 1));
          into.set(src.subarray(0, Math.max(0, Math.min(src.length, total - from))), from);
        }
      }
      samples += total;
      await voice.add(buf);
    };

    /** To step i, until it's arrived: filmed, unless it's only getting into place. */
    const arrive = async (i: number, filmed = true) => {
      const was = r.state().current;
      r.go(i);
      // Until the page has it: it learns which card is in view from the
      // browser's paint, which a loop that never lets go would hold back.
      for (let k = 0; k < 60 && was !== i && r.state().current === was; k++) await paint();
      let still = 0;
      for (let f = 0; f < MOST_FRAMES; f++) {
        check();
        const s = await tick();
        if (filmed) await add();
        still = s.moving ? 0 : still + 1;
        if ((s.arrived && f > 2) || still > FPS * 0.7) break;
      }
    };

    // A run that starts part way: the camera is put on the card before first,
    // so the first flight is the one a reader sees. With no flight in, it
    // starts on the card itself.
    if (!o.flyIn) await arrive(steps[0].i, false);
    else if (before) await arrive(before.i, false);

    let spent = 0, guessedDone = 0;
    /** Real ms a guessed second of film takes: a first guess until a card's been filmed. */
    const rate = () => (guessedDone ? spent / guessedDone : 1200);
    for (let n = 0; n < steps.length; n++) {
      const step = steps[n];
      check();
      const began = performance.now();
      const left = () => (rate() * steps.slice(n).reduce((sum, s) => sum + guess(s), 0)) / 1000;
      times.push({ at: frames / FPS, name: step.name });
      o.progress({ card: n + 1, of: steps.length, name: step.name, at: frames / FPS, left: left() });
      const startFrame = frames;
      if (n || o.flyIn) await arrive(step.i);
      const voiceAt = (frames - startFrame) / FPS;
      // Its recording, if it has one, decoded now.
      let rec: AudioBuffer | null = null;
      const src = sound ? r.narration(step.i) : null;
      if (src && ac) {
        try {
          rec = await ac.decodeAudioData(await (await fetch(src)).arrayBuffer());
        } catch {
          rec = null;
        }
      }
      const years = Array.isArray(step.years) ? true : !!step.years;
      // No recording, but a time the card asks to be held for (hold:): its timed lines run to it.
      const asked = rec ? null : r.hold(step.i);
      const hold = rec ? Math.max(LEAST_HOLD, rec.duration + (step.pause ?? AFTER_VOICE)) : asked ?? (step.pano ? 2 : o.hold);
      const timed = rec ? rec.duration : asked;
      // Nothing else moving: it creeps in, so the picture isn't dead.
      const creeps = !step.orbit && !years && !step.pano && !r.moves(step.i);
      const z0 = creeps ? r.camera().zoom : 0;
      const heldFrames = Math.round(hold * FPS);
      for (let f = 0; f < heldFrames; f++) {
        check();
        if (timed) r.heard(f / FPS < timed ? f / FPS : null);
        if (creeps) r.camera({ zoom: z0 + (DRIFT_PER_SECOND * f) / FPS });
        await tick();
        await add();
      }
      if (timed) r.heard(null);
      await lay(voiceAt, rec);
      spent += performance.now() - began;
      guessedDone += guess(step);
    }
    o.progress({ card: steps.length, of: steps.length, name: 'Saving the video', at: frames / FPS, saving: true });
    await output.finalize();
    await writable?.close();
    writable = null;
    const text = times.map((t) => `${clock(t.at)}  ${t.name}`).join('\n') + '\n';
    return { video: target ? new Blob([target.buffer!], { type: 'video/mp4' }) : null, seconds: frames / FPS, sound: !!voice, times: text };
  } catch (e) {
    if (started) await output?.cancel().catch(() => {});
    await writable?.abort().catch(() => {});
    throw e;
  } finally {
    // Closed however it ends: done, failed or stopped.
    ac?.close().catch(() => {});
    frame.src = 'about:blank';
    frame.remove();
  }
}

/** Opens the Export to video window: what it makes, a choice or two, Start;
 *  then how far it's got; then the file. */
export async function exportVideo(opts: { url: string; slug: string; stamp: string; cards: { i: number; name: string }[]; current: number }) {
  const { cards } = opts;
  const here = Math.max(0, cards.findIndex((c) => c.i === opts.current));
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const options = (on: number) => cards.map((c, n) => `<option value="${n}"${n === on ? ' selected' : ''}>${n + 1}. ${esc(c.name)}</option>`).join('');
  const can = await canExport();
  const d = document.createElement('dialog');
  d.className = 'sv';
  d.setAttribute('aria-label', 'Export to video');
  document.body.append(d);
  // The story behind is quiet, and stays on its card, while the window is open:
  // as under the guided tour (shared/story/read-view.ts).
  dispatchEvent(new CustomEvent('story:tour', { detail: true }));
  let cancelled = false, running = false;
  /** The finished files' addresses, which hold them in memory until let go. */
  let urls: string[] = [];
  const close = () => {
    // Let go a minute on, so a save just started still has its file.
    const old = urls;
    urls = [];
    if (old.length) setTimeout(() => old.forEach((u) => URL.revokeObjectURL(u)), 60_000);
    cancelled = true;
    d.close();
    d.remove();
    dispatchEvent(new CustomEvent('story:tour', { detail: false }));
  };
  d.addEventListener('cancel', (e) => (e.preventDefault(), running ? (cancelled = true) : close()));
  d.addEventListener('click', (e) => e.target === d && !running && close());

  if (!can.video) {
    d.innerHTML = `<h2>Export to video</h2><p>This browser can’t make videos. Chrome, Edge or Safari on a computer can.</p><div class="sv-row"><button type="button" class="sv-go" data-do="close">Close</button></div>`;
    d.addEventListener('click', (e) => (e.target as Element).closest('[data-do="close"]') && close());
    d.showModal();
    return;
  }
  const picker = 'showSaveFilePicker' in window;
  d.innerHTML =
    '<h2>Export to video</h2>' +
    '<p class="sv-lead">An upright video (1080 × 1920) of the map only, for a reel or a post.</p>' +
    '<div class="sv-body">' +
    '<fieldset class="sv-what"><legend>What to film</legend>' +
    `<label><input type="radio" name="sv-what" value="card" checked /> This card: ${esc(cards[here]?.name ?? '')}</label>` +
    '<label><input type="radio" name="sv-what" value="run" /> Some cards</label>' +
    `<div class="sv-run" hidden><label>From <select id="sv-from">${options(here)}</select></label><label>to <select id="sv-to">${options(Math.min(cards.length - 1, here + 1))}</select></label></div>` +
    '<label><input type="radio" name="sv-what" value="all" /> The whole story</label>' +
    '</fieldset>' +
    '<label class="sv-opt"><input type="checkbox" id="sv-fly" checked /> Start with the flight in<small>Off, the video opens already on the first card.</small></label>' +
    (can.audio ? '<label class="sv-opt"><input type="checkbox" id="sv-voice" checked /> Include the narration<small>Each card is held while its recording plays, and the recording is laid in beside it.</small></label>' : '<p class="sv-note">This browser can’t put sound in a video, so it will be silent.</p>') +
    '<label class="sv-opt sv-select">Hold cards with no narration for <select id="sv-hold"><option value="3">3 seconds</option><option value="5" selected>5 seconds</option><option value="8">8 seconds</option><option value="12">12 seconds</option></select></label>' +
    '</div>' +
    '<p class="sv-note">The story plays out in a small window while it’s made. Keep this tab in front, and don’t close it.' + (picker ? '' : ' It’s kept in memory until it’s done, so a long story needs room.') + '</p>' +
    '<div class="sv-row"><button type="button" data-do="close">Cancel</button><button type="button" class="sv-go" data-do="start">Start</button></div>';
  d.showModal();
  d.addEventListener('change', () => {
    const run = d.querySelector<HTMLElement>('.sv-run');
    if (run) run.hidden = d.querySelector<HTMLInputElement>('[name="sv-what"]:checked')!.value !== 'run';
  });

  const body = d;
  const start = async () => {
    const narrate = can.audio && (d.querySelector<HTMLInputElement>('#sv-voice')?.checked ?? false);
    const hold = Number(d.querySelector<HTMLSelectElement>('#sv-hold')!.value);
    const what = d.querySelector<HTMLInputElement>('[name="sv-what"]:checked')!.value;
    const flyIn = d.querySelector<HTMLInputElement>('#sv-fly')!.checked;
    const picked = (id: string) => Number(d.querySelector<HTMLSelectElement>(id)!.value);
    // Chosen either way round.
    const [a, b] = what === 'card' ? [here, here] : what === 'all' ? [0, cards.length - 1] : [picked('#sv-from'), picked('#sv-to')].sort((x, y) => x - y);
    const part = a === 0 && b === cards.length - 1 ? '' : a === b ? `-card-${a + 1}` : `-cards-${a + 1}-${b + 1}`;
    const name = `${opts.slug}${part}-${opts.stamp}.mp4`;
    // Asked before anything else: the save picker needs the click.
    let file: FileSystemFileHandle | null = null;
    if (picker) {
      try {
        file = await (window as unknown as { showSaveFilePicker(o: unknown): Promise<FileSystemFileHandle> }).showSaveFilePicker({ suggestedName: name, types: [{ description: 'Video', accept: { 'video/mp4': ['.mp4'] } }] });
      } catch {
        return;
      }
    }
    running = true;
    cancelled = false;
    body.innerHTML =
      '<h2>Making the video</h2>' +
      '<div class="sv-live"><div class="sv-view" id="sv-view"></div><div class="sv-info">' +
      '<p class="sv-card" id="sv-card" aria-live="polite">Opening the story…</p>' +
      '<div class="sv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i id="sv-fill"></i></div>' +
      '<p class="sv-time" id="sv-time"></p>' +
      '</div></div>' +
      '<div class="sv-row"><button type="button" data-do="stop">Stop</button></div>';
    const $ = (id: string) => body.querySelector<HTMLElement>(`#${id}`)!;
    try {
      const res = await film(opts.url, {
        narrate,
        hold,
        from: cards[a].i,
        to: cards[b].i,
        flyIn,
        host: $('sv-view'),
        file,
        cancelled: () => cancelled,
        progress: (s) => {
          $('sv-card').textContent = s.of ? (s.saving ? s.name : `Card ${s.card} of ${s.of}: ${s.name}`) : s.name;
          ($('sv-fill') as HTMLElement).style.width = `${s.of ? ((s.card - (s.saving ? 0 : 1)) / s.of) * 100 : 0}%`;
          $('sv-time').textContent = s.saving ? `${clock(s.at)} of video` : `${clock(s.at)} filmed so far${s.left != null ? ` · ${minutes(s.left)} left` : ''}`;
        },
      });
      running = false;
      const chapters = URL.createObjectURL(new Blob([res.times], { type: 'text/plain' }));
      const videoUrl = res.video ? URL.createObjectURL(res.video) : null;
      urls = [chapters, ...(videoUrl ? [videoUrl] : [])];
      body.innerHTML =
        '<h2>The video is ready</h2>' +
        `<p class="sv-lead">${clock(res.seconds)} long${res.sound ? ', with its narration' : ', without sound'}. ${videoUrl ? 'Save it to your computer.' : 'It was saved where you chose.'}</p>` +
        '<div class="sv-row">' +
        (a === b ? '' : `<a class="sv-link" href="${chapters}" download="${name.replace(/\.mp4$/, '')}-card-times.txt">When each card starts</a>`) +
        '<button type="button" data-do="close">Close</button>' +
        (videoUrl ? `<a class="sv-go" href="${videoUrl}" download="${name}">Save video</a>` : '') +
        '</div>';
    } catch (e) {
      running = false;
      if (e instanceof Cancelled) return close();
      console.error(e);
      body.innerHTML = `<h2>The video couldn’t be made</h2><p>${(e as Error).message || 'Something went wrong.'}</p><div class="sv-row"><button type="button" class="sv-go" data-do="close">Close</button></div>`;
    }
  };
  d.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-do]');
    if (!b) return;
    if (b.dataset.do === 'start') void start();
    else if (b.dataset.do === 'stop') cancelled = true;
    else if (!running) close();
  });
}
