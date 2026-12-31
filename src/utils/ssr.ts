/**
 * SSR 安全基类：Node/SSR 环境没有 HTMLElement，直接 `extends HTMLElement` 会在模块求值时抛错。
 * 这里在没有 DOM 全局时退化为普通类；仅保证模块可安全 import，真正创建/挂载元素仍需浏览器环境。
 */
class HTMLElementPolyfill {
  readonly nodeType = 1;
}

export const HTMLElementBase: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (HTMLElementPolyfill as unknown as typeof HTMLElement);
