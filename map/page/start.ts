// In short: The web of every map, opened from the landing or its button, and the colours and places the ways in share.
/** The Map's page, part 10 of 19: the web, and what the ways in share.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './follow';
import { web } from '../lib/web';
import { webGraph } from '../lib/web-graph';
import { webNetwork } from '../lib/web-network';
import { webSpace } from '../lib/web-space';
import { webSpaceFloating } from '../lib/web-space-floating';
import { config } from './setup';
import { state } from './layers';
import { setLayer } from './lens';
import { search } from './landing';

export const lensBtn = document.getElementById('lens-btn')!;

// ---- Where it starts -------------------------------------------------------
// Plain version: What you see on opening the map with nothing on: the question
// 'What do you want to explore?'.
// Opened fresh -- no ?layers, nothing on -- the map waits dimmed under the
// question "What do you want to explore?" (explore.ts). Arriving from the
// story with ?layers, it goes straight to the map.
export const roleColour = new Map(
  Object.values(config.network.roles).flatMap((r) => r.layers.map((id) => [id, r.colour] as const)),
);
export const whereOf = (l: { theme: string; subtheme: string }) => {
  const t = config.themes.find((t) => t.id === l.theme);
  return [t?.name, t?.subthemes.find((s) => s.id === l.subtheme)?.name].filter(Boolean).join(' · ');
};
// The web's card: every map round a circle, lines between those linked
// (web.ts). A map picked there goes on the map.
const webCard = document.createElement('div');
webCard.className = 'net-start web-card';
webCard.setAttribute('role', 'dialog');
webCard.setAttribute('aria-labelledby', 'web-title');
webCard.innerHTML =
  `<button class="net-start-close" type="button" aria-label="Close">` +
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>` +
  `<p class="eyebrow">How every map connects</p>` +
  `<h2 id="web-title">One landscape, woven together</h2>` +
  `<p>Every map in the EcoScapes Platform illustrated with its connections to other maps. Mouse-over each one to highlight its connections. Select one to start exploring.</p>` +
  // Two ways to look while the new one is built: the ring (as it was), and a graph to explore.
  `<div class="web-switch" role="group" aria-label="How to show the web" hidden>` +
  `<button type="button" data-how="ring" aria-pressed="true">Ring</button>` +
  `<button type="button" data-how="network" aria-pressed="false">Network</button>` +
  `<button type="button" data-how="space" aria-pressed="false">3D <small>new</small></button>` +
  `<button type="button" data-how="floating" aria-pressed="false">Floating</button>` +
  `<button type="button" data-how="graph" aria-pressed="false">Graph</button></div>`;
// The emblem for the web's middle, from the one in the top corner.
export const emblemMark = document.querySelector('#brand #Emblem')?.outerHTML.replace(' id="Emblem"', '');
const cardWeb = web({
  emblem: emblemMark,
  layers: config.layers,
  net: config.network,
  onPick: (id) => {
    closeWeb();
    search.close();
    if (!state.get(id)!.on) setLayer(id, true);
  },
});
const pickFromWeb = (id: string) => {
  closeWeb();
  search.close();
  if (!state.get(id)!.on) setLayer(id, true);
};
const cardGraph = webGraph({ layers: config.layers, net: config.network, onPick: pickFromWeb });
cardGraph.hidden = true;
const cardNet = webNetwork({ layers: config.layers, themes: config.themes, net: config.network, onPick: pickFromWeb });
cardNet.hidden = true;
const cardSpace = webSpace({ layers: config.layers, themes: config.themes, net: config.network, onPick: pickFromWeb });
cardSpace.hidden = true;
webCard.append(cardWeb, cardNet, cardSpace, cardGraph);
/** The floating 3D try-out, made on first use. */
let cardFloat: ReturnType<typeof webSpaceFloating> | null = null;
/** Which one is showing: the ring, the network, the 3D view, the floating 3D view or the graph. */
let webHow: 'ring' | 'network' | 'space' | 'floating' | 'graph' = 'ring';
const showHow = (how: typeof webHow) => {
  if (how === 'floating' && !cardFloat) {
    cardFloat = webSpaceFloating({ layers: config.layers, themes: config.themes, net: config.network, onPick: pickFromWeb });
    cardSpace.after(cardFloat);
  }
  webHow = how;
  cardWeb.hidden = how !== 'ring';
  cardNet.hidden = how !== 'network';
  cardSpace.hidden = how !== 'space';
  if (cardFloat) cardFloat.hidden = how !== 'floating';
  cardGraph.hidden = how !== 'graph';
  webCard.classList.toggle('web-graph', how !== 'ring');
  webCard.querySelectorAll<HTMLElement>('.web-switch [data-how]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.how === how)));
  // On screen now, where each has a size to fit to.
  if (how === 'ring') cardWeb.fit();
  else if (how === 'network') cardNet.fit();
  else if (how === 'space') cardSpace.fit();
  else if (how === 'floating') cardFloat!.fit();
  else cardGraph.fit();
};
webCard.querySelector('.web-switch')!.addEventListener('click', (e) => {
  const how = (e.target as Element).closest<HTMLElement>('[data-how]')?.dataset.how as typeof webHow | undefined;
  if (how && how !== webHow) showHow(how);
});
// Only the ring shows to everyone. W, on the web, shows or hides the switch to the try-outs (hiding it goes back to the ring).
addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'w' || e.ctrlKey || e.metaKey || e.altKey || webView.hidden) return;
  if ((e.target as Element).closest('input, textarea, select, [contenteditable]')) return;
  const sw = webCard.querySelector<HTMLElement>('.web-switch')!;
  sw.hidden = !sw.hidden;
  if (sw.hidden && webHow !== 'ring') showHow('ring');
});
/** Where the web was opened from: the landing, which it closes back to, or
 *  the side's Web button over the map, which it closes to. */
let webFrom: 'landing' | 'map' = 'landing';
const webView = document.getElementById('web-view')!;
webView.append(webCard);
// The dim under the landing and the web, as deep as whichever is up; the
// landing counts as gone as soon as it starts to fade.
const landDim = document.getElementById('land-dim')!;
const exploreRoot = document.getElementById('explore')!;
const syncDim = () => {
  const level = !webView.hidden ? 'web' : !exploreRoot.hidden && !exploreRoot.classList.contains('leaving') ? 'search' : '';
  if (level) landDim.dataset.level = level;
  else delete landDim.dataset.level;
};
const dimWatch = new MutationObserver(syncDim);
for (const e of [webView, exploreRoot]) dimWatch.observe(e, { attributes: true, attributeFilter: ['hidden', 'class'] });
export const openWeb = (from: typeof webFrom = 'landing') => {
  webFrom = from;
  search.close();
  webView.hidden = false;
  cardWeb.pick(null);
  cardGraph.pick(null);
  cardNet.pick(null);
  cardSpace.pick(null);
  cardFloat?.pick(null);
  showHow(webHow);
};
/** Shut; `back` to the landing, if that is where it was opened from. */
export const closeWeb = (back = false) => {
  if (webView.hidden) return;
  webView.hidden = true;
  if (back && webFrom === 'landing') search.open(true);
};
webCard.querySelector('.net-start-close')!.addEventListener('click', () => closeWeb(true));
// A tap on the dimmed map round it, or Escape: back to the landing.
webView.addEventListener('click', (e) => e.target === webView && closeWeb(true));
// First, on the capture phase: handled, not on to the landing's own
// Escape (which would shut it again).
addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || webView.hidden) return;
    e.stopImmediatePropagation();
    closeWeb(true);
  },
  true,
);

