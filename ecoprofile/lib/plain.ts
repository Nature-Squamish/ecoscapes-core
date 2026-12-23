// In short: What the question-and-answer report (a template with `layout: questions`) draws: its large figures,
// the list of answers at its front, how much of each kind of land is protected, and where the services come from.
import { pct } from '../../shared/story/chart';
import { esc } from '../../shared/story/parse';

/** Protected and not, on the maps and the charts alike: told apart by lightness as well as hue, so they hold
 *  for a colour-blind reader and in grey. `calm`: two kinds of the same thing, neither a warning. */
export const SPLIT = {
  gap: { yes: '#12657d', no: '#f0913a', rest: '#c3cdd2' },
  calm: { yes: '#12657d', no: '#7fbccb', rest: '#c3cdd2' },
} as const;
export type Palette = keyof typeof SPLIT;

/** A section's code and question, from its heading: "T-1F: Are its corridors protected?". */
export function headingOf(text: string) {
  const m = text.match(/^([A-Z][A-Z0-9-]{0,5}|30x30):\s+(.+)$/);
  return m ? { code: m[1], says: m[2] } : { code: '', says: text };
}
export const codeChip = (code: string, colours: Record<string, string>) => (code ? `<span class="r-code" style="--k:${esc(colours[code] ?? '#0b4577')}">${esc(code)}</span>` : '');

/** Ground in km², whatever its size, so a report keeps to one unit: 3,110, 41, 1.9 or 0.27. */
const km = (ha: number) => {
  const k = ha / 100;
  return k <= 0 ? '0' : k < 0.01 ? 'under 0.01' : k < 0.995 ? String(Number(k.toFixed(2))) : k < 9.95 ? k.toFixed(1) : Math.round(k).toLocaleString('en-CA');
};
export const km2 = (ha: number) => `${km(ha)} km²`;
/** A share's ground, and the ground it's a share of: "693 of 3,110 km²". */
export const kmOf = (part: number, all: number) => `${km(part)} of ${km(all)} km²`;

/** One large figure and what it is of; the ground it stands for; the study area's, where that says something more.
 *  `colour`: the map's for that ground. */
export const keyFigure = (figure: string, words: string, land: string | null, whole: string | null, colour: string | null, part: number | null = null) =>
  `<div class="r-keyfig${colour ? ' on-map' : ''}"${colour ? ` style="--k:${colour}"` : ''}><b>${figure}</b><p>${words}</p>${land ? `<p class="r-land">${land}</p>` : ''}${whole ? `<small>Study area average: ${whole}</small>` : ''}${onlyButton(part)}</div>`;

/** The button that shows just a figure's ground on the map; `part`: its place in the report's parts. */
const onlyButton = (part: number | null | undefined) => (part === null || part === undefined ? '' : `<button type="button" class="r-only" data-only="${part}" aria-pressed="false">Show on map</button>`);

/** `says`: what the figure is, in a word or two. */
export type Answer = { code: string; question: string; answer: string; figure: string; says: string; part?: number | null };
/** Every question, its answer and its figure, on one page. */
export const answerList = (rows: Answer[], colours: Record<string, string>) =>
  `<ol class="r-answers">${rows
    .map((r, k) => `<li data-go="${k}">${codeChip(r.code, colours) || '<span></span>'}<div><h3>${r.question}</h3><p>${r.answer}</p></div><b class="r-answer-n">${r.figure || 'None'}<small>${esc(r.figure ? r.says : 'mapped here')}</small>${onlyButton(r.part)}</b></li>`)
    .join('')}</ol>`;

export type ProtectedRow = { name: string; strict: number; other: number; ground: number };
/** How much of each kind of land is protected, a bar each on one scale from nothing, parks and reserves apart
 *  from other conserved land; and the line they're read against. */
export function protectedBars(rows: ProtectedRow[], line: { at: number; says: string } | null) {
  // Half at least, so a bar is never mistaken for all of it; then up a quarter at a time.
  const top = Math.min(1, Math.max(0.5, Math.ceil(Math.max(...rows.map((r) => r.strict + r.other), line?.at ?? 0) * 4) / 4));
  const w = (x: number) => `${((x / top) * 100).toFixed(2)}%`;
  const at = line ? `<i class="r-line" style="left:${w(line.at)}"></i>` : '';
  const ticks = [0, 0.25, 0.5, 0.75, 1].filter((t) => t <= top);
  return (
    `<figure class="r-prot"><figcaption><span><i style="--k:${SPLIT.calm.yes}"></i>Parks and reserves</span><span><i style="--k:${SPLIT.calm.no}"></i>Other conserved land (OECMs)</span>${line ? `<span><i class="l"></i>${esc(line.says)}</span>` : ''}</figcaption><ul>` +
    rows
      .map((r) => `<li><span>${esc(r.name)}</span><span class="r-prot-t" role="img" aria-label="${esc(`${pct(r.strict + r.other)} protected: ${pct(r.strict)} in parks and reserves, ${pct(r.other)} in other conserved land`)}"><i style="width:${w(r.strict)};--k:${SPLIT.calm.yes}"></i><i style="width:${w(r.other)};--k:${SPLIT.calm.no}"></i>${at}</span><b>${pct(r.strict + r.other)}<small>${km2((r.strict + r.other) * r.ground)}</small></b></li>`)
      .join('') +
    `<li class="r-prot-x" aria-hidden="true"><span></span><span class="r-prot-t">${ticks.map((t) => `<em style="left:${w(t)}">${Math.round(t * 100)}%</em>`).join('')}</span><b></b></li></ul></figure>`
  );
}

/** The kinds of land the services come from, most first: each one's share of the value beside its share of the ground. */
export function valueTop(kinds: { label: string; ha: number; worth: number }[], total: number, most = 3) {
  const rows = kinds.map((k) => ({ ...k, area: total ? k.ha / total : 0 }));
  const all = rows.filter((r) => r.area > 0 || r.worth > 0).sort((p, q) => q.worth - p.worth);
  const show = all.slice(0, most), rest = all.slice(most);
  if (rest.length) show.push({ label: 'Everything else', ha: rest.reduce((s, r) => s + r.ha, 0), area: rest.reduce((s, r) => s + r.area, 0), worth: rest.reduce((s, r) => s + r.worth, 0) });
  const max = Math.max(0.01, ...show.flatMap((r) => [r.area, r.worth]));
  const bar = (x: number, k: string, land = '') => `<span class="r-vt"><i style="width:${((x / max) * 74).toFixed(1)}%;--k:${k}"></i><em>${pct(x)}${land && ` (${land})`}</em></span>`;
  return (
    `<figure class="r-top"><figcaption><span><i style="--k:${SPLIT.calm.yes}"></i>Share of the dollar value</span><span><i style="--k:${SPLIT.calm.no}"></i>Share of the area</span></figcaption><ul>` +
    show.map((r) => `<li><span>${esc(r.label)}</span><div>${bar(r.worth, SPLIT.calm.yes)}${bar(r.area, SPLIT.calm.no, km2(r.ha))}</div></li>`).join('') +
    '</ul></figure>'
  );
}

/** Names in a row, as a sentence has them: "a", "a and b", "a, b and c". */
export const listOf = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
