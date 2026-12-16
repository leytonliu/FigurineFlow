import { $, esc, icon, btn, pad, fileURL, mesh, pic, zoomImage } from "./ui.js";
import { maxFaces, viewer } from "./view.js";
export function reset(box) {
  box.dispose?.();
  box.dispose = null;
  delete box.snapshot;
  box.className = "surface";
  box.replaceChildren();
}
export function renderModel(box, p, models) {
  reset(box);
  if (
    models.reduce((n, f) => n + (f.stats?.triangles || 0), 0) > maxFaces ||
    models.some((f) => f.size > 40 * 1024 * 1024)
  ) {
    box.innerHTML = '<div class="empty">模型较大，请在文件栏选择单件，或使用 Blender 查看。</div>';
    return;
  }
  viewer(
    box,
    models.map((f) => ({ ...f, tint: f.tint, url: f.url || fileURL(p, f) })),
  ).catch((e) => {
    if (
      box.isConnected &&
      !box.querySelector(".v-tools") &&
      box.querySelector("canvas[aria-label]")
    )
      box.textContent = e.message;
  });
}
export function compareModel(box, p, refs, models) {
  reset(box);
  box.className = "surface split-check";
  let idx = 0;
  box.innerHTML = `<div class="ref-pane">
 <div class="ref-bar"><span>原图参考</span>${refs.length > 1 ? `<select aria-label="切换参考图">${refs.map((f, n) => `<option value="${n}">${esc(f.name)}</option>`).join("")}</select>` : ""}</div>
 <div class="ref-stage"><img alt="原图参考" src="${fileURL(p, refs[0])}"></div>
 </div><div class="model-pane surface"></div>`;
  const img = box.querySelector(".ref-stage img");
  const modelPane = box.querySelector(".model-pane");
  img.onclick = () => zoomImage(fileURL(p, refs[idx]), refs[idx].name);
  const sel = box.querySelector(".ref-bar select");
  if (sel)
    sel.onchange = () => {
      idx = +sel.value;
      img.src = fileURL(p, refs[idx]);
    };
  renderModel(modelPane, p, models);
  box.dispose = () => modelPane.dispose?.();
  Object.defineProperty(box, "snapshot", {
    configurable: true,
    get: () => modelPane.snapshot,
  });
}
export function comparePhoto(box, p, refs, views, focus, change, editable) {
  reset(box);
  let rIdx = 0,
    vIdx = views.length > 1 ? -1 : 0;
  const countMarks = (file) => {
    const key = file.name.slice(0, 160) + " · 坐标 ";
    return focus.filter((s) => s.startsWith(key)).length;
  };
  let innerDispose = null;
  function render() {
    innerDispose?.();
    innerDispose = null;
    if (vIdx < 0) {
      box.className = "surface mv-overview";
      box.innerHTML = `<div class="ref-pane mv-ref">
 <div class="ref-bar"><span>原图</span>${refs.length > 1 ? `<select data-ref aria-label="切换原图">${refs.map((f, n) => `<option value="${n}" ${n === rIdx ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select>` : ""}</div>
 <div class="ref-stage"><img alt="原图" src="${fileURL(p, refs[rIdx])}"></div>
 </div><div class="mv-grid-pane">
 <div class="ref-bar"><span>多视图总览（共 ${views.length} 张）</span><small class="push">点击任意视图放大对照</small></div>
 <div class="mv-grid">${views
   .map((f, n) => {
     const marks = countMarks(f);
     return `<button type="button" class="mv-card ${marks ? "has-mark" : ""}" data-pick="${n}">
  <img src="${fileURL(p, f)}" alt="${esc(f.name)}">
  <span class="mv-cap"><b>${esc(f.name)}</b>${marks ? `<em class="mv-badge">${marks} 处标记</em>` : ""}</span>
 </button>`;
   })
   .join("")}</div></div>`;
      box.querySelector(".ref-stage img").onclick = () =>
        zoomImage(fileURL(p, refs[rIdx]), refs[rIdx].name);
      const rSel = box.querySelector("[data-ref]");
      if (rSel)
        rSel.onchange = () => {
          rIdx = +rSel.value;
          box.querySelector(".ref-stage img").src = fileURL(p, refs[rIdx]);
        };
      box.querySelectorAll("[data-pick]").forEach(
        (b) =>
          (b.onclick = () => {
            vIdx = +b.dataset.pick;
            render();
          }),
      );
      return;
    }
    box.className = "surface split-check";
    box.innerHTML = `<div class="ref-pane">
 <div class="ref-bar"><span>原图</span>${refs.length > 1 ? `<select data-ref aria-label="切换原图">${refs.map((f, n) => `<option value="${n}" ${n === rIdx ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select>` : ""}</div>
 <div class="ref-stage"><img alt="原图" src="${fileURL(p, refs[rIdx])}"></div>
 </div><div class="ref-pane">
 <div class="ref-bar">${views.length > 1 ? `<button type="button" class="subtle mv-back" data-back>${icon("prev", 14)}全部视图</button>` : "<span>生成视图</span>"}${views.length > 1 ? `<select data-view aria-label="切换生成视图">${views.map((f, n) => `<option value="${n}" ${n === vIdx ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select>` : ""}</div>
 <div class="model-pane surface"></div>
 </div>`;
    const refImg = box.querySelector(".ref-stage img");
    const right = box.querySelector(".model-pane");
    refImg.onclick = () => zoomImage(fileURL(p, refs[rIdx]), refs[rIdx].name);
    const rSel = box.querySelector("[data-ref]");
    if (rSel)
      rSel.onchange = () => {
        rIdx = +rSel.value;
        refImg.src = fileURL(p, refs[rIdx]);
      };
    const backBtn = box.querySelector("[data-back]");
    if (backBtn)
      backBtn.onclick = () => {
        vIdx = -1;
        render();
      };
    const vSel = box.querySelector("[data-view]");
    if (vSel)
      vSel.onchange = () => {
        vIdx = +vSel.value;
        render();
      };
    const file = views[vIdx];
    photo(right, fileURL(p, file), file.name);
    innerDispose = () => right.dispose?.();
  }
  render();
  box.dispose = () => innerDispose?.();
}
// A low-frequency field of projected light ribbons. Draw only when the stage is visible.
function atmosphere(canvas) {
  const ctx = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let id,
    last = 0;
  const w = 1140,
    h = 800;
  canvas.width = w;
  canvas.height = h;
  function draw(t) {
    if (!still) id = requestAnimationFrame(draw);
    if (last && t - last < 70) return;
    last = t;
    ctx.clearRect(0, 0, w, h);
    const time = t / 5700;
    for (let n = 0; n < 3; n++) {
      const a = ctx.createLinearGradient(0, 0, w, 0);
      ["#5269fe", "#9761fa", "#c771fd", "#ff72cd"].forEach((c, i) => a.addColorStop(i / 3, c));
      ctx.strokeStyle = a;
      for (let i = 0; i < 100; i++) {
        const k = i / 100;
        ctx.beginPath();
        const pulse = Math.sin(time + n + 0.3 * k) * 26;
        ctx.moveTo(-40, 235 + n * 67 + 190 * k + pulse);
        ctx.bezierCurveTo(
          205 + 100 * k,
          170 + n * 66 + pulse * 3,
          340,
          630 + 100 * k - pulse,
          w * 0.58,
          405 + k * 105 - pulse * 1.6,
        );
        ctx.bezierCurveTo(
          900,
          265 - 220 * k - pulse,
          1020,
          205 + n * 82 + pulse,
          1200,
          146 + n * 88 + k * 190 - pulse,
        );
        ctx.globalAlpha = (0.19 * Math.pow(1 - k, 5) + 0.05 * (1 - k)) * (n === 1 ? 1 : 0.65);
        ctx.lineWidth = i === 0 ? 1.3 : 0.82;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  draw(performance.now());
  return () => cancelAnimationFrame(id);
}
export function turntable(box) {
  reset(box);
  box.classList.add("turn");
  box.innerHTML = `<canvas class="aurora"></canvas><div class="floor"></div><div class="dust"></div>
 <div class="platform"><div class="ticks"></div></div>
 <div id="turnDrag" tabindex="0" role="slider" aria-label="拖动旋转手办" aria-valuemin="0" aria-valuemax="350">
 <img id="figure" draggable="false" alt="A1 版装配多角度渲染"></div>
 <span class="view-angle">${icon("spin", 17)}<span id="degrees"></span></span>
 <div class="turn-controls">${btn("spinLeft", "prev", "向左旋转")}<button id="forward">正面</button>${btn("spinRight", "next", "向右旋转")}<i></i>${btn("smaller", "minus", "缩小")}${btn("larger", "plus", "放大")}${btn("spinReset", "reset", "复位")}</div>`;
  const el = $("turnDrag"),
    figure = $("figure");
  const stop = atmosphere(box.querySelector("canvas"));
  let frame = 34,
    zoom = 1,
    drag,
    cache = [];
  const src = (i) => "/spin/" + pad(i) + ".webp";
  function draw(n) {
    frame = ((n % 36) + 36) % 36;
    figure.src = src(frame);
    el.setAttribute("aria-valuenow", frame * 10);
    $("degrees").textContent = frame * 10 + "°";
    figure.style.transform = "scale(" + zoom + ")";
    for (let d of [-1, 1, -2, 2]) {
      let i = (frame + d + 36) % 36;
      if (!cache[i]) {
        cache[i] = new Image();
        cache[i].src = src(i);
      }
    }
  }
  function scale(incr) {
    zoom = Math.max(0.65, Math.min(2.3, zoom + incr));
    draw(frame);
  }
  $("spinLeft").onclick = () => draw(frame - 1);
  $("spinRight").onclick = () => draw(frame + 1);
  $("forward").onclick = () => draw(0);
  $("spinReset").onclick = () => {
    zoom = 1;
    draw(34);
  };
  $("smaller").onclick = () => scale(-0.15);
  $("larger").onclick = () => scale(0.15);
  el.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      draw(frame + (e.key === "ArrowLeft" ? -1 : 1));
    }
  };
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId);
    drag = [e.clientX, frame];
  };
  el.onpointermove = (e) => {
    if (drag && el.hasPointerCapture(e.pointerId))
      draw(drag[1] + Math.round((e.clientX - drag[0]) / Math.max(8, el.clientWidth / 41)));
  };
  el.onpointerup = el.onpointercancel = () => (drag = null);
  el.onwheel = (e) => {
    if (e.ctrlKey || innerWidth < 850) return;
    e.preventDefault();
    scale(-Math.sign(e.deltaY) * 0.08);
  };
  draw(frame);
  box.dispose = () => {
    stop();
    cache = [];
  };
}
export function photo(box, url, title) {
  reset(box);
  box.innerHTML = `<img class="single" src="${url}" alt="${esc(title)}">${btn("enlarge", "expand", "放大", "square floating")}`;
  box.firstChild.onclick = $("enlarge").onclick = () => zoomImage(url, title);
}
export function compare(box, p, photos) {
  reset(box);
  const opts = photos.map((f, i) => `<option value="${i}">${esc(f.name)}</option>`).join("");
  box.innerHTML = `<div class="pair"><img alt="右侧"><img alt="左侧"><i></i></div><div class="pair-controls"><select aria-label="左图">${opts}</select><input type="range" aria-label="对照分界"><select aria-label="右图">${opts}</select></div>`;
  const [l, r] = box.querySelectorAll("select"),
    [a, b] = box.querySelectorAll("img");
  r.value = String(photos[0].name.startsWith("修改前 · ") ? 1 : photos.length - 1);
  const update = () => {
    a.src = fileURL(p, photos[r.value]);
    b.src = fileURL(p, photos[l.value]);
  };
  l.onchange = r.onchange = update;
  box.querySelector("input").oninput = (e) =>
    box.firstChild.style.setProperty("--divider", e.target.value + "%");
  update();
}
export function mark(box, p, file, focus, changed) {
  reset(box);
  box.innerHTML = `<div class="markup"><img draggable="false" alt="点击标记" src="${fileURL(p, file)}"></div>
 <div class="mark-tip">${icon("pin", 16)} 点击图片标记位置，再点标记移除</div>`;
  const panel = box.firstChild,
    img = panel.firstChild;
  const key = file.name.slice(0, 160) + " · 坐标 ";
  function refresh() {
    panel.querySelectorAll("button").forEach((b) => b.remove());
    focus
      .filter((s) => s.startsWith(key))
      .forEach((f, i) => {
        const [x, y] = f.slice(key.length).split(",").map(parseFloat);
        if (!Number.isFinite(x + y)) return;
        const b = document.createElement("button");
        b.textContent = i + 1;
        b.title = "移除 " + f;
        b.style.left = x + "%";
        b.style.top = y + "%";
        b.onclick = () => {
          focus.splice(focus.indexOf(f), 1);
          refresh();
          changed();
        };
        panel.append(b);
      });
  }
  const size = () => {
    if (!img.naturalWidth) return;
    const k = Math.min(
      (box.clientWidth - 36) / img.naturalWidth,
      (box.clientHeight - 72) / img.naturalHeight,
    );
    panel.style.width = img.naturalWidth * k + "px";
    panel.style.height = img.naturalHeight * k + "px";
  };
  const observer = new ResizeObserver(size);
  observer.observe(box);
  box.dispose = () => observer.disconnect();
  img.onload = size;
  size();
  img.onclick = (e) => {
    const r = img.getBoundingClientRect();
    const tag =
      key +
      (((e.clientX - r.x) * 100) / r.width).toFixed(1) +
      "%," +
      (((e.clientY - r.y) * 100) / r.height).toFixed(1) +
      "%";
    if (!focus.includes(tag)) focus.push(tag);
    refresh();
    changed();
  };
  refresh();
}
export function grid(box, p, photos) {
  reset(box);
  box.innerHTML = `<div class="photo-grid">${photos.map((f, i) => `<button data-photo="${i}"><img src="${fileURL(p, f)}" alt=""><span>${esc(f.name)}</span></button>`).join("")}</div>`;
  box.querySelectorAll("button").forEach(
    (b) =>
      (b.onclick = () => {
        const f = photos[b.dataset.photo];
        zoomImage(fileURL(p, f), f.name);
      }),
  );
}
export function renderLibraryPreview(box, p) {
  const steps = p.steps.slice().reverse();
  const latest = steps.find((s) => s.files.some(mesh))?.files.filter(mesh);
  const image = steps.find((s) => s.files.some(pic))?.files.find(pic);
  if (latest?.length) return renderModel(box, p, latest);
  if (image) return photo(box, fileURL(p, image), image.name);
  reset(box);
  box.innerHTML = `<div class="empty">${icon("folder", 48)}<strong>${esc(p.title)}</strong>${p.steps.flatMap((s) => s.files).length} 个项目文件</div>`;
}
