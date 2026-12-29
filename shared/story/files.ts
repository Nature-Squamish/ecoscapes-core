// In short: The story files, read at build time. Every story is a folder in
// <portal>/story/, named for it, with its words in a file of the same name
// and its photos and videos beside it (<portal>/story/<name>/eagle-<name>.md):
// one page each, /story/<name>/, and a card each on /story/ unless it's
// unlisted. One with a site.md in its
// folder has the site add-on (site/): a 360° photo ahead of it, sharing a
// photo at its end. A story can also be written for each mode
// (shared/lib/reader.ts), in raven-<name>.md and
// bear-<name>.md beside it: still one story, with a page for each.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { inlineAreaFiles } from './area-files';
import { storyCategory, storyListed, storyTitle } from './parse';
import { portalRel } from '../lib/portal';
import { mainFile } from '../portal-dir.mjs';
import { STORY_ICONS } from './story-icons';
import { FIRST, LEVELS, type Level } from '../lib/reader';

export const STORIES_DIR = portalRel('story');

export type StoryFile = { slug: string; name: string; file: string; text: string;
  /** The file as written: its area: lines still name their files. */
  written: string;
  /** Shown on the list of stories (/story/). A story with `listed: no` above
   *  its first heading still has its page, for those given its address. */
  listed: boolean;
  /** The theme it's listed under (`category:` above its first heading). */
  category?: string;
  /** Its pin on the Map, if it asks for one (`pin:` above its first heading). */
  pin?: StoryPin;
  /** Who narrates it (`narrated-by:` above its first heading), and who the
   *  second voice is (`narrated-by-2:`). Credited on the welcome. */
  narrators?: { first: string; second?: string };
  /** Its icon on the stories map (`icon:` above its first heading): a Lucide name from story-icons.ts. */
  icon?: string;
  /** Who wrote it (`written-by:` above its first heading). Credited on the welcome. */
  writer?: string;
  /** The level of reader it's written for: a <level>-<name>.md. */
  level?: Level;
  /** The story as written for each level that has its own file, lowest first.
   *  A level without one reads eagle-<name>.md. */
  levels: StoryFile[] };

/** A story's pin on the Map: where it goes, and the card that floats open
 *  over it. */
export type StoryPin = { lng: number; lat: number; title: string; text: string };

/** The pin a story asks for, in lines above its first heading:
 *
 *      pin: -123.16, 49.72            where, as a card's at: is (lng, lat)
 *      pin-title: Feather Park        the card's heading (else the story's name)
 *      pin-text: A line or two.       the card's words
 *
 *  None without a `pin:` line. One that can't be read stops the build. */
export function storyPin(text: string, name: string, file = 'story'): StoryPin | undefined {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  const line = (key: string) => top.match(new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*$`, 'm'))?.[1];
  const at = line('pin');
  if (at === undefined) return undefined;
  const m = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(at);
  if (!m) throw new Error(`${file}: "pin: ${at}" should be where the pin goes, like pin: -123.16, 49.72`);
  return { lng: Number(m[1]), lat: Number(m[2]), title: line('pin-title') || name, text: line('pin-text') ?? '' };
}

/** The narrators a story credits, in lines above its first heading:
 *
 *      narrated-by: Name              the voice the recordings are in
 *      narrated-by-2: Another Name   the second voice, if it has one
 *
 *  Without `narrated-by:`, none: the welcome credits no one. */
export function storyNarrators(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  const line = (key: string) => top.match(new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*$`, 'm'))?.[1] || undefined;
  const first = line('narrated-by');
  return first ? { first, second: line('narrated-by-2') } : undefined;
}

/** The icon a story picks for its place on the stories map, in an `icon: tree-pine`
 *  line above its first heading (a name from story-icons.ts); none without one.
 *  A name we don't have stops the build, listing the ones we do. */
export function storyIcon(text: string, file = 'story') {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  const name = top.match(/^icon:[ \t]*(.*?)[ \t]*$/m)?.[1]?.toLowerCase();
  if (!name) return undefined;
  if (!(name in STORY_ICONS)) throw new Error(`${file}: "icon: ${name}" is not an icon we have. They are: ${Object.keys(STORY_ICONS).join(', ')}`);
  return name;
}

/** Who a story credits as its writer, in a `written-by: Name` line above its
 *  first heading; none without one. */
export function storyWriter(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return top.match(/^written-by:[ \t]*(.*?)[ \t]*$/m)?.[1] || undefined;
}

/** Each folder's stories as first read, in a build: every page asks for the
 *  list (many times over a build), and the files don't change while it
 *  runs. Not in dev, where a story saved is read again as the page is
 *  (shared/tools/story-reload.mjs). Keyed by the folder, so each portal's
 *  are its own. */
const cached = new Map<string, StoryFile[]>();
const KEEP = !!import.meta.env?.PROD;

/** Each story in a folder, by its folder's name: its address, its name (its
 *  title: line, else made from the folder's name) and what it says. */
function storiesIn(folder: string): StoryFile[] {
  const dir = resolve(folder);
  if (KEEP && cached.has(dir)) return cached.get(dir)!;
  const stories = readStories(folder, dir);
  if (KEEP) cached.set(dir, stories);
  return stories;
}

function readStories(folder: string, dir: string): StoryFile[] {
  let slugs: string[] = [];
  try {
    // A folder starting with _ is a draft, left out.
    slugs = readdirSync(dir).filter((f) => !f.startsWith('_') && !f.startsWith('.') && existsSync(join(dir, f, mainFile(join(dir, f), f))));
  } catch {
    return [];
  }
  const read = (slug: string, level?: Level, base?: StoryFile): StoryFile => {
    const own = level ? `${level}-${slug}.md` : mainFile(join(dir, slug), slug);
    // An area: file.geojson line is written out as the file's outlines.
    const written = readFileSync(join(dir, slug, own), 'utf8');
    const text = inlineAreaFiles(written, (n) => (existsSync(join(dir, slug, basename(n))) ? readFileSync(join(dir, slug, basename(n)), 'utf8') : undefined));
    const fallback = base?.name ?? slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const name = storyTitle(text) ?? fallback;
    const file = `${folder}/${slug}/${own}`;
    // A level's file says only what's different: the rest is the story's.
    if (base) return { ...base, name, file, text, written, narrators: storyNarrators(text) ?? base.narrators, writer: storyWriter(text) ?? base.writer, level, levels: [] };
    const story: StoryFile = { slug, name, file, text, written, listed: storyListed(text), category: storyCategory(text), pin: storyPin(text, name, file), narrators: storyNarrators(text), icon: storyIcon(text, file), writer: storyWriter(text), levels: [] };
    story.levels = LEVELS.filter((l) => l.id !== FIRST && existsSync(join(dir, slug, `${l.id}-${slug}.md`))).map((l) => read(slug, l.id, story));
    return story;
  };
  return slugs.sort().map((slug) => read(slug));
}

/** A tour's file: <portal>/story/<name>/eagle-<name>.md. */
export const tourFile = (folder: string, slug: string) => `${folder}/${slug}/${mainFile(resolve(folder, slug), slug)}`;

/** The site's stories (<portal>/story/): a page each, /story/<name>/. */
export const listStories = () => storiesIn(STORIES_DIR);

