/** 将共享基础样式（el-scrollbar 滚动条 + 原生控件主题）注入各 Web Component 的 Shadow DOM */
import scrollbarCss from './scrollbar.css?inline';
import nativeControlsCss from './native-controls.css?inline';

export function withSharedCss(css: string): string {
  return `${scrollbarCss}\n${nativeControlsCss}\n${css}`;
}

/** 兼容旧调用名 */
export const withScrollbarCss = withSharedCss;
