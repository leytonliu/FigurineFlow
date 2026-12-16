"""Loopback-only server. Users hand a brief to an agent, never shell commands to HTTP."""

import json
import mimetypes
import re
import shutil
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from .workflow import MAX_SIZE, ROOT, STAGES, needs
from . import jobs, task, plates

WEB = ROOT / "web"
CASE = ROOT / "examples/mario"
BUD = ROOT / "examples/bud"


class Handler(BaseHTTPRequestHandler):
    @property
    def ws(self):
        return self.server.workspace

    def reply(self, code, mime, length):
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'",
        )
        self.end_headers()

    def encode(self, value, code=200):
        payload = json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
        self.reply(code, "application/json; charset=utf-8", len(payload))
        self.wfile.write(payload)

    def file(self, path):
        if not path.is_file():
            return self.send_error(404)
        mime = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        if path.suffix == ".js":
            mime = "text/javascript"
        if path.suffix.lower() in (".md", ".txt", ".gcode", ".csv"):
            mime = "text/plain; charset=utf-8"
        with path.open("rb") as stream:
            self.reply(200, mime, path.stat().st_size)
            shutil.copyfileobj(stream, self.wfile)

    def show(self, p):
        return self.encode(
            dict(
                project=p,
                needs=needs(p),
                gate=self.ws.gate(p),
                before=self.ws.references(p),
                prompt=self.ws.prompt(p),
                handoff=self.ws.handoff_prompt(p),
                is_fix=p["index"] < len(STAGES) and self.ws.is_fix(p),
                history=self.ws.history(p["id"]),
                job=jobs.get_job(self.ws, p["id"]),
                agent=task.progress(self.ws, p["id"]),
            )
        )

    def do_GET(self):
        if self.headers.get("Host") != self.server.host:
            return self.send_error(403)
        route = urlsplit(self.path).path
        fields = route.strip("/").split("/")
        try:
            if route == "/api":
                return self.encode(
                    dict(
                        projects=self.ws.list(),
                        stages=STAGES,
                        tools=jobs.capabilities(),
                        location=str(self.ws.path),
                    )
                )
            if fields[0] == "activity" and len(fields) == 2:
                p = self.ws.read(fields[1])
                return self.encode(
                    dict(
                        rev=p["rev"],
                        job=jobs.get_job(self.ws, p["id"]),
                        agent=task.progress(self.ws, p["id"]),
                    )
                )
            if fields[0] == "project" and len(fields) in (2, 3):
                return self.show(
                    self.ws.read(fields[1], int(fields[2]) if len(fields) == 3 else None)
                )
            if fields[0] in ("files", "plates", "bom", "thumb") and len(fields) in (4, 5):
                mode, pid, rev, key = fields[:4]
                p = self.ws.read(pid, int(rev))
                if any(f["key"] == key for step in p["steps"] for f in step["files"]) or any(
                    f["key"] == key for f in self.ws.references(p)
                ):
                    path = self.ws.path / pid / key
                    if mode == "files":
                        return self.file(path)
                    if path.suffix != ".3mf":
                        raise ValueError("请先选择 3MF 工程")
                    if mode == "plates":
                        return self.encode(plates.read_plates(path))
                    if mode == "bom":
                        data = plates.make_bom(path)
                        self.reply(200, "text/csv; charset=utf-8", len(data))
                        return self.wfile.write(data)
                    if len(fields) == 5:
                        data = plates.read_thumbnail(path, int(fields[4]))
                        self.reply(200, "image/png", len(data))
                        return self.wfile.write(data)
            if re.fullmatch(r"/spin/[0-9]{2}\.webp", route):
                return self.file(CASE / "spin" / fields[1])
            if re.fullmatch(r"/bud/[0-9]{2}-[a-z]+\.stl", route):
                return self.file(BUD / fields[1])
            if (
                fields[0] == "case"
                and len(fields) == 2
                and fields[1] in {p.name for p in CASE.iterdir()}
            ):
                return self.file(CASE / fields[1])
            if route == "/" or re.fullmatch(r"/[a-z0-9-]+\.(?:js|css|svg|webp|woff2)", route):
                return self.file(WEB / (route[1:] or "index.html"))
            return self.send_error(404)
        except (ValueError, OSError, KeyError, TypeError) as e:
            self.encode({"error": str(e)}, 400)

    def do_POST(self):
        host = self.server.host
        if (
            self.headers.get("Host") != host
            or self.headers.get("Origin") != "http://" + host
            or self.headers.get("X-FigurineFlow") != "1"
        ):
            return self.send_error(403)
        try:
            size = int(self.headers["Content-Length"])
            if not 0 <= size <= MAX_SIZE:
                raise ValueError("单文件请控制在 512 MiB 以内")
            if self.path == "/upload":
                p = self.ws.read(self.headers["X-Project"], int(self.headers["X-Revision"]))
                return self.show(
                    self.ws.attach(p, unquote(self.headers["X-Name"]), self.rfile, size)
                )
            if self.path != "/action" or size > 100000:
                return self.send_error(400)
            args = json.loads(self.rfile.read(size))
            action = args.pop("action")
            if action == "new":
                return self.show(
                    self.ws.create(
                        args["title"], float(args["height"]), args["start"], args["brief"]
                    )
                )
            if action == "demo":
                return self.show(self.ws.demo())
            p = self.ws.read(args.pop("project"), int(args.pop("rev")))
            if action == "cancel-job":
                return self.encode(jobs.cancel_job(self.ws, p["id"], args["job_id"]))
            if action == "cancel-task":
                return self.encode(task.cancel(self.ws, p["id"], p["rev"]))
            if (jobs.get_job(self.ws, p["id"]) or {}).get("status") == "running":
                raise ValueError("本地任务运行中，请稍候或停止任务")
            if action == "run":
                if p.get("archived"):
                    raise ValueError("请先恢复项目")
                return self.encode(jobs.start_job(self.ws, p, args.pop("kind"), **args))
            return self.show(self.ws.update(p, action, **args))
        except (KeyError, ValueError, TypeError, AttributeError, OSError) as e:
            self.encode({"error": str(e)}, 400)


def start(ws, port, open_browser):
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as http:
        http.workspace = ws
        http.host = f"127.0.0.1:{http.server_port}"
        url = f"http://{http.host}/"
        print(url, ws.path, flush=True)
        if open_browser:
            webbrowser.open(url)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
