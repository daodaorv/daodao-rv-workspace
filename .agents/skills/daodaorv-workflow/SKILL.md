---
name: daodaorv-workflow
description: 在叨叨房车仓库处理开发、故障定位、PR 检查或业务验收时，按任务自动选择项目技能和 GitHub 插件。用户也可明确调用本技能。
---

# 叨叨房车项目工作流

先用 `git rev-parse --show-toplevel` 确认仓库，读取适用的 AGENTS.md，用 `git status --short` 识别已有修改。只加载与当前任务直接相关的技能。

| 任务 | 执行动作 | 验收依据 |
| --- | --- | --- |
| 本地开发、修复或重构 | 用 engineering-workflow-router 判断等级。单端跟踪直接调用方。跨端从小程序入口跟踪后端、共享契约和实际受影响的管理端，先确认影响与回滚边界。 | 使用[技术验证](../daodaorv-verify/SKILL.md)，按根规则执行。 |
| 真实业务流程验收 | 调用[业务验收](../daodaorv-acceptance/SKILL.md)，选择受影响入口、身份及预期业务结果。微信模拟器操作按需调用 wechatide-skill。 | 保存关键业务断言和结果；移动端记录 HBuilderX 编译及真机验证状态。HTTP 写入前核验本次临时测试库身份。 |
| PR 或 Actions 检查失败 | 先定位用户指定的 PR 和失败检查，使用 GitHub 插件读取上下文，或用已认证的 gh。调用 gh-fix-ci 分析日志，提出修复计划，按该技能的批准条件执行。 | 记录检查名、失败步骤、本地复验命令及远端复验状态。Windows 的 python 若为商店占位符，使用 Codex bundled Python 或技能中的 gh 命令。 |
| Codex、插件或 MCP 用法 | 优先查询 openaiDeveloperDocs 并核对官方正文。 | 给出相关官方链接，区分目录状态、账户授权及实际操作结果。 |

工具不可用、CI 跟进、周检或效率分析见[巡检说明](health.md)。

交付时用中文报告实际命令、结果、受影响端和待验证边界。提交、推送、合并、部署和生产数据操作依照用户的明确授权执行。
