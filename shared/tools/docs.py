#!/usr/bin/env python3
# In short: The documentation's own checks (npm run check:docs): links, commands,
# the list of files, and nothing personal committed. Writes docs/FILES.md.
"""
  npm run check:docs                  # everything below; exits 1 if anything needs fixing
  npm run docs:files                  # write docs/FILES.md
  python3 shared/tools/docs.py private <folder>...   # only the personal check, on another repo

What's checked:

  links      every relative link in a .md file goes to a file that's there, and
             its #heading is in it
  commands   every `npm run ...` and `npm run layer -- ...` the docs name exists,
             and every npm command is in docs/COMMANDS.md
  paths      every file of the core's the docs name in `code` is there
  files      every code file starts with a line saying what it is ("In short:"),
             and docs/FILES.md is what those lines say
  private    no email addresses, home folders or keys in any committed file, nor
             any word on your own list, ~/.config/ecoscapes/private-words.txt
             (a word a line; kept off the repo, as it's a list of names). Looks
             inside pictures and Office files too.
"""
import io
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORDS = Path.home() / ".config/ecoscapes/private-words.txt"
CODE = (".ts", ".mjs", ".js", ".py", ".astro", ".sh")
FILES_MD = ROOT / "docs/FILES.md"


def tracked(repo):
    out = subprocess.run(["git", "ls-files", "-z"], cwd=repo, capture_output=True, text=True, check=True).stdout
    return [f for f in out.split("\0") if f and (repo / f).exists()]


# ---- The list of files ---------------------------------------------------------

def in_short(path):
    """The sentence at the top of a code file that says what it is."""
    lines = path.read_text(encoding="utf-8").split("\n")[:14]
    for i, l in enumerate(lines):
        m = re.match(r"\s*(//|#|/\*+|\*|\"\"\")\s*[Ii]n short:\s*(.*)", l)
        if not m:
            continue
        mark, words = m.group(1), [m.group(2)]
        for x in lines[i + 1:]:
            y = re.match(r"\s*(\S.*)" if mark == '"""' else rf"\s*{re.escape(mark)}\s+(\S.*)", x)
            if not y:
                break
            words.append(y.group(1))
        text = " ".join(words).strip()
        stop = re.search(r"[.!?](?=\s+[A-Z/`]|$)", text)
        return text[: stop.end()] if stop else text
    return None


GROUPS = [("src", "Web addresses", "One short file for each, loading its part's page. Square brackets mean a module that can be off."),
          ("map", "The Map", ""), ("portal", "Home, and the page every story is told by", ""), ("director", "The Story Director", ""),
          ("site", "The site add-on (a story's 360° photo and photo sharing)", ""), ("ecoprofile", "EcoProfiles", ""), ("ecoplan", "EcoPLAN, the Data Sandbox", ""),
          ("shared", "Shared by more than one part", ""), ("public", "Served as it is", ""), ("", "At the top", "")]


def files_md():
    def cell(t):
        """Safe in a table: a <word> outside `code` would be read as HTML."""
        return "`".join(x if i % 2 else x.replace("<", "&lt;") for i, x in enumerate(t.split("`"))).replace("|", "\\|")

    files = [f for f in tracked(ROOT) if f.endswith(CODE) and not f.startswith("portals/")]
    out = ["# Every file, and what it does", "",
           "Written by `npm run docs:files`, from the line at the top of each file. Don't edit",
           "it: change the line in the file. How the parts fit together is",
           "[ARCHITECTURE.md](ARCHITECTURE.md).", ""]
    done = set()
    for top, title, note in GROUPS:
        mine = sorted(f for f in files if f not in done and (f.startswith(top + "/") if top else True))
        done |= set(mine)
        if not mine:
            continue
        out += [f"## {title}" + (f" (`{top}/`)" if top else ""), ""] + ([note, ""] if note else []) + ["| File | What it does |", "| --- | --- |"]
        out += [f"| `{f}` | {cell(in_short(ROOT / f) or '')} |" for f in mine] + [""]
    portal = json.loads((ROOT / "shared/portal-files.json").read_text())["files"]
    out += ["## A portal's files", "", "In a portal's own repo, `<portal>/`. From `shared/portal-files.json`.", "", "| File | Needed by | What it is |", "| --- | --- | --- |"]
    out += [f"| `{f}` | {'every portal' if v['need'] == 'required' else v['need']} | {cell(v['what'])} |" for f, v in portal.items()]
    return "\n".join(out) + "\n"


# ---- The checks ----------------------------------------------------------------

def anchor(h):
    h = re.sub(r"`|\*|\[([^\]]*)\]\([^)]*\)", lambda m: m.group(1) or "", h.strip().lower())
    return re.sub(r"[^\w\- ]", "", h).replace(" ", "-")


def check_links(files):
    for f in files:
        text = re.sub(r"```.*?```", "", (ROOT / f).read_text(encoding="utf-8"), flags=re.S)
        for m in re.finditer(r"\]\(([^)\s]+)\)", text):
            link, _, frag = m.group(1).partition("#")
            if re.match(r"[a-z]+:", link):
                continue
            to = (ROOT / f).parent / link if link else ROOT / f
            if not to.exists():
                yield f"{f}: the link to {link} goes nowhere"
            elif frag and to.suffix == ".md":
                body = re.sub(r"```.*?```", "", to.read_text(encoding="utf-8"), flags=re.S)
                if frag not in {anchor(h) for h in re.findall(r"^#+\s+(.*)$", body, re.M)}:
                    yield f"{f}: {link or 'this file'} has no heading #{frag}"


def check_commands(files):
    scripts = set(json.loads((ROOT / "package.json").read_text())["scripts"])
    steps = set(re.findall(r'add_parser\("([\w-]+)"', (ROOT / "shared/tools/layer.py").read_text()))
    for f in files:
        text = (ROOT / f).read_text(encoding="utf-8")
        for s in sorted(set(re.findall(r"npm run (?:-s )?([a-z][\w:-]*)", text)) - scripts):
            yield f"{f}: there's no command npm run {s}"
        for s in sorted(set(re.findall(r"(?:npm run layer -- |layer\.py )([a-z]+)\b", text)) - steps):
            yield f"{f}: npm run layer has no step {s}"
    listed = (ROOT / "docs/COMMANDS.md").read_text()
    for s in sorted(scripts):
        if f"npm run {s}" not in listed:
            yield f"docs/COMMANDS.md: npm run {s} isn't in it"


def check_paths(files):
    have = set(tracked(ROOT))
    tops = {f.split("/")[0] for f in have if "/" in f}
    for f in files:
        if f.endswith("FILES.md"):
            continue
        for p in sorted(set(re.findall(r"`([\w.\[\]-]+/[\w./\[\]-]+\.(?:ts|mjs|js|py|astro|sh|json|md))`", (ROOT / f).read_text(encoding="utf-8")))):
            if p.split("/")[0] in tops and p not in have and not p.startswith(("story/", "portal/", "media/")) and not p.endswith("/site.md") and not (ROOT / f).parent.joinpath(p).exists():
                yield f"{f}: there's no file {p}"


def check_files():
    for f in tracked(ROOT):
        if f.endswith(CODE) and not f.startswith("portals/") and not in_short(ROOT / f):
            yield f"{f}: say what it is at the top (In short: ...)"
    if not FILES_MD.exists() or FILES_MD.read_text() != files_md():
        yield "docs/FILES.md is out of date: npm run docs:files"


EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
FINE = re.compile(r"(@example\.(org|com)|@users\.noreply\.github\.com|^git@github\.com)$|^git@", re.I)
PATTERNS = [(re.compile(r"/Users/(?!you\b|<)[A-Za-z][\w.-]+|GoogleDrive-[\w.@-]+"), "someone's folder"),
            (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bAKIA[0-9A-Z]{16}\b|\bsk-[A-Za-z0-9_-]{24,}"), "a key")]


def parts(path):
    """A file's contents to look through: its own, and what's zipped inside an Office file."""
    data = path.read_bytes()
    yield "", data
    if path.suffix in (".docx", ".xlsx", ".pptx"):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for n in z.namelist():
                yield f" ({n})", z.read(n)


def check_private(repo):
    words = [w.strip() for w in WORDS.read_text().split("\n") if w.strip() and not w.startswith("#")] if WORDS.exists() else []
    named = re.compile("|".join(rf"(?<![A-Za-z]){re.escape(w)}(?![A-Za-z])" for w in words), re.I) if words else None
    for f in tracked(repo):
        if f in ("package-lock.json",):
            continue
        for where, data in parts(repo / f):
            binary = b"\0" in data[:4096]
            # Words only in a picture's own details, at its start and end: in its
            # pixels a short word turns up by chance.
            text = (data[:65536] + b"\n" + data[-65536:] if binary else data).decode("latin-1" if binary else "utf-8", "replace")
            found = []
            if not binary:
                found += [(m.group(0), "an email address") for m in EMAIL.finditer(text) if not FINE.search(m.group(0))]
                found += [(m.group(0), what) for rx, what in PATTERNS for m in rx.finditer(text)]
            if named:
                long = [m.group(0) for m in named.finditer(text) if not binary or len(m.group(0)) >= 6 or re.search(rb"(creator|artist|author)[^\0]{0,200}" + re.escape(m.group(0).encode("latin-1", "ignore")), data, re.I | re.S)]
                found += [(w, "on your private list") for w in long]
            for w, what in sorted(set(found)):
                yield f"{f}{where}: {w} ({what})"


def main(args):
    if args[:1] == ["files"]:
        FILES_MD.write_text(files_md())
        return print(f"  wrote docs/FILES.md")
    if args[:1] == ["private"]:
        bad = [f"{r}: {x}" for r in args[1:] for x in check_private(Path(r).resolve())]
    else:
        md = [f for f in tracked(ROOT) if f.endswith(".md") and not f.startswith(("portals/", "CHANGELOG"))]
        bad = [x for c in (check_links(md), check_commands(md), check_paths(md), check_files(), check_private(ROOT)) for x in c]
    for x in bad:
        print(f"  FAIL  {x}")
    if bad:
        sys.exit(f"\n  {len(bad)} to fix in the documentation or what's committed.")
    print("  ok    nothing personal committed" if args[:1] == ["private"] else "  ok    the documentation agrees with the code, and nothing personal is committed")
    if not WORDS.exists():
        print(f"        (no list of private words on this machine: {WORDS})")


if __name__ == "__main__":
    main(sys.argv[1:])
