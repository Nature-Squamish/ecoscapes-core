# In short: Which portal the Python tools work on and what its settings say; `npm run portal -- check` says what a portal has and lacks.
"""Which portal the tools work on: PORTAL_DIR in the env, else Nature
Squamish's. The same rule as shared/portal-dir.mjs.

Run as a command, it checks a portal folder against the list of what a portal
can have (shared/portal-files.json):

  npm run portal -- check                      # the portal PORTAL_DIR names
  npm run portal -- check ../portal-biosphere  # any other folder

It says what the folder has, what it lacks, what of it can't be read, and so
which parts of the site it will have. Exits 1 if anything required is missing
or broken.
"""
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PORTAL = (ROOT / os.environ.get("PORTAL_DIR", "portals/example")).resolve()

# What each need is called on the check's list.
NEEDS = {
    "required": "every portal",
    "map": "the Map",
    "home": "Home",
    "connections": "the web of connections",
    "stories": "Stories",
    "ecoprofile": "EcoProfiles (the area report)",
    "sandbox": "the Data Sandbox",
}
# What portal.md must say (the `portal` collection in src/content.config.ts).
PORTAL_MD_KEYS = ["title", "bounds", "limit", "basemap", "intro", "bear"]


def settings(portal: Path = PORTAL) -> dict:
    """portal.md's settings, the YAML between its --- lines ({} if none)."""
    import yaml
    try:
        text = (portal / "portal.md").read_text(encoding="utf-8")
    except OSError:
        return {}
    m = re.match(r"^---\r?\n(.*?)\r?\n---", text, re.S)
    return (yaml.safe_load(m.group(1)) or {}) if m else {}


# Where each data source is on this machine, by the name portal.md's data:
# source: gives it. Kept out of the repo: a path names whose Drive it is.
SOURCES = Path(os.path.expanduser("~/.config/ecoscapes/sources.json"))


def data_folder(portal: Path = PORTAL, strict: bool = True):
    """The folder the portal's GeoTIFFs are in: $ECOSCAPES_DATA, else the
    source portal.md names, looked up in ~/.config/ecoscapes/sources.json.
    None if neither says. A source this machine doesn't know stops with how
    to add it, unless not strict (a build machine with no GeoTIFFs: None)."""
    if os.environ.get("ECOSCAPES_DATA"):
        return os.environ["ECOSCAPES_DATA"]
    name = (settings(portal).get("data") or {}).get("source")
    if not name:
        return None
    known = json.loads(SOURCES.read_text()) if SOURCES.exists() else {}
    if name not in known:
        if not strict:
            return None
        sys.exit(f"portal.md's data: source: is {name!r}, which {SOURCES} doesn't list.\n"
                 f"Add where it is on this machine:  {{\"{name}\": \"~/path/to/{name}\"}}")
    return os.path.expanduser(known[name])


def tiles(portal: Path = PORTAL) -> dict:
    """Where the portal's map files are: portal.md's tiles: -- host, bucket,
    and the folder on the host its layers sit in (v2/). The same rule as
    shared/tiles.mjs."""
    t = settings(portal).get("tiles") or {}
    # folder: "" (or "/") is the bucket's top; left out, v2/.
    f = str(t["folder"] if t.get("folder") is not None else "v2/").strip("/")
    folder = f + "/" if f else ""
    return {"host": (t.get("host") or "").rstrip("/"), "bucket": t.get("bucket"), "folder": folder}


def files():
    return json.loads((ROOT / "shared/portal-files.json").read_text())["files"]


def check(portal: Path) -> int:
    green = lambda s: f"\033[32m{s}\033[0m"
    red = lambda s: f"\033[31m{s}\033[0m"
    dim = lambda s: f"\033[2m{s}\033[0m"
    problems, has = [], {}
    print(f"\n  {portal}\n")
    for name, entry in files().items():
        path = portal / name
        # A portal that hasn't renamed its home tour's file.
        if name == "story/home/eagle-home.md" and not path.is_file():
            path = portal / "story/home/home.md"
        there = path.is_dir() if entry.get("folder") else path.is_file()
        if there and entry.get("folder"):
            there = any(path.glob("*.md")) or any(path.iterdir())
        has[name] = there
        need = entry["need"]
        if there:
            err = readable(path, name)
            mark = red("broken") if err else green("ok    ")
            if err:
                problems.append(f"{name}: {err}")
        elif need == "required":
            mark = red("MISSING")
            problems.append(f"{name} is missing, and every portal must have it")
        else:
            mark = dim("—      ")
        d = entry.get("default")
        default = "" if there or "default" not in entry else dim(" (the core's)" if isinstance(d, str) and d.startswith("core:") else " (empty default)")
        print(f"  {mark} {name:<34} {dim(NEEDS.get(need, need))}{default}")

    # What the site will have, from what's there and what portal.md's
    # modules: switches off (the same rule as shared/modules.mjs).
    off_md = switched_off(portal)
    mod = lambda m, there: there and m not in off_md
    parts = [
        ("Home at /", has.get("home/home.md")),
        ("the Map", True),
        ("the web of connections", has.get("connections.json")),
        ("Stories", mod("stories", has.get("story/"))),
        ("EcoProfiles", mod("ecoprofile", has.get("reports/biodiversity-profile.md"))),
        ("Data Sandbox", mod("sandbox", True)),
    ]
    tour = mod("stories", has.get("story/home/eagle-home.md"))
    first = "Home" if has.get("home/home.md") else "its home tour" if tour else "the Map"
    print(f"\n  Opens on {first}. Has: {', '.join(p for p, on in parts if on and p != 'Home at /')}.")
    off = [p for p, on in parts if not on and p != "Home at /"]
    if off:
        print(dim(f"  Without: {', '.join(off)}."))
    if problems:
        print()
        for p in problems:
            print(red(f"  ✗ {p}"))
        print()
        return 1
    print(green("\n  ✓ Everything required is there and can be read.\n"))
    return 0


def switched_off(portal: Path) -> set:
    """The modules portal.md's modules: switches off (set to false)."""
    try:
        text = (portal / "portal.md").read_text(encoding="utf-8")
    except OSError:
        return set()
    # Windows line endings read as plain ones, as settings() does: read_text
    # turns them into \n already, but a file handed in another way mightn't.
    text = text.replace("\r\n", "\n")
    m = re.match(r"^---\n(.*?)\n---", text, re.S)
    line = m and re.search(r"^modules:(.*(?:\n[ \t]+.*)*)", m.group(1), re.M)
    if not line:
        return set()
    return set(re.findall(r"(eco[a-z]+)\s*:\s*false\b", line.group(1)))


def readable(path: Path, name: str):
    """Why a file can't be used, or None."""
    if path.is_dir():
        return None
    text = path.read_text(encoding="utf-8", errors="replace")
    if name == "boundaries/":
        bad = []
        for f in sorted(path.rglob("*.geojson")):
            try:
                json.loads(f.read_text(encoding="utf-8"))
            except json.JSONDecodeError as e:
                bad.append(f"{f.relative_to(path)} (not JSON: {e.msg}, line {e.lineno})")
        return "; ".join(bad) or None
    if name.endswith((".json", ".geojson")):
        try:
            data = json.loads(text)
        except json.JSONDecodeError as e:
            return f"not JSON ({e.msg}, line {e.lineno})"
        if name == "layers.json" and not isinstance(data, list):
            return "should be a list of layers ([] for none)"
        if name == "boundaries.geojson" and not data.get("features"):
            return "has no features: the first is the study area"
    if name == "portal.md":
        m = re.match(r"^---\r?\n(.*?)\r?\n---", text, re.S)
        if not m:
            return "has no settings block (--- at the top and after them)"
        keys = set(re.findall(r"^([a-z]+):", m.group(1), re.M))
        lacking = [k for k in PORTAL_MD_KEYS if k not in keys]
        if lacking:
            return f"doesn't say {', '.join(lacking)}"
    return None


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0] != "check":
        print(__doc__)
        sys.exit(2)
    target = Path(args[1]).expanduser().resolve() if len(args) > 1 else PORTAL
    sys.exit(check(target))
