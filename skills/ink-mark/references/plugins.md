# InkMark 插件与扩展 API

## 注册插件

```js
const dispose = editor.registerPlugin({
  name: 'my-plugin',
  install(ctx) {
    // 注册命令
    ctx.registerCommand({
      id: 'my.hello',
      label: '插入问候语',
      labelEn: 'Insert greeting',
      icon: 'ai',
      keywords: 'hello 问候',
      run: (api, payload) => api.insertText('你好，InkMark！'),
    });

    // 注册斜杠命令（template 支持 ${cursor}）
    ctx.registerSlashCommand({
      id: 'signature',
      label: '插入署名',
      description: '在文末插入署名',
      icon: 'paragraph',
      keywords: 'signature 署名',
      template: '\n\n---\n\n*—— ${cursor}署名*\n',
    });

    // 追加工具栏按钮（after 可选：某个命令 id）
    ctx.addToolbarItem({ type: 'button', command: 'my.hello', label: '问候语', icon: 'ai' });
    ctx.addToolbarItem({ type: 'separator' });

    // 注入 CSS（默认作用全部界面块，可传 target 限定）
    ctx.addStyle('.ink-root { --ink-primary: #0f7ba8; }');

    // 扩展阅读模式 markdown-it
    ctx.addMarkdownPlugin((md) => {
      // md.use(...)
    });

    // 监听事件
    const off = ctx.on('change', ({ value }) => console.log(value.length));

    return () => off();
  },
});
```

## `InkMarkPluginContext`

- `editor: InkMarkEditorApi`：`getValue/setValue/getTitle/setTitle/getAbstract/setAbstract/getMode/setMode/getTheme/setTheme/getLineWidth/setLineWidth/configure/executeCommand/registerCommand/registerCustomBlock/registerSlashCommand/registerPlugin/registerFooterItem/registerMarkdownPlugin/toggleFullscreen/toggleOutline/setOutlineMode/promptText/openTablePicker/openEmojiPicker/pickLocalImages/uploadImage/uploadFile/uploadVideo/pickLocalFiles/pickLocalVideos/openSearch/closeSearch/openCommandPalette/closeCommandPalette/toggleFocusMode/toggleTypewriter/toggleActiveLineHighlight/toggleAi/aiChat/runAiPreset/setAiConfig/getAiPrompts/setAiPrompts/addAiPrompt/updateAiPrompt/removeAiPrompt/moveAiPrompt/resetAiPrompts/getSelection/replaceSelection/insertText/appendText/focus/refreshOutline/addStyle/on/emit`
- `registerCommand(cmd): () => void`（命令默认视为会修改文档；只读模式下需要执行的只读命令请显式设置 `mutating: false`）
- `registerSlashCommand(cmd): () => void`
- `addToolbarItem(item, after?): () => void`
- `addStyle(css, target?): () => void`（默认注入主 Shadow DOM + 全部子组件 Shadow DOM，可用 target 限定界面块：`all/root/toolbar/outline/outline-rail/statusbar/search/command-palette/ai/slash/pickers/context-menu`，可用于自定义页脚项样式；返回取消函数）
- `addMarkdownPlugin(fn: (md) => void): () => void`（仅作用于当前编辑器实例的阅读模式渲染器，不影响其他编辑器；返回的取消函数会立即卸载该插件）
- `registerCustomBlock(block): () => void`（注册自定义 Markdown 内容块：实时预览块级 Widget + 阅读模式 + DOMPurify 放行 + 块操作集成；字段与上下文见下方「自定义内容块」）
- `registerFooterItem(item): () => void`（页脚自定义项：`{ id, align?: 'left'|'right', order?, render(ctx) }`；`render` 返回字符串或 `HTMLElement`，`ctx` 含 `{ editor, locale }`；返回取消函数即移除）
- `on(type, handler): () => void`
- `host: HTMLElement`（`<ink-mark>` 宿主）

## 自定义内容块

`ctx.registerCustomBlock(block)`（或 `editor.registerCustomBlock(block)`）注册一种自定义 Markdown 块，核心统一处理实时预览、光标源码切换、块手柄/拖拽/复制/删除、阅读模式渲染与清洗放行。

```js
editor.registerPlugin({
  name: 'card-block',
  install(ctx) {
    ctx.registerSlashCommand({
      id: 'card',
      label: '卡片',
      template: ':::card 标题\n正文 ${cursor}\n:::',
    });
    ctx.addStyle(`
      .ink-custom-block[data-custom-block="card"] .demo-card {
        padding: 12px 14px;
        border-radius: var(--ink-block-radius, 6px);
        background: var(--ink-bg-subtle, rgba(15, 23, 42, 0.045));
      }
    `);
    ctx.registerCustomBlock({
      name: 'card',
      match: (line) => line.startsWith(':::card '),
      endLine: (start, lines) => {
        for (let i = start + 1; i < lines.length; i++) if (lines[i].trim() === ':::') return i;
        return -1; // 未闭合不匹配
      },
      allowedTags: ['demo-card'],
      allowedAttributes: ['variant'],
      render(block) {
        const title = block.lines[0].replace(/^:::card\s*/, '');
        const body = block.lines.slice(1, -1).join('\n');
        const root = document.createElement('div');
        root.className = 'demo-card';
        const p = document.createElement('p');
        p.textContent = `${title}：${body}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = '追加';
        btn.addEventListener('click', () => block.update(`:::card ${title}\n${body}\n追加\n:::`));
        root.append(p, btn);
        return root;
      },
      renderReading(block) {
        const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
        return `<demo-card variant="info">${esc(block.lines[0].replace(/^:::card\s*/, ''))}</demo-card>`;
      },
    });
  },
});
```

定义字段：

- `name`：唯一名称，`/^[a-z][a-z0-9_-]*$/`；重复注册被忽略。
- `match(line, { lineIndex, lineNumber, lines, isFirstLine })`：行匹配器（只在顶层、frontmatter/围栏代码块之外调用；按注册顺序首个命中生效）。
- `endLine?(startLine, lines)`：返回结束行索引（0 开始、闭区间）；默认单行；返回 `-1` 放弃匹配（如未闭合）。
- `cursorSensitive?: boolean`：默认 `true`（光标进入显示 Markdown 源码）；`false` 始终显示渲染结果。
- `render?(ctx)`：实时预览，返回 `HTMLElement | string | null`；未提供 `renderReading` 时也作为阅读模式回退。
- `renderReading?(ctx)`：阅读模式，返回 HTML 字符串或 `HTMLElement`（优先于 `render`）。
- `allowedTags?: string[]` / `allowedAttributes?: string[]`：阅读模式 DOMPurify 额外放行的标签/属性（`onclick`、`script` 等仍会被移除）。
- `destroy?(element)`：实时预览 Widget 从 DOM 移除时回调（参数为 `render` 实际返回的元素）。

渲染上下文 `ctx`：

- `name / source / lines`：块名称、整块 Markdown 源码、源码按行拆分。
- `body`：首行之外的全部行（含插件自己的闭合标记行）。
- `from / to`：当前文档偏移（大文档分块阅读仍为全文偏移）；`line / endLine`：起止行索引（0 开始、闭区间）。
- `mode: 'live' | 'reading'`、`locale`、`readOnly`、`editor`（编辑器插件场景提供 `InkMarkEditorApi`；纯展示阅读器中为 `undefined`）。
- `update(nextSource)`：用新源码替换整块（保持撤销历史；只读模式与纯展示阅读器忽略）。
- `refresh()`：请求重新渲染自定义块（实时预览 + 编辑器阅读模式 + 纯展示阅读器）。

注意：

- 实时预览外层包裹 `<div class="ink-custom-block" data-custom-block="<name>">`，阅读模式同样包裹；内部事件会阻止冒泡，请把事件监听绑定在 `render` 返回的元素上。
- 自定义块只匹配顶层；含空行的多行块会作为完整块参与块手柄/拖拽/上移/下移/复制/删除/选中。
- 纯展示阅读器 `inkmark-editor/reader` 没有插件 `install(ctx)` 流程，但可在 `createReader(container, { customBlocks: [def] })` / `reader.configure({ customBlocks })` 中传入同一份 `InkMarkCustomBlockDefinition` 来识别并渲染自定义块；reader 中 `mode='reading'`、`readOnly=true`、`editor=undefined`、`update()` 忽略、`refresh()` 重新渲染当前内容，`renderReading` 优先、`render` 回退会被序列化为 `outerHTML`。

## 命令对象

```ts
{
  id: string;           // 唯一 id，建议带命名空间
  label: string;        // 中文名
  labelEn?: string;     // 英文名
  keywords?: string;    // 命令面板搜索关键词
  icon?: string;        // 内置图标名
  hotkey?: string;      // 仅提示显示，如 'Mod-Shift-K'
  palette?: boolean;    // false 不在命令面板出现
  mutating?: boolean;   // 是否修改文档；只读模式下 mutating !== false 的命令会被阻止（不传默认阻止）
  run(api, payload?) {}
}
```

内置可用图标名：
`undo redo live source reading bold italic strike highlight code link wikilink bulletList orderedList task quote callout table math mermaid hr search command focus typewriter outline ai h1 h2 heading paragraph save slash settings close send copy plus image file download attach quote2`

## 斜杠命令对象

```ts
{
  id: string;
  label: string;
  labelEn?: string;
  description?: string;
  icon?: string;
  keywords?: string;
  template?: string; // ${cursor} 表示插入后光标位置
  run?(api): void;   // 与 template 二选一；选择时先删除 /xxx 再执行
}
```

## 工具栏项

```ts
{ type: 'button' | 'separator' | 'spacer' | 'mode', command?: string, label?: string, icon?: string }
```

## 直接访问 CodeMirror

```js
const view = editor.cmView; // EditorView | null
```

## 完整示例：日期命令 + 自定义 markdown-it 表情

```js
editor.registerPlugin({
  name: 'date-and-emoji',
  install(ctx) {
    ctx.registerCommand({
      id: 'my.today',
      label: '插入今日日期',
      icon: 'typewriter',
      run(api) {
        const d = new Date();
        const text = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        api.insertText(text);
      },
    });
    ctx.registerSlashCommand({ id: 'today', label: '今日日期', template: '${cursor}', run: (api) => api.executeCommand('my.today') });
    ctx.addMarkdownPlugin((md) => {
      md.inline.ruler.before('link', 'smile', (state, silent) => {
        if (!state.src.startsWith('::spark::', state.pos)) return false;
        if (!silent) {
          const token = state.push('html_inline', '', 0);
          token.content = '😄';
        }
        state.pos += 9;
        return true;
      });
    });
  },
});
```

注意：`template` 与 `run` 同时提供时优先 `template`；如果选择 `run`，库会先删除 `/query` 区域再把光标定位到触发位置后调用 `run(api)`。
