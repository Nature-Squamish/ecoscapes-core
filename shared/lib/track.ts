// In short: Counting how the site is used, with no cookies and nothing personal.
/** Sends a few named events to the portal's Umami (portal.md's analytics:), so
 *  the people who run it can see which layers, tools and stories get used.
 *
 *  With no analytics: in portal.md there is no Umami script on the page, and
 *  every call here does nothing. Nothing in an event says who someone is or
 *  where they are: layer and story names, tool names and counts only.
 *
 *  The free Umami plan counts events (100,000 a month), so most are sent once
 *  a visit (trackOnce) or gathered and sent as one when the reader leaves
 *  (collect, atLeave). Shell.astro starts this; docs/NEW-PORTAL.md lists them. */

type Data = Record<string, string | number | boolean>;

// (The build reads files that import this one, where there is no window.)
const w = (typeof window === 'undefined' ? {} : window) as unknown as { umami?: { track?: (name: string, data?: Data) => void } };
const base = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Whether this page carries the Umami script, and is not framed in another
 *  (the Director's preview, the report inside the map). */
const enabled = () => window.self === window.top && !!document.querySelector('script[data-website-id]');

// Events sent before the script has loaded wait for the page's load.
const waiting: [string, Data | undefined][] = [];
const flushWaiting = () => {
  while (waiting.length) {
    const [name, data] = waiting.shift()!;
    try { w.umami?.track?.(name, data); } catch { /* counting must never break the page */ }
  }
};

let muted = false;
/** Whatever runs inside `fn` is not counted: the page doing something on its
 *  own (putting a report's layers on, the tour's demo), not the reader. */
export const quietly = <T>(fn: () => T): T => {
  const was = muted;
  muted = true;
  try { return fn(); } finally { muted = was; }
};

/** One event, now. */
export function track(name: string, data?: Data) {
  if (muted || !enabled()) return;
  if (typeof w.umami?.track === 'function') {
    try { w.umami.track(name, data); } catch { /* as above */ }
  } else waiting.push([name, data]);
}

const told = new Set<string>();
/** An event once a visit (a browser tab's visit, across the site's pages): the
 *  same name with the same `key` (the data, if left out) is not sent again. */
export function trackOnce(name: string, data?: Data, key = JSON.stringify(data ?? '')) {
  if (muted || !enabled()) return;
  const k = `ecoscapes:t:${name}|${key}`;
  try {
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, '1');
  } catch {
    if (told.has(k)) return;
    told.add(k);
  }
  track(name, data);
}

const gathered = new Map<string, { key: string; values: Set<string> }>();
/** A value kept for the end of the visit: layers put on, say. They go as one
 *  event, `name` with `{ [key]: 'a,b,c' }`, when the reader leaves the page. */
export function collect(name: string, key: string, value: string) {
  if (muted || !enabled()) return;
  const g = gathered.get(name) ?? { key, values: new Set<string>() };
  g.values.add(value);
  gathered.set(name, g);
}

const leaving: (() => void)[] = [];
/** Something to send when the reader leaves the page (it may run more than once:
 *  hiding the tab, then closing it). Keep it to sending only what is new. */
export const atLeave = (fn: () => void) => void leaving.push(fn);

function flush() {
  for (const [name, g] of gathered) {
    if (!g.values.size) continue;
    track(name, { [g.key]: [...g.values].slice(0, 20).join(',') });
    g.values.clear();
  }
  for (const fn of leaving) {
    try { fn(); } catch { /* as above */ }
  }
}

/** This page's name for the events: its path without the site's base, 'home' for the first page. */
export const pageId = () => location.pathname.slice(base.length).replace(/^\/+|\/+$/g, '').replace(/\/index\.html$/, '') || 'home';
const isMap = (path: string) => /^\/?map(\/|$)/.test(path.slice(base.length));

const failed = new Set<string>();
/** Something that broke, so it can be fixed: each different message once a
 *  page, five at most, so one fault can't use up the month's events. `where`
 *  is 'page' or 'map'. Addresses are cut to their file's name: a link can
 *  carry someone's drawn area. */
export function trackError(where: string, error: unknown) {
  const said = String((error as Error | undefined)?.message ?? error ?? '')
    .replace(/\bhttps?:\/\/[^\s'"()]+/g, (url) => url.split(/[?#]/)[0].split('/').pop() || 'address')
    .slice(0, 150);
  // Noise that isn't a fault of the site's.
  if (!said || /ResizeObserver loop|AbortError|aborted|^Script error/i.test(said)) return;
  if (failed.has(said) || failed.size >= 5) return;
  failed.add(said);
  track('error', { what: `${where}: ${said}`, page: pageId() });
}

let started = false;
/** Wires the page: the end-of-visit send, and the clicks that need no code of
 *  their own (called once, from Shell.astro). */
export function startTracking() {
  if (started || !enabled()) return;
  started = true;
  addEventListener('load', flushWaiting, { once: true });
  if (document.readyState === 'complete') flushWaiting();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
  addEventListener('pagehide', flush);
  addEventListener('error', (e) => trackError('page', e.error ?? e.message));
  addEventListener('unhandledrejection', (e) => trackError('page', e.reason));
  document.addEventListener('click', (e) => {
    const from = e.target instanceof Element ? e.target : null;
    // A button or link that names its own event: data-track="map_tool"
    // data-track-tool="measure" is map_tool with { tool: 'measure' }.
    const tagged = from?.closest<HTMLElement>('[data-track]');
    if (tagged) {
      const data: Data = {};
      for (const [k, v] of Object.entries(tagged.dataset)) {
        if (k.length > 5 && k.startsWith('track') && v !== undefined) data[k[5].toLowerCase() + k.slice(6)] = v;
      }
      trackOnce(tagged.dataset.track!, Object.keys(data).length ? data : undefined);
      return;
    }
    const a = from?.closest<HTMLAnchorElement>('a[href]');
    if (!a) return;
    let url: URL;
    try { url = new URL(a.href, location.href); } catch { return; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    // Where it goes: the host only, never the page.
    if (url.origin !== location.origin) trackOnce('outbound', { host: url.hostname });
    else if (isMap(url.pathname) && !isMap(location.pathname)) trackOnce('to_map', { from: pageId() });
  }, { capture: true });
}
