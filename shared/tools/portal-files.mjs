// In short: How code imports a portal's files ('@portal/<file>'). A file the
// portal has is used as it is. One it doesn't have is given the empty default
// shared/portal-files.json lists for it, so a portal without connections, an
// ontology or a Home still builds. A required file that is missing stops the
// build, saying what it's for.
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import path from 'node:path';
import { PORTAL_DIR, portalPath } from '../portal-dir.mjs';
import list from '../portal-files.json' with { type: 'json' };
import { hasIndex, readThemes } from '../layers-file.mjs';
import { firstPage } from '../modules.mjs';
import { mergedBoundaries } from './boundary-folders.mjs';

/** The core: where the build runs from, as for PORTAL_DIR. Not this file's
 *  own folder, which moves when the build bundles it. */
const CORE = process.cwd();
export const PORTAL_FILES = list.files;

/** Whether the portal has a file (or folder). */
export const portalHas = (file) => existsSync(portalPath(file));

/** A portal file's default, as text (JSON for a JSON value), or undefined if
 *  the list gives it none. */
export function portalDefault(file) {
  const entry = PORTAL_FILES[file];
  if (!entry || !('default' in entry)) return undefined;
  const d = entry.default;
  if (typeof d === 'string' && d.startsWith('core:')) return readFileSync(path.join(CORE, d.slice(5)), 'utf8');
  return typeof d === 'string' ? d : JSON.stringify(d);
}

/** A portal file's text, or its default. */
export function portalText(file) {
  if (portalHas(file)) return readFileSync(portalPath(file), 'utf8');
  const d = portalDefault(file);
  if (d === undefined) throw new Error(missing(file));
  return d;
}

/** portal.md's settings, the YAML between its --- lines. Read off disk, not
 *  through astro:content, so Shell can read it (shared/brand/brand.mjs says
 *  why) and so can astro.config.mjs. */
export function portalSettings() {
  const m = portalText('portal.md').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return (m && parse(m[1])) || {};
}

const missing = (file) => {
  const entry = PORTAL_FILES[file];
  const why = !entry ? 'and shared/portal-files.json does not list it'
    : entry.need === 'required' ? 'and every portal must have it'
    : `and ${entry.need} needs it`;
  return `${PORTAL_DIR}/${file} is missing, ${why}${entry ? ` (${entry.what})` : ''}`;
};

/** The page behind each kind of first page. */
const FIRST_PAGES = { home: 'portal/HomePage.astro', tour: 'portal/HomeTour.astro', map: 'map/MapPage.astro' };

// The default's own address: the file's name in hex, and the import's query,
// so no plugin that goes by file endings (JSON, CSS, markdown) takes it.
const DEFAULT = '\0portal-default:';
const THEMES = '\0portal-themes';
const BOUNDARIES = '\0portal-boundaries-all';
const hex = (s) => Buffer.from(s).toString('hex');
const unhex = (s) => Buffer.from(s, 'hex').toString();

/** The Vite plugin behind '@portal/<file>[?raw]'. */
export default function portalFiles() {
  return {
    name: 'ecoscapes:portal-files',
    enforce: 'pre',
    // A portal without what every portal must have stops here, saying so,
    // rather than somewhere further in with a stranger error.
    buildStart() {
      const lacking = Object.entries(PORTAL_FILES).filter(([f, e]) => e.need === 'required' && !portalHas(f)).map(([f]) => f);
      if (lacking.length) this.error(`${lacking.map(missing).join('; ')}. See npm run portal -- check`);
    },
    // The boundaries/ folder watched: a file added, taken away or changed there
    // is a change to boundaries.geojson as far as what imports it goes.
    configureServer(server) {
      const dir = portalPath('boundaries');
      server.watcher.add(dir);
      server.watcher.on('all', (event, file) => {
        if (event !== 'change' && event !== 'add' && event !== 'unlink') return;
        if (file.startsWith(dir + path.sep) || file === dir) server.watcher.emit('change', portalPath('boundaries.geojson'));
      });
    },
    resolveId(source) {
      // The portal's first page, at / (firstPage() in shared/modules.mjs).
      // Chosen here so the page at / imports only the one, and carries only
      // its styles.
      if (source === '@portal-first-page') return path.resolve(FIRST_PAGES[firstPage()]);
      if (!source.startsWith('@portal/')) return null;
      const [file, query] = source.slice('@portal/'.length).split('?');
      // A synced portal's headings come from its index (shared/layers-file.mjs).
      if (file === 'themes.json' && !query && hasIndex()) return THEMES;
      // boundaries.geojson with the boundaries/ folders' files added (?raw&all).
      if (file === 'boundaries.geojson' && query?.split('&').includes('all')) return BOUNDARIES;
      if (portalHas(file)) return portalPath(file) + (query ? `?${query}` : '');
      if (portalDefault(file) === undefined) this.error(missing(file));
      return `${DEFAULT}${hex(file)}:${query ?? ''}`;
    },
    load(id) {
      if (id === THEMES) {
        this.addWatchFile(portalPath('layers.index.json'));
        if (portalHas('themes.json')) this.addWatchFile(portalPath('themes.json'));
        return `export default ${JSON.stringify(readThemes())};`;
      }
      if (id === BOUNDARIES) {
        this.addWatchFile(portalPath('boundaries.geojson'));
        const { text, read, problems } = mergedBoundaries(readFileSync(portalPath('boundaries.geojson'), 'utf8'));
        read.forEach((f) => this.addWatchFile(f));
        problems.forEach((p) => this.warn(p));
        return `export default ${JSON.stringify(text)};`;
      }
      if (!id.startsWith(DEFAULT)) return null;
      const [name, query] = id.slice(DEFAULT.length).split(':');
      const file = unhex(name);
      const text = portalDefault(file);
      // A stylesheet imported for its effect: nothing to add.
      if (file.endsWith('.css') && !query) return '';
      // JSON is imported as its value; anything else (?raw) as its text.
      if (file.endsWith('.json') || (file.endsWith('.geojson') && !query)) return `export default ${text};`;
      return `export default ${JSON.stringify(text)};`;
    },
  };
}
