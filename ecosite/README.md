# posts/ -- the field post pages, `/ecosite/<slug>/`

| Where | What |
| --- | --- |
| `../portals/nature-squamish/ecosite/<slug>.md` | One post in the landscape: its panorama, views, markers, the story it tells (`story:`) and closing panel. One file per post; the fields are described in `src/content.config.ts`. |
| `PostPage.astro` | The page. |
| `components/` | Its panels: `Panorama`, `StoryCard`, `Capture`, `Closing`, `Animal`, and the small pieces they use. |
| `tools/` | Getting media ready (below). |

Media for a post goes in the portal's `media/<slug>/` (`portals/nature-squamish/media/<slug>/`), served at `/media/<slug>/`.

`published: false` in a post's frontmatter keeps it off the built site (no page, map pin, home card or media) while `npm run dev` still shows it, so a post in the works can be committed with everything else.

## tools/

- `prepare-pano.sh <source.jpg> <slug>`: a 360 panorama shrunk for the web, and its index card.
- `make-story-wall.py <src> <out>`: repeat photographs for the closing wall, each named by the date it was taken.
- `hero.mjs`, `hero-integration.mjs`: the opening still, rendered from the panorama by the site build. Nothing to run (`npm run hero` forces it).
