# ecoplan/ -- the Data Sandbox, `/ecoplan/`

| Where | What |
| --- | --- |
| `<portal>/layer-descriptions.md` | The longer text behind each layer's (i), also printed on the full map image. |
| `<portal>/layers.json` | Which layers are in the Sandbox (`sandbox`: its group, which way is good, a line about it). |
| `<portal>/sandbox-presets.json` | Its examples. |
| `SandboxPage.astro` | The page. |
| `lib/` | The worker that counts areas. The scoring itself (the map, its palettes, the model and share links) is in `shared/lib/`. |
| `tools/` | Checks (below). |

## tools/

- `test-sandbox.mjs`, `bench-sandbox.mjs`: checks and timings in a real browser.
