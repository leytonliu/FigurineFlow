"""Command line entry for the local studio and external agents."""

import argparse
import json
import subprocess
import sys
from pathlib import Path

from studio import task
from studio.inspectors import inspect, digest
from studio.slicer import reslice
from studio.workflow import IDS, Workspace


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data", type=Path, help="Override the local project directory")
    actions = ap.add_subparsers(dest="action")
    serve = actions.add_parser("serve")
    serve.add_argument("--port", type=int, default=8767)
    serve.add_argument("--no-browser", action="store_true")
    actions.add_parser("demo")
    actions.add_parser("list")
    new = actions.add_parser("new")
    new.add_argument("title")
    new.add_argument("--height", type=float, required=True)
    new.add_argument("--start", choices=IDS, default="source")
    new.add_argument("--brief", default="")
    for cmd in ("status", "prompt", "history", "verify", "add", "progress"):
        sub = actions.add_parser(cmd)
        sub.add_argument("project")
        if cmd in ("add", "progress"):
            sub.add_argument("--rev", type=int, required=True)
        if cmd == "add":
            sub.add_argument("files", type=Path, nargs="+")
        if cmd == "progress":
            sub.add_argument("--percent", type=int)
            sub.add_argument("--message")
    actions.add_parser("inspect").add_argument("file", type=Path)
    slicer = actions.add_parser("slice")
    slicer.add_argument("project_file", type=Path)
    slicer.add_argument("--studio", required=True)
    slicer.add_argument("--out", required=True, type=Path)
    args = ap.parse_args()
    if args.action == "inspect":
        return {"sha256": digest(args.file), **inspect(args.file)}
    if args.action == "slice":
        return reslice(args.studio, args.project_file, args.out)
    ws = Workspace(args.data)
    if args.action in (None, "serve"):
        from studio.server import start

        start(ws, getattr(args, "port", 8767), not getattr(args, "no_browser", False))
    elif args.action == "new":
        return ws.create(args.title, args.height, args.start, args.brief)
    elif args.action == "demo":
        return ws.demo()
    elif args.action == "list":
        return ws.list()
    elif args.action == "progress":
        if args.percent is None and args.message is None:
            return task.check(ws, args.project, args.rev) or {"rev": args.rev, "status": "idle"}
        if args.percent is None or args.message is None:
            ap.error("--percent and --message must be provided together")
        return task.report(ws, args.project, args.rev, args.percent, args.message)
    else:
        p = ws.read(args.project)
        if args.action == "history":
            return ws.history(args.project)
        if args.action == "prompt":
            print(ws.prompt(p))
            return
        if args.action == "verify":
            ws.verify(p)
            return {"id": p["id"], "verified_revision": p["rev"]}
        if args.action == "add":
            task.check(ws, args.project, args.rev)
            if args.rev != p["rev"]:
                raise ValueError("版本已变更，请重新核对当前项目")
            for file in args.files:
                with file.open("rb") as stream:
                    p = ws.attach(p, file.name, stream, file.stat().st_size, agent=True)
        return {**p, "folder": str(ws.path / p["id"])}


if __name__ == "__main__":
    try:
        result = main()
        if result is not None:
            print(json.dumps(result, ensure_ascii=False, indent=2))
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
