#!/usr/bin/env python3
# In short: Cuts our study area's heights out of the world elevation data.
"""
The maps' ground: elevation for the whole EcoScapes study area, cut from
Mapterhorn's planet terrain (https://mapterhorn.com), so the relief and the 3D
view load nothing from anywhere but this site. One file serves /map/ and
/data-sandbox/ (relief and 3D); PMTiles only fetches the tiles in view.

public/tiles/terrain.pmtiles -- 512 px Terrarium-encoded WebP tiles, cut to
`limit` in <portal>/portal.md and the same margin round it as
the basemap (shared/tools/extract-basemap.py; keep them in step). Zoom 11 is about
25 m a pixel here: finer than the relief needs, and MapLibre overzooms it
smoothly. Zoom 12 would be about 220 MB.

  shared/tools/extract-terrain.py

The box is the portal's (PORTAL_DIR, as every tool); --bbox W,S,E,N for another.

Needs the pmtiles CLI (brew install pmtiles).
"""
import argparse, os, subprocess

from portal import PORTAL, settings

# The fade margin round the study area, as the basemap's (extract-basemap.py).
MARGIN = (0.3, 0.2)
OUT = "public/tiles"


def study_bbox():
    """The box to cut: portal.md's `limit` (the portal PORTAL_DIR names) and
    the margin round it, as W,S,E,N. Nature Squamish's comes to
    -124.99,48.74,-121.13,51.46."""
    limit = settings(PORTAL).get("limit")
    if not limit:
        raise SystemExit(f"{PORTAL / 'portal.md'} has no limit: [[w, s], [e, n]] to cut to (or give --bbox)")
    (w, s), (e, n) = limit
    dx, dy = MARGIN
    return ",".join(f"{round(x, 4):g}" for x in (w - dx, s - dy, e + dx, n + dy))


def extract(src, out, bbox, maxzoom):
    """pmtiles extract into a file beside `out`, then put in its place: a run
    stopped part way leaves the old file whole, not half of a new one."""
    stem, ext = os.path.splitext(out)
    part = f"{stem}.part{ext}"
    try:
        subprocess.run(["pmtiles", "extract", src, part, f"--bbox={bbox}", f"--maxzoom={maxzoom}"], check=True)
    except BaseException:
        if os.path.exists(part):
            os.remove(part)
        raise
    os.replace(part, out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bbox", help="W,S,E,N to cut to (default: portal.md's limit and the margin round it)")
    ap.add_argument("--maxzoom", type=int, default=11)
    ap.add_argument("--out-file", default="terrain.pmtiles")
    a = ap.parse_args()

    os.makedirs(OUT, exist_ok=True)
    out = os.path.join(OUT, a.out_file)
    bbox = a.bbox or study_bbox()
    extract("https://download.mapterhorn.com/planet.pmtiles", out, bbox, a.maxzoom)
    print(f"terrain: {bbox}, {os.path.getsize(out) / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
