# In short: `npm run layer -- sync`. Reads a portal's data folder (a GeoTIFF
# and a .qlr for each layer, in part/theme/sub-theme folders:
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
  not to the spec              listed, and left out until it is
"""
import json
import os
import re
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import qlr as Q

FOLDER = re.compile(r"^(\d+(?:\.\d+)*)\.?\s+(.+)$")
SERIES = re.compile(r"^(.+)_(\d{4})$")
GOOD_ID = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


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
        if not tifs:
            continue
        folders = [FOLDER.match(p) for p in parts]
        if len(parts) < 3 or not all(folders):
            for f in tifs:
                problems.append((os.path.join(rel, f), "not in a numbered part / theme / sub-theme folder (1 Part/1.1 Theme/1.1.1 Sub-theme)"))
            continue
        # Drive for desktop shows two folders of one name as "Name (1)": not part of the name.
        nums = [(m.group(1), re.sub(r"\s+\(\d+\)$", "", m.group(2).strip())) for m in folders[:3]]
        for f in tifs:
            stem = re.sub(r"\.tiff?$", "", f, flags=re.I)
            m = SERIES.match(stem)
            lid, year = (m.group(1), int(m.group(2))) if m else (stem, None)
            path = os.path.join(rel, f)
            if not GOOD_ID.match(lid):
                problems.append((path, f"its name '{lid}' isn't lower case words joined by hyphens"))
            L = layers.get(lid)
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
    for lid, L in list(layers.items()):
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


def send(L, go, hosted, save, sums=None):
    """Files to the bucket, a few at once, each tried three times and put in
    `hosted` as it lands, the index saved with it (so a run cut short records
    what went up). `sums`: each file's hash, where it's known already -- a
    layer can be hundreds of MB, so it isn't read through again. Returns the
    files that didn't go."""
    lock, failed = threading.Lock(), []

    def one(f):
        for attempt in range(3):
            r = subprocess.run(["npx", "-y", "wrangler", "r2", "object", "put", f"{L.BUCKET}/{L.host_key(f)}", "--remote",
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
    for lid in sorted(found, key=lambda i: ([int(x) for x in found[i]["folders"][2][0].split(".")], i)):
        F = found[lid]
        style = None
        if F["style"]:
            raw = (Path(data) / F["style"]).read_text(encoding="utf-8", errors="replace")
            try:
                style = Q.read(raw)
            except Exception as err:
                problems.append((F["style"], f"can't be read: {err}"))
                continue
            style["hash"] = L.hashlib.sha256(raw.encode()).hexdigest()[:16]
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
    if warnings:
        L.say(L.bold(f"\n  To look at ({len(warnings)}): on the map, but not quite to the spec"))
        for where, what in warnings:
            L.say(f"  !     {where}: {what}")
    if gone:
        L.say(f"\n  Gone from the folder: {', '.join(gone)} (taken off the map; their files stay in the bucket)")
    build = [x for x in out if x[3] in TO_BUILD]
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
    if L.COUNT_GRID is None and any(e["kind"] != "imagery" for e, *_ in out):
        with L.working("Choosing the counting grid"):
            L.COUNT_GRID = L.choose_count_grid([str(Path(data) / e["build"]["source"]) for e, *_ in out if e["kind"] != "imagery"])

    done = []
    for e, style, prev, state in out:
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

    files = [f for e, *_ in out for f in L.layer_files(e)]
    made = {f: h for e, *_ in out for f, h in built_files(L, e).items()}
    go = [f for f in files if hosted.get(L.host_key(f)) != made[f]] if not a.no_upload else []
    if go:
        L.heading(f"Uploading {len(go)} file{'s' if len(go) != 1 else ''}", f"   to the bucket {L.BUCKET}, {L.TILES_AT['folder']}")
        if L.ask(f"  Upload {sum((L.TILES / f).stat().st_size for f in go) / 1e6:.0f} MB to {L.BUCKET}?", a.yes):
            # Each file's hash is known (made): ready() checked it against the
            # file here, or it was built this run.
            failed = send(L, go, hosted, lambda: write([e for e, *_ in out]), made)
            if failed:
                L.say(f"\n  {len(failed)} of {len(go)} not sent: run sync again to send them.")
        else:
            L.say("  Not uploaded: the index records only what's in the bucket, so run sync again to send them.")

    index = write([e for e, *_ in out])
    L.say(f"\n  wrote {L.rel(index_file)}: {len(out)} layers, {len(index['themes'])} themes")
    L.say("  Commit it to put the layers on the map: the portal's next deploy reads it.")
