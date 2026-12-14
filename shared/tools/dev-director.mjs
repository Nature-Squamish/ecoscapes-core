// In short: `npm run dev` only: the Story Director's Save to portal. The story
// and the photos and videos it uses, sent from the Director in this browser,
// are written straight into the story's folder (ecotour/<name>/, its words
// in <name>.md; or Home's, home/home.md), and its EcoSite's opening page
// and 360° photo if it has one (ecosite/<name>/), where git sees them, with no zip
// to unzip. Never on the built site: the route exists only while the dev
// server runs, and takes only paths of those shapes, from the Director's own page.
// Here too, the Director's narration (./narrate.py): how each card's clip
// stands, and one made into the story's folder. The voice is macOS `say`,
// unless ~/.config/ecoscapes/voice-command holds another (narrate.py --cmd).
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { PORTAL_DIR, portalPath } from '../portal-dir.mjs';

export const SAVE_PATH = '/__director/save';
export const NARRATION_PATH = '/__director/narration';
// Home's story, the few words before it (intro.md) and the front page (landing.md).
const STORY = /^(home\/(?:home|intro|landing)\.md|ecotour\/([a-z0-9]+(?:-[a-z0-9]+)*)\/\2\.md)$/;
const FILE = /^[a-z0-9]+(-[a-z0-9]+)*\.[a-z0-9]{2,5}$/;
const SITE = /^ecosite\/[a-z0-9]+(-[a-z0-9]+)*$/, SITE_FILE = /^(site\.md|pano\.jpg|pano-card\.jpg)$/;

/** What was sent, checked: the story's place and words, its media folder
 *  and files. A message for the writer if anything's wrong. */
export function checkSave(form) {
  const story = String(form.get('path') ?? ''), text = form.get('story');
  if (!STORY.test(story)) return { error: `“${story}” isn’t a place for a story (home/home.md, intro.md or landing.md, or ecotour/<name>/<name>.md).` };
  if (typeof text !== 'string' || !text.trim()) return { error: 'There’s no story to save.' };
  // Its photos and videos go beside it, in its own folder.
  const dir = path.posix.dirname(story);
  const files = form.getAll('file');
  for (const f of files) if (typeof f === 'string' || !FILE.test(f.name)) return { error: `“${typeof f === 'string' ? f : f.name}” isn’t a file name the Director makes.` };
  // Its EcoSite, if sent: the folder named for the tour, and only its own files.
  const siteDir = String(form.get('site') ?? ''), siteFiles = form.getAll('site-file');
  if (siteDir && (!SITE.test(siteDir) || siteDir !== `ecosite/${path.posix.basename(dir)}`)) return { error: `“${siteDir}” isn’t this tour’s EcoSite folder.` };
  for (const f of siteFiles) if (typeof f === 'string' || !SITE_FILE.test(f.name)) return { error: `“${typeof f === 'string' ? f : f.name}” isn’t one of an EcoSite’s files.` };
  // A form sends text with CRLF line ends: saved with plain ones, as the files are.
  return { story, dir, text: text.replace(/\r\n/g, '\n'), files, ...(siteDir ? { siteDir, siteFiles } : {}) };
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

/** ./narrate.py run on a copy of the story, its clips in the story's own
 *  folder: how they stand, or (with `line`) that card's clip made. */
export function narrate(story, text, line, at = portalPath) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'narrate-'));
  const copy = path.join(tmp, 'story.md');
  writeFileSync(copy, text);
  const args = ['shared/tools/narrate.py', copy, '--folder', at(path.posix.dirname(story))];
  if (line === null) args.push('--json');
  else {
    args.push('--card', String(line));
    const voice = path.join(homedir(), '.config/ecoscapes/voice-command');
    if (existsSync(voice)) args.push('--cmd', readFileSync(voice, 'utf8').trim(), '--ext', 'mp3');
  }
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
            if (url === voice) {
              const line = sent.has('line') ? Number(sent.get('line')) : null;
              if (line !== null && !(Number.isInteger(line) && line >= 0)) return answer(400, { error: 'Which card’s clip?' });
              const said = await narrate(got.story, got.text, line);
              if (line !== null) logger.info(`director: made ${PORTAL_DIR}/${path.posix.dirname(got.story)}/${said.audio}`);
              return answer(200, line === null ? { cards: said } : said);
            }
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
