#!/usr/bin/env python3
# In short: Reads a layer's QGIS style (.qlr) into what the map needs: its
# name, line, credit, concept, how it's drawn (colours, labels) and opacity;
# says what's missing from it; and can fill in its metadata where it's empty.
"""
  python3 shared/tools/qlr.py <folder or .qlr files>     # what each style gives, and what's missing

A layer is a GeoTIFF and a .qlr of the same name (docs/LAYER-SPEC.md). From
the .qlr, saved from QGIS (Layer > Save as Layer Definition File):

  Metadata > Title          its name on the map (else the layer's name in QGIS)
  Metadata > Abstract       a line about it
  Metadata > Rights         the credit (else Metadata > Attribution)
  Metadata > Keywords       `concept: 3.1.2.3`, `kind: classes` (optional)
  Symbology                 its colours and class labels:
      Paletted/Unique values      one colour a value       -> "values"
      Singleband pseudocolor:
        Exact                     one colour a value       -> "values"
        Discrete                  a colour for each band   -> "discrete"
        Linear (interpolated)     a ramp between colours   -> "ramp"
  Transparency > Opacity    how strongly it shows

A streamed layer (a <id>.stream.json beside it, not a GeoTIFF) has a vector
style instead: Categorized on the field that names each part, one colour a
part                                                        -> "parts"

Which kind of layer it is (categories, classes, continuous) also needs the
GeoTIFF's values, so the layer build decides it (kind_of below), unless the
style's keywords say `kind:`.
"""
import html
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

KEYWORDS = "EcoScapes"   # the vocabulary our keywords sit under


def hexcolour(c):
    """A colour as #rrggbb, or None if it isn't one."""
    c = str(c or "").strip().lstrip("#").lower()
    return "#" + c if re.fullmatch(r"[0-9a-f]{6}", c) else None


def is_number(label):
    """A label that's only a number, which tells a reader nothing."""
    return re.fullmatch(r"\s*[<>≤≥]?\s*-?[\d.,]+(e-?\d+)?\s*", str(label or "")) is not None


def _text(el, path):
    x = el.find(path) if el is not None else None
    return (x.text or "").strip() if x is not None and x.text else ""


def parse(text):
    """The .qlr's one map layer (an Element), or raises ValueError."""
    root = ET.fromstring(re.sub(r"<!DOCTYPE[^>]*>", "", text, count=1))
    layers = root.findall(".//maplayers/maplayer")
    if len(layers) != 1:
        raise ValueError(f"it has {len(layers)} layers in it, not 1")
    return layers[0]


def read(text):
    """What a .qlr says, as a dict:
    name, about, credit, keywords {key: value}, opacity, draw ('values',
    'discrete', 'ramp' or None), items [(value, colour, label)], and
    problems [str]: what's missing or can't be used."""
    lay = parse(text)
    meta = lay.find("resourceMetadata")
    out = {"name": _text(meta, "title") or _text(lay, "layername"),
           "about": _text(meta, "abstract"),
           "credit": _text(meta, "rights") or _text(lay, "attribution"),
           "keywords": {}, "opacity": 1.0, "draw": None, "items": [], "problems": []}
    for kw in (meta.findall("keywords") if meta is not None else []):
        for k in kw.findall("keyword"):
            m = re.match(r"\s*(\w+)\s*:\s*(.+?)\s*$", k.text or "")
            if m:
                out["keywords"][m.group(1).lower()] = m.group(2)
    p = out["problems"]
    if lay.get("type") == "vector":
        vector(lay, out)
        return checked(out, meta)
    if lay.get("type") != "raster":
        p.append(f"it styles a {lay.get('type') or 'non-raster'} layer, not a GeoTIFF")
        return out
    r = lay.find(".//rasterrenderer")
    if r is None:
        p.append("no raster style in it")
        return out
    try:
        out["opacity"] = float(r.get("opacity", 1))
    except ValueError:
        pass
    kind = r.get("type")
    if kind == "paletted":
        out["draw"] = "values"
        out["items"] = [(float(e.get("value")), e.get("color"), e.get("label") or "") for e in r.iter("paletteEntry")]
    elif kind == "singlebandpseudocolor":
        sh = r.find(".//colorrampshader")
        how = (sh.get("colorRampType") if sh is not None else "") or "INTERPOLATED"
        out["draw"] = {"EXACT": "values", "DISCRETE": "discrete"}.get(how, "ramp")
        out["items"] = [(float(e.get("value")), e.get("color"), e.get("label") or "") for e in (sh.iter("item") if sh is not None else [])]
    elif kind == "multibandcolor":
        out["draw"] = "picture"
    else:
        p.append(f"its style is '{kind}', which the map can't draw (use Paletted or Singleband pseudocolor)")
        return out
    if out["draw"] in ("values", "discrete", "ramp"):
        out["items"] = [(v, hexcolour(c), l.strip()) for v, c, l in out["items"]]
        if not out["items"]:
            p.append("its style has no colours in it")
        elif any(c is None for _, c, _ in out["items"]):
            p.append("some of its colours aren't #rrggbb")
        grey = [c for _, c, _ in out["items"] if c]
        if out["draw"] == "ramp" and grey and all(c[1:3] == c[3:5] == c[5:7] for c in grey):
            p.append("its colours are only QGIS's default grey ramp")
        if out["draw"] in ("values", "discrete") and out["items"] and all(is_number(l) or not l for _, _, l in out["items"]):
            p.append("its classes are numbered, not named (label them in Symbology)")
    return checked(out, meta)


def checked(out, meta):
    """What every style needs said: its metadata."""
    p = out["problems"]
    if not out["about"] or out["about"].lower().endswith((".tif", ".tiff")):
        p.append("no Abstract (a line about it)")
    if not _text(meta, "title"):
        p.append("no Title (its name on the map)")
    if not out["credit"]:
        p.append("no Rights (the credit)")
    return out


def qcolour(c):
    """A QGIS colour ("255,0,0,255", maybe with ",rgb:..." after) as #rrggbb."""
    n = str(c or "").split(",")[:3]
    try:
        return "#" + "".join(f"{int(x):02x}" for x in n) if len(n) == 3 else hexcolour(c)
    except ValueError:
        return hexcolour(c)


def _prop(sym, name):
    """A symbol layer's setting, as QGIS 3.26+ writes it (<Option name=...>)
    or as older ones did (<prop k=...>)."""
    for el in sym.iter("Option"):
        if el.get("name") == name and el.get("value") is not None:
            return el.get("value")
    for el in sym.iter("prop"):
        if el.get("k") == name:
            return el.get("v")
    return None


def vector(lay, out):
    """A vector layer's style: draw "parts", field the field it's coloured by,
    items [(value, colour, label)]; renderer the kind of renderer (a single
    symbol, categories, or graduated ranges), ranges [(lo, hi)] for graduated,
    and each item's fill (whether it shows) and outline colour."""
    p = out["problems"]
    out["vector"] = True
    try:
        out["opacity"] = float(_text(lay, "layerOpacity") or 1)
    except ValueError:
        pass
    r = lay.find("renderer-v2")
    kind = r.get("type") if r is not None else None
    if kind not in ("singleSymbol", "categorizedSymbol", "graduatedSymbol"):
        p.append(f"its style is '{kind or 'none'}', which the map can't draw (Single symbol, Categorized or Graduated)")
        return
    out["draw"], out["field"], out["renderer"] = "parts", r.get("attr") or "", kind
    symbols = {s.get("name"): s for s in r.findall("./symbols/symbol")}
    out["fills"], out["lines"], out["ranges"] = [], [], []

    def add(value, symbol, label):
        s = symbols.get(symbol)
        raw = (_prop(s, "color") or "") if s is not None else ""
        n = raw.split(",")
        line = (_prop(s, "outline_color") or _prop(s, "line_color")) if s is not None else None
        out["items"].append((value, qcolour(raw) if raw else None, label.strip()))
        out["fills"].append(len(n) < 4 or n[3].strip() != "0")
        out["lines"].append(qcolour(line) if line else None)

    if kind == "singleSymbol":
        add("", next(iter(symbols), None), "")
    elif kind == "categorizedSymbol":
        for c in r.findall("./categories/category"):
            if c.get("render") != "false":
                add(c.get("value") or "", c.get("symbol"), c.get("label") or "")
    else:
        for c in r.findall("./ranges/range"):
            if c.get("render") != "false":
                add(c.get("lower") or "", c.get("symbol"), c.get("label") or "")
                out["ranges"].append((float(c.get("lower")), float(c.get("upper"))))
    if not out["items"]:
        p.append("its style has no categories in it")
    elif any(c is None for _, c, _ in out["items"]):
        p.append("some of its categories have no fill colour")


def kind_of(style, values, is_integer):
    """The layer's kind: the style's `kind:` keyword, else from how it's
    drawn and the GeoTIFF's values (a list of its distinct values when there
    are few, else None; is_integer: its pixels are whole numbers)."""
    k = style["keywords"].get("kind")
    if k in ("categories", "classes", "continuous", "imagery"):
        return k
    if style["draw"] == "picture":
        return "imagery"
    if style["draw"] in ("values", "parts"):
        return "categories"
    if style["draw"] == "discrete" and is_integer and values is not None and len(values) <= 20:
        return "classes"
    return "continuous"


def fill(text, title=None, abstract=None, rights=None, keywords=None):
    """The .qlr with its metadata filled in where empty: Title, Abstract,
    Rights, and keywords (a {key: value} dict, each added unless that key is
    there already). Never overwrites what's there."""
    lay = parse(text)  # checks it's one layer
    meta_m = re.search(r"<resourceMetadata>.*?</resourceMetadata>", text, re.S)
    if not meta_m:
        block = ("<resourceMetadata>\n        <identifier></identifier>\n        <parentidentifier></parentidentifier>\n"
                 "        <language></language>\n        <type>dataset</type>\n        <title></title>\n"
                 "        <abstract></abstract>\n        <links/>\n        <fees></fees>\n        <encoding></encoding>\n"
                 "      </resourceMetadata>\n    ")
        i = text.rindex("</maplayer>")
        text = text[:i] + block + text[i:]
        meta_m = re.search(r"<resourceMetadata>.*?</resourceMetadata>", text, re.S)
    meta = meta_m.group(0)
    have = read(text)
    esc = lambda s: html.escape(s, quote=False)

    def put(tag, value, after):
        nonlocal meta
        if not value:
            return
        m = re.search(rf"<{tag}>(.*?)</{tag}>|<{tag}/>", meta, re.S)
        if m and (m.group(1) or "").strip() and not (tag == "abstract" and (m.group(1) or "").strip().lower().endswith((".tif", ".tiff"))):
            return  # something's there: leave it
        new = f"<{tag}>{esc(value)}</{tag}>"
        if m:
            meta = meta[:m.start()] + new + meta[m.end():]
        else:
            a = re.search(rf"</{after}>|<{after}/>", meta)
            at = a.end() if a else meta.index(">") + 1
            meta = meta[:at] + "\n        " + new + meta[at:]

    put("title", title, "type")
    put("abstract", abstract, "title")
    put("rights", rights, "fees")
    add = {k: v for k, v in (keywords or {}).items() if v and k.lower() not in have["keywords"]}
    if add:
        kws = "".join(f"\n          <keyword>{esc(f'{k}: {v}')}</keyword>" for k, v in add.items())
        m = re.search(rf'<keywords vocabulary="{KEYWORDS}">', meta)
        if m:
            meta = meta[:m.end()] + kws + meta[m.end():]
        else:
            a = re.search(r"</abstract>|<abstract/>", meta)
            meta = meta[:a.end()] + f'\n        <keywords vocabulary="{KEYWORDS}">{kws}\n        </keywords>' + meta[a.end():]
    text = text[:meta_m.start()] + meta + text[meta_m.end():]
    parse(text)  # still good
    return text


def main(args):
    files = []
    for a in args:
        p = Path(a)
        files += sorted(p.rglob("*.qlr")) if p.is_dir() else [p]
    if not files:
        sys.exit(__doc__)
    ok = 0
    counts = {}
    for f in files:
        try:
            s = read(f.read_text(encoding="utf-8", errors="replace"))
        except (ValueError, ET.ParseError) as e:
            print(f"  ✗ {f.name}: can't be read ({e})")
            continue
        counts[s["draw"]] = counts.get(s["draw"], 0) + 1
        shown = f"{s['draw'] or '-':8} {len(s['items']):3} {'colour' if len(s['items']) == 1 else 'colours'}"
        if s["problems"]:
            print(f"  ! {f.stem:40} {shown}   " + "; ".join(s["problems"]))
        else:
            ok += 1
            print(f"  ✓ {f.stem:40} {shown}   {s['name']}")
    print(f"\n  {len(files)} styles: {ok} complete; drawn as " + ", ".join(f"{k or 'nothing'} {v}" for k, v in sorted(counts.items(), key=lambda x: -x[1])))


if __name__ == "__main__":
    main(sys.argv[1:])
