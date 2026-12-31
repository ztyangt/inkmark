---
description: '使用 inkmark-editor 包内置的 AI Skill（skills/ink-mark）让 AI 工具准确生成主题、配置与插件代码。'
---

# 内置 Skill 使用指南

InkMark 在 npm 包的 `skills/ink-mark/` 目录内置了一套 **AI Skill**（SKILL.md + references），用于让 Claude Code、OpenCode、Cursor 等支持 Skills/规则文件的 AI 工具准确理解 InkMark 的配置、主题变量、媒体上传、命令、插件 API、AI 设置与纯展示阅读器，从而一次性生成可直接使用的自定义主题、编辑器配置、插件或上传代码。它与文档站 [API 参考](/api/) 使用同一套真实导出与类型约定。

## 文件位置

```
skills/ink-mark/
├── SKILL.md                       # 主技能说明（含触发条件与工作流程）
└── references/
    ├── css-variables.md           # 自定义样式 API（addStyle/customCss/::part()）与按界面块分组的全部 CSS 变量
    ├── themes.md                  # 默认主题与自定义主题配方
    ├── configuration.md           # 全部配置选项、HTML 属性、事件
    ├── commands.md                # 内置命令 id、斜杠命令、快捷键
    ├── plugins.md                 # 插件/命令/斜杠命令/markdown-it 扩展写法
    ├── reader.md                  # 纯展示阅读器（inkmark-editor/reader）配置、大纲定制与样式变量
    └── ai-config.md               # AI 配置、Provider 示例、事件
```

> 仓库内另有一份**开发向**技能 `.agents/skills/ink-mark-dev/SKILL.md`，记录本项目的目录结构、架构约定、构建与验证流程，仅用于开发 InkMark 本身，不随 npm 包发布。本页介绍的是随包分发的**用户向**技能 `skills/ink-mark/`，两者不要混淆或互相合并。

## 安装到 AI 工具

**方式一：从 node_modules 复制（推荐）**

项目安装 `inkmark-editor` 后：

```bash
mkdir -p .claude/skills        # Claude Code / OpenCode / 其他兼容工具
cp -R node_modules/inkmark/skills/ink-mark .claude/skills/ink-mark
```

**方式二：直接指向仓库目录**

把本仓库的 `skills/ink-mark/` 复制到你所用工具的 skills 目录（如 `~/.agents/skills/`、`.cursor/rules/` 等），按工具要求放置即可。

**方式三：直接使用 SKILL.md 内容**

将 `skills/ink-mark/SKILL.md` 作为系统提示/规则文件粘贴，或把 `references/` 中的文件加入上下文。

## 可以怎么用

安装后可以直接对 AI 说：

- “用 InkMark 做一个深蓝渐变主题，主色 `#38bdf8`，卡片圆角 10px，代码配色用 Tokyo Night 风格”
- “给我生成一个 InkMark 配置：默认阅读模式、隐藏大纲、开启专注与打字机、只保留加粗/斜体/链接/标题工具栏，再接本地 Ollama 的 qwen2.5”
- “写一个 InkMark 插件：在命令面板注册「今日日期」命令，点击后在光标处插入 `YYYY-MM-DD`；再加一个 `/date` 斜杠命令”
- “把当前页面的 InkMark 编辑器改成双栏布局：左侧 240px 目录，右侧内容区限宽 720px，字体用霞鹜文楷”
- “给 InkMark 主题加一个 callout danger 红色 `#e5484d`，并把 `--ink-selection` 调成淡紫”
- “给图片 / 文件 / 视频接上各自的上传接口，返回 OSS 链接并在对话框里显示上传进度”
- “用 `inkmark-editor/reader` 做一个纯展示文档页，右侧带实时联动大纲和自定义内容块”

AI 会按照 Skill 中的流程：

1. 先确认要改的是 **主题（CSS 变量/class）**、**配置（configure/属性）**、**媒体上传**、**插件/功能代码** 还是 **纯展示阅读器**；
2. 只使用 `references/` 中校验过的变量名、配置项、命令 id 与 API；
3. 输出可直接复制运行的 HTML / CSS / JS / TS 代码，避免编造不存在的选项或变量；
4. 涉及自定义主题时，强调顶层 `theme` class 与每个主题独立作用域，避免覆盖其他主题。

## Skill 维护约定

- `SKILL.md` 与 `references/` 必须与 `src/config/defaults.ts`、`src/types.ts`、`src/styles/themes.css`、`src/editor/commands.ts` 保持同步；
- 新增配置项、CSS 变量、命令或插件能力时，同步更新对应 reference 文件；
- 文档站 `docs/`（尤其 `docs/api/` 的 Element / Editor / Renderer / Reader / Types）与用户向 `skills/ink-mark/` 保持同一套术语与 API 说明，改动对外能力时两者一并更新；`npm run check:docs` 会校验文档中的导入符号真实存在；
- Skill 随 npm 包发布（`package.json` 的 `files` 已包含 `skills`）。
