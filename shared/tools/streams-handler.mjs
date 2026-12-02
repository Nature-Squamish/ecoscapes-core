// In short: A streamed layer's addresses, and the worker's answer for those
// with a key: /streams/<id> (GeoJSON shapes, one answer) or
// /streams/<id>/<z>/<x>/<y> (a tile: WMS, picture tiles or vector tiles),
// asked of its makers' service with the key added here, so the key never
// reaches the browser. Copied whole into the site's worker
// (shared/tools/tiles-worker.mjs), so it imports nothing; the dev server
// (shared/tools/dev-streams.mjs) and the build (shared/lib/layers.ts) use it too.

/** Whether a stream comes through the site: GeoJSON always (its shapes are
 *  trimmed and ordered there), tiles when they need a key (or `proxy`, for
 *  a service that won't answer another site's pages). */
export const throughSite = (s) => s.format === 'geojson' || !!s.key || !!s.proxy;

/** A tile's square in web mercator metres, as WMS asks for it. */
export function bboxOf(z, x, y) {
  const size = 40075016.68557849 / 2 ** z, o = 20037508.342789244;
  return [x * size - o, o - (y + 1) * size, (x + 1) * size - o, o - y * size].join(',');
}

/** A tiled stream's address at its service: {z}/{x}/{y}, or for WMS
 *  {bbox-epsg-3857} (which the map fills in itself), and {key} if it has one.
 *  WMS asks for its layer as PNG pictures in web mercator, in our colours
 *  (`sld`, sent with each request) or the service's own (`style`), with its
 *  `filter` if it has one (CQL, as GeoServer takes it). */
export function tileAddress(s) {
  if (s.format !== 'wms') return s.url;
  const size = s.tileSize || 256;
  const q = [
    'SERVICE=WMS', 'VERSION=1.1.1', 'REQUEST=GetMap', `LAYERS=${encodeURIComponent(s.layer)}`,
    `STYLES=${s.sld ? '' : encodeURIComponent(s.style || '')}`, 'FORMAT=image%2Fpng', 'TRANSPARENT=true', 'SRS=EPSG%3A3857',
    `WIDTH=${size}`, `HEIGHT=${size}`, 'BBOX={bbox-epsg-3857}',
    ...(s.sld ? [`SLD_BODY=${encodeURIComponent(s.sld)}`] : []),
    ...(s.filter ? [`CQL_FILTER=${encodeURIComponent(s.filter)}`] : []),
  ].join('&');
  return `${s.url}${s.url.includes('?') ? '&' : '?'}${q}`;
}

/** Some services turn away a request that doesn't say what it is. Kept at
 *  the edge for `cache` seconds where its terms allow; else never kept. */
const ask = (address, s, accept) =>
  fetch(address, {
    headers: { 'user-agent': 'EcoScapes map (open source)', accept },
    ...(s.cache ? { cf: { cacheTtl: s.cache, cacheEverything: true } } : {}),
  });
const keyed = (address, key) => address.replace('{key}', encodeURIComponent(key || ''));

/** A GeoJSON stream's shapes: { status, body }. `s` is portalStreams()'s
 *  entry for it (shared/streams.mjs), `key` the service's key, if it has
 *  one. Each shape keeps only its part (`part`: its `field`) and the name a
 *  reader is shown (`name`), bottom first; parts not listed are left out. */
export async function fetchStream(s, key) {
  let r;
  try {
    r = await ask(keyed(s.url.replace('{parts}', s.parts.join(',')), key), s, 'application/json');
  } catch {
    return { status: 502, body: 'The service did not answer.' };
  }
  // Its own words left out: an error page could repeat the address, key and all.
  if (!r.ok) return { status: 502, body: `The service said ${r.status}.` };
  let got;
  try {
    got = await r.json();
  } catch {
    return { status: 502, body: 'The service sent something other than GeoJSON.' };
  }
  const list = Array.isArray(got) ? got : Array.isArray(got?.features) ? got.features : [];
  const place = new Map(s.parts.map((p, i) => [p, i]));
  const features = list
    .filter((f) => f && f.geometry && place.has(String(f.properties?.[s.field])))
    .map((f) => ({
      type: 'Feature',
      geometry: f.geometry,
      properties: { part: String(f.properties[s.field]), ...(s.name ? { name: String(f.properties[s.name] ?? '') } : {}) },
    }))
    .sort((a, b) => place.get(a.properties.part) - place.get(b.properties.part));
  return { status: 200, body: JSON.stringify({ type: 'FeatureCollection', features }), type: 'application/geo+json' };
}

/** What a tile may be: a picture, or vector tile bytes. A WMS error comes
 *  back as XML with a 200, so the type is the test, not the status. */
const TILE_TYPES = /^(image\/(png|jpeg|webp)|application\/(x-protobuf|vnd\.mapbox-vector-tile|octet-stream))\b/;

/** One tile of a tiled stream: { status, body, type }. Nothing there (404,
 *  204) is an empty tile, which the map takes as no data. */
export async function fetchTile(s, key, z, x, y) {
  const address = keyed(tileAddress(s), key).replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{bbox-epsg-3857}', bboxOf(z, x, y));
  let r;
  try {
    r = await ask(address, s, s.format === 'mvt' ? 'application/x-protobuf' : 'image/*');
  } catch {
    return { status: 502, body: 'The service did not answer.' };
  }
  if (r.status === 404 || r.status === 204) return { status: 204, body: null };
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !TILE_TYPES.test(type)) return { status: 502, body: `The service said ${r.status}${r.ok ? `, with ${type.split(';')[0] || 'nothing'}` : ''}.` };
  return { status: 200, body: await r.arrayBuffer(), type };
}

/** Which stream and tile an address under the streams' path asks for: its
 *  id, and for a tile its z, x and y (whole numbers, on the map's grid). */
export function readPath(rest) {
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/(\d{1,2})\/(\d{1,8})\/(\d{1,8}))?$/.exec(rest);
  if (!m) return null;
  const tile = m[2] !== undefined ? { z: +m[2], x: +m[3], y: +m[4] } : null;
  if (tile && (tile.z > 24 || tile.x >= 2 ** tile.z || tile.y >= 2 ** tile.z)) return null;
  return { id: m[1], tile };
}

/** A stream's answer for an address under the streams' path: { status,
 *  body, type, cache }, the key from `keyOf(name)`. */
export async function answerStream(streams, rest, keyOf) {
  const at = readPath(rest);
  const s = at && Object.prototype.hasOwnProperty.call(streams, at.id) ? streams[at.id] : null;
  if (!s || !throughSite(s) || !!at.tile !== (s.format !== 'geojson')) return { status: 404, body: 'Not found' };
  const key = s.key ? keyOf(s.key) : '';
  if (s.key && !key) return { status: 500, body: `This layer's key isn't set: add ${s.key} as a secret in the Pages project (Settings, Variables and Secrets).` };
  const got = at.tile ? await fetchTile(s, key, at.tile.z, at.tile.x, at.tile.y) : await fetchStream(s, key);
  return { ...got, cache: got.status === 200 && s.cache ? `public, max-age=${s.cache}` : 'no-store' };
}

/** A request answered, if it's for a stream (else null). `cfg` is
 *  { prefix, streams }: the streams' path under the site's base, and
 *  portalStreams(). `env` holds the keys, by the names the streams give. */
export async function handleStreams(request, env, cfg) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(cfg.prefix)) return null;
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { allow: 'GET' } });
  const r = await answerStream(cfg.streams, url.pathname.slice(cfg.prefix.length), (name) => env[name]);
  return new Response(r.body, {
    status: r.status,
    headers: { 'content-type': r.status === 200 ? r.type : 'text/plain; charset=utf-8', 'cache-control': r.cache || 'no-store'  },
  });
}
