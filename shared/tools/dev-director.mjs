// In short: `npm run dev` only: the Story Director's Save to portal. The story
// and the photos and videos it uses, sent from the Director in this browser,
// are written straight into the portal folder (ecotour/<name>.md or home.md,
// and media/stories/<name>/ or media/home/), and its EcoSite's opening page
// and 360° photo if it has one (ecosite/<name>/), where git sees them, with no zip
// to unzip. Never on the built site: the route exists only while the dev
// server runs, and takes only paths of those shapes, from the Director's own page.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { PORTAL_DIR, portalPath } from '../portal-dir.mjs';

export const SAVE_PATH = '/__director/save';
const STORY = /^(home\.md|ecotour\/[a-z0-9]+(-[a-z0-9]+)*\.md)$/;
const MEDIA = /^media\/(home|stories\/[a-z0-9]+(-[a-z0-9]+)*)$/;
const FILE = /^[a-z0-9]+(-[a-z0-9]+)*\.[a-z0-9]{2,5}$/;
const SITE = /^ecosite\/[a-z0-9]+(-[a-z0-9]+)*$/, SITE_FILE = /^(site\.md|pano\.jpg|pano-card\.jpg)$/;

/** What was sent, checked: the story's place and words, its media folder
 *  and files. A message for the writer if anything's wrong. */
export function checkSave(form) {
  const story = String(form.get('path') ?? ''), dir = String(form.get('media') ?? ''), text = form.get('story');
  if (!STORY.test(story)) return { error: `“${story}” isn’t a place for a story (home.md or ecotour/<name>.md).` };
  if (typeof text !== 'string' || !text.trim()) return { error: 'There’s no story to save.' };
  if (!MEDIA.test(dir)) return { error: `“${dir}” isn’t a story’s media folder.` };
  const files = form.getAll('file');
  for (const f of files) if (typeof f === 'string' || !FILE.test(f.name)) return { error: `“${typeof f === 'string' ? f : f.name}” isn’t a file name the Director makes.` };
  // Its EcoSite, if sent: the folder named for the tour, and only its own files.
  const siteDir = String(form.get('site') ?? ''), siteFiles = form.getAll('site-file');
  if (siteDir && (!SITE.test(siteDir) || siteDir !== `ecosite/${story.replace(/^ecotour\/|\.md$/g, '')}`)) return { error: `“${siteDir}” isn’t this tour’s EcoSite folder.` };
  for (const f of siteFiles) if (typeof f === 'string' || !SITE_FILE.test(f.name)) return { error: `“${typeof f === 'string' ? f : f.name}” isn’t one of an EcoSite’s files.` };
  return { story, dir, text, files, ...(siteDir ? { siteDir, siteFiles } : {}) };
}

/** The story and its files written into the portal: what was new, changed or the same. */
export async function writeSave({ story, dir, text, files, siteDir, siteFiles = [] }, at = portalPath) {
  const out = { story, wrote: [], same: [] };
  const put = (rel, bytes) => {
    const p = at(rel);
    if (existsSync(p) && Buffer.compare(readFileSync(p), bytes) === 0) return void out.same.push(rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, bytes);
    out.wrote.push(rel);
  };
  for (const f of files) put(`${dir}/${f.name}`, Buffer.from(await f.arrayBuffer()));
  // The site's photos before its site.md, which its page is drawn from.
  const own = [...siteFiles].sort((a, b) => Number(a.name === 'site.md') - Number(b.name === 'site.md'));
  for (const f of own) put(`${siteDir}/${f.name}`, Buffer.from(await f.arrayBuffer()));
  // The story last, so its pages (redrawn when it's saved) find their photos there.
  put(story, Buffer.from(text.endsWith('\n') ? text : `${text}\n`));
  return out;
}

/** @param {string} base the site's base path */
export default function devDirector(base = '/') {
  const route = `${base.replace(/\/$/, '')}${SAVE_PATH}`;
  return {
    name: 'ecoscapes:dev-director',
    hooks: {
      'astro:server:setup': ({ server, logger }) => {
        server.middlewares.use(async (req, res, next) => {
          if (req.url?.split('?')[0] !== route) return next();
          const answer = (status, body) => ((res.statusCode = status), res.setHeader('content-type', 'application/json'), res.end(JSON.stringify(body)));
          // Only a POST from a page of this dev server, not another site in the same browser.
          const host = req.headers.host;
          let from = '';
          try {
            from = new URL(req.headers.origin || '').host;
          } catch {}
          if (req.method !== 'POST') return answer(405, { error: 'Send the story with POST.' });
          if (!host || from !== host || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return answer(403, { error: 'Only the Story Director on this dev server can save here.' });
          try {
            const request = new Request(`http://${host}${req.url}`, { method: 'POST', headers: /** @type {any} */ (req.headers), body: /** @type {any} */ (Readable.toWeb(req)), duplex: 'half' });
            const got = checkSave(await request.formData());
            if ('error' in got) return answer(400, got);
            const out = await writeSave(got);
            logger.info(`director: saved ${PORTAL_DIR}/${out.story}${out.wrote.length > 1 || (out.wrote.length && !out.wrote.includes(out.story)) ? ` and ${out.wrote.filter((w) => w !== out.story).length} media file(s)` : ''}`);
            answer(200, { ...out, portal: PORTAL_DIR });
          } catch (e) {
            logger.error(`director save: ${e?.stack || e}`);
            answer(500, { error: 'The dev server couldn’t save it. The terminal says why.' });
          }
        });
      },
    },
  };
}
