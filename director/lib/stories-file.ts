// In short: Reads a portal's stories.md (the stories page's groups, and the
// stories in each) for the Story Director's Stories page box, and writes it
// back with its notes (<!-- -->) where they were. The page itself is read by
// shared/lib/catalogue.ts, whose rules these are.

export type Group = { title: string; words: string; /** Each story by its file name. */ stories: string[]; /** Its notes, kept as written. */ notes: string[] };
export type StoriesFile = { title: string; lede: string; groups: Group[]; /** The top of the file as written, notes and all. */ head: string };

const NOTE = /<!--[\s\S]*?-->/g, HELD = /\0(\d+)\0/g;
const slugOf = (line: string) => line.trim().replace(/^[-*]\s+/, '').replace(/[#?].*$/, '').replace(/\/+$/, '').split('/').pop() ?? '';
const isStory = (l: string) => /^\s*[-*]\s+\S/.test(l);
const tidy = (t: string) => t.replace(/\n{3,}/g, '\n\n').trim();

export function readStoriesFile(text: string): StoriesFile {
  // Notes held aside, so a heading or a list inside one isn't read as the page's.
  const notes: string[] = [];
  const [head, ...blocks] = text.replace(/\r\n/g, '\n').replace(NOTE, (n) => `\0${notes.push(n) - 1}\0`).split(/^## /m);
  const back = (t: string) => t.replace(HELD, (_, n) => notes[Number(n)]);
  const top = head.replace(HELD, '').split('\n');
  return {
    title: top.find((l) => l.startsWith('# '))?.slice(2).trim() ?? '',
    lede: tidy(top.filter((l) => !l.startsWith('# ')).join('\n')),
    head: back(head),
    groups: blocks.map((b) => {
      const [name, ...lines] = b.split('\n');
      return {
        title: name.replace(HELD, '').trim(),
        words: tidy(lines.filter((l) => !isStory(l)).join('\n').replace(HELD, '')),
        stories: lines.filter(isStory).map((l) => slugOf(l.replace(HELD, ''))),
        notes: [...b.matchAll(HELD)].map((m) => notes[Number(m[1])]),
      };
    }),
  };
}

export function writeStoriesFile(f: StoriesFile): string {
  // The notes above the title stay above it, the others go under its words.
  const at = f.head.replace(NOTE, (n) => n.replace(/[^\n]/g, ' ')).search(/^# /m);
  const above = at < 0 ? f.head.match(NOTE) ?? [] : f.head.slice(0, at).match(NOTE) ?? [];
  const below = at < 0 ? [] : f.head.slice(at).match(NOTE) ?? [];
  const top = [[...above, `# ${f.title.trim() || 'Stories'}`].join('\n'), f.lede.trim(), ...below];
  const groups = f.groups.map((g) => [`## ${g.title.trim()}`, g.words.trim(), ...g.notes, ...g.stories.map((s) => `- /story/${s}/`)].filter(Boolean).join('\n'));
  return `${[...top, ...groups].filter(Boolean).join('\n\n')}\n`;
}
