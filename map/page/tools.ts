// In short: The inspector (what's at a place), the ruler, and ?pick for choosing pin points.
/** The Map's page, part 15 of 19: the inspector, the ruler, picking points.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import { here, locate, place, placing, say, spoof, spoofing, toast } from './here';
import { ADVANCED_KEY, advancedOut } from '../../shared/lib/reader';
import { quietly, track, trackOnce } from '../../shared/lib/track';
import * as maplibregl from 'maplibre-gl';
import { esc } from '../../shared/lib/save';
import { measureTool } from '../lib/measure';
import { gpxTool } from '../lib/gpx';
import { config, el, type LngLat, embed } from './setup';
import { areaClose, measureParam, saveAddress, setMeasureParam, setSmooth, smoothOn } from './colours';
import { wireMove, wirePairs } from '../../shared/lib/map-tools';
import { wireGoto } from '../../shared/lib/goto';
import { slideTips } from '../../shared/lib/slide-tips';
import { guide } from '../../shared/lib/guide';
import { nudger } from '../../shared/lib/nudge';
import { helpFits, helpSeen, startHelp } from '../../shared/lib/help-tour';
import { map, shared } from './address';
import { setFollowing } from './follow';
import { search } from './landing';
import { setLayer } from './lens';
import { showKeys } from './legend';
import { state } from './layers';
import { commentHere, lookChanged, openTag, setLookChanged, setTag, setTagShown, tag, tagShown, updateHere, openWhenRead } from './under-you';
import { showSave } from './save';

// ---- The inspector ---------------------------------------------------------
// Plain version: Tap the map to drop a pin and read what's at that spot,
// instead of where you are.
// On, a tap on the map drops a pin -- the next tap moves it, and it can be
// dragged -- and the tag reads what is at the pin rather than where you
// are, marked with a pin of its own; the card it opens is "At the pin".
// The map stops following you meanwhile. Off (the button again, or
// Escape), the pin goes and the tag is yours again.
export let probe: LngLat | null = null;
let probePin: maplibregl.Marker | null = null;
export let inspecting = false;
const inspectBtn = document.getElementById('inspect-btn')!;
const setProbe = (at: LngLat | null) => {
  probe = at;
  if (at) {
    if (!probePin) {
      const pinEl = document.createElement('div');
      pinEl.className = 'probe-pin';
      pinEl.setAttribute('aria-label', 'The pin');
      pinEl.innerHTML =
        `<svg viewBox="0 0 30 40" aria-hidden="true"><path d="M15 39s13-12.2 13-23.5a13 13 0 10-26 0C2 26.8 15 39 15 39z" fill="var(--accent)" stroke="var(--bg)" stroke-width="2" />` +
        `<circle cx="15" cy="15.5" r="5" fill="var(--bg)" /></svg>`;
      probePin = new maplibregl.Marker({ element: pinEl, anchor: 'bottom', draggable: true });
      // Dragged, the tag keeps up; what is there is read once let go.
      probePin.on('drag', () => {
        const { lng, lat } = probePin!.getLngLat();
        probe = [lng, lat];
        tag?.setLngLat(probe);
      });
      probePin.on('dragend', () => {
        const { lng, lat } = probePin!.getLngLat();
        setProbe([lng, lat]);
      });
    }
    probePin.setLngLat(at).addTo(map);
    setFollowing(false);
  } else probePin?.remove();
  setLookChanged(true);
  if (probe ?? here) updateHere();
  else {
    tag?.remove();
    setTag(null);
    setTagShown(false);
  }
};
export const inspect = (on: boolean) => {
  if (on) (ruler.stop(), comment(false));
  inspecting = on;
  inspectBtn.setAttribute('aria-pressed', String(on));
  el.classList.toggle('inspecting', on);
  if (on) say('Tap the map to drop a pin and see what is there.');
  else {
    toast.hidden = true;
    setProbe(null);
  }
};
inspectBtn.addEventListener('click', () => inspect(!inspecting));
// Locate. Locate me: the map's own "you are here" dot, as the
// Advanced tool's. Coordinates: the inspector's pin, put there.
wireGoto({
  button: document.getElementById('goto-btn')!,
  panel: document.getElementById('goto-menu')!,
  wrap: document.getElementById('pair-places')!,
  limit: config.limit,
  go: (at) => {
    inspect(true);
    toast.hidden = true;
    setProbe(at);
    map.flyTo({ center: at, zoom: Math.max(map.getZoom(), 12) });
  },
  // Said by the map's own messages (here.ts), so the card is put away.
  locate: async () => locate(),
});

// A GPX file, drawn over the map.
export const gpx = gpxTool(map, document.getElementById('gpx-btn')!, say);

// ---- The ruler -------------------------------------------------------------
// Plain version: Measure: click points on the map for the distance along
// them (lib/measure.ts). It and the inspector, and drawing an area, each
// put the others away, as all three take the map's clicks.
export const ruler = measureTool(map, document.getElementById('measure-btn')!, {
  say: (t) => (t ? say(t) : void (toast.hidden = true)),
  changed: saveAddress,
  opening: () => {
    if (inspecting) inspect(false);
    comment(false);
    areaClose();
    search.close();
    showSave(false);
  },
});
setMeasureParam(ruler.param);
ruler.load(new URLSearchParams(location.hash.slice(1)).get('measure'));
// A click on the map drops the pin and opens What's here, in every mode, unless
// another tool is taking the clicks or it was on a pin of the map's own.
map.on('click', (e) => {
  if (commenting || placing || document.querySelector('#measure-btn[aria-pressed="true"], #area-btn[aria-pressed="true"]')) return;
  if ((e.originalEvent.target as Element | null)?.closest?.('.maplibregl-marker')) return;
  // Nothing on to report: no pin, unless Inspect asked for one.
  if (!inspecting && !config.layers.some((l) => state.get(l.id)!.on && l.legend.length)) return;
  if (!inspecting) inspect(true);
  trackOnce('map_tool', { tool: 'inspect' });
  toast.hidden = true;
  openWhenRead();
  setProbe([e.lngLat.lng, e.lngLat.lat]);
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && inspecting) inspect(false);
});

// ---- Comment ---------------------------------------------------------------
// Plain version: Comment (only where the portal takes comments): on, the next
// click on the map opens the comment box for that place (shared/lib/comment-box.ts),
// and the tool is off again. Like Inspect and Measure it takes the map's clicks,
// so each puts the others away.
export let commenting = false;
const commentBtn = document.getElementById('comment-btn');
export function comment(on: boolean) {
  if (!commentBtn || on === commenting) return;
  if (on) {
    if (inspecting) inspect(false);
    ruler.stop();
    areaClose();
    search.close();
  }
  commenting = on;
  commentBtn.setAttribute('aria-pressed', String(on));
  document.getElementById('foot-comment')?.setAttribute('aria-pressed', String(on));
  el.classList.toggle('commenting', on);
  if (on) say('Click the map where you want to leave a comment.');
  else toast.hidden = true;
}
commentBtn?.addEventListener('click', () => comment(!commenting));
document.getElementById('foot-comment')?.addEventListener('click', () => comment(!commenting));
map.on('click', (e) => {
  if (!commenting || !config.comments) return;
  const at: LngLat = [e.lngLat.lng, e.lngLat.lat];
  comment(false);
  commentHere(at, config.comments);
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && commenting) comment(false);
});

// ---- The basic tools, and Advanced -----------------------------------------
// Plain version: The pad and the zoom (shared/lib/map-tools.ts), and the
// Advanced button, which shows the rest of the tools up the column above it
// and then says Basic, to put them away. Eagles start without them, the
// other levels with them out (shared/lib/reader.ts); what someone presses
// themselves is remembered in this browser until they change level.
wireMove(map, document.getElementById('map-side')!);
slideTips(document.getElementById('map-side')!);
const advBtn = document.getElementById('adv-btn')!;
const advRow = document.getElementById('side-advanced')!;
const advLabel = advBtn.querySelector('.way-label')!;
const setAdvanced = (on: boolean, keep = true) => {
  advRow.hidden = !on;
  advBtn.setAttribute('aria-expanded', String(on));
  // Out, the button puts them away again: back to the basic tools.
  advLabel.textContent = on ? 'Basic' : 'Advanced';
  advBtn.setAttribute('aria-label', on ? 'Basic tools: put the advanced ones away' : 'Advanced tools');
  advBtn.title = on ? 'Back to the basic tools' : 'Advanced tools: reports, GPX file, interpret';
  // Kept for next time, unless it's the tour's.
  if (keep)
    try {
      localStorage.setItem(ADVANCED_KEY, on ? '1' : '0');
    } catch {}
  fitAdvanced();
};
advBtn.addEventListener('click', () => setAdvanced(advBtn.getAttribute('aria-expanded') !== 'true'));
/** Advanced's tools above its button if the column still clears the logo
 *  (and the top of the screen); else beside it, going up from it. */
const mapSide = document.getElementById('map-side')!;
const fitAdvanced = () => {
  mapSide.classList.remove('adv-beside');
  if (advRow.hidden) return;
  const brand = document.getElementById('brand')!.getBoundingClientRect();
  if (mapSide.getBoundingClientRect().top < brand.bottom + 12) {
    mapSide.classList.add('adv-beside');
    mapSide.style.setProperty('--adv-foot', `${mapSide.getBoundingClientRect().bottom - advBtn.getBoundingClientRect().bottom}px`);
  }
};
addEventListener('resize', fitAdvanced);

// ---- Toggles name what they are doing ---------------------------------------
// Plain version: a tool that is on says so in the name beside it (Inspect
// becomes Stop inspecting), and says its usual name again when it's off.
// Locate does this itself (follow.ts), as it has three states.
for (const [id, off, on] of [
  ['inspect-btn', 'Inspect', 'Stop inspecting'],
  ['measure-btn', 'Measure', 'Stop measuring'],
  ['comment-btn', 'Comment', 'Stop commenting'],
  ['gpx-btn', 'GPX', 'Hide GPX'],
  ['summary-btn', 'Summary', 'Hide summary'],
] as const) {
  const btn = document.getElementById(id);
  const name = btn?.querySelector('.way-label');
  if (!btn || !name) continue;
  const sync = () => (name.textContent = btn.getAttribute('aria-pressed') === 'true' ? on : off);
  new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ['aria-pressed'] });
  sync();
}

// ---- Tools that open out into two ------------------------------------------
// Plain version: Map view, Interpret, Places and Reports are each one button
// that splits into its tools (wirePairs, shared/lib/map-tools.ts).
wirePairs();
setAdvanced(advancedOut(), false);
addEventListener('reader:level', () => setAdvanced(advancedOut(), false));

// ---- The tour ---------------------------------------------------------------
// Plain version: The help tour (shared/lib/help-tour.ts) over the map set up
// to show everything: the portal's demo layers if nothing's on, Advanced out,
// and a pin in the middle with its chip open. Offered on a first visit, and
// from the Quick Start Guide button and ?. A computer's only.
const tourSetup = async () => {
  // The map drawn, or given eight seconds.
  if (!map.loaded()) await Promise.race([new Promise((r) => map.once('idle', r)), new Promise((r) => setTimeout(r, 8000))]);
  setAdvanced(true, false);
  // A pin up and right of the middle, clear of the tour's words there.
  const c = map.unproject([el.clientWidth * 0.62, el.clientHeight * 0.38]);
  inspect(true);
  toast.hidden = true;
  setProbe([c.lng, c.lat]);
  updateHere();
  // The chip, once it's there, opened.
  for (let i = 0; i < 40 && !document.querySelector('.here-tag'); i++) await new Promise((r) => setTimeout(r, 100));
  // Open for the stop on it, the maps left as they are (not one looked at alone).
  openTag(true, false);
  await new Promise((r) => setTimeout(r, 400));
  return map;
};
/** The tour over: its pin, its tag and the inspector put away, and Advanced
 *  back as the person had it. */
const tourDone = () => {
  openTag(false);
  inspect(false);
  setAdvanced(advancedOut(), false);
};
/** The tour on this map as it is, no reload and no jump: the search put away
 *  and, only on an empty map, the demo's layers (portal.md's tour: map:) put
 *  on. From the landing they stay on after, the reader's first map (`keep`);
 *  otherwise they come off again. */
const startTour = (keep = false, aloud = false) => {
  // Not where the tour can't run (a phone, a small window): startHelp would
  // refuse it, but only after the demo's layers were already put on.
  if (!helpFits() || document.querySelector('.help-tour')) return;
  const demo = config.tourAt ? new URL(config.tourAt, location.href) : null;
  const bare = ![...state.values()].some((s) => s.on);
  const ids = (demo && bare ? new URLSearchParams(demo.hash.slice(1)).get('layers') ?? '' : '').split(',').filter((id) => state.has(id));
  if (search.isOpen()) search.close();
  quietly(() => ids.forEach((id) => setLayer(id, true)));
  startHelp('map', tourSetup, (early) => {
    tourDone();
    // Left early, the map is left as it is: taking the layers off would redraw it behind the tour as it closes.
    if (!keep && !early) quietly(() => ids.forEach((id) => state.get(id)!.on && setLayer(id, false)));
    if (early) helper.dismiss();
  }, aloud);
};
/** The guide's card (shared/lib/guide.ts, which has the rules on how often):
 *  the tour narrated, or in words alone at their own pace. */
const helper = guide({
  page: 'map',
  button: () => (tourBtn.checkVisibility({ visibilityProperty: true }) ? tourBtn : null),
  found: () => 'Find the guide here any time',
  side: 'left',
  clear: ['#cmp-bar', '.ts-bar', '.sun-bar', '.learn-map', '.start-btn', '.toast'],
  dismissed: () => track('map_tour', { how: 'skip' }),
});
// Got going in one mode: would they like the next (shared/lib/nudge.ts)?
const nudge = nudger(helper);
const maps = document.getElementById('legend-body')!;
const countMaps = () => {
  for (const x of maps.querySelectorAll<HTMLElement>('[data-off]')) nudge.did(1, `map:${x.dataset.off}`);
};
new MutationObserver(countMaps).observe(maps, { childList: true });
countMaps();
maps.addEventListener('click', (e) => (e.target as Element).closest('.lg-about') && nudge.did(2));
map.on('click', () => nudge.did(1));
const tourBtn = document.getElementById('tour-btn')!;
const tourActs = [
  { label: 'Audio tour', run: () => (track('map_tour', { how: 'audio' }), startTour(false, true)) },
  { label: 'At my own pace', run: () => (track('map_tour', { how: 'words' }), startTour()) },
];
/** From the Quick Start Guide button, and ?. */
const openHelp = () => {
  // No tour here (a phone, a small window): the shortcuts, as ? has always shown.
  if (!helpFits()) return showKeys();
  helper.open({
    title: 'Quick Start Guide',
    words: 'A short tour of the map and its controls, read aloud or at your own pace. Press <kbd>H</kbd> to label every button.',
    acts: tourActs,
    links: [{ label: 'Keyboard shortcuts', run: showKeys }],
  });
};
tourBtn.addEventListener('click', openHelp);
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.key !== '?' || e.metaKey || e.ctrlKey || e.altKey || busy() || t.closest('input:not([type="range"]), textarea, select, [contenteditable]')) return;
  openHelp();
});
// On the landing's search, beside its way straight in: the tour instead.
if (helpFits())
  document.querySelector('#explore .ex-skip')?.insertAdjacentHTML('afterend', '<button class="ex-skip ex-tour" type="button">Quick Start Guide</button>');
document.querySelector('#explore .ex-tour')?.addEventListener('click', () => startTour(true));
/** Something's in front of the map: the landing's search or the web, a
 *  dialog, a report being made, the dashboard, the tour itself. */
function busy() {
  return !!document.getElementById('land-dim')?.dataset.level || !!document.querySelector('.help-tour, dialog[open], .map-page.analysing, #dash:not([hidden])');
}
// Offered on a first visit once the person has settled on the map itself: the
// landing put away, the map drawn, a few seconds gone by, and the browser's
// question about their location answered (or eight seconds). And once more
// after a few minutes' use. Their own layers are left alone, so someone sent
// here with a map already chosen is asked too.
if (!helpSeen('map') && !embed && !new URLSearchParams(location.search).has('render')) {
  const SETTLED = 4, AGAIN = 4 * 60;
  /** Seconds on the map, in front of the person; and since anything was in its way. */
  let used = 0, clearFor = 0;
  const wait = setInterval(async () => {
    if (helpSeen('map')) return clearInterval(wait);
    if (document.hidden) return;
    if (busy()) return void (clearFor = 0);
    clearFor++;
    used++;
    if (!helpFits() || clearFor < SETTLED || !map.loaded()) return;
    const reminder = used > AGAIN;
    if (!helper.may(reminder)) return;
    let asking = false;
    try {
      asking = (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'prompt';
    } catch {}
    if (asking && clearFor < 8) return;
    helper.offer(reminder
      ? { title: 'Want a quick look round?', words: 'The tour takes about three minutes, and leaves your map as it is.', acts: tourActs }
      : { title: 'New to the map?', words: 'Take a quick tour of the controls, narrated or at your own pace.', acts: tourActs }, reminder);
  }, 1000);
}

// ---- Smooth edges ---------------------------------------------------------
// Plain version: S rounds off the layers' square pixels, zoomed right in
// (shared/lib/smooth.ts), and S again puts them back. Remembered.
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input:not([type="range"]), textarea, select, [contenteditable]')) return;
  if (e.key !== 's' && e.key !== 'S') return;
  if (e.repeat) return; // held down: once, not thirty times a second
  setSmooth(!smoothOn);
  say(smoothOn ? 'Smooth edges on. Zoom right in to see them.' : 'Smooth edges off.');
});

// ---- ?pick: points for pins -----------------------------------------------
// Plain version: A working tool for me (add ?pick). Click the map to collect
// points for stories' pins.
// Each click on the map (while picking is on) drops a numbered dot, which
// can be dragged, and lists it with a name to give it; "Where I am" adds
// your own position, for standing on the spot. The list is written out as
// it pastes above a story's first heading (its `pin:` lines), and kept in this
// browser, so a reload in the field loses nothing.
if (new URLSearchParams(location.search).has('pick')) {
  type Pick = { title: string; lat: number; lng: number };
  const KEPT = 'map-pick';
  let picks: Pick[] = [];
  try {
    picks = JSON.parse(localStorage.getItem(KEPT) ?? '[]');
  } catch {}
  let picking = true;
  const dots: maplibregl.Marker[] = [];
  const panel = document.createElement('div');
  panel.className = 'pick-panel';
  el.parentElement!.append(panel);
  const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
  const keep = () => {
    try {
      localStorage.setItem(KEPT, JSON.stringify(picks));
    } catch {}
  };
  const yaml = () =>
    picks.length
      ? picks.map((p, i) => `pin: ${p.lng}, ${p.lat}\npin-title: ${p.title || `Point ${i + 1}`}\npin-text: \n`).join('\n')
      : '';
  const writeOut = () => {
    const out = panel.querySelector<HTMLTextAreaElement>('textarea');
    if (out) out.value = yaml();
    keep();
  };
  const render = () => {
    for (const d of dots.splice(0)) d.remove();
    picks.forEach((p, i) => {
      const dot = document.createElement('div');
      dot.className = 'pick-dot';
      dot.textContent = String(i + 1);
      const m = new maplibregl.Marker({ element: dot, draggable: true }).setLngLat([p.lng, p.lat]).addTo(map);
      m.on('dragend', () => {
        const { lng, lat } = m.getLngLat();
        Object.assign(p, { lng: r5(lng), lat: r5(lat) });
        render();
      });
      dots.push(m);
    });
    panel.innerHTML =
      `<div class="pick-head"><b>Points</b><button type="button" data-a="on" aria-pressed="${picking}">${picking ? 'Picking: click the map' : 'Picking off'}</button></div>` +
      picks
        .map(
          (p, i) =>
            `<div class="pick-row" data-i="${i}"><b>${i + 1}</b><input type="text" value="${esc(p.title)}" placeholder="Point ${i + 1}" aria-label="Name of point ${i + 1}" />` +
            `<button type="button" data-a="drop" aria-label="Remove point ${i + 1}">×</button><small>${p.lat}, ${p.lng}</small></div>`,
        )
        .join('') +
      `<div class="pick-tools"><button type="button" data-a="here"${here ? '' : ' disabled'}>+ Where I am</button><button type="button" data-a="copy"${picks.length ? '' : ' disabled'}>Copy</button><button type="button" data-a="clear"${picks.length ? '' : ' disabled'}>Clear</button></div>` +
      (picks.length ? `<textarea readonly aria-label="The points, to paste in"></textarea>` : '<span>Click the map to add a point. Drag a dot to move it.</span>');
    writeOut();
  };
  const add = (lng: number, lat: number) => {
    picks.push({ title: '', lat: r5(lat), lng: r5(lng) });
    render();
  };
  map.on('click', (e) => {
    if (!picking || placing || inspecting) return;
    add(e.lngLat.lng, e.lngLat.lat);
  });
  panel.addEventListener('input', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.pick-row');
    if (!row) return;
    picks[Number(row.dataset.i)].title = (e.target as HTMLInputElement).value;
    writeOut();
  });
  panel.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'on') picking = !picking;
    else if (a === 'drop') picks.splice(Number(b.closest<HTMLElement>('.pick-row')!.dataset.i), 1);
    else if (a === 'here' && here) add(here[0], here[1]);
    else if (a === 'clear' && confirm('Clear all the points?')) picks = [];
    else if (a === 'copy') {
      const out = panel.querySelector<HTMLTextAreaElement>('textarea')!;
      try {
        await navigator.clipboard.writeText(out.value);
        say('Copied.');
      } catch {
        out.select();
        say('Selected: copy it from the box.');
      }
      return;
    }
    render();
  });
  // "Where I am" comes on once there is a fix.
  const hereWait = setInterval(() => {
    if (!here) return;
    clearInterval(hereWait);
    render();
  }, 1000);
  render();
}

// Asked for on arrival, since being placed on the map is the point of it --
// unless the answer is already no, or the link is to an area someone drew
// (that's where to look, not at you): the button is there for both.
(async () => {
  // Not before the rest of this script has run: placing you reaches the
  // tag, which is set up further down. The real
  // position is always a wait away; the ?at one is not.
  await Promise.resolve();
  if (spoofing) {
    if (spoof) place(spoof);
    return;
  }
  if (shared.area) return;
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' });
    if (status?.state === 'denied') return;
  } catch {
    /* no Permissions API (older Safari): ask anyway */
  }
  locate();
})();
