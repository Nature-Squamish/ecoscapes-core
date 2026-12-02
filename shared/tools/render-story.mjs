// In short: Films a story for phones. Opens the story page in a browser with
// its clock paused, goes to each step in turn and reads the map back one
// finished frame at a time, so the clips are the page's own flights, fades
// and years, with every tile in. Two clips a step: arriving (the flight from
// the step before) and holding (its years round once, or its slow turn).
//
//   npm run render:story -- <story> [--only 1,2,5] [--fps 30] [--url http://localhost:4321]
//   (<story>: a file's name in <portal>/ecotour/, or "home" for Home's own
//   story, which phones are shown on /)
//
// Needs the dev server running (npm run dev) or a preview of the build.
// Writes <portal>/ecosite/<story>/phone/ (Home's: <portal>/media/stories/home/phone/):
// <step id>.arrive.*, .hold.*, and clips.json, which the EcoSite's phone page
// reads. The site's site.md, from the Director's Export to Mobile, goes beside it. A step whose view, map and the
// step before are as they were when last filmed is left alone, and the clips
// of a card no longer in the story are deleted.
import { chromium } from 'playwright';
import { portalPath } from '../portal-dir.mjs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const k = args.indexOf(`--${name}`);
  return k >= 0 ? args[k + 1] : dflt;
};
// The flags that take a value; --force takes none, so a name after it is the story.
const VALUED = new Set(['--fps', '--only', '--url', '--widths']);
const slug = args.find((a, k) => !a.startsWith('--') && !VALUED.has(args[k - 1]));
if (!slug) {
  console.error('usage: npm run render:story -- <story> [--only 1,2,5] [--fps 30] [--url http://localhost:4321] [--force]');
  process.exit(1);
}
const FPS = Number(flag('fps', 30));
const BASE = flag('url', 'http://localhost:4321');
const ONLY = flag('only', '')?.split(',').filter(Boolean).map(Number);
const FORCE = args.includes('--force');
/** The HEVC widths made: 720 is what the pages use; --widths 720,1080 to compare. */
const WIDTHS = flag('widths', '720').split(',').map(Number);
/** The page at half size, drawn at twice the pixels: a phone's layout (the
 *  map framed above the card), filmed at 1080 x 1920. */
const VIEW = { width: 540, height: 960 }, SCALE = 2;
/** A turn held this long; it's the same slow turn the page makes. */
const TURN_SECONDS = 12;
/** Longest a flight can be before giving up on it: a stuck step, not a long one. */
const MOST_FRAMES = FPS * 20;
const out = slug === 'home' ? portalPath('media/stories', 'home', 'phone') : portalPath('ecosite', slug, 'phone');
fs.mkdirSync(out, { recursive: true });
const manifestFile = path.join(out, 'clips.json');
const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : { story: slug, steps: {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Frames in, a near-lossless master out, which the deliverables are made from.
 *  ffmpeg started on the first frame: a card with nothing to hold on (no
 *  years, no turn) never starts it, so it has nothing to complain about. */
function master(file) {
  let ff = null, done = null, frames = 0;
  const start = () => {
    ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    done = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
  };
  return {
    async add(buf) {
      if (!ff) start();
      frames++;
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    },
    async end() {
      // Nothing filmed (a card with no years and no turn): no clip.
      if (!ff) return 0;
      ff.stdin.end();
      await done;
      return frames / FPS;
    },
  };
}

/** ffmpeg run to the end, as a promise: the encodes run beside the filming
 *  rather than taking turns with it. */
const ffmpeg = (a) => new Promise((ok, no) => {
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: ['ignore', 'inherit', 'inherit'] });
  p.on('error', no);
  p.on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok()));
});
/** At most this many encodes at once: two keep the machine busy while the
 *  browser films, and more would slow the filming itself. */
const ENCODES = 2;
let encoding = 0;
const waiting = [];
async function encode(a) {
  if (encoding >= ENCODES) await new Promise((r) => waiting.push(r));
  encoding++;
  try {
    await ffmpeg(a);
  } finally {
    encoding--;
    waiting.shift()?.();
  }
}

/** The two files phones are given, as the posts' clips are (ecosite/tools/encode-walkthrough.sh):
 *  HEVC, small for its quality, and H.264 for browsers without it; a keyframe
 *  a second. HEVC at each of WIDTHS, H.264 at 720. */
async function deliver(src, name) {
  const run = (a) => encode(['-i', src, '-an', ...a]);
  const sizes = {};
  for (const w of WIDTHS) {
    const f = `${name}.${w}.hevc.mp4`;
    await run(['-vf', `scale=${w}:-2:flags=lanczos`, '-c:v', 'libx265', '-preset', 'slow', '-crf', process.env.HEVC_CRF ?? '30', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p',
      '-x265-params', `keyint=${FPS}:min-keyint=${FPS}:scenecut=0:log-level=error`, '-movflags', '+faststart', path.join(out, f)]);
    sizes[f] = fs.statSync(path.join(out, f)).size;
  }
  const f = `${name}.720.mp4`;
  await run(['-vf', 'scale=720:-2:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.H264_CRF ?? '32', '-pix_fmt', 'yuv420p',
    '-g', String(FPS), '-keyint_min', String(FPS), '-sc_threshold', '0', '-movflags', '+faststart', path.join(out, f)]);
  sizes[f] = fs.statSync(path.join(out, f)).size;
  return sizes;
}

const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: SCALE });
page.on('pageerror', (e) => console.error('page:', e.message));
await page.clock.install();
// A tour (<portal>/ecotour/) plays at /ecotour/<name>/; Home's own story
// ("home", <portal>/home.md) at /.
const isHome = slug === 'home';
if (!isHome && !fs.existsSync(portalPath('ecotour', `${slug}.md`))) {
  console.error(`No ${portalPath('ecotour', `${slug}.md`)} (or "home", for Home's own)`);
  process.exit(1);
}
await page.goto(`${BASE}/${isHome ? '' : `ecotour/${slug}/`}?render`);
await page.waitForFunction(() => window.__render?.state().ready, null, { timeout: 60000 });
const steps = await page.evaluate(() => window.__render.steps());
// A card taken out of the story (or renamed) leaves its clips behind, and
// every build copies the whole media folder, so they're dropped here: from
// clips.json, and the files named for that card. A step id never has a dot
// in it (parse.ts turns them into dashes), so a clip's id is its name up to
// the first dot. Only the clip files' own shapes are touched, nothing else.
// No steps read back would mean the page went wrong, not an empty story:
// then nothing is deleted.
if (steps.length) {
  const ids = new Set(steps.map((s) => s.id));
  let dropped = 0;
  for (const id of Object.keys(manifest.steps)) if (!ids.has(id)) (delete manifest.steps[id], dropped++);
  for (const f of fs.readdirSync(out)) {
    const m = /^([^.]+)\.(arrive|hold|poster)\./.exec(f);
    if (m && !ids.has(m[1])) (fs.rmSync(path.join(out, f)), dropped++);
  }
  if (dropped) {
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
    console.log(`Dropped the clips of ${dropped === 1 ? 'a card' : 'cards'} no longer in the story.`);
  }
}
const state = () => page.evaluate(() => window.__render.state());
// Let the page settle on its first view with time running, then stop the clock.
await page.waitForFunction(() => { const s = window.__render.state(); return s.tiles && !s.loading; }, null, { timeout: 60000, polling: 250 });
await page.clock.pauseAt(Date.now() + 5000);

let clockMs = 0;
/** One frame on: the clock moved a frame, then the map drawn until every tile is in. */
async function tick(wait = true) {
  const next = clockMs + 1000 / FPS;
  await page.clock.runFor(Math.round(next) - Math.round(clockMs));
  clockMs = next;
  if (!wait) return state();
  for (let k = 0; ; k++) {
    const s = await page.evaluate(() => (window.__render.frame(0.01), window.__render.state()));
    if ((s.tiles && !s.loading) || k > 600) return s;
    if (process.env.DEBUG && k % 100 === 99) console.log('  waiting', JSON.stringify(s), await page.evaluate(() => window.__render.why?.()));
    await sleep(20);
  }
}
const grab = async () => Buffer.from((await page.evaluate(() => window.__render.frame(0.95))).split(',')[1], 'base64');

/** To step i, filmed or not: until it's arrived -- its flight ended, or the
 *  camera still a while (a step already in view). */
async function arrive(i, rec) {
  await page.evaluate((i) => window.__render.go(i), i);
  let still = 0, s;
  const years = [];
  for (let f = 0; f < MOST_FRAMES; f++) {
    s = await tick(!!rec);
    if (s.year != null && years.at(-1)?.year !== s.year) years.push({ t: +(f / FPS).toFixed(3), year: s.year });
    if (rec) await rec.add(await grab());
    still = s.moving ? 0 : still + 1;
    if ((s.arrived && f > 2) || still > FPS * 0.7) break;
  }
  if (!rec) for (let k = 0; k < 400 && !((s = await state()).tiles && !s.loading); k++) await page.evaluate(() => window.__render.frame(0.01)), await sleep(25);
  // Only the step's own years: in the flight's first frames the page can
  // still be showing the step before's.
  return { ...s, yearsSeen: s?.years?.length > 1 ? years.filter((y) => s.years.includes(y.year)).filter((y, k, all) => k === 0 || y.year !== all[k - 1].year) : [] };
}

/** Held on step i: its years once round, back to the one it started on, so
 *  the clip loops; else its slow turn; else nothing to film. Not on a 360°
 *  photo's card: the phone shows the photo itself once the flight has landed
 *  (ecosite/components/StoryCard.astro). */
async function hold(step, rec) {
  if (step.pano) return null;
  let s = await state();
  const years = [];
  if (s.years.length > 1) {
    const first = s.year;
    let left = false;
    for (let f = 0; f < FPS * 120; f++) {
      if (!years.length || years.at(-1).year !== s.year) years.push({ t: +(f / FPS).toFixed(3), year: s.year });
      s = await tick();
      if (process.env.DEBUG && f % FPS === 0) console.log('  hold', f / FPS, 's', JSON.stringify(s));
      if (s.year !== first) left = true;
      // Back on the first, and drawn: the next frame is the clip's first.
      if (left && s.year === first && !s.loading) break;
      await rec.add(await grab());
    }
    return { loop: true, years };
  }
  if (step.orbit) {
    for (let f = 0; f < FPS * TURN_SECONDS; f++) (await tick(), await rec.add(await grab()));
    return { loop: false };
  }
  return null;
}

const viewOf = (s) => s && { map: s.map, years: s.years, orbit: s.orbit, ...(s.orbitDir === -1 ? { orbitDir: -1 } : {}), pano: s.pano, at: s.at, kind: s.kind, ...(s.pitch != null ? { pitch: s.pitch } : {}), ...(s.bearing != null ? { bearing: s.bearing } : {}), ...(s.centre ? { centre: true } : {}) };
const want = ONLY?.length ? ONLY : steps.map((s) => s.i);
const t0 = Date.now();
/** Each filmed step's encodes, still running or done. */
const encodes = [];
for (const i of want) {
  const step = steps[i];
  if (!step) continue;
  const key = createHash('sha1').update(JSON.stringify([viewOf(steps[i - 1]), viewOf(step), FPS, VIEW, SCALE])).digest('hex').slice(0, 12);
  const had = manifest.steps[step.id];
  if (!FORCE && had?.key === key && fs.existsSync(path.join(out, `${step.id}.arrive.720.mp4`))) {
    console.log(`${i} ${step.id}: as it was, left alone`);
    continue;
  }
  // From the step before, as a reader comes: the camera put there first, unfilmed.
  if (i > 0) await arrive(i - 1, null);
  const ts = Date.now();
  const a = master(path.join(out, `${step.id}.arrive.master.mp4`));
  const end = await arrive(i, a);
  const arriveSecs = await a.end();
  const h = master(path.join(out, `${step.id}.hold.master.mp4`));
  const held = await hold(step, h);
  const holdSecs = await h.end();
  // The encodes run on while the next step is filmed; the step's entry is
  // written, and its masters removed, once they're all done.
  const finish = (async () => {
    const arriveMaster = path.join(out, `${step.id}.arrive.master.mp4`);
    const done = await Promise.allSettled([
      deliver(arriveMaster, `${step.id}.arrive`),
      held && holdSecs > 0 ? deliver(path.join(out, `${step.id}.hold.master.mp4`), `${step.id}.hold`) : null,
      // The poster: the last frame of the flight, what shows until the clip plays.
      encode(['-sseof', '-0.1', '-i', arriveMaster, '-vf', 'scale=720:-2', '-frames:v', '1', '-q:v', '5', path.join(out, `${step.id}.poster.jpg`)]),
    ]);
    const bad = done.find((r) => r.status === 'rejected');
    if (bad) throw bad.reason;
    const [arriveSizes, holdSizes] = done.map((r) => r.value);
    const entry = { key, i, kind: step.kind, arrive: { duration: +arriveSecs.toFixed(3), years: end.yearsSeen, sizes: arriveSizes } };
    if (holdSizes) entry.hold = { duration: +holdSecs.toFixed(3), loop: held.loop, years: held.years, sizes: holdSizes };
    for (const f of fs.readdirSync(out)) if (f.startsWith(`${step.id}.`) && f.includes('.master.')) fs.rmSync(path.join(out, f));
    manifest.steps[step.id] = entry;
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
    const kb = (o) => Object.entries(o ?? {}).map(([f, b]) => `${f.split('.').slice(-3).join('.')} ${Math.round(b / 1024)} KB`).join(', ');
    console.log(`${i} ${step.id}: arrive ${arriveSecs.toFixed(1)} s (${kb(entry.arrive.sizes)})${entry.hold ? `; hold ${holdSecs.toFixed(1)} s (${kb(entry.hold.sizes)})` : ''} -- ${((Date.now() - ts) / 1000).toFixed(0)} s to film and encode`);
  })();
  // A failed encode is said at once, and stops the run once the rest are in.
  finish.catch((e) => console.error(`${i} ${step.id}: ${e.message}`));
  encodes.push(finish);
}
await browser.close();
// Every encode let finish, even after one fails, so none is left half-written.
const failed = (await Promise.allSettled(encodes)).filter((r) => r.status === 'rejected');
if (failed.length) {
  console.error(`${failed.length} step${failed.length === 1 ? '' : 's'} didn't encode; run it again for ${failed.length === 1 ? 'it' : 'them'}.`);
  process.exit(1);
}
console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
