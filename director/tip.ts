// In short: The little "?" beside a heading in the director: clicked, a short
// note on what goes there and what it's for, until a click anywhere else
// (or Escape). Any button with data-tip="..." is one; tip() writes one.
// One with data-key shows a key instead: a mark beside each meaning.
import { esc } from './state';

export const tip = (text: string) => `<button type="button" class="q" data-tip="${esc(text)}" aria-label="What’s this?">?</button>`;

const box = document.createElement('div');
box.className = 'tip';
box.setAttribute('role', 'tooltip');
box.hidden = true;
document.body.append(box);
let on: HTMLElement | null = null;
const close = () => ((box.hidden = true), (on = null));

addEventListener('click', (e) => {
  const q = (e.target as Element).closest<HTMLElement>('[data-tip], [data-key]');
  if (!q) return close();
  // Not the heading it sits in (a section folding away).
  e.preventDefault();
  e.stopPropagation();
  if (on === q) return close();
  on = q;
  // A key (data-key: mark|words, a row a line): each mark beside what it means.
  const key = q.dataset.key;
  box.classList.toggle('key', !!key);
  box.innerHTML = key
    ? key.split('\n').map((row) => { const [mark, words] = row.split('|'); return `<div class="kr"><span class="km ${esc(mark)}">${mark === 'look' || mark === 'pin' ? mark : mark === 'off' ? 'Name' : ''}</span><span>${esc(words)}</span></div>`; }).join('')
    : q.dataset.tip!.split('\n').map((l) => `<p>${esc(l)}</p>`).join('');
  box.hidden = false;
  const r = q.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  box.style.top = `${r.bottom + 8 + h > innerHeight ? r.top - h - 8 : r.bottom + 8}px`;
}, true);
addEventListener('keydown', (e) => e.key === 'Escape' && !box.hidden && close());
addEventListener('scroll', close, true);
addEventListener('blur', close);
