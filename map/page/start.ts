// In short: The web of every map, opened from the landing or its button, and the colours and places the ways in share.
/** The Map's page, part 10 of 19: the web, and what the ways in share.
 *
 *  One of the modules map/MapPage.astro's script is made of (map/page/index.ts
 *  lists them, and why their order matters). Each has what it shares marked
 *  `export`, and names what it uses of the others below. */
// Runs after this one: keep it the first import (see ./index.ts).
import './follow';
import { web } from '../lib/web';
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
webCard.append(cardWeb);
/** The try-outs, each fetched and made the first time it's shown: laying one
 *  out takes a moment, and only W brings them up. */
type TryOut = HTMLElement & { fit: () => void; pick: (id: string | null) => void };
const tryOuts = new Map<string, TryOut>();
const makeTryOut = async (how: string): Promise<TryOut> => {
  const o = { layers: config.layers, themes: config.themes, net: config.network, onPick: pickFromWeb };
  if (how === 'network') return (await import('../lib/web-network')).webNetwork(o);
  if (how === 'space') return (await import('../lib/web-space')).webSpace(o);
  if (how === 'floating') return (await import('../lib/web-space-floating')).webSpaceFloating(o);
  return (await import('../lib/web-graph')).webGraph(o);
};
/** Which one is showing: the ring, the network, the 3D view, the floating 3D view or the graph. */
let webHow: 'ring' | 'network' | 'space' | 'floating' | 'graph' = 'ring';
const showHow = async (how: typeof webHow) => {
  webHow = how;
  if (how !== 'ring' && !tryOuts.has(how)) {
    const made = await makeTryOut(how).catch((err) => void console.warn('That view of the web did not load:', err));
    if (made && !tryOuts.has(how)) {
      made.hidden = true;
      webCard.append(made);
      tryOuts.set(how, made);
    }
    // Another picked while it was coming; or it didn't come, and the last one stays.
    if (webHow !== how) return;
    if (!made) return showHow('ring');
  }
  cardWeb.hidden = how !== 'ring';
  tryOuts.forEach((el, k) => (el.hidden = k !== how));
  webCard.classList.toggle('web-graph', how !== 'ring');
  webCard.querySelectorAll<HTMLElement>('.web-switch [data-how]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.how === how)));
  // On screen now, where each has a size to fit to.
  if (how === 'ring') cardWeb.fit();
  else tryOuts.get(how)!.fit();
};
webCard.querySelector('.web-switch')!.addEventListener('click', (e) => {
  const how = (e.target as Element).closest<HTMLElement>('[data-how]')?.dataset.how as typeof webHow | undefined;
  if (how && how !== webHow) void showHow(how);
});
// Only the ring shows to everyone. W, on the web, shows or hides the switch to the try-outs (hiding it goes back to the ring).
addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'w' || e.ctrlKey || e.metaKey || e.altKey || webView.hidden) return;
  if ((e.target as Element).closest('input, textarea, select, [contenteditable]')) return;
  const sw = webCard.querySelector<HTMLElement>('.web-switch')!;
  sw.hidden = !sw.hidden;
  if (sw.hidden && webHow !== 'ring') void showHow('ring');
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
  tryOuts.forEach((el) => el.pick(null));
  void showHow(webHow);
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

