# Contributing to EcoScapes

Thanks for helping. Bugs and ideas are welcome as
[issues](https://github.com/Nature-Squamish/ecoscapes-core/issues); this is how
to change the code. Setting your computer up, and how the pieces fit, are in
[Developing](docs/DEVELOPING.md).

## Making a change

1. Work on a branch from `dev`.
2. **Change the documentation in the same commit as the code.** If someone would
   now do something differently, the guide that tells them how changes too.
3. Run the checks:

   ```sh
   npm run check:docs    # the docs agree with the code; nothing personal is committed
   npm run check:data    # the portal's files agree with each other
   npm run build
   ```

4. Open a pull request into `dev`. The same checks run on it.

## Keeping the documentation right

| You changed | Also change |
| --- | --- |
| A command (`package.json`, `layer.py`) | [COMMANDS.md](docs/COMMANDS.md) |
| A file added, moved or removed | The line at its top (`In short: ...`), then `npm run docs:files` |
| A `portal.md` setting or a portal file | [NEW-PORTAL.md](docs/NEW-PORTAL.md), `shared/portal-files.json`, and the demo portal |
| How layers are prepared | [LAYER-SPEC.md](docs/LAYER-SPEC.md) |
| How stories or sites are written | [CONTENT.md](docs/CONTENT.md), [SITES.md](docs/SITES.md) |
| How it deploys or releases | [ARCHITECTURE.md](docs/ARCHITECTURE.md), [RELEASES.md](docs/RELEASES.md) |

Anything that makes a portal change something is breaking:
[COMPATIBILITY.md](docs/COMPATIBILITY.md).

## What stays out of the repo

- **Names, email addresses and file paths of people.** Say "the data's authors",
  not who. `check:docs` looks for them, including inside pictures and Office
  files. Maintainers also keep a list of names on their own machine, in
  `~/.config/ecoscapes/private-words.txt`.
- **Keys and tokens.** They live in `~/.config/ecoscapes/` and in Cloudflare's and
  GitHub's settings.
- **Plans, reviews and to-do lists.** Use issues.
- **Data.** GeoTIFFs stay in a data folder, map files in a bucket.
