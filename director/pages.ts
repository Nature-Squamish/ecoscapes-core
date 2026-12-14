// In short: The two portal pages that aren't stories, edited in the Story
// Director: the front page (home/landing.md), its words and cards, and the few
// words heard before Part 1 in Simple view (home/intro.md), with their clip.
// Each is kept in this browser until the portal has it, saved straight in
// under npm run dev, or downloaded.
import { isMap, parseDocument } from 'yaml';
import { INTRO_KEY } from '../shared/story/preview';
import { askNarration, playClip, type ClipStatus } from './narration';
import { zipStory } from './media';
import { esc, store, type Config } from './state';

const LANDING_KEY = 'ecoscapes-director-landing';
type Kept = { text: string; base: string };

type Ctx = {
  cfg: Config;
  dlg: HTMLDialogElement;
  note(html: string): void;
  /** Said after the reload a saved file brings. */
  saved(html: string): void;
  /** The words before Part 1, played over the story in Simple view. */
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
  async function save(file: string, text: string, portal: string) {
    const path = `home/${file}`;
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

  // ---- Before Part 1: home/intro.md, written like one card ----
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
    let making = false;
    keep(INTRO_KEY, text, portal || '# Before you start\n');

    dlg.innerHTML =
      '<div class="d-in"><h2>Before the story starts</h2><p>A few spoken words on how the story works. A first-time reader hears them once, over the map, before Part 1 in Simple view.</p>' +
      `<label class="field"><span>Heading</span><input type="text" data-f="title" value="${esc(text.match(/^#\s+(.*?)\s*(?:\{#.*\})?$/m)?.[1] ?? '')}" /></label>` +
      `<label class="field"><span>What the voice says, and the captions</span><textarea rows="9" data-f="narration" spellcheck="true">${esc(line(text, 'narration'))}</textarea></label>` +
      '<div class="nar"></div>' +
      buttons('<button type="button" class="pill blue" data-show>Show it over the story</button>') + '</div>';
    const area = dlg.querySelector<HTMLTextAreaElement>('[data-f="narration"]')!;
    const nar = dlg.querySelector<HTMLElement>('.nar')!;
    const store_ = () => keep(INTRO_KEY, text, portal || '# Before you start\n');
    const media = `${cfg.base.replace(/\/$/, '')}/media/home/`;

    function draw() {
      const theirs = status?.state === 'recording' || status?.state === 'own';
      // A recording's captions file is what readers see, so the box shows it.
      area.readOnly = status?.state === 'recording';
      area.value = status?.state === 'recording' ? status.said! : line(text, 'narration');
      const clip = status?.clip || line(text, 'audio');
      const say = !status
        ? (cfg.devNarrate ? 'Checking its clip…' : 'Clips are made in the Director on your own computer.')
        : {
            none: 'No clip yet.',
            missing: `Its clip, <code>${esc(status.clip)}</code>, isn’t in the <code>home</code> folder.`,
            ok: 'Its clip is up to date.',
            changed: '<b>Out of date.</b> The words have changed since the clip was made.',
            recording: `Your own recording, <code>${esc(status.clip)}</code>. Its captions come from <code>${esc(status.captions ?? '')}</code>, so change the words there.`,
            own: `Your own clip, <code>${esc(status.clip)}</code>.`,
            elsewhere: 'Its clip is on another site.',
          }[status.state];
      nar.classList.toggle('stale', status?.state === 'changed' || status?.state === 'missing');
      nar.innerHTML = `<p>${say}</p><div class="btns">` +
        (clip && status?.state !== 'missing' && status?.state !== 'none' ? '<button type="button" class="pill sm" data-nar="play">Play the clip</button>' : '') +
        (status ? `<button type="button" class="pill sm" data-nar="make"${making || (!theirs && !line(text, 'narration')) ? ' disabled' : ''}>${making ? 'Making…' : theirs ? 'Use a computer voice instead' : status.state === 'none' ? 'Make the clip' : 'Make it again'}</button>` : '') +
        '</div>';
    }
    let soon = 0;
    async function check() {
      if (!cfg.devNarrate) return;
      const asked = text;
      try {
        const got = await askNarration(cfg.devNarrate, 'home/intro.md', asked);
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
    nar.addEventListener('click', async (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-nar]');
      if (!b) return;
      if (b.dataset.nar === 'play') return playClip(`${media}${status?.clip || line(text, 'audio')}`, b, o.note);
      if ((status?.state === 'recording' || status?.state === 'own') && !confirm('Make a computer voice clip for this?\n\nIt will play instead of your recording. Your recording stays in the folder.')) return;
      // The voice reads what's in the box: for a recording, its captions.
      if (status?.said) text = setLine(text, 'narration', status.said);
      making = true;
      draw();
      try {
        const at = text.split('\n').findIndex((l) => /^#\s/.test(l));
        const got = await askNarration(cfg.devNarrate!, 'home/intro.md', text, at);
        text = setLine(setLine(text, 'audio', got.audio), 'cues', got.cues);
        store_();
        o.note(cfg.devSave ? 'Clip made. <b>Save to portal</b> to use it.' : 'Clip made.');
      } catch (err) {
        o.note(`The clip couldn’t be made. ${esc((err as Error).message)}`);
      }
      making = false;
      await check();
    });
    dlg.querySelector('[data-show]')!.addEventListener('click', () => {
      if (!line(text, 'narration') && !line(text, 'audio')) return o.note('Write what the voice says first.');
      dlg.close();
      o.showIntro();
    });
    dlg.querySelector('[data-save]')!.addEventListener('click', () => void save('intro.md', text.endsWith('\n') ? text : `${text}\n`, portal));
    dlg.querySelector('[data-close]')!.addEventListener('click', () => dlg.close());
    dlg.showModal();
    dlg.scrollTop = 0;
  }

  return { front, intro };
}
