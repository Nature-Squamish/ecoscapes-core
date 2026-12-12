// In short: The map's light and relief, its 3D ground, the satellite picture and night.
/** The Map's page, part 5 of 19: the light, 3D, satellite, day or night.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { firstRoad, state, styled } from './layers';
import * as maplibregl from 'maplibre-gl';
import { type Basemap, setStudyBase } from '../../shared/lib/study-style';
import { type NameKind, keepNames, keptNames, showNames } from '../../shared/lib/map-names';
import { tilting, reliefColours } from '../../shared/lib/terrain';
import { uiMenu } from '../../shared/lib/ui-menu';
import { esc, abs } from '../../shared/lib/save';
import { config, el } from './setup';
import { map, shared } from './address';
import { panes } from './compare';

// ---- The light -------------------------------------------------------------
// Plain version: The sun that lights the hills. Shading goes both under and
// over the layers so the mountains still read through them.
// The relief shades only the ground: under the water, and under every
// layer, which would otherwise lie flat over the mountains. So a second
// shading from the same elevation tiles goes over the layers (under the
// roads), gentle enough that their colours still read -- and shown only
// while a layer is on, so the base map alone is not shaded twice. Both come
// from the elevation already fetched: nothing more to download, and moving
// the light only changes how the same tiles are lit.
//
// Behind the L key, the sun: where it really is over the corridor at a
// time of day and a day of the year, low and warm in the evening, gone
// below the ridges at night, high and pale at midsummer noon. Closed, the
// usual light is back.
/** Every number the light is made of, in one place (tuned with ?sun-light;
 *  colours as hex and a strength, 0 to 1).
 *
 *  With the sun out, the day is a handful of moments, each at a height of
 *  the sun in degrees (0 on the horizon, below it negative) with a look of
 *  its own: its shade, its light, and the last light on the peaks -- lit
 *  above glowLine metres, so as the line climbs the valleys go dark first
 *  and the summits last. Between two moments the look is blended. The
 *  shading goes over the glow, so only faces turned to the sun catch it. */
type Tint = [string, number];
type Moment = { name: string; at: number; shadow: Tint; light: Tint; glow: Tint; glowLine: number };
const SUN = {
  // The usual light over the layers, when the sun is not out.
  usualExaggeration: 0.35,
  usualShadow: ['#020504', 1] as Tint,
  usualLight: ['#d6e8de', 0] as Tint,
  // The sun's, whatever the moment.
  exaggeration: 1,
  /** Over the layers, this much of each: their colours still have to read. */
  overShadow: 1,
  overLight: 0.79,
  /** How many metres below its line the glow fades out over. */
  glowSoft: 500,
  // The day, night to noon; the afternoon runs back through it in reverse.
  // Dark all night; before sunrise the alpenglow on the peaks alone; the
  // sun up, a warm glow on the slopes facing it; then plain shade and white
  // light all day. (Blended in order of height, not of this list.)
  moments: [
    { name: 'Night', at: -8, shadow: ['#040615', 1], light: ['#ff9e52', 0], glow: ['#ff5736', 0], glowLine: 3000 },
    { name: 'Alpenglow', at: -2, shadow: ['#080713', 0.85], light: ['#ff9e52', 0], glow: ['#ff5736', 0.36], glowLine: 2360 },
    { name: 'Sunrise/Sunset', at: 1, shadow: ['#0c0a1c', 0.7], light: ['#ff9e52', 0.35], glow: ['#ff7436', 0.45], glowLine: 2360 },
    { name: 'Golden glow', at: 6, shadow: ['#120e24', 0.7], light: ['#ffa860', 0.3], glow: ['#ff9e52', 0.08], glowLine: 2360 },
    { name: 'Day', at: 16, shadow: ['#000000', 0.88], light: ['#ffffff', 0.2], glow: ['#ff9e52', 0], glowLine: 3000 },
  ] as Moment[],
};
const hexA = ([hex, a]: Tint) => [...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), a];
const usualPaint = () => ({
  'hillshade-method': 'igor',
  'hillshade-exaggeration': SUN.usualExaggeration,
  'hillshade-illumination-direction': 315,
  'hillshade-shadow-color': rgba(hexA(SUN.usualShadow)),
  'hillshade-highlight-color': rgba(hexA(SUN.usualLight)),
  'hillshade-accent-color': rgba([...hexA(SUN.usualShadow).slice(0, 3), SUN.usualShadow[1] / 2]),
}) as const;
/** The shading over the satellite picture, which is flat on its own: stronger
 *  than over a layer, with light on the faces turned to it as well. */
const satellitePaint = () => ({
  'hillshade-method': 'combined',
  'hillshade-exaggeration': 0.68,
  'hillshade-illumination-direction': 315,
  'hillshade-illumination-altitude': 40,
  'hillshade-shadow-color': 'rgba(2, 5, 10, 0.95)',
  'hillshade-highlight-color': 'rgba(255, 244, 222, 0.22)',
  'hillshade-accent-color': 'rgba(0, 0, 0, 0.35)',
});
/** The shading over whatever is on the ground, with the sun away. */
const overPaint = () => (satellite ? satellitePaint() : { ...usualPaint(), 'hillshade-illumination-altitude': 45 });
/** The relief's own paint, as terrain.ts set it, for when the sun goes. */
let reliefPaint: Record<string, unknown> | undefined;
/** A paint property's name, as MapLibre lists them. */
type PaintName = Parameters<typeof map.setPaintProperty>[1];
/** Sets each of a layer's paint properties. */
const setPaint = (id: string, paint: Record<string, unknown>) => {
  for (const [k, v] of Object.entries(paint)) map.setPaintProperty(id, k as PaintName, v as never);
};
export function addLight() {
  if (!map.getSource('relief') || map.getLayer('light')) return;
  reliefPaint = Object.fromEntries(Object.keys(usualPaint()).map((k) => [k, map.getPaintProperty('relief', k as PaintName)]));
  map.addLayer({ id: 'light', type: 'hillshade', source: 'relief', layout: { visibility: 'none' }, paint: usualPaint() }, firstRoad);
  // The last light on the peaks, under the shading: only with the sun out.
  map.addLayer({ id: 'glow', type: 'color-relief', source: 'relief', layout: { visibility: 'none' }, paint: { 'color-relief-color': ['interpolate', ['linear'], ['elevation'], 0, 'rgba(0, 0, 0, 0)', 1, 'rgba(0, 0, 0, 0)'] } }, 'light');
  syncLight();
}
/** Over the layers and the satellite picture only while there are any to
 *  light -- or while the
 *  sun is out, lighting its glow on the peaks as well. */
export function syncLight() {
  if (!map.getLayer('light')) return;
  const sun = !document.getElementById('sun-bar')!.hidden;
  const any = sun || satellite || config.layers.some((l) => state.get(l.id)?.on);
  map.setLayoutProperty('light', 'visibility', any ? 'visible' : 'none');
  map.setLayoutProperty('glow', 'visibility', sun ? 'visible' : 'none');
  lightChanged?.();
}
/** Told whenever the light changes, for the compare's maps to follow it. */
export let lightChanged: (() => void) | null = null;
/** Where the layers go when nothing of theirs is above them: under the
 *  light, and under the glow that light shades. */
export const underLight = () => (map.getLayer('glow') ? 'glow' : map.getLayer('light') ? 'light' : firstRoad);

/** Where the corridor's sun lights it from. */
const SUN_AT = { lat: 49.9, lng: -123.1 };
/** The sun's height above the horizon and its bearing from north, in
 *  degrees, at a moment (the usual low-precision formulas, as SunCalc). */
const sunAt = (when: Date) => {
  const rad = Math.PI / 180;
  const d = when.getTime() / 86400000 - 10957.5;
  const M = rad * (357.5291 + 0.98560028 * d);
  const L = M + rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + rad * 102.9372 + Math.PI;
  const e = rad * 23.4397;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
  const phi = rad * SUN_AT.lat;
  const H = rad * (280.16 + 360.9856235 * d) + rad * SUN_AT.lng - ra;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return { alt: alt / rad, az: (az / rad + 180) % 360 };
};
/** Clock time in the corridor (Pacific, with its summer hour) as a moment. */
const pacificOffset = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', timeZoneName: 'shortOffset' });
const pacific = (day: number, minutes: number) => {
  const year = new Date().getFullYear();
  const noonUtc = new Date(Date.UTC(year, 0, 1 + day, 20));
  const off = pacificOffset
    .formatToParts(noonUtc)
    .find((p) => p.type === 'timeZoneName')!.value;
  const hours = Number(off.replace('GMT', '')) || -8;
  return new Date(Date.UTC(year, 0, 1 + day) + (minutes - hours * 60) * 60000);
};
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const rgba = ([r, g, b, a]: number[]) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(3)})`;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The look with the sun this high, morning or evening alike: the two
 *  moments either side of it, blended; before the first or past the last,
 *  that one as it is. */
const lookIn = (moments: Moment[], alt: number) => {
  const ms = [...moments].sort((a, b) => a.at - b.at);
  const i = ms.findIndex((m) => m.at > alt);
  const [a, b] = i === -1 ? [ms.at(-1)!, ms.at(-1)!] : i === 0 ? [ms[0], ms[0]] : [ms[i - 1], ms[i]];
  const t = a === b ? 0 : smooth(a.at, b.at, alt);
  return {
    shadow: mix(hexA(a.shadow), hexA(b.shadow), t),
    light: mix(hexA(a.light), hexA(b.light), t),
    glow: mix(hexA(a.glow), hexA(b.glow), t),
    glowLine: a.glowLine + (b.glowLine - a.glowLine) * t,
  };
};
const lookAt = (alt: number) => lookIn(SUN.moments, alt);
/** How the ground is lit with the sun this high. Lit as a surface is lit
 *  ('basic'): ground turned from the sun, or all of it once the sun is
 *  down, goes into shade. */
const sunLook = (alt: number, az: number, over: boolean) => {
  const { shadow, light } = lookAt(alt);
  // Over the layers, lighter: the colours of a layer still have to read.
  if (over) (shadow[3] *= SUN.overShadow), (light[3] *= SUN.overLight);
  // Lit from the sun's side only while it lights anything: from the first
  // moment after Night down to Night, the shaping fades out, so the night
  // is evenly dark rather than lit from wherever the sun has got to below
  // the horizon.
  const ms = [...SUN.moments].sort((x, y) => x.at - y.at);
  const lit = ms.length > 1 ? smooth(ms[0].at, ms[1].at, alt) : 1;
  return {
    'hillshade-method': 'basic',
    'hillshade-exaggeration': SUN.exaggeration * lit,
    'hillshade-illumination-anchor': 'map',
    'hillshade-illumination-altitude': Math.max(alt, 0),
    'hillshade-shadow-color': rgba(shadow),
    'hillshade-highlight-color': rgba(light),
    'hillshade-accent-color': 'rgba(0, 0, 0, 0)',
  };
};
/** Told where the sun is each time the light moves (the tuning panel). */
let sunChanged: ((alt: number, az: number) => void) | undefined;
const sunBar = document.getElementById('sun-bar')!;
const sunHour = sunBar.querySelector<HTMLInputElement>('.sun-hour')!;
const sunDate = sunBar.querySelector<HTMLInputElement>('.sun-date')!;
const sunTime = sunBar.querySelector<HTMLElement>('.sun-time')!;
const sunDay = sunBar.querySelector<HTMLElement>('.sun-day')!;
const dayName = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
let dayShown = NaN;
function lightBySun() {
  const day = Number(sunDate.value);
  const minutes = Number(sunHour.value);
  const when = pacific(day, minutes);
  const { alt, az } = sunAt(when);
  const whole = Math.floor(minutes);
  sunTime.textContent = `${Math.floor(whole / 60) % 12 || 12}:${String(whole % 60).padStart(2, '0')} ${whole < 720 ? 'am' : 'pm'}`;
  if (day !== dayShown) {
    dayShown = day;
    sunDay.textContent = dayName.format(new Date(Date.UTC(2001, 0, 1 + day)));
  }
  for (const [id, over] of [['relief', false], ['light', true]] as const) {
    if (!map.getLayer(id)) continue;
    const paint = { ...sunLook(alt, az, over), 'hillshade-illumination-direction': az };
    setPaint(id, paint);
  }
  if (map.getLayer('glow')) {
    const { glow, glowLine } = lookAt(alt);
    map.setPaintProperty('glow', 'color-relief-color', [
      'interpolate', ['linear'], ['elevation'],
      glowLine - Math.max(1, SUN.glowSoft), rgba([...glow.slice(0, 3), 0]),
      glowLine, rgba(glow),
    ]);
  }
  sunChanged?.(alt, az);
  lightChanged?.();
}
function openSun(open: boolean) {
  sunBar.hidden = !open;
  if (!open) playSun(false);
  syncLight();
  if (open) {
    // Opened on now: today, at this time in the corridor.
    if (!sunHour.dataset.set) {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', month: 'numeric', day: 'numeric' })
          .formatToParts(new Date())
          .map((p) => [p.type, Number(p.value)]),
      );
      const start = Date.UTC(2001, 0, 1);
      sunDate.value = String(Math.round((Date.UTC(2001, parts.month - 1, parts.day) - start) / 86400000));
      sunHour.value = String(parts.hour * 60 + parts.minute);
      sunHour.dataset.set = '1';
    }
    lightBySun();
    return;
  }
  // Back to the usual light.
  const usual = { 'hillshade-illumination-anchor': 'viewport', 'hillshade-illumination-altitude': 45 };
  if (map.getLayer('relief') && reliefPaint) setPaint('relief', { ...reliefPaint, ...usual });
  if (map.getLayer('light')) setPaint('light', { ...usual, ...overPaint() });
  lightChanged?.();
}
// Played: the day goes by, round through midnight on the same date, at
// SUN_PACE minutes a second times the speed chosen.
const SUN_PACE = 20;
const SUN_SPEEDS = [1, 2, 4, 8, 16];
const sunPlay = sunBar.querySelector<HTMLButtonElement>('.sun-play')!;
const sunSpeed = sunBar.querySelector<HTMLButtonElement>('.sun-speed')!;
let speed = 1;
let playFrame = 0;
function playSun(on: boolean) {
  cancelAnimationFrame(playFrame);
  sunPlay.setAttribute('aria-pressed', String(on));
  sunPlay.setAttribute('aria-label', on ? 'Pause the day' : 'Play the day');
  if (!on) return;
  let last = performance.now();
  const step = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    sunHour.value = String((Number(sunHour.value) + dt * SUN_PACE * speed) % 1440);
    lightBySun();
    playFrame = requestAnimationFrame(step);
  };
  playFrame = requestAnimationFrame(step);
}
sunPlay.addEventListener('click', () => playSun(sunPlay.getAttribute('aria-pressed') !== 'true'));
sunSpeed.addEventListener('click', () => {
  speed = SUN_SPEEDS[(SUN_SPEEDS.indexOf(speed) + 1) % SUN_SPEEDS.length];
  sunSpeed.textContent = `×${speed}`;
});
// Moved by hand, it stops.
sunHour.addEventListener('input', (e) => {
  if (e.isTrusted) playSun(false);
  lightBySun();
});
sunDate.addEventListener('input', lightBySun);
sunBar.querySelector('.sun-close')!.addEventListener('click', () => openSun(false));
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input:not([type="range"]), textarea, select, [contenteditable]')) return;
  if ((e.key === 'l' || e.key === 'L') && !e.repeat) openSun(!!sunBar.hidden);
  else if (e.key === 'Escape' && !sunBar.hidden) openSun(false);
});
// T: everything pinned to the map put away, and back -- the dots, the pins
// and the names. (U, the menu of what shows, is below.)
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input:not([type="range"]), textarea, select, [contenteditable]')) return;
  if ((e.key === 't' || e.key === 'T') && !e.repeat) {
    namesOn = !el.closest('.map-page')!.classList.toggle('markers-off');
    showTowns();
  }
});

// U: a menu of what shows on the screen, part by part (shared/lib/ui-menu.ts).
// The map itself, and the compare's cut through it, always stay.
{
  const named = '.map, .cmp, .info, .map-side, .brand, .animal-btn, .foot-left, .legend, .ts-bar, .sun-bar, .cmp-bar, .toast';
  uiMenu({
    root: document.querySelector<HTMLElement>('.map-page')!,
    rootSel: '.map-page',
    storeKey: 'ecoscapes:ui-hidden:map',
    parts: [
      { key: 'side', label: 'Control buttons', sel: '.map-page > .map-side' },
      { key: 'brand', label: 'Logo', sel: '.map-page > .brand' },
      { key: 'bear', label: 'Bear button', sel: '.map-page > .animal-btn' },
      { key: 'foot', label: 'Keys and credits buttons', sel: '.map-page > .foot-left' },
      { key: 'legend', label: 'Legend', sel: '.map-page > .legend' },
      { key: 'bars', label: 'Timeline, light and compare bars', sel: '.map-page > :is(.ts-bar, .sun-bar, .cmp-bar)' },
      { key: 'cmp', label: 'Compare handles', sel: '.cmp-circle-tag, .cmp-size, .cmp-dial, .cmp-nodes, .cmp-slices, .cmp-knob, .cmp-tag' },
      { key: 'toast', label: 'Messages', sel: '.map-page > .toast' },
      { key: 'panels', label: 'Other panels (sheets, network, web…)', sel: `.map-page > :not(${named})` },
      // T's switch: the tick and the key stay in step.
      {
        key: 'markers', label: 'Pins, dots and names',
        get: () => !document.querySelector('.map-page')!.classList.contains('markers-off'),
        set: (on) => {
          namesOn = !!on;
          document.querySelector('.map-page')!.classList.toggle('markers-off', !on);
          showTowns();
        },
      },
    ],
  });
}

// ?sun-light: a panel to tune the light by eye and copy out to hardcode.
// Pick a moment and the clock goes to it (this evening's, on the day set),
// so what you change is what you see. Kept in this browser between reloads.
if (new URLSearchParams(location.search).has('sun-light')) {
  const KEPT = 'sun-light-3';
  try {
    Object.assign(SUN, JSON.parse(localStorage.getItem(KEPT) ?? '{}'));
  } catch {}
  const panel = document.createElement('div');
  panel.className = 'sun-debug';
  el.parentElement!.append(panel);
  let pick = SUN.moments.findIndex((m) => m.name === 'Sunrise/Sunset');
  if (pick < 0) pick = 0;
  const tint = (path: string, [hex, a]: Tint) =>
    `<input type="color" data-p="${path}" data-i="0" value="${hex}" /><input type="range" min="0" max="1" step="0.01" data-p="${path}" data-i="1" value="${a}" /><output>${a}</output>`;
  const num = (path: string, v: number, min: number, max: number, step: number) =>
    `<input class="wide" type="range" min="${min}" max="${max}" step="${step}" data-p="${path}" value="${v}" /><output>${v}</output>`;
  const row = (label: string, input: string) => `<label><span>${label}</span>${input}</label>`;
  /** The minute of the day, on the day set, the sun is at this height, in
   *  the half of the day the clock is in -- coming up in the morning, going
   *  down in the evening; at noon if it never climbs so high. */
  const minuteFor = (at: number) => {
    const day = Number(sunDate.value);
    const alts = Array.from({ length: 1440 }, (_, m) => sunAt(pacific(day, m)).alt);
    const noon = alts.indexOf(Math.max(...alts));
    if (at >= alts[noon]) return noon;
    if (Number(sunHour.value) < noon) {
      for (let m = noon; m >= 0; m--) if (alts[m] <= at) return Math.min(noon, m + 1);
      return 0;
    }
    for (let m = noon; m < 1440; m++) if (alts[m] <= at) return m;
    return 1439;
  };
  const goTo = () => {
    playSun(false);
    sunHour.value = String(minuteFor(SUN.moments[pick].at));
    lightBySun();
  };
  const draw = () => {
    const m = SUN.moments[pick];
    const path = `moments.${pick}`;
    panel.innerHTML =
      `<b>Sun light</b><p class="sun-debug-now"></p>` +
      `<h4>Applied now</h4><div class="sun-debug-live"></div>` +
      `<h4>Moments</h4>` +
      `<div class="sun-debug-tabs">${SUN.moments.map((x, i) => `<button type="button" data-pick="${i}" aria-pressed="${i === pick}">${esc(x.name)}</button>`).join('')}</div>` +
      `<h4>Edit: ${esc(m.name)}</h4>` +
      row('Sun height °', num(`${path}.at`, m.at, -18, 70, 0.5)) +
      row('Shade', tint(`${path}.shadow`, m.shadow)) +
      row('Light', tint(`${path}.light`, m.light)) +
      row('Peak glow', tint(`${path}.glow`, m.glow)) +
      row('Glow above m', num(`${path}.glowLine`, m.glowLine, 0, 3000, 10)) +
      `<h4>Every moment</h4>` +
      row('Relief strength', num('exaggeration', SUN.exaggeration, 0, 1, 0.01)) +
      row('Shade on layers', num('overShadow', SUN.overShadow, 0, 1, 0.01)) +
      row('Light on layers', num('overLight', SUN.overLight, 0, 1, 0.01)) +
      row('Glow fade m', num('glowSoft', SUN.glowSoft, 1, 1000, 10)) +
      `<h4>Sun off (press L)</h4>` +
      row('Relief strength', num('usualExaggeration', SUN.usualExaggeration, 0, 1, 0.01)) +
      row('Shade', tint('usualShadow', SUN.usualShadow)) +
      row('Light', tint('usualLight', SUN.usualLight)) +
      `<div class="sun-debug-foot"><button type="button" data-copy>Copy</button><button type="button" data-reset>Reset</button></div><textarea readonly rows="5"></textarea>`;
    show();
    const { alt, az } = sunAt(pacific(Number(sunDate.value), Number(sunHour.value)));
    sunChanged?.(alt, az);
  };
  const show = () => (panel.querySelector('textarea')!.value = `const SUN = ${JSON.stringify(SUN, null, 2)};`);
  // Where the sun is now, and which moments it is between.
  // What the light is right now, as the clock moves: the sun, the moments
  // it is blended from and how much of each (on their buttons too), and
  // the blended settings themselves.
  sunChanged = (alt, az) => {
    const now = panel.querySelector('.sun-debug-now');
    const live = panel.querySelector('.sun-debug-live');
    if (!now || !live) return;
    const ms = [...SUN.moments].sort((a, b) => a.at - b.at);
    const i = ms.findIndex((m) => m.at > alt);
    const [a, b] = i === -1 ? [ms.at(-1)!, ms.at(-1)!] : i === 0 ? [ms[0], ms[0]] : [ms[i - 1], ms[i]];
    const t = a === b ? 0 : smooth(a.at, b.at, alt);
    const share = new Map<Moment, number>([[a, 1 - t]]);
    if (b !== a) share.set(b, t);
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    const mixText = [...share].filter(([, x]) => x >= 0.005).map(([m, x]) => `${pct(x)} ${esc(m.name)}`).join(' + ');
    now.textContent = `Sun ${alt.toFixed(1)}° (${az < 180 ? 'morning' : 'afternoon'})`;
    const look = lookAt(alt);
    const hex = (c: number[]) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    const tintRow = (label: string, c: number[]) =>
      `<div class="sun-debug-val"><span>${label}</span><i style="background:${hex(c)}"></i><code>${hex(c)}</code><output>${c[3].toFixed(2)}</output></div>`;
    live.innerHTML =
      `<p>${mixText}</p>` +
      tintRow('Shade', look.shadow) +
      tintRow('Light', look.light) +
      tintRow('Peak glow', look.glow) +
      `<div class="sun-debug-val"><span>Glow above m</span><i></i><code></code><output>${Math.round(look.glowLine)}</output></div>`;
    panel.querySelectorAll<HTMLElement>('[data-pick]').forEach((el) => {
      const x = share.get(SUN.moments[Number(el.dataset.pick)]) ?? 0;
      el.style.setProperty('--share', String(x));
      el.dataset.share = x >= 0.005 ? pct(x) : '';
    });
  };
  const apply = () => {
    try {
      localStorage.setItem(KEPT, JSON.stringify(SUN));
    } catch {}
    show();
    if (!sunBar.hidden) lightBySun();
    else if (map.getLayer('light')) setPaint('light', overPaint());
  };
  panel.addEventListener('input', (e) => {
    const i = e.target as HTMLInputElement;
    if (!i.dataset.p) return;
    const keys = i.dataset.p.split('.');
    const last = keys.pop()!;
    const owner = keys.reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, SUN as unknown as Record<string, unknown>);
    const v = i.type === 'color' ? i.value : Number(i.value);
    if (i.dataset.i) (owner[last] as (string | number)[])[Number(i.dataset.i)] = v;
    else owner[last] = v;
    const o = i.parentElement!.querySelector('output');
    if (o && i.type === 'range' && (!i.dataset.i || i.dataset.i === '1')) o.textContent = i.value;
    apply();
    // A moment moved to another height: the clock follows it.
    if (last === 'at') goTo();
  });
  panel.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const p = t.closest<HTMLElement>('[data-pick]');
    if (p) {
      pick = Number(p.dataset.pick);
      draw();
      if (sunBar.hidden) openSun(true);
      goTo();
    } else if (t.closest('[data-copy]')) {
      show();
      const out = panel.querySelector('textarea')!;
      navigator.clipboard?.writeText(out.value).catch(() => {});
      out.select();
    } else if (t.closest('[data-reset]')) {
      try {
        localStorage.removeItem(KEPT);
      } catch {}
      location.reload();
    }
  });
  draw();
  const start = () => (openSun(true), goTo());
  if (map.loaded()) start();
  else map.once('load', start);
}

// ---- 3D ----------------------------------------------------------------
// Plain version: Tilt the map and the ground rises.
// Tilted by hand or by the button, the ground rises into 3D; level again,
// it is flat and north-up (terrain.ts).
export const ground = tilting(map, abs(config.terrain), document.getElementById('three-d')!, document.getElementById('tilt')!);

// ---- Satellite ---------------------------------------------------------
// Plain version: A button for the ground as it looks from space, in place of
// the drawn base map; tilted into 3D it lies over the mountains' shape.
// Two pictures, each where it's best, faded one into the other as you zoom:
// Sentinel-2 cloudless (EOX) for the region -- a whole year of Copernicus
// pictures with the clouds taken out, one even colour across the corridor,
// but 10 m to a pixel, so soft up close -- and Esri World Imagery close in,
// under a metre to a pixel but a patchwork of flights and seasons that
// shows its seams from further out. Over the base map's water and land (it
// has its own), under the layers, the light and the roads and towns. Off,
// both are taken away entirely, so they aren't fetched or credited.
const SATELLITE = [
  {
    id: 'satellite-region',
    tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'],
    maxzoom: 14,
    attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless 2024</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2024)',
    // Shown until close in, then gone (the close one is over it by then).
    opacity: ['interpolate', ['linear'], ['zoom'], 13.5, 1, 14.5, 0],
    // The forest lifted out of black, the snow held back from glare.
    paint: { 'raster-brightness-min': 0.12, 'raster-brightness-max': 0.96, 'raster-contrast': -0.05, 'raster-saturation': 0.2 },
  },
  {
    id: 'satellite-close',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    maxzoom: 18,
    minzoom: 12,
    attribution: 'Imagery © <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics, and the GIS User Community',
    opacity: ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.5, 1],
    paint: { 'raster-contrast': 0.08, 'raster-saturation': 0.1, 'raster-brightness-min': 0.03 },
  },
] as const;
let satellite = false;
/** Which names are on (the Map view's ticks, remembered), and whether any are
 *  shown at all (T, which puts them all away and back). */
const names = keptNames();
let namesOn = true;
const showTowns = () => {
  if (!styled) return;
  const on = namesOn ? names : (Object.fromEntries(Object.keys(names).map((k) => [k, false])) as typeof names);
  showNames(map, on, base === 'ecoscapes-light');
};
const putSatellite = () => {
  if (!styled) return;
  showTowns();
  // The shading that gives the picture its shape (the sun's own, if it is out).
  if (map.getLayer('light') && sunBar.hidden) setPaint('light', overPaint());
  syncLight();
  for (const l of SATELLITE) {
    if (!satellite) {
      if (map.getLayer(l.id)) map.removeLayer(l.id);
      if (map.getSource(l.id)) map.removeSource(l.id);
      continue;
    }
    if (map.getLayer(l.id)) continue;
    map.addSource(l.id, { type: 'raster', tiles: [...l.tiles], tileSize: 256, maxzoom: l.maxzoom, attribution: l.attribution });
    // Just over the water: the layer after it in the order.
    const order = map.getLayersOrder();
    const over = order[order.indexOf('water') + 1];
    map.addLayer(
      {
        id: l.id,
        type: 'raster',
        source: l.id,
        ...('minzoom' in l ? { minzoom: l.minzoom } : {}),
        paint: { 'raster-fade-duration': 200, 'raster-opacity': l.opacity as unknown as number, ...l.paint },
      },
      over,
    );
  }
};
// Pressed while the map was still loading: put on once it has.
map.on('load', putSatellite);

// ---- Day or night ----------------------------------------------------------
// The ground dark or light, as on Home: the map and the compare's maps
// together, the layers over it as they are. The new ground faded in over
// a picture of the old.
export let base: Basemap = 'ecoscapes-dark';
const dress = (m: maplibregl.Map) => setStudyBase(m, { basemap: abs(config.basemap), glyphs: abs(config.glyphs), limit: config.limit }, base);
function fadeTo(m: maplibregl.Map) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || m.isMoving()) return dress(m);
  const canvas = m.getCanvas();
  m.once('render', () => {
    // Copied as it stands, GPU to GPU, rather than made into a PNG: that
    // froze the page for a few hundred ms at a big screen's size.
    const was = document.createElement('canvas');
    was.className = 'base-fade';
    was.width = canvas.width;
    was.height = canvas.height;
    was.getContext('2d')?.drawImage(canvas, 0, 0);
    canvas.after(was);
    dress(m);
    m.once('idle', () => {
      requestAnimationFrame(() => was.classList.add('gone'));
      setTimeout(() => {
        was.remove();
        was.width = was.height = 0;
      }, 900);
    });
  });
  m.triggerRepaint();
}
function putBase() {
  const light = base === 'ecoscapes-light';
  if (!styled) return;
  // The relief's own shading, for when the sun goes, to match; the sun's,
  // if it is out, put back over the ground's.
  if (reliefPaint) reliefPaint = { ...reliefPaint, ...reliefColours(light) };
  map.once('style.load', () => {
    if (!sunBar.hidden) lightBySun();
    // The names in the new ground's colours.
    showTowns();
    lightChanged?.();
  });
  fadeTo(map);
  for (const p of panes) if (p.map && p.styled) dress(p.map);
}

// ---- Map view ---------------------------------------------------------------
// Plain version: The panel that opens beside its button: the ground (dark,
// light or satellite) and which names are written on it.
const viewBtn = document.getElementById('view-btn')!;
const viewMenu = document.getElementById('view-menu')!;
const grounds = [...viewMenu.querySelectorAll<HTMLButtonElement>('[data-ground]')];
const ticks = [...viewMenu.querySelectorAll<HTMLInputElement>('input[data-names]')];
const groundNow = () => (satellite ? 'satellite' : base === 'ecoscapes-light' ? 'light' : 'dark');
const markView = () => {
  for (const b of grounds) b.setAttribute('aria-pressed', String(b.dataset.ground === groundNow()));
  for (const t of ticks) t.checked = namesOn && names[t.dataset.names as NameKind];
};
const showView = (open: boolean) => {
  viewMenu.hidden = !open;
  viewBtn.setAttribute('aria-expanded', String(open));
  if (open) markView();
};
viewBtn.addEventListener('click', () => showView(!!viewMenu.hidden));
document.addEventListener('click', (e) => {
  // The tour's own buttons don't count: it opens the panel to show it.
  if (!viewMenu.hidden && !(e.target as Element).closest?.('#view-wrap, .help-tour')) showView(false);
});
document.addEventListener('keydown', (e) => e.key === 'Escape' && !viewMenu.hidden && showView(false));
for (const b of grounds)
  b.addEventListener('click', () => {
    const want = b.dataset.ground!;
    if (want === groundNow()) return;
    satellite = want === 'satellite';
    putSatellite();
    // The satellite keeps whichever of the two grounds is under it.
    const next: Basemap = want === 'light' ? 'ecoscapes-light' : want === 'dark' ? 'ecoscapes-dark' : base;
    if (next !== base) {
      base = next;
      putBase();
    }
    markView();
  });
for (const t of ticks)
  t.addEventListener('change', () => {
    // Ticked while T had them all away: back, with just what is ticked now.
    if (!namesOn) {
      namesOn = true;
      el.closest('.map-page')!.classList.remove('markers-off');
    }
    names[t.dataset.names as NameKind] = t.checked;
    keepNames(names);
    showTowns();
    markView();
  });
markView();
map.on('load', showTowns);
map.on('load', () => base !== 'ecoscapes-dark' && putBase());
// A shared view's turn and tilt, once the map is there to raise the ground.
if (shared.view && (shared.view.bearing || shared.view.pitch)) {
  const { bearing, pitch } = shared.view;
  map.once('load', () => map.jumpTo({ bearing, pitch }));
}

// Set from other modules (an import can be read, not written to).
export const setLightChanged = (v: typeof lightChanged) => (lightChanged = v);
