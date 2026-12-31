/**
 * Callout 共享定义
 * - 15 种类型：key / 英文标签 / 中文标签 / 颜色 / SVG 图标
 * - 别名归一化（summary → abstract、error → danger 等）
 * - 默认标题与图标 SVG 生成，供实时预览、阅读模式、右键菜单复用
 */

export interface CalloutTypeDef {
  key: string;
  label: string;
  zh: string;
}

/** 「更换类型」菜单一致的全部 15 种 Callout 类型（顺序一致） */
export const CALLOUT_TYPES: CalloutTypeDef[] = [
  { key: 'note', label: 'Note', zh: '笔记' },
  { key: 'abstract', label: 'Abstract', zh: '摘要' },
  { key: 'info', label: 'Info', zh: '信息' },
  { key: 'todo', label: 'Todo', zh: '待办' },
  { key: 'tip', label: 'Tip', zh: '提示' },
  { key: 'success', label: 'Success', zh: '成功' },
  { key: 'question', label: 'Question', zh: '问题' },
  { key: 'warning', label: 'Warning', zh: '警告' },
  { key: 'failure', label: 'Failure', zh: '失败' },
  { key: 'danger', label: 'Danger', zh: '危险' },
  { key: 'bug', label: 'Bug', zh: '' },
  { key: 'example', label: 'Example', zh: '示例' },
  { key: 'quote', label: 'Quote', zh: '引用' },
  { key: 'important', label: 'Important', zh: '重要' },
  { key: 'caution', label: 'Caution', zh: '谨慎' },
];

/** Callout 类型主色表（15 种 + 未知类型默认灰） */
export const CALLOUT_COLORS: Record<string, string> = {
  note: '#448aff',
  abstract: '#00b0ff',
  info: '#00b8d4',
  todo: '#00b8d4',
  tip: '#00bfa5',
  success: '#00c853',
  question: '#64dd17',
  warning: '#ff9100',
  failure: '#ff5252',
  danger: '#ff1744',
  bug: '#f50057',
  example: '#7c4dff',
  quote: '#9e9e9e',
  important: '#8957e5',
  caution: '#da3633',
};

export const DEFAULT_CALLOUT_COLOR = '#8a8f98';

/** 别名映射：兼容 Obsidian 风格的别名写法 */
export const CALLOUT_ALIASES: Record<string, string> = {
  summary: 'abstract',
  tldr: 'abstract',
  hint: 'tip',
  check: 'success',
  done: 'success',
  help: 'question',
  faq: 'question',
  attention: 'warning',
  fail: 'failure',
  missing: 'failure',
  error: 'danger',
  cite: 'quote',
};

/** 归一化 Callout 类型：去空格、小写、别名映射；未知类型原样返回小写 */
export function normalizeCalloutType(raw: string): string {
  const key = (raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!key) return 'note';
  return CALLOUT_ALIASES[key] || key;
}

/** Callout 主色（未知类型返回默认灰） */
export function calloutColor(type: string): string {
  return CALLOUT_COLORS[normalizeCalloutType(type)] || DEFAULT_CALLOUT_COLOR;
}

/** 无标题时显示的默认标题 */
export function calloutDefaultTitle(type: string): string {
  const key = normalizeCalloutType(type);
  const def = CALLOUT_TYPES.find((t) => t.key === key);
  if (def) return def.label;
  return key ? key[0].toUpperCase() + key.slice(1).toLowerCase() : 'Note';
}

/** 类型定义（未知类型按 key 生成） */
export function calloutTypeDef(type: string): CalloutTypeDef {
  const key = normalizeCalloutType(type);
  return (
    CALLOUT_TYPES.find((t) => t.key === key) || {
      key,
      label: key ? key[0].toUpperCase() + key.slice(1) : 'Note',
      zh: '',
    }
  );
}

/** 15 种 Callout SVG 图标路径（viewBox 0 0 24 24，stroke 风格） */
export const CALLOUT_ICON_PATHS: Record<string, string> = {
  note: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  abstract:
    '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  todo: '<circle cx="12" cy="12" r="10"/><path d="m16 9-5.5 5.5L8 12"/>',
  tip: '<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/>',
  success: '<path d="M20 6 9 17l-5-5"/>',
  question:
    '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  warning:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  failure: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  danger:
    '<path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z"/>',
  bug: '<path d="M12 20v-9"/><path d="M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z"/><path d="M14.12 3.88 16 2"/><path d="M21 21a4 4 0 0 0-3.81-4"/><path d="M21 5a4 4 0 0 1-3.55 3.97"/><path d="M22 13h-4"/><path d="M3 21a4 4 0 0 1 3.81-4"/><path d="M3 5a4 4 0 0 0 3.55 3.97"/><path d="M6 13H2"/><path d="m8 2 1.88 1.88"/><path d="M9 7.13V6a3 3 0 1 1 6 0v1.13"/>',
  example:
    '<path d="M3 5h.01"/><path d="M3 12h.01"/><path d="M3 19h.01"/><path d="M8 5h13"/><path d="M8 12h13"/><path d="M8 19h13"/>',
  quote:
    '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>',
  important:
    '<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/>',
  caution:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};

/** 生成 Callout 图标 SVG 字符串 */
export function calloutIconSvg(type: string, className = 'ink-callout-icon-svg'): string {
  const key = normalizeCalloutType(type);
  const paths = CALLOUT_ICON_PATHS[key] || CALLOUT_ICON_PATHS.note;
  return `<svg class="${className}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

/** 菜单/类型列表展示标签：中文 + 英文（Bug 无中文前缀时只显示 Bug） */
export function calloutMenuLabel(type: CalloutTypeDef, isEn: boolean): string {
  if (isEn) return type.label;
  return `${type.zh || ''}${type.label}`;
}
