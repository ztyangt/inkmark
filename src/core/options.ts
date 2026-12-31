/**
 * 配置规范化与运行时校验：HTML 属性解析、configure() 与构造函数共享同一套归一化逻辑，
 * 非法值回退到当前配置/默认值，避免 DOM/状态不一致。
 */
import { DEFAULT_OPTIONS } from '../config/defaults';
import { normalizeEmojiGroups } from '../utils/emoji';
import type {
  InkMarkAiMcpServer,
  InkMarkAiPrompt,
  InkMarkFooterItemKey,
  InkMarkLineWidth,
  InkMarkLocale,
  InkMarkMode,
  InkMarkOptions,
  InkMarkOutlineMode,
  InkMarkPartialOptions,
} from '../types';

const MODES: InkMarkMode[] = ['live', 'source', 'reading'];
const LINE_WIDTHS: InkMarkLineWidth[] = ['narrow', 'standard', 'wide', 'full'];
const LOCALES: InkMarkLocale[] = ['zh-CN', 'en-US'];
const OUTLINE_MODES: InkMarkOutlineMode[] = ['left', 'right', 'floating'];
const RAIL_SIDES = ['left', 'right'] as const;
const FOOTER_ITEM_KEYS: InkMarkFooterItemKey[] = ['stats', 'focus', 'position', 'mode'];

const BOOLEAN_KEYS = [
  'readonly',
  'titleBlock',
  'abstractBlock',
  'abstractCollapsed',
  'contextMenu',
  'outline',
  'outlineRail',
  'outlineCollapsed',
  'footer',
  'aiOpen',
  'aiTools',
  'focusMode',
  'typewriter',
  'highlightActiveLine',
  'lineNumbers',
  'lineWrapping',
  'spellcheck',
  'chineseTypography',
  'smartPunctuation',
  'autoPair',
  'autoPairChinese',
  'justify',
  'livePreview',
  'highlightCode',
  'saveShortcut',
] as const;

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/** 校验并规范化 AI 快捷指令列表（过滤非法项、保留 apply 与 hidden） */
export function sanitizeAiPrompts(value: unknown, fallback: InkMarkAiPrompt[] = []): InkMarkAiPrompt[] {
  if (!Array.isArray(value)) return fallback.map((item) => ({ ...item }));
  const out: InkMarkAiPrompt[] = [];
  const seenLabels = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<InkMarkAiPrompt>;
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (!label) continue;
    const prompt = typeof item.prompt === 'string' ? item.prompt : '';
    const apply = item.apply === 'replace' || item.apply === 'insert' || item.apply === 'append' ? item.apply : undefined;
    const key = `${label}\u0000${prompt}`;
    if (seenLabels.has(key)) continue;
    seenLabels.add(key);
    out.push({
      label,
      prompt,
      ...(apply ? { apply } : {}),
      ...(item.hidden === true ? { hidden: true } : {}),
    });
  }
  return out;
}

/** 合并并归一化配置：partial 覆盖 base，非法值回退到 base（默认 DEFAULT_OPTIONS） */
export function normalizeOptions(
  partial?: InkMarkPartialOptions,
  base: Readonly<InkMarkOptions> = DEFAULT_OPTIONS,
): InkMarkOptions {
  const merged: InkMarkOptions = {
    ...base,
    ...(partial as Partial<InkMarkOptions> | undefined),
    aiConfig: { ...base.aiConfig, ...(partial?.aiConfig || {}) },
    aiPrompts: partial?.aiPrompts
      ? partial.aiPrompts.map((prompt) => ({ ...prompt }))
      : base.aiPrompts.map((prompt) => ({ ...prompt })),
  };
  return sanitizeOptions(merged, base, partial);
}

function normalizeMcpServers(value: unknown): InkMarkAiMcpServer[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const out: InkMarkAiMcpServer[] = [];
  value.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const item = raw as Partial<InkMarkAiMcpServer>;
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    if (!url) return;
    let name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `mcp-${index + 1}`;
    const baseName = name;
    let suffix = 2;
    while (seen.has(name)) name = `${baseName}-${suffix++}`;
    seen.add(name);
    const headers: Record<string, string> = {};
    if (item.headers && typeof item.headers === 'object') {
      for (const [key, val] of Object.entries(item.headers)) {
        if (typeof val === 'string' && key.trim()) headers[key] = val;
      }
    }
    out.push({
      name,
      url,
      ...(Object.keys(headers).length ? { headers } : {}),
      timeoutMs: clamp(finiteNumber(item.timeoutMs, 15_000), 1000, 120_000),
    });
  });
  return out.length ? out : undefined;
}

function sanitizeOptions(
  options: InkMarkOptions,
  base: Readonly<InkMarkOptions>,
  partial?: InkMarkPartialOptions,
): InkMarkOptions {
  const next: InkMarkOptions = { ...options };

  next.mode = MODES.includes(next.mode) ? next.mode : base.mode;
  next.lineWidth = LINE_WIDTHS.includes(next.lineWidth) ? next.lineWidth : base.lineWidth;
  next.locale = LOCALES.includes(next.locale) ? next.locale : base.locale;
  next.outlineRailLength = next.outlineRailLength === 'level' ? 'level' : 'uniform';
  next.outlineMode = OUTLINE_MODES.includes(next.outlineMode) ? next.outlineMode : base.outlineMode;
  next.outlineRailSide = (RAIL_SIDES as readonly string[]).includes(next.outlineRailSide)
    ? next.outlineRailSide
    : base.outlineRailSide;

  const footerItems = Array.isArray(next.footerItems)
    ? next.footerItems.filter(
        (item, index, list): item is InkMarkFooterItemKey =>
          FOOTER_ITEM_KEYS.includes(item as InkMarkFooterItemKey) && list.indexOf(item) === index,
      )
    : [];
  next.footerItems = Array.isArray(next.footerItems) ? footerItems : [...base.footerItems];

  const theme = typeof next.theme === 'string' ? next.theme.trim() : '';
  next.theme = theme || base.theme || DEFAULT_OPTIONS.theme;

  next.value = sanitizeString(next.value, base.value);
  next.title = sanitizeString(next.title, base.title).replace(/[\r\n]+/g, ' ');
  next.abstract = sanitizeString(next.abstract, base.abstract).replace(/\r\n?/g, '\n');
  next.placeholder = sanitizeString(next.placeholder, base.placeholder);
  next.customCss = sanitizeString(next.customCss, base.customCss);
  next.ariaLabel = sanitizeString(next.ariaLabel, base.ariaLabel);
  next.mermaidTheme = sanitizeString(next.mermaidTheme, base.mermaidTheme).trim() || 'default';
  for (const key of ['uploadImage', 'uploadFile', 'uploadVideo'] as const) {
    if (typeof next[key] === 'function') continue;
    // 显式传入 undefined 表示清除上传回调；未传入时沿用原配置
    const provided = !!partial && Object.prototype.hasOwnProperty.call(partial, key);
    next[key] = !provided && typeof base[key] === 'function' ? base[key] : undefined;
  }

  const mutable = next as unknown as Record<string, unknown>;
  for (const key of BOOLEAN_KEYS) {
    if (typeof next[key] !== 'boolean') {
      mutable[key] = base[key];
    }
  }

  if (typeof next.toolbar !== 'boolean') {
    if (Array.isArray(next.toolbar) && next.toolbar.every((item) => typeof item === 'string')) {
      next.toolbar = [...next.toolbar];
    } else {
      next.toolbar = Array.isArray(base.toolbar) ? [...base.toolbar] : base.toolbar;
    }
  }

  next.outlineWidth = clamp(finiteNumber(next.outlineWidth, base.outlineWidth), 120, 480);
  next.typewriterRatio = clamp(finiteNumber(next.typewriterRatio, base.typewriterRatio), 0.4, 0.7);
  next.tabSize = Math.round(clamp(finiteNumber(next.tabSize, base.tabSize), 1, 8));
  next.debounce = clamp(finiteNumber(next.debounce, base.debounce), 0, 2000);
  if (next.fontSize !== undefined && !(typeof next.fontSize === 'number' && Number.isFinite(next.fontSize) && next.fontSize > 0)) {
    next.fontSize = undefined;
  }

  const normalizeModels = (value: unknown): string[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const name = item.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      out.push(name);
    }
    return out.length ? out : undefined;
  };
  next.aiConfig = {
    baseURL: sanitizeString(next.aiConfig?.baseURL, base.aiConfig.baseURL),
    apiKey: sanitizeString(next.aiConfig?.apiKey, base.aiConfig.apiKey),
    model: sanitizeString(next.aiConfig?.model, base.aiConfig.model),
    temperature: clamp(finiteNumber(next.aiConfig?.temperature, base.aiConfig.temperature), 0, 2),
    systemPrompt: sanitizeString(next.aiConfig?.systemPrompt, base.aiConfig.systemPrompt),
    headers:
      next.aiConfig?.headers && typeof next.aiConfig.headers === 'object'
        ? { ...next.aiConfig.headers }
        : base.aiConfig.headers,
    provider: sanitizeString(next.aiConfig?.provider, base.aiConfig.provider || 'openai').trim() || 'openai',
    timeoutMs: clamp(finiteNumber(next.aiConfig?.timeoutMs, base.aiConfig.timeoutMs ?? 60_000), 1000, 600_000),
    maxRetries: Math.round(clamp(finiteNumber(next.aiConfig?.maxRetries, base.aiConfig.maxRetries ?? 1), 0, 5)),
    mcpServers: normalizeMcpServers(next.aiConfig?.mcpServers),
    models: normalizeModels(next.aiConfig?.models),
  };

  const rawPrompts = partial?.aiPrompts !== undefined ? partial.aiPrompts : next.aiPrompts;
  next.aiPrompts = sanitizeAiPrompts(rawPrompts, base.aiPrompts);

  next.emojiGroups = Array.isArray(next.emojiGroups)
    ? normalizeEmojiGroups(next.emojiGroups)
    : normalizeEmojiGroups(base.emojiGroups);

  return next;
}
