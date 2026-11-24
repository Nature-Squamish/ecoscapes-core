# EcoScapes documentation

Start with **How it works**, then go to the guide for what you're doing.

## The portal system

| Doc | Read it to |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Understand how the core, the portal repos, Cloudflare, R2 and GitHub fit together, and why |
| [NEW-PORTAL.md](NEW-PORTAL.md) | Set up a new portal, start to finish: accounts, repo, area, look, layers, content, deploy, domain, go-live |
| [RUNNING-A-PORTAL.md](RUNNING-A-PORTAL.md) | Make everyday changes to a live portal, watch it, renew tokens, and fix things when they go wrong |
| [RELEASES.md](RELEASES.md) | Get core changes to every portal: channels, `npm run release`, deploy hooks, holding back, rolling back |
| [COMPATIBILITY.md](COMPATIBILITY.md) | Keep portals working when the core changes: what portals rely on, what's breaking, changing things safely, checks before and after a release |
| [DEVELOPING.md](DEVELOPING.md) | Work on the core: your Mac's layout, dev servers, branches, checks, and the rules that keep portals safe |

## Reference

| Doc | What's in it |
| --- | --- |
| [COMMANDS.md](COMMANDS.md) | Every `npm run` command and what it does |
| [FILES.md](FILES.md) | Every file in the core and what it's for |
| [LAYER-SPEC.md](LAYER-SPEC.md) | Preparing map layers: the folder, the GeoTIFF, the QGIS style, syncing |
| [CONTENT.md](CONTENT.md) | Writing stories, tours and sites: the story format, cards, media |
| [SITES.md](SITES.md) | Field sites: posts, panoramas, their stories, and working offline |
| [DATASET-SPEC.md](DATASET-SPEC.md) | The older layer spec, before sync |
| `shared/portal-files.json` | Every file a portal can have, what needs it, and its default |
| `portals/example/portal.md` | Every `portal.md` setting, explained in comments |

## History

| Doc | What it is |
| --- | --- |
| [REVIEW-2026-11-11.md](REVIEW-2026-11-11.md) | The 11 Nov 2026 review of data, calculations and performance |
| `CHANGELOG.md` (top level) | Every release of the core |

## The words used

| Word | Means |
| --- | --- |
| **Core** | The `ecoscapes-core` repo: all the code |
| **Portal** | One organisation's EcoScapes: its repo, its site |
| **Module** | A part beside the Map a portal can have: EcoTours, EcoSites, EcoProfiles, EcoPLAN |
| **Layer** | One map of data, made from a GeoTIFF by the layer tool |
| **Map files** | The PMTiles (and sample pictures) the map reads, in an R2 bucket |
| **Bucket** | Cloudflare R2 storage for one portal's map files |
| **Tile domain** | A custom domain on the bucket (`tiles.<domain>`), the optional alternative to `/map-files/` |
| **Release** | A tagged version of the core (`v2.3.0`); `stable` is the latest |
| **Deploy hook** | A Cloudflare address that starts a portal's build; the release Action calls each one |
