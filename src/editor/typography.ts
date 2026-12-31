/**
 * 中文排版 / 智能标点 / 自动配对 / 输入法安全处理
 *
 * 设计要点：
 * 1. inputHandler 仅处理「直接键入」的字符（粘贴/多字符输入不处理），避免破坏批量输入。
 * 2. 输入法组合期间（view.composing 或 compositionstart 之后）完全放行，交给 CodeMirror 原生处理，
 *    组合结束后不强行改写，避免中文输入法候选被打断。
 * 3. 智能标点跳过代码块、行内代码、行内公式、URL、HTML 块等区域。
 */
import { EditorView, keymap } from '@codemirror/view';
import { Prec, type Extension } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';

export interface TypographyOptions {
  enabled: boolean;
  smartPunctuation: boolean;
  autoPair: boolean;
  autoPairChinese: boolean;
}

const ASCII_PAIRS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '`': '`',
};

const CHINESE_PAIRS: Record<string, string> = {
  '（': '）',
  '「': '」',
  '『': '』',
  '《': '》',
  '【': '】',
  '〈': '〉',
  '“': '”',
  '‘': '’',
  '［': '］',
  '｛': '｝',
};

const CLOSING_CHARS = new Set([...Object.values(ASCII_PAIRS), ...Object.values(CHINESE_PAIRS)]);

const SKIP_NODES = new Set([
  'FencedCode',
  'CodeBlock',
  'CodeText',
  'InlineCode',
  'CodeMark',
  'URL',
  'HTMLBlock',
  'Comment',
  'CommentBlock',
  'ProcessingInstruction',
]);

/** 判断光标是否位于代码/URL/HTML 等不应做智能标点转换的区域 */
function isInCodeLike(view: EditorView, pos: number): boolean {
  const state = view.state;
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
  while (node) {
    if (SKIP_NODES.has(node.name)) return true;
    node = node.parent;
  }
  // 行内公式：检查同一行前面未转义的 $ 数量是否为奇数
  const line = state.doc.lineAt(pos);
  const before = state.doc.sliceString(line.from, pos);
  const dollars = (before.match(/(?<!\\)\$/g) || []).length;
  if (dollars % 2 === 1) return true;
  return false;
}

function prevChar(view: EditorView, pos: number): string {
  return pos > 0 ? view.state.doc.sliceString(pos - 1, pos) : '';
}

function nextChar(view: EditorView, pos: number): string {
  return pos < view.state.doc.length ? view.state.doc.sliceString(pos, pos + 1) : '';
}

/** 自动配对 / 智能标点扩展 */
export function typographyExtension(getOptions: () => TypographyOptions): Extension {
  let composing = false;

  const inputHandler = EditorView.inputHandler.of((view, from, to, text) => {
    const options = getOptions();
    if (!options.enabled) return false;
    // 输入法组合期间放行
    if (view.composing || composing) return false;
    if (text.length !== 1) return false;
    const { state } = view;

    const pairs: Record<string, string> = { ...(options.autoPair ? ASCII_PAIRS : {}) };
    if (options.autoPair && !options.smartPunctuation) {
      pairs['"'] = '"';
      pairs["'"] = "'";
    }
    if (options.autoPairChinese) Object.assign(pairs, CHINESE_PAIRS);

    /* ---------- 1. 闭合符号跳过 ---------- */
    if (from === to && CLOSING_CHARS.has(text) && nextChar(view, to) === text) {
      view.dispatch({ selection: { anchor: from + 1 }, scrollIntoView: true, userEvent: 'input.type' });
      return true;
    }

    /* ---------- 2. 自动配对被选中内容包裹 ---------- */
    if (pairs[text] && from !== to) {
      const close = pairs[text];
      view.dispatch({
        changes: [
          { from, insert: text },
          { from: to, insert: close },
        ],
        selection: { anchor: from + 1, head: to + 1 },
        userEvent: 'input.type',
      });
      return true;
    }

    /* ---------- 3. 自动配对空插入 ---------- */
    if (from === to && pairs[text]) {
      const close = pairs[text];
      // 引号类前面紧邻字母/数字时不自动补全，避免英文缩写被打断
      const prev = prevChar(view, from);
      const quoteLike = text === '"' || text === "'" || text === '`';
      if (quoteLike && /[A-Za-z0-9]/.test(prev) && text === "'") {
        // 英文撇号后续按智能标点处理
      } else if (!isInCodeLike(view, from) || !quoteLike) {
        view.dispatch({
          changes: { from, insert: text + close },
          selection: { anchor: from + 1 },
          scrollIntoView: true,
          userEvent: 'input.type',
        });
        return true;
      }
    }

    /* ---------- 4. 智能标点 ---------- */
    if (options.smartPunctuation && !isInCodeLike(view, from)) {
      // 双引号：根据当前段落中已有弯引号数量切换开/闭
      if (text === '"') {
        const line = state.doc.lineAt(from);
        const beforeLine = state.doc.sliceString(line.from, from);
        const opens = (beforeLine.match(/“/g) || []).length;
        const closes = (beforeLine.match(/”/g) || []).length;
        const converted = opens <= closes ? '“' : '”';
        view.dispatch({
          changes: { from, to, insert: converted },
          selection: { anchor: from + 1 },
          userEvent: 'input.type',
        });
        return true;
      }
      // 单引号：英文缩写中的撇号转 ’，其余按开闭配对切换
      if (text === "'") {
        const prev = prevChar(view, from);
        const next = nextChar(view, to);
        const isApostrophe = /[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next);
        const line = state.doc.lineAt(from);
        const beforeLine = state.doc.sliceString(line.from, from);
        const opens = (beforeLine.match(/‘/g) || []).length;
        const closes = (beforeLine.match(/’/g) || []).length;
        const converted = isApostrophe ? '’' : opens <= closes ? '‘' : '’';
        view.dispatch({
          changes: { from, to, insert: converted },
          selection: { anchor: from + 1 },
          userEvent: 'input.type',
        });
        return true;
      }
      // -- -> —
      if (text === '-' && from === to && prevChar(view, from) === '-') {
        const before = from >= 2 ? prevChar(view, from - 1) : '';
        if (before !== '-') {
          view.dispatch({
            changes: { from: from - 1, to: from, insert: '—' },
            selection: { anchor: from },
            userEvent: 'input.type',
          });
          return true;
        }
      }
      // ... -> …
      if (text === '.' && from === to && view.state.doc.sliceString(Math.max(0, from - 2), from) === '..') {
        const before = from >= 3 ? prevChar(view, from - 2) : '';
        if (before !== '.') {
          view.dispatch({
            changes: { from: from - 2, to: from, insert: '…' },
            selection: { anchor: from - 1 },
            userEvent: 'input.type',
          });
          return true;
        }
      }
    }

    return false;
  });

  return [
    inputHandler,
    EditorView.domEventHandlers({
      compositionstart() {
        composing = true;
        return false;
      },
      compositionend() {
        composing = false;
        return false;
      },
    }),
    // 必须高于 defaultKeymap 优先级，否则默认 Backspace 会先消费按键只删掉左符号
    Prec.highest(
      keymap.of([
        {
          key: 'Backspace',
          run(view) {
            if (composing || view.composing) return false;
            const options = getOptions();
            if (!options.enabled || view.state.readOnly) return false;
            const { state } = view;
            if (state.selection.ranges.length !== 1) return false;
            const range = state.selection.main;
            if (!range.empty) return false;
            const from = range.from;
            if (from < 1 || from >= state.doc.length) return false;
            const before = state.doc.sliceString(from - 1, from);
            const after = state.doc.sliceString(from, from + 1);
            const pairs: Record<string, string> = { ...(options.autoPair ? ASCII_PAIRS : {}) };
            if (options.autoPairChinese) Object.assign(pairs, CHINESE_PAIRS);
            if (pairs[before] === after) {
              view.dispatch({
                changes: { from: from - 1, to: from + 1, insert: '' },
                selection: { anchor: from - 1 },
                userEvent: 'delete.backward',
              });
              return true;
            }
            return false;
          },
        },
      ]),
    ),
  ];
}
