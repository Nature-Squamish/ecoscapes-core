// In short: Reads a story step's map -- one layer, or several laid over each
// other -- from the one string it travels as.
/** A step's map at a year: each of its layers that has that year drawn at it
 *  (in place of any year the story set it at). */
export const atYear = (map: string | null, year: number | null, has: (id: string) => number[]) =>
  map && year !== null
    ? map.split('|').map((x) => {
        const named = x.split(/[@~]/)[0], id = named.split('/')[0];
        return has(id).includes(year) ? x.replace(named, `${id}/${year}`) : x;
      }).join('|')
    : map;
/** A step's map as its layers, bottom first, each with its opacity and
 *  colour scheme (shared/lib/palettes.ts) if the story gives them. parse.ts
 *  writes it from the map: lines under a heading
 *  ("habitat-cores@0.85~glacier|priority-corridors"); the page reads it here,
 *  at build time and in the browser alike. */
export const mapStack = (map: string | null | undefined) =>
  map
    ? map.split('|').map((x) => {
        const [rest, look] = x.split('~');
        const [named, op] = rest.split('@');
        // The year it's shown at (land-cover/1995): the story's (map:
        // land-cover 1995), or the one the page has got to playing its years.
        const [id, year] = named.split('/');
        return { id, opacity: op === undefined ? undefined : Number(op), look: look || undefined, year: year ? Number(year) : undefined };
      })
    : [];

/** An outline's look, as a map: line writes it after the layer: its line's
 *  colour, and if it's filled, the fill's colour (left out, the line's) and
 *  how solid it is (left out, 0.25): "#5fd4d0 fill #ffffff 0.2". Left out
 *  altogether, its own colour (outlines.json) and no fill. */
export type OutlineStyle = { colour?: string; fill?: { colour?: string; alpha: number } };
export const OUTLINE_LOOK = /^(#[0-9a-f]{6}\b|fill\b)/i;
export function outlineStyle(look: string | undefined): OutlineStyle {
  if (!look || !OUTLINE_LOOK.test(look)) return {};
  const w = look.trim().split(/\s+/), f = w.indexOf('fill');
  const line = (f < 0 ? w : w.slice(0, f)).find((x) => /^#[0-9a-f]{6}$/i.test(x));
  const after = f < 0 ? [] : w.slice(f + 1);
  const fc = after.find((x) => /^#[0-9a-f]{6}$/i.test(x)), fa = after.find((x) => /^[\d.]+$/.test(x));
  return { ...(line ? { colour: line.toLowerCase() } : {}), ...(f >= 0 ? { fill: { ...(fc ? { colour: fc.toLowerCase() } : {}), alpha: fa === undefined ? 0.25 : Math.min(1, Math.max(0, Number(fa))) } } : {}) };
}
/** An outline's look written out, as the map: line has it. */
export const outlineLook = (s: OutlineStyle) =>
  [s.colour, ...(s.fill ? ['fill', s.fill.colour, String(s.fill.alpha)] : [])].filter(Boolean).join(' ') || undefined;

/** Whether a card plays its map through years (its years: line, and more
 *  than one of them that its layers have): seen as the Raven then, as the
 *  Eagle otherwise, even on a layer that has years but shows one of them. */
export function playsYears(map: string | null, years: string | null | undefined, yearsOf: (id: string) => number[]) {
  if (!years || !map) return false;
  const have = new Set(mapStack(map).flatMap((x) => yearsOf(x.id)));
  return (years === 'yes' ? have.size : years.split(',').map(Number).filter((y) => have.has(y)).length) > 1;
}
