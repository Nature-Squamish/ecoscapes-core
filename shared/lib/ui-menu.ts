// In short: U opens a little menu of what is on the screen, a tick for each
// part, so a talk can keep the legend, say, and lose the buttons. Shift+U
// hides or shows the lot at once. Used by /map and by the story pages.
//
// What is hidden lasts for this tab (a reload keeps it), not for the next
// visit, so nobody comes back to a page with its buttons missing.

/** A part of the screen: hidden by the selector (under the root), or, for a
 *  part the page switches itself (the map's pins), by its own get and set. */
export type UiPart =
  /** `gone`: out of the layout too (display: none), so what is below moves up. */
  | { key: string; label: string; sel: string; gone?: boolean }
  | { key: string; label: string; get: () => boolean; set: (on: boolean) => void;
      /** A tool for whoever's making the story, not part of the screen: off
       *  until ticked, and left alone by show all, hide all and Shift+U. */
      debug?: boolean };

interface Options {
  /** The element the hiding classes go on, and its selector for the rules. */
  root: HTMLElement;
  rootSel: string;
  parts: UiPart[];
  /** Where the hidden parts are kept for the tab, one per page. */
  storeKey: string;
  /** Run after anything shows or hides (the page redrawing what it measures). */
  changed?: () => void;
}

const CSS = `
.ui-menu {
  position: fixed; z-index: 1000;
  top: calc(env(safe-area-inset-top, 0px) + 1rem); left: 50%; transform: translateX(-50%);
  width: min(19rem, calc(100vw - 2rem));
  padding: 0.85rem 0.95rem 0.8rem;
  border-radius: 16px; border: 1px solid var(--line);
  background: rgba(var(--glass), 0.96); color: var(--ink);
  backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  font: 400 0.85rem/1.4 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
  text-align: left;
}
.ui-menu h2 { font-size: 0.7rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--ink-dim); font-weight: 500; margin: 0 0 0.5rem; }
.ui-menu label { display: flex; align-items: center; gap: 0.6rem; padding: 0.3rem 0; cursor: pointer; }
.ui-menu input { margin: 0; accent-color: var(--accent); width: 1rem; height: 1rem; cursor: pointer; }
.ui-menu .ui-menu-row { display: flex; gap: 0.5rem; margin-top: 0.65rem; }
.ui-menu .ui-menu-row button {
  flex: 1; padding: 0.4rem 0.6rem; border-radius: 999px;
  border: 1px solid var(--line); background: rgba(255, 255, 255, 0.04); color: inherit;
  font: inherit; font-size: 0.8rem; cursor: pointer;
}
.ui-menu .ui-menu-row button:hover { border-color: var(--accent); }
.ui-menu .ui-menu-hint { margin: 0.6rem 0 0; font-size: 0.72rem; color: var(--ink-dim); }
`;

export function uiMenu({ root, rootSel, parts, storeKey, changed }: Options) {
  const menu = document.createElement('div');
  menu.className = 'ui-menu';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-label', 'Show and hide');
  menu.hidden = true;
  document.body.append(menu);

  const css = document.createElement('style');
  css.textContent = CSS + parts
    .map((p) => ('sel' in p ? `${rootSel}.ui-hide-${p.key} :is(${p.sel}), ${rootSel}.ui-hide-${p.key} :is(${p.sel}) * { ${p.gone ? 'display: none' : 'visibility: hidden'} !important; pointer-events: none !important; }` : ''))
    .join('\n');
  document.head.append(css);

  const hidden = new Set<string>((() => {
    try { return JSON.parse(sessionStorage.getItem(storeKey) ?? '[]'); } catch { return []; }
  })());
  const isOn = (p: UiPart) => ('sel' in p ? !hidden.has(p.key) : p.get());
  const apply = () => {
    for (const p of parts) if ('sel' in p) root.classList.toggle(`ui-hide-${p.key}`, hidden.has(p.key));
    try { sessionStorage.setItem(storeKey, JSON.stringify([...hidden])); } catch { /* private mode */ }
    changed?.();
  };
  const setPart = (p: UiPart, on: boolean) => {
    if ('sel' in p) on ? hidden.delete(p.key) : hidden.add(p.key);
    else p.set(on);
  };
  const debug = (p: UiPart) => !('sel' in p) && !!p.debug;
  const screen = parts.filter((p) => !debug(p)), tools = parts.filter(debug);
  const boxes = (list: UiPart[]) => list.map((p) => `<label><input type="checkbox" data-part="${p.key}"${isOn(p) ? ' checked' : ''} />${p.label}</label>`).join('');
  const draw = () => {
    menu.innerHTML =
      `<h2>Show on screen</h2>` +
      boxes(screen) +
      `<div class="ui-menu-row"><button type="button" data-all="show">Show all</button><button type="button" data-all="hide">Hide all</button></div>` +
      (tools.length ? `<h2 style="margin-top:0.8rem">Making the story</h2>${boxes(tools)}` : '') +
      `<p class="ui-menu-hint">U or Esc to close · Shift+U hides or shows everything</p>`;
  };
  const setAll = (on: boolean) => {
    for (const p of screen) setPart(p, on);
    apply();
    if (!menu.hidden) draw();
  };
  menu.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement;
    const p = parts.find((x) => x.key === box.dataset.part);
    if (!p) return;
    setPart(p, box.checked);
    apply();
  });
  menu.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-all]');
    if (b) setAll(b.dataset.all === 'show');
  });
  const open = (on: boolean) => {
    if (on) draw();
    menu.hidden = !on;
    if (on) menu.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
  };
  // In the capture phase, so the page's own keys never see a U or the
  // Escape that closes the menu.
  addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && !menu.hidden) return (e.stopImmediatePropagation(), open(false));
    if (e.key !== 'u' && e.key !== 'U') return;
    const t = e.target as Element;
    if (t instanceof Element && t.closest('input:not([type="range"]):not([type="checkbox"]), textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    e.stopImmediatePropagation();
    if (e.shiftKey) return setAll(screen.some((p) => !isOn(p)));
    open(!!menu.hidden);
  }, true);
  apply();
}
