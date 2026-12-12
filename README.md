<div align="center">

<img src="web/mark.svg" alt="" width="64">

# FigurineFlow · 手办工作台

**把参考图做成可以拆开打印、再亲手拼起来的手办。**

[最新版本](https://github.com/leytonliu/FigurineFlow/releases/latest)　·　[操作图解](docs/quickstart.md)　·　[马里奥实打案例](examples/mario/README.md)　·　[11 个项目技能](.agents/skills)　·　[参与开发](CONTRIBUTING.md)

</div>

![在项目库中拖动马里奥，从各个角度查看装配](docs/studio.png)

在本机浏览器里审图、旋转和拆开网格、试切、分色试排、检查 3MF、排版说明书。需要修面、雕刻或做复杂的共形拆件时，把当前步骤交给 Codex 或 Claude Code。每次提交都会保留可以回看的版本。

## 快速开始

已安装 Python 3.11+ 和现代浏览器即可打开。无需安装前端依赖或填写 API 密钥。

```sh
git clone https://github.com/leytonliu/FigurineFlow.git
cd FigurineFlow
python -X utf8 flow.py
```

Windows 可双击 [start-windows.cmd](start-windows.cmd)。macOS 和 Linux 可运行 `sh start-mac.command`。如果浏览器没有自动打开，访问 [本机工作台](http://127.0.0.1:8767/)。终端保持运行，按 Ctrl+C 退出。

也可以把下面这句话发给你的编程代理。

> 请从 https://github.com/leytonliu/FigurineFlow 克隆项目，阅读 AGENTS.md，核对 Python 和本机工具，启动工作台。先用小灯菇试做，保留现有模型。

## 打开就能试

| [旋转、拆开、查看单件](examples/bud/README.md) | [调整切面，调用 Blender](docs/quickstart.md) |
| --- | --- |
| ![小灯菇爆炸视图](docs/bud.png) | ![预览切割](docs/cut.png) |
| **按颜色和朝向试排** | **查找真实盘号与警告** |
| ![分色试排](docs/layout.png) | ![盘表和刀路](docs/plates.png) |
| **回到问题发生的版本** | **编辑图解，打印成 PDF** |
| ![眼窝修前修后](docs/review.png) | ![说明书排版](docs/guide.png) |

- **从案例开始**　拖动马里奥，点「查看制作过程」。36 个角度由定版装配渲染，八步回放可查眼窝修复、衣纹、九盘与实拍。公开案例只读。
- **从网格开始**　选「小灯菇」→「打开示例副本」。四个真实 STL 可单独查看、分解、调整料色和轴向平切。
- **从自己的文件开始**　新建项目，拖入照片、模型或手摆 3MF。用图上标记、单件选择和同机位对照说明改动。点「交给 Codex」复制任务，发到本仓库的代理会话，工作台会跟踪结果。可随时复制项目或选文件返工。

[跟着图解走完一次制作](docs/quickstart.md)　·　[查看版本、返工和验收原理](docs/design.md)

## 八步里，每一步都留下能检查的东西

| 步骤与操作规范 | 交付 | 重点 |
| --- | --- | --- |
| 01 [参考与定尺](.agents/skills/reference-analysis/SKILL.md) | 照片或源模型 | 尺寸、主视角、哪些细节不能改 |
| 02 [造型与修面](.agents/skills/figurine-modeling/SKILL.md) | 模型和对照图 | 相同机位复查轮廓、折痕与碎高光 |
| 03 [分色拆件](.agents/skills/color-partition/SKILL.md) | STL 或 3MF、[零件表](templates/parts.csv) | 平背、轮廓沉槽、实体完整性 |
| 04 [装配试配](.agents/skills/figurine-assembly/SKILL.md) | [配合记录](templates/fit.csv)、截面或试装报告 | 单边侧隙、轴向余量、完整装入路径 |
| 05 [摆盘与导出](.agents/skills/figurine-print-planner/SKILL.md) | 一个带盘号的 Bambu Studio 工程 | 着床、外露面、支撑接点、Z 缝 |
| 06 [逐盘复切](.agents/skills/fdm-print-validation/SKILL.md) | 与工程对应的 `slices.json` | 逐盘回读刀路，人工看警告与外墙 |
| 07 [实打验证](.agents/skills/physical-proof/SKILL.md) | 实拍与[试打记录](templates/print.md) | 干装、站稳、实际松紧与露缝 |
| 08 [拼装与发布](.agents/skills/figurine-assembly-guide/SKILL.md) | PDF、CSV 或 JSON 找件表 | 定版盘号、子件和装配顺序一致 |

另有[流程入口](.agents/skills/figurine-master/SKILL.md)、[外观对照](.agents/skills/visual-regression/SKILL.md)和[工程回读](.agents/skills/figurine-export/SKILL.md)。技能在仓库内维护，无需复制到个人目录。

## 为什么把马里奥做成主案例

第 36 轮从正面看，眼睛已经装好了。转到侧面，眼缘却露出一整圈槽壁。后来两只虹膜又在盘里轻微相交，切片仍能出刀路。最后拿到实物，蓝黑之间的缝还得重新试。

![同一只眼睛的槽壁修前与修后](examples/mario/socket.webp)

同一件手办有过 7 件试打、35 件分色草案、33 件手摆基准和 31 件定版。H2D 的第 11 盘与 A1 的第 03 盘都装过虹膜。**用件号追踪零件，用工程摘要确认哪一版上了打印机。** [看完整时间线和照片](examples/mario/README.md)

## 本地工具

```sh
python flow.py demo
python flow.py list
python flow.py inspect examples/bud/02-orange.stl
python flow.py new "我的手办" --height 180 --start split
```

将下面的 `PROJECT_ID` 和版本号换成 `list` 或 `status` 显示的实际值。要使用独立数据目录，可在每条命令的 `flow.py` 后、子命令前加 `--data "目录"`。

```sh
python flow.py status PROJECT_ID
python flow.py prompt PROJECT_ID
python flow.py add PROJECT_ID --rev 1 examples/bud/01-cream.stl examples/bud/parts.csv
python flow.py history PROJECT_ID
python flow.py verify PROJECT_ID
```

**逐盘复切**需要安装兼容的 Bambu Studio。用本地可信的工程和切片器，指定尚未创建的输出目录。

```powershell
python flow.py slice "model.3mf" --studio "C:/Program Files/Bambu Studio/bambu-studio.exe" --out work/slice-01
```

脚本固定摆向和位置，分别保存日志、结果和刀路，生成 [slices.json 示例所示的报告](examples/mario/slices.json)。回到工作台登记报告。从复切直接开始还要登记源工程。外部预设和环境未变时可用同一命令续跑。遇到警告，回到 Studio 检查对应层。

**Blender** 用于实际几何制作。跟着[原创示例](examples/bud/README.md)从脚本生成装配，或运行[平切工具](tools/split_model.py)。默认不加销。复杂的曲面拆色、建模和干涉分析由创作者或代理使用相应工具完成。工作台内的试排按投影外框估算并输出 CSV，候选仍需在切片器中落盘并保存 3MF。



## 数据、验证与边界

- 工作台只监听本机回环地址。项目默认存入用户主目录的 `.figurineflow`，含 SQLite 版本记录与登记文件副本。备份时复制整个目录。代理任务里带本机路径，交给第三方前请自行核对。
- 每个文件上限 512 MiB。WebGL 预览支持二进制 STL、OBJ 和内嵌未压缩的静态 GLB，每文件最多 40 MiB，合计至多 80 万三角面。只对单件不超过 15 万面的 STL 统计未配对边，超出时显示 `null`。预览颜色仅用于区分零件，分解方向是查看辅助。
- 工作台核对文件类型、摘要、部分几何与报告字段。图片、文档和人工判断仍需本人核实。无法由文件名证明已实打，也不能由正挤出计数推断可打印性。
- 本次在 Windows、Python 3.13、Chrome、Blender 5.3 和 Bambu Studio 02.09.02.62 验证主要路径。其他系统和切片器版本有待实测。没有后台打印、自动上传或强制订阅。

## 开发与许可

```sh
python -X utf8 -m unittest discover -s tests -v
```

欢迎提交[可复现的问题或改进](CONTRIBUTING.md)。工作台的阶段审阅和代理交接参考了 [Charakuru 的公开说明](https://github.com/nanocle/Charakuru)。本项目独立实现，未引入其发行包、代码或素材。视觉设计借鉴了 [React Bits](https://reactbits.dev/) 的动态背景与微交互。详见[设计取舍](docs/design.md)。

代码、技能、模板和原创小灯菇采用 [MIT](LICENSE)。马里奥仅用于展示本次制作过程，角色、商标及相关案例图不随软件授予使用许可。公开仓库不含马里奥原始模型、打印工程或个人工作区。
