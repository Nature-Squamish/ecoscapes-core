// In short: A story's steps as the page shows them: its part titles and
// chapter and section cards, and the line down the left (the rail map). HTML
// strings, so the same drawing serves the built page (Home) and the browser
// (the director, redrawing as the story is written). What only Home has --
// part icons, the documentation's words, arcs, the ontology's tags,
// Connections -- comes in as options; a story without them goes without.
import { esc, inline, interpretBox, paras, type Step } from './parse';

/** What a page adds to its story, each left out where it isn't given. */
export type Extras = {
  /** A part title's icon, as a URL. */
  icon?: (act: Step) => string | null | undefined;
  /** Words folded away under a card's own (Home's Learn more). */
  docHtml?: (s: Step) => string;
  /** How many stops a card's arc has: 0 for none, no Explore Its Arc. */
  arcStops?: (node: string) => number;
  /** The names behind a station's two tags on the rail: what threatens its
   *  concept and what protects it. Null for no tags. */
  tags?: (node: string) => { press: string[]; help: string[] } | null;
  /** Connections on each section's card. */
  connections?: boolean;
};

/** Each part's colour: its own where it names one (colour:), else the
 *  Introduction a warm white and the rest the emblem's yellow, moss and
 *  glacier in turn, round again after the third. */
const INTRO = '#efe7cf';
const PART_COLOURS = ['#FDD205', '#8FAD3D', '#8AC3C7'];

/** The story's shape, worked out once: its parts, where each card sits and
 *  its colour, each section's chapter and closer looks. */
export function storyModel(steps: Step[]) {
  const acts = steps.filter((s) => s.kind === 'act');
  /** The numbered parts: every act but the Introduction. */
  const parts = acts.filter((a) => a.node !== 'ROOT');
  /** A card's place at each level: its part, its chapter within the part, its
   *  section within the chapter ("Part 1 · Chapter 3 · Section 4"). */
  const placeOf = (s: Step) => {
    const act = steps[s.act];
    if (!act || act.node === 'ROOT') return '';
    const out = [`Part ${parts.indexOf(act) + 1}`];
    const ch = steps[s.kind === 'chapter' ? steps.indexOf(s) : s.chapter];
    if (ch) out.push(`Chapter ${steps.filter((x) => x.kind === 'chapter' && x.act === s.act).indexOf(ch) + 1}`);
    if (s.kind === 'section') out.push(`Section ${steps.filter((x) => x.kind === 'section' && x.chapter === s.chapter).indexOf(s) + 1}`);
    return out.join(' · ');
  };
  const colourOf = (s: Step) => {
    const act = steps[s.act];
    if (act?.colour) return act.colour;
    if (act?.node === 'ROOT') return INTRO;
    return PART_COLOURS[Math.max(0, parts.indexOf(act)) % PART_COLOURS.length];
  };
  /** A card's closer looks (a section's, or a chapter's): the stops under it, in order. */
  const looksOf = (i: number) => steps.filter((x) => x.kind === 'stop' && x.section === i);
  return { steps, acts, parts, placeOf, colourOf, looksOf };
}
export type StoryModel = ReturnType<typeof storyModel>;

const attr = (s: string | number) => esc(String(s));
/** A card's narration (audio:) and what's timed to it, as the data-* its beat
 *  keeps them in, for the Read view's player to find. Every name it can give
 *  is in AUDIO_DATA, so a beat already on the page can be brought up to date. */
export const AUDIO_DATA = ['audio', 'action', 'narration', 'cues', 'cues2', 'secs', 'hold', 'pause', 'legend', 'years-at', 'layers-at', 'views', 'flyover'] as const;
export const audioData = (s: Step): Partial<Record<(typeof AUDIO_DATA)[number], string>> => ({
  ...(s.audio ? { audio: s.audio } : {}), ...(s.action ? { action: s.action } : {}), ...(s.narration ? { narration: s.narration } : {}),
  ...(s.cues ? { cues: s.cues.join(' ') } : {}), ...(s.cues2 ? { cues2: s.cues2.join(' ') } : {}), ...(s.secs ? { secs: String(s.secs) } : {}),
  ...(s.hold ? { hold: String(s.hold) } : {}), ...(s.pause !== undefined ? { pause: String(s.pause) } : {}), ...(s.legend ? { legend: JSON.stringify(s.legend) } : {}), ...(s.yearsAt ? { 'years-at': JSON.stringify(s.yearsAt) } : {}),
  ...(s.layersAt ? { 'layers-at': JSON.stringify(s.layersAt) } : {}),
  ...(s.views && !s.pano ? { views: JSON.stringify(s.views), ...(s.flyover ? { flyover: 'yes' } : {}) } : {}),
});
const audioAttr = (s: Step) => Object.entries(audioData(s)).map(([k, v]) => ` data-${k}="${attr(v)}"`).join('');

/** The part titles and cards, one beat each, in order. Closer looks aren't
 *  beats: they're rows in their section's or chapter's card. */
/** The pill at the top of a card that slides the story's cards away to the
 *  left (the page brings them back from an Unhide pill by the line). */
/** Along a card's top: its words, or the key to its map (filled by the page). */
export const TABS = '<div class="card-tabs" role="tablist" aria-label="Story, legend, chart, methods or metadata"><button type="button" role="tab" data-tab="story" aria-selected="true">Story</button><button type="button" role="tab" data-tab="legend" aria-selected="false">Legend</button></div>';
/** The card's strip along its top: the tabs, and Hide at its end. */
const head = (tabs: string) => `<div class="card-head">${tabs}${AWAY}</div>`;
const LEGEND = '<div class="card-legend" role="tabpanel" hidden></div>';
/** The Read view's way to the last two (shared/story/read-view.ts): a pill at
 *  the card's top that shows both together, and pressed again goes back. */
const ABOUT = '<button type="button" role="tab" class="card-about" data-tab="about" aria-selected="false" title="The map\'s methods, references, credits and licence"><span class="when-shut">Map Metadata</span><span class="when-open">Back to story</span></button>';
/** A card with a chart (chart:): a third tab, Chart, its words (chart-desc:)
 *  over the chart, which the page counts and draws. On a small screen the
 *  chart sits under the card instead (chartBox). */
const tabsOf = (s: Step) => head(TABS.replace('</div>', `${s.chart ? '<button type="button" role="tab" data-tab="chart" aria-selected="false">Chart</button>' : ''}<button type="button" role="tab" data-tab="methods" aria-selected="false">Methods</button><button type="button" role="tab" data-tab="meta" aria-selected="false">Metadata</button>${ABOUT}</div>`));
/** The last tab, Metadata: the documentation's table and licence for the map's layers (filled by the page). */
const META = '<div class="card-meta" role="tabpanel" hidden></div>';
/** The tab before it, Methods: the documentation's methods for the map's layers, then their references (filled by the page). */
const METHODS = '<div class="card-meta card-methods" role="tabpanel" hidden></div>';
const chartTab = (s: Step, i: number) =>
  s.chart ? `<div class="card-chart" role="tabpanel" hidden>${s.chartDesc ? `<p class="chart-desc">${inline(s.chartDesc)}</p>` : ''}<figure class="chart in-card" data-chart="${i}"><div class="chart-body"><p class="chart-wait">Counting…</p></div></figure></div>` : '';
/** A card's line for the screen in Present mode (present:), hidden otherwise (story.css). */
export const presentLine = (s: { present?: string }) => (s.present ? `<p class="present-line">${s.present}</p>` : '');
export const AWAY = '<button type="button" class="card-away" title="Hide the story for a clear view of the map">Hide</button>';

export function renderBeats(m: StoryModel, x: Extras = {}) {
  const { steps } = m;
  /** A card's chart (chart:), below it, drawn by the page once it has
   *  counted it, with the button that shows and hides every chart. */
  const chartBox = (i: number) =>
    `<figure class="chart" data-chart="${i}">` +
    (steps[i].chartDesc ? `<p class="chart-desc">${inline(steps[i].chartDesc!)}</p>` : '') +
    '<button type="button" class="chart-toggle" aria-expanded="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M7 16V9M12 16V5M17 16v-4"></path></svg><span>Hide</span></button>' +
    '<div class="chart-body"><p class="chart-wait">Counting…</p></div></figure>';
  /** A card's references (reference:), a line to each: on a computer in small
   *  at the card's foot, over the map's key (story.css); in full from the story
   *  bar's References (Explore) or More (Read). Links open in a new tab. */
  const refsOf = (i: number) =>
    steps[i].references?.length
      ? `<div class="read-refs" data-n="${steps[i].references!.length}"><strong>${steps[i].references!.length > 1 ? 'References' : 'Reference'}</strong><ul>${steps[i].references!.map((r) => `<li title="${r.replace(/<[^>]*>/g, '').replace(/"/g, '&quot;')}">${r.replace(/<a /g, '<a target="_blank" rel="noopener" ')}</li>`).join('')}</ul></div>`
      : '';
  /** Card i's closer looks, as rows that fly the map to each. */
  const looksHtml = (s: Step, i: number) => {
    const looks = m.looksOf(i);
    return looks.length
      ? `<div class="looks"><span class="looks-head">Closer looks <span>${looks.length}</span></span>` +
          `<div class="look-list" role="group" aria-label="${attr(`Closer looks: ${s.name}`)}">` +
          looks
            .map(
              (l, k) =>
                `<button type="button" class="look-item" data-look="${k}" data-node="${attr(s.node)}" aria-pressed="false"><span class="n">${k + 1}</span><b>${esc(l.name)}</b>` +
                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg></button>' +
                // Its pinned cards, under it.
                (l.pins ?? [])
                  .map(
                    (p, j) =>
                      `<button type="button" class="look-item look-pin" data-look="${k}" data-pin="${j}" data-node="${attr(s.node)}" aria-pressed="false"><span class="n">${k + 1}.${j + 1}</span><b>${esc(p.name)}</b>` +
                      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg></button>',
                  )
                  .join(''),
            )
            .join('') +
          '</div></div>'
      : '';
  };
  return steps
    .map((s, i) => {
      const c = m.colourOf(s);
      const arc = (x.arcStops?.(s.node) ?? 0) > 0 ? `<button type="button" class="button gold small explore-arc" data-arc="${attr(s.node)}">Explore Its Arc</button>` : '';
      // Where it sits: the part, numbered, and
      // under it the chapter and section ("Chapter 3 · Section 4").
      const where = () => {
        const act = steps[s.act], n = act && act.node !== 'ROOT' ? m.parts.indexOf(act) + 1 : 0;
        const place = m.placeOf(s).split(' · ').slice(1).join(' · ');
        return `<div class="over where">${n ? `<span class="pn">${n}</span>` : ''}<span class="pname">${esc(act?.name ?? '')}</span></div>` + (place ? `<span class="place">${esc(place)}</span>` : '');
      };
      if (s.kind === 'act') {
        const icon = x.icon?.(s);
        return (
          `<article class="beat act" id="${attr(s.id)}" data-i="${i}"${audioAttr(s)} style="--c:${c}"><div class="act-words">` +
          (icon ? `<img class="act-icon" src="${attr(icon)}" alt="" width="120" height="120">` : '') +
          (s.node !== 'ROOT' ? `<span class="act-n">Part ${m.parts.indexOf(s) + 1}</span>` : '') +
          `<h2>${esc(s.name)}</h2>${presentLine(s)}${paras(s.text)}` +
          // Every story's opening and parts: the help tour, for a reader come
          // straight to a part from a link, or who's forgotten.
          '<button type="button" class="button blue small howto">Quick Start Guide</button>' +
          refsOf(i) +
          '</div></article>'
        );
      }
      if (s.kind === 'chapter') {
        const secs = steps.filter((y) => y.kind === 'section' && y.chapter === i);
        return (
          `<article class="beat chapter" id="${attr(s.id)}" data-i="${i}"${audioAttr(s)} style="--c:${c}"><div class="stack"><div class="card">` +
          tabsOf(s) +
          where() +
          `<h2>${esc(s.name)}</h2>${presentLine(s)}${paras(s.text)}${interpretBox(s)}` +
          (secs.length ? `<ol class="toc">${secs.map((y) => `<li><a href="#${attr(y.id)}">${esc(y.name)}</a></li>`).join('')}</ol>` : '') +
          (x.docHtml?.(s) ?? '') +
          looksHtml(s, i) +
          arc +
          LEGEND +
          chartTab(s, i) +
          METHODS +
          META +
          `</div>${s.chart ? chartBox(i) : ''}${refsOf(i)}</div>` +
          '</article>'
        );
      }
      if (s.kind === 'section') {
        return (
          `<article class="beat section" id="${attr(s.id)}" data-i="${i}" data-node="${attr(s.node)}"${audioAttr(s)} style="--c:${c}"><div class="stack"><div class="card">` +
          tabsOf(s) +
          where() +
          `<h3><span class="crumb">${esc(steps[s.chapter]?.name ?? '')}</span><span class="leaf">${esc(s.name)}</span></h3>${presentLine(s)}${paras(s.text)}${interpretBox(s)}` +
          (x.docHtml?.(s) ?? '') +
          looksHtml(s, i) +
          `<div class="actions">${arc}${x.connections ? `<button type="button" class="button blue small open-graph" data-node="${attr(s.node)}">Connections</button>` : ''}</div>` +
          LEGEND +
          chartTab(s, i) +
          METHODS +
          META +
          `</div>${s.chart ? chartBox(i) : ''}${refsOf(i)}</div></article>`
        );
      }
      return '';
    })
    .join('');
}

/** The line down the left: each part a stretch in its colour, its name up
 *  the side and a terminus of its own at its head (its title card), each
 *  chapter an interchange and each section a station, with
 *  tags where the page gives them. Three times over, so it wraps round as a
 *  loop: the middle copy is the one used, the others its ends coming round. */
export function renderRail(m: StoryModel, x: Extras = {}) {
  const { steps } = m;
  const loop = (copy: number) => {
    const away = copy === 1 ? '' : ' tabindex="-1"';
    const station = (cls: string, st: Step, i: number) => {
      const t = x.tags?.(st.node);
      return (
        `<a class="stn ${cls}" href="#${attr(st.id)}" data-i="${i}"${away}><span class="spur" aria-hidden="true"></span><span class="nm">${esc(st.name)}</span>` +
        (t
          ? `<span class="tags" aria-hidden="true">` +
            `<i class="press" data-tip-head="${attr(`Threats to ${st.name}`)}" data-tip="${attr(JSON.stringify(t.press))}">${t.press.length}</i>` +
            `<i class="help" data-tip-head="${attr(`Protecting ${st.name}`)}" data-tip="${attr(JSON.stringify(t.help))}">${t.help.length}</i></span>`
          : '') +
        '</a>'
      );
    };
    const bars = m.parts.map((a) => {
      const ai = steps.indexOf(a);
      const chapters = steps.flatMap((c, ci) => (c.kind === 'chapter' && c.act === ai ? [{ c, ci, secs: steps.flatMap((y, yi) => (y.kind === 'section' && y.chapter === ci ? [{ y, yi }] : [])) }] : []));
      const n = 1 + chapters.reduce((t, ch) => t + 1 + ch.secs.length, 0);
      return (
        `<div class="act-bar" data-act="${ai}" style="--c:${m.colourOf(a)};--n:${n}"><a class="act-name" href="#${attr(a.id)}" data-i="${ai}"${away}>${esc(a.name)}</a><div class="chapters">` +
        // The part's own stop, its title card, a row of its own like a chapter's.
        `<div class="ch act-row" data-ch="-1" style="--n:1">${station('act-dot', a, ai)}</div>` +
        chapters
          .map(({ c, ci, secs }) => `<div class="ch" data-ch="${ci}" style="--n:${1 + secs.length}">` + station(secs.length ? 'ch-dot forks' : 'ch-dot', c, ci) + secs.map(({ y, yi }, k) => station(k === secs.length - 1 ? 'sec last' : 'sec', y, yi)).join('') + '</div>')
          .join('') +
        '</div></div>'
      );
    });
    return `<div class="loop" data-copy="${copy}"${copy === 1 ? '' : ' aria-hidden="true"'}>${bars.join('')}</div>`;
  };
  return [0, 1, 2].map(loop).join('');
}
