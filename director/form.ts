// In short: The card picked, down the right of the director: its title and
// words, its map (layers picked from a searchable list, each with its year,
// opacity and colours), its view (framed on the map itself), what marks its
// place (a pin or an area) and the rest under its More tab. Each change is
// made to the story file through ./build (just the lines it's about), which
// stays the one copy.
import * as B from './lib/build';
import type { Change } from './lib/build';
import { INVERTED, splitLook } from '../shared/lib/palettes';
import { areaText, type AreaHow } from '../shared/story/area';
import { FILE_LIMITS, ringFromGeoJSON } from '../shared/story/geojson-ring';
import { isAreaFile, keepAreaFile, keptAreaFiles } from '../shared/story/area-files';
import { allFiles, cleanName, freeName, putFile } from '../shared/story/local-media';
import { BOUNDARY_NAMES } from '../shared/story/boundary-names';
import { outlineLook, outlineStyle } from '../shared/story/map-stack';
import { partColour, PART_COLOUR_NAMES, readOrbit, type Problem } from '../shared/story/parse';
import type { Pop, Opt } from './pop';
import { editViews, moveView, readViewAt, viewsIn, type ViewAt } from '../shared/story/view-at';
import { esc, REGION, store, viewWords, type Config } from './state';
import { tip } from './tip';
import { tagPick } from './tagpick';
import { ACCEPT, addMedia, mediaUrl } from './media';
import { wordsBox, type PhotoTools, type WordsBox } from './words';

export type FormCtx = {
  cfg: Config;
  pop: Pop;
  cards(): B.Card[];
  picked(): B.Card | null;
  lines(): string[];
  /** A change made to the file; the form drawn again if `form`. */
  make(c: Change | string | null, o?: { form?: boolean; done?: string; view?: boolean }): void;
  note(html: string): void;
  /** Where the story's photos are served from, for those not kept here. */
  mediaBase(): string;
  problemsOf(c: B.Card): Problem[];
  /** The card's clip: its line and buttons (./narration). */
  clip(c: B.Card): string;
  /** When its key's highlights come on, and how long it shows with no clip. */
  timing(c: B.Card): string;
  /** When its extra views come on. */
  /** Which of those views is being framed (-1 one being added); undefined: the card's own view. */
  framingView(): number | undefined;
  /** The card being framed on the map, by its place; -1 none. */
  framingN(): number;
  frame(c: B.Card | null, view?: number): void;
  /** To the card on the map. */
  show(c: B.Card): void;
  send(m: object): void;
  duplicate(c: B.Card): void;
  remove(c: B.Card): void;
  /** To another card of the story, by its place. */
  go(n: number): void;
};

const ICON = (d: string) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const UP = ICON('<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>');
const DOWN = ICON('<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>');
/** What goes in each part of the form, and what it's for. */
const HELP = {
  words: 'The main text is what people read on this card. Keep it short. A few sentences is plenty, because the map does a lot of the talking. You can add photos and videos here too.\nThe presentation text is what shows on the map when you present. Your main text becomes your speaker notes.',
  sound: 'What a reader hears on this card.\nThe words to be read are under Words, then Spoken.',
  map: 'Pick the map that sits behind this card. You can stack more than one layer.\nChoose “Its chapter’s” to keep the map from the card above, so a few cards in a row can share the same one.',
  view: 'This is where the camera sits for this card: which place, how close, how tilted and which way it faces.\nThe easiest way to set it is Frame it. Move the map to where you want it, then press Use this view.',
  views: 'Other places the camera can go while readers stay on this card: the map, the words and everything else stay put.\nWith narration, each view can be given a time and the camera moves there as it’s read. Readers can also step through them on the card.\nEach can put a pin on the map, with a small card of words and a photo.',
  place: 'Show readers exactly where this closer look is, either with a pin on one spot or an area drawn around it. You can add a label too.',
  area: 'Outline a place on the map for this card, like a park, a watershed or a boundary. Draw it, pick a boundary, or import a small GeoJSON file. You can add a label too.',
  arc: 'What the ontology says threatens this card’s concept, and what protects it: the stops of its story arc, which readers follow with Explore Its Arc. Each one this story has a card for is a link to it. They come from the ontology, so they’re changed there, not here.',
  pano: 'Show a post’s 360° photo in place of the map. The camera flies down to where it was taken and fades into the photo, which readers can drag to look around. A slider lets them fade the card’s map back in over it.\nLeave the height blank to use the drone’s own, from the post.',
  references: 'Optional. The sources this card draws on: a report, a dataset, a person. Put each on a line of its own. Leave it blank and nothing is added.',
  interpret: 'Optional. A line or two that explains how to read this card’s map: what the colours mean, and what to look for. It shows under the main text with the heading “Interpret this layer”. Leave it blank and nothing is added.\nType < to name a colour from the map’s legend, like <Freshwater>. It shows as a small box in that colour, and readers can click it to see just that colour on the map.',
  more: 'The things you’ll only need now and then: a chart of the map’s numbers, a slow turn of the map, how photos show, and hiding a card.',
};
const GRIP = ICON('<circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>');
const TRASH = ICON('<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6 7l1 13h10l1-13"/>');
const CHEV = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

/** How many words a reader sees: notes, photos and markdown's marks left out, a link's own words kept. */
export function countWords(text: string) {
  const plain = text
    .replace(/<!--[\s\S]*?(-->|$)/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_()#>]/g, ' ');
  const n = plain.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
  return `${n} word${n === 1 ? '' : 's'}`;
}
/** A switch as written, read as 'true' or 'false' (yes and no too, as older files have them). */
export const bool = (v: string | undefined) => (v === undefined || v === '' ? v : ['true', 'yes', 'on'].includes(v.trim().toLowerCase()) ? 'true' : 'false');
const isOn = (v: string | undefined) => bool(v) === 'true';
const opt = (v: string, label: string, cur: string | undefined) => `<option value="${esc(v)}"${(cur ?? '') === v ? ' selected' : ''}>${esc(label)}</option>`;
const pairOf = (v: string | undefined) => {
  const p = (v ?? '').split(',').map(Number);
  return p.length === 2 && p.every((x) => !isNaN(x)) ? (p as [number, number]) : undefined;
};
/** Whether a part is the story's opening card (its {#ROOT}). */
export const isOpening = (c: B.Card) => c.kind === 'part' && /ROOT/.test(c.num);
export const kindName = (c: B.Card) => (isOpening(c) ? 'Opening card' : B.KIND_NAME[c.kind]);
/** The card above it that's hidden (display: false), hiding it too. */
export function hiddenBy(cards: B.Card[], c: B.Card) {
  let lvl = B.KINDS.indexOf(c.kind);
  for (let k = c.n - 1; k >= 0 && lvl > 0; k--) {
    const up = cards[k], ul = B.KINDS.indexOf(up.kind);
    if (ul >= lvl) continue;
    if (bool(up.set.display) === 'false') return up;
    lvl = ul;
  }
  return null;
}
/** The card it sits under. */
/** The map a card shows, as layers: its own, or the one it carries on from. */
export const layersShown = (cards: B.Card[], c: B.Card): B.MapLayer[] => {
  if (Array.isArray(c.map)) return c.map;
  if (c.map === 'none' || !['section', 'look', 'pinned'].includes(c.kind)) return [];
  const up = parentOf(cards, c);
  return up ? layersShown(cards, up) : [];
};
export const parentOf = (cards: B.Card[], c: B.Card) => [...cards.slice(0, c.n)].reverse().find((x) => B.KINDS.indexOf(x.kind) < B.KINDS.indexOf(c.kind)) ?? null;
/** A pinned card's closer look; the line the story goes to for a card. */
export const lookOf = (cards: B.Card[], c: B.Card) => [...cards.slice(0, c.n)].reverse().find((x) => x.kind === 'look') ?? c;
export const stepLine = (cards: B.Card[], c: B.Card) => (c.kind === 'pinned' ? lookOf(cards, c) : c).head + 1;

export function createForm(el: HTMLElement, x: FormCtx) {
  const layer = (id: string) => x.cfg.layers.find((l) => l.id === id);
  const scheme = (id?: string) => x.cfg.schemes.find((s) => s.id === id);
  /** What a scheme looks like, as a swatch. */
  const swatch = (id?: string) => {
    const s = scheme(id);
    if (!s) return '<i class="own"></i>';
    return s.set ? `<i class="dots">${s.look.split(' ').map((c) => `<u style="background:${c}"></u>`).join('')}</i>` : `<i style="--look:${s.look}"></i>`;
  };

  // ---- Placing a pin, drawing an area: on the map, told to the preview ----
  let pinningN = -1, areaN = -1, areaHow: AreaHow = null;
  /** The view whose pin is being placed; -1, the card's own (a closer look's). */
  let pinningK = -1;
  const pinOf = (c: B.Card) => pairOf(c.set.pin) ?? null;
  const areaOfCard = (c: B.Card) => {
    const rings = (c.set.area ?? '').split('|').map((r) => r.split(';').map(pairOf));
    const ok = rings.filter((r) => r.length >= 3 && r.every(Boolean)) as [number, number][][];
    const pts = ok.length === rings.length ? ok[0] : undefined;
    const named = c.set.area?.trim().toLowerCase();
    return {
      ...(named && BOUNDARY_NAMES[named] ? { boundary: named } : {}),
      ...(pts ? { area: pts } : {}),
      ...(pts && ok.length > 1 ? { also: ok.slice(1) } : {}),
      ...(partColour(c.set['area-colour'] ?? '') ? { areaColour: partColour(c.set['area-colour'] ?? '')! } : {}),
      ...(c.set['area-fill'] !== undefined && c.set['area-fill'] !== '' && !isNaN(Number(c.set['area-fill'])) ? { areaFill: Number(c.set['area-fill']) } : {}),
      ...(c.set.label ? { label: c.set.label } : {}),
      ...(pairOf(c.set['label-at']) ? { labelAt: pairOf(c.set['label-at']) } : {}),
      ...(c.set['label-style'] === 'heading' ? { labelStyle: 'heading' as const } : {}),
    };
  };
  function pinning(n: number, k = -1) {
    (pinningN = n), (pinningK = k);
    const c = x.cards()[n];
    x.send({ type: 'pin', on: n >= 0, at: !c ? null : k < 0 ? pinOf(c) : viewsIn(c.set['view-at'])[k]?.pin ?? null });
  }
  function drawing(n: number, how: AreaHow) {
    areaN = n;
    areaHow = n >= 0 ? how : null;
    const c = x.cards()[n];
    x.send({ type: 'area-edit', how: areaHow, area: c ? areaOfCard(c) : null });
  }
  /** The fills to pick from: its line's value, and its name (left out: light). */
  const FILLS: [string, string][] = [['', 'Light'], ['0', 'None (outline only)'], ['0.35', 'Medium'], ['0.6', 'Strong']];
  const AREA_OFF = { area: null, 'area-colour': null, 'area-fill': null, label: null, 'label-at': null, 'label-style': null };

  // ---- Drawing it ----
  function head(c: B.Card) {
    const up = parentOf(x.cards(), c);
    return `<div class="f-head"><span class="f-kind">${kindName(c)}</span>${up ? `<span class="f-where">in ${esc(up.name)}</span>` : ''}</div>`;
  }
  function notes(c: B.Card) {
    let h = '';
    const probs = x.problemsOf(c);
    if (probs.length) h += `<div class="f-note warn"><b>${probs.length === 1 ? 'Error' : 'Errors'}</b><ul>${probs.map((p) => `<li>${esc(p.message)}</li>`).join('')}</ul></div>`;
    const over = hiddenBy(x.cards(), c);
    if (bool(c.set.display) === 'false') h += '<div class="f-note">This card is hidden, so readers won’t see it. To bring it back, untick <b>Hide</b> in the More tab.</div>';
    else if (over) h += `<div class="f-note">This card is hidden because “${esc(over.name)}”, the card it sits in, is hidden.</div>`;
    return h;
  }
  /** A part of the form, under its heading, on the tab that holds it. */
  const sec = (id: string, title: string, help: string, body: string, o: { sum?: string; open?: boolean } = {}) =>
    `<section class="f-sec" data-sec="${id}"><h3>${title}${tip(help)}${o.sum ? `<span class="sum">${o.sum}</span>` : ''}</h3>${body}</section>`;
  /** The card panel's tabs, the one last picked kept from card to card. */
  const TAB = 'ecoscapes-director-tab';
  const TABS = { words: 'Words', map: 'Map', view: 'View', sound: 'Sound', more: 'More' };
  let tab = store.get<keyof typeof TABS>(TAB, 'words');
  /** A card's concept, from its heading's number ({#1.1.2}). */
  const conceptOf = (c: B.Card) => c.num?.match(/\{#([^}]+)\}/)?.[1] ?? null;
  /** Its story arc: the ontology's threats and protections for its concept. */
  const arcOf = (c: B.Card) => {
    const id = conceptOf(c), a = x.cfg.arcs;
    if (!id || !a || (c.kind !== 'chapter' && c.kind !== 'section')) return null;
    const press = a.press[id] ?? [], help = a.help[id] ?? [];
    return press.length + help.length ? { id, press, help } : null;
  };
  /** The Story arc section: each stop, a link to its card where this story has one. */
  function arcSec(c: B.Card) {
    const arc = arcOf(c);
    if (!arc) return '';
    const cards = x.cards();
    const stop = (id: string) => {
      const n = cards.findIndex((k) => conceptOf(k) === id);
      const name = esc(x.cfg.arcs!.names[id] ?? id);
      return n >= 0
        ? `<li><button type="button" class="link" data-act="arc-go" data-n="${n}" title="To its card: “${esc(cards[n].name)}”">${name}</button></li>`
        : `<li class="dim" title="This story has no card for it: readers see its parent's">${name}</li>`;
    };
    const list = (title: string, kind: string, ids: string[]) =>
      ids.length ? `<p class="arc-h ${kind}">${title} <b>${ids.length}</b></p><ul class="arc-list ${kind}">${ids.map(stop).join('')}</ul>` : '';
    return sec('arc', 'Story arc', HELP.arc,
      list('Threatened by', 'press', arc.press) + list('Protected by', 'help', arc.help),
      { sum: `${arc.press.length} threats, ${arc.help.length} protections` });
  }
  /** Which text the Text section shows: the card's own, or its line for Present mode (remembered). */
  const TEXT_AS = 'ecoscapes-director-text-as';
  let textAs = store.get<'main' | 'present' | 'narration'>(TEXT_AS, 'main');
  function words(c: B.Card) {
    // Narration is for what's read aloud: not a pinned card, nor the opening
    // and closing cards.
    const spoken = c.kind !== 'pinned' && !/#END\b/.test(c.num);
    const seg = '<div class="seg" role="group" aria-label="Which text">' +
      `<button type="button" data-act="text-main" aria-pressed="${textAs === 'main' || (textAs === 'narration' && !spoken)}">On the card</button>` +
      `<button type="button" data-act="text-present" aria-pressed="${textAs === 'present'}">Presenting${c.set.present ? ' <i class="has" title="This card has one"></i>' : ''}</button>` +
      (!spoken ? '' : `<button type="button" data-act="text-narration" aria-pressed="${textAs === 'narration'}">Spoken${c.set.narration ? ' <i class="has" title="This card has one"></i>' : ''}</button>`) + '</div>';
    if (textAs === 'narration' && spoken)
      return sec('words', 'Text', HELP.words, seg +
        `<textarea class="words present" data-f="narration" spellcheck="true" rows="7" aria-label="The card's narration script" placeholder="Leave blank to read out the card's own words">${esc(c.set.narration ?? '')}</textarea>` +
        `<div class="wc"><span>What the voice says, and the captions on a phone. The card keeps its own words.</span><b data-wc>${countWords(c.set.narration ?? '')}</b></div>`);
    if (textAs === 'present')
      return sec('words', 'Text', HELP.words, seg +
        `<textarea class="words present" data-f="present" spellcheck="true" rows="3" aria-label="The card's presentation text" placeholder="Leave blank to show just the title">${esc(c.set.present ?? '')}</textarea>` +
        `<div class="wc"><span>Shows on the map when you present. Your main text becomes your speaker notes.</span><b data-wc>${countWords(c.set.present ?? '')}</b></div>`);
    return sec('words', 'Text', HELP.words, seg +
      '<div class="fmt" role="toolbar" aria-label="Formatting">' +
      '<button type="button" data-fmt="b" title="Bold"><b>B</b></button><button type="button" data-fmt="i" title="Italic"><i>I</i></button>' +
      '<button type="button" data-fmt="link" title="Add a link">Link</button><button type="button" data-fmt="photo" title="Add a photo or video">Photo</button></div>' +
      '<div class="words rich" data-f="words" contenteditable="plaintext-only" role="textbox" aria-multiline="true" spellcheck="true" aria-label="The card\'s text"></div>' +
      `<div class="wc"><span></span><b data-wc>${countWords(c.words)}</b></div>` +
      '<details class="more-help"><summary>Formatting help</summary><ul class="help">' +
      '<li>A blank line starts a new paragraph.</li>' +
      '<li><code>**bold**</code>, <code>*italic*</code>, <code>[link text](https://…)</code> for a link.</li>' +
      '<li><b>Photo</b> adds a photo or video from your computer, or drop one on the text. Click it in the text to say what it shows and who took it, or to give it a caption. Drag it to move it between paragraphs. It’s kept in this browser and goes in the zip when you download.</li>' +
      '<li>Notes to yourself in <code>&lt;!-- --&gt;</code>: kept, never shown.</li></ul></details>');
  }
  /** References: what the card draws on, a line for each (reference: lines). */
  function referencesSec(c: B.Card) {
    if (c.kind === 'pinned') return '';
    const v = c.set.reference ?? '', n = v ? v.split('\n').length : 0;
    return sec('references', 'References', HELP.references,
      `<textarea class="words present" data-f="reference" spellcheck="true" rows="4" aria-label="The card's references, a line each" placeholder="One reference a line. Leave blank to add none.">${esc(v)}</textarea>` +
      `<div class="wc"><span>One reference on each line.</span><b data-wc>${n}</b></div>`,
      { sum: n ? `${n} added` : '' });
  }
  /** "Interpret this layer": how to read the card's map, one line under its words (chapters and sections). */
  function interpretSec(c: B.Card) {
    if (c.kind !== 'chapter' && c.kind !== 'section') return '';
    const v = c.set.interpret ?? '';
    return sec('interpret', 'Interpret this layer', HELP.interpret,
      `<textarea class="words present" data-f="interpret" spellcheck="true" rows="3" aria-label="How to interpret this card’s layer" placeholder="Leave blank to add nothing">${esc(v)}</textarea>` +
      `<div class="wc"><span>Shows under the main text. Type &lt; to add a legend colour.</span><b data-wc>${countWords(v)}</b></div>`,
      { sum: v ? 'added' : '' });
  }
  /** The card before this one in the story (a pinned card shares its closer look's step, so it's passed over). */
  const prevCard = (c: B.Card) => [...x.cards().slice(0, c.n)].reverse().find((y) => y.kind !== 'pinned') ?? null;
  /** The map a card shows: its own, bare land, or (left out) the one it carries on from. */
  function mapOf(c: B.Card): B.MapLayer[] | 'none' {
    if (Array.isArray(c.map)) return c.map.map((l) => ({ ...l }));
    if (c.map === 'none') return 'none';
    const inherits = c.kind === 'section' || c.kind === 'look' || c.kind === 'pinned';
    const up = inherits ? parentOf(x.cards(), c) : null;
    return up ? mapOf(up) : 'none';
  }
  /** Where a card carries its map's years from: its own years: line, or the card it carries on from. */
  function yearsOf(c: B.Card): string | undefined {
    if (Array.isArray(c.map) || c.map === 'none') return c.set.years;
    const up = c.kind === 'section' || c.kind === 'look' || c.kind === 'pinned' ? parentOf(x.cards(), c) : null;
    return up ? yearsOf(up) : undefined;
  }
/** The card's 360° photo, if it has one: its post's name and the height it's seen from. */
  const panoOfCard = (c: B.Card) => {
    const [id, h] = (c.set.pano ?? '').trim().split(/\s+/);
    return id ? { id, height: h } : null;
  };
  /** A 360° photo in place of the map: a chapter, a section or a closer look,
   *  in a portal with posts that have one. */
  function panoSec(c: B.Card) {
    const list = x.cfg.panos ?? [];
    const p = panoOfCard(c);
    if (!list.length && !p) return '';
    if (c.kind === 'part' || c.kind === 'pinned') return '';
    const cur = p?.id ?? '';
    let h = `<label class="field"><span>Show</span><select data-f="pano">${opt('', 'The map', cur)}${list.map((q) => opt(q.id, `360° photo: ${q.name}`, cur)).join('')}` +
      (p && !list.some((q) => q.id === p.id) ? opt(p.id, `${p.id} (not a post here)`, cur) : '') + '</select></label>';
    if (p) {
      h += `<label class="field"><span>Height</span><input type="text" inputmode="decimal" data-f="pano-height" value="${esc(p.height ?? '')}" placeholder="The drone’s own" aria-label="Height the photo is seen from, in metres above the ground" /></label>` +
        '<p class="hint">The camera flies to where the photo was taken and fades into it, so this card has no view of its own. Its map shows when readers slide from Photo to Map.</p>';
    }
    return sec('pano', '360° photo', HELP.pano, h, { sum: p ? (list.find((q) => q.id === p.id)?.name ?? p.id) : 'off', open: !!p });
  }
  function mapSec(c: B.Card) {
    const own = Array.isArray(c.map), bare = c.map === 'none';
    const inherits = c.kind === 'section' || c.kind === 'look' || c.kind === 'pinned';
    const from = c.kind === 'pinned' ? 'closer look’s' : c.kind === 'look' ? 'card’s' : 'chapter’s';
    const mode = own ? 'own' : bare || !inherits ? 'bare' : 'inherit';
    const prev = prevCard(c);
    let h = '<div class="map-top"><div class="seg" role="group" aria-label="Its map">' +
      `<button type="button" data-act="map-own" aria-pressed="${mode === 'own'}">Its own</button>` +
      (inherits ? `<button type="button" data-act="map-inherit" aria-pressed="${mode === 'inherit'}">Its ${from.replace('’s', '')}’s</button>` : '') +
      `<button type="button" data-act="map-bare" aria-pressed="${mode === 'bare'}">Bare land</button></div>` +
      (prev ? `<button type="button" class="pill sm" data-act="map-prev" title="Copy the map from “${esc(prev.name)}”">Same as previous</button>` : '') + '</div>';
    if (c.coming !== undefined && bare) h += `<div class="f-note">Map coming: <b>${esc(c.coming.replace(/_+/g, ' ') || 'its data')}</b>. Readers see bare land and a note saying so until it's here; pick its layer under Its own once it is.</div>`;
    if (mode === 'inherit') h += `<p class="hint">This card uses the same map as its ${from.replace('’s', '')}.</p>`;
    if (mode === 'bare') h += '<p class="hint">Just the land, with no layer on top.</p>';
    if (own) {
      const ls = c.map as B.MapLayer[];
      if (ls.length > 1) h += '<p class="order-note">The first is at the bottom; each one after is drawn over it.</p>';
      h += ls.map((l, k) => layerRow(c, l, k)).join('');
      h += '<div class="btns"><button type="button" class="pill sm" data-act="layer-add" aria-haspopup="listbox">+ Lay another over it</button></div>';
    }
    return sec('map', 'Map', HELP.map, h, { sum: own ? `${(c.map as B.MapLayer[]).length} layer${(c.map as B.MapLayer[]).length === 1 ? '' : 's'}` : mode === 'bare' ? 'bare land' : `its ${from.replace('’s', '')}’s` });
  }
  function layerRow(c: B.Card, l: B.MapLayer, k: number) {
    const def = layer(l.id), op = l.opacity ?? 0.85, n = (c.map as B.MapLayer[]).length;
    let h = `<div class="lyr" data-k="${k}"><div class="lyr-top">` +
      `<button type="button" class="lyr-name" data-act="layer-change" aria-haspopup="listbox" title="Change the layer"><span>${esc(def?.name ?? `${l.id} (not a layer here)`)}</span>${CHEV}</button>` +
      (n > 1
        ? `<button type="button" class="ic" data-act="layer-up"${k ? '' : ' disabled'} title="Move down (drawn underneath)" aria-label="Move down">${UP}</button>` +
          `<button type="button" class="ic" data-act="layer-down"${k < n - 1 ? '' : ' disabled'} title="Move up (drawn on top)" aria-label="Move up">${DOWN}</button>`
        : '') +
      `<button type="button" class="ic" data-act="layer-remove" title="Remove this layer" aria-label="Remove this layer">${TRASH}</button></div><div class="lyr-opts">`;
    const ys = def?.years ?? [];
    if (ys.length) {
      const newest = Math.max(...ys), series = c.set.years;
      const cur = series ? 'series' : l.year === undefined || l.year === newest ? '' : String(l.year);
      h += '<span>Year</span><div class="ctl"><select data-f="layer-year" aria-label="Year">' +
        (c.kind === 'pinned' ? '' : opt('series', 'Play every year in turn', cur)) +
        ys.map((y) => (y === newest ? opt('', `${y} (the newest)`, cur) : opt(String(y), String(y), cur))).join('') + '</select></div>';
    }
    h += `<span>Opacity</span><div class="ctl"><input type="range" min="0" max="1" step="0.05" value="${op}" data-f="layer-op" aria-label="Opacity" /><span class="op">${Math.round(op * 100)}%</span></div>`;
    if (def?.outline) {
      const s = outlineStyle(l.look), line = s.colour ?? def.colour ?? '#ffffff';
      h += `<span>Line</span><div class="ctl"><input type="color" data-f="outline-colour" value="${line}" aria-label="Line colour" />` +
        (s.colour ? '<button type="button" class="link" data-act="outline-own">its own colour</button>' : '') + '</div>';
      h += `<span>Fill</span><div class="ctl"><input type="checkbox" data-f="outline-fill"${s.fill ? ' checked' : ''} aria-label="Fill it" />` +
        (s.fill ? `<input type="color" data-f="outline-fill-colour" value="${s.fill.colour ?? line}" aria-label="Fill colour" /><input type="range" min="0.05" max="1" step="0.05" value="${s.fill.alpha}" data-f="outline-fill-op" aria-label="How solid the fill is" />` : '') + '</div>';
    } else {
      const look = l.look ? splitLook(l.look) : null, s = scheme(look?.id);
      h += `<span>Colours</span><div class="ctl"><button type="button" class="sw" data-act="layer-colours" aria-haspopup="listbox" title="Change the colours">${swatch(look?.id)}<span>${esc(s?.name ?? 'Default')}</span></button>` +
        (look ? `<button type="button" class="pill sm" data-act="layer-invert" aria-pressed="${look.inverted}" title="Flip the colours">⇄</button>` : '') + '</div>';
    }
    return h + '</div></div>';
  }
  function viewSec(c: B.Card) {
    if (c.kind === 'pinned') return '';
    // A 360° photo's card is seen from where the photo was taken.
    if (panoOfCard(c)) return '';
    const framing = x.framingN() === c.n && x.framingView() === undefined, set = !!c.set.at;
    const say = framing
      ? 'Move the map until it looks right, then press <b>Use this view</b>.'
      : set
        ? `<b>Set</b>: ${esc(viewWords(c.set.at, c.set.pitch ?? (c.kind === 'part' ? '42' : '45'), c.set.bearing ?? (c.kind === 'part' ? '-15' : '0')) || 'its own place')}.`
        : c.kind === 'look'
          ? 'Not set yet, so it uses the same view as its card.'
          : 'Not set yet, so it shows the full map.';
    return sec('view', 'View', HELP.view,
      `<div class="view-say${set ? ' set' : ''}${framing ? ' framing' : ''}"><span class="dot"></span><span>${say}</span></div>` +
      '<div class="btns one">' +
      (framing
        ? '<button type="button" class="pill sm" data-act="frame-stop">Stop framing</button>'
        : `<button type="button" class="pill sm${set ? ' blue' : ' gold'}" data-act="frame" title="Move the map yourself to set the view (X)">${set ? 'Reframe' : 'Frame it'}</button>`) +
      (c.n > 0 ? '<button type="button" class="pill sm" data-act="prev-view" title="Use the same view as the card before">Same as previous</button>' : '') +
      '<button type="button" class="pill sm" data-act="region" title="Show the whole region from above">Full map</button></div>' +
      `<details class="more-help"${c.set.at && !/^-?[\d.]+,\s*-?[\d.]+,\s*[\d.]+$/.test(c.set.at.trim()) ? ' open' : ''}><summary>Exact numbers</summary>` +
      '<div class="three" style="margin-top:8px">' +
      `<label class="field"><span>Centre and zoom</span><input type="text" data-f="at" value="${esc(c.set.at ?? '')}" placeholder="longitude, latitude, zoom" /></label>` +
      `<label class="field"><span>Tilt (0–75)</span><input type="text" data-f="pitch" value="${esc(c.set.pitch ?? '')}" placeholder="${c.kind === 'part' ? 42 : 45}" /></label>` +
      `<label class="field"><span>Turn (°)</span><input type="text" data-f="bearing" value="${esc(c.set.bearing ?? '')}" placeholder="${c.kind === 'part' ? -15 : 0}" /></label></div>` +
      (set ? '<p class="hint"><button type="button" class="link" data-act="clear-view">Clear the view</button></p>' : '') +
      '</details>', { sum: set ? 'set' : 'not set' });
  }
  /** The quiet after the card is read, before the story moves on. */
  function pauseSec(c: B.Card) {
    if (c.kind === 'look') return '';
    const now = c.set.pause?.trim() ?? '';
    const secs = [...new Set(['0', '2', '3', '5', '8', '12', ...(now ? [now] : [])])].sort((a, b) => Number(a) - Number(b));
    return sec('pause', 'Pause afterwards', 'When the card has been read, the story waits this long before moving on, so readers can take it in.\nThey can still press Next sooner.',
      `<label class="field"><span>Wait before the next card</span><select data-f="pause">${opt('', 'Usual (1 second)', now)}${secs.map((s) => opt(s, s === '0' ? 'No pause' : `${s} seconds`, now)).join('')}</select></label>`);
  }
  /** The view opened up in the list, by its card's place and its own. */
  let openView = '';
  /** View `from` of the card picked moved to place `to`, the one opened up staying open. */
  function reorder(from: number, to: number) {
    const c = x.picked();
    if (!c || from === to || to < 0 || to >= viewsIn(c.set['view-at']).length) return draw();
    const [n, open] = openView.split(':').map(Number);
    if (n === c.n) openView = `${n}:${open === from ? to : open - (open > from ? 1 : 0) + (open - (open > from ? 1 : 0) >= to ? 1 : 0)}`;
    if (pinningN >= 0) pinning(-1);
    x.make(B.setSetting(x.lines(), c, 'view-at', moveView(c.set['view-at'], from, to)), { form: true });
  }
  // A view dragged by its grip, the others making room; written when let go.
  el.addEventListener('pointerdown', (e) => {
    const grip = (e.target as Element).closest<HTMLElement>('[data-grip]');
    const li = grip?.closest<HTMLElement>('li'), ol = li?.parentElement;
    if (!li || !ol || e.button || x.framingN() >= 0) return;
    e.preventDefault();
    const from = Number(li.dataset.k);
    li.classList.add('dragging');
    const move = (m: PointerEvent) => {
      const before = [...ol.children].find((o) => {
        const r = o.getBoundingClientRect();
        return o !== li && m.clientY < r.top + r.height / 2;
      });
      if (before !== li.nextElementSibling) ol.insertBefore(li, before ?? null);
    };
    const end = (up: PointerEvent) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      li.classList.remove('dragging');
      // Drawn again meanwhile, or called off: left as it was.
      if (!li.isConnected || up.type === 'pointercancel') return draw();
      reorder(from, [...ol.children].indexOf(li));
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  });
  el.addEventListener('keydown', (e) => {
    const grip = (e.target as Element).closest<HTMLElement>('[data-grip]');
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!grip || !by) return;
    e.preventDefault();
    const from = kOf(grip);
    reorder(from, from + by);
    el.querySelector<HTMLElement>(`.views li[data-k="${from + by}"] [data-grip]`)?.focus();
  });

  /** The card's extra views (view-at:): more places on the same card, a line
   *  each, one opened at a time for its pin, card and turn. */
  function viewsSec(c: B.Card) {
    if (c.kind === 'pinned' || c.kind === 'look' || panoOfCard(c) || /#END\b/.test(c.num)) return '';
    const list = viewsIn(c.set['view-at']), framing = x.framingN() === c.n ? x.framingView() : undefined;
    const rows = list.map((v, k) => {
      const open = openView === `${c.n}:${k}` || framing === k || (pinningN === c.n && pinningK === k);
      const has = [v.from === undefined ? '' : `${v.from} s`, v.pin ? 'pin' : '', v.card || v.photo ? 'card' : ''].filter(Boolean).join(' · ');
      const head = `<button type="button" class="v-row" data-act="view-open" aria-expanded="${open}"><b>${k + 2}</b><span>${esc(v.name || `View ${k + 2}`)}</span><em>${has}</em></button>`;
      const grip = list.length > 1 ? `<button type="button" class="v-grip" data-grip title="Drag to reorder" aria-label="Move view ${k + 2}: drag it, or press up or down">${GRIP}</button>` : '';
      if (!open) return `<li data-k="${k}">${grip}${head}</li>`;
      const placing = pinningN === c.n && pinningK === k, turn = v.orbit ? (v.orbit < 0 ? 'acw' : 'cw') : '';
      return `<li data-k="${k}" class="open">${grip}${head}<div class="v-body">` +
        `<label class="field"><span>Name</span><input type="text" data-f="view-name" value="${esc(v.name ?? '')}" placeholder="View ${k + 2}" /></label>` +
        `<div class="btns"><button type="button" class="pill sm${placing ? ' gold' : ''}" data-act="view-pin">${placing ? 'Done placing' : v.pin ? 'Move pin' : 'Add pin'}</button>` +
        (v.pin ? '<button type="button" class="pill sm" data-act="view-unpin">Remove pin</button>' : '') + '</div>' +
        (placing ? '<p class="hint">Click the map where the pin should go. You can drag it afterwards.</p>' : '') +
        `<label class="field"><span>Card</span><textarea data-f="view-card" rows="3" placeholder="A few words to show by the pin (optional)">${esc(v.card ?? '')}</textarea></label>` +
        `<div class="btns"><button type="button" class="pill sm" data-act="view-photo">${v.photo ? 'Change photo' : 'Add photo'}</button>` +
        (v.photo ? '<button type="button" class="pill sm" data-act="view-unphoto">Remove photo</button>' : '') + '</div>' +
        (v.photo ? `<label class="field"><span>Photo size</span><select data-f="view-size">${opt('', 'Normal', v.size ?? '')}${opt('large', 'Large', v.size ?? '')}</select></label>` : '') +
        `<label class="field"><span>Slow turn</span><select data-f="view-orbit">${opt('', 'None', turn)}${opt('cw', 'Clockwise', turn)}${opt('acw', 'Anticlockwise', turn)}</select></label>` +
        '<div class="btns"><button type="button" class="pill sm" data-act="view-show">Show</button>' +
        `<button type="button" class="pill sm${framing === k ? ' gold' : ''}" data-act="${framing === k ? 'frame-stop' : 'view-frame'}">${framing === k ? 'Stop' : 'Reframe'}</button>` +
        (ownShot(c) ? '<button type="button" class="pill sm" data-act="view-own" title="Give this view the card’s own place, zoom, tilt and turn">Same as card</button>' : '') +
        `<button type="button" class="icon" data-act="view-remove" title="Remove this view" aria-label="Remove view ${k + 2}">${TRASH}</button></div></div></li>`;
    }).join('');
    return sec('views', 'More views', HELP.views,
      (list.length ? `<ol class="views">${rows}</ol>` : '') +
      (framing === -1
        ? '<div class="view-say framing"><span class="dot"></span><span>Move the map until it looks right, then press <b>Use this view</b>.</span></div><div class="btns one"><button type="button" class="pill sm" data-act="frame-stop">Stop framing</button></div>'
        : '<div class="btns one"><button type="button" class="pill sm" data-act="view-add">Add view</button></div>'), { sum: list.length ? String(list.length) : '' });
  }
  /** The card's own view, as one of its extra views has it; null while it isn't set. */
  function ownShot(c: B.Card): Pick<ViewAt, 'at' | 'pitch' | 'bearing'> | null {
    const part = c.kind === 'part';
    const v = c.set.at ? readViewAt(`- | ${c.set.at} | ${c.set.pitch ?? (part ? 42 : 45)} | ${c.set.bearing ?? (part ? -15 : 0)}`) : null;
    return v && { at: v.at, pitch: v.pitch, bearing: v.bearing };
  }
  /** One view of the card picked, changed. */
  const changeView = (k: number, to: (v: ViewAt) => ViewAt | null, o?: { form?: boolean }) => {
    const c = x.picked();
    if (c) x.make(B.setSetting(x.lines(), c, 'view-at', editViews(c.set['view-at'], k, (was) => (was ? to(was) : null))), o);
  };
  function placeSec(c: B.Card) {
    const callout = c.kind === 'look' || c.kind === 'pinned';
    const asArea = !!c.set.area || areaN === c.n;
    let h = '';
    if (callout) {
      h += '<div class="seg" role="group" aria-label="Marked by">' +
        `<button type="button" data-act="mark-pin" aria-pressed="${!asArea}">A pin</button><button type="button" data-act="mark-area" aria-pressed="${asArea}">An area</button></div>`;
      if (!asArea) {
        const on = pinningN === c.n, p = pinOf(c);
        h += `<p class="say">${on ? 'Click the map where the pin should go. You can drag it afterwards.' : p ? 'The pin is in place.' : 'No pin yet, so the marker sits in the middle of the view.'}</p>` +
          '<div class="btns">' +
          `<button type="button" class="pill sm${on ? ' gold' : ''}" data-act="pin-place">${on ? 'Done placing' : p ? 'Move the pin' : 'Place the pin on the map'}</button>` +
          (p ? '<button type="button" class="pill sm" data-act="pin-clear">Take the pin off</button>' : '') + '</div>';
      }
    } else {
    }
    if (!callout || asArea) h += areaBits(c);
    if (callout) {
      const tucked = isOn(c.set.tuck);
      h += `<label class="field"><span>When the card opens, show it</span><select data-f="tuck">${opt('', 'Open', tucked ? 'true' : '')}${opt('true', 'As a dot people click to open', tucked ? 'true' : '')}</select></label>`;
    }
    if (callout) return sec('place', 'Mark the place', HELP.place, h, { sum: asArea ? 'an area' : pinOf(c) ? 'a pin' : 'in the middle' });
    const a = areaOfCard(c);
    return sec('area', 'Highlight an area', HELP.area, h, { sum: a.boundary ? esc(BOUNDARY_NAMES[a.boundary]) : isAreaFile(c.set.area) ? 'from a file' : a.area ? 'drawn' : 'none', open: !!(a.area || a.boundary || isAreaFile(c.set.area) || areaN === c.n) });
  }
  function areaBits(c: B.Card) {
    const a = areaOfCard(c), on = areaN === c.n, file = isAreaFile(c.set.area) ? c.set.area!.trim() : null;
    const press = (how: AreaHow) => (on && areaHow === how ? ' gold' : '');
    const say = on && areaHow === 'box' ? 'Drag out a box on the map.' : on && areaHow === 'shape' ? 'Click the map at each corner. Click the first corner again (or double-click) to finish.' : on && areaHow === 'label' ? 'Click the map where the label goes.' : on && areaHow === 'edit' ? 'Drag the corners or the label on the map.' : file ? `Its outline is in <b>${esc(file)}</b>, kept beside the story.` : a.boundary ? `The ${esc(BOUNDARY_NAMES[a.boundary])} boundary.` : a.area ? `You’ve drawn an area with ${a.area.length + (a.also ?? []).reduce((s, r) => s + r.length, 0)} corners${a.also ? ` in ${a.also.length + 1} outlines` : ''}.` : 'Draw an area on the map, or pick a boundary below.';
    return (
      `<p class="say">${say}</p><div class="btns">` +
      `<button type="button" class="pill sm${press('box')}" data-act="area-box">Draw a box</button>` +
      `<button type="button" class="pill sm${press('shape')}" data-act="area-shape">Draw a shape</button>` +
      '<button type="button" class="pill sm" data-act="area-import">Import a GeoJSON file</button>' +
      '<button type="button" class="pill sm" data-act="area-file">Use a GeoJSON file</button>' +
      (a.area && !a.also ? `<button type="button" class="pill sm${press('edit')}" data-act="area-edit">Move its corners</button>` : '') +
      (on ? '<button type="button" class="pill sm" data-act="area-stop">Done</button>' : '') + '</div>' +
      `<label class="field"><span>Or a boundary</span><select data-f="area-boundary">${opt('', a.boundary ? 'None (draw one instead)' : 'Pick one…', a.boundary ?? '')}${Object.entries(BOUNDARY_NAMES).map(([id, name]) => opt(id, name, a.boundary ?? '')).join('')}</select></label>` +
      (a.area || a.boundary || file
        ? `<label class="field"><span>Area colour</span><select data-f="area-colour">${opt('', 'The card’s own', c.set['area-colour'] ?? '')}${Object.keys(PART_COLOUR_NAMES).map((n) => opt(n, n[0].toUpperCase() + n.slice(1), (c.set['area-colour'] ?? '').toLowerCase())).join('')}${c.set['area-colour'] && !PART_COLOUR_NAMES[c.set['area-colour'].toLowerCase()] ? opt(c.set['area-colour'], c.set['area-colour'], c.set['area-colour']) : ''}</select></label>` +
          `<label class="field"><span>Fill</span><select data-f="area-fill">${FILLS.map(([v, n]) => opt(v, n, c.set['area-fill'] ?? '')).join('')}${c.set['area-fill'] && !FILLS.some(([v]) => v === c.set['area-fill']) ? opt(c.set['area-fill'], c.set['area-fill'], c.set['area-fill']) : ''}</select></label>` +
          '<div class="two">' +
          `<label class="field"><span>Label on the map</span><input type="text" data-f="label" value="${esc(c.set.label ?? '')}" placeholder="None" /></label>` +
          `<label class="field"><span>Label style</span><select data-f="label-style">${opt('', 'Small', c.set['label-style'] === 'heading' ? 'heading' : '')}${opt('heading', 'Large heading', c.set['label-style'] === 'heading' ? 'heading' : '')}</select></label></div>` +
          '<p class="hint">' + (c.set.label && !file ? `<button type="button" class="link" data-act="label-place">${on && areaHow === 'label' ? 'Click the map for the label' : 'Place the label'}</button>${c.set['label-at'] ? ' · <button type="button" class="link" data-act="label-middle">back to the middle</button>' : ''} · ` : '') +
          '<button type="button" class="link" data-act="area-clear">Take the area off</button></p>'
        : '')
    );
  }
  function moreSec(c: B.Card) {
    const rows: string[] = [];
    if (c.kind === 'part') {
      const cur = c.set.colour ? (partColour(c.set.colour) ?? c.set.colour) : '';
      const named = Object.entries(PART_COLOUR_NAMES).find(([, hex]) => hex.toLowerCase() === cur.toLowerCase());
      const v = named ? named[0] : cur ? 'own' : '';
      rows.push(`<label class="field"><span>Colour for this part</span><select data-f="colour">${opt('', 'Automatic (yellow, moss, glacier in turn)', v)}${Object.keys(PART_COLOUR_NAMES).map((n) => opt(n, n[0].toUpperCase() + n.slice(1), v)).join('')}${cur && !named ? opt('own', `Its own: ${cur}`, 'own') : ''}</select></label>`);
    }
    if (c.kind === 'chapter' || c.kind === 'section') {
      const cur = c.set.chart;
      rows.push(`<label class="field"><span>Chart</span><select data-f="chart">${opt('', 'None', cur)}${opt('yes', 'For the whole study area', cur)}${opt('yes in view', 'For what’s on screen', cur)}${cur && !['yes', 'yes in view'].includes(cur) ? opt(cur, cur, cur) : ''}</select></label>`);
    }
    if (c.kind !== 'pinned') {
      const cur = turning(c);
      rows.push(`<label class="field"><span>Slow turn</span><select data-f="orbit">${opt('none', 'None', cur)}${opt('cw', 'Clockwise orbit', cur)}${opt('acw', 'Anticlockwise orbit', cur)}</select></label>`);
      const big = isOn(c.set.lightbox) ? 'true' : '';
      rows.push(`<label class="field"><span>Photos and videos</span><select data-f="lightbox">${opt('', 'In the card', big)}${opt('true', 'Full screen, one at a time', big)}</select></label>`);
    }
    if (c.kind === 'look') rows.push(`<label class="switch"><input type="checkbox" data-f="in-story"${bool(c.set.story) !== 'false' ? ' checked' : ''} /> Include this in the story’s order (untick to only open it from its card)</label>`);
    rows.push(`<div class="switch"><label><input type="checkbox" data-f="display"${bool(c.set.display) === 'false' ? ' checked' : ''} /> Hide</label>${tip('Hiding takes this card (and any cards inside it) out of the story without deleting it. Untick Hide whenever you want it back.')}</div>`);
    const hidden = bool(c.set.display) === 'false';
    return sec('more', 'More options', HELP.more, rows.join(''), { open: hidden, sum: hidden ? 'hidden' : '' });
  }
  /** A card's turning, as the menu has it: as written, or as its kind does (a part, a closer look: clockwise). */
  const usualTurn = (c: B.Card) => c.kind === 'part' || c.kind === 'look';
  function turning(c: B.Card) {
    const o = c.set.orbit ? readOrbit(c.set.orbit) : null;
    if (!o) return usualTurn(c) ? 'cw' : 'none';
    return !o.on ? 'none' : o.dir ? 'acw' : 'cw';
  }

  function draw() {
    const c = x.picked();
    // The timeline under the preview: the picked card's.
    const dock = document.getElementById('timeline')!;
    if (!c) return void ((dock.hidden = true), (dock.innerHTML = ''), (el.innerHTML = '<p class="empty">Pick a card on the left, or add one.</p>'));
    const top = el.scrollTop;
    // Each tab's sections; a tab with none for this card isn't offered.
    const spoken = c.kind !== 'pinned' && !/#END\b/.test(c.num);
    const timed = spoken ? x.timing(c) : '';
    const parts: Record<keyof typeof TABS, string> = {
      words: words(c) + interpretSec(c) + referencesSec(c),
      map: panoSec(c) + mapSec(c) + arcSec(c),
      view: viewSec(c) + viewsSec(c) + placeSec(c),
      sound: spoken ? sec('sound', 'Recording', HELP.sound, x.clip(c)) + pauseSec(c) : '',
      more: moreSec(c),
    };
    const on = parts[tab] ? tab : 'words';
    dock.innerHTML = timed;
    dock.hidden = !timed;
    el.innerHTML = head(c) + `<div class="f-title-row"><input type="text" class="f-title" data-f="name" value="${esc(c.name)}" aria-label="Its title" spellcheck="true" /></div>` + notes(c) +
      '<div class="f-tabs" role="tablist">' + (Object.keys(TABS) as (keyof typeof TABS)[]).filter((t) => parts[t]).map((t) => `<button type="button" role="tab" data-tab="${t}" aria-selected="${t === on}">${TABS[t]}</button>`).join('') + '</div>' +
      parts[on];
    const box = el.querySelector<HTMLDivElement>('div.words');
    if (box) {
      wordsBox(box, c.words, photoTools);
      box.parentElement!.querySelector('[data-wc]')!.textContent = countWords(c.words);
    }
    el.scrollTop = top;
  }
  /** What's being typed: left alone while the file changes under it. */
  const typing = () => {
    const a = document.activeElement;
    return !!a && el.contains(a) && (a.tagName === 'TEXTAREA' || a.matches('.words') || (a as HTMLInputElement).type === 'text');
  };

  // ---- Changes ----
  const layersOf = (c: B.Card) => (Array.isArray(c.map) ? c.map.map((l) => ({ ...l })) : []);
  function commit(f: string, v: string, k: number, checked = false) {
    const c = x.picked();
    if (!c) return;
    const lines = x.lines();
    const ls = layersOf(c);
    if (f === 'name') return x.make(B.rename(c, v));
    if (f === 'view-name') return changeView(k, (was) => ({ ...was, name: v.trim() }));
    if (f === 'view-card') return changeView(k, (was) => ({ ...was, card: v.trim() }));
    if (f === 'pause') return x.make(B.setSetting(lines, c, 'pause', v || null), { form: true });
    if (f === 'view-size') return changeView(k, ({ size: _size, ...was }) => (v === 'large' ? { ...was, size: 'large' } : was));
    if (f === 'view-orbit') {
      changeView(k, (was) => ({ ...was, orbit: v === 'cw' ? 1 : v === 'acw' ? -1 : undefined }), { form: true });
      // The preview left on the view, to see it turn.
      return void (x.show(c), x.send({ type: 'card-view', k }));
    }
    if (f === 'words') return x.make(B.setWords(c, v));
    if (f === 'reference') return void x.make(B.setSetting(lines, c, 'reference', v.split('\n').map((r) => r.trim()).filter(Boolean).join('\n') || null));
    if (f === 'present' || f === 'interpret' || f === 'label' || f === 'narration') {
      x.make(B.setSetting(lines, c, f, v.trim() || null));
      if (f === 'label' && areaN === c.n) drawing(areaN, areaHow);
      return;
    }
    if (f === 'at' || f === 'pitch' || f === 'bearing') {
      // Numbers only, as the box says: anything else isn't written to the
      // file, and the box goes back to what the card has. Tilt held to 0-75.
      let t = v.trim();
      if (t) {
        const ns = t.split(',').map((p) => Number(p.trim()));
        if (f === 'at' ? ns.length !== 3 || !ns.every(Number.isFinite) : ns.length !== 1 || !Number.isFinite(ns[0])) return draw();
        if (f === 'pitch') t = String(Math.max(0, Math.min(75, ns[0])));
      }
      return x.make(B.setSetting(lines, c, f, t || null), { view: true });
    }
    if (f === 'area-fill') return x.make(B.setSetting(lines, c, 'area-fill', v || null), { form: true });
    if (f === 'area-colour') return x.make(B.setSetting(lines, c, 'area-colour', v || null), { form: true });
    if (f === 'label-style') {
      x.make(B.setSetting(lines, c, 'label-style', v || null));
      if (areaN === c.n) drawing(areaN, areaHow);
      return;
    }
    if (f === 'area-boundary') {
      if (!v) return x.make(B.setSettings(lines, c, { area: null }), { form: true });
      if (areaN === c.n) drawing(-1, null);
      return x.make(B.setSettings(lines, c, { area: v, pin: null }), { form: true, done: `<b>${esc(c.name)}</b> now shows the ${esc(BOUNDARY_NAMES[v])}.` });
    }
    if (f === 'pano') {
      // A card of its own place no longer: its view lines go, and its slow turn.
      if (!v) return x.make(B.setSetting(lines, c, 'pano', null), { form: true });
      const name = x.cfg.panos?.find((q) => q.id === v)?.name ?? v;
      return x.make(B.setSettings(lines, c, { pano: v, at: null, pitch: null, bearing: null, orbit: null }), { form: true, done: `<b>${esc(c.name)}</b> now shows the 360° photo from <b>${esc(name)}</b>.` });
    }
    if (f === 'pano-height') {
      const p = panoOfCard(c);
      if (!p) return;
      const t = v.trim(), n = Number(t);
      if (t && !(Number.isFinite(n) && n >= 0)) return draw();
      return x.make(B.setSetting(lines, c, 'pano', t ? `${p.id} ${n}` : p.id));
    }
    if (f === 'orbit') {
      // Written only where it isn't what the card does anyway.
      const usual = usualTurn(c);
      const val = v === 'acw' ? 'true a' : v === 'cw' ? (usual ? null : 'true') : usual ? 'false' : null;
      return x.make(B.setSetting(lines, c, 'orbit', val), { form: true });
    }
    if (f === 'chart' || f === 'lightbox' || f === 'tuck') return x.make(B.setSetting(lines, c, f, v || null), { form: true });
    if (f === 'colour') return v === 'own' ? undefined : x.make(B.setSetting(lines, c, 'colour', v || null), { form: true });
    if (f === 'display') return x.make(B.setSetting(lines, c, 'display', checked ? 'false' : null), { form: true });
    if (f === 'in-story') return x.make(B.setSetting(lines, c, 'story', checked ? null : 'false'), { form: true });
    if (k < 0 || !ls[k]) return;
    if (f === 'layer-op') ls[k].opacity = Number(v);
    if (f.startsWith('outline-')) {
      const s = outlineStyle(ls[k].look);
      if (f === 'outline-colour') s.colour = v;
      if (f === 'outline-fill') s.fill = checked ? { alpha: 0.25 } : undefined;
      if (f === 'outline-fill-colour' && s.fill) s.fill.colour = v;
      if (f === 'outline-fill-op' && s.fill) s.fill.alpha = Number(v);
      ls[k].look = outlineLook(s);
      return x.make(B.setMap(lines, c, ls), { form: f === 'outline-fill' });
    }
    if (f === 'layer-year') {
      const series = v === 'series';
      if (series) ls.forEach((l) => (l.year = undefined));
      else ls[k].year = v ? Number(v) : undefined;
      return x.make(B.setMapAnd(lines, c, ls, 'years', series ? (c.set.years ?? 'yes') : null), { form: true });
    }
    x.make(B.setMap(lines, c, ls));
  }
  /** What's typed and not yet written (it waits for a pause), and its timer. */
  let typeSoon = 0, unwritten: (() => void) | null = null;
  /** It written now: before anything else writes to the card. */
  function flush() {
    clearTimeout(typeSoon);
    const write = unwritten;
    unwritten = null;
    write?.();
  }
  const kOf = (t: Element) => Number(t.closest<HTMLElement>('[data-k]')?.dataset.k ?? -1);
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    // The presentation text is one line: a line break pasted in is a space.
    if (['present', 'interpret', 'narration', 'view-card'].includes(t.dataset.f!) && /\n/.test(t.value)) t.value = t.value.replace(/\s*\n\s*/g, ' ');
    if (t.matches('.words')) t.parentElement!.querySelector('[data-wc]')!.textContent = t.dataset.f === 'reference' ? String(t.value.split('\n').filter((r) => r.trim()).length) : countWords(t.value);
    if (t.dataset.f === 'layer-op') return void (t.parentElement!.querySelector('.op')!.textContent = `${Math.round(Number(t.value) * 100)}%`);
    if (t.type !== 'text' && t.tagName !== 'TEXTAREA' && !t.matches('.words')) return;
    clearTimeout(typeSoon);
    unwritten = () => commit(t.dataset.f!, t.value, kOf(t));
    typeSoon = window.setTimeout(flush, 300);
  });
  // Enter in the presentation text: it's one line, so that's it done.
  el.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && ['present', 'interpret', 'narration', 'view-card'].includes(t.dataset.f!)) (e.preventDefault(), (t as HTMLTextAreaElement).blur());
  });
  // < in the words: the legend entries on the card's map, to name one.
  tagPick(el, () => {
    const c = x.picked();
    if (!c) return null;
    const m = mapOf(c);
    return m === 'none' ? [] : m.flatMap((l) => {
      const d = layer(l.id);
      return d && !d.outline && d.legend?.length ? [{ name: d.name, legend: d.legend }] : [];
    }).reverse();
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.dataset.f) return;
    if (t.type === 'text' || t.tagName === 'TEXTAREA' || t.matches('.words')) (clearTimeout(typeSoon), (unwritten = null));
    commit(t.dataset.f, t.value, kOf(t), t.checked);
  });

  // ---- The pickers ----
  function layerGroups(cur?: string) {
    const chapters = [...new Set(x.cfg.layers.map((l) => l.chapter))];
    return chapters.map((ch) => ({
      title: ch,
      opts: x.cfg.layers.filter((l) => l.chapter === ch).map((l): Opt => ({
        value: l.id,
        cur: l.id === cur,
        find: `${l.name} ${l.id} ${ch}`,
        html: `<span class="nm">${esc(l.name)}</span>${l.years.length ? `<span class="yrs" title="Has maps for ${l.years.join(', ')}">${l.years.length > 1 ? `${Math.min(...l.years)}–${Math.max(...l.years)}` : l.years[0]}</span>` : ''}`,
      })),
    }));
  }
  function pickLayer(at: HTMLElement, cur: string | undefined, then: (id: string) => void) {
    x.pop.open(at, layerGroups(cur), then, { search: 'Search maps', width: 360, empty: 'No maps match that.' });
  }
  function pickColours(at: HTMLElement, cur: string | undefined, then: (id: string) => void) {
    const o = (s: { id: string; name: string } | null): Opt => ({ value: s?.id ?? '', cur: (s?.id ?? '') === (cur ?? ''), find: s?.name ?? 'default', html: `${swatch(s?.id)}<span class="nm">${esc(s?.name ?? 'Default')}${s ? '' : '<small>The layer’s own colours</small>'}</span>` });
    x.pop.open(at, [
      { opts: [o(null)] },
      { title: 'Gradients (good for scores, low to high)', opts: x.cfg.schemes.filter((s) => !s.set).map(o) },
      { title: 'Colour sets (good for categories)', opts: x.cfg.schemes.filter((s) => s.set).map(o) },
    ], then, { width: 300 });
  }

  // ---- Buttons ----
  /** Words wrapped (or a line put in) at the cursor in the words box. */
  function format(how: string) {
    const ta = el.querySelector<WordsBox>('[data-f="words"]');
    if (!ta) return;
    if (how === 'photo') return pickMedia(ta);
    const a = ta.selectionStart, b = ta.selectionEnd, sel = ta.value.slice(a, b);
    const [pre, mid, post] =
      how === 'b' ? ['**', sel || 'bold text', '**'] :
      how === 'i' ? ['*', sel || 'italic text', '*'] :
      ['[', sel || 'link text', '](https://)'];
    ta.setRangeText(pre + mid + post, a, b);
    ta.setSelectionRange(a + pre.length, a + pre.length + mid.length);
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  /** Photos or videos from the computer, for the words box. */
  function pickMedia(ta: WordsBox) {
    // Where the line goes, kept now: picking a file takes the focus away.
    const a = ta.selectionStart, b = ta.selectionEnd;
    chooseFiles(true, (files) => files.length && putMedia(ta, files, a, b));
  }
  /** Photos or videos picked from the computer (none if the box is closed). */
  function chooseFiles(many: boolean, then: (files: File[]) => void) {
    // In the page while it's open: Safari (and the desktop app's browser)
    // never says what was picked from a file box that isn't in the page.
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
    input.multiple = many;
    input.hidden = true;
    document.body.append(input);
    const done = () => input.remove();
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      done();
      then(files);
    }, { once: true });
    input.addEventListener('cancel', () => (done(), then([])), { once: true });
    input.click();
  }
  /** A GeoJSON file from the computer, its outlines made the card's area: written into the story, thinned (keep: false), or the file itself kept beside the story and named in it (keep: true). */
  function pickOutline(c: B.Card, keep: boolean) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.geojson,.json,application/geo+json,application/json';
    input.hidden = true;
    document.body.append(input);
    const done = () => input.remove();
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      done();
      if (!file) return;
      const text = await file.text();
      const r = ringFromGeoJSON(text, keep ? FILE_LIMITS : {});
      if ('error' in r) return x.note(esc(r.error));
      const now = x.cards()[c.n] ?? c;
      if (areaN === now.n) drawing(-1, null);
      if (keep) {
        // The file kept with the story's photos (its download takes it), under a name of its own.
        // The same file picked again for another card: the copy already kept, not another.
        const same = Object.entries(keptAreaFiles()).find(([, t]) => t === text)?.[0];
        const taken = new Set((await allFiles('draft')).map((k) => k.name));
        const name = same && taken.has(same) ? same : freeName(cleanName(file.name, 'geojson'), taken);
        if (name !== same) {
          await putFile('draft', name, new Blob([text], { type: 'application/geo+json' }));
          keepAreaFile(name, text);
        }
        return x.make(B.setSettings(x.lines(), now, { area: name, pin: null }), { form: true, done: `<b>${esc(now.name)}</b> now draws its outline from <b>${esc(name)}</b>, kept beside the story${r.notes.length ? ` (${r.notes.join('; ')})` : ''}.` });
      }
      x.make(B.setSettings(x.lines(), now, { area: areaText(r.rings[0], r.rings.slice(1)), pin: null }), { form: true, done: `<b>${esc(now.name)}</b> now has the outline from <b>${esc(file.name)}</b>, ${r.rings.reduce((s, q) => s + q.length, 0)} corners${r.notes.length ? ` (${r.notes.join('; ')})` : ''}.` });
    }, { once: true });
    input.addEventListener('cancel', done, { once: true });
    input.click();
  }
  /** The files kept, and a line for each put in the words at a..b, the
   *  first one's "what it shows" picked to write over. */
  async function putMedia(ta: WordsBox, files: File[], a: number, b: number) {
    const card = x.picked()?.n;
    x.note(files.length === 1 ? 'Adding the photo…' : `Adding ${files.length} files…`);
    const { names, warn } = await addMedia(files);
    if (warn.length) x.note(warn.map(esc).join('<br>'));
    if (!names.length) return;
    // The form may have been drawn again while the photo was picked or made
    // smaller: its words box now, if the same card is still picked.
    if (!ta.isConnected) {
      const now = x.picked()?.n === card ? el.querySelector<WordsBox>('[data-f="words"]') : null;
      if (!now) return x.note(`${names.length === 1 ? `<b>${esc(names[0])}</b> is` : `${names.length} files are`} kept, but the card changed before it could go in. Pick the card and press Photo again.`);
      ta = now;
      a = Math.min(a, ta.value.length);
      b = Math.min(b, ta.value.length);
    }
    const pre = a && ta.value[a - 1] !== '\n' ? '\n\n' : '';
    const post = ta.value[b] && ta.value[b] !== '\n' ? '\n\n' : '\n';
    const lines = names.map((n) => `![](${n})`).join('\n\n');
    ta.focus();
    ta.setRangeText(pre + lines + post, a, b);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    if (!warn.length) x.note(names.length === 1 ? `Added <b>${esc(names[0])}</b>. Click it in the text to say what it shows, and who took it.` : `Added ${names.length} files. Click each one in the text to say what it shows, and who took it.`);
  }
  /** What a chip's dialog needs: its file to show, and another to take its place. */
  const photoTools: PhotoTools = {
    url: (src) => mediaUrl(src, x.mediaBase()),
    pick: () => new Promise((ok) => chooseFiles(false, async (files) => {
      if (!files.length) return ok(null);
      const { names, warn } = await addMedia(files);
      if (warn.length) x.note(warn.map(esc).join('<br>'));
      ok(names[0] ?? null);
    })),
  };
  // Photos and videos dropped on the words.
  el.addEventListener('dragover', (e) => {
    if ((e.target as Element).closest('[data-f="words"]') && e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
  el.addEventListener('drop', (e) => {
    const ta = (e.target as Element).closest<WordsBox>('[data-f="words"]');
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!ta || !files.length) return;
    e.preventDefault();
    putMedia(ta, files, ta.selectionStart, ta.selectionEnd);
  });
  el.addEventListener('click', (e) => {
    const t = e.target as Element;
    const picked = t.closest<HTMLElement>('[data-tab]')?.dataset.tab as keyof typeof TABS | undefined;
    if (picked) return (store.set(TAB, (tab = picked)), draw());
    const fmt = t.closest<HTMLElement>('[data-fmt]')?.dataset.fmt;
    if (fmt) return format(fmt);
    const b = t.closest<HTMLElement>('[data-act]'), act = b?.dataset.act;
    const c = x.picked();
    if (!b || !act || !c) return;
    const lines = x.lines(), k = kOf(b), ls = layersOf(c);
    if (act === 'arc-go') return x.go(Number(b!.dataset.n));
    if (act === 'text-main' || act === 'text-present' || act === 'text-narration') {
      textAs = act.slice(5) as typeof textAs;
      store.set(TEXT_AS, textAs);
      draw();
      return el.querySelector<HTMLElement>('.words')?.focus();
    }
    // The map.
    if (act === 'map-own') {
      if (Array.isArray(c.map)) return;
      return pickLayer(b, undefined, (id) => x.make(B.setMap(x.lines(), x.picked()!, [{ id }]), { form: true }));
    }
    if (act === 'map-inherit') return x.make(B.setMap(lines, c, null), { form: true });
    if (act === 'map-prev') {
      const prev = prevCard(c);
      if (!prev) return;
      const m = mapOf(prev);
      // Bare land on a part or a chapter is no map at all, as the Bare land button writes it.
      const map = m === 'none' ? (c.kind === 'part' || c.kind === 'chapter' ? null : 'none') : m;
      return x.make(B.setMapAnd(lines, c, map, 'years', Array.isArray(map) && c.kind !== 'pinned' ? (yearsOf(prev) ?? null) : null), { form: true, done: `<b>${esc(c.name)}</b> now has the same map as <b>${esc(prev.name)}</b>.` });
    }
    if (act === 'map-bare') return x.make(B.setMap(lines, c, c.kind === 'part' || c.kind === 'chapter' ? null : 'none'), { form: true });
    if (act === 'layer-add') return pickLayer(b, undefined, (id) => x.make(B.setMap(x.lines(), x.picked()!, [...layersOf(x.picked()!), { id }]), { form: true }));
    if (act === 'layer-change')
      return pickLayer(b, ls[k]?.id, (id) => {
        const now = layersOf(x.picked()!);
        now[k] = { ...now[k], id, year: undefined, look: layer(id)?.outline === layer(now[k].id)?.outline ? now[k].look : undefined };
        x.make(B.setMap(x.lines(), x.picked()!, now), { form: true });
      });
    if (act === 'layer-up' || act === 'layer-down') {
      const j = act === 'layer-up' ? k - 1 : k + 1;
      if (j < 0 || j >= ls.length) return;
      [ls[k], ls[j]] = [ls[j], ls[k]];
      return x.make(B.setMap(lines, c, ls), { form: true });
    }
    if (act === 'layer-remove') {
      const rest = ls.filter((_, j) => j !== k);
      return x.make(B.setMap(lines, c, rest.length ? rest : null), { form: true });
    }
    if (act === 'layer-colours')
      return pickColours(b, ls[k]?.look ? splitLook(ls[k].look!).id : undefined, (id) => {
        const now = layersOf(x.picked()!), was = now[k].look;
        now[k].look = id ? id + (was && splitLook(was).inverted ? INVERTED : '') : undefined;
        x.make(B.setMap(x.lines(), x.picked()!, now), { form: true });
      });
    if (act === 'layer-invert') {
      const look = ls[k].look;
      if (!look) return;
      const { id, inverted } = splitLook(look);
      ls[k].look = inverted ? id : id + INVERTED;
      return x.make(B.setMap(lines, c, ls), { form: true });
    }
    if (act === 'outline-own') {
      const s = outlineStyle(ls[k].look);
      delete s.colour;
      ls[k].look = outlineLook(s);
      return x.make(B.setMap(lines, c, ls), { form: true });
    }
    // The view.
    if (act === 'view-open') {
      openView = openView === `${c.n}:${k}` ? '' : `${c.n}:${k}`;
      if (pinningN >= 0) pinning(-1);
      if (openView) (x.frame(null), x.show(c), x.send({ type: 'card-view', k }));
      return draw();
    }
    if (act === 'view-add') return ((openView = `${c.n}:${viewsIn(c.set['view-at']).length}`), x.frame(c, -1));
    if (act === 'view-pin') {
      if (areaN >= 0) drawing(-1, null);
      if (pinningN === c.n && pinningK === k) pinning(-1);
      else (x.frame(null), x.show(c), x.send({ type: 'card-view', k }), pinning(c.n, k));
      return draw();
    }
    if (act === 'view-unpin') {
      if (pinningN >= 0) pinning(-1);
      return changeView(k, ({ pin: _pin, ...was }) => was, { form: true });
    }
    if (act === 'view-unphoto') return changeView(k, ({ photo: _photo, size: _size, ...was }) => was, { form: true });
    if (act === 'view-photo') {
      return void chooseFiles(false, async (files) => {
        if (!files.length) return;
        const { names, warn } = await addMedia(files);
        if (warn.length) x.note(warn.map(esc).join('<br>'));
        if (names[0] && x.picked()?.n === c.n) changeView(k, (was) => ({ ...was, photo: names[0] }), { form: true });
      });
    }
    if (act === 'view-frame') return x.frame(c, k);
    if (act === 'view-own') {
      const shot = ownShot(c);
      if (!shot) return;
      x.frame(null);
      changeView(k, (was) => ({ ...was, ...shot }), { form: true });
      return void (x.show(c), x.send({ type: 'card-view', k }));
    }
    if (act === 'view-show') return (x.frame(null), x.show(c), x.send({ type: 'card-view', k }));
    if (act === 'view-remove') {
      x.frame(null);
      return x.make(B.setSetting(x.lines(), x.picked()!, 'view-at', editViews(c.set['view-at'], k, () => null)), { form: true });
    }
    if (act === 'frame') return x.frame(c);
    if (act === 'frame-stop') return x.frame(null);
    if (act === 'clear-view') return x.make(B.setSettings(lines, c, { at: null, pitch: null, bearing: null, centre: null }), { form: true, view: true });
    if (act === 'region') return x.make(B.setSettings(lines, c, { ...REGION, centre: c.kind === 'part' ? null : 'true' }), { form: true, view: true, done: `<b>${esc(c.name)}</b> now shows the full map.` });
    if (act === 'prev-view') {
      const cards = x.cards(), above = cards.slice(0, c.n).reverse();
      const from = above.find((y) => y.kind !== 'pinned');
      if (!from) return x.note('There’s no card before this one.');
      const src = from.kind === 'look' && !from.set.at ? (above.slice(above.indexOf(from) + 1).find((y) => y.kind !== 'look' && y.kind !== 'pinned') ?? from) : from;
      return x.make(B.setSettings(lines, c, {
        at: src.set.at ?? null, pitch: src.set.pitch ?? String(src.kind === 'part' ? 42 : 45), bearing: src.set.bearing ?? String(src.kind === 'part' ? -15 : 0),
        centre: c.kind === 'part' ? null : src.kind === 'part' || isOn(src.set.centre) ? 'true' : null,
      }), { form: true, view: true, done: `<b>${esc(c.name)}</b> now has the same view as <b>${esc(from.name)}</b>.` });
    }
    // The pin and the area.
    if (act === 'pin-place') {
      if (areaN >= 0) drawing(-1, null);
      if (pinningN === c.n) pinning(-1);
      else (x.frame(null), x.show(c), pinning(c.n));
      return draw();
    }
    if (act === 'pin-clear') return x.make(B.setSetting(lines, c, 'pin', null), { form: true });
    if (act === 'mark-pin') {
      if (areaN === c.n) drawing(-1, null);
      if (c.set.area || c.set.label) return x.make(B.setSettings(lines, c, AREA_OFF), { form: true });
      return draw();
    }
    if (act === 'mark-area' || act === 'area-box' || act === 'area-shape' || act === 'area-edit' || act === 'label-place') {
      const how: AreaHow = act === 'area-box' ? 'box' : act === 'area-shape' ? 'shape' : act === 'label-place' ? 'label' : act === 'area-edit' ? 'edit' : c.set.area ? 'edit' : 'box';
      if (pinningN >= 0) pinning(-1);
      x.frame(null);
      x.show(c);
      drawing(c.n, how);
      return draw();
    }
    if (act === 'area-stop') return (drawing(-1, null), draw());
    if (act === 'area-import') return pickOutline(c, false);
    if (act === 'area-file') return pickOutline(c, true);
    if (act === 'label-middle') {
      x.make(B.setSetting(lines, c, 'label-at', null), { form: true });
      if (areaN === c.n) drawing(areaN, areaHow);
      return;
    }
    if (act === 'area-clear') {
      if (areaN === c.n) drawing(-1, null);
      return x.make(B.setSettings(lines, c, AREA_OFF), { form: true, done: `Removed the area from <b>${esc(c.name)}</b>.` });
    }
  });

  return {
    draw,
    typing,
    flush,
    /** Another card picked: any pin or area being placed is done. */
    picked(n: number) {
      if (pinningN >= 0 && pinningN !== n) pinning(-1);
      if (areaN >= 0 && areaN !== n) drawing(-1, null);
    },
    /** Stop placing a pin or drawing an area (framing starts, Escape). */
    stop() {
      const was = pinningN >= 0 || areaN >= 0;
      if (pinningN >= 0) pinning(-1);
      if (areaN >= 0) drawing(-1, null);
      return was;
    },
    pinFrom(at: [number, number], done: boolean) {
      const c = x.cards()[pinningN];
      if (!c || !done) return;
      const value = pinningK < 0 ? `${at[0]}, ${at[1]}` : editViews(c.set['view-at'], pinningK, (v) => (v ? { ...v, pin: at } : null));
      x.make(B.setSetting(x.lines(), c, pinningK < 0 ? 'pin' : 'view-at', value), { form: c.n === x.picked()?.n });
    },
    areaFrom(m: { area?: [number, number][]; also?: [number, number][][]; labelAt?: [number, number]; done: boolean }) {
      const c = x.cards()[areaN];
      if (!c || !m.done) return;
      if (m.area) x.make(B.setSettings(x.lines(), c, { area: areaText(m.area, m.also), pin: null }));
      if (m.labelAt) x.make(B.setSetting(x.lines(), x.cards()[areaN], 'label-at', `${m.labelAt[0]}, ${m.labelAt[1]}`));
      areaHow = 'edit';
      if (c.n === x.picked()?.n) draw();
    },
    /** A fresh preview in: told the pin's being placed, or the area drawn. */
    swapped: () => (pinningN >= 0 && pinning(pinningN, pinningK), areaN >= 0 && drawing(areaN, areaHow)),
  };
}
export type Form = ReturnType<typeof createForm>;
