import { api, csv, esc, fileURL, icon, pad, saveBlob, zoomImage } from "./ui.js";

function material(colors, slot) {
  const value = colors?.[Number(slot) - 1];
  return typeof value === "string" && /^#[\da-f]{6}([\da-f]{2})?$/i.test(value)
    ? value.slice(0, 7)
    : "#9184ae";
}

function normalize(book, url) {
  const colors = book.colors || book.colours;
  return book.plates.map((plate) => {
    const id = plate.number ?? plate.id;
    const name = (plate.name || "").replace(/^\d+\s+/, "") || "第 " + id + " 盘";
    const parts = plate.objects.flatMap((obj) =>
      obj.parts.map((label, k) => {
        const settings = obj.part_settings?.[k] || obj;
        const code = obj.part_ids?.[k];
        return {
          object: obj.object_id ?? obj.id,
          name: label,
          code: code ? "P" + code : "",
          slot: settings.slot,
          color: material(colors, settings.slot),
          layer: settings.layer_mm,
          supports: settings.supports,
        };
      }),
    );
    const slots = [...new Map(parts.map((part) => [part.slot, part.color])).entries()];
    return {
      id,
      name,
      parts,
      slots,
      thumb: plate.thumbnail && url ? url + "/" + id : null,
      terms: [id, pad(id), name, ...parts.flatMap((row) => [row.code, row.name])]
        .join(" ")
        .toLowerCase(),
    };
  });
}

// Report data is displayed only when tied to the selected project and exact set of plates.
function bindReport(report, rows, hash) {
  if (report?.source_sha256 !== hash || !hash) return "复切报告与当前工程不匹配，已隐藏复切结果。";
  if (!Array.isArray(report.plates) || report.plates.length !== rows.length)
    return "报告未覆盖全部料盘，请核对源工程。";
  const results = new Map(report.plates.map((r) => [r?.id, r]));
  for (const plate of rows) {
    const data = results.get(plate.id);
    if (
      !data ||
      !Number.isInteger(data.moves) ||
      data.moves <= 0 ||
      typeof data.warnings !== "string" ||
      !/^[a-f0-9]{64}$/.test(String(data.gcode_sha256))
    )
      return "报告的盘号或刀路记录不完整，请重新复切。";
  }
  for (const plate of rows) plate.result = results.get(plate.id);
  return "";
}

function downloadCase(rows) {
  const table = [["plate", "object", "part_id", "part", "slot", "layer_mm", "supports"]];
  for (const row of rows)
    for (const f of row.parts)
      table.push([row.id, f.object, f.code, f.name, f.slot, f.layer, f.supports]);
  saveBlob(csv(table), "Mario-A1-parts.csv", "text/csv;charset=utf-8");
}

const dot = (color) => `<i class="tray-dot" style="--filament:${color}"></i>`;
const warning =
  '<svg width="15" height="15" fill="none" viewBox="0 0 24 24" aria-label="有警告" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M10.4 4a1.8 1.8 0 0 1 3.2 0l8 14a1.8 1.8 0 0 1-1.6 2.7H4A1.8 1.8 0 0 1 2.4 18zM12 9v4m0 3v.5"/></svg>';
function details(zone, plate, demo) {
  const { id, name, thumb, slots, result, parts } = plate;
  const state = !result ? "待复切" : result.warnings ? "有警告" : "已出刀路";
  const status = !result ? "" : result.warnings ? "warn" : "ok";
  const support = (v) =>
    ["1", "true"].includes(String(v)) ? "开启" : ["0", "false"].includes(String(v)) ? "关闭" : "—";
  const art = `<div class="tray-hero" style="--filament:${slots[0]?.[1] || "#9184ae"}">
    <div class="tray-hero-copy">
      <span>PLATE　${pad(id)}</span>
      <strong>${esc(name)}</strong>
      <div class="tray-slots">${slots.map(([slot, color]) => `<span>${dot(color)}料槽 ${esc(slot ?? "—")}</span>`).join("")}</div>
    </div>
    <div class="tray-art" aria-hidden="true"><div></div><b></b></div>
  </div>`;
  zone.innerHTML = `
    ${
      thumb
        ? `<button type="button" class="tray-thumb" title="放大工程缩略图">
      <img alt="第 ${id} 盘工程缩略图" src="${esc(thumb)}">
      <span>${icon("expand", 15)} 放大</span></button>`
        : art
    }
    <div class="tray-sub">
      <strong>${thumb ? `第 ${pad(id)} 盘 · ${esc(name)}` : "零件清单"} <small>${parts.length} 件</small></strong>
      <span class="tray-badge ${status}">${status === "warn" ? warning : status === "ok" ? icon("check", 14) : ""}${state}</span>
    </div>
    ${result?.warnings ? `<div class="tray-warning">${esc(result.warnings)}</div>` : ""}
    <div class="tray-table">
      <div class="tray-row tray-label"><span>零件</span><span>料槽</span><span>层高 mm</span><span>支撑</span></div>
      ${
        parts
          .map(
            (f) => `<div class="tray-row">
        <strong title="对象 ${esc(f.object)}">${f.code ? `<small>${esc(f.code)}</small>` : ""}${esc(f.name || "未命名")}</strong>
        <span>${f.slot ? dot(f.color) : ""}${esc(f.slot ?? "—")}</span>
        <span>${esc(f.layer ?? "—")}</span>
        <span>${support(f.supports)}</span>
      </div>`,
          )
          .join("") || '<div class="tray-caption">未找到可打印子件</div>'
      }
    </div>
    ${
      result
        ? `<details class="tray-proof"><summary>XY 正挤出　${result.moves.toLocaleString("zh-CN")} 次</summary>
      <div>刀路 SHA-256</div><code>${esc(result.gcode_sha256)}</code></details>`
        : ""
    }
    <p class="tray-caption">${demo ? "案例按实际零件清单展示，线轴仅示意料色。" : thumb ? "缩略图来自工程保存时的预览。" : "工程未附本盘缩略图。"} 支撑开关与层高取自配置，实际接触面请核对刀路。</p>`;
  if (thumb) {
    const button = zone.querySelector(".tray-thumb");
    button.onclick = () => zoomImage(thumb, "第 " + pad(id) + " 盘 · " + name);
    button.querySelector("img").onerror = () => {
      if (zone.contains(button)) details(zone, { ...plate, thumb: null }, demo);
    };
  }
  zone.scrollTop = 0;
}

export async function plates(box, p, file, report) {
  const root = document.createElement("div");
  root.className = "tray";
  root.innerHTML = '<div class="tray-msg">读取料盘…</div>';
  box.replaceChildren(root);
  const controller = new AbortController();
  box.dispose = () => controller.abort();
  const read = (url) => api(url, { signal: controller.signal });
  const live = () => !controller.signal.aborted && root.parentElement === box;
  try {
    const demo = !file;
    const book = await read(demo ? "/case/plates.json" : fileURL(p, file, "plates"));
    if (!live()) return;
    const rows = normalize(book, demo ? null : fileURL(p, file, "thumb"));
    if (!rows.length) throw Error("工程中没有带盘号的布局，请在 Bambu Studio 中保存完整工程。");
    let notice = "";
    if (report || demo) {
      try {
        const data = await read(demo ? "/case/slices.json" : fileURL(p, report));
        if (!live()) return;
        notice = bindReport(data, rows, demo ? book.sha256 : file.sha256);
      } catch {
        notice = "复切记录无法读取。此处仅展示工程布局。";
      }
    }
    if (!live()) return;
    const warnings = rows.filter((row) => row.result?.warnings).length;
    const total = rows.reduce((n, r) => n + r.parts.length, 0);
    const nozzles = [book.nozzle].flat().filter(Boolean);
    const nozzle = nozzles.length ? " · " + nozzles.join(" / ") + " mm" : "";
    const machine = book.printer || "打印工程";
    const exportTitle = icon("download", 15) + " 找件表";
    root.innerHTML = `
      <div class="tray-head">
        <div title="${esc(machine + nozzle)}">${icon("print", 18)}<b>${esc(machine)}<span>${esc(nozzle)}</span></b></div>
        <span>${rows.length} 盘 · ${total} 件</span>
        ${
          demo
            ? `<button type="button" class="tray-export">${exportTitle}</button>`
            : `<a class="tray-export" href="${esc(fileURL(p, file, "bom"))}" download="${esc(file.name.replace(/\.3mf$/i, ""))}-parts.csv">${exportTitle}</a>`
        }
      </div>
      ${notice ? `<div class="tray-warning">${esc(notice)}</div>` : ""}
      <div class="tray-filter">
        <div>${icon("search", 15)}<input type="search" aria-label="查找盘号或零件" placeholder="查找盘号或零件"></div>
        ${warnings ? `<button type="button" class="tray-alert" aria-pressed="false" title="仅显示有警告的料盘">${warning} 警告 ${warnings}</button>` : ""}
      </div>
      <div class="tray-layout">
        <div class="tray-index" aria-label="选择料盘"></div>
        <div class="tray-detail" aria-live="polite"></div>
      </div>`;
    if (demo) root.querySelector(".tray-export").onclick = () => downloadCase(rows);
    const list = root.querySelector(".tray-index"),
      zone = root.querySelector(".tray-detail");
    const input = root.querySelector("input"),
      toggle = root.querySelector(".tray-alert");
    let active = rows[0],
      flagged = false;
    function select(plate) {
      active = plate;
      const buttons = Array.from(list.children);
      for (const b of buttons)
        b.setAttribute("aria-pressed", String(b.dataset.plate === String(active.id)));
      details(zone, active, demo);
      const selected = list.querySelector("[aria-pressed=true]");
      if (selected) {
        const rect = selected.getBoundingClientRect(),
          frame = list.getBoundingClientRect();
        if (rect.left < frame.left || rect.right > frame.right)
          list.scrollLeft += rect.left - frame.left;
        if (rect.top < frame.top || rect.bottom > frame.bottom)
          list.scrollTop += rect.top - frame.top;
      }
    }
    function filter() {
      const phrase = input.value.trim().toLowerCase();
      const matches = rows.filter(
        (r) => (!flagged || r.result?.warnings) && r.terms.includes(phrase),
      );
      list.innerHTML = matches
        .map(
          (r) => `<button type="button" data-plate="${r.id}">
        <small>${pad(r.id)}</small>${dot(r.slots[0]?.[1] || "#9184ae")}
        <span>${esc(r.name)}</span>${r.result?.warnings ? warning : ""}
      </button>`,
        )
        .join("");
      if (!matches.length) {
        zone.innerHTML = '<div class="tray-msg">没有匹配的料盘</div>';
        return;
      }
      Array.from(list.children).forEach((b, i) => (b.onclick = () => select(matches[i])));
      select(matches.includes(active) ? active : matches[0]);
    }
    input.oninput = filter;
    if (toggle)
      toggle.onclick = () => {
        flagged = !flagged;
        toggle.setAttribute("aria-pressed", String(flagged));
        filter();
      };
    filter();
  } catch (e) {
    if (live()) root.innerHTML = `<div class="tray-msg">${esc(e.message)}</div>`;
  }
}
