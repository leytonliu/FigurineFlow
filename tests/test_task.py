"""Agent and browser may write at the same time. Cancellation wins until a new revision."""

from concurrent.futures import ThreadPoolExecutor
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

from studio import task
from studio.workflow import ROOT, Workspace


class TaskTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.ws = Workspace(Path(temp.name) / "data folder")
        self.p = self.ws.create("Progress", 55, "model")
        self.pid = self.p["id"]

    def cli(self, action, *args):
        return subprocess.run(
            [
                sys.executable,
                "-X",
                "utf8",
                str(ROOT / "flow.py"),
                "--data",
                str(self.ws.path),
                action,
                self.pid,
                "--rev",
                str(self.p["rev"]),
                *args,
            ],
            capture_output=True,
            encoding="utf8",
        )

    def test_current_progress_does_not_create_revisions(self):
        self.assertIsNone(task.progress(self.ws, self.pid))
        status = task.report(self.ws, self.pid, 1, 10, "核对")
        self.assertEqual(status, dict(rev=1, percent=10, message="核对", status="running"))
        self.assertEqual(task.progress(Workspace(self.ws.path), self.pid), status)
        self.assertEqual(task.report(self.ws, self.pid, 1, 100, "已完成")["status"], "done")
        self.assertEqual(self.ws.read(self.pid), self.p)
        self.assertEqual(len(self.ws.history(self.pid)), 1)
        with self.assertRaises(ValueError):
            task.report(self.ws, self.pid, 1, 10, "older")

    def test_old_jobs_and_cancel_do_not_affect_new_revision(self):
        task.cancel(self.ws, self.pid, 1)
        with self.assertRaisesRegex(ValueError, "停止"):
            task.report(self.ws, self.pid, 1, 10, "cancelled")
        self.p = self.ws.update(self.p, "briefing", note="new round")
        self.assertIsNone(task.progress(self.ws, self.pid))
        status = task.report(self.ws, self.pid, self.p["rev"], 10, "new")
        with self.assertRaises(ValueError):
            task.cancel(self.ws, self.pid, 1)
        with self.assertRaises(ValueError):
            task.report(self.ws, self.pid, 1, 90, "obsolete")
        self.assertEqual(task.progress(self.ws, self.pid), status)

    def test_reject_unknown_or_invalid_job(self):
        for rev, percent, message in [
            (0, 5, "x"),
            (True, 1, "x"),
            (1, -1, "x"),
            (1, 101, "x"),
            (1, 0.5, "x"),
            (1, True, "x"),
            (1, 50, ""),
            (1, 10, "x" * 241),
        ]:
            with self.subTest(rev=rev, percent=percent), self.assertRaises(ValueError):
                task.report(self.ws, self.pid, rev, percent, message)
        with self.assertRaises(ValueError):
            task.report(self.ws, "unknown", 1, 1, "x")
        self.ws.update(self.p, "archive", archived=True)
        with self.assertRaises(ValueError):
            task.report(self.ws, self.pid, 2, 30, "archived")

    def test_cancellation_wins_concurrent_milestone(self):
        task.report(self.ws, self.pid, 1, 10, "started")
        barrier = threading.Barrier(2, timeout=5)

        def cancel():
            barrier.wait()
            return task.cancel(self.ws, self.pid, 1)

        def milestone():
            barrier.wait()
            try:
                task.report(self.ws, self.pid, 1, 50, "halfway")
            except ValueError as error:
                self.assertIn("停止", str(error))

        with ThreadPoolExecutor(max_workers=2) as pool:
            a = pool.submit(cancel)
            b = pool.submit(milestone)
            b.result()
            self.assertEqual(a.result(), task.progress(self.ws, self.pid))
        self.assertEqual(task.progress(self.ws, self.pid)["status"], "cancelled")

    def test_cancel_during_scan_blocks_atomic_registration(self):
        def cancel_before_commit(_):
            task.cancel(self.ws, self.pid, 1)
            return {}

        with (
            patch("studio.workflow.inspect", side_effect=cancel_before_commit),
            self.assertRaises(ValueError),
        ):
            self.ws.attach(self.p, "part.obj", io.BytesIO(b"sample"), 6, agent=True)
        self.assertEqual(list((self.ws.path / self.pid).iterdir()), [])
        self.assertEqual(self.ws.read(self.pid), self.p)
        self.assertEqual(self.ws.attach(self.p, "part.obj", io.BytesIO(b"manual"), 6)["rev"], 2)

    def test_agent_cli_roundtrip(self):
        prompt = self.ws.prompt(self.p)
        self.assertIn(f"progress {self.pid} --rev 1", prompt)
        self.assertIn("--percent", prompt)
        self.assertEqual(json.loads(self.cli("progress").stdout)["status"], "idle")
        self.assertNotEqual(self.cli("progress", "--percent", "30").returncode, 0)
        sent = self.cli("progress", "--percent", "10", "--message", "制作中")
        self.assertEqual(sent.returncode, 0, sent.stderr)
        self.assertEqual(json.loads(sent.stdout), json.loads(self.cli("progress").stdout))
        task.cancel(self.ws, self.pid, 1)
        for cmd in (
            ("progress",),
            ("progress", "--percent", "80", "--message", "cancelled"),
            ("add", str(ROOT / "examples/bud/parts.csv")),
        ):
            result = self.cli(*cmd)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("停止", result.stderr)
        self.assertEqual(self.ws.read(self.pid), self.p)
        self.p = self.ws.update(self.p, "briefing", note="resume")
        self.assertEqual(self.cli("add", str(ROOT / "examples/bud/parts.csv")).returncode, 0)

    def test_begin_command_bootstraps_progress_and_short_handoff(self):
        handoff = self.ws.handoff_prompt(self.p, "Tripo 图像生成")
        self.assertIn("【FigurineFlow】", handoff)
        self.assertIn("（model-tripo）", handoff)
        self.assertIn(f"begin {self.pid} --rev 1", handoff)
        self.assertLess(len(handoff.splitlines()), 14)
        started = self.cli("begin")
        self.assertEqual(started.returncode, 0, started.stderr)
        self.assertIn("【标准执行流程】", started.stdout)
        self.assertIn("【本步必须交付与过关标准】", started.stdout)
        self.assertEqual(task.progress(self.ws, self.pid)["percent"], 5)
        self.p = self.ws.update(self.p, "note", note="changed")
        stale = subprocess.run(
            [
                sys.executable,
                "-X",
                "utf8",
                str(ROOT / "flow.py"),
                "--data",
                str(self.ws.path),
                "begin",
                self.pid,
                "--rev",
                "1",
            ],
            capture_output=True,
            encoding="utf8",
        )
        self.assertNotEqual(stale.returncode, 0)


if __name__ == "__main__":
    unittest.main()
