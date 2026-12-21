// In short: A phone's control column folded away, and the three ways behind one button on its side.
/** The Map's page, part 19 of 19: a phone's folded controls.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './area';
import { trackOnce } from '../../shared/lib/track';

// Counted (shared/lib/track.ts): how many readers are on a phone.
trackOnce('map_device', { kind: matchMedia('(max-width: 899px)').matches ? 'phone' : 'desktop' });

// How long people stay on the Map: each mark sent once, as the time on screen
// passes it, so a visit counts once in each and closing the page loses nothing.
// The tab hidden or minimised isn't counted.
const stays = [[30, '30s'], [120, '2m'], [300, '5m'], [900, '15m']] as const;
let shown = 0, passed = 0;
const stayTimer = setInterval(() => {
  if (document.hidden) return;
  shown += 5;
  if (shown < stays[passed][0]) return;
  trackOnce('map_time', { stayed: stays[passed][1] });
  if (++passed === stays.length) clearInterval(stayTimer);
}, 5000);

// ---- A phone's control column, folded away but for the search --------------
// Plain version: On a phone, the controls fold away and leave just the search.
const mapSide = document.getElementById('map-side')!;
const sideFold = document.getElementById('side-fold')!;
const setFolded = (folded: boolean) => {
  mapSide.classList.toggle('folded', folded);
  sideFold.setAttribute('aria-expanded', String(!folded));
  const label = folded ? 'Show the controls' : 'Hide the controls';
  sideFold.setAttribute('aria-label', label);
  sideFold.title = label;
};
sideFold.addEventListener('click', () => setFolded(!mapSide.classList.contains('folded')));
// Folded from the start with ?fold -- as a post's last panel opens it.
if (new URLSearchParams(location.search).has('fold')) setFolded(true);
// The legend open, the column folds away to leave it room, and opens again when the legend shuts
// (unless a hand has changed the column meanwhile).
{
  const legendHead = document.getElementById('legend-toggle')!;
  const phoneWidth = matchMedia('(max-width: 56.24rem)');
  let foldedForLegend = false;
  sideFold.addEventListener('click', () => (foldedForLegend = false));
  // The What's here card says the same (page/under-you.ts).
  let foldedForHere = false;
  sideFold.addEventListener('click', () => (foldedForHere = false));
  document.addEventListener('side-fold', (e) => {
    if ((e as CustomEvent).detail) {
      if (!mapSide.classList.contains('folded')) (setFolded(true), (foldedForHere = true));
    } else if (foldedForHere) {
      foldedForHere = false;
      setFolded(false);
    }
  });
  new MutationObserver(() => {
    if (!phoneWidth.matches) return;
    if (legendHead.getAttribute('aria-expanded') === 'true') {
      if (!mapSide.classList.contains('folded')) (setFolded(true), (foldedForLegend = true));
    } else if (foldedForLegend) {
      foldedForLegend = false;
      setFolded(false);
    }
  }).observe(legendHead, { attributes: true, attributeFilter: ['aria-expanded'] });
}
