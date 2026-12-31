// Priority mode: native HTML-in-Canvas (post-Hero sticky stage) + WebGL2 Sandstorm particles.
// Mirrors the reference implementation: real DOM is painted into a canvas layout subtree and
// sampled as uContent; uRowTex carries a per-document-row assembly progress driven by scroll.

export interface HtmlInCanvasElements {
  host: HTMLElement;
  stage: HTMLElement;
  source: HTMLCanvasElement;
  content: HTMLElement;
  flow: HTMLElement;
  output: HTMLCanvasElement;
}

export interface HtmlInCanvasHandle {
  mode: 'html-in-canvas';
  requestPaint(): void;
  destroy(): void;
}

interface HtmlInCanvasContext extends CanvasRenderingContext2D {
  drawElementImage?: (content: Element, x: number, y: number) => unknown;
  reset?: () => void;
}

interface HtmlInCanvasCanvas extends HTMLCanvasElement {
  requestPaint?: () => void;
  onpaint?: (() => void) | null;
  updateElementGeometry?: (content: Element, options: { canvasTransform: unknown }) => void;
}

interface ProgramPair {
  program: WebGLProgram;
  vert: WebGLShader;
  frag: WebGLShader;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

interface CanvasResizeObserver {
  deviceBoxes: WeakMap<Element, { width: number; height: number }>;
  observe(element: Element, options?: ResizeObserverOptions): void;
  observeDeviceBox(element: Element): void;
  disconnect(): void;
}

const DEFAULTS = {
  point: 0.68,
  band: 420,
  density: 2.5,
  size: 1.3,
  spread: 220,
  gravity: 0.35,
  drift: 0.7,
  swirl: 60,
  stagger: 0.7,
  fade: 0.85,
  settle: 1.15,
  smoothing: 0.55,
};

const SANDSTORM_PRESET = {
  spread: 600,
  swirl: 220,
  drift: 1,
  gravity: 0.1,
};

const HASH = `
float hash (vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}`;

const QUAD_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main () {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const BASE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uContent;
uniform sampler2D uRowTex;
uniform vec2 uRes;
uniform float uDensity;
uniform float uRowCount;
uniform float uStagger;
uniform float uMaxX;
uniform float uCover;
uniform float uScroll;
uniform float uWinStart;
uniform vec3 uBg;
${HASH}
void main () {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec2 cell = floor(vec2(px.x, px.y + uScroll) / uDensity);
  float h1 = hash(cell);
  float d = h1 * uStagger;
  int row = int(clamp(cell.y - uWinStart, 0.0, uRowCount - 1.0));
  float p = texelFetch(uRowTex, ivec2(row, 0), 0).r;
  float t = clamp((p - d) / max(1.0 - d, 1e-3), 0.0, 1.0);
  // 与粒子平滑交叉淡化，避免收尾时大批网格同时跨过阈值产生闪烁
  float vis = smoothstep(0.72, 0.9995, t) * step(px.x, uMaxX * uRes.x);
  vec4 tex = texture(uContent, vec2(vUv.x, 1.0 - vUv.y));
  outColor = vec4(mix(uBg, tex.rgb, vis * tex.a), uCover);
}`;

const POINT_VERT = `#version 300 es
precision highp float;
uniform sampler2D uRowTex;
uniform vec2 uRes;
uniform vec2 uGrid;
uniform float uDensity;
uniform float uStagger;
uniform float uSpread;
uniform float uGravity;
uniform float uDrift;
uniform float uSwirl;
uniform float uTime;
uniform float uFade;
uniform float uSize;
uniform float uDpr;
uniform float uMaxX;
uniform float uLag;
uniform float uScroll;
uniform float uWinStart;
out vec2 vCenter;
out float vSize;
out float vAlpha;
out float vMerge;
${HASH}
void main () {
  float fid = float(gl_VertexID);
  vec2 local = vec2(mod(fid, uGrid.x), floor(fid / uGrid.x));
  vec2 cell = vec2(local.x, local.y + uWinStart);
  float h1 = hash(cell);
  float h2 = hash(cell + vec2(1.7, 9.1));
  float h3 = hash(cell + vec2(5.5, 2.9));
  float h4 = hash(cell + vec2(8.4, 4.2));
  float d = h1 * uStagger;
  vec2 home = vec2(
    (cell.x + 0.5) * uDensity,
    (cell.y + 0.5) * uDensity - uScroll
  );
  int row = int(clamp(local.y, 0.0, uGrid.y - 1.0));
  float p = texelFetch(uRowTex, ivec2(row, 0), 0).r;
  float t = clamp((p - d) / max(1.0 - d, 1e-3), 0.0, 1.0);
  float e = 1.0 - pow(1.0 - t, 3.0);
  float vis = (1.0 - step(0.9995, t))
    * step(home.x, uMaxX * uRes.x)
    * step(home.y, uRes.y)
    * step(-uDensity, home.y);
  if (vis < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vCenter = vec2(0.0);
    vSize = 0.0;
    vAlpha = 0.0;
    vMerge = 0.0;
    return;
  }
  vec2 dir = normalize(vec2(h2 - 0.5, h3 - 0.5) + vec2(1e-4, 0.0));
  float reach = 0.08 + 0.92 * pow(h4, 2.4);
  vec2 off = dir * uSpread * reach;
  off.y += uGravity * uSpread * (0.25 + 0.75 * h4);
  vec2 scat = home + off;
  vec2 pos = mix(scat, home, e);
  vec2 perp = vec2(-dir.y, dir.x);
  pos += perp * (h2 - 0.5) * 2.0 * uSwirl * sin(e * 3.14159);
  float tt = uTime * uDrift;
  float amp = (1.0 - e) * (uSpread * 0.05 + 2.5);
  pos += vec2(
    sin(tt * (4.0 + 5.0 * h2) + h3 * 40.0),
    cos(tt * (3.5 + 5.5 * h3) + h2 * 40.0)
  ) * amp;
  pos.y += uLag * (1.0 - e) * (0.5 + 0.5 * h4);
  pos += vec2(h4 - 0.5, h1 - 0.5) * uDensity * 3.0
    * (1.0 - smoothstep(0.5, 0.85, t));
  float grow = smoothstep(0.55, 1.0, e);
  float sizeCss = mix(uSize, uDensity * 1.3, grow);
  vCenter = home;
  vSize = sizeCss;
  // 随底图渐显同步渐隐，交叉期两者互补，消除合成完成瞬间的跳闪
  vAlpha = mix(uFade, 1.0, e) * (1.0 - smoothstep(0.72, 0.9995, t));
  vMerge = smoothstep(0.75, 0.97, t);
  gl_Position = vec4(
    pos.x / uRes.x * 2.0 - 1.0,
    1.0 - pos.y / uRes.y * 2.0,
    0.0,
    1.0
  );
  gl_PointSize = max(sizeCss * uDpr, 1.0);
}`;

const POINT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uContent;
uniform vec2 uRes;
in vec2 vCenter;
in float vSize;
in float vAlpha;
in float vMerge;
out vec4 outColor;
void main () {
  vec2 o = gl_PointCoord - 0.5;
  vec2 uv = clamp((vCenter + o * vSize) / uRes, 0.0, 1.0);
  vec4 tex = texture(uContent, uv);
  float circle = 1.0 - smoothstep(0.25, 0.5, length(o));
  float mask = mix(circle, 1.0, vMerge);
  float a = vAlpha * mask * tex.a;
  if (a < 0.01) discard;
  outColor = vec4(tex.rgb, a);
}`;

const canvasDimensionLimits = new WeakMap<WebGLRenderingContext | WebGL2RenderingContext, number>();

function getMaxCanvasDimension(context: WebGLRenderingContext | WebGL2RenderingContext | null): number {
  if (!context) return 16384;
  let limit = canvasDimensionLimits.get(context);
  if (limit === undefined) {
    limit = Math.min(
      context.getParameter(context.MAX_TEXTURE_SIZE) as number,
      context.getParameter(context.MAX_RENDERBUFFER_SIZE) as number,
    );
    canvasDimensionLimits.set(context, limit);
  }
  return limit;
}

function getNativeCanvasSize(
  element: HTMLElement,
  context: WebGLRenderingContext | WebGL2RenderingContext | null,
  deviceBoxes?: WeakMap<Element, { width: number; height: number }>,
): { width: number; height: number } {
  const box = deviceBoxes?.get(element);
  const scale = window.visualViewport?.scale || 1;
  const dpr = (window.devicePixelRatio || 1) * scale;
  let width = box ? Math.round(box.width * scale) : Math.round(Math.max(element.clientWidth, 1) * dpr);
  let height = box ? Math.round(box.height * scale) : Math.round(Math.max(element.clientHeight, 1) * dpr);
  width = Math.max(1, width);
  height = Math.max(1, height);
  const maxDimension = getMaxCanvasDimension(context);
  const longest = Math.max(width, height);
  if (longest > maxDimension) {
    const ratio = maxDimension / longest;
    width = Math.max(1, Math.floor(width * ratio));
    height = Math.max(1, Math.floor(height * ratio));
  }
  return { width, height };
}

function createCanvasResizeObserver(onResize: () => void): CanvasResizeObserver {
  const viewport = window.visualViewport;
  const deviceBoxes = new WeakMap<Element, { width: number; height: number }>();
  let frame = 0;
  let disconnected = false;
  let dprMedia: MediaQueryList | null = null;

  const schedule = () => {
    if (frame || disconnected) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      onResize();
    });
  };

  function watchDpr() {
    if (disconnected || typeof window.matchMedia !== 'function') return;
    if (dprMedia) {
      dprMedia.removeEventListener('change', onDprChange);
      dprMedia = null;
    }
    dprMedia = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprMedia.addEventListener('change', onDprChange, { once: true });
  }

  function onDprChange() {
    if (disconnected) return;
    watchDpr();
    schedule();
  }

  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const dpBox = entry.devicePixelContentBoxSize?.[0];
      if (dpBox && dpBox.inlineSize > 0 && dpBox.blockSize > 0) {
        deviceBoxes.set(entry.target, { width: dpBox.inlineSize, height: dpBox.blockSize });
      }
    }
    schedule();
  });

  window.addEventListener('resize', schedule, { passive: true });
  viewport?.addEventListener('resize', schedule, { passive: true });
  watchDpr();

  return {
    deviceBoxes,
    observe(element: Element, options?: ResizeObserverOptions) {
      observer.observe(element, options);
    },
    observeDeviceBox(element: Element) {
      try {
        observer.observe(element, { box: 'device-pixel-content-box' });
      } catch {
        observer.observe(element);
      }
    },
    disconnect() {
      disconnected = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
      if (dprMedia) {
        dprMedia.removeEventListener('change', onDprChange);
        dprMedia = null;
      }
    },
  };
}

function isHtmlInCanvasBlocked(): boolean {
  if (typeof navigator === 'undefined') return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform;
  return platform === 'Android' || /Android/i.test(navigator.userAgent);
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('ParticleScroll shader error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function supportsHtmlInCanvas(): boolean {
  if (typeof document === 'undefined' || isHtmlInCanvasBlocked()) return false;
  const probe = document.createElement('canvas');
  const ctx = probe.getContext('2d') as HtmlInCanvasContext | null;
  return Boolean(
    ctx &&
      typeof ctx.drawElementImage === 'function' &&
      typeof (probe as HtmlInCanvasCanvas).requestPaint === 'function',
  );
}

export function prepareHtmlInCanvas(source: HTMLCanvasElement, content: HTMLElement): void {
  const canvas = source as HtmlInCanvasCanvas;
  if ('content' in source) {
    source.setAttribute('content', 'drawable');
    content.setAttribute('drawable', '');
  } else {
    source.setAttribute('layoutsubtree', '');
  }
  void canvas;
}

function drawHtmlInCanvas(source: HTMLCanvasElement, context: HtmlInCanvasContext, content: HTMLElement): void {
  const transform = context.drawElementImage?.(content, 0, 0);
  if (transform && typeof (source as HtmlInCanvasCanvas).updateElementGeometry === 'function') {
    (source as HtmlInCanvasCanvas).updateElementGeometry?.(content, { canvasTransform: transform });
  }
}

export function createHtmlInCanvasParticles(elements: HtmlInCanvasElements): HtmlInCanvasHandle | null {
  const config = { ...DEFAULTS, ...SANDSTORM_PRESET };
  const { host, stage: _stage, source, content, flow, output } = elements;

  const sourceCtx = source.getContext('2d') as HtmlInCanvasContext | null;
  const htmlInCanvas = Boolean(
    !isHtmlInCanvasBlocked() &&
      source.contains(content) &&
      sourceCtx &&
      typeof sourceCtx.drawElementImage === 'function' &&
      typeof (source as HtmlInCanvasCanvas).requestPaint === 'function',
  );
  if (!htmlInCanvas || !sourceCtx) return null;

  const gl = output.getContext('webgl2', {
    alpha: true,
    depth: false,
    stencil: false,
    antialias: false,
    premultipliedAlpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl || gl.isContextLost()) return null;

  prepareHtmlInCanvas(source, content);

  let contentDirty = false;
  let wantUpload = true;
  let overlayActive = false;
  let fadeTid = 0;
  let wake = () => {};

  function setOverlayActive(active: boolean) {
    if (overlayActive === active) return;
    overlayActive = active;
    window.clearTimeout(fadeTid);
    if (active) {
      output.style.transition = 'none';
      output.style.opacity = '1';
      document.documentElement.classList.add('ps-scrolling');
    } else {
      // 粒子已完全合拢为清晰底图，再做短暂淡出交接给真实 DOM，避免硬切换闪一下
      wantUpload = false;
      output.style.transition = 'opacity 0.24s ease-out';
      output.style.opacity = '0';
      fadeTid = window.setTimeout(() => {
        if (overlayActive) return;
        document.documentElement.classList.remove('ps-scrolling');
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }, 260);
    }
  }
  output.style.opacity = '0';

  (source as HtmlInCanvasCanvas).onpaint = () => {
    try {
      sourceCtx?.reset?.();
      drawHtmlInCanvas(source, sourceCtx!, content);
      if (wantUpload || overlayActive) {
        contentDirty = true;
        wantUpload = false;
        wake();
      }
    } catch {
      // ignore transient paint errors
    }
  };

  function link(vertText: string, fragText: string): ProgramPair | null {
    const vert = compileShader(gl!, gl!.VERTEX_SHADER, vertText);
    const frag = compileShader(gl!, gl!.FRAGMENT_SHADER, fragText);
    if (!vert || !frag) return null;
    const program = gl!.createProgram();
    if (!program) return null;
    gl!.attachShader(program, vert);
    gl!.attachShader(program, frag);
    gl!.linkProgram(program);
    if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) return null;
    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    const count = gl!.getProgramParameter(program, gl!.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl!.getActiveUniform(program, i);
      if (info) uniforms[info.name] = gl!.getUniformLocation(program, info.name);
    }
    return { program, vert, frag, uniforms };
  }

  const base = link(QUAD_VERT, BASE_FRAG);
  const points = link(POINT_VERT, POINT_FRAG);
  if (!base || !points) return null;

  const quadVao = gl.createVertexArray();
  const quad = gl.createBuffer();
  if (!quadVao || !quad) return null;
  gl.bindVertexArray(quadVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const pointVao = gl.createVertexArray();
  if (!pointVao) return null;

  const contentTexture = gl.createTexture();
  const rowTex = gl.createTexture();
  if (!contentTexture || !rowTex) return null;
  let contentTexW = 0;
  let contentTexH = 0;
  gl.bindTexture(gl.TEXTURE_2D, contentTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));

  let contentMaxX = 1;
  let rowTexWidth = 0;
  gl.bindTexture(gl.TEXTURE_2D, rowTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let rowProgress = new Float32Array(0);
  let rowWindow = new Float32Array(0);
  let rowsAnimating = false;
  let rowsAssembled = true;
  // 滚动停歇后的自动收尾：先留出余韵，再把剩余粒子合拢到清晰内容并停止渲染
  const IDLE_HOLD = 0.35;
  const FINISH_TIME = 1.2;
  let idleAfterScroll = 0;
  let finishProgress = 0;
  let finishRate = 1 / FINISH_TIME;
  // 停机后重新滚动时短暂解除向下粘滞，让新视口的行重新形成粒子波前
  let resumeGrace = 0;

  let postTop = 0;
  let flowHeight = 1;
  let lastAppliedLocal = -1;

  function syncFlowMetrics() {
    const h = Math.max(1, flow.scrollHeight);
    flowHeight = h;
    if (host.style.minHeight !== `${h}px`) {
      host.style.minHeight = `${h}px`;
    }
    postTop = Math.max(0, host.getBoundingClientRect().top + (window.scrollY || 0));
  }

  function applyLocalScroll(sy: number): number {
    const stageH = Math.max(1, output.clientHeight || window.innerHeight);
    const maxLocal = Math.max(0, flowHeight - stageH);
    const pxScale = Math.max(1, window.devicePixelRatio || 1);
    const local = Math.round(Math.max(0, Math.min(maxLocal, sy - postTop)) * pxScale) / pxScale;
    if (local !== lastAppliedLocal) {
      lastAppliedLocal = local;
      flow.style.transform = `translate3d(0, ${-local}px, 0)`;
    }
    return local;
  }

  let bg = [0.03, 0.035, 0.047];
  const bgProbe = document.createElement('canvas');
  bgProbe.width = bgProbe.height = 1;
  const bgCtx = bgProbe.getContext('2d', { willReadFrequently: true });

  function syncBgColor() {
    if (!bgCtx) return;
    let el: HTMLElement | null = content;
    while (el) {
      const css = getComputedStyle(el).backgroundColor;
      if (css && css !== 'transparent') {
        bgCtx.clearRect(0, 0, 1, 1);
        bgCtx.fillStyle = css;
        bgCtx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = bgCtx.getImageData(0, 0, 1, 1).data;
        if (a > 0) {
          bg = [r / 255, g / 255, b / 255];
          return;
        }
      }
      el = el.parentElement;
    }
    bg = [0, 0, 0];
  }

  let observer: CanvasResizeObserver | null = null;

  function syncCanvasSize() {
    syncFlowMetrics();
    const outSize = getNativeCanvasSize(output, gl, observer?.deviceBoxes);
    if (output.width !== outSize.width || output.height !== outSize.height) {
      output.width = outSize.width;
      output.height = outSize.height;
    }
    contentMaxX = Math.min(1, Math.max(0.05, content.clientWidth / Math.max(output.clientWidth, 1)));
    const srcSize = getNativeCanvasSize(source, gl, observer?.deviceBoxes);
    if (source.width !== srcSize.width || source.height !== srcSize.height) {
      source.width = srcSize.width;
      source.height = srcSize.height;
      contentTexW = 0;
      contentTexH = 0;
    }
    applyLocalScroll(window.scrollY || 0);
    wantUpload = true;
    (source as HtmlInCanvasCanvas).requestPaint?.();
  }

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;

  let time = 0;
  let sySmooth = window.scrollY || 0;
  syncCanvasSize();
  syncBgColor();

  function uploadContent() {
    if (!contentDirty) return;
    contentDirty = false;
    gl!.bindTexture(gl!.TEXTURE_2D, contentTexture);
    if (contentTexW !== source.width || contentTexH !== source.height) {
      contentTexW = source.width;
      contentTexH = source.height;
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, source);
    } else {
      gl!.texSubImage2D(gl!.TEXTURE_2D, 0, 0, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, source);
    }
  }

  function rowTargetFor(flowRowY: number, point: number, band: number): number {
    if (reducedMotion) return 1;
    const h = Math.max(output.clientHeight || window.innerHeight, 1);
    const maxSy = Math.max(0, postTop + flowHeight - h);
    let line = Math.min(Math.max(point, 0), 1) * h;
    if (maxSy <= postTop + 1) {
      line = h + band;
    } else {
      const endP = Math.min(Math.max((sySmooth - (maxSy - h * 0.5)) / (h * 0.5), 0), 1);
      line += (h + band - line) * endP * endP;
    }
    const screenY = postTop + flowRowY - sySmooth;
    return Math.min(Math.max((line + band - screenY) / band, 0), 1);
  }

  function updateRows(
    dt: number,
    density: number,
    winStart: number,
    winLen: number,
    speedBoost: number,
    fastScroll: boolean,
    allowDisperse: boolean,
  ) {
    const docRows = Math.max(1, Math.ceil(flowHeight / density));
    // 滚动越快收敛越快，但保持足够宽的沙暴过渡带，让粒子合成/拆分过程清晰可见
    const fastExcess = Math.max(0, speedSmooth - 600);
    const band = Math.max(config.band / (1 + fastExcess / 2200), 320);
    const point = Math.min(config.point + 0.08 * Math.min(fastExcess / 2400, 1), 0.76);
    if (rowProgress.length !== docRows) {
      const next = new Float32Array(docRows);
      for (let i = 0; i < docRows; i++) {
        next[i] = rowTargetFor((i + 0.5) * density, point, band);
      }
      rowProgress = next;
    }
    if (rowWindow.length !== winLen) rowWindow = new Float32Array(winLen);
    rowsAnimating = false;
    let minP = 1;
    const h = Math.max(output.clientHeight || window.innerHeight, 1);
    const settle = Math.max(config.settle / Math.max(speedBoost, 1), 0.08);
    // 快速滚动时每帧至少推进 12%（合成）/ 18%（拆分）：比慢速明显加快，又保留可见粒子波前
    // 收尾用 smoothstep 缓动：起步轻柔、中段顺畅、末尾贴合清晰内容，避免突然跳变
    const ease = finishProgress > 0 ? finishProgress * finishProgress * (3 - 2 * finishProgress) : 0;
    const stepUp = Math.max(dt / settle, fastScroll ? 0.12 : 0, finishProgress > 0 ? dt / 0.6 : 0);
    const stepDown = Math.max(dt / (settle * 0.6), fastScroll ? 0.18 : 0);
    for (let i = 0; i < docRows; i++) {
      const flowRowY = (i + 0.5) * density;
      let target = rowTargetFor(flowRowY, point, band);
      let p = rowProgress[i];
      const screenY = flowRowY - winStart * density;
      const inWin = screenY > -band && screenY < h + band;
      // 向下滚动或静止时不因速度回落把已合成行重新拆散；收尾统一交由缓动推进，避免突然收掉
      if (!allowDisperse && target < p) target = p;
      // 仅收束当前视口附近的粒子；视口外的行保持待合成状态，以便继续向下滚动时重现波前
      if (finishProgress > 0 && inWin) target = target + (1 - target) * ease;
      if (p !== target) {
        if (reducedMotion || !inWin) {
          p = target;
        } else {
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
    rowsAssembled = minP >= 0.9995;
    rowWindow.fill(1);
    const from = Math.min(Math.max(winStart, 0), docRows);
    const to = Math.min(winStart + winLen, docRows);
    if (to > from) {
      rowWindow.set(rowProgress.subarray(from, to), from - winStart);
    }
    gl!.bindTexture(gl!.TEXTURE_2D, rowTex);
    if (rowTexWidth !== winLen) {
      rowTexWidth = winLen;
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.R32F, winLen, 1, 0, gl!.RED, gl!.FLOAT, rowWindow);
    } else {
      gl!.texSubImage2D(gl!.TEXTURE_2D, 0, 0, 0, winLen, 1, gl!.RED, gl!.FLOAT, rowWindow);
    }
  }

  function render(
    dt: number,
    localScroll: number,
    lag: number,
    speedBoost: number,
    fastScroll: boolean,
    allowDisperse: boolean,
  ) {
    const w = Math.max(output.clientWidth, 1);
    const h = Math.max(output.clientHeight, 1);
    const dpr = output.width / w;
    const density = Math.max(Math.max(config.density, 1), Math.sqrt((w * h) / 480000));
    const gridX = Math.ceil(w / density);
    const winStart = Math.floor(localScroll / density);
    const winLen = Math.ceil(h / density) + 2;
    const stagger = Math.min(Math.max(config.stagger, 0), 0.95);
    updateRows(dt, density, winStart, winLen, speedBoost, fastScroll, allowDisperse);

    const needsOverlay = !rowsAssembled || rowsAnimating;
    if (!needsOverlay) {
      // 收尾结束后清掉待上传标记，避免重绘回调反复唤醒空闲的渲染循环
      contentDirty = false;
      wantUpload = false;
      setOverlayActive(false);
      return;
    }
    setOverlayActive(true);

    uploadContent();

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, output.width, output.height);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, rowTex);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, contentTexture);

    gl!.disable(gl!.BLEND);
    gl!.useProgram(base.program);
    gl!.bindVertexArray(quadVao);
    gl!.uniform1i(base.uniforms.uContent, 0);
    gl!.uniform1i(base.uniforms.uRowTex, 1);
    gl!.uniform2f(base.uniforms.uRes, w, h);
    gl!.uniform1f(base.uniforms.uDensity, density);
    gl!.uniform1f(base.uniforms.uRowCount, winLen);
    gl!.uniform1f(base.uniforms.uStagger, stagger);
    gl!.uniform1f(base.uniforms.uMaxX, contentMaxX);
    gl!.uniform1f(base.uniforms.uCover, 1);
    gl!.uniform1f(base.uniforms.uScroll, localScroll);
    gl!.uniform1f(base.uniforms.uWinStart, winStart);
    gl!.uniform3f(base.uniforms.uBg, bg[0], bg[1], bg[2]);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);

    if (rowsAssembled) return;

    let firstRow = winLen;
    let lastRow = -1;
    for (let r = 0; r < winLen; r++) {
      if (rowWindow[r] < 0.9995) {
        if (r < firstRow) firstRow = r;
        lastRow = r;
      }
    }
    if (lastRow < firstRow) return;

    gl!.enable(gl!.BLEND);
    gl!.blendFuncSeparate(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA, gl!.ZERO, gl!.ONE);
    gl!.useProgram(points.program);
    gl!.bindVertexArray(pointVao);
    gl!.uniform1i(points.uniforms.uRowTex, 1);
    gl!.uniform2f(points.uniforms.uRes, w, h);
    gl!.uniform2f(points.uniforms.uGrid, gridX, winLen);
    gl!.uniform1f(points.uniforms.uDensity, density);
    gl!.uniform1f(points.uniforms.uStagger, stagger);
    gl!.uniform1f(points.uniforms.uSpread, Math.max(config.spread, 0));
    gl!.uniform1f(points.uniforms.uGravity, Math.min(Math.max(config.gravity, -1), 1));
    gl!.uniform1f(points.uniforms.uDrift, Math.max(config.drift, 0));
    gl!.uniform1f(points.uniforms.uSwirl, Math.max(config.swirl, 0));
    gl!.uniform1f(points.uniforms.uTime, time);
    gl!.uniform1f(points.uniforms.uFade, Math.min(Math.max(config.fade, 0), 1));
    gl!.uniform1f(points.uniforms.uSize, Math.max(config.size, 0.5));
    gl!.uniform1f(points.uniforms.uDpr, dpr);
    gl!.uniform1f(points.uniforms.uMaxX, contentMaxX);
    gl!.uniform1i(points.uniforms.uContent, 0);
    gl!.uniform1f(points.uniforms.uLag, lag);
    gl!.uniform1f(points.uniforms.uScroll, localScroll);
    gl!.uniform1f(points.uniforms.uWinStart, winStart);
    gl!.drawArrays(gl!.POINTS, firstRow * gridX, (lastRow - firstRow + 1) * gridX);
    gl!.bindVertexArray(quadVao);
    gl!.disable(gl!.BLEND);
  }

  let raf = 0;
  let lastTime = performance.now();
  let destroyed = false;
  let running = false;
  let visible = true;
  let lag = 0;
  let lastSy = window.scrollY || 0;
  let speedSmooth = 0;
  let disperseHold = 0;

  function frame(now: number) {
    if (destroyed) return;
    if (!visible) {
      running = false;
      return;
    }
    const rawDt = Math.max(0.001, (now - lastTime) / 1000);
    const delta = Math.min(rawDt, 1 / 30);
    lastTime = now;
    time += delta;
    const sy = window.scrollY || 0;
    const localScroll = applyLocalScroll(sy);
    const deltaSy = sy - lastSy;
    lastSy = sy;

    // 向上滚动后留一段拆分余韵，让逆向散开动画完整执行，再恢复向下粘滞
    if (deltaSy < -0.5) disperseHold = 0.6;
    else disperseHold = Math.max(0, disperseHold - rawDt);
    resumeGrace = Math.max(0, resumeGrace - rawDt);

    // 实时滚动速度（px/s）：加速瞬时响应、减速柔和回落，慢速保留参考站沙暴节奏
    const instantSpeed = Math.abs(deltaSy) / rawDt;
    const rise = 1 - Math.exp(-rawDt / 0.035);
    const fall = 1 - Math.exp(-rawDt / 0.22);
    speedSmooth += (instantSpeed - speedSmooth) * (instantSpeed > speedSmooth ? rise : fall);

    // 滚动停歇计时：稍微留一段余韵，再按停前速度平滑收尾并停机，不让粒子一直停留
    if (deltaSy !== 0) {
      idleAfterScroll = 0;
      finishProgress = 0;
      finishRate = (1 + Math.min(speedSmooth / 1200, 0.8)) / FINISH_TIME;
    } else if (disperseHold <= 0 && resumeGrace <= 0) {
      idleAfterScroll += rawDt;
      if (idleAfterScroll > IDLE_HOLD) {
        finishProgress = Math.min(1, finishProgress + rawDt * finishRate);
      }
    }
    const vh = Math.max(output.clientHeight || window.innerHeight, 1);
    const speedFactor = Math.min(speedSmooth / 2200, 1);
    const speedBoost = 1 + Math.min(speedSmooth / 900, 5);
    const fastScroll = speedSmooth > 1600 || Math.abs(deltaSy) > vh * 0.35;

    lag += deltaSy;
    lag *= Math.exp(-delta / (0.22 / Math.sqrt(speedBoost)));
    const lagCap = 400 / (1 + speedSmooth / 2200);
    lag = Math.min(Math.max(lag, -lagCap), lagCap);
    if (reducedMotion || Math.abs(lag) < 0.1) lag = 0;

    const tau = config.smoothing / speedBoost;
    const k = reducedMotion || tau <= 0 ? 1 : 1 - Math.exp(-delta / Math.max(tau, 1e-4));
    sySmooth += (sy - sySmooth) * k;
    // 高速时把追随滞后压到极小，避免视口滑过而粒子层仍停在旧位置
    const maxLagPx = Math.min(vh * 0.12, 120) * (1 - 0.75 * speedFactor);
    if (Math.abs(sy - sySmooth) > maxLagPx) sySmooth = sy - Math.sign(sy - sySmooth) * maxLagPx;
    if (Math.abs(sy - sySmooth) < 0.5) sySmooth = sy;

    render(delta, localScroll, lag, speedBoost, fastScroll, disperseHold > 0 || resumeGrace > 0);
    // 等全部粒子平滑合拢到清晰后，再同步平滑量并停机，避免收尾未完就突然归零
    if (finishProgress >= 1 && rowsAssembled) {
      sySmooth = sy;
      lag = 0;
      setOverlayActive(false);
      running = false;
      return;
    }
    if (!contentDirty && sySmooth === sy && !rowsAnimating && rowsAssembled && lag === 0) {
      setOverlayActive(false);
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (destroyed || running || !visible) return;
    resumeGrace = 0.25;
    running = true;
    lastTime = performance.now();
    raf = requestAnimationFrame(frame);
  }
  wake = start;

  function onScroll() {
    idleAfterScroll = 0;
    finishProgress = 0;
    const sy = window.scrollY || 0;
    applyLocalScroll(sy);
    wantUpload = true;
    (source as HtmlInCanvasCanvas).requestPaint?.();
    start();
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  function onAnchorClick(e: MouseEvent) {
    const link = (e.target as Element | null)?.closest?.('a[href^="#"]');
    if (!link) return;
    const href = link.getAttribute('href');
    if (!href || href === '#' || href === '#top') return;
    const target = document.querySelector(href);
    if (!target || !flow.contains(target)) return;
    e.preventDefault();
    syncFlowMetrics();
    const offsetInFlow = target.getBoundingClientRect().top - flow.getBoundingClientRect().top;
    window.scrollTo({ top: Math.max(0, postTop + offsetInFlow), behavior: 'smooth' });
  }
  document.addEventListener('click', onAnchorClick);

  function onMotionChange() {
    reducedMotion = motionQuery.matches;
    start();
  }
  motionQuery.addEventListener('change', onMotionChange);

  observer = createCanvasResizeObserver(() => {
    syncCanvasSize();
    start();
  });
  observer.observeDeviceBox(output);
  observer.observeDeviceBox(source);
  observer.observe(flow);

  let intersecting = true;
  function syncVisibility() {
    visible = intersecting && document.visibilityState !== 'hidden';
    if (visible) {
      start();
    } else if (running) {
      cancelAnimationFrame(raf);
      running = false;
    }
  }
  const intersection = new IntersectionObserver((entries) => {
    intersecting = entries[entries.length - 1]?.isIntersecting ?? true;
    syncVisibility();
  }, { rootMargin: '200px 0px' });
  document.addEventListener('visibilitychange', syncVisibility);
  intersection.observe(elements.stage);

  return {
    mode: 'html-in-canvas',
    requestPaint() {
      syncBgColor();
      syncFlowMetrics();
      applyLocalScroll(window.scrollY || 0);
      if (overlayActive) {
        wantUpload = true;
        start();
      }
      (source as HtmlInCanvasCanvas).requestPaint?.();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(fadeTid);
      overlayActive = false;
      output.style.transition = 'none';
      output.style.opacity = '0';
      document.documentElement.classList.remove('ps-scrolling');
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('click', onAnchorClick);
      observer?.disconnect();
      intersection.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
      motionQuery.removeEventListener('change', onMotionChange);
      gl.deleteTexture(contentTexture);
      gl.deleteTexture(rowTex);
      gl.deleteProgram(base.program);
      gl.deleteProgram(points.program);
      gl.deleteShader(base.vert);
      gl.deleteShader(base.frag);
      gl.deleteShader(points.vert);
      gl.deleteShader(points.frag);
      gl.deleteBuffer(quad);
      gl.deleteVertexArray(quadVao);
      gl.deleteVertexArray(pointVao);
      (source as HtmlInCanvasCanvas).onpaint = null;
    },
  };
}
