# In short: `npm run layer -- sync`. Reads a portal's data folder (a GeoTIFF,
# a GeoPackage or a .stream.json, and a .qlr for each layer, in part/theme/sub-theme folders:
# docs/LAYER-SPEC.md), builds and uploads what's new or changed, and writes
# <portal>/layers.index.json: every layer as the pages read it, and the map's
# headings. The index is written here only, never by hand.
"""
  npm run layer -- sync --dry-run     # what's in the data folder, and what would happen
  npm run layer -- sync               # build what's new or changed, upload it (asks), write the index
  npm run layer -- sync --no-upload   # build and write the index, upload later
  npm run layer -- sync --rebuild ID  # build a layer again even if nothing changed

What sync does with each layer:
  new or its GeoTIFF changed   build its map files, then upload them
  only its style changed       its colours, labels and words are written again (no build:
                               the map files hold values, coloured in the browser)
  unchanged                    nothing
  no counting copy yet         its counting copy made, its map files left as they are
  gone from the folder         left out of the index (its files stay in the bucket)
  vector (<id>.gpkg)           built into vector tiles, or a GeoTIFF where its style says
                               `raster: yes`; a new style builds it again
  a vector layer that can't    said, and left as it was on the map (a new one is left out)
  be read or built
  streamed (<id>.stream.json)  read into the index; nothing built or uploaded
  not to the spec              listed, and left out until it is
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import qlr as Q
import vector as V

FOLDER = re.compile(r"^(\d+(?:\.\d+)*)\.?\s+(.+)$")
SERIES = re.compile(r"^(.+)_(\d{4})$")
GOOD_ID = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
STREAM = ".stream.json"
# The one version of Cloudflare's tool that's run, since it's handed the token
# (the newest that still runs on Node 22.12, as package.json allows).
WRANGLER = "wrangler@4.172.1"


def slug(num, name):
    return num.replace(".", "-") + "-" + re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def skipped(d):
    return d.startswith(".") or "archive" in d.lower()


# ---- What's in the data folder ------------------------------------------------

def scan(data):
    """Every layer in the data folder: {id: {folders, tifs {year or None:
    path}, style}}, and what's not to the spec, [(where, what)]."""
    layers, problems = {}, []
    for dirpath, dirs, files in os.walk(data):
        dirs[:] = sorted(d for d in dirs if not skipped(d))
        rel = os.path.relpath(dirpath, data)
        parts = [] if rel == "." else rel.split(os.sep)
        tifs = sorted(f for f in files if f.lower().endswith((".tif", ".tiff")) and not f.startswith("."))
        streams = sorted(f for f in files if f.endswith(STREAM) and not f.startswith("."))
        vectors = sorted(f for f in files if f.lower().endswith(".gpkg") and not f.startswith("."))
        if not tifs and not streams and not vectors:
            continue
        folders = [FOLDER.match(p) for p in parts]
        if len(parts) < 3 or not all(folders):
            for f in tifs + streams + vectors:
                problems.append((os.path.join(rel, f), "not in a numbered part / theme / sub-theme folder (1 Part/1.1 Theme/1.1.1 Sub-theme)"))
            continue
        # Drive for desktop shows two folders of one name as "Name (1)": not part of the name.
        nums = [(m.group(1), re.sub(r"\s+\(\d+\)$", "", m.group(2).strip())) for m in folders[:3]]
        # A streamed layer: drawn from its makers' service, nothing of it built
        # or stored ("A streamed layer" in docs/LAYER-SPEC.md).
        for f in streams:
            lid, path = f[: -len(STREAM)], os.path.join(rel, f)
            if not GOOD_ID.match(lid):
                problems.append((path, f"its name '{lid}' isn't lower case words joined by hyphens"))
                continue
            if lid in layers:
                problems.append((path, f"'{lid}' is also in {layers[lid]['dir']}: a name can be used once"))
                continue
            style = os.path.join(rel, lid + ".qlr")
            layers[lid] = {"id": lid, "dir": rel, "folders": nums, "tifs": {}, "stream": path,
                           "style": style if os.path.exists(os.path.join(data, style)) else None}
        for f in tifs:
            stem = re.sub(r"\.tiff?$", "", f, flags=re.I)
            m = SERIES.match(stem)
            lid, year = (m.group(1), int(m.group(2))) if m else (stem, None)
            path = os.path.join(rel, f)
            if not GOOD_ID.match(lid):
                problems.append((path, f"its name '{lid}' isn't lower case words joined by hyphens"))
            L = layers.get(lid)
            if L and L.get("stream"):
                problems.append((path, f"'{lid}' is streamed ({lid}{STREAM}), so its GeoTIFF isn't used: move it to an archive folder"))
                continue
            if L and L["dir"] != rel:
                problems.append((path, f"'{lid}' is also in {L['dir']}: a name can be used once"))
                continue
            if not L:
                style = os.path.join(rel, lid + ".qlr")
                L = layers[lid] = {"id": lid, "dir": rel, "folders": nums, "tifs": {},
                                   "style": style if os.path.exists(os.path.join(data, style)) else None}
            if year in L["tifs"]:
                problems.append((path, f"'{lid}' is there both with and without a year"))
                continue
            L["tifs"][year] = path
        for f in vectors:
            lid, path = f[: -len(".gpkg")], os.path.join(rel, f)
            if not GOOD_ID.match(lid):
                problems.append((path, f"its name '{lid}' isn't lower case words joined by hyphens"))
            elif lid in layers:
                problems.append((path, f"'{lid}' is also in {layers[lid]['dir']}: a name can be used once"))
            else:
                style = os.path.join(rel, lid + ".qlr")
                layers[lid] = {"id": lid, "dir": rel, "folders": nums, "tifs": {}, "vector": path,
                               "style": style if os.path.exists(os.path.join(data, style)) else None}
    for lid, L in list(layers.items()):
        if L.get("stream") or L.get("vector"):
            continue
        if None in L["tifs"] and len(L["tifs"]) > 1:
            problems.append((L["dir"], f"'{lid}' is there both with and without years: years only, or one file"))
            del layers[lid]
            continue
        # A series' years all end the same way (.tif, or .tiff): the build
        # makes each year's name from one pattern.
        if len({os.path.splitext(p)[1].lower() for p in L["tifs"].values()}) > 1:
            problems.append((L["dir"], f"'{lid}' has years ending .tif and years ending .tiff: name them all one way"))
            del layers[lid]
    return layers, problems


def bands(path):
    """A GeoTIFF's band count and data type."""
    info = json.loads(subprocess.check_output(["gdalinfo", "-json", path]))
    return len(info["bands"]), info["bands"][0]["type"]


def themes(layers):
    """The map's headings, from the folders: each theme with its sub-themes,
    in number order (the format of <portal>/themes.json)."""
    order = lambda n: [int(x) for x in n.split(".")]
    out = {}
    for L in layers.values():
        (pn, pname), (tn, tname), (sn, sname) = L["folders"]
        t = out.setdefault(tn, {"id": slug(tn, tname), "name": tname, "part": pname, "subthemes": {}})
        t["subthemes"].setdefault(sn, {"id": slug(sn, sname), "name": sname})
    return [{**t, "subthemes": [t["subthemes"][k] for k in sorted(t["subthemes"], key=order)]}
            for _, t in sorted(out.items(), key=lambda x: order(x[0]))]


# ---- A layer as the pages read it --------------------------------------------

def entry(L, style, data, ontology=False):
    """A layer's entry (shared/lib/layers.ts LayerEntry) from its files and
    style: everything but what the build records."""
    years = sorted(y for y in L["tifs"] if y is not None)
    main = L["tifs"][years[-1]] if years else L["tifs"][None]
    (_, _), (tn, tname), (sn, sname) = L["folders"]
    if style is None:
        # Only a picture needs no style: three bands. (Opened only here: in a
        # Drive folder, opening a GeoTIFF fetches it.)
        nb, _ = bands(os.path.join(data, main))
        kind = "imagery" if nb >= 3 else None
        style = {"name": "", "about": "", "credit": "", "keywords": {}, "opacity": 1.0, "draw": "picture" if nb >= 3 else None, "items": [], "problems": []}
    else:
        kind = Q.kind_of(style, None, False)
    name = style["name"] or L["id"].replace("-", " ").capitalize()
    e = {"id": L["id"], "name": name, "kind": kind, "credit": style["credit"]}
    if style["keywords"].get("concept"):
        e["concept"] = style["keywords"]["concept"]
    elif ontology:
        # A portal with an ontology (portal.md ontology:): its sub-theme's concept.
        e["concept"] = sn
    e["build"] = {"source": main}
    if kind in ("categories", "classes", "imagery"):
        e["build"]["mode"] = True
    e["map"] = {"theme": slug(tn, tname), "subtheme": slug(sn, sname), "about": style["about"], "opacity": style["opacity"]}
    if years:
        e["series"] = {"name": name, "about": f"{name}, {{year}}.", "years": [years[0], years[-1]], "at": years,
                       "build": {"source": os.path.join(L["dir"], L["id"] + "_{year}" + os.path.splitext(L["tifs"][years[0]])[1])}}
    return e


FORMATS = ("geojson", "wms", "xyz", "mvt")
GEOMETRY = ("polygon", "line", "point")


def sld(layer, field, geometry, parts):
    """A WMS style (SLD 1.0) in the layer's own colours: one rule a part,
    on its field. Sent with each map request (SLD_BODY), so the service
    draws it as our .qlr does."""
    esc = lambda t: Q.html.escape(str(t))
    sym = {"polygon": '<PolygonSymbolizer><Fill><CssParameter name="fill">{c}</CssParameter></Fill>'
                      '<Stroke><CssParameter name="stroke">{c}</CssParameter><CssParameter name="stroke-width">0.6</CssParameter></Stroke></PolygonSymbolizer>',
           "line": '<LineSymbolizer><Stroke><CssParameter name="stroke">{c}</CssParameter><CssParameter name="stroke-width">1.5</CssParameter></Stroke></LineSymbolizer>',
           "point": '<PointSymbolizer><Graphic><Mark><WellKnownName>circle</WellKnownName><Fill><CssParameter name="fill">{c}</CssParameter></Fill></Mark>'
                    '<Size>7</Size></Graphic></PointSymbolizer>'}[geometry]
    rules = "".join(f"<Rule><ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>{esc(field)}</ogc:PropertyName>"
                    f"<ogc:Literal>{esc(x['id'])}</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>{sym.format(c=x['colour'])}</Rule>" for x in parts)
    return ('<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc">'
            f"<NamedLayer><Name>{esc(layer)}</Name><UserStyle><FeatureTypeStyle>{rules}</FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>")


def stream_entry(L, style, cfg, ontology=False):
    """A streamed layer's entry: its words from its style, and from its
    .stream.json how to fetch it (docs/LAYER-SPEC.md, "A streamed layer"):
    `format` geojson (shapes, one answer), wms (a map service's pictures),
    xyz (picture tiles) or mvt (vector tiles). Its parts are its kinds, each
    a colour and a label, bottom first: from the JSON, else its style's
    categories. The key is never in it: `key` names the setting that holds
    it, which only the site's worker and the dev server read. Returns
    (entry, [problems])."""
    (_, _), (tn, tname), (sn, sname) = L["folders"]
    p = []
    fmt = str(cfg.get("format") or "geojson")
    url, field, layer = str(cfg.get("url") or ""), str(cfg.get("field") or ""), str(cfg.get("layer") or "")
    geometry = str(cfg.get("geometry") or "polygon")
    if fmt not in FORMATS:
        p.append(f"its format '{fmt}' isn't one of {', '.join(FORMATS)}")
    if not url.startswith("https://"):
        p.append("its url isn't an https:// address")
    if fmt in ("xyz", "mvt") and not all(t in url for t in ("{z}", "{x}", "{y}")) and "{bbox-epsg-3857}" not in url:
        p.append("its url has no {z}, {x} and {y} (or {bbox-epsg-3857}), where each tile's place goes")
    if fmt in ("wms", "mvt") and not layer:
        p.append(f"no layer: the {'service' if fmt == 'wms' else 'tiles'}' layer to draw")
    if fmt in ("geojson", "mvt") and not field:
        p.append("no field: the property in each shape that names its part")
    if geometry not in GEOMETRY:
        p.append(f"its geometry '{geometry}' isn't one of {', '.join(GEOMETRY)}")
    ws = str(cfg.get("style") or "")
    if fmt == "wms" and ws == "sld" and not field:
        p.append("style: sld colours it by a field: name it in \"field\"")
    # The key itself in the file would be in the repo and the site: refused.
    if cfg.get("key"):
        if not re.fullmatch(r"[A-Z][A-Z0-9_]*", str(cfg["key"])):
            p.append(f"its key '{cfg['key']}' isn't the name of a setting (NATIVE_LAND_KEY), which holds the key itself")
        if "{key}" not in url:
            p.append("it has a key, but its url has no {key} for it")
    for k, v in re.findall(r"[?&]([^=&]+)=([^&]*)", url):
        if re.fullmatch(r"(api[_-]?)?key|apikey|(access[_-]?)?token|(client[_-]?)?secret|auth|password", k, re.I) and v != "{key}":
            p.append(f"its url has a {k} written in: put {{key}} there, and the key's setting in \"key\"")
    style = style or {}
    if style and fmt in ("geojson", "mvt") and style.get("renderer") != "categorizedSymbol":
        p.append("its style isn't Categorized on a field (save the vector layer's style as its .qlr)")
    num = lambda v: (str(int(v)) if float(v).is_integer() else f"{v:g}") if isinstance(v, float) else str(v)
    items = [(num(v), c, l) for v, c, l in style.get("items", []) if c]
    colours = {v: (c, l) for v, c, l in items}
    # Its parts: the JSON's, in its order; else its style's.
    asked = cfg.get("parts") or [{"id": v} for v, _, _ in items]
    parts = []
    for x in asked:
        x = {"id": x} if isinstance(x, (str, int, float)) else x
        pid = num(x.get("id")) if isinstance(x.get("id"), float) else str(x.get("id") if x.get("id") is not None else "").strip()
        if not pid:
            p.append("a part with no id")
            continue
        if "{parts}" in url and not re.fullmatch(r"[A-Za-z0-9%._~-]+", pid):
            p.append(f"part '{pid}' isn't written as an address writes it: as the service's own field has it (Native Land's %c9%99 for ə)")
            continue
        c, l = colours.get(pid, (None, None))
        colour, label = Q.hexcolour(x.get("colour")) or c, x.get("label") or (l if l and not Q.is_number(l) else None) or pid
        if not colour:
            p.append(f"part '{pid}' has no colour (its category in the style, or \"colour\")")
            continue
        parts.append({"id": pid, "label": label, "colour": colour})
    if not parts:
        p.append("no parts: its kinds, each a colour and a label for the key (the style's categories, or \"parts\")")
    name = style.get("name") or cfg.get("title") or L["id"].replace("-", " ").capitalize()
    e = {"id": L["id"], "name": name, "kind": "categories", "credit": style.get("credit") or cfg.get("credit", "")}
    if (style.get("keywords") or {}).get("concept"):
        e["concept"] = style["keywords"]["concept"]
    elif ontology:
        e["concept"] = sn
    zoom = cfg.get("zoom")
    e["stream"] = {"format": fmt, "url": url, **({"key": cfg["key"]} if cfg.get("key") else {}),
                   **({"field": field} if field else {}), **({"layer": layer} if layer else {}),
                   **({"name": cfg["name"]} if cfg.get("name") else {}),
                   **({"geometry": geometry} if fmt in ("geojson", "mvt") else {}),
                   **({"style": ws} if fmt == "wms" and ws and ws != "sld" else {}),
                   **({"sld": sld(layer, field, geometry, parts)} if fmt == "wms" and ws == "sld" and parts else {}),
                   **({"filter": str(cfg["filter"])} if fmt == "wms" and cfg.get("filter") else {}),
                   **({"zoom": [int(zoom[0]), int(zoom[1])]} if isinstance(zoom, list) and len(zoom) == 2 else {}),
                   **({"tileSize": int(cfg["tileSize"])} if cfg.get("tileSize") else {}),
                   **({"cache": int(cfg["cache"])} if cfg.get("cache") else {}),
                   **({"proxy": True} if cfg.get("proxy") else {}),
                   **({"together": True} if cfg.get("together") is True else {}),
                   "parts": parts, **{k: cfg[k] for k in ("link", "note") if cfg.get(k)}}
    if "together" in cfg and not isinstance(cfg["together"], bool):
        p.append('"together" wants true or false')
    if len(e["stream"].get("sld", "")) > 6000:
        p.append(f"its colours make a WMS style too long to send ({len(e['stream']['sld'])} characters): fewer parts, or the service's own style")
    e["map"] = {"theme": slug(tn, tname), "subtheme": slug(sn, sname), "about": style.get("about") or cfg.get("about", ""),
                "opacity": style.get("opacity", 1.0)}
    # Its key: top of the drawing first, as the map's keys list categories.
    e["legend"] = [{"colour": x["colour"], "label": x["label"]} for x in reversed(parts)]
    return e, p


def vector_entry(L, style, prev, data, ontology=False):
    """A vector layer's entry. Drawn as vector tiles (`vector`), or, where its
    style says `raster: yes`, made a GeoTIFF first and built as one is."""
    (_, _), (tn, tname), (sn, sname) = L["folders"]
    name = style["name"] or L["id"].replace("-", " ").capitalize()
    path = os.path.join(data, L["vector"])
    was = (prev or {}).get("vector") or (prev or {}).get("build", {}).get("rasterised")
    same = prev is not None and was and (prev.get("build") or {}).get("style") == style["hash"]
    if same:
        geometry = was["geometry"]
    else:
        _, geometry, columns, _ = V.source_info(path)
    kinds, outline = V.parts(style, geometry, name)
    if not same:
        V.part_sql(style, columns)  # raises if the field it's coloured by isn't there
    e = {"id": L["id"], "name": name, "kind": "categories", "credit": style["credit"]}
    if style["keywords"].get("concept"):
        e["concept"] = style["keywords"]["concept"]
    elif ontology:
        e["concept"] = sn
    about = {"geometry": geometry, "parts": kinds, **({"outline": True} if outline else {})}
    e["build"] = {"source": L["vector"], "style": style["hash"]}
    if str(style["keywords"].get("raster", "")).lower() in ("yes", "true"):
        e["build"].update(mode=True, rasterised=about)
    else:
        e["vector"] = about
    e["map"] = {"theme": slug(tn, tname), "subtheme": slug(sn, sname), "about": style["about"], "opacity": style["opacity"]}
    e["legend"] = [{"colour": x["colour"], "label": x["label"]} for x in kinds]
    return e


def raster_style(e):
    """A rasterised layer's style, as a GeoTIFF's would say it."""
    return {"draw": "values", "items": [(float(k + 1), x["colour"], x["label"]) for k, x in enumerate(e["build"]["rasterised"]["parts"])]}


def build_vector(L, e, data, style):
    """A vector layer's files made, and recorded in its entry."""
    path = str(Path(data) / e["build"]["source"])
    if "vector" in e:
        L.heading(f"{e['id']}: building its vector tiles", f"   from {data}")
        f = L.vector_file(e)
        V.tiles(path, e["id"], style, L.TILES / f)
        e["built"] = {"files": {f: L.digest(L.TILES / f)}}
        L.say(f"  {(L.TILES / f).stat().st_size / 1e6:.1f} MB")
        return
    about, rel = e["build"]["rasterised"], e["build"]["source"]
    with tempfile.TemporaryDirectory() as tmp:
        tif = os.path.join(tmp, e["id"] + ".tif")
        with L.working(f"Making {e['id']} a GeoTIFF"):
            V.raster(path, e["id"], style, about["parts"], about.get("outline"), L.COUNT_GRID, tif)
        e["build"]["source"] = tif
        try:
            L.build_layer(e)
        finally:
            e["build"]["source"] = rel
    look(e, raster_style(e))


def look(e, style):
    """Its colours, labels and key from its style, now its range is known."""
    items = [(v, c, l) for v, c, l in style["items"] if c]
    num = lambda v: int(v) if float(v).is_integer() else v
    named = lambda v, l: l if l and not Q.is_number(l) else f"{num(v):g}" if isinstance(num(v), float) else str(num(v))
    if e["kind"] in ("categories", "classes") and style["draw"] == "values":
        e["labels"] = [{"value": num(v), "label": named(v, l)} for v, c, l in items]
        # Stops run low to high: the style lists its codes by name.
        e["colours"] = [s for v, c, _ in sorted(items, key=lambda x: float(x[0])) for s in ([num(v), c], [v + 1e-6, c])]
        e["legend"] = [{"colour": c, "label": named(v, l)} for v, c, l in items]
    elif style["draw"] == "discrete":
        # Each colour's value is the top of its band.
        lo, hi = e["built"]["lo"], e["built"]["hi"]
        cols, prev = [], lo
        for k, (v, c, _) in enumerate(items):
            top = min(v, hi)
            cols += [[prev + (1e-4 * (top - prev) if k else 0), c], [top, c]]
            prev = top
        e["colours"] = cols
        # Bands of one colour are one entry in the key (north, either side of
        # 0°): the pages name a band's values by its colour.
        key = {}
        for v, c, l in items:
            key.setdefault(c.lower(), {"colour": c, "labels": []})["labels"].append(named(v, l))
        e["legend"] = [{"colour": k["colour"], "label": "; ".join(dict.fromkeys(k["labels"]))} for k in key.values()]
    elif style["draw"] == "ramp":
        e["colours"] = [[v, c] for v, c, _ in items]
        e["legend"] = [{"colour": c, "label": named(v, l)} for v, c, l in items]
    if e.get("series"):
        e["series"]["legend"] = e.get("legend")


# ---- Sync ---------------------------------------------------------------------

# What a bad GeoPackage or style raises while a vector layer is read or built.
VECTOR_ERRORS = (subprocess.CalledProcessError, ValueError, TypeError, KeyError, IndexError)
TO_BUILD = ("new", "GeoTIFF changed", "to build again")


def built_files(L, e):
    """Each of a layer's map files, and its hash as this portal built it."""
    rec = (e.get("built") or {}).get("files") or {}
    return {f: rec.get(f) or (L.digest(L.TILES / f) if (L.TILES / f).exists() else None) for f in L.layer_files(e)}


def ready(L, e, hosted):
    """Whether every map file of a layer the bucket hasn't got is here to send,
    as this portal built it. public/tiles/ is every portal's: the file there
    may be another portal's layer of the same name, cut to its own area, or
    (on another Mac) not there at all."""
    return all(hosted.get(L.host_key(f)) == h or (h and (L.TILES / f).exists() and L.digest(L.TILES / f) == h)
               for f, h in built_files(L, e).items())


def warn_replacing(L, go, hosted):
    """Said before an upload that writes over a file already on the bucket: the
    live site reads it straight away, by the old index."""
    n = sum(L.host_key(f) in hosted for f in go)
    if n:
        L.say(f"\n  {n} of these replace{'s' if n == 1 else ''} a file already on the bucket. The live site changes as soon as it's sent,\n"
              "  and its colours and numbers may be wrong until the new index is committed and deployed.")


def send(L, go, hosted, save, sums=None):
    """Files to the bucket, a few at once, each tried three times and put in
    `hosted` as it lands, the index saved with it (so a run cut short records
    what went up). `sums`: each file's hash, where it's known already -- a
    layer can be hundreds of MB, so it isn't read through again. Returns the
    files that didn't go."""
    lock, failed = threading.Lock(), []

    def one(f):
        for attempt in range(3):
            r = subprocess.run(["npx", "-y", WRANGLER, "r2", "object", "put", f"{L.BUCKET}/{L.host_key(f)}", "--remote",
                                "--file", str(L.TILES / f), "--content-type", "image/webp" if f.endswith(".webp") else "application/octet-stream",
                                "--cache-control", "public, max-age=86400"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=L.ROOT)
            if r.returncode == 0:
                break
            time.sleep(5 * (attempt + 1))
        with lock:
            if r.returncode == 0:
                hosted[L.host_key(f)] = (sums or {}).get(f) or L.digest(L.TILES / f)
                save()
                L.say(f"  up    {L.host_key(f)}")
            else:
                failed.append(f)
                L.say(f"  FAILED {L.host_key(f)}: {r.stdout.strip()[-300:]}")

    with ThreadPoolExecutor(4) as pool:
        list(pool.map(one, go))
    return failed


def streamed(L, F, data, ontology, prev, problems, warnings):
    """A streamed layer read from its .stream.json and style, as run's
    (entry, style, before, state); None, and its problems said, if it can't be."""
    raw = (Path(data) / F["stream"]).read_text(encoding="utf-8")
    try:
        cfg = json.loads(raw)
    except ValueError as err:
        problems.append((F["stream"], f"can't be read: {err}"))
        return None
    style, sraw = None, ""
    if F["style"]:
        sraw = (Path(data) / F["style"]).read_text(encoding="utf-8", errors="replace")
        try:
            style = Q.read(sraw)
        except Exception as err:
            problems.append((F["style"], f"can't be read: {err}"))
            return None
    e, bad = stream_entry(F, style, cfg, ontology)
    # A key's own value written into the file (from the setting it names, if
    # set here): never let it reach the index.
    secret = os.environ.get(cfg.get("key") or "", "")
    if secret and secret in raw + sraw:
        bad.append("the key itself is written in it: take it out (the url has {key}, and \"key\" names its setting)")
    if bad:
        problems += [(F["stream"], x) for x in bad]
        return None
    warnings += [(F["style"] or F["stream"], x) for x in (style or {}).get("problems", []) if x.startswith("no ")]
    e["stream"]["style"] = L.hashlib.sha256((raw + sraw).encode()).hexdigest()[:16]
    state = "new" if prev is None else "same" if (prev.get("stream") or {}).get("style") == e["stream"]["style"] else "style changed"
    return e, style, prev, state


def run(L, a):
    """The data folder to the map: L is the layer tool (shared/tools/layer.py)."""
    data = L.DATA
    if not data or not Path(data).is_dir():
        sys.exit(f"No data folder ({data or 'none named'}): portal.md's data: source:, $ECOSCAPES_DATA or --data.")
    index_file = L.PORTAL / "layers.index.json"
    old = json.loads(index_file.read_text()) if index_file.exists() else {}
    # The portal's counting grid, once set (layer.py "The counting copy").
    L.COUNT_GRID = old.get("count")
    before = {e["id"]: e for e in old.get("layers", [])}
    hosted = dict(old.get("files", {}))

    from portal import settings
    ontology = bool(settings(L.PORTAL).get("ontology"))
    L.heading("Reading the data folder", f"   {data}")
    found, problems = scan(data)
    rows, out, warnings = [], [], []
    kept = set()

    def keep(lid):
        """A vector layer that can't be built as it is now stays on the map as
        it last was, its files and all (under its folder's heading, if moved)."""
        prev = before.get(lid)
        if prev and not prev.get("stream"):
            (_, _), (tn, tname), (sn, sname) = found[lid]["folders"]
            e = {**prev, "map": {**prev["map"], "theme": slug(tn, tname), "subtheme": slug(sn, sname)}}
            kept.add(lid)
            out.append((e, None, prev, "kept"))

    for lid in sorted(found, key=lambda i: ([int(x) for x in found[i]["folders"][2][0].split(".")], i)):
        F = found[lid]
        if F.get("stream"):
            got = streamed(L, F, data, ontology, before.get(lid), problems, warnings)
            if got:
                rows.append([lid, F["folders"][2][0] + " " + F["folders"][2][1], "", "streamed", got[3], ""])
                out.append(got)
            continue
        style = None
        if F["style"]:
            raw = (Path(data) / F["style"]).read_text(encoding="utf-8", errors="replace")
            try:
                style = Q.read(raw)
            except Exception as err:
                problems.append((F["style"], f"can't be read: {err}"))
                if F.get("vector"):
                    keep(lid)
                continue
            style["hash"] = L.hashlib.sha256(raw.encode()).hexdigest()[:16]
        if F.get("vector"):
            if not (style and style.get("vector")):
                problems.append((F["dir"] + "/" + lid, "no vector style (" + lid + ".qlr beside it, saved from the vector layer)"))
                keep(lid)
                continue
            # A style the map can't draw: nothing could be built from it.
            fatal = [p for p in style["problems"] if "can't draw" in p or "no categories" in p]
            if fatal:
                problems += [(F["style"], p) for p in fatal]
                keep(lid)
                continue
            prev = before.get(lid)
            try:
                e = vector_entry(F, style, prev, data, ontology)
            except VECTOR_ERRORS as err:
                problems.append((F["vector"], f"can't be read: {err}"))
                keep(lid)
                continue
            src = {e["build"]["source"]: L.fingerprint(Path(data) / F["vector"])}
            kind = lambda x: "vector" if "vector" in x else "raster"
            if prev is None:
                state = "new"
            elif lid in (a.rebuild or []) or (prev.get("built") or {}).get("sources") != src or (prev.get("build") or {}).get("style") != style["hash"] or kind(prev) != kind(e):
                state = "GeoTIFF changed" if kind(e) == "raster" else "to build again"
            elif not a.no_upload and not ready(L, prev, hosted):
                state = "to build again"
            else:
                state = "same"
            missing = [p for p in style["problems"] if p.startswith("no ")]
            rows.append([lid, F["folders"][2][0] + " " + F["folders"][2][1], "", "vector" if kind(e) == "vector" else "rasterised", state, "; ".join(missing)])
            out.append((e, style, prev, state))
            continue
        if style and style.get("vector"):
            problems.append((F["style"], "it styles a vector layer, not a GeoTIFF (a streamed layer has its .stream.json beside it)"))
            continue
        e = entry(F, style, data, ontology)
        if e["kind"] is None:
            problems.append((F["dir"] + "/" + lid, "no style (" + lid + ".qlr beside it)"))
            continue
        bad = [p for p in (style or {}).get("problems", []) if not p.startswith("no ")]
        fatal = [p for p in bad if any(w in p for w in ("can't draw", "styles a", "no colours", "no raster"))]
        if fatal:
            problems += [(F["style"], p) for p in fatal]
            continue
        warnings += [(F["style"], p) for p in bad]
        prev = before.get(lid)
        srcs = {r: L.fingerprint(Path(data) / r) for _, r in L.layer_sources(e)}
        if prev is None:
            state = "new"
        elif lid in (a.rebuild or []) or (prev.get("built") or {}).get("sources") != srcs or prev["build"].get("mode") != e["build"].get("mode"):
            state = "GeoTIFF changed"
        elif (prev.get("build") or {}).get("style") != (style or {}).get("hash"):
            state = "style changed"
        else:
            state = "same"
        if state in ("same", "style changed") and not a.no_upload and not ready(L, prev, hosted):
            state = "to build again"
        # Built before there were counting copies: one made alone, its map
        # files left as they are.
        if state in ("same", "style changed") and e["kind"] != "imagery" and not (prev.get("built") or {}).get("count"):
            state = "to count" if state == "same" else state
        e["build"]["style"] = (style or {}).get("hash")
        missing = [p for p in (style or {}).get("problems", []) if p.startswith("no ")]
        rows.append([lid, F["folders"][2][0] + " " + F["folders"][2][1], f"{min(F['tifs'] or [0]) or ''}–{max(F['tifs'] or [0]) or ''}" if None not in F["tifs"] else "",
                     e["kind"], state, "; ".join(missing)])
        out.append((e, style, prev, state))
    gone = sorted(set(before) - {e["id"] for e, *_ in out})
    L.table(["layer", "sub-theme", "years", "kind", "", "style is missing"], rows)
    if problems:
        L.say(L.bold(f"\n  Not to the spec ({len(problems)}): left off the map until they are"))
        for where, what in problems:
            L.say(f"  !     {where}: {what}")
        if kept:
            L.say(f"  Still on the map as they were: {', '.join(sorted(kept))}")
    if warnings:
        L.say(L.bold(f"\n  To look at ({len(warnings)}): on the map, but not quite to the spec"))
        for where, what in warnings:
            L.say(f"  !     {where}: {what}")
    if gone:
        L.say(f"\n  Gone from the folder: {', '.join(gone)} (taken off the map; their files stay in the bucket)")
    build = [x for x in out if x[3] in TO_BUILD and not x[0].get("stream")]
    restyle = [x for x in out if x[3] == "style changed"]
    L.say(f"\n  {len(out)} layers: {len(build)} to build, {len(restyle)} with a new style, {len(out) - len(build) - len(restyle)} unchanged.")
    if a.dry_run:
        return L.say("  (dry run: nothing built or written)")

    def write(done):
        """The index as it stands: layers built so far, and the ones before."""
        index = {"about": "Written by `npm run layer -- sync` from the data folder (docs/LAYER-SPEC.md). Never edit by hand.",
                 "synced": time.strftime("%Y-%m-%d %H:%M"), "data": Path(data).name,
                 "themes": themes({e["id"]: found[e["id"]] for e in done}),
                 **({"count": L.COUNT_GRID} if L.COUNT_GRID else {}),
                 "layers": done, "files": dict(sorted(hosted.items()))}
        L.write_whole(index_file, json.dumps(index, ensure_ascii=False, indent=1) + "\n")
        return index

    def fetched(e):
        """Each of a layer's GeoTIFFs read through once before it's built: in a
        Drive folder that makes Drive for desktop fetch the whole file first,
        rather than hand GDAL a file still on its way (read errors part way)."""
        for _, r in L.layer_sources(e):
            with open(Path(data) / r, "rb") as f:
                while f.read(1 << 23):
                    pass

    # No counting grid yet: the one most of the GeoTIFFs share.
    hosted_kinds = [e for e, *_ in out if e["id"] not in kept and e["kind"] != "imagery" and not e.get("stream") and not e.get("vector") and "rasterised" not in e.get("build", {})]
    if L.COUNT_GRID is None and hosted_kinds:
        with L.working("Choosing the counting grid"):
            L.COUNT_GRID = L.choose_count_grid([str(Path(data) / e["build"]["source"]) for e in hosted_kinds])

    done = []
    for e, style, prev, state in out:
        if state == "kept":
            done.append(e)
            continue
        if e.get("stream"):
            done.append(e)  # nothing to build: drawn from the service
            continue
        if e.get("vector") or "rasterised" in e["build"]:
            if state in TO_BUILD:
                with L.working(f"Fetching {e['id']}'s GeoPackage"):
                    fetched(e)
                try:
                    build_vector(L, e, data, style)
                except VECTOR_ERRORS as err:
                    L.say(f"  !     {e['build']['source']}: can't be built, so left as it was: {err}" if prev else
                          f"  !     {e['build']['source']}: can't be built, so left off the map: {err}")
                    if prev:
                        kept.add(e["id"])
                        done.append({**prev, "map": {**prev["map"], "theme": e["map"]["theme"], "subtheme": e["map"]["subtheme"]}})
                    continue
                e["built"]["sources"] = {r: L.fingerprint(Path(data) / r) for _, r in L.layer_sources(e)}
                done.append(e)
                write(done + [p for p in before.values() if p["id"] not in {x["id"] for x in done} and p["id"] in found])
            else:
                e["built"] = prev["built"]
                if "rasterised" in e["build"]:
                    look(e, raster_style(e))
                done.append(e)
            continue
        if state in TO_BUILD:
            with L.working(f"Fetching {e['id']}'s GeoTIFF{'s' if e.get('series') else ''}"):
                fetched(e)
            L.build_layer(e)
            e["built"]["sources"] = {r: L.fingerprint(Path(data) / r) for _, r in L.layer_sources(e)}
            if e["kind"] != "imagery":
                look(e, style)
            done.append(e)
            # Saved after each build, so a long run stopped part way keeps what it built.
            write(done + [p for p in before.values() if p["id"] not in {x["id"] for x in done} and p["id"] in found])
            continue
        else:
            e["built"] = prev["built"]
            if e.get("series") and prev.get("series"):
                e["series"]["built"] = prev["series"].get("built")
            if e["kind"] != "imagery" and not e["built"].get("count"):
                with L.working(f"Fetching {e['id']}'s GeoTIFF"):
                    fetched(e)
                L.heading(f"{e['id']}: its counting copy")
                e["built"] = {**e["built"], "count": L.build_count(e)}
                f = L.count_file(e)
                e["built"]["files"] = {**(e["built"].get("files") or {}), f: L.digest(L.TILES / f)}
        if e["kind"] != "imagery":
            look(e, style)
        else:
            e["colours"] = prev.get("colours")
        done.append(e)

    files = [f for e in done if not e.get("stream") for f in L.layer_files(e)]
    made = {f: h for e in done if not e.get("stream") for f, h in built_files(L, e).items()}
    # A layer left as it was sends only what's still here just as it was built.
    held = {f for e in done if e["id"] in kept for f in L.layer_files(e)
            if not (made[f] and (L.TILES / f).exists() and L.digest(L.TILES / f) == made[f])}
    files = [f for f in files if f not in held]
    go = [f for f in files if hosted.get(L.host_key(f)) != made[f]] if not a.no_upload else []
    if go:
        L.heading(f"Uploading {len(go)} file{'s' if len(go) != 1 else ''}", f"   to the bucket {L.BUCKET}, {L.TILES_AT['folder']}")
        warn_replacing(L, go, hosted)
        if L.ask(f"  Upload {sum((L.TILES / f).stat().st_size for f in go) / 1e6:.0f} MB to {L.BUCKET}?", a.yes):
            # Each file's hash is known (made): ready() checked it against the
            # file here, or it was built this run.
            failed = send(L, go, hosted, lambda: write(done), made)
            if failed:
                L.say(f"\n  {len(failed)} of {len(go)} not sent: run sync again to send them.")
        else:
            L.say("  Not uploaded: the index records only what's in the bucket, so run sync again to send them.")

    index = write(done)
    L.say(f"\n  wrote {L.rel(index_file)}: {len(done)} layers, {len(index['themes'])} themes")
    L.say("  Commit it to put the layers on the map: the portal's next deploy reads it.")
