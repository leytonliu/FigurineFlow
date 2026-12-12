"""Run a local Bambu Studio CLI for each plate, keeping all evidence separate."""

import json
import tempfile
import subprocess
from pathlib import Path

from .inspectors import digest, extrusion, inventory


def read_plate(run, number):
    result = json.loads((run / "result.json").read_text(encoding="utf-8-sig"))
    rows = result["sliced_plates"]
    if (
        result["return_code"] != 0
        or result["plate_index"] != number
        or len(rows) != 1
        or rows[0]["id"] != number
    ):
        raise ValueError(f"第 {number} 盘切片结果与请求不符")
    code = run / f"plate_{number}.gcode"
    count = extrusion(code)
    if not count:
        raise ValueError(f"第 {number} 盘未找到有效 XY 挤出")
    return {
        "id": number,
        "moves": count,
        "gcode_sha256": digest(code),
        "warnings": rows[0]["warning_message"],
    }


def reslice(executable, source, out, *, runner=None):
    source, out = Path(source).resolve(), Path(out).resolve()
    original = digest(source)
    plates = inventory(source).get("plates")
    if not plates:
        raise ValueError("需要带盘号的 Bambu Studio 工程")
    identity = {"source": original, "studio": digest(executable)}
    stamp = out / "run.json"
    if out.exists():
        if not stamp.is_file() or json.loads(stamp.read_text(encoding="utf8")) != identity:
            raise ValueError("此目录未绑定到相同的工程与切片器，请指定新目录")
    else:
        out.mkdir(parents=True)
        stamp.write_text(json.dumps(identity), encoding="utf8")
    report = {"source_sha256": original, "plates": []}
    for plate in plates:
        number = plate["id"]
        cache = out / f"plate-{number:02d}.json"
        if cache.is_file():
            saved = json.loads(cache.read_text(encoding="utf8"))
            entry = read_plate(out / saved["folder"], number)
            if entry != saved["entry"]:
                raise ValueError("刀路或报告已改变，请在新目录复切")
        else:
            for attempt in range(2):
                run = Path(tempfile.mkdtemp(prefix=f"plate-{number:02d}-", dir=out))
                command = [
                    str(executable),
                    "--orient",
                    "0",
                    "--arrange",
                    "0",
                    "--slice",
                    str(number),
                    "--outputdir",
                    str(run),
                    str(source),
                ]
                with (run / "studio.log").open("wb") as log:
                    result = (runner or subprocess.run)(
                        command, stdout=log, stderr=subprocess.STDOUT
                    )
                if result.returncode == 0:
                    break
                if attempt or result.returncode not in (3221225477, -1073741819):
                    result.check_returncode()
                print(f"第 {number} 盘异常退出，保留日志并在新目录重试", flush=True)
            entry = read_plate(run, number)
            if digest(source) != original:
                raise ValueError("切片期间源工程发生变化")
            temp = run / "verified.json"
            temp.write_text(json.dumps(dict(folder=run.name, entry=entry)), encoding="utf8")
            temp.replace(cache)
        report["plates"].append(entry)
        print(json.dumps(entry, ensure_ascii=False), flush=True)
    if digest(source) != original:
        raise ValueError("切片期间源工程发生变化")
    (out / "slices.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8"
    )
    return report
