<p align="center">
  <img src="docs/hero.svg" width="100%" alt="FigurineFlow · 小灯菇的帽盖、主体与双眼分解示意">
</p>

<h1 align="center">FigurineFlow · 手办工作台</h1>

<p align="center">从一张参考图到一盒分色零件，打印出来，亲手拼好。</p>

<p align="center">
  <b>简体中文</b> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a><br>
  <a href="https://github.com/leytonliu/FigurineFlow/releases/latest">下载</a> ·
  <a href="#开始使用">开始使用</a> ·
  <a href="#工作台画面">工作台画面</a> ·
  <a href="https://github.com/leytonliu/FigurineFlow/issues">反馈问题</a> ·
  <a href="#许可与致谢">许可</a>
</p>

<p align="center">
  <img src="https://img.shields.io/github/v/release/leytonliu/FigurineFlow?color=8259ef" alt="最新版本">
  <img src="https://img.shields.io/badge/Python-3.11%2B-3676ab" alt="Python 3.11 及以上">
  <img src="https://img.shields.io/badge/agent-Antigravity%20%7C%20Codex%20%7C%20Claude%20Code-f97316" alt="Antigravity、Codex 与 Claude Code">
  <img src="https://img.shields.io/badge/license-MIT-64748b" alt="MIT 许可">
</p>

<table>
  <tr>
    <td width="50%" align="center"><a href="examples/mario/README.md"><img src="docs/turntable.gif" width="100%" alt="马里奥定版装配旋转一周"></a><br><b>马里奥</b> · 看 180 mm 手办从六张照片到实打成品</td>
    <td width="50%" align="center"><a href="examples/bud/README.md"><img src="docs/explode.gif" width="100%" alt="小灯菇分解、查看网格和合拢"></a><br><b>小灯菇</b> · 用四个 STL 亲手试一次拆件</td>
  </tr>
</table>

## FigurineFlow 是什么

我做马里奥的时候，最费工夫的是那些要等拼起来才看得出的问题。比如眼睛从正面看刚刚好，转到侧面才发现眼窝切深了，露出一圈槽壁。改完还得记得换掉哪几件、重切哪几盘、更新说明书里的哪张图。

我把这套做手办的流程整理成了 **一个本地工作台和 [12 个项目技能](.agents/skills)**。你可以在浏览器里从 1 张参考图出发，先生成标准多视图、经 Tripo 生成并补面出三维母版，再把精修、分色拆件和摆盘交给 Antigravity、Codex 或 Claude Code。已有补面原件可以直接从「造型检查」开始，已有分色零件或 3MF 可以接续拆件或摆盘。

**角色造型以 Tripo 分件补面后的原始 GLB 为准。** 新角色依次在 Tripo 完成多视图建模、语义分件、补面。工作台读取原件的网格节点和开放边，你确认来源后锁定 SHA-256。代理在副本上定尺、修局部曲面、分色和设计接口。整体姿态或表情偏差太大时，回 Tripo 调整。

已有补面 GLB 时，拖入工作台，确认原件后点 **拆件 → 本机工具 → 生成 Blender 工作副本**。工作台整组缩放并保留节点的相对位置，一并生成来源记录。[查看操作步骤](docs/quickstart.md) · [命令行定尺](docs/cli.md)

### 能做什么

<table>
  <tr>
    <td width="50%" valign="top"><b>📍 在图上指出要改的地方</b><br><br>点一下帽檐、眉尾或衣物接缝，写下要保留的细节。发给代理的任务会带上标记位置、原件和当前版本。</td>
    <td width="50%" valign="top"><b>🧩 拆开看，也能只重做一件</b><br><br>隐藏帽盖、单独看眼睛，拖动切面检查切在哪里。返工时只选要替换的文件，同一步的其他零件留在原处。</td>
  </tr>
  <tr>
    <td valign="top"><b>🎨 从分色追到每一盘</b><br><br>按件号记录料色和方向，试排后读回手摆 3MF。点开一盘，查看里面的零件、层高、支撑设置和复切警告。</td>
    <td valign="top"><b>📖 用定版工程做拼装指南</b><br><br>从 3MF 提取找件表，配上实拍和分解图。按装入顺序排好每一步，导出 CSV，用浏览器保存 A4 PDF。</td>
  </tr>
</table>

### 做出来是什么样

这只马里奥最后分成了 **31 件，9 盘**。光是两只眼睛，一开始就有八件。后来把两颗白色高光和眼白做在一起，少找了两个小白点，也少粘了两次。

<p align="center">
  <a href="examples/mario/README.md"><img src="examples/mario/hero.webp" height="286" alt="按定版网格复原的装配渲染"></a>
  <a href="examples/mario/README.md"><img src="examples/mario/print.webp" height="286" alt="打印拼装后的马里奥实拍"></a><br>
  <sub>左侧为定版装配渲染，右侧为打印成品实拍。<a href="examples/mario/README.md">查看完整制作记录 →</a></sub>
</p>

### 制作流程

| 预览 | 步骤 | 这一关看什么 |
| :---: | --- | --- |
| <img src="examples/mario/hero.webp" width="168" alt="单张参考原图"> | **01 · [原图](.agents/skills/multiview-tripo/SKILL.md)** | 只需拖入 1 张参考图并定目标总高，直接交给代理生成正/左/右/背标准四视图。 |
| <img src="examples/mario/views.webp" width="168" alt="标准多视图对照"> | **02 · [多视图](.agents/skills/multiview-tripo/SKILL.md)** | 与原图并排检查四视图是否一致；有问题点图标记重画单张，确认后送 Tripo 生成并补面。 |
| <img src="examples/mario/stitch.webp" width="168" alt="造型对照与细节"> | **03 · [造型检查](.agents/skills/figurine-modeling/SKILL.md)** | 旋转 Tripo 3D 母版与原图并排对照，锁最终毫米高；局部瑕疵点图修面，体形不对回 Tripo 重出。 |
| <img src="examples/mario/socket.webp" width="168" alt="拆件与眼窝修前修后"> | **04 · [拆件](.agents/skills/color-partition/SKILL.md)** | 按固有色、接缝和打印方向重新划分零件。用[分件方案](docs/partition.md)生成一体 D 榫或平背浅槽，查看导出 STL 的实测间隙。 |
| <img src="docs/plates.png" width="168" alt="九盘与复切记录"> | **05 · [摆盘](.agents/skills/figurine-print-planner/SKILL.md)** | 同屏看按色分盘、Z 缝、层高与逐盘复切结果，不满意点盘提调整。 |
| <img src="examples/mario/eyes.webp" width="168" alt="眼睛局部细节"> | **06 · [实打](.agents/skills/physical-proof/SKILL.md)** | 传实拍图核对干装松紧与站姿，有问题一键局部返工只换对应 STL。 |
| <img src="examples/mario/badge.webp" width="168" alt="帽徽装配图解"> | **07 · [发布](.agents/skills/figurine-assembly-guide/SKILL.md)** | 从定版 3MF 一键排版高清 A4 拼装指南、找件表与最终交付包。 |

## 开始使用

| 想做的事 | 需要准备 |
| --- | --- |
| 打开工作台、看案例、旋转网格 | Python 3.11 或更新版本、支持 WebGL 的浏览器 |
| 给已有 STL 定尺、分色、试排 | 准备好二进制 STL，仓库里也有一套[小灯菇](examples/bud)可试 |
| 执行平面拆件 | 本机安装 Blender |
| 逐盘复切 | 本机安装支持命令行切片的 Bambu Studio |
| 让代理协助制作 | 使用自己的 Codex 或 Claude Code，在仓库目录打开会话 |

### 让代理帮你启动

复制下面这段话，发给 Codex 或 Claude Code。

```text
请帮我从 https://github.com/leytonliu/FigurineFlow 克隆项目。
阅读 AGENTS.md，检查本机 Python、Blender 和 Bambu Studio 的可用情况。
启动工作台，先打开小灯菇的示例副本，带我看一下怎么拆开检查。
```

### 自己启动

```sh
git clone https://github.com/leytonliu/FigurineFlow.git
cd FigurineFlow
python -X utf8 flow.py
```

也可以从[发布页](https://github.com/leytonliu/FigurineFlow/releases/latest)下载源代码并解压。Windows 双击 `start-windows.cmd`，macOS 或 Linux 在项目目录运行 `sh start-mac.command`。保持终端开启，在浏览器访问 [127.0.0.1:8767](http://127.0.0.1:8767/)。

**第一次用，建议试试切一顶帽盖。** 在项目库选择「小灯菇」→「打开示例副本」，选 `02-orange.stl`，法向选 Z，填入 46 mm。点「预览切面」，转一圈看看交线。安装了 Blender 就可以点「执行拆件」。这个坐标只适用于示例帽盖。

[跟着图解走完一次制作](docs/quickstart.md) · [零弯路标准流程与避坑指南](docs/golden-path.md) · [命令行与工具配置](docs/cli.md) · [版本与验收原理](docs/design.md)

## 怎么请代理修改

选中要改的图片或零件，写下范围和要求。点「交给 Codex」或「交给 Claude Code」，把生成的任务粘贴到代理会话。比如眼睛周围露出了槽壁，可以这样说。

> 只修左眼靠鼻梁这段。保留眼白露出的高度，别动眉毛和另一只眼。给我一组正面和斜侧面同角度对比，先别更新整套打印工程。

代理按任务上报进度、提交文件后，回到工作台检查。需要调整就选「返工」，只勾要替换的文件。觉得上一版更好，点右上角的版本号就能找回。

## 工作台画面

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/studio.png" width="100%" alt="项目库和装配转台"><br><b>项目库</b> · 拖动查看 36 个角度，打开案例或复制自己的项目。</td>
    <td width="50%" valign="top"><img src="docs/bud.png" width="100%" alt="四件式小灯菇分解预览"><br><b>三维检查</b> · 拖动分解滑杆，单独查看、隐藏和还原零件。</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/cut.png" width="100%" alt="帽盖的切面"><br><b>平面拆件</b> · 先看切面与网格的交线，再决定是否动刀。</td>
    <td valign="top"><img src="docs/review.png" width="100%" alt="眼窝返工对照"><br><b>修前修后</b> · 对比鼻梁一侧的眼窝边缘，检查槽壁是否外露。</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/layout.png" width="100%" alt="按颜色和方向试排"><br><b>分色试排</b> · 选朝下轴、旋转方向和间距，导出候选坐标。</td>
    <td valign="top"><img src="docs/guide.png" width="100%" alt="拼装说明书排版"><br><b>拼装指南</b> · 换封面、找零件、排列图解，打印前逐页检查。</td>
  </tr>
</table>

## 常见问题

**只给一张照片，能直接出整套打印文件吗？**<br>
照片可以作为起点。建模和复杂曲面拆件需要创作者或代理配合建模工具完成。试排按外框估算并输出 CSV，最终 3MF 要在切片器里核实支撑、禁区和朝向。打印与发布由你决定。

**项目保存在什么地方？**<br>
默认保存在本机用户目录的 `.figurineflow` 下。备份时复制整个目录。未提交的草稿留在当前浏览器。代理任务包含本机文件路径，发送前请核对内容。

**能下载马里奥的 STL 吗？**<br>
公开案例包含渲染、实拍和制作记录，未附马里奥原始模型和 3MF。想试完整的网格操作，可以用仓库自带的[小灯菇四件套](examples/bud)。

## 许可与致谢

代码、技能、模板和原创小灯菇采用 [MIT 许可](LICENSE)。马里奥案例图、角色及商标不在该许可范围内。

工作台的分步审阅与代理交接借鉴了 [Charakuru](https://github.com/nanocle/Charakuru)，动态背景和交互参考了 [React Bits](https://reactbits.dev/)。欢迎[提交问题](https://github.com/leytonliu/FigurineFlow/issues)或[参与开发](CONTRIBUTING.md)。
