import {
  $,
  api,
  action,
  esc,
  icon,
  btn,
  pad,
  fileURL,
  modal,
  toast,
  displayJob,
  dropArea,
  allowed,
} from "./ui.js";
import { parts, pieces } from "./parts.js";
import { layout } from "./layout.js";
import { stageTools } from "./tools.js";
import { guide } from "./guide.js";
import { canvas, options, versionPicker, rework, handoff, projectFiles } from "./inspector.js";
const inputs = [
  {
    主视图: "哪张图决定比例和姿态",
    必须保留: "五官、手势、服装轮廓",
    待推定: "缺少的视角或遮挡区",
  },
  { 造型要求: "轮廓、表情、表面过渡", 对照机位: "正、背、斜侧、掠射光" },
  { 分色方案: "按颜色与可见接缝划分", 保护区域: "滚边、纹理、展示面" },
  { 装入顺序: "先后顺序和干涉位置", 试件反馈: "松紧、侧隙、是否露槽" },
  {
    设备与喷嘴: "机型、喷嘴直径、材料",
    表面优先级: "展示面、层纹、Z 缝",
    首层与支撑: "着床、支撑接触与易拆性",
  },
  { 刀路复核: "逐盘核查警告、首层与外墙起点" },
  {
    设备与材料: "打印机、耗材",
    层高与喷嘴: "实际使用值",
    干装结果: "插入行程、缝隙和胶位",
    表面及站姿: "层纹、接缝和稳定性",
  },
  { 拼装顺序: "找件、左右、装入方向", 发布提醒: "耗材、试装与打印注意事项" },
];
const descriptor = (f) => {
  const s = f.stats || {},
    n = f.size;
  return [
    n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB",
    s.triangles ? s.triangles.toLocaleString() + " 面" : "",
    s.plates?.length ? s.plates.length + " 盘" : "",
    s.zero_area || s.edges_not_paired ? "网格待修复" : "",
  ]
    .filter(Boolean)
    .join(" · ");
};
export function editor(data, i, ctx, latest) {
  const p = data.project,
    st = ctx.stages[i],
    step = p.steps[i],
    old = p.rev !== latest.project.rev,
    done = p.index === 8,
    editable = !old && p.index === i;
  const key = "draft." + p.id + "." + p.rev;
  let draft = editable ? JSON.parse(localStorage.getItem(key) || "null") : null,
    dirty = !!draft;
  let focus = draft?.focus || [...(step.focus || [])],
    fields = draft?.fields || { ...step.fields },
    working = false,
    alive = true,
    checking = false;
  const render = (d, idx) => alive && ctx.edit(d, idx);
  ctx.head(i, (n) => ctx.edit(data, n, latest), p.start, p.index);
  $("main").className = "studio editing";
  const files = step.files;
  $("main").innerHTML =
    `<section class="work" id="screen"><div class="bar">${btn("back", "prev", "项目库")}
 <button id="config" title="项目设置与复制"><strong>${esc(p.title)}</strong>${icon("edit", 15)}</button>
 <small>${p.height} mm</small> <button id="versions" class="push">${icon("history", 16)} v${p.rev}</button>${btn("deliver", "download", "交付文件")}</div>
 <div id="box" class="surface"></div><div class="modes" id="modes"></div></section>
 <aside class="sidebar">
 <div class="scroll inset" id="inspector">
 <div class="flex"><div class="eyebrow">STEP ${pad(i + 1)}　 /　08</div><span class="tag push">${old ? "历史快照" : editable ? "制作中" : done ? "已定版" : "已通过"}</span></div>
 <h2>${st.title}</h2><p>${esc(st.brief)}</p>
 <div id="job"></div>
 ${p.revision_request && i === p.index ? `<div class="insight">${icon("history")}<span>${esc(p.revision_request)}<br>${esc(p.revision_targets?.join("、"))}</span></div>` : ""}
 <div class="flex sectionhead"><h3>本步文件</h3><small class="count">${files.length}</small>${editable ? btn("redo", "history", "返工", "push subtle") : ""}</div>
 ${editable ? `<label id="import" class="drop compact">${icon("upload", 17)}添加或拖入文件<input type="file" hidden multiple accept="${allowed}"></label>` : ""}
 <div class="files">${files.map((f, n) => `<div class="file"><button data-file="${n}" title="${esc(f.name)}">${icon("file", 16)}<span>${esc(f.name)}<small>${descriptor(f)}</small></span></button><a class="square" aria-label="下载 ${esc(f.name)}" title="下载" href="${fileURL(p, f)}" download="${esc(f.name)}">${icon("download", 15)}</a>${editable ? btn("remove" + n, "close", "移出本轮") : ""}</div>`).join("")}</div>
 ${editable && data.needs.length ? `<small class="needs">待补　${data.needs.map((n) => esc(n).replaceAll(" ", " / ")).join("<br>另需　")}</small>` : ""}
 ${editable && i === 2 && pieces(p).length ? btn("parts", "layers", "分色与件号", "secondary wide") : ""}
 <div id="tools"></div>
 ${i === 7 ? btn("guide", "book", "排版说明书", "secondary wide") : ""}
 <details ${editable && ![1, 2, 5].includes(i) ? "open" : ""}><summary>${editable ? "制作参数" : "本版参数"}</summary>
 ${Object.entries(editable ? inputs[i] : fields)
   .map(
     ([k, v]) =>
       `<label>${esc(k)}<input data-setting="${esc(k)}" placeholder="${esc(v)}" value="${esc(fields[k])}" maxlength="2000" ${editable ? "" : "readonly"}></label>`,
   )
   .join("")}</details>
 <div id="focus"></div>${editable ? '<div id="target"></div>' : ""}
 <label>${editable ? "修改要求与本版结论" : "本版结论"}<textarea id="note" rows="3" maxlength="10000" ${editable ? "" : "readonly"} placeholder="记录本步改动、检查结果或给代理的要求">${esc(draft?.note ?? step.note)}</textarea></label>
 ${editable ? `<div class="flex"><small id="saved"></small>${btn("save", "check", "保存要求", "push subtle")}</div>` : ""}
 <h3>验收清单</h3>
 ${st.checks.map((c, n) => `<label class="check"><input type="checkbox" data-check="${n}" ${editable ? (draft?.checks?.includes(c) ? "checked" : "") : "checked disabled"}>${esc(c)}</label>`).join("")}
 </div>
 <div class="dock">${old ? btn("return", "next", "回到最新版", "secondary") + btn("restore", "history", "恢复此版", "primary") : editable ? btn("task", "spark", "交给 " + ctx.agent(), "secondary") + btn("approve", "arrow", i === 7 ? "完成定版" : "确认下一步", "primary") : btn("redo", "history", "返工", "secondary") + btn("resume", done ? "download" : "arrow", done ? "查看交付" : "继续制作", "primary")}</div></aside>`;
  $("back").onclick = () => ctx.home(p.id);
  $("config").onclick = () => options(ctx, data, latest);
  $("versions").onclick = () => versionPicker(ctx, data, latest);
  $("deliver").onclick = () => projectFiles(p, ctx.stages);
  if ($("guide")) $("guide").onclick = () => guide(p, ctx.stages);
  if ($("redo")) $("redo").onclick = () => rework(ctx, p, i);
  if ($("resume"))
    $("resume").onclick = () => (done ? projectFiles(p, ctx.stages) : ctx.edit(data));
  if (old) {
    $("return").onclick = () => ctx.edit(latest);
    $("restore").onclick = async () =>
      render(await action(latest.project, "restore", { version: p.rev }));
  }
  const values = () => ({
    focus,
    fields,
    note: $("note").value,
    checks: [...document.querySelectorAll("[data-check]:checked")].map(
      (el) => st.checks[el.dataset.check],
    ),
  });
  function tags() {
    $("focus").innerHTML = focus
      .map(
        (v, n) =>
          `<button class="tag" data-focus="${n}" ${editable ? "" : "disabled"}>${esc(v)} ${editable ? icon("close", 13) : ""}</button>`,
      )
      .join("");
    $("focus")
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.onclick = () => {
            focus.splice(+b.dataset.focus, 1);
            change();
            if ($("box").querySelector(".markup"))
              document.querySelector("#modes .active")?.click();
          }),
      );
  }
  function change() {
    dirty = true;
    localStorage.setItem(key, JSON.stringify(values()));
    $("saved").textContent = "本机草稿";
    tags();
  }
  tags();
  const before = i === p.index ? data.before || [] : [];
  const preview = canvas(p, i, focus, change, editable, before);
  if (before.length) {
    const section = document.createElement("details");
    section.innerHTML = `<summary>返工前的原件 · ${before.length}</summary><div class="files">${before.map((f, n) => `<div class="file"><button type="button" data-before="${n}">${icon("history", 15)}<span>${esc(f.name)}</span></button><a download="${esc(f.name)}" class="square" href="${fileURL(p, f)}" title="下载原件">${icon("download", 14)}</a></div>`).join("")}</div>`;
    $("tools").before(section);
    section
      .querySelectorAll("[data-before]")
      .forEach((b) => (b.onclick = () => preview.show(before[b.dataset.before])));
  }
  files.forEach((f, n) => {
    document.querySelector('[data-file="' + n + '"]').onclick = () => preview.show(f);
    if (editable)
      $("remove" + n).onclick = () => mutate((d) => action(d.project, "remove", { file: f.key }));
  });
  if (!editable)
    return () => {
      alive = false;
    };
  $("box").addEventListener("partselect", (e) => {
    const name = e.detail.name;
    $("target").innerHTML = name ? btn("setFocus", "pin", "标记 " + name, "subtle") : "";
    if (name)
      $("setFocus").onclick = () => {
        if (!focus.includes(name)) {
          focus.push(name);
          change();
        }
      };
  });
  $("saved").textContent = dirty ? "本机草稿" : "已同步";
  document.querySelectorAll("[data-setting]").forEach(
    (el) =>
      (el.oninput = () => {
        fields[el.dataset.setting] = el.value;
        change();
      }),
  );
  $("note").oninput = change;
  document.querySelectorAll("[data-check]").forEach((el) => (el.onchange = change));
  async function mutate(fn, then = render, save = true) {
    if (working) return;
    working = true;
    try {
      const current = save && dirty ? await action(p, "briefing", values()) : data;
      const result = await fn(current);
      if (!alive) return;
      localStorage.removeItem(key);
      if (
        result.project.index === i &&
        values().checks.length &&
        result.project.rev !== p.rev &&
        result.project.event === "保存制作要求"
      ) {
        localStorage.setItem("draft." + p.id + "." + result.project.rev, JSON.stringify(values()));
      }
      await then(result);
    } finally {
      working = false;
    }
  }
  const upload = (files) => files.length && mutate((d) => ctx.upload(d, files));
  dropArea($("import"), upload);
  if (
    i !== 6 &&
    p.steps.slice(0, i + 1).some((s) => s.files.some((f) => /\.(stl|obj|glb)$/i.test(f.name)))
  ) {
    const capture = document.createElement("button");
    capture.id = "capture";
    capture.className = "subtle";
    capture.title = "将当前三维画面登记为 PNG，不含界面控件";
    capture.innerHTML = icon("image", 16) + "保存视图";
    $("deliver").before(capture);
    capture.onclick = async () => {
      const snap = $("box").snapshot;
      if (!snap) return toast("先打开拼装视图，等待模型加载完成");
      const png = await snap();
      if (!alive) return;
      await upload([
        new File([png], "view-" + step.id + "-v" + p.rev + ".png", { type: "image/png" }),
      ]);
    };
  }
  $("box").ondragover = (e) => e.preventDefault();
  $("box").ondrop = (e) => {
    e.preventDefault();
    upload([...e.dataTransfer.files]);
  };
  $("save").onclick = () => mutate(() => action(p, "briefing", values()), render, false);
  $("task").onclick = () =>
    mutate(
      async (d) => (d.agent?.status === "cancelled" ? action(d.project, "briefing", values()) : d),
      (d) => {
        if (d !== data) render(d);
        handoff(d, ctx.agent());
      },
    );
  $("approve").onclick = () => {
    if (data.needs.length) {
      $("import").scrollIntoView({ block: "center" });
      return toast("请先补齐本步文件");
    }
    if (!values().note.trim()) {
      $("note").focus();
      return toast("请写下本版结论");
    }
    const missing = document.querySelector("[data-check]:not(:checked)");
    if (missing) {
      missing.focus();
      return toast("请逐项核查验收清单");
    }
    return mutate(() => action(p, "approve", values()), render, false);
  };
  function progress({ job, agent }) {
    if (job && job.status !== "running" && (job.revision ?? job.source_revision) !== p.rev)
      job = null;
    const html = displayJob(job, agent);
    if ($("job").innerHTML !== html) $("job").innerHTML = html;
    if ($("cancelJob"))
      $("cancelJob").onclick = async () => {
        if (job?.status === "running") await action(p, "cancel-job", { job_id: job.id });
        else await action(p, "cancel-task");
        poll();
      };
  }
  progress(data);
  const run = (args) => mutate(async (d) => ({ ...d, job: await action(d.project, "run", args) }));
  if ($("parts")) $("parts").onclick = () => parts(p, upload);
  if (i === 4) layout($("tools"), { p, index: i, fields, change, upload });
  else
    stageTools($("tools"), {
      p,
      index: i,
      fields,
      change,
      run,
      upload,
      ...preview,
      tools: ctx.tools,
    });
  async function poll() {
    if (!alive || checking || working || document.querySelector("dialog[open]") || document.hidden)
      return;
    checking = true;
    try {
      const result = await api("/activity/" + p.id);
      if (!alive || working) return;
      if (result.rev === p.rev) progress(result);
      else if (dirty) {
        $("job").innerHTML =
          `<div class="insight">有新版本${btn("sync", "reset", "合并本步草稿", "subtle")}</div>`;
        $("sync").onclick = async () => {
          const d = await api("/project/" + p.id);
          if (d.project.index === i)
            localStorage.setItem("draft." + p.id + "." + d.project.rev, JSON.stringify(values()));
          render(d);
        };
      } else {
        const d = await api("/project/" + p.id);
        if (!dirty && !working) render(d);
      }
    } catch {
      if (alive) $("job").textContent = "等待本机工作台重新连接…";
    } finally {
      checking = false;
    }
  }
  const timer = setInterval(poll, 1550);
  return () => {
    alive = false;
    clearInterval(timer);
  };
}
