// In short: Playing a layer through its years.
/** The Map's page, part 7 of 19: a layer through its years.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './lens';
import * as maplibregl from 'maplibre-gl';
import { snapOpacity, whenDrawn, fadeOpacity, FADE } from '../lib/lens';
import { tileUrl } from './colours';

// ---- Through time --------------------------------------------------------
// Plain version: Layers that have a map for each year, and the player that
// steps through those years.
/** A layer's years: the same map made once a year, one file each
 *  (the layer build). `src` has `{year}` where the year goes. */
export type Series = {
  /** The layer on the map it is the counterpart of. */
  layer: string;
  name: string;
  src: string;
  years: number[];
  resampling: 'nearest' | 'linear';
  legend: { colour: string; label: string }[];
  /** Its files hold places in its own legend, not the layer's values. */
  index: boolean;
  /** The legend's line for a year, `{year}` where the year goes. */
  about: string;
};

/** How long the player must rest before the map follows a jump to a year
 *  whose tiles are not in yet: a year already loaded is shown at once. */
const YEAR_REST = 160;
/** How long one year takes to fade into the next, in ms: long enough to
 *  read as a change rather than a flicker, well inside a year's turn when
 *  playing (YEAR_STEP). */
export const YEAR_FADE = 350;
/** Playing: the least time a year stays up, in ms. A year whose tiles are
 *  slow to come stays up longer -- the next one is only faded in once drawn. */
const YEAR_STEP = 1100;
/** Playing: the fade from one year to the next, most of its turn. */
const PLAY_FADE = 1000;

/** A layer seen through time: switched on from its legend entry, its one map
 *  swapped for a year of its series, and the story's player along the foot of
 *  the map -- a stretch for each year, to jump to one or play them all.
 *
 *  Like the lens it holds three years at most: the one showing and the one
 *  either side, those two drawn clear so their tiles are already in when the
 *  player moves on to them. A new year comes in over the old once its tiles
 *  are drawn -- at once for those, a quick fade -- and the old goes under
 *  it: never a blank. The year's name, legend and where-you-are change with
 *  the picture, not before it; the stretches fill as the years go by, the
 *  year dimmed until the map has caught up.
 *
 *  The years sit in the stack where the layer's own map does, under it, and
 *  that map is hidden while they show. The page tells it when layers change
 *  (`sync`) and when a layer's opacity does (`opacity`). */
export function timeSeries(
  map: maplibregl.Map,
  opts: {
    root: HTMLElement;
    series: Series[];
    abs: (p: string) => string;
    /** The layer's own opacity, which its years follow. */
    opacityOf: (layer: string) => number;
    /** Told when a series starts or stops, and each time the year moves;
     *  when it stops, whether it was closed by hand or its layer went. */
    onChange: (ended?: 'closed' | 'dropped') => void;
  },
) {
  const { root, series, abs, opacityOf, onChange } = opts;
  const yearEl = root.querySelector<HTMLElement>('.ts-year')!;
  const nameEl = root.querySelector<HTMLElement>('.ts-name')!;
  const play = root.querySelector<HTMLButtonElement>('.ts-play')!;
  const close = root.querySelector<HTMLButtonElement>('.ts-close')!;
  const segs = root.querySelector<HTMLElement>('.ts-segs')!;

  let active: Series | null = null;
  let index = 0;
  let shown: number | undefined;
  /** The years' buttons, one a stretch, built as a series starts. */
  let buttons: HTMLButtonElement[] = [];
  /** Years fading out under the one that replaced them, kept until gone. */
  const leaving = new Set<number>();
  let playing = false;
  let playTimer = 0;
  let restTimer = 0;

  const idOf = (s: Series, year: number) => `${s.layer}@${year}`;
  const year = () => active!.years[index];
  /** One year into the next at an even rate, with the picture as solid all
   *  the way as either alone. Faded one over the other, two see-through layers add up: the
   *  base map dims mid-way, and brightens with a jump as the old one goes.
   *  So each frame the old is set to what, under the new, still makes the
   *  layer's own opacity o: over b the new at a covers a + b(1 - a) = o,
   *  so b = (o - a) / (1 - a). At or near full strength that would hold the
   *  old solid to the last frame and pop it out, so o is reckoned as 0.9 at
   *  most there. A later fade of either layer stops this one. */
  const fadeRun = new Map<string, number>();
  let fadeTurn = 0;
  const crossfade = (inId: string, outId: string | null, target: () => number, done?: () => void) => {
    const turn = ++fadeTurn;
    for (const id of [inId, outId]) if (id && map.getLayer(id)) (map.setPaintProperty(id, 'raster-opacity-transition', { duration: 0, delay: 0 }), fadeRun.set(id, turn));
    const t0 = performance.now();
    // Playing, each year flows into the next; a year asked for is answered quickly.
    const long = playing ? PLAY_FADE : YEAR_FADE;
    const step = (now: number) => {
      if (fadeRun.get(inId) !== turn) return;
      const t = Math.min(1, (now - t0) / long);
      // Read each frame: a year asked for mid-fade is followed, not undone.
      const o = target();
      const a = o * t;
      const b = (o * (1 - t)) / (1 - Math.min(o, 0.9) * t);
      if (map.getLayer(inId)) map.setPaintProperty(inId, 'raster-opacity', a);
      if (outId && fadeRun.get(outId) === turn && map.getLayer(outId)) map.setPaintProperty(outId, 'raster-opacity', b);
      if (t < 1) requestAnimationFrame(step);
      else done?.();
    };
    requestAnimationFrame(step);
  };
  /** A year's tiles all in for the view: it can be shown now. */
  const ready = (id: string) => !!map.getLayer(id) && map.isSourceLoaded(id);

  /** The years it should hold -- the one showing and two either side, so a
   *  scrub or a play finds its next years already drawn -- the rest let go;
   *  then the year showing faded in, if it is not already. */
  const load = (done?: () => void) => {
    const s = active;
    // Settled either way: a goTo waiting on it (a recording) mustn't wait for ever.
    if (!s || !map.getLayer(s.layer)) return done?.();
    const want = s.years[index];
    const keep = new Set([index - 2, index - 1, index, index + 1, index + 2].filter((i) => i >= 0 && i < s.years.length).map((i) => s.years[i]));
    if (shown !== undefined) keep.add(shown);
    for (const y of leaving) keep.add(y);
    for (const y of s.years) {
      const id = idOf(s, y);
      const there = !!map.getLayer(id);
      if (keep.has(y) && !there) {
        map.addSource(id, { type: 'raster', url: tileUrl(s.layer, s.src.replace('{year}', String(y)), true), tileSize: 256 });
        map.addLayer(
          { id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-resampling': s.resampling, 'raster-fade-duration': 0 } },
          s.layer,
        );
      } else if (!keep.has(y) && there) {
        map.removeLayer(id);
        map.removeSource(id);
      }
    }
    if (want === shown) return done?.();
    const on = idOf(s, want);
    const land = () => {
      // Moved on again, or put away, before its tiles were in.
      if (active !== s || s.years[index] !== want) return done?.();
      // To the top of the years first, so it fades in over the one showing
      // (not under it, then that one cut away -- the flash).
      map.moveLayer(on, s.layer);
      if (shown !== undefined) {
        // Crossed over from the one showing, kept till the new one is in.
        const old = shown;
        leaving.add(old);
        crossfade(on, idOf(s, old), () => opacityOf(s.layer), () => {
          leaving.delete(old);
          if (active !== s || old === shown) return;
          if (map.getLayer(idOf(s, old))) snapOpacity(map, idOf(s, old), 0);
          load();
        });
      } else {
        // The first year, over the layer's own map, which goes under it.
        crossfade(on, s.layer, () => opacityOf(s.layer));
      }
      shown = want;
      landed();
      load();
      done?.();
    };
    if (ready(on)) land();
    else whenDrawn(map, land);
  };

  /** The stretches: the years gone by filled, the one going to lit -- and,
   *  playing, the one showing filling over the time it holds. */
  const aim = () => {
    const at = year();
    buttons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === index));
      b.classList.toggle('past', active!.years[i] < at);
      b.classList.remove('run');
    });
    root.classList.toggle('playing', playing);
    root.classList.toggle('ts-pending', at !== shown);
  };
  /** ...and the year's words, once the map shows it. */
  const landed = () => {
    yearEl.textContent = String(shown);
    root.classList.toggle('ts-pending', year() !== shown);
    // Playing, the year's stretch fills over what it has left to hold.
    if (playing) {
      const b = buttons[index];
      if (b) {
        b.classList.remove('run');
        void b.offsetWidth; // so the fill starts over
        b.style.setProperty('--hold', `${Math.max(120, YEAR_STEP - (performance.now() - tickStart))}ms`);
        b.classList.add('run');
      }
    }
    onChange();
  };

  /** Which press of Play this is: one stopped while a year loads doesn't go on beside the next. */
  let run = 0;
  /** When this turn's year was asked for: its fill runs over what it has left. */
  let tickStart = 0;
  const stopPlaying = () => {
    playing = false;
    run++;
    clearTimeout(playTimer);
    play.setAttribute('aria-pressed', 'false');
    play.setAttribute('aria-label', 'Play the years');
    root.classList.remove('playing');
    segs.querySelector('.run')?.classList.remove('run');
  };
  const tick = () => {
    if (!playing || !active) return;
    const started = performance.now(), mine = run;
    tickStart = started;
    index = index + 1 >= active.years.length ? 0 : index + 1;
    aim();
    load(() => {
      if (mine === run) playTimer = window.setTimeout(tick, Math.max(0, YEAR_STEP - (performance.now() - started)));
    });
  };

  const start = (s: Series) => {
    if (active) stop('closed');
    active = s;
    index = 0;
    shown = undefined;
    root.hidden = false;
    nameEl.textContent = / over time$/i.test(s.name) ? s.name : `${s.name} over time`;
    yearEl.textContent = String(year());
    segs.innerHTML = s.years.map((y) => `<button type="button" data-year="${y}"><i></i>${y}</button>`).join('');
    buttons = [...segs.querySelectorAll<HTMLButtonElement>('[data-year]')];
    segs.classList.toggle('many', s.years.length > 12);
    aim();
    onChange();
    load();
  };

  function stop(why: 'closed' | 'dropped') {
    const s = active;
    if (!s) return;
    stopPlaying();
    clearTimeout(restTimer);
    active = null;
    shown = undefined;
    leaving.clear();
    root.hidden = true;
    // The layer's own map back first, the years taken away under it after.
    if (map.getLayer(s.layer)) fadeOpacity(map, s.layer, opacityOf(s.layer));
    setTimeout(() => {
      for (const y of s.years) {
        const id = idOf(s, y);
        if (active === s) return;
        if (map.getLayer(id)) {
          map.removeLayer(id);
          map.removeSource(id);
        }
      }
    }, FADE);
    onChange(why);
  }

  segs.addEventListener('click', (e) => {
    if (!active) return;
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-year]');
    if (!b) return;
    stopPlaying();
    const i = active.years.indexOf(Number(b.dataset.year));
    if (i < 0) return;
    index = i;
    aim();
    clearTimeout(restTimer);
    // A year already in (the one either side, usually) straight away.
    if (ready(idOf(active, year()))) load();
    else restTimer = window.setTimeout(() => load(), YEAR_REST);
  });
  play.addEventListener('click', () => {
    if (!active) return;
    if (playing) return stopPlaying();
    playing = true;
    play.setAttribute('aria-pressed', 'true');
    play.setAttribute('aria-label', 'Pause');
    // From the start again if it was left on the last year.
    if (index === active.years.length - 1) index = -1;
    tick();
  });
  close.addEventListener('click', () => stop('closed'));

  return {
    /** The series for a layer, if it has one. */
    of: (layer: string) => series.find((s) => s.layer === layer),
    /** To the year at `i`, stopped; settled once it is on the map. */
    goTo: (i: number) =>
      new Promise<void>((done) => {
        if (!active) return done();
        stopPlaying();
        clearTimeout(restTimer);
        index = Math.max(0, Math.min(active.years.length - 1, i));
        aim();
        load(done);
      }),
    /** The year showing hidden, leaving the map under it -- or back. */
    bare(hide: boolean) {
      if (!active || shown === undefined || !map.getLayer(idOf(active, shown))) return;
      snapOpacity(map, idOf(active, shown), hide ? 0 : opacityOf(active.layer));
    },
    /** Put away, as by its close button. */
    close: () => active && stop('closed'),
    /** The series showing, and the year the map shows (the one it is going
     *  to, before the first has landed). */
    active: () => (active ? { series: active, year: shown ?? year() } : null),
    toggle(layer: string) {
      if (active?.layer === layer) return stop('closed');
      const s = series.find((x) => x.layer === layer);
      if (s) start(s);
    },
    /** Called when the page's layers change: a series whose layer has been
     *  switched off goes with it. */
    sync(isOn: (layer: string) => boolean) {
      if (active && !isOn(active.layer)) stop('dropped');
    },
    /** The layer's opacity changed: its year follows, and its own map stays
     *  hidden under it. */
    opacity(layer: string) {
      if (active?.layer !== layer) return;
      if (map.getLayer(layer)) snapOpacity(map, layer, 0);
      if (shown !== undefined && map.getLayer(idOf(active, shown))) snapOpacity(map, idOf(active, shown), opacityOf(layer));
    },
  };
}
