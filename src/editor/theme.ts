/**
 * CodeMirror 6 主题与语法高亮样式
 * 所有颜色/字体均通过 CSS 变量暴露，方便外部主题 class 覆盖。
 */
import { EditorView } from '@codemirror/view';
import { HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

/** 编辑器外壳主题（CSS 变量可通过 :root / 主题 class 覆盖） */
export const inkEditorTheme = EditorView.theme({
  '&': {
    height: '100%',
    color: 'var(--ink-text, #2b2b2b)',
    backgroundColor: 'var(--ink-bg, #fffdf8)',
    fontSize: 'var(--ink-font-size, 16px)',
    fontFamily: 'var(--ink-font-sans, system-ui, -apple-system, "Segoe UI", sans-serif)',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    fontFamily: 'inherit',
    lineHeight: 'var(--ink-line-height, 1.75)',
    overflow: 'auto',
    overscrollBehavior: 'contain',
  },
  '.cm-content': {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: 'var(--ink-content-width, 820px)',
    margin: '0 auto',
    padding: '36px 0 64px',
    caretColor: 'var(--ink-primary, #5b7bd5)',
  },
  '.cm-line': {
    padding: '0',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--ink-primary, #5b7bd5)',
    borderLeftWidth: '1.5px',
  },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    {
      backgroundColor: 'var(--ink-selection, rgba(91, 123, 213, 0.22))',
    },
  '.cm-activeLine': {
    backgroundColor: 'var(--ink-active-line, color-mix(in srgb, var(--ink-primary, #5b7bd5) 8%, transparent))',
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'var(--ink-text-muted, #8a8175)',
    border: 'none',
    fontFamily: 'var(--ink-font-mono, ui-monospace, monospace)',
    fontSize: '11px',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 8px 0 12px',
    minWidth: '32px',
  },
  '.cm-foldGutter .cm-gutterElement': {
    padding: '0 4px',
    cursor: 'pointer',
  },
  '.cm-matchingBracket': {
    backgroundColor: 'var(--ink-primary-soft, rgba(91, 123, 213, 0.16))',
    outline: '1px solid var(--ink-primary, #5b7bd5)',
    borderRadius: '2px',
  },
  '.cm-searchMatch': {
    backgroundColor: 'var(--ink-search-match, rgba(255, 196, 0, 0.4))',
    borderRadius: '2px',
  },
  '.cm-searchMatch.cm-searchMatch-selected': {
    backgroundColor: 'var(--ink-search-match-active, rgba(255, 138, 0, 0.55))',
    outline: '1px solid var(--ink-warning, #b7791f)',
  },
  '.cm-selectionMatch': {
    backgroundColor: 'var(--ink-primary-soft, rgba(91, 123, 213, 0.14))',
  },
  '.cm-placeholder': {
    color: 'var(--ink-text-muted, #8a8175)',
    fontStyle: 'normal',
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--ink-bg-elevated, #fffdf8)',
    color: 'var(--ink-text, #2b2b2b)',
    border: '1px solid var(--ink-border, rgba(127, 127, 127, 0.22))',
    borderRadius: '8px',
    boxShadow: 'var(--ink-shadow, 0 8px 24px rgba(0, 0, 0, 0.14))',
  },
  '.cm-panels': {
    backgroundColor: 'var(--ink-bg-elevated, #fffdf8)',
    color: 'var(--ink-text, #2b2b2b)',
  },
});

/** 语法高亮（class 形式，样式定义在 editor.css，跟随主题变量） */
export const inkHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier], class: 'tok-keyword' },
  { tag: [t.string, t.special(t.string), t.regexp], class: 'tok-string' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], class: 'tok-comment' },
  { tag: [t.number, t.integer, t.float, t.bool, t.null, t.atom], class: 'tok-number' },
  { tag: [t.typeName, t.className, t.namespace, t.definition(t.typeName)], class: 'tok-type' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], class: 'tok-function' },
  { tag: [t.propertyName, t.definition(t.propertyName), t.attributeName], class: 'tok-property' },
  { tag: [t.tagName, t.angleBracket], class: 'tok-tag' },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket], class: 'tok-operator' },
  { tag: [t.meta, t.processingInstruction, t.annotation], class: 'tok-meta' },
  { tag: [t.heading, t.heading1, t.heading2, t.heading3, t.heading4, t.heading5, t.heading6], class: 'tok-heading' },
  { tag: t.strong, class: 'tok-strong' },
  { tag: t.emphasis, class: 'tok-emphasis' },
  { tag: t.strikethrough, class: 'tok-strikethrough' },
  { tag: t.monospace, class: 'tok-monospace' },
  { tag: [t.link, t.url], class: 'tok-link' },
  { tag: t.quote, class: 'tok-quote' },
  { tag: [t.list, t.contentSeparator], class: 'tok-list' },
  { tag: t.invalid, class: 'tok-invalid' },
  { tag: t.escape, class: 'tok-escape' },
  { tag: t.labelName, class: 'tok-label' },
]);
