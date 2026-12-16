// Optional seven-stage UI smoke test. The plate/report pair are deliberately synthetic.
const { chromium } = require("playwright");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const python = process.env.PYTHON || "python";
process.chdir(path.resolve(__dirname, ".."));
fs.mkdirSync("work", { recursive: true });
const dir = fs.mkdtempSync("work/smoke-");
const fixture = execFileSync(python, [
  "-X",
  "utf8",
  "-c",
  `import sys,json,base64
sys.path.insert(0,'tests')
import test_flow as helpers
from test_tripo import sample_glb
src=helpers.package()
print(json.dumps([base64.b64encode(src).decode(),helpers.simulated_report(src),
                  base64.b64encode(sample_glb()).decode(),base64.b64encode(sample_glb(sizes=(3,3))).decode()]))`,
]);
const [encoded, report, completed, segmented] = JSON.parse(fixture);
const server = spawn(
  python,
  ["-X", "utf8", "flow.py", "--data", dir, "serve", "--no-browser", "--port", "0"],
  { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
);
const start = async () => {
  const [ready] = await once(server.stdout, "data");
  const url = ready.toString().split(" ")[0];
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || undefined,
    args: ["--enable-unsafe-swiftshader", "--no-proxy-server"],
  });
  const p = await browser.newPage({ viewport: { width: 1420, height: 874 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  p.setDefaultTimeout(8500);
  const loc = (sel) => p.locator(sel).first();
  const click = (sel) => loc(sel).click(),
    fill = (sel, value) => loc(sel).fill(value);
  const file = (name, buffer) => ({
    name,
    mimeType: "application/octet-stream",
    buffer: Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer),
  });
  const attach = async (files) => {
    const count = await p.locator("#inspector > .files .file").count();
    await loc("#import input").setInputFiles(files);
    await p
      .locator("#inspector > .files .file")
      .nth(count + files.length - 1)
      .waitFor({ state: "attached" });
  };
  const stage = (n) => loc(`nav [data-i="${n}"].active`).waitFor();
  const approve = async (n) => {
    assert.equal(await p.locator(".needs").count(), 0);
    await click("#approve");
    if (n < 6) await stage(n + 1);
    else await loc("#resume").waitFor();
    if ([0, 1, 2, 3, 5].includes(n)) {
      await loc("#cancelTask").waitFor();
      assert.match(await loc("#prompt").inputValue(), /flow.py .*begin /);
      await click("#cancelTask");
    }
    console.log("stage", n + 1, "ok");
  };
  try {
    await p.goto(url);
    await click("#spinRight");
    assert.equal(await loc("#degrees").innerText(), "350°");
    await click("#open");
    await click("nav [data-i='4']");
    await loc(".tray-art").waitFor();
    await click("#back");
    await click("#create");
    await loc("#sources input").setInputFiles([
      "examples/mario/hero.webp",
      "examples/mario/views.webp",
    ]);
    await fill("[name=title]", "Flow smoke");
    await click("#begin button");
    await stage(0);
    await p.locator("#modes button").filter({ hasText: "对照" }).click();
    await loc(".pair").waitFor();
    await click("#redo");
    await click("[name=target]");
    await fill("#redoForm textarea", "Compare the same camera");
    await click("#redoForm button");
    await loc("[data-before]").waitFor({ state: "attached" });
    await attach(["examples/mario/hero.webp"]);
    await p.locator("#modes button").filter({ hasText: "修前修后" }).click();
    await loc(".pair").waitFor();
    assert.equal(
      await p.locator(".pair img").evaluateAll((nodes) => new Set(nodes.map((n) => n.src)).size),
      2,
    );
    await approve(0);
    await attach(["examples/mario/views.webp"]);
    await loc(".ref-pane, .pair, .views-compare, #box img").waitFor();
    await approve(1);
    await attach([file("split.glb", Buffer.from(segmented, "base64"))]);
    assert.ok(await loc("#approve").isDisabled());
    await click("#remove0");
    await loc("#remove0").waitFor({ state: "detached" });
    await attach([file("original.glb", Buffer.from(completed, "base64"))]);
    await loc(".v-info").waitFor();
    assert.ok(await loc("#approve").isDisabled());
    await click("#completed");
    await approve(2);
    await click(".tool-drawer > summary");
    assert.match(await loc("#tools").innerText(), /Tripo 整组定尺/);
    await click(".tool-drawer > summary");
    const sha = (bytes) => require("node:crypto").createHash("sha256").update(bytes).digest("hex");
    await attach(["examples/bud/01-cream.stl", "examples/bud/02-orange.stl", "examples/bud/parts.csv"]);
    assert.ok(await loc("#approve").isDisabled());
    await attach([file("split-review.json", JSON.stringify({
      source_sha256:sha(Buffer.from(completed, "base64")),target_mm:180,scope:"full",
      outputs:Object.fromEntries(["01-cream.stl","02-orange.stl"].map(f=>[f,sha(fs.readFileSync("examples/bud/"+f))])),
      parts:[{id:"stem",file:"01-cream.stl"},{id:"cap",file:"02-orange.stl"}],
      joints:[{type:"plane",male:"stem",female:"cap"}]
    }))]);
    await click(".tool-drawer > summary");
    await click("#parts");
    await fill("#partForm [name=name]", "Component A");
    await click("#partForm .primary");
    await p.locator("#inspector > .files .file").nth(4).waitFor();
    await click(".tool-drawer > summary");
    await click("#parts");
    assert.equal(await loc("#partForm [name=name]").inputValue(), "Component A");
    await click("#close");
    await click("[data-op=preview]");
    await loc(".v-info").waitFor();
    await approve(3);
    await click(".tool-drawer > summary");
    await click(".bp-open");
    await loc(".bp-bed").waitFor();
    await p.keyboard.press("Escape");
    await attach([
      file("example.3mf", Buffer.from(encoded, "base64")),
      file("slices.json", JSON.stringify(report)),
    ]);
    await loc(".tray-art").waitFor();
    await approve(4);
    await attach(["examples/mario/print.webp"]);
    await click(".tool-drawer > summary");
    await click("[data-op=save]");
    await p.locator("#inspector > .files .file").nth(1).waitFor();
    await approve(5);
    await click("#guide");
    await loc("[data-do=csv]:enabled").waitFor();
    const csv = p.waitForEvent("download");
    await click("[data-do=csv]");
    const rows = fs.readFileSync(await (await csv).path());
    await p.keyboard.press("Escape");
    await attach([file("test.pdf", "%PDF-1.5\n%%EOF"), file("table.csv", rows)]);
    await approve(6);
    await click("#resume");
    await loc("#manifest").waitFor();
    await click("#close");
    await click("nav [data-i='3']");
    await click("#redo");
    await click("[name=target]");
    await fill("#redoForm textarea", "Update one part");
    await click("#redoForm button");
    await loc("#approve").waitFor();
    assert.equal(await p.locator("#inspector > .files .file").count(), 4);
    assert.equal(await p.locator("[data-before]").count(), 1);
    await click("#versions");
    await click(".versions button:nth-child(2)");
    await click("#restore");
    await loc("#resume").waitFor();
    await click("#back");
    await click("#duplicate");
    await click("#name button");
    await loc(".tile.chosen").waitFor();
    await click("#archive");
    await click("#arch");
    await loc("#archive").waitFor();
    await click("#archive");
    await click("#arch");
    await loc("#create").waitFor();
    await p.setViewportSize({ width: 390, height: 845 });
    await click("[data-id=bud]");
    await click("#open");
    await stage(3);
    await click("[data-tool=spread]");
    await loc("[data-tool=spread][aria-pressed=true]").waitFor();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, []);
    console.log("Complete, including selective redo, restore, archive and mobile.");
  } catch (e) {
    console.error(errors, (await p.locator("body").innerText()).slice(-640));
    await p.screenshot({ path: dir + "/error.png" });
    throw e;
  } finally {
    await browser.close();
  }
};
start()
  .catch((e) => {
    console.error(dir, e.message);
    process.exitCode = 1;
  })
  .finally(() => server.kill());
