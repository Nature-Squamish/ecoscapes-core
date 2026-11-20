# sandbox/ -- the Data Sandbox, `/ecoplan/`

| Where | What |
| --- | --- |
| `../portals/nature-squamish/layer-descriptions.md` | The longer text behind each layer's (i), also printed on the full map image. |
| `../portals/nature-squamish/layers.json` | Every layer, the Sandbox's among them (those with `sandbox`: its group, which way is good, a line about it). Filled in by the layer build (`shared/README.md`). |
| `SandboxPage.astro` | The page. |
| `lib/` | The worker that counts areas. The scoring itself (the map, its palettes, the model and share links) is in `shared/lib/`. |
| `tools/` | Checks (below). |

## tools/

- `test-sandbox.mjs`, `bench-sandbox.mjs`: checks and timings in a real browser.
