/* sphere-liquid.js
   Slow luminous liquid inside the hero sphere (WebGL1 fragment shader).

   - Texture: the sphere's own <img> (sphere-2.webp). The image stays in the DOM
     as the static fallback: reduced motion, no WebGL, context loss, or any error
     simply leaves the canvas hidden.
   - Only the colour is displaced; alpha is always sampled at the undisplaced UV,
     so the silhouette is pixel-identical to the source image.
   - Displacement fades to zero before the rim, so the glass edge and its
     reflections never move.
   - Sharpness: the canvas renders at full device resolution and the texture is
     pre-scaled (by the browser's high-quality resampler) to exactly the canvas
     size, so every still pixel is a 1:1 copy of the source. Only the moving
     pixels are resampled, with bicubic (Catmull-Rom) filtering instead of
     bilinear, which keeps the fine streaks crisp.

   Tuning (either way works, at any time):
     <div class="sphere" data-liquid-speed="1" data-liquid-intensity="1">
     window.sphereLiquid.set({ speed: 0.6, intensity: 1.4, sharpen: 0.5 })
   speed:     time multiplier (1 = default, 0 = frozen)
   intensity: displacement multiplier (1 = default, ~2 = very fluid)
   sharpen:   unsharp-mask amount (0 = source as-is, 0.35 default, ~0.8 strong)
*/
(() => {
  const host = document.querySelector(".hero .sphere");
  const img = host && host.querySelector(".sphere-warm");
  if (!host || !img) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

  const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform sampler2D u_tex;
uniform float u_time;       // seconds, already multiplied by speed
uniform float u_intensity;  // displacement multiplier
uniform vec2  u_texSize;    // texture size in pixels (== canvas size)
uniform float u_sharpen;    // unsharp-mask amount
uniform vec2  u_center;     // silhouette centre, texture uv
uniform vec2  u_radius;     // silhouette half-size, texture uv
varying vec2 v_uv;

// Ashima / Stefan Gustavson 3D simplex noise (MIT)
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

// Catmull-Rom bicubic in 5 bilinear taps: much crisper than plain bilinear
// when sampling between texels (the displaced pixels).
vec4 sampleSharp(vec2 uv) {
  vec2 pos = uv * u_texSize;
  vec2 tc1 = floor(pos - 0.5) + 0.5;
  vec2 f = pos - tc1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0  = (tc1 - 1.0) / u_texSize;
  vec2 t3  = (tc1 + 2.0) / u_texSize;
  vec2 t12 = (tc1 + w2 / w12) / u_texSize;
  vec4 c = texture2D(u_tex, vec2(t0.x,  t12.y)) * (w0.x  * w12.y)
         + texture2D(u_tex, vec2(t12.x, t0.y))  * (w12.x * w0.y)
         + texture2D(u_tex, t12)                * (w12.x * w12.y)
         + texture2D(u_tex, vec2(t3.x,  t12.y)) * (w3.x  * w12.y)
         + texture2D(u_tex, vec2(t12.x, t3.y))  * (w12.x * w3.y);
  float wsum = w0.x * w12.y + w12.x * w0.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  c = clamp(c / wsum, 0.0, 1.0);
  c.rgb = min(c.rgb, vec3(c.a)); // stay valid premultiplied colour
  return c;
}

void main() {
  vec2 uv = v_uv;
  // canvas pixel == texel, so this is an exact copy of the source pixel
  vec4 base = texture2D(u_tex, uv);
  if (base.a < 0.002) { gl_FragColor = vec4(0.0); return; }

  // position inside the sphere, -1..1 across the silhouette
  vec2 p = (uv - u_center) / u_radius;
  float r = length(p);

  // displacement weight: full through most of the sphere (top and bottom
  // liquid included), easing to zero only in the last few % at the glass rim
  float w = 1.0 - smoothstep(0.55, 0.96, r);

  vec2 disp = vec2(0.0);
  if (w > 0.0) {
    float t = u_time;
    // Long sweeping bands, not small kinks: work in a frame aligned with the
    // image's streaks (they run lower-left -> upper-right, ~30deg), stretch the
    // noise along them, and keep frequencies very low with only a light warp.
    vec2 along  = vec2(0.866, 0.5);
    vec2 across = vec2(-0.5, 0.866);
    vec2 a = vec2(dot(p, along), dot(p, across));
    // smooth along the streaks, but changing across them, so neighbouring
    // bands slide past each other (shear) - that's what reads as flowing
    vec2 s = a * vec2(0.5, 1.7);
    vec2 q = vec2(
      snoise(vec3(s * 0.9,                  t * 0.060)),
      snoise(vec3(s * 0.9 + vec2(5.2, 1.3), t * 0.060 + 11.0)));
    vec2 d = vec2(
      snoise(vec3(s + q * 0.35,                  t * 0.090 + 3.1)),
      snoise(vec3(s + q * 0.35 + vec2(8.3, 2.8), t * 0.090 + 7.4)));
    // slide mostly along the streaks, much less across them
    vec2 flow = along * d.x + across * d.y * 0.35;
    // slow circulation around the centre that sways back and forth
    vec2 tangent = vec2(-p.y, p.x);
    float sway = snoise(vec3(0.0, 0.0, t * 0.035 + 19.0));
    disp = (flow * 0.056 + tangent * sway * 0.026) * u_intensity * w * u_radius;
  }

  vec3 baseRgb = base.rgb / base.a;
  vec3 rgb = baseRgb;
  vec2 suv = uv;
  if (w > 0.0) {
    suv = clamp(uv + disp, 0.0, 1.0);
    vec4 moved = sampleSharp(suv);
    // un-premultiply the moved sample, re-premultiply with the ORIGINAL alpha:
    // the silhouette and soft edge never change
    rgb = mix(baseRgb, moved.rgb / max(moved.a, 0.0001), step(0.002, moved.a));
    // keep near-white specular glints pinned to the glass surface
    float lum = dot(baseRgb, vec3(0.299, 0.587, 0.114));
    rgb = mix(rgb, baseRgb, smoothstep(0.86, 0.98, lum) * 0.75);
  }

  // unsharp mask: push each pixel away from the average of its 4 neighbours.
  // Only on the opaque body, so the soft rim/silhouette never gets a halo.
  float k = u_sharpen * smoothstep(0.92, 1.0, base.a);
  if (k > 0.0) {
    vec2 tx = 1.0 / u_texSize;
    vec3 n = texture2D(u_tex, suv + vec2(tx.x, 0.0)).rgb
           + texture2D(u_tex, suv - vec2(tx.x, 0.0)).rgb
           + texture2D(u_tex, suv + vec2(0.0, tx.y)).rgb
           + texture2D(u_tex, suv - vec2(0.0, tx.y)).rgb;
    rgb = clamp(rgb + k * (rgb - n * 0.25), 0.0, 1.0);
  }

  gl_FragColor = vec4(rgb * base.a, base.a);
}`;

  const state = {
    speed: parseFloat(host.dataset.liquidSpeed) || 1,
    intensity: parseFloat(host.dataset.liquidIntensity ?? "1"),
    sharpen: parseFloat(host.dataset.liquidSharpen ?? "0.35"),
  };
  if (!Number.isFinite(state.intensity)) state.intensity = 1;
  if (!Number.isFinite(state.sharpen)) state.sharpen = 0.35;

  let gl, prog, canvas, loc, raf = 0, running = false;
  let visible = true, inView = true, simTime = 0, last = 0;
  let sizeDirty = true, tex = null, devSize = null;
  const FRAME_MS = 1000 / 30; // slow motion: 30fps is indistinguishable and halves GPU work

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  // silhouette bounds from the alpha channel (texture uv, y up)
  function measureSilhouette(source) {
    const N = 128;
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, N, N);
    const a = ctx.getImageData(0, 0, N, N).data;
    let x0 = N, y0 = N, x1 = -1, y1 = -1;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++)
        if (a[(y * N + x) * 4 + 3] > 127) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
    if (x1 < 0) return { c: [0.5, 0.5], r: [0.42, 0.42] };
    const cx = (x0 + x1 + 1) / 2 / N, cy = 1 - (y0 + y1 + 1) / 2 / N;
    return { c: [cx, cy], r: [(x1 - x0 + 1) / 2 / N, (y1 - y0 + 1) / 2 / N] };
  }

  function init() {
    canvas = document.createElement("canvas");
    canvas.className = "sphere-liquid";
    canvas.setAttribute("aria-hidden", "true");

    gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    });
    if (!gl) return false;

    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    // NPOT-safe in WebGL1 (image is uploaded in resize(), at canvas size)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    loc = {
      tex: gl.getUniformLocation(prog, "u_tex"),
      time: gl.getUniformLocation(prog, "u_time"),
      intensity: gl.getUniformLocation(prog, "u_intensity"),
      texSize: gl.getUniformLocation(prog, "u_texSize"),
      sharpen: gl.getUniformLocation(prog, "u_sharpen"),
      center: gl.getUniformLocation(prog, "u_center"),
      radius: gl.getUniformLocation(prog, "u_radius"),
    };
    gl.uniform1i(loc.tex, 0);

    gl.clearColor(0, 0, 0, 0);

    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      teardown();
    });

    img.parentNode.appendChild(canvas);
    // device-pixel-content-box gives the exact physical pixel size, so the
    // canvas is never stretched by a fraction of a pixel (which blurs it)
    const ro = new ResizeObserver(([entry]) => {
      const dp = entry.devicePixelContentBoxSize && entry.devicePixelContentBoxSize[0];
      devSize = dp ? [dp.inlineSize, dp.blockSize] : null;
      sizeDirty = true;
      if (!running) draw();
    });
    try { ro.observe(canvas, { box: "device-pixel-content-box" }); }
    catch { ro.observe(canvas); } // Safari

    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    }).observe(host);
    document.addEventListener("visibilitychange", () => {
      visible = document.visibilityState === "visible";
      sync();
    });
    return true;
  }

  // Full device resolution (capped at 3x). Layout size, not the bounding
  // rect, so the entrance scale / float transform never lowers the resolution.
  function resize() {
    sizeDirty = false;
    let w, h;
    if (devSize && window.devicePixelRatio <= 3) {
      [w, h] = devSize;
    } else {
      // fractional layout size (clientWidth rounds; the bounding rect includes transforms)
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const cs = getComputedStyle(canvas);
      w = Math.round(parseFloat(cs.width) * dpr);
      h = Math.round(parseFloat(cs.height) * dpr);
    }
    w = Math.max(1, w);
    h = Math.max(1, h);
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);

    // object-fit: contain, done once on the CPU with the browser's best resampler
    const src = document.createElement("canvas");
    src.width = w;
    src.height = h;
    const ctx = src.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.uniform2f(loc.texSize, w, h);

    const sil = measureSilhouette(src);
    gl.uniform2f(loc.center, sil.c[0], sil.c[1]);
    gl.uniform2f(loc.radius, sil.r[0], sil.r[1]);
  }

  function draw() {
    if (!gl) return;
    if (sizeDirty) resize();
    gl.uniform1f(loc.time, simTime);
    gl.uniform1f(loc.intensity, state.intensity);
    gl.uniform1f(loc.sharpen, state.sharpen);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!last) last = now;
    const dt = now - last;
    if (dt < FRAME_MS - 2) return;
    last = now;
    simTime += Math.min(dt, 100) / 1000 * state.speed; // clamp so tab switches don't jump
    draw();
  }

  function sync() {
    const should = gl && visible && inView && !reduceMotion.matches;
    if (should && !running) {
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  }

  function teardown() {
    running = false;
    cancelAnimationFrame(raf);
    host.classList.remove("is-liquid");
    gl = null;
  }

  async function start() {
    if (gl || reduceMotion.matches) return;
    try {
      if (!img.complete || !img.naturalWidth) await img.decode();
      if (!init()) { host.classList.add("no-liquid"); return; } // no WebGL
      draw(); // first frame before revealing, so there's no blank flash
      host.classList.add("is-liquid");
      sync();
    } catch (err) {
      teardown();
      if (canvas) canvas.remove();
      host.classList.add("no-liquid");
      console.warn("sphere-liquid: falling back to static image", err);
    }
  }

  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) {
      sync();
      host.classList.remove("is-liquid");
    } else if (gl) {
      host.classList.add("is-liquid");
      sync();
    } else {
      start();
    }
  });

  window.sphereLiquid = {
    set({ speed, intensity, sharpen } = {}) {
      if (Number.isFinite(speed)) state.speed = Math.max(0, speed);
      if (Number.isFinite(sharpen)) state.sharpen = Math.max(0, sharpen);
      if (Number.isFinite(intensity)) state.intensity = Math.max(0, intensity);
      if (!running) draw();
    },
    get: () => ({ ...state }),
  };

  start();
})();
