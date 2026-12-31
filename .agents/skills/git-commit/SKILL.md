---
name: git-commit
description: InkMark（inkmark-editor）仓库 Git 提交规范。Use when writing a git commit message or preparing a commit in this repo — `git commit`, 起草提交信息、填写 commit message、staging 后组织提交. Triggers on commit, 提交, 提交信息, commit message, 提交规范.
---

# Git 提交规范（InkMark）

本规范统一 InkMark 仓库的提交信息格式与提交纪律，**每次提交 git 时都必须遵循**。

## 1. 提交信息结构

```
<type>(<scope>): <subject>

[<body>]

[<footer>]
```

## 2. type（必填）

| type       | 含义                                                              |
| ---------- | ----------------------------------------------------------------- |
| `feat`     | 新功能                                                            |
| `fix`      | 修复 Bug                                                          |
| `docs`     | 仅文档变更（含 Markdown 文档、注释、README、用户 skill）          |
| `style`    | 格式调整，不影响代码逻辑（CSS 排版、缩进、分号等）               |
| `refactor` | 重构，行为不变                                                    |
| `perf`     | 性能优化                                                          |
| `test`     | 增删或调整测试（Vitest 单测、tests/*.mjs 走查脚本）               |
| `build`    | 构建系统或依赖变更（vite/tsconfig/package.json/scripts）          |
| `ci`       | CI 配置变更（.github/workflows）                                  |
| `chore`    | 杂项（配置、工具、日常维护），不碰 src 与 test                    |
| `revert`   | 回滚某次提交                                                      |

**规则**：一次提交只对应一个 type；`fix` + `feat` 混在一起时拆成两个提交。

## 3. scope（可选）

本次改动涉及的模块/范围，小写，用 `-` 连接。取影响面最大的模块，不跨模块。常用 scope：

`editor`、`live-preview`、`ai`、`toolbar`、`outline`、`search`、`theme`、`reader`、`renderer`、`plugins`、`playground`、`home`、`docs`、`build`、`deps`、`package`、`tests`。

```
feat(ai): 增加多模型切换菜单
fix(editor): 修复标题块未加载时误显快捷按钮
docs(playground): 调整设置弹窗分类文案
build(deps): 升级 vite 到 8.5
```

## 4. subject（必填）

- 一行，≤ 50 字符
- 祈使句开头，动词在前（如 `增加`、`修复`、`重构`、`调整`），不用「新增了」「已经」
- 提交信息统一使用中文（type/scope 等英文标识除外），句末不加句号
- 只描述「做了什么」，「为什么」放 body

```
feat(ai): 增加多模型切换菜单
fix(editor): 修复停靠侧栏拖拽宽度被钳制
```

## 5. body（可选但推荐）

- 空一行后写，每行 ≤ 72 字符
- 说明「为什么这么改」与「改了什么影响面」
- 涉及公共 API、配置项、命令 id、CSS 变量、导出入口、文档站结构时，点明兼容性与同步更新的文档/技能

```
feat(ai): 增加多模型切换菜单

aiConfig.models 支持配置多个模型，弹窗标题栏展示切换按钮与菜单；
切换后立即生效并刷新当前会话的模型标识。未配置 models 时隐藏入口，
保持原有单模型行为不变。
```

## 6. footer（可选）

- 空一行后写
- 破坏性变更：`BREAKING CHANGE: <说明>`；scope 后加 `!`（如 `feat(api)!:`）也可
- 关联 issue：`Closes #123` / `Fixes #456`

## 7. 完整示例

```
feat(ai): 按区块可用性隐藏标题与摘要快捷入口

标题块与摘要区未加载时，AI 快捷按钮、右键菜单与命令面板不再展示对应
生成入口，并同步调整空状态提示文案，避免点击后写入不可见字段。
动态开启对应区块后入口自动恢复。

docs/guide/ai.md、docs/guide/features.md 与用户 skill 已同步。
```

```
fix(editor): 修复停靠侧栏拖拽宽度被钳制在最小值

停靠态改用根容器宽度计算宽度上限，左右侧栏均可拖拽至 640px，
同时保证编辑区至少保留 240px；宽度持久化校验同步生效。

Closes #88
```

## 8. 提交纪律（必须遵守）

1. **原子提交**：一次提交一个逻辑变更，可独立回滚。
2. **不混脏**：只 stage 本提交相关文件，提交前 `git diff --cached` 复查，杜绝误提交日志、临时文件与构建产物；`node_modules/`、`dist/`、`coverage/`、`docs/.vitepress/cache|dist/`、`tests/shots/` 已在 `.gitignore` 中，不要强制添加。
   - 说明：`docs/.vitepress/theme/layouts/PlaygroundLayout.vue` 与 `docs/.vitepress/theme/data/demo-ai.ts` 中的展示用 DeepSeek Key 是额度受限的公开演示配置，属于预期提交内容。
3. **提交前自查（按改动范围执行）**：
   - 改源码：至少 `npm run typecheck`，建议同时 `npm run lint` 与 `npm run test:unit`
   - 改构建/导出/类型：`npm run build`；改包配置或导出：`npm run check:package`、`npm run pack:check`
   - 改文档：`npm run check:docs`；改文档站：`npm run build:docs`；首页/Playground 样式或交互改动按需跑对应 `tests/walk-*.mjs`（需先启动 `npm run dev`）
   - 修复 bug、调整架构、公共 API、配置项、命令 id、CSS 变量或文档站结构：按 `AGENTS.md` 同步更新 `.agents/skills/ink-mark-dev/SKILL.md`（含变更记录）；涉及对外能力时同步 `docs/`、`README.md` 与 `skills/ink-mark/`，这些文件需包含在对应提交中
   - 不要求每次提交都跑全量 `test:e2e`，按改动范围选择相关走查脚本即可
4. **不 amend 已推送提交**，不 force-push（除非明确要求）。
5. **合入前 rebase** 而非 merge，保持线性历史；冲突只改行为、不改意图。
6. 仅在用户明确要求（如「提交」「commit」「初始化并提交」）时才执行 `git commit`，不得擅自提交；用户要求「不提交」「删除 .git」时严格遵循。
7. **提交信息必须使用中文**：subject 与 body 一律中文编写（type/scope/Closes 等英文标识除外），不得中英混杂或使用英文整句，保持一致风格。

## 9. 执行流程

1. `git status` 查看工作区改动，`git diff` / `git diff --cached` 复核本次改动内容与范围；确认当前目录是否为 Git 仓库，非仓库时只有用户明确要求才执行 `git init`。
2. 依据改动内容确定 type、scope，按第 1-7 节编写 commit message；混合多类改动时拆分为多个原子提交。
3. 只 `git add` 本提交相关文件，确认 `git diff --cached --stat` 与 `git diff --cached` 无误后执行 `git commit`。
4. 如改动超出约定范围，补充检查或更新开发规范/文档后再提交。
5. 提交后确认 `git status --short` 仅剩未纳入本次提交的改动或为空，并向用户报告提交 hash 与标题。
