import { esc, icon, pic, saveBlob } from "./ui.js";

const number = (value) => Number(value.toPrecision(10)).toString();
const action = (id, symbol, title) =>
  `<button type="button" data-op="${id}" class="secondary">${icon(symbol, 15)}${title}</button>`;
const heading = (symbol, title) => `<strong>${icon(symbol, 16)}${title}</strong>`;
const recordActions = (title) => `<div class="lt-row">${action("save", "upload", title)}
  ${action("download", "download", "下载")}</div>`;

function wire(node, op, fn) {
  const button = node.querySelector(`[data-op="${op}"]`);
  const error = node.querySelector("[role=alert]");
  button.onclick = async () => {
    button.disabled = true;
    error.textContent = "";
    try {
      await fn();
    } catch (e) {
      error.textContent = e.message || "操作失败，请重试";
    } finally {
      button.disabled = false;
    }
  };
  return button;
}

function saveRecord(node, upload, create) {
  wire(node, "save", () => {
    const { data, name, type } = create();
    return upload([new File([data], name, { type })]);
  });
  wire(node, "download", () => {
    const { data, name, type } = create();
    saveBlob(data, name, type);
  });
}

function meshTool(node, { p, index, fields, change, run, showCut, showModel, tools }) {
  const cut = index === 2;
  const layers = p.steps.slice(0, index + 1).reverse();
  const options = layers
    .map((step, i) => {
      const files = step.files.filter((f) => f.key.endsWith(".stl") && f.stats?.bounds);
      if (!files.length) return "";
      const stage = i === 0 ? "本阶段" : index - i === 1 ? "造型与修面" : "参考与定尺";
      return `<optgroup label="${stage}">${files
        .map((f) => `<option value="${esc(f.key)}">${esc(f.name)}</option>`)
        .join("")}</optgroup>`;
    })
    .join("");
  const title = cut ? heading("cut", "平面拆件") : heading("expand", "STL 等比定尺");
  if (!options) {
    node.innerHTML = title + "<small>请先在文件栏添加二进制 STL。</small>";
    return;
  }
  const picker = `<select aria-label="源 STL 文件">${options}</select>`;
  node.innerHTML =
    title +
    picker +
    (cut
      ? `
    <div class="lt-row">
      <div class="lt-axis" role="group" aria-label="切面法向">${["X", "Y", "Z"]
        .map((axis) => `<button type="button" data-axis="${axis}">${axis}</button>`)
        .join("")}</div>
      <label class="lt-value"><input aria-label="切面坐标（毫米）" type="number" step="any">mm</label>
    </div>
    <div><input type="range" min="1" max="999" aria-label="切面位置">
      <div class="lt-range"><span></span><button type="button" data-mid>居中</button><span></span></div></div>
    <small>${tools.blender ? "按装配坐标切开并封口，不加插销。" : "可预览切面。执行拆件需配置 Blender。"}</small>
    <div class="lt-row">${action("preview", "cube", "预览切面")}${action("run", "cut", "执行拆件")}</div>
  `
      : `
    <label class="lt-value">目标高度<input type="number" step="any" min="0.01" max="10000">mm</label>
    <small class="lt-size"></small>
    <div class="lt-row">${action("preview", "cube", "查看源件")}${action("run", "expand", "生成 STL")}</div>
  `) +
    '<small role="alert"></small>';

  const select = node.querySelector("select");
  const value = node.querySelector('input[type="number"]');
  const slider = node.querySelector('input[type="range"]');
  const error = node.querySelector("[role=alert]");
  const axisButtons = node.querySelectorAll("[data-axis]");
  const all = layers.flatMap((s) => s.files);
  const source = () => all.find((f) => f.key === select.value);
  const axis = () => (["X", "Y", "Z"].includes(fields["切面法向"]) ? fields["切面法向"] : "Z");
  const range = () => source().stats.bounds.map((pt) => pt["XYZ".indexOf(axis())]);
  const midpoint = () => {
    const [lo, hi] = range();
    return number((lo + hi) / 2);
  };
  const preview = () =>
    cut
      ? showCut(source(), { key: select.value, axis: axis(), position: value.valueAsNumber })
      : showModel(source());
  const view = wire(node, "preview", preview);
  const execute = wire(node, "run", () =>
    run(
      cut
        ? { kind: "split", file: select.value, axis: axis(), position: value.valueAsNumber }
        : { kind: "resize", file: select.value, height: value.valueAsNumber },
    ),
  );
  const param = cut ? "切面坐标 (mm)" : "定尺高度 (mm)";

  function update(edit = true) {
    const v = value.valueAsNumber;
    const [low, high] = source().stats.bounds;
    let issue = "";
    if (cut) {
      const [lo, hi] = range();
      for (const b of axisButtons) b.setAttribute("aria-pressed", b.dataset.axis === axis());
      const [left, right] = node.querySelectorAll(".lt-range span");
      left.textContent = number(lo);
      right.textContent = number(hi);
      if (!(v > lo && v < hi)) issue = "坐标需要在两端之间。";
      else slider.value = (1000 * (v - lo)) / (hi - lo);
      slider.disabled = hi <= lo;
      slider.setAttribute("aria-valuetext", issue || number(v) + " mm");
      view.disabled = Boolean(issue);
    } else {
      const spans = high.map((n, i) => n - low[i]);
      const factor = v / spans[2];
      if (spans[2] <= 0) issue = "源件高度为零，请重新选择。";
      else if (!(v >= 0.01 && v <= 10000)) issue = "目标高度应为 0.01 至 10000 mm。";
      else if (Math.max(...spans) * factor > 10000.0001) issue = "缩放后有尺寸超过 10000 mm。";
      const size = spans.map((n) => number(n * factor)).join(" × ");
      node.querySelector(".lt-size").textContent = issue
        ? ""
        : `原高 ${number(spans[2])} mm · ${number(factor)} 倍\n成品 ${size} mm`;
    }
    error.textContent = issue;
    execute.disabled = Boolean(issue) || (cut && !tools.blender);
    if (!edit) return;
    fields["源 STL"] = source().name;
    fields["源文件编号"] = select.value;
    if (cut) fields["切面法向"] = axis();
    fields[param] = value.value;
    change();
    if (cut) {
      if (issue) showCut(source(), null);
      else preview();
    }
  }

  const previous =
    all.find((f) => f.key === fields["源文件编号"] && f.key.endsWith(".stl")) ||
    all.find((f) => f.name === fields["源 STL"] && f.key.endsWith(".stl"));
  if (previous) select.value = previous.key;
  value.value = previous && fields[param] ? fields[param] : cut ? midpoint() : p.height;
  value.oninput = () => update();
  select.onchange = () => {
    if (cut) value.value = midpoint();
    update();
    if (!cut) preview();
  };
  if (cut) {
    for (const b of axisButtons)
      b.onclick = () => {
        fields["切面法向"] = b.dataset.axis;
        value.value = midpoint();
        update();
      };
    node.querySelector("[data-mid]").onclick = () => {
      value.value = midpoint();
      update();
    };
    slider.oninput = () => {
      const [lo, hi] = range();
      value.value = number(lo + ((hi - lo) * slider.valueAsNumber) / 1000);
      update();
    };
  }
  update(false);
}

function fitTool(node, { p, fields, change, upload }) {
  const input = (label, hint, numeric = false) => `<label>${label}<input name="${label}"
    ${numeric ? 'type="number" step="any"' : 'maxlength="150"'}
    placeholder="${hint}" value="${esc(fields[label])}"></label>`;
  node.innerHTML = `${heading("settings", "圆孔单边侧隙")}
    ${input("配合部位", "例如 左肩与手臂")}
    <div class="lt-row">${input("孔径 (mm)", "内径", true)}${input("件径 (mm)", "外径", true)}</div>
    <div class="lt-reading"><span>单边</span><output aria-live="polite"></output></div>
    <small>同心圆孔按直径差的一半计算。异形槽请沿轮廓法线实测。</small>
    <label>数据来源<select name="数据来源"><option>设计尺寸</option><option>网格测量</option><option>打印实测</option></select></label>
    <details><summary>装入与试配记录</summary>${input("装入方向", "例如 从外向内")}
    ${input("轴向余量 (mm)", "可选", true)}${input("试配记录", "止挡、干涉或外露缝隙")}</details>
    ${recordActions("登记 CSV")}<small role="alert"></small>`;
  const origin = node.querySelector("select");
  if (fields[origin.name]) origin.value = fields[origin.name];
  const [part, hole, piece] = node.querySelectorAll("input");
  const output = node.querySelector("output");
  const gap = () => {
    const a = hole.valueAsNumber,
      b = piece.valueAsNumber;
    return a > 0 && b > 0 ? Number(((a - b) / 2).toPrecision(10)) : NaN;
  };
  function update() {
    const n = gap();
    output.textContent = Number.isFinite(n) ? number(n) + " mm" + (n < 0 ? " · 干涉" : "") : "— mm";
    output.classList.toggle("lt-negative", n < 0);
    node.querySelector("[role=alert]").textContent = "";
  }
  for (const el of node.querySelectorAll("input,select"))
    el.oninput = () => {
      fields[el.name] = el.value;
      fields[origin.name] = origin.value;
      fields["单边侧隙 (mm)"] = Number.isFinite(gap()) ? number(gap()) : "";
      update();
      change();
    };
  update();
  saveRecord(node, upload, () => {
    if (!part.value.trim() || !Number.isFinite(gap()))
      throw Error("请填写配合部位和两个正数直径。");
    const values = { 项目: p.title, 版本: "r" + p.rev, "单边侧隙 (mm)": number(gap()) };
    for (const el of node.querySelectorAll("input,select")) {
      if (!el.validity.valid) throw Error("请核对 " + el.name);
      const val = el.value.trim();
      values[el.name] = el.type !== "number" && /^[=+@-]/.test(val) ? "'" + val : val || "未记录";
    }
    if (/^[=+@-]/.test(p.title.trim())) values["项目"] = "'" + p.title;
    const data =
      "\ufeff" +
      [Object.keys(values), Object.values(values)]
        .map((row) => row.map((v) => '"' + v.replaceAll('"', '""') + '"').join(","))
        .join("\r\n");
    return { data, name: `fit-r${p.rev}.csv`, type: "text/csv;charset=utf-8" };
  });
}

function sliceTool(node, { p, tools, run }) {
  const files = p.steps[Math.max(4, p.start)].files.filter((f) => f.key.endsWith(".3mf"));
  const file = files.length === 1 ? files[0] : null;
  const count = file?.stats?.plates?.length;
  node.innerHTML = `${heading("layers", "Bambu Studio 逐盘复切")}
    <small>${count ? esc(file.name) + " · " + count + " 盘" : "请保留一个带盘号的 3MF 工程。"}</small>
    ${action("run", "play", "开始复切")}
    <small>${tools.studio ? "保留原摆放和朝向，生成刀路核对报告。" : "未检测到 Bambu Studio，请先配置本机程序。"}</small>
    <small role="alert"></small>`;
  wire(node, "run", () => run({ kind: "slice" })).disabled = !tools.studio || !count;
}

function proofTool(node, { p, fields, upload }) {
  node.innerHTML = `${heading("file", "实打记录")}${recordActions("登记 Markdown")}
    <small>从本阶段填写的参数生成。实拍需另行添加。</small><small role="alert"></small>`;
  saveRecord(node, upload, () => {
    const keys = ["设备与材料", "层高与喷嘴", "干装结果", "表面及站姿"];
    if (!keys.some((k) => fields[k]?.trim())) throw Error("请先填写实打参数或干装结果。");
    const source = p.steps
      .slice(4, 6)
      .flatMap((s) => s.files)
      .find((f) => f.key.endsWith(".3mf"));
    const photos = p.steps[6].files.filter(pic);
    const block = (v) => "    " + (v?.trim() || "未记录").replace(/\r\n?|\n/g, "\n    ");
    const lines = [
      "# 实打记录",
      block(p.title),
      `项目版本 r${p.rev} · 目标高度 ${p.height} mm`,
      "## 本版关联工程",
      source ? block(source.name + "\nSHA-256 " + source.sha256) : "未登记",
      ...keys.flatMap((k) => ["## " + k, block(fields[k])]),
      "## 本阶段图片",
      photos.length ? block(photos.map((f) => f.name).join("\n")) : "未登记",
    ];
    return {
      data: lines.join("\n\n") + "\n",
      name: `proof-r${p.rev}.md`,
      type: "text/markdown;charset=utf-8",
    };
  });
}

export function stageTools(node, options) {
  node.replaceChildren();
  const render = { 1: meshTool, 2: meshTool, 3: fitTool, 5: sliceTool, 6: proofTool }[
    options.index
  ];
  if (!render || options.p.archived || options.p.index !== options.index) return;
  const section = document.createElement("section");
  section.className = "local-tools";
  node.append(section);
  render(section, options);
}
