/**
 * 代码块工具：语法高亮、语言标签、复制按钮与复制反馈
 */
import { reportError } from './errors';
import hljs from 'highlight.js/lib/common';
import { escapeHtml } from './dom';
import { iconSvg } from '../ui/icons';

/** 代码块语言标签（空语言回退 text） */
export function codeLangLabel(lang?: string): string {
  const value = (lang || '').trim().toLowerCase();
  return value || 'text';
}

export interface CodeLangOption {
  /** 写入围栏的语言标识（```lang） */
  value: string;
  /** 下拉列表展示名 */
  label: string;
  /** 常见别名（用于匹配已有代码块语言） */
  aliases?: string[];
}

/** 代码块语言选择列表（实时预览语言标签下拉框） */
export const CODE_LANG_OPTIONS: CodeLangOption[] = [
  { value: 'text', label: 'Text', aliases: ['', 'plain', 'plaintext', 'txt'] },
  { value: 'javascript', label: 'JavaScript', aliases: ['js', 'jsx', 'mjs', 'cjs'] },
  { value: 'typescript', label: 'TypeScript', aliases: ['ts', 'tsx', 'mts', 'cts'] },
  { value: 'html', label: 'HTML', aliases: ['htm'] },
  { value: 'css', label: 'CSS' },
  { value: 'scss', label: 'SCSS' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML', aliases: ['yml'] },
  { value: 'markdown', label: 'Markdown', aliases: ['md'] },
  { value: 'python', label: 'Python', aliases: ['py'] },
  { value: 'java', label: 'Java' },
  { value: 'kotlin', label: 'Kotlin', aliases: ['kt'] },
  { value: 'swift', label: 'Swift' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++', aliases: ['c++', 'cc', 'cxx', 'hpp'] },
  { value: 'csharp', label: 'C#', aliases: ['cs'] },
  { value: 'go', label: 'Go', aliases: ['golang'] },
  { value: 'rust', label: 'Rust', aliases: ['rs'] },
  { value: 'php', label: 'PHP' },
  { value: 'ruby', label: 'Ruby', aliases: ['rb'] },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Bash', aliases: ['sh', 'shell', 'zsh'] },
  { value: 'powershell', label: 'PowerShell', aliases: ['ps1', 'pwsh'] },
  { value: 'diff', label: 'Diff', aliases: ['patch'] },
  { value: 'dockerfile', label: 'Dockerfile', aliases: ['docker'] },
  { value: 'graphql', label: 'GraphQL', aliases: ['gql'] },
  { value: 'lua', label: 'Lua' },
  { value: 'r', label: 'R' },
  { value: 'dart', label: 'Dart' },
  { value: 'scala', label: 'Scala' },
  { value: 'vue', label: 'Vue' },
  { value: 'mermaid', label: 'Mermaid' },
];

/** 按语言值或别名查找语言选项 */
export function findCodeLangOption(lang?: string): CodeLangOption | undefined {
  const value = (lang || '').trim().toLowerCase();
  return CODE_LANG_OPTIONS.find((item) => item.value === value || item.aliases?.includes(value));
}

/** 使用 highlight.js 高亮代码为 HTML；未知语言或关闭高亮时回退为纯转义文本 */
export function highlightCodeHtml(code: string, lang: string, enabled = true): string {
  const language = (lang || '').trim().toLowerCase();
  if (enabled && language && hljs.getLanguage(language)) {
    try {
      return hljs.highlight(code, { language, ignoreIllegals: true }).value;
    } catch (error) {
      reportError('highlightCode', error);
      return escapeHtml(code);
    }
  }
  return escapeHtml(code);
}

/** 复制按钮 HTML：复制图标 + 对勾图标（通过 .is-copied 切换） */
export function codeCopyButtonHtml(locale = 'zh-CN', size = 15): string {
  const isEn = locale.toLowerCase().startsWith('en');
  const title = isEn ? 'Copy code' : '复制代码';
  return (
    `<button type="button" class="ink-code-copy" title="${title}" aria-label="${title}">` +
    `<span class="ink-code-copy-icon">${iconSvg('copy', size)}</span>` +
    `<span class="ink-code-copy-check">${iconSvg('check', size)}</span>` +
    `</button>`
  );
}

/** 复制成功反馈：切换对勾图标与「已复制」提示，1.5s 后恢复 */
export function flashCopied(btn: HTMLElement, locale = 'zh-CN', duration = 1500): void {
  const isEn = locale.toLowerCase().startsWith('en');
  const copied = isEn ? 'Copied' : '已复制';
  if (!btn.dataset.copyTitle) btn.dataset.copyTitle = btn.getAttribute('title') || '';
  btn.classList.add('is-copied');
  btn.setAttribute('title', copied);
  btn.setAttribute('aria-label', copied);
  const prev = Number(btn.dataset.copyTimer || 0);
  if (prev) window.clearTimeout(prev);
  const timer = window.setTimeout(() => {
    btn.classList.remove('is-copied');
    btn.setAttribute('title', btn.dataset.copyTitle || '');
    btn.setAttribute('aria-label', btn.dataset.copyTitle || '');
    delete btn.dataset.copyTimer;
  }, duration);
  btn.dataset.copyTimer = String(timer);
}
