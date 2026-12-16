"""Blender-only artificial coupon, with a synthetic source hash for the test workspace."""

import bpy
import json
import hashlib
import sys
from pathlib import Path

root = Path(sys.argv[-2])
sha = sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene["tripo_sha256"] = sha
scene["target_mm"] = 15
scene.unit_settings.scale_length = 0.001
bpy.ops.mesh.primitive_cube_add(size=10, location=(0, 0, 5))
host = bpy.context.object
host.name = "body"
host.scale = (2, 2, 1)
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=3, depth=6, location=(1, 0, 12))
bpy.context.object.name = "badge"
src = root / "fixture.blend"
bpy.ops.wm.save_as_mainfile(filepath=str(src))
plan = dict(
    source_sha256=sha,
    working_sha256=hashlib.sha256(src.read_bytes()).hexdigest(),
    scope="full",
    target_mm=15,
    parts=[
        dict(id="top", name="承载", nodes=[], role="structural", color="#112299"),
        dict(
            id="base", name="底座", nodes=["body"], role="structural", color="#751100"
        ),
        dict(
            id="badge", name="徽标", nodes=["badge"], role="decoration", color="#FFCC00"
        ),
    ],
    joints=[
        dict(
            type="d",
            male="base",
            female="top",
            axis=[0, 0, 1],
            center=[-4, 0, 4],
            depth=3,
            diameter=4,
        ),
        dict(
            type="recess",
            male="badge",
            female="top",
            axis=[0, 0, -1],
            center=[1, 0, 10],
            depth=1,
            clearance=0.15,
        ),
    ],
)
(root / "fixture.json").write_text(json.dumps(plan), encoding="utf8")
