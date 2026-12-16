<p align="center">
  <img src="docs/hero.svg" width="100%" alt="FigurineFlow, a local workbench for 3D-printed figurines">
</p>

<h1 align="center">FigurineFlow</h1>

<p align="center">Plan the parts, check the fit, and turn a character model into a multicolor FDM print.</p>

<p align="center">
  <a href="README.md">简体中文</a> · <b>English</b> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a><br>
  <a href="https://github.com/leytonliu/FigurineFlow/releases/latest">Download</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#screens">Screens</a> ·
  <a href="https://github.com/leytonliu/FigurineFlow/issues">Issues</a> ·
  <a href="LICENSE">License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/github/v/release/leytonliu/FigurineFlow?color=805ad5" alt="Latest release">
  <img src="https://img.shields.io/badge/Python-3.11%2B-3673a5" alt="Python 3.11 or later">
  <img src="https://img.shields.io/badge/agents-Codex%20%7C%20Claude%20Code-e27b37" alt="Codex or Claude Code">
  <img src="https://img.shields.io/badge/license-MIT-64748b" alt="MIT license">
</p>

<table>
  <tr>
    <td width="50%" align="center"><a href="examples/mario/README.md"><img src="docs/turntable.gif" width="100%" alt="Full rotation of the assembled Mario figurine"></a><br><b>Mario</b> · Follow a real build from six photos to 31 parts.</td>
    <td width="50%" align="center"><a href="examples/bud/README.md"><img src="docs/explode.gif" width="100%" alt="Exploded view of a mushroom and its four parts"></a><br><b>Bud</b> · Open an editable copy and take it apart.</td>
  </tr>
</table>

## What is FigurineFlow?

FigurineFlow runs in your browser on your own computer. Start with reference photos, a completed Tripo GLB, existing print parts, or a Bambu Studio project. Review each stage yourself and use the [12 project skills](.agents/skills) to give Codex or Claude Code a specific modeling task.

<table>
  <tr>
    <td width="50%" valign="top"><b>🔍 Point to the problem</b><br><br>Mark a spot on a photo, isolate a part, or compare two revisions from the same angle.</td>
    <td width="50%" valign="top"><b>✂️ Try a cut</b><br><br>Move a cutting plane through an STL, inspect the intersection, then run Blender to create two closed pieces.</td>
  </tr>
  <tr>
    <td valign="top"><b>🧩 Redo one part</b><br><br>Choose the files to replace. Keep the other parts, revisit affected stages, and restore an earlier revision if the fit gets worse.</td>
    <td valign="top"><b>📖 Make an assembly guide</b><br><br>Read the parts list from the final 3MF, add photos in assembly order, and save the A4 guide as a PDF.</td>
  </tr>
</table>

### A real print

The first eye design used two tiny white highlights as separate pieces. Building the highlights into the eye whites saved two parts and made assembly easier. The [180 mm Mario case study](examples/mario/README.md) follows that decision through nine plates and a physical test print.

<p align="center">
  <img src="examples/mario/hero.webp" height="250" alt="Assembly rendered from the final meshes">
  <img src="examples/mario/print.webp" height="250" alt="Photograph of the assembled print"><br>
  <sub>Final assembly render and finished print</sub>
</p>

### Seven stages

The interface is in Simplified Chinese. The labels below match the navigation bar. Start at the stage that fits the files you already have.

| Preview | Stage | What to check |
| :---: | --- | --- |
| <img src="examples/mario/hero.webp" width="155" alt="Reference views"> | **1 · 原图**<br>Reference | Set the height in millimeters and mark the features to preserve. |
| <img src="examples/mario/views.webp" width="155" alt="Reference views"> | **2 · 多视图**<br>Views | Check front, left, right and rear views together before starting a new Tripo model. |
| <img src="examples/mario/stitch.webp" width="155" alt="Seam detail"> | **3 · 造型检查**<br>Review | Use the original GLB after Tripo segmentation and completion. Check open edges, confirm provenance and lock the file hash. |
| <img src="examples/mario/split.webp" width="155" alt="Early color split"> | **4 · 拆件**<br>Split and fit | Scale the assembly in Blender. Refine the copy, split by color and test each joint. |
| <img src="examples/mario/socket.webp" width="155" alt="Eye socket before and after repair"> | **5 · 摆盘**<br>Layout and slice | Group by color, choose orientations and re-slice each plate. Check supports and Z seams. |
| <img src="examples/mario/eyes.webp" width="155" alt="Eye parts"> | **6 · 实打**<br>Print | Photograph the test print. Dry-fit the parts before applying glue. |
| <img src="examples/mario/badge.webp" width="155" alt="Assembly drawing of the cap badge"> | **7 · 发布**<br>Publish | Match the guide to the final parts list, then review the PDF before sharing. |

## Quick start

You need **Python 3.11+** and a modern browser. The workbench uses Python's standard library. Install Blender for plane cuts and a compatible Bambu Studio for per-plate slicing. You can explore both examples without either application or an AI account.

### Ask an agent

Paste this into Codex or Claude Code.

> Clone https://github.com/leytonliu/FigurineFlow, read AGENTS.md, check the local Python installation, and launch the workbench. Start with a copy of the four-part mushroom example.

### Run it yourself

```sh
git clone https://github.com/leytonliu/FigurineFlow.git
cd FigurineFlow
python -X utf8 flow.py
```

On Windows you can also double-click `start-windows.cmd`. On macOS or Linux, run `sh start-mac.command`. Keep the terminal open and visit [the local workbench](http://127.0.0.1:8767/) if your browser doesn't open automatically.

1. Select **小灯菇** (Bud) → **打开示例副本** (Open a copy). Drag to rotate, then click **分解** (Explode).
2. Select `02-orange.stl` and preview a Z cut at **46 mm**. This coordinate is specific to the sample cap. With Blender installed, **执行拆件** runs the cut.
3. For your own files, select **新建项目** (New project). Choose a starting stage and drag in your files.

### Request a change

Select **返工** (Redo), choose only the files to replace, and describe the change. Click **交给 Codex** or **交给 Claude Code**, copy the task, and paste it into an agent session opened in this repository. The workbench displays the progress the agent reports. You review the result before moving on.

> Keep the outside of the cap and the badge height unchanged. Give the badge a flat back and cut a matching shallow recess. Show me the front and side views before and after. Leave my 3MF untouched.

## Screens

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/studio.png" width="100%" alt="Project library"><br><b>Project library</b> · Rotate the Mario assembly through 36 views.</td>
    <td width="50%" valign="top"><img src="docs/bud.png" width="100%" alt="Bud with its cap and eyes separated"><br><b>3D viewer</b> · Isolate individual meshes or pull the assembly apart.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/cut.png" width="100%" alt="Cutting plane through the mushroom cap"><br><b>Cut preview</b> · Check where the plane crosses the mesh.</td>
    <td width="50%" valign="top"><img src="docs/review.png" width="100%" alt="Side view of the repaired eye"><br><b>Review</b> · Spot an exposed socket wall before printing.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/layout.png" width="100%" alt="Candidate plate layout"><br><b>Plate planning</b> · Compare orientations and export candidate positions as CSV.</td>
    <td valign="top"><img src="docs/guide.png" width="100%" alt="Assembly guide editor"><br><b>Guide editor</b> · Choose photos, reorder steps, and print to PDF.</td>
  </tr>
</table>

## Local data and limits

- Projects live in `~/.figurineflow` by default. Back up the whole folder. Browser drafts stay in that browser. Check local paths before sharing an agent task.
- Complex modeling and shaped recesses require a creator or agent using modeling tools. The layout planner estimates rectangular footprints. Confirm clearances, supports, and the final 3MF in Bambu Studio.
- You control printing and publication. The public Mario walkthrough contains images and records only. Its original meshes and print project are excluded.

[Illustrated walkthrough](docs/quickstart.md) · [Zero-detour workflow (ZH)](docs/golden-path.md) · [CLI reference](docs/cli.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/leytonliu/FigurineFlow/issues)

The code, skills, templates, and original Bud example use the [MIT License](LICENSE). Mario imagery and associated character and trademark rights are outside that license. The staged workflow draws on [Charakuru](https://github.com/nanocle/Charakuru), and [React Bits](https://reactbits.dev/) inspired the interface.
