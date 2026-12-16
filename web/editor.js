import {
  $,
  api,
  action,
  esc,
  icon,
  btn,
  pad,
  fileURL,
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

export function editor(data, i, ctx, latest, openHandoff = false) {
  const p = data.project,
    total = ctx.stages.length,
    st = ctx.stages[i],
    step = p.steps[i],
    old = p.rev !== latest.project.rev,
    done = p.index === total,
    editable = !old && p.index === i,
    reviewingPast = !old && i < p.index;
  const key = "draft." + p.id + "." + p.rev;
  let draft = editable ? JSON.parse(localStorage.getItem(key) || "null") : null,
    dirty = !!draft;
  let focus = draft?.focus || [...(step.focus || [])],
    fields = draft?.fields || { ...step.fields },
    working = false,
    alive = true,
    checking = false;
  const render = (d, idx, pop) => alive && ctx.edit(d, idx, undefined, pop);
  ctx.head(i, (n) => ctx.edit(data, n, latest), p.start, p.index);
  $("main").className = "studio editing";
  const files = step.files;
  const hasTools = editable && (["split", "layout", "print"].includes(st.id) ||
    (st.id === "model" && files.some((f) => f.key.endsWith(".stl"))));
  const isSource = st.id === "source";
  const sourceHash = st.id === "model" && data.gate.find((g) => g.source_sha256)?.source_sha256;
  let confirmed = false;
  const isUserUploadStep = st.id === "source" || st.id === "print";
  const stageTag = old ? "历史快照" : editable ? "当前关卡" : done ? "已完成" : "已通关 · 回看中";

  $("main").innerHTML =
    `<section class="work" id="screen"><div class="bar">${btn("back", "prev", "项目库")}
 <button id="config" title="项目设置与复制"><strong>${esc(p.title)}</strong>${icon("edit", 15)}</button>
 <small>${p.height} mm</small> <button id="versions" class="push">${icon("history", 16)} v${p.rev}</button>${btn("deliver", "download", "交付文件")}</div>
 <div id="box" class="surface"></div><div class="modes" id="modes"></div></section>
 <aside class="sidebar">
 <div class="scroll inset" id="inspector">
 <div class="flex"><div class="eyebrow">${pad(i + 1)} / ${pad(total)}</div><span class="tag push" id="stageTag">${stageTag}</span></div>
 <h2>${st.title}</h2><p class="lead">${esc(st.brief)}</p>
 <div id="job"></div>
 ${p.revision_request && i === p.index ? `<div class="insight">${icon("history")}<span>${esc(p.revision_request)}${p.revision_targets?.length ? "<br>" + esc(p.revision_targets.join("、")) : ""}</span></div>` : ""}
 ${editable ? `<section class="gate-card" id="gateCard"></section>` : ""}
 <div class="flex sectionhead"><h3>文件</h3><small class="count">${files.length}</small>${editable && files.length ? btn("redo", "history", "局部返工", "push subtle") : ""}</div>
 ${editable ? `<label id="import" class="drop compact">${icon("upload", 17)}拖入或添加文件<input type="file" hidden multiple accept="${allowed}"></label>` : ""}
 <div class="files">${files.map((f, n) => `<div class="file"><button data-file="${n}" title="${esc(f.name)}">${icon("file", 16)}<span>${esc(f.name)}<small>${descriptor(f)}</small></span></button><a class="square" aria-label="下载 ${esc(f.name)}" title="下载" href="${fileURL(p, f)}" download="${esc(f.name)}">${icon("download", 15)}</a>${editable ? btn("remove" + n, "close", "移出") : ""}</div>`).join("")}</div>
 ${step.note || focus.length ? `<div class="ask-box"><h3>对话同步记录</h3><div id="focus"></div>${step.note ? `<p>${esc(step.note)}</p>` : ""}</div>` : ""}
 ${st.id === "guide" ? btn("guide", "book", "排版拼装说明书", "secondary wide") : ""}
 ${hasTools ? `<details class="tool-drawer"><summary>${icon("settings", 15)} 本机工具</summary>${st.id === "split" && pieces(p).length ? btn("parts", "layers", "分色与件号", "secondary wide") : ""}<div id="tools"></div></details>` : ""}
 </div>
 <div class="dock" id="dock">${old ? btn("return", "next", "回到最新版", "secondary") + btn("restore", "history", "恢复此版", "primary") : editable ? "" : btn("redo", "history", "重做此关", "secondary") + btn("resume", done ? "download" : "arrow", done ? "查看交付" : reviewingPast ? "回到当前关卡" : "继续制作", "primary")}</div></aside>`;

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
    focus: step.focus || [],
    fields,
    note: step.note || "",
  });

  function tags() {
    if (!$("focus")) return;
    $("focus").innerHTML = focus
      .map((v) => `<button class="tag" disabled>${esc(v)}</button>`)
      .join("");
  }

  function gateState() {
    const base = data.gate || [];
    const items = [...base];
    const hardBlocked =
      data.needs.length > 0 || base.some((g) => g.severity === "hard" && !g.ok);
    const hasIssues = false;
    const canPass = !hardBlocked;
    return { items, hardBlocked, hasIssues, canPass };
  }

  function syncGate() {
    if (!editable) return;
    const { items, hardBlocked, hasIssues, canPass } = gateState();
    const statusText = canPass ? (sourceHash && !confirmed ? "待确认补面" : "已通过检查") : hasIssues ? "待修改" : "待过关";
    const statusCls = canPass ? "ok" : hasIssues ? "warn" : "locked";
    $("gateCard").innerHTML =
      `<div class="flex gate-head"><strong>关卡检查</strong><span class="gate-pill ${statusCls} push">${statusText}</span></div>` +
      `<ul class="gate-list">${items
        .map((g) => {
          const cls = g.ok ? "ok" : g.severity === "warn" ? "warn" : "fail";
          return `<li class="${cls}"><i>${g.ok ? icon("check", 13) : icon("info", 13)}</i><span><b>${esc(g.label)}</b>${g.detail ? `<small>${esc(g.detail)}</small>` : ""}</span></li>`;
        })
        .join("")}</ul>` +
      (sourceHash ? `<label class="check"><input id="completed" type="checkbox" ${confirmed ? "checked" : ""}>我确认这份原件来自 Tripo 分件后的补面结果</label>` : "");

    if ($("clearIssues")) $("clearIssues").hidden = !hasIssues;

    const agent = ctx.agent();
    const passText = st.pass_label || (i === total - 1 ? "完成定版" : "进入" + ctx.stages[i + 1].short);
    const dock = $("dock");

    if (canPass) {
      dock.innerHTML =
        (!isSource ? btn("task", "history", "重做本步", "secondary") : "") +
        btn("approve", st.auto_handoff_next ? "spark" : "check", passText, "primary");
      if ($("task")) {
        $("task").dataset.mode = "redo";
        $("task").onclick = sendToAgent;
      }
      $("approve").onclick = passGate;
      if (sourceHash) {
        $("approve").disabled = !confirmed;
        $("completed").onchange = (event) => {
          confirmed = event.target.checked;
          syncGate();
        };
      }
    } else if (!hardBlocked && hasIssues) {
      const fixVerb = st.fix_label || st.action || "修改本步";
      dock.innerHTML =
        btn("task", "spark", `交给 ${agent} · ${fixVerb}`, "primary") +
        `<button id="approve" class="secondary" disabled title="请先处理或清空修改意见">${icon("arrow")}待修改</button>`;
      $("task").dataset.mode = "fix";
      $("task").dataset.action = fixVerb;
      $("task").onclick = sendToAgent;
    } else if (isUserUploadStep) {
      const blocker = items.find((g) => g.severity === "hard" && !g.ok);
      dock.innerHTML = `<button id="approve" class="primary" disabled title="${esc(blocker?.detail || "请先添加本步所需文件")}">${icon("upload")}${esc(blocker?.detail || "请先上传文件")}</button>`;
    } else {
      const genVerb = st.action || "按标准流程处理";
      const blocker = items.find((g) => g.severity === "hard" && !g.ok);
      dock.innerHTML =
        btn("task", "spark", `交给 ${agent} · ${genVerb}`, "primary") +
        `<button id="approve" class="secondary" disabled title="${esc(blocker?.detail || "请先完成本关检查")}">${icon("arrow")}未过关</button>`;
      $("task").dataset.mode = "gen";
      $("task").dataset.action = genVerb;
      $("task").onclick = sendToAgent;
    }
  }

  function change() {
    dirty = true;
    localStorage.setItem(key, JSON.stringify(values()));
    if ($("saved")) $("saved").textContent = "草稿";
    tags();
    syncGate();
  }
  tags();

  const before = i === p.index ? data.before || [] : [];
  const preview = canvas(p, i, focus, change, editable, before);
  if (before.length) {
    const section = document.createElement("details");
    section.className = "tool-drawer";
    section.innerHTML = `<summary>${icon("history", 15)} 返工前原件 · ${before.length}</summary><div class="files">${before.map((f, n) => `<div class="file"><button type="button" data-before="${n}">${icon("history", 15)}<span>${esc(f.name)}</span></button><a download="${esc(f.name)}" class="square" href="${fileURL(p, f)}" title="下载原件">${icon("download", 14)}</a></div>`).join("")}</div>`;
    const anchor =
      $("inspector").querySelector(".ask-card, .ask-box") || $("inspector").lastElementChild;
    anchor.before(section);
    section
      .querySelectorAll("[data-before]")
      .forEach((b) => (b.onclick = () => preview.show(before[b.dataset.before])));
  }

  files.forEach((f, n) => {
    document.querySelector('[data-file="' + n + '"]').onclick = () => preview.show(f);
    if (editable)
      $("remove" + n).onclick = () => mutate((d) => action(d.project, "remove", { file: f.key }));
  });

  if (old)
    return () => {
      alive = false;
    };

  async function mutate(fn, then = render, save = true) {
    if (working) return;
    working = true;
    try {
      const current = save && dirty ? await action(p, "briefing", values()) : data;
      const result = await fn(current);
      if (!alive) return;
      localStorage.removeItem(key);
      await then(result);
    } finally {
      working = false;
    }
  }

  function sendToAgent() {
    return mutate(
      async (d) => (d.agent?.status === "cancelled" ? action(d.project, "briefing", values()) : d),
      (d) => {
        if (d !== data) render(d);
        handoff(d, ctx.agent(), ctx.imageGen(), st);
      },
    );
  }

  function passGate() {
    const { canPass, hardBlocked, hasIssues } = gateState();
    if (!canPass) {
      if (hardBlocked) {
        $("import").scrollIntoView({ block: "center" });
        return toast("请先完成本关必要文件与检查项");
      }
      if (hasIssues) return toast("请先将标记或修改意见交给代理处理，或清空后再通关");
    }
    return mutate(
      () => action(p, "approve", {
        ...values(),
        ...(confirmed && sourceHash ? { completed_sha256: sourceHash } : {}),
      }),
      (nextData) => {
        const nextIdx = nextData.project.index;
        const shouldHandoff =
          !!st.auto_handoff_next &&
          nextIdx < total &&
          (nextData.project.steps[nextIdx]?.files?.length || 0) === 0;
        render(nextData, undefined, shouldHandoff);
      },
      false,
    );
  }

  if (editable) {
    const upload = (list) => list.length && mutate((d) => ctx.upload(d, list));
    dropArea($("import"), upload);

    if (
      st.id !== "print" &&
      p.steps.slice(0, i + 1).some((s) => s.files.some((f) => /\.(stl|obj|glb)$/i.test(f.name)))
    ) {
      const capture = document.createElement("button");
      capture.id = "capture";
      capture.className = "subtle";
      capture.title = "保存当前三维视角为 PNG";
      capture.innerHTML = icon("image", 16) + "截图";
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

    syncGate();
    if (openHandoff) {
      handoff(data, ctx.agent(), ctx.imageGen(), st);
    }

    const run = (args) => mutate(async (d) => ({ ...d, job: await action(d.project, "run", args) }));
    if ($("parts")) $("parts").onclick = () => parts(p, upload);
    if (hasTools) {
      const box = $("tools");
      if (st.id === "layout") layout(box, { p, index: i, fields, change, upload });
      stageTools(box, {
        p,
        index: i,
        fields,
        change,
        run,
        upload,
        note: () => step.note || "",
        ...preview,
        tools: ctx.tools,
      });
    }
  }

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
          `<div class="insight">有新版本${btn("sync", "reset", "同步", "subtle")}</div>`;
        $("sync").onclick = async () => {
          const d = await api("/project/" + p.id);
          if (d.project.index === i)
            localStorage.setItem("draft." + p.id + "." + d.project.rev, JSON.stringify(values()));
          render(d, reviewingPast ? i : undefined);
        };
      } else {
        const d = await api("/project/" + p.id);
        if (!dirty && !working) {
          render(d, reviewingPast ? i : undefined);
          toast("已自动同步至 v" + d.project.rev);
        }
      }
    } catch {
      if (alive) $("job").textContent = "等待本机服务重连…";
    } finally {
      checking = false;
    }
  }
  const timer = setInterval(poll, 1550);
  const onVisible = () => {
    if (!document.hidden) poll();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  return () => {
    alive = false;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
  };
}
