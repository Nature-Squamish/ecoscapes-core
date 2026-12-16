// In short: An area drawn from a GeoJSON file kept beside the story (area:
// parks.geojson). The line is swapped for the file's outlines, written as
// area: lines are (shared/story/area.ts), before the story is read, so the
// rest of the code never knows. At build the file is read from the story's
// folder; in the director's preview, from the copy it keeps in this browser.
import { areaText, FILE_LIMITS, ringFromGeoJSON } from './geojson-ring';

/** An area: line that names a file, not corners or a boundary. */
const LINE = /^([ \t]*area:[ \t]*)([^\s;|,]+\.(?:geojson|json))[ \t]*$/gim;
export const isAreaFile = (v: string | undefined) => /^[^\s;|,]+\.(?:geojson|json)$/i.test(v?.trim() ?? '');

/** The files a story's area: lines name, each once. */
export function areaFileNames(text: string): string[] {
  return [...new Set([...text.matchAll(LINE)].map((m) => m[2]))];
}
/** The story with area: lines naming a file written to name another (`to`: old name to new). */
export function renameAreaFiles(text: string, to: Record<string, string>): string {
  return text.replace(LINE, (all, head: string, name: string) => (to[name] ? head + to[name] : all));
}
/** The story with each area: <file> line written out as the file's outlines.
 *  A file `read` can't give, or that can't be read as an outline, leaves its
 *  line as it was, for the story's reading to say so. */
export function inlineAreaFiles(text: string, read: (name: string) => string | undefined): string {
  return text.replace(LINE, (all, head: string, name: string) => {
    const raw = read(name);
    const r = raw === undefined ? null : ringFromGeoJSON(raw, FILE_LIMITS);
    return r && 'rings' in r ? head + areaText(r.rings[0], r.rings.slice(1)) : all;
  });
}

/** Where the director keeps the text of the area files it holds (the files
 *  themselves are with the photos), for the preview to read at once. */
const KEY = 'ecoscapes-director-area-files';
export function keptAreaFiles(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}
export function keepAreaFile(name: string, text: string) {
  localStorage.setItem(KEY, JSON.stringify({ ...keptAreaFiles(), [name]: text }));
}
/** Only the files the story still names are kept. */
export function tidyAreaFiles(story: string[]) {
  const now = keptAreaFiles(), names = new Set(story.flatMap(areaFileNames));
  const left = Object.fromEntries(Object.entries(now).filter(([n]) => names.has(n)));
  if (Object.keys(left).length !== Object.keys(now).length) localStorage.setItem(KEY, JSON.stringify(left));
}
