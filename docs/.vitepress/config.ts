import { defineConfig } from 'vitepress';
import { fileURLToPath, URL } from 'node:url';
import { codeInspectorPlugin } from 'code-inspector-plugin';

// GitHub Pages 项目站点部署在 /<repo>/ 下时通过环境变量覆盖（本地默认 '/'）
const rawBase = process.env.DOCS_BASE || '/';
const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

export default defineConfig({
  lang: 'zh-CN',
  title: 'InkMark',
  description: 'inkmark-editor — 基于标准 Markdown 扩展的可嵌入编辑器（TypeScript + CodeMirror 6 + Web Components）',
  base,
  cleanUrls: true,
  lastUpdated: true,
  head: [
    ['meta', { name: 'theme-color', content: '#0b0d14' }],
    ['meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['link', { rel: 'alternate icon', type: 'image/x-icon', href: `${base}favicon.ico` }],
    ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: `${base}apple-touch-icon.png` }],
  ],
  // 首页 Hero 预览与 Playground 页面直接挂载源码中的 InkMark（仅客户端动态导入，SSR 安全）
  vite: {
    plugins: [
      // 开发环境代码定位插件：点击页面元素复制源码路径（文件:行:列）
      codeInspectorPlugin({
        bundler: 'vite',
        lang: 'zh',
        // 显示页面右侧功能开关，开启后直接点击元素即可复制源码路径
        showSwitch: true,
        // 关闭「打开编辑器」模式，仅启用「复制路径」模式
        behavior: {
          locate: false,
          copy: true, // 默认复制格式 {file}:{line}:{column}，也可传字符串模板
          defaultAction: 'copy',
        },
      }),
    ],
    resolve: {
      alias: {
        'inkmark-editor': fileURLToPath(new URL('../../src/index.ts', import.meta.url)),
      },
    },
  },
  vue: {
    template: {
      compilerOptions: {
        isCustomElement: (tag) => tag.startsWith('ink-'),
      },
    },
  },
  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'InkMark',
    nav: [
      { text: '首页', link: '/' },
      { text: '指南', link: '/guide/getting-started', activeMatch: '/guide/' },
      { text: '功能', link: '/guide/features', activeMatch: '/guide/features' },
      { text: '主题', link: '/guide/themes', activeMatch: '/guide/themes' },
      { text: 'API', link: '/api/', activeMatch: '/api/' },
      {
        text: '在线体验',
        link: '/playground/',
        target: '_blank',
        rel: 'noopener noreferrer',
        activeMatch: '/playground/',
      },
    ],
    sidebar: {
      '/guide/': [
        {
          text: '开始',
          items: [
            { text: '快速上手', link: '/guide/getting-started' },
            { text: '功能总览', link: '/guide/features' },
            { text: '配置选项与事件', link: '/guide/configuration' },
          ],
        },
        {
          text: '深入使用',
          items: [
            { text: 'Markdown 语法与实时预览', link: '/guide/markdown' },
            { text: '主题系统与自定义 CSS', link: '/guide/themes' },
            { text: '纯展示阅读器 Reader', link: '/guide/reader' },
            { text: 'AI 助手', link: '/guide/ai' },
            { text: '插件与扩展开发', link: '/guide/plugins' },
            { text: '快捷键与斜杠命令', link: '/guide/shortcuts' },
            { text: '内置命令参考', link: '/guide/commands' },
            { text: '性能与架构', link: '/guide/performance' },
          ],
        },
        {
          text: 'AI 辅助',
          items: [{ text: '内置 Skill 使用指南', link: '/guide/skill' }],
        },
      ],
      '/api/': [
        {
          text: 'API 参考',
          items: [
            { text: '总览', link: '/api/' },
            { text: 'InkMarkElement 元素', link: '/api/element' },
            { text: 'InkMarkEditor 控制器', link: '/api/editor' },
            { text: '渲染器与工具函数', link: '/api/renderer' },
            { text: '纯展示阅读器（Reader）', link: '/api/reader' },
            { text: '类型定义', link: '/api/types' },
          ],
        },
      ],
      '/playground/': [
        {
          text: '在线体验',
          items: [
            {
              text: 'Playground 示例',
              link: '/playground/',
              target: '_blank',
              rel: 'noopener noreferrer',
            },
          ],
        },
      ],
    },
    socialLinks: [{ icon: 'github', link: 'https://github.com/ztyangt/inkmark' }],
    footer: {
      message: '基于 MIT 许可证发布',
      copyright: 'Copyright © 2026 ztyangt',
    },
    outline: { level: [2, 3], label: '本页目录' },
    docFooter: { prev: '上一页', next: '下一页' },
    search: { provider: 'local' },
  },
});
