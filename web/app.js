import {
  $,
  esc,
  icon,
  btn,
  api,
  post,
  action,
  toast,
  modal,
  field,
  date,
  fileURL,
  allowed,
  dropArea,
} from "./ui.js";
import { reset, turntable, renderModel, renderLibraryPreview } from "./stage.js";
import { materialise } from "./parts.js";
import { editor } from "./editor.js";
import { plates } from "./plates.js";
import { example } from "./example.js";
let store,
  selected,
  archived = false,
  leave = () => {},
  generation = 0;
const ctx = {
  head,
  home,
  create,
  upload,
  edit,
  settings,
  agent: () => localStorage.agent || "Codex",
  imageGen: () => localStorage.imageGen || "Tripo 图像生成",
};
const labels = ["原图", "多视图", "造型", "拆件", "摆盘", "实打", "发布"];
const theme = () => (document.documentElement.dataset.theme = localStorage.theme || "dark");
theme();
window.addEventListener("unhandledrejection", (e) => toast(e.reason?.message || "请检查本机服务"));
function head(i = -1, go, start = 0, last = 6) {
  leave();
  leave = () => {};
  generation++;
  $("box")?.dispose?.();
  document.title = "FigurineFlow · " + (labels[i] || "项目库");
  $("header").className = go ? "inside" : "";
  $("header").innerHTML =
    `<button class="brand" id="home" aria-label="项目库"><img width="34" src="/mark.svg" alt=""><span>Figurine<b>Flow</b></span></button>
 ${go ? `<nav>${labels.map((s, n) => `<button data-i="${n}" class="${n === i ? "active" : n < last && n >= start ? "past" : ""}" title="${store.stages[n].title}" ${n < start || n > last ? "disabled" : ""}><b>${n < last && n >= start ? icon("check", 13) : n + 1}</b>${s}</button>`).join("")}</nav>` : `<div class="workspace-label">${icon("home", 16)} 项目库</div>`}
 <div class="push flex">${btn("agent", "settings", "代理 · " + ctx.agent(), "subtle agent")}${btn("theme", localStorage.theme === "light" ? "moon" : "sun", "切换明暗")}${btn("settings", "settings", "工作台设置")}</div>`;
  $("home").onclick = () => home();
  $("settings").onclick = $("agent").onclick = settings;
  $("theme").onclick = (e) => {
    localStorage.theme = theme() === "light" ? "dark" : "light";
    theme();
    e.currentTarget.innerHTML = icon(theme() === "light" ? "moon" : "sun");
  };
  document.querySelectorAll("nav button").forEach((b) => {
    b.onclick = () => go(+b.dataset.i);
    if (+b.dataset.i === i)
      b.parentNode.scrollLeft =
        b.offsetLeft - b.parentNode.offsetLeft - b.parentNode.clientWidth / 2 + 40;
  });
  window.scrollTo(0, 0);
}
function settings() {
  const d = modal(
    "工作台设置",
    `<label>任务交给<select id="who"><option>Antigravity</option><option>Codex</option><option>Claude Code</option><option>其他本地代理</option></select></label>
 <label>多视图生成方式<select id="imggen"><option>Tripo 图像生成</option><option>代理内置图像生成</option></select></label>
 <p>三维母版统一通过 Tripo 生成并补面，复制当前步骤任务粘贴给本地代理即可自动推进。</p>
 <h3>本机工具</h3>${[
   ["blender", "Blender · 局部修面与拆件"],
   ["studio", "Bambu Studio · 逐盘复切"],
   ["resize", "STL · 等比定尺"],
 ]
   .map(
     ([k, t]) =>
       `<div class="tool-row">${t}<span class="push ${store.tools[k] ? "ok" : ""}">${store.tools[k] ? "已就绪" : "未找到"}</span></div>`,
   )
   .join("")}
 <p>工具未找到时，按仓库说明指定可执行文件，重启服务即可。</p><h3>项目保存在本机</h3><code>${esc(store.location)}</code><footer><a target="_blank" rel="noopener" href="https://github.com/leytonliu/FigurineFlow">GitHub ${icon("external", 14)}</a>${btn("done", "check", "完成", "primary")}</footer>`,
  );
  $("who").value = ctx.agent();
  $("imggen").value = ctx.imageGen();
  $("done").onclick = () => {
    localStorage.agent = $("who").value;
    localStorage.imageGen = $("imggen").value;
    $("agent").innerHTML = icon("settings") + "代理 · " + esc(ctx.agent());
    $("agent").setAttribute("aria-label", "切换代理：" + ctx.agent());
    $("agent").title = "点击切换代理";
    if ($("task") && $("task").dataset.mode !== "redo") {
      const verb = $("task").dataset.action || "按标准流程处理";
      const label = "交给 " + ctx.agent() + " · " + verb;
      $("task").innerHTML = icon("spark") + esc(label);
      $("task").title = label;
      $("task").setAttribute("aria-label", label);
    }
    d.close();
  };
}
async function upload(data, files) {
  for (const f of files) {
    const p = data.project;
    try {
      data = await api("/upload", {
        method: "POST",
        body: f,
        headers: {
          "X-FigurineFlow": "1",
          "X-Project": p.id,
          "X-Revision": String(p.rev),
          "X-Name": encodeURIComponent(f.name),
        },
      });
    } catch (e) {
      toast(f.name + " · " + e.message);
      break;
    }
  }
  return data;
}
function create(start = 0) {
  let files = [];
  let manualStart = false;
  const detectStage = (list) => {
    const names = list.map((f) => f.name.toLowerCase());
    if (names.some((n) => n.endsWith(".3mf"))) return "layout";
    if (names.some((n) => n.endsWith(".glb"))) return "model";
    const stls = names.filter((n) => n.endsWith(".stl"));
    if (stls.length > 1) return "split";
    if (names.some((n) => /\.(obj|blend|stl)$/.test(n))) return "model";
    if (names.filter((n) => /\.(png|jpe?g|webp)$/.test(n)).length >= 3) return "views";
    return "source";
  };
  const d = modal(
    "新建项目",
    `<form id="begin">
 <label class="drop" id="sources">${icon("upload", 23)}<span id="chosen">拖入参考图、Tripo 补面 GLB 或 3MF</span><small>已有补面原件可直接检查造型，多个 STL 可接续分件</small><input type="file" multiple hidden accept="${allowed}"></label>
 ${field("title", "项目名称", "", "例如 吕布")}
 <div class="columns">${field("height", "目标高度 (mm)", 180, "", "number")}<label>起始步骤<select name="start">${store.stages.map((s, n) => `<option value="${s.id}" ${+start === n ? "selected" : ""}>${s.title}</option>`).join("")}</select></label></div>
 <label>想保留的特征<textarea name="brief" rows="2" placeholder="选填：如不对称发饰、眼睛配色、手势等"></textarea></label>
 <footer><button class="primary">开始制作 ${icon("arrow")}</button></footer></form>`,
  );
  $("begin").elements.start.onchange = () => (manualStart = true);
  dropArea($("sources"), (list) => {
    files = list;
    if (files.length) {
      $("chosen").textContent = files.length + " 个文件 · " + files[0].name;
      $("begin").elements.title.value ||= files[0].name.replace(/\.[^.]+$/, "").slice(0, 100);
      if (!manualStart) $("begin").elements.start.value = detectStage(files);
    }
  });
  $("begin").onsubmit = async (e) => {
    e.preventDefault();
    let b = e.target.querySelector("button");
    b.disabled = true;
    try {
      const data = await post("new", Object.fromEntries(new FormData(e.target)));
      d.close();
      edit(await upload(data, files));
    } finally {
      b.disabled = false;
    }
  };
}
async function edit(
  data,
  i = Math.min(data.project.index, store.stages.length - 1),
  latest = data,
  openHandoff = false,
) {
  const seq = ++generation;
  await materialise(data.project);
  if (seq !== generation) return;
  selected = data.project.id;
  archived = false;
  leave = editor(data, i, ctx, latest, openHandoff);
}
const featured = [
  {
    id: "mario",
    title: "马里奥",
    height: 180,
    desc: "A1 实打 · 全流程回放",
    info: "31 件　 /　9 盘　 /　A1",
  },
  {
    id: "bud",
    title: "小灯菇",
    height: 64,
    desc: "可编辑 · STL 分解",
    info: "4 件　 /　3 色　 /　STL",
  },
];
async function home(id = selected) {
  store = await api("/api");
  Object.assign(ctx, store);
  head();
  $("main").className = "studio library";
  $("main").innerHTML =
    `<section id="screen"><div id="box" class="surface"></div><div id="caption"></div></section>
 <aside class="sidebar"><div class="inset"><div class="flex"><h2>${archived ? "已归档" : "我的项目"}</h2><small class="count">${store.projects.filter((p) => p.archived === archived).length}</small>${btn("arch", archived ? "home" : "archive", archived ? "返回项目库" : "归档项目", "square push")}</div>
 ${archived ? "" : btn("create", "plus", "新建项目", "primary wide")}
 <label class="search">${icon("search", 17)}<input id="find" placeholder="搜索项目" aria-label="搜索项目"></label></div>
 <div id="list" class="scroll"></div><div id="bottom"></div></aside>`;
  if ($("create")) $("create").onclick = () => create();
  $("arch").onclick = () => {
    archived = !archived;
    home();
  };
  const items = [
    ...store.projects.filter((p) => p.archived === archived),
    ...(archived ? [] : featured),
  ];
  function list() {
    const q = $("find").value.toLowerCase().trim();
    const rows = items.filter((x) => x.title.toLowerCase().includes(q));
    const row = (x) =>
      `<button class="tile" data-id="${x.id}"><span class="mini ${x.id === "mario" ? "red" : x.demo || x.id === "bud" ? "amber" : ""}">${x.cover ? `<img src="${fileURL(x, { key: x.cover })}" alt="">` : x.id === "mario" ? '<img src="/spin/34.webp" alt="">' : x.demo || x.id === "bud" ? '<img src="/bud.svg" alt="">' : icon("cube", 30)}</span><div><strong>${esc(x.title)}</strong><small>${esc(x.desc || (labels[x.index] || "已完成") + " · " + date(x.updated))}</small></div>${icon("next", 16)}</button>`;
    $("list").innerHTML =
      (rows
        .filter((x) => !x.desc)
        .map(row)
        .join("") ||
        (!q && !archived
          ? `<div class="welcome">${icon("folder", 27)}<span>新建手办，或从下方示例开始</span></div>`
          : "")) +
      (rows.some((x) => x.desc)
        ? `<h3>示例项目</h3>${rows
            .filter((x) => x.desc)
            .map(row)
            .join("")}`
        : "") +
      (rows.length ? "" : "<p>没有找到项目</p>");
    $("list")
      .querySelectorAll("button")
      .forEach((b) => (b.onclick = () => select(items.find((x) => x.id === b.dataset.id))));
    select(rows.find((x) => x.id === id) || rows[0]);
  }
  async function select(x) {
    const seq = ++generation;
    id = selected = x?.id;
    document
      .querySelectorAll(".tile")
      .forEach((b) => b.classList.toggle("chosen", b.dataset.id === id));
    const box = $("box");
    reset(box);
    $("bottom").innerHTML = $("caption").innerHTML = "";
    if (!x) {
      box.innerHTML = `<div class="empty">${icon("folder", 46)}暂无预览</div>`;
      return;
    }
    const mario = id === "mario",
      bud = id === "bud";
    if (mario) turntable(box);
    else if (bud)
      renderModel(
        box,
        null,
        ["01-cream", "02-orange", "03-ink", "04-ink"].map((key) => ({
          key,
          name: key + ".stl",
          url: "/bud/" + key + ".stl",
        })),
      );
    else {
      const { project: p } = await api("/project/" + x.id);
      await materialise(p);
      if (seq !== generation) return;
      const f = p.steps
        .flatMap((s) => s.files)
        .filter((f) => f.name.endsWith(".3mf"))
        .at(-1);
      if (f && p.index >= 4) plates(box, p, f).catch((e) => toast(e.message));
      else renderLibraryPreview(box, p);
    }
    if (mario)
      $("caption").innerHTML =
        `<div class="eyebrow"><i></i> 360°　装配预览</div><h1>马里奥</h1><span>180 mm　 /　${x.info}</span>`;
    $("bottom").innerHTML =
      `<div class="flex"><strong>${esc(x.title)}</strong><small class="push">${esc(x.height)} mm</small></div>
 ${x.desc ? `<p>${mario ? "拖动旋转，逐步查看从参考图到实打的过程。" : "打开后创建独立副本，可拆解、试配和返工。"}</p>` : `<div class="flex actions">${btn("rename", "edit", "改名", "subtle")}${btn("duplicate", "copy", "复制", "subtle")}${btn("archive", archived ? "home" : "archive", archived ? "恢复" : "归档", "subtle")}</div>`}
 ${!archived ? `<button class="secondary wide" id="open">${mario ? "查看制作过程" : bud ? "打开示例副本" : "继续制作"} ${icon("arrow")}</button>` : ""}`;
    if (!archived)
      $("open").onclick = async () =>
        mario ? example(ctx) : edit(bud ? await post("demo") : await api("/project/" + x.id));
    if (!x.desc) {
      $("archive").onclick = async () => {
        await action(x, "archive", { archived: !archived });
        home();
      };
      for (const op of ["rename", "duplicate"]) {
        $(op).onclick = () => {
          const d = modal(
            op === "rename" ? "重命名" : "复制项目",
            `<form id="name">${field("title", "项目名称", x.title + (op === "rename" ? "" : " 副本"))}<footer><button class="primary">确认</button></footer></form>`,
          );
          $("name").onsubmit = async (e) => {
            e.preventDefault();
            const result = await action(x, op, { title: e.target.elements.title.value });
            d.close();
            if (op === "duplicate") archived = false;
            home(result.project.id);
          };
        };
      }
    }
  }
  $("find").oninput = list;
  list();
}
home();
