// In short: The header's mode button (Eagle, Raven, Bear) and the box that drops from the bar to change it.
/** The button is in the organisation's header (portal/lib/nav.ts puts one in
 *  each copy of its menu, `.reader-level`), so it's on every page that wears
 *  it. It says the level picked; a press opens the three to choose from. */
import './reader-picker.css';
import { FIRST, LEVELS, helpBox, helpButton, readLevel, setLevel, timeModes, type Level } from './reader';

const links = [...document.querySelectorAll<HTMLAnchorElement>('.reader-level > a')];

/** The level showing: a story written for one level says that one. */
const now = (): Level => (document.getElementById('story')?.dataset.level as Level | undefined) ?? readLevel() ?? FIRST;

const name = () => {
  const l = LEVELS.find((x) => x.id === now())!;
  for (const a of links) {
    a.innerHTML = `${l.icon}<span>Mode: ${l.name}</span><em>${l.about.split(':')[0]}</em>`;
    a.title = `Your mode: ${l.name}. Press to change it.`;
    a.setAttribute('aria-label', a.title);
  }
};

const box = document.createElement('dialog');
box.className = 'reader-box';
box.setAttribute('aria-labelledby', 'reader-box-title');
function open(from: HTMLElement) {
  box.innerHTML =
    '<div class="reader-head"><h2><span id="reader-box-title">How would you like to explore EcoScapes?</span>' + helpButton('modes-help-box') + '</h2>' +
    '<form method="dialog"><button class="reader-x" aria-label="Close">×</button></form></div><p>Choose what brings you here today. You can change this at any time.</p>' +
    `<div class="reader-ways">${LEVELS.map((l) => `<button type="button" data-level="${l.id}" aria-pressed="${l.id === now()}">${l.icon}<strong>${l.name}</strong><small>${l.about}</small></button>`).join('')}</div>` +
    helpBox('modes-help-box');
  // It hangs from the bar the button is in.
  const bar = from.closest('.main-header-bar') ?? from.closest('header') ?? from;
  box.style.setProperty('--under', `${Math.round(bar.getBoundingClientRect().bottom)}px`);
  // Its right edge under the button's.
  box.style.setProperty('--side', `${Math.max(16, Math.round(document.documentElement.clientWidth - from.getBoundingClientRect().right))}px`);
  box.showModal();
  box.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
}
if (links.length) {
  document.body.append(box);
  name();
  for (const a of links) {
    a.setAttribute('role', 'button');
    a.setAttribute('aria-haspopup', 'dialog');
    a.addEventListener('click', (e) => (e.preventDefault(), e.stopPropagation(), open(a)));
    a.addEventListener('keydown', (e) => e.key === ' ' && (e.preventDefault(), open(a)));
  }
  // The page's own keys (the arrows, P) don't hear what's typed here.
  box.addEventListener('keydown', (e) => e.stopPropagation());
  box.addEventListener('click', (e) => {
    const level = (e.target as Element).closest<HTMLElement>('[data-level]')?.dataset.level as Level | undefined;
    if (level) (box.close(), setLevel(level));
    // On the dim round it.
    else if (e.target === box) box.close();
  });
  addEventListener('reader:level', name);
  timeModes();
  // Changed in another tab.
  addEventListener('storage', name);
}
