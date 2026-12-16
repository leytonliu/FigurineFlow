"""Keep a reviewed Tripo source, the print parts and their interface evidence together."""

import json
import math


def review(folder, files, sha, height):
    by_name = {f["name"]: f for f in files}
    report = by_name.get("split-review.json")
    stls = {f["name"]: f["sha256"] for f in files if f["key"].endswith(".stl")}
    if not report:
        return (
            False,
            "请按固有色与接缝重新拆件，提交打印 STL、件号表和 split-review.json 接口报告",
        )
    if report["size"] > 8 * 1024**2:
        return False, "接口报告超过 8 MiB"
    try:
        data = json.loads((folder / report["key"]).read_text(encoding="utf-8-sig"))
        sample = data["scope"] == "sample"
        if data["scope"] not in ("sample", "full"):
            return False, "请填写 sample 或 full"
        if data["source_sha256"] != sha or data["target_mm"] != height:
            return False, "母版或目标高度变化，须在最终尺寸重建配合"
        for name, field in (
            ("partition-plan.json", "plan_sha256"),
            ("tripo-working.blend", "working_sha256"),
        ):
            if name in by_name or field in data:
                if by_name.get(name, {}).get("sha256") != data.get(field):
                    return False, "方案或工作副本已更改，请重新核对接口"
        if len(stls) < 2 or data["outputs"] != stls:
            return False, "接口报告与当前打印 STL 的文件名或摘要不一致"
        if not {"parts.csv", "flow-parts.csv"} & by_name.keys():
            return False, "请提交含件号、颜色与配对信息的零件表"
        joints = data["joints"]
        if not isinstance(joints, list) or not joints:
            return False, "缺少配对接口记录"
        parts = {p["id"]: p for p in data["parts"]}
        if len(parts) != len(stls) or {
            p.get("file", "part-" + key + ".stl") for key, p in parts.items()
        } != set(stls):
            return False, "件号映射与当前 STL 不一致"
        graph = {key: set() for key in parts}
        for j in joints:
            a, b = parts[j["male"]], parts[j["female"]]
            if a == b or j["type"] not in ("d", "recess", "plane", "custom"):
                return False, "请核对配对件号和接口类型"
            if j["type"] == "d" and (
                a["role"] != "structural" or b["role"] != "structural"
            ):
                return False, "一体 D 榫只用于隐藏承力接口"
            graph[j["male"]].add(j["female"])
            graph[j["female"]].add(j["male"])
            if j["type"] == "recess" and a["role"] != "decoration":
                return False, "请确认平背嵌件用途"
            if j["type"] in ("d", "recess"):
                rows = j["depth_min_median_max_mm"]
                if (
                    len(rows) < 3
                    or not (0 < j["clearance"] <= 2)
                    or any(
                        len(row) != 4
                        or not (0 < row[1] <= row[2] <= row[3])
                        or not all(map(math.isfinite, row))
                        or row[0] <= 0
                        for row in rows
                    )
                ):
                    return False, "缺少三个埋深的实测侧隙"
                if len({row[0] for row in rows}) < 3 or any(
                    abs(x - j["clearance"]) > 0.002 for row in rows for x in row[1:]
                ):
                    return False, "请复查不同埋深的侧隙和目标值"
                if j["type"] == "d" and not j["measured_relief_mm"] > 0:
                    return False, "D 榫缺少槽底实测余量"
            if j["type"] == "custom" and not j.get("evidence", "").strip():
                return False, "定制接口请说明测量结果"
        if sample:
            return (
                False,
                f"局部试件 · {len(stls)} 件 · {len(joints)} 处接口，不能作为整套摆盘输入",
            )
        seen = set()
        todo = [next(iter(graph))]
        while todo:
            key = todo.pop()
            if key not in seen:
                seen.add(key)
                todo.extend(graph[key] - seen)
        if len(seen) != len(parts):
            return False, "整套中还有孤立零件，请补齐连接关系"
        return (
            True,
            f"{len(stls)} 件 · {len(joints)} 处接口。请核对空槽、装入路径和装回外观",
        )
    except (
        ValueError,
        OSError,
        KeyError,
        IndexError,
        TypeError,
        AttributeError,
        RecursionError,
    ):
        return False, "接口报告解析失败，请核对 docs/partition.md"
