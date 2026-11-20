# In short: Reads the data authors' ontology workbook (SCM-EcoScapes-Ontology_*.xlsx) into
# <portal>/ontology/ontology.json, the nodes and links the home page's graph draws.
#
#   python3 portal/tools/extract-ontology.py [workbook]
#
# From the workbook's two "Viz" sheets:
#   1-Viz Nodes   every concept: its id (1.1.2), name, depth, parent and role
#                 (Ecosystem Value, Stressor, Adaptive Capacity)
#   2-Viz Edges   the "contains" links (the tree) and the causal ones: a value
#                 is vulnerable_to a stressor, which is buffered_by a capacity,
#                 which reinforces the value. Each causal link belongs to one
#                 concept's story (its Context Node ID): that concept's arc.
#
# The arc of each concept is kept as three short lists of ids, one per kind of
# link, rather than every link: the page only ever draws one arc at a time.
import json
import sys
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'shared/tools'))
from portal import PORTAL

HERE = PORTAL / 'ontology'
book = Path(sys.argv[1]) if len(sys.argv) > 1 else sorted(HERE.glob('SCM-EcoScapes-Ontology_*.xlsx'))[-1]
wb = openpyxl.load_workbook(book, data_only=True)

ROLE = {'Root': 'root', 'Ecosystem Value': 'value', 'Stressor': 'stressor', 'Adaptive Capacity': 'capacity'}


def rows(sheet):
    """The sheet's rows under its header (the row starting "Node ID" or
    "Edge ID", under a title and a note), as dicts."""
    it = wb[sheet].iter_rows(values_only=True)
    head = next(r for r in it if r and str(r[0] or '').strip() in ('Node ID', 'Edge ID'))
    head = [str(h).strip() if h else '' for h in head]
    for r in it:
        if r and r[0]:
            yield dict(zip(head, r))


nodes = []
for r in rows('1-Viz Nodes'):
    nodes.append({
        'id': str(r['Node ID']).strip(),
        'name': str(r['Label']).strip(),
        'depth': int(r['Taxonomy Depth'] or 0),
        'parent': str(r['Parent Node ID']).strip() if r['Parent Node ID'] else None,
        'role': ROLE.get(r['Role'], 'value'),
    })
ids = {n['id'] for n in nodes}

arcs: dict[str, dict[str, list[str]]] = {}
for r in rows('2-Viz Edges'):
    if r['Edge Group'] != 'Causal':
        continue
    ctx, rel = str(r['Context Node ID']).strip(), r['Relationship']
    s, t = str(r['Source ID']).strip(), str(r['Target ID']).strip()
    if ctx not in ids or s not in ids or t not in ids:
        continue
    a = arcs.setdefault(ctx, {'vulnerable_to': [], 'buffered_by': [], 'reinforces': []})
    # vulnerable_to: what threatens this concept; buffered_by: what softens
    # those threats; reinforces: what strengthens the concept in turn.
    other = t if rel == 'vulnerable_to' else t if rel == 'buffered_by' else s
    if other != ctx and other not in a[rel]:
        a[rel].append(other)

out = {'source': book.name, 'nodes': nodes, 'arcs': arcs}
(HERE / 'ontology.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')
print(f'{len(nodes)} concepts, {len(arcs)} arcs from {book.name}')
