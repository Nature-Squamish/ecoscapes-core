#!/usr/bin/env python3
"""In short: Makes a release of the core: what every portal on "stable" builds.

    npm run release -- patch      # 2.2.0 -> 2.2.1: fixes only
    npm run release -- minor      # 2.2.0 -> 2.3.0: new things, nothing a portal must change
    npm run release -- major      # 2.2.0 -> 3.0.0: a portal must change something (say what in the notes)
    npm run release -- minor --dry-run   # everything but the commit, tag and push

From main, clean and up to date with GitHub, it:
  1. checks the example portal (portal check, layer check) and builds it,
  2. raises shared/content/version.json's version, its build by one, and its date,
  3. writes the release's notes at the top of CHANGELOG.md: every commit since
     the last release, by its first line,
  4. asks, then commits, tags vX.Y.Z, and pushes main, the tag, and the
     `stable` branch moved up to it.

The tag starts .github/workflows/release.yml on GitHub: a GitHub Release with
those notes, and every portal's Cloudflare deploy hook called, so every portal
whose core.json says "stable" rebuilds with it. docs/RELEASES.md has the rest.
"""
import argparse, datetime, json, os, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VERSION_FILE = ROOT / "shared/content/version.json"
CHANGELOG = ROOT / "CHANGELOG.md"


def run(*cmd, check=True, capture=True, env=None):
    r = subprocess.run(cmd, cwd=ROOT, text=True, capture_output=capture, env={**os.environ, **(env or {})})
    if check and r.returncode != 0:
        sys.exit(f"\n  {' '.join(cmd)} failed:\n{(r.stdout or '')[-2000:]}{(r.stderr or '')[-2000:]}")
    return (r.stdout or "").strip()


def say(msg=""):
    print(msg, flush=True)


def bump(version, part):
    major, minor, patch = (int(x) for x in version.split("."))
    return {"major": f"{major + 1}.0.0", "minor": f"{major}.{minor + 1}.0", "patch": f"{major}.{minor}.{patch + 1}"}[part]


def main():
    ap = argparse.ArgumentParser(description="Make a release of the EcoScapes core.")
    ap.add_argument("part", choices=["patch", "minor", "major"], help="which part of the version goes up")
    ap.add_argument("--dry-run", action="store_true", help="check, build and show the notes; change nothing")
    ap.add_argument("--yes", action="store_true", help="don't ask before pushing")
    ap.add_argument("--skip-build", action="store_true", help="skip the example portal's build (the checks still run)")
    ap.add_argument("--notes", metavar="FILE", help="the notes, written by hand (a list in markdown), instead of the commits' first lines")
    a = ap.parse_args()

    say("\nRelease of the EcoScapes core\n")
    # 1. Where we are.
    branch = run("git", "rev-parse", "--abbrev-ref", "HEAD")
    if branch != "main":
        sys.exit(f"  On {branch}: a release is made from main. Merge dev into main first (git checkout main && git merge dev).")
    if run("git", "status", "--porcelain"):
        sys.exit("  There are uncommitted changes: commit or put them away first.")
    run("git", "fetch", "--quiet", "--tags", "origin")
    behind = run("git", "rev-list", "--count", "HEAD..origin/main")
    if behind != "0":
        sys.exit(f"  main is {behind} commit(s) behind GitHub: git pull first.")
    last = run("git", "describe", "--tags", "--abbrev=0", "--match", "v*", check=False) or None
    commits = run("git", "log", "--no-merges", "--format=%s", f"{last}..HEAD" if last else "HEAD").splitlines()
    if last and not commits:
        sys.exit(f"  Nothing since {last}: no release needed.")

    current = json.loads(VERSION_FILE.read_text())
    new = bump(current["version"], a.part)
    tag = f"v{new}"
    if run("git", "tag", "--list", tag):
        sys.exit(f"  {tag} already exists.")
    say(f"  {current['version']} (build {current['build']}) -> {new} (build {current['build'] + 1})")
    say(f"  since {last or 'the start'}: {len(commits)} commit(s)\n")

    # 2. Checks and a build, with the example portal.
    env = {"PORTAL_DIR": "portals/example"}
    say("  checking the example portal ...")
    run("python3", "shared/tools/portal.py", "check", env=env)
    run("python3", "shared/tools/layer.py", "check", env=env)
    say("  checking the documentation, and that nothing personal is committed ...")
    run("python3", "shared/tools/docs.py")
    if not (Path.home() / ".config/ecoscapes/private-words.txt").exists():
        sys.exit("  No list of private words on this machine (~/.config/ecoscapes/private-words.txt): see shared/tools/docs.py.")
    if not a.skip_build:
        say("  building it ...")
        run("npx", "astro", "build", env=env)
    say("  ok\n")

    # 3. The notes.
    today = datetime.date.today().isoformat()
    notes = f"## {tag} ({today})\n\n" + (Path(a.notes).read_text().strip() + "\n" if a.notes else "".join(f"- {c}\n" for c in commits)) + "\n"
    say(notes)
    if a.dry_run:
        say("  Dry run: nothing changed.")
        return
    if not a.yes and input(f"  Release {tag}: commit, tag, and push main, {tag} and stable? [y/N] ").strip().lower() != "y":
        sys.exit("  Stopped: nothing changed.")

    # 4. Version, changelog, commit, tag, push.
    current.update(version=new, build=current["build"] + 1, date=today)
    VERSION_FILE.write_text(json.dumps(current, indent=2) + "\n")
    head = "# Changelog\n\nEvery release of the EcoScapes core, newest first (shared/tools/release.py).\n\n"
    old = CHANGELOG.read_text() if CHANGELOG.exists() else head
    body = old[len(head):] if old.startswith(head) else old
    CHANGELOG.write_text(head + notes + body)
    run("git", "add", str(VERSION_FILE), str(CHANGELOG))
    run("git", "commit", "--quiet", "-m", f"Release {tag}")
    run("git", "tag", "-a", tag, "-m", f"Release {tag}\n\n{notes}")
    # One push, all or nothing: stable moves in the same push as the tag (so a
    # portal build the tag starts never finds the old stable), and a push
    # that fails leaves nothing half-done on GitHub.
    push = ["git", "push", "--atomic", "--quiet", "origin", "main", tag, f"{tag}^{{commit}}:refs/heads/stable"]
    if subprocess.run(push, cwd=ROOT).returncode != 0:
        sys.exit(
            f"\n  The push didn't go through, so {tag} is made here but not on GitHub. Don't run the\n"
            f"  release again (it would make the next version). When you can reach GitHub, push it:\n"
            f"    {' '.join(push)}"
        )
    say(f"\n  Released {tag}: main, the tag and stable are on GitHub.")
    say("  GitHub's release Action now makes the release page and rebuilds every portal on stable")
    say("  (github.com/<org>/ecoscapes-core/actions). Portals pinned to a version: change their core.json.")


if __name__ == "__main__":
    main()
