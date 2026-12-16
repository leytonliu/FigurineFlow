"""Inspect original Tripo GLBs. Completion history requires human confirmation."""

import json
import math
import re
import struct
from collections import Counter


def _require(condition):
    if not condition:
        raise ValueError("GLB 数据无效，请重新导出内嵌三角网格")


def _item(items, index):
    _require(type(index) is int and 0 <= index < len(items))
    return items[index]


def _accessor(doc, binary, index, positions=False):
    attr = _item(doc["accessors"], index)
    view = _item(doc["bufferViews"], attr["bufferView"])
    _require(view["buffer"] == 0 and "sparse" not in attr)
    if positions:
        _require(attr["componentType"] == 5126 and attr["type"] == "VEC3")
        fmt = struct.Struct("<fff")
    else:
        _require(attr["type"] == "SCALAR")
        fmt = struct.Struct({5121: "<B", 5123: "<H", 5125: "<I"}[attr["componentType"]])
    count = attr["count"]
    offset, start = view.get("byteOffset", 0), attr.get("byteOffset", 0)
    length, stride = view["byteLength"], view.get("byteStride", fmt.size)
    _require(
        all(type(x) is int and x >= 0 for x in (count, offset, start, length, stride))
    )
    _require(count and stride >= fmt.size and offset + length <= len(binary))
    _require(start + (count - 1) * stride + fmt.size <= length)
    return count, (
        fmt.unpack_from(binary, offset + start + i * stride) for i in range(count)
    )


def _topology(doc, binary, mesh, budget):
    # Weld exact positions within one node, including UV seams across primitives.
    points, edges = {}, Counter()
    faces = vertices = repeated = 0
    for prim in mesh["primitives"]:
        _require(prim.get("mode", 4) == 4 and "targets" not in prim)
        size, coords = _accessor(doc, binary, prim["attributes"]["POSITION"], True)
        if "indices" in prim:
            count, raw = _accessor(doc, binary, prim["indices"])
            ids = (value for (value,) in raw)
        else:
            count, ids = size, iter(range(size))
        _require(count % 3 == 0)
        faces += count // 3
        vertices += size
        if faces > min(1_000_000, budget) or vertices > 2_000_000:
            raise ValueError("网格过大，请从 Tripo 分部件导出适合检查的 GLB")
        welded = []
        for position in coords:
            _require(all(map(math.isfinite, position)))
            welded.append(points.setdefault(position, len(points)))
        for i, j, k in zip(ids, ids, ids):
            a, b, c = welded[i], welded[j], welded[k]
            if i == j or j == k or k == i:
                repeated += 1
                continue
            for u, v in ((a, b), (b, c), (c, a)):
                edges[(u << 32 | v) if u < v else (v << 32 | u)] += 1
    _require(faces > repeated and len(points) >= 3)
    return (
        faces,
        sum(n == 1 for n in edges.values()),
        sum(n > 2 for n in edges.values()),
        repeated,
    )


def inspect_glb(path):
    with path.open("rb") as stream:
        try:
            magic, version, total, length, kind = struct.unpack(
                "<4sIII4s", stream.read(20)
            )
            _require(magic == b"glTF" and version == 2 and total == path.stat().st_size)
            _require(kind == b"JSON" and 0 < length <= 16 * 1024**2)
            doc = json.loads(stream.read(length))
            _require(doc["asset"]["version"] == "2.0")
            generator = doc["asset"].get("generator", "")
            _require(isinstance(generator, str))
            if not re.match(r"^Tripo(?:3D)?(?:\b|_)", generator.strip(), re.I):
                return {"generator": generator[:100]}
            size, kind = struct.unpack("<I4s", stream.read(8))
            _require(kind == b"BIN\0" and size + stream.tell() == total)
            _require(len(doc["buffers"]) == 1 and "uri" not in doc["buffers"][0])
            _require(
                all(
                    "uri" not in img or img["uri"].startswith("data:")
                    for img in doc.get("images", [])
                )
            )
            _require(0 <= size - doc["buffers"][0]["byteLength"] <= 3)
            if size > 128 * 1024**2 or doc.get("extensionsRequired"):
                raise ValueError(
                    "请从 Tripo 导出未压缩的静态 GLB（内嵌网格 ≤ 128 MiB）"
                )
            binary = memoryview(stream.read(size))
            scene = _item(doc["scenes"], doc.get("scene", 0))
            stack = list(scene["nodes"])
            seen, parts = set(), []
            total_faces = 0
            while stack:
                index = stack.pop()
                node = _item(doc["nodes"], index)
                _require(index not in seen and len(seen) < 10000)
                seen.add(index)
                stack.extend(node.get("children", []))
                if "mesh" not in node:
                    continue
                _require("skin" not in node and len(parts) < 512)
                mesh = _item(doc["meshes"], node["mesh"])
                faces, boundary, crowded, repeated = _topology(
                    doc, binary, mesh, 4_000_000 - total_faces
                )
                total_faces += faces
                parts.append(
                    dict(
                        name=str(node.get("name") or index)[:100],
                        node=index,
                        triangles=faces,
                        boundary_edges=boundary,
                        shared_over_two=crowded,
                        repeated_index_faces=repeated,
                    )
                )
            _require(parts)
            return dict(
                generator=generator[:100], tripo_parts=parts, triangles=total_faces
            )
        except (
            KeyError,
            IndexError,
            TypeError,
            AttributeError,
            struct.error,
            RecursionError,
            json.JSONDecodeError,
            UnicodeDecodeError,
        ) as exc:
            raise ValueError("GLB 网格无法解析，请检查原始导出文件") from exc


def master_check(step):
    """Return both the gate and the original used to bind the review decision."""
    candidates = [f for f in step["files"] if f["stats"].get("tripo_parts")]
    if len(candidates) != 1:
        detail = (
            "请只保留一份 Tripo 补面原件"
            if candidates
            else "请导入 Tripo 完成分件和补面后直接导出的 GLB 原件"
        )
        return dict(
            label="Tripo 补面原件", ok=False, severity="hard", detail=detail
        ), None
    source = candidates[0]
    parts = source["stats"]["tripo_parts"]
    opened = [p for p in parts if p["boundary_edges"]]
    if len(parts) < 2:
        detail = "只有一个网格节点，请先在 Tripo 分件并补面"
    elif len(opened) == len(parts):
        detail = f"全部 {len(parts)} 个节点都有开放边，请在 Tripo 复核补面并重新导出"
    else:
        return dict(
            label=f"Tripo 原件 · {len(parts)} 个网格节点",
            ok=True,
            severity="hard",
            detail=f"{source['name']} · SHA-256 {source['sha256'][:12]}",
            source_sha256=source["sha256"],
        ), source
    return dict(label="Tripo 补面原件", ok=False, severity="hard", detail=detail), None
