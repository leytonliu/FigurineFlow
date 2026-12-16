import { esc, icon, pic, saveBlob, fileURL } from "./ui.js";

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
  const cut = p.steps[index]?.id === "split";
  const layers = p.steps.slice(0, index + 1).reverse();
  const options = layers
    .map((step, i) => {
      const files = step.files.filter((f) => f.key.endsWith(".stl") && f.stats?.bounds);
      if (!files.length) return "";
      const stage = i === 0 ? "本阶段" : step.id === "model" ? "造型" : "上游步骤";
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
    <small class="lt-tier"></small>
    <small>同心圆孔按直径差的一半计算；异形槽与 D 形平边请沿局部法向实测。PLA 试验起步：外露小件 0.10 / 中件 0.15 / 隐藏结构榫 0.20 mm（按实物干装校准）。</small>
    <label>数据来源<select name="数据来源"><option>设计尺寸</option><option>网格测量</option><option>打印实测</option></select></label>
    <details><summary>装入与试配记录</summary>${input("装入方向", "例如 从外向内")}
    ${input("轴向余量 (mm)", "可选", true)}${input("试配记录", "坐底、止挡、干涉或外露缝隙")}</details>
    ${recordActions("登记 CSV")}<small role="alert"></small>`;
  const origin = node.querySelector("select");
  if (fields[origin.name]) origin.value = fields[origin.name];
  const [part, hole, piece] = node.querySelectorAll("input");
  const output = node.querySelector("output");
  const tier = node.querySelector(".lt-tier");
  const gap = () => {
    const a = hole.valueAsNumber,
      b = piece.valueAsNumber;
    return a > 0 && b > 0 ? Number(((a - b) / 2).toPrecision(10)) : NaN;
  };
  const band = (n) => {
    if (!Number.isFinite(n)) return "";
    if (n < 0) return "参考分档 · 干涉，无法直接装入";
    if (n < 0.08) return "参考分档 · 极紧（< 0.08 mm），仅在已确认坐底偏松时单接口试打";
    if (n <= 0.125) return "参考分档 · 外露小嵌件档（PLA 参考 0.10 mm，细缝优先）";
    if (n <= 0.175) return "参考分档 · 外露中嵌件档（PLA 参考 0.15 mm，平衡细缝与装入）";
    if (n <= 0.24) return "参考分档 · 隐藏结构榫档（PLA 参考 0.20 mm，需插到底与抗晃）";
    return "参考分档 · 偏松（> 0.24 mm），核对是否受整体缩放带大";
  };
  function update() {
    const n = gap();
    output.textContent = Number.isFinite(n) ? number(n) + " mm" + (n < 0 ? " · 干涉" : "") : "— mm";
    output.classList.toggle("lt-negative", n < 0);
    tier.textContent = band(n);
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
  const step = p.steps.find((s) => s.id === "layout");
  const files = (step?.files || []).filter((f) => f.key.endsWith(".3mf"));
  const file = files.length === 1 ? files[0] : null;
  const count = file?.stats?.plates?.length;
  node.innerHTML = `${heading("layers", "Bambu Studio 逐盘复切")}
    <small>${count ? esc(file.name) + " · " + count + " 盘" : "请先添加带盘号的 3MF 工程。"}</small>
    ${action("run", "play", "开始复切")}
    <small>${tools.studio ? "保留原摆向逐盘出刀路并回填本页。" : "未检测到 Bambu Studio，请先在设置中配置。"}</small>
    <small role="alert"></small>`;
  wire(node, "run", () => run({ kind: "slice" })).disabled = !tools.studio || !count;
}

function proofTool(node, { p, upload, note }) {
  node.innerHTML = `${heading("file", "导出实打记录")}${recordActions("登记 Markdown")}
    <small>把当前输入的需求/反馈与本步实拍一起存为 Markdown。</small><small role="alert"></small>`;
  saveRecord(node, upload, () => {
    const printStep = p.steps.find((s) => s.id === "print");
    const layoutStep = p.steps.find((s) => s.id === "layout");
    const body = (note?.() || printStep?.note || "").trim();
    const photos = (printStep?.files || []).filter(pic);
    if (!body && !photos.length) throw Error("请先写下干装反馈或添加实拍图。");
    const source = (layoutStep?.files || []).find((f) => f.key.endsWith(".3mf"));
    const block = (v) => "    " + (v || "未记录").replace(/\r\n?|\n/g, "\n    ");
    const lines = [
      "# 实打记录",
      block(p.title),
      `项目版本 r${p.rev} · 目标高度 ${p.height} mm`,
      "## 关联打印工程",
      source ? block(source.name + "\nSHA-256 " + source.sha256) : "未登记",
      "## 干装与实拍反馈",
      block(body),
      "## 实拍图片",
      photos.length ? block(photos.map((f) => f.name).join("\n")) : "未登记",
    ];
    return {
      data: lines.join("\n\n") + "\n",
      name: `proof-r${p.rev}.md`,
      type: "text/markdown;charset=utf-8",
    };
  });
}

function prepareTool(node, { p, tools, index, run }) {
  const ready = p.steps[index].files.some((f) => /^tripo-(working\.blend|source\.json)$/i.test(f.name));
  node.innerHTML =
    heading("cube", "Tripo 整组定尺") +
    `<small>从已确认的补面原件等比定尺至 ${esc(p.height)} mm，保留各节点的装配位置。</small>` +
    (ready ? "<small>本步已有定尺文件，请核对工作副本与来源记录。</small>"
      : tools.blender ? action("prepare", "expand", "生成 Blender 工作副本")
      : "<small>请安装 Blender 或设置 FIGURINEFLOW_BLENDER。</small>") +
    '<small role="alert"></small>';
  if (!ready && tools.blender) wire(node, "prepare", () => run({ kind: "prepare" }));
}

function partitionTool(node, {p,index,tools,run}) {
  const files = p.steps[index].files;
  const blend = files.find((f) => f.name === "tripo-working.blend");
  const plan = files.find((f) => f.name === "partition-plan.json");
  const source = p.steps.find((s) => s.id === "model");
  const original = source.files.find((f) => f.sha256 === source.tripo_sha256);
  node.innerHTML = heading("layers", "分色重拆与榫槽") +
    "<small>按固有色和接缝调整件号。装饰件用平背浅槽，承力件用一体 D 榫。先在项目副本验证局部。</small>" +
    (blend && original ? action("draft","download","下载节点清单与方案模板") : "<small>先生成定尺副本，再让代理按分件规范制作方案。</small>") +
    (blend && !plan ? "<small>请核对装入方向、中心和尺寸，再登记 partition-plan.json。</small>" : "") +
    (tools.blender && blend && plan ? action("partition","cut","按方案生成配对件") : "") +
    '<small role="alert"></small>';
  if (blend && original) wire(node,"draft",async () => {
    const record=files.find(f=>f.name==="tripo-source.json");
    const nodes=record ? (await (await fetch(fileURL(p,record))).json()).objects : original.stats.tripo_parts;
    const draft={scope:"sample",source_sha256:original.sha256,working_sha256:blend.sha256,
      target_mm:p.height,available_nodes:nodes.map(o=>o.name),
      parts:[{id:"base",name:"底座",color:"#AB7142",role:"structural",nodes:[]},
        {id:"body",name:"主体",color:"#436AAC",role:"structural",nodes:[]}],
      joints:[{type:"d",male:"base",female:"body",center:null,axis:null,diameter:null,
        depth:null,clearance:0.2,relief:0.4,wall:1.2}]};
    saveBlob(JSON.stringify(draft,null,2),"partition-plan.json","application/json");
  });
  if (tools.blender && blend && plan) wire(node,"partition",()=>run({kind:"partition"}));
  const report = files.find(f => f.name === "split-review.json");
  if (report && report.size <= 8 * 1024 ** 2) {
    const result = document.createElement("details");
    result.innerHTML = "<summary>查看接口记录（mm）</summary>";
    node.append(result);
    result.ontoggle = async () => {
      if (!result.open || result.querySelector("small")) return;
      const text = document.createElement("small");
      text.style.whiteSpace = "pre-line";
      text.textContent = "正在读取…";
      result.append(text);
      try {
        const data = await (await fetch(fileURL(p, report))).json();
        const names = new Map(data.parts.map(part => [part.id, part.name || part.id]));
        const fmt = x => Number(x).toFixed(3);
        text.textContent = data.joints.map(j => {
          const kind = ({d:"一体 D 榫",recess:"平底浅槽",plane:"平切"})[j.type] || "定制接口";
          const rows = j.depth_min_median_max_mm;
          const gap = rows?.length ? "\n单边 " + fmt(Math.min(...rows.map(r=>r[1]))) +
            "–" + fmt(Math.max(...rows.map(r=>r[3]))) : "";
          const bottom = j.measured_relief_mm == null ? "" : " · 槽底 " + fmt(j.measured_relief_mm);
          return names.get(j.male) + " → " + names.get(j.female) + " · " + kind + gap + bottom;
        }).join("\n\n");
      } catch {
        text.textContent = "接口报告无法读取，请核对文件。";
      }
    };
  }
}

export function stageTools(node, options) {
  const id = options.p.steps[options.index]?.id;
  const master = options.p.steps.find((s) => s.id === "model");
  const hasSTL = options.p.steps[options.index]?.files.some((f) => f.key.endsWith(".stl"));
  const renders = {
    model: hasSTL ? [meshTool] : [],
    split: master?.tripo_sha256 ? [prepareTool, partitionTool, ...(hasSTL ? [meshTool, fitTool] : [])] : [meshTool, fitTool],
    layout: [sliceTool],
    print: [proofTool],
  }[id];
  if (!renders || options.p.archived || options.p.index !== options.index) return;
  for (const render of renders) {
    const section = document.createElement("section");
    section.className = "local-tools";
    node.append(section);
    render(section, options);
  }
}
