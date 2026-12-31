---
description: '使用 InkMark 插件系统注册命令、斜杠命令、工具栏按钮、样式、markdown-it 插件、自定义内容块与页脚内容。'
---

# 插件与扩展开发

InkMark 提供轻量的插件系统，允许在不修改核心代码的情况下注册命令、斜杠命令、工具栏按钮、自定义内容块、样式、markdown-it 插件、页脚自定义内容并监听事件。所有注册都会返回清理函数；`registerPlugin` 返回整体卸载函数。

## 快速示例

```js
const dispose = editor.registerPlugin({
  name: 'word-counter-plugin',
  install(ctx) {
    // 1. 注册普通命令（命令面板/工具栏/executeCommand 可用）
    ctx.registerCommand({
      id: 'demo.hello',
      label: '插入问候语',
      icon: 'ai',
      keywords: 'hello 问候',
      run(api) {
        api.insertText('你好，InkMark！');
      },
    });

    // 2. 注册斜杠命令
    ctx.registerSlashCommand({
      id: 'signature',
      label: '插入署名',
      description: '在文末插入署名',
      icon: 'paragraph',
      keywords: 'signature 署名',
      template: '\n\n---\n\n*—— ${cursor}署名*\n',
    });

    // 3. 追加工具栏按钮
    ctx.addToolbarItem({ type: 'button', command: 'demo.hello', label: '问候语', icon: 'ai' });

    // 4. 注入样式到 Shadow DOM
    ctx.addStyle('.ink-root { --ink-primary: #0f7ba8; }');

    // 5. 扩展 markdown-it（影响阅读模式）
    ctx.addMarkdownPlugin((md) => {
      md.inline.ruler.before('link', 'my_emoji', (state, silent) => {
        if (!state.src.startsWith(':smile:', state.pos)) return false;
        if (!silent) {
          const token = state.push('html_inline', '', 0);
          token.content = '😄';
        }
        state.pos += 7;
        return true;
      });
    });

    // 6. 注册页脚自定义内容（align: left/right，order 控制排序）
    ctx.registerFooterItem({
      id: 'demo.footer.chars',
      align: 'right',
      order: 900,
      render: ({ editor }) => {
        const span = document.createElement('span');
        span.className = 'my-footer-chars';
        span.textContent = `${editor.getValue().length} 字符`;
        return span;
      },
    });

    // 7. 监听事件
    const off = ctx.on('change', ({ value }) => {
      console.log('字符数：', value.length);
    });

    // install 可以返回清理函数
    return () => off();
  },
});

// 卸载全部注册
dispose();
```

## 插件上下文 `InkMarkPluginContext`

| 成员 | 说明 |
|---|---|
| `editor` | 编辑器 API（`InkMarkEditor`，实现 `InkMarkEditorApi`） |
| `registerCommand(command)` | 注册命令，返回取消函数 |
| `registerSlashCommand(command)` | 注册斜杠命令，返回取消函数 |
| `addToolbarItem(item, after?)` | 向工具栏追加按钮/分隔符，可放到某个命令之后，返回取消函数 |
| `addStyle(css, target?)` | 注入样式到主 Shadow DOM 与全部子组件 Shadow DOM（可用 `target` 限定界面块：`all/root/toolbar/outline/outline-rail/statusbar/search/command-palette/ai/slash/pickers/context-menu`，可给自定义页脚项写样式），返回取消函数 |
| `registerFooterItem(item)` | 注册页脚自定义内容项 `InkMarkFooterItem`（`id`、`align?: 'left' \| 'right'`、`order?`、`render(ctx)` 返回字符串或 `HTMLElement`），返回取消函数 |
| `addMarkdownPlugin(plugin)` | 为**当前编辑器实例**的阅读模式渲染器注册 markdown-it 插件（按实例隔离，不影响其他编辑器），返回取消函数，卸载后立即移除 |
| `registerCustomBlock(block)` | 注册自定义内容块（实时预览块级 Widget + 阅读模式渲染 + DOMPurify 清洗放行 + 块操作集成），返回取消函数，详见[自定义内容块](#自定义内容块-registercustomblock) |
| `on(type, handler)` | 监听事件，返回取消函数 |
| `host` | 宿主元素 `<ink-mark>` |

## 页脚对象 `InkMarkFooterItem`

```ts
interface InkMarkFooterItem {
  id: string;
  align?: 'left' | 'right'; // 默认 left
  order?: number;           // 越小越靠前；默认排在对应侧内置项之后
  render: (ctx: { editor: InkMarkEditorApi; locale: InkMarkLocale }) =>
    string | HTMLElement | null | undefined;
}
```

页脚内置内容可通过 `footer` / `footerItems` 配置；自定义内容通过插件 `ctx.registerFooterItem()` 或 `el.registerFooterItem()` 注册，卸载插件或调用返回的取消函数即移除。`ctx.addStyle()` 注入的样式在页脚 Shadow DOM 中同样生效。

## 命令对象 `InkMarkCommand`

```ts
interface InkMarkCommand {
  id: string;                 // 唯一 id，建议带命名空间，如 demo.hello
  label: string;              // 中文名称
  labelEn?: string;           // 英文名称
  keywords?: string;          // 命令面板模糊搜索关键词
  icon?: string;              // 内置图标名，见 src/ui/icons.ts
  hotkey?: string;            // 仅用于提示显示，如 'Mod-Shift-K'
  palette?: boolean;          // false 时不在命令面板显示
  mutating?: boolean;         // 是否修改文档；只读模式下会阻止 mutating !== false 的命令
  run(editor, payload?): void | Promise<void>;
}
```

> 只读模式（`readonly: true`）下，内置命令已自动标注 `mutating`；插件/自定义命令未声明时**默认按会修改文档处理**（保守拦截）。纯界面或只读类命令请显式设置 `mutating: false` 才能在只读模式下执行。

可用内置图标名：`undo`、`redo`、`live`、`source`、`reading`、`bold`、`italic`、`strike`、`highlight`、`code`、`link`、`wikilink`、`bulletList`、`orderedList`、`task`、`quote`、`callout`、`table`、`math`、`mermaid`、`hr`、`search`、`command`、`focus`、`typewriter`、`outline`、`ai`、`h1`、`h2`、`heading`、`paragraph`、`save`、`slash`、`settings`、`close`、`send`、`copy`、`plus`、`image`、`file`、`download`、`attach`、`chat`、`thinking`、`tool`。

## 斜杠命令对象 `InkMarkSlashCommand`

```ts
interface InkMarkSlashCommand {
  id: string;
  label: string;
  labelEn?: string;
  description?: string;
  icon?: string;
  keywords?: string;
  /** 模板字符串：${cursor} 表示插入后的光标位置 */
  template?: string;
  /** 或者自定义行为（与 template 二选一） */
  run?: (editor) => void;
}
```

斜杠命令在行首或空白后输入 `/` 触发，继续输入可过滤（匹配 id / label / labelEn / keywords），支持上下键、Enter/Tab 执行、Esc 关闭。**在代码块、行内代码、URL 中不会触发。**

## 工具栏扩展项

```ts
interface InkMarkToolbarItem {
  type: 'button' | 'separator' | 'mode' | 'spacer';
  command?: string;  // type=button 时点击执行该命令
  label?: string;
  icon?: string;
}
```

若 `addToolbarItem` 传入 `after`（某个命令 id），按钮会插入到自定义工具栏区域的对应位置之后；否则追加在末尾。

## 自定义内容块 `registerCustomBlock`

插件可以注册一种**自定义 Markdown 内容块**，由核心统一接入实时预览（块级 Widget、光标进入恢复源码、块手柄/拖拽/块菜单）、阅读模式（markdown-it block rule + DOMPurify 清洗放行）以及大文档分块渲染。

```js
const dispose = editor.registerPlugin({
  name: 'card-block',
  install(ctx) {
    // 样式注入主 Shadow DOM（阅读模式与实时预览共用）
    ctx.addStyle(`
      .ink-custom-block[data-custom-block="card"] .demo-card {
        padding: 12px 14px;
        border-radius: var(--ink-block-radius, 6px);
        background: var(--ink-bg-subtle, rgba(15, 23, 42, 0.045));
      }
    `);

    // 像普通插件一样提供插入入口
    ctx.registerSlashCommand({
      id: 'card',
      label: '卡片块',
      labelEn: 'Card block',
      template: ':::card 标题\n正文 ${cursor}\n:::',
    });

    ctx.registerCustomBlock({
      name: 'card',
      label: '卡片块',
      // 行匹配：只在顶层且不在 frontmatter / 围栏代码块内调用
      match: (line) => line.startsWith(':::card '),
      // 返回结束行索引（0 开始、闭区间）；未找到闭合标记返回 -1 放弃匹配
      endLine: (start, lines) => {
        for (let i = start + 1; i < lines.length; i++) {
          if (lines[i].trim() === ':::') return i;
        }
        return -1;
      },
      // 阅读模式需要保留的自定义标签 / 属性（DOMPurify 仍会剥离 onclick、script 等危险内容）
      allowedTags: ['demo-card'],
      allowedAttributes: ['variant'],

      // 实时预览：返回 HTMLElement 或 HTML 字符串
      render(block) {
        const title = block.lines[0].replace(/^:::card\s*/, '');
        const body = block.lines.slice(1, -1).join('\n'); // 最后一行是闭合 :::
        const root = document.createElement('div');
        root.className = 'demo-card';

        const heading = document.createElement('strong');
        heading.textContent = title;
        const content = document.createElement('pre');
        content.textContent = body;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '追加一行';
        button.addEventListener('click', () => {
          const next = body ? `${body}\n追加内容` : '追加内容';
          block.update(`:::card ${title}\n${next}\n:::`); // 写回源码并保持撤销历史
        });
        root.append(heading, content, button);
        return root;
      },

      // 阅读模式：返回 HTML 字符串（也支持 HTMLElement）；优先于 render
      renderReading(block) {
        const escape = (value) =>
          value.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
        const title = block.lines[0].replace(/^:::card\s*/, '');
        const body = block.lines.slice(1, -1).join('\n');
        return `<demo-card variant="info"><h4>${escape(title)}</h4><p>${escape(body)}</p></demo-card>`;
      },

      // 实时预览 Widget 从 DOM 移除时调用（插件卸载、块被删除、光标进入切换为源码等）
      destroy(element) {
        // 清理定时器 / 手动绑定的事件等
      },
    });
  },
});

// 卸载插件后：实时预览与阅读模式恢复为普通 Markdown、样式与清洗放行一并移除
dispose();
```

### 定义 `InkMarkCustomBlockDefinition`

| 字段 | 类型 | 说明 |
|---|---|---|
| `name` | `string` | 唯一名称，必须匹配 `/^[a-z][a-z0-9_-]*$/`；重复注册会被忽略并告警 |
| `label` | `string?` | 可选显示名（文档 / 调试用） |
| `match(line, context)` | `(line, ctx) => boolean` | 行匹配器；`ctx` 含 `lineIndex`（0 开始）、`lineNumber`（1 开始）、`lines`（文档全部行）、`isFirstLine`。匹配顺序为注册顺序，首个命中生效；不会在 frontmatter 与围栏代码块内部调用 |
| `endLine(startLine, lines)` | `(start, lines) => number` | 可选，默认单行。返回块结束行索引（0 开始、闭区间）；返回 `-1` 放弃匹配（如缺少闭合标记），该行继续按普通 Markdown 解析 |
| `cursorSensitive` | `boolean?` | 默认 `true`：光标进入块范围时显示 Markdown 源码，移出后恢复渲染；`false` 时始终显示渲染结果（类似表格） |
| `render(ctx)` | `(ctx) => HTMLElement \| string \| null` | 实时预览渲染；返回元素时插件可自行绑定事件，返回字符串时按 HTML 插入。未提供 `renderReading` 时也作为阅读模式回退 |
| `renderReading(ctx)` | `(ctx) => string \| HTMLElement \| null` | 阅读模式渲染，优先于 `render`；返回 HTML 字符串（或会被序列化为 `outerHTML` 的 `HTMLElement`） |
| `allowedTags` | `string[]?` | 阅读模式额外放行的自定义标签（DOMPurify `ADD_TAGS`），例如 `['demo-card']`；`script` / `iframe` / `form` 等仍被禁止 |
| `allowedAttributes` | `string[]?` | 阅读模式额外放行的属性（DOMPurify `ADD_ATTR`），例如 `['variant']`；`onclick` 等事件属性仍会被剥离 |
| `destroy(element)` | `(element) => void` | 实时预览 Widget 移除时调用；参数是 `render` 实际返回的元素（字符串渲染时为外层包裹元素） |

- 至少提供 `render` 或 `renderReading` 之一；否则注册失败并告警。
- 实时预览会在外层包一个 `<div class="ink-custom-block" data-custom-block="<name>">`，阅读模式同样使用该包裹层；可据此编写 CSS（如 `.ink-custom-block[data-custom-block="card"]`）。
- 实时预览会阻止自定义块内部事件（`mousedown / pointerdown / click / keydown / contextmenu`）冒泡到 CodeMirror 与编辑器全局快捷键，请把事件监听绑定在 `render` 返回的元素或其子元素上；阅读模式返回静态 HTML 时，可在 `install(ctx)` 中监听 `ctx.host.shadowRoot` 上的事件委托（记得在插件清理函数中移除）。
- 自定义块仅匹配顶层行（不解析列表 / 引用内部的自定义块）；含空行、标题等复杂内容的多行块会完整用于块手柄、拖拽、上移/下移、复制、删除与选中块。

### 渲染上下文 `InkMarkCustomBlockRenderContext`

| 字段 | 说明 |
|---|---|
| `name` / `source` / `lines` | 块名称、整块 Markdown 源码、源码按行拆分结果 |
| `body` | 首行之外的全部行（`source.split('\n').slice(1).join('\n')`，含插件自己的闭合标记行；单行块为空字符串） |
| `from` / `to` | 块在当前文档中的起止偏移（`to` 不含）；大文档阅读模式分块渲染时仍为全文偏移 |
| `line` / `endLine` | 块起始 / 结束行索引（0 开始，闭区间） |
| `mode` / `locale` / `readOnly` | 当前模式（`'live' \| 'reading'`）、界面语言、只读状态 |
| `editor` | 编辑器 API，可调用 `getValue()` / `executeCommand()` 等；通过编辑器插件注册时始终提供，**纯展示阅读器中为 `undefined`** |
| `update(nextSource)` | 用新源码替换整块（保持 CodeMirror 撤销历史；只读模式忽略），实时预览与编辑器阅读模式同步更新；**纯展示阅读器中忽略** |
| `refresh()` | 请求重新渲染自定义块（实时预览重建 Widget + 编辑器阅读模式 / 纯展示阅读器重新渲染） |

> 自定义块注册在**编辑器实例**上；纯展示阅读器 `inkmark-editor/reader` 没有插件 `install(ctx)` 流程，但可在 `createReader(container, { customBlocks: [def] })` / `configure({ customBlocks })` 中传入同一份 `InkMarkCustomBlockDefinition` 定义来识别并渲染自定义块语法（详见 [纯展示阅读器 · 自定义内容块](/guide/reader#自定义内容块)）。自定义块内容不会进入大纲 / `[TOC]`。

## 扩展 markdown-it

阅读模式使用 markdown-it，插件在 `addMarkdownPlugin` 中拿到实例：

```js
ctx.addMarkdownPlugin((md) => {
  // 添加自定义渲染规则 / 容器 / 行内语法
  md.renderer.rules.my_token = (tokens, idx) => `<span class="my">${md.utils.escapeHtml(tokens[idx].content)}</span>`;
});
```

> 阅读模式的普通行内 / 块级语法扩展可用 `addMarkdownPlugin()`；如果同时需要**实时预览 + 阅读模式 + 清洗放行**的自定义内容块，优先使用 `registerCustomBlock()`。更底层的自定义装饰仍可通过直接操作 CodeMirror 扩展（`editor.cmView` + `StateField` / `ViewPlugin`）实现。

## 直接访问底层能力

```js
const view = editor.cmView; // CodeMirror EditorView | null
// 例如读取编辑器状态
console.log(view.state.doc.toString());
// 派发事务（请确保使用单事务以保持撤销历史正常）
view.dispatch({ changes: { from: 0, insert: '前缀' } });
```

## 完整插件示例：自定义主题切换命令

```js
editor.registerPlugin({
  name: 'theme-cycler',
  install(ctx) {
    const themes = ['ink-theme-default', 'my-dark', 'my-paper']; // 自定义主题需自行定义同名 CSS 类
    ctx.registerCommand({
      id: 'plugin.cycleTheme',
      label: '循环切换主题',
      icon: 'settings',
      run(api) {
        const current = api.getTheme();
        const next = themes[(themes.indexOf(current) + 1) % themes.length];
        api.setTheme(next);
      },
    });
  },
});
```
