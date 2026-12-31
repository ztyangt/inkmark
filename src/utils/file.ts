/**
 * 文件块工具：语法解析、文件类型识别、专属 SVG 图标、下载与格式化
 *
 * 文件块语法（参考引用块，位于引用块体系内）：
 *   > [!FILE] [文件名](下载地址)
 *   > [!FILE] 文件名 | 下载地址
 *   > [!FILE] 文件名            （通过 resolveFile 回调解析地址）
 */
import type { InkMarkFileInfo, InkMarkFileKind, InkMarkFileResult } from '../types';

/** 扩展名 → 文件大类 */
const EXT_KIND: Record<string, InkMarkFileKind> = {
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  docm: 'word',
  dotx: 'word',
  rtf: 'word',
  odt: 'word',
  pages: 'word',
  wps: 'word',
  xls: 'excel',
  xlsx: 'excel',
  xlsm: 'excel',
  xlsb: 'excel',
  csv: 'excel',
  tsv: 'excel',
  ods: 'excel',
  numbers: 'excel',
  et: 'excel',
  ppt: 'ppt',
  pptx: 'ppt',
  pptm: 'ppt',
  pps: 'ppt',
  ppsx: 'ppt',
  odp: 'ppt',
  key: 'ppt',
  dps: 'ppt',
  zip: 'archive',
  '7z': 'archive',
  rar: 'archive',
  gz: 'archive',
  tar: 'archive',
  tgz: 'archive',
  bz2: 'archive',
  xz: 'archive',
  zst: 'archive',
  mp3: 'audio',
  wav: 'audio',
  m4a: 'audio',
  flac: 'audio',
  ogg: 'audio',
  aac: 'audio',
  wma: 'audio',
  opus: 'audio',
  aiff: 'audio',
  mp4: 'video',
  mov: 'video',
  webm: 'video',
  mkv: 'video',
  avi: 'video',
  m4v: 'video',
  flv: 'video',
  wmv: 'video',
  mpg: 'video',
  mpeg: 'video',
  '3gp': 'video',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  ico: 'image',
  avif: 'image',
  tif: 'image',
  tiff: 'image',
  heic: 'image',
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  txt: 'text',
  log: 'text',
  text: 'text',
  nfo: 'text',
  html: 'html',
  htm: 'html',
  xhtml: 'html',
  js: 'code',
  mjs: 'code',
  cjs: 'code',
  ts: 'code',
  tsx: 'code',
  jsx: 'code',
  json: 'code',
  css: 'code',
  scss: 'code',
  less: 'code',
  py: 'code',
  java: 'code',
  kt: 'code',
  go: 'code',
  rs: 'code',
  c: 'code',
  h: 'code',
  cpp: 'code',
  hpp: 'code',
  cs: 'code',
  rb: 'code',
  php: 'code',
  sh: 'code',
  bash: 'code',
  zsh: 'code',
  sql: 'code',
  yml: 'code',
  yaml: 'code',
  toml: 'code',
  ini: 'code',
  conf: 'code',
  env: 'code',
  bat: 'code',
  ps1: 'code',
  lua: 'code',
  swift: 'code',
  dart: 'code',
  vue: 'code',
  svelte: 'code',
  xml: 'code',
  ttf: 'font',
  otf: 'font',
  woff: 'font',
  woff2: 'font',
  eot: 'font',
  fig: 'design',
  sketch: 'design',
  psd: 'design',
  ai: 'design',
  xd: 'design',
  eps: 'design',
  indd: 'design',
  cdr: 'design',
  epub: 'ebook',
  mobi: 'ebook',
  azw3: 'ebook',
  djvu: 'ebook',
  apk: 'package',
  ipa: 'package',
  exe: 'package',
  msi: 'package',
  dmg: 'package',
  pkg: 'package',
  deb: 'package',
  rpm: 'package',
  iso: 'package',
  bin: 'package',
};

/** 文件大类中文 / 英文名称 */
export const FILE_KIND_LABELS: Record<InkMarkFileKind, { zh: string; en: string }> = {
  pdf: { zh: 'PDF 文档', en: 'PDF document' },
  word: { zh: 'Word 文档', en: 'Word document' },
  excel: { zh: 'Excel 表格', en: 'Excel spreadsheet' },
  ppt: { zh: 'PowerPoint 演示文稿', en: 'PowerPoint presentation' },
  archive: { zh: '压缩包', en: 'Archive' },
  audio: { zh: '音频文件', en: 'Audio' },
  video: { zh: '视频文件', en: 'Video' },
  image: { zh: '图片', en: 'Image' },
  markdown: { zh: 'Markdown 文档', en: 'Markdown document' },
  text: { zh: '文本文件', en: 'Text file' },
  html: { zh: '网页文件', en: 'Web page' },
  code: { zh: '代码文件', en: 'Code file' },
  font: { zh: '字体文件', en: 'Font file' },
  design: { zh: '设计文件', en: 'Design file' },
  ebook: { zh: '电子书', en: 'E-book' },
  package: { zh: '安装包', en: 'Package' },
  file: { zh: '文件', en: 'File' },
};

const DOC_BASE =
  '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>';

/** 每种文件大类的专属 SVG 图标路径（viewBox 0 0 24 24，stroke 风格） */
export const FILE_ICON_PATHS: Record<InkMarkFileKind, string> = {
  pdf: `${DOC_BASE}<path d="M8 17v-4h1.4a1.3 1.3 0 0 1 0 2.6H8M12.5 13v4M12.5 13h1.1a1.4 1.4 0 0 1 0 2.8h-1.1"/>`,
  word: `${DOC_BASE}<path d="m8 12 1.2 5 1.8-3.5 1.8 3.5L14 12"/>`,
  excel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
  ppt: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M8 12V9M12 12V7M16 12v-2"/>',
  archive:
    '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8"/><path d="M10 12h4"/>',
  audio: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  video: '<path d="m22 8-6 4 6 4z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  image:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5L5 20"/>',
  markdown: `${DOC_BASE}<path d="M7 17v-6l2.5 3L12 11v6M15 11v6m0 0-2-2m2 2 2-2"/>`,
  text: `${DOC_BASE}<path d="M8 13h8M8 17h5"/>`,
  html: `${DOC_BASE}<path d="m9 13-2 2 2 2M15 13l2 2-2 2M13 12l-2 6"/>`,
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  font: '<path d="M5 19 12 4l7 15M8 14h8"/>',
  design:
    '<path d="M12 19l7-7 3 3-7 7z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18z"/><path d="m2 2 7.586 7.586"/><circle cx="11" cy="11" r="2"/>',
  ebook:
    '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  package:
    '<path d="m21 8-9-5-9 5v8l9 5 9-5z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  file: DOC_BASE,
};

/** 取文件名扩展名（小写，不含点） */
export function getFileExt(name: string): string {
  const clean = (name || '').split(/[?#]/)[0].trim();
  const base = clean.split(/[\\/]/).pop() || clean;
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

/** 根据文件名 / 扩展名判断文件大类 */
export function getFileKind(name: string): InkMarkFileKind {
  const ext = getFileExt(name);
  return EXT_KIND[ext] || 'file';
}

/** 生成指定文件大类的专属 SVG 图标 */
export function fileIconSvg(kind: InkMarkFileKind, className = 'ink-file-icon-svg'): string {
  const paths = FILE_ICON_PATHS[kind] || FILE_ICON_PATHS.file;
  return `<svg class="${className}" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

/** 文件大类展示名称 */
export function fileKindLabel(kind: InkMarkFileKind, locale = 'zh-CN'): string {
  const def = FILE_KIND_LABELS[kind] || FILE_KIND_LABELS.file;
  return locale.toLowerCase().startsWith('zh') ? def.zh : def.en;
}

/** 字节数格式化（B / KB / MB / GB） */
export function formatFileSize(bytes?: number): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')} ${units[i]}`;
}

/** 文件块行语法：`> [!FILE] ...`（不区分大小写） */
export const FILE_BLOCK_LINE_RE = /^\s{0,3}>\s*\[!FILE\][ \t]*(.*)$/i;

/** 解析文件块首行内容：支持 [文件名](地址) / 文件名 | 地址 / 纯文件名 */
export function parseFileBlockContent(raw: string): { name: string; url: string } {
  const text = (raw || '').trim();
  if (!text) return { name: '未命名文件', url: '' };
  // Markdown 链接：[文件名](地址) 或 [文件名](<地址>)
  const linkMatch = text.match(/^\[((?:[^\]\\]|\\.)*)\]\(\s*(?:<([^>]*)>|([^)\s]*))(?:\s+["'][^"']*["'])?\s*\)\s*$/);
  if (linkMatch) {
    const name = linkMatch[1].replace(/\\([\\[\]])/g, '$1').trim();
    const url = (linkMatch[2] ?? linkMatch[3] ?? '').trim();
    return { name: name || fileNameFromUrl(url) || '未命名文件', url };
  }
  // 文件名 | 地址
  const barMatch = text.match(/^(.+?)\s+\|\s+(\S.*)$/);
  if (barMatch) {
    return { name: barMatch[1].trim() || '未命名文件', url: barMatch[2].trim() };
  }
  // 纯地址：从地址末段推断文件名
  if (/^(https?:\/\/|data:|blob:|\/|\.\.?\/)/i.test(text)) {
    return { name: fileNameFromUrl(text) || '未命名文件', url: text };
  }
  return { name: text, url: '' };
}

/** 从地址中推断文件名 */
export function fileNameFromUrl(url: string): string {
  const clean = (url || '').split(/[?#]/)[0];
  const last = clean.split('/').pop() || '';
  if (!last) return '';
  if (/^data:/i.test(url)) {
    // data:media/type;name=xxx;base64,...
    const nameParam = url.match(/[;,]name=([^;,]+)/i);
    if (nameParam) {
      try {
        return decodeURIComponent(nameParam[1]);
      } catch {
        return nameParam[1];
      }
    }
    return '';
  }
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** 生成文件块 Markdown 源码（单行引用块） */
export function buildFileBlockMarkdown(name: string, url = ''): string {
  const safeName = (name || '未命名文件').replace(/\s+/g, ' ').trim().replace(/([\\\[\]])/g, '\\$1');
  if (url) return `> [!FILE] [${safeName}](${url})`;
  return `> [!FILE] ${safeName}`;
}

/** 允许的下载/文件链接协议：http(s)、data、blob、相对路径（拒绝 javascript:/vbscript:） */
export function safeFileUrl(url: string): string {
  const value = (url || '').trim();
  if (!value) return '';
  if (/^\s*(?:javascript|vbscript):/i.test(value)) return '';
  return value;
}

/** 解析后的文件信息（补全 name / url / kind / ext / size） */
export function buildFileInfo(
  name: string,
  url: string,
  target: string,
  size?: number,
): InkMarkFileInfo {
  const finalName = (name || fileNameFromUrl(url) || '未命名文件').trim();
  const ext = getFileExt(finalName) || getFileExt(url);
  return {
    name: finalName,
    url: safeFileUrl(url),
    target: target || finalName,
    ext,
    kind: getFileKind(finalName || url),
    ...(size != null ? { size } : {}),
  };
}

/** 结合 resolveFile 回调解析文件块（返回最终 url / name / size） */
export function resolveFileBlock(
  parsed: { name: string; url: string },
  resolver?: (target: string) => InkMarkFileResult | string | null | undefined,
): InkMarkFileInfo {
  const target = parsed.url || parsed.name;
  let resolved: InkMarkFileResult | string | null | undefined = null;
  try {
    resolved = resolver?.(target);
  } catch (error) {
    console.warn('[ink-mark] resolveFile error', error);
  }
  if (typeof resolved === 'string') {
    return buildFileInfo(parsed.name, resolved || parsed.url, target);
  }
  if (resolved && typeof resolved === 'object') {
    return buildFileInfo(
      resolved.name || parsed.name,
      resolved.url || parsed.url,
      target,
      resolved.size,
    );
  }
  return buildFileInfo(parsed.name, parsed.url, target);
}

/** 触发浏览器下载（data: / blob: / 同源 / 跨域链接均尝试以 download 属性保存） */
export function triggerFileDownload(url: string, name: string): void {
  const href = safeFileUrl(url);
  if (!href || typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = href;
  a.download = name || fileNameFromUrl(href) || 'download';
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** 文件块元信息文本（类型 · 大小） */
export function fileMetaText(info: Pick<InkMarkFileInfo, 'kind' | 'size' | 'ext'>, locale = 'zh-CN'): string {
  const parts = [fileKindLabel(info.kind, locale)];
  if (info.ext) parts.push(info.ext.toUpperCase());
  const size = formatFileSize(info.size);
  if (size) parts.push(size);
  return parts.join(' · ');
}
