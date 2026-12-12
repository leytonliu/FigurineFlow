#!/usr/bin/env python3
"""Split a mesh with Blender and add print-oriented alignment connectors.

Run with Blender 4.x:
  blender --background --factory-startup --python split_model.py -- [arguments]

The parser also works with ordinary Python so installation and help can be
checked without importing Blender:
  python split_model.py --help
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path


AXIS_INDEX = {"X": 0, "Y": 1, "Z": 2}
PLANE_AXES = {"X": ("Y", "Z"), "Y": ("X", "Z"), "Z": ("X", "Y")}


def blender_arguments(argv: list[str]) -> list[str]:
    if "--" in argv:
        return argv[argv.index("--") + 1 :]
    return argv[1:]


def csv_triplet(value: str) -> tuple[float, float, float]:
    try:
        parts = tuple(float(item.strip()) for item in value.split(","))
    except ValueError as exc:
        raise argparse.ArgumentTypeError("expected three comma-separated numbers") from exc
    if len(parts) != 3 or any(item <= 0 for item in parts):
        raise argparse.ArgumentTypeError("expected three positive values: X,Y,Z")
    return parts


def uv_pair(value: str) -> tuple[float, float]:
    try:
        parts = tuple(float(item.strip()) for item in value.split(","))
    except ValueError as exc:
        raise argparse.ArgumentTypeError("expected two comma-separated numbers") from exc
    if len(parts) != 2:
        raise argparse.ArgumentTypeError("expected two values: U,V")
    return parts


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Split a printable mesh into two capped pieces with optional keyed joints.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
        epilog=(
            "Connector coordinate mapping: X cut => U=Y,V=Z; Y cut => U=X,V=Z; Z cut => U=X,V=Y."
        ),
    )
    parser.add_argument(
        "--input", required=True, type=Path, help="STL, OBJ, PLY, GLB/GLTF, or add-on-supported 3MF"
    )
    parser.add_argument(
        "--output-dir", required=True, type=Path, help="New directory for parts and manifest"
    )
    parser.add_argument(
        "--axis", choices=tuple(AXIS_INDEX), default="Z", help="World-axis normal of cut plane"
    )
    parser.add_argument(
        "--position", type=float, help="Absolute cut coordinate; midpoint when omitted"
    )
    parser.add_argument(
        "--input-scale",
        type=float,
        default=1.0,
        help="Scale numeric input coordinates into millimetres",
    )
    parser.add_argument(
        "--allow-suspicious-scale",
        action="store_true",
        help="Permit final dimensions below 10 mm or above 10 m; use only after confirming the intended size",
    )
    parser.add_argument("--connector", choices=("male-pin", "dowel", "none"), default="none")
    parser.add_argument(
        "--pins",
        type=int,
        default=2,
        help="Automatic connector count; ignored with explicit positions",
    )
    parser.add_argument(
        "--connector-at",
        action="append",
        default=[],
        type=uv_pair,
        metavar="U,V",
        help="Explicit connector coordinate; repeatable",
    )
    parser.add_argument("--pin-diameter", type=float, default=6.0)
    parser.add_argument(
        "--pin-depth", type=float, default=8.0, help="Engagement depth into one half"
    )
    parser.add_argument(
        "--clearance", type=float, help="Radial socket clearance in mm (required for connectors)"
    )
    parser.add_argument(
        "--axial-relief", type=float, default=0.4, help="Extra socket depth beyond pin tip"
    )
    parser.add_argument(
        "--edge-margin", type=float, default=1.8, help="Solid margin outside the socket wall"
    )
    parser.add_argument(
        "--build-volume", type=csv_triplet, help="Usable printer volume X,Y,Z in mm"
    )
    parser.add_argument("--format", choices=("stl", "obj"), default="stl")
    parser.add_argument(
        "--assembly-space",
        action="store_true",
        help="Preserve the assembled positions instead of centering and dropping each half",
    )
    parser.add_argument(
        "--overwrite", action="store_true", help="Replace generated files in an existing directory"
    )
    return parser


def validate_args(parser: argparse.ArgumentParser, args: argparse.Namespace) -> None:
    for name in ("input_scale", "pin_diameter", "pin_depth", "edge_margin"):
        if getattr(args, name) <= 0:
            parser.error(f"--{name.replace('_', '-')} must be positive")
    if args.connector != "none" and args.clearance is None:
        parser.error("specify the radial clearance for this joint with --clearance")
    if (args.clearance is not None and args.clearance < 0) or args.axial_relief < 0:
        parser.error("clearance and axial relief cannot be negative")
    if args.pins < 0:
        parser.error("--pins cannot be negative")
    if args.connector != "none" and not args.connector_at and args.pins < 1:
        parser.error("a connector mode requires --pins >= 1 or explicit --connector-at positions")
    if args.connector == "none" and args.connector_at:
        parser.error("--connector-at cannot be used with --connector none")


def require_blender():
    try:
        import bpy  # type: ignore
        import bmesh  # type: ignore
        from mathutils import Matrix, Vector  # type: ignore
    except ImportError as exc:
        raise SystemExit(
            "Run this script through Blender: blender --background --factory-startup "
            "--python split_model.py -- [arguments]"
        ) from exc
    return bpy, bmesh, Matrix, Vector


def ensure_output_dir(path: Path, overwrite: bool) -> None:
    path.mkdir(parents=True, exist_ok=True)
    existing = [
        item
        for item in path.iterdir()
        if item.name.startswith(("part_", "dowel_")) or item.name == "manifest.json"
    ]
    if existing and not overwrite:
        names = ", ".join(sorted(item.name for item in existing[:5]))
        raise RuntimeError(
            f"generated files already exist ({names}); use --overwrite intentionally"
        )
    if overwrite:
        for item in existing:
            if item.is_file():
                item.unlink()


def clear_scene(bpy) -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def import_model(bpy, path: Path):
    suffix = path.suffix.lower()
    before = set(bpy.context.scene.objects)
    if suffix == ".stl":
        if hasattr(bpy.ops.wm, "stl_import"):
            bpy.ops.wm.stl_import(filepath=str(path))
        else:
            bpy.ops.import_mesh.stl(filepath=str(path))
    elif suffix == ".obj":
        if hasattr(bpy.ops.wm, "obj_import"):
            bpy.ops.wm.obj_import(filepath=str(path))
        else:
            bpy.ops.import_scene.obj(filepath=str(path))
    elif suffix == ".ply":
        if hasattr(bpy.ops.wm, "ply_import"):
            bpy.ops.wm.ply_import(filepath=str(path))
        else:
            bpy.ops.import_mesh.ply(filepath=str(path))
    elif suffix in {".glb", ".gltf"}:
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif suffix == ".3mf":
        if hasattr(bpy.ops.import_mesh, "threemf"):
            bpy.ops.import_mesh.threemf(filepath=str(path))
        elif hasattr(bpy.ops.wm, "threemf_import"):
            bpy.ops.wm.threemf_import(filepath=str(path))
        else:
            raise RuntimeError(
                "this Blender installation has no 3MF importer; convert to STL/OBJ or install a trusted add-on"
            )
    else:
        raise RuntimeError(f"unsupported input format: {suffix}")
    imported = [
        obj for obj in bpy.context.scene.objects if obj not in before and obj.type == "MESH"
    ]
    if not imported:
        raise RuntimeError("the import produced no mesh objects")
    return imported


def activate(bpy, obj) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def join_and_apply(bpy, objects, input_scale: float):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = "SOURCE-working"
    obj.scale = tuple(component * input_scale for component in obj.scale)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for modifier in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def world_bounds(obj) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
    coords = [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
    if not coords:
        raise RuntimeError(f"{obj.name} contains no vertices")
    low = tuple(min(co[index] for co in coords) for index in range(3))
    high = tuple(max(co[index] for co in coords) for index in range(3))
    return low, high


def duplicate_object(source, name: str):
    result = source.copy()
    result.data = source.data.copy()
    result.name = name
    source.users_collection[0].objects.link(result)
    return result


def bisect_object(bpy, obj, plane_co, plane_no, *, clear_inner: bool, clear_outer: bool) -> None:
    activate(bpy, obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.bisect(
        plane_co=plane_co,
        plane_no=plane_no,
        use_fill=True,
        clear_inner=clear_inner,
        clear_outer=clear_outer,
        threshold=0.0001,
    )
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    if len(obj.data.vertices) == 0 or len(obj.data.polygons) == 0:
        raise RuntimeError(
            "cut plane produced an empty piece; move --position inside the model bounds"
        )


def split_object(bpy, source, plane_co, plane_no, axis_index: int):
    a = duplicate_object(source, "part-candidate-a")
    b = duplicate_object(source, "part-candidate-b")
    bisect_object(bpy, a, plane_co, plane_no, clear_inner=False, clear_outer=True)
    bisect_object(bpy, b, plane_co, plane_no, clear_inner=True, clear_outer=False)
    bpy.data.objects.remove(source, do_unlink=True)
    pieces = sorted(
        (a, b),
        key=lambda obj: sum(world_bounds(obj)[bound][axis_index] for bound in (0, 1)),
    )
    pieces[0].name = "part_01_low"
    pieces[1].name = "part_02_high"
    return pieces


def projected_cap(obj, axis_index: int, position: float, tolerance: float = 0.01):
    other = [index for index in range(3) if index != axis_index]
    polygons: list[list[tuple[float, float]]] = []
    boundary_counts: dict[tuple[tuple[float, float], tuple[float, float]], int] = {}
    for polygon in obj.data.polygons:
        coords = [obj.matrix_world @ obj.data.vertices[index].co for index in polygon.vertices]
        if coords and all(abs(co[axis_index] - position) <= tolerance for co in coords):
            points = [(float(co[other[0]]), float(co[other[1]])) for co in coords]
            polygons.append(points)
            for index, start in enumerate(points):
                end = points[(index + 1) % len(points)]
                edge = tuple(
                    sorted(
                        (
                            tuple(round(value, 6) for value in start),
                            tuple(round(value, 6) for value in end),
                        )
                    )
                )
                boundary_counts[edge] = boundary_counts.get(edge, 0) + 1
    boundaries = [edge for edge, count in boundary_counts.items() if count == 1]
    if not polygons or not boundaries:
        raise RuntimeError("could not identify the capped cut face for connector placement")
    return polygons, boundaries


def point_in_polygon(point: tuple[float, float], polygon: list[tuple[float, float]]) -> bool:
    x, y = point
    inside = False
    previous = polygon[-1]
    for current in polygon:
        x1, y1 = previous
        x2, y2 = current
        if (y1 > y) != (y2 > y):
            crossing = (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-30) + x1
            if x < crossing:
                inside = not inside
        previous = current
    return inside


def segment_distance(point, start, end) -> float:
    px, py = point
    ax, ay = start
    bx, by = end
    dx, dy = bx - ax, by - ay
    length_sq = dx * dx + dy * dy
    if length_sq == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_sq))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def candidate_valid(point, polygons, boundaries, required_margin: float) -> bool:
    if not any(point_in_polygon(point, polygon) for polygon in polygons):
        return False
    return min(segment_distance(point, edge[0], edge[1]) for edge in boundaries) >= required_margin


def automatic_positions(polygons, boundaries, count: int, required_margin: float):
    points = [point for polygon in polygons for point in polygon]
    min_u, max_u = min(p[0] for p in points), max(p[0] for p in points)
    min_v, max_v = min(p[1] for p in points), max(p[1] for p in points)
    steps = 31
    candidates = []
    for iu in range(1, steps):
        for iv in range(1, steps):
            point = (
                min_u + (max_u - min_u) * iu / steps,
                min_v + (max_v - min_v) * iv / steps,
            )
            if candidate_valid(point, polygons, boundaries, required_margin):
                candidates.append(point)
    if len(candidates) < count:
        raise RuntimeError(
            "cut face has too little safe area; reduce connector size/count or choose another cut"
        )
    centre = ((min_u + max_u) / 2, (min_v + max_v) / 2)
    if count == 1:
        return [min(candidates, key=lambda point: math.dist(point, centre))]
    primary = 0 if (max_u - min_u) >= (max_v - min_v) else 1
    secondary = 1 - primary
    lower = (min_u, min_v)[primary]
    upper = (max_u, max_v)[primary]
    chosen = []
    for index in range(count):
        target = lower + (upper - lower) * (index + 1) / (count + 1)
        ordered = sorted(
            candidates,
            key=lambda point: (
                abs(point[primary] - target),
                abs(point[secondary] - centre[secondary]),
            ),
        )
        minimum_separation = required_margin * 2
        match = next(
            (
                point
                for point in ordered
                if all(math.dist(point, old) >= minimum_separation for old in chosen)
            ),
            None,
        )
        if match is None:
            raise RuntimeError(
                "safe candidates cannot satisfy connector separation; reduce count or size"
            )
        chosen.append(match)
    return chosen


def vector_from_uv(Vector, axis_index: int, position: float, uv: tuple[float, float]):
    values = [0.0, 0.0, 0.0]
    values[axis_index] = position
    other = [index for index in range(3) if index != axis_index]
    values[other[0]], values[other[1]] = uv
    return Vector(values)


def axis_vector(Vector, axis_index: int, amount: float):
    values = [0.0, 0.0, 0.0]
    values[axis_index] = amount
    return Vector(values)


def add_cylinder(
    bpy, *, name: str, radius: float, depth: float, centre, axis: str, radius_top=None
):
    rotation = {
        "X": (0.0, math.pi / 2, 0.0),
        "Y": (-math.pi / 2, 0.0, 0.0),
        "Z": (0.0, 0.0, 0.0),
    }[axis]
    if radius_top is None:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=64, radius=radius, depth=depth, location=centre, rotation=rotation
        )
    else:
        bpy.ops.mesh.primitive_cone_add(
            vertices=64,
            radius1=radius,
            radius2=radius_top,
            depth=depth,
            location=centre,
            rotation=rotation,
        )
    obj = bpy.context.active_object
    obj.name = name
    return obj


def apply_boolean(bpy, target, cutter, operation: str) -> None:
    activate(bpy, target)
    modifier = target.modifiers.new(name=f"print-split-{operation.lower()}", type="BOOLEAN")
    modifier.operation = operation
    modifier.solver = "EXACT"
    modifier.object = cutter
    try:
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    except RuntimeError as exc:
        raise RuntimeError(f"Blender Boolean {operation} failed for {target.name}") from exc
    bpy.data.objects.remove(cutter, do_unlink=True)


def add_connectors(
    bpy, Vector, low_piece, high_piece, args, positions, axis_index: int, position: float
):
    if args.connector == "none":
        return []
    radius = args.pin_diameter / 2
    direction = axis_vector(Vector, axis_index, 1.0)
    dowels = []
    embed = min(0.5, args.pin_depth * 0.1)
    tip = min(radius * 0.35, args.pin_depth * 0.25, 1.2)
    for number, uv in enumerate(positions, 1):
        plane_point = vector_from_uv(Vector, axis_index, position, uv)
        if args.connector == "male-pin":
            body_depth = args.pin_depth - tip + embed
            body_centre = plane_point + direction * ((args.pin_depth - tip - embed) / 2)
            body = add_cylinder(
                bpy,
                name=f"pin-body-{number:02d}",
                radius=radius,
                depth=body_depth,
                centre=body_centre,
                axis=args.axis,
            )
            apply_boolean(bpy, low_piece, body, "UNION")
            tip_centre = plane_point + direction * (args.pin_depth - tip / 2)
            tip_obj = add_cylinder(
                bpy,
                name=f"pin-tip-{number:02d}",
                radius=radius,
                radius_top=radius * 0.72,
                depth=tip,
                centre=tip_centre,
                axis=args.axis,
            )
            apply_boolean(bpy, low_piece, tip_obj, "UNION")
            socket_depth = args.pin_depth + args.axial_relief + 0.1
            socket_centre = plane_point + direction * (
                (args.pin_depth + args.axial_relief - 0.1) / 2
            )
            socket = add_cylinder(
                bpy,
                name=f"socket-{number:02d}",
                radius=radius + args.clearance,
                depth=socket_depth,
                centre=socket_centre,
                axis=args.axis,
            )
            apply_boolean(bpy, high_piece, socket, "DIFFERENCE")
        else:
            socket_radius = radius + args.clearance
            low_centre = plane_point - direction * ((args.pin_depth + args.axial_relief - 0.1) / 2)
            high_centre = plane_point + direction * ((args.pin_depth + args.axial_relief - 0.1) / 2)
            for target, centre, side in (
                (low_piece, low_centre, "low"),
                (high_piece, high_centre, "high"),
            ):
                socket = add_cylinder(
                    bpy,
                    name=f"socket-{side}-{number:02d}",
                    radius=socket_radius,
                    depth=args.pin_depth + args.axial_relief + 0.1,
                    centre=centre,
                    axis=args.axis,
                )
                apply_boolean(bpy, target, socket, "DIFFERENCE")
            dowels.append({"number": number, "length": 2 * args.pin_depth - args.axial_relief})
    return dowels


def mesh_check(bmesh, obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    non_manifold = sum(1 for edge in bm.edges if not edge.is_manifold)
    volume = abs(float(bm.calc_volume(signed=True))) if bm.faces else 0.0
    result = {
        "vertices": len(bm.verts),
        "edges": len(bm.edges),
        "faces": len(bm.faces),
        "non_manifold_edges": non_manifold,
        "watertight": non_manifold == 0,
        "volume_mm3": round(volume, 4),
    }
    bm.free()
    return result


def normalized_export_copy(Matrix, obj):
    copy = obj.copy()
    copy.data = obj.data.copy()
    obj.users_collection[0].objects.link(copy)
    copy.data.transform(obj.matrix_world)
    copy.matrix_world = Matrix.Identity(4)
    low, high = world_bounds(copy)
    copy.data.transform(
        Matrix.Translation(
            (
                -(low[0] + high[0]) / 2,
                -(low[1] + high[1]) / 2,
                -low[2],
            )
        )
    )
    return copy


def export_selected(bpy, obj, path: Path, output_format: str) -> None:
    activate(bpy, obj)
    if output_format == "stl":
        if hasattr(bpy.ops.wm, "stl_export"):
            bpy.ops.wm.stl_export(
                filepath=str(path), export_selected_objects=True, ascii_format=False
            )
        else:
            bpy.ops.export_mesh.stl(filepath=str(path), use_selection=True, ascii=False)
    elif hasattr(bpy.ops.wm, "obj_export"):
        bpy.ops.wm.obj_export(
            filepath=str(path), export_selected_objects=True, export_materials=False
        )
    else:
        bpy.ops.export_scene.obj(filepath=str(path), use_selection=True, use_materials=False)
    if not path.exists() or path.stat().st_size == 0:
        raise RuntimeError(f"export did not create a non-empty file: {path}")


def export_piece(bpy, Matrix, obj, path: Path, output_format: str) -> None:
    temporary = normalized_export_copy(Matrix, obj)
    try:
        export_selected(bpy, temporary, path, output_format)
    finally:
        bpy.data.objects.remove(temporary, do_unlink=True)


def export_dowels(
    bpy,
    Matrix,
    Vector,
    output_dir: Path,
    count: int,
    diameter: float,
    length: float,
    output_format: str,
):
    files = []
    for number in range(1, count + 1):
        dowel = add_cylinder(
            bpy,
            name=f"dowel_{number:02d}",
            radius=diameter / 2,
            depth=length,
            centre=Vector((0.0, 0.0, length / 2)),
            axis="Z",
        )
        path = output_dir / f"dowel_{number:02d}.{output_format}"
        export_piece(bpy, Matrix, dowel, path, output_format)
        files.append(path.name)
        bpy.data.objects.remove(dowel, do_unlink=True)
    return files


def fits_build_volume(dimensions, volume):
    if volume is None:
        return None
    return all(dimensions[index] <= volume[index] + 1e-6 for index in range(3))


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(blender_arguments(sys.argv) if argv is None else argv)
    validate_args(parser, args)
    if not args.input.exists():
        parser.error(f"input does not exist: {args.input}")
    bpy, bmesh, Matrix, Vector = require_blender()
    ensure_output_dir(args.output_dir, args.overwrite)
    clear_scene(bpy)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.length_unit = "MILLIMETERS"
    bpy.context.scene.unit_settings.scale_length = 0.001

    imported = import_model(bpy, args.input.resolve())
    source = join_and_apply(bpy, imported, args.input_scale)
    source_low, source_high = world_bounds(source)
    source_dimensions = tuple(source_high[index] - source_low[index] for index in range(3))
    largest_dimension = max(source_dimensions)
    if not args.allow_suspicious_scale and (
        largest_dimension < 10.0 or largest_dimension > 10000.0
    ):
        raise RuntimeError(
            "scaled model dimensions are suspicious: "
            f"{tuple(round(value, 3) for value in source_dimensions)} mm. "
            "Confirm the target finished size and pass an appropriate --input-scale; "
            "use --allow-suspicious-scale only for an intentionally tiny/large model."
        )
    axis_index = AXIS_INDEX[args.axis]
    position = (
        args.position
        if args.position is not None
        else (source_low[axis_index] + source_high[axis_index]) / 2
    )
    if not source_low[axis_index] < position < source_high[axis_index]:
        raise RuntimeError(
            f"cut position {position} is outside bounds "
            f"{source_low[axis_index]}..{source_high[axis_index]}"
        )

    plane_co = [0.0, 0.0, 0.0]
    plane_no = [0.0, 0.0, 0.0]
    plane_co[axis_index] = position
    plane_no[axis_index] = 1.0
    low_piece, high_piece = split_object(
        bpy, source, Vector(plane_co), Vector(plane_no), axis_index
    )

    positions = []
    if args.connector != "none":
        polygons, boundaries = projected_cap(low_piece, axis_index, position)
        required_margin = args.pin_diameter / 2 + args.clearance + args.edge_margin
        if args.connector_at:
            invalid = [
                point
                for point in args.connector_at
                if not candidate_valid(point, polygons, boundaries, required_margin)
            ]
            if invalid:
                raise RuntimeError(f"connector positions lack safe boundary margin: {invalid}")
            positions = args.connector_at
        else:
            positions = automatic_positions(polygons, boundaries, args.pins, required_margin)

    dowels = add_connectors(
        bpy, Vector, low_piece, high_piece, args, positions, axis_index, position
    )
    outputs = []
    piece_records = []
    for number, piece in enumerate((low_piece, high_piece), 1):
        low, high = world_bounds(piece)
        dimensions = tuple(high[index] - low[index] for index in range(3))
        checks = mesh_check(bmesh, piece)
        filename = f"part_{number:02d}.{args.format}"
        if args.assembly_space:
            export_selected(bpy, piece, args.output_dir / filename, args.format)
        else:
            export_piece(bpy, Matrix, piece, args.output_dir / filename, args.format)
        outputs.append(filename)
        piece_records.append(
            {
                "name": piece.name,
                "file": filename,
                "bounds_mm": {
                    "min": [round(value, 4) for value in low],
                    "max": [round(value, 4) for value in high],
                },
                "dimensions_mm": [round(value, 4) for value in dimensions],
                "fits_build_volume_without_rotation": fits_build_volume(
                    dimensions, args.build_volume
                ),
                "mesh": checks,
            }
        )

    dowel_files = []
    if dowels:
        dowel_files = export_dowels(
            bpy,
            Matrix,
            Vector,
            args.output_dir,
            len(dowels),
            args.pin_diameter,
            dowels[0]["length"],
            args.format,
        )
        outputs.extend(dowel_files)

    warnings = []
    if not all(record["mesh"]["watertight"] for record in piece_records):
        warnings.append("one or more pieces are non-manifold")
    if args.build_volume and not all(
        record["fits_build_volume_without_rotation"] for record in piece_records
    ):
        warnings.append("one or more pieces exceed the build volume without rotation")

    manifest = {
        "schema": "blender-print-split.v1",
        "status": "warning" if warnings else "ok",
        "warnings": warnings,
        "blender_version": bpy.app.version_string,
        "input": str(args.input.resolve()),
        "input_scale": args.input_scale,
        "piece_coordinates": "assembly" if args.assembly_space else "print",
        "source_bounds_mm": {
            "min": [round(value, 4) for value in source_low],
            "max": [round(value, 4) for value in source_high],
        },
        "cut": {
            "axis": args.axis,
            "position_mm": position,
            "uv_axes": list(PLANE_AXES[args.axis]),
        },
        "connector": {
            "type": args.connector,
            "positions_uv_mm": [[round(value, 4) for value in point] for point in positions],
            "pin_diameter_mm": args.pin_diameter if args.connector != "none" else None,
            "pin_depth_mm": args.pin_depth if args.connector != "none" else None,
            "radial_clearance_mm": args.clearance if args.connector != "none" else None,
            "axial_relief_mm": args.axial_relief if args.connector != "none" else None,
            "dowel_files": dowel_files,
        },
        "build_volume_mm": list(args.build_volume) if args.build_volume else None,
        "pieces": piece_records,
        "outputs": outputs,
        "all_pieces_watertight": all(record["mesh"]["watertight"] for record in piece_records),
    }
    manifest_path = args.output_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        json.dumps(
            {
                "status": manifest["status"],
                "warnings": warnings,
                "manifest": str(manifest_path),
                "outputs": outputs,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(
            json.dumps({"status": "error", "error": str(exc)}, ensure_ascii=False), file=sys.stderr
        )
        raise
