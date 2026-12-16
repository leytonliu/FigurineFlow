# 参与 FigurineFlow

遇到问题可以[开一个 issue](https://github.com/leytonliu/FigurineFlow/issues)。请写明步骤、系统、Python 和相关软件版本、期望结果、实际结果，以及用小灯菇或其他可公开素材复现的最短操作。不要提交原始私人工作区、授权令牌、个人路径或未获授权的模型。

改技能时用一个具体失败和可复核的修复说明适用范围。改代码时先在临时目录复现，再补回归测试。涉及阶段顺序、验收条件或工具输出的修改，请同步检查界面、示例和交接任务。

```sh
python -X utf8 -m unittest discover -s tests -v
python flow.py --data work/review demo
python flow.py --data work/review serve
```

桌面端走一次分解、登记、验收、返工和恢复。涉及切片器时注明是否真正运行了目标版本，区分模拟测试、数字检查和实物结果。

## 浏览器联调

可选测试需要 Node.js、Playwright 和 Chromium。已安装 Playwright 时运行 `node tests/browser.cjs`，或从本机提供 `CHROME` 可执行文件路径与 `PYTHON` 命令。脚本会在 `work/` 下创建隔离项目，启动随机端口服务，检查七步操作、返工对照、归档和窄屏。测试使用合成盘表、报告与占位文件，仅验证软件流程。若要同时验证真实平切，在运行 Python 测试前设 `FIGURINEFLOW_TEST_BLENDER=1`，并确保 Blender 可用。
