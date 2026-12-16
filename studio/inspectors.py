"""Read local manufacturing evidence without extracting untrusted package paths."""

import hashlib
import json
import re
import struct
import zipfile
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET

from .tripo import inspect_glb


def digest(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def stl(path):
    import math

    with path.open("rb") as stream:
        head = stream.read(84)
        if len(head) != 84:
            raise ValueError("STL 文件过短")
        count = struct.unpack_from("<I", head, 80)[0]
        if not count or path.stat().st_size != 84 + count * 50:
            raise ValueError("请导入二进制三角面 STL")
        low, high = [math.inf] * 3, [-math.inf] * 3
        edges = Counter()
        flat = 0
        for _ in range(count):
            row = struct.unpack("<12fH", stream.read(50))
            if not all(map(math.isfinite, row[3:12])):
                raise ValueError("STL 顶点包含非有限数值")
            a, b, c = row[3:6], row[6:9], row[9:12]
            for point in (a, b, c):
                for i, v in enumerate(point):
                    low[i] = min(low[i], v)
                    high[i] = max(high[i], v)
            if count <= 150_000:
                for p, q in [(a, b), (b, c), (c, a)]:
                    edges[tuple(sorted((p, q)))] += 1
            ab = [u - v for u, v in zip(b, a)]
            ac = [u - v for u, v in zip(c, a)]
            if all(ab[i] * ac[i - 1] == ab[i - 1] * ac[i] for i in range(3)):
                flat += 1
    return {
        "triangles": count,
        "bounds": [low, high],
        "zero_area": flat,
        "edges_not_paired": sum(n != 2 for n in edges.values()) if edges else None,
    }


def config(archive, name):
    if archive.getinfo(name).file_size > 32 * 1024 * 1024:
        raise ValueError("3MF 配置过大")
    return archive.read(name)


def metadata(node):
    return {m.get("key"): m.get("value") for m in node.findall("metadata")}


def inventory(path):
    with zipfile.ZipFile(path) as z:
        files = set(z.namelist())
        if len(files) != len(z.infolist()) or "3D/3dmodel.model" not in files:
            raise ValueError("3MF 包条目重复或缺少主模型")
        result = {"gcode": sum(s.lower().endswith(".gcode") for s in files)}
        if "Metadata/project_settings.config" in files:
            prefs = json.loads(config(z, "Metadata/project_settings.config"))
            result.update(
                printer=prefs.get("printer_model"),
                nozzle=prefs.get("nozzle_diameter"),
                colors=prefs.get("filament_colour", []),
            )
        if "Metadata/model_settings.config" not in files:
            return result
        root = ET.fromstring(config(z, "Metadata/model_settings.config"))
        objects = {}
        for obj in root.findall("object"):
            parts = [
                metadata(p).get("name") or p.get("id")
                for p in obj.findall("part")
                if p.get("subtype", "normal_part") == "normal_part"
            ]
            objects[obj.get("id")] = parts
        plates = []
        for plate in root.findall("plate"):
            ids = [metadata(o)["object_id"] for o in plate.findall("model_instance")]
            plates.append(
                {
                    "id": int(metadata(plate)["plater_id"]),
                    "objects": ids,
                    "parts": [name for obj in ids for name in objects[obj]],
                }
            )
        numbers = [p["id"] for p in plates]
        if len(numbers) != len(set(numbers)) or any(n < 1 for n in numbers):
            raise ValueError("盘号重复或无效")
        return {
            **result,
            "plates": plates,
            "objects": len(objects),
            "parts": sum(len(p["parts"]) for p in plates),
        }


def inspect(path):
    if path.suffix.lower() == ".glb":
        return inspect_glb(path)
    if path.suffix.lower() == ".stl":
        return stl(path)
    if path.suffix.lower() == ".3mf":
        try:
            return inventory(path)
        except (KeyError, zipfile.BadZipFile, ET.ParseError, TypeError, AttributeError) as exc:
            raise ValueError("3MF 工程结构无效") from exc
    return {}


def extrusion(path):
    """Count XY deposition movements, tracking absolute/relative E and G92."""
    previous, relative, moves = 0.0, False, 0
    with path.open(encoding="utf8", errors="replace") as stream:
        for line in stream:
            words = line.partition(";")[0].upper().split()
            if not words:
                continue
            op = words[0]
            if op in ("M82", "M83"):
                relative = op == "M83"
            if op not in ("G0", "G1", "G2", "G3", "G92"):
                continue
            value = next((s[1:] for s in words if re.fullmatch(r"E[+-]?[0-9]*\.?[0-9]+", s)), None)
            if value is None:
                continue
            e = float(value)
            delta = e if relative else e - previous
            if op != "G92" and delta > 0 and any(w[0] in "XY" for w in words[1:]):
                moves += 1
            previous = e if op == "G92" or not relative else previous + e
    return moves
