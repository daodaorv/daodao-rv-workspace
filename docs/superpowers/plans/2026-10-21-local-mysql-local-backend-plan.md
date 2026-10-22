# 本地 MySQL 与本地后端开发链路实施计划

**交付状态（2026-10-21）：** 五项任务的实施及本地验收已完成。最终运行事实、数据校验、全量测试、索引恢复及未覆盖边界统一见 `docs/development-environment.md` 的“2026-10-21 交付验收结果”和系统模块 `v2026.10.21-local-mysql-node`；下方逐步清单保留原实施设计供追溯。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 PC 管理端在本地开发时调用宿主机后端，并让后端使用宿主机 MySQL，而不再依赖 Docker backend/PostgreSQL 运行链路。

**Architecture:** 保留现有 Docker Compose、PostgreSQL 数据和发布链路作为独立验收/发布路径；新增并明确本地开发路径。后端 Prisma datasource、迁移基线、原生 SQL、测试库编排和环境变量统一迁移到 MySQL；管理端默认调用本地后端端口。所有写入型测试继续使用按次创建的临时测试库，不写入开发库。

**Tech Stack:** Node.js/TypeScript, Fastify, Prisma, MySQL, Vue 3/Vite, Vitest, Playwright, PowerShell.

**Spec:** 已经用户确认的本地 MySQL + 本地后端架构设计（本对话 2026-10-21）。

## Global Constraints

- 不删除现有 PostgreSQL 数据、Docker 镜像、Compose 文件或历史迁移。
- 不把真实数据库密码写入源码、文档、前端产物或版本控制；只提交脱敏示例变量。
- `daodao_dev` 只用于本地开发和受控人工验收；写入型自动测试必须使用唯一的 `daodao_test_run_*` 临时库并精确清理。
- 用户界面和运维提示保持简体中文。
- 每次代码修改后刷新并复核 codebase-index；索引服务若不可用必须记录事实，不得假称完成。

## Review Focus

- MySQL 版本、字符集和时区差异：版本/连接不满足时，启动应明确失败而不是回退 PostgreSQL。
- PostgreSQL 专用 SQL（`ILIKE`、`::jsonb`、`ON CONFLICT`、`EXCLUDED`、advisory lock）：必须逐项转换并有定向测试。
- JSON、枚举、时间精度、大小写和唯一约束差异：迁移后读写结果与原契约一致。
- 测试库创建/清理失败或数据库身份不符：测试必须 fail closed，不能写入 `daodao_dev`。
- 管理端 API 地址覆盖和端口冲突：本地默认值清晰，显式环境变量仍可覆盖，不能静默访问 Docker 端口。

### Task 1: 建立 MySQL 本地环境与 Prisma 迁移基线

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create/Modify: `backend/prisma/migrations/*`（新增 MySQL 基线，不改写历史 PostgreSQL 迁移）
- Modify: `backend/.env.example`, `.env.example`
- Modify: `backend/src/config/env.ts`（MySQL URL/连接校验和中文错误）
- Test: `backend/tests/mysql-database-readiness.test.ts`

**Interfaces:**
- Produces: `DATABASE_URL=mysql://...` 本地开发契约、MySQL Prisma client 和可重复的迁移部署入口。

- [ ] Step 1: 新增失败测试，验证 MySQL URL、数据库名、连接身份和版本检查；缺失或非 MySQL URL 必须失败。
- [ ] Step 2: 运行定向测试，确认当前 PostgreSQL 配置下按预期失败。
- [ ] Step 3: 将 Prisma provider 切换为 `mysql`，建立新的 MySQL migration baseline，并把本地环境示例改为 `mysql://` 脱敏模板。
- [ ] Step 4: 在本机 MySQL 上执行 `prisma generate`、`prisma migrate deploy`，验证表、索引、枚举/JSON/时间字段和 migration 状态。
- [ ] Step 5: 运行 `backend/tests/mysql-database-readiness.test.ts`，确认 PASS；不修改或删除现有 PostgreSQL 数据。

### Task 2: 转换后端原生 SQL、锁与数据初始化路径

**Files:**
- Modify: `backend/src/**` 中命中的 PostgreSQL 原生 SQL/锁实现
- Modify: `backend/prisma/seed.ts`, `backend/prisma/manual-verification-seed.ts`
- Modify: `backend/tests/**` 中数据库创建、连接解析和 SQL 断言
- Test: 对应模块契约测试与 MySQL 专项回归测试

**Interfaces:**
- Consumes: Task 1 的 MySQL Prisma client 和数据库契约。
- Produces: 在 MySQL 上保持现有 API 行为、事务、唯一约束和并发保护。

- [ ] Step 1: 为 `ILIKE`、`::jsonb`、`ON CONFLICT/EXCLUDED`、advisory-lock 等每类语句补充失败回归测试。
- [ ] Step 2: 逐项替换为 MySQL 等价实现，明确 JSON 提取、大小写匹配、upsert 和锁语义；不增加长期兼容别名。
- [ ] Step 3: 修复 seed、测试构造器和数据库 URL 解析，使其只按 MySQL 规则创建/清理临时库。
- [ ] Step 4: 运行后端定向契约测试、类型检查和数据库隔离门禁；任何身份/清理异常都必须 fail closed。

### Task 3: 解耦本地后端启动与 Docker 前置检查

**Files:**
- Modify: `scripts/start-dev-all.mjs` 及相关根级启动脚本
- Modify: 根 `package.json`, `backend/package.json`
- Modify: `backend/.env.example`, 根 `.env.example`
- Test: 启动脚本/ready smoke 测试

**Interfaces:**
- Consumes: Task 1 的 `DATABASE_URL` 和 MySQL readiness。
- Produces: `npm run dev:backend`/`npm run dev:all` 可在 Docker 不可用时启动本地后端，并提供 `/ready`、`/ready/identity`。

- [ ] Step 1: 新增测试，验证本地启动脚本不调用 Docker 检查，且在 MySQL 未就绪时给出明确错误并停止。
- [ ] Step 2: 修改启动脚本注入本地 `PORT`、`DATABASE_URL` 和 API 地址，增加 MySQL readiness 检查。
- [ ] Step 3: 以本地 MySQL 启动后端，验证 `/ready` 与 `/ready/identity` 返回本地数据库身份和 MySQL 信息。

### Task 4: 切换管理端默认 API 到本地后端

**Files:**
- Modify: `admin-console/.env.example`, `admin-console/src/api/http.ts`
- Modify: `admin-console/playwright.config.ts`, `admin-console/scripts/real-api-smoke*.mjs`
- Test: `admin-console/tests/api-base-url.spec.ts` 或等价配置测试

**Interfaces:**
- Consumes: Task 3 的本地后端端口。
- Produces: 管理端默认请求本地后端；`VITE_API_BASE_URL` 仍可显式覆盖。

- [ ] Step 1: 添加失败测试，断言默认 URL 为本地后端端口而非 Docker 映射端口，并保留环境变量覆盖。
- [ ] Step 2: 修改默认值、Playwright 注入和 smoke 说明，移除对 3201 Docker 端口的隐式依赖。
- [ ] Step 3: 运行管理端 lint、typecheck、Vitest 和构建。

### Task 5: 文档、模块变更记录与最终验收

**Files:**
- Modify: `docs/development-environment.md`
- Modify: `docs/项目现状总览.md`, `docs/项目治理台账-2026-10-14.md`
- Create/Modify: 对应 `docs/modules/<module>/CHANGELOG.md`

- [ ] Step 1: 文档明确本地开发与 Docker 验收/发布两条链路、MySQL 前置条件、端口、备份和回滚边界。
- [ ] Step 2: 记录版本、日期、改动文件、schema/API/运行时变化、验证证据、兼容边界和回滚说明。
- [ ] Step 3: 执行 `npm run lint`、`npm run typecheck`、后端/管理端定向测试、MySQL `/ready`、真实管理端 API smoke；必要时执行根 `npm test`。
- [ ] Step 4: 调用 `index_codebase` 刷新索引并再次 `index_status`，如索引服务仍失败则在交付报告中明确未完成项。

