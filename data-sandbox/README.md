# data-sandbox/ -- the Data Sandbox, `/data-sandbox/`

| Where | What |
| --- | --- |
| `<portal>/layer-descriptions.md` | The longer text behind each layer's (i), also printed on the full map image. |
| `<portal>/layers.json` | Which layers are in the Sandbox (`sandbox`: its group, which way is good, a line about it). |
| `<portal>/sandbox-presets.json` | Its examples. |
| `SandboxPage.astro` | The page. |
| `lib/` | The worker that counts areas. The scoring itself (the map, its palettes, the model, share links and saved setups) is in `shared/lib/`. |
| `tools/` | Checks (below). |

## Links and saved setups

A setup is one small object, `Saved` in `shared/lib/share.ts`. The address
carries it (`#z=`), and **My setups** (`shared/lib/setups.ts`) keeps named ones in
the visitor's browser under `sandbox-setups`. Nothing is sent anywhere. A
downloaded setups file is `{ "kind": "ecoscapes-sandbox-setups", "v": 1,
"setups": [{ name, saved, model }] }`.

Links are printed and files are kept, so old ones have to keep opening: add
to `Saved` with optional keys only. Everything read back goes through
`applySaved` in the page, which checks it.

## Comparing

Two maps that move together. **B** is the page's own map and model; **A** is a
setup held beside it (`cmp` in the page), with its own `ScoreLayer` sharing B's
tile loader, so a layer on both is fetched once. `lib/stats-worker.ts` counts
both over the same points: good in A only, in B only, and in both. A link to a
comparison is B's setup with A's inside it (`k`), which an older copy of the
page opens as B alone.

## What if we built here?

A site or a road sketched on the map, each with a distance its effects reach
that the person picks. `shared/lib/whatif.ts` has all the rules: it turns the
sketches into a small picture of effects (full under the thing, fading evenly
to nothing), and `changedByte` changes a layer's value by it. The map's shader
has the same rule in GLSL, so change both together. How each layer takes it is
the portal's to say (`sandbox.built` and `sandbox.corridor` in `layers.json`,
docs/CONTENT.md).

The before and after are counted from the map tiles at full detail, over just
the ground reached: the area samples are 200 m apart, too few for a small site.
Each layer's bytes are kept while that ground stays the same, so a change of
weight reads nothing again, and the reach slider redraws when it's let go.
Sketches are part of the model (`w` in a link), so links, setups and
comparisons carry them. It compares ideas. It doesn't forecast, and it doesn't
rerun the corridor model.

## tools/

- `test-sandbox.mjs`, `bench-sandbox.mjs`: checks and timings in a real browser.
