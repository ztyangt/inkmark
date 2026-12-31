---
description: '安装 inkmark-editor，并在原生 HTML、Vue 3、React 等项目中快速接入 InkMark 编辑器。'
---

# 快速上手

## 安装

```bash
npm install inkmark-editor
```

`inkmark-editor` 是一个纯 ESM 包，内置完整样式（Shadow DOM 内联 CSS），无需额外引入 CSS 文件即可运行。如需单独复用主题变量，也可以：

```js
import 'inkmark-editor/themes.css';
```

除主入口外，包还提供两个子路径入口：

- `inkmark-editor/reader`：纯展示阅读器（不含 CodeMirror，适合文章页 / 预览按需加载），见 [纯展示阅读器 Reader](/guide/reader)；
- `inkmark-editor/renderer`：仅需 Markdown → HTML 时使用的渲染器入口，见 [渲染器与工具函数](/api/renderer)。

## 在原生 HTML 中使用

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <style>
      body { margin: 0; padding: 24px; background: #f8fafc; }
      ink-mark { --ink-height: 640px; }
    </style>
  </head>
  <body>
    <ink-mark id="editor" theme="ink-theme-default"></ink-mark>

    <script type="module">
      import 'inkmark-editor';

      const editor = document.querySelector('#editor');
      editor.value = `# Hello InkMark

开始写作吧！输入 \`/\` 唤起斜杠命令，按 **Ctrl/⌘ + P** 打开命令面板。`;

      editor.on('change', ({ value }) => {
        console.log('内容变化：', value.length);
      });
      editor.on('save', ({ value }) => {
        localStorage.setItem('ink-mark-draft', value);
      });
    </script>
  </body>
</html>
```

## 在框架中使用

### Vue 3

```vue
<script setup lang="ts">
import 'inkmark-editor';
import type { InkMarkElement } from 'inkmark-editor';
import { ref, onMounted } from 'vue';

const editorRef = ref<InkMarkElement>();
const markdown = ref('# Hello Vue');

onMounted(() => {
  const el = editorRef.value!;
  el.value = markdown.value;
  el.addEventListener('ink:change', (e) => {
    markdown.value = (e as CustomEvent<{ value: string }>).detail.value;
  });
});
</script>

<template>
  <ink-mark ref="editorRef" theme="ink-theme-default" />
</template>
```

> 因为 `value` 是 DOM 属性而非特性（attribute）绑定的常规字符串，推荐通过 `el.value = ...` 初始化，并用 `ink:change` 事件同步。注意框架模板里写 `:value="markdown"` 可能只会设置 attribute，大型文本请使用 JS 属性赋值。

### React

```tsx
import 'inkmark-editor';
import { useEffect, useRef } from 'react';

export function App() {
  const ref = useRef<any>(null);
  useEffect(() => {
    const el = ref.current;
    el.configure({
      aiConfig: { baseURL: 'https://api.openai.com/v1', apiKey: 'sk-...' },
    });
  }, []);
  return <ink-mark ref={ref} theme="ink-theme-default" style={{ ['--ink-height' as any]: '600px' }} />;
}
```

TypeScript 如需 JSX 类型提示，可在 `.d.ts` 中声明：

```ts
declare namespace JSX {
  interface IntrinsicElements {
    'ink-mark': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
      theme?: string;
      mode?: string;
    };
  }
}
```

### Svelte / Angular / 其他

直接将 `<ink-mark>` 放入模板，通过 `element.configure()`、`element.setTheme()`、`element.setMode()` 等命令式 API 控制。

## 三种视图模式

```js
editor.setMode('live');    // 所见即所得（实时预览）
editor.setMode('source');  // Markdown 源码
editor.setMode('reading'); // 阅读渲染
```

- `live`：基于 CodeMirror 6 装饰把 Markdown 实时排版；光标进入语法范围时显示源码。
- `source`：纯 Markdown 源码编辑，带语法高亮与行号（可选）。
- `reading`：用 markdown-it 渲染为 HTML，支持 KaTeX、Mermaid、代码高亮、标注、脚注、双链与嵌入。

## 下一步

- 打开 <a href="../playground/" target="_blank" rel="noopener noreferrer">在线体验 Playground</a> 直接在浏览器里试用全部功能
- 查看 [功能总览](/guide/features) 了解全部能力
- 查看 [配置选项](/guide/configuration) 定制工具栏、主题、AI 等
- 查看 [主题系统](/guide/themes) 自定义自己的主题
- 查看 [插件与扩展](/guide/plugins) 注册自定义命令
- 查看 [内置命令参考](/guide/commands) 与 [快捷键](/guide/shortcuts) 快速查阅命令 id 与按键
- 查看 [纯展示阅读器 Reader](/guide/reader) 在文章页中按需渲染 Markdown
- 查看 [API 总览](/api/) 了解全部导出与自定义元素
