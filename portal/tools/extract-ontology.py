# In short: Reads the portal's ontology workbook (.xlsx) into
# <portal>/ontology/ontology.json, the nodes and links the home page's graph draws,
# and the Map's links between layers into <portal>/connections.json (below).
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


# ---- The Map's links (<portal>/connections.json `links`) ---------------------
# From the workbook's Connections sheet, where it has one: each concept's
# "Vulnerable to", "Adaptive Capacity" and "Related Concepts", as lists of
# concept names. Each layer is linked to the layers of those concepts: a
# concept no layer has stands for its own sub-concepts' layers (the first
# CAP of them). A linked layer goes under its own role, as the web draws it:
# life (a value), pressures (a stressor) or protection (a capacity). The
# file's names, starts and roles are left as they were written.
CAP = 3
BUCKET = {'value': 'life', 'root': 'life', 'stressor': 'pressures', 'capacity': 'protection'}


def connection_rows():
    """The Connections sheet's concepts: id -> {vuln, cap, rel} as ids."""
    ws = wb['Connections']
    it = ws.iter_rows(values_only=True)
    head = next(r for r in it if r and 'Taxonomy ID' in [str(c or '').strip() for c in r])
    head = [str(h or '').strip() for h in head]
    raw = [dict(zip(head, r)) for r in it if r and r[head.index('Taxonomy ID')]]
    by_name = {str(r['Concept']).strip(): str(r['Taxonomy ID']).strip() for r in raw if r.get('Concept')}
    names = lambda v: [by_name[n.strip()] for n in str(v or '').split(';') if n.strip() in by_name]
    return {str(r['Taxonomy ID']).strip(): {'vuln': names(r.get('Vulnerable to')), 'cap': names(r.get('Adaptive Capacity')), 'rel': names(r.get('Related Concepts'))} for r in raw}


def write_links():
    index, conn = PORTAL / 'layers.index.json', PORTAL / 'connections.json'
    if 'Connections' not in wb.sheetnames or not index.exists():
        return
    hidden = {o['id'] for o in (json.loads((PORTAL / 'layers.json').read_text()) if (PORTAL / 'layers.json').exists() else []) if o.get('hide')}
    layers = [e for e in json.loads(index.read_text())['layers'] if e.get('map') and e.get('concept') and e['id'] not in hidden]
    parent = {n['id']: n['parent'] for n in nodes}
    role = {n['id']: n['role'] for n in nodes}
    rows = connection_rows()

    def up(c):
        """The concept itself, then its parents in turn."""
        while c:
            yield c
            c = parent.get(c)

    def role_of(e):
        return next((role[c] for c in up(e['concept']) if c in role), 'value')

    def layers_of(c):
        own = [e for e in layers if e['concept'] == c]
        return own or [e for e in layers if e['concept'].startswith(c + '.')][:CAP]

    links = {}
    for e in layers:
        row = next((rows[c] for c in up(e['concept']) if c in rows and any(rows[c].values())), None)
        if not row:
            continue
        got = {'life': [], 'pressures': [], 'protection': []}
        for c in row['vuln'] + row['cap'] + row['rel']:
            for o in layers_of(c):
                b = BUCKET[role_of(o)]
                if o['id'] != e['id'] and o['id'] not in got[b]:
                    got[b].append(o['id'])
        if any(got.values()):
            links[e['id']] = got
    old = json.loads(conn.read_text()) if conn.exists() else {}
    known = {e['id'] for e in layers}
    out = {k: v for k, v in old.items() if k != 'links'}
    out.setdefault('names', {})
    out['names'] = {k: v for k, v in out['names'].items() if k in known}
    out['starts'] = [s for s in out.get('starts', []) if s in known]
    out['links'] = links
    conn.write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
    n = sum(len(v) for l in links.values() for v in l.values())
    print(f'{len(links)} layers linked, {n} links, from the Connections sheet, into {conn.name}')


write_links()
