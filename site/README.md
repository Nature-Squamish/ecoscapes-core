# site/ -- the site add-on: a story at its post

A story with a `site.md` in its folder (`<portal>/story/<name>/`) is a site. Its page, `/story/<name>/`, opens on a 360° photo from the post in place of the welcome, and ends by asking for a photo in place of the closing. The story between is the same as anywhere. See [docs/SITES.md](../docs/SITES.md).

| Where | What |
| --- | --- |
| `<portal>/story/<name>/site.md` | The site's words, spot, 360° view and markers (the fields are in `src/content.config.ts`). Made in the Story Director. |
| `components/SiteOpening.astro` | The 360° photo and its words, where the welcome goes. |
| `components/SiteEnd.astro` | Sharing a photo, where the closing goes. |
| `components/` | The pieces: `Panorama`, `Capture`, `Animal`, `PanelNav`. |
| `GalleriesPage.astro`, `ReviewPage.astro` | `/galleries/` and `/galleries/review/`. |
| `tools/` | Getting media ready (below). |

`published: false` in a site.md leaves off its 360° photo and sharing (the story stays) while `npm run dev` still shows them.

## tools/

- `prepare-pano.sh <source.jpg> <name>`: a 360° panorama shrunk for the web, and its card.
- `hero.mjs`, `hero-integration.mjs`: the opening still, rendered from the panorama by the site build. Nothing to run (`npm run hero` forces it).
