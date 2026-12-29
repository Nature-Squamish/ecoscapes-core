// In short: Changing mode part way through a story: the map's picture is carried over to the reader's new version, so it looks like one page.
/** Each mode's version of a story is a page of its own (/story/<name>/bear/).
 *  The page left behind takes a picture of its map; the next one shows it
 *  before anything else is drawn, opens at the start of the same part, and
 *  fades the picture out once its own map is there. Without the picture (a
 *  full or private browser), a plain dark cover does the same job. */
import type * as maplibregl from 'maplibre-gl';

const KEY = 'ecoscapes:mode-switch';
const COVER = 'mode-cover';
/** Both pages ask for it, only for this one move: the browser then crossfades
 *  them, where it can, and otherwise swaps them as it always did. */
const FADE = '@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto } }';

/** A crossfade the browser gives up on (Chrome does, with a heavy page) isn't
 *  an error: kept from the page's count of them (shared/lib/track.ts). */
const HUSH = "if (e.reason && e.reason.name === 'AbortError' && /transition was skipped/i.test(e.reason.message)) { e.preventDefault(); e.stopImmediatePropagation(); }";

/** Run in the page as it's read, ahead of the story (HomePage.astro). Taken
 *  away after ten seconds whatever happens, so a story that fails to start
 *  isn't left under it. */
export const COVER_SCRIPT = `(function () {
  var was = null;
  try { was = JSON.parse(sessionStorage.getItem('${KEY}')); sessionStorage.removeItem('${KEY}'); } catch (e) {}
  if (!was || Date.now() - was.at > 20000 || location.hash !== '#' + was.card) return;
  var fade = document.createElement('style');
  fade.textContent = ${JSON.stringify(FADE)};
  document.head.append(fade);
  addEventListener('unhandledrejection', function (e) { ${HUSH} });
  // Asked for this once: not as the reader goes on to another page.
  setTimeout(function () { fade.remove(); }, 2000);
  var c = document.createElement('div');
  c.id = '${COVER}';
  c.setAttribute('aria-hidden', 'true');
  if (was.heard) c.dataset.heard = '';
  c.style.cssText = 'position:fixed;inset:0;z-index:39;pointer-events:none;background:#0a1824 center / cover no-repeat';
  if (was.picture) c.style.backgroundImage = 'url(' + was.picture + ')';
  document.body.append(c);
  setTimeout(function () { c.remove(); }, 10000);
})();`;

/** On to another version's page, at `card`. `grab` draws the map as it is. */
export async function switchTo(href: string, card: string, heard: boolean, grab?: () => Promise<HTMLCanvasElement>) {
  let picture = '';
  try {
    // A map that's slow to draw doesn't hold the reader up.
    const shot = await Promise.race([grab?.(), new Promise<undefined>((r) => setTimeout(r, 400))]);
    if (shot) {
      const out = document.createElement('canvas'), k = Math.min(1, 1600 / shot.width);
      out.width = Math.round(shot.width * k);
      out.height = Math.round(shot.height * k);
      out.getContext('2d')!.drawImage(shot, 0, 0, out.width, out.height);
      picture = out.toDataURL('image/jpeg', 0.8);
    }
  } catch { /* no picture, then */ }
  const keep = (p: string) => sessionStorage.setItem(KEY, JSON.stringify({ card, heard, picture: p, at: Date.now() }));
  try { keep(picture); } catch { try { keep(''); } catch { /* private mode */ } }
  const fade = document.createElement('style');
  fade.textContent = FADE;
  document.head.append(fade);
  addEventListener('pageswap', (e) => {
    const v = (e as Event & { viewTransition?: { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void> } }).viewTransition;
    for (const p of v ? [v.ready, v.finished, v.updateCallbackDone] : []) p.catch(() => {});
  }, { once: true });
  // Come back to with Back: any other move, from here on.
  addEventListener('pageshow', () => fade.remove(), { once: true });
  location.assign(`${href}#${card}`);
}

/** The cover this page opened under, if it was come to by a change of mode. */
export const switchCover = () => document.getElementById(COVER);

/** The story is at its card: the cover goes behind the words, over the map,
 *  and fades once the map has drawn (or after four seconds). */
export function uncover(cover: HTMLElement, map: maplibregl.Map) {
  map.getContainer().after(cover);
  cover.style.position = 'absolute';
  cover.style.zIndex = 'auto';
  const from = performance.now();
  const look = setInterval(() => {
    const waited = performance.now() - from;
    if (waited < 4000 && (waited < 500 || !map.isStyleLoaded() || !map.areTilesLoaded())) return;
    clearInterval(look);
    cover.style.transition = 'opacity 0.7s ease';
    cover.style.opacity = '0';
    setTimeout(() => cover.remove(), 750);
  }, 100);
}

/** The other versions' pages fetched as the reader goes to change mode, so
 *  the one they pick is already here. */
export function fetchAhead(hrefs: string[]) {
  const go = () => {
    for (const href of hrefs) {
      const l = document.createElement('link');
      l.rel = 'prefetch';
      l.href = href;
      document.head.append(l);
    }
  };
  for (const a of document.querySelectorAll('.reader-level > a')) {
    let done = false;
    for (const e of ['pointerenter', 'focus', 'click']) a.addEventListener(e, () => done || ((done = true), go()));
  }
}
