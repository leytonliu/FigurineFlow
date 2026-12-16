# FigurineFlow 命令行

[回到首页](../README.md) · [工作台图解](quickstart.md) · [命令入口](../flow.py)

在仓库根目录运行。以下示例使用 Python 3.11 及以上。若系统使用 `python3` 命令，把 `python` 替换成 `python3` 即可。

## 启动或接续

```sh
python -X utf8 flow.py
```

需要把试验和正式制作分开时，用 `--data` 选择独立目录。它是全局选项，要放在子命令前。下面两行先创建一套小灯菇副本，再从同一目录启动服务。`--port 0` 选择空闲端口，浏览器打开终端中给出的地址。

```sh
python -X utf8 flow.py --data work/tutorial demo
python -X utf8 flow.py --data work/tutorial serve --port 0 --no-browser
```

未指定目录时，程序读取 `FIGURINEFLOW_HOME`，否则使用 `~/.figurineflow`。浏览器草稿按地址与端口区分。更换端口前先保存制作要求，并单独导出说明书。

## 查看模型与新建项目

```sh
python -X utf8 flow.py inspect examples/bud/02-orange.stl
python -X utf8 flow.py new "小灯菇试配" --height 64 --start split
python -X utf8 flow.py list
```

`--height` 的单位为毫米。`--start` 可选 `source`、`views`、`model`、`split`、`layout`、`print`、`guide`，默认从原图阶段开始。完整定义见 [stages.json](../studio/stages.json)。

## 从 Tripo 补面原件开始

```sh
python -X utf8 flow.py inspect "补面后.glb"
python -X utf8 flow.py new "我的手办" --height 180 --start model
python -X utf8 flow.py add PROJECT_ID --rev REV "补面后.glb"
```

用上一条命令返回的项目 ID 和当前版本号替换占位符。在浏览器「造型检查」核对原件、开口和同角度对照图，确认来自 Tripo 分件后的补面结果。进入拆件后重新查询版本。

```sh
python -X utf8 flow.py status PROJECT_ID
python -X utf8 flow.py prepare PROJECT_ID --rev REV
```

`prepare` 调用本机 Blender，校验锁定的 SHA-256，将所有节点一起等比定尺，最低点归零。在独立目录生成 `tripo-working.blend` 和 `tripo-source.json`，记录来源、节点、变换和高度。已有精修副本时直接接续，避免从原件重复开始。命令不会请求云端生成、修补网格或自动通过审阅。

## 按件号生成配对榫槽

按[拆件方案](partition.md)登记定尺副本与 `partition-plan.json` 后，运行 `python -X utf8 flow.py partition PROJECT_ID --rev REV`。任务会回读 STL 并把本轮结果一起登记。局部试件标记为 `sample`，保留在拆件阶段。

## 和代理交接

以下命令中的 `PROJECT_ID` 和 `REV` 是占位符，分别换成项目 ID 与当前整数版本号。请沿用工作台复制出来的 `--data` 参数。`prompt` 会输出本机文件路径与本轮制作要求，不宜公开粘贴。

```sh
python -X utf8 flow.py status PROJECT_ID
python -X utf8 flow.py verify PROJECT_ID
python -X utf8 flow.py prompt PROJECT_ID
python -X utf8 flow.py progress PROJECT_ID --rev REV --percent 5 --message "核对本轮输入"
python -X utf8 flow.py progress PROJECT_ID --rev REV
```

报告进度不会改变项目版本。登记前重新检查进度，如果版本已经改变或任务取消，停止提交，先回工作台核对。手动新建的 64 mm 拆件项目可以用四个示例 STL 和一份零件表试一次登记。

```sh
python -X utf8 flow.py add PROJECT_ID --rev REV examples/bud/01-cream.stl examples/bud/02-orange.stl examples/bud/03-ink.stl examples/bud/04-ink.stl examples/bud/parts.csv
python -X utf8 flow.py history PROJECT_ID
python -X utf8 flow.py verify PROJECT_ID
```

命令行批量登记按文件顺序提交，每个成功的文件都会产生新版本。发生冲突先查询 `status`，核对已登记范围。由创作者在工作台检查后通过。返工前的原件只供对照，局部替换要沿用文件名。

## Blender 与 Bambu Studio

常规安装由工作台自动查找。需要指定路径时，按[本机工具配置](quickstart.md#检查工具路径)设置 `FIGURINEFLOW_BLENDER` 和 `FIGURINEFLOW_STUDIO`，再启动工作台。

- **平面拆件**　参见[用小灯菇试切](../examples/bud/README.md#尝试再切一刀)。`tools/split_model.py` 默认不加定位销。单件定尺会居中 XY 并把底面移到 Z=0，已对齐的整组装配件应使用统一变换。
- **逐盘复切**　使用可信的 3MF、兼容版本的切片器和新的输出目录。将示例中的文件路径换成本机实际路径。

```powershell
python -X utf8 flow.py slice "model.3mf" --studio "C:/Program Files/Bambu Studio/bambu-studio.exe" --out work/slice-01
```

工具保持原有摆向和位置，按盘保存日志和刀路，生成 [slices.json](../examples/mario/slices.json)。用命令行复切后把报告登记到工作台。复切与摆盘共用同一阶段，须同时登记对应的 3MF。相同源文件、切片器和预设可以续跑。外部预设或环境发生变化时换新目录。正挤出计数只能说明检测到挤出动作，仍要查看实际预览。

## 文件与验证范围

单个登记文件上限 512 MiB。WebGL 预览支持二进制 STL、OBJ 和内嵌未压缩的静态 GLB，单文件上限 40 MiB、总计至多 150 万三角面。STL 超过 15 万面时，未配对边统计为 `null`，不能按零处缺陷处理。

主要验证环境为 Windows、Python 3.13、Chrome、Blender 5.3 和 Bambu Studio 02.09.02.62。其他系统和软件版本需要另外验证。回归测试入口见[参与开发](../CONTRIBUTING.md)。
