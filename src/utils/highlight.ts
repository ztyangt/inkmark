/**
 * 高亮颜色标记
 * 默认高亮为 `==文本==`；彩色高亮在标记内前置一个颜色圆点，例如 `==🔴文本==`。
 */
export interface HighlightColor {
  key: string;
  label: string;
  emoji: string;
}

export const HIGHLIGHT_COLORS: HighlightColor[] = [
  { key: 'red', label: '红色', emoji: '🔴' },
  { key: 'orange', label: '橙色', emoji: '🟠' },
  { key: 'yellow', label: '黄色', emoji: '🟡' },
  { key: 'green', label: '绿色', emoji: '🟢' },
  { key: 'blue', label: '蓝色', emoji: '🔵' },
  { key: 'purple', label: '紫色', emoji: '🟣' },
  { key: 'brown', label: '棕色', emoji: '🟤' },
  { key: 'black', label: '黑色', emoji: '⚫' },
  { key: 'white', label: '白色', emoji: '⚪' },
];

const EMOJI_TO_COLOR: Record<string, string> = Object.fromEntries(
  HIGHLIGHT_COLORS.map((color) => [color.emoji, color.key]),
);

const COLOR_TO_EMOJI: Record<string, string> = Object.fromEntries(
  HIGHLIGHT_COLORS.map((color) => [color.key, color.emoji]),
);

export function highlightEmoji(key?: string): string {
  return (key && COLOR_TO_EMOJI[key]) || '';
}

/** 解析高亮内容，拆出可选的前置颜色圆点 */
export function parseHighlightContent(content: string): { color: string | null; text: string } {
  if (!content) return { color: null, text: '' };
  const first = Array.from(content)[0] || '';
  const color = EMOJI_TO_COLOR[first];
  if (!color) return { color: null, text: content };
  return { color, text: content.slice(first.length) };
}
