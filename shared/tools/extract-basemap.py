#!/usr/bin/env python3
# In short: Cuts our study area out of the huge Protomaps world map to make the
# basemap file.
"""
The map's base layer, cut from the Protomaps daily planet build, and the one
font the town names are set in -- so /map/ and /data-sandbox/ load nothing
from anywhere but this site and the tile host.

public/tiles/basemap-study.pmtiles is the whole EcoScapes study area, at zoom
15, cut to `limit` in <portal>/portal.md and 0.3 deg of
longitude, 0.2 of latitude round it (about 20 km): the margin the maps fade to
black over, the same on every side (BUFFER in shared/lib/study-style.ts; keep the
three in step). Zoom 15, about 240 MB, because Protomaps keeps only the larger
buildings below it (zoom 13 had a handful a tile in Squamish), and the map
stands every building up in 3D close in. Visitors fetch only the tiles they
look at, so the size costs the tile host, not them; the map overzooms vector
tiles cleanly past 15.

  shared/tools/extract-basemap.py                  # latest build
  shared/tools/extract-basemap.py --build 20260923 # a given day

The box is the portal's (PORTAL_DIR, as every tool); --bbox W,S,E,N for another.

Needs the pmtiles CLI (brew install pmtiles). Only reads the byte ranges it
needs from the 130 GB planet file, so this takes seconds, not hours.
"""
import argparse, json, os, subprocess, urllib.request

from portal import PORTAL, settings

# The fade margin round the study area, in degrees of longitude and latitude
# (BUFFER in shared/lib/study-style.ts; the same as extract-terrain.py).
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
# Glyphs: Latin, Latin Extended A, combining marks (the diacritics in names
# such as Líl̓wat and Q'aLaTKú7eM), Latin Extended Additional and punctuation.
# Any other range is simply not drawn.
FONT = "Noto Sans Medium"
GLYPH_RANGES = [0, 256, 768, 7680, 8192]


def get(url):
    # Python's own user agent is turned away (403) by the Protomaps hosts.
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "ecoscapes-pipeline/1.0"}))


def latest_build():
    with get("https://build-metadata.protomaps.dev/builds.json") as r:
        return json.load(r)[-1]["key"].removesuffix(".pmtiles")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--build", help="Protomaps build day, e.g. 20260923 (default: the latest)")
    ap.add_argument("--bbox", help="W,S,E,N to cut to (default: portal.md's limit and the margin round it)")
    ap.add_argument("--maxzoom", type=int, default=15)
    ap.add_argument("--out-file", default="basemap-study.pmtiles")
    a = ap.parse_args()

    build = a.build or latest_build()
    os.makedirs(OUT, exist_ok=True)
    out = os.path.join(OUT, a.out_file)
    bbox = a.bbox or study_bbox()
    extract(f"https://build.protomaps.com/{build}.pmtiles", out, bbox, a.maxzoom)
    print(f"basemap: build {build}, {bbox}, {os.path.getsize(out) / 1e6:.0f} MB")

    fonts = os.path.join(OUT, "fonts", FONT)
    os.makedirs(fonts, exist_ok=True)
    for start in GLYPH_RANGES:
        rng = f"{start}-{start + 255}"
        url = f"https://protomaps.github.io/basemaps-assets/fonts/{FONT.replace(' ', '%20')}/{rng}.pbf"
        dest = os.path.join(fonts, f"{rng}.pbf")
        with get(url) as r, open(dest + ".part", "wb") as f:
            f.write(r.read())
        os.replace(dest + ".part", dest)
    print(f"glyphs: {len(GLYPH_RANGES)} ranges of {FONT}")


if __name__ == "__main__":
    main()
