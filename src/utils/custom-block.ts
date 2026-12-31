/**
 * 自定义内容块公共工具：行匹配、结束行解析与名称校验。
 * 实时预览扫描（live-preview-blocks / live-preview）与阅读模式 markdown-it block rule 共用，
 * 保证两边对同一份 Markdown 的块范围判断完全一致。
 */
import type { InkMarkCustomBlockDefinition } from '../types';
import { reportError } from './errors';

export const CUSTOM_BLOCK_NAME_RE = /^[a-z][a-z0-9_-]*$/;

export interface CustomBlockMatch {
  def: InkMarkCustomBlockDefinition;
  /** 结束行索引（0 开始，闭区间） */
  endLine: number;
}

/** 计算自定义块结束行；返回 -1 表示匹配无效（放弃本次匹配） */
export function resolveCustomBlockEnd(
  def: InkMarkCustomBlockDefinition,
  startLine: number,
  lines: readonly string[],
): number {
  if (startLine < 0 || startLine >= lines.length) return -1;
  if (!def.endLine) return startLine;
  let end: number;
  try {
    end = def.endLine(startLine, lines);
  } catch (error) {
    reportError(`custom block "${def.name}" endLine`, error);
    return -1;
  }
  if (!Number.isInteger(end) || end < startLine) return -1;
  return Math.min(end, lines.length - 1);
}

/** 从行索引开始按注册顺序匹配自定义块；首个有效命中返回，否则返回 null */
export function matchCustomBlockAt(
  defs: readonly InkMarkCustomBlockDefinition[],
  lines: readonly string[],
  lineIndex: number,
): CustomBlockMatch | null {
  const line = lines[lineIndex];
  if (line === undefined) return null;
  for (const def of defs) {
    let matched = false;
    try {
      matched = def.match(line, {
        lineIndex,
        lineNumber: lineIndex + 1,
        lines,
        isFirstLine: lineIndex === 0,
      });
    } catch (error) {
      reportError(`custom block "${def.name}" match`, error);
      matched = false;
    }
    if (!matched) continue;
    const endLine = resolveCustomBlockEnd(def, lineIndex, lines);
    if (endLine >= 0) return { def, endLine };
  }
  return null;
}

/** 收集自定义块在阅读模式需要 DOMPurify 放行的自定义标签与属性 */
export function collectCustomBlockSanitizeAllowlist(
  defs: readonly InkMarkCustomBlockDefinition[],
): { tags: string[]; attrs: string[] } {
  const tags = new Set<string>();
  const attrs = new Set<string>();
  for (const def of defs) {
    for (const tag of def.allowedTags || []) {
      if (typeof tag === 'string' && tag.trim()) tags.add(tag.trim().toLowerCase());
    }
    for (const attr of def.allowedAttributes || []) {
      if (typeof attr === 'string' && attr.trim()) attrs.add(attr.trim());
    }
  }
  return { tags: [...tags], attrs: [...attrs] };
}
