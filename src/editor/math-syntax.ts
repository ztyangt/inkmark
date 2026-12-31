/**
 * 公式语法识别（纯函数，遵循标准规则）
 *
 * - 行内：支持 `$...$`、`$$...$$`（同一行内）与 `\(...\)`；
 *   - `$` / `$$` 开定界符后不能是空格/制表符；
 *   - 单 `$` 闭定界符前不能是空格/制表符、后不能紧跟 `$` 或数字（避免把 `$20 ... $30` 货币误判为公式）；
 *   - `\(...\)` 开 `(` 后不能是空白且正文非空；
 *   - `\$` 等反斜杠转义跳过。
 * - 块级：`$$` 或 `\[` 独占一行（允许 ≤3 空格缩进及可选引用 `> ` 前缀，开定界符后不能有其他文字），
 *   闭合行为后续以 `$$`（或 `\]`）结尾的行（闭合行可带公式结尾内容）。
 */

export interface InlineMathSpan {
  from: number;
  to: number;
  /** 开/闭定界符长度（`$` 为 1，`$$` 或 `\(` 为 2），range.delim 一致 */
  delim: number;
  openLen: number;
  closeLen: number;
  tex: string;
}

export interface BlockMathSource {
  from: number;
  to: number;
  openMarkFrom: number;
  openMarkTo: number;
  closeMarkFrom: number;
  closeMarkTo: number;
  delim: 2;
  tex: string;
}

function isSpaceOrTab(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t' || ch === '';
}

/** 解析一行内的全部行内公式（`text` 为单行文本，`basePos` 为该行的文档起始偏移） */
export function scanInlineMath(
  text: string,
  basePos: number,
  isExcluded?: (from: number, to: number) => boolean,
): InlineMathSpan[] {
  const out: InlineMathSpan[] = [];
  const len = text.length;
  // 绝大多数行没有公式定界符：先做廉价检查，避免逐字符调用排除区回调
  if (text.indexOf('$') < 0 && text.indexOf('\\(') < 0) return out;
  let i = 0;
  while (i < len) {
    // 起点落在排除区（行内代码、围栏等）内：单步跳过，不消耗后续公式定界符
    if (isExcluded && isExcluded(basePos + i, basePos + i + 1)) {
      i++;
      continue;
    }
    const ch = text[i];
    // \( ... \)
    if (ch === '\\') {
      if (text[i + 1] !== '(') {
        i += 2;
        continue;
      }
      const a = text[i + 2];
      if (isSpaceOrTab(a)) {
        i += 2;
        continue;
      }
      let closed = -1;
      for (let t = i + 2; t < len; t++) {
        if (text[t] === '\\') {
          if (text[t + 1] !== ')') t++;
          else if (t !== i + 2) {
            closed = t;
            break;
          }
        }
      }
      if (closed < 0) {
        i += 2;
        continue;
      }
      const end = closed + 2;
      const f = basePos + i;
      const tPos = basePos + end;
      if (!isExcluded || !isExcluded(f, tPos)) {
        out.push({
          from: f,
          to: tPos,
          delim: 2,
          openLen: 2,
          closeLen: 2,
          tex: text.slice(i + 2, closed),
        });
        i = end;
      } else {
        i++;
      }
      continue;
    }

    if (ch !== '$') {
      i++;
      continue;
    }

    const double = text[i + 1] === '$';
    if (!double && i > 0 && text[i - 1] === '$') {
      i++;
      continue;
    }
    const markLen = double ? 2 : 1;
    const after = text[i + markLen];
    if (isSpaceOrTab(after)) {
      i += markLen;
      continue;
    }

    let closeIdx = -1;
    for (let t = i + markLen; t < len; t++) {
      const c = text[t];
      if (c === '\\') {
        t++;
        continue;
      }
      if (c !== '$') continue;
      if (double) {
        if (text[t + 1] !== '$' || t === i + markLen) continue;
        closeIdx = t;
        break;
      }
      const prev = text[t - 1];
      if (prev === ' ' || prev === '\t' || text[t + 1] === '$') continue;
      const nextCode = text.charCodeAt(t + 1);
      if (nextCode >= 48 && nextCode <= 57) continue; // 闭 $ 后紧跟数字不识别
      closeIdx = t;
      break;
    }
    if (closeIdx < 0) {
      i += markLen;
      continue;
    }
    const end = closeIdx + markLen;
    const f = basePos + i;
    const tPos = basePos + end;
    if (!isExcluded || !isExcluded(f, tPos)) {
      out.push({
        from: f,
        to: tPos,
        delim: markLen,
        openLen: markLen,
        closeLen: markLen,
        tex: text.slice(i + markLen, closeIdx),
      });
      i = end;
    } else {
      i++;
    }
  }
  return out;
}

interface OpenMathLine {
  prefixLen: number;
  delimText: '$$' | '\\[';
}

function matchBlockMathOpen(lineText: string): OpenMathLine | null {
  const m = /^(\s{0,3}(?:(?:>[ \t]?)+[ \t]*)?)(\$\$|\\\[)([ \t]*)$/.exec(lineText);
  if (!m) return null;
  return { prefixLen: m[1].length, delimText: m[2] as '$$' | '\\[' };
}

/** 若 `lines[startLine]` 是块级公式起始行且存在闭合行，返回块级公式区间信息（行数组下标从 0 开始） */
export function matchBlockMathAt(
  lines: string[],
  offsets: number[],
  startLine: number,
): (BlockMathSource & { endLine: number }) | null {
  const open = matchBlockMathOpen(lines[startLine] || '');
  if (!open) return null;
  const isDollar = open.delimText === '$$';
  for (let j = startLine + 1; j < lines.length; j++) {
    const rawLine = lines[j];
    // 缩进 4 空格以上视为代码块缩进，不作为闭合行（按默认行为）
    const indent = rawLine.length - rawLine.trimStart().length;
    if (indent >= 4) continue;
    const quotePrefixMatch = rawLine.match(/^(?:[ \t]*>[ \t]?)+/);
    const quotePrefixLen = quotePrefixMatch ? quotePrefixMatch[0].length : 0;
    const contentLine = rawLine.slice(quotePrefixLen);
    const trimmedEnd = contentLine.trimEnd();
    const closeToken = isDollar ? '$$' : '\\]';
    const closeIdxInContent = trimmedEnd.lastIndexOf(closeToken);
    if (closeIdxInContent < 0) continue;

    const lineOffset = offsets[j];
    const rawCloseIdx = quotePrefixLen + closeIdxInContent;
    const openLine = lines[startLine];
    const openMarkFrom = offsets[startLine] + open.prefixLen;
    const closeMarkFrom = lineOffset + rawCloseIdx;
    const closeMarkTo = closeMarkFrom + 2;

    // 提取正文并去掉每行引用前缀（按默认行为）
    const firstPart = openLine.slice(open.prefixLen + 2);
    const lastPart = contentLine.slice(0, closeIdxInContent);
    const middle = lines.slice(startLine + 1, j).map((l) => {
      const m = l.match(/^(\s{0,3}(?:>[ \t]?)+)(.*)$/);
      return m ? m[2] : l;
    });
    const tex = [firstPart, ...middle, lastPart].join('\n').trim();

    return {
      from: offsets[startLine],
      to: lineOffset + rawLine.length,
      openMarkFrom,
      openMarkTo: openMarkFrom + 2,
      closeMarkFrom,
      closeMarkTo,
      delim: 2,
      tex,
      endLine: j,
    };
  }
  return null;
}

/** 折叠光标是否严格位于区间内 */
export function selectionStrictlyInsideCursor(
  ranges: readonly { from: number; to: number; empty?: boolean }[],
  from: number,
  to: number,
): boolean {
  for (const r of ranges) {
    const empty = r.empty ?? r.from === r.to;
    if (empty && r.from > from && r.from < to) return true;
  }
  return false;
}
