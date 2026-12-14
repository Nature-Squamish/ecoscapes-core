#!/usr/bin/env python3
# In short: The narration tool. Reads a story (or a help tour) aloud, a clip a
# card, from its own words, and keeps track of which clips are out of date.
"""Narrate a story: one sound file per card, read from the card's own words.

    npm run narrate -- path/to/story.md              make clips that are missing or out of date
    npm run narrate -- path/to/story.md --check      list cards whose clip is missing or out of date
    npm run narrate -- path/to/story.md --force      make every clip again
    npm run narrate -- path/to/story.md --voice Ava  a different macOS voice
    npm run narrate -- path/to/story.md --cmd "kokoro-tts {text_file} {out}" --ext wav
    npm run narrate -- --tour map                     the Map's audio tour (shared/lib/help-stops.mjs)

Each part, chapter and section is read: its title, then its paragraphs. The
welcome card ({#ROOT}), the closing ({#END}) and closer looks (####) aren't.
Clips go in the story's folder as narration-<card>.<ext>, and each card gets
an "audio:" line pointing to its clip.

narration.json, beside the story, keeps a fingerprint of the words each clip
was made from, so editing a card's words marks its clip out of date. --check
exits 1 when any clip is missing or out of date.

The default voice is macOS `say`, good enough for drafts. --cmd runs any
other voice: {text} is the words, {text_file} a file holding them, {out}
the clip to write.

--tour reads a help tour's stops instead: each stop's title, then its `say`
(or its words). Its clips go in public/media/help/ as <kind>-<n>.m4a, n the
stop's place in the tour from 1.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shlex
import subprocess
import sys
import tempfile
from pathlib import Path

HEADING = re.compile(r'^(#{1,4}) (.+?)(?:\s*\{#([A-Za-z0-9_-]+)\})?\s*$')
KEY = re.compile(r'^[a-z][a-z-]*:\s')


def slug(title: str) -> str:
    s = re.sub(r"[’'`]", '', title.lower())
    s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return s or 'card'


def spoken(text: str) -> str:
    """Markdown into plain words to read aloud."""
    text = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', text)   # links: their words
    text = re.sub(r'<([^<>]+)>', r'\1', text)               # legend tags: the colour's name
    text = re.sub(r'[*_`]', '', text)
    return re.sub(r'\s+', ' ', text).strip()


def cards(lines: list[str]) -> list[dict]:
    """The story's cards: level, title, id, the line its heading is on, and its words."""
    out: list[dict] = []
    card = None
    in_comment = False
    for i, line in enumerate(lines):
        if in_comment:
            in_comment = '-->' not in line
            continue
        if line.lstrip().startswith('<!--'):
            in_comment = '-->' not in line
            continue
        m = HEADING.match(line)
        if m:
            card = {'level': len(m.group(1)), 'title': m.group(2).strip(), 'id': m.group(3), 'line': i, 'words': [], 'audio': None}
            out.append(card)
            continue
        if card is None:
            continue
        if line.startswith('audio:'):
            card['audio'] = i
        elif KEY.match(line):
            continue
        elif line.strip():
            card['words'].append(line.strip())
        elif card['words'] and card['words'][-1] != '':
            card['words'].append('')
    return out


def script(card: dict) -> str:
    paras = ' '.join(w if w else '\n' for w in card['words']).split('\n')
    body = ' '.join(spoken(p) for p in paras if p.strip())
    title = spoken(card['title'])
    return f'{title}. {body}'.strip() if body else f'{title}.'


def make(text: str, out: Path, args) -> None:
    with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False) as f:
        f.write(text)
        text_file = f.name
    if args.cmd:
        cmd = args.cmd.format(text=shlex.quote(text), text_file=shlex.quote(text_file), out=shlex.quote(str(out)))
        subprocess.run(cmd, shell=True, check=True)
    else:
        voice = ['-v', args.voice] if args.voice else []
        subprocess.run(['say', *voice, '-r', str(args.rate), '-o', str(out),
                        '--file-format=m4af', '--data-format=aac', '-f', text_file], check=True)
    Path(text_file).unlink(missing_ok=True)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('story', type=Path, nargs='?')
    ap.add_argument('--tour', default='', help="a help tour's stops to narrate instead (map or story)")
    ap.add_argument('--check', action='store_true', help='only list clips that are missing or out of date')
    ap.add_argument('--force', action='store_true', help='make every clip again')
    ap.add_argument('--voice', default='', help='macOS voice for say (say -v ?)')
    ap.add_argument('--rate', type=int, default=175, help='words a minute for say')
    ap.add_argument('--cmd', default='', help='another voice: a command with {text}, {text_file} and {out}')
    ap.add_argument('--ext', default='', help='the clip type --cmd writes (default m4a for say, wav for --cmd)')
    args = ap.parse_args()

    ext = args.ext or ('wav' if args.cmd else 'm4a')
    if args.tour:
        return tour(args, ext)
    if not args.story:
        ap.error('name a story, or --tour')
    story: Path = args.story.resolve()
    folder = story.parent
    voice = 'custom' if args.cmd else f'say {args.voice}'.strip()  # never the command: it may hold a home path
    record_path = folder / 'narration.json'
    record = json.loads(record_path.read_text()) if record_path.exists() else {'cards': {}}

    lines = story.read_text().split('\n')
    todo, stale = [], []
    for c in cards(lines):
        if c['level'] == 4 or c['id'] in ('ROOT', 'END'):
            continue
        text = script(c)
        key = slug(c['title'])
        fp = hashlib.sha1(text.encode()).hexdigest()[:12]
        had = record['cards'].get(key, {})
        clip = had.get('file') or f'narration-{key}.{ext}'
        missing = not (folder / clip).exists()
        changed = had.get('words') != fp
        if missing or changed or args.force:
            stale.append((c['title'], 'no clip yet' if missing else 'words changed' if changed else 'remade'))
            todo.append((c, key, text, fp))

    if args.check:
        for title, why in stale:
            print(f'  {title}: {why}')
        print(f'{len(stale)} clip(s) to make' if stale else 'Every card has an up-to-date clip.')
        return 1 if stale else 0

    # Make the clips, newest last so line numbers stay right when lines are added.
    for c, key, text, fp in todo:
        clip = f'narration-{key}.{ext}'
        print(f'  {c["title"]}')
        make(text, folder / clip, args)
        record['cards'][key] = {'file': clip, 'words': fp, 'voice': voice}
    for c, key, text, fp in sorted(todo, key=lambda t: -t[0]['line']):
        audio = f'audio: {record["cards"][key]["file"]}'
        if c['audio'] is not None:
            lines[c['audio']] = audio
        else:
            lines.insert(c['line'] + 1, audio)
    story.write_text('\n'.join(lines))
    record_path.write_text(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
    print(f'{len(todo)} clip(s) made.' if todo else 'Nothing to do: every clip is up to date.')
    return 0


def tour(args, ext: str) -> int:
    """A help tour's clips: each stop's title and its say (or words)."""
    core = Path(__file__).resolve().parents[2]
    js = "import('./shared/lib/help-stops.mjs').then((m) => console.log(JSON.stringify(m.HELP[process.argv[1]] ?? null)))"
    stops = json.loads(subprocess.run(['node', '-e', js, args.tour], cwd=core, capture_output=True, text=True, check=True).stdout)
    if not stops:
        print(f'No help tour called {args.tour}.')
        return 1
    folder = core / 'public' / 'media' / 'help'
    folder.mkdir(parents=True, exist_ok=True)
    record_path = folder / 'narration.json'
    record = json.loads(record_path.read_text()) if record_path.exists() else {'cards': {}}
    voice = 'custom' if args.cmd else f'say {args.voice}'.strip()  # never the command: it may hold a home path
    made = stale = 0
    for n, s in enumerate(stops, 1):
        words = s.get('say') or re.sub(r'<[^>]+>', ' ', s['words'])
        text = f"{spoken(s['title'])}. {spoken(words)}"
        key = f'{args.tour}-{n}'
        fp = hashlib.sha1(text.encode()).hexdigest()[:12]
        clip = f'{key}.{ext}'
        if (folder / clip).exists() and record['cards'].get(key, {}).get('words') == fp and not args.force:
            continue
        stale += 1
        if args.check:
            print(f"  {s['title']}: {'no clip yet' if not (folder / clip).exists() else 'words changed'}")
            continue
        print(f"  {s['title']}")
        make(text, folder / clip, args)
        record['cards'][key] = {'file': clip, 'words': fp, 'voice': voice}
        made += 1
    if args.check:
        print(f'{stale} clip(s) to make' if stale else 'Every stop has an up-to-date clip.')
        return 1 if stale else 0
    record_path.write_text(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
    print(f'{made} clip(s) made.' if made else 'Nothing to do: every clip is up to date.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
