---
name: multiview-tripo
description: 从单张参考图经 Tripo Studio MCP 生成一致四视图，并在用户逐张确认后强制调用 Tripo 生成、语义分件、AI 补面并导出可导入 Blender 的三维母版。
---

# 单图到多视图与 Tripo Studio MCP 三维母版

采用两段式前置把关：**先由 1 张原图生成一致的标准四视图并逐张核对，多视图通过后再送 Tripo 生成 3D 母版**，避免单图盲生成或代理在 Blender 里用基础几何体硬搓导致严重走形。

## 连接与账号边界（Tripo Studio MCP）

- **官方端点**：`https://msapi.tripo3d.ai/mcp`（Streamable HTTP + OAuth 2.1 动态注册，免 API Key，直接授权个人 Tripo Studio 账号并共用网页端积分池）。
  - **Codex**：`codex mcp add tripo --url https://msapi.tripo3d.ai/mcp`（如未弹浏览器运行 `codex mcp login tripo`）。
  - **Claude Code**：`claude mcp add --transport http --scope user tripo https://msapi.tripo3d.ai/mcp` 后 `claude mcp login tripo`。
  - **Antigravity**：在 `~/.gemini/config/mcp_config.json` 添加 `tripo: { "serverUrl": "https://msapi.tripo3d.ai/mcp" }` 并在 Customizations → MCP Servers 完成授权（或安装官方插件 `agy plugin install https://github.com/Tripo-Developer/Tripo-Studio-MCP`）。
- **重要边界**：
  - 仅支持 **Tripo Studio 个人账号**（不含 Team），且不享有网页端免费试次/免费重试。
  - **MCP 产出的资产不会自动同步到网页端资产库**，必须通过签名 `download_url` 下载落盘到 `work/<id>/r<rev>/` 并核验文件完整性。
  - 不自动购买套餐或盲目重复消耗积分。**若当前环境未连接 Tripo MCP 或账号权限/积分受限，立即暂停并提示用户在 Tripo Studio 操作或完成授权后继续，严禁绕过 Tripo 用 Blender 基础几何体从零手搓角色。**

## 阶段 A · 单图生成一致四视图（`source` → `views`）

1. **提取并冻结原图约束**：记录角色自身左右（正面观察时角色左侧在画面右侧）、五官表情、发饰、服装配色与不对称标记（徽标、文字、配饰位置不可镜像翻转）。
2. **默认走 Tripo MCP 一键生成四视图（先核对当前账号权限和计费）**：
   - 测量原图精确 `size_bytes`，调用 `tripo_create_image_upload_grant`（传入 MIME `content_type`，单图 ≤ 20 MiB，支持 PNG/JPEG/WebP），将原图字节 `PUT` 到 `upload_grant.upload_url`（带 `required_headers`，遇跨域重定向立即停止），取得 `object_key`。
   - 调用 `tripo_generate_multiview_images`（传 `image_key` 或 `image_id`），轮询 `tripo_get_image_task` 获取 `task.image_ids`，再逐个调用 `tripo_get_image_asset` 读取每张图的 `result_key` 与 `download_url`。
   - **严格按 `result_key` 映射方向**（切勿按文件名或数组顺序猜测）；若标签与画面实际朝向矛盾，立即暂停核对。下载后按 `01-front.png`、`02-left.png`、`03-right.png`、`04-rear.png` 命名登记（帽顶或鞋底细节复杂时另补 `top`/`bottom`）。
   - **先核对画面，再定稿 PNG**。单张斜视胸像实测中，`front` 沿袭了三分之四视角，`right` 偏后并裁到发饰，四图还向原裁幅外补画了手臂。并排看近远眼和耳朵、鼻尖朝向、后脑占比、头饰与下缘裁切。遇到这类错位时保留原字节与对照图，登记候选供用户标记，待确认正视基准或定向修复方案。当前一键生成接口仅接受单张来源和默认图像模型。发布 PNG 前用解码器核实格式，若原件为 JPEG，再另存真实 PNG。
   - Windows 下载四视图实测中，`download_url` 经 Python HTTP/1.1 请求返回 403，同一批签名链接改用 Node.js 内置 `node:http2` 后返回 200，落盘长度与 `byte_size` 一致。遇到同类错误时可先确认客户端支持 HTTP/2（Windows 和 Git 自带的 curl 均可能缺少该特性）；只把签名链接经内存或无回显标准输入交给客户端，过期则按原 `image_id` 刷新。实测范围为此批四视图，仍须核验每张图的字节数与解码结果。
3. **走「代理内置图像生成」时的标准提示词模板（借鉴 Charakuru `prompts.md` 原则：明确输入图权限、拆开「保留角色特征」与「矫正正交站姿」、先定正视图再锚定其余三面）**：
   - **正视基准（01-front）**：
     > `Create one standalone straight-on orthographic front-view full-body figurine reference PNG of this character. Image 1 is the character design authority. Preserve exact head-to-body proportions, facial features, expression, hairstyle, costume construction, intrinsic solid color boundaries, and natural asymmetry (never mirror badges, letters, or accessories). Normalize to an upright straight-on front pose facing camera directly, level eye line, arms slightly relaxed away from torso to avoid mesh fusion, and feet slightly apart with a visible background gap between shoes. Plain solid white background (or plain light gray if the character wears white); no perspective distortion, extra views, labels, floor shadow, or display stand.`
   - **左 / 右 / 背三视图（以已认可的 `01-front` 为主锚点）**：
     > `Image 1 is the approved front-view figurine reference defining proportions, scale, vertical alignment, palette, and costume construction. Image 2 is the original source used only for back/side design details. Render the exact same character from [character's own left side facing screen left / character's own right side facing screen right / directly behind]. Match the exact canvas size, head top, chin, shoulders, waist, knees, and shoe soles baseline of Image 1. Keep asymmetric ornaments strictly on the correct side; do not copy frontal highlights onto side surfaces. Plain solid white (or light gray) background; single view only, no text, diagram, or floor shadow.`
   - **局部修改提示词（仅重画被标记的图）**：
     > `Edit only [the exact marked defect] in Image 1. Preserve viewpoint, pose, framing, scale, facial identity, palette, and all unaffected regions. Do not paint any markup pins, circles, arrows, or numbers into the output image.`
4. **只重画有标记的图 + 防死循环**：用户在工作台「原图并排」视图中放大检查并打点标记问题后，仅重画被标记的那几张视图，保持已认可的其他视图不变；同一问题连续修正 2 次仍未改善时停止盲改并向用户汇报残差与替代方案。

## 阶段 B · 强制调用 Tripo 生成、语义分件与 AI 补面（`views` → `model`）

0. **Tripo MCP 生产容错纪律（借鉴 Charakuru 实测经验）**：
   - **绝不泄露凭据**：签名 `download_url`、`upload_url`、`object_key` 仅在内存/标准输入流转，严禁写入项目文件、提交说明或日志。
   - **幂等键与耐心轮询**：同一次意图固定 `idempotency_key`（如 `<project_id>-r<rev>-model`，重做才加 `-r2`）。建模耗时约 1–2.5 分钟（每 30 秒轮询一次）、分件耗时约 1–2 分钟（`submit` 状态可能持续超过 1.5 分钟），**绝不因等不及而用新 key 重复下单烧双倍积分**；连接中断时先查原 `task_id` 或 `recover_task`。
   - **链接过期只刷新不重做**：下载遇 HTTP 401/403/410 时，用原 `model_id`/`export_id` 重新调用 `tripo_get_model_asset`/`tripo_get_model_export` 取新链接，绝不重新生成。
   - **严禁偷偷降级单图**：若确认的多视图缺少关键视角或方向矛盾，立即停下退回「多视图」修正，绝不擅自降级成单图生成 3D。

**先查已有结果**。已有经用户确认的 Tripo 补面原始 GLB，直接登记并执行第 5 步。已有分件资产只做补面，已有整模只补齐分件与补面。新建角色才从四视图开始。每次使用上一步成功返回的新资产 ID。

1. **按方向分别上传确认后的四视图**：
   - 将已确认的每张本地视图文件按精确 `size_bytes` 分别调用 `tripo_create_image_upload_grant` 并 `PUT` 上传，保留每张图的新 `object_key` 与其方向的严格对应关系。
2. **多视图高精度建模（`tripo_multiview_to_model`）**：
   - 传入 `front` 以及至少一张 `left` / `right` / `back`（推荐四张齐传）；手办母版优先 **HD 高模系列**（按当前可用模型、积分报价与目标细节选择，先确认预算）。
   - 轮询任务至 `success`，记录返回的 `model_id`；如用户仅要求看初模，先下载预览不盲目追加高消耗步骤。
3. **语义分件与 AI 补面封口（新角色须完成，已有结果从缺失处接续）**：
   - 调用 `tripo_segment_model`（核对当前计费，按合理 `segmentation_granularity` 拆出独立部件），取 `task.model_ids` 中的新 `model_id`，用 `tripo_get_model_asset` 核对分件目录。
   - 调用 `tripo_complete_model`（AI 补面，按当前账号提示核对计费）：
     - **全量补面**：直接传入分件后的 `source_model_id` 且**不传 `part_names`**，请求处理全部分件。成功后仍要逐节点核对开口。
     - **局部补面 / 局部贴图**：必须先调用 `tripo_get_model_asset`，仅在 `parts_known=true` 时从服务端精确 `part_names` 列表匹配名称，不可用本地网格名猜测。
4. **导出并确保 Blender 兼容（`tripo_export_model`）**：
   - 在 `tripo_complete_model` 成功后读取其返回的资产。优先下载该资产已有的原始 GLB，确需转换才使用 `tripo_export_model` 与 `tripo_get_model_export`。在工作台登记这份原始 GLB，保留任务 ID、结果资产 ID、文件摘要，所有解码或定尺另存副本。
   - **Meshopt GLB 兼容处理**：若新鲜 GLB 链接返回 HTTP 403，改用支持 `--http2` 的 `curl`（不携带 MCP 凭据）重试一次；若 Blender 导入失败且文件声明了 `EXT_meshopt_compression`，保留原件并用 `gltf-transform copy` 或 `gltf-transform dequantize` 解码出独立文件再导入 Blender。
5. **定尺与交接造型检查**：
   - 运行 `flow.py inspect` 检查原始 GLB 的节点、开放边、重复索引面与多面共边。压缩格式不能直接核验时，请从 Tripo 重新导出未压缩原件。解码副本只用于对照。
   - 渲染与原图及多视图同角度的正/左/右/背对照图，连同原始 GLB 登记到「造型检查」阶段，交由用户在「原图对照」模式下复核；体形偏差大时回 Tripo 调多视图重出，不硬拉变形。
   - 用户确认后，拆件阶段首次运行任务中给出的 `flow.py prepare PROJECT_ID --rev REV`。保留原件和变换记录。已有对应的精修副本时沿用它，避免丢失细节。
   - **分工边界**：Tripo 负责「四视图 → 高还原三维母版 → 语义初分件与 AI 补面」；精确毫米定尺后的固有色边界精修、平背浅槽、隐藏 D 榫、分级侧隙（0.10 / 0.15 / 0.20 mm）、布尔双端法线恢复与 Bambu Studio 摆盘复切全部由本地 Blender 与切片器完成。
