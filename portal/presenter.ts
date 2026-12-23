// In short: The presenter notes window's script (portal/PresenterPage.astro):
// hears what the story page in Present mode is showing and shows its words and
// what's next; sends back and on; and runs the clock (portal/presenter-time.ts). It never
// moves the story itself: the story page does (shared/story/present.ts).
import { talkTimer } from './presenter-time';
import { channelOf, openSlides, slidesUrl, type Shot, type Steer, type ToNotes, type ToStory } from '../shared/story/present';

/** An address as this site's own (its path, search and hash), read as the
 *  browser would read it; anything that would go elsewhere is '/'. */
export function hereOnly(asked: string) {
  try {
    const u = new URL(asked, location.origin);
    // A path starting // would be read as another site's when followed.
    if (u.origin === location.origin && u.pathname.startsWith('/') && !u.pathname.startsWith('//')) return u.pathname + u.search + u.hash;
  } catch {}
  return '/';
}

export function presenterNotes() {
  const $ = (id: string) => document.getElementById(id)!;
  // The story's address: a page on this site only. From the address bar, so
  // anyone's to write: a javascript: or another site's address isn't followed.
  const story = hereOnly(new URLSearchParams(location.search).get('story') ?? '/');
  const linkEl = $('pn-link'), linkWords = $('pn-link-words');
  // Back to the story as it was; and the slides opened again, if they were
  // closed or the browser stopped them (a click here is allowed a pop-up).
  ($('pn-back') as HTMLAnchorElement).href = story;
  // Asked first: going back ends the presenting, and closes the slides.
  const sure = $('pn-sure') as HTMLDialogElement;
  $('pn-back').addEventListener('click', (e) => (e.preventDefault(), sure.showModal()));
  $('pn-sure-no').addEventListener('click', () => sure.close());
  sure.addEventListener('click', (e) => e.target === sure && sure.close());
  $('pn-sure-yes').addEventListener('click', () => {
    closeSlides?.();
    setTimeout(() => location.assign(story), 150);
  });
  // At the card last shown, so slides closed mid-talk open where it was.
  let shownAt: string | undefined;
  $('pn-open').addEventListener('click', () => {
    const w = openSlides(slidesUrl(story, shownAt));
    $('pn-blocked').hidden = !!w;
  });

  // Set once the windows can talk (not before: Back uses it, and a browser
  // that can't link them must still be able to go back).
  let closeSlides: (() => void) | undefined;
  if (!('BroadcastChannel' in window)) {
    linkWords.textContent = 'This browser can\'t link the windows';
    return;
  }
  const channel = new BroadcastChannel(channelOf(story));
  const send = (m: ToStory) => channel.postMessage(m);
  closeSlides = () => send({ kind: 'close' });
  // The clock, and its plan's names taking the slides to their cards.
  const timer = talkTimer(story, (id) => linked && send({ kind: 'go', id }));

  // ---- What's on the screen ------------------------------------------------------
  let linked = false;
  let lastSeen = 0;
  const link = (on: boolean) => {
    linked = on;
    linkEl.dataset.on = String(on);
    linkWords.textContent = on ? 'Linked to the slides' : 'Waiting for the slides';
    $('pn-open').hidden = on;
    if (on) $('pn-blocked').hidden = true;
    document.querySelectorAll<HTMLButtonElement>('.pn-step, .pn-map button').forEach((b) => (b.disabled = !on));
  };
  let shownNotes: string | null = null, shownKey: string | null = null;
  function show(name: string, s: Shot) {
    $('pn-name').textContent = name;
    document.title = `Notes · ${name}`;
    $('pn-over').textContent = s.over;
    $('pn-title').textContent = s.title;
    $('pn-screen').hidden = !s.present;
    $('pn-present').innerHTML = s.present ?? '';
    // The notes and the key drawn afresh only when they change: the story
    // says what's showing whenever anything does (a year playing, a colour
    // picked out), and redrawing then would scroll the notes back to the top
    // and lose a click on the key.
    const notes = $('pn-notes');
    if (s.notes !== shownNotes) {
      shownNotes = s.notes;
      // Its videos named, not loaded (they play on the screen), and nothing in
      // the notes to click away to.
      notes.innerHTML = s.notes.replace(/<video[^>]*>[\s\S]*?<\/video>/g, '<span class="pn-media">▶ Video</span>').trim() || '<p class="pn-empty">No words on this card.</p>';
      notes.querySelectorAll('a').forEach((a) => a.setAttribute('tabindex', '-1'));
      notes.scrollTop = 0;
    }
    // The map's key, every entry, to point the colours out from.
    $('pn-key').hidden = !s.key;
    if (s.key !== shownKey) (shownKey = s.key), ($('pn-key-body').innerHTML = s.key);
    // Its entries pick themselves out on the map: lit here when they are.
    $('pn-key').classList.toggle('picking', !!s.picked);
    $('pn-key-body').querySelectorAll<HTMLElement>('li[data-k]').forEach((li) => {
      li.setAttribute('role', 'button');
      li.tabIndex = 0;
      li.classList.toggle('on', !!s.picked && s.picked.id === li.dataset.layer && s.picked.ks.includes(Number(li.dataset.k)));
    });
    $('pn-next').textContent = s.next ?? 'The end';
    $('pn-count').textContent = s.at ? `Card ${s.at} of ${s.of}` : '';
    timer.show(s.plan ?? [], s.card ?? null);
    drawLine(s.line ?? [], s.lineAt ?? null);
    shownAt = s.lineAt ?? undefined;
  }
  channel.addEventListener('message', (e: MessageEvent<ToNotes>) => {
    const m = e.data;
    if (m?.kind === 'shot') {
      lastSeen = Date.now();
      if (!linked) link(true);
      show(m.story, m.shot);
    }
    if (m?.kind === 'gone') link(false);
  });
  // Asked for on opening, and again now and then while waiting: the story
  // may be opened, reloaded or put into Present mode after this window.
  link(false);
  send({ kind: 'hello' });
  setInterval(() => !linked && send({ kind: 'hello' }), 2000);
  // Gone quiet for a long while (its tab closed without saying): asked again.
  setInterval(() => linked && Date.now() - lastSeen > 15000 && ((lastSeen = Date.now()), send({ kind: 'hello' })), 5000);

  // A key entry clicked: picked out on the map (the rest faded), or put back.
  $('pn-key-body').addEventListener('click', (e) => {
    const li = (e.target as Element).closest<HTMLElement>('li[data-k]');
    if (li && linked) send({ kind: 'pick', id: li.dataset.layer!, k: Number(li.dataset.k) });
  });

  // ---- The map on the screen ----------------------------------------------------------
  const steer = (how: Steer) => linked && send({ kind: 'map', how });
  document.querySelectorAll<HTMLButtonElement>('.pn-map [data-map]').forEach((b) => b.addEventListener('click', () => steer(b.dataset.map as Steer)));
  const MAP_KEY: Record<string, Steer> = { '+': 'in', '=': 'in', '-': 'out', '_': 'out', '[': 'left', ']': 'right', ',': 'down', '.': 'across', '0': 'view' };

  // ---- The story's line ----------------------------------------------------------------
  // A bar a card. Hovered: where it is. Clicked: armed, "click again to
  // jump"; clicked again within a few seconds, the slides go there.
  const track = $('pn-track'), tip = $('pn-tip'), lineBox = $('pn-line');
  let lineAre = '', armed: HTMLElement | null = null, disarm = 0;
  const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  function drawLine(line: Shot['line'], at: string | null) {
    const are = JSON.stringify(line);
    if (are !== lineAre) {
      lineAre = are;
      armed = null;
      track.innerHTML = line.map((c) => `<button type="button" class="${c.kind}" data-id="${esc(c.id)}" data-name="${esc(c.name)}" data-place="${esc(c.place || (c.kind === 'act' ? 'Introduction' : ''))}" style="--c:${esc(c.colour)}" aria-label="${esc(`${c.place ? `${c.place}: ` : ''}${c.name}`)}"></button>`).join('');
    }
    const k = line.findIndex((c) => c.id === at);
    [...track.children].forEach((b, j) => {
      b.classList.toggle('now', j === k);
      b.classList.toggle('done', k >= 0 && j < k);
    });
    $('pn-line-at').textContent = k >= 0 ? `${k + 1} of ${line.length}` : '';
  }
  const tipAt = (b: HTMLElement, armedTip: boolean) => {
    const box = lineBox.getBoundingClientRect(), r = b.getBoundingClientRect();
    tip.innerHTML = armedTip
      ? `Click again to jump<small>to ${esc(b.dataset.name!)}</small>`
      : `${esc(b.dataset.name!)}${b.dataset.place ? `<small>${esc(b.dataset.place)}</small>` : ''}`;
    tip.classList.toggle('armed', armedTip);
    tip.hidden = false;
    // Over the bar, kept inside the box.
    const half = tip.offsetWidth / 2, x = r.left + r.width / 2 - box.left;
    tip.style.left = `${Math.max(half, Math.min(box.width - half, x))}px`;
  };
  const unarm = () => {
    armed?.classList.remove('armed');
    armed = null;
    clearTimeout(disarm);
  };
  track.addEventListener('mouseover', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (b) tipAt(b, b === armed);
  });
  track.addEventListener('mouseleave', () => {
    tip.hidden = true;
    unarm();
  });
  track.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b || !linked) return;
    if (b === armed) {
      unarm();
      tip.hidden = true;
      return void send({ kind: 'go', id: b.dataset.id! });
    }
    unarm();
    armed = b;
    b.classList.add('armed');
    tipAt(b, true);
    disarm = window.setTimeout(() => (unarm(), tip.hidden || tipAt(b, false)), 3000);
  });

  // ---- Back and on -----------------------------------------------------------------
  const step = (dir: 1 | -1) => linked && send({ kind: 'step', dir });
  document.querySelectorAll<HTMLButtonElement>('.pn-step').forEach((b) => b.addEventListener('click', () => step(Number(b.dataset.dir) as 1 | -1)));
  // The keys a clicker sends, and the arrows.
  const KEY: Record<string, 1 | -1> = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 };
  // ---- Shortcuts (/) -------------------------------------------------------------------
  const keyList = $('pn-keylist') as HTMLDialogElement;
  const showKeys = (on: boolean) => (on ? keyList.showModal() : keyList.close());
  $('pn-keys-open').addEventListener('click', () => showKeys(true));
  $('pn-keys-close').addEventListener('click', () => showKeys(false));
  // A click outside the list (on the backdrop, which is the dialog itself) puts it away.
  keyList.addEventListener('click', (e) => e.target === keyList && showKeys(false));

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/' || e.key === '?') return void (e.preventDefault(), showKeys(!keyList.open));
    // While the list (or the question) is open, its keys are for it (Escape closes it).
    if (keyList.open || sure.open) return;
    // On a key entry, Enter and Space pick it out rather than step.
    const li = (e.target as Element).closest<HTMLElement>('li[data-k]');
    if (li && (e.key === 'Enter' || e.key === ' ')) return void (e.preventDefault(), li.click());
    // On a button or link, Enter and Space press it (Start, Reset, Back...),
    // as they would anywhere; a clicker's page keys and the arrows still step.
    if ((e.key === 'Enter' || e.key === ' ') && (e.target as Element).closest('button, a, summary, input, select, textarea')) return;
    const dir = KEY[e.key];
    if (dir) {
      e.preventDefault();
      return step(e.shiftKey && e.key === ' ' ? -1 : dir);
    }
    if (MAP_KEY[e.key]) return void (e.preventDefault(), steer(MAP_KEY[e.key]));
    if (e.key === 't' || e.key === 'T') timer.toggle();
    if (e.key === 'r' || e.key === 'R') timer.reset();
  });

}
