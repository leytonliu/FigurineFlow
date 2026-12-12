"""Loopback-only server. Users hand a brief to an agent, never shell commands to HTTP."""

import json
import mimetypes
import shutil
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from .workflow import MAX_SIZE, ROOT, STAGES, needs

WEB = ROOT / "web"
CASE = ROOT / "examples/mario"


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
                prompt=self.ws.prompt(p),
                history=self.ws.history(p["id"]),
            )
        )

    def do_GET(self):
        if self.headers.get("Host") != self.server.host:
            return self.send_error(403)
        route = urlsplit(self.path).path
        fields = route.strip("/").split("/")
        try:
            if route == "/api":
                return self.encode(dict(projects=self.ws.list(), stages=STAGES))
            if fields[0] == "project" and len(fields) in (2, 3):
                return self.show(
                    self.ws.read(fields[1], int(fields[2]) if len(fields) == 3 else None)
                )
            if fields[0] == "files" and len(fields) == 4:
                _, pid, rev, key = fields
                p = self.ws.read(pid, int(rev))
                if any(f["key"] == key for step in p["steps"] for f in step["files"]):
                    return self.file(self.ws.path / pid / key)
            if (
                fields[0] == "case"
                and len(fields) == 2
                and fields[1] in {p.name for p in CASE.iterdir()}
            ):
                return self.file(CASE / fields[1])
            if route in ("/", "/app.js", "/view.js", "/style.css"):
                return self.file(WEB / (route[1:] or "index.html"))
            return self.send_error(404)
        except (ValueError, OSError) as e:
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
