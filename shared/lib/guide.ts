// In short: The guide: when to offer a tour or the narration, the small card that asks, and where to find it after.
/** One guide for stories and the Map. It decides if a visitor is asked at all,
 *  and shows the small card that asks, which never dims or holds the page.
 *  The page says what to ask and when (portal/story-page.ts, map/page/tools.ts);
 *  the tour itself is help-tour.ts.
 *
 *  The rules, the same everywhere:
 *  - one offer a visit on each kind of page, and one reminder after it (a
 *    story also asks at Next, if it hasn't on that page: `pressed`);
 *  - put away (the ×, or a tour left early), nothing more is offered that
 *    visit, on stories or the Map, in any tab;
 *  - after three visits that ended that way, nothing is offered again;
 *  - ignored, the card goes by itself, and that isn't a no;
 *  - the help button opens the same card at any time, whatever the rules say.
 *
 *  A visit ends after VISIT without a page of ours being used. */
import './guide.css';

export type GuidePageKind = 'story' | 'map';
type Act = { label: string; run: () => void };
/** What a card says, its buttons (the first is the one to press), and
 *  `links`, quieter ways on under them. */
export type Ask = { title: string; words: string; acts: Act[]; links?: Act[] };
type Page = {
  page: GuidePageKind;
  /** The help button showing now: the card shrinks into it, and it's lit. */
  button: () => HTMLElement | null;
  /** Where to find it again, said by that button once the card's put away. */
  found: () => string;
  /** Which side of the screen the card stands on, and what it stands clear of. */
  side: 'left' | 'right';
  clear: string[];
  /** Told when an offer is put away, for counting. */
  dismissed?: () => void;
};

const KEY = 'ecoscapes:guide';
const VISIT = 4 * 60 * 60 * 1000;
const ENOUGH = 3;
/** How long an offer nobody touches stays up. */
const STAYS = 40_000;

/** `last`: when a page was last in use; `quiet`: put away this visit;
 *  `noes`: the visits that ended so; `shown`: the offers made this visit. */
type State = { last: number; quiet: boolean; noes: number; shown: Record<GuidePageKind, number> };
const fresh = (): State => ({ last: Date.now(), quiet: false, noes: 0, shown: { story: 0, map: 0 } });
/** Where the browser keeps nothing (a private window): this page's own. */
let held = fresh();

function read(): State {
  let s: State;
  try {
    const was = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<State> | null;
    s = was ? { last: Number(was.last) || 0, quiet: !!was.quiet, noes: Number(was.noes) || 0, shown: { story: Number(was.shown?.story) || 0, map: Number(was.shown?.map) || 0 } } : fresh();
  } catch {
    s = held;
  }
  // Back after a few hours: a new visit.
  return Date.now() - s.last > VISIT ? { ...fresh(), noes: s.noes } : s;
}
function write(change: (s: State) => void) {
  const s = read();
  change(s);
  s.last = Date.now();
  held = s;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

export function guide({ page, button, found, side, clear, dismissed }: Page) {
  let card: HTMLElement | null = null;
  let asked = false, timer = 0, stopped = false;
  let from: HTMLElement | null = null;

  /** Beside the page's edge at the foot, lifted over whatever stands there. */
  const place = () => {
    if (!card) return;
    if (card.classList.contains('up')) return underMode(card);
    card.style.removeProperty('--lift');
    // Laid out, not as drawn: it may be mid-way through easing in.
    const left = card.offsetLeft, right = left + card.offsetWidth, tall = card.offsetHeight;
    const foot = card.offsetTop + tall;
    let lift = 0;
    const boxes = clear.flatMap((q) => [...document.querySelectorAll<HTMLElement>(q)])
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.height && r.left < right + 8 && r.right > left - 8)
      .sort((a, b) => b.bottom - a.bottom);
    for (const r of boxes) if (r.top < foot - lift + 8 && r.bottom > foot - lift - tall - 8) lift = Math.max(lift, foot - r.top + 12);
    // Never off the top: over something rather than out of sight.
    card.style.setProperty('--lift', `${Math.max(0, Math.min(lift, foot - tall - 70))}px`);
  };
  /** The nudge's card: under the header on the right, its arrow up at the mode
   *  button (where that's showing). */
  const underMode = (el: HTMLElement) => {
    const b = document.querySelector<HTMLElement>('.reader-level');
    const r = b?.checkVisibility({ visibilityProperty: true }) ? b.getBoundingClientRect() : null;
    const right = r ? Math.max(12, innerWidth - r.right) : 16;
    el.style.right = `${right}px`;
    el.style.top = `${r ? r.bottom + 14 : 16}px`;
    el.classList.toggle('pointed', !!r);
    if (r) el.style.setProperty('--at', `${innerWidth - right - (r.left + r.width / 2)}px`);
  };
  const watch = new ResizeObserver(place);

  /** Off the screen, into the help button if `into`. */
  function away(into = false) {
    if (!card) return;
    const el = card;
    card = null;
    clearTimeout(timer);
    watch.disconnect();
    removeEventListener('resize', place);
    removeEventListener('pointerdown', outside, true);
    const b = into ? button()?.getBoundingClientRect() : null;
    if (b) {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--to-x', `${b.left + b.width / 2 - r.left - r.width / 2}px`);
      el.style.setProperty('--to-y', `${b.top + b.height / 2 - r.top - r.height / 2}px`);
    }
    // Nothing in it to press or tab to on its way out.
    el.inert = true;
    el.classList.add(b ? 'into' : 'going');
    setTimeout(() => el.remove(), 450);
  }
  const outside = (e: Event) => { if (!asked && !card?.contains(e.target as Node) && !button()?.contains(e.target as Node)) away(); };

  /** The help button lit, with a word on it, for a few seconds. */
  function point() {
    const b = button();
    if (!b) return;
    document.querySelector('.guide-tip')?.remove();
    const tip = document.createElement('p');
    tip.className = 'guide-tip';
    tip.setAttribute('role', 'status');
    document.body.append(tip);
    tip.textContent = found();
    const r = b.getBoundingClientRect(), w = tip.offsetWidth;
    const x = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
    tip.style.left = `${x}px`;
    tip.style.top = `${r.top - tip.offsetHeight - 14}px`;
    tip.style.setProperty('--at', `${r.left + r.width / 2 - x}px`);
    b.classList.add('guide-here');
    setTimeout(() => (tip.remove(), b.classList.remove('guide-here')), 5000);
  }

  /** No more this visit, and where to find it. */
  function dismiss() {
    away(true);
    write((s) => {
      if (!s.quiet) s.noes++;
      s.quiet = true;
    });
    dismissed?.();
    setTimeout(point, 350);
  }

  function show(ask: Ask, offered: boolean, refused?: () => void) {
    away();
    asked = offered;
    const el = document.createElement('section');
    el.className = `guide-card ${refused ? 'up' : side}`;
    el.setAttribute('role', offered ? 'region' : 'dialog');
    el.setAttribute('aria-labelledby', 'guide-card-title');
    el.innerHTML =
      '<button type="button" class="guide-no" aria-label="Close">×</button><div aria-live="polite"></div>' +
      '<div class="guide-acts"></div><div class="guide-links"></div>';
    const add = (into: string, a: Act) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = a.label;
      b.addEventListener('click', () => (away(), a.run()));
      el.querySelector(into)!.append(b);
    };
    ask.acts.forEach((a) => add('.guide-acts', a));
    (ask.links ?? []).forEach((a) => add('.guide-links', a));
    const no = () => {
      if (refused) return (away(), refused());
      if (offered) return dismiss();
      away();
      from?.focus?.({ preventScroll: true });
    };
    el.querySelector('.guide-no')!.addEventListener('click', no);
    // Its keys are its own: Escape shuts it, and the page's shortcuts don't hear them.
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') no();
    });
    document.body.append(el);
    card = el;
    // Written once it's on the page, so a screen reader says it.
    el.querySelector('[aria-live]')!.innerHTML = `<h2 id="guide-card-title">${ask.title}</h2><p>${ask.words}</p>`;
    place();
    watch.observe(el);
    for (const q of clear) document.querySelectorAll(q).forEach((x) => watch.observe(x));
    addEventListener('resize', place);
    if (!offered) {
      from = document.activeElement as HTMLElement | null;
      addEventListener('pointerdown', outside, true);
      return el.querySelector<HTMLElement>('.guide-acts button')?.focus({ preventScroll: true });
    }
    // Left alone, it goes; not while it's being read with the pointer or the keyboard on it.
    const later = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => (card === el && (el.matches(':hover, :focus-within') || document.hidden) ? later() : card === el && away(!refused)), STAYS);
    };
    later();
  }

  write(() => {});
  // Still here: the visit goes on.
  document.addEventListener('visibilitychange', () => write(() => {}));

  /** Whether an offer may be made now: the first of a visit, its reminder, or
   *  (`pressed`) one the reader's own press calls for, however many there have been. */
  const may = (reminder = false, pressed = false) => {
    const s = read();
    return !stopped && !card && !s.quiet && s.noes < ENOUGH && (pressed || s.shown[page] < (reminder ? 2 : 1));
  };
  return {
    may,
    /** Asks, if the rules allow it. True if it did. */
    offer(ask: Ask, reminder = false, pressed = false) {
      if (!may(reminder, pressed) || !ask.acts.length) return false;
      write((s) => (s.shown[page] = Math.max(s.shown[page], reminder ? 2 : 1)));
      show(ask, true);
      return true;
    },
    /** From the help button (or ?): the same card, asked for. Again, it shuts. */
    open(ask: Ask) {
      if (card && !asked) return away();
      show(ask, false);
    },
    showing: () => !!card,
    /** Another thing to ask, on the same card but by its own rules (nudge.ts):
     *  not once the guide has been put away this visit. Closing it calls `no`. */
    nudge(ask: Ask, no: () => void) {
      if (stopped || card || read().quiet) return false;
      show(ask, true, no);
      return true;
    },
    /** Put away without it being an answer: the page has gone on to something else. */
    away: () => away(),
    /** A tour left before its end counts as a no. */
    dismiss,
    /** Nothing more offered on this page (an audience is watching). */
    stop() {
      stopped = true;
      away();
    },
  };
}
