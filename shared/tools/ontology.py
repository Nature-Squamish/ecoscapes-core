#!/usr/bin/env python3
# In short: `npm run ontology`. For a portal that has an ontology and a
# documentation, switched on in its portal.md, makes what the site reads from
# them, and checks its layers' concepts against it. A portal without one has
# nothing to do here: its layers and headings come from its data folder alone.
"""
  npm run ontology             # the ontology and the headings' descriptions, then the check
  npm run ontology -- check    # only the check: every layer's concept is in the ontology

portal.md switches it on, naming the two files (in the portal folder):

  ontology:
    workbook: ontology/SCM-EcoScapes-Ontology_v2.0.xlsx
    documentation: ontology/EcoScapes_documentation_v2.0.md

With it on:
  - ontology/ontology.json   the concepts and their links (Home's graph, the web
                             of connections, each layer's role): from the workbook
                             (portal/tools/extract-ontology.py)
  - themes.json              each map heading's description, from its chapter's
                             Context in the documentation, matched by number
                             (1.1 Physiography -> the documentation's part 1, chapter 1)
  - a layer's concept        its .qlr's `concept:` keyword, else its sub-theme's
                             number (layer sync)
"""
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from portal import PORTAL, settings  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]


def config(portal=PORTAL):
    """portal.md's ontology: {workbook, documentation} as paths, or None (off)."""
    o = settings(portal).get("ontology")
    if not o:
        return None
    out = {}
    for k in ("workbook", "documentation"):
        if o.get(k):
            p = Path(o[k]).expanduser()
            out[k] = p if p.is_absolute() else portal / p
            if not out[k].exists():
                sys.exit(f"portal.md ontology: {k}: no such file {out[k]}")
    return out


def plain(md):
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", md)
    return re.sub(r"\s+", " ", re.sub(r"[*_`\\]", "", s)).strip()


def chapters(doc):
    """{'1.1': (name, description)} for each chapter (##) of the documentation,
    numbered by part (#) and order, its description its Context paragraph.
    The first # is the documentation's own front matter and is left out."""
    out, part, chapter, front = {}, 0, 0, True
    for block in re.split(r"\n(?=#{1,2} )", doc.read_text(encoding="utf-8")):
        head, _, body = block.partition("\n")
        level = len(head) - len(head.lstrip("#"))
        name = plain(head.lstrip("#"))
        if level == 1:
            if front:
                front = False
                continue
            part, chapter = part + 1, 0
        elif level == 2 and part:
            chapter += 1
            m = re.search(r"\*{2,3}Context[:.]?\*{2,3}[:.]?\s*(.+)", body)
            out[f"{part}.{chapter}"] = (name, plain(m.group(1)) if m else "")
    return out


def headings(cfg):
    """themes.json: each of the map's headings (from layers.index.json) with
    its chapter's description. Without an index, nothing to match: left alone."""
    index = PORTAL / "layers.index.json"
    if not cfg.get("documentation"):
        return print("  --    no documentation named: headings without descriptions")
    if not index.exists():
        return print(f"  --    no layers.index.json yet (npm run layer -- sync): headings left as they are")
    docs = chapters(cfg["documentation"])
    themes, missing = [], []
    # What's there already, by id: anything set by hand (a heading's own
    # name) is kept, and only its description written afresh.
    out = PORTAL / "themes.json"
    try:
        had = {t["id"]: t for t in json.loads(out.read_text()) if isinstance(t, dict) and "id" in t}
    except (OSError, ValueError):
        had = {}
    for t in json.loads(index.read_text())["themes"]:
        num = ".".join(re.match(r"^\d+(?:-\d+)*", t["id"]).group(0).split("-"))
        name, about = docs.get(num, (None, ""))
        if name is None:
            missing.append(f"{num} {t['name']}")
        elif name.lower() != t["name"].lower():
            print(f"  !     {num}: the folder says {t['name']}, the documentation {name}")
        themes.append({**had.get(t["id"], {}), "id": t["id"], "description": about})
    (PORTAL / "themes.json").write_text(json.dumps(themes, indent=2, ensure_ascii=False) + "\n")
    print(f"  ok    themes.json: {len(themes) - len(missing)} of {len(themes)} headings described, from {cfg['documentation'].name}")
    for m in missing:
        print(f"  !     {m}: no chapter numbered so in the documentation")


def check(cfg):
    """Every layer's concept is in the ontology. Returns how many aren't."""
    onto = PORTAL / "ontology/ontology.json"
    index = PORTAL / "layers.index.json"
    if not onto.exists() or not index.exists():
        return 0
    nodes = {n["id"]: n["name"] for n in json.loads(onto.read_text())["nodes"]}
    bad = 0
    layers = json.loads(index.read_text())["layers"]
    for e in layers:
        c = e.get("concept")
        if c and c not in nodes:
            bad += 1
            print(f"  !     {e['id']}: its concept {c} isn't in the ontology")
    have = sum(1 for e in layers if e.get("concept") in nodes)
    print(f"  ok    {have} of {len(layers)} layers' concepts are in the ontology" + (f"; {bad} aren't" if bad else ""))
    return bad


def main(args):
    cfg = config()
    if cfg is None:
        print(f"{PORTAL.name} has no ontology (portal.md ontology:): its layers and headings come from its data folder alone.")
        return
    if not (args and args[0] == "check"):
        if cfg.get("workbook"):
            r = subprocess.run([sys.executable, str(ROOT / "portal/tools/extract-ontology.py"), str(cfg["workbook"])],
                               capture_output=True, text=True, env={**__import__("os").environ, "PORTAL_DIR": str(PORTAL)})
            if r.returncode:
                sys.exit(r.stderr.strip())
            print(f"  ok    ontology/ontology.json: {r.stdout.strip()}")
        headings(cfg)
    sys.exit(1 if check(cfg) else 0)


if __name__ == "__main__":
    main(sys.argv[1:])
