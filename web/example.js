import { $, btn, api, icon, esc, pad } from "./ui.js";
import { reset, turntable, photo } from "./stage.js";
import { plates } from "./plates.js";
export async function example(ctx) {
  const data = await api("/case/story.json");
  function show(i) {
    const stage = ctx.stages[i],
      s = data[i],
      items = [...s.media];
    if (!i || i === 7) items.unshift(["spin", "旋转预览"]);
    ctx.head(i, show, 0, 8);
    $("main").className = "studio case";
    $("main").innerHTML =
      `<section id="screen" class="work"><div class="bar">${btn("back", "prev", "返回项目库")}<strong>马里奥</strong><span class="tag">180 mm　·　A1</span><small class="push">案例回放</small></div>
 <div id="box" class="surface"></div>
 <div class="modes">${items.map(([k, t], n) => `<button data-n="${n}">${icon(k === "spin" ? "spin" : k === "plates" ? "layers" : "image", 16)}${esc(t)}</button>`).join("")}</div></section>
 <aside class="sidebar"><div class="scroll inset"><div class="eyebrow">STEP ${pad(i + 1)}　 /　08</div>
 <h2>${stage.title}</h2><p>${esc(s.phase)}</p><h3>${esc(s.title)}</h3>
 ${s.facts.map((f) => `<p class="fact">${esc(f)}</p>`).join("")}
 <div class="insight">${icon("spark", 20)} <span>${esc(s.lesson)}</span></div>
 <h3>本步复核</h3>${stage.checks.map((c) => `<p class="flex">${icon("check", 16)}${esc(c)}</p>`).join("")}
 </div><div class="dock">${btn("prev", "prev", "上一步", "secondary")}${btn("next", i === 7 ? "plus" : "arrow", i === 7 ? "创建自己的项目" : ctx.stages[i + 1].title, "primary")}</div></aside>`;
    $("back").onclick = () => ctx.home("mario");
    $("prev").disabled = !i;
    $("prev").onclick = () => show(i - 1);
    $("next").onclick = () => (i === 7 ? ctx.create() : show(i + 1));
    const buttons = [...document.querySelectorAll(".modes button")],
      box = $("box");
    buttons.forEach(
      (b, n) =>
        (b.onclick = () => {
          buttons.forEach((el) => el.classList.toggle("active", el === b));
          reset(box);
          const [k, t] = items[n];
          if (k === "spin") turntable(box);
          else if (k === "plates") plates(box, null, null);
          else photo(box, "/case/" + k + ".webp", t);
        }),
    );
    buttons[0].click();
  }
  show(0);
}
