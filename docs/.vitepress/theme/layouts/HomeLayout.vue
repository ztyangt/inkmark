<script setup lang="ts">
/**
 * VitePress 自定义产品首页（layout: home）
 * 参考 mte.imalun.com 的清晰科技风设计系统，内容全部对应 InkMark 产品能力。
 */
import { onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';
import pkg from '../../../../package.json';
import HeroEditorPreview from '../components/HeroEditorPreview.vue';
import { playIntroParticles } from '../utils/intro-particles';
import { initScrollParticles, type ScrollParticlesHandle } from '../utils/scroll-particles';
import '../styles/home.css';

const version = pkg.version;

const navLinks = [
  { text: '扩展', href: '#extensions' },
  { text: '场景', href: '#scenarios' },
  { text: '外观', href: '#appearance' },
  { text: '更多', href: '#more' },
  { text: '快速开始', href: withBase('/guide/getting-started') },
];

const kpis = [
  { label: '视图模式', val: '3 种', sub: '实时 · 源码 · 阅读' },
  { label: '排版工具', val: '24 项', sub: '标题 · 高亮 · 表格 · 标注' },
  { label: '扩展语法', val: '15+ 类', sub: '标注 · 公式 · 图表 · 双链 · 媒体' },
  { label: '章节导航', val: '3 种', sub: '刻度 · 图标 · 面板' },
];

const compareDarkHtml = `<span class="t-cmt">自定义深色主题示例 · 柔和低亮，夜里写作也不刺眼</span>

<span class="t-kw">夜读札记</span>

<span class="t-str">慢慢写，写好每一个字</span>
  字里有光，笔下有声。

<span class="t-num">01</span>  落笔即排版
<span class="t-num">02</span>  章节刻度随时定位
<span class="t-num">03</span>  写作助手润色续写<span class="im-caret"></span>`;

const compareLightHtml = `<span class="t-cmt">默认浅色主题 · 清爽通透，适合长时间阅读与写作</span>

<span class="t-kw">夜读札记</span>

<span class="t-str">慢慢写，写好每一个字</span>
  字里有光，笔下有声。

<span class="t-num">01</span>  落笔即排版
<span class="t-num">02</span>  章节刻度随时定位
<span class="t-num">03</span>  写作助手润色续写<span class="im-caret"></span>`;

const changelog = [
  'AI 助手：多模型切换、@ 引用与文本/图片附件、思考过程与工具轨迹图标、左右停靠与宽度拖拽，支持内置工具、HTTP MCP 与流式 Markdown。',
  '文件卡片编辑对齐图片/视频块：弹窗修改文件名与地址、本地上传与进度、非法地址校验，与下载/复制/源码入口并列。',
  'Markdown 扩展：彩色高亮、15 种标注、双链/嵌入、公式、Mermaid、@emoji 表情与自定义内容块，阅读模式与 Reader 入口同步增强。',
  '工具栏 view.ai 一键打开 AI 对话，Playground 设置面板同步全部配置（工具栏/模型/快捷指令/回调），实时切换即时生效。',
];

const abilities = [
  {
    title: '三种视图，随手切换',
    desc: '实时预览落笔即排版，原文视图保留完整内容，阅读视图沉浸成稿，随时按习惯切换。',
    icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 9h16M9 9v11"/>',
  },
  {
    title: '写作助手相伴',
    desc: '一键润色、翻译、续写、总结或直接修改文档；支持 @ 引用、图片/文本附件、多模型切换、内置工具与 MCP 外部工具。',
    icon: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z"/>',
  },
  {
    title: '主题完全可定制',
    desc: '默认清爽浅色主题开箱即用，通过主题 class 与 --ink-* CSS 变量即可自定义深色或品牌主题，切换立即生效。',
    icon: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/>',
  },
  {
    title: '专注写作，不被打扰',
    desc: '专注模式只亮当前内容块、全屏铺开纸面、打字机模式让光标始终停在视野中央。',
    icon: '<path d="M12 3l8 4v5c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V7l8-4z"/><path d="M9 12l2 2 4-4"/>',
  },
];

const scrolled = ref(false);
const appearance = ref<'light' | 'dark' | 'system'>('system');
const resolvedDark = ref(false);
const compareMode = ref<'split' | 'dark' | 'light'>('split');
const split = ref(42);

let canvas: HTMLCanvasElement | null = null;
let rafId = 0;
let observer: IntersectionObserver | null = null;
let mql: MediaQueryList | null = null;
let compareDragging = false;
let ctaRafId = 0;
let stopIntro: (() => void) | null = null;
let scrollParticles: ScrollParticlesHandle | null = null;
let homeDisposed = false;
let removeMouse: (() => void) | null = null;
let removeNavGlass: (() => void) | null = null;
let stopCtaResize: (() => void) | null = null;

function applyAppearance(mode: 'light' | 'dark' | 'system') {
  appearance.value = mode;
  const dark = mode === 'dark' || (mode === 'system' && !!mql?.matches);
  resolvedDark.value = dark;
  document.documentElement.classList.toggle('dark', dark);
  try {
    localStorage.setItem('vitepress-theme-appearance', mode === 'system' ? 'auto' : mode);
  } catch {
    // ignore storage restrictions
  }
  if (scrollParticles) requestAnimationFrame(() => scrollParticles?.rebuild());
}

function onScroll() {
  scrolled.value = window.scrollY > 24;
}

function initReveal() {
  const nodes = document.querySelectorAll('.home-layout .im-reveal');
  if (!('IntersectionObserver' in window)) {
    nodes.forEach((n) => n.classList.add('is-revealed'));
    return;
  }
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer?.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
  );
  nodes.forEach((n) => observer?.observe(n));
}

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

interface Grain {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  tone: number;
}

/** Hero 水纹等高线 + 常驻漂浮粒子（Canvas 2D，随主题切换色板） */
function initShader() {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas!.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    canvas!.width = Math.round(width * dpr);
    canvas!.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });

  const grainCount = width < 680 ? 56 : 108;
  const grains: Grain[] = Array.from({ length: grainCount }, (_, i) => ({
    x: hash(i * 1.37) * width,
    y: hash(i * 2.71) * height,
    r: 0.7 + hash(i * 3.17) * 1.8,
    vx: (hash(i * 4.23) - 0.5) * 0.2,
    vy: -(0.06 + hash(i * 5.11) * 0.24),
    phase: hash(i * 6.07) * Math.PI * 2,
    tone: hash(i * 7.29),
  }));

  const mouse = { x: -999, y: -999 };
  const onMouse = (event: PointerEvent) => {
    const rect = canvas!.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  };
  window.addEventListener('pointermove', onMouse, { passive: true });
  removeMouse = () => window.removeEventListener('pointermove', onMouse);

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0;

  const draw = (time: number) => {
    if (!reduced && time - last < 28) {
      rafId = requestAnimationFrame(draw);
      return;
    }
    last = time;
    const t = reduced ? 0 : time * 0.00028;
    ctx.clearRect(0, 0, width, height);

    // 柔和淡蓝光晕
    const glow = ctx.createRadialGradient(width * 0.5, height * 0.16, 20, width * 0.5, height * 0.25, width * 0.68);
    glow.addColorStop(0, resolvedDark.value ? 'rgba(59,158,255,0.11)' : 'rgba(0,102,255,0.085)');
    glow.addColorStop(1, 'rgba(0,102,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // 流动等高线
    const count = 24;
    for (let i = 0; i < count; i++) {
      const baseY = height * 0.08 + i * (height * 0.042);
      const alpha = (resolvedDark.value ? 0.075 : 0.11) * (0.55 + 0.45 * Math.sin((i / count) * Math.PI));
      ctx.beginPath();
      for (let x = -20; x <= width + 20; x += 14) {
        const wave =
          Math.sin(x * 0.0038 + i * 0.36 + t) * 34 +
          Math.sin(x * 0.0084 - i * 0.24 + t * 0.7) * 16 +
          Math.cos(x * 0.0019 + i * 0.52 - t * 0.6) * 22;
        const y = baseY + wave;
        if (x === -20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = resolvedDark.value ? `rgba(59,158,255,${alpha})` : `rgba(0,102,255,${alpha})`;
      ctx.lineWidth = i % 4 === 0 ? 1.15 : 0.8;
      ctx.stroke();
    }

    // 中心涡旋细纹
    const cx = width * 0.52;
    const cy = height * 0.56;
    for (let ring = 0; ring < 10; ring++) {
      ctx.beginPath();
      const r0 = 110 + ring * 48;
      for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.08) {
        const r = r0 + Math.sin(a * 3 + t * 1.3 + ring * 0.5) * 24 + Math.cos(a * 5 - t) * 10;
        const x = cx + Math.cos(a) * r * 1.55;
        const y = cy + Math.sin(a) * r * 0.62;
        if (a === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = resolvedDark.value ? 'rgba(59,158,255,0.055)' : 'rgba(0,102,255,0.07)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // 常驻漂浮粒子：缓慢上浮 + 正弦微摆 + 鼠标轻推
    const dark = resolvedDark.value;
    for (const g of grains) {
      if (!reduced) {
        g.x += g.vx + Math.sin(time * 0.0007 + g.phase) * 0.12;
        g.y += g.vy;
        const dx = mouse.x - g.x;
        const dy = mouse.y - g.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1 && dist < 96) {
          const push = (96 - dist) * 0.012;
          g.x -= (dx / dist) * push;
          g.y -= (dy / dist) * push;
        }
        if (g.y < -12) { g.y = height + 12; g.x = hash(g.phase * 91 + time) * width; }
        if (g.x < -12) g.x = width + 12;
        if (g.x > width + 12) g.x = -12;
      }
      const alpha = (0.26 + 0.42 * (0.5 + 0.5 * Math.sin(time * 0.0018 + g.phase))) * (g.r > 1.6 ? 0.95 : 0.72);
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      if (dark) {
        ctx.fillStyle = g.tone > 0.72 ? `rgba(125,211,252,${alpha})` : `rgba(59,158,255,${alpha})`;
      } else {
        ctx.fillStyle = g.tone > 0.72 ? `rgba(0,180,255,${alpha})` : `rgba(0,102,255,${alpha})`;
      }
      ctx.fill();
      if (g.r > 1.9) {
        const halo = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r * 4.5);
        halo.addColorStop(0, dark ? `rgba(125,211,252,${alpha * 0.32})` : `rgba(0,180,255,${alpha * 0.28})`);
        halo.addColorStop(1, 'rgba(0,180,255,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (!reduced) rafId = requestAnimationFrame(draw);
  };
  rafId = requestAnimationFrame(draw);
}

/** 结尾 CTA 面板的柔和上升粒子 */
function initCtaParticles() {
  const el = document.querySelector<HTMLCanvasElement>('.im-cta-shader');
  if (!el) return;
  const ctx = el.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = el.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    el.width = Math.round(width * dpr);
    el.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });
  stopCtaResize = () => window.removeEventListener('resize', resize);

  const grains: Grain[] = Array.from({ length: 58 }, (_, i) => ({
    x: hash(i * 8.13 + 3) * width,
    y: hash(i * 9.47 + 5) * height,
    r: 0.6 + hash(i * 10.31) * 1.7,
    vx: (hash(i * 11.7) - 0.5) * 0.12,
    vy: -(0.12 + hash(i * 12.9) * 0.32),
    phase: hash(i * 13.3) * Math.PI * 2,
    tone: hash(i * 14.9),
  }));

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0;
  const draw = (time: number) => {
    if (!reduced && time - last < 32) {
      ctaRafId = requestAnimationFrame(draw);
      return;
    }
    last = time;
    ctx.clearRect(0, 0, width, height);
    for (const g of grains) {
      if (!reduced) {
        g.x += g.vx + Math.sin(time * 0.0009 + g.phase) * 0.16;
        g.y += g.vy;
        if (g.y < -10) { g.y = height + 10; g.x = hash(g.phase * 53 + time) * width; }
        if (g.x < -10) g.x = width + 10;
        if (g.x > width + 10) g.x = -10;
      }
      const alpha = 0.22 + 0.48 * (0.5 + 0.5 * Math.sin(time * 0.002 + g.phase));
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.fillStyle = g.tone > 0.6 ? `rgba(125,211,252,${alpha})` : `rgba(255,255,255,${alpha})`;
      ctx.fill();
    }
    if (!reduced) ctaRafId = requestAnimationFrame(draw);
  };
  ctaRafId = requestAnimationFrame(draw);
}

function setCompareMode(mode: 'split' | 'dark' | 'light') {
  compareMode.value = mode;
  split.value = mode === 'dark' ? 0 : mode === 'light' ? 100 : 42;
}

function updateSplit(event: PointerEvent) {
  const el = (event.currentTarget as HTMLElement) || null;
  const target = el?.closest('.im-compare') as HTMLElement | null;
  if (!target) return;
  const rect = target.getBoundingClientRect();
  const pct = Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100));
  split.value = pct;
  compareMode.value = 'split';
}

function onCompareDown(event: PointerEvent) {
  compareDragging = true;
  (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  updateSplit(event);
}

function onCompareMove(event: PointerEvent) {
  if (compareDragging) updateSplit(event);
}

function onCompareUp() {
  compareDragging = false;
}

onMounted(() => {
  mql = window.matchMedia('(prefers-color-scheme: dark)');
  let saved: string | null = null;
  try {
    saved = localStorage.getItem('vitepress-theme-appearance');
  } catch {
    // ignore
  }
  const initial = saved === 'dark' || saved === 'light' ? saved : 'system';
  applyAppearance(initial);
  mql.addEventListener?.('change', () => {
    if (appearance.value === 'system') applyAppearance('system');
  });

  // 悬浮导航液态玻璃：镜面光斑随指针流动
  const navGlass = document.querySelector<HTMLElement>('.im-nav-inner');
  if (navGlass) {
    const onGlassMove = (event: PointerEvent) => {
      const rect = navGlass.getBoundingClientRect();
      navGlass.style.setProperty('--im-glass-x', `${((event.clientX - rect.left) / rect.width) * 100}%`);
      navGlass.style.setProperty('--im-glass-y', `${((event.clientY - rect.top) / rect.height) * 100}%`);
    };
    const onGlassLeave = () => {
      navGlass.style.setProperty('--im-glass-x', '50%');
      navGlass.style.setProperty('--im-glass-y', '0%');
    };
    navGlass.addEventListener('pointermove', onGlassMove, { passive: true });
    navGlass.addEventListener('pointerleave', onGlassLeave, { passive: true });
    removeNavGlass = () => {
      navGlass.removeEventListener('pointermove', onGlassMove);
      navGlass.removeEventListener('pointerleave', onGlassLeave);
    };
  }

  canvas = document.querySelector<HTMLCanvasElement>('.im-hero-shader');
  initShader();
  initCtaParticles();
  initReveal();
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
  // 开场沙暴散开后，启动与滚动进度绑定的渐进粒子合成
  stopIntro = playIntroParticles(withBase('/logo.svg'), () => {
    if (!homeDisposed) scrollParticles = initScrollParticles();
  });
});

onUnmounted(() => {
  homeDisposed = true;
  cancelAnimationFrame(rafId);
  cancelAnimationFrame(ctaRafId);
  removeMouse?.();
  removeNavGlass?.();
  stopCtaResize?.();
  stopIntro?.();
  scrollParticles?.destroy();
  observer?.disconnect();
  window.removeEventListener('scroll', onScroll);
});
</script>

<template>
  <div class="home-layout" :data-home-theme="resolvedDark ? 'dark' : 'light'">
    <!-- 浮动胶囊导航 -->
    <header class="im-nav" :class="{ 'is-scrolled': scrolled }">
      <div class="im-nav-inner">
        <a class="im-brand" :href="withBase('/')">
          <img class="im-brand-icon" :src="withBase('/logo.svg')" width="28" height="28" alt="InkMark" />
          <span>InkMark</span>
          <span class="im-brand-ver">{{ version }}</span>
        </a>
        <div class="im-nav-end">
          <nav class="im-nav-links" aria-label="主导航">
            <a
              v-for="item in navLinks"
              :key="item.href"
              :href="item.href"
              :target="item.target"
              :rel="item.rel"
            >{{ item.text }}</a>
          </nav>
          <span class="im-nav-sep" aria-hidden="true"></span>
          <div class="im-theme-seg" role="group" aria-label="外观模式">
            <button
              type="button"
              title="浅色"
              aria-label="浅色"
              :aria-pressed="appearance === 'light'"
              @click="applyAppearance('light')"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            </button>
            <button
              type="button"
              title="深色"
              aria-label="深色"
              :aria-pressed="appearance === 'dark'"
              @click="applyAppearance('dark')"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            </button>
            <button
              type="button"
              title="跟随系统"
              aria-label="跟随系统"
              :aria-pressed="appearance === 'system'"
              @click="applyAppearance('system')"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8m-4-4v4" />
              </svg>
            </button>
          </div>
          <a
            class="im-nav-cta"
            :href="withBase('/playground/')"
            target="_blank"
            rel="noopener noreferrer"
          >在线体验 <span aria-hidden="true">→</span></a>
        </div>
      </div>
    </header>

    <main>
      <!-- Hero -->
      <section class="im-hero">
        <canvas class="im-hero-shader" aria-hidden="true"></canvas>
        <div class="im-container">
          <div class="im-hero-copy">
            <h1>让文字，自然成篇</h1>
            <p class="im-hero-lede">
              落笔即成篇，表格、公式与图示各安其位；<br class="im-lede-br" />章节自有脉络，助手静伴在侧，不为格式分心。
            </p>
            <div class="im-hero-actions">
              <a
                class="im-btn im-btn-primary"
                :href="withBase('/playground/')"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M5 3l14 9-14 9V3z" />
                </svg>
                在线体验
              </a>
              <a class="im-btn im-btn-ghost" :href="withBase('/guide/getting-started')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>
                </svg>
                快速开始
              </a>
            </div>
            <p class="im-hero-meta">落笔即排版 · 视图随心 · 主题自定义</p>
          </div>

          <div class="im-hero-stage">
            <HeroEditorPreview :dark="resolvedDark" />
          </div>
        </div>
      </section>

      <!-- Markdown 扩展 -->
      <section class="im-section" id="extensions">
        <div class="im-container">
          <div class="im-section-head im-reveal">
            <h2><span class="im-sh-lead">Markdown 扩展。</span><span class="im-sh-muted">不止 GFM，更懂中文写作与知识整理。</span></h2>
            <p class="im-section-aside">
              在标准 Markdown 之上补齐高频写作与知识管理语法，扩展语法具备完整 TypeScript 类型定义，复制与更新体验更统一。
            </p>
          </div>
          <div class="im-spec-grid cols-3 im-reveal">
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 6h14M5 12h10M5 18h7"/><path d="M17 15l3 3m0-3-3 3"/></svg></span>
                <h4>增强行内格式</h4>
              </div>
              <p>除加粗/斜体/删除线外，支持 ==高亮== 与 9 种彩色高亮、&lt;u&gt;下划线&lt;/u&gt;、^上标^、~下标~，中文排版智能标点随手可用。</p>
              <div class="im-spec-tags"><span>==彩色高亮==</span><span>&lt;u&gt;下划线&lt;/u&gt;</span><span>^上标^</span></div>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M8 13h8M8 17h5"/></svg></span>
                <h4>标注与文件卡片</h4>
              </div>
              <p>15 种语义标注（笔记/提示/警告/危险/示例/引用…）支持标题与折叠；&gt; [!FILE] 文件块按扩展名显示专属图标与元信息，可下载、复制链接。</p>
              <div class="im-spec-tags"><span>&gt; [!warning]</span><span>&gt; [!type]- 折叠</span><span>文件卡片</span></div>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></svg></span>
                <h4>图片 / 视频 / 表情</h4>
              </div>
              <p>标准图片块支持弹窗编辑、灯箱与自定义上传；@video[标题](地址) 内置轻量主题播放器（倍速/画中画/全屏/双击退出）；@emoji 支持内置与外部图片表情包。</p>
              <div class="im-spec-tags"><span>![描述](地址)</span><span>@video[标题](地址)</span><span>@emoji[名称](地址)</span></div>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19h16M7 15V9m5 6V5m5 10v-4"/></svg></span>
                <h4>公式与 Mermaid 图表</h4>
              </div>
              <p>KaTeX 数学公式支持行内/块级与可视化符号面板；Mermaid 流程图/时序图懒加载渲染，提供缩放、拖拽、导出 SVG/PNG 与全屏查看。</p>
              <div class="im-spec-tags"><span>$E=mc^2$</span><span>$...$</span><span>mermaid 围栏</span></div>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="7" cy="12" r="2.5"/><circle cx="17" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/><path d="M9 11l6-3M9 13l6 3"/></svg></span>
                <h4>双链、嵌入与文档结构</h4>
              </div>
              <p>[[双链]] 与 ![[嵌入]] 串联笔记；YAML frontmatter 属性卡、[TOC] 目录、脚注与独立文章标题块/摘要区，让长文结构清晰。</p>
              <div class="im-spec-tags"><span>[[目标]]</span><span>![[嵌入]]</span><span>[TOC]</span><span>titleBlock</span></div>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 7h14M5 12h14M5 17h8"/><circle cx="17" cy="17" r="2"/></svg></span>
                <h4>可扩展内容块与渲染内核</h4>
              </div>
              <p>插件可注册自定义内容块（实时预览 + 阅读模式 + 清洗放行 + 块操作）、命令、斜杠命令、工具栏、页脚项与实例级 markdown-it 插件；另有独立 Reader 入口按需加载。</p>
              <div class="im-spec-tags"><span>registerCustomBlock</span><span>registerPlugin</span><span>inkmark-editor/reader</span></div>
            </div>
          </div>
          <div class="im-meta-row im-reveal">
            <a :href="withBase('/guide/markdown')" style="color: inherit; text-decoration: none">查看完整 Markdown 扩展语法 →</a>
            <a :href="withBase('/guide/getting-started')" style="color: inherit; text-decoration: none">快速开始 →</a>
          </div>
        </div>
      </section>

      <!-- 使用场景 -->
      <section class="im-section" id="scenarios">
        <div class="im-container">
          <div class="im-section-head im-reveal">
            <h2><span class="im-sh-lead">适用场景。</span><span class="im-sh-muted">从个人笔记到产品内嵌，一套编辑器都合适。</span></h2>
            <p class="im-section-aside">
              原生 Web Component 形态、零框架运行时依赖，既能独立成篇，也能嵌入任意前端项目。
            </p>
          </div>
          <div class="im-spec-grid cols-2 im-reveal">
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 4h11l3 3v13H5z"/><path d="M8 10h8M8 14h8M8 18h5"/></svg></span>
                <h4>技术文档与 API 手册</h4>
              </div>
              <p>代码高亮、Mermaid 图表、表格所见即所得、文件卡片下载与可折叠标注，配合阅读模式/Reader 入口直接发布文档页。</p>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19V5m0 10c4-6 8 2 12-4s4-4 4-4"/></svg></span>
                <h4>博客、公众号与长篇写作</h4>
              </div>
              <p>实时预览落笔即排版，标题块/摘要区独立维护，专注、打字机、大纲刻度与中文排版让长文写作更沉浸。</p>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16M8 14h3M8 17h6"/></svg></span>
                <h4>会议纪要与任务协作</h4>
              </div>
              <p>任务列表、标注重点、表格编辑、块拖拽/移动与快捷键体系，纪要写完即可用 Markdown 源码同步到团队知识库。</p>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/></svg></span>
                <h4>个人笔记与知识管理</h4>
              </div>
              <p>双链与嵌入连接零散笔记，公式、表情、外部图片表情包与 resolveLink / resolveFile / resolveEmbed 可接入自己的知识库地址体系。</p>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13 5l-2 14"/></svg></span>
                <h4>产品内嵌 Markdown 编辑器</h4>
              </div>
              <p>原生 Web Component + Shadow DOM 隔离样式，主题变量与 ::part() 深度定制；插件/命令/事件/AI/上传回调齐备，不绑定 React 或 Vue 运行时。</p>
            </div>
            <div class="im-spec-item">
              <div class="im-spec-head">
                <span class="im-spec-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h16v12H4z"/><path d="M8 10h8M8 14h5"/></svg></span>
                <h4>内容发布与 AI 辅助写作</h4>
              </div>
              <p>AI 助手支持 OpenAI 兼容接口、本地 Ollama、自定义 Provider 与 MCP 外部工具；回答可一键替换选区/插入/追加，并配合流式 Markdown 实时阅读。</p>
            </div>
          </div>
        </div>
      </section>

      <!-- 指标 -->
      <section class="im-section" id="metrics">
        <div class="im-container">
          <div class="im-section-head im-reveal">
            <h2><span class="im-sh-lead">功能齐备。</span><span class="im-sh-muted">长文依然顺滑。</span></h2>
            <p class="im-section-aside">界面干净，响应轻快；纵是长篇累牍，翻看与落笔依然从容。</p>
          </div>
          <div class="im-kpis im-reveal">
            <div v-for="k in kpis" :key="k.label" class="im-kpi">
              <span class="im-kpi-label">{{ k.label }}</span>
              <span class="im-kpi-val">{{ k.val }}</span>
              <span class="im-kpi-sub">{{ k.sub }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- 外观与配色 -->
      <section class="im-section" id="appearance">
        <div class="im-container">
          <div class="im-section-head im-reveal">
            <h2><span class="im-sh-lead">外观与配色。</span><span class="im-sh-muted">一套内核，主题自由。</span></h2>
            <p class="im-section-aside">
              内置默认浅色主题清爽克制；拖动下方滑块，对照默认浅色与自定义深色主题示例。
            </p>
          </div>

          <div class="im-reveal">
            <div class="im-theme-toolbar">
              <div class="im-pills" role="group" aria-label="外观预览模式">
                <button type="button" class="im-pill" :aria-pressed="compareMode === 'split'" @click="setCompareMode('split')">明暗对比</button>
                <button type="button" class="im-pill" :aria-pressed="compareMode === 'dark'" @click="setCompareMode('dark')">深色</button>
                <button type="button" class="im-pill" :aria-pressed="compareMode === 'light'" @click="setCompareMode('light')">浅色</button>
              </div>
              <span class="im-drag-hint">↔ 拖动预览区滑块实时对比深浅外观</span>
            </div>

            <div class="im-compare" :style="{ '--split': `${split}%` }">
              <div class="im-compare-head">
                <span class="im-lights" aria-hidden="true"><i class="dot r"></i><i class="dot y"></i><i class="dot g"></i></span>
                <span>外观预览</span>
                <span>深浅对比</span>
              </div>
              <div
                class="im-compare-layers"
                @pointerdown="onCompareDown"
                @pointermove="onCompareMove"
                @pointerup="onCompareUp"
                @pointercancel="onCompareUp"
              >
                <pre class="im-compare-layer dark" aria-hidden="true" v-html="compareDarkHtml"></pre>
                <pre class="im-compare-layer light" aria-hidden="true" v-html="compareLightHtml"></pre>
                <div class="im-compare-divider"></div>
                <div class="im-compare-knob" aria-hidden="true">↔</div>
              </div>
            </div>
          </div>

          <div class="im-theme-notes im-reveal">
            <div class="im-theme-note">
              <h4>默认主题 · 清爽浅色</h4>
              <p>浅色画布与克制的蓝灰层级，适合长时间阅读与写作，默认开箱即用。</p>
            </div>
            <div class="im-theme-note">
              <h4>自定义主题 · 深色示例</h4>
              <p>只需一组同名主题 class 与 --ink-* 变量即可定义深色外观，切换主题立即生效。</p>
            </div>
            <div class="im-theme-note">
              <h4>自定义 · 专属风格</h4>
              <p>可自由调整配色与外观细节，轻松贴合自己的习惯，切换立即生效。</p>
            </div>
          </div>
        </div>
      </section>

      <!-- 更多能力 -->
      <section class="im-section" id="more">
        <div class="im-container">
          <div class="im-section-head im-reveal">
            <h2><span class="im-sh-lead">更多贴心能力。</span><span class="im-sh-muted">字里行间，都为你考虑周全。</span></h2>
            <p class="im-section-aside">常用功能皆在顺手处，随手可用，无需另行准备。</p>
          </div>

          <div class="im-release-split">
            <div class="im-code-card im-reveal">
              <div class="im-code-head">
                <span class="im-lights" aria-hidden="true"><i class="dot r"></i><i class="dot y"></i><i class="dot g"></i></span>
                <span>功能亮点 · INKMARK v{{ version }}</span>
                <span>持续打磨</span>
              </div>
              <div class="im-code-head im-code-subhead">
                <span>近期更新</span>
                <span class="im-code-meta">
                  <span>2026-12</span>
                  <a :href="withBase('/guide/features')">全部功能 ↗</a>
                </span>
              </div>
              <ul class="im-changelog">
                <li v-for="line in changelog" :key="line">{{ line }}</li>
              </ul>
            </div>

            <ul class="im-abilities im-reveal">
              <li v-for="item in abilities" :key="item.title" class="im-ability">
                <span class="im-ab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" v-html="item.icon"></svg></span>
                <div>
                  <h4>{{ item.title }}</h4>
                  <p>{{ item.desc }}</p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <!-- 结尾 CTA -->
      <section class="im-section" id="start">
        <div class="im-container">
          <div class="im-cta-panel im-reveal">
            <canvas class="im-cta-shader" aria-hidden="true"></canvas>
            <span class="im-cta-kicker">开始使用 · INKMARK {{ version }}</span>
            <h2>落笔从容，成篇自在</h2>
            <p class="im-cta-sub">
              打开即可落笔，不必另行准备。从第一行字起，纸面随心意舒展，让每一段思绪都自有章法。
            </p>
            <div class="im-cta-platforms">
              <a
                class="im-cta-plat"
                :href="withBase('/playground/')"
                target="_blank"
                rel="noopener noreferrer"
              >
                <strong>在线体验</strong>
                <span>完整编辑器与所有交互</span>
              </a>
              <a class="im-cta-plat" :href="withBase('/guide/getting-started')">
                <strong>快速开始</strong>
                <span>从第一句话到完整成稿</span>
              </a>
              <a class="im-cta-plat" :href="withBase('/guide/features')">
                <strong>功能特性</strong>
                <span>探索全部排版与辅助能力</span>
              </a>
            </div>
            <div class="im-cta-actions">
              <a
                class="im-btn im-btn-light"
                :href="withBase('/playground/')"
                target="_blank"
                rel="noopener noreferrer"
              >立即体验 <span aria-hidden="true">→</span></a>
              <a class="im-btn im-btn-outline-dark" :href="withBase('/guide/features')">了解全部功能</a>
            </div>
          </div>
        </div>
      </section>
    </main>

    <footer class="im-footer">
      <div class="im-container im-footer-inner">
        <div class="im-footer-brand">
          <img :src="withBase('/logo.svg')" width="22" height="22" alt="InkMark" />
          <div><strong>InkMark</strong><span>© 2026 InkMark · 让每一段思绪自有章法</span></div>
        </div>
        <div class="im-footer-links">
          <a :href="withBase('/guide/getting-started')">快速开始</a>
          <a :href="withBase('/guide/shortcuts')">快捷键</a>
          <a :href="withBase('/guide/features')">功能特性</a>
          <a :href="withBase('/playground/')" target="_blank" rel="noopener noreferrer">在线体验</a>
        </div>
      </div>
    </footer>
  </div>
</template>
