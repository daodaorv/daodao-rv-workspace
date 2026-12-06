# Codex 项目工作流版本记录

## 1.0.1 · 2026-12-05

- 根目录 `AGENTS.md` 移除重复的 lint 和 typecheck 命令段，合并重复的测试库说明，保留人工验收和迁移授权边界。`.github/workflows/quality-gate.yml` 调用已有的 `test:runtime`，覆盖工具定位和数据库写入保护等回归测试。本地 90 项通过。
- 审计清单与预登记规则位于 `outputs/agent-text-audit/`。应用接口及数据库结构沿用当前版本。回滚可恢复原说明并撤销工作流新增步骤。

## 1.0.0 · 2026-12-05

- 新增项目入口 `.agents/skills/daodaorv-workflow/SKILL.md`，按任务调用现有开发路由、四端验收、微信工具和官方文档查询。
- 官方技能 `gh-fix-ci` 安装在 `.agents/skills/gh-fix-ci`，来源为 openai/skills 的提交 `49f948faa9258a0c61caceaf225e179651397431`。更新时重新检查上游版本和依赖。
- 在本机确认 GitHub 连接器已启用，并用 gh 读取本仓库和 Actions 运行摘要。连接器授权与 gh 凭据分别管理。
- 本次仅涉及项目技能和版本记录。应用代码、数据库结构和 API 均无变更。回滚时移除本版本新增的两个技能目录和本记录即可。
