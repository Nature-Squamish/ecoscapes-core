// In short: The portal pages that aren't stories, edited in the Story
// Director: the front page (home/landing.md), its words and cards; the few
// words heard before Part 1 in Story view (home/intro-story-view.md), with their
// clip; and, under npm run dev, the stories page's groups (stories.md).
// Each is kept in this browser until the portal has it, saved straight in
// under npm run dev, or downloaded.
import { isMap, parseDocument } from 'yaml';
import { INTRO_KEY } from '../shared/story/preview';
import { storyCategory } from '../shared/story/parse';
import { readStoriesFile, writeStoriesFile } from './lib/stories-file';
import { askNarration, playClip, type ClipStatus } from './narration';
import { zipStory } from './media';
import { esc, store, type Config } from './state';

const LANDING_KEY = 'ecoscapes-director-landing', STORIES_KEY = 'ecoscapes-director-stories-page';
type Kept = { text: string; base: string };

type Ctx = {
  cfg: Config;
  dlg: HTMLDialogElement;
  note(html: string): void;
  /** Said after the reload a saved file brings. */
  saved(html: string): void;
  /** The words before Part 1, played over the story in Story view. */
  showIntro(): void;
};

export function createPages(o: Ctx) {
  const { cfg, dlg } = o;
  /** The one being edited: what's kept here, unless the portal's has changed since. */
  const open = (key: string, portal: string) => {
    const kept = store.get<Kept | null>(key, null);
    return kept && kept.base === portal ? kept.text : portal;
  };
  const keep = (key: string, text: string, base: string) => store.set(key, { text, base } satisfies Kept);
  const buttons = (more = '') =>
    `<div class="d-btns"><button type="button" class="pill" data-close>Close</button>${more}` +
    `<button type="button" class="pill gold" data-save>${cfg.devSave ? 'Save to portal' : 'Download'}</button></div>`;

  /** Into the portal (npm run dev), or down as a zip laid out as the portal is. */
  async function save(file: string, text: string, portal: string, path = `home/${file}`) {
    if (!cfg.devSave) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await zipStory(path, text, 'home', []));
      a.download = file.replace('.md', '.zip');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      return o.note(`Downloaded. Put <code>${esc(path)}</code> into <code>${esc(cfg.portalDir)}/</code>.`);
    }
    if (portal && text !== portal && !confirm(`This replaces ${cfg.portalDir}/${path} with what you have here. Git keeps the one there now, so you can get it back. Save it?`)) return;
    const form = new FormData();
    form.set('path', path);
    form.set('story', text);
    try {
      const r = await fetch(cfg.devSave, { method: 'POST', body: form });
      const got = await r.json().catch(() => ({ error: `The dev server answered ${r.status}.` }));
      if (!r.ok || got.error) return o.note(esc(got.error ?? `The dev server answered ${r.status}.`));
      const said = got.wrote.length ? `Saved <code>${esc(`${got.portal}/${path}`)}</code>.` : 'Nothing to save: the portal already has this.';
      o.saved(said);
      o.note(said);
      dlg.close();
      return got.wrote.length > 0;
    } catch {
      o.note('Couldn’t reach the dev server. Is <code>npm run dev</code> still running?');
    }
  }

  // ---- The front page: home/landing.md, a YAML block at its top ----
  function front() {
    const portal = cfg.landing ?? '';
    let text = open(LANDING_KEY, portal);
    const m = text.match(/^(---\r?\n)([\s\S]*?)(\r?\n---)/);
    if (!m) return o.note('The front page file couldn’t be read. It should start with its settings between two lines of <code>---</code>.');
    const rest = text.slice(m[0].length);
    const doc = parseDocument(m[2]);
    if (doc.errors.length || !isMap(doc.contents)) return o.note('The front page file has a mistake in its settings, so it can’t be edited here.');
    const data = doc.toJS() as { title?: string; text?: string; data?: string; cards?: any[]; end_cards?: any[] };

    const field = (label: string, path: (string | number)[], v = '', rows = 0) =>
      `<label class="field"><span>${label}</span>` +
      (rows
        ? `<textarea rows="${rows}" data-p='${JSON.stringify(path)}' spellcheck="true">${esc(v.trim())}</textarea>`
        : `<input type="text" data-p='${JSON.stringify(path)}' value="${esc(v)}" spellcheck="true" />`) +
      '</label>';
    const cards = (key: 'cards' | 'end_cards', name: (i: number) => string) =>
      (data[key] ?? []).map((c, i) => `<fieldset><legend>${name(i)}</legend>${field('Name', [key, i, 'title'], c.title)}${field('Line under it', [key, i, 'text'], c.text)}${field('Goes to', [key, i, 'link'], c.link)}</fieldset>`).join('');

    dlg.innerHTML =
      '<div class="d-in"><h2>Front page</h2><p>The first screen of the site, ahead of the home story.</p>' +
      field('Heading', ['title'], data.title, 2) + field('Words under it', ['text'], data.text, 3) +
      cards('cards', (i) => (i ? `Link ${i}` : 'Main button')) +
      (data.end_cards?.length ? `<h3>At the end of the story</h3>${cards('end_cards', (i) => `Card ${i + 1}`)}` : '') +
      (data.data !== undefined ? field('Where the data can be downloaded', ['data'], data.data) : '') +
      buttons(cfg.devSave ? `<a class="pill d-get" href="${esc(cfg.base)}" target="_blank" rel="noopener">See the front page</a>` : '') + '</div>';

    dlg.querySelector('.d-in')!.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (!t.dataset.p) return;
      const path = JSON.parse(t.dataset.p) as (string | number)[];
      // An emptied line that was never there isn't written in.
      if (!t.value.trim() && path.at(-1) === 'text' && path.length > 1) doc.deleteIn(path);
      else doc.setIn(path, t.value);
      text = `${m[1]}${doc.toString({ lineWidth: 0, flowCollectionPadding: false }).replace(/\n$/, '')}${m[3]}${rest}`;
      keep(LANDING_KEY, text, portal);
    });
    dlg.querySelector('[data-save]')!.addEventListener('click', () => {
      // Without these the site won't build.
      const now = doc.toJS();
      if ([...(now.cards ?? []), ...(now.end_cards ?? [])].some((c: any) => !String(c.title ?? '').trim() || !String(c.link ?? '').trim()))
        return o.note('Every card needs a name and somewhere to go.');
      void save('landing.md', text, portal);
    });
    dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
    dlg.showModal();
    dlg.scrollTop = 0;
  }

  // ---- Before Part 1: home/intro-story-view.md, written like one card ----
  const line = (t: string, key: string) => t.match(new RegExp(`^${key}:[ \\t]*(.*)$`, 'm'))?.[1].trim() ?? '';
  /** A card's `key:` line set, added under its heading, or (empty) taken out. */
  const setLine = (t: string, key: string, v: string) => {
    const has = new RegExp(`^${key}:.*(\\n|$)`, 'm');
    if (!v) return t.replace(has, '');
    if (has.test(t)) return t.replace(has, (_, end) => `${key}: ${v}${end}`);
    return t.replace(/^#\s.*$/m, (h) => `${h}\n${key}: ${v}`);
  };

  function intro() {
    const portal = cfg.intro ?? '';
    let text = open(INTRO_KEY, portal || '# Before you start\n');
    let status: ClipStatus | undefined;
    keep(INTRO_KEY, text, portal || '# Before you start\n');

    dlg.innerHTML =
      '<div class="d-in"><h2>Before the story starts</h2><p>A few spoken words on how the story works. A first-time reader hears them once, over the map, before Part 1 in Story view.</p>' +
      `<label class="field"><span>Heading</span><input type="text" data-f="title" value="${esc(text.match(/^#\s+(.*?)\s*(?:\{#.*\})?$/m)?.[1] ?? '')}" /></label>` +
      `<label class="field"><span>What the voice says, and the captions</span><textarea rows="9" data-f="narration" spellcheck="true">${esc(line(text, 'narration'))}</textarea></label>` +
      '<div class="nar"></div>' +
      buttons('<button type="button" class="pill blue" data-show>Show it over the story</button>') + '</div>';
    const area = dlg.querySelector<HTMLTextAreaElement>('[data-f="narration"]')!;
    const nar = dlg.querySelector<HTMLElement>('.nar')!;
    const store_ = () => keep(INTRO_KEY, text, portal || '# Before you start\n');
    const media = `${cfg.base.replace(/\/$/, '')}/media/home/`;

    function draw() {
      // A recording's captions file is what readers see, so the box shows it.
      area.readOnly = status?.state === 'recording';
      area.value = status?.state === 'recording' ? status.said! : line(text, 'narration');
      const clip = status?.clip || line(text, 'audio');
      const say = !status
        ? (cfg.devNarrate ? 'Checking its clip…' : '')
        : {
            none: 'No recording yet. Put its mp3 and <code>.vtt</code> in the <code>home</code> folder.',
            missing: `Its clip, <code>${esc(status.clip)}</code>, isn’t in the <code>home</code> folder.`,
            ok: 'Its clip is up to date.',
            changed: '<b>Out of date.</b> The words have changed since the clip was made.',
            recording: `Your own recording, <code>${esc(status.clip)}</code>. Its captions come from <code>${esc(status.captions ?? '')}</code>, so change the words there.`,
            own: `Your own clip, <code>${esc(status.clip)}</code>.`,
            elsewhere: 'Its clip is on another site.',
          }[status.state];
      nar.classList.toggle('stale', status?.state === 'changed' || status?.state === 'missing');
      nar.innerHTML = `<p>${say}</p>` +
        (clip && status?.state !== 'missing' && status?.state !== 'none' ? '<div class="btns"><button type="button" class="pill sm" data-nar="play">Play the clip</button></div>' : '');
    }
    let soon = 0;
    async function check() {
      if (!cfg.devNarrate) return;
      const asked = text;
      try {
        const got = await askNarration(cfg.devNarrate, `home/${cfg.introFile ?? 'intro-story-view.md'}`, asked);
        if (asked !== text) return;
        status = got.cards[0];
        const rec = status?.state === 'recording' ? { x: { clip: status.clip, narration: status.said!, cues: status.cues! } } : {};
        store.set(`${INTRO_KEY}-recording`, { story: media, cards: rec });
      } catch (e) {
        status = undefined;
        return void (nar.innerHTML = `<p>${esc((e as Error).message)}</p>`);
      }
      draw();
    }
    draw();
    void check();

    dlg.querySelector('.d-in')!.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.f === 'title') text = text.replace(/^#\s+.*?(\s*\{#.*\})?$/m, (_, id) => `# ${t.value.trim()}${id ?? ''}`);
      else if (t.dataset.f === 'narration' && !t.readOnly) text = setLine(text, 'narration', t.value.replace(/\s*\n\s*/g, ' '));
      else return;
      store_();
      clearTimeout(soon);
      // The box is left alone while it's typed in; the clip's line catches up.
      soon = window.setTimeout(async () => {
        const at = document.activeElement === area ? [area.selectionStart, area.selectionEnd] : null;
        const was = area.value;
        await check();
        if (at && area.value !== was && !area.readOnly) ((area.value = was), area.setSelectionRange(at[0], at[1]));
      }, 700);
    });
    nar.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-nar]');
      if (b) playClip(`${media}${status?.clip || line(text, 'audio')}`, b, o.note);
    });
    dlg.querySelector('[data-show]')!.addEventListener('click', () => {
      if (!line(text, 'narration') && !line(text, 'audio')) return o.note('Write what the voice says first.');
      dlg.close();
      o.showIntro();
    });
    dlg.querySelector('[data-save]')!.addEventListener('click', () => void save(cfg.introFile ?? 'intro-story-view.md', text.endsWith('\n') ? text : `${text}\n`, portal));
    dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
    dlg.showModal();
    dlg.scrollTop = 0;
  }

  // ---- The stories page: stories.md, its groups and the stories in each ----
  function list() {
    const portal = cfg.storiesPage ?? '';
    const f = readStoriesFile(open(STORIES_KEY, portal));
    /** The portal's stories, Home's aside (it has no card there), by file name. */
    const all = new Map(cfg.stories.filter((s) => s.kind === 'Tour').map((s) => [s.file.replace(/^.*\//, '').replace(/\.md$/, ''), s]));
    let changed = false;
    const btn = (act: string, label: string, sign: string, off = false) => `<button type="button" class="sp-b" data-sp="${act}" aria-label="${esc(label)}" title="${esc(label)}"${off ? ' disabled' : ''}>${sign}</button>`;

    function draw() {
      const loose = [...all].filter(([slug]) => !f.groups.some((g) => g.stories.includes(slug)));
      dlg.innerHTML =
        '<div class="d-in"><h2>Stories page</h2><p>The groups on the stories page, and the stories in each. The first group is also <b>Main stories</b> in the Director’s Stories menu.</p>' +
        `<label class="field"><span>Heading</span><input type="text" data-f="title" value="${esc(f.title)}" /></label>` +
        `<label class="field"><span>Words under it</span><textarea rows="2" data-f="lede" spellcheck="true">${esc(f.lede)}</textarea></label>` +
        f.groups.map((g, i) => {
          const name = g.title || `Group ${i + 1}`, spare = [...all].filter(([slug]) => !g.stories.includes(slug));
          return `<fieldset data-g="${i}"><legend>${i ? `Group ${i + 1}` : 'First group'}</legend>` +
            `<div class="sp-row"><input type="text" data-f="name" value="${esc(g.title)}" placeholder="Group name" aria-label="Group name" />` +
            btn('g-up', `Move ${name} up`, '↑', !i) + btn('g-down', `Move ${name} down`, '↓', i === f.groups.length - 1) + btn('g-out', `Remove the group ${name}`, '×') + '</div>' +
            `<label class="field"><span>A line about it</span><textarea rows="2" data-f="words" spellcheck="true">${esc(g.words)}</textarea></label>` +
            `<ul class="sp-list">${g.stories.map((slug, n) => {
              const s = all.get(slug), said = s?.name ?? slug;
              return `<li data-n="${n}"${s ? '' : ' class="gone"'}><span>${esc(said)}${s ? '' : ' (no such story, take it out)'}</span>` +
                btn('up', `Move ${said} up`, '↑', !n) + btn('down', `Move ${said} down`, '↓', n === g.stories.length - 1) + btn('out', `Take ${said} out of ${name}`, '×') + '</li>';
            }).join('') || '<li class="none">No stories yet. A group with none isn’t shown.</li>'}</ul>` +
            (spare.length ? `<select data-f="add" aria-label="Add a story to ${esc(name)}"><option value="">+ Add a story</option>${spare.map(([slug, s]) => `<option value="${esc(slug)}">${esc(s.name)}</option>`).join('')}</select>` : '') +
            '</fieldset>';
        }).join('') +
        '<p class="sp-add"><button type="button" class="pill" data-sp="g-add">+ Add a group</button></p>' +
        // As shared/lib/catalogue.ts places them.
        (loose.length ? `<p class="d-note">Not in a group here: ${loose.map(([, s]) => {
          const row = storyCategory(s.text);
          return `<b>${esc(s.name)}</b> (${row ? `shown under “${esc(row)}”, its own category` : 'not on the page'})`;
        }).join(', ')}.</p>` : '') +
        `<div class="d-btns">${changed || store.get(STORIES_KEY, null) ? '<button type="button" class="pill" data-sp="undo">Undo changes</button>' : ''}<button type="button" class="pill" data-close>Close</button><button type="button" class="pill gold" data-save>Save to portal</button></div></div>`;
    }
    const touched = () => ((changed = true), keep(STORIES_KEY, writeStoriesFile(f), portal));
    /** Drawn again where it was scrolled to, on the button (or box) used. */
    const again = (focus?: string) => {
      const top = dlg.scrollTop;
      draw();
      dlg.scrollTop = top;
      if (focus) dlg.querySelector<HTMLElement>(`${focus}:not(:disabled)`)?.focus({ preventScroll: true });
    };
    const swap = <T,>(a: T[], i: number, by: number) => {
      const j = i + by;
      if (a[j] !== undefined) [a[i], a[j]] = [a[j], a[i]];
      return j;
    };
    draw();
    dlg.oninput = (e) => {
      const t = e.target as HTMLInputElement, g = f.groups[Number(t.closest<HTMLElement>('[data-g]')?.dataset.g ?? -1)];
      // A heading or list typed in a box would be read as the page's own.
      const plain = t.value.replace(/^\s*(#+|[-*])\s+/gm, '');
      if (t.dataset.f === 'title') f.title = plain;
      else if (t.dataset.f === 'lede') f.lede = plain;
      else if (t.dataset.f === 'name' && g) g.title = plain;
      else if (t.dataset.f === 'words' && g) g.words = plain;
      else if (t.dataset.f === 'add' && g && t.value) {
        g.stories.push(t.value);
        touched();
        return again(`[data-g="${f.groups.indexOf(g)}"] [data-f="add"]`);
      } else return;
      touched();
    };
    dlg.onclick = (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (!b) return;
      if (b.dataset.close !== undefined) return dlg.close();
      if (b.dataset.save !== undefined) return void saveList();
      const act = b.dataset.sp, i = Number(b.closest<HTMLElement>('[data-g]')?.dataset.g ?? -1), n = Number(b.closest<HTMLElement>('[data-n]')?.dataset.n ?? -1), g = f.groups[i];
      if (act === 'undo') {
        store.set(STORIES_KEY, null);
        Object.assign(f, readStoriesFile(portal));
        changed = false;
        return again();
      }
      let focus = '';
      if (act === 'g-add') focus = `[data-g="${f.groups.push({ title: '', words: '', stories: [], notes: [] }) - 1}"] [data-f="name"]`;
      else if (act === 'g-up' || act === 'g-down') focus = `[data-g="${swap(f.groups, i, act === 'g-up' ? -1 : 1)}"] [data-sp="${act}"]`;
      else if (act === 'g-out') {
        if (g.stories.length && !confirm(`Remove the group “${g.title || `Group ${i + 1}`}”? Its stories stay in the portal.`)) return;
        f.groups.splice(i, 1);
      } else if (act === 'up' || act === 'down') focus = `[data-g="${i}"] [data-n="${swap(g.stories, n, act === 'up' ? -1 : 1)}"] [data-sp="${act}"]`;
      else if (act === 'out') g.stories.splice(n, 1);
      else return;
      touched();
      again(focus);
    };
    async function saveList() {
      // Either would leave the page broken: a story that isn't there stops the build.
      if (f.groups.some((g) => !g.title.trim())) return o.note('Every group needs a name.');
      if (f.groups.some((g) => g.stories.some((s) => !all.has(s)))) return o.note('A group names a story the portal doesn’t have. Take it out first.');
      // Untouched, the file is left as it was written.
      if (!store.get(STORIES_KEY, null)) return (o.note('Nothing to save: the portal already has this.'), dlg.close());
      if (await save('stories.md', writeStoriesFile(f), portal, 'stories.md')) {
        store.set(STORIES_KEY, null);
        // The Stories menu's groups come with the page.
        location.reload();
      }
    }
    // The box is shared: its next use starts with none of these.
    dlg.addEventListener('close', () => (dlg.oninput = dlg.onclick = null), { once: true });
    dlg.showModal();
    dlg.scrollTop = 0;
  }

  return { front, intro, list };
}
