// In short: What the Story Director shares across its parts: what the page was
// built with (the site's stories, layers and colour schemes), keeping things
// in this browser, a new story to start from, and a few small helpers.

export type Layer = { id: string; name: string; chapter: string; years: number[]; outline?: true; colour?: string };
export type Scheme = { id: string; name: string; set: boolean; look: string };
export type Config = {
  hasHome: boolean;
  stories: { name: string; file: string; text: string; kind: string }[];
  preview: string;
  layers: Layer[];
  schemes: Scheme[];
  portalDir: string;
  viewer: string;
  /** The story planning template (a Word file), for writing a story away from the director. */
  template: string;
  /** The template as a Google Doc, to make a copy of. */
  templateDoc: string;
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
 *  part, its section's map one the site has. */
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

One idea, with its own map.

#### A Closer Look
at: -123.13, 49.70, 12.5
pitch: 55
bearing: 20

A place worth a closer look.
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
 *  (the maps and views). Each portal has its own maps, so the assistant asks
 *  for their names, if the writer wants map ideas. */
export function aiPrompt() {
  return `You're helping me write a story for EcoScapes, a website that tells stories about a landscape using interactive 3D maps. I'll give you the content. Your job is to shape it into the story format below, so I can paste it straight into the EcoScapes Story Director. I'll add the maps and camera views myself afterwards.

## Before you start

Ask me for what you need first: what the story is about, who it's for, the main points, the places it should visit, and any facts, figures or quotes I want in it. You can also ask whether I have a list of the maps on my site. That's optional, but if I give you one, use those names when you suggest maps. Only use what I give you. Please don't make up facts, numbers, place names or sources. If something's missing, ask me, or leave a note (see below) saying what's needed.

## How a story works

A story is a series of cards that readers move through one at a time, each one sitting over a map. There are a few kinds of card, and they always nest in this order:

- **Opening card** (\`# Title {#ROOT}\`): the welcome, before the story starts. About 35 words.
- **Part** (\`#\`): starts a big theme. A short title and about 35 words. Most stories have one to three.
- **Chapter** (\`##\`): one topic within a part. About 50 words. A part usually has two to four.
- **Section** (\`###\`): one idea within a chapter, shown on its own map. About 50 words, telling the reader what to look for on the map. A chapter usually has two to four.
- **Closer look** (\`####\`): optional. Zooms in on one place as an example of what the section is saying. One or two sentences, about 35 words. It goes under a section (or straight under a chapter).

Don't skip a level. A section always sits inside a chapter, and a chapter inside a part. Keep every card short: one idea, two or three short paragraphs at most.

## The file format

- Plain Markdown.
- The first line is \`title: \` and the story's name (two to five words), then a blank line, then the cards.
- Each card is a heading, a blank line, then its text.
- Separate paragraphs with a blank line. You can use **bold**, *italic* and [links](https://example.org).
- If you like, add a \`present:\` line straight under a heading: one short sentence shown on the projector when the story is presented to a room. (The card's main text becomes the speaker's notes.)
- Please don't add any other lines under the headings (no \`map:\`, \`at:\`, \`pitch:\`, \`bearing:\`, \`pin:\` or similar), and no images, HTML or \`#####\` headings. I'll add the maps and views in the Director.
- To suggest a map or a view for a card, put it in a note straight under the heading. Readers never see notes. For example: \`<!-- Map: Land Cover. View: looking north up the valley. -->\`
- If I've given you a list of my site's maps, only suggest maps from it. If not, just describe the kind of map you have in mind, like "a map of forest cover".

## An example

\`\`\`markdown
title: Wildlife Corridors

# Welcome {#ROOT}

Animals need room to move. This story looks at the corridors that link the wild places of our region, and what helps keep them open.

# Room to Roam
present: Wildlife needs connected habitat to thrive.

Most animals can't live in one small patch of forest. They need to travel to find food, mates and new homes.

## Habitat Cores
<!-- Map: Composite Habitat Cores. View: the whole region from above. -->

Habitat cores are the places big and quiet enough to support many species at once.

### Where the Cores Are
<!-- Map: Composite Habitat Cores. View: tilted, looking along the main valley. -->

Look for the large blocks of colour in the mountains. These are the best-connected places in the region.

#### The Upper Valley

The upper valley is almost all core habitat: steep walls, thick riverside forest and very little disturbance.
\`\`\`

## When you're done

Reply with the whole story in a single Markdown code block, with nothing else inside it. After the code block, list anything you weren't sure about, or anything I still need to give you.`;
}

/** Most characters History keeps, all its copies together: well inside the
 *  room a browser gives a site (a few million characters), with room left
 *  for the story's own draft. Twenty copies of a long story (Home) would
 *  fill it, and then History stops and the draft can't be saved either. */
export const VERSIONS_CHARS = 1_500_000;
/** The copies History keeps: the newest first, up to 20 and no more than
 *  `chars` characters of them, always the newest one. */
export function fitVersions<T>(all: T[], max = 20, chars = VERSIONS_CHARS): T[] {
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
