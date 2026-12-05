# Codex 项目工作流版本记录

## 1.0.0 · 2026-12-05

- 新增项目入口 `.agents/skills/daodaorv-workflow/SKILL.md`，按任务调用现有开发路由、四端验收、微信工具和官方文档查询。
- 官方技能 `gh-fix-ci` 安装在 `.agents/skills/gh-fix-ci`，来源为 openai/skills 的提交 `49f948faa9258a0c61caceaf225e179651397431`。更新时重新检查上游版本和依赖。
- 在本机确认 GitHub 连接器已启用，并用 gh 读取本仓库和 Actions 运行摘要。连接器授权与 gh 凭据分别管理。
- 本次仅涉及项目技能和版本记录。应用代码、数据库结构和 API 均无变更。回滚时移除本版本新增的两个技能目录和本记录即可。
