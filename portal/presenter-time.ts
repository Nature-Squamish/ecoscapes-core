// In short: The presenter notes' clock (portal/PresenterPage.astro): the talk's
// length shared between its cards, counting down for the talk and for the card
// showing (past zero, how far over), whether you're ahead or behind, and its
// plan (▾): the talk's length, and a row a card, its time to change and its
// name to go to. Remembered for each story in this browser.

/** The cards the time is shared between (the chapters and sections, not the
 *  parts' titles), as the story sends them (shared/story/present.ts). */
type Plan = { id: string; name: string; kind?: 'chapter' | 'section' }[];

/** A card's time is never cut below this, in seconds. */
const MIN = 15;
/** − and + on a card, in seconds; on the talk, a minute. */
const STEP = 30;
const ICON = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const PLAY = ICON('<path d="M8 5.5v13l10.5-6.5z" class="fill"/>');
const PAUSE = ICON('<path d="M8 5v14M16 5v14"/>');
/** The last seconds a clock blinks red in. */
const NEAR = 15;

/** m:ss (h:mm:ss over an hour); `signed`, a minus sign when it's past zero. */
export const clock = (sec: number, signed = false) => {
  const neg = signed && sec < 0, t = Math.floor(Math.abs(sec) + (neg ? 0 : 0.999)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return `${neg ? '−' : ''}${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`;
};

/** `go`: the slides to a card, by its anchor (a name clicked in the plan). */
export function talkTimer(story: string, go: (id: string) => void) {
  const $ = (id: string) => document.getElementById(id)!;
  // The talk's length, and the cards given a time of their own (seconds, by
  // anchor); every other card shares what's left equally.
  const STORE = `ecoscapes-present-time:${story}`;
  let total = 15 * 60;
  let fixed: Record<string, number> = {};
  try {
    const was = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (was?.total > 0) total = was.total;
    if (was?.fixed && typeof was.fixed === 'object') fixed = was.fixed;
  } catch {}
  const save = () => {
    try { localStorage.setItem(STORE, JSON.stringify({ total, fixed })); } catch {}
  };

  let plan: Plan = [], card: string | null = null;
  /** Time run in all, in seconds; and whether it's running. */
  let elapsed = 0, running = false, lastTick = 0;
  /** Time run on each card, in whole seconds: each second of the talk, as it
   *  ticks over, goes to the card showing then. So the two clocks tick
   *  together, and a card come to mid-second starts at the next tick. */
  let spent: Record<string, number> = {};
  /** Time on: the talk's clock moved on by dt, its seconds ticked over given to `to`. */
  const run = (dt: number, to: string | null) => {
    const was = Math.floor(elapsed);
    elapsed += dt;
    const ticks = Math.floor(elapsed) - was;
    if (to && ticks > 0) spent[to] = (spent[to] ?? 0) + ticks;
  };
  // The clock itself kept through a reload of this window (its tab only):
  // a talk isn't lost to a slip of the keyboard. Running, it carries on
  // from when it was last kept.
  const RUN = `${STORE}:run`;
  try {
    const was = JSON.parse(sessionStorage.getItem(RUN) ?? 'null');
    if (was && typeof was.elapsed === 'number') {
      elapsed = was.elapsed;
      spent = was.spent ?? {};
      if (was.running) run(Math.max(0, (Date.now() - was.at) / 1000), was.card ?? null);
      running = !!was.running;
      lastTick = Date.now();
    }
  } catch {}
  const keep = () => {
    try { sessionStorage.setItem(RUN, JSON.stringify({ elapsed, spent, running, card, at: Date.now() })); } catch {}
  };

  const own = (id: string) => id in fixed;
  /** Each card's time: its own where it's been given one, else an equal share of the rest. */
  function budgets(): Record<string, number> {
    const set = plan.filter((p) => own(p.id)), used = set.reduce((a, p) => a + fixed[p.id], 0);
    // In whole seconds, so each card's clock ticks with the talk's.
    const free = plan.length - set.length, share = free ? Math.max(0, Math.floor((total - used) / free)) : 0;
    return Object.fromEntries(plan.map((p) => [p.id, own(p.id) ? fixed[p.id] : share]));
  }
  /** Every card given its own time: the rest (all but `keep`) scaled so the
   *  cards still add up to the talk. */
  function fit(keep?: string) {
    if (!plan.length || plan.some((p) => !own(p.id))) return;
    const others = plan.filter((p) => p.id !== keep);
    if (!others.length) return;
    const room = Math.max(others.length * MIN, total - (keep ? fixed[keep] : 0));
    const sum = others.reduce((a, p) => a + fixed[p.id], 0);
    for (const p of others) fixed[p.id] = Math.max(MIN, Math.round(sum ? (fixed[p.id] * room) / sum : room / others.length));
  }
  /** − or + on a card: its own time from now, the others sharing the rest. */
  function nudge(id: string, d: number) {
    if (!plan.some((p) => p.id === id)) return;
    const b = budgets();
    const setOthers = plan.filter((p) => p.id !== id && own(p.id)).reduce((a, p) => a + fixed[p.id], 0);
    const freeOthers = plan.filter((p) => p.id !== id && !own(p.id)).length;
    const most = Math.max(MIN, total - setOthers - freeOthers * MIN);
    fixed[id] = Math.round(Math.min(most, Math.max(MIN, b[id] + d)));
    fit(id);
    save();
    draw();
  }
  /** The talk made shorter (or the plan come in): the cards given their own
   *  time keep it while the rest can still have MIN each; past that, theirs
   *  are cut back in proportion, and past even that, every card shares
   *  equally again. Every card given its own: all scaled (fit). */
  function fitTotal() {
    const set = plan.filter((p) => own(p.id)), free = plan.length - set.length;
    if (!set.length) return;
    if (!free) return fit();
    const used = set.reduce((a, p) => a + fixed[p.id], 0), room = total - free * MIN;
    if (used <= room) return;
    if (room < set.length * MIN) for (const p of set) delete fixed[p.id];
    else for (const p of set) fixed[p.id] = Math.max(MIN, Math.floor((fixed[p.id] * room) / used));
  }
  function setTotal(d: number) {
    total = Math.max(60, total + d);
    fitTotal();
    save();
    draw();
  }
  /** Every card back to an equal share. */
  function even() {
    fixed = {};
    save();
    draw();
  }

  /** A clock's box as its time stands: running, in its last 15 seconds
   *  (red, blinking while it runs), or over (red). */
  function mark(box: HTMLElement, left: number | null) {
    box.toggleAttribute('data-run', running && left !== null);
    if (left === null) delete box.dataset.state;
    else box.dataset.state = left < 0 ? 'over' : left <= NEAR ? 'near' : '';
  }
  function draw() {
    $('pn-total').textContent = `${Math.round(total / 60)} min`;
    $('pn-total-of').textContent = clock(total);
    const done = Math.floor(elapsed), left = total - done;
    $('pn-left').textContent = clock(left, true);
    mark($('pn-talk-box'), left);
    const b = budgets();
    const cardLeft = $('pn-card-left'), of = $('pn-card-of');
    // Named for what's showing: a chapter or a section has its own time; a
    // part's title has none.
    const kind = plan.find((p) => p.id === card)?.kind;
    $('pn-card-head').textContent = kind === 'chapter' ? 'This chapter' : kind === 'section' ? 'This section' : plan.length ? 'This part' : 'This chapter';
    if (card && b[card] !== undefined) {
      const rem = b[card] - (spent[card] ?? 0);
      cardLeft.textContent = clock(rem, true);
      of.textContent = `of ${clock(b[card])}`;
      mark($('pn-card-box'), rem);
    } else {
      cardLeft.textContent = '–';
      of.textContent = plan.length ? 'a part title' : '';
      mark($('pn-card-box'), null);
    }
    // Ahead or behind: the time used before this card against the plan's.
    const k = card ? plan.findIndex((p) => p.id === card) : -1;
    const pace = $('pn-pace');
    if (k >= 0 && done > 0) {
      const planned = plan.slice(0, k).reduce((a, p) => a + b[p.id], 0);
      const diff = done - (spent[card!] ?? 0) - planned;
      pace.textContent = Math.abs(diff) < 10 ? 'On time' : diff > 0 ? `${clock(diff)} behind` : `${clock(-diff)} ahead`;
      pace.dataset.pace = Math.abs(diff) < 10 ? 'on' : diff > 0 ? 'behind' : 'ahead';
    } else {
      pace.textContent = '';
      delete pace.dataset.pace;
    }
    $('pn-even').toggleAttribute('disabled', !Object.keys(fixed).some((id) => plan.some((p) => p.id === id)));
    // Its icon changed only when it has to: drawn afresh ten times a
    // second, a click landing on the icon would be lost between the press
    // and the let-go.
    const start = $('pn-start'), want = running ? 'pause' : 'play';
    if (start.dataset.icon !== want) {
      start.dataset.icon = want;
      start.innerHTML = running ? PAUSE : PLAY;
      start.classList.toggle('running', running);
    }
    const label = running ? 'Pause' : elapsed ? 'Carry on' : 'Start';
    if (start.title !== `${label} (T)`) (start.title = `${label} (T)`), start.setAttribute('aria-label', `${label}: the clock`);
    $('pn-clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    drawRows(b);
  }
  // ---- The plan (▾) ------------------------------------------------------------------
  const planEl = $('pn-plan') as HTMLElement, planBtn = $('pn-plan-btn'), rowsEl = $('pn-rows');
  /** What the rows were last drawn from: drawn again only when it changes,
   *  so a row isn't replaced under the pointer as it's clicked. */
  let rowsAre = '';
  function drawRows(b: Record<string, number>) {
    if (planEl.hidden) return;
    const are = JSON.stringify([plan, card, b, fixed]);
    if (are === rowsAre) return;
    rowsAre = are;
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    rowsEl.innerHTML = plan.length
      ? plan.map((p, k) =>
          `<li class="${p.id === card ? 'now' : ''}"><button type="button" class="pn-go" data-go="${esc(p.id)}" title="Show this card on the screen">${k + 1}. ${esc(p.name)}${own(p.id) ? '<small>its own time</small>' : ''}</button>` +
          `<div class="pn-t-set"><button type="button" data-nudge="${esc(p.id)}" data-by="-${STEP}" title="30 seconds less">−</button><b class="${own(p.id) ? 'set' : ''}">${clock(b[p.id])}</b><button type="button" data-nudge="${esc(p.id)}" data-by="${STEP}" title="30 seconds more">+</button></div></li>`).join('')
      : '<li>Waiting for the slides.</li>';
  }
  function openPlan(on: boolean) {
    planEl.hidden = !on;
    planBtn.setAttribute('aria-expanded', String(on));
    rowsAre = '';
    if (on) draw();
  }
  planBtn.addEventListener('click', () => openPlan(!!planEl.hidden));
  // Away from it, or Escape: put away.
  document.addEventListener('pointerdown', (e) => !planEl.hidden && !(e.target as Element).closest('#pn-plan, #pn-plan-btn') && openPlan(false));
  addEventListener('keydown', (e) => e.key === 'Escape' && openPlan(false));
  function toggle() {
    running = !running;
    lastTick = Date.now();
    keep();
    draw();
  }
  function reset() {
    elapsed = 0;
    spent = {};
    lastTick = Date.now();
    keep();
    draw();
  }
  // Time goes to the card showing while it runs (a part's title: to the talk alone).
  // Four times a second is enough for a clock read in whole seconds; kept
  // (sessionStorage) as each second turns, not every tick.
  let keptAt = -1;
  setInterval(() => {
    if (running) {
      const now = Date.now();
      run((now - lastTick) / 1000, card);
      lastTick = now;
      const second = Math.floor(elapsed);
      if (second !== keptAt) (keptAt = second), keep();
    }
    draw();
  }, 250);

  document.addEventListener('click', (e) => {
    const t = (e.target as Element).closest<HTMLElement>('[data-t]')?.dataset.t;
    if (t === 'total-') setTotal(-60);
    if (t === 'total+') setTotal(60);
    if (t === 'even') even();
    const n = (e.target as Element).closest<HTMLElement>('[data-nudge]');
    if (n) nudge(n.dataset.nudge!, Number(n.dataset.by));
    const g = (e.target as Element).closest<HTMLElement>('[data-go]');
    if (g) go(g.dataset.go!);
  });
  $('pn-start').addEventListener('click', toggle);
  $('pn-reset').addEventListener('click', reset);
  draw();

  return {
    /** The story's cards, and the one showing. */
    show(p: Plan, c: string | null) {
      // A plan kept from before may not fit the story as it is now.
      if (JSON.stringify(p) !== JSON.stringify(plan)) {
        plan = p;
        fitTotal();
      }
      card = c;
      draw();
    },
    toggle,
    reset,
  };
}
