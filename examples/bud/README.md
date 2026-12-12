# 小灯菇 · 一个可以自己改的拆件示例

这是一个 64 mm 的原创示例。四件分别是主体、帽盖和两颗眼件。文件使用毫米和统一的装配坐标。打开[工作台](../../README.md)，选择「小灯菇」并打开示例副本，即可旋转和分解。

![分解预览](../../docs/bud.png)

## 重建

在仓库根目录使用 Blender 的后台模式。输出目录应尚不存在。脚本会清空当前场景，请在独立进程中运行。

```sh
blender --background --factory-startup --python-exit-code 1 --python examples/bud/build.py -- work/bud
python flow.py inspect work/bud/02-orange.stl
```

输出一份装配文件 `Bud.blend` 和四个二进制 STL。脚本检查网格的边、体积和退化面。若重命名或增减零件，同步更新 [parts.csv](parts.csv)。

## 看懂配合面

帽盖沿 −Z 落到主体，止挡在 Z = 32 mm。主体一体圆台半径 10 mm，槽半径 10.2 mm，顶部余量 0.2 mm。眼件背面是平面，沿 +Y 装入。椭圆用缩放圆截面得到，两半轴的差分别约 0.15 和 0.207 mm，沿轮廓的法向间隙并不恒定。试着在 [build.py](build.py) 调整其中一种配合，重新生成到另一目录，比对尺寸。

四件位于装配位置。打印前需分别安排着床与支撑，尤其要看帽盖底面的悬空区域。这个示例做过网格检查，还没有打印或试装记录。

## 尝试再切一刀

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/split_model.py -- --input examples/bud/02-orange.stl --output-dir work/cut --axis Z --position 46
```

输出两个 STL 和 `manifest.json`。检查切面与剩余壁厚。这里演示轴向平切，和上面通过共用轮廓生成配合面是两种操作。需要定位销时另选 `--connector male-pin` 或 `dowel`，显式给出 `--clearance` 的单边毫米值，并复查销根和侧壁。工具的清单记录本地路径，对外分享前请移除。
