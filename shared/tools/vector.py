# In short: A vector layer's build (docs/LAYER-SPEC.md, "A vector layer"): a
# GeoPackage and its QGIS style into vector PMTiles, or, asked to, a GeoTIFF.
"""
Each shape keeps only two things from the GeoPackage: `part`, which of the
style's kinds it is, and `name`, what a reader is told on clicking it. Every
other column is left behind, so whatever else the source holds (who recorded
a sighting, say) never reaches the site.
"""
import json
import subprocess
import tempfile
from pathlib import Path

# The columns a shape's name is taken from, first one there wins. A style's
# `name:` keyword says another.
NAMES = ("name", "commonname", "scientificname", "fire_year", "watershedid")
LIGHT = "#f4efe2"   # an outline too dark to see on the map


def source_info(path):
    """A GeoPackage's first layer: (name, "polygon" | "line" | "point", columns, geometry column)."""
    info = json.loads(subprocess.check_output(["ogrinfo", "-json", "-so", "-al", "-ro", path]))
    lay = (info.get("layers") or [{}])[0]
    if not lay.get("geometryFields"):
        raise ValueError("it has no shapes in it (no layer with a geometry)")
    g = lay["geometryFields"][0]
    kind = g["type"].lower()
    kind = "point" if "point" in kind else "line" if "line" in kind else "polygon"
    return lay["name"], kind, [f["name"] for f in lay["fields"]], g.get("name") or "geom"


def dark(c):
    r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    return 0.299 * r + 0.587 * g + 0.114 * b < 70


def parts(style, geometry, title):
    """The layer's kinds from its style, [{id, label, colour}], and whether
    its shapes are only outlined (polygons of a single symbol: one colour
    filled over everything would say nothing)."""
    items = style["items"]
    fills, lines = style.get("fills") or [], style.get("lines") or []
    if style.get("renderer") == "singleSymbol":
        colour = items[0][1]
        if geometry == "polygon":
            line = lines[0] if lines else None
            colour = line if line and not dark(line) else colour if fills and fills[0] else LIGHT
        return [{"id": "1", "label": title, "colour": colour or LIGHT}], geometry == "polygon"
    out = []
    for k, (value, colour, label) in enumerate(items):
        if style.get("renderer") == "graduatedSymbol":
            pid = str(k + 1)
        else:
            pid = "other" if value in ("", "NULL") else value
        label = "Other" if pid == "other" else label or pid
        out.append({"id": pid, "label": label, "colour": colour or LIGHT})
    return out, False


def quote(s):
    return "'" + str(s).replace("'", "''") + "'"


def part_sql(style, columns):
    """The SQL that says which part a row is (NULL: not drawn)."""
    if style.get("renderer") == "singleSymbol":
        return "'1'"
    field = str(style["field"]).strip('"')
    real = next((c for c in columns if c.lower() == field.lower()), None)
    if not real:
        raise ValueError(f"the style colours by \"{field}\", which isn't a column ({', '.join(columns)})")
    col = f'"{real}"'
    if style.get("renderer") == "graduatedSymbol":
        lo = float(style["ranges"][0][0])
        whens = "".join(f" WHEN {col} <= {float(hi)} THEN '{k + 1}'" for k, (_, hi) in enumerate(style["ranges"]))
        return f"CASE WHEN {col} IS NULL OR {col} < {lo} THEN NULL{whens} END"
    values = [v for v, _, _ in style["items"] if v not in ("", "NULL")]
    whens = "".join(f" WHEN {quote(v)} THEN {quote(v)}" for v in values)
    rest = "'other'" if len(values) < len(style["items"]) else "NULL"
    return f"CASE CAST({col} AS TEXT){whens} ELSE {rest} END"


def name_sql(columns, asked):
    by = {c.lower(): c for c in columns}
    want = [asked.lower()] if asked else NAMES
    found = [f'NULLIF(NULLIF(CAST("{by[n]}" AS TEXT), \'\'), \'NA\')' for n in want if n in by]
    return f"COALESCE({', '.join(found)}, '')" if found else "''"


def chosen(path, lid, style, tmp, out_crs, extra=""):
    """The source read once into a GeoPackage of only geometry, part and name."""
    layer, geometry, columns, geom = source_info(path)
    name = name_sql(columns, style["keywords"].get("name"))
    sql = (f'SELECT "{geom}" AS geom, {part_sql(style, columns)} AS part, {name} AS name{extra} FROM "{layer}"')
    # Points in no particular order, so a crowded tile that has to drop some
    # drops them evenly, not one corner's or one year's.
    sql = f"SELECT * FROM ({sql}) WHERE part IS NOT NULL" + (" ORDER BY random()" if geometry == "point" else "")
    mid = Path(tmp) / "chosen.gpkg"
    subprocess.run(["ogr2ogr", "-f", "GPKG", str(mid), path, "-sql", sql, "-nln", lid, "-t_srs", out_crs, "-dim", "XY",
                    *(["-makevalid"] if geometry == "polygon" else [])], check=True, stdout=subprocess.DEVNULL)
    return mid, geometry


def tiles(path, lid, style, out):
    """The vector PMTiles the map reads."""
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        mid, geometry = chosen(path, lid, style, tmp, "EPSG:4326")
        new = Path(tmp) / "out.pmtiles"
        subprocess.run(["ogr2ogr", "-f", "PMTiles", str(new), str(mid), "-nln", lid,
                        "-dsco", "MINZOOM=5", "-dsco", "MAXZOOM=12", "-dsco", "MAX_SIZE=750000"], check=True, stdout=subprocess.DEVNULL)
        new.replace(out) if new.stat().st_dev == out.parent.stat().st_dev else out.write_bytes(new.read_bytes())


def raster(path, lid, style, kinds, outline, grid, out):
    """The same shapes as a GeoTIFF, one value a part (1, 2, ...), on the
    portal's counting grid: for a layer whose style says `raster: yes`."""
    crs = (grid or {}).get("wkt") or (grid or {}).get("crs") or "EPSG:3005"
    size = (grid or {}).get("size") or 30
    res = size if isinstance(size, (list, tuple)) else (size, size)
    with tempfile.TemporaryDirectory() as tmp:
        srs = Path(tmp) / "crs.wkt"
        srs.write_text(str(crs))
        number = "".join(f" WHEN {quote(p['id'])} THEN {k + 1}" for k, p in enumerate(kinds))
        mid, geometry = chosen(path, lid, style, tmp, str(srs) if "[" in str(crs) else str(crs))
        burn = Path(tmp) / "burn.gpkg"
        shape = "ST_Boundary(geom)" if outline else "geom"
        subprocess.run(["ogr2ogr", "-f", "GPKG", str(burn), str(mid), "-dialect", "SQLite", "-nln", lid,
                        "-sql", f'SELECT {shape} AS geom, CAST(CASE part{number} END AS INTEGER) AS n FROM "{lid}"'], check=True, stdout=subprocess.DEVNULL)
        subprocess.run(["gdal_rasterize", "-q", "-l", lid, "-a", "n", "-init", "0", "-a_nodata", "0", "-ot", "Byte",
                        "-tr", str(abs(res[0])), str(abs(res[1])), "-tap", "-co", "COMPRESS=DEFLATE",
                        *(["-at"] if geometry != "polygon" or outline else []), str(burn), str(out)], check=True)
