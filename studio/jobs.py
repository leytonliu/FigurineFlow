"""Local, version-guarded manufacturing jobs. No browser-provided command lines."""

import json
import math
import os
from pathlib import Path
import struct
import subprocess
import threading
import traceback
import uuid

from .inspectors import digest, stl
from .slicer import reslice
from .tripo import master_check
from .workflow import IDS, MAX_SIZE, ROOT, current

_jobs = {}
_lock = threading.Lock()


def _tool(kind):
    if kind in ("prepare", "partition"):
        kind = "split"
    # Explicit local overrides take priority. Only search fixed install locations.
    name = "BLENDER" if kind == "split" else "STUDIO"
    override = os.getenv("FIGURINEFLOW_" + name)
    if override:
        candidates = [Path(override)]
    elif kind == "split":
        candidates = [
            Path("/Applications/Blender.app/Contents/MacOS/Blender"),
            Path("/usr/bin/blender"),
            Path("/usr/local/bin/blender"),
            Path("/snap/bin/blender"),
        ]
        if os.name == "nt":
            base = Path(os.getenv("ProgramFiles", "C:/Program Files"))
            steam = Path(os.getenv("ProgramFiles(x86)", "C:/Program Files (x86)"))
            candidates = sorted(
                base.glob("Blender Foundation/Blender */blender.exe"), reverse=True
            ) + [steam / "Steam/steamapps/common/Blender/blender.exe"]
    elif os.name == "nt":
        candidates = [
            Path(os.getenv("ProgramFiles", "C:/Program Files"))
            / "Bambu Studio/bambu-studio.exe"
        ]
    else:
        candidates = [
            Path("/Applications/BambuStudio.app/Contents/MacOS/BambuStudio"),
            Path("/usr/bin/bambu-studio"),
            Path("/usr/local/bin/bambu-studio"),
        ]
    for path in candidates:
        if os.name == "nt" and path.suffix.lower() != ".exe":
            continue
        if path.is_absolute() and path.is_file() and os.access(path, os.X_OK):
            return path
    return None


def capabilities():
    return {
        "resize": True,
        "blender": bool(_tool("split")),
        "studio": bool(_tool("slice")),
    }


def _inputs(p, kind, args):
    if p.get("archived"):
        raise ValueError("请先将项目从归档移回项目库")
    stage = {
        "partition": "split",
        "prepare": "split",
        "resize": "model",
        "split": "split",
        "slice": "layout",
    }.get(kind)
    if not stage or p["index"] != IDS.index(stage):
        raise ValueError("只能在对应的当前制作阶段启动任务")
    if kind in ("prepare", "partition"):
        model = p["steps"][IDS.index("model")]
        source = master_check(model)[1]
        if args or not source or source["sha256"] != model.get("tripo_sha256"):
            raise ValueError("请先确认 Tripo 原件。定尺直接使用项目目标高度")
        if kind == "partition":
            named = {f["name"]: f for f in current(p)["files"]}
            if not {"partition-plan.json", "tripo-working.blend"} <= named.keys():
                raise ValueError("请先登记 tripo-working.blend 和 partition-plan.json")
            if named["partition-plan.json"]["size"] > 1024**2:
                raise ValueError("拆件方案过大")
            return named["partition-plan.json"]
        if any(
            f["name"].lower() in ("tripo-working.blend", "tripo-source.json")
            for f in current(p)["files"]
        ):
            raise ValueError("本步已有定尺文件，请沿用已有副本或先移出本轮记录")
        return source
    if kind == "slice":
        if args:
            raise ValueError("复切只读取已登记的工程")
        layout = p["steps"][IDS.index("layout")]
        files = [f for f in layout["files"] if f["key"].endswith(".3mf")]
        if len(files) != 1 or not files[0]["stats"].get("plates"):
            raise ValueError("请保留一个带盘号的 Bambu Studio 工程")
        return files[0]
    if kind == "resize":
        height = args.get("height")
        if (
            set(args) != {"file", "height"}
            or type(height) not in (int, float)
            or not 0.01 <= height <= 10000
        ):
            raise ValueError("目标高度应为 0.01 至 10000 mm")
    elif set(args) != {"file", "axis", "position"} or args["axis"] not in (
        "X",
        "Y",
        "Z",
    ):
        raise ValueError("请选择 STL、切割方向和位置")
    selected = next(
        (
            f
            for step in p["steps"][: p["index"] + 1]
            for f in step["files"]
            if f["key"] == args["file"] and f["key"].endswith(".stl")
        ),
        None,
    )
    if not selected:
        raise ValueError("找不到本版登记的 STL")
    lo, hi = selected["stats"]["bounds"]
    if kind == "resize":
        if (
            hi[2] <= lo[2]
            or selected["stats"].get("zero_area")
            or selected["stats"].get("edges_not_paired")
        ):
            raise ValueError("请先修复 STL 中的零高度、退化面或开口边")
        if max(b - a for a, b in zip(lo, hi)) * height / (hi[2] - lo[2]) > 10000.0001:
            raise ValueError("缩放后有尺寸超过 10000 mm，请核对单位")
        return selected
    position = args["position"]
    axis = "XYZ".index(args["axis"])
    if (
        type(position) not in (int, float)
        or not lo[axis] < position < hi[axis]
        or not math.isfinite(position)
    ):
        raise ValueError(f"剖切位置必须在 {lo[axis]:g} 与 {hi[axis]:g} mm 之间")
    return selected


def prepare_files(tool, source, input_path, height, folder, runner=subprocess.run):
    command = [
        str(tool),
        "--background",
        "--factory-startup",
        "--disable-autoexec",
        "--python-exit-code",
        "1",
        "--python",
        str(ROOT / "tools/prepare_tripo.py"),
        "--",
        str(input_path),
        source["sha256"],
        str(height),
        str(folder),
    ]
    with (folder / "blender.log").open("wb") as log:
        runner(command, stdout=log, stderr=subprocess.STDOUT).check_returncode()
    report = json.loads((folder / "tripo-source.json").read_text(encoding="utf8"))
    parts = source["stats"]["tripo_parts"]
    if (
        len(report["objects"]) != len(parts)
        or report["source_sha256"] != source["sha256"]
    ):
        raise ValueError("请核对导入节点数量与原件摘要")
    # Blender may discard triangles with repeated vertex indices on import.
    expected = sorted(p["triangles"] - p.get("repeated_index_faces", 0) for p in parts)
    actual = sorted(obj["faces"] for obj in report["objects"])
    if actual != expected:
        raise ValueError("导入前后各节点有效面数有变化，请检查原件与 Blender 导入结果")
    return [folder / "tripo-working.blend", folder / "tripo-source.json"]


class _Job:
    def __init__(self, ws, p, kind, args, source, tool):
        self.ws, self.project = ws, p
        self.kind, self.source, self.args, self.tool = kind, source, args, tool
        self.cancelled = False
        self.child = None
        uid = uuid.uuid4().hex[:12]
        self.folder = ws.path / p["id"] / "jobs" / uid
        self.input = ws.path / p["id"] / source["key"]
        self.public = dict(
            id=uid,
            project=p["id"],
            source_revision=p["rev"],
            kind=kind,
            status="running",
            progress=1,
            message="核对输入文件",
            cancellable=True,
        )

    def check(self):
        if self.cancelled:
            raise ValueError("任务已停止，未登记新结果")

    def progress(self, value, message):
        with _lock:
            self.check()
            self.public.update(progress=value, message=message)

    def run_tool(self, command, **kwargs):
        if self.kind == "slice":
            plates = [plate["id"] for plate in self.source["stats"]["plates"]]
            number = int(command[command.index("--slice") + 1])
            index = plates.index(number)
            self.progress(
                5 + int(index * 87 / len(plates)),
                f"正在复切第 {number} 盘 · {index + 1}/{len(plates)}",
            )
        with _lock:
            self.check()
            child = subprocess.Popen(
                command,
                stdin=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                **kwargs,
            )
            self.child = child
        try:
            exit_code = child.wait(timeout=1800)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
            raise ValueError("本机工具运行超过 30 分钟，请检查日志后重试") from None
        finally:
            with _lock:
                self.child = None
        self.check()
        return subprocess.CompletedProcess(command, exit_code)

    def resize(self):
        # One affine transform for every triangle. Normals, winding and attribute words
        # stay untouched under uniform positive scaling and translation.
        height = self.args["height"]
        lo, hi = self.source["stats"]["bounds"]
        origin = ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2])
        factor = height / (hi[2] - lo[2])
        path = self.folder / f"sized-{self.source['key'][:8]}.stl"
        count = self.source["stats"]["triangles"]
        size = self.input.stat().st_size
        if size != count * 50 + 84 or size > MAX_SIZE:
            raise ValueError("STL 大小或面数不正确")
        with self.input.open("rb") as src, path.open("xb") as out:
            if src.read(84)[80:] != struct.pack("<I", count):
                raise ValueError("STL 面数不一致")
            out.write(
                struct.pack(
                    "<80sI", b"FigurineFlow, mm, centered XY, bottom Z=0", count
                )
            )
            for i in range(count):
                if i % 4096 == 0:
                    self.progress(
                        5 + int(i * 70 / count), "正在等比缩放并将底面移至 Z=0"
                    )
                row = src.read(50)
                values = struct.unpack_from("<12f", row)
                if not all(map(math.isfinite, values)):
                    raise ValueError("STL 包含无效法线或坐标")
                points = [
                    (v - origin[k % 3]) * factor for k, v in enumerate(values[3:])
                ]
                out.write(row[:12] + struct.pack("<9f", *points) + row[-2:])
        self.progress(80, "回读缩放尺寸和网格")
        output = stl(path)
        if (
            output["zero_area"]
            or output["edges_not_paired"]
            or not math.isclose(output["bounds"][1][2], height, rel_tol=1e-6)
        ):
            raise ValueError("精度损失或网格异常，请核对尺寸")
        caveat = "，大网格需另查封闭性" if output["edges_not_paired"] is None else ""
        return [path], f"已按 {factor:.5g} 倍缩放至 {height:g} mm，底面 Z=0{caveat}"

    def prepare(self):
        self.progress(12, "Blender 正在整组导入 Tripo 原件并定尺")
        height = self.project["height"]
        files = prepare_files(
            self.tool, self.source, self.input, height, self.folder, self.run_tool
        )
        return files, f"已生成 {height:g} mm 工作副本与来源记录，原件未改动"

    def partition(self):
        p = self.project
        self.ws.verify(p)
        files = {f["name"]: f for f in current(p)["files"]}
        source = files["tripo-working.blend"]
        sha = p["steps"][IDS.index("model")]["tripo_sha256"]
        out = self.folder / "partition"
        log = self.folder / "blender.log"
        self.progress(12, "Blender 正在按件号重拆、生成配对榫槽并回读 STL")
        command = [
            str(self.tool),
            "--background",
            "--factory-startup",
            "--disable-autoexec",
            "--python-exit-code",
            "1",
            "--python",
            str(ROOT / "tools/partition.py"),
            "--",
            str(self.ws.path / p["id"] / source["key"]),
            str(self.input),
            str(out),
            sha,
            str(p["height"]),
        ]
        with log.open("wb") as stream:
            result = self.run_tool(command, stdout=stream, stderr=subprocess.STDOUT)
        if result.returncode:
            reason = next(
                (
                    s.partition("PARTITION_ERROR:")[2]
                    for s in log.read_text(
                        encoding="utf8", errors="replace"
                    ).splitlines()
                    if s.startswith("PARTITION_ERROR:")
                ),
                None,
            )
            raise ValueError(reason or "拆件失败，查看 blender.log")
        self.progress(88, "核对配对报告、输入版本和输出摘要")
        self.ws.verify(p)
        report = out / "split-review.json"
        data = json.loads(report.read_text(encoding="utf8"))
        parts = sorted(out.glob("part-*.stl"))
        if not parts or data["outputs"] != {path.name: digest(path) for path in parts}:
            raise ValueError("输出 STL 未与报告配对")
        existing = {name for name in files if name.lower().endswith(".stl")}
        if existing and existing != set(data["outputs"]):
            raise ValueError("本步已有不同零件，请在项目副本中试拆，避免混入旧件")
        if data["scope"] == "sample" and existing:
            if "split-review.json" not in files:
                raise ValueError("请在独立项目副本试拆，避免覆盖已有打印件")
            prior = self.ws.path / p["id"] / files["split-review.json"]["key"]
            if json.loads(prior.read_text(encoding="utf8")).get("scope") != "sample":
                raise ValueError("局部试件不可覆盖整套结果")
        label = "局部试件" if data["scope"] == "sample" else "整套候选"
        return [
            *parts,
            out / "partition.blend",
            out / "flow-parts.csv",
            report,
        ], f"{label} · {len(parts)} 件，{len(data['joints'])} 处接口，待装配复核"

    def split(self):
        self.progress(14, "Blender 正在切割并封口")
        out = self.folder / "split"
        command = [
            str(self.tool),
            "--background",
            "--factory-startup",
            "--disable-autoexec",
            "--python-exit-code",
            "1",
            "--python",
            str(ROOT / "tools/split_model.py"),
            "--",
            "--input",
            str(self.input),
            "--output-dir",
            str(out),
            "--axis",
            self.args["axis"],
            "--position",
            str(self.args["position"]),
            "--assembly-space",
        ]
        lo, hi = self.source["stats"]["bounds"]
        # Calibrated small parts, such as pupils, are common here. The unit is explicit in the UI.
        if max(b - a for a, b in zip(lo, hi)) < 10:
            command.append("--allow-suspicious-scale")
        with (self.folder / "blender.log").open("wb") as log:
            self.run_tool(
                command, stdout=log, stderr=subprocess.STDOUT
            ).check_returncode()
        self.progress(75, "回读切面与网格")
        manifest = json.loads((out / "manifest.json").read_text(encoding="utf8"))
        if (
            manifest["status"] != "ok"
            or manifest["piece_coordinates"] != "assembly"
            or len(manifest["pieces"]) != 2
            or any(f["mesh"]["volume_mm3"] <= 0 for f in manifest["pieces"])
        ):
            raise ValueError("剖切后出现开口或空零件，请调整切面或先修复源网格")
        # Output paths always use generated names. Preserve recognizable names in the project.
        tag = self.source["key"][:8]
        paths = []
        for index, piece in enumerate(manifest["pieces"], 1):
            target = out / f"cut-{tag}-{index}.stl"
            (out / f"part_{index:02}.stl").rename(target)
            paths.append(target)
            piece["file"] = target.name
        manifest.update(
            input=self.source["name"],
            source_sha256=self.source["sha256"],
            outputs=[path.name for path in paths],
        )
        report = (out / "manifest.json").rename(out / f"cut-{tag}.json")
        report.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf8"
        )
        return [*paths, report], "已生成两件 STL 和切割清单，请复核分件及编号"

    def slice(self):
        out = self.folder / "slice"
        try:
            result = reslice(self.tool, self.input, out, runner=self.run_tool)
        except subprocess.CalledProcessError as exc:
            plate = exc.cmd[exc.cmd.index("--slice") + 1]
            if exc.returncode in (-6, 4294967290):
                raise ValueError(
                    f"第 {plate} 盘无法解析输入工程（Studio -6）。请在 Studio 中打开并另存为新工程后重试"
                ) from exc
            raise ValueError(
                f"第 {plate} 盘复切失败（Studio {exc.returncode}），请查看日志"
            ) from exc
        rows = result["plates"]
        warnings = sum(bool(row["warnings"]) for row in rows)
        return [
            out / "slices.json"
        ], f"{len(rows)} 盘已出刀路，{warnings} 盘有警告，请复核预览"

    def run(self):
        try:
            self.folder.mkdir(parents=True)
            if digest(self.input) != self.source["sha256"]:
                raise ValueError("输入文件已改变，请重新登记")
            process, event = {
                "partition": (self.partition, "按分色方案重拆并生成配对榫槽"),
                "prepare": (self.prepare, "Tripo 整组定尺"),
                "split": (self.split, "Blender 平面切割"),
                "slice": (self.slice, "Bambu Studio 逐盘复切"),
                "resize": (self.resize, "STL 等比定尺"),
            }[self.kind]
            paths, message = process()
            self.progress(94, "校验版本")
            if digest(self.input) != self.source["sha256"]:
                raise ValueError("处理期间输入文件已改变，未登记结果")
            p = self.project
            if self.ws.read(p["id"])["rev"] != p["rev"]:
                raise ValueError("项目已更新，未登记过期结果，请刷新后重试")
            with _lock:
                self.check()
                self.public.update(
                    cancellable=False, progress=97, message="正在登记文件"
                )
            replace = (
                self.source["key"]
                if self.kind in ("split", "resize")
                and self.source in current(p)["files"]
                else None
            )
            result = self.ws.attach_batch(
                p,
                paths,
                replace=replace,
                event=event,
            )
            with _lock:
                self.public.update(
                    status="done",
                    progress=100,
                    message=message,
                    revision=result["rev"],
                    outputs=[path.name for path in paths],
                )
        except Exception as exc:
            try:
                (self.folder / "error.log").write_text(
                    traceback.format_exc(), encoding="utf8"
                )
            except OSError:
                pass
            reason = (
                str(exc)
                if isinstance(exc, ValueError)
                else "工具运行或文件登记失败，请查看日志"
            )
            with _lock:
                if self.cancelled:
                    reason = "任务已停止，未登记新结果"
                self.public.update(
                    status="error",
                    cancellable=False,
                    message=reason,
                    folder=str(self.folder),
                )


def start_job(ws, p, kind, **args):
    live = ws.read(p["id"])
    if live["rev"] != p["rev"]:
        raise ValueError("项目已更新，请刷新后重试")
    source = _inputs(live, kind, args)
    tool = _tool(kind) if kind != "resize" else None
    if kind != "resize" and not tool:
        raise ValueError(
            "未找到 Blender"
            if kind in ("split", "prepare", "partition")
            else "未找到 Bambu Studio"
        )
    key = (ws.path, live["id"])
    with _lock:
        if key in _jobs and _jobs[key].public["status"] == "running":
            raise ValueError("本项目已有任务在运行")
        job = _Job(ws, live, kind, args, source, tool)
        _jobs[key] = job
        threading.Thread(target=job.run, daemon=True).start()
        return job.public.copy()


def get_job(ws, pid):
    with _lock:
        job = _jobs.get((ws.path, pid))
        return job.public.copy() if job else None


def cancel_job(ws, pid, job_id):
    with _lock:
        job = _jobs.get((ws.path, pid))
        if not job or job.public["id"] != job_id or not job.public["cancellable"]:
            raise ValueError("任务已结束或已进入登记阶段")
        job.cancelled = True
        if job.child and job.child.poll() is None:
            job.child.terminate()
        job.public.update(message="正在停止任务", cancellable=False)
        return job.public.copy()
