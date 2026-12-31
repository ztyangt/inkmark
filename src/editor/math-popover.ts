/**
 * 富公式编辑弹窗
 *
 * - 块级公式弹窗始终定位在公式块正下方并水平居中对齐（空间不足时滚动编辑区/限高内部滚动，不翻到上方）；
 * - 行内公式定位在光标下方（空间不足时翻到上方）；
 * - 分类符号/模板面板（常用 / 结构 / 希腊 / 矩阵 / 符号），模板支持多占位符与 Tab 切换占位；
 * - 选中文本后点击模板可自动包裹/填入首个占位符；
 * - 空格展开 `\命令` 模板；输入防抖 150ms 实时预览 + 状态提示（正常/语法错误原因）；
 * - 支持复制 LaTeX、重置为原公式、「在文中编辑」、应用（Enter / Ctrl/⌘+Enter）、Esc 取消。
 */
import type { EditorView } from '@codemirror/view';
import { renderKatex } from '../renderer/markdown';
import { isImeComposing } from '../utils/dom';

export interface MathPopoverLabels {
  edit: string;
  source: string;
  editInDoc: string;
  apply: string;
  hint: string;
  hintTitle: string;
  inlineBadge: string;
  blockBadge: string;
  copy: string;
  copied: string;
  copyFailed: string;
  reset: string;
  previewOk: string;
  previewEmpty: string;
  previewError: string;
}

export function mathLabels(locale = 'zh-CN'): MathPopoverLabels {
  const zh = !locale || locale.toLowerCase().startsWith('zh');
  return {
    edit: zh ? '编辑公式' : 'Edit formula',
    source: zh ? '源码' : 'Source',
    editInDoc: zh ? '在文中编辑' : 'Edit in document',
    apply: zh ? '应用' : 'Apply',
    hint: zh
      ? 'Enter 换行 · ⌘/Ctrl+Enter 应用 · Esc 取消'
      : 'Enter newline · Ctrl/⌘+Enter apply · Esc cancel',
    hintTitle: zh
      ? 'Enter 换行 · Ctrl/⌘+Enter 应用 · Tab 切换占位/缩进 · 空格展开 \\命令 · Esc 取消'
      : 'Enter newline · Ctrl/⌘+Enter apply · Tab next placeholder/indent · Space expands \\commands · Esc cancel',
    inlineBadge: zh ? '行内公式' : 'Inline',
    blockBadge: zh ? '块级公式' : 'Block',
    copy: zh ? '复制 LaTeX' : 'Copy LaTeX',
    copied: zh ? '已复制' : 'Copied',
    copyFailed: zh ? '复制失败，请手动复制' : 'Copy failed, please copy manually',
    reset: zh ? '重置' : 'Reset',
    previewOk: zh ? '实时预览' : 'Live preview',
    previewEmpty: zh ? '输入 LaTeX 后将在此实时预览' : 'Type LaTeX to preview here',
    previewError: zh ? '语法错误：' : 'Syntax error: ',
  };
}

export interface MathPaletteItem {
  label: string;
  insert: string;
  title: string;
}

export interface MathSymbolGroup {
  id: string;
  label: string;
  labelEn: string;
  items: MathPaletteItem[];
}

/** 分类符号/模板面板（`$` 为光标占位符，支持多占位符 Tab 切换） */
export const MATH_SYMBOL_GROUPS: MathSymbolGroup[] = [
  {
    id: 'common',
    label: '常用',
    labelEn: 'Common',
    items: [
      { label: 'a/b', insert: '\\frac{$}{$}', title: '分数 \\frac{}{}' },
      { label: '√', insert: '\\sqrt{$}', title: '平方根 \\sqrt{}' },
      { label: 'x²', insert: '^{$}', title: '上标 ^{}' },
      { label: 'xₙ', insert: '_{$}', title: '下标 _{}' },
      { label: '×', insert: '\\times', title: '乘 \\times' },
      { label: '·', insert: '\\cdot', title: '点乘 \\cdot' },
      { label: '÷', insert: '\\div', title: '除 \\div' },
      { label: '±', insert: '\\pm', title: '加减 \\pm' },
      { label: '∑', insert: '\\sum_{$}^{$}', title: '求和 \\sum_{}^{}' },
      { label: '∏', insert: '\\prod_{$}^{$}', title: '连乘 \\prod_{}^{}' },
      { label: '∫', insert: '\\int_{$}^{$}', title: '积分 \\int_{}^{}' },
      { label: '≤', insert: '\\leq', title: '小于等于 \\leq' },
      { label: '≥', insert: '\\geq', title: '大于等于 \\geq' },
      { label: '≠', insert: '\\neq', title: '不等 \\neq' },
      { label: '≈', insert: '\\approx', title: '约等 \\approx' },
      { label: '∈', insert: '\\in', title: '属于 \\in' },
      { label: '→', insert: '\\rightarrow', title: '右箭头 \\rightarrow' },
      { label: '⇒', insert: '\\Rightarrow', title: '推出 \\Rightarrow' },
      { label: '∞', insert: '\\infty', title: '无穷 \\infty' },
      { label: '∂', insert: '\\partial', title: '偏导 \\partial' },
      { label: 'α', insert: '\\alpha', title: 'alpha' },
      { label: 'π', insert: '\\pi', title: 'pi' },
      { label: 'θ', insert: '\\theta', title: 'theta' },
    ],
  },
  {
    id: 'structure',
    label: '结构',
    labelEn: 'Structure',
    items: [
      { label: 'a/b', insert: '\\frac{$}{$}', title: '分数 \\frac{}{}' },
      { label: '√', insert: '\\sqrt{$}', title: '平方根 \\sqrt{}' },
      { label: 'ⁿ√', insert: '\\sqrt[3]{$}', title: 'n 次根 \\sqrt[n]{}' },
      { label: 'x²', insert: '^{$}', title: '上标 ^{}' },
      { label: 'xₙ', insert: '_{$}', title: '下标 _{}' },
      { label: '∑', insert: '\\sum_{$}^{$}', title: '求和 \\sum_{}^{}' },
      { label: '∏', insert: '\\prod_{$}^{$}', title: '连乘 \\prod_{}^{}' },
      { label: '∫', insert: '\\int_{$}^{$}', title: '积分 \\int_{}^{}' },
      { label: '∮', insert: '\\oint_{$}', title: '环路积分 \\oint{}' },
      { label: 'lim', insert: '\\lim_{$ \\to $}', title: '极限 \\lim_{x \\to a}' },
      { label: 'vec', insert: '\\vec{$}', title: '向量 \\vec{}' },
      { label: 'bar', insert: '\\overline{$}', title: '上横线 \\overline{}' },
      { label: 'hat', insert: '\\hat{$}', title: '尖帽 \\hat{}' },
      { label: 'tilde', insert: '\\tilde{$}', title: '波浪 \\tilde{}' },
      { label: 'dot', insert: '\\dot{$}', title: '单点 \\dot{}' },
      { label: 'ddot', insert: '\\ddot{$}', title: '双点 \\ddot{}' },
      { label: 'text', insert: '\\text{$}', title: '普通文本 \\text{}' },
      { label: 'binom', insert: '\\binom{$}{$}', title: '组合数 \\binom{n}{k}' },
      { label: '( )', insert: '\\left($\\right)', title: '自适应括号 \\left( \\right)' },
      { label: '| |', insert: '\\left|$\\right|', title: '绝对值 \\left| \\right|' },
      { label: '‖ ‖', insert: '\\left\\|$\\right\\|', title: '范数 \\left\\| \\right\\|' },
      { label: '⌈ ⌉', insert: '\\left\\lceil $\\right\\rceil', title: '上取整 \\lceil \\rceil' },
      { label: '⌊ ⌋', insert: '\\left\\lfloor $\\right\\rfloor', title: '下取整 \\lfloor \\rfloor' },
    ],
  },
  {
    id: 'greek',
    label: '希腊',
    labelEn: 'Greek',
    items: [
      { label: 'α', insert: '\\alpha', title: 'alpha' },
      { label: 'β', insert: '\\beta', title: 'beta' },
      { label: 'γ', insert: '\\gamma', title: 'gamma' },
      { label: 'δ', insert: '\\delta', title: 'delta' },
      { label: 'ε', insert: '\\varepsilon', title: 'epsilon \\varepsilon' },
      { label: 'ζ', insert: '\\zeta', title: 'zeta' },
      { label: 'η', insert: '\\eta', title: 'eta' },
      { label: 'θ', insert: '\\theta', title: 'theta' },
      { label: 'ι', insert: '\\iota', title: 'iota' },
      { label: 'κ', insert: '\\kappa', title: 'kappa' },
      { label: 'λ', insert: '\\lambda', title: 'lambda' },
      { label: 'μ', insert: '\\mu', title: 'mu' },
      { label: 'ν', insert: '\\nu', title: 'nu' },
      { label: 'ξ', insert: '\\xi', title: 'xi' },
      { label: 'π', insert: '\\pi', title: 'pi' },
      { label: 'ρ', insert: '\\rho', title: 'rho' },
      { label: 'σ', insert: '\\sigma', title: 'sigma' },
      { label: 'τ', insert: '\\tau', title: 'tau' },
      { label: 'υ', insert: '\\upsilon', title: 'upsilon' },
      { label: 'φ', insert: '\\phi', title: 'phi' },
      { label: 'χ', insert: '\\chi', title: 'chi' },
      { label: 'ψ', insert: '\\psi', title: 'psi' },
      { label: 'ω', insert: '\\omega', title: 'omega' },
      { label: 'Γ', insert: '\\Gamma', title: 'Gamma' },
      { label: 'Δ', insert: '\\Delta', title: 'Delta' },
      { label: 'Θ', insert: '\\Theta', title: 'Theta' },
      { label: 'Λ', insert: '\\Lambda', title: 'Lambda' },
      { label: 'Ξ', insert: '\\Xi', title: 'Xi' },
      { label: 'Π', insert: '\\Pi', title: 'Pi' },
      { label: 'Σ', insert: '\\Sigma', title: 'Sigma' },
      { label: 'Φ', insert: '\\Phi', title: 'Phi' },
      { label: 'Ψ', insert: '\\Psi', title: 'Psi' },
      { label: 'Ω', insert: '\\Omega', title: 'Omega' },
    ],
  },
  {
    id: 'matrix',
    label: '矩阵',
    labelEn: 'Matrix',
    items: [
      { label: '2×2', insert: '\\begin{matrix}\n$ & $ \\\\\n$ & $\n\\end{matrix}', title: '2×2 矩阵' },
      { label: '3×3', insert: '\\begin{matrix}\n$ & $ & $ \\\\\n$ & $ & $ \\\\\n$ & $ & $\n\\end{matrix}', title: '3×3 矩阵' },
      { label: '(2×2)', insert: '\\begin{pmatrix}\n$ & $ \\\\\n$ & $\n\\end{pmatrix}', title: '圆括号矩阵 pmatrix' },
      { label: '[2×2]', insert: '\\begin{bmatrix}\n$ & $ \\\\\n$ & $\n\\end{bmatrix}', title: '方括号矩阵 bmatrix' },
      { label: '|2×2|', insert: '\\begin{vmatrix}\n$ & $ \\\\\n$ & $\n\\end{vmatrix}', title: '行列式 vmatrix' },
      { label: '向量', insert: '\\begin{pmatrix}\n$ \\\\\n$\n\\end{pmatrix}', title: '列向量' },
      { label: 'cases', insert: '\\begin{cases}\n$ & $ \\\\\n$ & $\n\\end{cases}', title: '分段函数 cases' },
      { label: 'aligned', insert: '\\begin{aligned}\n$ &= $ \\\\\n$ &= $\n\\end{aligned}', title: '多行对齐 aligned' },
      { label: 'array', insert: '\\begin{array}{cc}\n$ & $ \\\\\n$ & $\n\\end{array}', title: '数组 array' },
    ],
  },
  {
    id: 'symbols',
    label: '符号',
    labelEn: 'Symbols',
    items: [
      { label: '±', insert: '\\pm', title: '加减 \\pm' },
      { label: '∓', insert: '\\mp', title: '减加 \\mp' },
      { label: '×', insert: '\\times', title: '乘 \\times' },
      { label: '÷', insert: '\\div', title: '除 \\div' },
      { label: '·', insert: '\\cdot', title: '点乘 \\cdot' },
      { label: '∗', insert: '\\ast', title: '星号 \\ast' },
      { label: '⋆', insert: '\\star', title: '星 \\star' },
      { label: '∘', insert: '\\circ', title: '复合 \\circ' },
      { label: '≤', insert: '\\leq', title: '小于等于 \\leq' },
      { label: '≥', insert: '\\geq', title: '大于等于 \\geq' },
      { label: '≪', insert: '\\ll', title: '远小于 \\ll' },
      { label: '≫', insert: '\\gg', title: '远大于 \\gg' },
      { label: '≠', insert: '\\neq', title: '不等 \\neq' },
      { label: '≈', insert: '\\approx', title: '约等 \\approx' },
      { label: '≡', insert: '\\equiv', title: '恒等 \\equiv' },
      { label: '∼', insert: '\\sim', title: '相似 \\sim' },
      { label: '≅', insert: '\\cong', title: '全等 \\cong' },
      { label: '∝', insert: '\\propto', title: '正比 \\propto' },
      { label: '∈', insert: '\\in', title: '属于 \\in' },
      { label: '∉', insert: '\\notin', title: '不属于 \\notin' },
      { label: '∋', insert: '\\ni', title: '包含元素 \\ni' },
      { label: '⊂', insert: '\\subset', title: '真子集 \\subset' },
      { label: '⊃', insert: '\\supset', title: '真超集 \\supset' },
      { label: '⊆', insert: '\\subseteq', title: '子集 \\subseteq' },
      { label: '⊇', insert: '\\supseteq', title: '超集 \\supseteq' },
      { label: '∪', insert: '\\cup', title: '并集 \\cup' },
      { label: '∩', insert: '\\cap', title: '交集 \\cap' },
      { label: '∅', insert: '\\emptyset', title: '空集 \\emptyset' },
      { label: '∧', insert: '\\land', title: '且 \\land' },
      { label: '∨', insert: '\\lor', title: '或 \\lor' },
      { label: '¬', insert: '\\neg', title: '非 \\neg' },
      { label: '∀', insert: '\\forall', title: '任意 \\forall' },
      { label: '∃', insert: '\\exists', title: '存在 \\exists' },
      { label: '∄', insert: '\\nexists', title: '不存在 \\nexists' },
      { label: '∞', insert: '\\infty', title: '无穷 \\infty' },
      { label: '∂', insert: '\\partial', title: '偏导 \\partial' },
      { label: '∇', insert: '\\nabla', title: '梯度 \\nabla' },
      { label: '→', insert: '\\rightarrow', title: '右箭头 \\rightarrow' },
      { label: '←', insert: '\\leftarrow', title: '左箭头 \\leftarrow' },
      { label: '↔', insert: '\\leftrightarrow', title: '双向 \\leftrightarrow' },
      { label: '⇒', insert: '\\Rightarrow', title: '推出 \\Rightarrow' },
      { label: '⇐', insert: '\\Leftarrow', title: '被推出 \\Leftarrow' },
      { label: '⇔', insert: '\\Leftrightarrow', title: '等价 \\Leftrightarrow' },
      { label: '↦', insert: '\\mapsto', title: '映射 \\mapsto' },
      { label: '↑', insert: '\\uparrow', title: '上箭头 \\uparrow' },
      { label: '↓', insert: '\\downarrow', title: '下箭头 \\downarrow' },
      { label: '∴', insert: '\\therefore', title: '所以 \\therefore' },
      { label: '∵', insert: '\\because', title: '因为 \\because' },
      { label: '∠', insert: '\\angle', title: '角 \\angle' },
      { label: '⊥', insert: '\\perp', title: '垂直 \\perp' },
      { label: '∥', insert: '\\parallel', title: '平行 \\parallel' },
      { label: '△', insert: '\\triangle', title: '三角形 \\triangle' },
      { label: '…', insert: '\\ldots', title: '省略号 \\ldots' },
      { label: '⋯', insert: '\\cdots', title: '居中省略号 \\cdots' },
      { label: 'ℏ', insert: '\\hbar', title: '约化普朗克常数 \\hbar' },
    ],
  },
];

/** 平铺的全部符号/模板（向后兼容：{ label, insert, title }[]） */
export const MATH_SYMBOLS: MathPaletteItem[] = MATH_SYMBOL_GROUPS.flatMap((group) => group.items);

export const MATH_SPACE_COMMANDS: Record<string, string> = {
  frac: '\\frac{$}{$}',
  dfrac: '\\dfrac{$}{$}',
  tfrac: '\\tfrac{$}{$}',
  sqrt: '\\sqrt{$}',
  sum: '\\sum_{$}^{$}',
  prod: '\\prod_{$}^{$}',
  int: '\\int_{$}^{$}',
  oint: '\\oint_{$}',
  lim: '\\lim_{$ \\to $}',
  sin: '\\sin ',
  cos: '\\cos ',
  tan: '\\tan ',
  log: '\\log_{$}',
  ln: '\\ln ',
  exp: '\\exp ',
  vec: '\\vec{$}',
  bar: '\\overline{$}',
  hat: '\\hat{$}',
  tilde: '\\tilde{$}',
  overline: '\\overline{$}',
  underline: '\\underline{$}',
  dot: '\\dot{$}',
  ddot: '\\ddot{$}',
  text: '\\text{$}',
  mathbb: '\\mathbb{$}',
  mathcal: '\\mathcal{$}',
  mathbf: '\\mathbf{$}',
  operatorname: '\\operatorname{$}',
  binom: '\\binom{$}{$}',
  matrix: '\\begin{matrix}\n$ & $ \\\\\n$ & $\n\\end{matrix}',
  pmatrix: '\\begin{pmatrix}\n$ & $ \\\\\n$ & $\n\\end{pmatrix}',
  bmatrix: '\\begin{bmatrix}\n$ & $ \\\\\n$ & $\n\\end{bmatrix}',
  vmatrix: '\\begin{vmatrix}\n$ & $ \\\\\n$ & $\n\\end{vmatrix}',
  cases: '\\begin{cases}\n$ & $ \\\\\n$ & $\n\\end{cases}',
  aligned: '\\begin{aligned}\n$ &= $ \\\\\n$ &= $\n\\end{aligned}',
};

/** 将模板插入 textarea 当前选区：首个 `$` 占位可由选中内容填充，其余 `$` 作为可 Tab 跳转的占位符 */
function insertTemplate(
  textarea: HTMLTextAreaElement,
  insert: string,
  cb: () => void,
  state: {
    setStops: (stops: number[]) => void;
    fillSelection?: boolean;
    replaceStart?: number;
    replaceEnd?: number;
    baseline: () => void;
  },
): void {
  const start = state.replaceStart ?? textarea.selectionStart ?? textarea.value.length;
  const end = state.replaceEnd ?? textarea.selectionEnd ?? start;
  const fillSelection = state.fillSelection !== false;
  const selected = fillSelection ? textarea.value.slice(start, end) : '';
  let out = '';
  const localStops: number[] = [];
  let filled = false;
  for (let i = 0; i < insert.length; i++) {
    const ch = insert[i];
    if (ch === '$') {
      if (selected && !filled) {
        out += selected;
        filled = true;
      } else {
        localStops.push(out.length);
      }
    } else {
      out += ch;
    }
  }
  textarea.setRangeText(out, start, end, 'end');
  const stops = localStops.map((pos) => start + pos);
  state.setStops(stops);
  if (stops.length) {
    const pos = stops[0];
    textarea.setSelectionRange(pos, pos);
  } else {
    const pos = start + out.length;
    textarea.setSelectionRange(pos, pos);
  }
  state.baseline();
  cb();
  textarea.focus();
}

export interface OpenMathPopoverOptions {
  tex: string;
  inline: boolean;
  range: { from: number; to: number; delim: number };
  locale?: string;
  /** 块级公式锚点元素（用于将弹窗定位在公式块正下方并水平居中） */
  anchor?: HTMLElement | null;
}

interface ActiveMathPopover {
  el: HTMLElement;
  close: () => void;
}

let activePopover: ActiveMathPopover | null = null;
let lastPaletteGroup = 'common';

export function closeMathPopover(): void {
  activePopover?.close();
}

/** 返回当前打开的公式弹窗根元素（仅用于测试与调试） */
export function getOpenMathPopoverElement(): HTMLElement | null {
  return activePopover?.el ?? null;
}

function findBlockMathAnchor(view: EditorView, range: { from: number; to: number }): HTMLElement | null {
  for (const el of view.contentDOM.querySelectorAll<HTMLElement>('.ink-math-widget.ink-math-block')) {
    if (Number(el.dataset.mathFrom) === range.from && Number(el.dataset.mathTo) === range.to) return el;
  }
  return null;
}

export function openMathPopover(view: EditorView, options: OpenMathPopoverOptions): HTMLElement {
  closeMathPopover();
  const labels = mathLabels(options.locale || 'zh-CN');
  const zh = !options.locale || options.locale.toLowerCase().startsWith('zh');
  const blockAnchor = options.inline ? null : (options.anchor ?? findBlockMathAnchor(view, options.range));
  const anchorCoords = view.coordsAtPos(Math.min(Math.max(0, options.range.from), view.state.doc.length));

  const root = document.createElement('div');
  root.className = 'ink-math-popover';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', labels.edit);

  /* ---------------- 头部：标题 + 模式徽标 + 复制/重置 ---------------- */
  const head = document.createElement('div');
  head.className = 'ink-math-popover-head';
  const heading = document.createElement('div');
  heading.className = 'ink-math-popover-heading';
  const title = document.createElement('span');
  title.className = 'ink-math-popover-title';
  title.textContent = labels.edit;
  const badge = document.createElement('span');
  badge.className = 'ink-math-popover-mode';
  badge.textContent = options.inline ? labels.inlineBadge : labels.blockBadge;
  heading.append(title, badge);

  const headActions = document.createElement('div');
  headActions.className = 'ink-math-popover-head-actions';
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'ink-math-popover-mini ink-math-popover-copy';
  copyBtn.textContent = labels.copy;
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'ink-math-popover-mini ink-math-popover-reset';
  resetBtn.textContent = labels.reset;
  headActions.append(copyBtn, resetBtn);
  head.append(heading, headActions);

  /* ---------------- 输入框 ---------------- */
  const textarea = document.createElement('textarea');
  textarea.className = 'ink-math-popover-input';
  textarea.value = options.tex;
  textarea.spellcheck = false;
  textarea.rows = 1;
  textarea.setAttribute('aria-label', labels.edit);
  textarea.placeholder = options.inline ? 'E=mc^2' : '\\frac{a}{b}';

  /* ---------------- 分类符号面板 ---------------- */
  const palette = document.createElement('div');
  palette.className = 'ink-math-popover-palette';
  const tabs = document.createElement('div');
  tabs.className = 'ink-math-popover-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', zh ? '符号分类' : 'Symbol categories');
  const symbolBar = document.createElement('div');
  symbolBar.className = 'ink-math-popover-symbols';
  symbolBar.setAttribute('role', 'group');

  /* ---------------- 预览与状态 ---------------- */
  const previewWrap = document.createElement('div');
  previewWrap.className = 'ink-math-popover-preview-wrap';
  const preview = document.createElement('div');
  preview.className = 'ink-math-popover-preview ink-math-content';
  preview.setAttribute('aria-hidden', 'true');
  const status = document.createElement('div');
  status.className = 'ink-math-popover-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  previewWrap.append(preview, status);

  /* ---------------- 底部操作栏 ---------------- */
  const actions = document.createElement('div');
  actions.className = 'ink-math-popover-actions';
  const hint = document.createElement('span');
  hint.className = 'ink-math-popover-hint';
  hint.textContent = labels.hint;
  hint.title = labels.hintTitle;

  const editInDocBtn = document.createElement('button');
  editInDocBtn.type = 'button';
  editInDocBtn.textContent = labels.editInDoc;
  editInDocBtn.addEventListener('mousedown', (e) => e.preventDefault());

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'primary';
  applyBtn.textContent = labels.apply;
  applyBtn.addEventListener('mousedown', (e) => e.preventDefault());

  actions.append(hint, editInDocBtn, applyBtn);
  root.append(head, textarea, palette, previewWrap, actions);
  palette.append(tabs, symbolBar);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  let placeholderStops: number[] = [];
  let lastValue = textarea.value;
  const initialCategory = MATH_SYMBOL_GROUPS.some((g) => g.id === lastPaletteGroup) ? lastPaletteGroup : 'common';

  const setStatus = (kind: 'ok' | 'error' | 'empty', text: string) => {
    status.textContent = text;
    status.classList.toggle('is-error', kind === 'error');
    status.classList.toggle('is-empty', kind === 'empty');
  };

  const renderPreview = () => {
    if (closed || !root.isConnected) return;
    const value = textarea.value.trim();
    if (!value) {
      preview.replaceChildren();
      preview.classList.remove('ink-math-error', 'ink-math-popover-empty');
      preview.classList.add('ink-math-popover-empty');
      preview.textContent = labels.previewEmpty;
      preview.removeAttribute('title');
      setStatus('empty', labels.previewEmpty);
      return;
    }
    try {
      const html = renderKatex(value, !options.inline);
      preview.innerHTML = html;
      preview.classList.remove('ink-math-error', 'ink-math-popover-empty');
      const err = preview.querySelector<HTMLElement>('.katex-error, .ink-math-error, [data-math-error]');
      if (err) {
        const message = err.getAttribute('title') || err.textContent || labels.previewError;
        const shortMessage = message.replace(/^ParseError:\s*/, '').replace(/^KaTeX parse error:\s*/, '');
        preview.classList.add('ink-math-error');
        preview.title = message;
        setStatus('error', `${labels.previewError}${shortMessage}`);
      } else {
        preview.removeAttribute('title');
        setStatus('ok', labels.previewOk);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      preview.textContent = value;
      preview.classList.add('ink-math-error');
      preview.title = message;
      setStatus('error', `${labels.previewError}${message}`);
    }
  };

  const schedulePreview = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      renderPreview();
    }, 150);
  };

  /** 输入框随内容高度自动伸缩（单行紧凑，最高 220px，超出内部滚动） */
  const autoResize = () => {
    if (closed || !root.isConnected) return;
    const cs = getComputedStyle(textarea);
    const lineHeight = parseFloat(cs.lineHeight) || 20;
    const padding = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    const minHeight = Math.max(options.inline ? 42 : 50, Math.ceil(lineHeight + padding + border + 2));
    const maxHeight = 220;
    textarea.style.height = 'auto';
    const wanted = textarea.scrollHeight + border;
    textarea.style.height = `${Math.round(Math.max(minHeight, Math.min(wanted, maxHeight)))}px`;
  };

  const onValueChange = () => {
    autoResize();
    schedulePreview();
  };

  const renderPalette = (groupId: string) => {
    const group = MATH_SYMBOL_GROUPS.find((g) => g.id === groupId) ?? MATH_SYMBOL_GROUPS[0];
    lastPaletteGroup = group.id;
    tabs.replaceChildren();
    for (const item of MATH_SYMBOL_GROUPS) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'ink-math-popover-tab' + (item.id === group.id ? ' is-active' : '');
      tab.dataset.category = item.id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(item.id === group.id));
      tab.textContent = zh ? item.label : item.labelEn;
      tab.addEventListener('mousedown', (e) => e.preventDefault());
      tab.addEventListener('click', (e) => {
        e.preventDefault();
        renderPalette(item.id);
      });
      tabs.appendChild(tab);
    }
    symbolBar.replaceChildren();
    for (const sym of group.items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = sym.label;
      btn.title = sym.title;
      btn.setAttribute('aria-label', sym.title);
      if (sym.insert.includes('\n') || sym.insert.length > 22) btn.classList.add('is-template');
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        insertTemplate(textarea, sym.insert, onValueChange, {
          setStops: (stops) => {
            placeholderStops = stops;
          },
          baseline: () => {
            lastValue = textarea.value;
          },
        });
      });
      symbolBar.appendChild(btn);
    }
  };

  const copyValue = async () => {
    const value = textarea.value;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {
      /* fall through to execCommand */
    }
    if (!ok) {
      try {
        textarea.focus();
        textarea.select();
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
    }
    if (ok) {
      copyBtn.textContent = labels.copied;
      copyBtn.classList.add('is-copied');
      window.setTimeout(() => {
        if (closed) return;
        copyBtn.textContent = labels.copy;
        copyBtn.classList.remove('is-copied');
      }, 1200);
    } else {
      setStatus('error', labels.copyFailed);
    }
  };

  copyBtn.addEventListener('mousedown', (e) => e.preventDefault());
  copyBtn.addEventListener('click', (e) => {
    e.preventDefault();
    void copyValue();
  });

  resetBtn.addEventListener('mousedown', (e) => e.preventDefault());
  resetBtn.addEventListener('click', (e) => {
    e.preventDefault();
    textarea.value = options.tex;
    placeholderStops = [];
    lastValue = textarea.value;
    autoResize();
    renderPreview();
    textarea.focus();
    const len = textarea.value.length;
    textarea.setSelectionRange(0, len);
  });

  editInDocBtn.addEventListener('click', (e) => {
    e.preventDefault();
    close();
    const doc = view.state.doc;
    const anchor = options.inline
      ? Math.min(options.range.from + options.range.delim, doc.length)
      : Math.min(doc.lineAt(Math.min(options.range.from, doc.length)).to + 1, doc.length);
    view.dispatch({ selection: { anchor } });
    view.focus();
  });

  const close = () => {
    if (closed) return;
    closed = true;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    root.remove();
    document.removeEventListener('mousedown', onOutsideMouseDown, true);
    window.removeEventListener('resize', position);
    window.removeEventListener('scroll', position, true);
    if (activePopover?.el === root) activePopover = null;
  };

  const apply = () => {
    if (closed) return;
    if (!view.state.readOnly) {
      const value = textarea.value.trim();
      const insert = options.inline
        ? `${'$'.repeat(options.range.delim)}${value}${'$'.repeat(options.range.delim)}`
        : `$$\n${value}\n$$`;
      view.dispatch({
        changes: { from: options.range.from, to: options.range.to, insert },
        userEvent: 'input.math',
      });
    }
    close();
    view.focus();
  };

  applyBtn.addEventListener('click', (e) => {
    e.preventDefault();
    apply();
  });

  textarea.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    // 用鼠标重新定位光标后，旧的模板占位符不再可靠
    placeholderStops = [];
  });
  textarea.addEventListener('input', () => {
    const oldValue = lastValue;
    const newValue = textarea.value;
    lastValue = newValue;
    if (placeholderStops.length) {
      let prefix = 0;
      const max = Math.min(oldValue.length, newValue.length);
      while (prefix < max && oldValue[prefix] === newValue[prefix]) prefix++;
      let suffix = 0;
      while (suffix < max - prefix && oldValue[oldValue.length - 1 - suffix] === newValue[newValue.length - 1 - suffix]) suffix++;
      const oldEnd = oldValue.length - suffix;
      const inserted = newValue.length - prefix - suffix;
      const delta = newValue.length - oldValue.length;
      placeholderStops = placeholderStops
        .map((stop) => {
          if (stop >= oldEnd) return stop + delta;
          if (stop > prefix) return prefix + inserted;
          return stop;
        })
        .map((stop) => Math.max(0, Math.min(stop, newValue.length)));
    }
    autoResize();
    schedulePreview();
  });
  textarea.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === ' ') {
      const pos = textarea.selectionStart ?? 0;
      const m = /\\([a-zA-Z]+)$/.exec(textarea.value.slice(0, pos));
      const template = m ? MATH_SPACE_COMMANDS[m[1].toLowerCase()] : undefined;
      if (template) {
        e.preventDefault();
        insertTemplate(textarea, template, onValueChange, {
          setStops: (stops) => {
            placeholderStops = stops;
          },
          fillSelection: false,
          replaceStart: pos - m![0].length,
          replaceEnd: pos,
          baseline: () => {
            lastValue = textarea.value;
          },
        });
        return;
      }
    }
    if (e.key === 'Enter') {
      // Enter 默认换行（多行公式编辑）；仅 Ctrl/⌘+Enter 应用并关闭弹窗
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        if (isImeComposing(e)) return;
        apply();
        return;
      }
      // 不阻止默认行为：交给 textarea 插入换行，input 事件触发自动增高与预览
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      view.focus();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const cursor = textarea.selectionStart ?? 0;
      if (placeholderStops.length) {
        const target = e.shiftKey
          ? [...placeholderStops].reverse().find((stop) => stop < cursor)
          : placeholderStops.find((stop) => stop > cursor);
        if (target != null) {
          textarea.setSelectionRange(target, target);
          return;
        }
      }
      if (!e.shiftKey) {
        insertTemplate(textarea, '  ', onValueChange, {
          setStops: (stops) => {
            placeholderStops = stops;
          },
          baseline: () => {
            lastValue = textarea.value;
          },
        });
      }
      return;
    }
  });
  const onOutsideMouseDown = (ev: MouseEvent) => {
    // Shadow DOM 下事件在 document 处会被重定向到宿主元素，需结合 composedPath 判断内部点击
    const path = ev.composedPath ? ev.composedPath() : [];
    if (path.includes(root)) return;
    if (ev.target instanceof Node && root.contains(ev.target)) return;
    close();
  };

  const ensureSpaceBelow = () => {
    if (!blockAnchor || !blockAnchor.isConnected) return;
    const scroller = view.scrollDOM;
    const scRect = scroller.getBoundingClientRect();
    const anchorRect = blockAnchor.getBoundingClientRect();
    const limit = Math.min(window.innerHeight, scRect.bottom) - 12;
    const desired = 300;
    const overflow = anchorRect.bottom + 8 + desired - limit;
    if (overflow > 0) {
      const canScroll = Math.max(0, Math.min(overflow, anchorRect.top - scRect.top - 8));
      if (canScroll > 0) scroller.scrollTop += canScroll;
    }
  };

  /** 定位：块级公式弹窗始终位于公式块正下方并水平居中；行内公式定位在光标下方（不足时上方） */
  const position = () => {
    if (closed || !root.isConnected) return;
    const width = Math.min(520, window.innerWidth - 24);
    root.style.width = `${width}px`;
    if (blockAnchor && blockAnchor.isConnected) {
      const ar = blockAnchor.getBoundingClientRect();
      const left = Math.max(12, Math.min(ar.left + ar.width / 2 - width / 2, window.innerWidth - width - 12));
      const top = Math.max(12, ar.bottom + 8);
      root.style.left = `${left}px`;
      root.style.top = `${top}px`;
      // 始终保持在公式块下方；视口空间不足时限制高度并允许弹窗内部滚动
      const available = Math.max(72, window.innerHeight - top - 12);
      root.style.maxHeight = `${available}px`;
      root.style.overflowY = 'auto';
      return;
    }
    root.style.maxHeight = '';
    root.style.overflowY = '';
    if (anchorCoords) {
      const rect = root.getBoundingClientRect();
      const left = Math.max(12, Math.min(anchorCoords.left - width / 2, window.innerWidth - rect.width - 12));
      const below = anchorCoords.bottom + 8;
      const top = below + rect.height > window.innerHeight - 12
        ? Math.max(12, anchorCoords.top - rect.height - 8)
        : below;
      root.style.left = `${left}px`;
      root.style.top = `${top}px`;
    }
  };

  // 挂载到 ShadowRoot（复用组件内部样式）或 document.body；position:fixed 相对视口定位
  const mountNode = view.dom.getRootNode() as Document | ShadowRoot;
  if ('body' in mountNode && mountNode.body) mountNode.body.appendChild(root);
  else mountNode.appendChild(root);

  if (blockAnchor) ensureSpaceBelow();
  renderPalette(initialCategory);
  renderPreview();
  autoResize();
  position();
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, true);
  activePopover = { el: root, close };
  window.setTimeout(() => {
    if (closed) return;
    textarea.focus();
    textarea.select();
    document.addEventListener('mousedown', onOutsideMouseDown, true);
  }, 0);

  return root;
}
