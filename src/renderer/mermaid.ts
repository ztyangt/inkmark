/**
 * Mermaid 懒加载渲染器
 * - 动态 import('mermaid')，未使用图表时不增加首屏负担
 * - 使用串行队列 + LRU 缓存，避免大文档重复渲染同一图表
 * - securityLevel: 'strict' 防止图表代码注入；flowchart.htmlLabels=false 使 SVG 可独立导出 PNG
 * - 支持 `mermaid` / `flow` / `sequence` 围栏，以及纯文本代码块自动识别 Mermaid 语法
 */
import { uid, escapeHtml } from '../utils/dom';
import { attachDiagramToolbar, getCardZoomer } from '../editor/diagram-controls';

export type DiagramLang = 'mermaid' | 'flow' | 'sequence';

export type DiagramRenderResult =
  | { ok: true; svg: string }
  | { ok: false; error: string };

interface MermaidModule {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, code: string) => Promise<{ svg: string }>;
}

let mermaidPromise: Promise<MermaidModule> | null = null;
let initializedTheme = '';
let renderQueue: Promise<unknown> = Promise.resolve();
const svgCache = new Map<string, string>();
const MAX_CACHE = 120;

/** 按默认行为直接支持的代码块语言 */
const DIRECT_DIAGRAM_LANGS = new Set(['mermaid', 'flow', 'sequence']);
/** 默认行为：这些围栏语言若内容像 Mermaid 也会自动识别为图表 */
const PLAIN_FENCE_LANGS = new Set(['', 'text', 'txt', 'plain']);
const FRONTMATTER_RE = /^---[\s\S]*?---\s*/;
const MERMAID_HEADER_RE =
  /^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|quadrantChart|requirementDiagram|gitGraph|mindmap|timeline|sankey-beta|xychart-beta|block-beta|packet-beta|architecture-beta|c4(?:Context|Container|Component|Dynamic|Deployment))\b/i;

function looksLikeMermaidSource(code: string): boolean {
  const first = code
    .replace(FRONTMATTER_RE, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return !!first && MERMAID_HEADER_RE.test(first);
}

/** 默认行为：由围栏语言与正文判定图表语言（非图表返回 null） */
export function detectDiagramLang(fenceLang: string, code: string): DiagramLang | null {
  const lang = (fenceLang || '').trim().toLowerCase();
  if (DIRECT_DIAGRAM_LANGS.has(lang)) return lang as DiagramLang;
  if (PLAIN_FENCE_LANGS.has(lang) && looksLikeMermaidSource(code)) return 'mermaid';
  return null;
}

/** flowchart.js 风格 `flow` 代码 → Mermaid `flowchart TD`（按默认行为） */
function convertFlowToMermaid(code: string): string {
  const nodes = new Map<string, { type: string; label: string }>();
  const edges: string[] = [];
  const renderNode = (id: string): string => {
    const n = nodes.get(id);
    const label = (n?.label || id).replace(/"/g, '#quot;');
    switch (n?.type) {
      case 'start':
      case 'end':
        return `${id}(["${label}"])`;
      case 'condition':
        return `${id}{"${label}"}`;
      case 'inputoutput':
        return `${id}[/"${label}"/]`;
      case 'subroutine':
      case 'parallel':
        return `${id}[["${label}"]]`;
      default:
        return `${id}["${label}"]`;
    }
  };
  for (const rawLine of code.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const def = /^([\w-]+)=>(\w+):\s*(.*?)(?:\|[\w]+)?(?::>.*)?$/.exec(line);
    if (def) {
      nodes.set(def[1], { type: def[2], label: def[3] });
      continue;
    }
    const parts = line.split('->').map((s) => s.trim());
    for (let i = 0; i + 1 < parts.length; i++) {
      const a = /^([\w-]+)(?:\((\w+)(?:,\s*\w+)?\))?$/.exec(parts[i]);
      const b = /^([\w-]+)/.exec(parts[i + 1]);
      if (!a || !b) continue;
      const cond = a[2] && !['right', 'left', 'bottom', 'top'].includes(a[2]) ? `|${a[2]}|` : '';
      edges.push(`${renderNode(a[1])} -->${cond} ${renderNode(b[1])}`);
    }
  }
  return 'flowchart TD\n' + edges.map((e) => `  ${e}`).join('\n');
}

/** 简写 `sequence` 代码 → Mermaid `sequenceDiagram`（按默认行为） */
function convertSequenceToMermaid(code: string): string {
  const out = ['sequenceDiagram'];
  for (const rawLine of code.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let m: RegExpExecArray | null;
    if ((m = /^title\s*:?\s*(.*)$/i.exec(line))) out.push(`  title ${m[1]}`);
    else if ((m = /^participant\s+(.*)$/i.exec(line))) out.push(`  participant ${m[1]}`);
    else if ((m = /^note\s+(left of|right of|over)\s+([^:]+):\s*(.*)$/i.exec(line)))
      out.push(`  Note ${m[1].toLowerCase()} ${m[2].trim()}: ${m[3]}`);
    else if ((m = /^(.+?)\s*(-->>|->>|-->|->|--x|-x)\s*(.+?)\s*:\s*(.*)$/.exec(line))) {
      const arrow =
        ({ '->': '->>', '-->': '-->>', '->>': '-)', '-->>': '--)', '-x': '-x', '--x': '--x' } as Record<string, string>)[m[2]] ||
        '->>';
      out.push(`  ${m[1].trim()}${arrow}${m[3].trim()}: ${m[4]}`);
    }
  }
  return out.join('\n');
}

/** 默认行为：渲染前把 flow / sequence 简写转换成 Mermaid 源码 */
export function convertDiagramSource(lang: DiagramLang, code: string): string {
  if (lang === 'flow') return convertFlowToMermaid(code);
  if (lang === 'sequence') return convertSequenceToMermaid(code);
  return code;
}

async function loadMermaid(theme: string): Promise<MermaidModule> {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((mod) => {
      const imported = mod as unknown as { default?: MermaidModule };
      const mermaid: MermaidModule = imported.default ?? (mod as unknown as MermaidModule);
      return mermaid;
    });
  }
  const mermaid = await mermaidPromise;
  const normalizedTheme = theme || 'default';
  if (initializedTheme !== normalizedTheme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: normalizedTheme,
      fontFamily: 'var(--ink-font-sans, sans-serif)',
      // 默认行为：htmlLabels=false 避免 foreignObject，导出 SVG/PNG 更干净
      flowchart: { htmlLabels: false, curve: 'basis' },
      suppressErrorRendering: true,
    });
    initializedTheme = normalizedTheme;
  }
  return mermaid;
}

function cacheSet(key: string, value: string) {
  if (svgCache.size >= MAX_CACHE) {
    const firstKey = svgCache.keys().next().value;
    if (firstKey !== undefined) svgCache.delete(firstKey);
  }
  svgCache.set(key, value);
}

/** 清理 Mermaid 失败后可能遗留的临时节点 */
function cleanupMermaidTemp(id: string) {
  document.getElementById(`d${id}`)?.remove();
  document.getElementById(id)?.remove();
  document.querySelectorAll(`[id="d${id}"]`).forEach((n) => n.remove());
}

/**
 * 渲染图表并返回结构化结果（供 Mermaid 块组件区分成功/错误态）
 * @param code 源码正文（不含围栏）
 * @param theme Mermaid 主题（default / dark / forest / neutral / base）
 * @param lang 围栏图表语言（mermaid / flow / sequence）
 */
export function renderDiagram(
  code: string,
  theme = 'default',
  lang: DiagramLang = 'mermaid',
): Promise<DiagramRenderResult> {
  const normalizedTheme = theme || 'default';
  const prepared = convertDiagramSource(lang, code);
  const trimmed = prepared.trim();
  if (!trimmed) return Promise.resolve({ ok: false, error: '' });
  const cacheKey = `${normalizedTheme}::${lang}::${trimmed}`;
  const cached = svgCache.get(cacheKey);
  if (cached) return Promise.resolve({ ok: true, svg: cached });

  const task = renderQueue.then(async (): Promise<DiagramRenderResult> => {
    const mermaid = await loadMermaid(normalizedTheme);
    const id = uid('ink-mermaid');
    try {
      const { svg } = await mermaid.render(id, trimmed);
      cacheSet(cacheKey, svg);
      return { ok: true, svg };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: message };
    } finally {
      cleanupMermaidTemp(id);
    }
  });
  renderQueue = task.catch(() => undefined);
  return task;
}

/** 兼容原 API：渲染成功返回 SVG 字符串，失败返回带错误信息的占位 HTML */
export async function renderMermaid(code: string, theme = 'default'): Promise<string> {
  const res = await renderDiagram(code, theme, 'mermaid');
  if (res.ok) return res.svg;
  if (!code.trim()) return '';
  return `<div class="ink-mermaid-error"><strong>Mermaid 渲染失败</strong><pre>${escapeHtml(res.error)}</pre></div>`;
}

/** 在指定容器中查找 mermaid 代码块并替换为渲染后的图表（阅读模式/导出） */
export async function renderMermaidIn(container: HTMLElement, theme = 'default', locale = 'zh-CN'): Promise<void> {
  const blocks = Array.from(
    container.querySelectorAll<HTMLElement>('pre[data-diagram-lang], pre[data-lang="mermaid"]'),
  );
  if (!blocks.length) return;
  const labelsPrefix = locale === 'en-US' ? 'Diagram error: ' : '图表错误：';
  await Promise.all(
    blocks.map(async (pre) => {
      const code = pre.querySelector('code')?.textContent || pre.textContent || '';
      if (!code.trim()) return;
      const lang: DiagramLang =
        (pre.dataset.diagramLang as DiagramLang | undefined) || 'mermaid';
      const wrapper = document.createElement('div');
      wrapper.className = 'ink-diagram ink-mermaid';
      wrapper.dataset.source = code;
      const body = document.createElement('div');
      body.className = 'ink-diagram-body';
      wrapper.appendChild(body);
      const res = await renderDiagram(code, theme, lang);
      if (res.ok) {
        body.innerHTML = res.svg;
      } else {
        body.classList.add('ink-diagram-error');
        body.textContent = `${labelsPrefix}${(res.error || '').split('\n')[0] || ''}`.trimEnd();
      }
      pre.replaceWith(wrapper);
      if (res.ok && wrapper.isConnected && !wrapper.querySelector('.ink-diagram-toolbar')) {
        attachDiagramToolbar(wrapper, body, { preview: true, locale });
        getCardZoomer(body);
      }
    }),
  );
}
