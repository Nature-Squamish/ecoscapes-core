// In short: In dev, saving a story file (<portal>/ecotour/*.md, <portal>/ecosite/stories/*.md, <portal>/home.md), or
// the layers (layers.json, layers.built.json), redraws its pages, as saving code does.
/**
 * The story files are read off disk when a page is made (shared/story/files.ts,
 * portal/lib/story.ts), not imported, so Vite doesn't know a page depends on
 * them and a saved story stayed stale until some code changed. This watches
 * them and, on a change, passes it on as a change to the code that reads them:
 * Astro then drops its cached pages and the browser reloads, the same as if
 * that code had been saved.
 */
import path from 'node:path';
import { portalPath } from '../portal-dir.mjs';

const STORIES = [portalPath('ecotour'), portalPath('ecosite/stories'), portalPath('home.md')];
const READERS = ['shared/story/files.ts', 'portal/lib/story.ts'];
// The layers, read off disk too (shared/layers-file.mjs): a layer's words or
// colours saved, or a layer built, redraws the pages that show it.
const LAYER_FILES = [portalPath('layers.json'), portalPath('layers.built.json'), portalPath('layers.index.json'), portalPath('themes.json')];
const LAYER_READERS = ['shared/lib/layers.ts'];

export default function storyReload() {
  return {
    name: 'ecoscapes:story-reload',
    hooks: {
      'astro:config:setup': ({ updateConfig }) => {
        updateConfig({
          vite: {
            plugins: [{
              name: 'ecoscapes:story-reload',
              apply: 'serve',
              configureServer(server) {
                const root = server.config.root;
                const watched = STORIES.map((p) => path.resolve(root, p));
                server.watcher.add(watched);
                const isStory = (f) => f.endsWith('.md') && watched.some((w) => f === w || f.startsWith(w + path.sep));
                server.watcher.add(LAYER_FILES);
                const pass = (f) => {
                  const to = isStory(f) ? READERS : LAYER_FILES.includes(f) ? LAYER_READERS : [];
                  to.forEach((r) => server.watcher.emit('change', path.resolve(root, r)));
                };
                for (const ev of ['add', 'change', 'unlink']) server.watcher.on(ev, pass);
              },
            }],
          },
        });
      },
    },
  };
}
