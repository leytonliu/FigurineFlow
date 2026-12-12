import { api, csv, esc, fileURL, icon, pad, pic, saveBlob } from "./ui.js";

// Delimited records may include quoted newlines, escaped quotes or a BOM.
export function rowsCSV(raw) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false;
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n") + "\n";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (ch === "," || ch === "\n")) {
      row.push(field.trim());
      field = "";
      if (ch === "\n") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else field += ch;
  }
  if (quoted || rows.length < 2) throw Error("找件表缺少有效的表头或零件行");
  return rows;
}
function parseCSV(raw) {
  const rows = rowsCSV(raw);
  const header = rows.shift().map((v) => v.toLowerCase());
  function column(...names) {
    const index = names.map((n) => header.indexOf(n)).find((i) => i >= 0);
    return (cells) => cells[index] || "";
  }
  const part = column(
    "name",
    "part",
    "part_name",
    "零件",
    "名称",
    "零件名",
    "零件名称",
    "file",
    "filename",
    "文件名",
    "零件 / 文件",
  );
  const id = column("part_id", "id", "编号", "件号", "零件编号", "对象 id");
  const plate = column("plate_id", "plate", "盘号", "盘", "料盘");
  const slotValue = column("slot", "料槽", "料槽 / 色");
  const color = column("color", "colour", "颜色");
  const slot = (cells) => slotValue(cells) || color(cells);
  const side = column("character_side", "side", "左右", "方位");
  const qty = column("quantity", "qty", "数量");
  return {
    rows: rows
      .filter(part)
      .map((cells) => [
        id(cells),
        part(cells),
        side(cells),
        plate(cells),
        slot(cells),
        qty(cells) || "1",
      ]),
    objectIds: header.includes("对象 id"),
  };
}

async function parts(p, source) {
  if (!source) return { rows: [] };
  if (source.files) {
    return { rows: source.files.map((f) => ["", f.name, "", "", "", "1"]) };
  }
  const f = source.file;
  if (/\.csv$/i.test(f.name)) {
    if (f.size > 2e6) throw Error("请改用 2 MB 以内的零件清单");
    const response = await fetch(fileURL(p, f));
    if (!response.ok) throw Error("找件表读取失败");
    return parseCSV(await response.text());
  }
  const data = await api(fileURL(p, f, "plates"));
  const rows = [],
    thumbs = [];
  for (const plate of data.plates) {
    if (plate.thumbnail)
      thumbs.push({
        key: f.key + "-" + plate.id,
        label: "第 " + pad(plate.id) + " 盘 · 摆盘图",
        url: fileURL(p, f, "thumb") + "/" + plate.id,
      });
    for (const obj of plate.objects) {
      obj.parts.forEach((name, idx) => {
        const slot = obj.part_settings[idx]?.slot || "";
        rows.push([obj.id, String(name), "", String(plate.id), slot, "1"]);
      });
    }
  }
  return { rows, thumbs, objectIds: true };
}

const cols = ["编号", "零件 / 文件", "方位", "盘号", "料槽 / 色", "数量"];
const button = (action, glyph, label, disabled = false) =>
  `<button type="button" data-do="${action}" aria-label="${label}" title="${label}" ${disabled ? "disabled" : ""}>${icon(glyph, 16)}</button>`;
const newStep = () => ({ name: "", note: "", image: "", parts: "" });

function initial(p, images) {
  const cover =
    images.find((i) => i.stage === "print") || images.find((i) => i.stage === "guide") || images[0];
  const steps = images
    .filter((i) => i.stage === "guide" && i.key !== cover?.key)
    .map((i) => ({
      ...newStep(),
      name: i.name.replace(/\.[^.]+$/, "").slice(0, 60),
      image: i.key,
    }));
  if (!steps.length)
    steps.push({
      ...newStep(),
      name: "试装与定位",
      note: "先检查贴合面是否有支撑残留。核对零件方向，无胶试装，确认就位后再决定是否固定。",
    });
  return {
    title: p.title,
    cover: cover?.key || "",
    intro: "装配前先核对零件，左右方向以角色自身为准。",
    steps,
  };
}

// Isolate the guide editor from project revisions. The PDF is attached only by the user.
export async function guide(p, stages) {
  if (document.querySelector("dialog.ff-guide")) return;
  const dialog = document.createElement("dialog");
  dialog.className = "ff-guide";
  dialog.setAttribute("aria-label", "拼装说明书排版");
  dialog.setAttribute("aria-modal", "true");
  const root = (sel) => dialog.querySelector(sel);
  const files = p.steps.flatMap((step) => step.files.map((f) => ({ ...f, stage: step.id })));
  const stageLabel = (id) => stages.find((s) => s.id === id)?.title || id;
  const photos = files
    .filter(pic)
    .map((f) => ({ ...f, label: stageLabel(f.stage) + " · " + f.name, url: fileURL(p, f) }));
  const sources = [];
  for (const [ext, preferred] of [
    [/\.3mf$/i, ["layout", "slice"]],
    [/\.csv$/i, ["guide", "split"]],
  ]) {
    const matches = files.filter((f) => ext.test(f.name)).reverse();
    matches.sort(
      (a, b) => Number(preferred.includes(b.stage)) - Number(preferred.includes(a.stage)),
    );
    for (const f of matches)
      sources.push({ key: f.key, file: f, label: stageLabel(f.stage) + " · " + f.name });
  }
  for (const step of [...p.steps].reverse()) {
    const stls = step.files.filter((f) => /\.stl$/i.test(f.name));
    if (stls.length)
      sources.push({
        key: "stl-" + step.id,
        files: stls,
        label: stageLabel(step.id) + " · " + stls.length + " 个 STL",
      });
  }

  const localKey = "figurineflow.guide.v1." + p.id;
  let draft = initial(p, photos),
    restored = false;
  try {
    const saved = JSON.parse(localStorage.getItem(localKey));
    if (
      saved &&
      typeof saved.title === "string" &&
      Array.isArray(saved.steps) &&
      saved.steps.length &&
      saved.steps.every((s) => s && typeof s.name === "string")
    ) {
      draft = saved;
      restored = true;
    }
  } catch {
    /* browser storage may be disabled */
  }
  let data = { rows: [] },
    images = photos,
    generation = 0,
    sourceError = "",
    loading = false;
  let source = sources.find((s) => s.key === draft.source) || sources[0];
  const changed = restored && draft.rev !== p.rev;
  const warn = changed ? "已沿用旧版草稿，请重核清单和配图。" : "";

  dialog.innerHTML = `
    <div class="ffg-top">
      ${icon("book", 21)}<strong>拼装说明书</strong><small data-status></small>
      <button type="button" data-do="csv">${icon("download", 16)}找件表</button>
      <button type="button" data-do="print">${icon("print", 16)}打印 / PDF</button>
      ${button("close", "close", "关闭")}
    </div>
    <div class="ffg-body">
      <div class="ffg-edit">
        <div class="ffg-section">封面与清单</div>
        <label>标题<input data-bind="title" maxlength="100" value="${esc(draft.title)}"></label>
        <label>准备事项<textarea data-bind="intro" rows="2" maxlength="180">${esc(draft.intro)}</textarea></label>
        <label>零件来源<select data-source>${sources.map((s) => `<option value="${esc(s.key)}">${esc(s.label)}</option>`).join("") || "<option>尚无零件清单</option>"}</select></label>
        <label>封面图片<select data-bind="cover"></select></label>
        <p class="ffg-notice" role="status"></p>
        <div class="ffg-section">图解顺序</div>
        <div data-steps></div>
        <button type="button" data-do="add">${icon("plus", 16)}添加步骤</button>
        <p>图片取自本项目。打印时选择 A4 纵向，关闭浏览器页眉和页脚。另存为 PDF 后，回项目登记文件。</p>
      </div>
      <div class="ffg-preview" aria-label="说明书预览"></div>
    </div>`;
  const previous = document.activeElement;
  // Non-modal top-level flow is printable across multiple pages in Chromium.
  const siblings = [...document.body.children].filter((el) => !el.inert);
  siblings.forEach((el) => (el.inert = true));
  document.body.append(dialog);
  dialog.show();
  dialog.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      dialog.close();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
      e.preventDefault();
      root('[data-do="print"]').click();
    }
  };
  dialog.onclose = () => {
    generation++;
    dialog.remove();
    siblings.forEach((el) => (el.inert = false));
    previous?.focus();
  };

  function save() {
    draft.rev = p.rev;
    draft.source = source?.key;
    try {
      localStorage.setItem(localKey, JSON.stringify(draft));
      root("[data-status]").textContent = "已存本机草稿";
    } catch {
      root("[data-status]").textContent = "草稿未保存，请在关闭前打印";
    }
  }
  function options(selected) {
    const missing = selected && !images.some((i) => i.key === selected);
    return (
      `<option value="">不使用图片</option>` +
      (missing ? `<option selected value="${esc(selected)}">图片已变更，请重选</option>` : "") +
      images
        .map(
          (i) =>
            `<option value="${esc(i.key)}" ${selected === i.key ? "selected" : ""}>${esc(i.label)}</option>`,
        )
        .join("")
    );
  }
  function editSteps() {
    root('[data-bind="cover"]').innerHTML = options(draft.cover);
    root("[data-steps]").innerHTML = draft.steps
      .map(
        (s, i) => `
      <section data-row="${i}">
        <div class="ffg-order"><b>STEP ${pad(i + 1)}</b>
          ${button("up", "prev", "上移", i === 0)}${button("down", "next", "下移", i + 1 === draft.steps.length)}
          ${button("remove", "close", "移除步骤", draft.steps.length === 1)}
        </div>
        <input data-bind="name" aria-label="步骤标题" maxlength="60" placeholder="步骤标题" value="${esc(s.name)}">
        <input data-bind="parts" aria-label="关联零件" maxlength="80" placeholder="关联零件或编号" value="${esc(s.parts)}">
        <select data-bind="image" aria-label="选择步骤配图">${options(s.image)}</select>
        <textarea data-bind="note" aria-label="步骤说明" rows="3" maxlength="360" placeholder="说明装配方向、先后和注意事项">${esc(s.note)}</textarea>
      </section>`,
      )
      .join("");
  }

  function headings() {
    return data.objectIds ? ["对象 ID", ...cols.slice(1)] : cols;
  }
  function preview() {
    const sheets = [];
    const photo = (key) => {
      const img = images.find((i) => i.key === key);
      return img ? `<img src="${esc(img.url)}" alt="${esc(img.label)}">` : "";
    };
    const title = draft.title.trim() || p.title;
    const count = data.rows.length;
    sheets.push(`<div class="ffg-folio">ASSEMBLY GUIDE</div>
      <h1 class="${title.length > 36 ? "ffg-compact" : ""}">${esc(title)}</h1>
      <h2>拼装指南</h2>
      ${photo(draft.cover)}
      <div class="ffg-keyline">目标高度 ${esc(p.height)} mm　·　${draft.steps.length} 个步骤${count ? "　·　" + count + " 条清单记录" : ""}</div>
      <p>${esc(draft.intro)}</p>`);
    const header = headings();
    for (let i = 0; i < count; i += 13) {
      const rows = data.rows.slice(i, i + 13);
      sheets.push(`<div class="ffg-folio">PARTS INDEX　/　${pad(i + 1)} – ${pad(i + rows.length)}</div>
        <h2>零件清单</h2>
        <p class="ffg-sub">${esc(source.label)}${data.objectIds ? "　·　按实例展开，同一对象可能含多个零件。" : ""}</p>
        <table><thead><tr>${header.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell || "—")}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
    }
    draft.steps.forEach((s, i) => {
      sheets.push(`<div class="ffg-folio" data-step="${i}">STEP ${pad(i + 1)}　/　${pad(draft.steps.length)}</div>
        <h2>${esc(s.name || "装配步骤 " + (i + 1))}</h2>
        ${s.parts ? `<div class="ffg-keyline">${esc(s.parts)}</div>` : ""}
        ${photo(s.image)}
        <p>${esc(s.note)}</p>`);
    });
    root(".ffg-preview").innerHTML = sheets
      .map(
        (content, i) => `
      <article class="ffg-page">
        <div class="ffg-paper">${content}
          <div class="ffg-base"><span>FigurineFlow　/　r${p.rev}</span><b>${pad(i + 1)}　/　${pad(sheets.length)}</b></div>
        </div>
      </article>`,
      )
      .join("");
    const lost = [draft.cover, ...draft.steps.map((s) => s.image)].some(
      (key) => key && !images.some((img) => img.key === key),
    );
    root(".ffg-notice").textContent = [
      warn,
      loading ? "正在读取找件表…" : sourceError,
      lost ? "配图已变化，请重新选择。" : "",
      !images.length ? "可在当前阶段上传成品或分解图，再回到这里排版。" : "",
    ]
      .filter(Boolean)
      .join(" ");
    root('[data-do="csv"]').disabled = !count || loading;
    root('[data-do="print"]').disabled = loading || lost;
  }
  async function loadParts() {
    const seq = ++generation;
    loading = true;
    preview();
    let next = { rows: [] },
      error = "";
    try {
      next = await parts(p, source);
      if (!next.rows.length)
        error = source ? "未识别到零件，请选择其他来源。" : "未找到零件，本次仅排版封面和步骤。";
    } catch (e) {
      error = e.message;
    }
    if (seq !== generation) return;
    loading = false;
    sourceError = error;
    data = next;
    images = [...photos, ...(data.thumbs || [])];
    editSteps();
    preview();
  }

  root("[data-source]").value = source?.key || "";
  root("[data-source]").onchange = (e) => {
    source = sources.find((s) => s.key === e.target.value);
    save();
    loadParts();
  };
  function showStep(index) {
    const sheet = root(`[data-step="${index}"]`)?.closest(".ffg-page");
    if (sheet) sheet.scrollIntoView({ block: "start" });
  }
  dialog.oninput = (e) => {
    const field = e.target.dataset.bind;
    if (!field) return;
    const row = e.target.closest("[data-row]");
    const target = row ? draft.steps[Number(row.dataset.row)] : draft;
    target[field] = e.target.value;
    save();
    preview();
    if (row) showStep(row.dataset.row);
    else root(".ffg-preview").scrollTop = 0;
  };
  dialog.onclick = async (e) => {
    const btn = e.target.closest("[data-do]");
    if (!btn || btn.disabled) return;
    const op = btn.dataset.do;
    if (op === "close") {
      dialog.close();
      return;
    }
    if (op === "csv") {
      saveBlob(
        csv([headings(), ...data.rows]),
        "parts-r" + p.rev + ".csv",
        "text/csv;charset=utf-8",
      );
      return;
    }
    if (op === "print") {
      try {
        await document.fonts.ready;
        await Promise.all([...dialog.querySelectorAll("img")].map((img) => img.decode()));
      } catch {
        root(".ffg-notice").textContent = "有图片加载失败，请重新选择配图。";
        return;
      }
      if (dialog.open) window.print();
      return;
    }
    const row = btn.closest("[data-row]");
    let idx = row ? Number(row.dataset.row) : draft.steps.length;
    if (op === "add") draft.steps.push(newStep());
    if (op === "remove") draft.steps.splice(idx, 1);
    if (op === "up" || op === "down") {
      const shift = op === "up" ? -1 : 1;
      const [step] = draft.steps.splice(idx, 1);
      idx += shift;
      draft.steps.splice(idx, 0, step);
    }
    save();
    editSteps();
    preview();
    idx = Math.min(idx, draft.steps.length - 1);
    root(`[data-row="${idx}"] [data-bind="name"]`)?.focus();
    showStep(idx);
  };
  root("[data-status]").textContent = restored ? "已载入本机草稿" : "A4 纵向";
  editSteps();
  await loadParts();
}
