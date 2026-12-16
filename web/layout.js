import { esc, icon, pad, saveBlob } from "./ui.js";

// Each entry maps world coordinates to the bed's X, Y, Z axes. Determinant +1.
const directions = {
  "-Z": [1, 2, 3],
  "+Z": [1, -2, -3],
  "-Y": [1, -3, 2],
  "+Y": [1, 3, -2],
  "-X": [-3, 2, 1],
  "+X": [3, 2, -1],
};
const ink = (c) => (/^#[a-f0-9]{6}$/i.test(c) ? c.toUpperCase() : "");
const mm = (n) => n / 1000;
const placeholders = ["床宽", "床深", "件距", "边距"];
const colorOf = (part) => part.color || "未分色";

function project(part) {
  const [a, b, c] = directions[part.down];
  const axes = part.turn ? [-b, a, c] : [a, b, c];
  const [lo, hi] = part.file.stats.bounds;
  const intervals = axes.map((k) => (k > 0 ? [lo[k - 1], hi[k - 1]] : [-hi[-1 - k], -lo[-1 - k]]));
  // Round the outer envelope up to microns. Keep the unrounded origin for the transform.
  const [w, d, h] = intervals.map(([l, r]) => Math.ceil((r - l) * 1000));
  return { ...part, axes, intervals, w, d, h };
}

function arrange(parts, [width, depth, gap, margin]) {
  const W = width - 2 * margin,
    D = depth - 2 * margin;
  const plates = [],
    over = [];
  // First fit decreasing height, one set of shelves per material. Only rotate on request.
  for (const part of parts.map(project).sort((a, b) => b.d - a.d || b.w - a.w)) {
    if (!(part.w > 0 && part.d > 0 && part.h > 0 && part.w <= W && part.d <= D)) {
      over.push(part);
      continue;
    }
    const group = plates.filter((plate) => plate.color === part.color);
    let plate = group.find((p) => p.rows.some((r) => r.d >= part.d && r.end + gap + part.w <= W));
    let row = plate?.rows.find((r) => r.d >= part.d && r.end + gap + part.w <= W);
    if (!row) {
      plate = group.find((p) => p.end + gap + part.d <= D);
      if (!plate) {
        plate = { id: plates.length + 1, color: part.color, rows: [], end: -gap, parts: [] };
        plates.push(plate);
      }
      row = { end: -gap, y: plate.end + gap, d: part.d, items: [] };
      plate.end = row.y + part.d;
      plate.rows.push(row);
    }
    part.x = row.end + gap;
    row.end = part.x + part.w;
    row.items.push(part);
    plate.parts.push(part);
  }
  for (const plate of plates) {
    for (const row of plate.rows) {
      for (const part of row.items) {
        part.x += Math.floor((width - row.end) / 2);
        part.y = row.y + Math.floor((depth - plate.end + row.d - part.d) / 2);
      }
    }
  }
  return { plates, over };
}

function candidateCSV(plates, bed) {
  const rows = [
    [
      "plate",
      "id",
      "part",
      "color",
      "axis_down",
      "turn_z_deg",
      "footprint_w_mm",
      "footprint_d_mm",
      "height_mm",
      "center_x_mm",
      "center_y_mm",
      "bed_w_mm",
      "bed_d_mm",
      "clearance_mm",
      "margin_mm",
      "assembly_to_bed_3x4",
      "source_sha256",
      "part_id",
    ],
  ];
  const text = (value) => (/^\s*[=+@-]/.test(value) ? "'" + value : value);
  for (const plate of plates)
    for (const part of plate.parts) {
      const center = [mm(part.x + part.w / 2), mm(part.y + part.d / 2)];
      // XYZ translation places the actual box on Z=0, centered within the rounded footprint.
      const matrix = part.axes.map((axis, i) => {
        const [lo, hi] = part.intervals[i];
        const row = [0, 0, 0, i === 2 ? -lo : center[i] - (lo + hi) / 2];
        row[Math.abs(axis) - 1] = Math.sign(axis);
        return row;
      });
      rows.push([
        plate.id,
        part.id,
        text(part.file.name),
        colorOf(part),
        part.down[1] + part.down[0],
        part.turn ? 90 : 0,
        mm(part.w),
        mm(part.d),
        mm(part.h),
        ...center,
        ...bed.map(mm),
        JSON.stringify(matrix),
        part.file.sha256,
        text(part.file.part?.part_id || part.id),
      ]);
    }
  return (
    "\ufeff" +
    rows
      .map((row) => row.map((v) => '"' + String(v ?? "").replaceAll('"', '""') + '"').join(","))
      .join("\r\n")
  );
}

function diagram(plate, [W, D, , margin]) {
  const grid = 10000 * Math.max(1, Math.ceil(Math.max(W, D) / 1000000));
  return `<svg viewBox="0 0 ${W} ${D}" role="img" aria-label="候选第 ${plate.id} 盘，矩形为零件投影外框">
    <defs><pattern id="lt-bed-grid" width="${grid}" height="${grid}" patternUnits="userSpaceOnUse">
    <path d="M0 ${grid}V0H${grid}" fill="none" stroke="currentColor" opacity=".13" stroke-width="${grid * 0.05}"/></pattern></defs>
    <rect width="100%" height="100%" fill="url(#lt-bed-grid)"/>
    <rect class="bp-limit" x="${margin}" y="${margin}" width="${W - 2 * margin}" height="${D - 2 * margin}"/>
    ${plate.parts
      .map((part) => {
        const x = part.x + part.w / 2,
          y = D - part.y - part.d / 2;
        const font = Math.min(Math.min(W, D) * 0.066, part.w / pad(part.id).length, part.d * 0.7);
        return `<g><title>${esc(part.file.name)} · ${mm(part.w)} × ${mm(part.d)} mm</title>
        <rect x="${part.x}" y="${D - part.y - part.d}" width="${part.w}" height="${part.d}"
          fill="${part.color || "var(--accent)"}" fill-opacity=".45"/>
        <text x="${x}" y="${y}" font-size="${font}">${pad(part.id)}</text></g>`;
      })
      .join("")}</svg>`;
}

function planner({ p, fields, change, upload }, files, manual) {
  const dialog = document.createElement("dialog");
  dialog.className = "bed-plan";
  const setting = "候选件序 / 朝下轴 / 转角 / 色值";
  const saved = (fields[setting] || "").split("\n");
  const parts = files.map((file, i) => {
    const [id, down, turn, color] = saved[i]?.split(" ") || [];
    if (id === pad(i + 1) && Object.hasOwn(directions, down))
      return { id: i + 1, file, down, turn: turn === "90°", color: ink(color) };
    return { id: i + 1, file, down: "-Z", turn: false, color: ink(file.tint) };
  });
  const title = manual ? "手摆工程的备选方案" : "STL 候选摆盘";
  dialog.setAttribute("aria-label", title);
  dialog.innerHTML = `<div class="dialog-top"><h2>${title}</h2>
    <button class="square push" aria-label="关闭">${icon("close")}</button></div>
    <p>仅按外框估算分盘，保留装配坐标，不改 STL 或 3MF。支撑、裙边、擦料塔、限高与禁区请在 Studio 复核。</p>
    <div class="bp-options">${placeholders
      .map(
        (label, i) =>
          `<label>${label} mm<input type="number" min="${i < 2 ? 0.001 : 0}" step=".001" max="10000" required
      value="${esc(fields["候选" + label + " (mm)"] ?? [256, 256, 6, 6][i])}"></label>`,
      )
      .join("")}</div>
    <div class="bp-main"><div>
      <div class="flex"><strong></strong><small class="push" aria-live="polite"></small></div>
      <div class="bp-bed"></div>
      <div class="bp-nav"><button aria-label="上一盘">${icon("prev")}</button>
        <select aria-label="查看候选盘"></select><button aria-label="下一盘">${icon("next")}</button></div>
      <small>左下角为原点。未分色件暂归一组，可点色块换色。颜色仅供试排，请核对实际耗材。</small>
    </div>
    <section><div class="bp-cols"><span>零件 / 投影宽 × 深</span><span>朝下轴</span><span>转 90°</span></div>
      <div class="bp-list">${parts
        .map(
          (part) => `<div class="bp-item">
        <div class="bp-name"><input type="color" aria-label="${part.id} 号颜色" value="${part.color || "#999999"}">
        <div><span title="${esc(part.file.name)}">${pad(part.id)}　${esc(part.file.name)}</span><small></small></div></div>
        <select aria-label="${part.id} 号朝下轴">${Object.keys(directions)
          .map((axis) => `<option>${axis}</option>`)
          .join("")}</select>
        <input type="checkbox" aria-label="${part.id} 号绕床面 Z 轴转 90 度"></div>`,
        )
        .join("")}</div>
    </section></div>
    <div class="bp-message" role="alert"></div>
    <footer><button class="secondary">${icon("download", 16)}下载 CSV</button>
    <button class="primary">${icon("upload", 16)}登记候选表</button></footer>`;
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.querySelector(".square").onclick = () => dialog.close();
  const options = [...dialog.querySelectorAll(".bp-options input")];
  const items = [...dialog.querySelectorAll(".bp-item")];
  const bedView = dialog.querySelector(".bp-bed");
  const nav = dialog.querySelector(".bp-nav select");
  const [prev, next] = dialog.querySelectorAll(".bp-nav button");
  const [download, add] = dialog.querySelectorAll("footer button");
  const error = dialog.querySelector("[role=alert]");
  let bed,
    plan,
    page = 0;

  function view() {
    const { plates, over } = plan;
    page = Math.max(0, Math.min(page, plates.length - 1));
    const plate = plates[page];
    dialog.querySelector("strong").textContent = plate
      ? `候选 ${pad(plate.id)} / ${pad(plates.length)}`
      : "暂无可排件";
    dialog.querySelector(".bp-main .push").textContent = plate
      ? colorOf(plate) + " · " + plate.parts.length + " 件"
      : "";
    bedView.innerHTML = plate ? diagram(plate, bed) : "请检查尺寸";
    nav.selectedIndex = page;
    prev.disabled = page === 0;
    next.disabled = page >= plates.length - 1;
    nav.disabled = !plates.length;
    const map = new Map(plates.flatMap((g) => g.parts.map((part) => [part.id, g.id])));
    for (const [i, item] of items.entries()) {
      const n = map.get(i + 1);
      item.classList.toggle("bp-current", n === plate?.id && Boolean(n));
      item.classList.toggle("bp-large", !n && Boolean(over.length));
      const { w, d } = project(parts[i]);
      item.querySelector("small").textContent =
        `${mm(w)} × ${mm(d)} mm　${n ? "盘 " + pad(n) : over.length ? "超界" : "待排"}`;
    }
  }

  function update(chosen) {
    if (chosen) {
      const list = parts
        .map((q) => [pad(q.id), q.down, q.turn ? "90°" : "0°", q.color || "未知"].join(" "))
        .join("\n");
      if (list.length <= 2000) {
        fields[setting] = list;
        change();
      }
    }
    bed = options.map((el) => Math.round(el.valueAsNumber * 1000));
    const [w, d, , m] = bed;
    const valid = options.every((el) => el.validity.valid) && Math.min(w, d) > 2 * m;
    plan = valid ? arrange(parts, bed) : { plates: [], over: [] };
    if (chosen)
      page = plan.plates.findIndex((plate) => plate.parts.some((x) => x.id === chosen.id));
    nav.innerHTML = plan.plates
      .map((g) => `<option>${pad(g.id)} · ${colorOf(g)}</option>`)
      .join("");
    error.textContent = !valid
      ? "请核对床面尺寸和边距，最多保留三位小数。"
      : plan.over.length
        ? `${plan.over.length} 件超界或尺寸为零。调整朝向或床面后再导出。`
        : "";
    download.disabled = add.disabled = !valid || plan.over.length > 0;
    view();
  }

  options.forEach(
    (el, i) =>
      (el.oninput = () => {
        if (el.validity.valid) {
          fields["候选" + placeholders[i] + " (mm)"] = el.value;
          change();
        }
        update();
      }),
  );
  items.forEach((item, i) => {
    const part = parts[i];
    item.querySelector("select").value = part.down;
    item.querySelector("input[type=checkbox]").checked = part.turn;
    item.querySelector("select").onchange = (e) => {
      part.down = e.target.value;
      update(part);
    };
    item.querySelector("input[type=checkbox]").onchange = (e) => {
      part.turn = e.target.checked;
      update(part);
    };
    item.querySelector("input[type=color]").oninput = (e) => {
      part.color = ink(e.target.value);
      update(part);
    };
  });
  prev.onclick = () => {
    page--;
    view();
  };
  next.onclick = () => {
    page++;
    view();
  };
  nav.onchange = () => {
    page = nav.selectedIndex;
    view();
  };
  const name = `candidate-plates-r${p.rev}.csv`,
    type = "text/csv;charset=utf-8";
  download.onclick = () => saveBlob(candidateCSV(plan.plates, bed), name, type);
  add.onclick = async () => {
    add.disabled = true;
    try {
      await upload([new File([candidateCSV(plan.plates, bed)], name, { type })]);
      dialog.close();
    } catch (e) {
      error.textContent = e.message || "登记失败，请重试";
      add.disabled = false;
    }
  };
  update();
  dialog.showModal();
}

export function layout(node, options) {
  const { p, index } = options;
  if (p.steps[index]?.id !== "layout" || p.index !== index || p.archived) return;
  const split = p.steps.find((s) => s.id === "split");
  const parts = (split?.files || []).filter((f) => /\.stl$/i.test(f.name) && f.stats?.bounds);
  if (!parts.length) return;
  const manual = p.steps[index].files.some((f) => /\.3mf$/i.test(f.name));
  const open = document.createElement("button");
  open.type = "button";
  open.className = "secondary wide bp-open";
  open.innerHTML =
    icon("layers", 16) + (manual ? "试排备选方案" : "按分色试排") + " · " + parts.length + " 件";
  open.onclick = () => planner(options, parts, manual);
  node.append(open);
}
