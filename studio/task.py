"""Cooperative agent status. Progress events do not change project revisions."""

from contextlib import closing
import json
import sqlite3


def install(db):
    db.execute("""CREATE TABLE IF NOT EXISTS agent_progress (
        project TEXT PRIMARY KEY, rev INTEGER NOT NULL, percent INTEGER NOT NULL,
        message TEXT NOT NULL, status TEXT NOT NULL)""")


def _current(db, pid, rev=None):
    # A single read snapshot excludes status left behind by an earlier revision.
    row = db.execute(
        """SELECT r.rev, r.data, a.percent, a.message, a.status
           FROM revisions r LEFT JOIN agent_progress a ON a.project=r.project AND a.rev=r.rev
           WHERE r.project=? ORDER BY r.rev DESC LIMIT 1""",
        (pid,),
    ).fetchone()
    if row is None:
        raise ValueError("找不到项目")
    if rev is not None:
        if type(rev) is not int or rev != row[0]:
            raise ValueError("版本已变更，请停止本轮任务并重新获取制作要求")
        active = json.loads(row[1])
        if active.get("archived") or active["index"] == len(active["steps"]):
            raise ValueError("项目已归档或定版，请停止任务")
    if row[4] is None:
        return None
    return dict(rev=row[0], percent=row[2], message=row[3], status=row[4])


def progress(ws, pid):
    with closing(sqlite3.connect(ws.db)) as db:
        return _current(db, pid)


def require_active(db, pid, rev):
    """For a write, call after BEGIN IMMEDIATE on the same connection."""
    if type(rev) is not int:
        raise ValueError("请指定任务版本")
    current = _current(db, pid, rev)
    if current and current["status"] == "cancelled":
        raise ValueError("用户已取消本轮任务，请停止制作和登记文件")
    return current


def check(ws, pid, rev):
    with closing(sqlite3.connect(ws.db)) as db:
        return require_active(db, pid, rev)


def _write(db, pid, rev, percent, message, status):
    db.execute(
        """INSERT INTO agent_progress (project, rev, percent, message, status) VALUES (?,?,?,?,?)
           ON CONFLICT(project) DO UPDATE SET rev=excluded.rev, percent=excluded.percent,
           message=excluded.message, status=excluded.status""",
        (pid, rev, percent, message, status),
    )
    return dict(rev=rev, percent=percent, message=message, status=status)


def report(ws, pid, rev, percent, message):
    if type(percent) is not int or not 0 <= percent <= 100:
        raise ValueError("进度须为 0 到 100 的整数")
    if not isinstance(message, str) or not message.strip() or len(message) > 240:
        raise ValueError("请用 1 到 240 字说明当前进度")
    with closing(sqlite3.connect(ws.db)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        current = require_active(db, pid, rev)
        if current and current["percent"] > percent:
            raise ValueError("已有更新的进度，请先确认任务状态")
        return _write(
            db, pid, rev, percent, message.strip(), "done" if percent == 100 else "running"
        )


def cancel(ws, pid, rev):
    if type(rev) is not int:
        raise ValueError("请指定任务版本")
    with closing(sqlite3.connect(ws.db)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        current = _current(db, pid, rev)
        percent = current["percent"] if current else 0
        return _write(db, pid, rev, percent, "已请求停止本轮任务", "cancelled")
