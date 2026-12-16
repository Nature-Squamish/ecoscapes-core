// In short: The Add a comment box: a small dialog with one text box, opened
// from What's here (a story's, or the Map page's): a few words on what comments are for and who sees them,
// then one text box. What's written goes with where on the map it was left and
// how the map was (shared/tools/comments-handler.mjs takes it in). No name, no
// contact; the words say how to get in touch.

export type CommentContext = {
  /** Where on the map, as the click was. */
  lng: number;
  lat: number;
  /** The page's whole address, the card (its hash) included. */
  url: string;
  /** How it was being looked at: a story, read or presented, or the Map page. */
  mode: 'story' | 'read' | 'present' | 'map';
  /** Where the map's camera was. */
  camera: { lng: number; lat: number; zoom: number; pitch: number; bearing: number };
  /** Each map layer showing, with its look and the year it was at. */
  layers: { id: string; look?: string; year?: number }[];
  /** The window's size, for what the map looked like on their screen. */
  viewport: [number, number];
};

const MAX = 1000;
/** The box's look, put in the page once: the Map page and the stories share it. */
const STYLE = `
.cbox { width: min(92vw, 420px); padding: 0; border-radius: 14px; border: 0.5px solid color-mix(in srgb, var(--c, var(--accent, #fff)) 75%, transparent); background: rgb(6, 15, 24); color: var(--ink, #fff); box-shadow: 0 16px 48px rgba(0, 0, 0, 0.5); }
.cbox::backdrop { background: rgba(0, 0, 0, 0.55); }
.cbox-form { display: grid; gap: 10px; padding: 18px 20px; font-size: 14px; line-height: 1.4; }
.cbox h2 { margin: 0; font-size: 11.5px; font-weight: 800; letter-spacing: 0.09em; text-transform: uppercase; color: var(--c, var(--ink, #fff)); }
.cbox-at { margin: 0; font-size: 11.5px; color: var(--ink-dim, #b7c2cc); font-variant-numeric: tabular-nums; }
.cbox-label { color: #fff; font-weight: 600; }
.cbox textarea { width: 100%; box-sizing: border-box; resize: vertical; min-height: 110px; padding: 10px 12px; border-radius: 10px; border: 0.5px solid rgba(255, 255, 255, 0.35); background: rgba(255, 255, 255, 0.06); color: var(--ink, #fff); font: inherit; }
.cbox textarea:focus { outline: 2px solid var(--accent, #f6d24b); outline-offset: 1px; }
.cbox-trap { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
.cbox-intro { margin: 0; font-size: 13px; color: var(--ink-dim, #b7c2cc); }
.cbox-intro a { color: var(--accent, #f6d24b); font-weight: 600; }
.cbox-msg { margin: 0; min-height: 1.4em; font-size: 13px; color: #fff; }
.cbox-row { display: flex; justify-content: flex-end; gap: 8px; }
.cbox-row button { padding: 6px 16px; border-radius: 999px; cursor: pointer; font: 700 13px/1.2 var(--brand-font, inherit); color: var(--ink, #fff); background: transparent; border: 1px solid color-mix(in srgb, var(--c, var(--accent, #fff)) 75%, transparent); }
.cbox-row .cbox-send { color: #06101a; background: var(--accent, #f6d24b); border-color: var(--accent, #f6d24b); }
.cbox-row button:disabled { opacity: 0.5; cursor: default; }
.cbox [hidden] { display: none; }
`;
function addStyle() {
  if (document.getElementById('cbox-style')) return;
  const st = document.createElement('style');
  st.id = 'cbox-style';
  st.textContent = STYLE;
  document.head.append(st);
}
let box: HTMLDialogElement | null = null;

/** Opens the box for a place. `url` is where the comments' addresses start;
 *  `contact` the address "get in touch" writes to, when the portal has one. */
export function openCommentBox(url: string, contact: string | undefined, ctx: CommentContext) {
  addStyle();
  box?.remove();
  const d = (box = document.createElement('dialog'));
  d.className = 'cbox';
  d.innerHTML = `<form method="dialog" class="cbox-form">
    <h2>Add a comment</h2>
    <p class="cbox-intro">You can add any comment to any map, in any location. This could be something interesting you saw or it could be pointing out a mistake or error. Comments are only shared with us. We may use them to improve our maps or to share interesting finds in stories. If you would like to discuss something, please <span class="cbox-touch">get in touch</span>.</p>
    <p class="cbox-at"></p>
    <label class="cbox-label" for="cbox-text">Your comment</label>
    <textarea id="cbox-text" name="text" rows="6" maxlength="${MAX}" required></textarea>
    <input class="cbox-trap" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <p class="cbox-msg" role="status" aria-live="polite"></p>
    <div class="cbox-row"><button type="button" class="cbox-cancel">Cancel</button><button type="submit" class="cbox-send">Send</button></div>
  </form>`;
  const q = <T extends HTMLElement>(s: string) => d.querySelector<T>(s)!;
  const { lng, lat } = ctx;
  q('.cbox-at').textContent = `${Math.abs(lat).toFixed(3)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(3)}° ${lng >= 0 ? 'E' : 'W'}`;
  if (contact) {
    const a = document.createElement('a');
    a.href = `mailto:${contact}`;
    a.textContent = 'get in touch';
    q('.cbox-touch').replaceWith(a);
  }
  const text = q<HTMLTextAreaElement>('#cbox-text'), msg = q('.cbox-msg'), send = q<HTMLButtonElement>('.cbox-send'), cancel = q<HTMLButtonElement>('.cbox-cancel');
  const close = () => { d.close(); d.remove(); if (box === d) box = null; };
  cancel.addEventListener('click', close);
  // The story's keys (arrows, P and the rest) are for the story, not the box.
  d.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.addEventListener('close', () => d.remove());
  q<HTMLFormElement>('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!text.value.trim()) return;
    send.disabled = true;
    msg.textContent = 'Sending…';
    try {
      const res = await fetch(`${url}add`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: text.value, lng, lat, url: ctx.url, mode: ctx.mode, camera: ctx.camera, layers: ctx.layers, viewport: ctx.viewport, website: q<HTMLInputElement>('.cbox-trap').value }),
      });
      if (!res.ok) throw new Error(String(res.status));
      text.hidden = true;
      q('.cbox-label').hidden = true;
      q('.cbox-at').hidden = true;
      msg.textContent = 'Thank you. Your comment has been sent.';
      send.hidden = true;
      cancel.textContent = 'Close';
      cancel.focus();
    } catch {
      msg.textContent = 'That did not send. Try again in a moment.';
      send.disabled = false;
    }
  });
  document.body.append(d);
  d.showModal();
  text.focus();
}
