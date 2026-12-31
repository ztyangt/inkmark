/** 选中元素内部全部内容（Shadow DOM 内同样可用），避免 Cmd/Ctrl+A 触发外层编辑器全选 */
export function selectElementContents(el: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(el);
  const root = el.getRootNode() as Document | ShadowRoot;
  const sel = (root as unknown as { getSelection?: () => Selection | null }).getSelection?.() ?? window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/** 将光标放到元素内容末尾（contenteditable 标题末尾定位，Shadow DOM 内同样可用） */
export function placeCaretAtEnd(el: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const root = el.getRootNode() as Document | ShadowRoot;
  const sel = (root as unknown as { getSelection?: () => Selection | null }).getSelection?.() ?? window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}
