// Z-up binary STL, in assembly coordinates. Never recenter individual parts.
export async function viewer(box, files) {
  const canvas = document.createElement("canvas");
  box.className = "scene";
  box.replaceChildren(canvas);
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  if (!gl) throw Error("此浏览器未开启 WebGL。可下载 STL 在 Blender 查看。");
  const program = gl.createProgram();
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  shader(
    gl.VERTEX_SHADER,
    `
    attribute vec3 pos, normal;
    uniform vec3 center, offset, scale;
    uniform mat3 view;
    varying vec3 n;
    void main(){
      vec3 p = view*(pos-center+offset);
      gl_Position = vec4(p*scale,1.);
      n = view*normal;
    }`,
  );
  shader(
    gl.FRAGMENT_SHADER,
    `
    precision mediump float;
    varying vec3 n;
    uniform vec3 tint;
    void main(){
      vec3 v=normalize(n);
      float key=max(0.,dot(v,normalize(vec3(-.6,.85,-.7))));
      float soft=max(0.,dot(v,normalize(vec3(.85,.25,-.5))));
      float shine=pow(max(0.,dot(v,normalize(vec3(-.45,.6,-1.)))),24.);
      gl_FragColor=vec4(tint*(.62+.40*key+.14*soft)+vec3(.16*shine),1.);
    }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("WebGL 初始化失败");
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const low = [Infinity, Infinity, Infinity],
    high = low.map((x) => -x);
  const parts = [];
  const palette = [
    [1, 0.86, 0.63],
    [1, 0.33, 0.12],
    [0.15, 0.17, 0.24],
    [0.15, 0.17, 0.24],
    [0.19, 0.6, 0.72],
  ];
  for (const [index, file] of files.entries()) {
    const response = await fetch(file.url);
    if (!response.ok) throw Error("无法加载 " + file.name);
    const view = new DataView(await response.arrayBuffer());
    if (!canvas.isConnected) return;
    const count = view.getUint32(80, true);
    const vertices = new Float32Array(count * 18);
    const bounds = file.stats.bounds;
    bounds[0].forEach((x, k) => {
      low[k] = Math.min(low[k], x);
      high[k] = Math.max(high[k], bounds[1][k]);
    });
    for (let i = 0; i < count; i++) {
      const base = 84 + 50 * i;
      const p = Array.from({ length: 9 }, (_, j) => view.getFloat32(base + 12 + 4 * j, true));
      const [x, y, z] = [0, 1, 2].map((k) => p[k + 3] - p[k]);
      const [a, b, c] = [0, 1, 2].map((k) => p[k + 6] - p[k]);
      const normal = [y * c - z * b, z * a - x * c, x * b - y * a];
      for (let j = 0; j < 3; j++) {
        vertices.set(p.slice(j * 3, j * 3 + 3), i * 18 + j * 6);
        vertices.set(normal, i * 18 + j * 6 + 3);
      }
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    parts.push({
      count,
      buffer,
      color: palette[index % palette.length],
      mid: bounds[0].map((x, k) => (x + bounds[1][k]) / 2),
    });
  }
  const center = low.map((x, k) => (x + high[k]) / 2);
  const span = Math.max(...low.map((x, k) => high[k] - x));
  const pos = gl.getAttribLocation(program, "pos"),
    normal = gl.getAttribLocation(program, "normal");
  gl.enableVertexAttribArray(pos);
  gl.enableVertexAttribArray(normal);
  let yaw = -0.33,
    pitch = 0.2,
    zoom = 1,
    spread = 0;
  function draw() {
    if (!canvas.isConnected) return;
    const ratio = Math.min(2, window.devicePixelRatio);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      f = Math.cos(pitch),
      t = Math.sin(pitch);
    gl.uniformMatrix3fv(uniform("view"), false, [c, s * t, s * f, -s, c * t, c * f, 0, f, -t]);
    const size =
      (1.5 * zoom * Math.min(canvas.width, canvas.height)) / (span * (1 + spread * 0.45));
    gl.uniform3f(uniform("scale"), size / canvas.width, size / canvas.height, 0.45 / span);
    gl.uniform3fv(uniform("center"), center);
    for (const part of parts) {
      gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
      gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 24, 12);
      gl.uniform3fv(uniform("tint"), part.color);
      gl.uniform3fv(
        uniform("offset"),
        part.mid.map((x, k) => (x - center[k]) * spread),
      );
      gl.drawArrays(gl.TRIANGLES, 0, part.count * 3);
    }
  }
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    yaw += e.movementX * 0.011;
    pitch = Math.max(-1.55, Math.min(1.55, pitch + e.movementY * 0.011));
    draw();
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom = Math.max(0.35, Math.min(5, zoom * Math.exp(-e.deltaY * 0.001)));
    draw();
  };
  const controls = document.createElement("div");
  controls.className = "toolbar";
  controls.innerHTML = "<button>分解查看</button><button>复位视角</button>";
  controls.firstChild.onclick = () => {
    spread = spread ? 0 : 1.15;
    controls.firstChild.textContent = spread ? "合拢零件" : "分解查看";
    draw();
  };
  controls.lastChild.onclick = () => {
    yaw = -0.33;
    pitch = 0.2;
    zoom = 1;
    draw();
  };
  if (!canvas.isConnected) return;
  box.append(controls);
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  box.dispose = () => {
    observer.disconnect();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
  draw();
}
