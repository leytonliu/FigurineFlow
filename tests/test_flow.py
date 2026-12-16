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
from test_tripo import sample_glb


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
        return self.ws.update(p, "approve")

    def test_seven_stages_and_all_skills(self):
        p = self.ws.create("Example", 180)
        src = package()
        case = (ROOT / "examples/mario/hero.webp").read_bytes()
        sample = (ROOT / "examples/bud/01-cream.stl").read_bytes()
        case_part = (ROOT / "examples/bud/02-orange.stl").read_bytes()
        inputs = [
            {"ref.webp": case},
            {"01-front.webp": case},
            {"original.glb": sample_glb()},
            {
                "body.stl": sample,
                "cap.stl": case_part,
                "parts.csv": b"part_id\nbody\ncap",
                "split-review.json": json.dumps(
                    dict(
                        scope="full",
                        source_sha256=hashlib.sha256(sample_glb()).hexdigest(),
                        target_mm=180,
                        outputs={
                            "body.stl": hashlib.sha256(sample).hexdigest(),
                            "cap.stl": hashlib.sha256(case_part).hexdigest(),
                        },
                        parts=[
                            dict(id="body", file="body.stl"),
                            dict(id="cap", file="cap.stl"),
                        ],
                        joints=[dict(male="body", female="cap", type="plane")],
                    )
                ).encode(),
            },
            {
                "layout.3mf": src,
                "report.json": json.dumps(simulated_report(src)).encode(),
            },
            {"image.webp": case},
            {"manual.pdf": b"%PDF-test", "parts.csv": b"id,part"},
        ]
        for stage, files in zip(STAGES, inputs, strict=True):
            self.assertEqual(current(p)["id"], stage["id"])
            for skill_name in stage.get("skills", [stage["skill"]]):
                skill = ROOT / ".agents/skills" / skill_name / "SKILL.md"
                self.assertIn("name: " + skill_name, skill.read_text(encoding="utf8"))
            if stage["groups"]:
                with self.assertRaises(ValueError):
                    self.pass_step(p)
            for name, raw in files.items():
                p = self.attach(p, name, raw)
            self.assertFalse(needs(p))
            if stage["id"] == "model":
                sha = current(p)["files"][0]["sha256"]
                p = self.ws.update(p, "approve", completed_sha256=sha)
            else:
                p = self.pass_step(p)
        self.assertEqual(p["index"], 7)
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
        src = package()
        p = self.attach(p, "layout.3mf", src)
        p = self.attach(p, "slices.json", json.dumps(simulated_report(src)).encode())
        p = self.pass_step(p)
        version = p["rev"]
        p = self.ws.update(p, "redo", stage="split", note="keep silhouette")
        self.assertNotIn("checks", current(p))
        self.assertFalse(any(step["files"] for step in p["steps"][3:]))
        for text in ("keep silhouette", "01-cream.stl", str(self.ws.path)):
            self.assertIn(text, self.ws.prompt(p))
        p = self.ws.update(p, "restore", version=version)
        self.assertEqual(current(p)["id"], "print")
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

    def test_layout_slice_report_validation(self):
        p = self.ws.create("Slice", 55, "layout")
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

    def test_multiple_3mf_rejected_in_layout(self):
        p = self.ws.create("Changed", 100, "layout")
        p = self.attach(p, "layout.3mf", package())
        p = self.attach(p, "new.3mf", package((1, 4)))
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
        p = self.ws.create("CLI", 50, "split")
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

    def test_stage_guardrails_and_all_twelve_skills(self):
        skills = sorted(p.parent.name for p in (ROOT / ".agents/skills").glob("*/SKILL.md"))
        self.assertEqual(len(skills), 12)
        self.assertIn("multiview-tripo", skills)
        for name in skills:
            text = (ROOT / ".agents/skills" / name / "SKILL.md").read_text(encoding="utf8")
            self.assertIn("name: " + name, text)
            self.assertIn("description:", text)
        self.assertTrue((ROOT / "docs/golden-path.md").is_file())
        for stage in STAGES:
            self.assertTrue(stage.get("guardrails"), stage["id"])
            self.assertTrue(stage.get("action"), stage["id"])
            self.assertTrue(stage.get("template"), stage["id"])
            self.assertTrue(stage.get("fix_template"), stage["id"])
            self.assertTrue(stage.get("deliverables"), stage["id"])
            self.assertTrue(stage.get("stop_rule"), stage["id"])
            p = self.ws.create("Guardrail", 180, stage["id"])
            prompt = self.ws.prompt(p)
            self.assertIn("【标准执行流程】", prompt)
            self.assertIn("模式：首次生成", prompt)
            self.assertIn(stage["template"], prompt)
            self.assertIn("【本步必须交付与过关标准】", prompt)
            self.assertIn(stage["stop_rule"], prompt)
            self.assertIn("【要点】", prompt)
            for item in stage["guardrails"]:
                self.assertIn(item, prompt)
            # When focus/note is present on a review stage, prompt switches to targeted fix mode.
            if stage["id"] == "model":
                p = self.attach(p, "original.glb", sample_glb())
            if stage["id"] != "source":
                pf = self.ws.update(p, "briefing", note="局部微调")
                fix_prompt = self.ws.prompt(pf)
                self.assertIn("【局部修改 / 返工流程】", fix_prompt)
                self.assertIn("模式：局部修改 / 返工", fix_prompt)
                self.assertIn(stage["fix_template"], fix_prompt)

    def test_prompt_scale_notice_warns_only_on_mismatch(self):
        sample = (ROOT / "examples/bud/01-cream.stl").read_bytes()
        for stage in ("model", "split"):
            p = self.ws.create("ScaleWarn", 180, stage)
            p = self.attach(p, "body.stl", sample)
            bounds = current(p)["files"][0]["stats"]["bounds"]
            span_z = bounds[1][2] - bounds[0][2]
            self.assertIn("尺寸提醒", self.ws.prompt(p))
            matched = self.ws.create("ScaleOk", span_z, stage)
            matched = self.attach(matched, "body.stl", sample)
            self.assertNotIn("尺寸提醒", self.ws.prompt(matched))

    def test_stage_gates_enforce_real_deliverables_and_agent_clears_issues(self):
        # Model stage must reject image-only submissions (must have a real 3D mesh)
        p = self.ws.create("GateCheck", 180, "model")
        p = self.attach(p, "preview.png", b"png")
        gate = self.ws.gate(p)
        self.assertFalse(gate[0]["ok"])
        with self.assertRaises(ValueError):
            self.pass_step(p)
        # Layout stage must reject 3MF without verified slices.json
        pl = self.ws.create("GateLayout", 180, "layout")
        src = package()
        pl = self.attach(pl, "plate.3mf", src)
        self.assertTrue(self.ws.gate(pl)[0]["ok"])
        self.assertFalse(self.ws.gate(pl)[1]["ok"])
        with self.assertRaises(ValueError):
            self.pass_step(pl)
        # Print stage must reject text-only submissions (must have real proof photo)
        pp = self.ws.create("GatePrint", 180, "print")
        pp = self.attach(pp, "notes.md", b"ok")
        self.assertFalse(self.ws.gate(pp)[0]["ok"])
        with self.assertRaises(ValueError):
            self.pass_step(pp)
        # Agent submission on a review stage clears resolved revision marks & notes
        pv = self.ws.create("GateViews", 180, "views")
        pv = self.attach(pv, "01-front.png", b"v1")
        pv = self.ws.update(pv, "briefing", focus=["01-front.png · 坐标 50%,50%"], note="fix ear")
        pv = self.ws.attach(pv, "01-front.png", io.BytesIO(b"v2"), 2, agent=True)
        self.assertEqual(current(pv)["note"], "")
        self.assertNotIn("focus", current(pv))

    def test_sync_updates_earlier_stage_and_note(self):
        p = self.ws.create("SyncCase", 180)
        case = (ROOT / "examples/mario/hero.webp").read_bytes()
        p = self.attach(p, "ref.webp", case)
        p = self.pass_step(p)
        p = self.attach(p, "01-front.png", b"front-v1")
        p = self.attach(p, "04-rear.png", b"rear-v1")
        p = self.pass_step(p)
        self.assertEqual(p["index"], 2)
        front_sha = p["steps"][1]["files"][0]["sha256"]
        rear_sha = p["steps"][1]["files"][1]["sha256"]
        updated_rear = self.home / "04-rear.png"
        updated_rear.write_bytes(b"rear-v2")
        p = self.ws.sync(p, stage="views", files=[updated_rear], note="remove cap seam")
        self.assertEqual(p["index"], 2)
        views_files = {f["name"]: f for f in p["steps"][1]["files"]}
        self.assertEqual(set(views_files), {"01-front.png", "04-rear.png"})
        self.assertEqual(views_files["01-front.png"]["sha256"], front_sha)
        self.assertNotEqual(views_files["04-rear.png"]["sha256"], rear_sha)
        self.assertEqual(p["steps"][1]["note"], "remove cap seam")
        self.ws.verify(p)
        replaced = self.home / "02-left.png"
        replaced.write_bytes(b"left-only")
        p = self.ws.sync(p, stage="views", files=[replaced], note="replace all", replace=True)
        self.assertEqual([f["name"] for f in p["steps"][1]["files"]], ["02-left.png"])
        self.ws.verify(p)
        with self.assertRaises(ValueError):
            self.ws.sync(p, stage="split", note="future stage")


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
