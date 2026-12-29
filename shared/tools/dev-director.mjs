// In short: `npm run dev` only: the Story Director's Save to portal. The story
// and the photos and videos it uses, sent from the Director in this browser,
// are written straight into the story's folder (story/<name>/, its words
// in <name>.md; or Home's, home/home.md; or the stories page's groups,
// stories.md, words only), and its site add-on if it has one
// (site.md and the 360° photo, in the same folder), where git sees them, with no zip
// to unzip. Never on the built site: the route exists only while the dev
// server runs, and takes only paths of those shapes, from the Director's own page.
// Here too, the Director's narration (./narrate.py): how each card's
// recording stands.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { PORTAL_DIR, portalPath } from '../portal-dir.mjs';

export const SAVE_PATH = '/__director/save';
export const NARRATION_PATH = '/__director/narration';
// Home's story, the few words before it in each view (intro-story-view.md,
// intro-explore-view.md, or intro.md) and the front page (landing.md). A story
// in story/ may be its version for a level of reader (shared/lib/reader.ts).
const STORY = /^(home\/(?:home|intro(?:-story-view|-explore-view)?|landing)\.md|story\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(?:(?:eagle|raven|bear)-)?\2\.md)$/;
// The stories page's groups: words only, at the portal's root.
const STORIES_PAGE = 'stories.md';
const FILE = /^[a-z0-9]+(-[a-z0-9]+)*\.(?:[a-z0-9]{2,5}|geojson)$/;
const SITE_FILE = /^(site\.md|pano\.jpg|pano-card\.jpg)$/;

/** What was sent, checked: the story's place and words, its media folder
 *  and files. A message for the writer if anything's wrong. */
export function checkSave(form) {
  const story = String(form.get('path') ?? ''), text = form.get('story');
  if (!STORY.test(story) && story !== STORIES_PAGE) return { error: `“${story}” isn’t a place for a story (home/home.md, an intro or landing.md, story/<name>/eagle-<name>.md, or stories.md).` };
  if (typeof text !== 'string' || !text.trim()) return { error: 'There’s no story to save.' };
  // Its photos and videos go beside it, in its own folder.
  const dir = path.posix.dirname(story);
  const files = form.getAll('file');
  if (story === STORIES_PAGE && files.length) return { error: 'The stories page has no files of its own.' };
  for (const f of files) if (typeof f === 'string' || !FILE.test(f.name)) return { error: `“${typeof f === 'string' ? f : f.name}” isn’t a file name the Director makes.` };
  // Its site add-on, if sent: only a tour's, and only its own files.
  const siteFiles = form.getAll('site-file');
  if (siteFiles.length && !story.startsWith('story/')) return { error: 'Only a story in story/ can be a site.' };
  for (const f of siteFiles) if (typeof f === 'string' || !SITE_FILE.test(f.name)) return { error: `“${typeof f === 'string' ? f : f.name}” isn’t one of a site’s files.` };
  // The story's other versions, sent with it: words only, in the same folder.
  const also = form.getAll('version');
  for (const f of also) if (typeof f === 'string' || !story.startsWith('story/') || !STORY.test(`${dir}/${f.name}`)) return { error: `“${typeof f === 'string' ? f : f.name}” isn’t a version of this story.` };
  // A form sends text with CRLF line ends: saved with plain ones, as the files are.
  return { story, dir, text: text.replace(/\r\n/g, '\n'), files, siteFiles, also };
}

/** The story and its files written into the portal: what was new, changed or the same. */
export async function writeSave({ story, dir, text, files, siteFiles = [], also = [] }, at = portalPath) {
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
  for (const f of own) put(`${dir}/${f.name}`, Buffer.from(await f.arrayBuffer()));
  for (const f of also) put(`${dir}/${f.name}`, Buffer.from(await f.arrayBuffer()));
  // The story last, so its pages (redrawn when it's saved) find their photos there.
  put(story, Buffer.from(text.endsWith('\n') ? text : `${text}\n`));
  return out;
}

/** How each card's clip stands: ./narrate.py run on a copy of the story, its
 *  clips looked for in the story's own folder. */
export function narrate(story, text, at = portalPath) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'narrate-'));
  const copy = path.join(tmp, 'story.md');
  writeFileSync(copy, text);
  const args = ['shared/tools/narrate.py', copy, '--folder', at(path.posix.dirname(story)), '--json'];
  return new Promise((ok, no) =>
    execFile('python3', args, { timeout: 180_000, maxBuffer: 4 << 20 }, (e, out, err) => {
      rmSync(tmp, { recursive: true, force: true });
      if (e) return no(new Error(err.trim().split('\n').pop() || e.message));
      try {
        ok(JSON.parse(out.trim().split('\n').pop()));
      } catch {
        no(new Error('the narration tool said something unexpected'));
      }
    }),
  );
}

/** @param {string} base the site's base path */
export default function devDirector(base = '/') {
  const route = `${base.replace(/\/$/, '')}${SAVE_PATH}`;
  const voice = `${base.replace(/\/$/, '')}${NARRATION_PATH}`;
  return {
    name: 'ecoscapes:dev-director',
    hooks: {
      'astro:server:setup': ({ server, logger }) => {
        server.middlewares.use(async (req, res, next) => {
          const url = req.url?.split('?')[0];
          if (url !== route && url !== voice) return next();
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
            const sent = await request.formData();
            const got = checkSave(sent);
            if ('error' in got) return answer(400, got);
            if (url === voice) return answer(200, { cards: await narrate(got.story, got.text) });
            const out = await writeSave(got);
            logger.info(`director: saved ${PORTAL_DIR}/${out.story}${out.wrote.length > 1 || (out.wrote.length && !out.wrote.includes(out.story)) ? ` and ${out.wrote.filter((w) => w !== out.story).length} media file(s)` : ''}`);
            answer(200, { ...out, portal: PORTAL_DIR });
          } catch (e) {
            logger.error(`director: ${e?.stack || e}`);
            answer(500, { error: url === voice ? `The narration tool stopped: ${e.message}` : 'The dev server couldn’t save it. The terminal says why.' });
          }
        });
      },
    },
  };
}
