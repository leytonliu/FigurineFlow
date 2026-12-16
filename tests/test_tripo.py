import io
import json
import os
from pathlib import Path
import struct
import tempfile
import unittest

from studio.inspectors import inspect
from studio.workflow import Workspace, current


def sample_glb(generator="Tripo", sizes=(4, 4)):
    """Two tetrahedra. Removing the last face simulates a segmentation opening."""
    doc = dict(
        asset=dict(version="2.0", generator=generator),
        nodes=[],
        meshes=[],
        bufferViews=[],
        accessors=[],
        scenes=[dict(nodes=list(range(len(sizes))))],
    )
    binary = bytearray()
    for i, count in enumerate(sizes):
        doc["nodes"].append(dict(mesh=i, name=f"tripo_part_{i}"))
        doc["meshes"].append(
            dict(primitives=[dict(attributes=dict(POSITION=i * 2), indices=i * 2 + 1)])
        )
        doc["bufferViews"].append(dict(buffer=0, byteOffset=len(binary), byteLength=48))
        doc["accessors"].append(
            dict(bufferView=i * 2, type="VEC3", count=4, componentType=5126)
        )
        for x, y, z in [(0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)]:
            binary.extend(struct.pack("<fff", (x + i) / 100, y / 100, z / 100))
        ids = [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3][: count * 3]
        doc["bufferViews"].append(
            dict(buffer=0, byteOffset=len(binary), byteLength=len(ids) * 4)
        )
        doc["accessors"].append(
            dict(
                bufferView=i * 2 + 1, type="SCALAR", count=len(ids), componentType=5125
            )
        )
        binary.extend(struct.pack(f"<{len(ids)}I", *ids))
    doc["buffers"] = [dict(byteLength=len(binary))]
    header = json.dumps(doc).encode()
    header += b" " * (-len(header) % 4)
    return (
        struct.pack(
            "<4sIII4s", b"glTF", 2, 28 + len(header) + len(binary), len(header), b"JSON"
        )
        + header
        + struct.pack("<I4s", len(binary), b"BIN\0")
        + binary
    )


class MasterTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.ws = Workspace(self.root / "data")
        self.p = self.ws.create("Master", 180, "model")

    def add(self, content, name="original.glb"):
        self.ws.attach(self.p, name, io.BytesIO(content), len(content))
        return current(self.p)["files"][-1]["sha256"]

    def test_only_segmented_tripo_with_review_can_pass(self):
        for candidate in (
            sample_glb("Blender"),
            sample_glb(sizes=(4,)),
            sample_glb(sizes=(3, 3)),
        ):
            sha = self.add(candidate)
            self.assertFalse(self.ws.gate(self.p)[0]["ok"])
            with self.assertRaises(ValueError):
                self.ws.update(self.p, "approve", completed_sha256=sha)
        sha = self.add(sample_glb(sizes=(4, 3)))
        self.assertIn("model-tripo", self.ws.prompt(self.p))
        self.assertIn("tripo_part_1（3 条）", self.ws.gate(self.p)[1]["detail"])
        with self.assertRaises(ValueError):
            self.ws.update(self.p, "approve")
        new = self.add(sample_glb())
        with self.assertRaises(ValueError):
            self.ws.update(self.p, "approve", completed_sha256=sha)
        self.add(b"work file", "working.blend")
        split = self.ws.update(self.p, "approve", completed_sha256=new)
        self.assertIn(new, self.ws.prompt(split))
        self.assertIn(
            f"prepare {split['id']} --rev {split['rev']}", self.ws.prompt(split)
        )
        self.assertIn(
            new, self.ws.prompt(self.ws.update(split, "duplicate", title="Copy"))
        )
        with self.assertRaises(ValueError):
            self.ws.sync(split, stage="model", files=[self.root / "original.glb"])
        redo = self.ws.update(split, "redo", stage="model", note="new source")
        self.assertNotIn("tripo_sha256", current(redo))

    def test_ignore_and_report_repeated_index_face(self):
        data = sample_glb()
        self.add(data[:-4] + struct.pack("<I", 2))
        parts = current(self.p)["files"][0]["stats"]["tripo_parts"]
        part = next(p for p in parts if p["node"] == 1)
        self.assertEqual(part["repeated_index_faces"], 1)
        self.assertEqual(part["boundary_edges"], 3)
        self.assertEqual(part["shared_over_two"], 0)

    def test_reject_invalid_and_ambiguous_sources(self):
        with self.assertRaises(ValueError):
            self.add(sample_glb()[:-1])
        self.assertEqual(current(self.p)["files"], [])
        data = sample_glb()
        invalid = self.root / "invalid.glb"
        invalid.write_bytes(data[:-4] + struct.pack("<I", 9))
        with self.assertRaises(ValueError):
            inspect(invalid)
        self.add(data)
        self.add(sample_glb(sizes=(3, 4)), "second.glb")
        self.assertFalse(self.ws.gate(self.p)[0]["ok"])

    def test_legacy_pending_model_reinspected(self):
        sha = self.add(sample_glb())
        current(self.p)["files"][0]["stats"] = {}
        self.ws.commit(self.p, "legacy")
        pending = self.ws.read(self.p["id"])
        self.assertEqual(self.ws.gate(pending)[0]["source_sha256"], sha)

    @unittest.skipUnless(
        os.getenv("FIGURINEFLOW_TEST_BLENDER") == "1", "opt-in local Blender run"
    )
    def test_prepare_working_copy(self):
        from flow import prepare
        from unittest.mock import patch

        sha = self.add(sample_glb())
        with self.assertRaises(ValueError):
            prepare(self.ws, self.p, self.p["rev"])
        split = self.ws.update(self.p, "approve", completed_sha256=sha)
        with patch("flow.ROOT", self.root):
            info = prepare(self.ws, split, split["rev"])
        report = json.loads(Path(info["source_record"]).read_text(encoding="utf8"))
        self.assertTrue(Path(info["working_copy"]).is_file())
        self.assertEqual(report["source_sha256"], sha)
        self.assertEqual(len(report["objects"]), 2)
        self.assertAlmostEqual(report["bounds_z_mm"][1], 180, places=3)
        self.assertAlmostEqual(report["bounds_z_mm"][0], 0, places=3)

        from studio import jobs
        import time

        job = jobs.start_job(self.ws, split, "prepare")
        for _ in range(300):
            if job["status"] != "running":
                break
            time.sleep(0.1)
            job = jobs.get_job(self.ws, split["id"])
        self.assertEqual(job["status"], "done", job)
        prepared = self.ws.read(split["id"])
        self.assertEqual(
            {f["name"] for f in current(prepared)["files"]},
            {"tripo-working.blend", "tripo-source.json"},
        )
        self.assertIn("split-build", self.ws.prompt(prepared))
        with self.assertRaises(ValueError):
            jobs.start_job(self.ws, prepared, "prepare")
