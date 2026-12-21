#!/usr/bin/env node
// In short: Plays through the Sandbox in a real browser (every example, sharing,
// downloads) and reports anything that breaks.
/**
 * The Data Sandbox (/data-sandbox/), driven end to end in a real browser:
 * every example, both score modes, a categorical layer, one layer alone, a
 * shared link, saved setups, both downloads, comparing two setups, what a sketched site would change and tap-to-explain -- checking each does what
 * it should, with no errors.
 *
 *   npm run build && npm run preview      # in another terminal (port 4331)
 *   node data-sandbox/tools/test-sandbox.mjs [--browser chromium|webkit] [--url ...] [--shots dir]
 *
 * WebKit is Safari's engine (npx playwright install webkit), which is what
 * matters for iPhones. --shots saves a screenshot of each step.
 */
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';

const args = process.argv.slice(2);
const arg = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const url = arg('--url', 'http://localhost:4331').replace(/\/$/, '');
const which = arg('--browser', 'chromium');
const shots = arg('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });

const engine = which === 'webkit' ? webkit : chromium;
const browser = await engine.launch(
  which === 'webkit' ? {} : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
);
const context = await browser.newContext({
  viewport: { width: 1400, height: 900 },
  acceptDownloads: true,
  serviceWorkers: 'block',
  // Squamish, for "Score where I am".
  geolocation: { latitude: 49.7016, longitude: -123.1558 },
  permissions: ['geolocation'],
});
const page = await context.newPage();
// The panel's sections fold, one open at a time: whatever is clicked has its
// section opened first, as a person would.
const click = page.click.bind(page);
page.click = async (sel, opts) => {
  await page
    .locator(sel)
    .first()
    .evaluate((el) => {
      for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
    }, null, { timeout: 5000 })
    .catch(() => {});
  return click(sel, opts);
};
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

let failures = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
}
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${which}-${name}.png` }));
/** Until the map and the numbers have settled. */
async function settle() {
  await page.waitForFunction(
    () => window.__sandbox && window.__sandbox.score.pending === 0 && !document.querySelector('.key.loading'),
    null,
    { timeout: 60000 },
  );
  await page.waitForTimeout(700);
}
const text = (sel) => page.locator(sel).innerText().then((t) => t.replace(/\s+/g, ' ').trim());

await page.goto(`${url}/data-sandbox/?debug`);
await page.waitForFunction(() => window.__sandbox && window.__sandbox.map.loaded(), null, { timeout: 60000 });
check('opens with no layers', (await page.locator('.crit').count()) === 0);
check('WebGL 2 layer is on the map', await page.evaluate(() => !!window.__sandbox.map.getLayer('score')));

// Every example (in a fold, opened so they can be read and clicked).
await page.evaluate(() => (document.getElementById('presets').closest('details').open = true));
const presets = await page.locator('#presets button').allInnerTexts();
check('six examples', presets.length === 6, presets.join(', '));
for (const p of presets) {
  await page.click(`#presets button:text-is("${p}")`);
  await settle();
  const two = await page.evaluate(() => document.querySelector('.sandbox-page').classList.contains('bi-on'));
  const pct = await text(two ? '#bi-pct' : '#pct');
  check(`example "${p}" gives a number`, /^\d+%$/.test(pct), `${pct} ${await text(two ? '#bi-km' : '#km')}`);
  await shot(`example-${p.replace(/\W+/g, '-').toLowerCase()}`);
}

// Tap to explain, in one-score mode.
await page.click('#presets button:text-is("Strongholds")');
await settle();
await page.mouse.click(820, 430);
await page.waitForSelector('.maplibregl-popup-content', { timeout: 10000 });
const popup = await text('.maplibregl-popup-content');
check('tap explains a place', /out of 100|No data|Not scored/.test(popup), popup.slice(0, 90));

// How steady: the four parts add up to the whole, and only for weighing up.
await page.check('#steady-on');
await settle();
// The count with sixteen variations takes a moment longer than the map.
await page.waitForFunction(() => document.querySelectorAll('#steady-rows div').length === 4, null, { timeout: 30000 });
await shot('how-steady');
const parts = await page.locator('#steady-rows div span:first-of-type').allInnerTexts();
const sum = parts.reduce((t, p) => t + Number(p.replace(/[^\d.]/g, '')), 0);
const whole = Number((await text('#key-foot')).match(/Of the ([\d,.]+) km²/)[1].replace(/,/g, ''));
check('how steady: always + mostly + sometimes + never = the whole', parts.length === 4 && Math.abs(sum - whole) <= 3, `${sum} vs ${whole} km²`);
await page.click('#op button[data-op="and"]');
check('how steady is off where there are no weights', await page.locator('#steady-on').isDisabled());
await page.click('#op button[data-op="mean"]');
await page.uncheck('#steady-on');
await settle();

// One layer alone.
await page.keyboard.press('Escape');
const before = await text('#pct');
const kmBefore = await text('#km');
await page.locator('.crit').first().locator('button[data-act="solo"]').click();
await settle();
// The percentage or the area under it moves: one layer alone isn't the model.
check('one layer alone changes the numbers', (await text('#pct')) !== before || (await text('#km')) !== kmBefore, `${before} / ${kmBefore} -> ${await text('#pct')} / ${await text('#km')}`);
check('solo note shown', await page.locator('#key-solo').isVisible());
await page.click('#solo-off');
await settle();
check('back to the whole model', (await text('#pct')) === before, `${before} -> ${await text('#pct')}`);

// This view.
await page.click('#scope button[data-scope="view"]');
await page.evaluate(() => window.__sandbox.map.jumpTo({ center: [-123.13, 49.72], zoom: 11, bearing: 0 }));
await settle();
check('"This view" counts the view', /in view/.test(await text('#key-foot')), await text('#key-foot'));
// Turned right round, the same place on screen is still counted (not "No data").
const viewPct = await text('#pct');
await page.evaluate(() => window.__sandbox.map.jumpTo({ bearing: 180 }));
await settle();
check('a turned view still counts what is on screen', /^\d+%$/.test(await text('#pct')), `${viewPct} -> ${await text('#pct')}`);
await page.evaluate(() => window.__sandbox.map.jumpTo({ bearing: 0 }));
await page.click('#scope button[data-scope="region"]');

// A categorical layer, which is patchy too: protected areas.
await page.selectOption('#criteria select[data-axis="0"]', 'iucn-categories');
await settle();
const pa = '.crit:has-text("Protected areas")';
const cats = await page.locator(`${pa} .cat`).count();
check('protected areas lists its kinds, and "not protected"', cats === 8, `${cats} kinds`);
const pBefore = await text('#pct');
await page.locator(`${pa} .cat:has-text("II: Designated Park") button:text-is("Poor")`).click();
await settle();
check('scoring a kind changes the result', (await text('#pct')) !== pBefore, `${pBefore} -> ${await text('#pct')}`);

// Where it has no data: counted as none, ruled out or left out.
check('a patchy layer offers a choice for no data', (await page.locator(`${pa} .miss button`).count()) === 3);
check('no data there counts as none to start', (await page.locator(`${pa} .miss button[aria-pressed="true"]`).innerText()) === 'Count as none');
const km = async () => Number((await text('#key-foot')).match(/Of the ([\d,.]+) km²/)[1].replace(/,/g, ''));
const all = await km();
await page.locator(`${pa} .miss button:text-is("Rule out")`).click();
await settle();
const ruled = await km();
check('ruling out shrinks the area to where it has data', ruled < all * 0.6, `${all} -> ${ruled} km²`);
await page.locator(`${pa} .miss button:text-is("Leave out")`).click();
await settle();
check('leaving out scores everywhere again', (await km()) === all, `${await km()} vs ${all} km²`);
await page.locator(`${pa} button[data-act="remove"]`).click();
await settle();

// A shared link reopens the same model.
await page.waitForTimeout(400);
const link = page.url();
check('the address carries the model', /#[mz]=/.test(link));
const numbers = await text('#pct');
// Every layer's settings, as the panel shows them: the round trip keeps them all.
const settings = (p) => p.locator('.crit').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('input, select')].map((i) => (i.type === 'checkbox' ? i.checked : i.value)).join('|')));
const want = await settings(page);
const page2 = await context.newPage();
await page2.goto(link);
await page2.waitForFunction(() => document.querySelectorAll('.crit').length > 0, null, { timeout: 30000 });
await page2.waitForFunction(() => /^\d+%$/.test(document.querySelector('#pct').innerText.trim()), null, { timeout: 60000 });
check(
  'a shared link reopens the model',
  (await page2.locator('.crit').count()) === (await page.locator('.crit').count()) && (await page2.locator('#pct').innerText()).trim() === numbers,
  `${await page2.locator('#pct').innerText()} vs ${numbers}`,
);
check('a shared link keeps every layer\'s settings', JSON.stringify(await settings(page2)) === JSON.stringify(want));
await page2.close();

// My setups: saved by name, opened again as it was, out to a file and back.
const model = () => page.evaluate(() => location.hash);
await page.waitForTimeout(500);
const savedHash = await model();
await page.click('#setup-name');
await page.fill('#setup-name', 'Test <b>one</b>');
await page.click('#setup-go');
check('a setup is saved, its name shown as typed', (await text('.setup-open')) === 'Test <b>one</b>');
check('the setup on the map is picked out', (await page.locator('#setup-list li.on').count()) === 1);
await page.click('#op button[data-op="or"]');
await settle();
check('a changed map is no longer that setup', (await page.locator('#setup-list li.on').count()) === 0);
await page.click('.setup-open');
await settle();
check('opening it brings back the same model', (await model()) === savedHash && (await text('#pct')) === numbers, `${await text('#pct')} vs ${numbers}`);
const [file] = await Promise.all([page.waitForEvent('download'), page.click('#setups-out')]);
const filePath = await file.path();
await page.click('#setup-list [data-do="delete"]');
check('delete asks first', (await page.locator('#setup-list li').count()) === 1);
await page.click('#setup-list [data-do="delete"]');
check('then deletes', (await page.locator('#setup-list li').count()) === 0);
await page.setInputFiles('#setups-file', { name: 'setups.json', mimeType: 'application/json', buffer: fs.readFileSync(filePath) });
await page.waitForSelector('#setup-list li');
await page.setInputFiles('#setups-file', { name: 'setups.json', mimeType: 'application/json', buffer: fs.readFileSync(filePath) });
await page.waitForFunction(() => /already have/.test(document.querySelector('#toast').textContent));
check('a file brings it back, once', (await page.locator('#setup-list li').count()) === 1);
await page.reload();
await page.waitForFunction(() => /^\d+%$/.test(document.querySelector('#pct').innerText.trim()), null, { timeout: 60000 });
check('a setup is still there after a reload', (await page.locator('#setup-list li.on').count()) === 1);
await settle();

// Downloads.
// Both from the share menu, opened each time.
const save = async (what) => {
  await page.click('#save-btn');
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click(`#save-menu [data-save="${what}"]`)]);
  return d;
};
const png = await save('full');
check('map image downloads', /\.png$/.test(png.suggestedFilename()), png.suggestedFilename());
const csv = await save('csv');
const csvText = fs.readFileSync(await csv.path(), 'utf8');
check('numbers download as CSV', csvText.includes('Critical habitat') && csvText.includes('Area covered'), `${csvText.split('\n').length} lines`);

// The best places, a visit, and where I am.
await page.click('#presets button:text-is("Climate shelter")');
await settle();
await page.click('#best-btn');
const best = await page.locator('#best-list button').allInnerTexts();
check('five best places, each named', best.length === 5 && best.every((b) => / of |at /.test(b)), best[0]?.replace(/\s+/g, ' '));
check('each has a pin', (await page.locator('.best-pin').count()) === 5);
await page.locator('#best-list button').first().click();
await page.waitForSelector('.why-title', { timeout: 15000 });
check('visiting a place explains it', /^1 · /.test(await text('.why-title')), await text('.why-title'));
await page.click('#here');
await page.waitForFunction(() => document.querySelector('.why-title')?.textContent === 'Where you are', null, { timeout: 20000 });
check('"where I am" scores your spot', (await page.locator('.here-dot').count()) === 1);

// Draw an area: a triangle round Squamish, counted inside only.
await page.click('#presets button:text-is("Strongholds")');
await settle();
await page.evaluate(() => window.__sandbox.map.jumpTo({ center: [-123.1, 49.75], zoom: 9.5 }));
await settle();
await page.click('#scope button[data-scope="area"]');
const tri = [[-123.25, 49.85], [-122.95, 49.85], [-123.1, 49.62]];
const at = (p) =>
  page.evaluate(([lng, lat]) => {
    const q = window.__sandbox.map.project([lng, lat]);
    const r = document.getElementById('map').getBoundingClientRect();
    return [q.x + r.left, q.y + r.top];
  }, p);
for (const p of tri) {
  const [x, y] = await at(p);
  await page.mouse.click(x, y);
  await page.waitForTimeout(250);
}
{
  const [x, y] = await at(tri[0]);
  await page.mouse.click(x + 2, y + 1);
}
await page.waitForFunction(() => /drawn area/.test(document.querySelector('#key-foot').textContent), null, { timeout: 20000 });
const foot = await text('#key-foot');
const counted = Number(foot.match(/Of the ([\d,.]+) km²/)[1].replace(/,/g, ''));
// The triangle's own area, from its corners on a local flat projection.
const k = (Math.PI / 180) * 6371, c = Math.cos((49.77 * Math.PI) / 180);
const xy = tri.map(([lng, lat]) => [lng * k * c, lat * k]);
const true_ = Math.abs(xy.reduce((s, [x1, y1], i) => s + x1 * xy[(i + 1) % 3][1] - xy[(i + 1) % 3][0] * y1, 0) / 2);
check('a drawn area is counted inside only', Math.abs(counted - true_) / true_ < 0.03, `${counted} km² counted, ${true_.toFixed(0)} km² drawn`);
await page.click('#scope button[data-scope="region"]');

// Two scores: isolate a cell.
await page.click('#presets button:text-is("Value × protection")');
await settle();
await page.click('#bi-grid button[data-cell="8"]');
await settle();
check('a cell can be shown alone', (await page.locator('#bi-grid.isolating').count()) === 1);
await shot('two-scores-isolated');

// Comparing. A copy of the map first, then B changed, then the two swapped.
const num = (s) => Number(s.replace(/[^\d.]/g, ''));
const counted2 = () => page.waitForFunction(() => !document.querySelector('.cmp.loading') && /km²|ha/.test(document.querySelector('#cmp-both').textContent), null, { timeout: 30000 });
const cmp = async () => Object.fromEntries(await Promise.all(['good-a', 'good-b', 'only-a', 'both', 'only-b'].map(async (k) => [k, num(await text(`#cmp-${k}`))])));
await page.click('#presets button:text-is("Strongholds")');
await settle();
const alone = num(await text('#km').then((t) => t.split('km²')[0]));
await page.click('#cmp-btn');
await page.waitForFunction(() => document.querySelector('#map-a canvas'));
await counted2();
const same = await cmp();
check('a copy agrees with itself everywhere', same['only-a'] === 0 && same['only-b'] === 0 && same.both === alone, JSON.stringify(same));
await page.click('#op button[data-op="and"]');
await settle();
await counted2();
const diff = await cmp();
check('changing B leaves A as it was', diff['good-a'] === alone && diff['good-b'] !== alone, JSON.stringify(diff));
check('A only + both is A, B only + both is B', Math.abs(diff['only-a'] + diff.both - diff['good-a']) <= 1.5 && Math.abs(diff['only-b'] + diff.both - diff['good-b']) <= 1.5);
await page.click('#cmp-swap');
await settle();
await counted2();
const swapped = await cmp();
check('swap trades the two', swapped['good-a'] === diff['good-b'] && swapped['good-b'] === diff['good-a'] && swapped['only-a'] === diff['only-b'], JSON.stringify(swapped));
await shot('comparing');
await page.waitForTimeout(400);
const page3 = await context.newPage();
await page3.goto(page.url());
await page3.waitForFunction(() => /km²/.test(document.querySelector('#cmp-both')?.textContent ?? ''), null, { timeout: 60000 });
check('a link opens the comparison', num(await page3.locator('#cmp-good-a').innerText()) === swapped['good-a'] && num(await page3.locator('#cmp-only-b').innerText()) === swapped['only-b']);
await page3.close();
await page.click('#cmp-close');
await settle();
check('closing leaves B on its own map', (await page.locator('#map-a canvas').count()) === 0 && num(await text('#km').then((t) => t.split('km²')[0])) === alone);

// What if. A site drawn on good habitat: something's lost, only near it, and a
// link brings the sketch back.
const sketchAt = async (pts) => {
  const box = await page.locator('#map').boundingBox();
  const at = await page.evaluate((pts) => pts.map((p) => { const q = __sandbox.map.project(p); return [q.x, q.y]; }), pts);
  for (const [x, y] of at) (await page.mouse.click(box.x + x, box.y + y), await page.waitForTimeout(350));
};
const worked = () => page.waitForFunction(() => !document.querySelector('.wi-out.loading') && /\d/.test(document.querySelector('#wi-good-a').textContent), null, { timeout: 30000 });
await page.click('#presets button:text-is("Strongholds")');
await settle();
await page.click('#scope button[data-scope="region"]');
const [lng, lat] = [-122.945, 49.77];
await page.evaluate((c) => __sandbox.map.jumpTo({ center: c, zoom: 12 }), [lng, lat]);
await settle();
await page.click('#whatif summary');
await page.click('#wi-site');
const site = [[lng - 0.012, lat - 0.008], [lng + 0.012, lat - 0.008], [lng + 0.012, lat + 0.008], [lng - 0.012, lat + 0.008]];
await sketchAt([...site, site[0]]);
await worked();
const mean = async (k) => Number(await text(`#wi-mean-${k}`));
check('a site lowers the score where it reaches', (await mean('b')) < (await mean('a')), `${await mean('a')} to ${await mean('b')}, ${await text('#wi-head')}`);
check("a site's size is about right", Math.abs(num(await text('#wi-list .wi-row span')) - 3.08) < 0.15, await text('#wi-list .wi-row span'));
check('it says what it meets of each corridor', (await page.locator('#wi-cross li').count()) > 0, await text('#wi-cross'));
await shot('what-if');
await page.click('#wi-cmp');
await counted2();
const wi = await cmp();
check('before and after: good fit lost, none gained', wi['only-a'] > 0 && wi['only-b'] === 0, JSON.stringify(wi));
await page.click('#cmp-close');
await page.waitForTimeout(600);
const page4 = await context.newPage();
await page4.goto(page.url());
await page4.waitForFunction(() => /\d/.test(document.querySelector('#wi-good-a')?.textContent ?? ''), null, { timeout: 60000 });
check('a link brings the sketch back', (await page4.locator('#wi-head').textContent()) === (await page.locator('#wi-head').textContent()));
await page4.close();
await page.click('#wi-clear');
await settle();
check('clearing it puts the map back', !(await page.locator('#wi-out').isVisible()) && num(await text('#km').then((t) => t.split('km²')[0])) === alone);

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`${which}:`);
for (const r of results) console.log('  ' + r);
console.log(failures ? `${failures} failed` : 'all passed');
await browser.close();
process.exit(failures ? 1 : 0);
