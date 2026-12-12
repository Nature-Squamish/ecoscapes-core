#!/usr/bin/env python3
# In short: Writes the portal's map-names.json: the peaks, glaciers, valleys and
# passes the map can name.
"""
The names the map's Map view can put on the ground, written to
<portal>/map-names.json.

Peaks (with their heights) and glaciers are read out of the basemap file
itself, so they come from OpenStreetMap like the rest of the map; the basemap
only carries them close in, and the map wants them from further out.
Valleys, canyons and passes OpenStreetMap seldom names, so they come from the
Canadian Geographical Names Data Base (Open Government Licence - Canada).
A portal adds any the two don't have in places.json:

  "valleys": [["Squamish Valley", -123.25, 49.85]]

Only names inside portal.md's `limit` are kept.

  shared/tools/extract-names.py
  PORTAL_DIR=../portal-biosphere shared/tools/extract-names.py

Needs the basemap in public/tiles (shared/tools/extract-basemap.py).
"""
import bisect, gzip, json, math, mmap, struct, sys, urllib.parse, urllib.request

from portal import PORTAL, ROOT, settings

ZOOM = 15  # the only one with every peak: volcanoes start at 16
CGNDB = "https://geogratis.gc.ca/services/geoname/en/geonames.json"
# CGNDB's codes under its "valley" heading that are passes; the rest are
# valleys, canyons and the like.
PASS = "2913"


def varint(b, i):
    n = shift = 0
    while True:
        c = b[i]
        i += 1
        n |= (c & 0x7F) << shift
        if not c & 0x80:
            return n, i
        shift += 7


def fields(b):
    """A protobuf message's (number, value): the ints and the byte strings,
    which are all a vector tile's names need."""
    i = 0
    while i < len(b):
        key, i = varint(b, i)
        number, wire = key >> 3, key & 7
        if wire == 0:
            v, i = varint(b, i)
        elif wire == 2:
            n, i = varint(b, i)
            v, i = b[i:i + n], i + n
        else:  # 32 or 64 bits: numbers we don't read
            n = 4 if wire == 5 else 8
            v, i = b[i:i + n], i + n
        yield number, v


def packed(b):
    i = 0
    while i < len(b):
        n, i = varint(b, i)
        yield n


def points(tile, wanted):
    """The point features of one layer of a tile: (properties, x, y), x and y
    from 0 to 1 across it."""
    for number, layer in fields(tile):
        if number != 3:
            continue
        if next(v for n, v in fields(layer) if n == 1) != wanted.encode():
            continue
        parts = list(fields(layer))
        keys = [v.decode() for n, v in parts if n == 3]
        values = []
        for n, v in parts:
            if n != 4:
                continue
            for kind, x in fields(v):
                if kind == 1:
                    values.append(x.decode())
                elif kind == 6:  # zigzag
                    values.append((x >> 1) ^ -(x & 1))
                else:
                    values.append(x if isinstance(x, int) else None)
        extent = next((v for n, v in parts if n == 5), 4096)
        for n, feature in parts:
            if n != 2:
                continue
            f = dict(fields(feature))
            if f.get(3) != 1:  # a point
                continue
            tags = list(packed(f.get(2, b"")))
            geometry = list(packed(f[4]))
            x, y = (((g >> 1) ^ -(g & 1)) / extent for g in geometry[1:3])
            if 0 <= x < 1 and 0 <= y < 1:  # else its neighbour has it
                yield {keys[k]: values[v] for k, v in zip(tags[::2], tags[1::2])}, x, y


def tile_of(lon, lat):
    n = 2**ZOOM
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
    return int((lon + 180) / 360 * n), int(y * n)


def lonlat(x, y):
    n = 2**ZOOM
    return x / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))


class Basemap:
    """A .pmtiles file read tile by tile (the pmtiles CLI takes one tile a run,
    far too slow for tens of thousands)."""

    def __init__(self, path):
        with path.open("rb") as f:
            self.data = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
        root, root_len, _, _, self.leaves, _, self.tiles, _ = struct.unpack_from("<8Q", self.data, 8)
        self.root = self.directory(root, root_len)
        self.seen = {}

    def directory(self, offset, length):
        b = gzip.decompress(self.data[offset:offset + length])
        count, i = varint(b, 0)
        columns = []
        for _ in range(4):
            column = []
            for _ in range(count):
                v, i = varint(b, i)
                column.append(v)
            columns.append(column)
        deltas, runs, lengths, offsets = columns
        for k in range(count):
            offsets[k] = offsets[k] - 1 if offsets[k] else offsets[k - 1] + lengths[k - 1]
        ids, last = [], 0
        for d in deltas:
            last += d
            ids.append(last)
        return ids, runs, lengths, offsets

    def tile(self, z, x, y):
        """A tile's bytes, unzipped; b"" if the file has none there."""
        want = (4**z - 1) // 3
        s = 2 ** (z - 1)
        while s:  # its place along the Hilbert curve
            rx, ry = int(bool(x & s)), int(bool(y & s))
            want += s * s * ((3 * rx) ^ ry)
            if not ry:
                if rx:
                    x, y = s - 1 - x, s - 1 - y
                x, y = y, x
            s //= 2
        ids, runs, lengths, offsets = self.root
        while True:
            k = bisect.bisect_right(ids, want) - 1
            if k < 0:
                return b""
            if runs[k]:
                if want >= ids[k] + runs[k]:
                    return b""
                at = self.tiles + offsets[k]
                return gzip.decompress(self.data[at:at + lengths[k]])
            leaf = offsets[k]
            if leaf not in self.seen:
                self.seen[leaf] = self.directory(self.leaves + leaf, lengths[k])
            ids, runs, lengths, offsets = self.seen[leaf]


def from_basemap(path, box):
    w, s, e, n = box
    (x0, y0), (x1, y1) = tile_of(w, n), tile_of(e, s)
    basemap = Basemap(path)
    print(f"reading {(x1 - x0 + 1) * (y1 - y0 + 1)} tiles of {path.name}...")
    found = []
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            for props, px, py in points(basemap.tile(ZOOM, x, y), "pois"):
                kind = {"peak": "peak", "volcano": "peak", "glacier": "glacier"}.get(props.get("kind"))
                if kind and props.get("name"):
                    lon, lat = lonlat(x + px, y + py)
                    height = props.get("elevation") if kind == "peak" else None
                    found.append([props["name"], kind, round(lon, 4), round(lat, 4), int(height) if height else None])
    return found


def valleys(box):
    query = urllib.parse.urlencode({"bbox": ",".join(map(str, box)), "concise": "VALL", "num": 2000})
    req = urllib.request.Request(f"{CGNDB}?{query}", headers={"User-Agent": "ecoscapes-pipeline/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        items = json.load(r)["items"]
    return [[i["name"], "pass" if i["generic"]["code"] == PASS else "valley",
             round(i["longitude"], 4), round(i["latitude"], 4), None] for i in items]


def main():
    conf = settings(PORTAL)
    if not conf.get("limit") or not conf.get("basemap"):
        sys.exit(f"{PORTAL / 'portal.md'} needs limit: and basemap:")
    (w, s), (e, n) = conf["limit"]
    box = (w, s, e, n)
    basemap = ROOT / "public" / conf["basemap"].lstrip("/")
    if not basemap.exists():
        sys.exit(f"{basemap} isn't here: cut it with shared/tools/extract-basemap.py")

    names = from_basemap(basemap, box) + valleys(box)
    try:
        places = json.loads((PORTAL / "places.json").read_text(encoding="utf-8"))
    except OSError:
        places = {}
    own = [[name, "valley", lon, lat, None] for name, lon, lat in places.get("valleys", [])]
    taken = {name for name, *_ in own}
    names = own + [r for r in names if not (r[1] == "valley" and r[0] in taken)]
    names = [r for r in names if w <= r[2] <= e and s <= r[3] <= n]
    names.sort(key=lambda r: (r[1], -(r[4] or 0), r[0]))

    out = PORTAL / "map-names.json"
    rows = ",\n".join("    " + json.dumps(r, ensure_ascii=False) for r in names)
    out.write_text(f'{{\n  "names": [\n{rows}\n  ]\n}}\n', encoding="utf-8")
    count = {k: sum(r[1] == k for r in names) for k in ("peak", "valley", "pass", "glacier")}
    print(f"{out}: " + ", ".join(f"{v} {k}" for k, v in count.items()))


if __name__ == "__main__":
    main()
