import { modal, esc, btn, fileURL, csv, saveBlob, pad, toast } from "./ui.js";
import { rowsCSV } from "./guide.js";
import { palette } from "./view.js";
const name = "flow-parts.csv";
const columns = [
  "part_id",
  "name",
  "character_side",
  "color",
  "parent_id",
  "assembly_axis",
  "assembly_file",
  "plate_id",
  "object_id",
  "instance_id",
  "slot",
  "notes",
  "sha256",
];
const splitStep = (p) => p.steps.find((s) => s.id === "split") || p.steps[2];
export const pieces = (p) => (splitStep(p)?.files || []).filter((f) => /\.stl$/i.test(f.name));
export async function materialise(p) {
  const stls = pieces(p),
    source = (splitStep(p)?.files || []).find((f) => f.name === name);
  if (!stls.length) return;
  let records = [];
  if (source) {
    try {
      if (source.size > 2000000) throw Error();
      const res = await fetch(fileURL(p, source));
      const [header, ...rows] = rowsCSV(await res.text());
      if (!res.ok || header.join() !== columns.join()) throw Error();
      records = rows.map((row) => Object.fromEntries(columns.map((key, n) => [key, row[n] || ""])));
    } catch {
      toast("分色表无法读取，预览使用示意色");
    }
  }
  const used = new Set(records.map((r) => r.part_id));
  for (const [i, f] of stls.entries()) {
    const found = records.find((r) => r.sha256 === f.sha256 && r.assembly_file === f.name);
    if (found)
      for (const k of ["assembly_axis", "notes", "name", "part_id", "parent_id", "character_side"])
        found[k] = found[k].replace(/^'(?=[=+@-])/, "");
    let next = i + 1;
    while (used.has("P" + pad(next))) next++;
    const part = found || {
      name: f.name.slice(0, -4),
      part_id: "P" + pad(next),
      color: "#" + palette[i % palette.length],
      assembly_file: f.name,
      sha256: f.sha256,
    };
    if (!/^#[0-9a-f]{6}$/i.test(part.color)) part.color = "#999999";
    used.add(part.part_id);
    Object.defineProperties(f, {
      tint: { value: part.color, configurable: true },
      part: { value: part, configurable: true },
    });
  }
}
export function parts(p, upload) {
  const files = pieces(p);
  const d = modal(
    "分色与件号",
    `<p>每行对应一个装配坐标 STL。初始色仅作预览，登记后用于拼装着色与分盘草案。原始网格和打印工程保持不变。</p>
 <form id="partForm"><div class="part-grid">${files
   .map((f) => {
     const part = f.part;
     const edit = (k, title, limit = 80) =>
       `<label>${title}<input name="${k}" maxlength="${limit}" value="${esc(part[k])}" ${k === "name" || k === "part_id" ? "required" : ""}></label>`;
     return `<fieldset><small>${esc(f.name)}</small><div class="part-row"><label>料色<input type="color" name="color" value="${part.color}"></label>${edit("part_id", "件号", 16)}${edit("name", "名称")}${edit("character_side", "角色左右", 10)}</div>
 <details><summary>配对与方向</summary><div class="columns">${edit("parent_id", "配对件号", 16)}${edit("assembly_axis", "装入方向")}</div>${edit("notes", "装配备注", 180)}</details></fieldset>`;
   })
   .join("")}</div>
 <footer>${btn("partExport", "download", "下载 CSV", "secondary")}<button class="primary">登记分色表</button></footer></form>`,
    "wide-dialog",
  );
  const form = d.querySelector("form");
  function output() {
    const used = new Set();
    const rows = [...form.querySelectorAll("fieldset")].map((el, i) => {
      const part = { ...files[i].part };
      for (const input of el.querySelectorAll("input")) part[input.name] = input.value.trim();
      if (!part.name || !part.part_id || used.has(part.part_id))
        throw Error("请补齐名称并使用唯一件号");
      used.add(part.part_id);
      return columns.map((key) => part[key] || "");
    });
    return csv([columns, ...rows]);
  }
  d.querySelector("#partExport").onclick = () => {
    try {
      saveBlob(output(), name, "text/csv");
    } catch (e) {
      toast(e.message);
    }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const file = new File([output()], name, { type: "text/csv" });
    d.close();
    await upload([file]);
  };
}
