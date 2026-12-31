/**
 * jsdom 缺少 Range 的布局 API，CodeMirror 6 的测量逻辑会调用它们。
 * 这里提供零尺寸空实现，仅用于单元测试中创建 EditorView。
 */
function emptyRect(): DOMRect {
  return {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

if (typeof Range !== 'undefined') {
  const proto = Range.prototype as Range & {
    getClientRects?: () => DOMRectList;
    getBoundingClientRect?: () => DOMRect;
  };
  if (!proto.getClientRects) {
    proto.getClientRects = () => [] as unknown as DOMRectList;
  }
  if (!proto.getBoundingClientRect) {
    proto.getBoundingClientRect = emptyRect;
  }
}
