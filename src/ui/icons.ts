/**
 * 内置图标（16x16 线性 SVG，currentColor）。
 * 使用简单的路径绘制，避免引入整套图标库增加包体积。
 */
const ICON_PATHS: Record<string, string> = {
  undo: '<path d="M3 8h7a3 3 0 0 1 0 6H7"/><path d="M6 5 3 8l3 3"/>',
  redo: '<path d="M13 8H6a3 3 0 0 0 0 6h3"/><path d="m10 5 3 3-3 3"/>',
  live: '<path d="M2 8s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4Z"/><circle cx="8" cy="8" r="1.8"/>',
  source: '<path d="m6 5-3 3 3 3M10 5l3 3-3 3M9 3 7 13"/>',
  reading: '<path d="M8 4c-2-1-4-1-6-1v9c2 0 4 0 6 1 2-1 4-1 6-1V3c-2 0-4 0-6 1Z"/><path d="M8 4v9"/>',
  bold: '<path d="M4 3h4.5a2.5 2.5 0 0 1 0 5H4zM4 8h5a2.5 2.5 0 0 1 0 5H4z"/>',
  italic: '<path d="M6 3h6M4 13h6M9 3 7 13"/>',
  strike: '<path d="M3 8h10M5.5 5.2C6 4 7 3.5 8 3.5c1.5 0 2.5.8 2.8 2M5.2 10.8c.4 1.2 1.4 1.8 2.8 1.8 1.5 0 2.7-.8 2.7-2"/>',
  highlight: '<path d="m9 3 4 4-7 7H3v-3z"/><path d="m8 4 4 4"/>',
  code: '<path d="m5 5-3 3 3 3M11 5l3 3-3 3M9 3 7 13"/>',
  link: '<path d="M6.5 9.5 9.5 6.5M5.5 11.5l-1 1a2.1 2.1 0 0 1-3-3l2-2a2.1 2.1 0 0 1 3 0M10.5 4.5l1-1a2.1 2.1 0 0 1 3 3l-2 2a2.1 2.1 0 0 1-3 0"/>',
  wikilink: '<path d="M3 5h10v6H3z"/><path d="M5 8h6M8 5v6"/>',
  bulletList: '<path d="M5 4h8M5 8h8M5 12h8"/><circle cx="2.5" cy="4" r=".6" fill="currentColor"/><circle cx="2.5" cy="8" r=".6" fill="currentColor"/><circle cx="2.5" cy="12" r=".6" fill="currentColor"/>',
  orderedList: '<path d="M6 4h7M6 8h7M6 12h7M2 3.5h1v2M2 9.5c0-.5 1.5-.7 1.5 0 0 .5-.8.8-1.5 1.5h1.7"/>',
  task: '<rect x="2" y="2.5" width="6" height="6" rx="1.2"/><path d="m3.5 5.5 1.2 1.2 2-2.4M10 5h4M10 11h4M2 11.5h6"/>',
  quote: '<path d="M3 5h4v4H4.5c0 1-.5 1.7-1.5 2M9 5h4v4h-2.5c0 1-.5 1.7-1.5 2"/>',
  callout: '<path d="M3 3h10v8H8l-3 2v-2H3z"/><path d="M8 5v3M8 9.7v.1"/>',
  table: '<rect x="2" y="3" width="12" height="10" rx="1.2"/><path d="M2 6.5h12M2 10h12M6.5 3v10M10.5 3v10"/>',
  math: '<path d="M4 4h8M4 8h6M4 12h8M11 7l2 2-2 2"/>',
  mermaid: '<path d="M2 4h4v3H2zM10 3h4v3h-4zM6 9h4v4H6z"/><path d="M4 7v2h2M10 6v2h-2M8 9V8"/>',
  hr: '<path d="M2 8h12"/>',
  search: '<circle cx="7" cy="7" r="4"/><path d="m10 10 3.5 3.5"/>',
  command: '<path d="M5 5a2 2 0 1 0-2 2h10a2 2 0 1 0-2-2v6a2 2 0 1 0 2-2H3a2 2 0 1 0 2 2z"/>',
  focus: '<path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/><circle cx="8" cy="8" r="2"/>',
  typewriter: '<rect x="2" y="6" width="12" height="6" rx="1"/><path d="M4.5 9h7M5 12v2M11 12v2"/>',
  outline: '<path d="M3 4h10M5 8h8M7 12h6"/>',
  ai: '<path d="m8 2 1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4z"/><path d="m12.5 11 .6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6z"/>',
  chat: '<path d="M2.5 3.5h11v7H7.5L4 13.5V10.5H2.5z"/><circle cx="5.3" cy="7" r=".65" fill="currentColor" stroke="none"/><circle cx="8" cy="7" r=".65" fill="currentColor" stroke="none"/><circle cx="10.7" cy="7" r=".65" fill="currentColor" stroke="none"/>',
  h1: '<path d="M3 3v10M9 3v10M3 8h6M11 6l2-2v9"/>',
  h2: '<path d="M3 3v10M9 3v10M3 8h6M11.5 6c0-1 2.5-1.2 2.5.3 0 1.2-2.5 2.2-2.7 3.7h2.7"/>',
  paragraph: '<path d="M6 3v10M9 3v10M6 3h4a3 3 0 0 1 0 6H6"/>',
  save: '<path d="M3 2h8l2 2v10H3z"/><path d="M5 2v4h5V2M5 10h6v4H5z"/>',
  slash: '<path d="M10 2 6 14"/>',
  settings: '<circle cx="8" cy="8" r="2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  send: '<path d="M2 8 14 2l-4 12-2.5-5z"/><path d="M7.5 9 14 2"/>',
  copy: '<rect x="5" y="5" width="8" height="9" rx="1"/><path d="M3 11V2h8"/>',
  replace: '<path d="M2 5.5h10.5M10 3l2.5 2.5L10 8"/><path d="M14 10.5H3.5M6 8l-2.5 2.5L6 13"/>',
  insert: '<path d="M8 1.5v10M5 8.5 8 11.5l3-3M3 14h10"/>',
  append: '<path d="M3 3h10M3 6.5h7M3 10h5"/><path d="M12 10v4M10 12h4"/>',
  cut: '<circle cx="4" cy="4" r="1.7"/><circle cx="4" cy="12" r="1.7"/><path d="M12.5 2.5 5.3 9.7M9.8 9.8 12.5 13.5M5.3 6.3 7.5 8.5"/>',
  copyPlain: '<rect x="5" y="5" width="8" height="9" rx="1"/><path d="M3 11V2h8"/><path d="M7.2 8.5h3.6M7.2 11h2.4"/>',
  paste: '<rect x="4" y="3" width="8" height="11" rx="1.2"/><rect x="6" y="1.8" width="4" height="2.4" rx=".7"/><path d="M6.2 7.2h3.6M6.2 9.8h3.6"/>',
  pastePlain: '<rect x="4" y="3" width="8" height="11" rx="1.2"/><rect x="6" y="1.8" width="4" height="2.4" rx=".7"/><path d="M6 7.5h4M8 7.5v4.5"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  quote2: '<path d="M4 4v8M12 4v8"/>',
  heading: '<path d="M3 3v10M9 3v10M3 8h6M12 5v8"/>',
  image: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="5.5" cy="6.5" r="1"/><path d="m3 12 3.5-3.5 2.5 2.5 2-2 3 3"/>',
  video: '<rect x="2" y="3.5" width="8.5" height="9" rx="1.5"/><path d="m10.5 7 3.5-2v6l-3.5-2z"/>',
  clear: '<path d="m2.5 10.5 6-6 3 3-5.5 5.5H3z"/><path d="m6.5 6.5 3 3"/><path d="M9 13h4.5"/>',
  type: '<path d="M3 3.5h8M7 3.5v9M4.5 8h5"/><path d="m11.5 10.5 2-4 2 4M12.2 9.5h2.6"/>',
  underline: '<path d="M4 2.5v5a4 4 0 0 0 8 0v-5M3 14h10"/>',
  superscript: '<path d="m2 11 4-5M2 6l4 5"/><path d="M9 3.5c0-.8 2.5-1 2.5.2 0 .9-2 1.6-2.5 2.8h2.8"/>',
  subscript: '<path d="m2 6 4-5M2 1l4 5"/><path d="M9 8.5c0-.8 2.5-1 2.5.2 0 .9-2 1.6-2.5 2.8h2.8"/>',
  comment: '<path d="M3 3h10v7.5H7l-3 2v-2H3z"/><path d="M5.5 6h5M5.5 8h3.5"/>',
  yaml: '<path d="M3 4h10M3 8h3.5M9.5 8H13M3 12h10"/>',
  emoji: '<circle cx="8" cy="8" r="5.5"/><path d="M5.5 9.5c.7 1 1.5 1.5 2.5 1.5s1.8-.5 2.5-1.5"/><circle cx="6" cy="6.5" r=".5" fill="currentColor"/><circle cx="10" cy="6.5" r=".5" fill="currentColor"/>',
  fullscreen: '<path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/>',
  toc: '<path d="M3 4h10M5 8h8M5 12h8"/><circle cx="2" cy="4" r=".5" fill="currentColor"/>',
  aiContinue: '<path d="M2 4.5h7M2 8h5M2 11.5h7"/><path d="m10 8 4-3.2v6.4z"/>',
  aiPolish: '<path d="m6 1.8 1.1 2.8L10 5.7 7.1 6.8 6 9.6 4.9 6.8 2 5.7l2.9-1.1z"/><path d="m11.6 8.8.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7z"/>',
  aiSummary: '<path d="M4.5 4h9M4.5 8h9M4.5 12h6"/><circle cx="2.2" cy="4" r=".6" fill="currentColor" stroke="none"/><circle cx="2.2" cy="8" r=".6" fill="currentColor" stroke="none"/><circle cx="2.2" cy="12" r=".6" fill="currentColor" stroke="none"/>',
  aiTranslate: '<path d="M2 4h6M5 4v.8c0 2-1 3.6-2.7 4.6M3.5 6.4c.8 1.2 1.9 2.2 3.2 2.9"/><path d="m8.8 13 2.6-6 2.6 6M9.9 10.8h3"/>',
  aiAbstract: '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M4.5 5.5h7M4.5 8h7M4.5 10.5h4"/>',
  thinking: '<path d="M5.5 9.6a3.5 3.5 0 1 1 5 0c-.6.6-1 1.3-1 2.2h-3c0-.9-.4-1.6-1-2.2Z"/><path d="M6.5 13.2h3M7.2 14.8h1.6"/>',
  tool: '<path d="M9.9 2.4a3 3 0 0 0-4 4L2.3 10a1.5 1.5 0 0 0 2.1 2.1l3.6-3.6a3 3 0 0 0 4-4L10.2 6.3 8 4.1z"/>',
};

/** 顶部工具栏图标（24x24 viewBox，18px，stroke 1.8） */
export const TOOLBAR_ICON_PATHS: Record<string, string> = {
  undo: "<path d=\"M9 14 4 9l5-5\"></path><path d=\"M4 9h11a5 5 0 0 1 0 10h-3\"></path>",
  redo: "<path d=\"m15 14 5-5-5-5\"></path><path d=\"M20 9H9a5 5 0 0 0 0 10h3\"></path>",
  clear: "<path d=\"M18.5 18.5H8.2a2 2 0 0 1-1.4-.6l-3.5-3.5a2 2 0 0 1 0-2.8l9-9a2 2 0 0 1 2.8 0l5 5a2 2 0 0 1 0 2.8L11.5 18.5\"></path><path d=\"m6 10.2 7.3 7.3\"></path>",
  h2: "<path d=\"M3 5v14M11 5v14M3 12h8\"></path><path d=\"M15 9.5c0-2 1.3-3.5 3.2-3.5 1.9 0 3.3 1.3 3.3 3.2 0 3.2-6.5 5.6-6.5 9.8h6.6\"></path>",
  h3: "<path d=\"M3 5v14M11 5v14M3 12h8\"></path><path d=\"M15 8.4c.7-1.5 2-2.4 3.6-2.4 1.9 0 3.2 1.2 3.2 3 0 1.5-1 2.7-2.6 3 1.8.3 3 1.6 3 3.4 0 2-1.6 3.4-3.9 3.4-1.8 0-3.2-.8-4-2.3\"></path>",
  heading: "<path d=\"M6 4v16M18 4v16M6 12h12\"></path>",
  bold: "<path d=\"M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z\"></path>",
  italic: "<path d=\"M11 5h6M7 19h6M14 5l-4 14\"></path>",
  highlight: "<path d=\"m9 11-6 6v3h9l3-3\"></path><path d=\"m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4\"></path>",
  table: "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"></rect><path d=\"M3 10h18M3 15h18M9 4v16M15 4v16\"></path>",
  image: "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"></rect><circle cx=\"9\" cy=\"10\" r=\"1.8\"></circle><path d=\"m21 16-5-5L5 20\"></path>",
  video: "<rect x=\"3\" y=\"5\" width=\"13\" height=\"14\" rx=\"2\"></rect><path d=\"m16 9.5 5-3v11l-5-3z\"></path>",
  toc: "<path d=\"M4 5h16M7 12h13M10 19h10\"></path>",
  bulletList: "<path d=\"M9.5 5.5h10.5M9.5 12h10.5M9.5 18.5h10.5\"></path><circle cx=\"4.5\" cy=\"5.5\" r=\"1.15\"></circle><circle cx=\"4.5\" cy=\"12\" r=\"1.15\"></circle><circle cx=\"4.5\" cy=\"18.5\" r=\"1.15\"></circle>",
  orderedList: "<path d=\"M10 6h10M10 12h10M10 18h10M4 4.5h1.5V9M4 9h3M4 14.5c.5-.7 2.8-.9 2.8.7 0 1.3-2.8 2.1-2.8 3.8h3\"></path>",
  task: "<rect x=\"3.5\" y=\"5\" width=\"6\" height=\"6\" rx=\"1.2\"></rect><path d=\"m5 8 1.3 1.3L8.7 6.5M13.5 8h7\"></path><rect x=\"3.5\" y=\"13\" width=\"6\" height=\"6\" rx=\"1.2\"></rect><path d=\"M13.5 16h7\"></path>",
  callout: "<path d=\"M20 15a2 2 0 0 1-2 2H7l-3.5 3.5V6a2 2 0 0 1 2-2h12.5a2 2 0 0 1 2 2z\"></path><path d=\"M8 9h7M8 13h5\"></path>",
  quote: "<path d=\"M10 6H4v6h5c0 3.5-1.8 6-5 7M20 6h-6v6h5c0 3.5-1.8 6-5 7\"></path>",
  format: "<path d=\"M4 4h16M12 4v16M8.5 20h7\"></path>",
  comment: "<path d=\"M20 16a2 2 0 0 1-2 2H7l-3 3V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z\"></path>",
  yaml: "<path d=\"M3.5 4.5h4M11 4.5h9.5M3.5 12h4M11 12h9.5M3.5 19.5h4M11 19.5h6\"></path>",
  emoji: "<circle cx=\"12\" cy=\"12\" r=\"9\"></circle><path d=\"M8.5 10v.6M15.5 10v.6\"></path><path d=\"M8.5 14.3a4.5 4.5 0 0 0 7 0\"></path>",
  code: "<path d=\"M8.5 4H8a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h.5\"></path><path d=\"M15.5 4h.5a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-.5\"></path>",
  focus: "<circle cx=\"12\" cy=\"12\" r=\"3\"></circle><path d=\"M3 7V5a2 2 0 0 1 2-2h2\"></path><path d=\"M17 3h2a2 2 0 0 1 2 2v2\"></path><path d=\"M21 17v2a2 2 0 0 1-2 2h-2\"></path><path d=\"M7 21H5a2 2 0 0 1-2-2v-2\"></path>",
  fullscreen: "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\"></rect>",
  more: "<circle cx=\"5\" cy=\"12\" r=\"1.2\"></circle><circle cx=\"12\" cy=\"12\" r=\"1.2\"></circle><circle cx=\"19\" cy=\"12\" r=\"1.2\"></circle>",
  live: "<path d=\"M3 12s3.2-6.5 9-6.5S21 12 21 12s-3.2 6.5-9 6.5S3 12 3 12z\"></path><circle cx=\"12\" cy=\"12\" r=\"2.8\"></circle>",
  source: "<path d=\"m8 7-5 5 5 5\"></path><path d=\"m16 7 5 5-5 5\"></path><path d=\"m13.5 5-3 14\"></path>",
  reading: "<path d=\"M3 5.5c3.1-.8 6.1-.3 9 1.7 2.9-2 5.9-2.5 9-1.7v13c-3.1-.8-6.1-.3-9 1.7-2.9-2-5.9-2.5-9-1.7z\"></path><path d=\"M12 7.2v13\"></path>",
  file: "<path d=\"M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z\"></path><path d=\"M14 3v5h5\"></path>",
  download: "<path d=\"M12 3v12\"></path><path d=\"m7 10 5 5 5-5\"></path><path d=\"M5 21h14\"></path>",
  attach: "<path d=\"m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48\"></path>",
  mention: "<circle cx=\"12\" cy=\"12\" r=\"4\"></circle><path d=\"M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8\"></path>",
  check: "<path d=\"m5 12 5 5L20 7\"></path>",
  outlineLeft: "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"></rect><path d=\"M9 4v16\"></path><rect x=\"4\" y=\"5\" width=\"5\" height=\"14\" rx=\"1\" fill=\"currentColor\" stroke=\"none\"></rect>",
  outlineRight: "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"></rect><path d=\"M15 4v16\"></path><rect x=\"15\" y=\"5\" width=\"5\" height=\"14\" rx=\"1\" fill=\"currentColor\" stroke=\"none\"></rect>",
  outlineFloating: "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"></rect><path d=\"M3 14h18\"></path><rect x=\"4\" y=\"14.5\" width=\"16\" height=\"4.5\" rx=\"1\" fill=\"currentColor\" stroke=\"none\"></rect>",
};

export function iconSvg(name: string, size = 16): string {
  const toolbarIcon = TOOLBAR_ICON_PATHS[name];
  if (toolbarIcon) {
    return `<svg class="ink-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${toolbarIcon}</svg>`;
  }
  const path = ICON_PATHS[name] || ICON_PATHS.paragraph;
  return `<svg class="ink-icon" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

/** 工具栏专用图标渲染：优先 24x24 工具栏图标（stroke 1.8）；缺失时对 16x16 回退图标做同光学线宽归一化 */
export function toolbarIconSvg(name: string, size = 18): string {
  const toolbarIcon = TOOLBAR_ICON_PATHS[name];
  if (toolbarIcon) {
    return `<svg class="ink-icon ink-toolbar-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${toolbarIcon}</svg>`;
  }
  const path = ICON_PATHS[name] || ICON_PATHS.paragraph;
  return `<svg class="ink-icon ink-toolbar-icon" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export const ICON_NAMES = Array.from(new Set([...Object.keys(ICON_PATHS), ...Object.keys(TOOLBAR_ICON_PATHS)]));
