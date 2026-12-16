const icons = {
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  next: "m9 6 6 6-6 6",
  prev: "m15 6-6 6 6 6",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  check: "m4 12 5 5L20 6",
  home: "M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z",
  search: "M17 10A7 7 0 1 1 3 10a7 7 0 0 1 14 0Zm-2 5 6 6",
  copy: "M9 8h12v13H9zM5 16H3V3h12v2",
  settings: "M3 7h4m4 0h10M7 4v6h4V4zM3 17h10m4 0h4m-8-3v6h4v-6z",
  history: "M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l3 2",
  cube: "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10",
  layers: "M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5",
  archive: "M3 4h18v5H3zM5 9v11h14V9m-9 4h4",
  edit: "M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4",
  download: "M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",
  upload: "M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5",
  drive: "M2 13 5 5h14l3 8v6H2zM2 13h20M6 16h1m3 0h1",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z",
  spark: "M10 3c0 6-2 8-8 9 6 1 8 3 8 9 1-6 3-8 9-9-6-1-8-3-9-9ZM19 2v6m-3-3h6",
  spin: "M4 10a8.5 4.5 0 1 1 0 5M3 7v5h5m4-9v3m0 12v3",
  reset: "M3 5v6h6M3 11a9 9 0 1 1 2 7",
  zoom: "M17 10A7 7 0 1 1 3 10a7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6m-3-3v6",
  minus: "M6 12h12",
  expand: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",
  image: "M3 4h18v16H3zM3 17l5-5 4 4 4-5 5 6M9 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
  folder: "M3 5h7l2 2h9v12H3zM3 10h18",
  book: "M3 5q4-2 9 1 5-3 9-1v14q-4-2-9 1-5-3-9-1zM12 6v14",
  file: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4",
  pin: "M18 10c0 5-6 11-6 11S6 15 6 10a6 6 0 1 1 12 0ZM14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  cut: "m4 4 16 16M4 20 20 4M3 10v4m18-4v4",
  play: "m7 4 13 8-13 8z",
  more: "M4 11h1v2H4zM11 11h1v2h-1zM18 11h1v2h-1z",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3h.01",
  info: "M12 8v5m0 3.5h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  print: "M6 8V3h12v5M6 17H3V8h18v9h-3m-12-4h12v8H6z",
  external: "M9 4H4v16h16v-5M14 4h6v6m0-6-10 10",
};
export const icon = (name, size = 18) =>
  `<svg aria-hidden="true" height="${size}" width="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
export const $ = (id) => document.getElementById(id);
export const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export const btn = (id, ico, title, css = "") =>
  `<button type="button" id="${id}" class="${css || "square"}" title="${esc(title)}" aria-label="${esc(title)}">${icon(ico)}${css && !css.includes("square") ? esc(title) : ""}</button>`;
export const fileURL = (p, f, mode = "files") => `/${mode}/${p.id}/${p.rev}/${f.key}`;
export const pic = (f) => /\.(jpg|jpeg|webp|png)$/i.test(f.name);
export const mesh = (f) => /\.(stl|obj|glb)$/i.test(f.name);
export const allowed =
  ".png,.jpg,.jpeg,.webp,.glb,.blend,.stl,.obj,.3mf,.pdf,.csv,.md,.json,.txt,.gcode";
export const pad = (n) => String(n).padStart(2, "0");
export async function api(url, opt) {
  const r = await fetch(url, { cache: "no-store", ...opt });
  if (!r.ok) {
    const e = await r.json().catch(() => null);
    throw Error(e?.error || "请求失败，请刷新项目或查看服务日志");
  }
  return r.json();
}
export const post = (action, args = {}) =>
  api("/action", {
    method: "POST",
    headers: { "X-FigurineFlow": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...args }),
  });
export const action = (p, name, args = {}) => post(name, { project: p.id, rev: p.rev, ...args });
let clock;
export function toast(msg) {
  clearTimeout(clock);
  if (modal.open) {
    let err = document.createElement("div");
    err.className = "alert";
    err.textContent = msg;
    modal.append(err);
    setTimeout(() => err.remove(), 4800);
    return;
  }
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clock = setTimeout(() => ($("toast").hidden = true), 4200);
}
export function modal(title, body, cls = "") {
  const d = $("modal");
  d.className = cls;
  d.innerHTML = `<div class="dialog-top"><h2>${esc(title)}</h2>${btn("close", "close", "关闭")}</div>${body}`;
  if (!d.open) d.showModal();
  $("close").onclick = () => d.close();
  return d;
}
export const field = (name, title, val = "", placeholder = "", type = "text") =>
  `<label>${esc(title)}<input type="${type}" name="${name}" value="${esc(val)}" placeholder="${esc(placeholder)}" required ${type == "number" ? 'min=".01" step="any"' : 'maxlength="100"'}></label>`;
export const date = (ts) =>
  new Date(ts).toLocaleString("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export function saveBlob(data, name, mime = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function csv(rows) {
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v ?? "")
                .replace(/^\s*[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n")
  );
}
export function dropArea(node, receive) {
  const input = node.querySelector("input");
  node.ondragover = (e) => {
    e.preventDefault();
    node.classList.add("over");
  };
  node.ondragleave = () => node.classList.remove("over");
  node.ondrop = (e) => {
    e.preventDefault();
    node.classList.remove("over");
    receive([...e.dataTransfer.files]);
  };
  input.onchange = () => {
    receive([...input.files]);
    input.value = "";
  };
}
export function zoomImage(url, name) {
  modal(name, `<div class="large-picture"><img src="${url}" alt="${esc(name)}"></div>`, "lightbox");
}
export function displayJob(job, agent) {
  let j = job?.status === "running" ? job : agent || job;
  if (!j) return "";
  const percent = Math.min(100, Math.max(0, j.progress ?? j.percent ?? 0));
  return `<section class="activity ${j.status}"><div class="flex"><strong>${j.kind === "slice" ? "Bambu Studio" : j.kind === "split" ? "Blender" : j.kind === "resize" ? "STL 定尺" : "代理任务"}</strong><span class="push">${percent}%</span></div><progress max="100" value="${percent}"></progress><p>${esc(j.message)}</p>${j.folder ? "<small>" + esc(j.folder) + "</small>" : ""}${j.status === "running" && (j.cancellable || !j.kind) ? btn("cancelJob", "close", j.kind ? "停止任务" : "请求停止代理", "subtle") : ""}</section>`;
}
