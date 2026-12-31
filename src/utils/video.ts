/**
 * 视频块工具：语法解析、地址清洗、解析回调与 Markdown 生成
 *
 * 唯一视频块语法（标准 Markdown 本身没有视频块语法）：
 *   @video[标题](视频地址)
 * 不再兼容 `> [!VIDEO] 标题 | 视频地址` 引用块写法。
 */
import type { InkMarkFileResult } from '../types';
import { fileNameFromUrl, getFileExt } from './file';

export const VIDEO_BLOCK_NAME_FALLBACK = '未命名视频';

/** 推荐的单行指令语法：`@video[标题](视频地址)`（不区分大小写） */
export const VIDEO_DIRECTIVE_LINE_RE =
  /^\s{0,3}@video\[((?:[^\]\\]|\\.)*)\]\(\s*(?:<([^>]*)>|([^)\s]*))(?:\s+["'][^"']*["'])?\s*\)\s*$/i;

export interface InkMarkVideoInfo {
  /** 显示标题 / 文件名 */
  name: string;
  /** 可播放的视频地址（已清洗） */
  url: string;
  /** 源码中的原始目标 */
  target: string;
  /** 扩展名（小写，不含点） */
  ext: string;
}

/** 解析推荐单行指令 `@video[标题](地址)`；非指令返回 null */
export function parseVideoDirectiveLine(line: string): { name: string; url: string } | null {
  const match = (line || '').match(VIDEO_DIRECTIVE_LINE_RE);
  if (!match) return null;
  const name = match[1].replace(/\\([\\[\]])/g, '$1').replace(/\s+/g, ' ').trim();
  const url = (match[2] ?? match[3] ?? '').trim();
  return { name: name || fileNameFromUrl(url) || VIDEO_BLOCK_NAME_FALLBACK, url };
}

/**
 * 解析编程写入 payload（`para.video` 命令的 payload 字符串/对象），不参与 Markdown 语法解析：
 * 支持 @video[标题](地址) / [标题](地址) / 标题 | 地址 / 纯地址 / 纯标题。
 */
export function parseVideoPayload(raw: string): { name: string; url: string } {
  const text = (raw || '').trim();
  const directive = parseVideoDirectiveLine(text);
  if (directive) return directive;
  if (!text) return { name: VIDEO_BLOCK_NAME_FALLBACK, url: '' };
  const linkMatch = text.match(/^\[((?:[^\]\\]|\\.)*)\]\(\s*(?:<([^>]*)>|([^)\s]*))(?:\s+["'][^"']*["'])?\s*\)\s*$/);
  if (linkMatch) {
    const name = linkMatch[1].replace(/\\([\\[\]])/g, '$1').trim();
    const url = (linkMatch[2] ?? linkMatch[3] ?? '').trim();
    return { name: name || fileNameFromUrl(url) || VIDEO_BLOCK_NAME_FALLBACK, url };
  }
  const barMatch = text.match(/^(.+?)\s+\|\s+(\S.*)$/);
  if (barMatch) {
    return { name: barMatch[1].trim() || VIDEO_BLOCK_NAME_FALLBACK, url: barMatch[2].trim() };
  }
  if (/^(https?:\/\/|data:|blob:|\/|\.\.?\/)/i.test(text)) {
    return { name: fileNameFromUrl(text) || VIDEO_BLOCK_NAME_FALLBACK, url: text };
  }
  return { name: text, url: '' };
}

/** 清洗视频地址：允许 http(s) / data:video / blob / 相对路径，拒绝脚本及其他 data 协议 */
export function safeVideoUrl(url: string): string {
  const value = (url || '').trim();
  if (!value) return '';
  if (/^\s*(?:javascript|vbscript):/i.test(value)) return '';
  if (/^\s*data:/i.test(value) && !/^\s*data:video\//i.test(value)) return '';
  return value;
}

/** 结合 resolveFile 回调解析视频块（缺省地址或需要改名时） */
export function resolveVideoBlock(
  parsed: { name: string; url: string },
  resolver?: (target: string) => InkMarkFileResult | string | null | undefined,
): InkMarkVideoInfo {
  const safeParsedUrl = safeVideoUrl(parsed.url);
  const target = safeParsedUrl || parsed.name;
  let resolved: InkMarkFileResult | string | null | undefined = null;
  try {
    resolved = resolver?.(target);
  } catch (error) {
    console.warn('[ink-mark] resolveVideo error', error);
  }
  let name = parsed.name;
  let url = safeParsedUrl;
  if (typeof resolved === 'string') {
    url = resolved || url;
  } else if (resolved && typeof resolved === 'object') {
    name = resolved.name || name;
    url = resolved.url || url;
  }
  const finalName = (name || fileNameFromUrl(url) || VIDEO_BLOCK_NAME_FALLBACK).trim();
  const safe = safeVideoUrl(url);
  return {
    name: finalName,
    url: safe,
    target: target || finalName,
    ext: getFileExt(finalName) || getFileExt(safe),
  };
}

/** 生成视频块 Markdown 源码（推荐单行指令 `@video[标题](地址)`） */
export function buildVideoBlockMarkdown(name: string, url = ''): string {
  const safeName = (name || VIDEO_BLOCK_NAME_FALLBACK).replace(/\s+/g, ' ').trim().replace(/([\\\[\]])/g, '\\$1');
  const safeUrl = (url || '').trim();
  if (!safeUrl) return `@video[${safeName}]()`;
  const urlPart = /[\s()<>]/.test(safeUrl) ? `<${safeUrl}>` : safeUrl;
  return `@video[${safeName}](${urlPart})`;
}

/** 空视频地址占位文案 */
export function videoEmptyLabel(locale = 'zh-CN'): string {
  return locale.toLowerCase().startsWith('zh') ? '未设置视频地址' : 'No video source';
}
