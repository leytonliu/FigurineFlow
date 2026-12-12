import { viewer } from "./view.js";

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const popup = $("popup");
let projects,
  stages,
  story,
  report,
  bill,
  state,
  index = 0,
  timer,
  paused = false;
let remaining, selected, revisions;
function toast(message) {
  clearTimeout(timer);
  $("toast").hidden = false;
  $("toast").textContent = message;
  timer = setTimeout(() => ($("toast").hidden = true), 4400);
}
window.onunhandledrejection = (e) => toast(e.reason.message);
async function request(url, options) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "读取失败");
  return data;
}
async function catalog() {
  ({ projects, stages } = await request("/api"));
  $("projects").innerHTML =
    '<option value="mario">马里奥 · 案例回放</option>' +
    projects.map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join("") +
    '<option value="bud">＋ 小灯菇试件</option>';
  $("projects").value = state?.id || "mario";
}
function show(data, focus) {
  state = data?.project;
  remaining = data?.needs;
  selected = data?.prompt;
  revisions = data?.history;
  index = focus ?? (state ? Math.min(7, state.index) : 0);
  $("projects").value = state?.id || "mario";
  localStorage.setItem("flow.project", state?.id || "mario");
  render();
}
async function post(action, params = {}) {
  const data = await request("/action", {
    method: "POST",
    headers: { "X-FigurineFlow": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ action, project: state?.id, rev: state?.rev, ...params }),
  });
  await catalog();
  show(data);
  $("new").close();
  popup.close();
}
function dialog(content, large = false) {
  popup.className = large ? "large" : "";
  popup.innerHTML = content;
  popup.showModal();
}
function image(src, caption) {
  const box = $("media");
  box.innerHTML = `<img alt="${esc(caption)}" src="${src}">`;
  box.firstChild.onclick = () => {
    dialog(`<img alt="${esc(caption)}" src="${src}">`, true);
    popup.querySelector("img").onclick = () => popup.close();
  };
}
function resetBox() {
  const box = $("media");
  box.dispose?.();
  box.dispose = null;
  box.className = "";
  box.replaceChildren();
}
function tabs(items, select) {
  $("tabs").innerHTML = items.map((item) => `<button>${esc(item)}</button>`).join("");
  const buttons = Array.from($("tabs").children);
  buttons.forEach(
    (btn, i) =>
      (btn.onclick = () => {
        buttons.forEach((b) => b.classList.toggle("chosen", btn === b));
        resetBox();
        select(i);
      }),
  );
  buttons[0]?.click();
}
function plateTable() {
  $("media").className = "table";
  $("media").innerHTML =
    `<table><thead><tr><th>料盘</th><th>零件</th><th>复切</th></tr></thead><tbody>${bill.plates
      .map((plate) => {
        const row = report.plates.find((r) => r.id === plate.number);
        const parts = plate.objects.flatMap((o) => o.parts);
        return `<tr><td><i class="dot" style="background:${bill.colours[plate.objects[0].slot - 1]}"></i>${esc(plate.name)}</td><td>${esc(parts.join("、"))}</td><td>${row.warnings ? "悬空提醒" : "已出刀路"}</td></tr>`;
      })
      .join("")}</tbody></table>`;
}
function renderCase() {
  const s = story[index];
  $("caption").innerHTML = "<strong>实战回放</strong>马里奥　/　180 mm　/　Bambu A1";
  document.querySelector("h1").textContent = s.title;
  tabs(
    s.media.map((m) => m[1]),
    (i) => {
      const [name, label] = s.media[i];
      if (name === "plates") return plateTable();
      $("media").className = name;
      image("/case/" + name + ".webp", label);
    },
  );
  $("details").innerHTML = `<p class="metric">${s.phase}</p><h2>${stages[index].title}</h2>
    ${s.facts.map((t) => "<p>" + esc(t) + "</p>").join("")}<p class="takeaway">${esc(s.lesson)}</p>
    <footer><button id="back" ${index === 0 ? "disabled" : ""}>上一步</button>
    <button class="primary" id="next">${index < 7 ? "下一步　→" : "新建我的项目"}</button></footer>
    <details><summary>本步验收与案例资料</summary><p>${stages[index].checks.join("。")}。</p>
    <a href="/case/plates.json" target="_blank">最终清单</a>　<a href="/case/slices.json" target="_blank">复切记录</a></details>`;
  $("back").onclick = () => {
    index--;
    render();
  };
  $("next").onclick = () => {
    if (index === 7) $("create").click();
    else {
      index++;
      render();
    }
  };
}
function fileLink(file) {
  return "/files/" + state.id + "/" + state.rev + "/" + file.key;
}
async function upload(list) {
  if (!list.length || paused) return;
  paused = true;
  const regions = document.querySelectorAll("header,main");
  regions.forEach((region) => (region.inert = true));
  try {
    const note = $("note").value;
    if (note !== state.steps[index].note) await post("note", { note });
    const project = state.id;
    let rev = state.rev;
    for (const file of list) {
      toast("正在登记 " + file.name);
      const data = await request("/upload", {
        method: "POST",
        body: file,
        headers: {
          "X-FigurineFlow": "1",
          "X-Name": encodeURIComponent(file.name),
          "X-Project": project,
          "X-Revision": String(rev),
        },
      });
      rev = data.project.rev;
      show(data);
    }
    toast("文件已登记");
  } finally {
    regions.forEach((region) => (region.inert = false));
    paused = false;
  }
}
function compare(images) {
  const box = $("media");
  const options = images.map((f, i) => `<option value="${i}">${esc(f.name)}</option>`).join("");
  box.innerHTML = `<div class="paired"><img alt="右图"><img alt="左图"><i></i></div>
    <div class="pair-controls">
    <select aria-label="左图">${options}</select>
    <input aria-label="对照分界" type="range" min="0" max="100" value="50">
    <select aria-label="右图">${options}</select></div>`;
  const [left, right] = box.querySelectorAll("select");
  const [bottom, top] = box.querySelectorAll("img");
  const range = box.querySelector("input");
  right.value = String(images.length - 1);
  const update = () => {
    top.src = fileLink(images[left.value]);
    bottom.src = fileLink(images[right.value]);
  };
  range.oninput = () => box.firstChild.style.setProperty("--divide", range.value + "%");
  left.onchange = right.onchange = update;
  update();
}
function preview(files) {
  const stls = files.filter((f) => f.stats.triangles);
  const images = files.filter((f) => /\.(png|webp|jpe?g)$/i.test(f.name));
  const items = [];
  if (images.length >= 2) items.push(["滑动对照", () => compare(images)]);
  if (stls.length && stls.reduce((n, f) => n + f.stats.triangles, 0) <= 800000) {
    items.push([
      "三维预览",
      async () => {
        try {
          await viewer(
            $("media"),
            stls.map((f) => ({ ...f, url: fileLink(f) })),
          );
        } catch (e) {
          $("media").textContent = e.message;
        }
      },
    ]);
  }
  for (const f of files) {
    if (/\.(png|webp|jpe?g)$/i.test(f.name)) items.push([f.name, () => image(fileLink(f), f.name)]);
    else if (f.stats.plates || f.stats.gcode !== undefined || f.stats.triangles) {
      items.push([
        f.name,
        () => ($("media").innerHTML = "<pre>" + esc(JSON.stringify(f.stats, null, 2)) + "</pre>"),
      ]);
    } else if (/\.(txt|md|json|csv)$/i.test(f.name) && f.size < 1e6) {
      items.push([
        f.name,
        async () => {
          const pre = document.createElement("pre");
          $("media").append(pre);
          pre.textContent = await (await fetch(fileLink(f))).text();
        },
      ]);
    }
  }
  tabs(
    items.map((i) => i[0]),
    (i) => items[i][1](),
  );
  if (!items.length)
    $("media").innerHTML =
      `<div class="empty"><h2>${files.length ? "已登记 " + files.length + " 个文件" : "等待本步资料"}</h2><p class="hint">${files.length ? "可从下方下载并在对应软件中查看" : "支持图片、二进制 STL、3MF 盘表和文本预览"}</p></div>`;
}
function renderProject() {
  const s = stages[index],
    step = state.steps[index],
    active = index === state.index;
  const old = state.rev !== revisions[0].rev;
  const skipped = index < state.start;
  const editable = active && !old;
  $("caption").innerHTML =
    `<strong>${old ? "历史版本" : state.index === 8 ? "已定版" : "本地项目"}</strong>${esc(state.title)}　/　${state.height} mm　/　r${state.rev}`;
  document.querySelector("h1").textContent = s.title;
  const recent = state.steps
    .slice(0, index)
    .reverse()
    .find((r) => r.files.length);
  const fallback = active && !step.files.length && recent;
  preview(fallback ? recent.files : step.files);
  $("files").innerHTML =
    (fallback ? "<small>显示上一步资料。本步另行登记。</small>" : "") +
    (fallback ? recent.files : step.files)
      .map(
        (
          f,
        ) => `<div class="line"><a href="${fileLink(f)}" download="${esc(f.name)}">${esc(f.name)}</a>
    <small>${f.stats.triangles ? f.stats.triangles + " 面 · " : ""}${Math.ceil(f.size / 1024)} KB</small>
    ${editable && !fallback ? `<button data-file="${f.key}">移出</button>` : ""}</div>`,
      )
      .join("");
  $("files")
    .querySelectorAll("button")
    .forEach((b) => (b.onclick = () => post("remove", { file: b.dataset.file })));
  const action = skipped
    ? "非本次范围"
    : active
      ? "待验收"
      : index < state.index
        ? "已通过"
        : "未开始";
  $("details").innerHTML =
    `<p class="metric">${action}</p><h2>${editable ? "本步验收" : "阶段记录"}</h2><p>${esc(s.brief)}</p>
    ${state.revision_request && active ? '<p class="takeaway">' + esc(state.revision_request) + "</p>" : ""}
    ${
      editable
        ? `<input type="file" id="upload" multiple hidden><button class="wide" id="add">＋ 登记文件</button>
    <small>${remaining.length ? "还需 " + remaining.map((g) => g.toUpperCase().split(" ").join(" / ")).join(" 和 ") : "文件类型已齐全"}</small>
    <button class="wide" id="task">生成代理任务 ↗</button>
    <hr>${s.checks.map((t) => `<label><input type="checkbox">${esc(t)}</label>`).join("")}
    <textarea id="note" class="wide" placeholder="记录本轮结论、修改意见或风险">${esc(step.note)}</textarea>
    <footer><button id="save">保存</button><button class="primary" id="approve" ${remaining.length ? "disabled" : ""}>${index === 7 ? "确认定版" : "通过并继续"}</button></footer>`
        : `<p>${esc(step.note)}</p>${(step.checks || []).map((t) => "<p>✓ " + esc(t) + "</p>").join("")}`
    }
    ${
      old
        ? '<button id="latest" class="wide">返回最新版</button><button class="wide" id="restore">恢复此版本</button>'
        : !skipped && index <= state.index
          ? '<button id="redo" class="wide">从这一步返工</button>'
          : ""
    }`;
  if (editable) {
    $("add").onclick = () => $("upload").click();
    $("upload").onchange = (e) => upload([...e.target.files]);
    $("task").onclick = async () => {
      if ($("note").value !== step.note) await post("note", { note: $("note").value });
      dialog(
        `<h2>交给 Codex 或 Claude Code</h2><pre>${esc(selected)}</pre><footer><button data-close>关闭</button><button class="primary" id="copy">复制任务</button></footer>`,
      );
      $("copy").onclick = async () => {
        await navigator.clipboard.writeText(selected);
        popup.close();
        toast("任务已复制");
      };
    };
    $("save").onclick = () => post("note", { note: $("note").value });
    $("approve").onclick = () =>
      post("approve", {
        checks: s.checks.filter(
          (_, i) => $("details").querySelectorAll("input[type=checkbox]")[i].checked,
        ),
        note: $("note").value,
      });
  }
  if ($("redo"))
    $("redo").onclick = () => {
      dialog(
        "<h2>从「" +
          s.title +
          '」返工</h2><p>本步和后续结果将移入版本记录，可以恢复。</p><textarea class="wide" id="reason" placeholder="要改哪里？哪些地方需要保留？"></textarea><footer><button data-close>取消</button><button id="confirm" class="primary">开始返工</button></footer>',
      );
      $("confirm").onclick = () => post("redo", { stage: s.id, note: $("reason").value });
    };
  if (old) {
    $("latest").onclick = async () => show(await request("/project/" + state.id));
    $("restore").onclick = async () => {
      const version = state.rev;
      const id = state.id;
      const latest = revisions[0].rev;
      const data = await request("/action", {
        method: "POST",
        headers: { "X-FigurineFlow": "1" },
        body: JSON.stringify({ action: "restore", project: id, rev: latest, version }),
      });
      show(data);
    };
  }
}
function render() {
  resetBox();
  $("history").hidden = !state;
  $("files").replaceChildren();
  const nav = document.querySelector("nav");
  nav.innerHTML = stages
    .map((s, i) => {
      const done = state && i >= state.start && i < state.index;
      return `<button class="${i === index ? "active" : done ? "done" : ""}"><b>${done ? "✓" : i + 1}</b>${s.title}</button>`;
    })
    .join("");
  Array.from(nav.children).forEach(
    (b, i) =>
      (b.onclick = () => {
        index = i;
        render();
      }),
  );
  nav.children[index].scrollIntoView({ block: "nearest", inline: "nearest" });
  if (state) renderProject();
  else renderCase();
}
$("history").onclick = () => {
  dialog(
    "<h2>版本记录</h2>" +
      revisions
        .map((r) => `<button class="wide" data-rev="${r.rev}">r${r.rev}　${esc(r.event)}</button>`)
        .join("") +
      '<button class="wide" data-close>关闭</button>',
  );
  popup.querySelectorAll("[data-rev]").forEach(
    (b) =>
      (b.onclick = async () => {
        const data = await request("/project/" + state.id + "/" + b.dataset.rev);
        popup.close();
        show(data);
      }),
  );
};
document.addEventListener("click", (e) => {
  if (e.target.matches("[data-close]")) e.target.closest("dialog").close();
});
$("new").querySelector("form").onsubmit = (e) => {
  e.preventDefault();
  post("new", Object.fromEntries(new FormData(e.target)));
};
$("create").onclick = () => $("new").showModal();
$("demo").onclick = async () => {
  const demo = projects.find((p) => p.title === "小灯菇");
  if (demo) show(await request("/project/" + demo.id));
  else await post("demo");
};
$("projects").onchange = async (e) => {
  const id = e.target.value;
  if (id === "bud") return $("demo").click();
  show(id === "mario" ? null : await request("/project/" + id));
};
[story, bill, report] = await Promise.all(
  ["story", "plates", "slices"].map((key) => request("/case/" + key + ".json")),
);
await catalog();
document.querySelector("[name=start]").innerHTML = stages
  .map((s) => `<option value="${s.id}">${s.title}</option>`)
  .join("");
const prev = localStorage.getItem("flow.project");
show(projects.some((p) => p.id === prev) ? await request("/project/" + prev) : null);
setInterval(async () => {
  if (!state || paused || document.querySelector("dialog[open]") || document.hidden) return;
  const id = state.id,
    rev = state.rev;
  const data = await request("/project/" + id);
  if (
    !paused &&
    state?.id === id &&
    state.rev === rev &&
    data.project.rev > rev &&
    rev === revisions[0].rev
  ) {
    if ($("note") && $("note").value !== state.steps[index].note) {
      toast("有新文件，先复制当前备注再刷新");
      return;
    }
    show(data);
    toast("项目已更新");
  }
}, 5500);
