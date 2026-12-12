"""Plate readback tests use tiny synthetic packages, without any private models."""

import base64
import csv
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from studio.plates import make_bom, read_plates, read_thumbnail

PIXEL = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)
LAYOUT = """<config>
<object id="12">
  <metadata key="extruder" value="4"/>
  <metadata key="enable_support" value="1"/>
  <part id="A"><metadata key="name" value="扣子"/></part>
  <part id="B"><metadata key="name" value="=99+1"/><metadata key="extruder" value="3"/></part>
  <part id="modifier" subtype="modifier"/>
</object>
<plate>
  <metadata key="plater_id" value="5"/>
  <metadata key="plater_name" value="五号"/>
  <metadata key="thumbnail_file" value="other.png"/>
  <model_instance><metadata key="object_id" value="12"/></model_instance>
  <model_instance><metadata key="object_id" value="12"/></model_instance>
</plate>
</config>"""


class PlateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "fixture.3mf"

    def package(self, layout=LAYOUT, preview=PIXEL):
        with zipfile.ZipFile(self.path, "w") as archive:
            archive.writestr("3D/3dmodel.model", "<model/>")
            archive.writestr(
                "Metadata/project_settings.config",
                json.dumps(
                    dict(
                        printer_model="test",
                        layer_height="0.12",
                        enable_support="0",
                        nozzle_diameter=["0.4"],
                        filament_colour=["#ABCDEF"],
                    )
                ),
            )
            if layout:
                archive.writestr("Metadata/model_settings.config", layout)
            if preview is not None:
                archive.writestr("Metadata/plate_5.png", preview)
            archive.writestr("other.png", PIXEL)

    def test_bom_expands_instances_and_preserves_overrides(self):
        self.package()
        readback = read_plates(self.path)
        self.assertEqual(readback["printer"], "test")
        plate = readback["plates"][0]
        self.assertEqual((plate["id"], plate["name"]), (5, "五号"))
        self.assertTrue(plate["thumbnail"])
        self.assertEqual(read_thumbnail(self.path, 5), PIXEL)
        self.assertEqual(len(plate["objects"]), 2)
        obj = plate["objects"][0]
        self.assertIsNone(obj["slot"])
        self.assertEqual(obj["parts"], ["扣子", "=99+1"])
        text = make_bom(self.path).decode("utf-8-sig")
        rows = list(csv.DictReader(io.StringIO(text)))
        self.assertEqual([r["slot"] for r in rows], ["4", "3", "4", "3"])
        self.assertTrue(all(r["supports"] == "1" and r["layer_mm"] == "0.12" for r in rows))
        self.assertEqual(rows[-1]["part"], "'=99+1")

    def test_thumbnail_rejects_non_png_truncation_and_excessive_dimensions(self):
        large = PIXEL[:16] + (5000).to_bytes(4, "big") + PIXEL[20:]
        for image in (None, b"<script>", PIXEL[:-1], large):
            self.package(preview=image)
            self.assertFalse(read_plates(self.path)["plates"][0]["thumbnail"])
            with self.assertRaises(ValueError):
                read_thumbnail(self.path, 5)
        with self.assertRaises(ValueError):
            read_thumbnail(self.path, "../other")

    def test_without_bambu_layout_or_invalid_archive(self):
        self.package(layout=None)
        self.assertEqual(read_plates(self.path)["plates"], [])
        self.package(layout=LAYOUT.replace('value="12"', 'value="42"'))
        with self.assertRaises(ValueError):
            read_plates(self.path)
        self.path.write_bytes(b"corrupt")
        with self.assertRaises(ValueError):
            read_plates(self.path)
