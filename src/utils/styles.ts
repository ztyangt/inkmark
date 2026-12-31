/**
 * Shadow DOM 样式工具：优先使用可共享的 Constructable Stylesheet（同一份 CSS 只解析一次，
 * 多个编辑器实例共享同一 CSSStyleSheet），不支持时回退为内联 <style>。
 *
 * 注意 CSS 层叠顺序：adoptedStyleSheets 排在 Shadow DOM 内普通 <style> 之后，
 * 因此使用构造样式表时，基础样式、customCss、插件样式必须全部按顺序放入 adoptedStyleSheets
 * （[base, custom, ...plugins]），不能混用普通 <style>，否则 customCss 会被基础样式覆盖。
 */
const sheetCache = new Map<string, CSSStyleSheet | null>();

export function canUseConstructableSheets(): boolean {
  return (
    typeof CSSStyleSheet !== 'undefined' &&
    'replaceSync' in CSSStyleSheet.prototype &&
    typeof ShadowRoot !== 'undefined' &&
    'adoptedStyleSheets' in ShadowRoot.prototype
  );
}

/** 获取共享的基础样式表（按 CSS 文本缓存，多实例复用同一对象） */
export function getSharedStyleSheet(css: string): CSSStyleSheet | null {
  const cached = sheetCache.get(css);
  if (cached !== undefined) return cached;
  let sheet: CSSStyleSheet | null = null;
  if (canUseConstructableSheets()) {
    try {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
    } catch {
      sheet = null;
    }
  }
  sheetCache.set(css, sheet);
  return sheet;
}

/** 创建可动态更新的独立样式表；不支持时返回 null（调用方回退 <style>） */
export function createStyleSheet(css = ''): CSSStyleSheet | null {
  if (!canUseConstructableSheets()) return null;
  try {
    const sheet = new CSSStyleSheet();
    if (css) sheet.replaceSync(css);
    return sheet;
  } catch {
    return null;
  }
}

/** 将基础 CSS 注入 ShadowRoot（不支持构造样式表时回退内联 <style>） */
export function applyShadowStyles(root: ShadowRoot, css: string): CSSStyleSheet | null {
  const sheet = getSharedStyleSheet(css);
  if (sheet) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    return sheet;
  }
  const style = document.createElement('style');
  style.textContent = css;
  root.appendChild(style);
  return null;
}
