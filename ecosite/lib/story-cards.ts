// In short: A story's steps as pages of a post (/ecosite/<slug>/): each card and
// closer look in the story's order, with its words, what its colours mean and
// the clips filmed for it (the Story Director's Export to Mobile, or
// shared/tools/render-story.mjs): a site's in its folder's phone/, Home's in
// home/phone/.
import { existsSync, readFileSync } from 'node:fs';
import { listStories, STORIES_DIR, tourFile } from '../../shared/story/files';
import { paras, parseStory, type Step } from '../../shared/story/parse';
import { readOntology, readStory, STORY_FILE } from '../../portal/lib/story';
import { shownOf } from '../../shared/story/views';
import { mediaFile } from '../../shared/media.mjs';
import { mapStack, playsYears } from '../../shared/story/map-stack';
import { mapLayers } from '../../shared/lib/layers';
import { MODULES, on } from '../../shared/lib/portal';
import { themeColour, toHex } from '../../shared/lib/value-tiles';
import type { CardClips } from '../components/StoryCard.astro';

/** The width of the clips phones are given: 720 or 1080 (both are filmed
 *  while that's decided). */
const WIDTH = 720;

export type CardPage = {
  id: string;
  /** The step's own anchor in the live story. */
  step: string;
  name: string;
  where?: string;
  html: string;
  legend: { colour: string; label: string }[];
  clips?: CardClips;
  /** It plays its map through years: seen as the Raven, not the Eagle. */
  series: boolean;
  /** A 360° photo in place of its map (pano:): the post it's from, whose
   *  photo comes up once the flight in has landed. */
  pano?: string;
};

type Manifest = {
  steps: Record<string, {
    arrive: { years?: { t: number; year: number }[]; sizes?: Record<string, number> };
    hold?: { loop: boolean; years?: { t: number; year: number }[]; sizes?: Record<string, number> };
  }>;
};

/** `live`: where the story plays over the live map: a tour on its own page
 *  (/ecotour/<name>/, with EcoTours on), Home's ("home") on Home. */
export function storyCards(slug: string): { name: string; cards: CardPage[]; media: string[]; live: string | null } {
  // A site’s tour (<portal>/ecotour/<name>/<name>.md, the site’s folder named for it).
  // "home": Home's own story (<portal>/home/home.md), its cards filmed from
  // / for phones, which get them there in place of the live story.
  const home = slug === 'home';
  const story = home ? { name: 'EcoScapes', text: '', file: STORY_FILE } : listStories().find((s) => s.slug === slug);
  if (!story) throw new Error(`ecosite/${slug}/: there's no ${tourFile(STORIES_DIR, slug)} for this EcoSite to tell (a site's folder is named for its tour)`);
  let steps: Step[];
  if (home) steps = readStory(readOntology(), '/media/home/');
  else {
    const read = parseStory(story.text, undefined, { media: `/media/stories/${slug}/` });
    if (read.problems.length) throw new Error(`${story.file}:${read.problems[0].line}: ${read.problems[0].message}`);
    steps = read.steps;
  }
  const shown = shownOf(steps);
  // A story of no cards would leave the post's page pointing at nothing.
  if (!shown.length) throw new Error(`${story.file}: the story has no cards yet: give it at least one heading`);
  const layers = Object.fromEntries(mapLayers().map((l) => [l.id, l]));
  const dir = home ? '/media/home/phone' : `/media/sites/${slug}/phone`;
  const file = mediaFile(`${dir}/clips.json`);
  const manifest: Manifest = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { steps: {} };
  const media: string[] = [];

  const cards = steps.map((s, i): CardPage => {
    // What the colours mean: each layer of its map but a picture from space,
    // in the colour scheme the story gives it.
    const legend = mapStack(shown[i].map).flatMap((x) => {
      const l = layers[x.id];
      if (!l || l.imagery) return [];
      const spec = { legend: l.legend, enc: l.enc, colours: l.colours as [number, string][] | undefined };
      return l.legend.map((k, n) => ({ label: k.label, colour: x.look ? toHex(themeColour(l.kind, spec, x.look, n, l.legend.length)) : k.colour }));
    });
    const m = manifest.steps[s.id];
    // The HEVC only where it was made: the Director's Export to Mobile, in a
    // browser that can't make it, gives the H.264 alone. Without sizes (an
    // older clips.json) it's taken as there.
    const files = (name: string, sizes?: Record<string, number>) => {
      const hevc = `${s.id}.${name}.${WIDTH}.hevc.mp4`;
      return { ...(!sizes || hevc in sizes ? { hevc: `${dir}/${hevc}` } : {}), src: `${dir}/${s.id}.${name}.720.mp4` };
    };
    const clips: CardClips | undefined = m && {
      arrive: { ...files('arrive', m.arrive.sizes), years: m.arrive.years },
      ...(m.hold ? { hold: { ...files('hold', m.hold.sizes), loop: m.hold.loop, years: m.hold.years } } : {}),
      poster: `${dir}/${s.id}.poster.jpg`,
    };
    if (clips) media.push(...[clips.poster, clips.arrive.hevc, clips.arrive.src, clips.hold?.hevc, clips.hold?.src].filter((f): f is string => !!f));
    return {
      id: `card-${i + 1}`,
      step: s.id,
      name: s.name,
      where: s.kind === 'stop' ? steps[s.section]?.name : undefined,
      html: paras(s.text),
      legend,
      clips,
      // The years its film plays through, as filmed (a closer look's own
      // or its card's); a card not filmed yet, by its years: line.
      ...(s.pano ? { pano: s.pano.id } : {}),
      series: m ? new Set([...(m.arrive.years ?? []), ...(m.hold?.years ?? [])].map((y) => y.year)).size > 1 : playsYears(shown[i].map, shown[i].years, (id) => layers[id]?.years ?? []),
    };
  });
  return { name: story.name, cards, media, live: home ? '/' : on('ecotour') ? `${MODULES.ecotour.path}${slug}/` : null };
}
