# AGENTS.md

## 硬规则（最高优先，与下文冲突时以此为准）
- 新建分支一律以 `codex/` 开头。
- 所有用户可见的 UI 文案（四端页面、按钮、提示、报错、通知模板）必须是中文；代码标识符、日志、接口字段名不受此限。
- 交付前验证顺序：`npm run lint` → `npm run typecheck` → `npm run build --prefix admin-console`；涉及后端/契约/数据库时再跑 `npm test`，或直接 `npm run check:full`。任一步失败不得交付，并报告失败命令和原因。
- 小程序、移动管理端由 HBuilderX 出包，命令行不构建；改动这两端时在交付报告里写明“需在 HBuilderX 中人工编译验证”。

This workspace is an active four-end implementation repository, not a documentation-only repo.

## 2026-10-21 当前本地开发入口

- 本地开发使用 Windows MySQL 8.4 与宿主机 Node.js 后端，后端直接监听 3201、PC 管理端监听 5175；开发库为本地 MySQL `daodao_dev`。
- `npm run dev:all` / `dev:refresh` / `dev:status` 不依赖 Docker。后端修改后通过本地热更新和相关验证验收，不再强制 `docker:up`。
- 原 PostgreSQL 迁移归档至 `backend/prisma/postgresql-migrations`，原 Docker 文件及数据库卷保留作恢复参考。禁止用原 PostgreSQL Compose 启动当前 MySQL 后端。
- 写入型自动测试继续仅使用按次创建并精确清理的 MySQL `daodao_test_run_*`；`dev:refresh` 现在仅只读检查迁移，不自动修改开发库。
- 本节覆盖本文件下方及历史文档中旧 PostgreSQL/Docker 开发流程要求；生产发布仍须单独授权及数据库迁移设计。

## 专业 Agent 调用规则

- 涉及跨模块、业务逻辑、数据库、共享契约、权限、外部接口、测试设计或架构判断时，选择最适合的专业 Agent；纯格式、单行文字、只读查询和简单配置核对由 Codex 直接完成。
- 默认采用“一个主责专业 Agent + Codex 最终整合与验收”。主责 Agent 负责领域分析、影响范围、方案、风险和验证建议；Codex 负责需求收敛、代码整合、冲突处理、测试和最终交付。
- 需求同时涉及后端、数据库、共享契约、多个前端、权限、支付、上传、认证、财务、性能或发布边界时，必须判断是否启用多个专业 Agent 并行参与同一个需求；需要时应同时调用，而不是把一个跨域任务只交给单一 Agent。
- 多 Agent 协作开始前，必须明确主责 Agent、协作 Agent、各自职责、文件或模块归属、依赖关系和输出物。并行分析可以同时进行；代码修改必须划分文件或模块归属，避免多个 Agent 同时覆盖同一文件。
- 专业选择优先按实际可用能力执行：后端/数据库使用后端架构或数据库专业 Agent；前端使用对应端的前端或移动端专业 Agent；跨端契约使用软件架构/API 专业 Agent；认证、权限、支付和上传追加安全或身份专业 Agent；测试与浏览器验收追加测试自动化或证据审查 Agent；性能、Docker 和发布追加 DevOps/SRE Agent；需求和验收追加产品/工作流专业 Agent。
- Agent 输出应包含事实判断、影响范围、推荐方案、涉及文件或模块、风险与兼容边界、验证方式和未确认事项；不能把未经验证的推断当作项目事实。
- 多 Agent 意见冲突时，先用真实代码、测试、契约文档和运行结果核对，再由 Codex 形成整合方案；若冲突会改变需求范围、数据结构、外部接口或发布边界，必须暂停受影响实现并提交用户确认。
- 如果当前环境没有所需的专业 Agent，必须报告能力缺口、采用的降级方案和未覆盖风险，不得假称已经调用。
- 交付报告必须记录实际调用的 Agent、各自职责、关键采纳结论、未采纳建议及原因、验证结果和仍需人工/第三方/生产环境验证的边界。专业 Agent 提供指导，不替代 Codex 的独立验收。

Before making changes, treat the directory containing this root `AGENTS.md` as the project root and confirm the root with `git rev-parse --show-toplevel` when the task involves code or repository state. Read only the project documents directly relevant to the task.

- 涉及项目整体状态时读取 `README.md`、`docs/文档索引.md` 或 `docs/项目现状总览.md`。
- 涉及跨端契约时读取 `docs/contract-sync.md`、`跨端共享业务定义.md` 和受影响端的 API 文档。
- 涉及本地环境、数据库或测试时读取 `docs/development-environment.md`。
- 涉及协作流程时读取 `docs/Codex项目协作手册.md`。

Core rule:

- The WeChat mini-program is the business anchor.
- Keep backend, admin-console, mobile-admin, and miniprogram contracts synchronized.
- Cross-end business features must verify the affected contracts and integrations. Single-module changes verify the changed module and direct callers. Add documentation only when user-visible behavior, contracts, schema, or operating procedures change.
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

For TypeScript, Vue, Node, shared-contract, or backend code changes, run the relevant verification from the repository root:

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run lint
npm run typecheck
```

`daodao_dev` is the only persistent project database for development and controlled manual acceptance. Read-only checks and pure unit tests do not need a test database. `npm test` is the full verification gate: its write-capable backend and HTTP suites must use a fresh `daodao_test_run_*` database through their repository orchestrators and attempt exact cleanup on exit. Never point automated seed, reset, migration, cleanup, or write-capable tests at `daodao_dev`, the development backend, or a recreated fixed `daodao_test`. Before HTTP writes, verify `/ready/identity` identifies that run's temporary database; if identity, connectivity, or cleanup cannot be verified, fail closed and report the failed gate. `dev:refresh` currently runs Prisma migration against the configured development database: check its target and pending migration impact, and back up when needed before running it. This is not a test operation. See `docs/development-environment.md` for commands and recovery checks.

Do not reintroduce the old public `node:24-alpine` Docker default. The backend build uses the local alias configured through `BACKEND_BASE_IMAGE`.

## 项目级开发入口（所有窗口生效）

本项目由 Codex 负责需求分析、方案制定、代码修改、测试和本地验收。新需求先核对与任务相关的项目文档、契约、代码调用关系、未提交修改和验证方式，再说明范围、排除项和验收标准。跨端、数据库、认证、支付、上传、契约、发布或不可逆操作先提交方案和影响面供用户确认；低风险且范围明确的任务可直接执行。推送、合并、生产发布等外部操作仍需用户明确授权。

小程序端和移动管理端的 H5、微信、支付宝产物由 HBuilderX 根据当前源码生成；本地自动刷新范围只包括 PC 管理端、后端和本地数据库。

## Codex / Agency Agents 协作补充

- OpenAI API、Codex、插件和 MCP 问题优先使用 `openaiDeveloperDocs` MCP。
- 本项目已有精选专业 Agent 入口于 `.codex/agents/`；按任务选择一名主责 Agent，跨端任务再追加协作 Agent，并明确文件边界。优先角色：`engineering-codebase-onboarding-engineer`、`engineering-software-architect`、`engineering-backend-architect`、`engineering-frontend-developer`、`engineering-wechat-mini-program-developer`、`engineering-database-optimizer`、`testing-api-tester`、`testing-test-automation-engineer`、`security-architect`、`security-secrets-credential-engineer`、`engineering-devops-automator`、`engineering-code-reviewer`、`testing-reality-checker`。
- 每次交付报告记录实际使用的 Agent、采纳结论、验证证据和未覆盖边界；没有实际调用的 Agent 不得声称已调用。
