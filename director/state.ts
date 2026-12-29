// In short: What the Story Director shares across its parts: what the page was
// built with (the site's stories, layers and colour schemes), keeping things
// in this browser, a new story to start from, and a few small helpers.

import { DRAFT_KEY, type Draft } from '../shared/story/preview';
import type { Level } from '../shared/lib/reader';

export type Layer = { id: string; name: string; chapter: string; years: number[]; outline?: true; colour?: string; about?: string;
  /** Its key, lowest class first: what a <legend tag> in a card's words can name. */
  legend?: { colour: string; label: string }[] };
/** A town or landmark from the portal's places.json, for the AI prompt's list. */
export type Place = { name: string; kind: string; lon: number; lat: number };
export type Scheme = { id: string; name: string; set: boolean; look: string };
export type Config = {
  hasHome: boolean;
  /** `levels`: the story as written for each level of reader that has its own file. */
  stories: { name: string; file: string; text: string; kind: string; levels?: Partial<Record<Level, string>> }[];
  preview: string;
  layers: Layer[];
  /** The portal's towns and landmarks, for the AI prompt to place views and pins by. */
  places: Place[];
  /** The posts with a 360 photo, for a card to show in place of its map (pano:). */
  panos?: { id: string; name: string }[];
  /** The portal's sites, their site.md settings as written (./site.ts), and the site's base URL. */
  sites: import('./site').PortalSite[];
  base: string;
  schemes: Scheme[];
  portalDir: string;
  viewer: string;
  /** The story planning template (a Word file), for writing a story away from the director. */
  template: string;
  /** The template as a Google Doc, to make a copy of. */
  templateDoc: string;
  /** Under npm run dev only: where Save to portal sends the story (shared/tools/dev-director.mjs). */
  /** The front page (home/landing.md) and the words before Part 1 (home/intro-story-view.md), as the portal has them. */
  landing?: string;
  intro?: string;
  /** The file they're kept in (home/intro-story-view.md, or intro.md). */
  introFile?: string;
  devSave?: string;
  /** Under npm run dev only: the portal's stories.md, '' if it has none. */
  storiesPage?: string;
  /** Under npm run dev only: narration clips' status and making (the same file). */
  devNarrate?: string;
  /** The portal's pronunciations.txt: how the narration voice says its words. */
  pronunciations?: string;
  /** The ontology's story arcs, in a portal with one: each concept's name,
   *  and what threatens it and what protects it, by concept id. */
  arcs?: { names: Record<string, string>; press: Record<string, string[]>; help: Record<string, string[]> };
};

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Kept in this browser: read back as it was, or `d` if it can't be. */
export const store = {
  get: <T,>(k: string, d: T): T => {
    try {
      return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d;
    } catch {
      return d;
    }
  },
  set: (k: string, v: unknown) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};
/** The earlier versions of the story, kept in this browser. */
export const VERSIONS = 'ecoscapes-director-versions';
export const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const day = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** The whole region from straight above, framed in the middle of the page. */
export const REGION = { at: '-123.06, 50.114, 7.5', pitch: '0', bearing: '0' };

/** A new story: an opening card, then one of each kind of card under a
 *  part, its section's map one the site has, with a second view to show. */
export function starter(layers: Layer[]) {
  const map = (layers.find((l) => l.id === 'composite-habitat-cores') ?? layers.find((l) => !l.outline))?.id;
  return `# Welcome {#ROOT}

A few words to welcome readers before the story starts.

# The First Part

What this part of the story is about.

## A Chapter

What this chapter covers.

### A Section
${map ? `map: ${map}\n` : ''}at: -123.15, 49.75, 10.5
pitch: 45
bearing: 0
view-at: - | -123.13, 49.70, 12.5 | 55 | 20 | A Place to Point At
view-pin: -123.13, 49.70
view-card: A view can show a pin and a few words.

One idea, with its own map.
`;
}

/** A view as words: how close, how tilted, which way it faces. */
export function viewWords(at?: string, pitch?: string, bearing?: string) {
  const z = Number(at?.split(',')[2]);
  const p = Number(pitch), b = Number(bearing);
  const near = isNaN(z) ? '' : z < 8.5 ? 'the whole region' : z < 10.5 ? 'a wide view' : z < 12.5 ? 'a valley or two' : 'up close';
  const tilt = pitch === undefined || isNaN(p) ? '' : p < 8 ? 'from straight above' : p < 35 ? 'tilted a little' : p < 55 ? 'tilted' : 'low and tilted';
  const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const face = bearing === undefined || isNaN(b) ? '' : `facing ${dirs[Math.round((((b % 360) + 360) % 360) / 45) % 8]}`;
  return [near, tilt, face].filter(Boolean).join(', ');
}

/** A prompt for an AI assistant (ChatGPT, Claude, Gemini…) to shape someone's
 *  own content into a story the Director can open: what EcoScapes is, the
 *  cards and how they nest, the file format and what's left to the writer
 *  (the maps and views). Given the site's maps and places, it also lists
 *  them (each map's id, name, years and a line about it; each place's
 *  position) and lets the assistant write the map:, years:, view and pin:
 *  lines itself, as a first guess for the writer to check. Without them,
 *  it asks for the maps' names, if the writer wants map ideas. */
export function aiPrompt(site?: { layers: Layer[]; places: Place[] }) {
  const lists = site && site.layers.length > 0;
  const intro = lists
    ? "I'll give you the content. Your job is to shape it into the story format below, so I can paste it straight into the EcoScapes Story Director. My site's maps and places are listed at the end, so you can pick a map and a rough camera view for each card too. I'll check them and frame the views properly in the Director."
    : "I'll give you the content. Your job is to shape it into the story format below, so I can paste it straight into the EcoScapes Story Director. I'll add the maps and camera views myself afterwards.";
  const maps = lists
    ? "The maps and places on my site are listed at the end of this prompt. Only use maps from that list, by their ids, and take positions from the places list."
    : "You can also ask whether I have a list of the maps on my site. That's optional, but if I give you one, use those names when you suggest maps.";
  const settings = lists
    ? `- Straight under a heading, before its text, you can add these lines, one per line:
  - \`map: <id>\`: the card's map, by its id from the list. Add a second \`map:\` line to lay one map over another (an outline over a map, say). For a map with years, a year after the id shows that year (\`map: landcover 2024\`).
  - \`years: 1985, 2024\`: plays the card's map through those years, which must be years the list gives that map.
  - \`at: <longitude>, <latitude>, <zoom>\`: where the camera looks. Zoom 8 is the whole region, 10 a wide view, 11 to 12 a valley or two, 13 up close.
  - \`pitch:\` how far the camera tilts, from 0 (straight down) to 75 (low, looking across). Around 40 to 60 shows the mountains best.
  - \`bearing:\` the way the camera faces, in degrees: 0 north, 90 east, 180 south, -90 west.
  - \`view-at: - | <longitude>, <latitude>, <zoom> | <pitch> | <bearing> | <name>\`: optional, on a chapter or section. Another place the camera can go while readers stay on the card, after its own \`at:\`. One line per view, one to three a card. Directly under a view's line you can add \`view-pin: <longitude>, <latitude>\` (a pin on the place) and \`view-card: <one or two short sentences>\` (a small card pinned to it).
  - \`interpret:\` on a chapter or section only, and only if I've told you how to read its map: one or two plain sentences, on one line, that explain what the colours mean. It shows under the card's text as \"Interpret this layer\". Leave it out otherwise.
- A card without a \`map:\` keeps the map before it, so you only need one where the map changes. The views are a first guess, so keep them simple. If you're not sure of a map or a view, leave it out and put your idea in a note instead (see below).
- Please don't add any other lines under the headings, and no images, HTML or \`#####\` headings.
- To leave me an idea or a question about a card, put it in a note straight under the heading. Readers never see notes. For example: \`<!-- View: looking north up the valley, from the river mouth. -->\`
- Don't say a map shows something in a particular place unless I've told you it does. You can't see the maps, so write "look for…" and leave a note asking me to check.`
    : `- Please don't add any other lines under the headings (no \`map:\`, \`at:\`, \`pitch:\`, \`bearing:\`, \`view-at:\` or similar), and no images, HTML or \`#####\` headings. I'll add the maps and views in the Director.
- To suggest a map or a view for a card, put it in a note straight under the heading. Readers never see notes. For example: \`<!-- Map: Land Cover. View: looking north up the valley. -->\`
- If I've given you a list of my site's maps, only suggest maps from it. If not, just describe the kind of map you have in mind, like "a map of forest cover".`;
  const example = lists
    ? `## Habitat Cores
map: composite-habitat-cores
at: -123.06, 50.11, 8

Habitat cores are the places big and quiet enough to support many species at once.

### Where the Cores Are
at: -123.15, 49.80, 10.5
pitch: 50
bearing: 0
view-at: - | -123.25, 49.92, 12 | 55 | 0 | The Upper Valley
view-pin: -123.25, 49.92
view-card: Steep walls, thick riverside forest and very little disturbance.

Look for the large blocks of colour in the mountains. These are the best-connected places in the region.`
    : `## Habitat Cores
<!-- Map: Composite Habitat Cores. View: the whole region from above. -->

Habitat cores are the places big and quiet enough to support many species at once.

### Where the Cores Are
<!-- Map: Composite Habitat Cores. View: tilted, looking along the main valley. -->

Look for the large blocks of colour in the mountains. These are the best-connected places in the region.`;
  const listed = lists ? `\n\n${siteLists(site!)}` : '';
  const exampleNote = lists ? "\n\nThe map ids and positions in this example may not be on my site, so use the ones from my lists." : '';
  return `You're helping me write a story for EcoScapes, a website that tells stories about a landscape using interactive 3D maps. ${intro}

## Before you start

Ask me for what you need first: what the story is about, who it's for, the main points, the places it should visit, and any facts, figures or quotes I want in it. ${maps} Only use what I give you. Please don't make up facts, numbers, place names or sources. If something's missing, ask me, or leave a note (see below) saying what's needed.

## How a story works

A story is a series of cards that readers move through one at a time, each one sitting over a map. There are a few kinds of card, and they always nest in this order:

- **Opening card** (\`# Title {#ROOT}\`): the story's first card, read aloud. About 35 words.
- **Part** (\`#\`): starts a big theme. A short title and about 35 words. Most stories have one to three.
- **Chapter** (\`##\`): one topic within a part. About 50 words. A part usually has two to four.
- **Section** (\`###\`): one idea within a chapter, shown on its own map. About 50 words, telling the reader what to look for on the map. A chapter usually has two to four.

Don't skip a level, and don't use \`####\` headings. A section always sits inside a chapter, and a chapter inside a part. Keep every card short: one idea, two or three short paragraphs at most.

## The file format

- Plain Markdown.
- The first line is \`title: \` and the story's name (two to five words), then a blank line.
- Then \`intro: \` and a sentence or two saying what the story is about, all on one line: the welcome page shows it under the name. A second \`intro: \` line makes a second paragraph. Then a blank line, then the cards.
- Each card is a heading, a blank line, then its text.
- Separate paragraphs with a blank line. You can use **bold**, *italic* and [links](https://example.org).
- If you like, add a \`present:\` line straight under a heading: one short sentence shown on the projector when the story is presented to a room. (The card's main text becomes the speaker's notes.)
- If you like, add a \`narration:\` line under a heading too: what a voice says for that card, all on one line, written for the ear (50 to 70 words, naming the colours to look for). Captions follow it; the card keeps its shorter text.
${settings}

## An example

\`\`\`markdown
title: Wildlife Corridors

intro: How animals get from one wild place to another, and what helps them.

# Welcome {#ROOT}

Animals need room to move. This story looks at the corridors that link the wild places of our region, and what helps keep them open.

# Room to Roam
present: Wildlife needs connected habitat to thrive.

Most animals can't live in one small patch of forest. They need to travel to find food, mates and new homes.

${example}
\`\`\`${exampleNote}

## When you're done

Reply with the whole story in a single Markdown code block, with nothing else inside it. After the code block, list anything you weren't sure about, or anything I still need to give you.${listed}`;
}

/** The prompt's lists of the site's maps and places: each map's id, name,
 *  years (if it has them) and a line about it, under its chapter; each
 *  place's position, to the nearest 100 m or so. */
function siteLists(site: { layers: Layer[]; places: Place[] }) {
  const byChapter = new Map<string, Layer[]>();
  for (const l of site.layers) byChapter.set(l.chapter, [...(byChapter.get(l.chapter) ?? []), l]);
  const maps = [...byChapter].map(([chapter, ls]) =>
    `### ${chapter}\n\n` +
    ls.map((l) => {
      const years = l.years.length ? ` Years: ${l.years.join(', ')}.` : '';
      const what = l.outline ? ' An outline, to lay over another map.' : l.about ? ` ${l.about}` : '';
      return `- \`${l.id}\`: ${l.name}.${years}${what}`;
    }).join('\n'),
  ).join('\n\n');
  const places = site.places.length
    ? `\n\n## My site's places\n\nLongitude, latitude. Use these for \`at:\` and \`pin:\`. For anywhere else, leave a note and I'll set it.\n\n` +
      site.places.map((p) => `- ${p.name} (${p.kind}): ${p.lon.toFixed(3)}, ${p.lat.toFixed(3)}`).join('\n')
    : '';
  return `## My site's maps\n\nUse the id (in \`code\`) on a \`map:\` line.\n\n${maps}${places}`;
}

/** Most characters History keeps, all its copies together: well inside the
 *  room a browser gives a site (a few million characters), with room left
 *  for the story's own draft. Twenty copies of a long story (Home) would
 *  fill it, and then History stops and the draft can't be saved either. */
export const VERSIONS_CHARS = 1_500_000;
/** How many copies History keeps. */
export const VERSIONS_MAX = 5;
/** Set while the last save of the story worked. Taken off when one fails:
 *  taking off needs no room, so it works even with the browser full. */
const SAVED_OK = 'ecoscapes-director-saved-ok';
export function markSaved(ok: boolean) {
  if (ok) return void store.set(SAVED_OK, true);
  try {
    localStorage.removeItem(SAVED_OK);
  } catch {}
}
/** The draft and History, for letting go of the files none of them names.
 *  Null (let nothing go) if the last save failed or either can't be read: the
 *  files just added may be named only by what was lost. */
export function savedStories(): Draft[] | null {
  try {
    const last = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null'), before = JSON.parse(localStorage.getItem(VERSIONS) ?? '[]');
    if (!localStorage.getItem(SAVED_OK) || !Array.isArray(before)) return null;
    const all: Draft[] = [last, ...before];
    return all.every((v) => typeof v?.text === 'string') ? all : null;
  } catch {
    return null;
  }
}
/** The copies History keeps: the newest first, up to `max` and no more than
 *  `chars` characters of them, always the newest one. */
export function fitVersions<T>(all: T[], max = VERSIONS_MAX, chars = VERSIONS_CHARS): T[] {
  const out: T[] = [];
  let n = 2; // the list's [ and ]
  for (const v of all.slice(0, max)) {
    const size = JSON.stringify(v).length + 1;
    if (out.length && n + size > chars) break;
    out.push(v);
    n += size;
  }
  return out;
}
/** A copy of a story put at the top of History, the oldest dropped to make
 *  room, one at a time if the browser is full. False if it couldn't be kept
 *  (History is then as it was). Not kept twice over: its words and its site
 *  both the same as the newest. */
export function keepCopy(v: Draft): boolean {
  const had = store.get<Draft[]>(VERSIONS, []), all = Array.isArray(had) ? had : [];
  if (all[0]?.text === v.text && JSON.stringify([all[0].site, all[0].level, all[0].others]) === JSON.stringify([v.site, v.level, v.others])) return true;
  let list = fitVersions([v, ...all]);
  while (!store.set(VERSIONS, list)) {
    if (list.length <= 1) return false;
    list = list.slice(0, -1);
  }
  return true;
}
