// In short: If a post is switched off (published: false), this also removes its photos
// and videos from the finished site, and its story's filmed clips.
/**
 * A post marked `published: false` is left out of the build's pages by
 * shared/lib/posts.ts; this takes its media folder out of the built site too,
 * since everything under public/ is copied across whether a page uses it or not.
 */
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { allSlugs, frontmatter } from './hero.mjs';
import { portalPath } from '../../shared/portal-dir.mjs';

const LOCATIONS = portalPath('ecosite');

export default function unpublished() {
  return {
    name: 'ecoscapes:unpublished',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const posts = await Promise.all((await allSlugs()).map(async (slug) => ({ slug, data: await frontmatter(path.join(LOCATIONS, `${slug}.md`)) })));
        // A story's filmed clips go too, when no published post tells it.
        const told = new Set(posts.filter((p) => p.data.published !== false).map((p) => p.data.story));
        for (const { slug, data } of posts) {
          if (data.published !== false) continue;
          await rm(new URL(`media/${slug}/`, dir), { recursive: true, force: true });
          if (data.story && !told.has(data.story)) await rm(new URL(`media/stories/${data.story}/`, dir), { recursive: true, force: true });
          logger.info(`${slug}: unpublished, left out`);
        }
      },
    },
  };
}
