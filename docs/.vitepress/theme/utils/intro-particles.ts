/**
 * InkMark 首页开场粒子特效
 * 约 3,000 枚沙暴粒子从漩涡聚合成品牌标志，短暂定格后随风散开，进入 Hero。
 * 优先 WebGL1 gl.POINTS，自动降级 Canvas 2D；支持 reduced-motion 与点击跳过。
 */

const VERT_SRC = `
precision mediump float;

attribute vec2 a_home;
attribute vec3 a_color;
attribute vec4 a_seed;

uniform vec2 u_res;
uniform float u_dpr;
uniform float u_in;
uniform float u_out;
uniform float u_time;
uniform float u_spread;
uniform float u_swirl;

varying vec3 v_color;
varying float v_alpha;
varying float v_merge;

const float PI = 3.14159265359;

void main() {
  float h1 = a_seed.x;
  float h2 = a_seed.y;
  float h3 = a_seed.z;
  float h4 = a_seed.w;

  float stagIn = h1 * 0.42;
  float tIn = clamp((u_in - stagIn) / max(1.0 - stagIn, 0.001), 0.0, 1.0);
  float eIn = 1.0 - pow(1.0 - tIn, 3.0);

  float stagOut = (1.0 - h1) * 0.36;
  float tOut = clamp((u_out - stagOut) / max(1.0 - stagOut, 0.001), 0.0, 1.0);
  float eOut = tOut * tOut * (2.2 - 1.2 * tOut);

  float ang = h2 * 6.2831853 + h3 * 1.4;
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 perp = vec2(-dir.y, dir.x);
  float reach = 0.14 + 0.86 * pow(h4, 1.85);

  float remIn = 1.0 - eIn;
  vec2 gatherOff = dir * u_spread * reach * remIn;
  gatherOff += perp * ((h2 - 0.5) * 2.0) * u_swirl * sin(eIn * PI);

  vec2 gustDir = normalize(dir + vec2(0.32, -0.45));
  vec2 disperseOff = gustDir * (u_spread * 1.15 * reach) * eOut;
  disperseOff += perp * ((h3 - 0.5) * 2.0) * (u_swirl * 0.85) * sin(eOut * PI);

  float shimmerAmp = (remIn + eOut) * 10.0 + 0.55;
  vec2 wind = vec2(
    sin(u_time * (3.2 + h2 * 3.5) + h3 * 30.0),
    cos(u_time * (2.8 + h3 * 3.2) + h2 * 30.0)
  ) * shimmerAmp;

  vec2 center = u_res * 0.5;
  vec2 pos = center + a_home + gatherOff + disperseOff + wind;

  vec2 ndc = (pos / u_res) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);

  float crystal = eIn * (1.0 - eOut);
  float pxSize = mix(1.8, 3.4, crystal);
  gl_PointSize = clamp(pxSize * u_dpr, 1.6, 7.5);

  float aIn = smoothstep(0.0, 0.24, tIn);
  float aOut = 1.0 - smoothstep(0.35, 1.0, tOut);
  v_alpha = aIn * aOut * mix(0.75, 1.0, crystal);
  v_merge = smoothstep(0.72, 0.96, crystal);
  v_color = a_color;
}
`;

const FRAG_SRC = `
precision mediump float;

varying vec3 v_color;
varying float v_alpha;
varying float v_merge;

void main() {
  if (v_alpha <= 0.01) discard;
  vec2 o = gl_PointCoord - 0.5;
  float circle = 1.0 - smoothstep(0.24, 0.5, length(o));
  float mask = mix(circle, 1.0, v_merge);
  float a = v_alpha * mask;
  if (a <= 0.01) discard;
  gl_FragColor = vec4(v_color, a);
}
`;

function seededHash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface ParticleData {
  /** 交错存储：homeX, homeY, r, g, b, h1, h2, h3, h4 */
  verts: Float32Array;
  count: number;
}

/** 栅格化 InkMark 标志并采样彩色粒子目标点 */
async function sampleLogo(logoSrc: string): Promise<ParticleData> {
  const S = 128;
  const off = document.createElement('canvas');
  off.width = S;
  off.height = S;
  const ctx = off.getContext('2d', { willReadFrequently: true });

  if (ctx) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = logoSrc;
    });
    if (img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, 0, 0, S, S);
    } else {
      drawFallbackMark(ctx, S);
    }
  }

  const small = Math.min(window.innerWidth, window.innerHeight) < 640;
  const scalePx = small ? 116 : 170;
  const verts: number[] = [];
  if (ctx) {
    const pixels = ctx.getImageData(0, 0, S, S).data;
    let seq = 1;
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const idx = (y * S + x) * 4;
        const a = pixels[idx + 3];
        if (a < 110) continue;
        // 跳过 SVG 的米白瓷砖底色，只保留墨色笔画与朱红印章
        const r0 = pixels[idx] / 255;
        const g0 = pixels[idx + 1] / 255;
        const b0 = pixels[idx + 2] / 255;
        if (r0 > 0.78 && g0 > 0.74 && b0 > 0.66) continue;
        const s = seq++;
        const jx = (seededHash(s * 1.31) - 0.5) * 1.4;
        const jy = (seededHash(s * 2.47) - 0.5) * 1.4;
        // 墨色笔画混入品牌钴蓝，浅/深背景均清晰；朱红印章保留原色
        const isInk = r0 < 0.55 && g0 < 0.55 && b0 < 0.55;
        const r = isInk ? r0 * 0.48 + 0.09 : r0;
        const g = isInk ? g0 * 0.48 + 0.42 : g0;
        const b = isInk ? b0 * 0.48 + 0.88 : b0;
        verts.push(
          ((x + jx) / S - 0.5) * scalePx,
          ((y + jy) / S - 0.5) * scalePx - 12,
          r,
          g,
          b,
          seededHash(s * 3.17),
          seededHash(s * 4.53),
          seededHash(s * 5.89),
          seededHash(s * 6.73),
        );
      }
    }
  }
  return { verts: new Float32Array(verts), count: verts.length / 9 };
}

/** SVG 不可用时，用简单墨印几何生成粒子目标 */
function drawFallbackMark(ctx: CanvasRenderingContext2D, S: number): void {
  ctx.clearRect(0, 0, S, S);
  const ink = ctx.createLinearGradient(20, 20, 100, 105);
  ink.addColorStop(0, '#333a35');
  ink.addColorStop(1, '#101512');
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(40, 22);
  ctx.bezierCurveTo(32, 42, 30, 68, 34, 98);
  ctx.lineTo(48, 96);
  ctx.bezierCurveTo(52, 66, 58, 42, 70, 24);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(72, 22);
  ctx.bezierCurveTo(92, 34, 100, 58, 92, 88);
  ctx.lineTo(78, 84);
  ctx.bezierCurveTo(84, 60, 80, 42, 64, 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d45a42';
  ctx.fillRect(84, 82, 22, 22);
}

const GATHER_END = 760;
const HOLD_END = 1160;
const TOTAL_END = 1900;

/** 播放一次开场粒子特效，返回取消函数 */
export function playIntroParticles(logoSrc: string, onDone?: () => void): () => void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    onDone?.();
    return () => {};
  }

  const overlay = document.createElement('div');
  overlay.className = 'im-intro-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  canvas.className = 'im-intro-canvas';
  overlay.appendChild(canvas);
  document.body.appendChild(overlay);

  let cancelled = false;
  let raf = 0;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    overlay.remove();
    window.removeEventListener('resize', syncSize);
    document.removeEventListener('keydown', skip);
    overlay.removeEventListener('pointerdown', skip);
    onDone?.();
  };
  const skip = () => finish();
  overlay.addEventListener('pointerdown', skip);
  document.addEventListener('keydown', skip);

  let w = window.innerWidth;
  let h = window.innerHeight;
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  const dpr = Math.min(window.devicePixelRatio || 1, gl ? 1.5 : 1);

  const syncSize = () => {
    w = Math.max(1, window.innerWidth);
    h = Math.max(1, window.innerHeight);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  };
  syncSize();
  window.addEventListener('resize', syncSize, { passive: true });

  // WebGL 程序初始化
  let program: WebGLProgram | null = null;
  let glData: { verts: Float32Array; count: number } | null = null;
  let uniforms: Record<string, WebGLUniformLocation | null> = {};
  if (gl) {
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (vs && fs) {
      program = gl.createProgram();
      if (program) {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) program = null;
      }
    }
    if (program) {
      gl.useProgram(program);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const name of ['u_res', 'u_dpr', 'u_in', 'u_out', 'u_time', 'u_spread', 'u_swirl']) {
        uniforms[name] = gl.getUniformLocation(program, name);
      }
    } else {
      program = null;
    }
  }
  const ctx2d = gl && program ? null : canvas.getContext('2d');

  void sampleLogo(logoSrc).then((data) => {
    if (cancelled || finished || !data.count) {
      finish();
      return;
    }
    if (program && gl) {
      glData = data;
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data.verts, gl.STATIC_DRAW);
      const stride = 9 * 4;
      const locHome = gl.getAttribLocation(program, 'a_home');
      const locColor = gl.getAttribLocation(program, 'a_color');
      const locSeed = gl.getAttribLocation(program, 'a_seed');
      gl.enableVertexAttribArray(locHome);
      gl.vertexAttribPointer(locHome, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(locColor);
      gl.vertexAttribPointer(locColor, 3, gl.FLOAT, false, stride, 2 * 4);
      gl.enableVertexAttribArray(locSeed);
      gl.vertexAttribPointer(locSeed, 4, gl.FLOAT, false, stride, 5 * 4);
    } else if (ctx2d) {
      // 2D 降级：抽样约 900 粒保持流畅
      const stride = Math.max(1, Math.floor(data.count / 900));
      const verts: number[] = [];
      for (let i = 0; i < data.count; i += stride) {
        verts.push(...data.verts.slice(i * 9, i * 9 + 9));
      }
      glData = { verts: new Float32Array(verts), count: verts.length / 9 };
    } else {
      finish();
      return;
    }
    const t0 = performance.now();
    const tick = (now: number) => {
      if (cancelled || finished) return;
      const elapsed = now - t0;
      if (elapsed >= TOTAL_END) {
        finish();
        return;
      }
      const uIn = Math.min(1, elapsed / GATHER_END);
      const uOut = elapsed <= HOLD_END ? 0 : Math.min(1, (elapsed - HOLD_END) / (TOTAL_END - HOLD_END));
      const time = elapsed / 1000;
      const spread = Math.max(w, h) * 0.55;
      const swirl = 160;

      if (program && gl && glData) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uniforms.u_res, w, h);
        gl.uniform1f(uniforms.u_dpr, dpr);
        gl.uniform1f(uniforms.u_in, uIn);
        gl.uniform1f(uniforms.u_out, uOut);
        gl.uniform1f(uniforms.u_time, time);
        gl.uniform1f(uniforms.u_spread, spread);
        gl.uniform1f(uniforms.u_swirl, swirl);
        gl.drawArrays(gl.POINTS, 0, glData.count);
      } else if (ctx2d && glData) {
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx2d.clearRect(0, 0, w, h);
        const v = glData.verts;
        for (let i = 0; i < glData.count; i++) {
          const o = i * 9;
          const h1 = v[o + 5], h2 = v[o + 6], h3 = v[o + 7], h4 = v[o + 8];
          const tIn = Math.min(1, Math.max(0, (uIn - h1 * 0.42) / Math.max(1 - h1 * 0.42, 0.001)));
          const eIn = 1 - Math.pow(1 - tIn, 3);
          const tOut = Math.min(1, Math.max(0, (uOut - (1 - h1) * 0.36) / Math.max(1 - (1 - h1) * 0.36, 0.001)));
          const eOut = tOut * tOut * (2.2 - 1.2 * tOut);
          const ang = h2 * Math.PI * 2 + h3 * 1.4;
          const dx = Math.cos(ang), dy = Math.sin(ang);
          const perpX = -dy, perpY = dx;
          const reach = 0.14 + 0.86 * Math.pow(h4, 1.85);
          const remIn = 1 - eIn;
          const gx = dx * spread * reach * remIn + perpX * (h2 - 0.5) * 2 * swirl * Math.sin(eIn * Math.PI);
          const gy = dy * spread * reach * remIn + perpY * (h2 - 0.5) * 2 * swirl * Math.sin(eIn * Math.PI);
          const gdx = dx + 0.32, gdy = dy - 0.45;
          const gdLen = Math.hypot(gdx, gdy) || 1;
          const dxOut = gdx / gdLen * spread * 1.15 * reach * eOut + perpX * (h3 - 0.5) * 2 * swirl * 0.85 * Math.sin(eOut * Math.PI);
          const dyOut = gdy / gdLen * spread * 1.15 * reach * eOut + perpY * (h3 - 0.5) * 2 * swirl * 0.85 * Math.sin(eOut * Math.PI);
          const shimmer = (remIn + eOut) * 10 + 0.55;
          const wx = Math.sin(time * (3.2 + h2 * 3.5) + h3 * 30) * shimmer;
          const wy = Math.cos(time * (2.8 + h3 * 3.2) + h2 * 30) * shimmer;
          const px = w / 2 + v[o] + gx + dxOut + wx;
          const py = h / 2 + v[o + 1] + gy + dyOut + wy;
          const aIn = Math.min(1, Math.max(0, tIn / 0.24));
          const aOut = 1 - Math.min(1, Math.max(0, (tOut - 0.35) / 0.65));
          const alpha = aIn * aOut * 0.9;
          if (alpha <= 0.01) continue;
          const r = Math.round(v[o + 2] * 255);
          const g = Math.round(v[o + 3] * 255);
          const b = Math.round(v[o + 4] * 255);
          ctx2d.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
          ctx2d.fillRect(px, py, 2.6, 2.6);
        }
      }
      // 遮罩在散开阶段淡出，衔接到 Hero
      const fade = uOut > 0.25 ? 1 - Math.min(1, (uOut - 0.25) / 0.75) : 1;
      overlay.style.opacity = String(fade);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  });

  return () => {
    cancelled = true;
    finish();
  };
}
