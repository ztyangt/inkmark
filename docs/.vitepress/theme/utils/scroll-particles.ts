/**
 * InkMark 首页「渐进滚动粒子合成」特效
 * 参考 mte.imalun.com 的 Sandstorm ParticleScroll 双模式架构：
 * 1. 优先 HTML-in-Canvas + WebGL2：真实 DOM 作为内容纹理，粒子直接采样真实像素
 * 2. 降级 WebGL1：将 Hero 之后区块手绘栅格化为彩色沙粒，按行进度交叉淡入
 * 两者均保留原生滚动条、Hero 不参与粒子化，并按滚动位置逐行合成 / 逆向拆分
 */

import {
  createHtmlInCanvasParticles,
  supportsHtmlInCanvas,
} from './html-in-canvas-particles';

const HASH = `
float hash (vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}`;

const VERT_SRC = `
precision mediump float;
attribute vec2 a_home;
attribute vec4 a_color;

uniform sampler2D uRowTex;
uniform vec2 uRes;
uniform float uDensity;
uniform float uRowCount;
uniform float uRowStep;
uniform float uWinStart;
uniform float uStagger;
uniform float uSpread;
uniform float uGravity;
uniform float uDrift;
uniform float uSwirl;
uniform float uTime;
uniform float uFade;
uniform float uSize;
uniform float uDpr;
uniform float uLag;
uniform float uScroll;

varying float vAlpha;
varying float vMerge;
varying vec3 vColor;

${HASH}

void main() {
  vec2 home = vec2(a_home.x, a_home.y - uScroll);
  float cullPad = uSpread + uSwirl + 140.0;
  if (home.y < -cullPad || home.y > uRes.y + cullPad) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vMerge = 0.0;
    vColor = vec3(0.0);
    return;
  }

  float localRow = floor(a_home.y / uRowStep) - uWinStart;
  float rowU = (clamp(localRow, 0.0, max(uRowCount - 1.0, 1.0)) + 0.5) / max(uRowCount, 1.0);
  float p = texture2D(uRowTex, vec2(rowU, 0.5)).r;

  vec2 cell = floor(a_home / uDensity);
  float h1 = hash(cell);
  float h2 = hash(cell + vec2(1.7, 9.1));
  float h3 = hash(cell + vec2(5.5, 2.9));
  float h4 = hash(cell + vec2(8.4, 4.2));

  float d = h1 * uStagger;
  float t = clamp((p - d) / max(1.0 - d, 0.001), 0.0, 1.0);
  float e = 1.0 - pow(1.0 - t, 3.0);

  if (t >= 0.88) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vMerge = 0.0;
    vColor = vec3(0.0);
    return;
  }

  vec2 dir = normalize(vec2(h2 - 0.5, h3 - 0.5) + vec2(0.0001, 0.0));
  float reach = 0.08 + 0.92 * pow(h4, 2.4);
  vec2 off = dir * uSpread * reach;
  off.y += uGravity * uSpread * (0.25 + 0.75 * h4);

  vec2 scat = home + off;
  vec2 pos = mix(scat, home, e);

  vec2 perp = vec2(-dir.y, dir.x);
  pos += perp * (h2 - 0.5) * 2.0 * uSwirl * sin(e * 3.14159);

  float tt = uTime * uDrift;
  float calm = 1.0 - e;
  float amp = calm * calm * (uSpread * 0.028 + 1.0);
  pos += vec2(
    sin(tt * (1.2 + 1.6 * h2) + h3 * 40.0),
    cos(tt * (1.1 + 1.7 * h3) + h2 * 40.0)
  ) * amp;

  pos.y += uLag * calm * calm * (0.3 + 0.5 * h4);

  float grow = smoothstep(0.4, 0.85, e);
  float sizeCss = mix(uSize, uDensity * 1.05, grow);
  float landFade = 1.0 - smoothstep(0.56, 0.88, t);

  vAlpha = a_color.a * mix(uFade, 1.0, e) * landFade;
  vMerge = smoothstep(0.55, 0.84, t);
  vColor = a_color.rgb;

  gl_Position = vec4(pos.x / uRes.x * 2.0 - 1.0, 1.0 - pos.y / uRes.y * 2.0, 0.0, 1.0);
  gl_PointSize = max(sizeCss * uDpr, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying float vAlpha;
varying float vMerge;
varying vec3 vColor;
void main() {
  if (vAlpha <= 0.01) discard;
  vec2 o = gl_PointCoord - 0.5;
  float circle = 1.0 - smoothstep(0.26, 0.5, length(o));
  float mask = mix(circle, 1.0, vMerge);
  float a = vAlpha * mask;
  if (a <= 0.01) discard;
  gl_FragColor = vec4(vColor, a);
}
`;

const CFG = {
  point: 0.84,
  band: 380,
  size: 1.35,
  spread: 560,
  gravity: 0.1,
  drift: 1,
  swirl: 210,
  stagger: 0.72,
  fade: 0.88,
  settle: 1.05,
  smoothing: 0.48,
};

const ROW_STEP = 4;
const TARGET_SELECTOR = [
  '.im-section-head',
  '.im-spotlight',
  '.im-spec-item',
  '.im-kpis',
  '.im-theme-toolbar',
  '.im-compare',
  '.im-theme-notes',
  '.im-code-card',
  '.im-ability',
  '.im-cta-panel',
].join(', ');

export interface ScrollParticlesHandle {
  mode?: 'html-in-canvas' | 'webgl-fallback' | 'none';
  rebuild(): void;
  destroy(): void;
}

interface Batch {
  el: HTMLElement;
  docTop: number;
  docBot: number;
  height: number;
  offset: number;
  count: number;
  lastAlpha: number;
  lastPtrNone: boolean;
}

function parseAlpha(colorStr: string): number {
  if (!colorStr || colorStr === 'transparent' || colorStr === 'none') return 0;
  const m = colorStr.match(/rgba?\(([^)]+)\)/);
  if (!m) return 1;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 4) return 1;
  const a = parseFloat(parts[3]);
  return Number.isFinite(a) ? a : 1;
}

function drawBoxShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  ctx.beginPath();
  if (radius > 0.5) {
    const r = Math.min(radius, w * 0.5, h * 0.5);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  } else {
    ctx.rect(x, y, w, h);
  }
}

function computeBaselineY(
  ctx: CanvasRenderingContext2D,
  txt: string,
  rect: DOMRect,
  baseTop: number,
  fontSize: number,
): number {
  const m = ctx.measureText(txt);
  const ascent = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || fontSize * 0.82;
  const descent = m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || fontSize * 0.2;
  const padTop = (rect.height - (ascent + descent)) * 0.5;
  return rect.top - baseTop + padTop + ascent;
}

function drawTextNode(
  ctx: CanvasRenderingContext2D,
  node: Text,
  parentCs: CSSStyleDeclaration,
  baseLeft: number,
  baseTop: number,
): void {
  const raw = node.nodeValue;
  if (!raw || !raw.trim()) return;
  const fontSize = parseFloat(parentCs.fontSize) || 14;
  const fontStyle = parentCs.fontStyle && parentCs.fontStyle !== 'normal' ? `${parentCs.fontStyle} ` : '';
  ctx.font = `${fontStyle}${parentCs.fontWeight || '400'} ${fontSize}px ${parentCs.fontFamily || 'sans-serif'}`;
  ctx.fillStyle = parentCs.color || '#ffffff';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  const range = document.createRange();
  range.selectNodeContents(node);
  const rects = range.getClientRects();
  if (!rects.length) return;

  const ws = parentCs.whiteSpace || 'normal';
  const preserveNewlines = ws === 'pre' || ws === 'pre-wrap' || ws === 'pre-line';

  if (rects.length === 1 && !preserveNewlines) {
    const r = rects[0];
    const txt = raw.replace(/\s+/g, ' ').trim();
    if (txt) ctx.fillText(txt, r.left - baseLeft, computeBaselineY(ctx, txt, r, baseTop, fontSize));
    return;
  }

  if (preserveNewlines) {
    let idx = 0;
    const lines = raw.split('\n');
    for (const line of lines) {
      const end = idx + line.length;
      if (line.length > 0) {
        range.setStart(node, idx);
        range.setEnd(node, end);
        const lr = range.getClientRects()[0];
        if (lr && lr.width > 0) {
          ctx.fillText(line, lr.left - baseLeft, computeBaselineY(ctx, line, lr, baseTop, fontSize));
        }
      }
      idx = end + 1;
    }
    return;
  }

  const len = raw.length;
  let pos = 0;
  while (pos < len) {
    while (pos < len && /\s/.test(raw[pos])) pos++;
    if (pos >= len) break;
    range.setStart(node, pos);
    range.setEnd(node, Math.min(len, pos + 1));
    const firstRect = range.getClientRects()[0];
    if (!firstRect) {
      pos++;
      continue;
    }
    const lineTop = firstRect.top;
    let lo = pos + 1;
    let hi = len;
    let best = pos + 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      range.setStart(node, pos);
      range.setEnd(node, mid);
      const rs = range.getClientRects();
      if (rs.length <= 1 && (!rs[0] || Math.abs(rs[0].top - lineTop) < firstRect.height * 0.6)) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const slice = raw.slice(pos, best).replace(/\s+/g, ' ').trim();
    if (slice) {
      range.setStart(node, pos);
      range.setEnd(node, best);
      const lr = range.getClientRects()[0] || firstRect;
      ctx.fillText(slice, lr.left - baseLeft, computeBaselineY(ctx, slice, lr, baseTop, fontSize));
    }
    pos = Math.max(best, pos + 1);
  }
}

function drawInlineSvg(ctx: CanvasRenderingContext2D, svgEl: SVGElement, baseLeft: number, baseTop: number): void {
  const sr = svgEl.getBoundingClientRect();
  if (sr.width < 2 || sr.height < 2) return;
  const vb = (svgEl.getAttribute('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const vbW = vb.length === 4 && vb[2] > 0 ? vb[2] : sr.width;
  const vbH = vb.length === 4 && vb[3] > 0 ? vb[3] : sr.height;
  const scale = Math.min(sr.width / vbW, sr.height / vbH);
  ctx.save();
  ctx.translate(sr.left - baseLeft + (sr.width - vbW * scale) * 0.5, sr.top - baseTop + (sr.height - vbH * scale) * 0.5);
  ctx.scale(scale, scale);
  svgEl.querySelectorAll('path, circle, text').forEach((child) => {
    const cs = getComputedStyle(child);
    const tag = child.tagName.toLowerCase();
    const fill = cs.fill && cs.fill !== 'none' ? cs.fill : null;
    const stroke = cs.stroke && cs.stroke !== 'none' ? cs.stroke : null;
    if (tag === 'path') {
      const d = child.getAttribute('d');
      if (!d) return;
      const p2d = new Path2D(d);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill(p2d);
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = Math.max(1.2, parseFloat(cs.strokeWidth) || 1.6);
        ctx.stroke(p2d);
      }
    } else if (tag === 'circle') {
      ctx.beginPath();
      ctx.arc(
        parseFloat(child.getAttribute('cx')) || 0,
        parseFloat(child.getAttribute('cy')) || 0,
        parseFloat(child.getAttribute('r')) || 0,
        0,
        Math.PI * 2,
      );
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
    } else if (tag === 'text') {
      ctx.font = `500 ${parseFloat(child.getAttribute('font-size')) || 11}px ${cs.fontFamily || 'monospace'}`;
      ctx.fillStyle = fill || cs.color || '#ccc';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(child.textContent || '', parseFloat(child.getAttribute('x')) || 0, parseFloat(child.getAttribute('y')) || 0);
    }
  });
  ctx.restore();
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(edge1 - edge0, 1e-4)));
  return t * t * (3 - 2 * t);
}

/** 启动首页滚动粒子合成，返回控制句柄；不支持时直接显示原始内容 */
function initWebGLFallbackParticles(): ScrollParticlesHandle {
  const noop: ScrollParticlesHandle = { mode: 'none', rebuild() {}, destroy() {} };
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return noop;

  const canvas = document.createElement('canvas');
  canvas.className = 'im-scroll-particles';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const gl =
    canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    }) || (canvas.getContext('experimental-webgl', { alpha: true, depth: false }) as WebGLRenderingContext | null);
  if (!gl) {
    canvas.remove();
    return noop;
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    canvas.remove();
    return noop;
  }
  const program = gl.createProgram();
  if (!program) {
    canvas.remove();
    return noop;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    canvas.remove();
    return noop;
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  const locHome = gl.getAttribLocation(program, 'a_home');
  const locColor = gl.getAttribLocation(program, 'a_color');
  const u = {
    rowTex: gl.getUniformLocation(program, 'uRowTex'),
    res: gl.getUniformLocation(program, 'uRes'),
    density: gl.getUniformLocation(program, 'uDensity'),
    rowCount: gl.getUniformLocation(program, 'uRowCount'),
    rowStep: gl.getUniformLocation(program, 'uRowStep'),
    winStart: gl.getUniformLocation(program, 'uWinStart'),
    stagger: gl.getUniformLocation(program, 'uStagger'),
    spread: gl.getUniformLocation(program, 'uSpread'),
    gravity: gl.getUniformLocation(program, 'uGravity'),
    drift: gl.getUniformLocation(program, 'uDrift'),
    swirl: gl.getUniformLocation(program, 'uSwirl'),
    time: gl.getUniformLocation(program, 'uTime'),
    fade: gl.getUniformLocation(program, 'uFade'),
    size: gl.getUniformLocation(program, 'uSize'),
    dpr: gl.getUniformLocation(program, 'uDpr'),
    lag: gl.getUniformLocation(program, 'uLag'),
    scroll: gl.getUniformLocation(program, 'uScroll'),
  };

  const posBuf = gl.createBuffer();
  const colBuf = gl.createBuffer();
  const rowTex = gl.createTexture();
  if (!posBuf || !colBuf || !rowTex) {
    canvas.remove();
    return noop;
  }
  gl.bindTexture(gl.TEXTURE_2D, rowTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const offCanvas = document.createElement('canvas');
  const offCtx = offCanvas.getContext('2d', { willReadFrequently: true });

  const host = document.querySelector<HTMLElement>('.home-layout');
  host?.classList.add('has-scroll-particles');
  document.documentElement.classList.add('has-particle-fallback');

  let targets: HTMLElement[] = [];
  let heroBottom = 0;
  let viewW = 1;
  let viewH = 1;
  let dpr = 1;
  let activeStep = 2.5;
  let batches: Batch[] = [];
  let rowProgress = new Float32Array(0);
  let rowWindowBytes = new Uint8Array(0);
  let rowTexWidth = 0;
  let scrollSmooth = window.scrollY || 0;
  let lastScrollY = scrollSmooth;
  let lag = 0;
  let speedSmooth = 0;
  let disperseHold = 0;
  // 滚动停歇后自动收尾并停机，避免粒子带一直停留在视口底部
  const IDLE_HOLD = 0.35;
  const FINISH_TIME = 1.2;
  let idleAfterScroll = 0;
  let finishProgress = 0;
  let finishRate = 1 / FINISH_TIME;
  // 停机后重新滚动时短暂解除向下粘滞，让新视口的行重新形成粒子波前
  let resumeGrace = 0;
  let destroyed = false;
  const startTime = performance.now();
  let lastTime = startTime;
  let rafId = 0;
  let rebuildJobId = 0;
  let rebuildTid = 0;

  function syncHeroBottom(): void {
    const heroEl = document.querySelector<HTMLElement>('.im-hero');
    heroBottom = heroEl ? Math.max(0, heroEl.getBoundingClientRect().bottom + (window.scrollY || 0)) : 0;
  }

  function syncTargets(): void {
    const all = Array.from(document.querySelectorAll<HTMLElement>(TARGET_SELECTOR)).filter((el) => !el.closest('.im-hero'));
    // 去掉嵌套重复目标（父元素已栅格化时不再重复处理子元素）
    targets = all.filter((el) => !all.some((other) => other !== el && other.contains(el)));
    targets.forEach((el) => {
      if (el.dataset.imParticleTarget === '1') return;
      el.dataset.imParticleTarget = '1';
      if (el.getBoundingClientRect().top > (window.innerHeight || 900) * 0.86) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      } else {
        el.style.opacity = '1';
      }
    });
  }

  function resize(): void {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    viewW = Math.max(1, document.documentElement.clientWidth || window.innerWidth);
    viewH = Math.max(1, window.innerHeight);
    const cw = Math.round(viewW * dpr);
    const ch = Math.round(viewH * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      gl!.viewport(0, 0, cw, ch);
    }
    syncHeroBottom();
  }

  function rasterizeTarget(el: HTMLElement, step: number): Omit<Batch, 'offset'> & { ptsPos: number[]; ptsCol: number[] } | null {
    if (!offCtx) return null;
    const rect = el.getBoundingClientRect();
    const w = Math.ceil(rect.width);
    const h = Math.ceil(rect.height);
    if (w < 24 || h < 16) return null;
    if (offCanvas.width < w || offCanvas.height < h) {
      offCanvas.width = Math.max(offCanvas.width, w);
      offCanvas.height = Math.max(offCanvas.height, h);
    }
    offCtx.clearRect(0, 0, w, h);
    const baseLeft = rect.left;
    const baseTop = rect.top;

    const walk = (node: Node, isRoot: boolean): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.parentElement) {
          drawTextNode(offCtx!, node as Text, getComputedStyle(node.parentElement), baseLeft, baseTop);
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const elNode = node as HTMLElement;
      if (elNode.tagName === 'CANVAS') return;
      const cs = getComputedStyle(elNode);
      if (cs.display === 'none' || cs.visibility === 'hidden' || (!isRoot && parseFloat(cs.opacity) < 0.05)) return;
      if (elNode.tagName.toLowerCase() === 'svg') {
        drawInlineSvg(offCtx!, elNode as unknown as SVGElement, baseLeft, baseTop);
        return;
      }
      const nr = elNode.getBoundingClientRect();
      if (nr.width > 0 && nr.height > 0) {
        const x = nr.left - baseLeft;
        const y = nr.top - baseTop;
        const radius = parseFloat(cs.borderTopLeftRadius) || 0;
        if (!isRoot && parseAlpha(cs.backgroundColor) > 0.04 && nr.width * nr.height < 42000) {
          drawBoxShape(offCtx!, x, y, nr.width, nr.height, radius);
          offCtx!.fillStyle = cs.backgroundColor;
          offCtx!.fill();
        }
        const bw = parseFloat(cs.borderTopWidth) || 0;
        if (bw > 0 && parseAlpha(cs.borderTopColor) > 0.05) {
          drawBoxShape(offCtx!, x + 0.5, y + 0.5, Math.max(0, nr.width - 1), Math.max(0, nr.height - 1), radius);
          offCtx!.strokeStyle = cs.borderTopColor;
          offCtx!.lineWidth = Math.max(1.2, bw);
          offCtx!.stroke();
        }
      }
      for (let child = elNode.firstChild; child; child = child.nextSibling) walk(child, false);
    };
    walk(el, true);

    const img = offCtx.getImageData(0, 0, w, h).data;
    const docLeft = baseLeft + (window.scrollX || 0);
    const docTop = baseTop + (window.scrollY || 0);
    const ptsPos: number[] = [];
    const ptsCol: number[] = [];
    const s = Math.max(2, Math.round(step));
    for (let y = 0; y < h; y += s) {
      const yMax = Math.min(h, y + s);
      for (let x = 0; x < w; x += s) {
        const xMax = Math.min(w, x + s);
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumA = 0;
        let maxA = 0;
        for (let py = y; py < yMax; py++) {
          const rowOff = py * w * 4;
          for (let px = x; px < xMax; px++) {
            const idx = rowOff + px * 4;
            const a = img[idx + 3];
            if (a > 0) {
              sumR += img[idx] * a;
              sumG += img[idx + 1] * a;
              sumB += img[idx + 2] * a;
              sumA += a;
              if (a > maxA) maxA = a;
            }
          }
        }
        if (maxA < 22 || sumA <= 0) continue;
        const avgA = sumA / ((xMax - x) * (yMax - y));
        ptsPos.push(docLeft + (x + xMax) * 0.5, docTop + (y + yMax) * 0.5);
        ptsCol.push(
          Math.round(sumR / sumA),
          Math.round(sumG / sumA),
          Math.round(sumB / sumA),
          Math.min(255, Math.round(avgA * 0.65 + maxA * 0.45)),
        );
      }
    }
    return { el, docTop, docBot: docTop + h, height: h, count: ptsPos.length / 2, ptsPos, ptsCol, lastAlpha: 0, lastPtrNone: true };
  }

  function rebuildAsync(): void {
    const jobId = ++rebuildJobId;
    syncHeroBottom();
    syncTargets();
    const prevMap = new Map(batches.map((b) => [b.el, b]));
    const step = window.innerWidth < 720 ? 3 : 2;
    const rawBatches: Batch[] = [];
    const posParts: number[][] = [];
    const colParts: number[][] = [];
    let totalPts = 0;
    let idx = 0;
    const chunk = (): void => {
      if (destroyed || jobId !== rebuildJobId) return;
      const end = performance.now() + 4.5;
      while (idx < targets.length && performance.now() < end) {
        const res = rasterizeTarget(targets[idx++], step);
        if (!res) continue;
        const prev = prevMap.get(res.el);
        const curOp = prev ? prev.lastAlpha : parseFloat(res.el.style.opacity) || 0;
        const { ptsPos, ptsCol, ...batch } = res;
        posParts.push(ptsPos);
        colParts.push(ptsCol);
        rawBatches.push({ ...batch, offset: totalPts, lastAlpha: curOp, lastPtrNone: curOp < 0.05 });
        totalPts += res.count;
      }
      if (idx < targets.length) {
        requestAnimationFrame(chunk);
        return;
      }
      activeStep = step;
      const posArr = new Float32Array(totalPts * 2);
      const colArr = new Uint8Array(totalPts * 4);
      for (let i = 0; i < rawBatches.length; i++) {
        posArr.set(posParts[i], rawBatches[i].offset * 2);
        colArr.set(colParts[i], rawBatches[i].offset * 4);
      }
      batches = rawBatches;
      gl!.bindBuffer(gl!.ARRAY_BUFFER, posBuf);
      gl!.bufferData(gl!.ARRAY_BUFFER, posArr, gl!.STATIC_DRAW);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, colBuf);
      gl!.bufferData(gl!.ARRAY_BUFFER, colArr, gl!.STATIC_DRAW);
      wake();
    };
    requestAnimationFrame(chunk);
  }

  function scheduleRebuild(delay = 140): void {
    window.clearTimeout(rebuildTid);
    rebuildTid = window.setTimeout(() => {
      if (!destroyed) {
        resize();
        rebuildAsync();
      }
    }, delay);
  }

  function rowTargetFor(docRowY: number, h: number, maxScroll: number, point: number, band: number): number {
    if (docRowY <= heroBottom) return 1;
    let line = point * h;
    if (maxScroll <= 1) line = h + band;
    else {
      const endP = Math.min(Math.max((scrollSmooth - (maxScroll - h * 0.5)) / (h * 0.5), 0), 1);
      line += (h + band - line) * endP * endP;
    }
    return Math.min(Math.max((line + band - (docRowY - scrollSmooth)) / band, 0), 1);
  }

  function render(now: number): void {
    if (destroyed) {
      rafId = 0;
      return;
    }
    if (document.hidden) {
      rafId = 0;
      return;
    }
    const rawDt = Math.max(0.001, (now - lastTime) * 0.001);
    const dt = Math.min(0.05, rawDt);
    lastTime = now;
    const rawY = window.scrollY || 0;
    const deltaY = rawY - lastScrollY;
    lastScrollY = rawY;
    const vh = viewH || window.innerHeight;

    // 滚动速度自适应：滚得越快，追随与合成/拆分收敛越快，避免视口滑过后仍是一片散沙
    const instantSpeed = Math.abs(deltaY) / rawDt;
    const rise = 1 - Math.exp(-rawDt / 0.035);
    const fall = 1 - Math.exp(-rawDt / 0.22);
    speedSmooth += (instantSpeed - speedSmooth) * (instantSpeed > speedSmooth ? rise : fall);
    const speedBoost = 1 + Math.min(speedSmooth / 900, 5);
    const fastScroll = speedSmooth > 1600 || Math.abs(deltaY) > vh * 0.35;
    const fastExcess = Math.max(0, speedSmooth - 600);
    const band = Math.max(CFG.band / (1 + fastExcess / 2200), 320);
    const point = Math.min(CFG.point + 0.08 * Math.min(fastExcess / 2400, 1), 0.76);
    if (deltaY < -0.5) disperseHold = 0.6;
    else disperseHold = Math.max(0, disperseHold - rawDt);
    resumeGrace = Math.max(0, resumeGrace - rawDt);
    const allowDisperse = disperseHold > 0 || resumeGrace > 0;

    // 滚动停歇计时：稍微留一段余韵，再按停前速度平滑收尾并停机，不让粒子一直停留
    if (deltaY !== 0) {
      idleAfterScroll = 0;
      finishProgress = 0;
      finishRate = (1 + Math.min(speedSmooth / 1200, 0.8)) / FINISH_TIME;
    } else if (disperseHold <= 0 && resumeGrace <= 0) {
      idleAfterScroll += rawDt;
      if (idleAfterScroll > IDLE_HOLD) {
        finishProgress = Math.min(1, finishProgress + rawDt * finishRate);
      }
    }

    scrollSmooth += (rawY - scrollSmooth) * (1 - Math.exp(-dt / (CFG.smoothing / speedBoost)));
    const maxLagPx = Math.min(vh * 0.12, 120) * (1 - 0.75 * Math.min(speedSmooth / 2200, 1));
    if (Math.abs(rawY - scrollSmooth) > maxLagPx) {
      scrollSmooth = rawY - Math.sign(rawY - scrollSmooth) * maxLagPx;
    }
    const lagCap = 400 / (1 + speedSmooth / 2200);
    lag = Math.max(-lagCap, Math.min(lagCap, lag + deltaY)) * Math.exp(-dt / (0.22 / Math.sqrt(speedBoost)));

    const docH = Math.max(vh, document.documentElement.scrollHeight);
    const maxScroll = Math.max(0, docH - vh);
    const winStart = Math.floor(rawY / ROW_STEP);
    const winLen = Math.ceil(vh / ROW_STEP) + 4;
    const docRows = Math.max(1, Math.ceil(docH / ROW_STEP));

    if (rowProgress.length !== docRows) {
      const next = new Float32Array(docRows);
      for (let i = 0; i < docRows; i++) next[i] = rowTargetFor((i + 0.5) * ROW_STEP, vh, maxScroll, point, band);
      rowProgress = next;
    }
    if (rowWindowBytes.length !== winLen * 4) rowWindowBytes = new Uint8Array(winLen * 4);

    let rowsAnimating = false;
    let minP = 1;
    const settle = Math.max(CFG.settle / speedBoost, 0.08);
    // 收尾用 smoothstep 缓动，柔和贴合成清晰内容，避免最后一帧突然跳变
    const ease = finishProgress > 0 ? finishProgress * finishProgress * (3 - 2 * finishProgress) : 0;
    const stepUp = Math.max(dt / settle, fastScroll ? 0.12 : 0, finishProgress > 0 ? dt / 0.6 : 0);
    const stepDown = Math.max(dt / (settle * 0.6), fastScroll ? 0.18 : 0);
    // 粒子剔除范围（spread + swirl + pad）内都参与收尾，确保视口外邻近散沙也会消失
    const finishSpan = Math.max(band, CFG.spread + CFG.swirl + 140);
    for (let i = 0; i < docRows; i++) {
      const docRowY = (i + 0.5) * ROW_STEP;
      let target = rowTargetFor(docRowY, vh, maxScroll, point, band);
      let p = rowProgress[i];
      const screenY = docRowY - rawY;
      const inWin = screenY > -band && screenY < vh + band;
      const inFinish = screenY > -finishSpan && screenY < vh + finishSpan;
      // 向下滚动或静止时不因速度回落把已合成行重新拆散；收尾统一交由缓动推进，避免突然收掉
      if (!allowDisperse && target < p) target = p;
      // 只收束视口及邻近可见范围内的粒子；更远的行保持待合成状态，继续向下滚动时仍会重现波前
      if (finishProgress > 0 && inFinish) target = target + (1 - target) * ease;
      if (p !== target) {
        if (!inWin) p = target;
        else {
          if (p < target) {
            p = Math.min(p + stepUp, target);
            // 仅在肉眼不可见的极小差距时吸附，杜绝最后一帧突跳
            if (finishProgress >= 1 && 1 - p < 0.003) p = 1;
          } else p = Math.max(p - stepDown, target);
          if (p !== target) rowsAnimating = true;
        }
        rowProgress[i] = p;
      }
      if (i >= winStart && i < winStart + winLen && p < minP) minP = p;
    }
    for (let j = 0; j < winLen; j++) {
      const idx = winStart + j;
      const byte = Math.max(0, Math.min(255, Math.round((idx >= 0 && idx < docRows ? rowProgress[idx] : 1) * 255)));
      const off = j * 4;
      rowWindowBytes[off] = byte;
      rowWindowBytes[off + 1] = byte;
      rowWindowBytes[off + 2] = byte;
      rowWindowBytes[off + 3] = 255;
    }
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, rowTex);
    if (rowTexWidth !== winLen) {
      rowTexWidth = winLen;
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, winLen, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, rowWindowBytes);
    } else {
      gl!.texSubImage2D(gl!.TEXTURE_2D, 0, 0, 0, winLen, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, rowWindowBytes);
    }

    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);

    const maxRow = docRows - 1;
    const cullPad = CFG.spread + CFG.swirl + 140;
    let anyActive = false;
    let bound = false;
    for (const b of batches) {
      const rStart = Math.max(0, Math.min(maxRow, Math.floor(b.docTop / ROW_STEP)));
      const rMid = Math.max(rStart, Math.min(maxRow, Math.floor((b.docTop + b.height * 0.42) / ROW_STEP)));
      const rEnd = Math.max(rStart, Math.min(maxRow, Math.floor(b.docBot / ROW_STEP)));
      const pTop = rowProgress[rStart];
      const pMid = rowProgress[rMid];
      const pBot = rowProgress[rEnd];

      // 纯 GPU 透明度交叉淡化：不引入 CSS mask 的合成闪烁
      let alpha: number;
      if (pBot >= 0.92) alpha = 1;
      else if (pTop <= 0.22) alpha = 0;
      else alpha = Math.round(smoothstep(0.24, 0.88, pTop * 0.45 + pMid * 0.55) * 100) / 100;

      if (alpha !== b.lastAlpha) {
        b.lastAlpha = alpha;
        b.el.style.opacity = String(alpha);
      }
      const ptrNone = alpha < 0.05;
      if (ptrNone !== b.lastPtrNone) {
        b.lastPtrNone = ptrNone;
        b.el.style.pointerEvents = ptrNone ? 'none' : '';
      }

      if (pBot >= 0.96 || b.count === 0) continue;
      if (b.docBot < rawY - cullPad || b.docTop > rawY + vh + cullPad) continue;

      anyActive = true;
      if (!bound) {
        bound = true;
        gl!.useProgram(program);
        gl!.bindBuffer(gl!.ARRAY_BUFFER, posBuf);
        gl!.enableVertexAttribArray(locHome);
        gl!.vertexAttribPointer(locHome, 2, gl!.FLOAT, false, 0, 0);
        gl!.bindBuffer(gl!.ARRAY_BUFFER, colBuf);
        gl!.enableVertexAttribArray(locColor);
        gl!.vertexAttribPointer(locColor, 4, gl!.UNSIGNED_BYTE, true, 0, 0);
        gl!.uniform1i(u.rowTex, 0);
        gl!.uniform2f(u.res, viewW, vh);
        gl!.uniform1f(u.density, activeStep);
        gl!.uniform1f(u.rowCount, winLen);
        gl!.uniform1f(u.rowStep, ROW_STEP);
        gl!.uniform1f(u.winStart, winStart);
        gl!.uniform1f(u.stagger, CFG.stagger);
        gl!.uniform1f(u.spread, CFG.spread);
        gl!.uniform1f(u.gravity, CFG.gravity);
        gl!.uniform1f(u.drift, CFG.drift);
        gl!.uniform1f(u.swirl, CFG.swirl);
        gl!.uniform1f(u.time, (now - startTime) * 0.001);
        gl!.uniform1f(u.fade, CFG.fade);
        gl!.uniform1f(u.size, CFG.size);
        gl!.uniform1f(u.dpr, dpr);
        gl!.uniform1f(u.lag, lag);
        gl!.uniform1f(u.scroll, rawY);
      }
      gl!.drawArrays(gl!.POINTS, b.offset, b.count);
    }

    // 等全部粒子平滑合拢到清晰后，再同步平滑量并停机，避免收尾未完就突然归零
    if (finishProgress >= 1 && minP >= 0.996 && !rowsAnimating && !anyActive) {
      scrollSmooth = rawY;
      lag = 0;
    }
    if (rowsAnimating || anyActive || minP < 0.996 || Math.abs(rawY - scrollSmooth) > 0.35 || Math.abs(lag) > 0.35) {
      rafId = requestAnimationFrame(render);
    } else {
      rafId = 0;
      // 粒子已散尽，平滑淡出空画布，避免结束瞬间残留像素突隐
      canvas.style.transition = 'opacity 0.24s ease-out';
      canvas.style.opacity = '0';
    }
  }

  function wake(): void {
    if (destroyed || document.hidden || rafId) return;
    canvas.style.transition = 'none';
    canvas.style.opacity = '1';
    idleAfterScroll = 0;
    finishProgress = 0;
    resumeGrace = 0.25;
    lastTime = performance.now();
    rafId = requestAnimationFrame(render);
  }

  resize();
  window.addEventListener('scroll', wake, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  function onResize(): void {
    scheduleRebuild(160);
  }
  function onVisibility(): void {
    if (!document.hidden) wake();
  }

  let started = false;
  const startInit = (): void => {
    if (started || destroyed) return;
    started = true;
    rebuildAsync();
  };
  if (document.fonts && document.fonts.ready) {
    void document.fonts.ready.then(startInit);
    window.setTimeout(startInit, 500);
  } else {
    window.setTimeout(startInit, 60);
  }

  return {
    rebuild() {
      scheduleRebuild(60);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(rebuildTid);
      rebuildJobId++;
      window.removeEventListener('scroll', wake);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const el of targets) {
        el.style.opacity = '';
        el.style.pointerEvents = '';
        delete el.dataset.imParticleTarget;
      }
      host?.classList.remove('has-scroll-particles');
      document.documentElement.classList.remove('has-particle-fallback');
      canvas.remove();
    },
  };
}

export function initScrollParticles(): ScrollParticlesHandle {
  const noop: ScrollParticlesHandle = { mode: 'none', rebuild() {}, destroy() {} };
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return noop;

  if (supportsHtmlInCanvas()) {
    const layout = document.querySelector<HTMLElement>('.home-layout');
    const main = layout?.querySelector('main');
    const hero = main?.querySelector<HTMLElement>('.im-hero');
    const footer = layout?.querySelector<HTMLElement>(':scope > .im-footer');
    if (layout && main && hero) {
      const postNodes: Node[] = [];
      let cur: Node | null = hero.nextSibling;
      while (cur) {
        postNodes.push(cur);
        cur = cur.nextSibling;
      }
      const footerParent = footer?.parentNode || null;
      const footerAnchor = footer?.nextSibling || null;

      const host = document.createElement('div');
      host.className = 'ps-post-hero';
      host.id = 'ps-post-hero';
      const stage = document.createElement('div');
      stage.className = 'ps-sticky-stage';
      stage.id = 'ps-sticky-stage';
      const source = document.createElement('canvas');
      source.className = 'ps-source';
      source.id = 'ps-source';
      source.setAttribute('layoutsubtree', 'true');
      const content = document.createElement('div');
      content.className = 'ps-content';
      content.id = 'ps-content';
      const flow = document.createElement('div');
      flow.className = 'ps-flow';
      flow.id = 'ps-flow';
      const output = document.createElement('canvas');
      output.className = 'ps-output';
      output.id = 'ps-output';
      output.setAttribute('aria-hidden', 'true');

      postNodes.forEach((n) => flow.appendChild(n));
      if (footer) flow.appendChild(footer);
      content.appendChild(flow);
      source.appendChild(content);
      stage.appendChild(source);
      stage.appendChild(output);
      host.appendChild(stage);
      main.appendChild(host);
      document.documentElement.classList.add('has-particle-scroll');

      const restoreDom = () => {
        document.documentElement.classList.remove('has-particle-scroll', 'ps-scrolling');
        postNodes.forEach((n) => main.appendChild(n));
        if (footer && footerParent) footerParent.insertBefore(footer, footerAnchor);
        host.remove();
      };

      const instance = createHtmlInCanvasParticles({ host, stage, source, content, flow, output });
      if (instance) {
        const onInteract = () => window.requestAnimationFrame(() => instance.requestPaint());
        content.addEventListener('click', onInteract, { passive: true });
        content.addEventListener('input', onInteract, { passive: true });
        content.addEventListener('pointerup', onInteract, { passive: true });
        return {
          mode: 'html-in-canvas',
          rebuild() {
            window.requestAnimationFrame(() => instance.requestPaint());
          },
          destroy() {
            content.removeEventListener('click', onInteract);
            content.removeEventListener('input', onInteract);
            content.removeEventListener('pointerup', onInteract);
            instance.destroy();
            restoreDom();
          },
        };
      }
      restoreDom();
    }
  }

  return initWebGLFallbackParticles();
}
