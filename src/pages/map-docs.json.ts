// In short: The documentation's words for the Map's layers (/map-docs.json), read by the legend's (i) when it is first opened.
// Each layer's Context, Methods, Metadata, References and the section above it (map/page/legend.ts),
// made at build from the portal's documentation. Empty in a portal without one.
import type { APIRoute } from 'astro';
import { docsFor } from '../../portal/lib/docs';
import { LAYERS } from '../../shared/lib/layers';

export const GET: APIRoute = () => {
  const found = docsFor(LAYERS.filter((e) => e.map));
  // A heading shared by several layers (a species' two seasons) is sent once.
  const docs: unknown[] = [], at = new Map<object, number>(), of: Record<string, number> = {};
  for (const [id, m] of Object.entries(found)) {
    if (!at.has(m)) {
      at.set(m, docs.length);
      docs.push({ name: m.name, context: m.context, methods: m.methods, tables: m.tables, refs: m.refs, license: m.license, parent: m.parent });
    }
    of[id] = at.get(m)!;
  }
  return new Response(JSON.stringify({ docs, of }), { headers: { 'Content-Type': 'application/json' } });
};
