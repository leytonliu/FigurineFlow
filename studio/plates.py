"""Read Bambu project metadata, thumbnails and a part-level bill of materials."""

import csv
import io
import json
import struct
import zipfile
from contextlib import contextmanager
from xml.etree import ElementTree as ET

from .inspectors import config, metadata

_MAX_PREVIEW = 8 * 1024 * 1024
_PROJECT = "Metadata/project_settings.config"
_LAYOUT = "Metadata/model_settings.config"


@contextmanager
def _package(path):
    try:
        with zipfile.ZipFile(path) as package:
            if "3D/3dmodel.model" not in package.namelist() or len(set(package.namelist())) != len(
                package.infolist()
            ):
                raise ValueError("3MF 包条目重复或缺少主模型")
            yield package
    except (
        zipfile.BadZipFile,
        ET.ParseError,
        RuntimeError,
        KeyError,
        TypeError,
        AttributeError,
    ) as exc:
        raise ValueError("无法读取 3MF 工程") from exc


def _preview(package, number, full):
    # Never resolve paths supplied in XML or extract the archive to disk.
    for name in (
        f"Metadata/plate_{number}.png",
        f"Metadata/plate_{number}_small.png",
        f"Metadata/plate_no_light_{number}.png",
        f"Metadata/top_{number}.png",
    ):
        try:
            info = package.getinfo(name)
        except KeyError:
            continue
        if not 33 <= info.file_size <= _MAX_PREVIEW:
            continue
        with package.open(info) as stream:
            header = stream.read(33)
            if not header.startswith(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR") or len(header) != 33:
                continue
            width, height = struct.unpack_from(">II", header, 16)
            if not (0 < width <= 4096 and 0 < height <= 4096):
                continue
            content = header + stream.read(_MAX_PREVIEW)
            if content.endswith(b"\0\0\0\0IEND\xaeB\x60\x82"):
                return content if full else True
    return None


def read_thumbnail(path, n):
    if type(n) is not int or n <= 0:
        raise ValueError("盘号无效")
    with _package(path) as package:
        image = _preview(package, n, True)
        if image:
            return image
    raise ValueError("本盘未保存可用的 PNG 缩略图")


def _settings(*levels):
    result = {}
    for field, key in (
        ("slot", "extruder"),
        ("layer_mm", "layer_height"),
        ("supports", "enable_support"),
    ):
        result[field] = next(
            (str(level[key]) for level in levels if level.get(key) not in (None, "")), None
        )
    return result


def _instance(obj, plate, settings):
    attrs = metadata(obj)
    part_names, overrides = [], []
    for part in obj.findall("part"):
        if part.get("subtype", "normal_part") != "normal_part":
            continue
        detail = metadata(part)
        part_names.append(
            detail.get("name") or part.get("id") or attrs.get("name") or obj.get("id")
        )
        overrides.append(_settings(detail, attrs, plate, settings))
    if not part_names and obj.find("part") is None:
        part_names.append(attrs.get("name") or obj.get("id"))
        overrides.append(_settings(attrs, plate, settings))
    aggregate = _settings(attrs, plate, settings)
    for key in aggregate:
        if overrides:
            values = {row[key] for row in overrides}
            aggregate[key] = next(iter(values)) if len(values) == 1 else None
    return dict(id=obj.get("id"), parts=part_names, part_settings=overrides, **aggregate)


def read_plates(path):
    """One row per model instance. Mixed child settings have no single object value."""
    with _package(path) as package:
        names = set(package.namelist())
        settings = json.loads(config(package, _PROJECT)) if _PROJECT in names else {}
        result = dict(
            printer=settings.get("printer_model"),
            nozzle=settings.get("nozzle_diameter", []),
            colors=settings.get("filament_colour", []),
            plates=[],
        )
        if _LAYOUT not in names:
            return result
        root = ET.fromstring(config(package, _LAYOUT))
        objects = {o.attrib["id"]: o for o in root.findall("object")}
        if len(objects) != len(root.findall("object")):
            raise ValueError("工程对象编号重复")
        seen = set()
        for plate in root.findall("plate"):
            info = metadata(plate)
            number = int(info["plater_id"])
            if number in seen or number <= 0:
                raise ValueError("工程盘号重复或无效")
            seen.add(number)
            instances = [
                _instance(objects[metadata(item)["object_id"]], info, settings)
                for item in plate.findall("model_instance")
            ]
            result["plates"].append(
                dict(
                    id=number,
                    name=info.get("plater_name") or f"第 {number} 盘",
                    thumbnail=bool(_preview(package, number, False)),
                    objects=instances,
                )
            )
        return result


def _csv_cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def make_bom(path):
    """UTF-8 with a BOM for spreadsheet clients, one row per printable part instance."""
    table = io.StringIO(newline="")
    writer = csv.writer(table)
    writer.writerow(["id", "plate", "object", "part", "slot", "layer_mm", "supports"])
    index = 0
    for plate in read_plates(path)["plates"]:
        for obj in plate["objects"]:
            for name, config_row in zip(obj["parts"], obj["part_settings"], strict=True):
                index += 1
                cells = [
                    index,
                    plate["id"],
                    obj["id"],
                    name,
                    config_row["slot"],
                    config_row["layer_mm"],
                    config_row["supports"],
                ]
                writer.writerow([_csv_cell(value) for value in cells])
    return table.getvalue().encode("utf-8-sig")
