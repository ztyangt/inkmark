# InkMark 项目协作约定

- 开发本仓库前先阅读并按 `.agents/skills/ink-mark-dev/SKILL.md` 执行（项目结构、架构、编码约定、文档站说明、验证命令）。该技能仅存放于项目内 `.agents/`，不要安装到 `~/.config/opencode/skills` 等全局目录。
- 执行 Git 提交前先阅读并遵循 `.agents/skills/git-commit/SKILL.md`（提交信息格式、scope/type 约定、原子提交、提交前检查与文档/技能同步要求）。该技能同样仅存放于项目内 `.agents/`。
- 仓库内 `skills/ink-mark/SKILL.md` 是随 npm 包发布的**用户向**技能（教用户使用/定制编辑器），不要与 `.agents/skills/ink-mark-dev/SKILL.md` 混淆。
- **持续维护开发规范**：修复 bug（尤其是非显而易见的坑）或调整架构、公共 API、配置项、命令 id、样式变量、构建/文档站结构后，必须同步更新 `.agents/skills/ink-mark-dev/SKILL.md`，并在其「变更记录」追加一行（日期 + 摘要）；失效的旧记录及时修正或删除。
- 只改源码后至少运行 `npm run typecheck`；改构建/导出后运行 `npm run build`；改动涉及对外能力时同步更新 `docs/`（必要时也包括 `skills/ink-mark/` 与 `README.md`）。
