#!/usr/bin/env node
// In short: Opens the Map in a real browser, presses each of its buttons in
// turn, and writes down what the page then says and shows -- so a change to
// the page's code can be checked against how it behaved before.
/**
 * The Map (/map/), a button at a time: for each of its tools, a fresh page
 * with two layers on, the button pressed, then what's on the page (its words,
 * which panels are open, any errors) and a picture.
 *
 *   npm run build && npm run preview          # in another terminal
 *   node map/tools/test-map.mjs --url http://localhost:4321 --out /tmp/map-before
 *   ...change the code, build again...
 *   node map/tools/test-map.mjs --url http://localhost:4321 --out /tmp/map-after --against /tmp/map-before
 *
 * With --against it says, step by step, whether the words and panels are the
 * same as that run's, and how many of the picture's pixels differ (a map
 * still drawing shifts a few; a panel missing shifts many). Errors on the
 * page fail it either way.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const arg = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const url = arg('--url', 'http://localhost:4321').replace(/\/$/, '');
const out = arg('--out', '/tmp/map-test');
const against = arg('--against', null);
fs.mkdirSync(out, { recursive: true });

/** Each step: a name, the address's extras, and what to do once it's open. */
const press = (id) => async (page) => {
  await page.evaluate((id) => document.getElementById(id)?.click(), id);
};
const STEPS = [
  ['open', '', async () => {}],
  ...['keys-btn', 'credits-btn', 'legend-toggle', 'search-btn', 'web-btn', 'lens-btn', 'three-d', 'view-btn',
    'inspect-btn', 'stats-btn', 'measure-btn', 'boundaries-btn', 'area-btn', 'save-btn', 'side-fold', 'clear-btn'].map((id) => [id, '', press(id)]),
  ['inspect-click', '', async (page) => { await press('inspect-btn')(page); await page.waitForTimeout(600); await page.mouse.click(820, 470); }],
  ['measure-two-points', '', async (page) => { await press('measure-btn')(page); await page.waitForTimeout(600); await page.mouse.click(700, 400); await page.waitForTimeout(300); await page.mouse.dblclick(900, 520); }],
  ['map-click', '', async (page) => { await page.mouse.click(820, 470); }],
  ['three-layers', '&layers=land-cover,protected-areas,habitat-cores', async () => {}],
  ['no-layers', '&layers=', async () => {}],
  ['area-in-address', '#area=_%7DmnH~tunV%3F_vJ_vJ%3F%3F~uJ', async () => {}],
];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
const results = {};
let failed = 0;
for (const [name, extra, act] of STEPS) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/ERR_ABORTED|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  const [query, hash = ''] = extra.split('#');
  await page.goto(`${url}/map/?layers=land-cover,protected-areas${query.startsWith('&layers=') ? '' : ''}${query}${hash ? '#' + hash : ''}`.replace(/\?layers=[^&#]*&layers=/, '?layers='), { waitUntil: 'load' });
  await page.waitForSelector('.maplibregl-canvas', { timeout: 30000 });
  await page.waitForTimeout(3500);
  try {
    await act(page);
  } catch (e) {
    errors.push('step: ' + e.message.split('\n')[0]);
  }
  await page.waitForTimeout(3000);
  // What the page says and shows: its words, and every element with an id
  // and whether it can be seen.
  const state = await page.evaluate(() => ({
    words: document.body.innerText.replace(/\s+/g, ' ').trim(),
    shown: [...document.querySelectorAll('[id]')].filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').map((el) => el.id).sort(),
    pressed: [...document.querySelectorAll('[aria-pressed="true"], [aria-expanded="true"]')].map((el) => el.id || el.textContent.trim().slice(0, 20)).sort(),
    address: location.search + location.hash,
  }));
  await page.screenshot({ path: `${out}/${name}.png` });
  results[name] = { ...state, hash: createHash('sha1').update(JSON.stringify(state)).digest('hex').slice(0, 10), errors };
  let line = `${errors.length ? 'FAIL' : 'ok  '}  ${name.padEnd(20)} ${state.shown.length} shown, ${state.words.length} chars of words`;
  if (errors.length) (failed++, (line += `  errors: ${errors.slice(0, 2).join(' | ').slice(0, 200)}`));
  if (against) {
    const was = JSON.parse(fs.readFileSync(`${against}/results.json`, 'utf8'))[name];
    if (!was) line += '  (not in the run compared against)';
    else {
      const diffs = ['words', 'shown', 'pressed', 'address'].filter((k) => JSON.stringify(was[k]) !== JSON.stringify(state[k]));
      const only = (a, b) => a.filter((x) => !b.includes(x));
      line += diffs.length ? `  DIFFERENT: ${diffs.join(', ')}` : '  same words and panels';
      if (diffs.includes('shown')) line += ` (now shown: ${only(state.shown, was.shown).slice(0, 6)}; no longer: ${only(was.shown, state.shown).slice(0, 6)})`;
      if (diffs.length) failed++;
      try {
        const sharp = (await import('sharp')).default;
        const [a, b] = await Promise.all([`${against}/${name}.png`, `${out}/${name}.png`].map((f) => sharp(f).raw().toBuffer()));
        let n = 0;
        for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 48) n++;
        line += `; picture ${((n / (a.length / 4)) * 100).toFixed(2)}% different`;
      } catch {}
    }
  }
  console.log(line);
  await page.close();
}
fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
console.log(failed ? `${failed} steps to look at` : 'all steps clean');
await browser.close();
process.exit(failed ? 1 : 0);
