// In short: If a site is switched off (published: false), this also takes its
// 360° photo out of the finished site. The story stays, as an ordinary story.
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { allSlugs, frontmatter } from './hero.mjs';
import { portalPath } from '../../shared/portal-dir.mjs';

const LOCATIONS = portalPath('story');

export default function unpublished() {
  return {
    name: 'ecoscapes:unpublished',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const posts = await Promise.all((await allSlugs()).map(async (slug) => ({ slug, data: await frontmatter(path.join(LOCATIONS, slug, 'site.md')) })));
        for (const { slug, data } of posts) {
          if (data.published !== false) continue;
          for (const f of ['pano.jpg', 'pano-card.jpg', 'hero.jpg']) await rm(new URL(`media/stories/${slug}/${f}`, dir), { force: true });
          logger.info(`${slug}: unpublished, left out`);
        }
      },
    },
  };
}
