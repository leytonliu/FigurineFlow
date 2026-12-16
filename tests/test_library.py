"""Project library, stage briefs, partial redo and generated-file transactions."""

import io
from pathlib import Path
import tempfile
import unittest

from studio.workflow import STAGES, Workspace, current, needs


class LibraryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.ws = Workspace(self.home / "projects")

    def attach(self, p, name, data=b"example"):
        return self.ws.attach(p, name, io.BytesIO(data), len(data))

    def approve(self, p, **args):
        return self.ws.update(p, "approve", checks=STAGES[p["index"]]["checks"], **args)

    def test_library_summary_and_legacy_records(self):
        p = self.ws.create("Original", 77)
        without_flags = {k: v for k, v in p.items() if k not in ("demo", "archived")}
        self.assertIsNone(self.ws.summary(without_flags)["cover"])
        self.assertFalse(self.ws.summary(without_flags)["archived"])
        self.assertFalse(self.ws.summary(without_flags)["demo"])
        p = self.attach(p, "description.md")
        p = self.attach(p, "front.WEBP")
        first = current(p)["files"][1]["key"]
        p = self.attach(p, "back.jpg")
        card = self.ws.list()[0]
        self.assertEqual(card["cover"], first)
        self.assertEqual(card["file_count"], 3)
        self.assertEqual(card["height"], 77)
        self.assertEqual(card["start"], 0)
        demo = self.ws.demo()
        self.assertTrue(self.ws.summary(demo)["demo"])
        legacy = {k: v for k, v in demo.items() if k not in ("demo", "archived")}
        self.assertTrue(self.ws.summary(legacy)["demo"])
        self.assertFalse(
            self.ws.summary(self.ws.update(demo, "duplicate", title="Variant"))["demo"]
        )

    def test_configure_until_review_then_rename(self):
        p = self.ws.create("Fit", 100, "split")
        p = self.ws.update(p, "configure", title=" Fit v2 ", height="150.5", brief="joint")
        self.assertEqual((p["title"], p["height"], p["brief"]), ("Fit v2", 150.5, "joint"))
        for bad in (True, 0, float("nan"), "inf", -0.1):
            with self.subTest(height=bad), self.assertRaises(ValueError):
                self.ws.update(p, "configure", height=bad)
        for bad in ("", " \n ", "X" * 101, 0, "two\nlines"):
            with self.subTest(title=bad), self.assertRaises(ValueError):
                self.ws.update(p, "rename", title=bad)
        p = self.approve(self.attach(p, "part.blend"), note="checked")
        with self.assertRaises(ValueError):
            self.ws.update(p, "configure", height="150")
        with self.assertRaises(ValueError):
            self.ws.update(p, "configure", brief="other")
        p = self.ws.update(p, "rename", title="Renamed")
        self.assertEqual(p["title"], "Renamed")
        self.assertEqual(p["height"], 150.5)
        self.assertEqual(current(p)["id"], "layout")

    def test_archive_resumes_without_losing_prior_work(self):
        p = self.ws.create("Archive", 80)
        p = self.attach(p, "reference.png")
        with self.assertRaises(ValueError):
            self.ws.update(p, "archive", archived="false")
        p = self.ws.update(p, "archive", archived=True)
        version = p["rev"]
        self.assertTrue(self.ws.list()[0]["archived"])
        with self.assertRaises(ValueError):
            self.attach(p, "A.txt")
        with self.assertRaises(ValueError):
            self.ws.update(p, "restore", version=1)
        p = self.ws.update(p, "rename", title="Archived copy")
        clone = self.ws.update(p, "duplicate", title="Unarchived")
        self.assertFalse(clone["archived"])
        p = self.ws.update(p, "archive", archived=False)
        p = self.ws.update(p, "restore", version=version)
        self.assertFalse(p["archived"])
        self.assertTrue(self.ws.read(p["id"], version)["archived"])
        self.assertEqual(current(p)["files"][0]["name"], "reference.png")
        self.ws.verify(p)

    def test_duplicate_is_a_saved_snapshot_with_independent_bytes(self):
        p = self.ws.create("A", 90)
        p = self.attach(p, "photo.jpg", b"original")
        v = p["rev"]
        p = self.attach(p, "photo.jpg", b"updated")
        clone = self.ws.update(p, "duplicate", title="B", version=v)
        self.assertNotEqual(clone["id"], p["id"])
        self.assertEqual(clone["rev"], 1)
        self.assertEqual(self.ws.read(p["id"]), p)
        self.assertEqual(len(self.ws.history(clone["id"])), 1)
        key = current(clone)["files"][0]["key"]
        path = self.ws.path / clone["id"] / key
        self.assertEqual(path.read_bytes(), b"original")
        path.write_bytes(b"new copy")
        self.ws.verify(self.ws.read(p["id"], v))
        self.ws.verify(p)
        with self.assertRaises(ValueError):
            self.ws.update(p, "duplicate", title="C", version=999)
        with self.assertRaises(ValueError):
            self.ws.update(clone, "duplicate", title="C")
        self.assertEqual(len([f for f in self.ws.path.iterdir() if f.is_dir()]), 2)

    def test_brief_selection_and_notes_survive_approval(self):
        p = self.attach(self.ws.create("Project", 100), "hero.png")
        p = self.ws.update(p, "note", note="reviewed")
        p = self.ws.update(
            p, "briefing", fields={"保留特征": "耳部轮廓"}, focus=["hero.png", "左侧"]
        )
        self.assertEqual(current(p)["note"], "reviewed")
        p = self.approve(p)
        p = self.ws.update(p, "briefing", fields={"相机": "正面"}, note="本轮确认")
        prompt = self.ws.prompt(p)
        for detail in (
            "hero.png",
            "保留特征",
            "耳部轮廓",
            "左侧",
            "reviewed",
            "相机",
            "正面",
            "本轮确认",
        ):
            self.assertIn(detail, prompt)
        p = self.attach(self.attach(p, "model.obj"), "after.webp")
        p = self.approve(p, fields={"相机": "斜前方"}, focus=["after.webp"])
        self.assertIn("斜前方", self.ws.prompt(p))

    def test_invalid_brief_never_changes_saved_revision(self):
        p = self.ws.create("Project", 90)
        for args in (
            {"fields": [1]},
            {"fields": {"a": "z" * 2001}},
            {"fields": {"a": 1}},
            {"fields": {" ": "bad"}},
            {"fields": {"k" + str(i): "test" for i in range(41)}},
            {"focus": "A"},
            {"focus": ["A"] * 129},
            {"focus": [2]},
            {"focus": ["X\nY"]},
            {"note": "a" * 10001},
        ):
            with self.subTest(options=list(args)), self.assertRaises(ValueError):
                self.ws.update(p, "briefing", **args)
        self.assertEqual(self.ws.read(p["id"]), p)

    def test_partial_redo_keeps_other_files_and_requires_each_target(self):
        p = self.ws.create("Project", 100)
        p = self.attach(self.attach(p, "right.png"), "left.png")
        right, left = current(p)["files"]
        p = self.approve(p, note="reviewed", fields={"side": "both"})
        p = self.ws.update(p, "briefing", fields={"name": "v2"}, focus=["a"], note="pending")
        p = self.attach(p, "model.obj")
        before = p["rev"]
        with self.assertRaises(ValueError):
            self.ws.update(
                p, "redo", stage="source", focus=[current(p)["files"][0]["key"]], note="bad"
            )
        p = self.ws.update(p, "redo", stage="source", focus=[left["key"]], note="left only")
        self.assertEqual(current(p)["files"], [right])
        self.assertEqual(p["revision_targets"], ["left.png"])
        self.assertEqual(needs(p), ["left.png"])
        self.assertEqual(current(p)["focus"], ["left.png"])
        self.assertNotIn("checks", current(p))
        self.assertNotIn("fields", current(p))
        self.assertEqual(p["steps"][1], dict(id="views", files=[], note=""))
        with self.assertRaises(ValueError):
            self.approve(p, note="missing left")
        self.assertIn(left["key"], self.ws.prompt(p))
        clone = self.ws.update(p, "duplicate", title="New")
        self.assertIn(str(self.ws.path / clone["id"] / left["key"]), self.ws.prompt(clone))
        self.assertTrue((self.ws.path / clone["id"] / left["key"]).exists())
        p = self.attach(p, "left.png", b"replacement")
        self.assertFalse(needs(p))
        self.assertIn(left["key"], self.ws.prompt(p))
        p = self.approve(p, note="accepted")
        self.assertNotIn(left["key"], self.ws.prompt(p))
        self.assertNotIn("revision_targets", p)
        p = self.ws.update(p, "restore", version=before)
        self.assertEqual(current(p)["fields"], {"name": "v2"})
        self.assertEqual(p["steps"][0]["files"], [right, left])

    def test_second_partial_redo_keeps_prior_pending_targets(self):
        p = self.ws.create("Project", 100)
        for name in ("a.png", "b.png", "c.png"):
            p = self.attach(p, name)
        a, b, c = current(p)["files"]
        for f in (a, b):
            p = self.ws.update(p, "redo", stage="source", focus=[f["key"]], note="replace")
        self.assertEqual(current(p)["files"], [c])
        self.assertEqual(needs(p), ["a.png", "b.png"])
        for f in (a, b):
            self.assertIn(f["key"], self.ws.prompt(p))
        p = self.attach(p, "b.png", b"replacement")
        with self.assertRaises(ValueError):
            self.approve(p, note="still missing a")
        p = self.approve(self.attach(p, "a.png", b"replacement"), note="ready")
        self.assertNotIn("revision_inputs", p)

    def test_redo_reference_is_still_checked_and_never_counts_as_new_output(self):
        p = self.attach(self.ws.create("Revision", 64), "source.png")
        f = current(p)["files"][0]
        p = self.ws.update(p, "redo", stage="source", note="fix light", focus=[f["key"]])
        self.assertEqual(self.ws.references(p), [f])
        self.assertIn("source.png", needs(p))
        self.ws.verify(p)
        (self.ws.path / p["id"] / f["key"]).write_bytes(b"changed")
        with self.assertRaises(ValueError):
            self.ws.verify(p)

    def test_stale_updates_cannot_skip_over_newer_revision(self):
        p = self.ws.create("Project", 90)
        stale = self.ws.read(p["id"])
        p = self.ws.update(p, "rename", title="Only this")
        for action in ("archive", "rename", "briefing"):
            with self.assertRaises(ValueError):
                self.ws.update(stale, action, title="Rejected", archived=True, note="Rejected")
        self.assertEqual(stale["rev"], 1)
        self.assertEqual(self.ws.read(p["id"]), p)

    def test_batch_is_atomic_even_on_validation_or_revision_conflict(self):
        p = self.attach(self.ws.create("Queue", 100, "split"), "part.obj")
        original = current(p)["files"][0]["key"]
        folder = self.ws.path / p["id"]
        part = self.home / "left.obj"
        second = self.home / "right.obj"
        bad = self.home / "bad.stl"
        for path in (part, second, bad):
            path.write_bytes(b"sample")
        with self.assertRaises(ValueError):
            self.ws.attach_batch(p, [part, bad], replace=original)
        self.assertEqual([f.name for f in folder.iterdir()], [original])
        self.assertEqual(self.ws.read(p["id"]), p)
        old = self.ws.read(p["id"])
        p = self.ws.attach_batch(p, [part, second], replace=original)
        self.assertEqual([f["name"] for f in current(p)["files"]], ["left.obj", "right.obj"])
        self.assertEqual(p["rev"], old["rev"] + 1)
        self.ws.verify(old)
        with self.assertRaises(ValueError):
            self.ws.attach_batch(old, [part, second], replace=original)
        self.assertEqual(len(list(folder.iterdir())), 3)
        self.assertEqual(old["rev"], 2)
        self.assertEqual(self.ws.read(p["id"]), p)

    def test_legacy_eight_stage_project_migrates_seamlessly(self):
        import json
        import sqlite3
        from contextlib import closing
        from studio.inspectors import digest

        pid = "legacy123456"
        folder = self.ws.path / pid
        folder.mkdir()
        (folder / "a.stl").write_bytes(b"fitdata")
        (folder / "b.json").write_bytes(b"{}")
        legacy = {
            "id": pid,
            "title": "Legacy",
            "height": 180.0,
            "brief": "",
            "archived": False,
            "demo": False,
            "rev": 1,
            "start": 2,
            "index": 5,
            "updated": "2026-12-01T00:00:00+00:00",
            "event": "old",
            "steps": [
                {"id": "source", "files": [], "note": ""},
                {"id": "model", "files": [], "note": ""},
                {"id": "split", "files": [], "note": "split note"},
                {
                    "id": "fit",
                    "files": [
                        {
                            "name": "fit.md",
                            "key": "a.stl",
                            "sha256": digest(folder / "a.stl"),
                            "size": 7,
                            "stats": {},
                        }
                    ],
                    "note": "fit note",
                },
                {"id": "layout", "files": [], "note": ""},
                {
                    "id": "slice",
                    "files": [
                        {
                            "name": "slices.json",
                            "key": "b.json",
                            "sha256": digest(folder / "b.json"),
                            "size": 2,
                            "stats": {},
                        }
                    ],
                    "note": "slice note",
                },
                {"id": "print", "files": [], "note": ""},
                {"id": "guide", "files": [], "note": ""},
            ],
        }
        with closing(sqlite3.connect(self.ws.db)) as db, db:
            db.execute("INSERT INTO revisions VALUES (?,?,?)", (pid, 1, json.dumps(legacy)))
        loaded = self.ws.read(pid)
        self.assertEqual([s["id"] for s in loaded["steps"]], [s["id"] for s in STAGES])
        self.assertEqual((loaded["start"], loaded["index"]), (3, 4))
        self.assertEqual([f["name"] for f in loaded["steps"][3]["files"]], ["fit.md"])
        self.assertEqual([f["name"] for f in loaded["steps"][4]["files"]], ["slices.json"])
        self.assertIn("fit note", loaded["steps"][3]["note"])
        self.ws.verify(loaded)

        # Also ensure a legacy 6-stage record migrates cleanly into the 7-stage schema.
        pid6 = "legacy6stage"
        (self.ws.path / pid6).mkdir()
        legacy6 = {
            "id": pid6,
            "title": "Legacy6",
            "height": 180.0,
            "brief": "",
            "archived": False,
            "demo": False,
            "rev": 1,
            "start": 0,
            "index": 1,
            "updated": "2026-12-02T00:00:00+00:00",
            "event": "old6",
            "steps": [
                {"id": sid, "files": [], "note": ""}
                for sid in ("source", "model", "split", "layout", "print", "guide")
            ],
        }
        with closing(sqlite3.connect(self.ws.db)) as db, db:
            db.execute("INSERT INTO revisions VALUES (?,?,?)", (pid6, 1, json.dumps(legacy6)))
        loaded6 = self.ws.read(pid6)
        self.assertEqual([s["id"] for s in loaded6["steps"]], [s["id"] for s in STAGES])
        self.assertEqual((loaded6["start"], loaded6["index"]), (0, 2))


if __name__ == "__main__":
    unittest.main()
