// Assembly coordinates are preserved across files. All distances below are in millimetres.
export const maxFaces = 1500000;
const limit = () => Error("三角面总数超过 150 万，请分批查看或导入简化副本。");
export const palette = ["ffdb9f", "ff6d30", "242133", "242133", "42b5ef", "ca9fff", "38d4b0"];
const rgb = (hex) => hex.match(/../g).map((s) => parseInt(s, 16) / 255);
const empty = () => [
  [Infinity, Infinity, Infinity],
  [-Infinity, -Infinity, -Infinity],
];
const midpoint = ([a, b]) => a.map((v, i) => (b[i] + v) / 2);
const dimensions = ([a, b]) => a.map((v, i) => b[i] - v);
const format = (n) => String(+n.toFixed(2));
const clamp = (n, a, b) => Math.max(a, Math.min(n, b));
function include([lo, hi], [a, b]) {
  for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], a[i]);
    hi[i] = Math.max(hi[i], b[i]);
  }
}

function parseSTL(data, add, remaining) {
  const src = new DataView(data);
  if (data.byteLength < 84) throw Error("STL 数据不完整");
  const n = src.getUint32(80, true);
  if (n > remaining()) throw limit();
  if (84 + n * 50 !== data.byteLength) throw Error("需要二进制 STL");
  const xyz = new Float32Array(n * 9);
  for (let t = 0; t < n; t++)
    for (let i = 0; i < 9; i++) xyz[9 * t + i] = src.getFloat32(96 + 50 * t + i * 4, true);
  add(xyz);
}

function parseOBJ(data, add, remaining) {
  const xyz = [],
    faces = [];
  for (const line of new TextDecoder().decode(data).split("\n")) {
    const text = line.split("#", 1)[0].trim();
    if (/^v\s/.test(text)) {
      if (xyz.length > maxFaces * 9) throw limit();
      const [x, y, z] = text.split(/\s+/).slice(1, 4);
      xyz.push(+x, +y, +z);
    } else if (/^f\s/.test(text)) {
      const ids = text.split(/\s+/).slice(1);
      if (ids.length < 3 || ids.length > 4) throw Error("请先在 Blender 将 OBJ 多边形三角化");
      for (let i = 1; i < ids.length - 1; i++) {
        if (faces.length >= remaining() * 9) throw limit();
        for (const raw of [ids[0], ids[i], ids[i + 1]]) {
          const index = Number(raw.split("/", 1)[0]);
          const start = index < 0 ? xyz.length + 3 * index : 3 * (index - 1);
          if (!Number.isInteger(index) || start < 0 || start + 2 >= xyz.length)
            throw Error("OBJ 顶点索引无效");
          faces.push(xyz[start], xyz[start + 1], xyz[start + 2]);
        }
      }
    }
  }
  add(new Float32Array(faces));
}

// A local-only subset of glTF 2.0. Ignore images, URIs, scripts and extensions.
// Bake each static node's transform before converting Y-up metres to Z-up mm.
function parseGLB(data, add, remaining) {
  const fail = () => {
    throw Error("仅支持内嵌缓冲区、未压缩的静态三角网格 GLB。可另存为 STL 预览。");
  };
  const view = new DataView(data);
  const u32 = (i) => view.getUint32(i, true);
  if (
    data.byteLength < 28 ||
    u32(0) !== 0x46546c67 ||
    u32(4) !== 2 ||
    u32(8) !== data.byteLength ||
    u32(16) !== 0x4e4f534a
  )
    fail();
  const base = 28 + u32(12);
  if (
    base > data.byteLength ||
    u32(base - 4) !== 0x004e4942 ||
    u32(base - 8) + base > data.byteLength
  )
    fail();
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, u32(12))));
  if (doc.extensionsRequired?.length || doc.buffers?.[0]?.uri) fail();
  function reader(id, position) {
    const a = doc.accessors[id],
      b = doc.bufferViews[a.bufferView];
    const size = position ? 12 : { 5121: 1, 5123: 2, 5125: 4 }[a.componentType];
    const stride = b.byteStride ?? size,
      start = a.byteOffset ?? 0,
      offset = b.byteOffset ?? 0;
    if (
      !size ||
      a.sparse ||
      b.buffer !== 0 ||
      a.type !== (position ? "VEC3" : "SCALAR") ||
      (position && a.componentType !== 5126) ||
      !Number.isSafeInteger(a.count) ||
      a.count <= 0 ||
      ![offset, start, stride, b.byteLength].every((x) => Number.isSafeInteger(x) && x >= 0) ||
      stride < size ||
      offset + b.byteLength > u32(base - 8) ||
      start + (a.count - 1) * stride + size > b.byteLength
    )
      fail();
    const p = base + offset + start;
    return {
      count: a.count,
      read(i, k = 0) {
        if (i >= a.count) fail();
        const at = p + i * stride;
        if (position) return view.getFloat32(at + k * 4, true);
        return size === 1 ? view.getUint8(at) : size === 2 ? view.getUint16(at, true) : u32(at);
      },
    };
  }
  const seen = new Set();
  function visit(id, parent, depth) {
    if (depth > 100 || seen.has(id)) fail();
    seen.add(id);
    const node = doc.nodes[id];
    if (node.skin !== undefined) fail();
    const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
    const [sx, sy, sz] = node.scale ?? [1, 1, 1];
    const local = node.matrix ?? [
      (1 - 2 * y * y - 2 * z * z) * sx,
      2 * (x * y + w * z) * sx,
      2 * (x * z - w * y) * sx,
      0,
      2 * (x * y - w * z) * sy,
      (1 - 2 * x * x - 2 * z * z) * sy,
      2 * (y * z + w * x) * sy,
      0,
      2 * (x * z + w * y) * sz,
      2 * (y * z - w * x) * sz,
      (1 - 2 * x * x - 2 * y * y) * sz,
      0,
      ...(node.translation ?? [0, 0, 0]),
      1,
    ];
    if (local.length !== 16 || !local.every(Number.isFinite)) fail();
    const m = parent.multiply(new DOMMatrix(local)).toFloat64Array();
    if (node.mesh !== undefined) {
      const mesh = doc.meshes[node.mesh];
      for (const primitive of mesh.primitives) {
        if (
          (primitive.mode ?? 4) !== 4 ||
          primitive.targets ||
          primitive.extensions?.KHR_draco_mesh_compression
        )
          fail();
        const pos = reader(primitive.attributes.POSITION, true);
        const ids = primitive.indices == null ? null : reader(primitive.indices, false);
        const count = ids?.count ?? pos.count;
        if (count % 3) fail();
        if (count / 3 > remaining()) throw limit();
        const xyz = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          const v = ids ? ids.read(i) : i;
          const a = pos.read(v),
            b = pos.read(v, 1),
            c = pos.read(v, 2);
          xyz[i * 3] = 1000 * (m[0] * a + m[4] * b + m[8] * c + m[12]);
          xyz[i * 3 + 1] = -1000 * (m[2] * a + m[6] * b + m[10] * c + m[14]);
          xyz[i * 3 + 2] = 1000 * (m[1] * a + m[5] * b + m[9] * c + m[13]);
        }
        const color = doc.materials?.[primitive.material]?.pbrMetallicRoughness?.baseColorFactor;
        add(
          xyz,
          node.name || mesh.name,
          color?.slice(0, 3).map((x) => Math.pow(x, 1 / 2.2)),
        );
      }
    }
    for (const child of node.children ?? []) visit(child, new DOMMatrix(m), depth + 1);
  }
  for (const root of doc.scenes[doc.scene ?? 0].nodes) visit(root, new DOMMatrix(), 0);
}

// The fragment normal comes from the original triangle. Do not smooth over a bad split.
function renderer(gl) {
  const program = gl.createProgram();
  const derivatives = !!gl.getExtension("OES_standard_derivatives");
  function compile(kind, source) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error("无法初始化材质着色器");
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  compile(
    gl.VERTEX_SHADER,
    `
    attribute vec3 point, normal; attribute vec2 edge;
    uniform vec3 center, offset, scale; uniform vec2 pan;
    uniform mat3 view;
    uniform vec4 plane;
    varying mediump float distanceToPlane;
    varying vec3 n, bary;
    void main(){
      vec3 p=view*(point-center+offset);
      gl_Position=vec4(p*scale+vec3(pan,0.),1.);
      distanceToPlane=dot(point,plane.xyz)-plane.w;
      n=view*normal;
      bary=vec3(edge,1.-edge.x-edge.y);
    }`,
  );
  compile(
    gl.FRAGMENT_SHADER,
    `
    ${derivatives ? "#extension GL_OES_standard_derivatives : enable" : ""}
    precision mediump float;
    varying vec3 n, bary;
    varying mediump float distanceToPlane;
    uniform vec3 tint;
    uniform float line, highlight, picking, cutting;
    void main(){
      if (picking>0.) { gl_FragColor=vec4(tint,1.); return; }
      vec3 v=normalize(n);
      if(v.z>0.)v=-v;
      float key=max(0.,dot(v,normalize(vec3(-.58,.82,-.72))));
      float fill=max(0.,dot(v,normalize(vec3(.82,.28,-.46))));
      float glint=pow(max(0.,dot(v,normalize(vec3(-.32,.54,-1.)))),42.);
      float rim=pow(1.+v.z,2.);
      float top=clamp(v.y*.5+.5,0.,1.);
      vec3 color=tint*(mix(.40,.74,top)+key*.47+fill*.20);
      color+=rim*mix(vec3(.17,.13,.26),vec3(.55,.48,.76),top)+glint*.21;
      color+=vec3(.41,.35,.85)*highlight*(rim+.055);
      if(line>0.) {
        vec3 width=${derivatives ? "max(fwidth(bary)*line,vec3(.00001))" : "vec3(.025)"};
        vec3 edge=smoothstep(vec3(0.),width,bary);
        color=mix(vec3(.075,.056,.13),color,min(edge.x,min(edge.y,edge.z))*.85+.15);
      }
      if(cutting>0.) {
        float d=abs(distanceToPlane);
        float w=${derivatives ? "max(fwidth(distanceToPlane),.00001)" : ".14"};
        vec3 mint=vec3(.31,1.,.87);
        color=mix(color, mint, distanceToPlane<0. ? .18 : .0);
        color=mix(color,vec3(.09,.18,.26),1.-smoothstep(w,2.2*w,d));
        color=mix(color,mint,1.-smoothstep(.28*w,1.2*w,d));
      }
      gl_FragColor=vec4(color,1.);
    }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("WebGL 初始化失败");
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  const [point, normal, edge] = ["point", "normal", "edge"].map((k) =>
    gl.getAttribLocation(program, k),
  );
  for (const id of [point, normal, edge]) gl.enableVertexAttribArray(id);
  const loc = {};
  for (const k of [
    "view",
    "center",
    "pan",
    "scale",
    "offset",
    "tint",
    "picking",
    "line",
    "highlight",
    "plane",
    "cutting",
  ])
    loc[k] = gl.getUniformLocation(program, k);
  function upload(xyz) {
    const bounds = empty();
    if (!xyz.length) throw Error("没有可显示的三角面");
    const packed = new Float32Array((xyz.length / 3) * 8);
    for (let i = 0; i < xyz.length; i += 9) {
      const x = xyz[i + 3] - xyz[i],
        y = xyz[i + 4] - xyz[i + 1],
        z = xyz[i + 5] - xyz[i + 2];
      const a = xyz[i + 6] - xyz[i],
        b = xyz[i + 7] - xyz[i + 1],
        c = xyz[i + 8] - xyz[i + 2];
      const nx = y * c - z * b,
        ny = z * a - x * c,
        nz = x * b - y * a;
      const mag = Math.hypot(nx, ny, nz) || 1;
      for (let j = 0; j < 3; j++) {
        const dst = (i / 3) * 8 + j * 8;
        for (let k = 0; k < 3; k++) {
          const n = xyz[i + j * 3 + k];
          if (!Number.isFinite(n)) throw Error("模型含无效顶点");
          packed[dst + k] = n;
          bounds[0][k] = Math.min(bounds[0][k], n);
          bounds[1][k] = Math.max(bounds[1][k], n);
        }
        packed[dst + 3] = nx / mag;
        packed[dst + 4] = ny / mag;
        packed[dst + 5] = nz / mag;
        packed[dst + 6] = j === 0 ? 1 : 0;
        packed[dst + 7] = j === 1 ? 1 : 0;
      }
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
    return { buffer, count: xyz.length / 3, bounds, mid: midpoint(bounds) };
  }
  function draw(
    { canvas, view, center, scale, pan, wire, selected, neutral, cut },
    parts,
    picking = false,
  ) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(loc.view, false, view);
    gl.uniform3fv(loc.center, center);
    gl.uniform3fv(loc.scale, scale);
    gl.uniform2fv(loc.pan, pan);
    gl.uniform1f(loc.line, wire ? Math.min(2, window.devicePixelRatio) : 0);
    gl.uniform1f(loc.picking, picking ? 1 : 0);
    if (cut) gl.uniform4fv(loc.plane, cut.equation);
    for (const part of parts) {
      gl.uniform1f(loc.cutting, cut?.part === part ? 1 : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
      gl.vertexAttribPointer(point, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(edge, 2, gl.FLOAT, false, 32, 24);
      gl.uniform3fv(loc.offset, part.offset);
      gl.uniform1f(loc.highlight, part === selected ? 1 : 0);
      const id = part.id + 1;
      const color = picking
        ? [(id & 255) / 255, (id >> 8) / 255, 0]
        : neutral
          ? [0.82, 0.817, 0.88]
          : part.color;
      gl.uniform3fv(loc.tint, color);
      gl.drawArrays(gl.TRIANGLES, 0, part.count);
    }
  }
  return { upload, draw };
}

const icons = {
  box: "M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5M12 12v10",
  layers: "m12 3 10 5-10 5L2 8z M2 12l10 5 10-5M2 16l10 5 10-5",
  wire: "m12 2 10 8-4 10H6L2 10z M2 10h20 M12 2 6 20h12z",
  clay: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 3v18M16 4v16M19 6v12",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  reset: "M3 11a9 9 0 1 1 3 8M3 4v7h7",
  pan: "M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3",
  eye: "M2 12Q12-3 22 12 12 27 2 12 M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0",
  off: "M3 3l18 18 M3 12q1-2 3-4M6 8l12 10Q9 24 3 12M10 5q7-1 12 7l-2 3",
  focus: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M8 8h8v8H8z",
  close: "M6 6l12 12M6 18 18 6",
  spread: "M9 3H3v6M15 3h6v6M15 21h6v-6M9 21H3v-6M3 3l6 6M21 3l-6 6M21 21l-6-6M3 21l6-6",
};
function icon(id) {
  return `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[id]}"/></svg>`;
}
function btn(id, title, label = "", symbol = id) {
  return `<button type="button" data-tool="${id}" aria-label="${title}" title="${title}">${symbol ? icon(symbol) : ""}${label}</button>`;
}
function controls(box, canvas, parts, gpu, gl, pendingCut) {
  const ui = document.createElement("div");
  ui.className = "v-tools";
  ui.innerHTML = `
    <svg class="v-plane" aria-hidden="true" hidden><polygon/></svg>
    <output class="v-cut" hidden></output>
    <div class="v-presets v-group">
      ${btn("free", "自由视角", "自由", "box")}
      ${btn("front", "正视图", "正视", null)}
      ${btn("side", "侧视图", "侧视", null)}
      ${btn("top", "顶视图", "顶视", null)}
    </div>
    <button type="button" class="v-parts v-group" data-tool="layers" aria-expanded="false">${icon("layers")} 零件 ${parts.length}</button>
    <div class="v-info"><b></b><span></span></div>
    <div class="v-group v-drawer" hidden>
      <div class="v-head">零件可见性${btn("all", "显示全部", "全部显示", null)}${btn("close", "关闭列表")}</div>
      <div class="v-list"></div>
    </div>
    <div class="v-group v-spread" hidden>
      <label>分解程度<input type="range" min="0" max="100" value="0"><output>0%</output></label>
    </div>
    <div class="v-group v-dock">
      ${btn("minus", "缩小")}<span class="v-zoom">100%</span>${btn("plus", "放大")}
      <i></i>
      ${btn("pan", "拖动平移，或按住 Shift 拖动")}
      ${btn("wire", "网格线")}${btn("clay", "中性材质")}
      ${parts.length > 1 ? btn("spread", "分解查看", "<span>分解</span>") : ""}
      <i></i>${btn("reset", "复位视角")}
    </div>`;
  box.append(ui);
  const one = (sel) => ui.querySelector(sel);
  const tool = (id) => one('[data-tool="' + id + '"]');
  const drawer = one(".v-drawer"),
    list = one(".v-list"),
    slider = one("input");
  const assembly = empty();
  parts.forEach((part) => include(assembly, part.bounds));
  const origin = midpoint(assembly);
  const tripo = parts.every((p) => p.file.stats?.tripo_parts);
  const presets = {
    free: [-0.39, 0.21],
    front: [0, 0],
    side: [Math.PI / 2, 0],
    top: [0, Math.PI / 2],
  };
  let [yaw, pitch] = presets.free;
  let zoom = 1,
    panX = 0,
    panY = 0,
    spread = 0,
    mode = "free",
    panMode = false;
  let selected = null,
    solo = null,
    wire = false,
    neutral = tripo;
  const hidden = new Set();
  const shown = (p) => (solo ? p === solo : !hidden.has(p));
  const plane = one(".v-plane"),
    label = one(".v-cut");
  let cut = null;
  box.cutPlane = (request) => {
    const part =
      request && parts.find((p) => p.file.key === request.key && /\.stl$/i.test(p.file.name));
    const axis = ["X", "Y", "Z"].indexOf(request?.axis);
    const position = Number(request?.position);
    const previous = cut?.part;
    cut = null;
    if (
      part &&
      axis >= 0 &&
      Number.isFinite(position) &&
      request.position !== null &&
      request.position !== ""
    ) {
      const equation = [0, 0, 0, position];
      equation[axis] = 1;
      cut = { part, axis, position, equation };
      label.textContent = request.axis + " = " + format(position) + " mm";
      label.title = part.name;
      if (part !== previous && !shown(part)) {
        if (solo) {
          solo = null;
          recenter();
        }
        hidden.delete(part);
      }
    }
    if (previous !== cut?.part) refresh();
    else schedule();
  };
  // Project a guide rectangle in exactly the same display transform as the part.
  // The bright intersection line itself is computed on the actual source triangles.
  function projectPlane({ view, center, scale, pan }, width, height) {
    const active = cut && shown(cut.part);
    plane.toggleAttribute("hidden", !active);
    label.hidden = !active;
    if (!active) return;
    const { part, axis, position } = cut;
    const pad = Math.max(...dimensions(part.bounds)) * 0.055;
    const points = [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ].map((sides) => {
      const v = center.map((c, i) => {
        if (i === axis) return position - c + part.offset[i];
        const side = sides.shift();
        return part.bounds[side][i] + (side ? pad : -pad) - c + part.offset[i];
      });
      const clip = (i) =>
        (v[0] * view[i] + v[1] * view[i + 3] + v[2] * view[i + 6]) * scale[i] + pan[i];
      return [((1 + clip(0)) * width) / 2, ((1 - clip(1)) * height) / 2].join(",");
    });
    plane.firstElementChild.setAttribute("points", points.join(" "));
  }
  let raf = 0;
  let easing = null;
  function pose() {
    if (!easing) return { yaw, pitch, spread };
    const elapsed = (performance.now() - easing.start) / 300;
    if (elapsed >= 1) {
      easing = null;
      return { yaw, pitch, spread };
    }
    const mix = (from, to) => to + (from - to) * (1 - elapsed) ** 3;
    const angle = easing.yaw - yaw;
    return {
      yaw: yaw + mix(Math.atan2(Math.sin(angle), Math.cos(angle)), 0),
      pitch: mix(easing.pitch, pitch),
      spread: mix(easing.spread, spread),
    };
  }
  function easeFromHere() {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      easing = { ...pose(), start: performance.now() };
  }
  function schedule() {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw();
      });
  }
  function draw(pick) {
    if (!canvas.isConnected || !canvas.clientWidth || !canvas.clientHeight) return;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio);
    const w = Math.round(width * ratio),
      h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const frame = pose();
    if (easing) schedule();
    const c = Math.cos(frame.yaw),
      s = Math.sin(frame.yaw),
      f = Math.cos(frame.pitch),
      t = Math.sin(frame.pitch);
    const view = [c, s * t, s * f, -s, c * t, c * f, 0, f, -t];
    const visible = parts.filter(shown);
    let bounds = assembly;
    if (solo) {
      bounds = solo.bounds;
      solo.offset = [0, 0, 0];
    } else {
      if (frame.spread) bounds = empty();
      for (const p of parts) {
        p.offset = origin.map((x, i) => (p.mid[i] - x) * frame.spread);
        if (frame.spread)
          include(
            bounds,
            p.bounds.map((corner) => corner.map((v, k) => v + p.offset[k])),
          );
      }
    }
    const span = dimensions(bounds),
      center = midpoint(bounds);
    const max = Math.max(...span) || 1;
    // Reserve the readout and controls even when the explosion slider is visible.
    const top = width < 446 ? 100 : 108;
    const bottom = 70 + (solo ? 0 : 42 * Math.min(1, frame.spread * 4));
    const pixels = (Math.max(1, Math.min(width - 36, height - top - bottom)) / max) * zoom;
    const scale = [(2 * pixels) / width, (2 * pixels) / height, 0.85 / max];
    const pan = [(2 * panX) / width, (bottom - top - 2 * panY) / height];
    const params = { canvas, view, center, scale, pan, wire, neutral, selected, cut };
    if (pick) {
      gpu.draw(params, visible, true);
      const px = new Uint8Array(4);
      gl.readPixels(
        Math.floor(pick.x * ratio),
        h - 1 - Math.floor(pick.y * ratio),
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        px,
      );
      const part = parts[px[0] + px[1] * 256 - 1];
      select(part && shown(part) ? part : null);
      params.selected = selected;
    }
    gpu.draw(params, visible);
    projectPlane(params, width, height);
    one(".v-zoom").textContent = Math.round(zoom * 100) + "%";
  }
  box.snapshot = async () => {
    if (!canvas.isConnected || !canvas.clientWidth || !canvas.clientHeight || gl.isContextLost())
      throw Error("预览暂不可用，请在模型显示后重试。");
    // WebGL may discard the drawing buffer after compositing. Redraw and copy it in
    // the same task so the exported image uses the live camera and no DOM controls.
    draw();
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext("2d", { alpha: false });
    if (!ctx) throw Error("无法创建导出画布。");
    ctx.save();
    ctx.scale(out.width, out.height);
    const backdrop = ctx.createRadialGradient(0.5, 0.41, 0, 0.5, 0.41, 0.76);
    backdrop.addColorStop(0, "#3b305c");
    backdrop.addColorStop(0.49, "#221d38");
    backdrop.addColorStop(1, "#151321");
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, 1, 1);
    ctx.restore();
    ctx.drawImage(canvas, 0, 0);
    return new Promise((resolve, reject) => {
      out.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error("无法导出模型视图。"))),
        "image/png",
      );
    });
  };
  function select(part) {
    selected = part;
    box.dispatchEvent(
      new CustomEvent("partselect", {
        bubbles: true,
        detail: { key: part?.file.key ?? null, name: part?.file.name ?? null },
      }),
    );
    refresh();
  }
  function recenter() {
    zoom = 1;
    panX = 0;
    panY = 0;
  }
  function toggleDrawer(value) {
    drawer.hidden = !value;
    tool("layers").setAttribute("aria-expanded", String(value));
  }
  const rows = [];
  for (const p of parts) {
    const row = document.createElement("div");
    row.innerHTML = `<button type="button" class="v-label"><i></i><span></span></button>${btn("solo", "单独查看", "", "focus")}${btn("show", "隐藏零件", "", "eye")}`;
    const [name, focus, eye] = row.querySelectorAll("button");
    name.querySelector("span").textContent = p.name;
    name.title = p.name;
    name.querySelector("i").style.background =
      "rgb(" + p.color.map((x) => Math.round(255 * x)).join(",") + ")";
    name.onclick = () => {
      if (solo && solo !== p) {
        solo = null;
        recenter();
      }
      hidden.delete(p);
      select(selected === p && !solo ? null : p);
    };
    eye.onclick = () => {
      const wasVisible = shown(p);
      if (solo) {
        solo = null;
        recenter();
      }
      if (!wasVisible) hidden.delete(p);
      else if (hidden.size < parts.length - 1) hidden.add(p);
      select(selected === p && !shown(p) ? null : selected);
    };
    focus.onclick = () => {
      hidden.delete(p);
      solo = solo === p ? null : p;
      recenter();
      select(p);
    };
    list.append(row);
    rows.push({ name, focus, eye });
  }
  function pressed(button, on) {
    button?.setAttribute("aria-pressed", String(on));
  }
  function refresh() {
    for (const id of Object.keys(presets)) pressed(tool(id), mode === id);
    pressed(tool("pan"), panMode);
    pressed(tool("wire"), wire);
    pressed(tool("clay"), neutral);
    const split = !!spread && !solo;
    if (tool("spread")) {
      tool("spread").disabled = !!solo;
      pressed(tool("spread"), split);
      tool("spread").querySelector("span").textContent = split ? "合拢" : "分解";
      tool("spread").title = split ? "合拢零件" : "分解查看";
      tool("spread").setAttribute("aria-label", tool("spread").title);
    }
    canvas.style.cursor = panMode ? "move" : "grab";
    one(".v-spread").hidden = !split;
    slider.value = Math.round(spread * 50);
    one(".v-spread output").textContent = slider.value + "%";
    const part = cut && shown(cut.part) ? cut.part : selected || solo;
    const count = part ? part.count : parts.reduce((sum, p) => sum + p.count, 0);
    const glb = parts.some((p) => /\.glb$/i.test(p.file.name));
    const obj = parts.some((p) => /\.obj$/i.test(p.file.name));
    one(".v-info b").textContent = part
      ? (part === cut?.part ? "切面 · " : "") + part.name
      : tripo ? "Tripo 原件尺寸 · 定尺前，未加载贴图"
      : "装配尺寸" + (glb ? " · GLB 米转毫米，未加载贴图" : "") + (obj ? " · OBJ 按毫米读取" : "");
    one(".v-info span").textContent =
      dimensions(part?.bounds || assembly)
        .map(format)
        .join(" × ") +
      " mm　·　" +
      (count / 3).toLocaleString() +
      " 面";
    for (const [i, p] of parts.entries()) {
      const { name, focus, eye } = rows[i];
      pressed(name, p === selected);
      pressed(focus, p === solo);
      name.classList.toggle("v-muted", !shown(p));
      const visible = shown(p);
      eye.innerHTML = icon(visible ? "eye" : "off");
      eye.title = visible ? "隐藏零件" : "显示零件";
      eye.setAttribute("aria-label", eye.title);
      eye.disabled = visible && hidden.size === parts.length - 1;
      focus.disabled = parts.length === 1;
      focus.title = p === solo ? "退出单独查看" : "单独查看";
      focus.setAttribute("aria-label", focus.title);
    }
    schedule();
  }
  for (const [k, pair] of Object.entries(presets))
    tool(k).onclick = () => {
      easeFromHere();
      mode = k;
      [yaw, pitch] = pair;
      recenter();
      refresh();
    };
  tool("layers").onclick = () => toggleDrawer(drawer.hidden);
  tool("close").onclick = () => toggleDrawer(false);
  tool("all").onclick = () => {
    hidden.clear();
    solo = null;
    recenter();
    select(null);
  };
  tool("wire").onclick = () => {
    wire = !wire;
    refresh();
  };
  tool("clay").onclick = () => {
    neutral = !neutral;
    refresh();
  };
  tool("pan").onclick = () => {
    panMode = !panMode;
    refresh();
  };
  tool("reset").onclick = () => {
    easeFromHere();
    hidden.clear();
    solo = null;
    wire = false;
    neutral = tripo;
    panMode = false;
    spread = 0;
    mode = "free";
    [yaw, pitch] = presets.free;
    recenter();
    toggleDrawer(false);
    select(null);
  };
  if (tool("spread"))
    tool("spread").onclick = () => {
      easeFromHere();
      spread = spread ? 0 : 1.2;
      recenter();
      refresh();
    };
  slider.oninput = () => {
    easing = null;
    spread = Number(slider.value) / 50;
    one(".v-spread output").textContent = slider.value + "%";
    schedule();
  };
  slider.onchange = refresh;
  function magnify(factor) {
    zoom = clamp(zoom * factor, 0.24, 8);
    schedule();
  }
  tool("plus").onclick = () => magnify(1.2);
  tool("minus").onclick = () => magnify(1 / 1.2);
  canvas.onwheel = (e) => {
    e.preventDefault();
    magnify(Math.exp(-e.deltaY * 0.0014));
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.ondblclick = () => {
    recenter();
    schedule();
  };
  const pointers = new Map();
  let moved = false;
  canvas.onpointerdown = (e) => {
    toggleDrawer(false);
    if (!pointers.size) moved = false;
    else moved = true;
    pointers.set(e.pointerId, e);
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.clientX,
      dy = e.clientY - prev.clientY;
    if (!moved && Math.hypot(dx, dy) < 3) return;
    moved = true;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((x) => x !== prev);
      const distance = (pt) => Math.hypot(pt.clientX - other.clientX, pt.clientY - other.clientY);
      magnify(Math.max(1, distance(e)) / Math.max(1, distance(prev)));
      panX += dx / 2;
      panY += dy / 2;
    } else if (panMode || e.shiftKey || e.buttons & 6) {
      panX += dx;
      panY += dy;
    } else {
      easing = null;
      yaw += dx * 0.009;
      pitch = clamp(pitch + dy * 0.009, -Math.PI / 2, Math.PI / 2);
      if (mode !== "free") {
        mode = "free";
        refresh();
      }
    }
    pointers.set(e.pointerId, e);
    schedule();
  };
  canvas.onpointerup = (e) => {
    if (!moved && pointers.has(e.pointerId) && e.button === 0) draw({ x: e.offsetX, y: e.offsetY });
    pointers.delete(e.pointerId);
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => pointers.delete(e.pointerId);
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  if (pendingCut) box.cutPlane(pendingCut);
  refresh();
  draw();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(raf);
  };
}

export async function viewer(box, files) {
  box.dispose?.();
  const canvas = document.createElement("canvas");
  canvas.setAttribute(
    "aria-label",
    "三维预览。拖动旋转，滚轮缩放，按住 Shift 拖动平移，点击选中零件。",
  );
  box.classList.add("scene");
  box.replaceChildren(canvas);
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  if (!gl) throw Error("此设备未开启 WebGL，请下载模型到 Blender 查看。");
  const loader = document.createElement("span");
  loader.className = "v-load";
  loader.textContent = "正在读取网格…";
  box.append(loader);
  const controller = new AbortController();
  let stop, pendingCut;
  box.cutPlane = (request) => {
    pendingCut = request;
  };
  const dispose = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    stop?.();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    box.classList.remove("scene");
    box.dispose = null;
    box.cutPlane = null;
    box.snapshot = null;
  };
  box.dispose = dispose;
  try {
    const gpu = renderer(gl);
    const parts = [];
    let left = maxFaces;
    for (const file of files) {
      const response = await fetch(file.url, { signal: controller.signal });
      if (!response.ok) throw Error("无法加载 " + file.name);
      const data = await response.arrayBuffer();
      if (!canvas.isConnected || controller.signal.aborted) return;
      const add = (xyz, name, color) => {
        if (parts.length >= 512) throw Error("子网格超过 512 个，请分批预览。");
        left -= xyz.length / 9;
        if (left < 0) throw limit();
        const id = parts.length;
        parts.push({
          ...gpu.upload(xyz),
          id,
          file,
          name: String(name || file.name),
          color: color || rgb(file.tint?.slice(1) || palette[id % palette.length]),
        });
      };
      const parse = /\.glb$/i.test(file.name)
        ? parseGLB
        : /\.obj$/i.test(file.name)
          ? parseOBJ
          : parseSTL;
      parse(data, add, () => left);
    }
    if (!parts.length) throw Error("文件中没有可预览的三角网格。");
    loader.remove();
    stop = controls(box, canvas, parts, gpu, gl, pendingCut);
  } catch (e) {
    if (controller.signal.aborted) return;
    dispose();
    throw e;
  }
}
