# InkMark 主题：默认主题与自定义主题

## 设计原则

- InkMark **仅内置一套默认主题**：`ink-theme-default`（清爽浅色 · 蓝色强调）。
- **不再内置浅色 / 深色 / 护眼 / 海蓝等其他主题**。其他主题请按用户需求自定义：传入任意顶层主题类名，并在全局 CSS 中定义同名 class 的 `--ink-*` 变量即可。
- 每个主题 class 的变量彼此独立；`setTheme()` 只移除旧 class、添加新 class，切换立即生效，不需要重建编辑器。
- 只覆盖需要的变量，未覆盖的变量会使用组件内置 fallback 值（已统一为默认主题色值）。
- 除明确指定颜色的内容（标注类型色、彩色高亮、文件类型图标、语法高亮）外，编辑器内其余主题色均跟随 `--ink-*` 变量（按钮前景色 `--ink-on-primary`、阴影 `--ink-shadow`、遮罩 `--ink-backdrop`、语义色 `--ink-danger` 等）。

## 默认主题

- 类名：`ink-theme-default`（也是 `DEFAULT_OPTIONS.theme` 的默认值）
- 风格：清爽浅色（浅色背景 + 蓝色主色强调，完整令牌见 `src/styles/themes.css` 的 `.ink-theme-default`）

```html
<ink-mark theme="ink-theme-default"></ink-mark>
```

不传 `theme` 时默认即为此主题。

## 自定义主题：标准写法

```html
<ink-mark id="editor" theme="my-night"></ink-mark>
```

```css
/* 页面全局 CSS（只需与 theme 传入的类名一致） */
.my-night {
  color-scheme: dark;
  --ink-bg: #15171c;
  --ink-bg-elevated: #1c1f26;
  --ink-bg-subtle: rgba(255, 255, 255, 0.07);
  --ink-text: #e6e8ee;
  --ink-text-secondary: #b1b7c4;
  --ink-text-muted: #7d8594;
  --ink-border: rgba(255, 255, 255, 0.12);
  --ink-border-strong: rgba(255, 255, 255, 0.24);
  --ink-primary: #7aa2ff;
  --ink-primary-hover: #96b5ff;
  --ink-primary-soft: rgba(122, 162, 255, 0.16);
  --ink-on-primary: #0b1220;
  --ink-selection: rgba(122, 162, 255, 0.28);
  --ink-active-line: rgba(255, 255, 255, 0.035);
  --ink-code-bg: #1e222b;
  --ink-code-text: #d7dce8;
  --ink-inline-code-bg: rgba(255, 255, 255, 0.1);
  --ink-inline-code-text: #ff9e9e;
  --ink-quote-bg: rgba(122, 162, 255, 0.08);
  --ink-quote-border: #7aa2ff;
  --ink-mark-bg: rgba(224, 176, 74, 0.32);
  --ink-table-header-bg: #1f232c;
  --ink-table-border: rgba(255, 255, 255, 0.14);
  --ink-toolbar-bg: #191c22;
  --ink-panel-bg: #181b21;
  --ink-shadow: 0 12px 36px rgba(0, 0, 0, 0.45);
  --ink-callout-note: #7aa2ff;
  --ink-callout-tip: #4fd1c5;
  --ink-callout-success: #4cc26b;
  --ink-callout-warning: #e0b04a;
  --ink-callout-danger: #f06a6a;
  --ink-callout-quote: #9aa3b2;
  --ink-syn-keyword: #ff7b92;
  --ink-syn-string: #9ece6a;
  --ink-syn-comment: #6b7280;
  --ink-syn-number: #ff9e64;
  --ink-syn-type: #7dcfff;
  --ink-syn-function: #bb9af7;
  --ink-syn-property: #7aa2f7;
  --ink-syn-tag: #f7768e;
  --ink-syn-operator: #89ddff;
  --ink-syn-meta: #7d8594;
  --ink-syn-heading: #e6e8ee;
  --ink-syn-link: #7dcfff;
}
```

```js
const editor = document.querySelector('#editor');
editor.setTheme('my-night');
// 或者通过 configure
editor.configure({ theme: 'my-night' });
```

> `theme` 类名会同时加到 `<ink-mark>` 宿主元素与内部根容器 `.ink-root`。写在页面全局 CSS 的 `.my-night` 会命中宿主，变量继承进入 Shadow DOM，因此**无需 `::part` 或 `!important`**。

## 样式的三种注入方式

| 方式 | 作用范围 | 适用 |
|---|---|---|
| 全局 CSS 中的主题 class | 作用于 `<ink-mark>` 宿主，CSS 变量继承进所有 Shadow DOM | 换肤 / 覆盖 `--ink-*` 变量（推荐） |
| `editor.configure({ customCss })` | 主 Shadow DOM + 全部子组件 Shadow DOM | 随配置下发的静态结构样式覆盖 |
| `editor.addStyle(css, target?)` | 默认全部界面块，可用 `target` 限定到单个块，返回取消函数 | 运行时动态样式、按界面块精确覆盖内部结构 |

```js
// 运行时按界面块追加样式（返回取消函数）
const off = editor.addStyle(`
  .toolbar-btn { width: 34px; height: 34px; }
`, 'toolbar');
// 取消
off();
```

`target` 可用值：`'all'`（默认）、`'root'`、`'toolbar'`、`'outline'`、`'outline-rail'`、`'statusbar'`、`'search'`、`'command-palette'`、`'ai'`、`'slash'`、`'pickers'`、`'context-menu'`。完整的按块 CSS 变量与 `::part()` 列表见 `references/css-variables.md`。

## 通过 `customCss` 定义主题（不修改页面 CSS）

如果样式需要随组件一起配置，也可以：

```js
editor.configure({
  theme: 'my-sakura',
  customCss: `
    .my-sakura {
      --ink-bg: #fff7f9;
      --ink-bg-elevated: #ffffff;
      --ink-text: #3a2630;
      --ink-text-secondary: #6e4d5b;
      --ink-border: rgba(214, 85, 124, 0.2);
      --ink-primary: #d6557c;
      --ink-primary-soft: rgba(214, 85, 124, 0.14);
      --ink-code-bg: #fdebf0;
      --ink-code-text: #4a2f3a;
      --ink-quote-bg: rgba(214, 85, 124, 0.07);
      --ink-quote-border: #d6557c;
      --ink-table-header-bg: #fdebf0;
      --ink-toolbar-bg: #fff0f4;
      --ink-panel-bg: #fff0f4;
    }
  `,
});
```

注意：通过 `customCss` 写在 Shadow DOM 内时，类名会命中 `.ink-root`（例如 `.my-sakura { ... }`），同样生效；`customCss` 也会注入全部子组件 Shadow DOM，因此可以直接写 `.toolbar`、`.outline-item`、`.statusbar` 等选择器定制各界面块。

## 完整自定义主题示例：暖纸手账

```css
.my-paper {
  --ink-bg: #fbf7ef;
  --ink-bg-elevated: #fffdf8;
  --ink-bg-subtle: rgba(120, 100, 70, 0.08);
  --ink-text: #2b2a26;
  --ink-text-secondary: #5c564e;
  --ink-text-muted: #8a8175;
  --ink-border: rgba(120, 100, 70, 0.2);
  --ink-border-strong: rgba(120, 100, 70, 0.36);
  --ink-primary: #8a5a2b;
  --ink-primary-hover: #744a22;
  --ink-primary-soft: rgba(138, 90, 43, 0.12);
  --ink-on-primary: #fffdf8;
  --ink-code-bg: #f3efe5;
  --ink-code-text: #3a332a;
  --ink-inline-code-bg: rgba(138, 90, 43, 0.1);
  --ink-inline-code-text: #a5482a;
  --ink-quote-bg: rgba(138, 90, 43, 0.06);
  --ink-quote-border: #a67c52;
  --ink-mark-bg: #ffeaa0;
  --ink-table-header-bg: #f3efe5;
  --ink-table-border: rgba(120, 100, 70, 0.24);
  --ink-toolbar-bg: #f6f3ea;
  --ink-panel-bg: #f6f3ea;
}
```

## 主题级样式与布局（不同主题不同布局）

主题不仅可以是颜色差异，也可以是**布局差异**。当前主题名会同步到 `<ink-mark>`、`.ink-root` 与所有子组件宿主的 `data-ink-theme` 属性（主题 class 同步在主宿主与 `.ink-root`）；`customCss` / `addStyle` 的样式会注入全部 Shadow DOM，因此可在同一个 `customCss` 中为每个主题写独立样式块：

```js
editor.configure({
  customCss: `
    .paper { --ink-bg: #fbf7ef; --ink-primary: #8a5a2b; }
    .compact { --ink-bg: #121820; --ink-text: #e8edf5; --ink-toolbar-bg: #141e28; }

    /* 紧凑主题：工具栏移到底部竖排、隐藏页脚与刻度 */
    :host([data-ink-theme="compact"]) .ink-main { flex-direction: column-reverse; }
    :host([data-ink-theme="compact"]) .toolbar { flex-direction: column; align-items: stretch; }
    :host([data-ink-theme="compact"]) .statusbar { display: none; }
    :host([data-ink-theme="compact"]) .outline-rail { display: none; }

    /* 杂志主题：大纲加宽、正文收窄、阅读区大留白 */
    :host([data-ink-theme="magazine"]) .ink-root { --ink-outline-width: 280px; --ink-content-width: 680px; }
    :host([data-ink-theme="magazine"]) .ink-reading-host { padding: 72px 0 128px; }
  `,
});
```

- 子组件内部（工具栏/大纲/刻度/页脚/弹层等）必须使用 `:host([data-ink-theme="主题名"]) .内部选择器`；主 Shadow DOM 也可以直接用 `.主题名 .ink-xxx`。
- 页面全局 CSS 用 `ink-mark.主题名::part(...)` 或 `ink-mark[data-ink-theme="主题名"]::part(...)`。
- `setTheme()` / `configure({ theme })` 只切换 class 与 `data-ink-theme`，CSS 自动切换布局，不重建编辑器。
- 需要同时切换功能性布局选项（如 `outlineMode`、`toolbar` 功能列表、`footer`）时，在应用层切主题时一并 `configure()`。

完整的每块选择器、CSS 变量与 `::part()` 列表见 `references/css-variables.md`。

## 多主题切换的组织方式

```js
const themes = {
  'ink-theme-default': '默认浅色',
  'my-night': '深色夜读',
  'my-paper': '暖纸手账',
  'my-sakura': '樱粉',
};

function switchTheme(name) {
  editor.setTheme(name);
}
```

CSS 中每个主题写成**独立规则块**，互不引用、互不覆盖：

```css
.my-night { --ink-bg: #15171c; --ink-text: #e6e8ee; /* ... */ }
.my-paper { --ink-bg: #fbf7ef; --ink-text: #2b2a26; /* ... */ }
.my-sakura { --ink-bg: #fff7f9; --ink-text: #3a2630; /* ... */ }
```

## 常用变量速查

- 背景/文字：`--ink-bg`、`--ink-bg-elevated`、`--ink-bg-subtle`、`--ink-text`、`--ink-text-secondary`、`--ink-text-muted`
- 边框/阴影：`--ink-border`、`--ink-border-strong`、`--ink-shadow`
- 主色：`--ink-primary`、`--ink-primary-hover`、`--ink-primary-soft`、`--ink-on-primary`
- 编辑器：`--ink-selection`、`--ink-active-line`、`--ink-search-match`、`--ink-search-match-active`
- 内容块：`--ink-code-bg`、`--ink-code-text`、`--ink-inline-code-bg`、`--ink-inline-code-text`、`--ink-quote-bg`、`--ink-quote-border`、`--ink-mark-bg`、`--ink-table-header-bg`、`--ink-table-border`
- 界面：`--ink-toolbar-bg`、`--ink-panel-bg`
- 标注：`--ink-callout-note`、`--ink-callout-tip`、`--ink-callout-success`、`--ink-callout-warning`、`--ink-callout-danger`、`--ink-callout-quote`
- 语法高亮：`--ink-syn-keyword`、`--ink-syn-string`、`--ink-syn-comment`、`--ink-syn-number`、`--ink-syn-type`、`--ink-syn-function`、`--ink-syn-property`、`--ink-syn-tag`、`--ink-syn-operator`、`--ink-syn-meta`、`--ink-syn-heading`、`--ink-syn-link`
- 字体/尺寸：`--ink-font-sans`、`--ink-font-mono`、`--ink-font-size`、`--ink-line-height`、`--ink-content-width`、`--ink-height`

完整列表见 `references/css-variables.md`。

## 切换事件

```js
editor.on('theme-change', ({ theme, previous }) => {
  console.log(previous, '→', theme);
});
```

## 禁止事项

- 不要声称 InkMark 内置了 `ink-theme-light`、`ink-theme-dark`、`ink-theme-sepia`、`ink-theme-ocean`、`ink-theme-forest` 等主题——这些已全部移除；它们只能作为用户自定义主题的名字，由用户自己提供对应 CSS。
- 不要修改 `src/styles/themes.css` 来添加主题；用户主题应写在用户自己的全局 CSS 或 `customCss` 中。
