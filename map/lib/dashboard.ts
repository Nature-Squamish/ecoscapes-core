// In short: The Map's dashboard: figures for an area of interest (the view, a preset boundary or one drawn), for indicators the reader picks.
/** The Summary button's box (map/page/area.ts counts, this writes it): an
 *  area picker, the ground it covers, and for each indicator the reader
 *  chose its biggest classes as a share of that ground -- a bar a class,
 *  clicked to pick that class out on the map. A dashboard, not a report: the
 *  area report is for the long form. */
import { barsOf, ground, pct, type ChartLayer } from '../../shared/story/chart';
import type { Counts } from '../../shared/lib/area-count';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const words = (s: string) => esc(s.replace(/_/g, ' '));

/** Most classes an indicator shows here; the rest are not listed. */
const SHOWN = 5;

export type DashLayer = { id: string; layer: ChartLayer; key: { label: string; colour: string }[]; counts: Counts; picked: Set<string>; /** The documentation has words for it: an (i) opens them. */ doc?: boolean };
export type DashArea = { value: string; label: string; group?: string };
export type Pickable = { id: string; name: string; group: string };

export type DashView = 'bars' | 'pie';

/** A donut of the classes' shares, each part a class (clicked like its row), the unmapped ground left empty. */
function donut(bars: { label: string; colour: string; share: number; ha: number; of: number[] }[], picked: Set<string>) {
  const R = 0.78, TAU = Math.PI * 2, GAP = 0.012;
  let a = -Math.PI / 2;
  const at = (t: number) => `${(R * Math.cos(t)).toFixed(4)} ${(R * Math.sin(t)).toFixed(4)}`;
  const arcs = bars
    .map((b) => {
      const span = Math.min(b.share, 0.9999) * TAU, from = a;
      a += span;
      const to = from + Math.max(span - (span > GAP * 3 ? GAP : 0), 0.001);
      const one = b.of.length === 1 && !b.label.startsWith('Other (');
      return `<path class="dash-arc" d="M${at(from)} A${R} ${R} 0 ${span > Math.PI ? 1 : 0} 1 ${at(to)}" stroke="${esc(b.colour)}"${one ? ` data-label="${esc(b.label)}" aria-pressed="${picked.has(b.label)}"` : ''}>data-tell="${esc(`${b.label.replace(/_/g, ' ')}: ${pct(b.share)} · ${ground(b.ha)}`)}"></path>`;
    })
    .join('');
  return `<svg class="dash-donut" viewBox="-1 -1 2 2" role="img" aria-label="Shares as a pie"><circle class="dash-ring" r="${R}" />${arcs}</svg>`;
}

const head = (areas: DashArea[], at: string, area: number, view: DashView, focus: boolean | null, edit: boolean | null) =>
  `<div class="dash-head"><select class="dash-area" data-dash-area aria-label="Area to measure">${areas
    .map((a, k) => (a.group && a.group !== areas[k - 1]?.group ? `${areas[k - 1]?.group ? '</optgroup>' : ''}<optgroup label="${esc(a.group)}">` : !a.group && areas[k - 1]?.group ? '</optgroup>' : '') + `<option value="${esc(a.value)}"${a.value === at ? ' selected' : ''}>${esc(a.label)}</option>`)
    .join('')}${areas[areas.length - 1]?.group ? '</optgroup>' : ''}</select>${edit === null ? '' : `<button type="button" class="dash-focus" data-dash-edit aria-pressed="${edit}" title="${edit ? 'Put the corners away' : 'Move the corners of the area'}">${edit ? 'Done' : 'Edit'}</button>`}<button type="button" class="dash-x dash-mini" data-dash-mini aria-label="Shrink or open the summary" title="Shrink or open the summary"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg></button><button type="button" class="dash-x" data-dash-x aria-label="Close">×</button></div>` +
  `<div class="dash-sub"><p class="dash-size">${area ? `<b>${ground(area)}</b> of ground` : ''}</p>` +
  (focus === null ? '' : `<button type="button" class="dash-focus" data-dash-focus aria-pressed="${focus}" title="${focus ? 'Show the map outside the area again' : 'Darken the map outside the area'}">Focus</button>`) +
  `<div class="dash-view" role="group" aria-label="Show as">${(['bars', 'pie'] as const)
    .map((v) => `<button type="button" data-dash-view="${v}" aria-pressed="${v === view}">${v === 'bars' ? 'Bars' : 'Pie'}</button>`)
    .join('')}</div></div>`;

/** The dashboard: the figures, and a button to choose the indicators. */
export function dashboardHtml(areas: DashArea[], at: string, area: number, layers: DashLayer[], note = '', view: DashView = 'bars', /** The map darkened outside the area; null where there's no area to focus on (this view). */ focus: boolean | null = null, /** The area's corners shown to drag; null where there are none. */ edit: boolean | null = null) {
  const body = layers.length
    ? layers
        .map(({ id, layer, key, counts, picked, doc }) => {
          const r = barsOf(layer, key, counts);
          const bars = r.bars.filter((b) => b.ha > 0).slice(0, SHOWN);
          const most = Math.max(...bars.map((b) => b.share), 0.0001);
          return (
            `<section class="dash-map${picked.size ? ' has-pick' : ''}${view === 'pie' ? ' as-pie' : ''}" data-layer="${esc(id)}"><h4><span>${esc(layer.name)}${r.area && r.mapped / r.area < 0.9 ? `<small>mapped on ${pct(r.mapped / r.area)}</small>` : ''}</span>` +
            (doc ? `<button class="dash-about" type="button" data-doc="${esc(id)}" data-name="${esc(layer.name)}" aria-label="About ${esc(layer.name)}" title="About this map: its data, methods and references"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg></button>` : '') +
            `<button class="dash-about dash-remove" type="button" data-dash-remove="${esc(id)}" aria-label="Remove ${esc(layer.name)} from the dashboard" title="Remove from the dashboard (the map stays as it is)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" /></svg></button>` +
            `</h4>` +
            (view === 'pie' ? donut(bars, picked) : '') +
            `<ul>${bars
              .map((b) => {
                const one = b.of.length === 1 && !b.label.startsWith('Other (');
                const tag = one ? 'button type="button" class="dash-bar"' : 'span class="dash-bar"';
                return (
                  `<li><${tag} data-label="${esc(b.label)}" aria-pressed="${picked.has(b.label)}">` +
                  `<span class="dash-name">${view === 'pie' ? `<i class="dash-dot" style="background:${esc(b.colour)}"></i>` : ''}${words(b.label)}</span><span class="dash-track"><i style="width:${((b.share / most) * 100).toFixed(1)}%;--k:${esc(b.colour)}"></i></span><b>${pct(b.share)}</b><em>${ground(b.ha)}</em>` +
                  `</${one ? 'button' : 'span'}></li>`
                );
              })
              .join('')}</ul></section>`
          );
        })
        .join('')
    : `<p class="dash-none">${esc(note || 'Choose some indicators to measure.')}</p>`;
  return head(areas, at, area, view, focus, edit) + `<div class="dash-body">${body}</div>` +
    `<div class="dash-foot"><button type="button" class="dash-choose" data-dash-choose>Choose indicators</button>` +
    (layers.length ? `<button type="button" class="dash-choose dash-export" data-dash-pdf title="Save these graphs, with a line on each map, as one PDF">Download PDF</button><button type="button" class="dash-choose dash-export" data-dash-export title="Save each chart as a picture">Export as PNG</button>` : '') + `</div>`;
}

/** The list to choose indicators from: every map that can be counted, by theme, ticked. */
export function chooserHtml(items: Pickable[], chosen: Set<string>, most: number) {
  const groups = new Map<string, Pickable[]>();
  for (const i of items) (groups.get(i.group) ?? groups.set(i.group, []).get(i.group)!).push(i);
  return (
    `<div class="dash-head"><strong class="dash-title">Choose indicators</strong><button type="button" class="dash-x" data-dash-x aria-label="Close">×</button></div>` +
    `<p class="dash-size">Up to ${most}.</p>` +
    `<div class="dash-body">${[...groups]
      .map(([g, ls]) => `<h5>${esc(g)}</h5>` + ls.map((l) => `<label class="dash-pick"><input type="checkbox" value="${esc(l.id)}"${chosen.has(l.id) ? ' checked' : ''} /><span>${esc(l.name)}</span></label>`).join(''))
      .join('')}</div>` +
    `<button type="button" class="dash-choose" data-dash-done>Done</button>`
  );
}
