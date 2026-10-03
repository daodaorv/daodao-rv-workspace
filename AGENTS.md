# AGENTS.md

This workspace is an active four-end implementation repository, not a documentation-only repo.

Before making changes, read:

- `E:\codex-xm\daodaorv\README.md`
- `E:\codex-xm\daodaorv\docs\文档索引.md`
- `E:\codex-xm\daodaorv\docs\项目现状总览.md`
- `E:\codex-xm\daodaorv\docs\contract-sync.md`
- `E:\codex-xm\daodaorv\docs\Codex项目协作手册.md`
- `E:\codex-xm\daodaorv\跨端共享业务定义.md`
- `E:\codex-xm\daodaorv\miniprogram\docs\小程序端API.md`
- `E:\codex-xm\daodaorv\docs\development-environment.md`

Core rule:

- The WeChat mini-program is the business anchor.
- Keep backend, admin-console, mobile-admin, and miniprogram contracts synchronized.
- Every completed node must have real backend integration, relevant frontend integration, automated tests, Docker/local reproducibility where applicable, and documentation updates.
- Every documentation update must add or update a concrete feature/module-level version record at `docs/modules/<module>/CHANGELOG.md`. One delivery batch may use one entry, but it must name the version, date, changed documents, code/schema/API changes, verification evidence, compatibility boundaries, and rollback notes.
- This repo keeps result docs only; temporary planning notes should be collapsed back into the retained result-doc set before completion.
- Do not overwrite unrelated dirty files. This workspace often contains large in-progress cross-end changes.
- User-facing, operator-facing, and field-worker-facing UI copy must stay in Chinese.

## 未正式运营阶段的直接调整原则

- 当前项目尚未正式投入运营。对尚未形成真实线上数据、外部消费者或正式运营依赖的旧接口、旧路由、旧字段、旧表结构、旧迁移逻辑和旧代码，最新需求确定后应直接删除或改写；不得为了“兼容”继续堆叠补丁、别名、废弃入口、双写、隐式回退或长期保留未使用接口。
- 删除前必须核对四端调用方、共享类型、API 文档、测试、seed/fixture、数据库迁移和权限配置；确认引用已同步移除后，一次性更新代码、数据库 schema/migration、测试和结果文档。数据库修改不得只改 schema 而遗留旧迁移、旧字段或旧数据写入路径。
- 只有在存在真实线上数据、已知外部调用方、第三方回调、不可回滚的正式运营记录，或用户明确要求保留兼容时，才允许增加兼容层；此时必须写明保留原因、截止条件、清理版本和验证边界，不得把临时过渡当成长期契约。
- “兼容历史数据”不等于“保留旧实现”：确需保留的数据应通过一次性迁移或明确的数据转换处理，业务代码和新契约仍以最新需求为准。无法证明存在真实依赖的旧实现按无依赖处理，优先删除而不是继续兜底。
- 本规则不授权发布、删除生产数据或执行不可逆外部操作；涉及真实线上环境时，必须先单独确认数据、回滚和发布边界。

Default verification before claiming completion:

```powershell
cd E:\codex-xm\daodaorv
npm run lint
npm run typecheck
npm test
```

Do not reintroduce the old public `node:24-alpine` Docker default. The backend build uses the local alias configured through `BACKEND_BASE_IMAGE`.

## 项目级协作入口（所有窗口生效）

本项目后续开发默认执行 [`docs/Codex-WorkBuddy-GitHub协作协议.md`](docs/Codex-WorkBuddy-GitHub协作协议.md)，不因窗口、会话或调用入口变化而失效：

1. Codex 使用当前可用的最高规格 GPT-6.1 Sol，负责需求分析、实施计划、影响面审查、Pull Request diff 验收和最终状态判断。
2. WorkBuddy AI 负责按已确认计划在独立 `codex/` 分支实现、自测并创建 Pull Request；不得直接修改 `main`、自行合并或生产部署。
3. 新需求、需求修正和已有实现问题，均先由 Codex 判断是新 Issue、原 PR 返工还是验收复核，再交给 WorkBuddy 实现；不能直接跳过计划和交接。
4. 新需求或项目修改必须先由 Codex 与用户完整确认目标、范围、排除项、验收标准和未决问题；只有用户明确确认“可以发布任务”后，Codex 才能创建或更新 GitHub Issue、发布任务或通知 WorkBuddy。确认前只能准备本地草稿。
5. Codex 只依据最新 PR 实际 diff、测试输出和外部验证证据判断 `APPROVED`、`CHANGES_REQUIRED` 或 `BLOCKED`。WorkBuddy 后续产生新提交后，之前的验收自动失效，必须重新审查。
6. 用户在 GitHub 页面完成最终合并；没有 `APPROVED`、required checks 或必要验证证据时，不得进入合并和发布。
7. 只有用户明确要求暂停、绕过或改用其他方式时，才可暂时偏离本流程；偏离必须在当前回复中说明范围和原因。

新窗口开始工作时，先读取本文件及 `docs/Codex-WorkBuddy-GitHub协作协议.md`，再读取任务相关项目文档和代码；不得把当前聊天是否可见当作流程是否生效的条件。

WorkBuddy 编码前必须按平台实际可用能力选择最适合的专家或专家团，在理解确认中列明名称、理由、文件归属和协调负责人，在 PR 中提供实际调用及验证证据；缺少能力须报告，不得编造调用或默默降级。所有专家遵守本规则及用户已确认范围，WorkBuddy负责整体集成，Codex独立验收。

WorkBuddy 或专家提出的任何质疑必须编号并写入对应 GitHub Issue/PR 评论，不能只留在聊天中；Codex 必须在原评论逐条答复，涉及需求或范围变化时先与用户确认，WorkBuddy 回写已理解和执行方案后才能继续。存在未答复或未关闭的影响性质疑时，不得发布任务或给出 APPROVED。
