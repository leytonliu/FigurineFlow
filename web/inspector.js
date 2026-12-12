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
import { reset, mark, grid, renderModel, compare, photo } from "./stage.js";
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
        ctx.edit(data, Math.min(data.project.index, 7), all);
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
export function handoff(data, agent) {
  const d = modal(
    "交给 " + agent,
    `<p>在本地仓库打开 ${esc(agent)}，把下方任务发给它。含本机文件路径，请勿公开分享。</p><textarea id="prompt" rows="14" spellcheck="false">${esc(data.prompt)}</textarea><footer>${btn("saveText", "download", "保存任务", "secondary")}${btn("copyTask", "copy", "复制任务", "primary")}</footer>`,
    "wide-dialog",
  );
  $("saveText").onclick = () => saveBlob($("prompt").value, "task.md");
  $("copyTask").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("prompt").value);
      d.close();
      toast("已复制，请在 " + agent + " 中发送");
    } catch {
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
  const steps = p.steps.slice(0, i + 1),
    files = steps.flatMap((s) => s.files);
  const photos = files.filter(pic),
    models =
      steps
        .slice()
        .reverse()
        .find((s) => s.files.some(mesh))
        ?.files.filter(mesh) || [];
  let active = photos.at(-1);
  const plan = files.filter((f) => /\.3mf$/i.test(f.name)).at(-1);
  const report = steps[5]?.files.filter((f) => /\.json$/i.test(f.name)).at(-1);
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
  add("拼装", "cube", () => renderModel(box, p, models), models.length);
  add("原件", "history", () => renderModel(box, p, prevModels), prevModels.length);
  add("修前修后", "history", () => compare(box, p, revised), revised.length);
  add("分盘", "layers", () => plate(plan), plan);
  add("图片", "image", showPhoto, active);
  add("标注", "pin", () => mark(box, p, active, focus, change), active && editable);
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
      open(controls.querySelector(".active")?.textContent === "标注" ? "标注" : "图片");
    };
  }
  open(i === 4 || i === 5 ? "分盘" : i === 0 || i >= 6 ? "图片" : "拼装");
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
