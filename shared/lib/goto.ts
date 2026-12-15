// In short: The Map's Locate button card: locate me, or coordinates (a story's button just locates).
import { parseCoords } from './coords';

/** The button's icon: Lucide "map-pin" (ISC licence: README.md, Licence). */
export const GOTO_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0" /><circle cx="12" cy="10" r="3" /></svg>';

const HINT_XY = 'Paste a latitude and longitude, from Gaia GPS, Google Maps or a GPX file.';

/** Lucide "locate-fixed" (ISC licence: README.md, Licence). */
const LOCATE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12h3M19 12h3M12 2v3M12 19v3" /><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="3" /></svg>';

const locateHtml = '<p class="view-title">Locate</p>' + `<button type="button" class="goto-here">${LOCATE_ICON}<span>Locate me</span></button>`;
/** The Map's card: Locate me, or coordinates. */
export const gotoPanelHtml =
  locateHtml +
  '<p class="view-title">Or type coordinates</p>' +
  '<form class="goto-form">' +
  '<input type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="49.95, -123.15" aria-label="Latitude and longitude" />' +
  '<button type="submit">Go</button></form>' +
  `<p class="view-note goto-note" aria-live="polite">${HINT_XY}</p>`;

/** The card made to work: its button opens it; "Locate me" runs `locate`,
 *  and a place read from the box, inside the map's `limit`, is handed to
 *  `go`. `locate` answers with what went wrong, to be said in the card, or
 *  nothing, and the card is put away. */
export function wireGoto(o: {
  button: HTMLElement;
  panel: HTMLElement;
  wrap: HTMLElement;
  limit: [number[], number[]];
  go: (at: [number, number]) => void;
  locate: () => Promise<string | void>;
}) {
  const input = o.panel.querySelector('input'), note = o.panel.querySelector('.goto-note')!;
  const HINT = HINT_XY;
  const show = (open: boolean) => {
    o.panel.hidden = !open;
    o.button.setAttribute('aria-expanded', String(open));
    if (open && !here.disabled) note.textContent = HINT;
    if (open) here.focus();
  };
  o.button.addEventListener('click', () => show(!!o.panel.hidden));
  const here = o.panel.querySelector<HTMLButtonElement>('.goto-here')!;
  here.addEventListener('click', async () => {
    here.disabled = true;
    note.textContent = 'Finding you…';
    const wrong = await o.locate();
    here.disabled = false;
    note.textContent = wrong || HINT;
    if (!wrong) show(false);
  });
  document.addEventListener('click', (e) => {
    if (!o.panel.hidden && !o.wrap.contains(e.target as Node)) show(false);
  });
  // Typing here is not a shortcut for the page under it.
  o.panel.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') show(false), o.button.focus();
  });
  o.panel.querySelector('form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const at = parseCoords(input!.value, o.limit);
    const [[w, s], [east, n]] = o.limit;
    if (!at) note.textContent = 'That doesn\'t read as a latitude and longitude. Try 49.95, -123.15.';
    else if (at[0] < w || at[0] > east || at[1] < s || at[1] > n) note.textContent = 'That place is outside the area this map covers.';
    else show(false), o.go(at);
  });
}
