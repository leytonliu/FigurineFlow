# FigurineFlow · 手办工作台

从一张参考图走到一盒能拼起来的彩色零件。用浏览器审图和验收，让 Codex 或 Claude Code 按当前步骤处理文件，把每次修改和实打反馈留在同一个项目里。

**[看 180 mm 马里奥完整复盘](examples/mario/README.md)**　·　[试用四件式小灯菇](examples/bud/README.md)　·　[查看 11 个技能](.agents/skills)　·　[实现说明](docs/design.md)

![工作台首次启动时的马里奥案例](docs/studio.png)

## 快速开始

需要 Python 3.11 或更高版本和现代浏览器。工作台只用 Python 标准库与浏览器内置功能。无需安装 Python 包、注册账号或配置 API 密钥。

```sh
git clone https://github.com/leytonliu/FigurineFlow.git
cd FigurineFlow
python -X utf8 flow.py
```

Windows 也可以双击 `start-windows.cmd`。macOS 和 Linux 可运行 `sh start-mac.command`，或把下文的 `python` 换成 `python3`。浏览器没有自动打开时访问 [本机工作台](http://127.0.0.1:8767/)。终端保持运行，按 Ctrl+C 退出。

1. **先看马里奥**。首次打开即是案例，点左侧步骤看眼窝修复、布缝走线、摆盘、九盘复切与实拍。图片可以点开放大。该回放是只读的。
2. **试着拆开小灯菇**。点击“打开小灯菇试件”。拖拽旋转，滚轮缩放，点击“分解查看”。四个 STL 都在仓库里，可以从分色拆件开始。
3. **新建自己的项目**。填成品高度和必须保留的特征。可从参考图、已有模型或已摆好的 3MF 接续。跳过的步骤标为非本次范围。
4. **登记文件，生成代理任务**。在本仓库打开 Codex 或 Claude Code，粘贴任务。任务带有技能入口、当前版本、文件路径、前序结论和本步验收要求。工作台不会自动启动或调用代理。也可以自行用 Blender 和切片器完成后登记结果。
5. **检查再继续**。同一步登记两张图即可滑动对照。确认结果后勾选核对项、写结论，再通过。需要回退时选择对应步骤，写下返工原因。本步和后续旧结果可在版本记录找回。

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

**Blender** 用于实际几何制作。跟着[原创示例](examples/bud/README.md)从脚本生成装配，或运行[平切工具](tools/split_model.py)。默认不加销。复杂的曲面拆色、建模、干涉分析及 PDF 编排由创作者或代理使用相应工具完成。

![小灯菇的装配坐标与分解预览](docs/bud.png)

## 数据、验证与边界

- 工作台只监听本机回环地址。项目默认存入用户主目录的 `.figurineflow`，含 SQLite 版本记录与登记文件副本。备份时复制整个目录。代理任务里带本机路径，交给第三方前请自行核对。
- 每个文件上限 512 MiB。二进制 STL 合计至多 80 万三角面时提供 WebGL 预览。只对单件不超过 15 万面的 STL 统计未配对边，超出时显示 `null`。预览颜色仅用于区分零件，分解方向是查看辅助。
- 工作台核对文件类型、摘要、部分几何与报告字段。图片、文档和人工判断仍需本人核实。无法由文件名证明已实打，也不能由正挤出计数推断可打印性。
- 本次在 Windows、Python 3.13、Chrome、Blender 5.3 和 Bambu Studio 02.09.02.62 验证主要路径。其他系统和切片器版本有待实测。没有后台打印、自动上传或强制订阅。

## 开发与许可

```sh
python -X utf8 -m unittest discover -s tests -v
```

欢迎提交[可复现的问题或改进](CONTRIBUTING.md)。工作台的阶段审阅和代理交接参考了 [Charakuru 的公开说明](https://github.com/nanocle/Charakuru)。本项目独立实现，未引入其发行包、代码或素材。详见[设计取舍](docs/design.md)。

代码、技能、模板和原创小灯菇采用 [MIT](LICENSE)。马里奥仅用于展示本次制作过程，角色、商标及相关案例图不随软件授予使用许可。公开仓库不含马里奥原始模型、打印工程或个人工作区。
