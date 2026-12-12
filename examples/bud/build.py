"""Build the original Bud demo. Run with Blender in a factory-startup background process."""

from pathlib import Path
from math import cos, sin, tau, pi
import struct
import sys

import bpy
import bmesh

out = Path(sys.argv[sys.argv.index("--") + 1])
out.mkdir(parents=True, exist_ok=False)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)


def lathe(name, profile, segments=96):
    vertices, rings, faces = [], [], []
    for radius, z in profile:
        ring = []
        for i in range(segments if radius else 1):
            a = tau * i / segments
            ring.append(len(vertices))
            vertices.append((radius * cos(a), radius * sin(a), z))
        rings.append(ring)
    for low, high in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            order = [low[i % len(low)], low[j % len(low)], high[j % len(high)], high[i % len(high)]]
            faces.append(list(dict.fromkeys(order)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def arc(x, z, rx, rz, start, stop, n):
    return [
        (x + rx * cos(start + (stop - start) * i / n), z + rz * sin(start + (stop - start) * i / n))
        for i in range(n + 1)
    ]


def cut(obj, tool):
    op = obj.modifiers.new("Pocket", "BOOLEAN")
    op.operation = "DIFFERENCE"
    op.solver = "EXACT"
    op.object = tool
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=op.name)
    bpy.data.objects.remove(tool, do_unlink=True)


def export(obj, color):
    mat = bpy.data.materials.new(obj.name)
    mat.diffuse_color = (*color, 1)
    obj.data.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    assert all(e.is_manifold and e.is_contiguous for e in bm.edges)
    assert bm.calc_volume(signed=True) > 0 and min(f.calc_area() for f in bm.faces) > 0
    bm.transform(obj.matrix_world)
    bm.normal_update()
    with (out / (obj.name + ".stl")).open("wb") as f:
        f.write(struct.pack("<80sI", b"FigurineFlow Bud, assembly coordinates, mm", len(bm.faces)))
        for face in bm.faces:
            f.write(struct.pack("<12fH", *face.normal, *(v for p in face.verts for v in p.co), 0))
    bm.free()


# The hidden seating surface stops at Z=32. Body has a broad, integral flat boss.
body = lathe(
    "01-cream",
    [(0, 0)]
    + arc(10, 8, 8, 8, -pi / 2, 0, 16)
    + arc(0, 8, 18, 35, 0.035, 0.748, 22)
    + [(12.8, 32), (10, 32), (10, 34), (0, 34)],
)
cap = lathe(
    "02-orange",
    [(0, 34.2), (10.2, 34.2), (10.2, 32), (25, 32)]
    + arc(25, 37, 5, 5, -pi / 2 + 0.1, 0, 15)
    + arc(0, 37, 30, 27, 0.04, pi / 2 - 0.04, 32)
    + [(0, 64)],
)
for i, x in enumerate([-6, 6]):
    for is_tool in [True, False]:
        radius = 1.95 if is_tool else 1.8
        profile = (
            [(0, 0), (radius, 0), (radius, 7)]
            if is_tool
            else ([(0, 0), (radius, 0)] + arc(0, 4, radius, 1.5, 0, pi / 2 - 0.12, 10))
        )
        piece = lathe(
            "seat" if is_tool else f"0{3 + i}-ink", profile + [(0, 7 if is_tool else 5.5)], 48
        )
        piece.rotation_euler.x = pi / 2
        piece.location = (x, -12, 17)
        piece.scale.y = 1.38
        bpy.context.view_layer.update()
        if is_tool:
            cut(body, piece)
        else:
            export(piece, (0.027, 0.031, 0.055))
export(body, (0.94, 0.78, 0.52))
export(cap, (0.95, 0.17, 0.038))
bpy.context.scene.unit_settings.system = "METRIC"
bpy.context.scene.unit_settings.scale_length = 0.001
bpy.ops.wm.save_as_mainfile(filepath=str((out / "Bud.blend").resolve()))
