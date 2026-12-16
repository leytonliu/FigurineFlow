import {
  $,
  btn,
  api,
  action,
  icon,
  esc,
  date,
  modal,
  toast,
  field,
  saveBlob,
  fileURL,
  mesh,
  pic,
} from "./ui.js";
import {
  reset,
  mark,
  grid,
  renderModel,
  compareModel,
  comparePhoto,
  compare,
  photo,
} from "./stage.js";
import { plates } from "./plates.js";
export function versionPicker(ctx, current, all) {
  const p = current.project;
  const d = modal(
    "版本历史",
    `<p>选择版本查看当时的装配和文件，可另存或恢复为新版本。</p>
 <div class="versions">${all.history.map((v) => `<button data-rev="${v.rev}" class="${v.rev === p.rev ? "selected" : ""}"><b>v${v.rev}</b><span>${esc(v.event)}</span><small>${date(v.updated)}</small>${icon("next", 15)}</button>`).join("")}</div>`,
  );
  d.querySelectorAll("[data-rev]").forEach(
    (b) =>
      (b.onclick = async () => {
        const data = await api("/project/" + p.id + "/" + b.dataset.rev);
        d.close();
        ctx.edit(data, Math.min(data.project.index, ctx.stages.length - 1), all);
      }),
  );
}
export function options(ctx, cur, latest) {
  const p = cur.project,
    old = latest.project.rev !== p.rev,
    can = !old && p.index === p.start;
  const d = modal(
    "项目设置",
    `<form id="configure">${field("title", "项目名称", p.title)}
 <fieldset ${can ? "" : "disabled"}>${field("height", "目标高度 (mm)", p.height, "", "number")}<label>制作要求<textarea name="brief" rows="4">${esc(p.brief)}</textarea></label></fieldset>
 ${can ? "" : "<p>尺寸和制作要求在起始步骤可修改。</p>"}
 <footer>${btn("fork", "copy", "另存副本", "secondary")}${old ? "" : '<button class="primary">保存</button>'}</footer></form>`,
  );
  $("fork").onclick = async () => {
    const name = $("configure").elements.title.value;
    const data = await action(latest.project, "duplicate", {
      title: name === p.title ? name.slice(0, 94) + " 副本" : name,
      version: p.rev,
    });
    d.close();
    ctx.edit(data);
  };
  $("configure").onsubmit = async (e) => {
    e.preventDefault();
    if (old) return;
    const data = await action(p, "configure", Object.fromEntries(new FormData(e.target)));
    d.close();
    ctx.edit(data);
  };
}
export function rework(ctx, p, i) {
  const files = p.steps[i].files;
  const d = modal(
    "返工 · " + ctx.stages[i].title,
    `<form id="redoForm"><p>只勾要替换的文件，其余同一步文件保留。未勾选时重做整步。后续步骤需要重新验收，原版可在历史中恢复。</p><div class="targets">${files.map((f) => `<label class="check"><input type="checkbox" name="target" value="${f.key}">${esc(f.name)}</label>`).join("")}</div>
 <label>修改要求<textarea required rows="4" name="note" placeholder="改哪一处，哪些细节保持不变，怎样验收"></textarea></label><footer><button class="primary">开始返工</button></footer></form>`,
  );
  $("redoForm").onsubmit = async (e) => {
    e.preventDefault();
    const values = new FormData(e.target);
    const data = await action(p, "redo", {
      focus: values.getAll("target"),
      stage: p.steps[i].id,
      note: values.get("note"),
    });
    d.close();
    ctx.edit(data);
  };
}
export function handoff(data, agent, imageGen, stageMeta) {
  const p = data.project;
  const idx = p.index;
  const step = p.steps[idx]?.id;
  const isFix = data.is_fix;
  let baseText = data.handoff || data.prompt;
  if (imageGen && (step === "source" || step === "views") && !baseText.includes("多视图生成方式")) {
    const lines = baseText.split("\n");
    const insertAt = Math.min(3, lines.length);
    lines.splice(insertAt, 0, `多视图生成方式：${imageGen}`);
    baseText = lines.join("\n");
  }
  const titleText = isFix
    ? `请求${stageMeta?.fix_label || stageMeta?.title || "修改本关"}？`
    : `请求${stageMeta?.action || stageMeta?.title || "处理本关"}？`;
  const summary = isFix
    ? stageMeta?.fix_summary || "仅按标记和意见修改本关，其余文件保持不变。"
    : stageMeta?.handoff_summary || `复制到 ${agent} 发送即可，完成后新文件自动同步到工作台。`;
  const prevTitle = idx > 0 && !isFix ? p.steps[idx - 1]?.id : null;
  const stepNames = {
    source: "原图",
    views: "多视图",
    model: "造型检查",
    split: "拆件",
    layout: "摆盘",
    print: "实打",
    guide: "发布",
  };
  const fromLabel = isFix ? stageMeta?.title || step : stepNames[prevTitle] || stageMeta?.title || step;
  const toLabel = stageMeta?.title || step;
  const d = modal(
    titleText,
    `<div class="handoff-flow"><span class="hf-node">${esc(fromLabel)}</span><i class="hf-arrow">${icon(isFix ? "reset" : "arrow", 16)}</i><span class="hf-node active">${esc(toLabel)}</span></div>
 <p class="handoff-summary">${esc(summary)}</p>
 <details class="prompt-drawer"><summary>查看或编辑请求文本</summary><textarea id="prompt" rows="9" spellcheck="false">${esc(baseText)}</textarea><div class="flex prompt-actions">${btn("resetPrompt", "reset", "恢复原样", "subtle")}${btn("saveText", "download", "存为文本", "subtle push")}</div></details>
 <footer>${btn("cancelTask", "close", "取消", "secondary")}${btn("copyTask", "copy", `复制给 ${agent}`, "primary")}</footer>`,
  );
  $("cancelTask").onclick = () => d.close();
  $("resetPrompt").onclick = () => {
    $("prompt").value = baseText;
  };
  $("saveText").onclick = () => saveBlob($("prompt").value, "task.md");
  $("copyTask").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("prompt").value);
      d.close();
      toast(`已复制极简任务，粘贴到 ${agent} 发送即可自动接单`);
    } catch {
      d.querySelector(".prompt-drawer").open = true;
      $("prompt").select();
      toast("已选中任务，请按 Ctrl / ⌘ + C 复制");
    }
  };
}
export function projectFiles(p, stages) {
  const d = modal(
    "项目交付",
    `<p>${esc(p.title)}　·　${p.height} mm　·　v${p.rev}</p><div class="delivery">${p.steps.map((s, n) => (s.files.length ? `<h3>${stages[n].title}</h3>${s.files.map((f) => `<a download="${esc(f.name)}" href="${fileURL(p, f)}">${icon("download", 16)}${esc(f.name)}</a>`).join("")}` : "")).join("")}</div>
 <footer>${btn("manifest", "download", "下载项目清单", "primary")}</footer>`,
  );
  d.querySelector("#manifest").onclick = () =>
    saveBlob(JSON.stringify(p, null, 2), p.title + "-v" + p.rev + ".json", "application/json");
}
export function canvas(p, i, focus, change, editable, before) {
  const box = $("box"),
    controls = $("modes");
  const stId = p.steps[i]?.id;
  const steps = p.steps.slice(0, i + 1),
    files = steps.flatMap((s) => s.files);
  const photos = files.filter(pic),
    refs = (p.steps.find((s) => s.id === "source")?.files || []).filter(pic),
    viewPics = (p.steps.find((s) => s.id === "views")?.files || []).filter(pic),
    checkRefs = [...refs, ...viewPics],
    candidates =
      steps
        .slice()
        .reverse()
        .find((s) => s.files.some(mesh))
        ?.files.filter(mesh) || [];
  // Do not superimpose a pristine GLB and its scaled or edited working copies.
  const original = candidates.find((f) => f.stats?.tripo_parts);
  const models = original ? [original] : candidates;
  let active = photos.at(-1);
  const plan = files.filter((f) => /\.3mf$/i.test(f.name)).at(-1);
  const layoutStep = p.steps.find((s) => s.id === "layout");
  const report = (layoutStep?.files || []).filter((f) => /\.json$/i.test(f.name)).at(-1);
  const modes = [];
  function add(name, ico, handler, on) {
    if (on) modes.push({ name, ico, handler });
  }
  const plate = (f) => {
    reset(box);
    return plates(box, p, f, report);
  };
  const model = (f) => renderModel(box, p, [f]);
  const showPhoto = () => photo(box, fileURL(p, active), active.name);
  const prevModels = before.filter(mesh),
    prevPhotos = before.filter(pic);
  const revised = prevPhotos.flatMap((f) => {
    const other = photos.find((q) => q.name === f.name && q.key !== f.key);
    return other
      ? [
          { ...f, name: "修改前 · " + f.name },
          { ...other, name: "修改后 · " + f.name },
        ]
      : [];
  });
  add(
    "原图并排",
    "layers",
    () => comparePhoto(box, p, refs, viewPics, focus, change, editable),
    stId === "views" && refs.length && viewPics.length,
  );
  add(
    "原图对照",
    "layers",
    () => compareModel(box, p, checkRefs, models),
    checkRefs.length && models.length,
  );
  add("拼装", "cube", () => renderModel(box, p, models), models.length);
  add("原件", "history", () => renderModel(box, p, prevModels), prevModels.length);
  add("修前修后", "history", () => compare(box, p, revised), revised.length);
  add("分盘", "layers", () => plate(plan), plan);
  add("图片", "image", showPhoto, active);
  add("对照", "layers", () => compare(box, p, photos), photos.length > 1);
  add("相册", "home", () => grid(box, p, photos), photos.length > 1);
  function activate(name) {
    controls
      .querySelectorAll("button")
      .forEach((b) => b.classList.toggle("active", b.textContent === name));
  }
  function open(name) {
    box.dataset.cutting = "";
    const mode = modes.find((m) => m.name === name) || modes[0];
    if (mode) {
      activate(mode.name);
      mode.handler();
      return;
    }
    reset(box);
    box.innerHTML = `<div class="empty">${icon(i === 0 ? "image" : "cube", 58)}<strong>${esc(p.title)}</strong>${editable ? "拖入文件，或在右侧添加本步资料" : "此步骤暂无可预览文件"}<small>STL　GLB　OBJ　3MF　PNG　JPG</small></div>`;
  }
  controls.innerHTML =
    modes.map((m, n) => btn("mode" + n, m.ico, m.name, "subtle")).join("") +
    (photos.length > 1
      ? `<select id="picture" aria-label="选择图片">${photos.map((f, n) => `<option value="${n}">${esc(f.name)}</option>`).join("")}</select>`
      : "");
  modes.forEach((m, n) => ($("mode" + n).onclick = () => open(m.name)));
  if ($("picture")) {
    $("picture").value = photos.length - 1;
    $("picture").onchange = (e) => {
      active = photos[e.target.value];
      open("图片");
    };
  }
  open(
    stId === "layout"
      ? "分盘"
      : stId === "model" && checkRefs.length && models.length
        ? "原图对照"
        : stId === "views" && refs.length && viewPics.length
          ? "原图并排"
          : stId === "source" || stId === "views" || stId === "print" || stId === "guide"
            ? "图片"
            : "拼装",
  );
  const showModel = (f) => {
    box.dataset.cutting = "";
    activate("");
    model(f);
  };
  const showCut = (f, cut) => {
    if (cut && (!box.cutPlane || box.dataset.cutting !== f?.key)) showModel(f);
    box.dataset.cutting = cut ? f.key : "";
    box.cutPlane?.(cut);
  };
  function show(f) {
    if (before.includes(f) && pic(f)) {
      activate("");
      photo(box, fileURL(p, f), "修改前 · " + f.name);
    } else if (mesh(f)) showModel(f);
    else if (pic(f)) {
      active = f;
      if ($("picture")) $("picture").value = photos.indexOf(f);
      open("图片");
    } else if (/\.3mf$/i.test(f.name)) {
      activate("分盘");
      plate(f);
    } else if (/\.(csv|txt|json|md)$/i.test(f.name) && f.size < 2e6)
      fetch(fileURL(p, f))
        .then((res) => res.text())
        .then((text) => modal(f.name, "<pre>" + esc(text) + "</pre>", "wide-dialog"));
    else {
      const a = document.createElement("a");
      a.href = fileURL(p, f);
      a.download = f.name;
      a.click();
    }
  }
  return { showCut, showModel, show };
}
