"""Run from the checkout with python -m unittest discover -s tests."""

import hashlib
import io
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from studio.inspectors import digest, extrusion, inspect
from studio.slicer import read_plate, reslice
from studio.workflow import ROOT, STAGES, Workspace, current, needs


def package(numbers=(1, 3)):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("3D/3dmodel.model", "<model/>")
        parts = (
            '<object id="7"><part id="2"/><part id="3" subtype="modifier"/><part id="4"/></object>'
        )
        plates = "".join(
            f'<plate><metadata key="plater_id" value="{n}"/><model_instance>'
            '<metadata key="object_id" value="7"/></model_instance></plate>'
            for n in numbers
        )
        z.writestr("Metadata/model_settings.config", f"<config>{parts}{plates}</config>")
    return buf.getvalue()


def simulated_report(src):
    return dict(
        source_sha256=hashlib.sha256(src).hexdigest(),
        plates=[dict(id=i, moves=30, warnings="", gcode_sha256="a" * 64) for i in [1, 3]],
    )


def make_result(run, number):
    (run / "result.json").write_text(
        json.dumps(
            dict(
                return_code=0,
                plate_index=number,
                sliced_plates=[dict(id=number, warning_message="review")],
            )
        ),
        encoding="utf8",
    )
    (run / f"plate_{number}.gcode").write_text("M83\nG1 X1 E1\n", encoding="ascii")


class ProjectTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.ws = Workspace(self.home / "new project")

    def attach(self, p, name, content):
        return self.ws.attach(p, name, io.BytesIO(content), len(content))

    def pass_step(self, p):
        return self.ws.update(p, "approve", checks=STAGES[p["index"]]["checks"], note="reviewed")

    def test_eight_stages_and_all_skills(self):
        p = self.ws.create("Example", 180)
        src = package()
        case = (ROOT / "examples/mario/hero.webp").read_bytes()
        sample = (ROOT / "examples/bud/01-cream.stl").read_bytes()
        inputs = [
            {"ref.webp": case},
            {"source.stl": sample, "model.webp": case},
            {"body.stl": sample, "map.csv": b"id,part"},
            {"fit.md": b"fit"},
            {"layout.3mf": src},
            {"report.json": json.dumps(simulated_report(src)).encode()},
            {"image.webp": case, "test.md": b"fixture"},
            {"manual.pdf": b"%PDF-test", "parts.csv": b"id,part"},
        ]
        for stage, files in zip(STAGES, inputs, strict=True):
            self.assertEqual(current(p)["id"], stage["id"])
            skill = ROOT / ".agents/skills" / stage["skill"] / "SKILL.md"
            self.assertIn("name: " + stage["skill"], skill.read_text(encoding="utf8"))
            with self.assertRaises(ValueError):
                self.pass_step(p)
            for name, raw in files.items():
                p = self.attach(p, name, raw)
            self.assertFalse(needs(p))
            p = self.pass_step(p)
        self.assertEqual(p["index"], 8)
        self.assertFalse(needs(p))
        with self.assertRaises(ValueError):
            self.attach(p, "new.md", b"after")
        self.ws.verify(p)

    def test_bud_and_redo(self):
        p = self.ws.demo()
        files = current(p)["files"]
        self.assertEqual(len(files), 5)
        self.assertEqual(sum(f["name"].endswith(".stl") for f in files), 4)
        self.assertTrue(all(f["stats"].get("edges_not_paired", 0) == 0 for f in files))
        p = self.pass_step(p)
        p = self.pass_step(self.attach(p, "proof.md", b"check"))
        version = p["rev"]
        p = self.ws.update(p, "redo", stage="split", note="keep silhouette")
        self.assertNotIn("checks", current(p))
        self.assertFalse(any(step["files"] for step in p["steps"][2:]))
        for text in ("keep silhouette", "01-cream.stl", str(self.ws.path)):
            self.assertIn(text, self.ws.prompt(p))
        p = self.ws.update(p, "restore", version=version)
        self.assertEqual(current(p)["id"], "layout")
        self.assertEqual(p["rev"], version + 2)
        self.assertEqual(len(self.ws.history(p["id"])), p["rev"])
        with self.assertRaises(ValueError):
            self.ws.update(p, "redo", stage="source", note="outside scope")

    def test_duplicate_name_is_versioned(self):
        p = self.ws.create("Same", 84)
        first = self.attach(p, "ref.png", b"a")["rev"]
        p = self.attach(p, "ref.png", b"b")
        old = self.ws.read(p["id"], first)
        self.assertEqual(len(current(p)["files"]), 1)
        self.assertNotEqual(current(p)["files"][0]["sha256"], current(old)["files"][0]["sha256"])
        self.ws.verify(old)
        self.ws.verify(p)

    def test_reject_stale_commit(self):
        p = self.ws.create("Conflict", 70)
        old = self.ws.read(p["id"])
        p = self.ws.update(p, "note", note="save")
        with self.assertRaises(ValueError):
            self.attach(old, "a.webp", b"wrong")
        self.assertEqual(self.ws.read(p["id"]), p)

    def test_no_path_traversal_or_missing_evidence(self):
        p = self.ws.create("Check", 70)
        for name in (r"..\pic.jpg", "/folder/pic.jpg", "pic.py", "C:foo.png"):
            with self.assertRaises(ValueError):
                self.attach(p, name, b"abc")
        p = self.attach(p, "pic.jpg", b"test")
        with self.assertRaises(ValueError):
            self.ws.update(p, "approve", checks=[], note="incomplete")
        (self.ws.path / p["id"] / current(p)["files"][0]["key"]).write_bytes(b"changed")
        with self.assertRaises(ValueError):
            self.pass_step(p)

    def test_3mf_instances_and_malformed_files(self):
        file = self.home / "file.3mf"
        file.write_bytes(package())
        summary = inspect(file)
        self.assertEqual((summary["parts"], summary["objects"]), (4, 1))
        self.assertEqual(summary["plates"][1]["parts"], ["2", "4"])
        for invalid in (b"bad", package((1, 1)), package((0,))):
            file.write_bytes(invalid)
            with self.assertRaises(ValueError):
                inspect(file)

    def test_slice_entry_checks_source_and_coverage(self):
        p = self.ws.create("Slice", 55, "slice")
        self.assertIn("3mf", needs(p))
        src = package()
        p = self.attach(p, "s.3mf", src)
        for change in ("source", "missing", "duplicate", "wrong", "moves", "warnings", "hash"):
            doc = simulated_report(src)
            row = doc["plates"][0]
            if change == "source":
                doc["source_sha256"] = "0" * 64
            elif change == "missing":
                doc["plates"].pop()
            elif change == "duplicate":
                row["id"] = 3
            elif change == "wrong":
                row["id"] = 2
            elif change == "moves":
                row["moves"] = 0
            elif change == "warnings":
                row.pop("warnings")
            else:
                row["gcode_sha256"] = "?"
            p = self.attach(p, "slices.json", json.dumps(doc).encode())
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.pass_step(p)
        p = self.attach(p, "slices.json", json.dumps(simulated_report(src)).encode())
        self.assertEqual(current(self.pass_step(p))["id"], "print")

    def test_new_3mf_does_not_replace_approved_one(self):
        p = self.ws.create("Changed", 100, "layout")
        p = self.pass_step(self.attach(p, "layout.3mf", package()))
        other = package((1, 4))
        p = self.attach(p, "new.3mf", other)
        report = simulated_report(other)
        report["plates"][1]["id"] = 4
        p = self.attach(p, "slices.json", json.dumps(report).encode())
        with self.assertRaises(ValueError):
            self.pass_step(p)

    def test_stl_open_and_degenerate(self):
        p = self.ws.create("Bad STL", 50)
        for coords in ([0, 0, 0, 1, 0, 0, 0, 1, 0], [0] * 9):
            raw = struct.pack("<80sI12fH", b"test", 1, 0, 0, 1, *coords, 0)
            p = self.attach(p, "test.stl", raw)
            with self.assertRaises(ValueError):
                self.pass_step(p)
        with self.assertRaises(ValueError):
            self.attach(p, "test.stl", b"corrupt")

    def test_extrusion_is_not_travel(self):
        g = self.home / "fixture.gcode"
        g.write_text(
            "M82\nG1 X1 E5\nG1 X2 E3\nG92 E0\nG1 X1 E3\nG1 E8\n"
            "M83\nG1 E1\nG2 Y1 E.25\nG1 X6 E-1\nG1 X2 ; E9\n",
            encoding="ascii",
        )
        self.assertEqual(extrusion(g), 3)
        make_result(self.home, 2)
        with self.assertRaises(ValueError):
            read_plate(self.home, 1)
        (self.home / "plate_2.gcode").write_text("G1 X1 E0", encoding="ascii")
        with self.assertRaises(ValueError):
            read_plate(self.home, 2)

    def test_interrupt_resume_and_cache_integrity(self):
        src = self.home / "fixture.3mf"
        src.write_bytes(package())
        out = self.home / "slicing"
        calls = []

        def simulated_run(argv, **kwargs):
            number = int(argv[argv.index("--slice") + 1])
            calls.append(number)
            if len(calls) == 1:
                return subprocess.CompletedProcess(argv, 3221225477)
            run = Path(argv[argv.index("--outputdir") + 1])
            make_result(run, number)
            return subprocess.CompletedProcess(argv, 0)

        with (
            patch("studio.slicer.subprocess.run", side_effect=simulated_run),
            patch("builtins.print"),
        ):
            report = reslice(src, src, out)
            self.assertEqual(report["source_sha256"], digest(src))
            self.assertEqual(report, reslice(src, src, out))
            self.assertEqual(calls, [1, 1, 3])
            self.assertTrue(all(r["warnings"] == "review" for r in report["plates"]))
            next(out.glob("*/plate_1.gcode")).write_bytes(b"G1 X10 E50")
            with self.assertRaises(ValueError):
                reslice(src, src, out)
            src.write_bytes(package((1,)))
            with self.assertRaises(ValueError):
                reslice(src, src, out)

    def test_cli_add(self):
        p = self.ws.create("CLI", 50, "fit")
        cmd = [
            sys.executable,
            "-X",
            "utf8",
            str(ROOT / "flow.py"),
            "--data",
            str(self.ws.path),
            "add",
            p["id"],
            "--rev",
            "1",
            str(ROOT / "examples/bud/parts.csv"),
            str(ROOT / "studio/stages.json"),
        ]
        subprocess.run(cmd, check=True, capture_output=True)
        self.assertEqual(len(current(self.ws.read(p["id"]))["files"]), 2)
        self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)


class CaseTests(unittest.TestCase):
    def test_mario_assets_and_final_counts(self):
        folder = ROOT / "examples/mario"
        story, bill, report = [
            json.loads((folder / f"{key}.json").read_text(encoding="utf8"))
            for key in ["story", "plates", "slices"]
        ]
        self.assertEqual(len(story), len(STAGES))
        for page in story:
            for asset, _ in page["media"]:
                if asset != "plates":
                    self.assertTrue((folder / (asset + ".webp")).is_file())
        self.assertEqual(bill["sha256"], report["source_sha256"])
        parts = [obj for plate in bill["plates"] for obj in plate["objects"]]
        self.assertEqual(len(parts), 24)
        self.assertEqual(len({i for o in parts for i in o["part_ids"]}), 31)
        self.assertEqual([r["id"] for r in report["plates"]], list(range(1, 10)))
        self.assertEqual([p["number"] for p in bill["plates"]], list(range(1, 10)))
        self.assertTrue(all(r["moves"] > 0 for r in report["plates"]))
        self.assertIn("floating", report["plates"][-1]["warnings"])


if __name__ == "__main__":
    unittest.main()
