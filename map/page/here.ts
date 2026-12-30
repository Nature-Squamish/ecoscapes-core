// In short: The map's pins, and finding and showing where you are.
/** The Map's page, part 14 of 19: pins, and where you are.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './landing';
import * as maplibregl from 'maplibre-gl';
import { config, el, type LngLat } from './setup';
import { esc } from '../../shared/lib/save';
import { map, shared } from './address';
import { areaParam } from './colours';
import { sheet } from './legend';
import { arriving, following, mode, type Mode, recentre, setArriving, setFollowing, setMode } from './follow';
import { gpsHeading, tag, updateHere } from './under-you';

// ---- Pins ----------------------------------------------------------------
// The posts and the stories: one kind of pin for both, told apart by its
// icon (a signpost, an open book). Pointed at, its card floats open over it:
// what it is, a line or two, and the way in. A click on the pin goes straight
// there. With no pointer to hover (a phone), the first tap opens the card
// and the card's button goes; a tap on the map puts it away.
const ICON = {
  post: '<path d="M12 3v18M6.5 6h9.5l2.5 2.5L16 11H6.5z"/>',
  story: '<path d="M12 6.6C10 5.3 7.5 4.8 4.5 5.1v12.6c3-.3 5.5.2 7.5 1.5 2-1.3 4.5-1.8 7.5-1.5V5.1c-3-.3-5.5.2-7.5 1.5zM12 6.6v12.6"/>',
};
const WHAT = { post: 'Post', story: 'Story' };
const hovers = matchMedia('(hover: hover)').matches;
const spots: HTMLElement[] = [];
/** The card kept on the map: above its pin, or below one near the top of
 *  the map, and nudged in from the sides. */
const fitSpot = (wrap: HTMLElement) => {
  // Its picture, now it's wanted.
  const img = wrap.querySelector<HTMLImageElement>('img[data-src]');
  if (img) (img.src = img.dataset.src!), img.removeAttribute('data-src');
  const card = wrap.querySelector<HTMLElement>('.spot-card')!;
  const box = el.getBoundingClientRect();
  const at = wrap.getBoundingClientRect();
  wrap.classList.toggle('below', at.top - box.top < card.offsetHeight + 16);
  const half = card.offsetWidth / 2, x = at.left + at.width / 2;
  const nudge = Math.max(box.left + 8 - (x - half), 0) + Math.min(box.right - 8 - (x + half), 0);
  card.style.setProperty('--nudge', `${nudge}px`);
};
const closeSpots = (but?: HTMLElement) => spots.forEach((w) => w !== but && w.classList.remove('on'));
for (const s of config.spots) {
  const wrap = document.createElement('div');
  wrap.className = `spot spot-${s.kind}`;
  wrap.innerHTML =
    `<a class="spot-pin" href="${esc(s.href)}" aria-label="${esc(`${WHAT[s.kind]}: ${s.title}`)}">` +
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[s.kind]}</svg></a>` +
    `<div class="spot-card"><div class="spot-in">` +
    // The picture fetched the first time its card opens (fitSpot): a hidden
    // card still has its place on the page, and lazy loading would fetch
    // every pin's picture near the view at once.
    (s.image ? `<img data-src="${esc(s.image)}" alt="">` : '') +
    `<p class="eyebrow">${WHAT[s.kind]}</p><h3>${esc(s.title)}</h3>` +
    (s.text ? `<p>${esc(s.text)}</p>` : '') +
    `<a class="spot-go" href="${esc(s.href)}" tabindex="-1">Open the ${WHAT[s.kind].toLowerCase()}</a>` +
    `</div></div>`;
  const a = wrap.querySelector<HTMLAnchorElement>('.spot-pin')!;
  wrap.addEventListener('pointerenter', () => fitSpot(wrap));
  a.addEventListener('focus', () => fitSpot(wrap));
  // The map isn't told of a click on a pin or its card (it would close things).
  wrap.addEventListener('click', (e) => e.stopPropagation());
  a.addEventListener('click', (e) => {
    if (hovers || wrap.classList.contains('on')) return;
    e.preventDefault();
    closeSpots(wrap);
    fitSpot(wrap);
    wrap.classList.add('on');
  });
  spots.push(wrap);
  new maplibregl.Marker({ element: wrap }).setLngLat([s.lng, s.lat]).addTo(map);
}
map.on('click', () => closeSpots());

// Story pins (a site's too, told apart by its icon): away unless ticked in the Map view panel (remembered in
// this browser), so the map opens with only what was asked for on it.
{
  const PINS = 'ecoscapes-story-pins';
  const page = el.closest('.map-page')!;
  const panel = document.getElementById('view-menu');
  let on = false;
  try {
    on = localStorage.getItem(PINS) === '1';
  } catch {}
  page.classList.toggle('spots-off', !on);
  if (panel && spots.length) {
    const box = document.createElement('div');
    box.innerHTML = '<p class="view-title">Pins</p><label class="view-name"><input type="checkbox" data-spots />Story pins</label>';
    const tick = box.querySelector('input')!;
    tick.checked = on;
    tick.addEventListener('change', () => {
      page.classList.toggle('spots-off', !tick.checked);
      if (!tick.checked) closeSpots();
      try {
        localStorage.setItem(PINS, tick.checked ? '1' : '0');
      } catch {}
    });
    const names = [...panel.querySelectorAll('.view-title')].find((t) => t.textContent === 'Names');
    names ? names.before(...box.children) : panel.append(...box.children);
  }
}

// ---- Where you are -------------------------------------------------------
// Plain version: Finding you with GPS, showing your dot and flying the map to
// you.
export let here: LngLat | null = null;
// How close the map comes in on you: walking scale, about a kilometre and
// a half across a phone -- the trail and what is beside it, not the valley.
const HERE_ZOOM = 15;
/** How far the map flies in to you when it first knows where you are: the
 *  valley round you, not the street -- the follow button goes closer. */
const ARRIVE_ZOOM = 12;
export let me: maplibregl.Marker | null = null;
let meOn = false;
let watch: number | null = null;
// A link's view is what was shared: found, you are shown on it, not flown to.
// So is an area someone drew.
let flown = !!shared.view || shared.area;
export const locateBtn = document.getElementById('locate')!;
export const toast = document.getElementById('toast')!;
let toastTimer = 0;
export const say = (text: string) => {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), 4200);
};

/** Great-circle distance in km. */
export const km = ([lng1, lat1]: LngLat, [lng2, lat2]: LngLat) => {
  const r = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
};
export const formatKm = (d: number) => (d < 1 ? `${Math.round(d * 100) * 10} m` : `${d < 10 ? d.toFixed(1) : Math.round(d)} km`);
export const inside = ([lng, lat]: LngLat) => {
  const [[w, s], [e, n]] = config.limit;
  return lng >= w && lng <= e && lat >= s && lat <= n;
};

// ?at stands in for the device: the map never asks where you are. Instead
// a "put me here" button appears -- tap it, then the map -- and your dot can
// be dragged about; ?at=lat,lng also starts you somewhere. For trying the
// tag and the card anywhere without walking there.
//   /map/?at                     /map/?at=49.62,-122.85
export const spoofing = new URLSearchParams(location.search).has('at');
export const spoof = (() => {
  const m = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(new URLSearchParams(location.search).get('at') ?? '');
  return m ? ([Number(m[2]), Number(m[1])] as LngLat) : null;
})();

/** You, at a new position: the dot, the first flight to you, and everything
 *  that depends on where you are. */
export const place = (at: LngLat) => {
  here = at;
  if (!me) {
    const wrap = document.createElement('div');
    wrap.className = 'me-wrap';
    wrap.setAttribute('aria-label', 'You are here');
    // The cone: a 60 degree wedge pointing up, strong at the dot and fading
    // out -- strong enough to read over the pale layers as well as the dark.
    const R = 88;
    const x = (R * Math.sin(Math.PI / 6)).toFixed(2);
    const y = (-R * Math.cos(Math.PI / 6)).toFixed(2);
    wrap.innerHTML =
      `<svg class="me-cone" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" aria-hidden="true">` +
      `<defs><radialGradient id="cone-fade" cx="0" cy="0" r="${R}" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0" stop-color="#4fa3ff" stop-opacity="0.85"/>` +
      `<stop offset="0.65" stop-color="#4fa3ff" stop-opacity="0.35"/>` +
      `<stop offset="1" stop-color="#4fa3ff" stop-opacity="0"/>` +
      `</radialGradient></defs>` +
      `<path d="M0 0 L${-x} ${y} A${R} ${R} 0 0 1 ${x} ${y} Z" fill="url(#cone-fade)"/>` +
      `</svg><div class="me"></div>`;
    me = new maplibregl.Marker({ element: wrap, draggable: spoofing });
    if (spoofing) {
      // Dragged: the tag keeps up with the dot as it goes, and the answers
      // follow once it is let go -- a tile read per frame would be waste.
      me.on('drag', () => {
        const { lng, lat } = me!.getLngLat();
        here = [lng, lat];
        tag?.setLngLat(here);
      });
      me.on('dragend', () => {
        const { lng, lat } = me!.getLngLat();
        place([lng, lat]);
      });
    }
  }
  me.setLngLat(here);
  // Onto the map once. addTo on a marker already there takes its element
  // out and puts it back, which restarts its animations -- on an iPhone,
  // reporting about once a second, that made the tag blink.
  if (inside(here) && !meOn) {
    me.addTo(map);
    meOn = true;
  }
  // An area drawn before you were found: the map stays on it.
  if (areaParam()) flown = true;
  if (!flown) {
    flown = true;
    if (inside(here)) {
      setArriving(true);
      map.flyTo({ center: here, zoom: ARRIVE_ZOOM, duration: 2200, essential: true });
      map.once('moveend', () => {
        setArriving(false);
        // Walked on during the flight: catch up.
        if (following && here) recentre();
      });
      setFollowing(true);
    } else say('You are outside the Sea-to-Sky, so the map stays on the corridor.');
  } else if (following && !arriving && inside(here) && sheet.hidden) {
    // Walking: keep up. Not while a story or the layers are open over the
    // map -- the next fix after they close brings you back.
    recentre();
  }
  updateHere();
};

/** The button: start finding you; or, once you are found, take hold again
 *  after a drag; or step on a mode -- track, compass, off. */
const onLocate = () => {
  if (!here) return locate();
  if (mode !== 'off' && !following) {
    setFollowing(true);
    if (inside(here)) recentre(Math.max(map.getZoom(), HERE_ZOOM));
    return;
  }
  const next: Mode = mode === 'off' ? 'track' : mode === 'track' ? 'compass' : 'off';
  setMode(next);
  if (next !== 'off' && inside(here)) recentre(Math.max(map.getZoom(), HERE_ZOOM));
};

export const locate = () => {
  if (spoofing) {
    if (here) {
      setFollowing(true);
      recentre(Math.max(map.getZoom(), HERE_ZOOM));
    } else if (spoof) place(spoof);
    else say('Tap the pin button, then tap the map, to put yourself somewhere.');
    return;
  }
  if (!('geolocation' in navigator)) return say('This browser cannot say where you are.');
  if (watch !== null) {
    // Already watching: the button brings you back into view and follows.
    if (here && inside(here)) {
      setFollowing(true);
      recentre(Math.max(map.getZoom(), HERE_ZOOM));
    }
    else if (here) say('You are outside the Sea-to-Sky, so the map stays on the corridor.');
    return;
  }
  // Asked for, so followed: the first fix after this brings you to the middle.
  if (flown) setFollowing(true);
  watch = startWatch();
};
/** The watch itself: let go while the page is hidden (high accuracy keeps
 *  the GPS running), started again when it is back. */
let watchPaused = false;
document.addEventListener('visibilitychange', () => {
  if (watch === null || spoofing) return;
  if (document.hidden && !watchPaused) {
    navigator.geolocation.clearWatch(watch);
    watchPaused = true;
  } else if (!document.hidden && watchPaused) {
    watchPaused = false;
    watch = startWatch();
  }
});
const startWatch = () =>
  navigator.geolocation.watchPosition(
    (pos) => {
      // Walking, GPS knows which way you are going: the cone uses it when
      // there is no compass to say which way you face.
      const { heading: h, speed } = pos.coords;
      if (mode === 'compass' && h !== null && !Number.isNaN(h) && (speed ?? 0) > 0.7) gpsHeading(h);
      place([pos.coords.longitude, pos.coords.latitude]);
    },
    (err) => {
      // Only a refusal ends it. No fix for a while -- under trees, down a
      // canyon, in a tunnel -- is the ordinary life of a phone on a trail,
      // and the watch carries on and picks you up again when it can; ending
      // it there would lose you for good at the first gap.
      if (err.code === err.PERMISSION_DENIED) {
        if (watch !== null) navigator.geolocation.clearWatch(watch);
        watch = null;
        setFollowing(false);
        say('Location is off for this site. Turn it on in your settings to see where you are.');
      } else if (!here) {
        say('Could not find where you are just now.');
      }
    },
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
  );
locateBtn.addEventListener('click', onLocate);

// Put me here: armed by the button, spent by the next tap on the map.
const placeBtn = document.getElementById('place-me')!;
export let placing = false;
const arm = (on: boolean) => {
  placing = on;
  placeBtn.setAttribute('aria-pressed', String(on));
  el.classList.toggle('placing', on);
  if (on) say('Tap the map to put yourself there.');
};
if (spoofing) {
  placeBtn.hidden = false;
  placeBtn.addEventListener('click', () => arm(!placing));
  map.on('click', (e) => {
    if (!placing) return;
    arm(false);
    toast.hidden = true;
    place([e.lngLat.lng, e.lngLat.lat]);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && placing) arm(false);
  });
}
