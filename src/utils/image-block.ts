/**
 * 图片块工具：标准 Markdown 图片语法解析、地址清洗、解析回调与 Markdown 生成
 *
 * 语法与 Markdown 完全一致（不再使用自定义 @image 指令）：
 *   ![描述](图片地址)
 *   ![描述](<含空格或括号的地址.png>)
 *   ![描述](图片地址 "可选标题")
 *   图片描述为空时仍支持：![](图片地址)
 *
 * 独立成行（顶层，行内只有一张图片）的 Markdown 图片在实时预览中按图片块渲染，
 * 支持与视频块一致的悬停编辑 / 源码按钮与编辑弹窗；段落中的行内图片保持行内渲染。
 */
import type { InkMarkFileResult } from '../types';
import { fileNameFromUrl, getFileExt } from './file';

export const IMAGE_BLOCK_NAME_FALLBACK = '图片';

/** 顶层独立成行的标准 Markdown 图片：`![alt](url)` / `![alt](<url>)` / `![alt](url "title")` */
export const IMAGE_LINE_RE =
  /^\s{0,3}!\[((?:\\.|[^\]])*)\]\(\s*(?:<([^>]*)>|([^\s)]*))(?:\s+(?:"([^"]*)"|'([^']*)'))?\s*\)\s*$/;

export interface ParsedMarkdownImage {
  /** 描述（alt） */
  name: string;
  /** 图片链接（未清洗，可能为空） */
  url: string;
  /** 可选 Markdown 标题（`![alt](url "title")`） */
  title: string;
}

export interface InkMarkImageInfo {
  /** 显示标题 / alt */
  name: string;
  /** 清洗后的图片链接 */
  url: string;
  /** 源码中的原始目标 */
  target: string;
  /** 扩展名（小写，不含点） */
  ext: string;
}

/** 清洗图片地址：允许 http(s) / data:image / blob / 相对路径，拒绝脚本与其他 data 协议 */
export function safeImageUrl(url: string): string {
  const value = (url || '').replace(/[\r\n]+/g, '').trim();
  if (!value) return '';
  if (/^\s*(?:javascript|vbscript):/i.test(value)) return '';
  if (/^\s*data:(?!image\/)/i.test(value)) return '';
  return value;
}

/** 校验图片链接：有效返回清洗后的链接，否则返回 null */
export function normalizeImageUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const safe = safeImageUrl(raw);
  return safe || null;
}

/** 从文件名生成图片描述（去除扩展名） */
export function imageAltFromFileName(name: string): string {
  const base = (name || '').replace(/\.[^.]+$/, '').trim();
  return base || IMAGE_BLOCK_NAME_FALLBACK;
}

/** 解析独立成行的标准 Markdown 图片（整行匹配）；不匹配返回 null */
export function parseMarkdownImageLine(line: string): ParsedMarkdownImage | null {
  const match = (line || '').match(IMAGE_LINE_RE);
  if (!match) return null;
  const name = (match[1] || '').replace(/\\\]/g, ']').replace(/\\\\/g, '\\').replace(/\s+/g, ' ').trim();
  const url = (match[2] ?? match[3] ?? '').trim();
  const title = (match[4] ?? match[5] ?? '').trim();
  return { name, url, title };
}

/** 兼容解析历史图片块内容（可选）：`[描述](地址)` / `描述 | 地址` / 纯地址 / 纯描述 */
export function parseImageBlockContent(raw: string): { name: string; url: string } {
  const text = (raw || '').trim();
  if (!text) return { name: IMAGE_BLOCK_NAME_FALLBACK, url: '' };
  const linkMatch = text.match(/^\[((?:[^\]\\]|\\.)*)\]\(\s*(?:<([^>]*)>|([^\s)]*))(?:\s+["'][^"']*["'])?\s*\)\s*$/);
  if (linkMatch) {
    const name = linkMatch[1].replace(/\\([\\[\]])/g, '$1').trim();
    const url = (linkMatch[2] ?? linkMatch[3] ?? '').trim();
    return { name: name || fileNameFromUrl(url) || IMAGE_BLOCK_NAME_FALLBACK, url };
  }
  const barMatch = text.match(/^(.+?)\s+\|\s+(\S.*)$/);
  if (barMatch) return { name: barMatch[1].trim() || IMAGE_BLOCK_NAME_FALLBACK, url: barMatch[2].trim() };
  if (/^(https?:\/\/|data:image\/|blob:|\/|\.\.?\/)/i.test(text)) {
    return { name: fileNameFromUrl(text) || IMAGE_BLOCK_NAME_FALLBACK, url: text };
  }
  return { name: text, url: '' };
}

/** 结合 resolveFile / resolveLink 回调解析图片（兼容纯标题解析地址、相对路径解析） */
export function resolveImageBlock(
  parsed: { name: string; url: string },
  resolver?: (target: string) => InkMarkFileResult | string | null | undefined,
  linkResolver?: (target: string) => string | null | undefined,
): InkMarkImageInfo {
  let safeParsedUrl = safeImageUrl(parsed.url);
  const target = safeParsedUrl || parsed.name;
  let resolved: InkMarkFileResult | string | null | undefined = null;
  try {
    resolved = resolver?.(target);
  } catch (error) {
    console.warn('[ink-mark] resolveImage error', error);
  }
  let name = parsed.name;
  let url = safeParsedUrl;
  if (typeof resolved === 'string') {
    url = resolved || url;
  } else if (resolved && typeof resolved === 'object') {
    name = resolved.name || name;
    url = resolved.url || url;
  }
  url = safeImageUrl(url);
  if (url && !/^(https?:|data:image\/|blob:|\/\/)/i.test(url) && typeof linkResolver === 'function') {
    try {
      const linked = linkResolver(url);
      if (linked) url = safeImageUrl(linked) || url;
    } catch (error) {
      console.warn('[ink-mark] resolveLink (image) error', error);
    }
  }
  const finalName = (name || fileNameFromUrl(url) || IMAGE_BLOCK_NAME_FALLBACK).trim();
  const safe = safeImageUrl(url);
  return {
    name: finalName,
    url: safe,
    target: target || finalName,
    ext: getFileExt(finalName) || getFileExt(safe),
  };
}

/**
 * 生成标准 Markdown 图片源码（与 Markdown 语法一致）：
 * - `![描述](地址)`；
 * - 描述中的 `]` 转义；
 * - 地址含空格/括号/尖括号时使用 `<地址>` 包裹；
 * - 空地址生成 `![描述]()` 占位（描述为空时回退为「图片」）。
 */
export function buildImageBlockMarkdown(name: string, url = ''): string {
  const safeName = (name || IMAGE_BLOCK_NAME_FALLBACK).replace(/[\r\n]+/g, ' ').replace(/\]/g, '\\]').trim();
  const safeUrl = (url || '').replace(/[\r\n]+/g, '').trim();
  const urlPart = /[\s()<>]/.test(safeUrl) ? `<${safeUrl.replace(/>/g, '%3E')}>` : safeUrl;
  return `![${safeName}](${urlPart})`;
}

/** 空图片地址占位文案 */
export function imageEmptyLabel(locale = 'zh-CN'): string {
  return locale.toLowerCase().startsWith('zh') ? '未设置图片地址' : 'No image source';
}
