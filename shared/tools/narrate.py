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

The Story Director (npm run dev) uses one more: --json says how each card's
clip stands. --folder says where the clips are, when the story given is a copy.

Each part, chapter and section is read: its title, then its paragraphs. The
welcome card ({#ROOT}), the closing ({#END}) and closer looks (####) aren't.
Clips go in the story's folder as narration-<card>.<ext>, and each card gets
an "audio:" line pointing to its clip. A card whose audio: line names a
recording this tool didn't make (the Director's, or your own) is left as it
is, and so are its cues: (--force makes a clip instead, unless it has a .vtt;
--cues times it).
A title used twice gets a clip each.

narration.json, beside the story, keeps a fingerprint of the words each clip
was made from, so editing a card's words marks its clip out of date. --check
exits 1 when any clip is missing or out of date.

The default voice is macOS `say`, good enough for drafts. --cmd runs any
other voice: {text} is the words, {text_file} a file holding them, {out}
the clip to write.

A recording made elsewhere can come with its captions: a WebVTT file of the
same name beside it (intro.mp3, intro.vtt), which the site reads for itself, a sentence an entry. Its words and
times become the card's narration: and cues: lines, and no clip is made for it.

--tour reads a help tour's stops instead: each stop's title, then its `say`
(or its words). Its clips go in public/media/help/ as <kind>-<n>.m4a, n the
stop's place in the tour from 1.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import shlex
import shutil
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
            card = {'level': len(m.group(1)), 'title': m.group(2).strip(), 'id': m.group(3), 'line': i, 'words': [], 'audio': None, 'narration': '', 'cues': None}
            out.append(card)
            continue
        if card is None:
            continue
        if line.startswith('audio:'):
            card['audio'] = i
        elif line.startswith('narration:'):
            card['narration'] = line[len('narration:'):].strip()
        elif line.startswith('cues:'):
            card['cues'] = i
        elif KEY.match(line):
            continue
        elif line.strip():
            card['words'].append(line.strip())
        elif card['words'] and card['words'][-1] != '':
            card['words'].append('')
    return out


def sentences(text: str) -> list[str]:
    return [s for s in re.split(r'(?<=[.!?])\s+', text.strip()) if s]


def parts(card: dict) -> tuple[str, list[str]]:
    """What's said first without a caption (the title), and the caption sentences
    (as the page splits them: shared/story/read-view.ts)."""
    if card['narration']:
        return '', sentences(spoken(card['narration']))
    paras = ' '.join(w if w else '\n' for w in card['words']).split('\n')
    return spoken(card['title']), [s for p in paras if p.strip() for s in sentences(spoken(p))]


def cue_times(clip: Path, lead: str, said: list[str]) -> list[float] | None:
    """When each caption sentence starts: guessed by length, then moved to the
    nearest pause in the clip."""
    if not said or not shutil.which('ffmpeg'):
        return None
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(clip), '-af', 'silencedetect=noise=-35dB:d=0.18', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', log)
    if not m:
        return None
    total = int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])
    pauses = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', log)]
    # The quiet before the first word isn't a pause between sentences.
    if re.search(r'silence_start: (0(\.0\d*)?|-[\d.]+)\s', log):
        pauses = pauses[1:]
    chars = len(lead) + sum(map(len, said))
    cues, at, last = [], len(lead), 0.0
    for n, s in enumerate(said):
        guess = total * at / chars
        at += len(s)
        if n == 0 and not lead:
            cues.append(0.0)
            continue
        near = [p for p in pauses if last < p < total - 0.3 and abs(p - guess) < 2.0]
        t = min(near, key=lambda p: abs(p - guess)) if near else max(guess, last)
        cues.append(round(t, 2))
        last = t
    return cues


STAMP = r'(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})'
TIMING = re.compile(rf'\s*{STAMP}\s*-->\s*{STAMP}')


def read_vtt(path: Path) -> tuple[list[str], list[float]]:
    """A subtitle file's words as the page shows them, a sentence a caption, and
    when each starts. An entry may hold part of a sentence, or several."""
    entries = []
    for block in re.split(r'\n[ \t]*\n', path.read_text(encoding='utf-8-sig').replace('\r\n', '\n')):
        rows = block.strip().split('\n')
        for i, row in enumerate(rows):
            m = TIMING.match(row)
            if not m:
                continue
            start, end = (int(m[k] or 0) * 3600 + int(m[k + 1]) * 60 + int(m[k + 2]) + float('0.' + m[k + 3]) for k in (1, 5))
            text = spoken(html.unescape(re.sub(r'</?[^<>]+>', '', ' '.join(rows[i + 1:]))))
            if text:
                entries.append((start, end, text))
            break
    said: list[str] = []
    starts: list[float] = []
    held, since = '', 0.0
    for n, (start, end, text) in enumerate(entries):
        if not held:
            since = start
        held = f'{held} {text}'.strip()
        if held[-1] not in '.!?':
            # Part of a sentence runs on; a line of its own (a heading), with
            # a pause and then a capital, is given its full stop.
            after = entries[n + 1] if n < len(entries) - 1 else None
            if after and (after[0] - end <= 0.4 or after[2][0].islower()):
                continue
            held += '.'
        # Several sentences in one: its time shared out by their lengths.
        found = sentences(held)
        total, at = sum(map(len, found)), 0
        for one in found:
            said.append(one)
            starts.append(round(since + (end - since) * at / total, 2))
            at += len(one)
        held = ''
    return said, starts


def vtt_beside(card: dict, lines: list[str], folder: Path) -> tuple[str, Path] | None:
    """The card's clip and the subtitle file of the same name, where there are
    both: the clip its audio: line names, or else one named for the card."""
    if card['audio'] is not None:
        names = [lines[card['audio']].split(':', 1)[1].strip()]
    else:
        bases = ([slug(f'{card["title"]} {card["id"]}')] if card['id'] else []) + [slug(card['title'])]
        names = [f'narration-{b}{e}' for b in bases for e in ('.mp3', '.m4a', '.ogg', '.opus', '.wav')]
    for name in names:
        path = (folder / name).with_suffix('.vtt')
        if path.is_file() and (folder / name).is_file():
            return name, path
    return None


def set_key(lines: list[str], card: dict, key: str, value: str) -> None:
    """A card's `key:` line, rewritten, or put under its audio: line."""
    for i in range(card['line'] + 1, len(lines)):
        if HEADING.match(lines[i]):
            break
        if lines[i].startswith(f'{key}:'):
            lines[i] = f'{key}: {value}'
            return
    lines.insert(card['audio'] + 1, f'{key}: {value}')


def script(card: dict) -> str:
    if card['narration']:
        return spoken(card['narration'])
    paras = ' '.join(w if w else '\n' for w in card['words']).split('\n')
    body = ' '.join(spoken(p) for p in paras if p.strip())
    title = spoken(card['title'])
    return f'{title}. {body}'.strip() if body else f'{title}.'


def fingerprint(text: str) -> str:
    return hashlib.sha1(text.encode()).hexdigest()[:12]


def clip_line(card: dict, lines: list[str]) -> str:
    return '' if card['audio'] is None else lines[card['audio']].split(':', 1)[1].strip()


def made_here(record: dict, name: str) -> dict | None:
    """The record of a clip this tool made by that name. A recording put there
    by hand has none, or one saying so."""
    return next((r for r in record['cards'].values() if r.get('file') == name and r.get('voice') != 'made by hand'), None)


def status(card: dict, lines: list[str], folder: Path, record: dict) -> dict:
    """How a card's clip stands: none, missing (named but not there), ok,
    changed (the words have, since), recording (with its captions beside it),
    own (a clip this tool didn't make) or elsewhere (a full address)."""
    name = clip_line(card, lines)
    out = {'line': card['line'], 'title': card['title'], 'clip': name}
    if '/' in name:
        return {**out, 'state': 'elsewhere'}
    found = vtt_beside(card, lines, folder)
    if found:
        said, starts = read_vtt(found[1])
        return {**out, 'clip': found[0], 'state': 'recording', 'captions': found[1].name, 'said': ' '.join(said), 'cues': starts}
    if not name:
        return {**out, 'state': 'none'}
    if not (folder / name).is_file():
        return {**out, 'state': 'missing'}
    had = made_here(record, name)
    if not had:
        return {**out, 'state': 'own'}
    return {**out, 'state': 'ok' if had.get('words') == fingerprint(script(card)) else 'changed'}


def clip_keys(found: list[dict]) -> dict[int, str]:
    """The name each card's clip goes by, by its place in the story: its
    title's. A title used again adds its {#id}, or a number, so that two cards
    never share a clip; the first keeps the plain name."""
    titles = {slug(c['title']) for c in found}
    keys: dict[int, str] = {}
    for i, c in enumerate(found):
        if c['id'] in ('ROOT', 'END'):
            continue
        key = slug(c['title'])
        if key in keys.values():
            base = slug(f'{c["title"]} {c["id"]}') if c['id'] else key
            key, n = base, 2
            while key in keys.values() or key in titles:
                key, n = f'{base}-{n}', n + 1
        keys[i] = key
    return keys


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
    ap.add_argument('--tour', default='', help="a help tour's stops to narrate instead (map, story or read)")
    ap.add_argument('--check', action='store_true', help='only list clips that are missing or out of date')
    ap.add_argument('--force', action='store_true', help='make every clip again')
    ap.add_argument('--cues', action='store_true', help="only time the captions to the clips there (your own too); make none")
    ap.add_argument('--voice', default='', help='macOS voice for say (say -v ?); with --cmd, the name to record it under')
    ap.add_argument('--rate', type=int, default=175, help='words a minute for say')
    ap.add_argument('--cmd', default='', help='another voice: a command with {text}, {text_file} and {out}')
    ap.add_argument('--ext', default='', help='the clip type --cmd writes (default m4a for say, wav for --cmd)')
    ap.add_argument('--folder', type=Path, help="where the clips are, if not beside the story")
    ap.add_argument('--json', action='store_true', help="say how each card's clip stands, for the Director")
    args = ap.parse_args()

    ext = args.ext or ('wav' if args.cmd else 'm4a')
    if args.tour:
        return tour(args, ext)
    if not args.story:
        ap.error('name a story, or --tour')
    story: Path = args.story.resolve()
    folder = args.folder.resolve() if args.folder else story.parent
    voice = (args.voice or 'custom') if args.cmd else f'say {args.voice}'.strip()  # never the command: it may hold a home path
    record_path = folder / 'narration.json'
    record = json.loads(record_path.read_text()) if record_path.exists() else {'cards': {}}

    lines = story.read_text().split('\n')
    spoken_cards = [c for c in cards(lines) if c['id'] not in ('ROOT', 'END')]
    if args.json:
        # The title card too: its recording is the welcome's.
        print(json.dumps([status(c, lines, folder, record) for c in cards(lines) if c['id'] != 'END'], ensure_ascii=False))
        return 0
    todo, stale = [], []
    keys = clip_keys(cards(lines))
    # A recording with a subtitle file beside it (the same name, .vtt) has its
    # words and timings from there. From the bottom up, so line numbers hold.
    subtitled = set()  # by place in the story: adding lines doesn't move that
    for i, c in reversed(list(enumerate(cards(lines)))):
        found = vtt_beside(c, lines, folder)
        if not found or c['id'] in ('ROOT', 'END'):
            continue
        clip, path = found
        said, starts = read_vtt(path)
        if not said:
            print(f'  {c["title"]}: no captions found in {path.name}')
            continue
        before = lines[:]
        if c['audio'] is None:
            lines.insert(c['line'] + 1, f'audio: {clip}')
            c['audio'] = c['line'] + 1
        set_key(lines, c, 'cues', ' '.join(f'{t:g}' for t in starts))
        set_key(lines, c, 'narration', ' '.join(said))
        key = keys[i]
        subtitled.add(i)
        record['cards'][key] = {'file': clip,
                                'words': hashlib.sha1(spoken(' '.join(said)).encode()).hexdigest()[:12], 'voice': 'made by hand'}
        if lines != before:
            if args.check:
                stale.append((c['title'], f'{path.name} not taken in yet'))
            else:
                print(f'  {c["title"]}: captions from {path.name}')
    left = 0  # recordings from elsewhere, not ours to replace
    for i, c in enumerate(cards(lines)):
        if c['id'] in ('ROOT', 'END'):
            continue
        if i in subtitled or (not args.force and status(c, lines, folder, record)['state'] in ('own', 'elsewhere', 'recording')):
            left += 1
            continue
        text = script(c)
        key = keys[i]
        fp = fingerprint(text)
        had = record['cards'].get(key, {})
        clip = had.get('file') or f'narration-{key}.{ext}'
        missing = not (folder / clip).exists()
        changed = had.get('words') != fp
        if not args.cues and (missing or changed or args.force):
            stale.append((c['title'], 'no clip yet' if missing else 'words changed' if changed else 'remade'))
            todo.append((c, key, text, fp))

    alone = f'{left} card(s) with a recording from elsewhere left alone.'
    if args.check:
        for title, why in stale:
            print(f'  {title}: {why}')
        if left and not args.cues:
            print(alone)
        print(f'{len(stale)} clip(s) to make' if stale else 'Every other card has an up-to-date clip.' if left else 'Every card has an up-to-date clip.')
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
    # Clips timed: ours, and any other with no cues: yet (--cues times them
    # all again). The file is read again, its lines having moved.
    for i, c in sorted(enumerate(cards(lines)), key=lambda x: -x[1]['line']):
        if c['audio'] is None or i in subtitled:
            continue
        name = clip_line(c, lines)
        if c['cues'] is not None and not args.cues and not made_here(record, name):
            continue
        clip = folder / name
        times = cue_times(clip, *parts(c)) if clip.exists() else None
        if not times:
            continue
        line = 'cues: ' + ' '.join(f'{t:g}' for t in times)
        if c['cues'] is not None:
            lines[c['cues']] = line
        else:
            lines.insert(c['audio'] + 1, line)
    story.write_text('\n'.join(lines))
    record_path.write_text(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
    if args.cues:
        print('Captions timed to the clips.' if shutil.which('ffmpeg') else 'Timing needs ffmpeg (brew install ffmpeg).')
    else:
        if left:
            print(alone + ' (--force makes clips for them instead, except any with a .vtt.)')
        print(f'{len(todo)} clip(s) made.' if todo else 'Nothing to make.' if left else 'Nothing to do: every clip is up to date.')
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
    voice = (args.voice or 'custom') if args.cmd else f'say {args.voice}'.strip()  # never the command: it may hold a home path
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
