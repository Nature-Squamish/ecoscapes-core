#!/usr/bin/env python3
# In short: The layer maker. Takes an EcoScapes GeoTIFF all the way to a layer
# on the map: looks at it, shows how its values will be stored, builds its map
# files, checks them against the GeoTIFF, shows a picture, and uploads them --
# saying what it's doing, and where every file is, at each step.
"""
  shared/tools/layer.py status                  # every layer: source, built, uploaded
  shared/tools/layer.py changes                 # what's changed since each was built, and every GeoTIFF not in layers.json
  shared/tools/layer.py accuracy land-cover     # the map's tiles against the GeoTIFFs, pixel by pixel
  shared/tools/layer.py inspect land-cover      # the GeoTIFF, and its conversion table
  shared/tools/layer.py build land-cover        # GeoTIFF -> map files (public/tiles/values/)
  shared/tools/layer.py verify land-cover       # the map files against the GeoTIFF
  shared/tools/layer.py preview land-cover      # a picture of what was built
  shared/tools/layer.py upload land-cover       # to the tile host (asks first)
  shared/tools/layer.py upload --all            # every layer and outline not up yet
  shared/tools/layer.py upload --file terrain.pmtiles   # any other file under public/tiles
  shared/tools/layer.py make land-cover         # all of the above in turn, asking as it goes
  shared/tools/layer.py style land-cover        # its labels and colours against the Drive's style, class names, lookups
  shared/tools/layer.py fill --dry-run          # names, abouts, credits from the ontology and documentation, where still TODO
  shared/tools/layer.py new <a GeoTIFF> --dry-run   # the entry the Drive gives for it (no --dry-run: added)
  shared/tools/layer.py new --all --dry-run     # every GeoTIFF no layer uses, a row each (no --dry-run: added, after asking)
  shared/tools/layer.py new some.tif --id my-layer --name "My layer" --like land-cover
                                                # a new entry in layers.json, from a GeoTIFF and what's beside it

  npm run layer -- make land-cover              # the same, from npm

`build` with no layer builds every one not built yet; `--all` every one again.
`inspect` also takes a GeoTIFF's path, for a file that isn't a layer yet.
`--yes` answers every question yes (make, upload).

Each layer in <portal>/layers.json names its GeoTIFF under `build`, as a
path inside the EcoScapes-Zenodo folder (--data, or $ECOSCAPES_DATA):

  "build": {"source": "3.0_.../CompHabCores.tif", "lo": 0, "hi": 1, "mode": true}

and a layer with years names them under `series`, `{year}` where the year goes:

  "series": {..., "at": [1984, 1985, 1995], "build": {"source": ".../landcover_{year}.tif"}}

What `build` does, for each file:

1. Warp. gdalwarp reprojects the GeoTIFF from BC Albers to Web Mercator onto
   whole z12 tiles (about 24 m a pixel here, near the 30 m of the data),
   nearest neighbour, so every pixel keeps a real value of the layer. Only the
   part of the study area (portal.md `limit`) the layer covers.
2. Quantise. Each value becomes one byte: 0 is no data, 1..255 the value
   scaled between the layer's lo and hi (its own minimum and maximum unless
   `build` gives them): byte = 1 + round((v - lo) / (hi - lo) * 254), read back
   as v = lo + (byte - 1) / 254 * (hi - lo). A layer's years share its lo and
   hi, so one colour table draws all of them. `inspect` prints this as a
   table before anything is built.
3. Tile. The bytes are cut into 256 px tiles, each saved as a greyscale,
   lossless WebP (a value must come back exactly), for z12 up to z6. Each
   shallower zoom keeps one real pixel of every 2x2 block below it -- or, with
   `mode` (classes and categories), the commonest of the four -- never an
   average, so a zoomed-out map scores the same as the detail.
4. Pack. The tiles go into an MBTiles file (SQLite), which `pmtiles convert`
   turns into one .pmtiles file: one file a layer, read a tile at a time over
   plain HTTP range requests, no tile server needed.
5. Sample. The full-detail bytes at every 8th z12 pixel on a grid every
   layer shares: <id>.sample.webp, which the Sandbox and the story's charts
   count areas from (the tiles above z12 can't be counted: a layer of
   classes keeps the commonest of each 2x2 there).
6. Record. Into the layer's `built` in layers.built.json (by id; layers.json
   is only what people write): lo, hi, a 64-bin
   histogram, the sample's grid and its count of each byte; for a layer of a
   few set values, the exact value each byte stands for (`values`: a byte's
   place between lo and hi can be several percent off a small value); and a
   hash of each file built (`files`), which the tile host's must match before
   the site will build (check-data.mjs). A series' years into `series.built`.

Needs GDAL and the pmtiles CLI (brew install gdal pmtiles), numpy and Pillow,
and Rich for its look in the terminal (plain lines without it).
Files land in public/tiles/values/ (not committed); `upload` puts them in the
R2 bucket behind tiles.example.org with wrangler (npx wrangler login), each
under its path in public/tiles -- layers and outlines in this version's own
folder there (v2/) -- and writes <portal>/tiles-manifest.json (path ->
hash of its bytes). Commit the manifest: the site's addresses for the map
files, and the offline cache's version, are made from it, so a changed file
reaches people who had the old one.
"""
import argparse, hashlib, io, json, math, os, re, sqlite3, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path

import numpy as np
from PIL import Image

from portal import PORTAL, data_folder, tiles as portal_tiles

# The source folder is read only: without this, GDAL saves what it works out
# (statistics, histograms) in an .aux.xml beside each GeoTIFF.
os.environ["GDAL_PAM_ENABLED"] = "NO"

ROOT = Path(__file__).resolve().parents[2]
CONFIG = PORTAL / "layers.json"
# What the build records about each layer (its `built`, and the years made of
# a layer with years), by id: written only here, never by hand, so a rebuild
# never touches the file people edit. The pages join the two by id
# (shared/layers-file.mjs).
BUILT = PORTAL / "layers.built.json"
OUT = ROOT / "public/tiles/values"
# The folder the GeoTIFFs are in: --data, $ECOSCAPES_DATA, or the source
# portal.md's data: names, from ~/.config/ecoscapes/sources.json (portal.py).
# Not strict: the data check runs where there are no GeoTIFFs (a deploy);
# the commands that read them say so when there's no folder.
DATA = data_folder(strict=False) or ""

MAXZ, MINZ, TILE = 12, 6, 256
HALF = 20037508.342789244
# One z12 pixel in every SAMPLE along each axis -- about every 200 m here.
# Taken, not averaged, so an area counted from it is the area at full detail.
SAMPLE = 8
# A layer of no more distinct values than this has each written down exactly
# (`built.values`), and a conversion table a row a value.
FEW = 64
PREVIEWS = Path(os.path.expanduser("~/.cache/ecoscapes-layers/previews"))
MANIFEST = PORTAL / "tiles-manifest.json"
TILES = ROOT / "public/tiles"
# Where this version's files sit on the tile host (portal.md's tiles:, as the
# site reads it: shared/tiles.mjs): layers and outlines in the version's own
# folder, as VALUES_ON_HOST and OUTLINES_ON_HOST in shared/lib/paths.ts; the
# basemap, terrain and fonts at the top. $BUCKET overrides the bucket.
TILES_AT = portal_tiles()
ON_HOST = {"values/": f"{TILES_AT['folder']}values/", "outlines/": f"{TILES_AT['folder']}outlines/"}
BUCKET = os.environ.get("BUCKET") or TILES_AT["bucket"]
HOST = TILES_AT["host"] or ("the site's own /map-files/" if TILES_AT["bucket"] else "the tile host")
OUTLINE_CONFIG = PORTAL / "outlines.json"



# layers.json, laid out to be read: two-space indents, anything short on one
# line (a colour stop, a label, a list of years), long lists of numbers
# wrapped, a blank line between layers, and what the build records (`built`)
# last in each. The same data however it's laid out: only easier on the eye.
WIDTH = 100


def to_json(v, ind=0):
    pad, inner = " " * ind, " " * (ind + 2)
    flat = json.dumps(v, ensure_ascii=False, separators=(", ", ": "))
    if not isinstance(v, (dict, list)) or not v or ind + len(flat) <= WIDTH:
        return flat
    plain = all(isinstance(x, (int, float, str)) and not isinstance(x, bool) for x in v)
    short = len(v) > 12 and all(len(json.dumps(x, ensure_ascii=False, separators=(", ", ": "))) <= 24 for x in v)
    if isinstance(v, list) and (plain or short):
        # A long list of numbers, or of short pairs (a palette's colour
        # stops): as many to a line as fit.
        lines, line = [], []
        for x in (json.dumps(x, ensure_ascii=False, separators=(", ", ": ")) for x in v):
            if line and len(inner) + len(", ".join(line + [x])) + 1 > WIDTH:
                lines.append(", ".join(line))
                line = []
            line.append(x)
        lines.append(", ".join(line))
        return "[\n" + ",\n".join(inner + l for l in lines) + "\n" + pad + "]"
    if isinstance(v, list):
        return "[\n" + ",\n".join(inner + to_json(x, ind + 2) for x in v) + "\n" + pad + "]"
    return "{\n" + ",\n".join(f"{inner}{json.dumps(k, ensure_ascii=False)}: {to_json(x, ind + 2)}" for k, x in v.items()) + "\n" + pad + "}"


# Entries another portal's layers are borrowed by ({"from": ..., "pick": [...]}),
# kept where they stand in layers.json: this portal doesn't build or upload them.
_borrowed = []


# A synced portal (layer sync, docs/LAYER-SPEC.md): its layers.index.json is the
# list, and its layers.json only changes to it by id, as the pages join them
# (shared/layers-file.mjs).
INDEX = PORTAL / "layers.index.json"
SYNCED = INDEX.exists()


def index_layers():
    """A synced portal's layers, with its layers.json's changes, as the pages read them."""
    index = json.loads(INDEX.read_text())
    changes = json.loads(CONFIG.read_text()) if CONFIG.exists() else []
    by = {o["id"]: o for o in changes}
    out = []
    for i, e in enumerate(index["layers"]):
        o = by.get(e["id"])
        if o and o.get("hide"):
            continue
        if o:
            e = {**e, **o, **{k: {**e[k], **o[k]} for k in ("map", "series") if e.get(k) and o.get(k)}}
            e.pop("order", None)
        out.append((o.get("order", i) if o else i, i, e))
    return [e for _, _, e in sorted(out, key=lambda x: (x[0], x[1]))]


def load_layers():
    """This portal's own layers, each with what its build recorded
    (layers.built.json) put back in, as `built` and its series' `built`. An
    entry that still has its own `built` (as layers.json did before 19 Nov)
    keeps it, and the next save moves it out."""
    global _borrowed
    if SYNCED:
        return index_layers()
    entries = json.loads(CONFIG.read_text())
    _borrowed = [(i, e) for i, e in enumerate(entries) if "from" in e]
    own = [e for e in entries if "from" not in e]
    built = json.loads(BUILT.read_text()) if BUILT.exists() else {}
    for e in own:
        tif_paths(e)
        b = built.get(e["id"]) or {}
        if "built" in b and "built" not in e:
            e["built"] = b["built"]
        if "years" in b and e.get("series") is not None and "built" not in e["series"]:
            e["series"]["built"] = b["years"]
    return own


def save_layers(layers):
    """layers.json (what people write) and layers.built.json (what the build
    recorded), from the layers as the tool holds them."""
    global WROTE
    WROTE = True
    built, out = {}, []
    for e in layers:
        e = dict(e)
        tif_names(e)
        rec = {}
        if "built" in e:
            rec["built"] = e.pop("built")
        if e.get("series") and "built" in e["series"]:
            e["series"] = dict(e["series"])
            rec["years"] = e["series"].pop("built")
        if rec:
            built[e["id"]] = rec
        out.append(e)
    for i, e in _borrowed:
        out.insert(min(i, len(out)), e)
    CONFIG.write_text("[\n" + ",\n\n".join("  " + to_json(e, 2) for e in out) + "\n]\n")
    BUILT.write_text("{\n" + ",\n\n".join(f"  {json.dumps(k)}: " + to_json(v, 2) for k, v in built.items()) + "\n}\n")

def host_key(f):
    """Where a file under public/tiles goes on the tile host."""
    for here, there in ON_HOST.items():
        if f.startswith(here):
            return there + f[len(here):]
    return f


def study_limit():
    """The study area's [[w, s], [e, n]] from <portal>/portal.md."""
    text = (PORTAL / "portal.md").read_text()
    m = re.search(r"^limit:\s*\[\[([-\d.]+),\s*([-\d.]+)\],\s*\[([-\d.]+),\s*([-\d.]+)\]\]", text, re.M)
    return tuple(float(x) for x in m.groups())


LIMIT = study_limit()


def tile_x(lon, z):
    return int((lon + 180) / 360 * 2**z)


def tile_y(lat, z):
    r = math.radians(lat)
    return int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * 2**z)


def px(lon, lat):
    """A point as z12 pixel coordinates."""
    r = math.radians(lat)
    n = 2**MAXZ * TILE
    return (lon + 180) / 360 * n, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n


def sample_grid():
    """The shared sample grid over the study area: its z12 pixel origin and size."""
    gx0, gy0 = px(LIMIT[0], LIMIT[3])
    gx1, gy1 = px(LIMIT[2], LIMIT[1])
    gx0, gy0 = int(gx0) // SAMPLE * SAMPLE, int(gy0) // SAMPLE * SAMPLE
    return gx0, gy0, math.ceil((gx1 - gx0) / SAMPLE), math.ceil((gy1 - gy0) / SAMPLE)


def to_bytes(arr, lo, hi, f=None):
    """Step 2: values to bytes -- 0 no data, 1..255 from lo to hi. `f`: where
    there's data (the finite values, unless given)."""
    span = (hi - lo) or 1.0
    q = np.zeros(arr.shape, dtype=np.uint8)
    if f is None:
        f = np.isfinite(arr)
    q[f] = 1 + np.clip(np.rint((arr[f] - lo) / span * 254), 0, 254).astype(np.uint8)
    return q


def read_back(byte, lo, hi):
    """A byte as its value again, as the pages read it."""
    return lo + (byte - 1) / 254 * (hi - lo)


def digest(path):
    """A file's hash, as shared/tools/layer.py upload writes them in its manifest."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def webp(t):
    buf = io.BytesIO()
    Image.fromarray(t, "L").save(buf, "WEBP", lossless=True, method=6)
    return buf.getvalue()


def commonest(q):
    """Each 2x2 block of bytes as the value most of it holds (the top-left
    first on a tie). Data over no data: a block holding any data never goes
    blank."""
    a, b, c, d = q[0::2, 0::2], q[0::2, 1::2], q[1::2, 0::2], q[1::2, 1::2]
    out = a.copy()
    pa = (a == b) | (a == c) | (a == d)
    pb = (b == c) | (b == d)
    pc = c == d
    m = ~pa & pb
    out[m] = b[m]
    m = ~pa & ~pb & pc
    out[m] = c[m]
    for x in (b, c, d):
        m = out == 0
        out[m] = x[m]
    return out


def warp(tif, tmp):
    """Step 1: the GeoTIFF on whole z12 Web Mercator tiles over the part of the
    study area it covers, as float32 with NaN for no data, and the tile it
    starts at."""
    info = json.loads(subprocess.check_output(["gdalinfo", "-json", tif]))
    ring = info["wgs84Extent"]["coordinates"][0]
    w = max(LIMIT[0], min(p[0] for p in ring))
    e = min(LIMIT[2], max(p[0] for p in ring))
    s = max(LIMIT[1], min(p[1] for p in ring))
    n = min(LIMIT[3], max(p[1] for p in ring))
    # Whole z12 tiles, a multiple of 2^(MAXZ-MINZ) of them, so every shallower
    # zoom is an exact 2x2 reduction of the one below.
    step = 2 ** (MAXZ - MINZ)
    x0 = tile_x(w, MAXZ) // step * step
    y0 = tile_y(n, MAXZ) // step * step
    x1 = (tile_x(e, MAXZ) // step + 1) * step
    y1 = (tile_y(s, MAXZ) // step + 1) * step
    size = 2 * HALF / 2**MAXZ
    te = [x0 * size - HALF, HALF - y1 * size, x1 * size - HALF, HALF - y0 * size]
    W, H = (x1 - x0) * TILE, (y1 - y0) * TILE
    raw = os.path.join(tmp, "v.bin")
    r = subprocess.run([
        "gdalwarp", "-q", "-overwrite", "-t_srs", "EPSG:3857",
        "-te", *map(str, te), "-ts", str(W), str(H),
        "-r", "near", "-ot", "Float32", "-dstnodata", "nan",
        "-of", "ENVI", "-wo", "NUM_THREADS=ALL_CPUS", "-multi", tif, raw,
    ], stderr=subprocess.PIPE, text=True)
    # GDAL's note that NAD83 to WGS84 can be done more than one way (they
    # differ by under a metre here) is left out; anything else it says is said.
    for line in r.stderr.splitlines():
        if line.strip() and "Several coordinate operations" not in line:
            say("  gdalwarp: " + line)
    if r.returncode:
        sys.exit(f"gdalwarp failed on {tif}")
    v = np.fromfile(raw, dtype=np.float32).reshape(H, W)
    return v, x0, y0, (w, s, e, n)


def build_file(tif, out, opts, lo=None, hi=None, sample=False):
    """Steps 1 to 5 for one GeoTIFF into one .pmtiles file. Returns its stats."""
    try:
        name = str(Path(out).relative_to(OUT))
    except ValueError:
        name = Path(out).name
    with working(f"Reprojecting {name}") as status:
        return _build_file(tif, out, opts, lo, hi, sample, lambda t: status(t.format(name=name)))


def _build_file(tif, out, opts, lo, hi, sample, status):
    with tempfile.TemporaryDirectory() as tmp:
        t0 = time.time()
        v, x0, y0, (w, s, e, n) = warp(tif, tmp)
        if "scale" in opts:
            v *= opts["scale"]
        ok = np.isfinite(v)
        if not ok.any():
            sys.exit(f"{tif}: no data inside the study area")
        say(dim(f"  warp      reprojected to Web Mercator on whole z{MAXZ} tiles, nearest neighbour: {v.shape[1]:,} x {v.shape[0]:,} px"
                f" (about {2 * HALF / 2**MAXZ / TILE * math.cos(math.radians((s + n) / 2)):.0f} m each here), {w:.2f} to {e:.2f}, {s:.2f} to {n:.2f};"
                f" {ok.mean() * 100:.1f}% of it has data; {time.time() - t0:.0f} s"))
        vok = v[ok]
        given = lo is not None or hi is not None
        lo = float(vok.min()) if lo is None else lo
        hi = float(vok.max()) if hi is None else hi
        hist, _ = np.histogram(vok, bins=64, range=(lo, hi))
        stats = {"lo": lo, "hi": hi, "hist": hist.tolist()}
        eps = ((hi - lo) or 1.0) * 1e-6
        outside = int((vok < lo - eps).sum() + (vok > hi + eps).sum())
        if outside:
            say(f"  WARNING: {outside:,} pixels lie outside lo..hi ({lo:g}..{hi:g}) and are stored as its ends")
        # Its distinct values, where they are few: each written down exactly.
        distinct = np.unique(vok)
        if len(distinct) <= FEW:
            stats["distinct"] = [float(x) for x in distinct]
        say(dim(f"  quantise  values {lo:g} to {hi:g}{' (set in layers.json)' if given else ' (its own lowest and highest)'} stored as bytes 1 to 255,"
                f" a byte a step of {((hi - lo) or 1) / 254:.4g}; 0 is no data; "
                + (f"{len(distinct)} distinct values" if len(distinct) <= FEW else f"{len(distinct):,} distinct values or more")))
        del vok, distinct

        # Step 2: values to bytes.
        def quantise(arr, f=None):
            return to_bytes(arr, lo, hi, f)

        H, W = v.shape
        if sample:
            status("Sampling {name}")
            # Step 5: the area sample, from the full-detail values.
            gx0, gy0, gw, gh = sample_grid()
            cols = gx0 + SAMPLE * np.arange(gw) - x0 * TILE
            rows = gy0 + SAMPLE * np.arange(gh) - y0 * TILE
            ci = np.nonzero((cols >= 0) & (cols < W))[0]
            ri = np.nonzero((rows >= 0) & (rows < H))[0]
            smp = np.zeros((gh, gw), dtype=np.uint8)
            smp[np.ix_(ri, ci)] = quantise(v[np.ix_(rows[ri], cols[ci])])
            stats["sample"] = {"x0": gx0, "y0": gy0, "w": gw, "h": gh, "step": SAMPLE, "z": MAXZ}
            stats["bytes"] = np.bincount(smp.ravel(), minlength=256)[1:].tolist()
            Path(out).parent.mkdir(parents=True, exist_ok=True)
            Image.fromarray(smp, "L").save(str(out).replace(".pmtiles", ".sample.webp"), "WEBP", lossless=True, method=6)
            say(dim(f"  sample    a point every {SAMPLE} z{MAXZ} pixels over the study area: {gw} x {gh}, {int((smp > 0).sum()):,} with data (what areas are counted from)"))

        # Steps 3 and 4: tiles, zoom by zoom, into an MBTiles file.
        mb = os.path.join(tmp, "v.mbtiles")
        db = sqlite3.connect(mb)
        db.execute("create table metadata (name text, value text)")
        db.execute("create table tiles (zoom_level int, tile_column int, tile_row int, tile_data blob)")
        meta = {
            "name": Path(out).stem, "format": "webp", "type": "overlay", "minzoom": MINZ, "maxzoom": MAXZ,
            "bounds": f"{w},{s},{e},{n}",
            "description": f"values: lo={lo} hi={hi}; byte 0 = no data, v = lo + (b-1)/254*(hi-lo)",
        }
        db.executemany("insert into metadata values (?, ?)", [(k, str(x)) for k, x in meta.items()])
        count = 0
        level, q = v, None
        mode = opts.get("mode", False)
        with ThreadPoolExecutor(os.cpu_count() or 4) as pool:  # Pillow lets go of the GIL to encode
            per = []
            for z in range(MAXZ, MINZ - 1, -1):
                status(f"Tiling {{name}} at z{z} ({count:,} tiles so far)")
                before = count
                f = 2 ** (MAXZ - z)
                if mode:
                    q = quantise(level, ok) if z == MAXZ else commonest(q)
                else:
                    q = quantise(level, ok if z == MAXZ else None)
                for ty in range(q.shape[0] // TILE):
                    row = [(tx, q[ty * TILE:(ty + 1) * TILE, tx * TILE:(tx + 1) * TILE]) for tx in range(q.shape[1] // TILE)]
                    row = [(tx, t) for tx, t in row if t.any()]
                    for (tx, t), data in zip(row, pool.map(webp, [t for _, t in row])):
                        x, y = x0 // f + tx, y0 // f + ty
                        db.execute("insert into tiles values (?, ?, ?, ?)", (z, x, 2**z - 1 - y, data))
                        count += 1
                per.append(f"z{z} {count - before:,}")
                if z > MINZ and not mode:
                    level = level[::2, ::2]
        say(dim(f"  tile      256 px lossless greyscale WebP tiles, each zoom out keeping {'the commonest' if mode else 'one real'} pixel of every 2 x 2: {', '.join(per)}"))
        db.commit()
        db.close()
        Path(out).parent.mkdir(parents=True, exist_ok=True)
        status("Packing {name}")
        subprocess.check_call(["pmtiles", "convert", mb, str(out)], stdout=subprocess.DEVNULL)
    say(dim("  pack      the tiles into one .pmtiles file, which the map reads a tile at a time"))
    say(f"  wrote {rel(out)}: {count:,} tiles z{MINZ}-z{MAXZ}, {os.path.getsize(out) / 1e6:.1f} MB")
    if sample:
        say(f"  wrote {rel(str(out).replace('.pmtiles', '.sample.webp'))}: {gw} x {gh} points, one every {SAMPLE} z{MAXZ} pixels")
    return stats


# ---- The run record -----------------------------------------------------------
# Every run that changes something (a layer built, uploaded, added or its words
# or colours changed) is written down as it goes, in the portal's layer-runs/
# folder: when, from which commit, on which machine's data, and every line it
# said, each with the time it was said. Committed with the files it changed, so
# anyone can see later what was done to a layer and when.
RUNS = PORTAL / "layer-runs"
CHANGING = {"build", "upload", "make", "new", "fill", "style"}
_record = None
WROTE = False  # set once a run has written a layer file or sent one up
ANSI = re.compile(r"\033\[[0-9;]*m")


def record(text):
    if _record:
        stamp = time.strftime("%H:%M:%S")
        for line in ANSI.sub("", str(text)).split("\n"):
            _record.write(f"{stamp}  {line}\n" if line.strip() else "\n")
        _record.flush()


def start_record(a):
    """Open this run's record, if it's a run that changes something."""
    global _record
    if a.cmd not in CHANGING or getattr(a, "dry_run", False):
        return
    import atexit, platform, shlex
    RUNS.mkdir(exist_ok=True)
    what = " ".join(getattr(a, "ids", None) or []) or ("all" if getattr(a, "all", False) else "") or Path(getattr(a, "tif", "") or "").stem
    name = f"{time.strftime('%Y-%m-%d %H%M%S')} {a.cmd}{' ' + what if what else ''}"[:90]
    path = RUNS / (re.sub(r"[^\w .,-]", "_", name) + ".txt")
    _record = path.open("w", encoding="utf-8")
    commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, cwd=ROOT).stdout.strip()
    started = time.time()
    _record.write(f"layer.py {' '.join(shlex.quote(x) for x in sys.argv[1:])}\n"
                  f"  portal   {rel(PORTAL)}\n  started  {time.strftime('%Y-%m-%d %H:%M:%S %Z')}\n"
                  f"  by       {os.environ.get('USER', '?')} on {platform.node()}, from commit {commit or '?'}\n"
                  f"  data     {DATA or '(none)'}\n  tiles    R2 bucket {BUCKET or '(none named)'}, read at {HOST}/{TILES_AT['folder']}\n\n")

    def end():
        _record.write(f"\n{time.strftime('%H:%M:%S')}  finished after {time.time() - started:.0f}s\n")
        _record.close()
        # A run that in the end changed nothing (an upload of files already
        # there, a question answered no) isn't kept.
        if not WROTE:
            path.unlink(missing_ok=True)
            try:
                RUNS.rmdir()  # only if it's now empty
            except OSError:
                pass
    atexit.register(end)
    say(dim(f"  (this run is written down in {rel(path)})"))


# ---- The terminal ------------------------------------------------------------
# Drawn as Claude Code draws its own, with Rich (pip install rich): an orange
# dot by each step, a spinner and the seconds taken while something runs, a
# tick or a cross by each check, warnings in yellow, tables set in columns.
# Without Rich, or written to a file or a pipe, the same words as plain lines.
try:
    from rich import box
    from rich.console import Console
    from rich.padding import Padding
    from rich.progress import Progress, ProgressColumn, SpinnerColumn, TextColumn
    from rich.prompt import Confirm
    from rich.spinner import SPINNERS
    from rich.table import Table
    from rich.text import Text

    CON = Console(stderr=True, highlight=False)
    RICH = CON.is_terminal
except ImportError:
    CON, RICH = None, False

# Claude's orange, and its spinner: a star that turns over.
ORANGE = "#d97757"
if RICH:
    SPINNERS["claude"] = {"interval": 120, "frames": ["·", "✢", "✳", "✶", "✻", "✽", "✻", "✶", "✳", "✢"]}

    class Seconds(ProgressColumn):
        """The time taken so far, as Claude Code shows it: (12s)."""
        def render(self, task):
            return Text(f"({int(task.elapsed or 0)}s)", style="dim")

# A line's opening word, drawn as a mark: (what it starts with, the mark, its colour).
MARKS = [
    (re.compile(r"^(\s*)ok    "), "✓ ", "green"),
    (re.compile(r"^(\s*)FAIL  "), "✗ ", "bold red"),
    (re.compile(r"^(\s*)FAILED: "), "✗ ", "bold red"),
    (re.compile(r"^(\s*)WARNING: "), "⚠ ", "yellow"),
    (re.compile(r"^(\s*)! "), "⚠ ", "yellow"),
    (re.compile(r"^(\s*)up    "), "↑ ", "green"),
    (re.compile(r"^(\s*)--    "), "– ", "dim"),
]


QUIET = False  # new --all: each entry worked out without saying so


def say(text=""):
    if QUIET:
        return
    record(text)
    if not RICH:
        print(text, file=sys.stderr, flush=True)
        return
    t = Text.from_ansi(text)
    for pat, mark, style in MARKS:
        m = pat.match(t.plain)
        if m:
            rest = t[m.end():]
            if style != "green":
                rest.stylize(style.replace("bold ", ""))
            t = Text.assemble(m.group(1), (mark, style), rest)
            break
    CON.print(t, soft_wrap=True)


def heading(text, aside=""):
    """A step begun: a line to itself, after a blank one, with Claude's dot."""
    if QUIET:
        return
    if not RICH:
        return say("\n" + bold(text) + (dim(aside) if aside else ""))
    record("\n" + text + aside)
    CON.print()
    CON.print(Text.assemble(("⏺ ", ORANGE), (text, "bold"), (aside, "dim")))


_spinning = None


@contextmanager
def working(text):
    """A spinner, the words beside it and the seconds so far, while the block
    runs; gone once it's done. Yields a function that changes the words. One
    inside another changes the words of the one already going."""
    global _spinning
    if not RICH:
        yield lambda t: None
        return
    if _spinning:
        p, task = _spinning
        before = p.tasks[0].description
        p.update(task, description=text)
        try:
            yield lambda t: p.update(task, description=t)
        finally:
            p.update(task, description=before)
        return
    p = Progress(SpinnerColumn("claude", style=ORANGE), TextColumn("{task.description}…", style=ORANGE, markup=False),
                 Seconds(), console=CON, transient=True)
    with p:
        task = p.add_task(text, total=None)
        _spinning = (p, task)
        try:
            yield lambda t: p.update(task, description=t)
        finally:
            _spinning = None


def rel(path):
    """A path as it's said: from the repo's root where it's inside it."""
    try:
        return str(Path(path).resolve().relative_to(ROOT))
    except ValueError:
        return str(path)


def source(path, must=True):
    """A layer's GeoTIFF: its path in the data folder (or a path of its own)."""
    if not DATA:
        sys.exit("No data folder: name one in portal.md (data: source:, found in ~/.config/ecoscapes/sources.json),\n"
                 "or give --data or $ECOSCAPES_DATA.")
    p = Path(DATA) / path
    if not p.exists():
        if must:
            sys.exit(f"no such file: {p}\n(the data folder is {DATA}; --data or $ECOSCAPES_DATA to point elsewhere)")
        return None
    return str(p)


# layers.json names each GeoTIFF by its file name alone, so the data folder's
# folders can be renamed or reorganised without breaking a layer. Found here
# anywhere in the data folder when the layers are loaded, and written back as
# the name when they're saved; the rest of this tool works with the path.
_tifs = None


def tif_index():
    """Every GeoTIFF in the data folder, by file name: its paths there."""
    global _tifs
    if _tifs is None:
        _tifs = {}
        if DATA and Path(DATA).is_dir():
            for dirpath, dirs, names in os.walk(DATA):
                dirs[:] = [d for d in dirs if not d.startswith(".")]
                for n in names:
                    if n.lower().endswith((".tif", ".tiff")):
                        _tifs.setdefault(n, []).append(os.path.relpath(os.path.join(dirpath, n), DATA))
    return _tifs


def find_tif(name, years=()):
    """A GeoTIFF's path in the data folder, from its file name (a name with
    {year} in it found by its years). A path is kept as it is; a name not
    found is kept as the name, for source() to say it's missing."""
    if "/" in name:
        return name
    idx = tif_index()
    for n in ([name.format(year=y) for y in years] if "{year}" in name else [name]):
        hits = idx.get(n) or []
        if len(hits) > 1:
            sys.exit(f"{n} is in the data folder twice ({', '.join(hits)}): rename one, so a layer can name it")
        if hits:
            return str(Path(hits[0]).parent / name) if "{year}" in name else hits[0]
    return name


def tif_paths(e):
    """A layer's GeoTIFFs as paths (on load)."""
    e["build"]["source"] = find_tif(e["build"]["source"])
    t = e.get("series")
    if t and t.get("build", {}).get("source"):
        t["build"]["source"] = find_tif(t["build"]["source"], t.get("at") or t.get("years") or ())


def tif_names(e):
    """A layer's GeoTIFFs as file names (on save)."""
    e["build"] = {**e["build"], "source": Path(e["build"]["source"]).name}
    t = e.get("series")
    if t and t.get("build", {}).get("source"):
        e["series"] = {**t, "build": {**t["build"], "source": Path(t["build"]["source"]).name}}


def imagery_palette(tifs):
    """The 255 colours a picture layer's years share (kind "imagery": the
    satellite composites): a median cut of every year, read small, pure black
    (no data) left out. Each pixel is then stored as its place in this list,
    one byte like any other layer's, and the pages colour it from the list."""
    with tempfile.TemporaryDirectory() as tmp:
        px = []
        for k, tif in enumerate(tifs):
            raw = os.path.join(tmp, f"{k}.bin")
            subprocess.check_call(["gdal_translate", "-q", "-outsize", "1600", "0", "-of", "ENVI", "-co", "INTERLEAVE=BIP", tif, raw])
            info = json.loads(subprocess.check_output(["gdalinfo", "-json", raw]))
            w, h = info["size"]
            a = np.fromfile(raw, dtype=np.uint8).reshape(h, w, -1)[..., :3].reshape(-1, 3)
            px.append(a[a.any(axis=1)])
        a = np.concatenate(px)
        side = int(math.sqrt(len(a)))
        img = Image.fromarray(a[: side * side].reshape(side, side, 3), "RGB")
        pal = img.quantize(255, method=Image.Quantize.MEDIANCUT, kmeans=2).getpalette()[: 255 * 3]
    return [tuple(pal[i * 3: i * 3 + 3]) for i in range(255)]


def imagery_values(tif, palette, tmp):
    """A satellite picture as values, ready for the same build as every
    layer: each pixel its place in the layer's palette (1..255; 0, from pure
    black, no data), as a one-band raster on the picture's own grid. Returns
    its path (a VRT over the raw bytes, keeping the picture's projection)."""
    info = json.loads(subprocess.check_output(["gdalinfo", "-json", tif]))
    w, h = info["size"]
    stem = os.path.join(tmp, Path(tif).stem)
    subprocess.check_call(["gdal_translate", "-q", "-of", "ENVI", "-co", "INTERLEAVE=BIP", "-b", "1", "-b", "2", "-b", "3", tif, stem + ".rgb"])
    rgb = np.fromfile(stem + ".rgb", dtype=np.uint8).reshape(h, w, 3)
    # A palette image has 256 places and the list 255 colours: the last place
    # is given the list's darkest colour again, and a pixel put there is moved
    # to that colour's own place. (It was black once, and place 255 + 1 is 0
    # in a byte: every pixel nearer black than any colour in the list -- deep
    # shadow, dark water -- came out as no data, a hole in the picture.)
    dark = min(range(len(palette)), key=lambda i: sum(palette[i]))
    pal = Image.new("P", (1, 1))
    pal.putpalette([c for c3 in palette for c in c3] + list(palette[dark]))
    q = np.zeros((h, w), dtype=np.uint8)
    for r in range(0, h, 2048):
        band = Image.fromarray(np.ascontiguousarray(rgb[r:r + 2048]), "RGB")
        idx = np.asarray(band.quantize(palette=pal, dither=Image.Dither.NONE)).astype(np.int16)
        idx[idx == 255] = dark
        q[r:r + 2048] = (idx + 1).astype(np.uint8)
    # Pure black is the picture's own no data.
    q[~rgb.any(axis=2)] = 0
    del rgb
    os.remove(stem + ".rgb")
    q.tofile(stem + ".idx")
    gt = ", ".join(repr(x) for x in info["geoTransform"])
    wkt = info["coordinateSystem"]["wkt"].replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    Path(stem + ".vrt").write_text(
        f'<VRTDataset rasterXSize="{w}" rasterYSize="{h}"><SRS>{wkt}</SRS><GeoTransform>{gt}</GeoTransform>'
        f'<VRTRasterBand dataType="Byte" band="1" subClass="VRTRawRasterBand"><NoDataValue>0</NoDataValue>'
        f'<SourceFilename relativetoVRT="1">{Path(stem).name}.idx</SourceFilename><ImageOffset>0</ImageOffset>'
        f'<PixelOffset>1</PixelOffset><LineOffset>{w}</LineOffset></VRTRasterBand></VRTDataset>')
    return stem + ".vrt"


def layer_files(e):
    """A built layer's files, as paths under public/tiles."""
    out = [f"values/{e['id']}.pmtiles", f"values/{e['id']}.sample.webp"]
    out += [f"values/{e['id']}/{y}.pmtiles" for y in (e.get("series") or {}).get("built") or []]
    return out


def exact_values(e, lo, hi, distinct):
    """For a layer of a few set values: the exact value each byte stands for
    ({byte: value}), or None where there are many. Two values that land on one
    byte can't be told apart again: said, and that byte left to read as its
    place between lo and hi."""
    if distinct is None or len(distinct) > FEW:
        return None
    vals = np.array(sorted(distinct), dtype=np.float32)
    by = {}
    for v, b in zip(vals.tolist(), to_bytes(vals, lo, hi).tolist()):
        by.setdefault(b, []).append(v)
    out = {}
    for b, vs in sorted(by.items()):
        if len(vs) > 1:
            say(f"  WARNING: {', '.join(f'{x:g}' for x in vs)} all become byte {b}: they are one value on the map. "
                f"Narrow lo..hi ({lo:g}..{hi:g}) in its `build`, or leave them merged.")
        else:
            out[str(b)] = round(vs[0], 6)
    return out


def build_layer(e):
    """Steps 1 to 6 for a layer: its file, its years, and what they hold
    written into the layer's entry."""
    global WROTE
    WROTE = True
    b = e["build"]
    t = e.get("series")
    years = t["at"] if t and t.get("build") else []
    heading(f"{e['id']}: building {1 + len(years)} file{'s' if years else ''}", f"   from {DATA}")
    t0 = time.time()
    if e["kind"] == "imagery":
        # A satellite picture: its three bands made one value a pixel, its
        # place in a palette its years share, which becomes its colours; then
        # built as every layer is, its places kept whole (mode) like classes.
        say("  a satellite picture: working out the 255 colours its years share")
        with working("Working out the palette"):
            palette = imagery_palette([source(t["build"]["source"].format(year=y)) for y in years] if years else [source(b["source"])])
        e["colours"] = [[i + 1, "#%02x%02x%02x" % rgb] for i, rgb in enumerate(palette)]
        opts = {"mode": True}
        with tempfile.TemporaryDirectory() as tmp:
            stats = build_file(imagery_values(source(b["source"]), palette, tmp), OUT / f"{e['id']}.pmtiles", opts, 1, 255, sample=True)
            stats.pop("distinct", None)
            for y in years:
                build_file(imagery_values(source(t["build"]["source"].format(year=y)), palette, tmp), OUT / e["id"] / f"{y}.pmtiles", opts, 1, 255)
    else:
        opts = {k: b[k] for k in ("mode", "scale") if k in b}
        lo, hi = b.get("lo"), b.get("hi")
        if years and (lo is None or hi is None):
            # The years share one lo and hi: the widest of them.
            say("  reading each year's range, for the lo and hi they share")
            los, his = [], []
            for y in years:
                with working(f"Reading {y}'s range"):
                    info = json.loads(subprocess.check_output(["gdalinfo", "-json", "-stats", source(t["build"]["source"].format(year=y))]))
                band = info["bands"][0]
                los.append(band["minimum"] * opts.get("scale", 1))
                his.append(band["maximum"] * opts.get("scale", 1))
            lo = min(los) if lo is None else lo
            hi = max(his) if hi is None else hi
        stats = build_file(source(b["source"]), OUT / f"{e['id']}.pmtiles", opts, lo, hi, sample=True)
        distinct = stats.pop("distinct", None)
        for y in years:
            ys = build_file(source(t["build"]["source"].format(year=y)), OUT / e["id"] / f"{y}.pmtiles", opts, stats["lo"], stats["hi"])
            yd = ys.pop("distinct", None)
            distinct = None if distinct is None or yd is None else sorted(set(distinct) | set(yd))
        values = exact_values(e, stats["lo"], stats["hi"], distinct)
        if values:
            stats["values"] = values
    e["built"] = stats
    if t:
        t["built"] = list(years)
    # Each file as built: what the tile host's copy must match.
    stats["files"] = {f: digest(TILES / f) for f in layer_files(e)}
    # And each GeoTIFF as it was when built (its size and when it was last
    # changed), so `changes` can tell when the Drive's copy moves on.
    stats["sources"] = {r: fingerprint(Path(DATA) / r) for _, r in layer_sources(e)}
    say(f"  recorded in {rel(BUILT)} (lo {stats['lo']:g}, hi {stats['hi']:g}"
        f"{', ' + str(len(stats['values'])) + ' exact values' if stats.get('values') else ''}); {time.time() - t0:.0f} s")


# ---- Looking at things -------------------------------------------------------
TTY = RICH or sys.stderr.isatty()
bold = (lambda t: f"\033[1m{t}\033[0m") if TTY else (lambda t: t)
dim = (lambda t: f"\033[2m{t}\033[0m") if TTY else (lambda t: t)
red = (lambda t: f"\033[31m{t}\033[0m") if TTY else (lambda t: t)
yellow = (lambda t: f"\033[33m{t}\033[0m") if TTY else (lambda t: t)


# Words in a table's cells that say how a thing stands, coloured to match.
GOOD = {"uploaded", "same"}
TODO = {"not built", "new", "changed", "GeoTIFF changed since"}
BAD = {"FAIL", "MISSING", "NOT FOUND"}


def cell(c):
    t = Text.from_ansi(str(c))
    if t.plain in GOOD:
        t.stylize("green")
    elif t.plain in TODO or t.plain.endswith("to upload") or t.plain.endswith("files here"):
        t.stylize("yellow")
    elif t.plain in BAD or "MISSING" in t.plain:
        t.stylize("bold red")
    return t


def table(head, rows, right=()):
    """Rows as columns in step; `right`: the columns set to the right."""
    if RICH:
        t = Table(box=box.SIMPLE_HEAD, show_edge=False, pad_edge=False, header_style="dim", border_style="dim")
        for k, h in enumerate(head):
            t.add_column(h, justify="right" if k in right else "left")
        for r in rows:
            t.add_row(*[cell(c) for c in r])
        return CON.print(Padding(t, (0, 0, 0, 2), expand=False))
    rows = [[str(c) for c in r] for r in rows]
    w = [max(len(head[k]), *(len(r[k]) for r in rows)) if rows else len(head[k]) for k in range(len(head))]
    line = lambda r: "  " + "  ".join(c.rjust(w[k]) if k in right else c.ljust(w[k]) for k, c in enumerate(r)).rstrip()
    say(dim(line(head)))
    for r in rows:
        say(line(r))


def swatch(hex_):
    """A colour as a block of it, where the terminal can show one."""
    if not TTY or not hex_:
        return hex_ or ""
    r, g, b = (int(hex_[i:i + 2], 16) for i in (1, 3, 5))
    return f"\033[48;2;{r};{g};{b}m  \033[0m {hex_}"


def colour_at(stops, v):
    """A value's colour through [value, colour] stops, as the pages draw it
    (shared/lib/value-tiles.ts `along`)."""
    rgb = lambda h: [int(h.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)]
    if v <= stops[0][0]:
        return rgb(stops[0][1])
    for (v0, c0), (v1, c1) in zip(stops, stops[1:]):
        if v <= v1:
            t = 0 if v1 == v0 else (v - v0) / (v1 - v0)
            return [a + (b - a) * t for a, b in zip(rgb(c0), rgb(c1))]
    return rgb(stops[-1][1])


def key_entry(e, v):
    """The key entry a value is drawn as: by its code where the layer has
    codes, else the entry whose colour it's drawn in (value-tiles.ts entryOf).
    (label, colour), or None."""
    legend = e.get("legend") or []
    if e.get("labels"):
        near = min(e["labels"], key=lambda x: abs(x["value"] - v))
        return next(((k["label"], k["colour"]) for k in legend if k["label"] == near["label"]), (near["label"] + " (not in the key)", ""))
    if e.get("colours") and legend:
        c = colour_at(e["colours"], v)
        k = min(legend, key=lambda k: sum((a - b) ** 2 for a, b in zip(c, [int(k["colour"].lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)])))
        return k["label"], k["colour"]
    return None


def source_facts(tif):
    """What a GeoTIFF is, from gdalinfo."""
    info = json.loads(subprocess.check_output(["gdalinfo", "-json", tif]))
    band = info["bands"][0]
    gt = info["geoTransform"]
    wkt = info["coordinateSystem"]["wkt"]
    ring = info["wgs84Extent"]["coordinates"][0]
    return {
        "size": info["size"], "bands": len(info["bands"]), "type": band["type"], "nodata": band.get("noDataValue"),
        "crs": re.search(r'"([^"]+)"', wkt).group(1), "projected": wkt.lstrip().startswith("PROJ"),
        "pixel": (abs(gt[1]), abs(gt[5])), "gt": gt, "wkt": wkt,
        "extent": (min(p[0] for p in ring), min(p[1] for p in ring), max(p[0] for p in ring), max(p[1] for p in ring)),
    }


def source_values(tif, scale=1.0):
    """A GeoTIFF's every value on its own grid (no warp): its distinct values
    and how many pixels of each, no data left out."""
    with tempfile.TemporaryDirectory() as tmp, working(f"Reading every value in {Path(tif).name}"):
        raw = os.path.join(tmp, "s.bin")
        subprocess.check_call(["gdal_translate", "-q", "-b", "1", "-ot", "Float32", "-of", "ENVI", tif, raw])
        a = np.fromfile(raw, dtype=np.float32)
    nodata = source_facts(tif)["nodata"]
    ok = np.isfinite(a)
    if nodata is not None and not (isinstance(nodata, float) and math.isnan(nodata)):
        ok &= a != np.float32(nodata)
    a = a[ok]
    if scale != 1.0:
        a *= np.float32(scale)
    values, counts = np.unique(a, return_counts=True)
    return values, counts


def encoding(e, values):
    """A layer's lo and hi as the build would take them, and where from."""
    b = e["build"]
    lo, hi = b.get("lo"), b.get("hi")
    built = e.get("built") or {}
    how = []
    for name, given, was, own in (("lo", lo, built.get("lo"), float(values.min())), ("hi", hi, built.get("hi"), float(values.max()))):
        how.append(f"{name} {given:g} (set in its build)" if given is not None else f"{name} {was:g} (as last built)" if was is not None else f"{name} {own:g} (its own {'minimum' if name == 'lo' else 'maximum'})")
    lo = lo if lo is not None else built.get("lo", float(values.min()))
    hi = hi if hi is not None else built.get("hi", float(values.max()))
    return lo, hi, how


def sample_bytes(e):
    """A built layer's area sample: its bytes, a row a row of the grid."""
    a = np.asarray(Image.open(OUT / f"{e['id']}.sample.webp"))
    return a if a.ndim == 2 else a[..., 0]


def sample_ha(e, smp):
    """The hectares at each byte in a sample: each point its share of the
    ground, as the pages weigh it (shared/lib/area-count.ts groundScale)."""
    s = e["built"]["sample"]
    n = 2 ** s["z"] * TILE
    cell = (s["step"] * 2 * HALF / n) ** 2 / 1e4
    e2 = 0.00669437999014
    ha = np.zeros(256)
    for r in range(s["h"]):
        lat = math.atan(math.sinh(math.pi * (1 - 2 * (s["y0"] + r * s["step"] + 0.5) / n)))
        ha += np.bincount(smp[r], minlength=256) * cell * math.cos(lat) ** 2 * (1 - e2) / (1 - e2 * math.sin(lat) ** 2) ** 2
    return ha, cell * math.cos(math.radians(50)) ** 2


def cmd_inspect(e, tif=None):
    """The GeoTIFF, how its values will be stored, and anything to put right
    before building. Returns how many warnings."""
    warnings = []
    tif = tif or source(e["build"]["source"], must=False)
    heading(f"{e['id']}: {e.get('name', '')}", f"   {e['kind']}")
    if not tif:
        say(f"  Source   NOT FOUND: {Path(DATA) / e['build']['source']}")
        return 1
    f = source_facts(tif)
    w, s_, e_, n = f["extent"]
    say(f"  Source   {tif}")
    say(f"           {f['size'][0]:,} x {f['size'][1]:,} px at {f['pixel'][0]:g} m, {f['crs']}, {f['type']}, {f['bands']} band{'s' if f['bands'] > 1 else ''}, no data {f['nodata']}")
    say(f"           modified {time.strftime('%d %b %Y %H:%M', time.localtime(os.path.getmtime(tif)))}; covers {w:.2f} to {e_:.2f}, {s_:.2f} to {n:.2f}")
    if f["nodata"] is None and e["kind"] != "imagery":
        warnings.append("the GeoTIFF names no no-data value: every pixel will count as data (a 0 or 255 meant as none included)")
    if w < LIMIT[0] or s_ < LIMIT[1] or e_ > LIMIT[2] or n > LIMIT[3]:
        say(f"           reaches past the study area's limit ({LIMIT[0]} to {LIMIT[2]}, {LIMIT[1]} to {LIMIT[3]}): only the part inside is built")
    t = e.get("series")
    if t and t.get("build"):
        missing = [y for y in t["at"] if not source(t["build"]["source"].format(year=y), must=False)]
        say(f"  Years    {', '.join(map(str, t['at']))}: {'all found' if not missing else 'NOT FOUND: ' + ', '.join(map(str, missing))}")
        if missing:
            warnings.append(f"no GeoTIFF for {', '.join(map(str, missing))}")
    if e["kind"] == "imagery":
        say("  Encoding a satellite picture: each pixel becomes its place (1 to 255) in a palette of 255 colours its years share;")
        say("           pure black is no data. No conversion table: the palette is worked out when it's built.")
        return finish_inspect(e, warnings)

    b = e["build"]
    values, counts = source_values(tif, b.get("scale", 1.0))
    ha = f["pixel"][0] * f["pixel"][1] / 1e4 if f["projected"] else None
    lo, hi, how = encoding(e, values)
    span = (hi - lo) or 1.0
    step = span / 254
    say(f"  Values   {len(values):,} distinct, {values.min():g} to {values.max():g}" + (f" (after x{b['scale']:g})" if "scale" in b else "")
        + f"; {counts.sum():,} pixels with data" + (f", {counts.sum() * ha:,.0f} ha" if ha else ""))
    say(f"  Encoding {how[0]}, {how[1]}: 254 steps of {step:g}")
    say(f"           zoomed out, {'the commonest of each 2x2 is kept (mode)' if b.get('mode') else 'one real pixel of each 2x2 is kept'}")
    # (Past the ends by more than a float's rounding, that is.)
    out = int(counts[(values < lo - span * 1e-6) | (values > hi + span * 1e-6)].sum())
    if out:
        warnings.append(f"{out:,} pixels ({out / counts.sum():.2%}) lie outside lo..hi and will be stored as its ends")
    bytes_ = to_bytes(values.astype(np.float32), lo, hi)
    if len(values) <= FEW:
        say(bold("\n  Conversion table") + dim("   each value in the GeoTIFF, the byte it's stored as, and what the pages make of it"))
        rows, seen = [], {}
        for v, c, by in zip(values.tolist(), counts.tolist(), bytes_.tolist()):
            back = read_back(by, lo, hi)
            off = back - v
            k = key_entry(e, v)
            note = ""
            if by in seen:
                note = f"SAME BYTE AS {seen[by]:g}"
                warnings.append(f"{seen[by]:g} and {v:g} both become byte {by}: one value on the map")
            seen.setdefault(by, v)
            if not (lo <= v <= hi):
                note = "outside lo..hi"
            reads = "exactly" if abs(off) < 1e-6 * max(1, abs(v)) else (f"{back:g} ({off / v:+.1%})" if v else f"{back:g}") + " -> exact value kept"
            rows.append([f"{v:g}", f"{c * ha:,.0f}" if ha else f"{c:,}", f"{c / counts.sum():.2%}", by, reads, k[0] if k else "", swatch(k[1]) if k else "", note])
        table(["value", "ha" if ha else "pixels", "share", "byte", "its place reads back", "key entry", "colour", ""], rows, right=(0, 1, 2, 3))
        if any("exact value kept" in r[4] for r in rows):
            say(dim("  Where a byte's place between lo and hi isn't its value, the build writes the exact value down (built.values) and the pages read that."))
        codes = {x["value"] for x in e.get("labels") or []}
        stray = [v for v in values.tolist() if codes and v not in codes]
        if stray:
            warnings.append(f"values with no label: {', '.join(f'{v:g}' for v in stray)}")
        unused = [x["label"] for x in e.get("labels") or [] if x["value"] not in set(values.tolist())]
        if unused:
            say(dim(f"  In its labels but not in the GeoTIFF: {', '.join(unused)}"))
    else:
        say(bold("\n  Conversion") + dim("   too many values for a row each: how they spread, and how closely a byte holds one"))
        say(f"  a value reads back to within {step / 2:g} of itself ({step / 2 / span:.2%} of the range); {len(set(bytes_.tolist()))} of the 255 bytes are used")
        cum = np.cumsum(counts) / counts.sum()
        qs = [(q, float(values[min(len(values) - 1, int(np.searchsorted(cum, q)))])) for q in (0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99)]
        say("  " + "   ".join(f"{int(q * 100)}%: {v:.4g}" for q, v in qs))
        hist, edges = np.histogram(values, bins=16, range=(lo, hi), weights=counts)
        top = hist.max() or 1
        for k, h in enumerate(hist):
            mid = (edges[k] + edges[k + 1]) / 2
            ke = key_entry(e, mid)
            say(f"  {edges[k]:>10.4g} to {edges[k + 1]:<10.4g} {'#' * int(round(h / top * 40)):<40} {h / counts.sum():6.1%}  {ke[0] if ke else ''}")
    return finish_inspect(e, warnings)


def finish_inspect(e, warnings):
    legend = e.get("legend") or []
    if e.get("labels"):
        names = [x["label"] for x in e["labels"]]
        for k in legend:
            if k["label"] not in names:
                warnings.append(f'its key has "{k["label"]}", which none of its labels is')
    elif e["kind"] != "imagery":
        cols = [k["colour"].lower() for k in legend]
        for c in sorted({c for c in cols if cols.count(c) > 1}):
            warnings.append(f"two key entries are both {c}: without labels (its values' codes) they can't be told apart")
    if e["kind"] != "imagery" and not legend:
        warnings.append("no legend yet: the map needs one (check-data.mjs)")
    # What `new` left to be written by hand.
    for where, text in (("name", e.get("name")), ("credit", e.get("credit")), ("map.about", (e.get("map") or {}).get("about")),
                        ("map.theme", (e.get("map") or {}).get("theme")), ("map.subtheme", (e.get("map") or {}).get("subtheme"))):
        if text and "TODO" in str(text):
            warnings.append(f"{where} still to write (TODO)")
    placeholders = [str(x["value"]) for x in e.get("labels") or [] if re.fullmatch(r"Class -?[\d.]+", x["label"])]
    if placeholders:
        warnings.append(f"label{'s' if len(placeholders) > 1 else ''} for {', '.join(placeholders)} still 'Class N': `style {e['id']}` looks in the Drive, else write them")
    if warnings:
        say(bold(f"\n  {len(warnings)} to look at"))
        for wn in dict.fromkeys(warnings):
            say(f"  ! {wn}")
    else:
        say("\n  Nothing to put right.")
    return len(warnings)


def cmd_verify(e):
    """The built files against the GeoTIFF and against what layers.json says
    of them. Returns how many checks failed."""
    heading(f"{e['id']}: checking what was built")
    bad = 0

    def check(ok, text):
        nonlocal bad
        bad += 0 if ok else 1
        say(f"  {'ok  ' if ok else 'FAIL'}  {text}")

    b = e.get("built")
    if not b:
        say("  not built yet")
        return 1
    files = layer_files(e)
    there = [f for f in files if (TILES / f).exists()]
    check(len(there) == len(files), f"{len(there)} of {len(files)} files in public/tiles" + ("" if len(there) == len(files) else f" (missing: {', '.join(set(files) - set(there))})"))
    if len(there) < len(files):
        return bad
    # The files as recorded.
    recorded = b.get("files") or {}
    if recorded:
        changed = [f for f in files if recorded.get(f) != digest(TILES / f)]
        check(not changed, "each file is the one layers.json recorded" + (f" (not: {', '.join(changed)}: built again without recording, or edited)" if changed else ""))
    else:
        say(dim("  --    no hashes recorded for it yet (built before they were kept): `build` records them"))
    # The tiles file itself.
    head = json.loads(subprocess.check_output(["pmtiles", "show", "--header-json", str(OUT / f"{e['id']}.pmtiles")]))
    check(head.get("minzoom") == MINZ and head.get("maxzoom") == MAXZ and head.get("tile_type") == "webp",
          f"its tiles are WebP, from z{MINZ} to z{MAXZ}")
    # The sample against what was recorded of it.
    smp = sample_bytes(e)
    s = b["sample"]
    check(smp.shape == (s["h"], s["w"]), f"the sample is {s['w']} x {s['h']} points, as recorded")
    counts = np.bincount(smp.ravel(), minlength=256)
    check(counts[1:].tolist() == b.get("bytes"), "the sample's count of each byte is the one recorded (the pages check this too)")
    # A few tiles against the sample: the same bytes at the points they share.
    with working("Reading tiles back out of the file"):
        check_tiles(e, smp, check)
    if e["kind"] == "imagery":
        return bad
    # Areas: the GeoTIFF's own pixels against the sample, as the pages count it.
    tif = source(e["build"]["source"], must=False)
    if not tif:
        say(dim(f"  --    its GeoTIFF isn't to hand ({e['build']['source']}): areas not compared"))
        return bad
    f = source_facts(tif)
    w, s_, e_, n = f["extent"]
    if not f["projected"]:
        say(dim("  --    its GeoTIFF isn't in metres: areas not compared"))
        return bad
    inside = w >= LIMIT[0] and s_ >= LIMIT[1] and e_ <= LIMIT[2] and n <= LIMIT[3]
    values, pix = source_values(tif, e["build"].get("scale", 1.0))
    px_ha = f["pixel"][0] * f["pixel"][1] / 1e4
    ha, point_ha = sample_ha(e, smp)
    lo, hi = b["lo"], b["hi"]
    by = to_bytes(values.astype(np.float32), lo, hi)
    true_total, got_total = pix.sum() * px_ha, ha[1:].sum()
    if not inside:
        say(dim("  --    its GeoTIFF reaches past the study area's limit, so its total is more than was built: shares compared, not hectares"))
    else:
        check(abs(got_total / true_total - 1) < 0.005, f"all its ground: {true_total:,.0f} ha in the GeoTIFF, {got_total:,.0f} ha counted from the sample ({got_total / true_total - 1:+.2%})")
    if len(values) <= FEW:
        say(bold("\n  Areas") + dim("   the GeoTIFF's pixels against the sample the pages count from. A small class is known roughly: 'expect' is its sampling error."))
        rows = []
        for v in values.tolist():
            t_ha = pix[values == v].sum() * px_ha
            byte = int(by[values == v][0])
            g_ha = ha[byte] if (by == byte).sum() == 1 else float("nan")
            pts = g_ha / point_ha
            expect = 2 / math.sqrt(max(pts, 1))
            tsh, gsh = t_ha / true_total, g_ha / got_total
            diff = (g_ha / t_ha - 1) if inside else (gsh / tsh - 1)
            off = abs(diff) > max(expect * 1.5, 0.004)
            bad += 1 if off else 0
            k = key_entry(e, v)
            rows.append([f"{v:g}", k[0] if k else "", f"{t_ha:,.0f}", f"{g_ha:,.0f}", f"{diff:+.2%}", f"±{expect:.1%}", "FAIL" if off else ""])
        table(["value", "key entry", "GeoTIFF ha", "sample ha", "off by", "expect", ""], rows, right=(0, 2, 3, 4, 5))
    else:
        # Many values: its mean, and its spread in tenths.
        mean_t = float((values * pix).sum() / pix.sum())
        vals_b = np.array([read_back(k, lo, hi) for k in range(256)])
        mean_g = float((vals_b[1:] * ha[1:]).sum() / got_total)
        check(abs(mean_g - mean_t) < (hi - lo) * 0.004, f"its mean: {mean_t:.5g} in the GeoTIFF, {mean_g:.5g} from the sample")
        cum_t = np.cumsum(pix) / pix.sum()
        cum_g = np.cumsum(ha[1:]) / got_total
        worst = 0.0
        for q in np.arange(0.1, 1.0, 0.1):
            vt = float(values[min(len(values) - 1, int(np.searchsorted(cum_t, q)))])
            vg = float(vals_b[1 + min(254, int(np.searchsorted(cum_g, q)))])
            worst = max(worst, abs(vg - vt))
        check(worst < (hi - lo) * 0.02, f"its spread: each tenth of its ground starts within {worst:.3g} of where the GeoTIFF's does (a byte's step is {(hi - lo) / 254:.3g})")
    say("\n  " + ("All as it should be." if not bad else bold(f"{bad} not as they should be.")))
    return bad


def check_tiles(e, smp, check, most=8):
    """A few full-detail tiles read out of the .pmtiles file and compared with
    the sample at the points the two share."""
    s = e["built"]["sample"]
    rows, cols = np.nonzero(smp)
    if not len(rows):
        return
    pick = np.random.default_rng(1).choice(len(rows), size=min(most * 4, len(rows)), replace=False)
    done, wrong, seen = 0, 0, set()
    for k in pick:
        gx, gy = s["x0"] + int(cols[k]) * s["step"], s["y0"] + int(rows[k]) * s["step"]
        tx, ty = gx // TILE, gy // TILE
        if (tx, ty) in seen:
            continue
        seen.add((tx, ty))
        r = subprocess.run(["pmtiles", "tile", str(OUT / f"{e['id']}.pmtiles"), str(MAXZ), str(tx), str(ty)], capture_output=True)
        if r.returncode or not r.stdout:
            wrong += 1
            continue
        t = np.asarray(Image.open(io.BytesIO(r.stdout)))
        t = t if t.ndim == 2 else t[..., 0]
        # The sample's points inside this tile.
        c0, r0 = -(-(tx * TILE - s["x0"]) // s["step"]), -(-(ty * TILE - s["y0"]) // s["step"])
        for rr in range(max(0, r0), min(s["h"], r0 + TILE // s["step"])):
            for cc in range(max(0, c0), min(s["w"], c0 + TILE // s["step"])):
                py, px_ = s["y0"] + rr * s["step"] - ty * TILE, s["x0"] + cc * s["step"] - tx * TILE
                if 0 <= py < TILE and 0 <= px_ < TILE and t[py, px_] != smp[rr, cc]:
                    wrong += 1
        done += 1
        if done == most:
            break
    check(not wrong, f"{done} full-detail tiles read out of the file hold the sample's own bytes where they share a point")


# ---- The map against its GeoTIFFs, a pixel at a time ---------------------------
def layer_sources(e):
    """A layer's GeoTIFFs, as paths inside the data folder: (what it is, path)."""
    out = [("main", e["build"]["source"])]
    t = e.get("series")
    if t and t.get("build"):
        out += [(str(y), t["build"]["source"].format(year=y)) for y in t["at"]]
    return out


def fingerprint(path):
    """A file as `changes` knows it: its size, and when it last changed."""
    st = os.stat(path)
    return [st.st_size, int(st.st_mtime)]


def tile_bytes(pm, tx, ty):
    """One z12 tile of a .pmtiles file as its 256 x 256 bytes (none: all 0)."""
    r = subprocess.run(["pmtiles", "tile", str(pm), str(MAXZ), str(tx), str(ty)], capture_output=True)
    if r.returncode or not r.stdout:
        return np.zeros((TILE, TILE), dtype=np.uint8)
    t = np.asarray(Image.open(io.BytesIO(r.stdout)))
    return t if t.ndim == 2 else t[..., 0]


def read_grid(tif, scale=1.0):
    """A GeoTIFF's first band, whole, as float32 with NaN for no data."""
    with tempfile.TemporaryDirectory() as tmp, working(f"Reading every value in {Path(tif).name}"):
        raw = os.path.join(tmp, "g.bin")
        subprocess.check_call(["gdal_translate", "-q", "-b", "1", "-ot", "Float32", "-of", "ENVI", tif, raw])
        f = source_facts(tif)
        a = np.fromfile(raw, dtype=np.float32).reshape(f["size"][1], f["size"][0])
    if f["nodata"] is not None:
        a[a == np.float32(f["nodata"])] = np.nan
    if scale != 1.0:
        a *= scale
    return a, f


def compare_file(e, tif, pm, tiles, step=2):
    """The built file against its GeoTIFF at every `step`th pixel of a few
    full-detail tiles: what the map says there, beside what the GeoTIFF says
    at that very spot (no resampling). Returns the counts."""
    b = e["built"]
    lut = np.array([np.nan] + [read_back(k, b["lo"], b["hi"]) for k in range(1, 256)], dtype=np.float64)
    for k, v in (b.get("values") or {}).items():
        lut[int(k)] = v
    src, f = read_grid(tif, e["build"].get("scale", 1.0))
    H, W = src.shape
    size = 2 * HALF / (2**MAXZ * TILE)  # metres a z12 pixel, in Web Mercator
    offs = (np.arange(0, TILE, step) + 0.5)
    got, xs, ys = [], [], []
    with working(f"Reading {len(tiles)} tiles out of {Path(pm).name}") as status:
        for k, (tx, ty) in enumerate(tiles):
            status(f"Reading tile {k + 1} of {len(tiles)} out of {Path(pm).name}")
            t = tile_bytes(pm, tx, ty)[::step, ::step]
            gx, gy = np.meshgrid(tx * TILE + offs, ty * TILE + offs)
            got.append(t.ravel())
            xs.append((gx * size - HALF).ravel())
            ys.append((HALF - gy * size).ravel())
    got, xs, ys = np.concatenate(got), np.concatenate(xs), np.concatenate(ys)
    # Each point's spot on the GeoTIFF's own grid (gdaltransform: from Web
    # Mercator into the GeoTIFF's projection).
    with working(f"Finding {len(got):,} points on the GeoTIFF's grid"):
        pts = "\n".join(f"{x:.3f} {y:.3f}" for x, y in zip(xs, ys))
        out = subprocess.run(["gdaltransform", "-s_srs", "EPSG:3857", "-t_srs", f["wkt"], "-output_xy"],
                             input=pts, capture_output=True, text=True, check=True).stdout
    X, Y = np.array(out.split(), dtype=np.float64).reshape(-1, 2).T
    gt = f["gt"]
    col = np.floor((X - gt[0]) / gt[1]).astype(np.int64)
    row = np.floor((Y - gt[3]) / gt[5]).astype(np.int64)
    inside = (col >= 1) & (col < W - 1) & (row >= 1) & (row < H - 1)
    want = np.full(len(got), np.nan)
    want[inside] = src[row[inside], col[inside]]
    have = lut[got]
    both = np.isfinite(want) & np.isfinite(have)
    res = {"points": int(both.sum()), "map_only": int((np.isfinite(have) & ~np.isfinite(want)).sum()),
           "src_only": int((np.isfinite(want) & ~np.isfinite(have)).sum())}
    # The 3 x 3 GeoTIFF pixels round each point: a value found among them is
    # the map a pixel off, which reprojecting 30 m Albers to ~25 m Web
    # Mercator does at every edge, rather than wrong.
    r, c = row[both], col[both]
    hood = np.stack([src[r + dr, c + dc] for dr in (-1, 0, 1) for dc in (-1, 0, 1)], axis=1)
    hv, wv = have[both], want[both]
    half = (b["hi"] - b["lo"]) / 254 / 2 * 1.001
    # A few set values (classes, codes) are the same or not; many are near or not.
    res["few"] = few = len(np.unique(wv)) <= FEW
    if few:
        exact = np.abs(hv - wv) <= half
        near = ~exact & (np.abs(hood - hv[:, None]) <= half).any(axis=1)
        res.update(exact=int(exact.sum()), edge=int(near.sum()), wrong=int((~exact & ~near).sum()))
        bad = ~exact & ~near
        pairs = {}
        # The map's values as the GeoTIFF's own codes (a byte reads back to
        # within half a step of its code), so a mix-up names two codes.
        codes = np.unique(wv)
        hv = codes[np.abs(hv[:, None] - codes[None, :]).argmin(axis=1)]
        for a_, b_ in zip(wv[bad].tolist(), hv[bad].tolist()):
            pairs[(a_, b_)] = pairs.get((a_, b_), 0) + 1
        res["mixups"] = sorted(pairs.items(), key=lambda kv: -kv[1])[:5]
    else:
        err = np.abs(hv - wv)
        lo_n, hi_n = np.nanmin(hood, axis=1), np.nanmax(hood, axis=1)
        exact = err <= half
        near = ~exact & (hv >= lo_n - half) & (hv <= hi_n + half)
        res.update(exact=int(exact.sum()), edge=int(near.sum()), wrong=int((~exact & ~near).sum()),
                   mean_err=float(err.mean()) if len(err) else 0.0, p95=float(np.percentile(err, 95)) if len(err) else 0.0,
                   span=b["hi"] - b["lo"])
    return res


def cmd_accuracy(e, tiles=24):
    """Every file of a layer against its GeoTIFF in the Drive, a pixel at a
    time. Returns how many files fell short."""
    heading(f"{e['id']}: the map against its GeoTIFFs", f"   every 2nd pixel of {tiles} full-detail tiles a file, beside the GeoTIFF at the same spot")
    if not e.get("built") or not (OUT / f"{e['id']}.sample.webp").exists():
        say("  not built yet")
        return 1
    if e["kind"] == "imagery":
        say(dim("  --    a satellite picture: its pixels are places in a palette, not values to compare"))
        return 0
    # Tiles where the layer has data, picked the same each time.
    smp = sample_bytes(e)
    s = e["built"]["sample"]
    rr, cc = np.nonzero(smp)
    seen = sorted({((s["x0"] + int(c) * s["step"]) // TILE, (s["y0"] + int(r) * s["step"]) // TILE) for r, c in zip(rr, cc)})
    pick = [seen[k] for k in sorted(np.random.default_rng(7).choice(len(seen), size=min(tiles, len(seen)), replace=False))]
    t = e.get("series")
    files = [("main", e["build"]["source"], OUT / f"{e['id']}.pmtiles")]
    files += [(str(y), t["build"]["source"].format(year=y), OUT / e["id"] / f"{y}.pmtiles") for y in (t or {}).get("built") or []]
    rows, short = [], 0
    for label, srcp, pm in files:
        tif = source(srcp, must=False)
        if not tif or not pm.exists():
            rows.append([label, "", "", "", "", "GeoTIFF missing" if not tif else "not built"])
            short += 1
            continue
        r = compare_file(e, tif, pm, pick)
        n = r["points"] or 1
        ok = r["points"] > 0 and r["wrong"] / n < 0.005
        short += 0 if ok else 1
        if r["few"]:
            what = f"{r['exact'] / n:.2%} the same value"
        else:
            what = f"off by {r['mean_err']:.3g} on average ({r['mean_err'] / (r['span'] or 1):.2%} of its range), 95% within {r['p95']:.3g}"
        rows.append([label, f"{r['points']:,}", what, f"{r['edge'] / n:.2%}", f"{r['wrong'] / n:.2%}", "ok" if ok else "FAIL"])
        if r["few"] and r.get("mixups") and not ok:
            for (a_, b_), k in r["mixups"]:
                ka, kb = key_entry(e, a_), key_entry(e, b_)
                say(f"  !     {label}: {k:,} points the GeoTIFF has as {a_:g}{' (' + ka[0] + ')' if ka else ''}, the map as {b_:g}{' (' + kb[0] + ')' if kb else ''}")
        if r["map_only"] or r["src_only"]:
            say(dim(f"  --    {label}: at the edges of its data, {r['src_only']:,} points have a value only in the GeoTIFF and {r['map_only']:,} only on the map"))
    table(["file", "points", "the map against the GeoTIFF", "a pixel off", "wrong", ""], rows, right=(1, 3, 4))
    say(dim("  'a pixel off': the map's value is in one of the 9 GeoTIFF pixels round the spot -- reprojecting 30 m pixels to the"))
    say(dim("  map's ~25 m does that along every edge. 'wrong': not even there; over 0.5% fails, and usually means the GeoTIFF"))
    say(dim("  has changed since it was built (`changes` says), or the build went wrong."))
    say("\n  " + ("Every file matches its GeoTIFF." if not short else bold(f"{short} file{'s' if short > 1 else ''} not as they should be.")))
    return short


# ---- What's new or changed in the Drive --------------------------------------
SNAPSHOT = PREVIEWS.parent / "drive.json"


def cmd_changes(layers, show_all=False):
    """The Drive folder against what was built: each layer's GeoTIFFs changed
    or gone since, new years for a layer with years, and GeoTIFFs new, changed
    or gone since the last look that aren't on the map at all."""
    heading("Changes in the Drive", f"   {DATA}")
    if not Path(DATA).is_dir():
        sys.exit(f"no such folder: {DATA} (--data or $ECOSCAPES_DATA to point elsewhere)")
    found = {}
    with working("Looking through the Drive folder") as status:
        for dirpath, dirs, names in os.walk(DATA):
            dirs[:] = [d for d in dirs if not d.startswith(".")]
            for n in names:
                if n.lower().endswith(WATCHED) and not n.startswith("."):
                    full = os.path.join(dirpath, n)
                    found[os.path.relpath(full, DATA)] = fingerprint(full)
            status(f"Looking through the Drive folder ({len(found)} files so far)")
    day = lambda t: time.strftime("%d %b %Y", time.localtime(t))
    used, rows = set(), []
    for e in layers:
        notes = []
        built = e.get("built") or {}
        rec = built.get("sources") or {}
        main = OUT / f"{e['id']}.pmtiles"
        for label, r in layer_sources(e):
            if r in used:
                continue  # its main GeoTIFF is also one of its years
            used.add(r)
            fp = found.get(r)
            name = "its GeoTIFF" if label == "main" else label
            if not fp:
                notes.append(f"{name} MISSING")
            elif not built:
                pass
            elif r in rec:
                if rec[r] != fp:
                    notes.append(f"{name} changed {day(fp[1])}")
            elif main.exists() and fp[1] > main.stat().st_mtime:
                notes.append(f"{name} changed {day(fp[1])}?")
        for f_, fp_ in (e["build"].get("seen") or {}).items():
            used.add(f_)
            what = "its style" if f_.lower().endswith(STYLE_EXT) else "its lookup"
            if f_ not in found:
                notes.append(f"{what} MISSING")
            elif found[f_] != fp_:
                notes.append(f"{what} changed {day(found[f_][1])}")
        t = e.get("series")
        if t and t.get("build"):
            pat = re.compile("^" + re.escape(t["build"]["source"]).replace(re.escape("{year}"), r"(\d{4})") + "$")
            extra = sorted(int(m.group(1)) for m in map(pat.match, found) if m and int(m.group(1)) not in t["at"])
            for p_ in found:
                if pat.match(p_):
                    used.add(p_)
            if extra:
                notes.append(f"new year{'s' if len(extra) > 1 else ''} {', '.join(map(str, extra))}")
        if not built:
            notes.append("not built")
        if notes:
            looks = [n for n in notes if n.startswith(("its style", "its lookup"))]
            todo = (f"add to series.at, then make {e['id']}" if any(n.startswith("new year") for n in notes)
                    else "find its GeoTIFF" if any("GeoTIFF MISSING" in n or n.endswith("MISSING") and not n.startswith(("its style", "its lookup")) for n in notes)
                    else f"style {e['id']}" if looks and len(looks) == len([n for n in notes if n != "not built"])
                    else f"make {e['id']}")
            rows.append([e["id"], "; ".join(notes), todo])
    if rows:
        say(bold("\n  Layers on the map") + dim("   a ? is by date only (built before sizes were recorded): `accuracy <layer>` says if it still matches"))
        table(["layer", "", "next"], rows)
    else:
        say(f"  ok    every layer's GeoTIFFs, styles and lookups are as they were when it was built ({len(layers)} layers)")

    # The last look ({"v": 2, "files": {path: [size, time]}}): only to mark
    # what's new since. The list itself is every GeoTIFF not in layers.json.
    snap = json.loads(SNAPSHOT.read_text()) if SNAPSHOT.exists() else None
    snap = snap.get("files") if isinstance(snap, dict) and snap.get("v") == 2 else None
    others = sorted(set(found) - used)
    tifs = unused_tifs(layers, found)
    if tifs:
        say(bold("\n  GeoTIFFs not in layers.json") + dim(f"   {len(tifs)}, a set of years once; "
            + (f"new = since the last look ({day(SNAPSHOT.stat().st_mtime)})" if snap is not None else "first look: none marked new")))
        rows = []
        for src, years in tifs:
            paths = [src] if not years else [year_pattern(src).format(year=y) for y in years]
            fresh = snap is not None and any(x not in snap for x in paths)
            name = Path(year_pattern(src)).name if years else Path(src).name
            rows.append([name, f"{years[0]}–{years[-1]} ({len(years)})" if years else "", Path(src).parent.name,
                         f"{sum(found[x][0] for x in paths) / 1e6:.0f}", day(max(found[x][1] for x in paths)), "new" if fresh else ""])
        table(["GeoTIFF", "years", "folder", "MB", "changed", ""], rows, right=(3,))
        say(dim("  To put one on the map: npm run layer -- new --all --dry-run (every one), or new <its path> --dry-run"))
    else:
        say("  ok    every GeoTIFF in the Drive is in layers.json")
    gone = [p_ for p_ in (snap or {}) if p_ not in found and p_.lower().endswith((".tif", ".tiff"))]
    if gone:
        say(dim(f"  --    gone from the Drive since the last look: {', '.join(Path(x).name for x in gone)}"))
    if show_all:
        rest = [p_ for p_ in others if not p_.lower().endswith((".tif", ".tiff"))]
        say(bold("\n  Styles and lookups no layer uses") + dim(f"   {len(rest)}"))
        table(["file", "folder", "changed"], [[Path(p_).name, Path(p_).parent.name, day(found[p_][1])] for p_ in rest])
    SNAPSHOT.parent.mkdir(parents=True, exist_ok=True)
    SNAPSHOT.write_text(json.dumps({"v": 2, "files": found}, indent=0, sort_keys=True))
    return len(rows)


def cmd_preview(e, show=True):
    """A picture of the layer as built, in its own colours, from its sample
    (a point every 200 m): to see it's the right ground the right way up."""
    if not e.get("built") or not (OUT / f"{e['id']}.sample.webp").exists():
        say(f"{e['id']}: not built yet")
        return None
    smp = sample_bytes(e)
    b = e["built"]
    lut = np.zeros((256, 4), dtype=np.uint8)
    for byte in range(1, 256):
        if b.get("index") or e["kind"] == "imagery":
            stops = e.get("colours") or []
            hexes = {int(v): c for v, c in stops}
            c = hexes.get(byte)
            rgb = [int(c[i:i + 2], 16) for i in (1, 3, 5)] if c else [128, 128, 128]
        elif e.get("colours"):
            rgb = colour_at(e["colours"], read_back(byte, b["lo"], b["hi"]))
        else:
            g = 40 + (byte - 1) / 254 * 190
            rgb = [g, g, g]
        lut[byte] = [*[int(round(x)) for x in rgb], 255]
    img = Image.fromarray(lut[smp], "RGBA")
    back = Image.new("RGBA", img.size, (24, 30, 36, 255))
    back.alpha_composite(img)
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    out = PREVIEWS / f"{e['id']}.png"
    back.convert("RGB").save(out)
    heading(f"{e['id']}: a picture of it as built", f"   {img.size[0]} x {img.size[1]}, a point every {SAMPLE} z{MAXZ} pixels, dark where it has no data")
    say(f"  wrote {out}")
    legend = e.get("legend") or []
    if legend:
        for k in legend:
            say(f"    {swatch(k['colour'])}  {k['label']}")
    say(dim("  On the map itself: npm run dev, then http://localhost:4321/map/ (dev reads public/tiles, so it shows before it's uploaded)"))
    if show and sys.platform == "darwin":
        subprocess.run(["open", str(out)])
    return out


def host_state(files):
    """Files (paths under public/tiles) against the tile host's manifest:
    new, changed or the same, with each one's hash."""
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    out = []
    for f in files:
        p = TILES / f
        if not p.exists():
            out.append((f, "not built", 0, None))
        else:
            h = digest(p)
            key = host_key(f)
            out.append((f, "new" if key not in manifest else "same" if manifest[key] == h else "changed", p.stat().st_size, h))
    return out


def put(state):
    """Files to the tile host with wrangler, a few at once, each written into
    the manifest as it lands (so a run cut short records what went up)."""
    global WROTE
    WROTE = True
    import threading
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    lock = threading.Lock()

    def one(f, h):
        subprocess.run([
            "npx", "-y", "wrangler", "r2", "object", "put", f"{BUCKET}/{host_key(f)}", "--remote",
            "--file", str(TILES / f), "--content-type", "image/webp" if f.endswith(".webp") else "application/octet-stream",
            "--cache-control", "public, max-age=86400",
        ], check=True, stdout=subprocess.DEVNULL, cwd=ROOT)
        with lock:
            manifest[host_key(f)] = h
            MANIFEST.write_text(json.dumps(dict(sorted(manifest.items())), indent=2) + "\n")
            say(f"  up    {host_key(f)}")

    with ThreadPoolExecutor(4) as pool, working(f"Uploading {len(state)} file{'s' if len(state) != 1 else ''}") as status:
        jobs = [pool.submit(one, f, h) for f, _, _, h in state]
        failed = 0
        for k, j in enumerate(jobs):
            try:
                j.result()
            except Exception as err:
                failed += 1
                say(f"  FAILED: {err}")
            status(f"Uploading: {k + 1} of {len(state)} done")
    return not failed


def ask(question, yes):
    if yes:
        say(f"{question} yes (--yes)")
        return True
    if os.environ.get("ECOSCAPES_APP"):
        say(f"{question} -- waiting: go ahead in the app")
        say("ASK " + question.strip())
        return False
    if not sys.stdin.isatty():
        say(f"{question} no (not asked: run it in a terminal, or with --yes)")
        return False
    if RICH:
        lead = question[:len(question) - len(question.lstrip())]
        if lead.count("\n"):
            CON.print("\n" * (lead.count("\n") - 1))
        return Confirm.ask(Text.assemble(" " * len(lead.replace("\n", "")), ("❯ ", ORANGE), (question.strip(), "bold")),
                           console=CON, default=False)
    return input(f"{question} [y/N] ").strip().lower() in ("y", "yes")


def cmd_upload(files, title, yes=False, force=False):
    """Files to the tile host: what would go, asked, then sent. Needs wrangler,
    logged in (npx wrangler login); CORS is shared/tools/r2-cors.json, applied
    once with `npx wrangler r2 bucket cors set <bucket> --file shared/tools/r2-cors.json`."""
    if not BUCKET:
        sys.exit("No bucket to upload to: name it in portal.md (tiles: bucket:), or give $BUCKET.")
    heading(f"{title}: to the tile host")
    state = host_state(files)
    table(["file", "", "MB", "goes to"], [[f"public/tiles/{f}", st, f"{size / 1e6:.1f}", host_key(f)] for f, st, size, _ in state], right=(2,))
    if any(st == "not built" for _, st, _, _ in state):
        say("  Not all there: build first.")
        return False
    go = [x for x in state if force or x[1] != "same"]
    if not go:
        say("  The tile host has every one of these already.")
        return True
    say(f"  {len(go)} to upload, {sum(x[2] for x in go) / 1e6:.1f} MB, to the R2 bucket {BUCKET} behind {HOST}.")
    say("  They replace the files the live site reads once it's next deployed.")
    if not ask("  Upload them?", yes):
        say("  Not uploaded.")
        return False
    if not put(go):
        say("  The upload stopped part way: run it again (what went up is recorded).")
        return False
    say("\n  Uploaded. To finish:")
    say(f"    git add {rel(CONFIG)} {rel(MANIFEST)}   and commit, then deploy:")
    say("    the site asks for the files at a new address after each upload, so nobody is left with the old ones.")
    say("    npm run check:data   confirms the tile host has what was built.")
    return True


def all_files(layers):
    """Every built layer's files, and each outline file that's been built."""
    out = [f for e in layers if e.get("built") for f in layer_files(e)]
    if OUTLINE_CONFIG.exists():
        out += [f"outlines/{n}.pmtiles" for n in json.loads(OUTLINE_CONFIG.read_text())["files"] if (TILES / f"outlines/{n}.pmtiles").exists()]
    return out


def cmd_status(layers, as_json=False):
    """Every layer in a line: its GeoTIFF, what's built, what's uploaded."""
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    rows, facts = [], []
    for e in layers:
        tif = source(e["build"]["source"], must=False)
        t = e.get("series")
        years = t["at"] if t and t.get("build") else []
        srcs = [tif] + [source(t["build"]["source"].format(year=y), must=False) for y in years]
        found = sum(1 for x in srcs if x)
        main = OUT / f"{e['id']}.pmtiles"
        files = layer_files(e) if e.get("built") else []
        there = [f for f in files if (TILES / f).exists()]
        if not e.get("built"):
            built = "not built"
        elif len(there) < len(files):
            built = f"{len(there)}/{len(files)} files here"
        else:
            rec = e["built"].get("sources")
            newer = ([r for _, r in layer_sources(e) if (Path(DATA) / r).exists() and rec.get(r) != fingerprint(Path(DATA) / r)] if rec
                     else [x for x in srcs if x and os.path.getmtime(x) > main.stat().st_mtime])
            built = "GeoTIFF changed since" if newer else time.strftime("%d %b", time.localtime(main.stat().st_mtime))
        rec = (e.get("built") or {}).get("files") or {}
        if not files:
            host = ""
        elif rec:
            off = [f for f in files if manifest.get(host_key(f)) != rec.get(f)]
            host = "uploaded" if not off else f"{len(off)} to upload"
        else:
            host = "uploaded" if all(host_key(f) in manifest for f in files) else "to upload"
        mb = sum((ROOT / 'public/tiles' / f).stat().st_size for f in there) / 1e6 if there else 0
        rows.append([e["id"], e["kind"], f"{found}/{len(srcs)}" + ("" if found == len(srcs) else " MISSING"), built, host,
                     f"{mb:.0f}" if there else ""])
        facts.append({"id": e["id"], "geotiffs": found, "of": len(srcs), "built": built, "host": host, "mb": round(mb, 1),
                      "built_at": main.stat().st_mtime if e.get("built") and main.exists() else None,
                      "source": tif, "files": files})
    if as_json:
        return print(json.dumps({"data": DATA, "out": str(OUT), "bucket": BUCKET, "host": HOST, "folder": TILES_AT["folder"], "layers": facts}))
    heading("Layers")
    say(dim(f"  GeoTIFFs in {DATA}\n  Map files in {rel(OUT)}/\n"))
    table(["layer", "kind", "GeoTIFFs", "built", "tile host", "MB"], rows, right=(5,))


# ---- What the Drive says about a layer ----------------------------------------
# A layer's entry is worked out from whatever the Drive has beside its GeoTIFF,
# and the rest written by hand. The Drive isn't consistent, so each of these is
# looked for and none is relied on:
#
#   a style       QGIS .qml or ArcGIS .lyrx, in a *_map_symbology folder (only
#                 3.0 has one so far): its colours, and its labels where they
#                 are words. Matched to the GeoTIFF by name (a series' style has
#                 no year in it), else by the GeoTIFF the .lyrx says it's for,
#                 else set by hand as the entry's build.style.
#   class names   the GeoTIFF's own table (a .tif.vat.dbf beside it, which
#                 GDAL reads): each value's name.
#   a lookup      a CSV in LUTs/ sharing the GeoTIFF's code (T11a, T2b...) or
#                 close to its name: value, name, and a hex colour.
#
# Class names beat a lookup's beat a style's (a style's are often just the
# numbers); a style's colours beat a lookup's. What's used is said, and where
# from; a file the Drive won't hand over in time is said too, not waited on.
STYLE_EXT = (".qml", ".lyrx")
LOOKUP_DIR = "LUTs"
WATCHED = (".tif", ".tiff", ".qml", ".lyrx", ".csv")
_stuck = []


def drive_read(path, timeout=20):
    """A file's bytes from the Drive, or None if the Drive doesn't hand it over
    in time (Google Drive for desktop only fetches a file it hasn't got when
    asked, and sometimes doesn't). After one that stalls, the rest aren't tried."""
    if _stuck and len(_stuck) >= 2:
        _stuck.append(path)
        return None
    try:
        with working(f"Fetching {Path(path).name} from the Drive"):
            return subprocess.run(["cat", str(path)], capture_output=True, timeout=timeout, check=True).stdout
    except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
        _stuck.append(path)
        return None


def norm(name):
    """A file name as it's compared: no extension, no year, no case, no _ or -."""
    n = re.sub(r"(\.tiff?)?(\.(qml|lyrx|csv))?$", "", Path(name).name, flags=re.I)
    n = re.sub(r"[_-]?(19|20)\d\d$", "", n)
    return re.sub(r"[^a-z0-9]", "", n.lower())


def codes(name):
    """A file name's codes, like T11a or T2b, that tie a lookup to its GeoTIFF."""
    return {c.lower() for c in re.findall(r"(?:^|[_-])(T\d+[a-z]?)(?=[_-]|$)", Path(name).stem)}


_files = None


def drive_files():
    """Every style and lookup in the data folder (names only: nothing fetched)."""
    global _files
    if _files is None:
        _files = []
        for dirpath, dirs, names in os.walk(DATA):
            dirs[:] = [d for d in dirs if not d.startswith(".")]
            for n in names:
                if n.lower().endswith(STYLE_EXT) or (n.lower().endswith(".csv") and Path(dirpath).name == LOOKUP_DIR):
                    _files.append(os.path.relpath(os.path.join(dirpath, n), DATA))
    return _files


def find_style(src, e=None):
    """The style for a GeoTIFF (a path in the data folder): the entry's own
    build.style if it has one, else one by name, else one whose .lyrx says it's
    for this GeoTIFF. (path, how it was found), or (None, close names)."""
    if e and e.get("build", {}).get("style"):
        return e["build"]["style"], "set in build.style"
    styles = [f for f in drive_files() if f.lower().endswith(STYLE_EXT)]
    want = norm(src)
    hits = [f for f in styles if norm(f) == want]
    if hits:
        # QGIS first: the same style, and smaller to read.
        return sorted(hits, key=lambda f: not f.endswith(".qml"))[0], "by name"
    # What each .lyrx says it was made for -- only those in the GeoTIFF's own
    # section (3.0_...), each a fetch from the Drive.
    top = Path(src).parts[0]
    for f in styles:
        if not f.endswith(".lyrx") or Path(f).parts[0] != top:
            continue
        raw = drive_read(Path(DATA) / f)
        if raw is None:
            continue
        try:
            dc = json.loads(raw)["layerDefinitions"][0]["dataConnection"]
        except (ValueError, KeyError, IndexError):
            continue
        if norm(dc.get("dataset", "")) == want:
            return f, f"its .lyrx is for {dc['dataset']}"
    import difflib
    by = {norm(f): f for f in sorted(styles, key=lambda f: not f.endswith(".qml"))[::-1]}
    inside = [n for n in by if len(n) >= 4 and (n in want or want in n)]
    close = inside + [n for n in difflib.get_close_matches(want, by, n=3, cutoff=0.5) if n not in inside]
    return None, [Path(by[n]).name for n in close[:4]]


def find_lookup(src):
    """A lookup table in LUTs/ for a GeoTIFF: one sharing its code (T11a), else
    one close to its name."""
    import difflib
    luts = [f for f in drive_files() if f.lower().endswith(".csv")]
    c = codes(src)
    for f in luts:
        if c & codes(f):
            return f
    for f in luts:
        parts = [x for x in re.split(r"[_\W]+", Path(f).stem.lower()) if len(x) >= 3 and not x.isdigit()]
        if any(difflib.SequenceMatcher(None, x, norm(src)).ratio() >= 0.75 for x in parts):
            return f
    return None


def hexcolour(c):
    """A colour as #rrggbb, or None if it isn't one."""
    c = str(c).strip().lstrip("#").lower()
    return "#" + c if re.fullmatch(r"[0-9a-f]{6}", c) else None


def is_number(label, v=None):
    """A label that's only its value, which says nothing a reader can use."""
    return re.fullmatch(r"\s*-?\d+(\.\d+)?\s*", str(label or "")) is not None


def read_qml(raw):
    """A QGIS raster style: ("values", [(v, colour, label)]) for one colour a
    value, ("ramp", [...], how) for a colour ramp, or None."""
    import xml.etree.ElementTree as ET
    root = ET.fromstring(raw)
    r = root.find(".//rasterrenderer")
    if r is None:
        return None
    if r.get("type") == "paletted":
        return "values", [(float(x.get("value")), x.get("color"), x.get("label")) for x in r.iter("paletteEntry")], None
    sh = r.find(".//colorrampshader")
    if sh is not None:
        items = [(float(x.get("value")), x.get("color"), x.get("label")) for x in sh.iter("item")]
        how = sh.get("colorRampType", "INTERPOLATED")
        return ("values", items, None) if how == "EXACT" else ("ramp", items, how)
    return None


def read_lyrx(raw):
    """An ArcGIS raster style, read as read_qml reads QGIS's."""
    c = json.loads(raw)["layerDefinitions"][0].get("colorizer", {})
    rgb = lambda col: "#%02x%02x%02x" % tuple(int(x) for x in col["values"][:3]) if col and col.get("type") == "CIMRGBColor" else None
    if c.get("type") == "CIMRasterUniqueValueColorizer":
        return "values", [(float(k["values"][0]), rgb(k.get("color")), k.get("label")) for g in c.get("groups", []) for k in g.get("classes", [])], None
    if c.get("type") == "CIMRasterClassifyColorizer":
        return "ramp", [(float(b["upperBound"]), rgb(b.get("color")), b.get("label")) for b in c.get("classBreaks", [])], "DISCRETE"
    return None


def read_lookup(raw):
    """A lookup CSV: {value: (name, colour or None)}, and its problems."""
    import csv
    rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig", "replace"))))
    if not rows:
        return {}, ["it's empty"]
    cols = list(rows[0])
    vcol = cols[0]
    ncol = next((c for c in cols[1:] if re.search(r"type|name|label|class|desc", c, re.I)), cols[1] if len(cols) > 1 else None)
    ccol = next((c for c in cols if re.search(r"hex|colou?r|rgb", c, re.I)), None)
    out, bad = {}, []
    for r in rows:
        try:
            v = float(r[vcol])
        except (TypeError, ValueError):
            continue
        col = None
        if ccol and r.get(ccol):
            col = hexcolour(r[ccol])
            if not col:
                bad.append(f"{vcol} {v:g} ({r.get(ncol, '')}): {ccol} '{r[ccol]}' isn't a colour")
        out[v] = ((r.get(ncol) or "").strip() or None, col)
    return out, bad


def class_names(tif):
    """The GeoTIFF's own names for its values (its attribute table): {value: name}."""
    b = json.loads(subprocess.check_output(["gdalinfo", "-json", tif]))["bands"][0]
    rat = b.get("rat")
    if not rat:
        return {}
    f = rat["fieldDefn"]
    vi = next((x["index"] for x in f if x.get("usage") in (5, 6) or x["name"].lower() == "value"), 0)
    ni = next((x["index"] for x in f if x.get("usage") == 2), None)
    if ni is None:
        ni = next((x["index"] for x in f if x["type"] == 2), None)
    if ni is None:
        return {}
    return {float(r["f"][vi]): str(r["f"][ni]).strip() for r in rat["row"] if str(r["f"][ni]).strip()}


def nice(s, amp=False):
    """A name for people from a file or a class name: T2a_SensitiveEcosystems
    -> Sensitive ecosystems, IUCN_categories -> IUCN categories; with `amp`
    (a class name), Snow_ice -> Snow & ice."""
    s = re.sub(r"\.tiff?$", "", str(s).strip(), flags=re.I)
    if " " in s and not s.isupper():
        return s  # already written for people
    s = re.sub(r"^T\d+[a-z]?_", "", s)
    s = re.sub(r"[_-](19|20)\d\d$", "", s)
    if amp and s.count("_") == 1 and " " not in s:
        s = s.replace("_", " & ")
    s = re.sub(r"([a-z])([A-Z])", r"\1 \2", s)
    words = re.sub(r"[_-]+", " ", s).split()
    # Abbreviations (IUCN, ESV) keep their capitals; the rest are lower case.
    words = [w if (w.isupper() and len(w) > 1) or any(c.isdigit() for c in w) else w.lower() for w in words]
    out = " ".join(words)
    return out[:1].upper() + out[1:]


def menu_place(src):
    """Where a GeoTIFF's folder puts it in the map's menu: the theme and
    subtheme numbered as its folders are (3.1.2_... -> 3-1-2-...)."""
    themes = json.loads((PORTAL / "themes.json").read_text())
    theme = sub = None
    num = lambda i: re.match(r"[\d-]*\d", i).group(0)
    for n in re.findall(r"(?:^|/)(\d+(?:\.\d+)+)_", src):
        n = n.replace(".", "-")
        for t in themes:
            if num(t["id"]) == n:
                theme = t["id"]
            for st in t.get("subthemes", []):
                if num(st["id"]) == n:
                    theme, sub = t["id"], st["id"]
    return theme, sub


def from_drive(src, tif, values, e=None):
    """Everything the Drive says about a GeoTIFF's look: its classes (value ->
    name, colour, and where each came from), or its ramp; and what's wrong or
    missing. `values`: its distinct values."""
    out = {"names": {}, "colours": {}, "ramp": None, "style": None, "lookup": None, "notes": []}
    style, how = find_style(src, e)
    if style:
        raw = drive_read(Path(DATA) / style)
        if raw is None:
            out["notes"].append(f"its style {style} is in the Drive, but the Drive didn't hand it over")
        else:
            try:
                got = (read_qml if style.endswith(".qml") else read_lyrx)(raw)
            except Exception as err:
                got, out["notes"] = None, out["notes"] + [f"its style {style} couldn't be read: {err}"]
            if got:
                out["style"] = (style, how)
                kind, items, ramp_how = got
                if kind == "values":
                    for v, c, label in items:
                        if hexcolour(c):
                            out["colours"][v] = (hexcolour(c), "style")
                        if label and not is_number(label):
                            out["names"].setdefault(v, (label, "style"))
                else:
                    stops = [(v, hexcolour(c), label) for v, c, label in items if hexcolour(c)]
                    if stops and all(c[1:3] == c[3:5] == c[5:7] for _, c, _ in stops):
                        # QGIS's own black-to-white: nobody chose these colours.
                        out["grey"] = True
                        out["notes"].append(f"its style {style} is only QGIS's grey ramp, no colours chosen: placeholder colours instead")
                    else:
                        out["ramp"] = (stops, ramp_how)
            elif got is None and raw is not None:
                out["notes"].append(f"its style {style} isn't one that gives a colour for each value or a ramp")
    else:
        out["close"] = how
        out["notes"].append("no style found" + (f" (close: {', '.join(how)}; set one as build.style)" if how else ""))
    names = class_names(tif)
    for v, n in names.items():
        out["names"][v] = (n, "class table")
    lut = find_lookup(src)
    if lut:
        raw = drive_read(Path(DATA) / lut)
        if raw is None:
            out["notes"].append(f"its lookup {lut} is in the Drive, but the Drive didn't hand it over")
        else:
            rows, bad = read_lookup(raw)
            out["lookup"] = lut
            out["notes"] += [f"{lut}: {b}" for b in bad]
            for v, (n, c) in rows.items():
                if n and v not in names:
                    out["names"][v] = (n, "lookup")
                if c and v not in out["colours"]:
                    out["colours"][v] = (c, "lookup")
    if values is not None and len(values) <= FEW and (out["names"] or out["colours"]):
        have = {float(v) for v in values}
        told = set(out["names"]) | set(out["colours"])
        extra = sorted(told - have)
        if extra:
            out["notes"].append(f"the Drive names value{'s' if len(extra) > 1 else ''} {', '.join(f'{x:g}' for x in extra)}, which the GeoTIFF doesn't have")
        unnamed = sorted(v for v in have if v not in out["names"])
        if unnamed and out["names"]:
            out["notes"].append(f"no name for value{'s' if len(unnamed) > 1 else ''} {', '.join(f'{x:g}' for x in unnamed)}")
    return out


def entry_look(kind, values, d, ramp_default):
    """labels, colours and legend for layers.json from what the Drive said
    (from_drive), with placeholders where it said nothing."""
    look = {}
    if kind != "continuous":
        vs = [float(v) for v in values]
        auto = [ramp_default[int(k * (len(ramp_default) - 1) / max(1, len(vs) - 1))] for k in range(len(vs))] if kind == "classes" else \
            ["#%02x%02x%02x" % tuple(int(127 + 100 * math.cos(k * 2.4 + p)) for p in (0, 2.1, 4.2)) for k in range(len(vs))]
        num = lambda v: int(v) if v == int(v) else v
        names = [nice(d["names"][v][0], amp=True) if v in d["names"] else f"Class {num(v)}" for v in vs]
        cols = [d["colours"][v][0] if v in d["colours"] else auto[k] for k, v in enumerate(vs)]
        look["labels"] = [{"value": num(v), "label": n} for v, n in zip(vs, names)]
        look["colours"] = [x for v, c in zip(vs, cols) for x in ([num(v), c], [v + 1e-6, c])]
        look["legend"] = [{"colour": c, "label": n} for c, n in zip(cols, names)]
    elif d["ramp"]:
        stops, how = d["ramp"]
        if how == "DISCRETE":
            # Each stop's value is the top of its class.
            cols, prev = [], float(values.min())
            for k, (v, c, _) in enumerate(stops):
                top = min(v, float(values.max()))
                cols += [[prev + (1e-4 * (top - prev) if k else 0), c], [top, c]]
                prev = top
        else:
            cols = [[v, c] for v, c, _ in stops]
        look["colours"] = cols
        look["legend"] = [{"colour": c, "label": nice(l, amp=True) if l and not is_number(l) else f"{v:g}"} for v, c, l in stops]
    return look


def say_drive(d):
    """What from_drive found, said."""
    if d["style"]:
        say(f"  Style    {d['style'][0]}" + dim(f"   ({d['style'][1]})"))
    if d["lookup"]:
        say(f"  Lookup   {d['lookup']}")
    src = {}
    for v, (_, f) in d["names"].items():
        src.setdefault(f, set()).add("names")
    for v, (_, f) in d["colours"].items():
        src.setdefault(f, set()).add("colours")
    if src:
        say("  From     " + "; ".join(f"{' and '.join(sorted(w))} from its {f}" for f, w in src.items()))
    if d["ramp"]:
        say(f"  Ramp     {len(d['ramp'][0])} stops from its style ({d['ramp'][1].lower()})")
    for n in d["notes"]:
        say(f"  ! {n}")


def stuck_note():
    if _stuck:
        say(dim(f"\n  The Drive didn't hand over {len(_stuck)} file{'s' if len(_stuck) > 1 else ''} in time. Google Drive for desktop may need updating,"))
        say(dim("  or right-click the EcoScapes-Zenodo folder > Make available offline, then run this again."))


def cmd_style(e, layers, yes=False):
    """A layer's labels, colours and legend beside what the Drive says, and
    the Drive's put in where you say so. Nothing is changed without asking."""
    heading(f"{e['id']}: its look against the Drive's")
    tif = source(e["build"]["source"], must=False)
    if not tif:
        say(f"  Source   NOT FOUND: {Path(DATA) / e['build']['source']}")
        return
    values, _ = source_values(tif, e["build"].get("scale", 1.0))
    d = from_drive(e["build"]["source"], tif, values, e)
    say_drive(d)
    if not (d["names"] or d["colours"] or d["ramp"]):
        say("\n  The Drive says nothing about how this layer looks: it stays as it is.")
        return
    new = entry_look(e["kind"], values, d, ["#ffffe5", "#e8f6ae", "#addd8e", "#5cb86b", "#238443"])
    if e["kind"] != "continuous" and len(values) <= FEW:
        mine_l = {float(x["value"]): x["label"] for x in e.get("labels") or []}
        mine_c = {}
        for v, c in e.get("colours") or []:
            mine_c.setdefault(round(float(v)), c)
        rows = []
        for x, (v, c) in zip(new.get("labels", []), [(p[0], p[1]) for p in new.get("colours", [])[::2]]):
            fv = float(x["value"])
            dn, dc = d["names"].get(fv), d["colours"].get(fv)
            rows.append([f"{fv:g}", mine_l.get(fv, ""), dn[0] if dn else "", swatch(mine_c.get(round(fv))), swatch(dc[0]) if dc else ""])
        table(["value", "label here", "label in the Drive", "colour here", "colour in the Drive"], rows, right=(0,))
    else:
        say(dim("  (a ramp: its colours here and the Drive's are listed as stops)"))
        table(["", "stops"], [["here", " ".join(swatch(c) for _, c in (e.get("colours") or [])[::2])],
                              ["the Drive", " ".join(swatch(c) for _, c in new.get("colours", [])[::2])]])
    changed = False
    if d["names"] and new.get("labels") and ask("\n  Use the Drive's labels (the legend's words too)?", yes):
        named = {float(x["value"]): x["label"] for x in new["labels"] if float(x["value"]) in d["names"]}
        labs = e.setdefault("labels", [])
        for x in labs:
            if float(x["value"]) in named:
                x["label"] = named[float(x["value"])]
        have = {float(x["value"]) for x in labs}
        labs += [x for x in new["labels"] if float(x["value"]) in named and float(x["value"]) not in have]
        changed = True
    if (d["colours"] or d["ramp"]) and ask("  Use the Drive's colours?", yes):
        e["colours"] = new["colours"]
        changed = True
    if changed:
        if new.get("legend") and ask("  Remake the legend from these (each class's colour and label)?", yes):
            lab = {float(x["value"]): x["label"] for x in e.get("labels") or []}
            if e["kind"] != "continuous" and e.get("labels"):
                e["legend"] = [{"colour": c, "label": lab.get(float(v), f"{v:g}")} for v, c in e["colours"][::2]]
            else:
                e["legend"] = new["legend"]
        if d["style"]:
            e["build"]["style"] = d["style"][0]
        e["build"]["seen"] = {f: fingerprint(Path(DATA) / f) for f in (d["style"][0] if d["style"] else None, d["lookup"]) if f}
        save_layers(layers)
        say(f"\n  Written to {rel(CONFIG)}. No tiles to rebuild: the site reads colours and words from it -- commit and deploy.")
    else:
        say("\n  Nothing changed.")


def new_entry(tif, layers, lid=None, name=None, kind=None, like_id=None):
    """A new layer's entry, worked out from its GeoTIFF and whatever the Drive
    has beside it: (entry, what's left to write by hand). Says what it found."""
    tif = tif if os.path.isabs(os.path.expanduser(tif)) else str(Path(DATA) / tif)
    tif = str(Path(tif).expanduser())
    if not os.path.exists(tif):
        raise LookupError(f"no such file: {tif}")
    lid = lid or default_id(tif)
    if any(e["id"] == lid for e in layers):
        raise LookupError(f"there is a layer {lid} already")
    like = next((e for e in layers if e["id"] == like_id), None)
    if like_id and not like:
        raise LookupError(f"--like: no layer {like_id}")
    try:
        src = str(Path(tif).resolve().relative_to(Path(DATA).resolve()))
    except ValueError:
        src = tif
    heading(f"{lid}: a new layer", f"   from {src}")
    f = source_facts(tif)
    values, counts = source_values(tif)
    whole = bool(np.all(values == np.round(values)))
    d = from_drive(src, tif, values)
    style_ramp = d["ramp"] is not None
    kind = kind or ("continuous" if style_ramp or not whole or len(values) > 32 else
                    "categories" if d["names"] else "classes")
    ramp = ["#ffffe5", "#e8f6ae", "#addd8e", "#5cb86b", "#238443"]
    say(f"  GeoTIFF  {len(values):,} distinct values, {values.min():g} to {values.max():g}; no data {f['nodata']}; so {kind}")
    say_drive(d)

    e = {"id": lid, "name": name or nice(Path(tif).name), "kind": kind,
         "credit": (like or {}).get("credit") or "TODO: whose data"}
    if kind == "continuous":
        lo, hi = float(values.min()), float(values.max())
        e["build"] = {"source": src, "lo": lo, "hi": hi}
        look = entry_look(kind, values, d, ramp)
        if not look:
            # No ramp in the Drive: five classes of equal ground.
            cum = np.cumsum(counts) / counts.sum()
            cuts = [float(values[min(len(values) - 1, int(np.searchsorted(cum, q)))]) for q in (0.2, 0.4, 0.6, 0.8)]
            edges = [lo, *cuts, hi]
            look = {"colours": [x for k in range(5) for x in ([edges[k] + (1e-4 * (hi - lo) if k else 0), ramp[k]], [edges[k + 1], ramp[k]])],
                    "legend": [{"colour": ramp[k], "label": n} for k, n in enumerate(["Very low", "Low", "Moderate", "High", "Very high"])]}
    else:
        vs = [float(v) for v in values]
        e["build"] = {"source": src, "lo": min(vs), "hi": max(vs), "mode": True}
        look = entry_look(kind, values, d, ramp)
    e.update(look)
    if d["style"]:
        e["build"]["style"] = d["style"][0]
    seen = [x for x in (d["style"][0] if d["style"] else None, d["lookup"]) if x]
    if seen:
        e["build"]["seen"] = {x: fingerprint(Path(DATA) / x) for x in seen}
    close = d.get("close") or []
    # A layer with years: its files named alike but for the year.
    pat_src = year_pattern(src)
    if pat_src:
        pat = re.compile("^" + re.escape(pat_src).replace(re.escape("{year}"), r"((?:19|20)\d\d)") + "$")
        with working("Looking for its other years"):
            here = Path(tif).parent
            years = sorted(int(pat.match(str(Path(src).parent / n)).group(1)) for n in os.listdir(here) if pat.match(str(Path(src).parent / n)))
        if len(years) > 1:
            e["series"] = {"name": e["name"], "about": f"{e['name']}, {{year}}.", "years": [years[0], years[-1]], "at": years,
                           "build": {"source": pat_src}}
            say(f"  Years    {', '.join(map(str, years))} (a series: series.at)")
    theme, sub = menu_place(src)
    lm = (like or {}).get("map") or {}
    e["map"] = {"theme": lm.get("theme") or theme or "TODO", "subtheme": lm.get("subtheme") or sub or "TODO",
                "about": "TODO: a line about it.", "opacity": lm.get("opacity", 0.85)}
    say(f"  Menu     {e['map']['theme']} > {e['map']['subtheme']}" + dim("   (from its folder)" if not like and theme else ""))

    if not name:
        fill_from_docs(e)
    todo = [k for k, v in (("name", e["name"] == nice(Path(tif).name) and not name), ("credit", "TODO" in e["credit"]),
                           ("map.about", "TODO" in e["map"]["about"]), ("map theme", "TODO" in e["map"]["theme"] + e["map"]["subtheme"]),
                           ("labels", any(x["label"].startswith("Class ") for x in e.get("labels") or [])),
                           ("colours", not d["colours"] and not d["ramp"])) if v]
    return e, todo, {"grey": d.get("grey", False), "close": close}


TODO_NOTES = {"name": " (guessed: {name})", "labels": " (some are 'Class N': no name in the Drive)",
              "credit": "", "map.about": "", "map theme": " (its folder isn't numbered like a theme)"}


def say_todo(e, todo):
    if todo:
        say(bold("\n  For you to write") + dim("   in its entry; the rest came from the Drive, or a guess said above"))
        for t in todo:
            note = (" (placeholders: " + ("the Drive didn't hand over its style)" if _stuck else "no colours in the Drive)")
                    if t == "colours" else TODO_NOTES[t].format(name=e["name"]))
            say(f"  !     {t}{note}")


def default_id(tif):
    """The id `new` gives a GeoTIFF when it isn't given one: from its name."""
    return re.sub(r"[^a-z0-9]+", "-", nice(Path(tif).name).lower()).strip("-")


def year_pattern(src):
    """A GeoTIFF's path with its year as {year}, if its name ends in one."""
    m = re.search(r"(19|20)\d\d(?=\.tiff?$)", Path(src).name)
    if not m:
        return None
    base = src[:len(src) - len(Path(src).name)]
    return base + Path(src).name[:m.start()] + "{year}" + Path(src).name[m.end():]



# A layer's role on the map (<portal>/connections.json: Fellow Life,
# Pressured By, Protected By) is its concept's role in the data authors' ontology
# (<portal>/ontology/ontology.json), found by the number its menu place carries
# (3-3-4-… is concept 3.3.4), or the nearest concept above it.
ONTOLOGY = PORTAL / "ontology/ontology.json"
ROLE_OF = {"value": "life", "stressor": "pressures", "capacity": "protection"}


def ontology_role(e):
    """(role, where it came from): the layer's own `role`, else its concept's
    in the ontology (or the nearest concept over it); (None, None) if
    neither. The same rule as the site's (shared/layer-roles.mjs)."""
    if e.get("role"):
        return e["role"], "layers.json"
    roles = {n["id"]: n.get("role") for n in json.loads(ONTOLOGY.read_text())["nodes"]} if ONTOLOGY.exists() else {}
    m = e.get("map") or {}
    for place in (e.get("concept", "").replace(".", "-"), m.get("subtheme"), m.get("theme")):
        num = re.match(r"\d+(?:-\d+)*", place or "")
        parts = num.group(0).split("-") if num else []
        while parts:
            c = ".".join(parts)
            if roles.get(c) in ROLE_OF:
                return ROLE_OF[roles[c]], c
            parts.pop()
    return None, None


ROLE_NAMES = {"life": "Fellow Life", "pressures": "Pressured By", "protection": "Protected By"}


def give_roles(entries):
    """Each new layer's role on the web, as the site will work it out (from
    the ontology, or the layer's own `role`). Says what each gets, and which
    get none."""
    lost = []
    for e in entries:
        role, concept = ontology_role(e)
        if role:
            say(f"  {e['id']}: {ROLE_NAMES[role]}" + dim(f"   (concept {concept} in the ontology)" if concept != "layers.json" else "   (its own role)"))
        else:
            lost.append(e["id"])
    if lost:
        say(f"  ! no role from the ontology for {', '.join(lost)}: give each a \"role\" (life, pressures or protection) in {rel(CONFIG)},"
            + " or the map's web leaves it out")


# What the data authors' ontology and documentation say about a layer: its concept (the
# ontology's node, e.g. 3.3.1.1 Grizzly Bear), a name from it, a line about it
# (the first sentence of the documentation's Context for that concept), and
# its credit (the documentation's Metadata "Source:"). Only fills what's still
# a guess or a TODO: anything written by hand is left alone.
DOCS_GLOB = "ontology/EcoScapes-documentation-v*.md"
# Words a layer's file name adds to its concept's name: kept after it.
EXTRA = {"habitat", "spring", "summer", "autumn", "fall", "winter"}
# Words kept capitalised inside a name ("Canada lynx habitat").
PROPER = {"canada", "pacific", "douglas'", "douglas", "steller", "bc", "b.c."}
_docs = None


def words_of(s):
    """A name's words, as compared: lower case, no year, no apostrophes."""
    s = re.sub(r"\.(tiff?|qml|lyrx)$", "", Path(s).name if "/" in s else s, flags=re.I)
    s = re.sub(r"[_-]*(19|20)\d\d$", "", s)
    return [w for w in re.findall(r"[a-z0-9]+", s.lower().replace("'", ""))]


def sentence_case(name):
    out = []
    for i, w in enumerate(name.replace("*", "").split()):
        parts = w.split("-")
        parts = [p if (i == 0 and k == 0) or p.lower() in PROPER else p.lower() for k, p in enumerate(parts)]
        out.append("-".join(parts))
    return " ".join(out)


def ontology_nodes():
    return json.loads(ONTOLOGY.read_text())["nodes"]


def file_key(name):
    """A GeoTIFF's name as the documentation's Layer Name is matched against
    it: no folder, no extension, any case, a year (or the word Year, as the
    documentation writes a layer with years) as {year}."""
    stem = re.sub(r"\.tiff?$", "", Path(name.strip()).name, flags=re.I).lower()
    stem = re.sub(r"[_\-\s]+", "_", stem)
    return re.sub(r"_(\d{4}|year|\{year\})$", "_{year}", stem)


def docs_layer_names():
    """The documentation's Metadata Layer Name(s): each GeoTIFF it names (by
    file_key), to the heading of the section it's in."""
    out = {}
    for _, (head, lines) in docs_sections().items():
        for line in lines:
            m = re.match(r"^\|\s*Layer Name(?:\(s\))?\s*\|\s*([^|]*?)\s*\|", line)
            if m:
                for part in re.split(r"[;,]", plain(m.group(1))):
                    if part.strip() and not part.strip().lower().endswith((".gpkg", ".shp", ".geojson")):
                        out.setdefault(file_key(part), head)
    return out


def concept_named(head, within=""):
    """The ontology node a documentation heading names, among those under
    `within` (a theme's number, 2.1): its name, spelt a little differently or
    with a word more. Names repeat in the ontology, so only under the
    layer's own theme. (id, name), or (None, None)."""
    import difflib
    nodes = {n["id"]: n["name"] for n in ontology_nodes() if n["id"].startswith(within + ".")}
    key = slug_of(re.sub(r"\((?:target\s+)?t?\d+[a-z]?\)", "", head, flags=re.I))
    slugs = {slug_of(n): c for c, n in nodes.items()}
    hit = slugs.get(key)
    if not hit:
        close = difflib.get_close_matches(key, slugs, n=1, cutoff=0.85) or [k for k in slugs if key.endswith("-" + k)][:1]
        hit = close and slugs[close[0]]
    return (hit, nodes[hit]) if hit else (None, None)


def find_concept(e):
    """The ontology node a layer is about. First by name: the documentation
    section whose Metadata Layer Name is this layer's GeoTIFF (or its years'),
    and that section's concept. Else guessed: within its sub-theme, the node
    whose name shares most words with its GeoTIFF's; else the sub-theme (or
    theme) itself. (id, name), or (None, None); found_by says which."""
    names = docs_layer_names()
    theme = re.match(r"\d+(?:-\d+)?", (e.get("map") or {}).get("theme") or "")
    within = theme.group(0).replace("-", ".") if theme else ""
    for src in [e["build"]["source"], ((e.get("series") or {}).get("build") or {}).get("source")]:
        head = src and names.get(file_key(src))
        c, name = concept_named(head, within) if head and within else (None, None)
        if c:
            found_by[e["id"]] = "Layer Name"
            return c, name
    found_by[e["id"]] = "guessed"
    nodes = {n["id"]: n["name"] for n in ontology_nodes()}
    m = e.get("map") or {}
    sub = re.match(r"\d+(?:-\d+)+", m.get("subtheme") or "")
    theme = re.match(r"\d+(?:-\d+)*", m.get("theme") or "")
    if sub:
        num = sub.group(0).replace("-", ".")
        fw = set(words_of(e["build"]["source"])) - EXTRA
        under = [c for c in nodes if c.startswith(num + ".")]
        best = max(under, key=lambda c: len(fw & set(words_of(nodes[c]))), default=None)
        if best and fw & set(words_of(nodes[best])):
            return best, nodes[best]
        if num in nodes:
            return num, nodes[num]
    if theme and theme.group(0).replace("-", ".") in nodes:
        c = theme.group(0).replace("-", ".")
        return c, nodes[c]
    return None, None


# How each layer's concept was found this run: "Layer Name" or "guessed".
found_by = {}


def docs_sections():
    """The documentation's headings: {slug: (heading, its lines)}."""
    global _docs
    if _docs is None:
        _docs = {}
        files = sorted(PORTAL.glob(DOCS_GLOB))
        if files:
            head, lines = None, []
            for line in files[-1].read_text().splitlines() + ["# end"]:
                if re.match(r"#{1,4} ", line):
                    if head:
                        _docs.setdefault(slug_of(head), (head, lines))
                    head, lines = line.lstrip("#").strip(), []
                else:
                    lines.append(line)
    return _docs


def slug_of(s):
    s = re.sub(r"\((t\d+[a-z]?|target \d+)\)", "", s.lower().replace("*", ""))
    return re.sub(r"[^a-z0-9]+", "-", s.replace("'", "")).strip("-")


def plain(s):
    s = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", s).replace("\\|", "|")
    return re.sub(r"\s+", " ", re.sub(r"\\([*_#\[\]()])", r"\1", s).replace("*", "")).strip()


def docs_for(concept_name):
    """The documentation's section for a concept: (heading, first sentence of
    its Context, its Source), any of them None. A heading spelt a little
    differently (Landsape/Landscape) still counts."""
    import difflib
    secs = docs_sections()
    key = slug_of(concept_name)
    if key not in secs:
        # Spelt a little differently, or with a word more ("Northern
        # Alligator Lizard" for the concept Alligator Lizard).
        close = difflib.get_close_matches(key, secs, n=1, cutoff=0.85) or \
            [k for k in secs if k.endswith("-" + key) or key.endswith("-" + k)][:1]
        if not close:
            return None, None, None
        key = close[0]
    head, lines = secs[key]
    text = "\n".join(lines)
    about = None
    m = re.search(r"\*+\s*Context\s*\**\s*[:.]\s*\**(.+?)(?:\n\s*\n|$)", text, re.S | re.I)
    if m:
        para = plain(m.group(1))
        about = re.split(r"(?<=[a-z)][.!?])\s+(?=[A-Z])", para)[0]
    src = re.search(r"^\|\s*(?:Source:?\s*)+\|\s*([^|]*?)\s*\|", text, re.M)
    credit = credit_of(src.group(1)) if src else None
    return head, about, credit


def credit_of(source):
    """A credit from the documentation's "Source:": its name, without the link
    ("TerrAdapt: https://…" is TerrAdapt). Only a link, or "See References",
    gives none: a link isn't a credit."""
    s = plain(source).strip()
    s = re.sub(r"[:\s]*<?(https?://|www\.)\S+>?.*$", "", s).strip(" :;,-")
    return s if s and not s.lower().startswith("see ") else None


def fill_from_docs(e):
    """Fill a layer's concept, and its name, about and credit where they're
    still guesses or TODOs, from the ontology and documentation. Changes it
    in place; returns {field: (before, after)} for what changed."""
    changed = {}
    concept, cname = find_concept(e)
    if not concept:
        return changed
    if e.get("concept") != concept:
        changed["concept"] = (e.get("concept"), concept)
        e["concept"] = concept
    guess = nice(Path(e["build"]["source"]).name)
    if e["name"] == guess:
        fw = words_of(e["build"]["source"])
        cw = set(words_of(cname))
        if set(fw) - EXTRA <= cw and set(fw) & cw:
            name = sentence_case(cname) + "".join(f" {w}" for w in fw if w in EXTRA and w not in cw)
            if name != e["name"]:
                changed["name"] = (e["name"], name)
                t = e.get("series")
                if t and t.get("name") == e["name"]:
                    t["name"] = name
                if t and t.get("about") == f"{e['name']}, {{year}}.":
                    t["about"] = f"{name}, {{year}}."
                e["name"] = name
    head, about, credit = docs_for(cname)
    m = e.setdefault("map", {})
    if about and "TODO" in (m.get("about") or "TODO"):
        changed["map.about"] = (m.get("about"), about)
        m["about"] = about
    if credit and "TODO" in (e.get("credit") or "TODO"):
        changed["credit"] = (e.get("credit"), credit)
        e["credit"] = credit
    return changed


def cmd_fill(ids, layers, dry_run=False, yes=False):
    """`fill`: the ontology's and documentation's words into layers that are
    still guesses or TODOs (or those named). Asks before writing."""
    todo = [e for e in layers if e["id"] in ids] if ids else [e for e in layers if e.get("map")]
    heading("From the ontology and documentation", f"   {sorted(PORTAL.glob(DOCS_GLOB))[-1].name if sorted(PORTAL.glob(DOCS_GLOB)) else 'no documentation found'}")
    rows, n, left = [], 0, []
    for e in todo:
        before = json.loads(json.dumps(e))
        ch = fill_from_docs(e)
        if "TODO" in e.get("credit", ""):
            left.append(e["id"])
        if not ch:
            continue
        n += 1
        rows.append([e["id"], e.get("concept", ""), found_by.get(e["id"], ""), ch["name"][1] if "name" in ch else "",
                     "yes" if "map.about" in ch else "", ch["credit"][1] if "credit" in ch else ""])
        if dry_run:
            e.clear()
            e.update(before)
    if not rows:
        return say("  ok    nothing to fill: every name, about and credit is written, or the documentation has nothing for it")
    table(["layer", "concept", "found by", "name now", "about from docs", "credit from docs"], rows)
    guessed = [r[0] for r in rows if r[2] == "guessed"]
    if guessed:
        say(dim(f"  {len(guessed)} found by a guess (folder and words): their Metadata Layer Name isn't their GeoTIFF's name yet."))
    if left:
        say(dim(f"  Still no credit for {len(left)}: the documentation's Metadata 'Source:' is empty for them."))
    if dry_run:
        return say(f"\n  --dry-run: nothing written. Without it, {n} layer{'s' if n != 1 else ''} change in {rel(CONFIG)}.")
    if not ask(f"\nWrite these into {rel(CONFIG)}?", yes):
        return say("Nothing written.")
    save_layers(layers)
    say(f"  Written. Every 'about' from the documentation is its Context's first sentence: worth a read.")

def cmd_new(a, layers):
    """A new layer's entry in layers.json, worked out from its GeoTIFF and
    whatever the Drive has beside it, for the rest to be written by hand."""
    try:
        e, todo, _ = new_entry(a.tif, layers, a.id, a.name, a.kind, a.like)
    except LookupError as err:
        sys.exit(str(err))
    if a.dry_run:
        say(bold("\n  The entry") + dim("   (--dry-run: not written)"))
        say(to_json(e))
    else:
        layers.append(e)
        save_layers(layers)
        say(f"\n  Added to {rel(CONFIG)}. Its role on the map, from the ontology:")
        give_roles([e])
    say_todo(e, todo)
    say(f"\n  Then: npm run layer -- make {e['id']}")


def unused_tifs(layers, found=None):
    """Every GeoTIFF in the Drive no layer uses, a set of years counted once:
    [(path inside the data folder, its years or None)]. `found`: the Drive's
    files already listed (paths inside the data folder), if they are."""
    if found is None:
        if not Path(DATA).is_dir():
            sys.exit(f"no such folder: {DATA} (--data or $ECOSCAPES_DATA to point elsewhere)")
        found = []
        with working("Looking through the Drive folder for GeoTIFFs no layer uses"):
            for dirpath, dirs, names in os.walk(DATA):
                dirs[:] = [d for d in dirs if not d.startswith(".")]
                for n in names:
                    if not n.startswith("."):
                        found.append(os.path.relpath(os.path.join(dirpath, n), DATA))
    found = sorted(p for p in found if p.lower().endswith((".tif", ".tiff")))
    used = set()
    for e in layers:
        used |= {r for _, r in layer_sources(e)}
        t = e.get("series")
        if t and t.get("build"):
            pat = re.compile("^" + re.escape(t["build"]["source"]).replace(re.escape("{year}"), r"\d{4}") + "$")
            used |= {p for p in found if pat.match(p)}
    groups = {}
    for p in found:
        if p in used:
            continue
        key = year_pattern(p) or p
        groups.setdefault(key, []).append(p)
    out = []
    for key, paths in groups.items():
        if len(paths) > 1 and "{year}" in key:
            years = sorted(int(re.search(r"((?:19|20)\d\d)(?=\.tiff?$)", Path(x).name).group(1)) for x in paths)
            out.append((key.format(year=years[0]), years))
        else:
            out += [(x, None) for x in paths]
    return sorted(out)


def cmd_new_all(a, layers):
    """`new` for every GeoTIFF in the Drive no layer uses: a row each, then
    (without --dry-run) added to layers.json, after asking."""
    if a.tif or a.id or a.name:
        sys.exit("new --all takes no GeoTIFF, --id or --name: it works them out for each file")
    todo_files = unused_tifs(layers)
    want = [x.strip() for x in (a.only or "").split(",") if x.strip()]
    if want:
        # Only the ones named: worked out alone, the rest not read at all.
        missing = [x for x in want if x not in {default_id(src) for src, _ in todo_files}]
        if missing:
            sys.exit(f"--only: no GeoTIFF no layer uses would be {', '.join(missing)} (`new --all --dry-run` lists them)")
        todo_files = [(src, ys) for src, ys in todo_files if default_id(src) in want]
    heading("New layers from the Drive", f"   {len(todo_files)} GeoTIFF{'s' if len(todo_files) != 1 else ''} or sets of years "
            + ("of the ones named" if want else "no layer uses") + f", in {DATA}")
    if not todo_files:
        return say("  ok    every GeoTIFF in the Drive is a layer already")
    global QUIET
    made, rows, close = [], [], []
    with working("Working out each one's entry") as status:
        for k, (src, years) in enumerate(todo_files, 1):
            status(f"Working out each one's entry ({k} of {len(todo_files)}: {Path(src).name})")
            QUIET = True
            try:
                e, todo, how = new_entry(src, layers + [m for m, _ in made], kind=a.kind, like_id=a.like)
            except LookupError as err:
                rows.append(["", src, "", "", "", f"skipped: {err}"])
                continue
            except Exception as err:
                rows.append(["", src, "", "", "", f"couldn't read it: {err}"])
                continue
            finally:
                QUIET = False
            made.append((e, todo))
            ys = (e.get("series") or {}).get("at")
            style = ("grey style" if how["grey"] else "style") if e["build"].get("style") else "lookup" if e["build"].get("seen") else "none"
            if how["close"]:
                close.append((e["id"], Path(src).name, how["close"]))
            rows.append([e["id"], e["name"], e["kind"], f"{ys[0]}–{ys[-1]} ({len(ys)})" if ys else "", style, ", ".join(todo)])
    table(["id", "name", "kind", "years", "look from", "for you to write"], rows)
    if close:
        say(bold("\n  No style by name, but these are close") + dim("   if one's right, rename it in the Drive to match the GeoTIFF, or set it as build.style"))
        table(["id", "GeoTIFF", "styles with a similar name"], [[i, t, ", ".join(c)] for i, t, c in close])
    if any(r[4] == "grey style" for r in rows):
        say(dim("  grey style: the Drive's style is only QGIS's black-to-white ramp, so it gets placeholder colours."))
    say(dim("  `new <GeoTIFF> --dry-run` prints any one's whole entry."))
    if not made:
        return
    if a.dry_run:
        say(f"\n  --dry-run: nothing written. Without it, {len(made)} entr{'ies' if len(made) != 1 else 'y'} go into {rel(CONFIG)}"
            + ("" if a.only else " (--only id,id for just some)") + ".")
        return
    if not ask(f"\nAdd {len(made)} entr{'ies' if len(made) != 1 else 'y'} to {rel(CONFIG)}?", a.yes):
        return say("Nothing added.")
    layers += [e for e, _ in made]
    save_layers(layers)
    say(f"\n  Their roles on the map, from the ontology:")
    give_roles([e for e, _ in made])
    say(f"\n  Added {len(made)} to {rel(CONFIG)}. Then: fill in the TODOs, and `npm run layer -- make <layer>` for each"
        + " (or `npm run build:layers` builds every one not built yet).")


# ---- check: every check in one place, before a deploy ---------------------
# What the site will need from the layers, the stories and the portal, said
# before it builds rather than as a page that won't load. `npm run check:data`
# (which the deploy runs) is this.

# The ontology concept each story card names ({#1.1.2}), as it was named when
# last accepted: a concept renamed under a card (Species at Risk {#2.2.3} that
# became Species Occurrences) is then said, until `check --accept`.
STORY_CONCEPTS = PORTAL / "ontology/story-concepts.json"
STORY_FILES = ["home.md", "ecotour/*.md", "ecosite/stories/*.md"]


def story_concepts():
    """Every story card's ontology number: [(file, heading, id)]."""
    out = []
    for pat in STORY_FILES:
        for f in sorted(PORTAL.glob(pat)):
            for line in f.read_text(encoding="utf-8").splitlines():
                m = re.match(r"^\s*#{1,4}\s+(.*?)\s*\{#([\d.]+|ROOT)\}\s*$", line)
                if m:
                    out.append((str(f.relative_to(PORTAL)), m.group(1), m.group(2)))
    return out


def cmd_check(layers, accept=False):
    """Every check, then exit 1 if anything must be fixed before a deploy.
    Warnings are said and don't stop it."""
    heading("Before a deploy", f"   {rel(PORTAL)}")
    errors, warnings = [], []
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from portal import settings

    # The layers' own checks, and the Map's modules (JavaScript, as the site).
    for cmd in (["node", "shared/tools/check-data.mjs"], ["node", "map/tools/check-page-order.mjs"]):
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, env={**os.environ, "PORTAL_DIR": str(PORTAL)})
        out = (r.stdout + r.stderr).strip()
        (errors if r.returncode else []).append(out)
        if not r.returncode:
            say(f"  ok    {out.splitlines()[-1] if out else ' '.join(cmd)}")

    # No TODO left in what the map shows of a layer.
    for e in layers:
        if not e.get("map"):
            continue
        m = e["map"]
        for what, v in (("name", e.get("name")), ("credit", e.get("credit")), ("about", m.get("about")),
                        ("theme", m.get("theme")), ("sub-theme", m.get("subtheme"))):
            if v and "TODO" in v:
                warnings.append(f"{e['id']}: its {what} is still TODO")

    # Every menu place a layer names exists.
    themes_file = INDEX if SYNCED else PORTAL / "themes.json"
    themes = json.loads(INDEX.read_text())["themes"] if SYNCED else json.loads(themes_file.read_text()) if themes_file.exists() else []
    known = {t["id"] for t in themes} | {st["id"] for t in themes for st in t.get("subthemes") or []}
    # Borrowed layers too: their menu places must be in this portal's themes.
    lent = []
    for _, b in _borrowed:
        theirs = {x["id"]: x for x in json.loads((PORTAL.parent / b["from"] / "layers.json").read_text()) if "from" not in x}
        lent += [theirs[i] for i in b.get("pick") or theirs if i in theirs]
    for e in layers + lent:
        m = e.get("map") or {}
        for what in ("theme", "subtheme"):
            v = m.get(what)
            if v and "TODO" not in v and v not in known:
                errors.append(f"{e['id']}: its {what} {v} isn't in {rel(themes_file)}: the map's menu has no place for it")

    # Every story card's concept: in the ontology, and named as it was.
    nodes = {n["id"]: n["name"] for n in ontology_nodes()} if ONTOLOGY.exists() else {}
    if nodes:
        seen = json.loads(STORY_CONCEPTS.read_text()) if STORY_CONCEPTS.exists() else {}
        now = {}
        for f, head, cid in story_concepts():
            if cid not in nodes:
                errors.append(f"{f}: \"{head}\" names {{#{cid}}}, which the ontology doesn't have")
                continue
            now[cid] = nodes[cid]
            if cid in seen and seen[cid] != nodes[cid]:
                warnings.append(f"{f}: \"{head}\" {{#{cid}}} was {seen[cid]} and is now {nodes[cid]} in the ontology: still the card's concept?"
                                + " (check --accept once it is)")
        # And every layer's concept (a synced portal's .qlr keyword, or its sub-theme).
        for e in layers:
            if e.get("concept") and e["concept"] not in nodes:
                warnings.append(f"{e['id']}: its concept {e['concept']} isn't in the ontology")
        if accept or not STORY_CONCEPTS.exists():
            STORY_CONCEPTS.write_text(json.dumps(dict(sorted(now.items())), indent=2, ensure_ascii=False) + "\n")
            say(f"  ok    the stories' concepts recorded in {rel(STORY_CONCEPTS)}")
        else:
            say(f"  ok    {len(now)} story cards' concepts in the ontology")

    # Each module that's on has what it needs.
    off = {k for k, v in (settings(PORTAL).get("modules") or {}).items() if v is False}
    sampled = [e for e in layers if (e.get("built") or {}).get("sample")]
    if (PORTAL / "reports/biodiversity-profile.md").exists() and "ecoprofile" not in off and not sampled:
        errors.append("EcoProfiles is on, but no layer has an area sample to count: build one, or switch it off (portal.md modules:)")
    if "ecoplan" not in off and not [e for e in sampled if e.get("sandbox")]:
        warnings.append("EcoPLAN is on, but no layer is in the Data Sandbox (a `sandbox` entry, built): switch it off, or add one")
    if (PORTAL / "ecosite").is_dir() and "ecosite" not in off:
        for post in sorted((PORTAL / "ecosite").glob("*.md")):
            m = re.search(r"^story:\s*(\S+)", post.read_text(encoding="utf-8"), re.M)
            if m and not any((PORTAL / "media/stories" / m.group(1) / "phone").glob("*.mp4")):
                warnings.append(f"ecosite/{post.name}: its story {m.group(1)} isn't filmed for phones yet (npm run render:story -- {m.group(1)})")

    for w in dict.fromkeys(warnings):
        say(f"  {yellow('warn')}  {w}")
    for x in errors:
        say(f"  {red('FAIL')}  {x}")
    if errors:
        sys.exit(f"\n  {len(errors)} to fix before a deploy.")
    say(f"\n  ok    ready to deploy" + (f" ({len(warnings)} warning{'s' if len(warnings) != 1 else ''})" if warnings else ""))


def cmd_make(e, layers, yes):
    """A layer from GeoTIFF to tile host, a step at a time, asking between."""
    warnings = cmd_inspect(e)
    if not source(e["build"]["source"], must=False):
        return
    if not ask(f"\nBuild {e['id']}" + (f" ({warnings} to look at, above)" if warnings else "") + "?", yes):
        return say("Stopped before building: nothing changed.")
    build_layer(e)
    save_layers(layers)
    bad = cmd_verify(e)
    cmd_preview(e, show=not yes)
    if bad:
        return say(f"\nNot uploaded: {bad} check{'s' if bad > 1 else ''} failed, above. The files are in {rel(OUT)}/ to look at.")
    cmd_upload(layer_files(e), e["id"], yes)


def main():
    global DATA, _tifs
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", help="the folder the GeoTIFFs are in (default: $ECOSCAPES_DATA, or the source portal.md's data: names, in ~/.config/ecoscapes/sources.json)")
    sub = ap.add_subparsers(dest="cmd", required=True, metavar="sync | status | check | changes | inspect | style | fill | build | verify | accuracy | preview | upload | make | new")
    p = sub.add_parser("sync", help="the data folder to the map: build and upload what's new or changed, write layers.index.json (docs/LAYER-SPEC.md)")
    p.add_argument("--dry-run", action="store_true", help="say what's there and what would happen; change nothing")
    p.add_argument("--no-upload", action="store_true", help="build and write the index, but upload nothing")
    p.add_argument("--rebuild", action="append", metavar="LAYER", help="build this layer again even if nothing changed")
    p.add_argument("--yes", action="store_true", help="upload without asking")
    p = sub.add_parser("status", help="every layer: its GeoTIFF, what's built, what's uploaded")
    p.add_argument("--json", action="store_true", help="as JSON, on stdout (the layers app reads it)")
    p = sub.add_parser("check", help="every check before a deploy: the layers, their words, the menu, the stories' concepts, the modules")
    p.add_argument("--accept", action="store_true", help="the stories' concepts as the ontology names them now are right: record them")
    p = sub.add_parser("changes", help="what's new or changed in the Drive since each layer was built")
    p.add_argument("--all", action="store_true", help="also list the style and lookup files no layer uses")
    p = sub.add_parser("accuracy", help="the map's tiles against the GeoTIFFs in the Drive, pixel by pixel")
    p.add_argument("ids", nargs="*", metavar="layer", help="layers to check (none: every built one)")
    p.add_argument("--tiles", type=int, default=24, help="full-detail tiles to read from each file (default 24)")
    for name, text in (("inspect", "the GeoTIFF and its conversion table"), ("verify", "the built files against the GeoTIFF"),
                       ("preview", "a picture of what was built"), ("upload", "to the tile host (asks first)"),
                       ("make", "inspect, build, verify, preview, upload: asking as it goes")):
        p = sub.add_parser(name, help=text)
        p.add_argument("ids", nargs="*" if name == "upload" else "+", metavar="layer", help="a layer's id in layers.json" + (" (or a GeoTIFF's path)" if name == "inspect" else ""))
        if name in ("upload", "make"):
            p.add_argument("--yes", action="store_true", help="answer every question yes")
        if name == "upload":
            p.add_argument("--all", action="store_true", help="every built layer's files, and the outlines")
            p.add_argument("--file", action="append", default=[], metavar="PATH", help="any other file under public/tiles (basemap-study.pmtiles, terrain.pmtiles); may be given more than once")
            p.add_argument("--force", action="store_true", help="upload even what the tile host already has")
        if name == "preview":
            p.add_argument("--no-open", action="store_true", help="write the picture without opening it")
    p = sub.add_parser("style", help="a layer's labels and colours against the Drive's style, class names and lookups")
    p.add_argument("ids", nargs="+", metavar="layer")
    p.add_argument("--yes", action="store_true", help="answer every question yes")
    p = sub.add_parser("fill", help="names, abouts and credits from the ontology and documentation, where still guesses or TODOs")
    p.add_argument("ids", nargs="*", metavar="layer", help="layers to fill (none: every one on the map)")
    p.add_argument("--dry-run", action="store_true", help="show what would change without writing it")
    p.add_argument("--yes", action="store_true", help="write without asking")
    p = sub.add_parser("build", help="GeoTIFF to map files")
    p.add_argument("ids", nargs="*", metavar="layer", help="layers to (re)build; none: every one not built yet")
    p.add_argument("--all", action="store_true", help="every layer, built or not")
    p = sub.add_parser("new", help="a new entry in layers.json from a GeoTIFF and what the Drive has beside it")
    p.add_argument("tif", nargs="?", help="the GeoTIFF: a path, or a path inside the data folder")
    p.add_argument("--all", action="store_true", help="every GeoTIFF in the Drive no layer uses (a set of years once): a row each, then added after asking")
    p.add_argument("--only", metavar="ID,ID", help="with --all: add just these")
    p.add_argument("--yes", action="store_true", help="with --all: add without asking")
    p.add_argument("--id", help="its id (default: from its file name)")
    p.add_argument("--dry-run", action="store_true", help="show the entry without adding it")
    p.add_argument("--name")
    p.add_argument("--kind", choices=["classes", "categories", "continuous"])
    p.add_argument("--like", help="a layer to copy the credit and the map's theme from")
    a = ap.parse_args()
    if a.data:
        DATA = a.data
        _tifs = None
    if a.cmd == "sync":
        import layer_sync
        return layer_sync.run(sys.modules[__name__], a)
    if SYNCED and a.cmd in ("build", "make", "new", "fill", "style", "upload", "changes", "status"):
        sys.exit(f"{rel(PORTAL)} syncs its layers from its data folder: npm run layer -- sync (--dry-run to look first)")
    layers = load_layers()
    by_id = {e["id"]: e for e in layers}
    save = lambda: save_layers(layers)

    start_record(a)
    if a.cmd == "status":
        return cmd_status(layers, a.json)
    if a.cmd == "check":
        return cmd_check(layers, a.accept)
    if a.cmd == "changes":
        return cmd_changes(layers, a.all)
    if a.cmd == "accuracy":
        for i in a.ids:
            if i not in by_id:
                sys.exit(f"no layer {i} in {rel(CONFIG)} (shared/tools/layer.py status lists them)")
        todo = [by_id[i] for i in a.ids] or [e for e in layers if e.get("built")]
        sys.exit(1 if sum(cmd_accuracy(e, a.tiles) for e in todo) else 0)
    if a.cmd == "new":
        if a.all:
            cmd_new_all(a, layers)
        elif not a.tif:
            sys.exit("new: give a GeoTIFF, or --all for every one no layer uses")
        else:
            cmd_new(a, layers)
        return stuck_note()
    if a.cmd == "fill":
        for i in a.ids:
            if i not in by_id:
                sys.exit(f"no layer {i} in {rel(CONFIG)} (shared/tools/layer.py status lists them)")
        return cmd_fill(a.ids, layers, a.dry_run, a.yes)
    if a.cmd == "style":
        for i in a.ids:
            if i not in by_id:
                sys.exit(f"no layer {i} in {rel(CONFIG)} (shared/tools/layer.py status lists them)")
            cmd_style(by_id[i], layers, a.yes)
        return stuck_note()
    ids = getattr(a, "ids", [])
    for i in ids:
        if i not in by_id and not (a.cmd == "inspect" and os.path.exists(os.path.expanduser(i))):
            sys.exit(f"no layer {i} in {rel(CONFIG)} (shared/tools/layer.py status lists them)")
    if a.cmd == "build":
        todo = [e for e in layers if (e["id"] in ids) or a.all or (not ids and "built" not in e)]
        for e in todo:
            build_layer(e)
            # Written after each, so a long run stopped part way keeps what it did.
            save()
        return say(f"\n{len(todo)} layer{'s' if len(todo) != 1 else ''} built. Next: verify, preview, upload (or `make` does them in turn).")
    failed = 0
    if a.cmd == "upload":
        if a.all:
            cmd_upload(all_files(layers), "every layer and outline", a.yes, a.force)
        for f in a.file:
            if not (TILES / f).exists():
                sys.exit(f"no such file: public/tiles/{f}")
        if a.file:
            cmd_upload(a.file, ", ".join(a.file), a.yes, a.force)
        if not (ids or a.all or a.file):
            sys.exit("upload what? a layer's id, --all, or --file <a path under public/tiles>")
    for i in ids:
        if a.cmd == "inspect":
            if i in by_id:
                cmd_inspect(by_id[i])
            else:
                # A GeoTIFF that isn't a layer yet: as a layer would be, with nothing set.
                tif = str(Path(i).expanduser().resolve())
                cmd_inspect({"id": Path(tif).stem, "name": "(not a layer yet)", "kind": "unknown", "build": {"source": tif}, "legend": [{"colour": "#888888", "label": "-"}]}, tif)
        elif a.cmd == "verify":
            failed += cmd_verify(by_id[i])
        elif a.cmd == "preview":
            cmd_preview(by_id[i], show=not a.no_open)
        elif a.cmd == "upload":
            cmd_upload(layer_files(by_id[i]), i, a.yes, a.force)
        elif a.cmd == "make":
            cmd_make(by_id[i], layers, a.yes)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
