#!/usr/bin/env python3
# In short: Builds the map's outline files -- areas drawn as their edges, not
# coloured in -- from the vector data in the data folder.
"""
Each file in <portal>/outlines.json ("files") is one vector PMTiles,
public/tiles/outlines/<file>.pmtiles, holding a layer for each outline that
names it: its polygons in WGS 84, flat (no Z or M), with just the fields the
map shows when one is clicked. The outlines themselves ("outlines") say which
file and layer they draw, and how.

  shared/tools/build-outlines.py          # every file
  shared/tools/build-outlines.py NAME     # just this one

Then `npm run layer -- upload outlines/<file>.pmtiles` sends them to the tile host, at
v2/outlines/<file>.pmtiles (shared/lib/paths.ts asks for them there).

Needs GDAL 3.8 or later (its PMTiles driver writes vector tiles itself).
The data folder: $ECOSCAPES_DATA, else the EcoScapes shared drive, as for
shared/tools/layer.py.
"""
import json, os, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from portal import PORTAL, data_folder
CONFIG = PORTAL / "outlines.json"
OUT = ROOT / "public/tiles/outlines"
# The data folder, as for layer.py: $ECOSCAPES_DATA, or the source portal.md's
# data: names, in ~/.config/ecoscapes/sources.json.
DATA = data_folder() or ""
# Down to the whole region; past MAXZOOM the map draws the last tiles larger,
# which for lines a few metres apart is still exact enough.
MINZ, MAXZ = 5, 13


def build(name, spec, layers):
    # In the data folder, or ("in_portal") in the portal's own folder, as
    # EcoScapes' own boundaries are (<portal>/boundaries.geojson).
    src = (PORTAL if spec.get("in_portal") else Path(DATA)) / spec["source"]
    if not src.exists():
        sys.exit(f"{name}: no {src}")
    OUT.mkdir(parents=True, exist_ok=True)
    out = OUT / f"{name}.pmtiles"
    with tempfile.TemporaryDirectory() as tmp:
        # Each layer to a GeoPackage of its own first, reprojected and trimmed
        # to its fields, then all of them into the one PMTiles: the driver
        # writes the layers of one source together.
        mid = Path(tmp) / "all.gpkg"
        for l in layers:
            # Its fields and its shapes (a file whose shapes have no column
            # name, as GeoJSON's, gives them anyway: geometry ""), and if it
            # says, just the features it wants ("where": one boundary of several).
            cols = [f'"{f}"' for f in l["fields"]] + ([f'"{l["geometry"]}"'] if l["geometry"] else [])
            sql = f'SELECT {", ".join(cols) or "*"} FROM "{l["layer"]}"' + (f' WHERE {l["where"]}' if l.get("where") else "")
            subprocess.run(
                ["ogr2ogr", "-f", "GPKG", str(mid), str(src), "-dialect", "OGRSQL", "-sql", sql,
                 "-nln", l["name"], "-t_srs", "EPSG:4326", "-dim", "XY", "-nlt", "MULTIPOLYGON", "-makevalid", "-ct_opt", "WARN_ABOUT_DIFFERENT_COORD_OP=NO",
                 *(["-update"] if mid.exists() else [])],
                check=True)
        out.unlink(missing_ok=True)
        subprocess.run(
            ["ogr2ogr", "-f", "PMTiles", str(out), str(mid),
             "-dsco", f"MINZOOM={MINZ}", "-dsco", f"MAXZOOM={MAXZ}",
             "-dsco", f"NAME={name}", "-dsco", f"DESCRIPTION={spec.get('credit', '')}"],
            check=True)
    print(f"{name}: {out.stat().st_size / 1e6:.1f} MB, layers {', '.join(l['name'] for l in layers)}")


def main():
    cfg = json.loads(CONFIG.read_text())
    want = set(sys.argv[1:])
    for name, spec in cfg["files"].items():
        if want and name not in want:
            continue
        layers = []
        for o in cfg["outlines"]:
            if o["file"] != name or o["layer"] in [l["name"] for l in layers]:
                continue
            b = o["build"]
            layers.append({"name": o["layer"], "layer": b["layer"], "geometry": b.get("geometry", "Shape"), "where": b.get("where"), "fields": [f["field"] for f in o.get("fields", [])]})
        build(name, spec, layers)


if __name__ == "__main__":
    main()
