// In short: The WordPress header's behaviour, in place of Astra's script: which header shows,
// the menu button, the submenus, and the header's height for the page to leave room for.
// Desktop above 921px, the mobile header below.
const body = document.body;
const head = document.getElementById('masthead');
const burger = head?.querySelector('.menu-toggle');
const pill = document.getElementById('site-pill');
/** A demonstration's label (shared/components/DemoMark.astro), just below them. */
const demo = document.querySelector<HTMLElement>('.demo-mark');
const wide = matchMedia('(min-width: 922px)');
/** The phone's menu shut: its button and the page told, the bar's height fitted. */
const closeMenu = () => {
  body.classList.remove('ast-main-header-nav-open');
  burger?.classList.remove('toggled');
  burger?.setAttribute('aria-expanded', 'false');
};
const fit = () => {
  body.classList.toggle('ast-desktop', wide.matches);
  body.classList.toggle('ast-header-break-point', !wide.matches);
  if (wide.matches) closeMenu();
  // A story's own page has its slim header with the logo in place of the nav,
  // or, in a portal with no header, the pill (shared/components/SitePill.astro).
  const h = head
    ? (head.querySelector<HTMLElement>(wide.matches ? '#ast-desktop-header' : '#ast-mobile-header .ast-main-header-wrap')?.offsetHeight ?? 0)
    : (document.getElementById('story-top')?.offsetHeight ?? (pill ? pill.offsetTop + pill.offsetHeight : 0));
  const root = document.documentElement.style;
  if (demo) root.setProperty('--demo-top', `${Math.ceil(h) + 4}px`);
  root.setProperty('--nav-h', `${Math.ceil(h) + (demo?.offsetHeight ? demo.offsetHeight + 8 : 0)}px`);
};
fit();
wide.addEventListener('change', fit);
addEventListener('resize', fit);
// The bar's own height changing (its styles arriving after the first look, a menu opening) refits too.
if (head && 'ResizeObserver' in window) new ResizeObserver(fit).observe(head);
addEventListener('load', fit);

burger?.addEventListener('click', () => {
  const open = burger.classList.toggle('toggled');
  burger.setAttribute('aria-expanded', String(open));
  body.classList.toggle('ast-main-header-nav-open', open);
  fit();
});
// A menu link into the story closes the mobile menu on its way there.
head?.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('a[href^="#"]')) return;
  closeMenu();
  fit();
});
// The magnifying glass: the search box (lib/search-box.ts), shut again by its
// Close, by Escape, or by a click beside it.
const search = document.querySelector<HTMLDialogElement>('.wp-nav .search-box');
document.querySelectorAll('.wp-nav .search-open').forEach((button) => {
  button.addEventListener('click', () => {
    closeMenu();
    fit();
    search?.showModal();
  });
});
search?.addEventListener('click', (e) => {
  if (e.target === search) search.close();
});
// Escape: the phone's menu shut, and a desktop dropdown opened from the
// keyboard let go (focus off the menu, so it doesn't open it again).
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !head) return;
  if (body.classList.contains('ast-main-header-nav-open')) (closeMenu(), fit(), (burger as HTMLElement | null)?.focus());
  const open = head.querySelectorAll('#ast-desktop-header .menu-item.focus');
  if (!open.length) return;
  open.forEach((item) => item.classList.remove('focus'));
  if (head.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
});
// Mobile: each parent's arrow opens its submenu.
head?.querySelectorAll('#ast-mobile-header .menu-item-has-children > .menu-link').forEach((link) => {
  const item = link.parentElement!;
  // The arrow beside the link is the one a phone shows; the one in it is hidden there.
  const toggle = item.querySelector(':scope > .ast-menu-toggle');
  const sub = item.querySelector<HTMLElement>(':scope > .sub-menu');
  toggle?.addEventListener('click', () => {
    const open = !sub?.classList.contains('toggled-on');
    sub?.classList.toggle('toggled-on', open);
    // Shown as Astra's script does: its styles alone leave it closed.
    if (sub) sub.style.display = open ? 'block' : '';
    item.classList.toggle('ast-submenu-expanded', open);
    toggle.setAttribute('aria-expanded', String(open));
  });
});
// Desktop: keyboard focus opens a submenu as hovering does.
head?.querySelectorAll<HTMLElement>('#ast-desktop-header .menu-item-has-children').forEach((item) => {
  // From the item's foot to the bar's, for its dropdown to start there.
  const bar = item.closest<HTMLElement>('.ast-primary-header-bar');
  // And the bar's foot itself, to the half pixel, for a full-width panel to meet.
  const gap = () => {
    if (!bar) return;
    const foot = bar.getBoundingClientRect().bottom;
    item.style.setProperty('--sub-gap', `${Math.max(0, foot - item.getBoundingClientRect().bottom)}px`);
    item.style.setProperty('--bar-foot', `${foot}px`);
  };
  item.addEventListener('mouseenter', gap);
  item.addEventListener('focusin', gap);
  item.addEventListener('focusin', () => item.classList.add('focus'));
  item.addEventListener('focusout', () => item.classList.remove('focus'));
});
// Desktop's full-width menus: a name opens its panel only from the top part of
// the bar, so a slant down to the panel, over a neighbour's foot, doesn't swap
// it for the neighbour's. Open, it stays until another name is pointed at, or
// the pointer leaves the header and its panel.
const desktop = head?.querySelector<HTMLElement>('#ast-desktop-header');
if (desktop) {
  /** How far down the bar still counts as pointing at a name. */
  const ZONE = 0.62;
  let shut = 0;
  // Moving from one panel to another, the first goes and the second comes with
  // no fade: both see-through, they would stack into a flash of near black.
  let left = 0;
  let swap = 0;
  const open = (item: Element | null) => {
    clearTimeout(shut);
    const was = [...desktop.querySelectorAll('.menu-item.mega.over')].filter((other) => other !== item);
    if (item && (was.length || Date.now() - left < 350)) {
      desktop.classList.add('swap');
      clearTimeout(swap);
      swap = window.setTimeout(() => desktop.classList.remove('swap'), 400);
    }
    if (was.length) left = Date.now();
    was.forEach((other) => other.classList.remove('over'));
    item?.classList.add('over');
  };
  const point = (e: PointerEvent) => {
    clearTimeout(shut);
    const target = e.target as Element;
    if (target.closest('.mega-panel')) return;
    const bar = desktop.querySelector('.ast-primary-header-bar')?.getBoundingClientRect();
    if (bar && e.clientY < bar.top + bar.height * ZONE) open(target.closest('.menu-item.mega'));
  };
  desktop.addEventListener('pointermove', point);
  desktop.addEventListener('pointerdown', point);
  // A moment's grace, for the hair's breadth between the bar and the panel.
  desktop.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') shut = window.setTimeout(() => open(null), 150);
  });
  addEventListener('keydown', (e) => e.key === 'Escape' && open(null));
}
export {};
