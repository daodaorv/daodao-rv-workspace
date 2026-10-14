# 临时 HTTP 测试环境隔离 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让所有写入型真实 HTTP 测试在一次性临时数据库和独立测试后端中运行，并安全清理本次资源。

**Architecture:** 新增一个根级测试编排器负责临时库生命周期、测试后端生命周期和环境传递；现有单元测试入口保持不变。所有 HTTP 测试显式接收同一个 API URL，编排器通过数据库身份检查阻断错误连接。

**Tech Stack:** Node.js ESM、Fastify、Prisma、PostgreSQL、Vitest/Node test、PowerShell/Windows。

**Spec:** `docs/superpowers/specs/2026-10-13-isolated-http-test-run-design.md`

## Global Constraints

- 不触碰 `daodao_dev`、固定 `daodao_test`（已删除）、运行卷、镜像和其他项目资源。
- 不再把 3001 开发服务作为写入型 HTTP 测试目标。
- 临时数据库名称必须带 `daodao_test_run_` 前缀且只删除本次登记的精确名称。
- 所有代码修改后刷新 structural index 并复核 `main/ready`。
- 每个文档修改同步模块 CHANGELOG；测试基础设施记录到 `docs/modules/system/CHANGELOG.md`。

## Review Focus

- 传入开发库 URL：必须在创建前拒绝；由 Task 1 测试覆盖。
- 传入固定 `daodao_test`：必须拒绝并不得创建或删除；由 Task 1 测试覆盖。
- 3119 被占用：必须停止而不是复用现有服务；由 Task 2 测试覆盖。
- `/ready` 成功但数据库身份错误：必须阻断 HTTP 测试；由 Task 2 测试覆盖。
- 子测试失败或进程异常：必须只清理本次临时库；由 Task 3 演练覆盖。

### Task 1: 临时数据库生命周期库

**Files:**
- Create: `scripts/isolated-http-test.lib.mjs`
- Create: `scripts/isolated-http-test.lib.test.mjs`
- Modify: `scripts/run-backend-tests.mjs`

**Interfaces:**
- Produces `createIsolatedDatabaseName(runId)`, `assertSafeIsolatedDatabaseName(name)`, `createTemporaryDatabase()`, `dropTemporaryDatabase()` and a redacted connection descriptor。

- [ ] 写测试：覆盖名称格式、开发库/固定 `daodao_test`/任意非本次名称拒绝，以及 drop 只接受登记名称。
- [ ] 运行 `node --test scripts/isolated-http-test.lib.test.mjs`，确认新增测试先失败。
- [ ] 实现只使用现有 PostgreSQL admin connection 的创建/删除函数；不接受任意用户提供的删除目标。
- [ ] 将后端测试运行器增加临时库模式，默认保留现有显式 `TEST_DATABASE_URL` 行为，根隔离编排使用临时库模式。
- [ ] 运行库单元测试与后端运行器的安全检查。

### Task 2: 隔离后端与 API 目标校验

**Files:**
- Create: `scripts/run-isolated-http-tests.mjs`
- Create: `scripts/run-isolated-http-tests.test.mjs`
- Modify: `miniprogram/scripts/run-contract-tests.mjs`
- Modify: `miniprogram/scripts/run-contract-tests-guard.mjs`
- Modify: `mobile-admin/scripts/real-api-smoke.mjs`
- Modify: `admin-console/playwright.config.ts`

**Interfaces:**
- Produces `ISOLATED_HTTP_TEST_BASE_URL`, `TEST_DATABASE_URL` and a backend identity check used by all real HTTP entrypoints。

- [ ] 写测试：环境变量缺失、默认 3001、非 `_test` 数据库和身份不匹配均拒绝。
- [ ] 实现后端子进程以临时库和 3119 启动，等待 ready 后验证数据库身份，再传递统一 API URL。
- [ ] 删除小程序入口在非隔离模式下默认请求 3001 的写入型行为；非真实契约的 skip 行为保留。
- [ ] 让移动端 smoke 和 PC E2E 只在编排器传入的隔离 URL 下执行写入测试；修复仍写死 3001 的 E2E 用例。
- [ ] 运行编排器单元测试和各端配置静态检查。

### Task 3: 根入口、文档和结果记录

**Files:**
- Modify: `package.json`
- Modify: `docs/development-environment.md`
- Modify: `docs/项目治理基线与清理计划.md`
- Modify: `docs/modules/system/CHANGELOG.md`

- [ ] 将根 `npm test` 改为先启动一次隔离编排，再运行不需要真实 HTTP 的单元测试和隔离 HTTP 测试；失败时传播退出码并清理。
- [ ] 更新环境文档，明确现有库不改写、临时库命名、3119 端口和验证命令。
- [ ] 记录实际改动、验证、兼容边界和回滚方式。
- [ ] 运行 lint、typecheck、编排器测试及完整隔离验收；确认测试结束后临时库消失且仅 `daodao_dev` 仍存在。
- [ ] 刷新并复核 codebase-index。
