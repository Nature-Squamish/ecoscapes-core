// In short: The names of a tool column's buttons, sliding out to their left on
// hover, in place of the browser's own tooltips. The stories' tools, and the
// Map's that have no name of their own in the page (.way-label).

/** Each button in `root` named beside it as the pointer (or the keyboard)
 *  comes to it: the start of its aria-label, up to any colon. A button's
 *  title is taken off (kept as its aria-label if it has no other), so the
 *  browser doesn't put a second label over ours. */
export function slideTips(root: HTMLElement) {
  const tip = document.createElement('div');
  tip.className = 'slide-tip';
  tip.setAttribute('aria-hidden', 'true');
  document.body.append(tip);

  const untitle = (el: Element) => {
    const title = el.getAttribute('title');
    if (title === null || !el.matches('button, a')) return;
    if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', title);
    el.removeAttribute('title');
  };
  root.querySelectorAll('[title]').forEach(untitle);
  // Set again as a button changes what it does: taken off again.
  new MutationObserver((all) => all.forEach((m) => untitle(m.target as Element))).observe(root, { subtree: true, attributes: true, attributeFilter: ['title'] });

  let on: HTMLElement | null = null;
  const hide = () => {
    on = null;
    tip.classList.remove('on');
  };
  const show = (target: EventTarget | null) => {
    const b = (target as Element | null)?.closest?.<HTMLElement>('button, a');
    if (b === on) return;
    // None for a year (it says itself), or a button whose panel is open there.
    const name = b?.getAttribute('aria-label')?.split(':')[0].trim();
    if (!b || !root.contains(b) || !name || b.querySelector('.way-label') || b.dataset.year || b.getAttribute('aria-expanded') === 'true' && b.getAttribute('aria-controls') !== 'side-advanced') return hide();
    on = b;
    const r = b.getBoundingClientRect();
    tip.textContent = name;
    tip.style.top = `${r.top + r.height / 2}px`;
    tip.style.right = `${innerWidth - r.left + 10}px`;
    // Off and on again, so it slides out afresh from each button.
    tip.classList.remove('on');
    void tip.offsetWidth;
    tip.classList.add('on');
  };
  root.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && show(e.target));
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focusin', (e) => (e.target as Element).matches(':focus-visible') && show(e.target));
  root.addEventListener('focusout', hide);
  root.addEventListener('click', hide);
}
