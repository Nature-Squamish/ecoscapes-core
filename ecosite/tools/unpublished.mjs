// In short: If a post is switched off (published: false), this also removes its folder
// (its photos and its story's filmed clips) from the finished site.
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
        const posts = await Promise.all((await allSlugs()).map(async (slug) => ({ slug, data: await frontmatter(path.join(LOCATIONS, slug, 'site.md')) })));
        for (const { slug, data } of posts) {
          if (data.published !== false) continue;
          await rm(new URL(`media/sites/${slug}/`, dir), { recursive: true, force: true });
          logger.info(`${slug}: unpublished, left out`);
        }
      },
    },
  };
}
