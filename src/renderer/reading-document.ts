/**
 * 阅读 / 纯展示共用的文档渲染流程：
 * - 小文档或含脚注 / [TOC] 的文档：整篇同步渲染（DOMPurify 清洗 + Mermaid 后处理）
 * - 超过阈值的大文档：按块切分 + content-visibility 分块容器 + 按帧时间片渐进渲染
 */
import { postProcessReading, type MarkdownRenderer, type RenderMarkdownOptions } from './markdown';
import { estimateMarkdownHeight, hasGlobalReadingSyntax, splitMarkdownChunks } from '../utils/markdown-chunks';

/** 超过该字符数的文档采用分块渐进渲染，避免一次性同步渲染/插入数 MB DOM 造成长时间卡顿 */
const PROGRESSIVE_READING_THRESHOLD = 120000;
/** 每块目标字符数（约 8–12ms 渲染 + 插入，主线程可在块间让出） */
const READING_CHUNK_TARGET = 14000;

/** 让出一帧（带定时器兜底，避免后台标签页 rAF 挂起时阻塞渲染） */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    requestAnimationFrame(done);
    setTimeout(done, 48);
  });
}

export interface RenderReadingDocumentOptions {
  source: string;
  renderer: MarkdownRenderer;
  renderOptions: RenderMarkdownOptions;
  /** Mermaid 图表主题（默认 default） */
  mermaidTheme?: string;
  /** 返回 true 时中止当前渲染（模式切换 / 内容变更 / 实例销毁） */
  shouldAbort?: () => boolean;
  progressiveThreshold?: number;
  chunkTarget?: number;
}

export type RenderReadingDocumentStatus = 'done' | 'aborted';

export async function renderReadingDocument(
  target: HTMLElement,
  options: RenderReadingDocumentOptions,
): Promise<RenderReadingDocumentStatus> {
  const shouldAbort = options.shouldAbort;
  const threshold = options.progressiveThreshold ?? PROGRESSIVE_READING_THRESHOLD;
  const chunkTarget = options.chunkTarget ?? READING_CHUNK_TARGET;
  const { source, renderer, renderOptions } = options;
  if (shouldAbort?.()) return 'aborted';

  const canProgressive = source.length > threshold && !hasGlobalReadingSyntax(source);
  const chunks = canProgressive ? splitMarkdownChunks(source, chunkTarget, renderOptions.__customBlocks) : null;
  if (chunks && chunks.length > 1) {
    // 大文档：清空容器后逐块渲染、逐块插入并在块间让出主线程；首块立即出现，后续渐进补齐。
    // 每块包裹在 content-visibility:auto 的独立容器中，屏幕外分块跳过布局/绘制，避免随内容增长反复全量布局。
    target.innerHTML = '';
    target.classList.add('is-progressive');
    const usedSlugs = new Set<string>();
    // 首块校准：用首块真实测量高度 / 粗略估算高度得到比例，其余分块按比例估算占位高度
    let heightScale = 1;
    let calibrated = false;
    // 按帧时间片渐进渲染：每帧约 10ms 预算，块间让出到下一帧，保证页面可响应、可滚动、持续绘制
    let frameDeadline = performance.now() + 10;
    let chunkOffset = 0;
    let chunkLineOffset = 0;
    for (let i = 0; i < chunks.length; i++) {
      if (shouldAbort?.()) return 'aborted';
      const chunk = chunks[i];
      const roughHeight = estimateMarkdownHeight(chunk);
      const html = renderer.render(chunk, {
        ...renderOptions,
        __usedSlugs: usedSlugs,
        __sourceOffset: chunkOffset,
        __sourceLineOffset: chunkLineOffset,
      }).html;
      if (shouldAbort?.()) return 'aborted';
      const section = document.createElement('div');
      section.className = 'ink-reading-chunk' + (calibrated ? '' : ' is-measuring');
      section.style.containIntrinsicSize = `auto ${Math.max(120, Math.round(roughHeight * heightScale))}px`;
      section.innerHTML = html;
      target.appendChild(section);
      chunkOffset += chunk.length;
      let newlines = 0;
      for (let k = 0; k < chunk.length; k++) if (chunk.charCodeAt(k) === 10) newlines++;
      chunkLineOffset += newlines;
      if (!calibrated) {
        // 仅首块做一次隔离布局测量，校准后续分块的高度估算比例；之后不再强制布局
        const measured = section.getBoundingClientRect().height;
        section.classList.remove('is-measuring');
        if (measured > 0 && roughHeight > 0) heightScale = measured / roughHeight;
        section.style.containIntrinsicSize = `auto ${Math.max(1, Math.ceil(measured || roughHeight * heightScale))}px`;
        calibrated = true;
      }
      if (i < chunks.length - 1 && performance.now() >= frameDeadline) {
        await nextFrame();
        if (shouldAbort?.()) return 'aborted';
        frameDeadline = performance.now() + 10;
      }
    }
    try {
      await postProcessReading(target, options.mermaidTheme ?? 'default', renderOptions.locale ?? 'zh-CN');
    } catch (error) {
      console.warn('[ink-mark] mermaid render error', error);
    }
    return 'done';
  }

  target.classList.remove('is-progressive');
  const result = renderer.render(source, renderOptions);
  if (shouldAbort?.()) return 'aborted';
  target.innerHTML = result.html;
  try {
    await postProcessReading(target, options.mermaidTheme ?? 'default', renderOptions.locale ?? 'zh-CN');
  } catch (error) {
    console.warn('[ink-mark] mermaid render error', error);
  }
  return 'done';
}
