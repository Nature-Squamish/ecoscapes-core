// In short: Films the slow turn behind Home's A Connected Landscape screen. As
// render-story.mjs does: the Home
// page opened with its clock paused and the map read back a finished frame at
// a time. The camera stays on the story's opening view and turns slowly,
// once round; every few seconds the map fades to the next of a few layers,
// with the page's own fade. The last frame meets the first, so the clip
// loops, turning on the same way.
//
//   npm run render:backdrop -- [--layers land-cover,habitat-cores,...] [--hold 5] [--speed 2] [--fps 24] [--url http://localhost:4321]
//
// Needs the dev server running (npm run dev) or a preview of the build.
// Writes <portal>/media/home/backdrop.{hevc.mp4,mp4,jpg}: the film twice
// (HEVC, H.264), and its first frame as the still shown until it plays.
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { portalPath } from '../portal-dir.mjs';

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const k = args.indexOf(`--${name}`);
  return k >= 0 ? args[k + 1] : dflt;
};
const FPS = Number(flag('fps', 24));
const BASE = flag('url', 'http://localhost:4321');
/** The layers in turn, each a map line as a card has it. */
const LAYERS = flag('layers', 'land-cover,ecosystem-services,habitat-restoration,climate-refugia,habitat-cores,priority-corridors').split(',').filter(Boolean);
/** Seconds each layer is held. */
const HOLD = Number(flag('hold', 5));
/** About how fast it turns, degrees a second. Once round is the film, so the
 *  slower the turn the longer (and larger) the film: 2 is three minutes. The
 *  length is made a whole number of rounds of the layers, so they loop too,
 *  and the speed fitted to it. */
const ROUND = HOLD * LAYERS.length;
const TURN = Math.max(1, Math.round(360 / Number(flag('speed', 2)) / ROUND)) * ROUND;
/** The page's own fade from one map to the next (story-page.ts FADE). */
const FADE_MS = 700;
/** Landscape, as the screens are: filmed a size up and made 1280 wide, so it
 *  stays sharp. */
const VIEW = { width: 1600, height: 900 };
const out = portalPath('media/home');
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('page:', e.message));
await page.clock.install();
await page.goto(`${BASE}/?render`);
await page.waitForFunction(() => window.__render?.state().ready, null, { timeout: 60000 });
const state = () => page.evaluate(() => window.__render.state());
await page.waitForFunction(() => { const s = window.__render.state(); return s.tiles && !s.loading; }, null, { timeout: 60000, polling: 250 });
await page.clock.pauseAt(Date.now() + 5000);

let clockMs = 0;
/** One frame on, then drawn until every tile is in. */
async function tick() {
  const next = clockMs + 1000 / FPS;
  await page.clock.runFor(Math.round(next) - Math.round(clockMs));
  clockMs = next;
  for (let k = 0; ; k++) {
    const s = await page.evaluate(() => (window.__render.frame(0.01), window.__render.state()));
    if ((s.tiles && !s.loading) || k > 600) return s;
    await sleep(20);
  }
}
const grab = async () => Buffer.from((await page.evaluate(() => window.__render.frame(0.95))).split(',')[1], 'base64');

// The story's opening view, arrived at (unfilmed), with the first layer on.
await page.evaluate(() => window.__render.go(0));
for (let f = 0; f < FPS * 20; f++) {
  const s = await tick();
  if (s.arrived && !s.moving && f > 2) break;
}
const start = await page.evaluate(() => window.__render.camera());
await page.evaluate((spec) => window.__render.show(spec), LAYERS[0]);
for (let f = 0; f < FPS * 3; f++) await tick();

const master = path.join(out, 'backdrop.master.mp4');
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', master], { stdio: ['pipe', 'inherit', 'inherit'] });
const done = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));

// Each change starts a fade early, so it's done on the hold's mark; the last,
// back to the first layer, done on the film's last frame, so it loops.
const frames = Math.round(TURN * FPS);
const slots = Math.round(TURN / HOLD);
const changeAt = new Map();
for (let k = 1; k <= slots; k++) changeAt.set(Math.max(0, Math.round((k * HOLD - FADE_MS / 1000) * FPS)), LAYERS[k % LAYERS.length]);
const t0 = Date.now();
for (let f = 0; f < frames; f++) {
  await page.evaluate((c) => window.__render.camera(c), { ...start, bearing: start.bearing + (360 * f) / frames });
  if (changeAt.has(f)) await page.evaluate((spec) => window.__render.show(spec), changeAt.get(f));
  await tick();
  const buf = await grab();
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  if (f % FPS === 0) process.stdout.write(`\r${(f / FPS).toFixed(0)} of ${TURN} s filmed`);
}
ff.stdin.end();
await done;
await browser.close();
console.log(`\rFilmed ${TURN} s, once round at ${(360 / TURN).toFixed(2)}° a second (${slots} holds of ${HOLD} s: ${LAYERS.join(', ')}) in ${((Date.now() - t0) / 1000).toFixed(0)} s.`);

// The two files browsers are given, as the phone clips are (render-story.mjs):
// HEVC, small for its quality, and H.264 for those without it, at 1280 wide.
// Under a dark veil, so pressed hard. And the first frame, as the still.
const run = (a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', master, '-an', ...a]);
run(['-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libx265', '-preset', 'slow', '-crf', process.env.HEVC_CRF ?? '38', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=error', '-movflags', '+faststart', path.join(out, 'backdrop.hevc.mp4')]);
run(['-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.H264_CRF ?? '36', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, 'backdrop.mp4')]);
run(['-frames:v', '1', '-vf', 'scale=1280:-2:flags=lanczos', '-q:v', '4', path.join(out, 'backdrop.jpg')]);
if (!process.env.KEEP_MASTER) fs.rmSync(master);
for (const f of ['backdrop.hevc.mp4', 'backdrop.mp4', 'backdrop.jpg']) console.log(`${f}: ${Math.round(fs.statSync(path.join(out, f)).size / 1024)} KB`);
