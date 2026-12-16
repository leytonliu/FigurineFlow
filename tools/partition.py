"""Blender-only execution of a reviewed, millimetre-space partition plan."""

import csv
import hashlib
import json
import math
import re
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

sys.path.insert(0, str(Path(__file__).resolve().parent))
from split_model import apply_boolean, duplicate_object, export_selected, bisect_object  # noqa: E402


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def number(x, lo, hi):
    require(type(x) in (float, int) and lo <= x <= hi, f"数值应在 {lo} 至 {hi} 范围内")
    return float(x)


def vector(v):
    require(isinstance(v, list) and len(v) == 3, "请输入三维坐标或方向")
    return Vector([number(x, -10000, 10000) for x in v])


def topology(obj, clean=False):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if clean:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.00001)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        if bm.calc_volume(signed=True) < 0:
            bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
        bm.to_mesh(obj.data)
        obj.data.update()
    bad = sum(not e.is_manifold or not e.is_contiguous for e in bm.edges)
    require(
        bm.faces and not bad,
        f"{obj.name} 有 {bad} 条非流形或绕序错误的边，请先修复源件或调整切面",
    )
    require(all(f.calc_area() > 0 for f in bm.faces), f"{obj.name} 存在退化面")
    bm.verts.ensure_lookup_table()
    todo = [bm.verts[0]]
    seen = set(todo)
    while todo:
        v = todo.pop()
        for e in v.link_edges:
            w = e.other_vert(v)
            if w not in seen:
                seen.add(w)
                todo.append(w)
    require(len(seen) == len(bm.verts), f"{obj.name} 存在分离壳体，禁止散销或未融合件")
    vol = bm.calc_volume(signed=True)
    require(vol > 0, f"{obj.name} 体积无效")
    bm.free()
    return vol


def tree(obj):
    return BVHTree.FromPolygons(
        [v.co for v in obj.data.vertices], [p.vertices[:] for p in obj.data.polygons]
    )


def original_surface(mesh):
    mesh.calc_loop_triangles()
    points = [v.co.copy() for v in mesh.vertices]
    triangles = [tuple(t.vertices) for t in mesh.loop_triangles]
    loops = [tuple(t.loops) for t in mesh.loop_triangles]
    normals = [n.vector.copy() for n in mesh.corner_normals]
    return (
        BVHTree.FromPolygons(points, triangles, all_triangles=True),
        points,
        triangles,
        loops,
        normals,
    )


def restore_surface(obj, sources):
    # Only transfer normals on surviving source surfaces. New cut faces and
    # socket walls must keep their own normals, including at shared vertices.
    mesh = obj.data
    mesh.update()
    corners = [None] * len(mesh.loops)
    for f in mesh.polygons:
        face = f.normal.copy()
        for k in f.loop_indices:
            corners[k] = face
        for bvh, points, tris, loops, normals in sources:
            _, normal, index, _ = bvh.find_nearest(f.center, 0.0008)
            if index is None or normal.dot(face) < 0.995:
                continue
            xyz = [points[i] for i in tris[index]]
            vectors = [normals[i] for i in loops[index]]
            for k in f.loop_indices:
                pt = mesh.vertices[mesh.loops[k].vertex_index].co
                value = barycentric_transform(pt, *xyz, *vectors)
                if value.length > 0.1 and value.dot(face) > 0:
                    corners[k] = value.normalized()
            break
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.normals_split_custom_set(corners)
    mesh.update()


def frame(j):
    origin = vector(j["center"])
    n = vector(j["axis"])
    require(n.length > 1e-5, "装入轴不可为零")
    n.normalize()
    u = vector(j["flat"]) if "flat" in j else n.orthogonal()
    u -= u.dot(n) * n
    require(u.length > 1e-5, "D 榫平边方向不能平行装入轴")
    u.normalize()
    v = n.cross(u)
    return origin, n, u, v


def d_profile(radius):
    # Clip a circle at x=0.6R. Use the same edge normals on the socket.
    a = math.acos(0.6)
    return [
        Vector((radius * math.cos(t), radius * math.sin(t)))
        for t in (a + (math.tau - 2 * a) * i / 80 for i in range(81))
    ]


def outward(a, b):
    d = b - a
    require(d.length > 1e-7, "轮廓含重合点")
    return Vector((d.y, -d.x)).normalized()


def offset(poly, gap):
    result = []
    for i, p in enumerate(poly):
        a, b = outward(poly[i - 1], p), outward(p, poly[(i + 1) % len(poly)])
        require(a.dot(b) > -0.85, "轮廓存在尖刺，请调整切面或修整隐藏侧")
        result.append(p + (a + b) * (gap / (1 + a.dot(b))))
    for i, q in enumerate(result):
        require(
            (q - result[i - 1]).dot(poly[i] - poly[i - 1]) > 0,
            "轮廓偏置出现折返，请先简化隐藏侧轮廓",
        )
    return result


def prism(at, profile, rings):
    count = len(profile)
    verts = [at(pt * factor, z) for z, factor in rings for pt in profile]
    faces = [list(reversed(range(count)))]
    for r in range(len(rings) - 1):
        for i in range(count):
            a, b = r * count + i, r * count + (i + 1) % count
            faces.append([a, b, b + count, a + count])
    faces.append(list(range(len(verts) - count, len(verts))))
    mesh = bpy.data.meshes.new("tool")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("tool", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def clip(obj, origin, n, negative):
    bisect_object(bpy, obj, origin, n, clear_inner=not negative, clear_outer=negative)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    cut = [w for w in bm.verts if abs((w.co - origin).dot(n)) < 0.0002]
    require(len(cut) >= 3, "切面未穿过零件")
    for w in cut:
        w.co -= n * (w.co - origin).dot(n)
    bmesh.ops.remove_doubles(bm, verts=cut, dist=0.002)
    bmesh.ops.triangulate(
        bm, faces=[f for f in bm.faces if len(f.verts) > 3], ngon_method="BEAUTY"
    )
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    topology(obj)


def extend_back(obj, origin, n, u, v, depth):
    # Recover the actual cap loop, remove its tessellation and grow straight
    # walls into the receiver. This does not change visible vertices.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    cap = [
        f
        for f in bm.faces
        if all(abs((w.co - origin).dot(n)) < 0.0003 for w in f.verts)
    ]
    require(cap, "平背截面不存在")
    bmesh.ops.delete(bm, geom=cap, context="FACES")
    boundary = [e for e in bm.edges if e.is_boundary]
    require(len(boundary) >= 3, "平背截面没有封闭边界")
    loop = [boundary[0].verts[0]]
    edge = boundary[0]
    while True:
        pt = edge.other_vert(loop[-1])
        if pt == loop[0]:
            break
        loop.append(pt)
        next_edges = [e for e in pt.link_edges if e.is_boundary and e != edge]
        require(len(next_edges) == 1 and len(loop) <= len(boundary), "轮廓有分叉")
        edge = next_edges[0]
    require(len(loop) == len(boundary), "多环截面须逐层设计，不能贯穿开槽")

    def xy(w):
        d = w.co - origin
        return Vector((d.dot(u), d.dot(v)))

    poly = list(map(xy, loop))
    if sum(poly[i - 1].cross(p) for i, p in enumerate(poly)) < 0:
        poly.reverse()
        loop.reverse()
    back = [bm.verts.new(w.co + n * (depth - (w.co - origin).dot(n))) for w in loop]
    for i, w in enumerate(loop):
        bm.faces.new((loop[i - 1], w, back[i], back[i - 1]))
    bm.faces.new(back)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    topology(obj)
    return poly


def check_wall(bvh, samples, direction, wall, label):
    for p in samples:
        hit, normal, _, dist = bvh.ray_cast(p, direction)
        require(
            hit is not None and normal.dot(direction) > 0 and dist >= wall - 0.001,
            label + " 余厚不足或超出实体，请移动接口或缩短榫深",
        )


def joint(j, objects, roles):
    male, female = j["male"], j["female"]
    kind = j["type"]
    require(
        kind in ("d", "plane", "recess")
        and male != female
        and male in objects
        and female in roles,
        "检查接口类型、公母件和执行顺序",
    )
    require(
        kind != "d" or (roles[male] == "structural" and roles[female] == "structural"),
        "仅承力件可生成一体 D 榫",
    )
    require(
        kind != "recess" or roles[male] == "decoration", "浅槽的嵌件应标为 decoration"
    )
    require(roles[male] != "decoration" or kind == "recess", "装饰件应使用平背浅槽")
    a = objects[male]
    origin, n, u, v = frame(j)

    def at(pt, z):
        return origin + u * pt.x + v * pt.y + n * z

    if female not in objects:
        require(kind != "recess", "轮廓浅槽需要独立嵌件和承载件")
        objects[female] = duplicate_object(a, female)
    b = objects[female]
    clip(a, origin, n, True)
    if kind != "recess":
        clip(b, origin, n, False)
    record = dict(j, axis=list(n))
    if kind == "plane":
        return record, None
    gap = number(j.get("clearance", 0.2), 0.01, 2)
    depth = number(j["depth"], 0.1, 100)
    wall = number(j.get("wall", 1.2), 0.1, 20)
    relief = number(j.get("relief", 0.4), 0.01, 5) if kind == "d" else 0
    tip = 0
    if kind == "d":
        r = number(j["diameter"], 1, 100) / 2
        profile = d_profile(r)
        tip = min(depth / 4, 0.2 * r, 0.6)
        check_wall(
            tree(a),
            [at(p, -0.001) for p in profile] + [origin - n * 0.001],
            -n,
            wall,
            "榫根",
        )
    else:
        profile = extend_back(a, origin, n, u, v, depth)
    outer = offset(profile, gap)
    bottom = depth + relief
    host = tree(b)
    lead = number(j.get("lead", 0.2), 0.01, 50)
    rim = [at(p, bottom) for p in outer]
    check_wall(
        host, rim + [origin + n * bottom] if kind == "d" else rim, n, wall, "槽底"
    )
    for i, p in enumerate(outer):
        direct = outward(outer[i - 1], p)
        q = (outer[i - 1] + p) * 0.5
        if kind == "recess":
            hit, face, _, dist = host.ray_cast(at(q, -lead), n)
            require(
                hit is not None and face.dot(n) < 0 and dist < lead + 0.1 * depth,
                "槽口未完全开通或与承载面脱开，请检查截面与刀具引入长度",
            )
        check_wall(
            host,
            [at(q, z) for z in (0.01 * depth, depth / 2, bottom)],
            u * direct.x + v * direct.y,
            wall,
            "槽壁",
        )
    if kind == "d":
        apply_boolean(
            bpy,
            a,
            prism(
                at,
                profile,
                [(-min(wall / 2, 0.3), 1), (depth - tip, 1), (depth, 1 - tip / r)],
            ),
            "UNION",
        )
    apply_boolean(bpy, b, prism(at, outer, [(-lead, 1), (bottom, 1)]), "DIFFERENCE")
    topology(a)
    topology(b)
    record.update(clearance=gap, relief=relief, tip_mm=tip, wall_target_mm=wall)
    return record, (at, profile, u, v, n)


def measure(record, probe, trees):
    if not probe:
        return
    at, profile, u, v, n = probe
    male, female = trees[record["male"]], trees[record["female"]]
    gap = record["clearance"]
    rows = []
    for factor in (0.1, 0.5, 0.9):
        z = (record["depth"] - record["tip_mm"]) * factor
        samples = []
        for i, p in enumerate(profile):
            q = (profile[i - 1] + p) / 2
            normal = outward(profile[i - 1], p)
            direction = u * normal.x + v * normal.y
            point = at(q, z) + direction * (gap / 2)
            inner = male.ray_cast(point, -direction)[3]
            outer = female.ray_cast(point, direction)[3]
            require(
                inner is not None
                and outer is not None
                and abs(inner + outer - gap) < 0.002,
                "装入侧壁间隙偏离设计值，检查轮廓或相邻接口",
            )
            samples.append(inner + outer)
        rows.append([z, min(samples), sorted(samples)[len(samples) // 2], max(samples)])
    record["depth_min_median_max_mm"] = rows
    if record["type"] == "d":
        end = at(Vector((0, 0)), record["depth"] + record["relief"] / 2)
        distances = [male.ray_cast(end, -n)[3], female.ray_cast(end, n)[3]]
        require(
            None not in distances and abs(sum(distances) - record["relief"]) < 0.002,
            "槽底余量异常",
        )
        record["measured_relief_mm"] = sum(distances)


def run(src, plan_file, out, sha, target):
    plan = json.loads(plan_file.read_text(encoding="utf-8-sig"))
    require(
        plan["source_sha256"] == sha and plan["target_mm"] == target,
        "方案与母版或定尺不匹配",
    )
    require(plan["working_sha256"] == digest(src), "定尺副本已变化，请复核方案")
    require(
        plan["scope"] in ("sample", "full") and 1 <= len(plan["joints"]) <= 256,
        "请选择局部或整套并填写接口",
    )
    bpy.ops.wm.open_mainfile(filepath=str(src), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    require(
        scene.get("tripo_sha256") == sha
        and scene.get("target_mm") == target
        and abs(scene.unit_settings.scale_length - 0.001) < 1e-9,
        "工作副本缺少原件标记或单位错误",
    )
    meshes = {o.name: o for o in scene.objects if o.type == "MESH"}
    heights = [
        (o.matrix_world @ Vector(c)).z for o in meshes.values() for c in o.bound_box
    ]
    require(abs(max(heights) - min(heights) - target) < 0.01, "工作副本总高不匹配")
    roles, objects, used, surfaces = {}, {}, set(), {}
    for part in plan["parts"]:
        key = part["id"]
        require(
            re.fullmatch("[A-Za-z][A-Za-z0-9_-]{0,30}", key)
            and key.lower() not in roles,
            "件号须唯一，使用字母开头的小写英文、数字、横杠",
        )
        require(
            key == key.lower() and part["role"] in ("structural", "decoration", "body"),
            "检查件号和零件用途",
        )
        require(
            re.fullmatch("#[a-fA-F0-9]{6}", part["color"]) and part["name"].strip(),
            "请填写颜色与件名",
        )
        roles[key] = part["role"]
        surfaces[key] = []
        for name in part["nodes"]:
            require(name in meshes and name not in used, "节点缺失或重复分配：" + name)
            obj = meshes[name]
            used.add(name)
            require(
                not obj.modifiers and not obj.data.shape_keys,
                "请先在副本应用修改器和形态键",
            )
            obj.data = obj.data.copy()
            world = obj.matrix_world.copy()
            obj.parent = None
            obj.matrix_world = Matrix.Identity(4)
            obj.data.transform(world)
            surfaces[key].append(original_surface(obj.data))
            topology(obj, True)
            if key not in objects:
                objects[key] = obj
            else:
                apply_boolean(bpy, objects[key], obj, "UNION")
                topology(objects[key])
    require(
        plan["scope"] == "sample" or used == set(meshes), "整套方案存在未分配的网格节点"
    )
    for name, obj in meshes.items():
        if name not in used:
            bpy.data.objects.remove(obj, do_unlink=True)
    records = []
    for j in plan["joints"]:
        if j["female"] not in objects:
            surfaces[j["female"]] = surfaces[j["male"]]
        records.append(joint(j, objects, roles))
    require(set(objects) == set(roles), "缺少切割步骤，部分件号未产出")
    out.mkdir(exist_ok=False)
    files = {}
    trees = {}
    for part in plan["parts"]:
        key = part["id"]
        obj = objects[key]
        obj.name = key
        topology(obj)
        restore_surface(obj, surfaces[key])
        color = part["color"]
        mat = bpy.data.materials.new(key)
        mat.diffuse_color = [
            (int(color[i : i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)
        ] + [1]
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        path = out / ("part-" + key + ".stl")
        export_selected(bpy, obj, path, "stl")
        files[path.name] = digest(path)
        bpy.ops.wm.stl_import(filepath=str(path))
        readback = bpy.context.object
        topology(readback)
        trees[key] = tree(readback)
        bpy.data.objects.remove(readback, do_unlink=True)
    for record, probe in records:
        measure(record, probe, trees)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "partition.blend"))
    report = dict(
        scope=plan["scope"],
        source_sha256=sha,
        working_sha256=digest(src),
        target_mm=target,
        plan_sha256=digest(plan_file),
        outputs=files,
        joints=[r for r, _ in records],
        parts=plan["parts"],
        unchecked=[
            "neighbor insertion path",
            "visible seams",
            "slicing",
            "physical fit",
        ],
    )
    (out / "split-review.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8"
    )
    with (out / "flow-parts.csv").open("w", encoding="utf8", newline="") as stream:
        table = csv.writer(stream)
        table.writerow(
            "part_id name character_side color parent_id assembly_axis assembly_file plate_id object_id instance_id slot notes sha256".split()
        )
        for part in plan["parts"]:
            key = part["id"]
            parent = next((j for j in report["joints"] if j["male"] == key), {})
            file = "part-" + key + ".stl"
            row = [
                key,
                part["name"],
                part.get("side", ""),
                part["color"],
                parent.get("female", ""),
                str(parent.get("axis", "")),
                file,
                "",
                "",
                "",
                "",
                part.get("bed", ""),
                files[file],
            ]
            table.writerow(
                ["'" + v if v.startswith(("=", "+", "-", "@")) else v for v in row]
            )


if __name__ == "__main__":
    src, plan, folder, sha, height = sys.argv[sys.argv.index("--") + 1 :]
    try:
        run(Path(src), Path(plan), Path(folder), sha, float(height))
    except Exception as exc:
        print("PARTITION_ERROR:", str(exc)[:300], flush=True)
        raise
