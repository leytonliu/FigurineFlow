"""Local job checks. External tools only run in the explicit Blender integration test."""

import io
import json
import os
from pathlib import Path
import struct
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import zipfile

from studio.jobs import capabilities, cancel_job, get_job, start_job
from studio.workflow import ROOT, STAGES, Workspace, current, check_slices, needs


class JobTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.ws = Workspace(Path(tmp.name) / "local projects")

    def model(self):
        p = self.ws.create("Split", 64, "split")
        cap = ROOT / "examples/bud/02-orange.stl"
        with cap.open("rb") as stream:
            p = self.ws.attach(p, cap.name, stream, cap.stat().st_size)
        return p, dict(file=current(p)["files"][0]["key"], axis="Z", position=46)

    def plate(self):
        p = self.ws.create("Slice", 180, "layout")
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("3D/3dmodel.model", "<model/>")
            z.writestr(
                "Metadata/model_settings.config",
                '<config><plate><metadata key="plater_id" value="5"/></plate></config>',
            )
        size = buf.tell()
        buf.seek(0)
        return self.ws.attach(p, "plate.3mf", buf, size)

    def result(self, p, timeout=10):
        limit = time.monotonic() + timeout
        while time.monotonic() < limit:
            job = get_job(self.ws, p["id"])
            if job["status"] != "running":
                return job
            time.sleep(0.01)
        self.fail("Background job timed out")

    def test_resize_mm_and_retained_normals(self):
        cap = ROOT / "examples/bud/02-orange.stl"
        for stage in ("source", "model"):
            p = self.ws.create("Scale", 180, stage)
            with cap.open("rb") as stream:
                p = self.ws.attach(p, cap.name, stream, cap.stat().st_size)
            source = current(p)["files"][0]
            if stage == "source":
                p = self.ws.update(p, "approve", checks=STAGES[0]["checks"], note="input")
                p = self.ws.attach(p, "front.png", io.BytesIO(b"png"), 3)
                p = self.ws.update(p, "approve", checks=STAGES[1]["checks"], note="views")
            with patch("studio.jobs._tool", side_effect=AssertionError("external tool")):
                start_job(self.ws, p, "resize", file=source["key"], height=180)
                done = self.result(p)
            self.assertEqual(done["status"], "done", done)
            latest = self.ws.read(p["id"])
            self.assertEqual(len(current(latest)["files"]), 1)
            self.assertEqual(needs(latest), ["glb"])
            with self.assertRaises(ValueError):
                self.ws.update(latest, "approve")
            result = current(latest)["files"][0]
            self.assertEqual(
                result["stats"]["bounds"], [[-168.75, -168.75, 0], [168.75, 168.75, 180]]
            )
            self.assertEqual(result["stats"]["edges_not_paired"], 0)
            raw = (self.ws.path / p["id"] / result["key"]).read_bytes()
            original = cap.read_bytes()
            self.assertEqual(len(raw), len(original))
            for i in range(84, len(raw), 50):
                self.assertEqual(raw[i : i + 12], original[i : i + 12])
            self.ws.verify(p)

    def test_resize_bad_inputs(self):
        p = self.ws.create("Scale", 180, "model")
        raw = bytearray((ROOT / "examples/bud/02-orange.stl").read_bytes())
        struct.pack_into("<f", raw, 84, float("nan"))
        p = self.ws.attach(p, "malformed.stl", io.BytesIO(raw), len(raw))
        key = current(p)["files"][0]["key"]
        for h in (False, -1, 0, float("inf"), float("nan"), "180", 9000, 10001):
            with self.subTest(h=h), self.assertRaises(ValueError):
                start_job(self.ws, p, "resize", file=key, height=h)
        start_job(self.ws, p, "resize", file=key, height=180)
        self.assertEqual(self.result(p)["status"], "error")
        self.assertEqual(self.ws.read(p["id"]), p)

    def test_refuse_unsafe_or_out_of_bounds_parameters(self):
        p, params = self.model()
        for change in (
            {"axis": "--help"},
            {"file": "../outside.stl"},
            {"position": 0},
            {"position": float("nan")},
            {"tool": "other.exe"},
            {"position": "46"},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                start_job(self.ws, p, "split", **(params | change))
        with self.assertRaises(ValueError):
            start_job(self.ws, p, "slice")
        self.assertIsNone(get_job(self.ws, p["id"]))
        with patch.dict(os.environ, {"FIGURINEFLOW_BLENDER": "relative.exe"}):
            self.assertFalse(capabilities()["blender"])
            with self.assertRaises(ValueError):
                start_job(self.ws, p, "split", **params)

    def test_cancellation_and_single_job_per_project(self):
        p, params = self.model()
        entered, release = threading.Event(), threading.Event()
        with (
            patch("studio.jobs._tool", return_value=sys.executable),
            patch("studio.jobs.subprocess.Popen") as spawn,
        ):
            child = spawn.return_value
            child.poll.return_value = None
            child.terminate.side_effect = release.set

            def wait(timeout):
                entered.set()
                release.wait(3)
                return -1

            child.wait.side_effect = wait
            job = start_job(self.ws, p, "split", **params)
            self.assertTrue(entered.wait(2))
            with self.assertRaises(ValueError):
                start_job(self.ws, p, "split", **params)
            with self.assertRaises(ValueError):
                cancel_job(self.ws, p["id"], "not-the-running-job")
            cancel_job(self.ws, p["id"], job["id"])
            child.terminate.assert_called_once()
            self.assertIn("停止", self.result(p)["message"])
            self.assertEqual(self.ws.read(p["id"]), p)

    def test_old_revision_during_processing_is_never_published(self):
        p = self.plate()

        def update(*args, **kwargs):
            self.ws.update(self.ws.read(p["id"]), "note", note="A newer revision")
            return {"plates": []}

        with (
            patch("studio.jobs._tool", return_value=sys.executable),
            patch("studio.jobs.reslice", side_effect=update),
        ):
            start_job(self.ws, p, "slice")
            self.assertIn("过期", self.result(p)["message"])
            with self.assertRaises(ValueError):
                start_job(self.ws, p, "slice")
        latest = self.ws.read(p["id"])
        self.assertEqual(latest["rev"], p["rev"] + 1)
        self.assertEqual(current(latest)["files"], current(p)["files"])

    def test_slice_uses_registered_project_and_preserves_warnings(self):
        p = self.plate()
        with (
            patch("studio.jobs._tool", return_value=sys.executable),
            patch("studio.jobs.subprocess.Popen") as spawn,
        ):

            def generate(timeout):
                args = spawn.call_args.args[0]
                self.assertEqual(args[args.index("--slice") + 1], "5")
                self.assertEqual(args[args.index("--orient") + 1], "0")
                self.assertEqual(args[args.index("--arrange") + 1], "0")
                folder = Path(args[args.index("--outputdir") + 1])
                report = dict(
                    plate_index=5,
                    return_code=0,
                    sliced_plates=[dict(id=5, warning_message="inspect")],
                )
                (folder / "result.json").write_text(json.dumps(report), encoding="utf8")
                (folder / "plate_5.gcode").write_text("G1 X12 E2\n", encoding="ascii")
                return 0

            spawn.return_value.wait.side_effect = generate
            with self.assertRaises(ValueError):
                start_job(self.ws, p, "slice", studio="anything")
            start_job(self.ws, p, "slice")
            done = self.result(p)
            self.assertEqual(done["status"], "done", done)
            self.assertIn("1 盘有警告", done["message"])
            newest = self.ws.read(p["id"])
            self.assertEqual(current(newest)["id"], "layout")
            check_slices(newest, self.ws.path / p["id"])

    @unittest.skipUnless(os.getenv("FIGURINEFLOW_TEST_BLENDER") == "1", "opt-in local Blender run")
    def test_real_split_preserves_assembly_and_original_history(self):
        p, params = self.model()
        start_job(self.ws, p, "split", **params)
        done = self.result(p, 60)
        self.assertEqual(done["status"], "done", done)
        self.assertEqual(done["revision"], p["rev"] + 1)
        latest = self.ws.read(p["id"])
        self.assertEqual(current(latest)["id"], "split")
        files = current(latest)["files"]
        self.assertEqual(len(files), 3)
        self.assertNotIn(params["file"], [f["key"] for f in files])
        self.assertEqual([f["stats"]["bounds"][0][2] for f in files[:2]], [32, 46])
        self.assertEqual([f["stats"]["bounds"][1][2] for f in files[:2]], [46, 64])
        self.assertTrue(all(f["stats"]["edges_not_paired"] == 0 for f in files[:2]))
        self.ws.verify(latest)
        self.ws.verify(p)
