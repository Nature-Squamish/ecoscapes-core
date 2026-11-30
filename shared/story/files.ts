// In short: The story files, read at build time. The stories the site
// publishes are in <portal>/ecotour/ (one page each, /ecotour/<file name>/, and
// a card each on /ecotour/). The stories the posts tell are in <portal>/ecosite/stories/:
// written the same way, shown only as a post's cards (/ecosite/<post>/).
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { storyTitle } from './parse';
import { portalRel } from '../lib/portal';

export const STORIES_DIR = portalRel('ecotour');
/** The posts' stories: each named by a post's `story:` line. */
export const POST_STORIES_DIR = portalRel('ecosite/stories');

export type StoryFile = { slug: string; name: string; file: string; text: string;
  /** Shown on the list of stories (/ecotour/). A story with `listed: no` above
   *  its first heading still has its page, for those given its address. */
  listed: boolean;
  /** Its pin on the Map, if it asks for one (`pin:` above its first heading). */
  pin?: StoryPin };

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

/** Whether a story is on the list: yes, unless a `listed: no` line above its
 *  first heading says otherwise. */
export function storyListed(text: string) {
  const top = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{1,4}\s/m)[0];
  return !/^listed:\s*(no|false|off)\s*$/im.test(top);
}

/** Each folder's stories as first read, in a build: every page asks for the
 *  list (many times over a build), and the files don't change while it
 *  runs. Not in dev, where a story saved is read again as the page is
 *  (shared/tools/story-reload.mjs). Keyed by the folder, so each portal's
 *  are its own. */
const cached = new Map<string, StoryFile[]>();
const KEEP = !!import.meta.env?.PROD;

/** Each story file in a folder, by its file name: its address, its name (its
 *  title: line, else made from the file name) and what it says. */
function storiesIn(folder: string): StoryFile[] {
  const dir = resolve(folder);
  if (KEEP && cached.has(dir)) return cached.get(dir)!;
  const stories = readStories(folder, dir);
  if (KEEP) cached.set(dir, stories);
  return stories;
}

function readStories(folder: string, dir: string): StoryFile[] {
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith('.md') && !f.startsWith('_') && f !== 'README.md');
  } catch {
    return [];
  }
  return files.sort().map((f) => {
    const text = readFileSync(join(dir, f), 'utf8');
    const slug = f.replace(/\.md$/, '');
    const fallback = slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const name = storyTitle(text) ?? fallback;
    const file = `${folder}/${f}`;
    return { slug, name, file, text, listed: storyListed(text), pin: storyPin(text, name, file) };
  });
}

/** The site's stories (<portal>/ecotour/): a page each, /ecotour/<file name>/. */
export const listStories = () => storiesIn(STORIES_DIR);

/** The posts' stories (<portal>/ecosite/stories/). One can't share a file name with a
 *  story: their photos, videos and filmed clips are kept by that name
 *  (<portal>/media/stories/<file name>/). */
export function listPostStories(): StoryFile[] {
  const taken = new Set(listStories().map((s) => s.slug));
  const mine = storiesIn(POST_STORIES_DIR);
  const clash = mine.find((s) => taken.has(s.slug));
  if (clash) throw new Error(`${clash.file}: ${STORIES_DIR}/ has a story of the same file name; give one another`);
  return mine;
}
