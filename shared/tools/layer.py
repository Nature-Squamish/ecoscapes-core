#!/usr/bin/env python3
# In short: The layer tool. Turns the GeoTIFFs in a portal's data folder into
# the files its map reads (sync, in layer_sync.py), draws and checks what was
# made, runs every check before a deploy, and uploads the base map and outlines.
"""
  npm run layer -- sync                          # the data folder to the map (docs/LAYER-SPEC.md)
  npm run layer -- sync --dry-run                # look first: nothing built or sent
  npm run layer -- check                         # every check before a deploy (npm run check:data)
  npm run layer -- preview landcover             # a picture of a layer as it was built
  npm run layer -- accuracy landcover            # its map files against the GeoTIFFs, pixel by pixel
  npm run layer -- upload terrain.pmtiles        # a base map or outlines file in public/tiles (asks first)

How a layer's map files are made, for each GeoTIFF:

1. Warp. gdalwarp reprojects the GeoTIFF from BC Albers to Web Mercator onto
   whole z12 tiles (about 24 m a pixel here, near the 30 m of the data),
   nearest neighbour, so every pixel keeps a real value of the layer. Only the
   part of the study area (portal.md `limit`) the layer covers.
2. Quantise. Each value becomes one byte: 0 is no data, 1..255 the value
   scaled between the layer's lo and hi (its own minimum and maximum unless
   `build` gives them): byte = 1 + round((v - lo) / (hi - lo) * 254), read back
   as v = lo + (byte - 1) / 254 * (hi - lo). A layer's years share its lo and
   hi, so one colour table draws all of them. 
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
6. Count. The values again, on the portal's counting grid: the data's own
   projection, pixel size and pixels (30 m BC Albers for Nature Squamish), cut
   into pieces with each piece's count of each byte: <id>.count.pmtiles, which
   the area reports count from, so they count the pixels the data's authors
   do (see "The counting copy" below).
7. Record. Into the layer's `built` in the portal's layers.index.json: lo,
   hi, a 64-bin histogram, the sample's grid and its count of each byte; for a
   layer of a few set values, the exact value each byte stands for (`values`: a
   byte's place between lo and hi can be several percent off a small value);
   and a hash of each file built (`files`), which the bucket's must match
   before the site will build (check-data.mjs).

Needs GDAL and the pmtiles CLI (brew install gdal pmtiles), numpy and Pillow,
and Rich for its look in the terminal (plain lines without it). Files land in
public/tiles/ (not committed) and go up to the portal's R2 bucket with
wrangler: layers and outlines in the portal's folder there, the base map at
the top. The index records what's up there; commit it, and the site's
addresses for the map files change with it, so a replaced file reaches people
who had the old one.
"""
import argparse, hashlib, io, json, math, os, re, sqlite3, subprocess, sys, tempfile, time, unicodedata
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
TILES = ROOT / "public/tiles"
# Where this version's files sit on the tile host (portal.md's tiles:, as the
# site reads it: shared/tiles.mjs): layers and outlines in the version's own
# folder, as VALUES_ON_HOST and OUTLINES_ON_HOST in shared/lib/paths.ts; the
# basemap, terrain and fonts at the top. $BUCKET overrides the bucket.
TILES_AT = portal_tiles()
ON_HOST = {"values/": f"{TILES_AT['folder']}values/", "outlines/": f"{TILES_AT['folder']}outlines/"}
BUCKET = os.environ.get("BUCKET") or TILES_AT["bucket"]
# The portal's own Cloudflare (docs/NEW-PORTAL.md, step 6): its token, kept on
# this Mac in ~/.config/ecoscapes/<id>.env (the id is the portal folder's name
# less ecoscapes-portal-), so an upload goes to its account and no other, as
# the layers app does. Not over a token already given.
_CF = Path(os.path.expanduser(f"~/.config/ecoscapes/{PORTAL.name.removeprefix('ecoscapes-portal-')}.env"))
if _CF.exists() and not os.environ.get("CLOUDFLARE_API_TOKEN"):
    for _m in re.finditer(r"^\s*(?:export\s+)?(CLOUDFLARE_[A-Z_]+)=(.*)$", _CF.read_text(), re.M):
        os.environ[_m.group(1)] = _m.group(2).strip().strip("'\"")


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
    """The portal's layers as its last sync wrote them (none before its first)."""
    return index_layers() if SYNCED else []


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


def write_whole(path, text):
    """A file written whole or not at all: to a file beside it, then put in
    its place in one step, so a run stopped part way (or a reader looking
    while it writes) never finds half of layers.index.json."""
    path = Path(path)
    part = path.with_name(path.name + ".part")
    part.write_text(text, encoding="utf-8")
    os.replace(part, path)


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
    # a too: a block whose only data is its top-left pixel (three no-data
    # neighbours agree on 0, and win the vote) keeps that pixel.
    for x in (a, b, c, d):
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
    # The z12 tiles to warp. The map's tiles have always been cut from whole z6
    # tiles (2^(MAXZ-MINZ) z12 tiles a side) around the part of the study area
    # the data covers, so every shallower zoom was a plain 2x2 reduction -- and
    # whatever data falls in those z6 tiles is drawn, a little past the limit
    # too. Warping all of them came to 32768 x 16384 floats (2 GiB) for Nature
    # Squamish, mostly empty. Now only the tiles in there the GeoTIFF reaches
    # are warped (a tile more each side: its outline bows a little between the
    # corners once reprojected), and the tiling pads each zoom out to whole
    # tiles instead (_build_file): the same pixels, so the same tiles.
    step = 2 ** (MAXZ - MINZ)
    bx0 = tile_x(w, MAXZ) // step * step
    by0 = tile_y(n, MAXZ) // step * step
    bx1 = (tile_x(e, MAXZ) // step + 1) * step
    by1 = (tile_y(s, MAXZ) // step + 1) * step
    x0 = max(bx0, tile_x(min(p[0] for p in ring), MAXZ) - 1)
    y0 = max(by0, tile_y(max(p[1] for p in ring), MAXZ) - 1)
    x1 = min(bx1, tile_x(max(p[0] for p in ring), MAXZ) + 2)
    y1 = min(by1, tile_y(min(p[1] for p in ring), MAXZ) + 2)
    size = 2 * HALF / 2**MAXZ
    te = [x0 * size - HALF, HALF - y1 * size, x1 * size - HALF, HALF - y0 * size]
    W, H = (x1 - x0) * TILE, (y1 - y0) * TILE
    raw = os.path.join(tmp, "v.bin")
    # -et 0: each pixel's place in the GeoTIFF worked out exactly. GDAL's
    # default guesses most of them from a line through a few, and where that
    # guess falls depends on the window warped, so a few pixels on a cell's
    # edge would come out from its neighbour if the window moved.
    r = subprocess.run([
        "gdalwarp", "-q", "-overwrite", "-et", "0", "-t_srs", "EPSG:3857",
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
        # A spread-out sample first, as sorting every value (about 100M) just
        # to learn there are more than FEW is slow: more than FEW in the
        # sample means more than FEW in all. Few in the sample, and every value
        # among them, means those are all of them; only a rare value the
        # sample missed needs the full count.
        distinct = np.unique(vok[::max(1, len(vok) // 1_000_000)])
        if len(distinct) <= FEW and not np.isin(vok, distinct).all():
            distinct = np.unique(vok)
        if len(distinct) <= FEW:
            stats["distinct"] = [float(x) for x in distinct]
        say(dim(f"  quantise  values {lo:g} to {hi:g}{' (set)' if given else ' (its own lowest and highest)'} stored as bytes 1 to 255,"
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
        # `level` is this zoom's pixels and (px, py) where its top-left one sits
        # in the zoom's whole pixel grid. The warp starts on a z12 tile, which
        # shallower zooms needn't: there it starts part way into a tile, so
        # each zoom's bytes are padded with no data out to whole tiles before
        # they're cut. Every pixel lands where it did when the warp covered
        # whole z6 tiles, so the tiles are the same, byte for byte. (A z12
        # tile's corner is a multiple of 256 px, so every zoom down to z6
        # starts on an even pixel and the 2 x 2 blocks line up as before.)
        level, q = v, None
        px_, py_ = x0 * TILE, y0 * TILE
        mode = opts.get("mode", False)
        with ThreadPoolExecutor(os.cpu_count() or 4) as pool:  # Pillow lets go of the GIL to encode
            per = []
            for z in range(MAXZ, MINZ - 1, -1):
                status(f"Tiling {{name}} at z{z} ({count:,} tiles so far)")
                before = count
                if mode:
                    q = quantise(level, ok) if z == MAXZ else commonest(q)
                else:
                    q = quantise(level, ok if z == MAXZ else None)
                tx0, ty0 = px_ // TILE, py_ // TILE
                left, top = px_ - tx0 * TILE, py_ - ty0 * TILE
                right = -(left + q.shape[1]) % TILE
                bottom = -(top + q.shape[0]) % TILE
                if left or top or right or bottom:
                    q = np.pad(q, ((top, bottom), (left, right)))
                for ty in range(q.shape[0] // TILE):
                    row = [(tx, q[ty * TILE:(ty + 1) * TILE, tx * TILE:(tx + 1) * TILE]) for tx in range(q.shape[1] // TILE)]
                    row = [(tx, t) for tx, t in row if t.any()]
                    for (tx, t), data in zip(row, pool.map(webp, [t for _, t in row])):
                        x, y = tx0 + tx, ty0 + ty
                        db.execute("insert into tiles values (?, ?, ?, ?)", (z, x, 2**z - 1 - y, data))
                        count += 1
                per.append(f"z{z} {count - before:,}")
                if z > MINZ:
                    if mode:
                        # The padded bytes go on: whole tiles, so an even size
                        # from an even corner, as the 2 x 2 blocks need.
                        px_, py_ = tx0 * TILE // 2, ty0 * TILE // 2
                    else:
                        level = level[::2, ::2]
                        px_, py_ = px_ // 2, py_ // 2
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


# ---- The counting copy -------------------------------------------------------
# What reports count from (shared/lib/area-count.ts): a layer's values on the
# portal's counting grid -- its data's own projection, pixel size and pixel
# lattice, over the study area -- so a report counts the pixels the data's
# authors count, each its nominal area (30 x 30 m: 0.09 ha). Set once, from the
# first GeoTIFF counted, and kept in layers.index.json (`count`); a GeoTIFF on
# another grid is fitted onto it, nearest neighbour, and its entry says so.
# Cut into PIECE x PIECE pieces, lossless WebP, in a .pmtiles file read a piece
# at a time (z/x/y there is only an address: x, y the piece's column and row
# on the grid). Each piece's count of each byte goes in the file's metadata,
# so a piece wholly inside an area is counted without being read.
PIECE = 256
# The portal's counting grid, as the index has it (set by sync, or here).
COUNT_GRID = None


def count_file(e):
    return f"values/{e['id']}.count.pmtiles"


def to_lonlat(pts, wkt, back=False):
    """Points from longitude and latitude to a projection (or `back` from it)."""
    ll = "+proj=longlat +datum=WGS84 +no_defs"
    src, dst = (wkt, ll) if back else (ll, wkt)
    out = subprocess.run(["gdaltransform", "-s_srs", src, "-t_srs", dst, "-output_xy"],
                         input="\n".join(f"{x} {y}" for x, y in pts), capture_output=True, text=True, check=True).stdout
    return [tuple(map(float, l.split()[:2])) for l in out.strip().splitlines()]


def count_grid_from(tif):
    """A counting grid from a GeoTIFF: its projection, pixel size and pixel
    lattice, over the study area (the limit's edges, projected, and the
    pixels round them)."""
    f = source_facts(tif)
    gt = f["gt"]
    sx, sy = abs(gt[1]), abs(gt[5])
    w, s, e, n = LIMIT
    edge = [(w + (e - w) * i / 40, s) for i in range(41)] + [(w + (e - w) * i / 40, n) for i in range(41)]
    edge += [(w, s + (n - s) * i / 40) for i in range(41)] + [(e, s + (n - s) * i / 40) for i in range(41)]
    xy = to_lonlat(edge, f["wkt"])
    xs, ys = [p[0] for p in xy], [p[1] for p in xy]
    # Snapped outward onto the GeoTIFF's own lattice.
    x0 = gt[0] + math.floor((min(xs) - gt[0]) / sx) * sx
    y0 = gt[3] - math.floor((gt[3] - max(ys)) / sy) * sy
    W = math.ceil((max(xs) - x0) / sx)
    H = math.ceil((y0 - min(ys)) / sy)
    proj4 = subprocess.check_output(["gdalsrsinfo", "-o", "proj4", tif], text=True).strip().strip("'")
    grid = {"crs": f["crs"], "proj4": proj4, "x0": x0, "y0": y0, "size": [sx, sy], "w": W, "h": H, "piece": PIECE}
    # Projected: each pixel its nominal area, as the data's authors count it.
    # In degrees: each row its own area, worked out on the page.
    if f["projected"]:
        grid["ha"] = sx * sy / 1e4
    grid["wkt"] = f["wkt"]
    return grid


_crs_keys = {}


def crs_key(wkt):
    """A projection as what it does, not what it's called: three points of the
    study area projected by it, to the centimetre. One projection is often
    written several ways ("NAD83 / BC Albers", "NAD_1983_Albers", unnamed)."""
    if wkt not in _crs_keys:
        w, s, e, n = LIMIT
        pts = to_lonlat([(w, s), (e, n), ((w + e) / 2, (s + n) / 2)], wkt)
        _crs_keys[wkt] = tuple(round(c, 2) for p in pts for c in p)
    return _crs_keys[wkt]


def choose_count_grid(tifs):
    """The counting grid most of a portal's GeoTIFFs share (one projection,
    pixel size and lattice), so as few as can be are fitted onto it."""
    groups = {}
    for tif in tifs:
        f = source_facts(tif)
        gt = f["gt"]
        sx, sy = abs(gt[1]), abs(gt[5])
        key = (crs_key(f["wkt"]), round(sx, 6), round(sy, 6), round((gt[0] / sx) % 1, 2) % 1, round((gt[3] / sy) % 1, 2) % 1)
        groups.setdefault(key, []).append((tif, f["wkt"]))
    best = max(groups.values(), key=len)
    say(f"  counting grid: {len(best)} of {len(tifs)} GeoTIFFs share one grid; it's theirs")
    # Its projection by its proper name, from one that gives its EPSG code.
    named = [t for t, wkt in best if re.search(r'ID\["EPSG",\d+\]\]\s*$', wkt)]
    return count_grid_from((named or [best[0][0]])[0])


def on_grid(f, g):
    """Whether a GeoTIFF's pixels are the counting grid's: one projection, one
    pixel size, one lattice (to a hundredth of a pixel)."""
    gt = f["gt"]
    sx, sy = g["size"]
    same = abs(abs(gt[1]) - sx) < 1e-6 * sx and abs(abs(gt[5]) - sy) < 1e-6 * sy and crs_key(f["wkt"]) == crs_key(g["wkt"])
    fx, fy = (gt[0] - g["x0"]) / sx, (g["y0"] - gt[3]) / sy
    return same and abs(fx - round(fx)) < 0.01 and abs(fy - round(fy)) < 0.01


def build_count(e, tif=None):
    """A layer's counting copy, from its main GeoTIFF and its built lo and hi.
    Sets the portal's counting grid from it if there's none yet. Returns what
    goes in the layer's `built.count`."""
    global COUNT_GRID
    tif = tif or source(e["build"]["source"])
    b = e["built"]
    if COUNT_GRID is None:
        COUNT_GRID = count_grid_from(tif)
        g = COUNT_GRID
        say(f"  counting grid set from {Path(tif).name}: {g['crs']}, {g['size'][0]:g} x {g['size'][1]:g} "
            f"{'m' if g.get('ha') else 'degree'} pixels, {g['w']:,} x {g['h']:,} over the study area")
    g = COUNT_GRID
    fitted = not on_grid(source_facts(tif), g)
    sx, sy = g["size"]
    out = OUT / f"{e['id']}.count.pmtiles"
    with tempfile.TemporaryDirectory() as tmp, working(f"Counting copy of {e['id']}"):
        raw = os.path.join(tmp, "c.bin")
        r = subprocess.run([
            # On the grid: its projection taken as the grid's (often the same
            # one by another name), so its pixels are copied as they are.
            "gdalwarp", "-q", "-overwrite", *([] if fitted else ["-s_srs", g["wkt"]]), "-t_srs", g["wkt"],
            "-te", str(g["x0"]), str(g["y0"] - g["h"] * sy), str(g["x0"] + g["w"] * sx), str(g["y0"]),
            "-ts", str(g["w"]), str(g["h"]), "-r", "near", "-ot", "Float32", "-dstnodata", "nan",
            "-of", "ENVI", "-wo", "NUM_THREADS=ALL_CPUS", "-multi", tif, raw,
        ], stderr=subprocess.PIPE, text=True)
        for line in r.stderr.splitlines():
            if line.strip() and "Several coordinate operations" not in line:
                say("  gdalwarp: " + line)
        if r.returncode:
            sys.exit(f"gdalwarp failed on {tif} (counting copy)")
        v = np.fromfile(raw, dtype=np.float32).reshape(g["h"], g["w"])
        if "scale" in e["build"]:
            v *= e["build"]["scale"]
        q = to_bytes(v, b["lo"], b["hi"])
        del v
        cols, rows = math.ceil(g["w"] / PIECE), math.ceil(g["h"] / PIECE)
        z = max(0, math.ceil(math.log2(max(cols, rows))))
        pad = np.zeros((rows * PIECE, cols * PIECE), dtype=np.uint8)
        pad[: g["h"], : g["w"]] = q
        mb = os.path.join(tmp, "c.mbtiles")
        db = sqlite3.connect(mb)
        db.execute("create table metadata (name text, value text)")
        db.execute("create table tiles (zoom_level int, tile_column int, tile_row int, tile_data blob)")
        totals = {}
        pieces = []
        for py in range(rows):
            for px_ in range(cols):
                t = pad[py * PIECE:(py + 1) * PIECE, px_ * PIECE:(px_ + 1) * PIECE]
                if t.any():
                    pieces.append((px_, py, np.ascontiguousarray(t)))
        with ThreadPoolExecutor(os.cpu_count() or 4) as pool:
            for (px_, py, t), data in zip(pieces, pool.map(webp, [t for *_, t in pieces])):
                db.execute("insert into tiles values (?, ?, ?, ?)", (z, px_, 2**z - 1 - py, data))
                c = np.bincount(t.ravel(), minlength=256)
                totals[f"{px_}/{py}"] = [int(x) for k in np.nonzero(c[1:])[0] for x in (k + 1, c[k + 1])]
        meta = {"name": f"{e['id']} counting copy", "format": "webp", "type": "overlay", "minzoom": z, "maxzoom": z,
                "bounds": "-180,-85,180,85",
                "json": json.dumps({"counting": {"grid": {k: g[k] for k in ("crs", "x0", "y0", "size", "w", "h", "piece")},
                                                 "z": z, "totals": totals}}, separators=(",", ":"))}
        db.executemany("insert into metadata values (?, ?)", [(k, str(x)) for k, x in meta.items()])
        db.commit()
        db.close()
        out.parent.mkdir(parents=True, exist_ok=True)
        subprocess.check_call(["pmtiles", "convert", mb, str(out)], stdout=subprocess.DEVNULL)
    n = int((q > 0).sum())
    say(dim(f"  count     the values on the counting grid ({'fitted onto it, nearest neighbour' if fitted else 'its own pixels, as they are'}): "
            f"{len(pieces):,} pieces of {PIECE} x {PIECE}, {n:,} pixels with data"))
    say(f"  wrote {rel(out)}: {os.path.getsize(out) / 1e6:.1f} MB")
    rec = {"z": z}
    if fitted:
        rec["fitted"] = True
        say(f"  WARNING: {Path(tif).name} isn't on the counting grid ({g['crs']}, {sx:g} m): fitted onto it, so a report's "
            "counts of it can be a pixel off at edges")
    return rec


# ---- The terminal ------------------------------------------------------------
# Drawn with Rich (pip install rich): an orange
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

# The orange, and the spinner: a star that turns over.
ORANGE = "#d97757"
if RICH:
    SPINNERS["star"] = {"interval": 120, "frames": ["·", "✢", "✳", "✶", "✻", "✽", "✻", "✶", "✳", "✢"]}

    class Seconds(ProgressColumn):
        """The time taken so far: (12s)."""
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
    """A step begun: a line to itself, after a blank one, with a dot."""
    if QUIET:
        return
    if not RICH:
        return say("\n" + bold(text) + (dim(aside) if aside else ""))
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
    p = Progress(SpinnerColumn("star", style=ORANGE), TextColumn("{task.description}…", style=ORANGE, markup=False),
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


def vector_file(e):
    return f"values/{e['id']}.vector.pmtiles"


def layer_files(e):
    """A built layer's files, as paths under public/tiles."""
    if e.get("vector"):
        return [vector_file(e)]
    out = [f"values/{e['id']}.pmtiles", f"values/{e['id']}.sample.webp"]
    out += [f"values/{e['id']}/{y}.pmtiles" for y in (e.get("series") or {}).get("built") or []]
    if (e.get("built") or {}).get("count"):
        out.append(count_file(e))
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
    # What reports count from: the values on the portal's counting grid.
    if e["kind"] != "imagery":
        stats["count"] = build_count(e)
    # Each file as built: what the tile host's copy must match.
    stats["files"] = {f: digest(TILES / f) for f in layer_files(e)}
    # And each GeoTIFF as it was when built (its size and when it was last
    # changed), so sync can tell when it's changed.
    stats["sources"] = {r: fingerprint(Path(DATA) / r) for _, r in layer_sources(e)}
    say(f"  recorded in {rel(INDEX)} (lo {stats['lo']:g}, hi {stats['hi']:g}"
        f"{', ' + str(len(stats['values'])) + ' exact values' if stats.get('values') else ''}); {time.time() - t0:.0f} s")


# ---- Looking at things -------------------------------------------------------
TTY = RICH or sys.stderr.isatty()
bold = (lambda t: f"\033[1m{t}\033[0m") if TTY else (lambda t: t)
dim = (lambda t: f"\033[2m{t}\033[0m") if TTY else (lambda t: t)
red = (lambda t: f"\033[31m{t}\033[0m") if TTY else (lambda t: t)
yellow = (lambda t: f"\033[33m{t}\033[0m") if TTY else (lambda t: t)


# Words in a table's cells that say how a thing stands, coloured to match.
GOOD = {"same", "there already"}
TODO = {"new", "GeoTIFF changed", "style changed", "to build again", "to count", "to send"}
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


def sample_bytes(e):
    """A built layer's area sample: its bytes, a row a row of the grid."""
    a = np.asarray(Image.open(OUT / f"{e['id']}.sample.webp"))
    return a if a.ndim == 2 else a[..., 0]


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
    """Every file of a layer against its GeoTIFF, a pixel at a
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
        elif e.get("colours") and e.get("labels"):
            # A layer of codes: its nearest code's colour (value-tiles.ts ownColour).
            v = read_back(byte, b["lo"], b["hi"])
            near = min(e["labels"], key=lambda x: abs(x["value"] - v))["value"]
            c = {v0: c0 for v0, c0 in e["colours"]}.get(near)
            rgb = [int(c[i:i + 2], 16) for i in (1, 3, 5)] if c else colour_at(sorted(e["colours"]), v)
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


def cmd_upload(files, yes=False):
    """Files of public/tiles that aren't layers to the bucket: the basemap,
    the terrain, the outlines. Each is recorded in the portal's
    layers.index.json, so the site asks for a replaced file afresh. Needs
    wrangler (a token in ~/.config/ecoscapes/<id>.env, or npx wrangler login)."""
    from layer_sync import send
    if not BUCKET:
        sys.exit("No bucket to upload to: name it in portal.md (tiles: bucket:), or give $BUCKET.")
    missing = [f for f in files if not (TILES / f).exists()]
    if missing:
        sys.exit(f"no such file: {', '.join('public/tiles/' + f for f in missing)}")
    if [f for f in files if f.startswith("values/")]:
        sys.exit("Layers go up with sync: npm run layer -- sync")
    index = json.loads(INDEX.read_text()) if INDEX.exists() else {"layers": [], "themes": [], "files": {}}
    hosted = index.setdefault("files", {})
    heading("To the bucket", f"   {BUCKET}")
    # Each file hashed once (the base map is hundreds of MB).
    sums = {f: digest(TILES / f) for f in files}
    table(["file", "MB", "goes to", ""], [[f"public/tiles/{f}", f"{(TILES / f).stat().st_size / 1e6:.1f}", host_key(f),
                                          "there already" if hosted.get(host_key(f)) == sums[f] else "to send"] for f in files], right=(1,))
    go = [f for f in files if hosted.get(host_key(f)) != sums[f]]
    if not go:
        return say("  Nothing to send.")
    if not ask(f"  Upload {sum((TILES / f).stat().st_size for f in go) / 1e6:.0f} MB to {BUCKET}?", yes):
        return say("  Not uploaded.")

    def save():
        index["files"] = dict(sorted(hosted.items()))
        write_whole(INDEX, json.dumps(index, ensure_ascii=False, indent=1) + "\n")
    if send(sys.modules[__name__], go, hosted, save, sums):
        sys.exit("  Not everything was sent: run it again.")
    say(f"\n  Recorded in {rel(INDEX)}: commit it, and the site asks for the new files from its next deploy.")


# The portal's ontology, which story cards and layers name concepts of.
ONTOLOGY = PORTAL / "ontology/ontology.json"


def ontology_nodes():
    return json.loads(ONTOLOGY.read_text())["nodes"]


# ---- check: every check in one place, before a deploy ---------------------
# What the site will need from the layers, the stories and the portal, said
# before it builds rather than as a page that won't load. `npm run check:data`
# (which the deploy runs) is this.

# The ontology concept each story card names ({#1.1.2}), as it was named when
# last accepted: a concept renamed under a card (Species at Risk {#2.2.3} that
# became Species Occurrences) is then said, until `check --accept`.
STORY_CONCEPTS = PORTAL / "ontology/story-concepts.json"
def story_files():
    """Home's story (home/home.md) and each tour's (ecotour/<name>/<name>.md)."""
    tours = sorted(d / f"{d.name}.md" for d in (PORTAL / "ecotour").glob("*") if (d / f"{d.name}.md").is_file()) if (PORTAL / "ecotour").is_dir() else []
    return [f for f in [PORTAL / "home" / "home.md"] if f.is_file()] + tours


def story_concepts():
    """Every story card's ontology number: [(file, heading, id)]."""
    out = []
    for f in story_files():
        for line in f.read_text(encoding="utf-8").splitlines():
            m = re.match(r"^\s*#{1,4}\s+(.*?)\s*\{#([\d.]+|ROOT)\}\s*$", line)
            if m:
                out.append((str(f.relative_to(PORTAL)), m.group(1), m.group(2)))
    return out


def _slug(s):
    """A heading as a name, as shared/story/parse.ts slug() makes it."""
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", s.lower())))


def story_step_ids(text):
    """The step ids a story file gives its cards, as shared/story/parse.ts
    parseStory() makes them -- what its filmed clips are named by. Only the
    ids, so only the parts of the reading that change them: notes and cards
    shown with `display: no` left out, the headings that are in error
    skipped, and a repeated id given -2."""
    text = re.sub(r"\r\n?", "\n", text)
    text = re.sub(r"<!--[\s\S]*?-->", lambda m: re.sub(r"[^\n]", "", m.group(0)), text)
    lines = text.split("\n")
    hide = 0
    for k, line in enumerate(lines):
        h = re.match(r"^(#{1,5})\s", line)
        if h and hide and len(h.group(1)) <= hide:
            hide = 0
        if h and not hide:
            for j in range(k + 1, len(lines)):
                if re.match(r"^#{1,5}\s", lines[j]):
                    break
                if re.match(r"^display:\s*(false|no|off)\s*$", lines[j], re.I):
                    hide = len(h.group(1))
                    break
                if lines[j].strip() and not re.match(r"^[a-z-]+:", lines[j]):
                    break
        if hide:
            lines[k] = ""
    steps, used = [], set()
    chapter = section = -1
    for n, line in enumerate(lines):
        if re.match(r"^#####\s+", line):
            continue
        h = re.match(r"^(#{1,4})\s+(.*?)\s*(?:\{#([\d.]+|ROOT)\})?\s*$", line)
        if not h:
            continue
        kind = ["", "act", "chapter", "section", "stop"][len(h.group(1))]
        card = section if section >= 0 else chapter
        if kind == "stop" and (card < 0 or steps[card][1] == "ROOT"):
            continue
        node = h.group(3) or (steps[card][1] if kind == "stop" else None)
        if not node:
            node = f"look-{_slug(h.group(2))}" if kind == "stop" else _slug(h.group(2)) or f"step-{n + 1}"
        i = len(steps)
        if kind == "act":
            chapter = section = -1
        elif kind == "chapter":
            chapter, section = i, -1
        elif kind == "section":
            section = i
        sid = "s-" + (f"{node}-{_slug(h.group(2))}" if kind == "stop" else _slug(h.group(2)) if node == "ROOT" else node)
        sid = sid.replace(".", "-")
        while sid in used:
            sid += "-2"
        used.add(sid)
        steps.append((sid, node))
    return {sid for sid, _ in steps}


def stale_clips():
    """Each story's phone clips (an EcoSite's ecosite/<story>/phone/, Home's
    home/phone/) that are of no card the story has now:
    (where, story, its file or None, [ids]). Every build copies them, so
    these ride along unseen."""
    out = []
    phones = sorted((PORTAL / "ecosite").glob("*/phone")) + sorted(PORTAL.glob("home/phone"))
    for phone in phones:
        slug = phone.parent.name
        file = PORTAL / "home" / "home.md" if phone.parent.parent == PORTAL else PORTAL / "ecotour" / slug / f"{slug}.md"
        story = file if file.exists() else None
        ids = story_step_ids(story.read_text(encoding="utf-8")) if story else set()
        gone = sorted({m.group(1) for f in phone.iterdir() if (m := re.match(r"^([^.]+)\.(arrive|hold|poster)\.", f.name)) and m.group(1) not in ids})
        if gone:
            out.append((phone.relative_to(PORTAL), slug, story, gone))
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

    # Every menu place a layer names exists.
    themes_file = INDEX if SYNCED else PORTAL / "themes.json"
    themes = json.loads(INDEX.read_text())["themes"] if SYNCED else json.loads(themes_file.read_text()) if themes_file.exists() else []
    known = {t["id"] for t in themes} | {st["id"] for t in themes for st in t.get("subthemes") or []}
    for e in layers:
        m = e.get("map") or {}
        for what in ("theme", "subtheme"):
            v = m.get(what)
            if v and v not in known:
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
            write_whole(STORY_CONCEPTS, json.dumps(dict(sorted(now.items())), indent=2, ensure_ascii=False) + "\n")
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
        for site in sorted((PORTAL / "ecosite").glob("*/site.md")):
            name = site.parent.name
            if not (PORTAL / "ecotour" / name / f"{name}.md").exists():
                errors.append(f"ecosite/{name}/: there's no ecotour/{name}/{name}.md for this EcoSite to tell (a site's folder is named for its tour)")
            elif not any((site.parent / "phone").glob("*.mp4")):
                warnings.append(f"ecosite/{name}/: its tour isn't filmed for phones yet (the Director's Export to Mobile)")

    # Clips filmed for cards since taken out of their story (or renamed).
    for where, slug, story, gone in stale_clips():
        if story:
            warnings.append(f"{where}: clips of {len(gone)} card{'s' if len(gone) != 1 else ''} no longer in {story.relative_to(PORTAL)} ({', '.join(gone[:3])}{', ...' if len(gone) > 3 else ''}),"
                            f" copied into every build: npm run render:story -- {slug} drops them")
        else:
            warnings.append(f"{where}: clips of a story there's no file for (ecotour/{slug}/{slug}.md), copied into every build")

    for w in dict.fromkeys(warnings):
        say(f"  {yellow('warn')}  {w}")
    for x in errors:
        say(f"  {red('FAIL')}  {x}")
    if errors:
        sys.exit(f"\n  {len(errors)} to fix before a deploy.")
    say(f"\n  ok    ready to deploy" + (f" ({len(warnings)} warning{'s' if len(warnings) != 1 else ''})" if warnings else ""))


def main():
    global DATA
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", help="the folder the GeoTIFFs are in (default: $ECOSCAPES_DATA, or the source portal.md's data: names, in ~/.config/ecoscapes/sources.json)")
    sub = ap.add_subparsers(dest="cmd", required=True, metavar="sync | check | preview | accuracy | upload")
    p = sub.add_parser("sync", help="the data folder to the map: build and upload what's new or changed, write layers.index.json (docs/LAYER-SPEC.md)")
    p.add_argument("--dry-run", action="store_true", help="say what's there and what would happen; change nothing")
    p.add_argument("--no-upload", action="store_true", help="build and write the index, but upload nothing")
    p.add_argument("--rebuild", action="append", metavar="LAYER", help="build this layer again even if nothing changed")
    p.add_argument("--yes", action="store_true", help="upload without asking")
    p = sub.add_parser("check", help="every check before a deploy: the layers, the menu, the stories' concepts, the modules")
    p.add_argument("--accept", action="store_true", help="the stories' concepts as the ontology names them now are right: record them")
    p = sub.add_parser("preview", help="a picture of a layer as it was built")
    p.add_argument("ids", nargs="+", metavar="layer")
    p.add_argument("--no-open", action="store_true", help="write the picture without opening it")
    p = sub.add_parser("accuracy", help="the map's tiles against the GeoTIFFs, pixel by pixel")
    p.add_argument("ids", nargs="*", metavar="layer", help="layers to check (none: every one)")
    p.add_argument("--tiles", type=int, default=24, help="full-detail tiles to read from each file (default 24)")
    p = sub.add_parser("upload", help="the basemap, terrain or outlines to the bucket (asks first); layers go up with sync")
    p.add_argument("files", nargs="+", metavar="file", help="a path under public/tiles: basemap-study.pmtiles, terrain.pmtiles, outlines/parks.pmtiles")
    p.add_argument("--yes", action="store_true", help="upload without asking")
    a = ap.parse_args()
    if a.data:
        DATA = a.data
    if a.cmd == "sync":
        import layer_sync
        return layer_sync.run(sys.modules[__name__], a)
    if a.cmd == "upload":
        return cmd_upload(a.files, a.yes)
    layers = load_layers()
    if a.cmd == "check":
        return cmd_check(layers, a.accept)
    by_id = {e["id"]: e for e in layers}
    for i in a.ids:
        if i not in by_id:
            sys.exit(f"no layer {i} in {rel(INDEX)}")
        if by_id[i].get("vector") or "rasterised" in (by_id[i].get("build") or {}):
            sys.exit(f"{i} is made from a GeoPackage: it has no GeoTIFF to check against")
        if by_id[i].get("stream"):
            sys.exit(f"{i} is streamed from its makers' service: it has no map files of ours to {a.cmd}")
    if a.cmd == "preview":
        for i in a.ids:
            cmd_preview(by_id[i], show=not a.no_open)
        return
    sys.exit(1 if sum(cmd_accuracy(e, a.tiles) for e in ([by_id[i] for i in a.ids] or [e for e in layers if not e.get("stream") and not e.get("vector") and "rasterised" not in (e.get("build") or {})])) else 0)


if __name__ == "__main__":
    main()
