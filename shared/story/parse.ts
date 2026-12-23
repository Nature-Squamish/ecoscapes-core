// In short: Reads a story file (markdown) into the steps a story page scrolls
// through: parts, chapters, sections and closer looks, each with its words and
// what the map does. Plain text in, plain data out, so the same reading runs
// when the site is built (Home) and in the browser (the director).
import { addExtra, readViewAt, VIEW_AT_WANTS, type ViewAt } from './view-at';
import { BOUNDARY_NAMES } from './boundary-names';
import { OUTLINE_LOOK } from './map-stack';

/** Where the camera looks and how; whether the map turns slowly round it once
 *  there (orbit); and, for a closer look, the spot its ring marks (pin), when
 *  that isn't the middle of the view. */
/** A place drawn on the map in place of a pin: its corners, and if wanted a
 *  label (label:), placed (label-at:; left out, the middle of the area) and
 *  set as a heading (label-style: heading; left out, a small label). */
export type Area = { area?: [number, number][];
  /** The area's own colour (area-colour:), as a hex code; left out, the card's. */
  areaColour?: string;
  /** How solid its fill is (area-fill:, 0 to 1; 0 is the outline alone); left out, light (0.16). */
  areaFill?: number;
  /** More outlines drawn with it (area: written with | between outlines): a second part, or a hole in one, as the fill goes in and out at each. */
  also?: [number, number][][]; label?: string; labelAt?: [number, number]; labelStyle?: 'heading';
  /** In place of corners, a boundary EcoScapes has, by name (area: biosphere-region; boundary-names.ts). */
  boundary?: string;
  /** That boundary's outlines, filled in for the page (views.ts). */
  rings?: [number, number][][];
  /** The spot inside it a closer look's line goes to. */
  spot?: [number, number] };
export type View = Area & { at?: [number, number, number]; pitch?: number; bearing?: number; pin?: [number, number]; orbit?: boolean;
  /** Which way it turns (orbit: true a): -1 anticlockwise; left out, clockwise. */
  orbitDir?: -1;
  /** Its place framed in the middle of the page (centre: true), not of what
   *  the card leaves clear beside it. */
  centre?: boolean };
/** A map: line added to the map so far: one layer a line, then if wanted its
 *  opacity and a colour scheme (map: habitat-cores 0.85 glacier), and for a
 *  layer with years the one it shows (map: true-colour 1995; left out, its
 *  newest); more lines lay more layers over it, the first at the bottom. Kept
 *  as one string, id/year@opacity~scheme joined by |, which map-stack.ts
 *  reads; null for none (bare land); false if it can't be read. */
const MAP_WANTS = '"map:" wants a layer id, then if wanted a year, an opacity from 0 to 1 and a colour scheme (an outline: a line colour like #5fd4d0, then if wanted fill, its colour and how solid, 0 to 1)';
function mapLine(v: string, before: string | null | undefined): string | null | false {
  const [id, ...rest] = v.trim().split(/\s+/);
  const year = rest.find((x) => /^\d{4}$/.test(x)), more = rest.filter((x) => x !== year);
  if (id === 'none') return null;
  // An outline's look: a line colour (#5fd4d0) and/or "fill", then the fill's
  // colour and how solid; kept whole as its look (map-stack.ts reads it).
  const s = more.findIndex((x) => OUTLINE_LOOK.test(x));
  const styled = s >= 0 ? more.slice(s) : [];
  const plain = s >= 0 ? more.slice(0, s) : more;
  if (styled.some((x) => !/^(#[0-9a-f]{6}|fill|[\d.]+)$/i.test(x)) || styled.filter((x) => x.toLowerCase() === 'fill').length > 1) return false;
  const nums = plain.filter((x) => /^[\d.]+$/.test(x)), words = plain.filter((x) => !/^[\d.]+$/.test(x));
  const o = nums.length ? Number(nums[0]) : undefined;
  if (!id || nums.length > 1 || words.length > 1 || (styled.length && words.length) || (o !== undefined && !(o >= 0 && o <= 1))) return false;
  const look = styled.length ? styled.join(' ').toLowerCase() : words[0]?.toLowerCase();
  const one = `${id}${year ? `/${year}` : ''}${o === undefined ? '' : `@${o}`}${look ? `~${look}` : ''}`;
  return before ? `${before}|${one}` : one;
}
/** An area:, label:, label-at: or label-style: line put on `to`; what's
 *  wrong with it if it can't be read. */
function areaSetting(to: Area, key: string, v: string): string | null {
  if (key === 'area-fill') {
    const n = v.trim() === '' ? NaN : Number(v);
    return n >= 0 && n <= 1 ? ((to.areaFill = n), null) : '"area-fill:" wants how solid the fill is, from 0 (the outline alone) to 1';
  }
  if (key === 'area-colour' || key === 'area-color') {
    const c = partColour(v);
    return c ? ((to.areaColour = c), null) : '"area-colour:" wants a colour name (yellow, moss, glacier, orange or white) or a hex code like #5fd4d0';
  }
  if (key === 'label') return v.trim() ? ((to.label = v.trim()), null) : '"label:" wants the words to show on the map';
  if (key === 'label-style') {
    const o = v.trim().toLowerCase();
    if (o === 'heading') to.labelStyle = 'heading';
    else if (o !== 'label') return '"label-style:" wants heading (big and bold) or label (small, as left out)';
    return null;
  }
  if (key === 'label-at') {
    const p = v.split(',').map(Number);
    return p.length === 2 && !p.some(isNaN) ? ((to.labelAt = p as [number, number]), null) : '"label-at:" wants longitude, latitude';
  }
  const name = v.trim().toLowerCase();
  if (/^[a-z][\w-]*$/.test(name)) {
    if (!BOUNDARY_NAMES[name]) return `"area:" wants corners (longitude, latitude; ...) or a boundary: ${Object.keys(BOUNDARY_NAMES).join(', ')}`;
    delete to.area;
    delete to.also;
    to.boundary = name;
    return null;
  }
  if (/^[^\s;|,]+\.(geojson|json)$/i.test(v.trim())) return `"area: ${v.trim()}": that file couldn't be read. It goes in the story's folder, beside the story, and has to be GeoJSON with an area (polygon) in it`;
  const rings = v.split('|').map((r) => r.split(';').map((x) => x.split(',').map(Number)));
  if (rings.some((pts) => pts.length < 3 || pts.some((p) => p.length !== 2 || p.some(isNaN)))) return '"area:" wants three or more corners, each longitude, latitude, with ; between them (and | between outlines, for a second part or a hole)';
  to.area = rings[0] as [number, number][];
  if (rings.length > 1) to.also = rings.slice(1) as [number, number][][];
  else delete to.also;
  delete to.boundary;
  return null;
}
const AREA_KEYS = ['area', 'area-colour', 'area-color', 'area-fill', 'label', 'label-at', 'label-style'];
const PRESENT_WANTS = '"present:" wants the line the screen shows in Present mode, in place of the card\'s words';
/** An orbit: line read: on or off, and which way round. "true", "false"
 *  (yes/no, on/off), then if wanted c or a (clockwise, anticlockwise); a
 *  way round alone is on. Clockwise: the camera going round the place
 *  clockwise, seen from above (its bearing growing). Null if it can't be read. */
export function readOrbit(v: string): { on: boolean; dir?: -1 } | null {
  const w = v.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const ON = ['true', 'yes', 'on'], OFF = ['false', 'no', 'off'];
  const CW = ['c', 'cw', 'clockwise'], ACW = ['a', 'acw', 'ccw', 'anticlockwise', 'anti-clockwise', 'counterclockwise'];
  let on: boolean | undefined, dir: 1 | -1 | undefined;
  for (const x of w) {
    if (on === undefined && dir === undefined && (ON.includes(x) || OFF.includes(x))) on = ON.includes(x);
    else if (dir === undefined && (CW.includes(x) || ACW.includes(x))) dir = CW.includes(x) ? 1 : -1;
    else return null;
  }
  if (on === undefined && dir === undefined) return null;
  return { on: on ?? true, ...(dir === -1 ? { dir: -1 as const } : {}) };
}
/** Whether the arrow keys take a closer look in turn (story: false leaves it to
 *  its row alone). */
export type Walked = { story?: boolean;
  /** Its photos and videos shown large, one by one, as steps of their own
   *  before the next card (lightbox: true). */
  lightbox?: boolean;
  /** A closer look that comes tucked into its dot on the map (tuck: true),
   *  its words opened from the dot. */
  tuck?: boolean };
/** What the documentation says of a part of the story: its heading there, and
 *  its Context and Relevance paragraphs, as HTML. */
export type DocWords = { name: string; context: string[]; relevance: string[] };
/** One step of the scroll: the page's words and what the map does. `map` is
 *  its layers (map-stack.ts reads them), null for the bare land, undefined to keep
 *  the one before. */
export type Step = View & Walked & {
  kind: 'act' | 'chapter' | 'section' | 'stop';
  /** Its anchor on the page (#s-1-1-2). */
  id: string;
  /** The line its heading is on in the story file, from 1. */
  line: number;
  /** What it tells: its ontology concept where the heading names one
   *  ({#1.1.2}), else a name made from its heading (a stop: its section's). */
  node: string;
  name: string;
  map?: string | null;
  /** A map still to come (map: coming <its name>): no map yet, and while it
   *  shows, the note over the map names what it's waiting for. */
  coming?: string;
  /** Its chart (chart:): a layer's id, or "yes" for the card's own map,
   *  then " in view" to count what's on screen rather than the study area.
   *  Chapters and sections only. */
  chart?: string;
  /** What its chart says for this card (chart-desc:), a line or two shown
   *  with the chart: **bold**, *italic* and links work. */
  chartDesc?: string;
  /** How to read its map (interpret:): a line or two under its words, headed
   *  "Interpret this layer", as HTML; left out, nothing is added. Chapters
   *  and sections only. */
  interpret?: string;
  /** Its years (years:): its map played through the years its layers have,
   *  "yes" for all of them, else the years named ("1985, 2005, 2022"). */
  years?: string;
  /** A panorama in place of the map (pano:): a post's 360 (its slug,
   *  <portal>/story/ with a site.md); the map flies to where it was taken and fades into it.
   *  Taken from the height the post's drone: line gives, or `height` metres
   *  above the ground where the story says. */
  pano?: { id: string; height?: number };
  /** Paragraphs, as HTML. */
  text: string[];
  /** What the screen shows of it in Present mode (present:), one line in
   *  place of its words, as HTML; left out, just its heading. */
  present?: string;
  /** Its narration (audio:), a sound file's address, played in the Read view. */
  audio?: string;
  /** What its narration says (narration:), where that isn't the card's own
   *  words: plain text, the captions follow it. */
  narration?: string;
  /** What it draws on (reference:, a line for each), as HTML; the page's
   *  Director box takes them a line apiece. */
  references?: string[];
  /** When each caption sentence starts in the clip, seconds (cues:, written
   *  by npm run narrate). */
  cues?: number[];
  /** How long its recording speaks, seconds (from its .vtt). */
  secs?: number;
  /** How long a card with no recording stays up, seconds (hold:). Its legend
   *  and years lines are timed to it, and the story moves on when it's up. */
  hold?: number;
  /** The quiet after its narration before the story moves on, seconds
   *  (pause:); left out, a second. */
  pause?: number;
  /** The second voice's caption timings, where there's a second recording. */
  cues2?: number[];
  /** Entries of its map's key picked out while it's narrated (legend:), each
   *  from one second of the recording to another. */
  legend?: { name: string; from: number; to: number; only?: true }[];
  /** Years its map is held at while it's narrated (years-at:), each from one
   *  second of the recording to another; between them the years go round. */
  yearsAt?: { year: number; from: number; to: number }[];
  /** Whole layers of its map shown only at set times while it's narrated
   *  (layers-at:), each at its own opacity if it says one (0 to 1). */
  layersAt?: { id: string; from: number; to: number; opacity?: number }[];
  /** Extra camera views (view-at:, a line for each), flown to as the narration
   *  reaches their seconds, or picked by hand. Not on a closer look. */
  views?: ViewAt[];
  /** Flown over in one smooth way, not one at a time (flyover: yes). */
  flyover?: true;
  /** Something to try on the map (action:), offered in Explore on Next. */
  action?: string;
  /** The documentation heading it tells, when the story names one (doc:). */
  doc?: string;
  /** The documentation's own words for it (not for a stop). */
  docs?: DocWords;
  /** Which act, chapter and section it's in, by index into the steps. A
   *  closer look's section is the card it belongs to: its section, or its
   *  chapter when it comes before the chapter's first section. */
  act: number;
  chapter: number;
  section: number;
  /** A closer look's pinned cards, in order. */
  pins?: Pinned[];
  /** A part's own colour (colour:), as a hex code; left out, it takes the
   *  next of yellow, moss and glacier in turn (shared/story/render.ts). */
  colour?: string;
};

/** The colours a part can be given by name (colour: moss), the site's own.
 *  Any hex code (#3572a8) works as well. */
export const PART_COLOUR_NAMES: Record<string, string> = { yellow: '#FDD205', moss: '#8FAD3D', glacier: '#8AC3C7', orange: '#F2A33A', white: '#efe7cf' };
/** A colour: line's value as a hex code, or null if it isn't one. */
export function partColour(v: string): string | null {
  const t = v.trim().toLowerCase();
  if (PART_COLOUR_NAMES[t]) return PART_COLOUR_NAMES[t];
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(t) ? t : null;
}
/** A closer look's pinned card (#####): its own words on its own spot, seen
 *  one at a time from the closer look's camera; and if it has one, its own
 *  map (map:, as a card's; left out, its closer look's). */
export type Pinned = Area & { name: string; line: number; pin?: [number, number]; map?: string | null; tuck?: boolean; text: string[]; present?: string };
/** Something wrong in the file, and the line it's on, from 1. */
export type Problem = { line: number; message: string };

/** A paragraph's HTML as plain words: tags out, esc() undone, for text that
 *  is escaped again where it's used (a page's description, a card's blurb). */
export const plainText = (html: string) =>
  html.replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e]!);
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** A link's address that's safe to follow: the web, mail, a phone, or a
 *  path on the site. Not javascript: or data:, which a story file could use
 *  to run script. The address has already been through esc(). */
const safeHref = (url: string) => {
  // Control characters taken out first, as a browser does before reading it.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.replace(/&amp;/g, '&').replace(/[\u0000-\u001f\u007f]/g, ''));
  return !scheme || ['http', 'https', 'mailto', 'tel'].includes(scheme[1].toLowerCase());
};
/** The few bits of markdown the story uses, in a paragraph already escaped. */
export const inline = (s: string) =>
  esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text: string, url: string) => (safeHref(url) ? `<a href="${url}">${text}</a>` : text))
    .replace(/\(\((.+?)\)\)/g, '<span class="caption">$1</span>')
    // <Freshwater>: a legend entry, as a small coloured box. The page fills in its colour from the card's map (shared/story/tags.ts), or puts the words back as typed if no layer there has one.
    .replace(/&lt;([A-Za-z](?:(?:(?!&[lg]t;)[^\n<]){0,58}[^\s<])?)&gt;/g, '<span class="lg-tag" data-tag="$1">$1</span>');

/** A caption, ((in double brackets)), on a line of its own: under the photo
 *  or video just before it (and with it in the lightbox), or else a small
 *  line of its own. In the middle of a sentence, the words in small type. */
const CAPTION = /^\(\((.+)\)\)$/;
const captioned = (fig: string, cap: string) =>
  fig.lastIndexOf('<figcaption>') > fig.lastIndexOf('<figure')
    ? fig.replace(/<figcaption>(?!.*<figcaption>)/, `<figcaption><span class="caption">${cap}</span>`)
    : fig.replace(/<\/figure>$/, `<figcaption><span class="caption">${cap}</span></figcaption></figure>`);

/** A photo or video in a card's words: a paragraph of its own written as a
 *  markdown image, ![what it shows](file "credit"). A file named alone is in
 *  the story's media folder (`media`, <portal>/media/stories/<story>/); a path
 *  from / or a web address is used as it is. An .mp4, .webm, .mov or .m4v is
 *  a video, shown 16:9 with no controls, playing by itself (muted, on a loop)
 *  while its card or closer look is open, a click pausing it; anything else a
 *  photo, which
 *  opens larger when clicked. */
export const MEDIA = /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)/g;
export const VIDEO = /\.(mp4|webm|mov|m4v)([?#]|$)/i;
export function mediaOf(p: string, base = ''): string | null {
  if (!p.replace(MEDIA, '').trim() && p.trim()) {
    return [...p.matchAll(MEDIA)]
      .map(([, alt, src, credit]) => {
        const url = esc(/^(https?:)?\/\//.test(src) || src.startsWith('/') ? src : `${base}${src}`);
        const cap = credit ? `<figcaption>${inline(credit)}</figcaption>` : '';
        return VIDEO.test(src)
          ? `<figure class="media media-video"><video src="${url}" muted loop playsinline preload="none"${alt ? ` aria-label="${esc(alt)}"` : ''}></video>${cap}</figure>`
          : `<figure class="media media-photo"><button type="button" class="media-zoom" aria-label="Show larger${alt ? `: ${esc(alt)}` : ''}"><img src="${url}" alt="${esc(alt)}" loading="lazy" /></button>${cap}</figure>`;
      })
      .join('');
  }
  return null;
}
/** The story's closing: a last part named {#END} (# Thanks for exploring
 *  {#END}), the screen at its end that hands the reader on. Its heading, its
 *  paragraphs, and a list of links, each a card: - [Title](link) words. */
export type Closing = { title: string; text: string[]; ways: { title: string; link: string; text: string }[] };
const END = /^#\s+(.+?)\s*\{#END\}\s*$/;
export function readClosing(text: string): Closing | null {
  text = text.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  const lines = text.split('\n');
  const at = lines.findIndex((l) => END.test(l));
  if (at < 0) return null;
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => /^#{1,5}\s/.test(l));
  const body = (end < 0 ? rest : rest.slice(0, end)).join('\n');
  const ways: Closing['ways'] = [];
  const text2: string[] = [];
  for (const p of body.split(/\n\s*\n/)) {
    const items = p.split('\n').filter((l) => l.trim());
    if (!items.length) continue;
    if (items.every((l) => /^[-*]\s/.test(l.trim()))) {
      for (const l of items) {
        const m = l.trim().match(/^[-*]\s+\[([^\]]+)\]\(([^)\s]+)\)\s*(.*)$/);
        if (m && safeHref(m[2])) ways.push({ title: m[1], link: m[2], text: m[3] });
      }
    } else text2.push(inline(items.join(' ').replace(/\s+/g, ' ').trim()));
  }
  return { title: lines[at].match(END)![1], text: text2, ways };
}
/** The closing's lines blanked (line count kept), so it isn't read as a part. */
function unclosed(text: string): string {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => END.test(l));
  if (at < 0) return text;
  for (let k = at; k < lines.length && (k === at || !/^#{1,5}\s/.test(lines[k])); k++) lines[k] = '';
  return lines.join('\n');
}
/** The cards that say display: false, and all under them, left out: their
 *  lines blanked (the line count kept, so problems give the line in the
 *  file), as if they weren't written. Kept in the file to come back to. */
function undisplayed(text: string): string {
  const lines = text.split('\n');
  let hideLevel = 0;
  for (let k = 0; k < lines.length; k++) {
    const h = lines[k].match(/^(#{1,5})\s/);
    if (h && hideLevel && h[1].length <= hideLevel) hideLevel = 0;
    if (h && !hideLevel) {
      // Its settings: straight under it, up to the first words.
      for (let j = k + 1; j < lines.length && !/^#{1,5}\s/.test(lines[j]); j++) {
        if (/^display:\s*(false|no|off)\s*$/i.test(lines[j])) { hideLevel = h[1].length; break; }
        if (lines[j].trim() && !/^[a-z-]+:/.test(lines[j])) break;
      }
    }
    if (hideLevel) lines[k] = '';
  }
  return lines.join('\n');
}

/** A card's "Interpret this layer" box (interpret:), under its words: nothing if it has none. */
export const interpretBox = (s: { interpret?: string }) =>
  s.interpret ? `<div class="interpret"><h4>Interpret this layer</h4><p>${s.interpret}</p></div>` : '';
/** A card's paragraphs as HTML: each in a <p>, a photo or video as it is. */
export const paras = (text: string[]) => text.map((p) => (p.startsWith('<figure') || p.startsWith('<p ') ? p : `<p>${p}</p>`)).join('');

const KIND = ['', 'act', 'chapter', 'section', 'stop'] as const;
export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The story in `text` as steps, and anything wrong with it. With `known`,
 *  every heading but a closer look must name a concept it knows ({#1.1.2},
 *  {#ROOT} for the Introduction), as Home's do; without, the numbers are
 *  optional and a heading without one tells a name made from its words.
 *  A line in error is left out and the rest read on. */
export function parseStory(text: string, known?: (id: string) => boolean, opts: { media?: string } = {}): { steps: Step[]; problems: Problem[] } {
  // Windows line endings as plain ones: a \r left on each line would stop
  // every setting being read (they'd show as words in the card).
  text = text.replace(/\r\n?/g, '\n');
  // The notes in <!-- --> left out, but their lines kept, so problems give
  // the line in the file.
  text = text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ''));
  text = unclosed(undisplayed(text));
  const steps: Step[] = [];
  const problems: Problem[] = [];
  const used = new Set<string>();
  let act = -1, chapter = -1, section = -1;
  let body: string[] = [];
  let inBody = false;
  /** The pinned card being read, if one is: its words go to it, not its closer look. */
  let pinned: Pinned | null = null;
  const flush = () => {
    const s = pinned ?? steps.at(-1);
    // A blank line starts a new paragraph; a single line break is kept as one
    // (a writer who breaks a line means it, as in a poem or a list of names).
    // A caption line goes under the photo or video before it, in its
    // paragraph or the one before; one with none above is a small line.
    if (s) {
      const out: string[] = [];
      for (const p of body.join('\n').split(/\n\s*\n/)) {
        const lines: string[] = [];
        for (const l of p.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
          const cap = l.match(CAPTION);
          const fig = lines.length ? lines.at(-1)! : out.at(-1);
          if (cap && fig?.startsWith('<figure') && fig.endsWith('</figure>') && !fig.includes('class="caption"')) {
            if (lines.length) lines[lines.length - 1] = captioned(fig, inline(cap[1]));
            else out[out.length - 1] = captioned(fig, inline(cap[1]));
          } else if (cap) lines.push(`<p class="caption">${inline(cap[1])}</p>`);
          else lines.push(mediaOf(l, opts.media) ?? inline(l));
        }
        if (!lines.length) continue;
        // Photos, videos and caption lines stand alone; words between them
        // are a paragraph, a single break kept as a <br>.
        let words: string[] = [];
        const end = () => { if (words.length) out.push(words.join('<br>')); words = []; };
        for (const l of lines) {
          if (l.startsWith('<figure') || l.startsWith('<p ')) { end(); out.push(l); }
          else words.push(l);
        }
        end();
      }
      s.text = out;
    }
    if (pinned && !pinned.pin && !pinned.area && !pinned.boundary) problems.push({ line: pinned.line, message: `"${pinned.name}" is a pinned card (#####): it wants a "pin:" line (or an "area:")` });
    body = [];
    pinned = null;
  };
  for (const [n, line] of text.split('\n').entries()) {
    const problem = (message: string) => problems.push({ line: n + 1, message });
    // A pinned card: under a closer look, its own spot and words.
    const p = line.match(/^#####\s+(.*?)\s*$/);
    if (p) {
      const look = steps.at(-1);
      if (look?.kind !== 'stop') {
        problem(`"${p[1]}" is a pinned card (#####): it goes under a closer look (####)`);
        continue;
      }
      flush();
      (look.pins ??= []).push((pinned = { name: p[1], line: n + 1, text: [] }));
      inBody = false;
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*?)\s*(?:\{#([\d.]+|ROOT)\})?\s*$/);
    if (h) {
      const kind = KIND[h[1].length] as Step['kind'];
      // A closer look belongs to the card above it: a section, or a chapter
      // before its first section. Not a part, nor the Introduction's chapters,
      // which all share one concept (ROOT) and so one list of closer looks.
      const card = section >= 0 ? section : chapter;
      if (kind === 'stop' && card < 0) {
        problem(`"${h[2]}" is a closer look (####): it goes under a chapter (##) or a section (###)`);
        continue;
      }
      if (kind === 'stop' && steps[card].node === 'ROOT') {
        problem(`"${h[2]}": the Introduction's chapters can't have closer looks`);
        continue;
      }
      let node = h[3] ?? (kind === 'stop' ? steps[card].node : undefined);
      if (known && !node) {
        problem(`"${h[2]}" needs its ontology number, like {#1.1.2}`);
        continue;
      }
      if (known && !known(node!)) {
        problem(`the ontology has no concept ${node}`);
        continue;
      }
      node ??= kind === 'stop' ? `look-${slug(h[2])}` : slug(h[2]) || `step-${n + 1}`;
      flush();
      const i = steps.length;
      if (kind === 'act') (act = i), (chapter = -1), (section = -1);
      if (kind === 'chapter') (chapter = i), (section = -1);
      if (kind === 'section') section = i;
      const own = kind === 'stop' ? card : section;
      // The Introduction's chapters all tell the ontology's root: named by title.
      let id = `s-${kind === 'stop' ? `${node}-${slug(h[2])}` : node === 'ROOT' ? slug(h[2]) : node}`.replace(/\./g, '-');
      while (used.has(id)) id += '-2';
      used.add(id);
      steps.push({ kind, id, node, line: n + 1, name: h[2], text: [], act, chapter, section: own });
      inBody = false;
      continue;
    }
    const s = steps.at(-1);
    const set = !inBody && s && line.match(/^(map|chart-desc|chart|interpret|years-at|years|layers-at|view-at|view-pin|view-card|view-photo|view-size|flyover|at|pitch|bearing|doc|pin|orbit|centre|center|colour|color|story|lightbox|tuck|area|area-colour|area-color|area-fill|label|label-at|label-style|display|pano|present|audio|action|narration|reference|cues|legend|hold|pause):\s*(.*)$/);
    if (set && pinned) {
      const [, key, v] = set;
      const pin = v.split(',').map(Number);
      if (key === 'present') {
        if (!v.trim()) problem(PRESENT_WANTS);
        else pinned.present = inline(v.trim());
      } else if (key === 'map') {
        const m = mapLine(v, pinned.map);
        if (m === false) problem(MAP_WANTS);
        else pinned.map = m;
      } else if (key === 'tuck') {
        const o = v.trim().toLowerCase();
        if (!['true', 'false', 'yes', 'no', 'on', 'off'].includes(o)) problem('"tuck:" wants true or false');
        else pinned.tuck = ['yes', 'on', 'true'].includes(o);
      } else if (AREA_KEYS.includes(key)) {
        const wrong = areaSetting(pinned, key, v);
        if (wrong) problem(wrong);
      } else if (key !== 'pin') problem(`"${key}:" doesn't go on a pinned card: it shares its closer look's view, and takes just "pin:" or "area:" (with "label:"), "map:", "tuck:" and "present:"`);
      else if (pin.length !== 2 || pin.some(isNaN)) problem('"pin:" wants longitude, latitude');
      else pinned.pin = pin as [number, number];
      continue;
    }
    if (set) {
      const [, key, v] = set;
      if (key === 'present') {
        if (!v.trim()) problem(PRESENT_WANTS);
        else s.present = inline(v.trim());
      } else if (key === 'audio') {
        // A sound file read in the Read view (shared/story/read-view.ts): one
        // named alone is in the story's folder, as a photo is.
        const f = v.trim();
        if (!/\.(mp3|m4a|aac|ogg|oga|opus|wav)([?#]|$)/i.test(f)) problem('"audio:" wants a sound file: .mp3, .m4a, .ogg, .opus or .wav');
        else s.audio = /^(https?:)?\/\//.test(f) || f.startsWith('/') ? f : `${opts.media ?? ''}${f}`;
      } else if (key === 'narration' || key === 'cues') {
        // A blank narration: is one still to be written: the card's own words
        // are read, as with no line at all.
        if (!v.trim()) {
          if (key === 'cues') problem('"cues:" is empty: leave the line out instead');
        } else if (key === 'narration') s.narration = v.trim().replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<([^<>]+)>/g, '$1').replace(/[*_`]/g, '');
        else {
          const cues = v.trim().split(/[\s,]+/).map(Number);
          if (cues.some((c) => !Number.isFinite(c) || c < 0)) problem('"cues:" wants seconds, as npm run narrate writes them');
          else s.cues = cues;
        }
      } else if (key === 'reference') {
        // One source a line, the line repeated for more; shown where the story's page chooses.
        if (!v.trim()) problem('"reference:" is empty: leave the line out instead');
        else (s.references ??= []).push(inline(v.trim().replace(/(^|\s)(https?:\/\/[^\s)]+?)([.,;]?)(?=\s|$)/g, '$1[$2]($2)$3'))); // a bare address is a link too
      } else if (key === 'legend') {
        // "Moderate 3-8, High 8-12": each entry, from and to, in whole seconds
        // (commas if wanted; a plain hyphen between the seconds), then `only`
        // to have its layer hidden the rest of the time.
        const each = /\s*(.+?)\s+(\d+)\s*-\s*(\d+)(\s+only(?=\s|,|$))?(?:\s*,|\s+|$)/gy;
        const found = [...v.trim().matchAll(each)];
        if (!found.length || found.reduce((n, m) => n + m[0].length, 0) !== v.trim().length || found.some((m) => Number(m[3]) <= Number(m[2]))) {
          problem('"legend:" wants a key entry and its seconds, from and to, like: legend: Moderate 3-8, High 8-12');
        } else (s.legend ??= []).push(...found.map((m) => ({ name: m[1], from: Number(m[2]), to: Number(m[3]), ...(m[4] ? { only: true as const } : {}) })));
      } else if (key === 'hold') {
        // Whole seconds a card with no recording is shown for.
        const n = Number(v.trim());
        if (s.kind === 'stop') problem('"hold:" goes on a card, not a closer look');
        else if (!/^\d+$/.test(v.trim()) || n < 1 || n > 600) problem('"hold:" wants whole seconds, from 1 to 600, like: hold: 12');
        else s.hold = n;
      } else if (key === 'pause') {
        const n = Number(v.trim());
        if (s.kind === 'stop') problem('"pause:" goes on a card, not a closer look');
        else if (!/^\d+$/.test(v.trim()) || n > 60) problem('"pause:" wants whole seconds, from 0 to 60, like: pause: 4');
        else s.pause = n;
      } else if (key === 'years-at') {
        // "1995 3-8, 2022 8-12": each year, from and to, in whole seconds.
        const each = /\s*(\d{4})\s+(\d+)\s*-\s*(\d+)(?:\s*,|\s+|$)/gy;
        const found = [...v.trim().matchAll(each)];
        if (!found.length || found.reduce((n, m) => n + m[0].length, 0) !== v.trim().length || found.some((m) => Number(m[3]) <= Number(m[2]))) {
          problem('"years-at:" wants a year and its seconds, from and to, like: years-at: 1995 3-8, 2022 8-12');
        } else (s.yearsAt ??= []).push(...found.map((m) => ({ year: Number(m[1]), from: Number(m[2]), to: Number(m[3]) })));
      } else if (key === 'layers-at') {
        // "habitat-cores 8-20@0.5": a layer of the card's map, from and to, and how solid.
        const each = /\s*([^\s,@]+)\s+(\d+)\s*-\s*(\d+)(?:\s*@\s*(\d*\.?\d+))?(?:\s*,|\s+|$)/gy;
        const found = [...v.trim().matchAll(each)];
        if (!found.length || found.reduce((n, m) => n + m[0].length, 0) !== v.trim().length || found.some((m) => Number(m[3]) <= Number(m[2]) || Number(m[4] ?? 1) > 1)) {
          problem('"layers-at:" wants a layer of its map and its seconds, from and to, then if wanted @ and an opacity from 0 to 1, like: layers-at: human-footprint 8-20@0.5');
        } else (s.layersAt ??= []).push(...found.map((m) => ({ id: m[1], from: Number(m[2]), to: Number(m[3]), ...(m[4] ? { opacity: Number(m[4]) } : {}) })));
      } else if (key === 'view-pin' || key === 'view-card' || key === 'view-photo' || key === 'view-size') {
        const view = s.views?.at(-1);
        if (!view) problem(`"${key}:" goes under a "view-at:" line: it's what that view shows`);
        else if (key === 'view-card') view.card = inline(v.trim());
        else if (key === 'view-photo') view.photo = /^(https?:)?\/\//.test(v.trim()) || v.trim().startsWith('/') ? v.trim() : `${opts.media ?? ''}${v.trim()}`;
        else if (!addExtra(view, key, v.trim())) problem(key === 'view-size' ? '"view-size:" wants large or normal: how big the view\'s photo is' : '"view-pin:" wants a longitude and latitude, like: view-pin: -123.15, 49.7');
      } else if (key === 'view-at') {
        const view = readViewAt(v);
        if (s.kind === 'stop') problem('"view-at:" goes on a part, chapter or section, not a closer look');
        else if (!view) problem(VIEW_AT_WANTS);
        else (s.views ??= []).push(view);
      } else if (key === 'flyover') {
        const o = v.trim().toLowerCase();
        if (!['true', 'false', 'yes', 'no', 'on', 'off'].includes(o)) problem('"flyover:" wants yes or no');
        else if (s.kind === 'stop') problem('"flyover:" goes on a part, chapter or section, not a closer look');
        else if (['yes', 'on', 'true'].includes(o)) s.flyover = true;
      } else if (key === 'action') {
        // Asked of the reader in Explore as they press Next (story-page.ts).
        if (s.kind === 'stop') problem('"action:" goes on a part, chapter or section, not a closer look');
        else if (!v.trim()) problem('"action:" wants a line asking the reader to try something on the map');
        else s.action = inline(v.trim());
      } else if (key === 'display') {
        // Shown (true, as when left out); display: false was left out above.
        if (!['true', 'false', 'yes', 'no', 'on', 'off'].includes(v.trim().toLowerCase())) problem('"display:" wants true or false');
      } else if (key === 'interpret') {
        if (s.kind !== 'chapter' && s.kind !== 'section') problem('"interpret:" goes on a chapter (##) or a section (###)');
        else if (!v.trim()) problem('"interpret:" wants a line or two saying how to read the map here');
        else s.interpret = inline(v.trim());
      } else if (key === 'chart-desc') {
        if (s.kind !== 'chapter' && s.kind !== 'section') problem('"chart-desc:" goes on a chapter (##) or a section (###), with its "chart:"');
        else if (!v.trim()) problem('"chart-desc:" wants a line saying what the chart shows here');
        else s.chartDesc = v.trim();
      } else if (key === 'chart') {
        const c = v.trim().match(/^([\w-]+)(\s+in\s+view)?$/i);
        if (s.kind !== 'chapter' && s.kind !== 'section') problem('"chart:" goes on a chapter (##) or a section (###)');
        else if (!c) problem('"chart:" wants a layer id (or yes, for the card\'s map), then if wanted "in view"');
        else s.chart = `${c[1]}${c[2] ? ' in view' : ''}`;
      } else if (key === 'years') {
        const y = v.trim().toLowerCase();
        if (y === 'yes' || y === 'all') s.years = 'yes';
        else if (/^\d{4}(\s*,\s*\d{4})*$/.test(y)) s.years = y.split(',').map((x) => x.trim()).join(',');
        else problem('"years:" wants yes (every year its map has) or years, like 1985, 2005, 2022');
      } else if (key === 'map' && /^coming\b/i.test(v.trim())) {
        // A map that isn't here yet: bare land, and its name on the note.
        s.map = null;
        s.coming = v.trim().replace(/^coming\s*/i, '').replace(/[_]+/g, ' ').replace(/\s*;\s*/g, ', ').trim() || 'its data';
      } else if (key === 'map') {
        const m = mapLine(v, s.map);
        if (m === false) problem(MAP_WANTS);
        else s.map = m;
      } else if (key === 'doc') s.doc = v.trim();
      else if (key === 'colour' || key === 'color') {
        const c = partColour(v);
        if (s.kind !== 'act') problem('"colour:" goes on a part (#)');
        else if (!c) problem(`"colour:" wants ${Object.keys(PART_COLOUR_NAMES).join(', ')} or a hex code like #3572a8`);
        else s.colour = c;
      }
      else if (key === 'at') {
        const at = v.split(',').map(Number);
        if (at.length !== 3 || at.some(isNaN)) problem('"at:" wants longitude, latitude, zoom');
        else s.at = at as [number, number, number];
      } else if (key === 'pano') {
        const [id, h] = v.trim().split(/\s+/);
        const height = h === undefined ? undefined : Number(h);
        if (!id || (height !== undefined && !(height >= 0))) problem('"pano:" wants a post\'s name (a story with a site.md), then if wanted the height it was taken from, in metres above the ground');
        else s.pano = { id, ...(height !== undefined ? { height } : {}) };
      } else if (key === 'orbit') {
        const o = readOrbit(v);
        if (!o) problem('"orbit:" wants true or false, and if it turns, c or a for clockwise or anticlockwise (orbit: true a)');
        else (s.orbit = o.on), o.dir && (s.orbitDir = o.dir);
      } else if (key === 'story' || key === 'centre' || key === 'center' || key === 'lightbox' || key === 'tuck') {
        const o = v.trim().toLowerCase();
        // true or false (yes and no read the same, as older files have them).
        if (!['true', 'false', 'yes', 'no', 'on', 'off'].includes(o)) problem(`"${key}:" wants true or false`);
        else if (key === 'story' && s.kind !== 'stop') problem('"story:" is for a closer look (####)');
        else if (key === 'tuck' && s.kind !== 'stop') problem('"tuck:" is for a closer look (####) or a pinned card (#####)');
        else s[key === 'center' ? 'centre' : (key as 'story' | 'centre' | 'lightbox' | 'tuck')] = ['yes', 'on', 'true'].includes(o);
      } else if (key === 'pin') {
        const pin = v.split(',').map(Number);
        if (pin.length !== 2 || pin.some(isNaN)) problem('"pin:" wants longitude, latitude');
        else s.pin = pin as [number, number];
      } else if (AREA_KEYS.includes(key)) {
        const wrong = areaSetting(s, key, v);
        if (wrong) problem(wrong);
      } else {
        // Tilt and turn: numbers, or the camera is given NaN. A tilt past
        // what the map allows (85) is held to it.
        const n = v.trim() === '' ? NaN : Number(v);
        if (isNaN(n)) problem(`"${key}:" wants a number of degrees`);
        else s[key as 'pitch' | 'bearing'] = key === 'pitch' ? Math.max(0, Math.min(85, n)) : n;
      }
      continue;
    }
    if (line.trim()) inBody = true;
    body.push(line);
  }
  flush();
  return { steps, problems };
}

/** A story's name, from a `title:` line above its first heading, if it has
 *  one (the director writes it there when the story is downloaded). */
export function storyTitle(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return top.match(/^title:\s*(.+?)\s*$/m)?.[1] ?? null;
}

/** The story with its name in a `title:` line at the top: the one it has
 *  replaced, or a new one put first. */
export function withTitle(text: string, name: string) {
  const line = `title: ${name}`;
  if (storyTitle(text) !== null) return text.replace(/^title:.*$/m, () => line); // a function, so a $ in the title is kept as it is
  return `${line}\n\n${text}`;
}

/** Whether a story is on the list of stories: yes, unless a `listed: no` line
 *  above its first heading says otherwise. */
export function storyListed(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return !/^listed:\s*(no|false|off)\s*$/im.test(top);
}
/** The words a story's welcome page gives under its name: the `intro:` lines
 *  above its first heading, a paragraph each, as written. */
export function storyIntro(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return [...top.matchAll(/^intro:[ \t]*(.*?)[ \t\r]*$/gm)].map((m) => m[1]).filter(Boolean);
}
/** The same, ready for the page: bold, italics and links as in a card. */
export const storyIntroHtml = (text: string) => storyIntro(text).map((p) => inline(p));
/** The story with its welcome page's words set, a line of `value` to a
 *  paragraph; blank takes them out. */
export function withIntro(text: string, value: string) {
  // Headings inside comments (the notes at the top) aren't the story's.
  const hidden = text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
  const at = hidden.search(/^#{1,4}\s/m);
  const end = at < 0 ? text.length : at;
  const top = text.slice(0, end).replace(/^intro:[^\n]*\n(\r?\n)?/gm, '');
  const lines = value.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return `${top}${lines.length ? `${lines.map((l) => `intro: ${l}`).join('\n')}\n\n` : ''}${text.slice(end)}`;
}

/** The lines above the first heading that the welcome credits people by. */
export type CreditKey = 'written-by' | 'narrated-by' | 'narrated-by-2';
/** Who a credit line names; blank without one. */
export function storyCredit(text: string, key: CreditKey) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return top.match(new RegExp(`^${key}:[ \\t]*(.*?)[ \\t\\r]*$`, 'm'))?.[1] ?? '';
}
/** The story with that credit set, or (blank) taken out. */
export const withCredit = (text: string, key: CreditKey, name: string) => withTop(text, key, name.replace(/\s+/g, ' ').trim() || null);

/** The theme a story is listed under (a `category:` line above its first
 *  heading); none without one. */
export function storyCategory(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return top.match(/^category:[ \t]*(.*?)[ \t]*$/m)?.[1] || undefined;
}
/** The story with a line above its first heading (`key: value`) set, or (null)
 *  taken out: changed where it stands, else put just above the first heading. */
function withTop(text: string, key: string, value: string | null) {
  // Headings inside comments (the notes at the top) aren't the story's.
  const hidden = text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
  const at = hidden.search(/^#{1,4}\s/m);
  const end = at < 0 ? text.length : at;
  let top = text.slice(0, end);
  const own = new RegExp(`^${key}:[^\\n]*(\\n|$)`, 'm');
  if (value !== null && own.test(top)) return `${top.replace(own, (_, nl) => `${key}: ${value}${nl}`)}${text.slice(end)}`;
  top = top.replace(new RegExp(`^${key}:[^\\n]*\\n(\\n)?`, 'm'), '');
  return `${top}${value === null ? '' : `${key}: ${value}\n\n`}${text.slice(end)}`;
}
/** Where a story asks to be pinned (a `pin:` line above its first heading:
 *  longitude, latitude), as written; blank without one. */
export function storyPinLine(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return top.match(/^pin:[ \t]*(.*?)[ \t\r]*$/m)?.[1] ?? '';
}
/** The story pinned there, or (null) its pin taken out. */
export const withPinLine = (text: string, value: string | null) => withTop(text, 'pin', value);

/** A place typed or pasted, as a pin: line has it. Maps give latitude first,
 *  which is turned round where it can only be that. Null if it isn't a place. */
export function readPlace(v: string) {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(v);
  if (!m) return null;
  let [lng, lat] = [Number(m[1]), Number(m[2])];
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) [lng, lat] = [lat, lng];
  return Math.abs(lng) <= 180 && Math.abs(lat) <= 90 ? `${lng}, ${lat}` : null;
}

/** The picture a story is shown by on the list of stories (a `cover:` line above
 *  its first heading, the file's name); none without one. */
export function storyCover(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return top.match(/^cover:[ \t]*(\S+)[ \t]*$/m)?.[1] || undefined;
}
/** The story with its cover picture named, or (null) none. */
export const withCover = (text: string, file: string | null) => withTop(text, 'cover', file);
/** The story on the list of stories, or off it (`listed: no`). */
export const withListed = (text: string, on: boolean) => withTop(text, 'listed', on ? null : 'no');
/** The story under a theme on the list of stories, or (blank) none. */
export const withCategory = (text: string, name: string) => withTop(text, 'category', name.replace(/\s+/g, ' ').trim() || null);

/** The words a draft story carries (portal/HomePage.astro). */
export const DRAFT_MARK = 'DRAFT STORY - THIS IS NOT FINAL CONTENT';

/** Whether a story is marked as a draft, by a `draft: yes` line above its
 *  first heading. */
export function storyDraft(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return /^draft:\s*(yes|true|on)\s*$/im.test(top);
}

/** The story marked as a draft, or not: its `draft:` line added just above the
 *  first heading, or taken out. */
export function withDraft(text: string, on: boolean) {
  // Headings inside comments (the notes at the top) aren't the story's.
  const hidden = text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
  const at = hidden.search(/^#{1,4}\s/m);
  const end = at < 0 ? text.length : at;
  const top = text.slice(0, end).replace(/^draft:.*\n(\n)?/gm, '');
  return `${top}${on ? 'draft: yes\n\n' : ''}${text.slice(end)}`;
}
