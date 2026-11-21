#!/usr/bin/env python3
# In short: The layers app. A page on this Mac (http://localhost:4410) that
# shows every portal's layers and takes each one from GeoTIFF to the tile host
# a step at a time, showing everything the layer tool says as it says it.
"""
  npm run layers                    # opens it in the browser
  python3 shared/tools/layers-app/server.py --port 4410 --no-open
  python3 shared/tools/layers-app/server.py --portal ../ecoscapes-portal-demo

It finds the portals in the core's portals/ folder and the portal repos
beside the core (../ecoscapes-portal-<id>), and opens on the one --portal
(or $PORTAL_DIR) names. A portal repo's own layers.sh starts it that way.

It does nothing of its own: every button runs shared/tools/layer.py, the same
as typing it in a terminal (the command is shown above its output), with
PORTAL_DIR set to the portal picked. So what the app does, the terminal can,
and the run records in <portal>/layer-runs/ are the same from either.

The GeoTIFF folder is picked here too (the folder line at the top): the
app writes it to ~/.config/ecoscapes/sources.json under the name the
portal's portal.md gives in data: source: (adding that, as the portal's id,
if it has none), the same file layer.py reads it from.

A step that asks first (upload, say) stops at the question, and the app shows
a button to go ahead, which runs it again with --yes.

Only this machine can reach it (it listens on 127.0.0.1).
"""
import argparse, json, os, re, subprocess, sys, threading, time, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / "shared/tools"))
from portal import SOURCES, settings, tiles  # noqa: E402

LAYER = ROOT / "shared/tools/layer.py"
PREVIEWS = Path(os.path.expanduser("~/.cache/ecoscapes-layers/previews"))
# What the page may ask layer.py to do, and whether each takes layer ids.
STEPS = {"status": False, "changes": False, "check": False, "inspect": True, "build": True, "verify": True,
         "preview": True, "upload": True, "style": True, "fill": True, "accuracy": True}
FLAGS = {"--yes", "--dry-run", "--no-open", "--all", "--force"}
ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")
ANSI = re.compile(r"\033\[[0-9;]*m")

runs = {}  # run id -> {"lines": [...], "done": code or None, "cmd": [...], "event": Condition}
runs_lock = threading.Lock()


# A portal named when the app was started (--portal, or $PORTAL_DIR): found
# wherever it is, and opened first.
FIRST = None


def found():
    """Every portal this app can see, by id: the core's portals/, the portal
    repos beside the core (ecoscapes-portal-<id>), and the one it was started
    for. The id is the folder's name less ecoscapes-portal-, which is also
    the name of its Cloudflare token's file (~/.config/ecoscapes/<id>.env)."""
    dirs = []
    if (ROOT / "portals").is_dir():
        dirs += sorted((ROOT / "portals").iterdir())
    dirs += sorted(ROOT.parent.glob("ecoscapes-portal-*"))
    if FIRST:
        dirs.append(FIRST)
    out = {}
    for d in dirs:
        d = d.resolve()
        pid = d.name.removeprefix("ecoscapes-portal-")
        if (d / "portal.md").exists() and ID.match(pid) and d not in out.values():
            out.setdefault(pid, d)
    return out


def shown_dir(d):
    """A portal's folder as PORTAL_DIR would be typed in the core's folder."""
    return os.path.relpath(d, ROOT)


def portals():
    out = []
    for pid, d in found().items():
        s = settings(d)
        out.append({"id": pid, "title": s.get("title", pid), "dir": shown_dir(d), "tiles": tiles(d),
                    "data": (s.get("data") or {}).get("source"), "first": bool(FIRST) and d == FIRST})
    return out


def portal_dir(pid):
    d = found().get(pid or "")
    if not d:
        raise ValueError(f"no portal {pid!r}")
    return d


def env_for(pid):
    env = dict(os.environ, PORTAL_DIR=str(portal_dir(pid)), ECOSCAPES_APP="1", PYTHONUNBUFFERED="1", NO_COLOR="1")
    # A portal's own Cloudflare (docs/NEW-PORTAL.md, step 6): its token, kept
    # on this Mac, so an upload goes to its account and no other.
    cf = Path(os.path.expanduser(f"~/.config/ecoscapes/{pid}.env"))
    if cf.exists():
        for m in re.finditer(r"^\s*(?:export\s+)?(CLOUDFLARE_[A-Z_]+)=(.*)$", cf.read_text(), re.M):
            env[m.group(1)] = m.group(2).strip().strip("'\"")
    return env


def layers(pid):
    """layers.json and layers.built.json joined, with layer.py status's facts."""
    d = portal_dir(pid)
    entries = json.loads((d / "layers.json").read_text())
    built = json.loads((d / "layers.built.json").read_text()) if (d / "layers.built.json").exists() else {}
    r = subprocess.run([sys.executable, str(LAYER), "status", "--json"], env=env_for(pid), cwd=ROOT,
                       capture_output=True, text=True, timeout=120)
    try:
        status = json.loads(r.stdout)
    except json.JSONDecodeError:
        status = {"layers": [], "error": (r.stderr or r.stdout).strip()[-2000:]}
    facts = {x["id"]: x for x in status.get("layers", [])}
    own, borrowed = [], []
    for e in entries:
        if "from" in e:
            borrowed.append(e)
            continue
        b = (built.get(e["id"]) or {}).get("built") or {}
        own.append({
            "id": e["id"], "name": e.get("name"), "kind": e.get("kind"), "credit": e.get("credit"),
            "source": (e.get("build") or {}).get("source"), "build": e.get("build"),
            "years": (e.get("series") or {}).get("at"), "map": e.get("map"), "role": e.get("role"),
            "concept": e.get("concept"), "legend": e.get("legend"), "labels": e.get("labels"),
            "built": {k: b.get(k) for k in ("lo", "hi", "index") if k in b} if b else None,
            "status": facts.get(e["id"]),
            "preview": (PREVIEWS / f"{e['id']}.png").exists(),
        })
    status.pop("layers", None)
    return {"portal": pid, "settings": {k: v for k, v in settings(d).items() if k in ("title", "data", "tiles", "limit")},
            "status": status, "layers": own, "borrowed": borrowed}


def known_sources():
    try:
        return json.loads(SOURCES.read_text()) if SOURCES.exists() else {}
    except json.JSONDecodeError as e:
        raise ValueError(f"{SOURCES} can't be read: {e}")


def count_tifs(folder):
    n = 0
    for _, dirs, names in os.walk(folder):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        n += sum(1 for f in names if f.lower().endswith((".tif", ".tiff")))
    return n


def data(pid):
    """Where this portal's GeoTIFFs are on this Mac, and how many it holds."""
    d = portal_dir(pid)
    name = (settings(d).get("data") or {}).get("source")
    env = os.environ.get("ECOSCAPES_DATA")
    raw = env or (known_sources().get(name) if name else None)
    folder = os.path.expanduser(raw) if raw else None
    there = bool(folder) and os.path.isdir(folder)
    return {"source": name, "folder": folder, "from": "$ECOSCAPES_DATA" if env else (str(SOURCES) if raw else None),
            "exists": there, "tifs": count_tifs(folder) if there else None, "sources_file": str(SOURCES)}


def set_data(pid, folder):
    """Point a portal at a folder of GeoTIFFs: sources.json, under its name."""
    d = portal_dir(pid)
    folder = os.path.abspath(os.path.expanduser((folder or "").strip()))
    if not os.path.isdir(folder):
        raise ValueError(f"no such folder: {folder}")
    name = (settings(d).get("data") or {}).get("source")
    if not name:
        # portal.md names no source: name it after the portal, so the path
        # itself stays out of the repo.
        name = pid
        md = d / "portal.md"
        text = md.read_text(encoding="utf-8")
        head = text.index("\n---", 3)
        block = ("\n# Where the layers' GeoTIFFs come from: a name, looked up on each machine in\n"
                 "# ~/.config/ecoscapes/sources.json (set from the layers app).\n"
                 f"data:\n  source: {name}")
        md.write_text(text[:head] + block + text[head:], encoding="utf-8")
    home = os.path.expanduser("~")
    known = known_sources()
    known[name] = "~" + folder[len(home):] if folder.startswith(home + "/") else folder
    SOURCES.parent.mkdir(parents=True, exist_ok=True)
    SOURCES.write_text(json.dumps(known, indent=2) + "\n")
    return data(pid)


def choose_folder(start_at=None):
    """The Mac's own folder picker. None if cancelled."""
    script = 'POSIX path of (choose folder with prompt "The folder the GeoTIFFs are in"'
    if start_at and os.path.isdir(start_at):
        script += ' default location (POSIX file "' + start_at.replace("\\", "\\\\").replace('"', '\\"') + '")'
    script += ")"
    r = subprocess.run(["osascript", "-e", script], capture_output=True, text=True)
    return r.stdout.strip().rstrip("/") or None if r.returncode == 0 else None


def history(pid):
    d = portal_dir(pid) / "layer-runs"
    files = sorted(d.glob("*.txt"), reverse=True) if d.exists() else []
    return [{"name": f.name, "size": f.stat().st_size} for f in files[:200]]


def start(pid, step, ids, flags):
    if step not in STEPS:
        raise ValueError(f"no step {step!r}")
    if any(not ID.match(i) for i in ids):
        raise ValueError("a layer id is letters, numbers and dashes")
    if any(f not in FLAGS for f in flags):
        raise ValueError("unknown option")
    d = portal_dir(pid)
    cmd = [sys.executable, str(LAYER), step, *ids, *flags]
    if step == "preview" and "--no-open" not in flags:
        cmd.append("--no-open")
    shown = f"PORTAL_DIR={shown_dir(d)} python3 shared/tools/layer.py " + " ".join([step, *ids, *flags])
    rid = f"{int(time.time() * 1000)}"
    run = {"lines": [], "done": None, "cmd": shown, "cond": threading.Condition(), "ask": None, "step": step, "ids": ids}
    with runs_lock:
        runs[rid] = run

    def go():
        p = subprocess.Popen(cmd, env=env_for(pid), cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                             stdin=subprocess.DEVNULL, text=True, bufsize=1)
        for line in p.stdout:
            line = ANSI.sub("", line.rstrip("\n"))
            with run["cond"]:
                if line.startswith("ASK "):
                    run["ask"] = line[4:]
                else:
                    run["lines"].append([time.strftime("%H:%M:%S"), line])
                run["cond"].notify_all()
        code = p.wait()
        with run["cond"]:
            run["done"] = code
            run["cond"].notify_all()
    threading.Thread(target=go, daemon=True).start()
    return rid


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, kind="application/json"):
        data = body if isinstance(body, bytes) else (json.dumps(body) if kind == "application/json" else body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path == "/":
                return self.send(200, (HERE / "index.html").read_bytes(), "text/html; charset=utf-8")
            if u.path == "/api/portals":
                return self.send(200, portals())
            if u.path == "/api/layers":
                return self.send(200, layers(q.get("portal")))
            if u.path == "/api/data":
                return self.send(200, data(q.get("portal")))
            if u.path == "/api/history":
                return self.send(200, history(q.get("portal")))
            if u.path == "/api/history/file":
                name = q.get("name", "")
                f = portal_dir(q.get("portal")) / "layer-runs" / name
                if "/" in name or not f.exists():
                    return self.send(404, {"error": "no such record"})
                return self.send(200, f.read_text(encoding="utf-8"), "text/plain; charset=utf-8")
            if u.path.startswith("/api/preview/"):
                i = u.path.rsplit("/", 1)[1].removesuffix(".png")
                f = PREVIEWS / f"{i}.png"
                if not ID.match(i) or not f.exists():
                    return self.send(404, {"error": "no preview"})
                return self.send(200, f.read_bytes(), "image/png")
            if u.path.startswith("/api/run/"):
                return self.stream(u.path.rsplit("/", 1)[1])
            self.send(404, {"error": "not here"})
        except ValueError as e:
            self.send(400, {"error": str(e)})

    def do_POST(self):
        if self.headers.get("Origin") not in (None, f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"):
            return self.send(403, {"error": "only from this app"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
            if urlparse(self.path).path == "/api/run":
                rid = start(body.get("portal"), body.get("step"), body.get("ids") or [], body.get("flags") or [])
                return self.send(200, {"run": rid, "cmd": runs[rid]["cmd"]})
            if urlparse(self.path).path == "/api/data":
                if os.environ.get("ECOSCAPES_DATA"):
                    raise ValueError("$ECOSCAPES_DATA is set, and wins over any folder picked here: unset it, and start the app again")
                return self.send(200, set_data(body.get("portal"), body.get("folder")))
            if urlparse(self.path).path == "/api/choose-folder":
                return self.send(200, {"folder": choose_folder(body.get("from"))})
            self.send(404, {"error": "not here"})
        except ValueError as e:
            self.send(400, {"error": str(e)})

    def stream(self, rid):
        """A run's lines as they come (server-sent events), then how it ended."""
        run = runs.get(rid)
        if not run:
            return self.send(404, {"error": "no such run"})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        sent = 0
        try:
            while True:
                with run["cond"]:
                    while sent == len(run["lines"]) and run["done"] is None:
                        run["cond"].wait(15)
                        if sent == len(run["lines"]) and run["done"] is None:
                            break
                    new, done, ask = run["lines"][sent:], run["done"], run["ask"]
                for t, line in new:
                    self.wfile.write(f"data: {json.dumps({'t': t, 'line': line})}\n\n".encode())
                sent += len(new)
                if not new and done is None:
                    self.wfile.write(b": still going\n\n")
                self.wfile.flush()
                if done is not None and sent == len(run["lines"]):
                    self.wfile.write(f"event: done\ndata: {json.dumps({'code': done, 'ask': ask})}\n\n".encode())
                    self.wfile.flush()
                    return
        except (BrokenPipeError, ConnectionResetError):
            return


PORT = 4410

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--no-open", action="store_true")
    ap.add_argument("--portal", help="a portal's folder to open on (default: $PORTAL_DIR)")
    a = ap.parse_args()
    PORT = a.port
    first = a.portal or os.environ.get("PORTAL_DIR")
    if first:
        FIRST = Path(first).expanduser().resolve()
        if not (FIRST / "portal.md").exists():
            sys.exit(f"{FIRST} has no portal.md: not a portal folder")
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = f"http://localhost:{PORT}/"
    print(f"The layers app: {url}   (Ctrl-C to stop)")
    if not a.no_open:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
