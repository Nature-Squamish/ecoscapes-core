// In short: The two views of a story on a computer. Read, the one a visitor
// lands on, keeps the map, the card, Back and Next and how far along they are.
// Explore is the whole screen: the story bar, the overview, the map's tools.
// One button swaps them, and the choice is remembered. What Read puts away is
// listed in story.css (body.reading).

const STORE = 'ecoscapes:story-view';

/** Where the reader is: the part they're in, the card's number and how many.
 *  Null before the story starts and past its end. */
export type ReadPlace = { part: string; at: number; of: number; colour: string } | null;
type Options = {
  place: () => ReadPlace;
  step: (dir: 1 | -1) => void;
  /** Told after the view changes, so the page can tidy what Read can't show
   *  and lay itself out again. */
  changed: (reading: boolean) => void;
};

export function readView({ place, step, changed }: Options) {
  const bar = document.createElement('nav');
  bar.className = 'read-bar';
  bar.setAttribute('aria-label', 'Move through the story');
  bar.innerHTML =
    '<button type="button" class="read-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Back</button>' +
    '<p class="read-where"><span></span><i aria-hidden="true"><b></b></i></p>' +
    '<button type="button" class="read-next">Next<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>' +
    '<div class="read-row"></div>';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'view-toggle';
  const row = bar.querySelector<HTMLElement>('.read-row')!;
  // The page's Back to welcome page, where it has one, kept with the rest in Read.
  const home = document.querySelector('.story-welcome');
  if (home) {
    const link = home.cloneNode(true) as HTMLElement;
    link.classList.remove('story-welcome', 'on-nav');
    link.classList.add('read-home');
    row.append(link);
  }
  document.body.append(bar);
  const words = bar.querySelector<HTMLElement>('.read-where span')!;
  const fill = bar.querySelector<HTMLElement>('.read-where b')!;

  let reading = true;
  const draw = () => {
    const p = place();
    // Neither shows on the welcome or past the end, where there's no map to read.
    bar.hidden = toggle.hidden = !p;
    if (!p) return;
    words.textContent = `${p.part ? `${p.part} · ` : ''}${p.at} of ${p.of}`;
    fill.style.width = `${(p.at / p.of) * 100}%`;
    bar.style.setProperty('--c', p.colour);
  };
  /** `remember` false for a change the reader didn't ask for. */
  function set(want: boolean, remember = true) {
    reading = want;
    document.body.classList.toggle('reading', reading);
    toggle.textContent = reading ? 'Read with more detail' : 'Simple view';
    // With Back and Next in Read; on its own in Explore, which has no bar.
    (reading ? row : document.body).append(toggle);
    toggle.title = reading ? 'All the map tools and the whole story bar' : 'Just the story and its map';
    if (remember) {
      try { localStorage.setItem(STORE, reading ? 'read' : 'explore'); } catch { /* private mode */ }
      // Their choice, not the address's, on the next load.
      const url = new URL(location.href);
      if (url.searchParams.has('view')) (url.searchParams.delete('view'), history.replaceState(history.state, '', url));
    }
    draw();
    changed(reading);
  }

  bar.querySelector('.read-back')!.addEventListener('click', () => step(-1));
  bar.querySelector('.read-next')!.addEventListener('click', () => step(1));
  toggle.addEventListener('click', () => set(!reading));
  addEventListener('story:at', draw);

  // ?view=explore (or read) in the address wins over what was chosen before.
  let asked = new URLSearchParams(location.search).get('view');
  if (!asked) try { asked = localStorage.getItem(STORE); } catch { /* private mode */ }
  set(asked !== 'explore', false);
  return { set, reading: () => reading };
}
