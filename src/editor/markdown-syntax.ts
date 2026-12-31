/**
 * Lezer Markdown 扩展：识别 [[双链]] 与 ![[嵌入]]
 *
 * 背景：Lezer 默认 GFM 解析器会把 `[[文本]]` 当成链接并产生异常嵌套，
 * 在实时预览遍历语法树时可能造成性能问题甚至无限递归。
 * 这里在 Link 解析器之前注册 WikiLink 内联解析器，将其作为独立节点处理，
 * 后续由实时预览的装饰层负责胶囊/嵌入 Widget，阅读模式由 markdown-it 插件渲染。
 */
import type { MarkdownConfig } from '@lezer/markdown';

const OPEN_BRACKET = 91; // [
const CLOSE_BRACKET = 93; // ]
const BANG = 33; // !
const NEWLINE = 10;

export const WikiLinkSyntax: MarkdownConfig = {
  defineNodes: [{ name: 'WikiLink' }],
  parseInline: [
    {
      name: 'WikiLink',
      before: 'Link',
      parse(cx, next, pos) {
        const isEmbed = next === BANG;
        if (!isEmbed && next !== OPEN_BRACKET) return -1;
        const start = pos + (isEmbed ? 1 : 0);
        if (cx.char(start) !== OPEN_BRACKET || cx.char(start + 1) !== OPEN_BRACKET) return -1;
        let scan = start + 2;
        while (scan < cx.end) {
          const ch = cx.char(scan);
          if (ch === NEWLINE) return -1;
          if (ch === CLOSE_BRACKET && cx.char(scan + 1) === CLOSE_BRACKET) {
            const end = scan + 2;
            cx.addElement(cx.elt('WikiLink', pos, end));
            return end;
          }
          scan++;
        }
        return -1;
      },
    },
  ],
};
