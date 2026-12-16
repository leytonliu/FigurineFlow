"""Run in a fresh Blender process. Keep all imported objects in one assembly frame."""

import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix


def main(source, sha, target, destination):
    with source.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != sha:
            raise ValueError("Tripo 原件摘要已变化")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(source)):
        raise ValueError("无法导入 Tripo GLB")
    scene = bpy.context.scene
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    if len(meshes) < 2:
        raise ValueError("未读到多个网格节点")
    matrices = [obj.matrix_world.copy() for obj in meshes]
    low, high = math.inf, -math.inf
    for obj, world in zip(meshes, matrices):
        for vert in obj.data.vertices:
            z = (world @ vert.co).z
            low, high = min(low, z), max(high, z)
    if not math.isfinite(high - low) or high <= low:
        raise ValueError("请核对原件朝向与高度")
    scale = target / (high - low)
    transform = Matrix.Scale(scale, 4) @ Matrix.Translation((0, 0, -low))
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 0.001
    scene.unit_settings.length_unit = "MILLIMETERS"
    scene["tripo_sha256"] = sha
    scene["target_mm"] = target
    records = []
    for obj, world in zip(meshes, matrices):
        records.append(
            dict(
                name=obj.name,
                source_world=[list(row) for row in world],
                vertices=len(obj.data.vertices),
                faces=len(obj.data.polygons),
            )
        )
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(transform @ world)
        obj["tripo_sha256"] = sha
    bpy.context.view_layer.update()
    heights = [corner[2] for obj in meshes for corner in obj.bound_box]
    if abs(min(heights)) > 0.001 or abs(max(heights) - target) > 0.001:
        raise ValueError("定尺后包围盒复核未通过")
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            view = area.spaces.active
            view.clip_end = max(view.clip_end, 10 * target)
            view.region_3d.view_distance = target * 1.8
            view.region_3d.view_location = (0, 0, target / 2)
    report = dict(
        source_sha256=sha,
        target_mm=target,
        bounds_z_mm=[min(heights), max(heights)],
        blender_world_to_mm=[list(row) for row in transform],
        objects=records,
    )
    result = bpy.ops.wm.save_as_mainfile(
        filepath=str(destination / "tripo-working.blend")
    )
    if "FINISHED" not in result:
        raise ValueError("无法保存 Blender 副本")
    (destination / "tripo-source.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8"
    )


if __name__ == "__main__":
    src, digest, height, folder = sys.argv[sys.argv.index("--") + 1 :]
    main(Path(src), digest, float(height), Path(folder))
