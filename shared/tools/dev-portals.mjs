// In short: /dev/portals/, a page for `npm run dev` only (never in a build):
// every portal in this repo's portals/ folder, what each one has, and a
// button that opens it. One dev server runs one portal (PORTAL_DIR), so
// opening another starts a second dev server for it on its own port, and the
// page sends you there once it's up. Those servers stop when this one does.
// Handy for showing how one core makes several portals.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { PORTAL_ABS } from '../portal-dir.mjs';
import { MODULES } from '../modules.mjs';

const ROOT = process.cwd();
const PORTALS = path.join(ROOT, 'portals');
const ASTRO = path.join(ROOT, 'node_modules', '.bin', 'astro');
/** Set on the dev servers this page starts: where the page itself is. */
const HOME = process.env.ECOSCAPES_PORTALS_HOME;
const FIRST_PORT = 4331;

/** The portals in portals/, each a folder with a portal.md. */
function portals() {
  if (!existsSync(PORTALS)) return [];
  return readdirSync(PORTALS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(PORTALS, d.name, 'portal.md')))
    .map((d) => d.name).sort();
}

/** What a portal holds, read off its folder (as the build would). */
function about(id) {
  const dir = path.join(PORTALS, id);
  const has = (f) => existsSync(path.join(dir, f));
  // A tour is a folder with its own eagle-<name>.md; a site, one with a site.md.
  const md = (f, file) => (has(f) ? readdirSync(path.join(dir, f)).filter((n) => [file(n)].flat().some((x) => has(`${f}/${n}/${x}`))).length : 0);
  const m = readFileSync(path.join(dir, 'portal.md'), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const s = (m && parse(m[1])) || {};
  const layers = has('layers.index.json') ? JSON.parse(readFileSync(path.join(dir, 'layers.index.json'), 'utf8')).layers.length : 0;
  const modules = Object.entries(MODULES)
    .filter(([key, mod]) => s.modules?.[key] !== false && (!mod.needs || has(mod.needs)))
    .map(([, mod]) => mod.name);
  return {
    id, dir: path.relative(ROOT, dir),
    title: s.app?.name || s.title || id,
    area: s.title || '',
    org: s.org?.name || '',
    colours: s.brand?.colours || {},
    font: s.brand?.font || '',
    opens: has('home/home.md') ? 'Home' : (has('story/home/eagle-home.md') || has('story/home/home.md')) && s.modules?.stories !== false ? 'its home tour' : 'the Map',
    header: has('header') ? 'WordPress header' : '',
    modules, tours: md('story', (n) => [`eagle-${n}.md`, `${n}.md`]), sites: md('story', () => 'site.md'),
    layers,
    tiles: s.tiles?.host ? `${s.tiles.host.replace(/^https?:\/\//, '')}/${s.tiles.folder || ''}` : s.tiles?.bucket ? `R2 ${s.tiles.bucket}, served by the site` : 'public/tiles',
    files: readdirSync(dir).filter((n) => !n.startsWith('.')).length,
    current: path.resolve(dir) === PORTAL_ABS,
  };
}

/** The dev servers started from here, by portal id. */
const started = new Map();

/** Whether a dev server is answering on a port, and for which portal. */
async function who(port) {
  try {
    const r = await fetch(`http://localhost:${port}/dev/portal.json`, { signal: AbortSignal.timeout(1500) });
    return r.ok ? (await r.json()).portal : 'other';
  } catch { return null; }
}

/** Start (or find) the dev server for a portal; its port. */
async function start(id, homeUrl) {
  const s = started.get(id);
  if (s && s.child.exitCode === null) return s.port;
  const want = path.join(PORTALS, id);
  for (let port = FIRST_PORT; port < FIRST_PORT + 40; port++) {
    const there = await who(port);
    if (there === want) return port;           // already running (a server left from before)
    if (there !== null) continue;              // something else on it
    if ([...started.values()].some((x) => x.port === port)) continue;
    const child = spawn(ASTRO, ['dev', '--port', String(port), '--ignore-lock'], {
      cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, PORTAL_DIR: `portals/${id}`, ECOSCAPES_PORTALS_HOME: homeUrl },
    });
    started.set(id, { port, child });
    stopOnExit();
    return port;
  }
  throw new Error('no free port between 4331 and 4370');
}

function stopAll() {
  for (const { child } of started.values()) if (child.exitCode === null) child.kill('SIGTERM');
}
// Only once a server has been started, which only the dev page does: at import,
// a Ctrl-C in astro build would be caught too.
let watching = false;
function stopOnExit() {
  if (watching) return;
  watching = true;
  process.on('exit', stopAll);
  for (const [sig, n] of [['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]]) process.once(sig, () => { stopAll(); process.exit(128 + n); });
}

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function page(list) {
  const card = (p) => {
    const sw = ['bg', 'panel', 'button', 'accent', 'ink'].filter((k) => p.colours[k])
      .map((k) => `<span title="${k} ${esc(p.colours[k])}" style="background:${esc(p.colours[k])}"></span>`).join('');
    const layers = p.layers || 'none';
    return `<article class="${p.current ? 'current' : ''}" style="--bg:${esc(p.colours.bg || '#1b2533')};--accent:${esc(p.colours.accent || '#ffc72c')};--ink:${esc(p.colours.ink || '#fff')}">
  <header><h2>${esc(p.title)}</h2><code>${esc(p.dir)}/</code></header>
  <p class="org">${esc(p.org || '—')}${p.area ? ` · ${esc(p.area)}` : ''}</p>
  <div class="sw">${sw}${p.font ? `<em>${esc(p.font)}</em>` : ''}</div>
  <dl>
    <dt>Opens on</dt><dd>${p.opens}${p.header ? ` · ${p.header}` : ''}</dd>
    <dt>Modules</dt><dd>Map${p.modules.length ? ', ' + p.modules.join(', ') : ''}</dd>
    <dt>Content</dt><dd>${p.tours} tour${p.tours === 1 ? '' : 's'}, ${p.sites} site${p.sites === 1 ? '' : 's'}</dd>
    <dt>Layers</dt><dd>${esc(layers)}</dd>
    <dt>Tiles</dt><dd>${esc(p.tiles)}</dd>
    <dt>Folder</dt><dd>${p.files} files and folders</dd>
  </dl>
  ${p.current ? '<a class="go" href="/">Open (this server)</a>' : `<a class="go" href="/dev/portals/open/${esc(p.id)}">Open</a>`}
</article>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Portals (dev)</title><style>
body{margin:0;background:#0b1622;color:#e8eef4;font:15px/1.45 system-ui,sans-serif;padding:32px 16px}
main{max-width:1100px;margin:0 auto}h1{margin:0 0 4px;font-size:24px}.lede{color:#9fb0c0;margin:0 0 24px;max-width:70ch}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}
article{background:var(--bg);color:var(--ink);border:1px solid #ffffff22;border-radius:10px;padding:18px;display:flex;flex-direction:column;gap:10px}
article.current{outline:2px solid var(--accent)}
header{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}h2{margin:0;font-size:18px}
code{font-size:12px;opacity:.7}.org{margin:0;opacity:.8}
.sw{display:flex;gap:4px;align-items:center}.sw span{width:22px;height:22px;border-radius:4px;border:1px solid #ffffff33}.sw em{margin-left:8px;font-size:13px;opacity:.75}
dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:14px}dt{opacity:.6}dd{margin:0}
.go{margin-top:auto;align-self:flex-start;background:var(--accent);color:var(--bg);font-weight:600;text-decoration:none;padding:8px 16px;border-radius:999px}
</style></head><body><main>
<h1>Portals</h1>
<p class="lede">Every portal in <code>portals/</code>. The code is the same for all of them; each folder only says what's different.
Opening one starts its own dev server (it takes a few seconds the first time). Dev only: this page is never built.</p>
<div class="grid">${list.map(card).join('\n')}</div>
</main></body></html>`;
}

function waiting(id) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Starting ${esc(id)}</title>
<style>body{margin:0;background:#0b1622;color:#e8eef4;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:16px}</style></head>
<body><p id="m">Starting the dev server for <b>${esc(id)}</b>…</p><script>
const t0=Date.now();(async function poll(){try{const r=await fetch('/dev/portals/status/${encodeURIComponent(id)}');const j=await r.json();
if(j.url){location.href=j.url;return}if(j.error){document.getElementById('m').textContent=j.error;return}}catch{}
if(Date.now()-t0>90000){document.getElementById('m').textContent='It hasn\\'t started after 90 seconds. Try PORTAL_DIR=portals/${esc(id)} npm run dev in a terminal to see why.';return}
setTimeout(poll,800)})();</script></body></html>`;
}

/** The Vite plugin: dev server only. */
export default function devPortals() {
  return {
    name: 'ecoscapes-dev-portals',
    apply: 'serve',
    configureServer(server) {
      server.httpServer?.once('close', stopAll);
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url || '').split('?')[0];
        if (!url.startsWith('/dev/portal')) return next();
        const send = (code, type, body) => { res.statusCode = code; res.setHeader('content-type', type); res.end(body); };
        const json = (o) => send(200, 'application/json', JSON.stringify(o));
        try {
          if (url === '/dev/portal.json') return json({ portal: PORTAL_ABS });
          // A server started from the page sends you back to the page's own.
          if (HOME && url.startsWith('/dev/portals')) { res.statusCode = 302; res.setHeader('location', `${HOME}/dev/portals/`); return res.end(); }
          if (url === '/dev/portals' || url === '/dev/portals/') return send(200, 'text/html', page(portals().map(about)));
          const [, action, id] = url.match(/^\/dev\/portals\/(open|status)\/([\w-]+)\/?$/) || [];
          if (!id || !portals().includes(id)) return send(404, 'text/plain', 'No such portal');
          if (path.join(PORTALS, id) === PORTAL_ABS) { res.statusCode = 302; res.setHeader('location', '/'); return res.end(); }
          const host = (req.headers.host || 'localhost').split(':')[0];
          const homeUrl = `http://${req.headers.host}`;
          const port = await start(id, homeUrl);
          if (action === 'open') return send(200, 'text/html', waiting(id));
          const s = started.get(id);
          if (s && s.child.exitCode !== null) { started.delete(id); return json({ error: `The dev server for ${id} stopped (exit ${s.child.exitCode}). Run PORTAL_DIR=portals/${id} npm run dev to see why.` }); }
          return json((await who(port)) ? { url: `http://${host}:${port}/` } : {});
        } catch (e) { return send(500, 'text/plain', String(e?.message || e)); }
      });
    },
  };
}
