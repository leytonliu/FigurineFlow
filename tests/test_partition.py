import io
import json
import os
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

from studio import jobs
from studio.workflow import ROOT, Workspace, current
from test_tripo import sample_glb


class PartitionTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.ws = Workspace(self.root / "studio")
        self.p = self.ws.create("Fixture", 15, "model")
        self.add("test.glb", sample_glb())
        self.sha = current(self.p)["files"][0]["sha256"]
        self.p = self.ws.update(self.p, "approve", completed_sha256=self.sha)

    def add(self, name, data):
        self.p = self.ws.attach(self.p, name, io.BytesIO(data), len(data))

    def test_source_is_not_the_print_split(self):
        self.add("tripo-working.blend", b"placeholder")
        with self.assertRaises(ValueError):
            self.ws.update(self.p, "approve")
        with self.assertRaises(ValueError):
            jobs.start_job(self.ws, self.p, "partition")
        self.add("split-review.json", b'{"scope":"sample"}')
        with self.assertRaises(ValueError):
            self.ws.update(self.p, "approve")

    def generate(self, plan):
        self.add("partition-plan.json", json.dumps(plan).encode())
        job = jobs.start_job(self.ws, self.p, "partition")
        for _ in range(450):
            if job["status"] != "running":
                break
            time.sleep(0.1)
            job = jobs.get_job(self.ws, self.p["id"])
        self.p = self.ws.read(self.p["id"])
        return job

    @unittest.skipUnless(
        os.getenv("FIGURINEFLOW_TEST_BLENDER") == "1", "opt-in local Blender run"
    )
    def test_pair_geometry_and_rejected_plans(self):
        subprocess.run(
            [
                str(jobs._tool("partition")),
                "--background",
                "--factory-startup",
                "--disable-autoexec",
                "--python-exit-code",
                "1",
                "--python",
                str(ROOT / "tests/fixture_partition.py"),
                "--",
                str(self.root),
                self.sha,
            ],
            check=True,
            capture_output=True,
        )
        self.add("tripo-working.blend", (self.root / "fixture.blend").read_bytes())
        plan = json.loads((self.root / "fixture.json").read_text(encoding="utf8"))
        plan["parts"][1]["role"] = "decoration"
        self.assertIn("承力", self.generate(plan)["message"])
        plan["parts"][1]["role"] = "structural"
        plan["joints"][0]["depth"] = 10
        self.assertIn("槽底", self.generate(plan)["message"])
        self.assertEqual(len(current(self.p)["files"]), 2)
        plan["joints"][0]["depth"] = 3
        result = self.generate(plan)
        self.assertEqual(result["status"], "done", result)
        files = {f["name"]: f for f in current(self.p)["files"]}
        report = json.loads(
            (self.ws.path / self.p["id"] / files["split-review.json"]["key"]).read_text(
                encoding="utf8"
            )
        )
        self.assertEqual(len(report["outputs"]), 3)
        for joint, expected in zip(report["joints"], [0.2, 0.15], strict=True):
            for row in joint["depth_min_median_max_mm"]:
                self.assertAlmostEqual(row[1], expected, places=4)
                self.assertAlmostEqual(row[3], expected, places=4)
        self.assertAlmostEqual(report["joints"][0]["measured_relief_mm"], 0.4, places=4)
        self.assertAlmostEqual(
            files["part-badge.stl"]["stats"]["bounds"][0][2], 9, places=4
        )
        self.assertAlmostEqual(
            files["part-base.stl"]["stats"]["bounds"][1][2], 7, places=4
        )
        self.assertTrue(
            all(g["ok"] for g in self.ws.gate(self.p)), self.ws.gate(self.p)
        )
        report["scope"] = "sample"
        self.add("split-review.json", json.dumps(report).encode())
        with self.assertRaisesRegex(ValueError, "局部"):
            self.ws.update(self.p, "approve")
        self.add("part-base.stl", (ROOT / "examples/bud/01-cream.stl").read_bytes())
        with self.assertRaisesRegex(ValueError, "摘要"):
            self.ws.update(self.p, "approve")
