#!/usr/bin/env python3
# In short: Writes the map's layer headings (<portal>/themes.json)
# from the EcoScapes documentation's own outline, so the map lists its layers
# the way the documentation tells them.
"""
  python3 map/tools/themes-from-docs.py [documentation.md]

The documentation's parts (`#`: Geography, Biodiversity Assessment,
Connectivity) are numbered 1 to 3, as the ontology and the data folders are.
Each chapter (`##`) becomes a theme and each of its sections (`###`) a
subtheme, numbered in order: Conservation Opportunities is 2.1, its Protected
and Conserved Areas 2.1.1, so their ids are `2-1-conservation-opportunities`
and `2-1-1-protected-and-conserved-areas`. A layer in layers.json names the
one it sits under (`map.theme`, `map.subtheme`). A theme's description is its
Context paragraph. The opening part, the first `#`, is about the documentation
itself and is left out.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "shared/tools"))
from portal import PORTAL
doc = Path(sys.argv[1]) if len(sys.argv) > 1 else sorted((PORTAL / "ontology").glob("EcoScapes-documentation-*.md"))[-1]
text = doc.read_text()


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def plain(name):
    """A heading without its target ("Habitat Protection (Target 3)")."""
    return re.sub(r"\s*\((Target\s+)?T?\d+[a-z]?\)\s*$", "", name).strip()


def context(body):
    """The Context paragraph under a heading, without its label and markup."""
    m = re.search(r"\*{2,3}Context[:.]?\*{2,3}[:.]?\s*(.+)", body)
    return re.sub(r"[*_\\]", "", m.group(1)).strip() if m else ""


blocks = re.split(r"\n(?=#{1,3} )", text)
themes, part, chapter, section = [], 0, 0, 0
started, front = False, True
for b in blocks:
    head, _, body = b.partition("\n")
    level = len(head) - len(head.lstrip("#"))
    name = plain(head.lstrip("#").strip())
    if level == 1:
        # The documentation's own front matter comes before the first part.
        if front:
            front = False
            continue
        started = True
        part, chapter = part + 1, 0
    elif not started or not name:
        continue
    elif level == 2:
        chapter, section = chapter + 1, 0
        themes.append({"id": f"{part}-{chapter}-{slug(name)}", "name": name, "description": context(body), "subthemes": []})
    elif level == 3 and themes:
        section += 1
        themes[-1]["subthemes"].append({"id": f"{part}-{chapter}-{section}-{slug(name)}", "name": name})

out = PORTAL / "themes.json"
out.write_text(json.dumps(themes, indent=2, ensure_ascii=False) + "\n")
print(f"{out}: {len(themes)} themes, {sum(len(t['subthemes']) for t in themes)} subthemes, from {doc.name}")
