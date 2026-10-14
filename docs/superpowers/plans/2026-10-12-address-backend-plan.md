# 收货地址后端闭环实施计划

> 状态：源码与本地后端闭环已完成（2026-10-12）；2026-10-13 隔离 HBuilderX CLI 微信产物构建已通过，微信开发者工具交互和真机验证仍待执行。本文件作为方案与验收边界留档，当前事实以治理基线和系统 CHANGELOG 为准。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为已确认保留的小程序收货地址页面补齐真实、隔离、可验证的后端 CRUD 契约，并同步四端文档与前端类型。

**Architecture:** 在 `Account` 下新增独立 `AccountAddress` 地址簿模型；地址接口全部通过 JWT 当前账号限定数据范围，默认地址变更在数据库事务内完成，并由 PostgreSQL 部分唯一索引保证同一账号最多一个默认地址。订单、门店、营地和管理端地址字段不并入本次契约。

**Tech Stack:** Fastify 5、Zod、Prisma 6、PostgreSQL、Vitest、uni-app/Vue 3/TypeScript。

**Spec:** `docs/项目治理基线与清理计划.md` 第 11 节及用户确认“保留并补齐后端”。

## Global Constraints

- 所有接口必须使用现有响应信封 `{ code, message, data }`。
- 所有读写必须以 JWT `request.user.sub` 为 `accountId`，越权资源统一按不存在处理。
- 不修改历史 migration，不重置 `daodao_dev`，只新增 migration 并在隔离测试库验证。
- 保留现有小程序路径 `/api/v1/addresses`（后端注册相对路径 `/v1/addresses`）。
- 不为未确认的订单地址快照、管理端地址或第三方兼容调用增加字段和接口。
- 每次代码修改后刷新并复核项目索引；文档变化同步模块 CHANGELOG。

## Review Focus

- 未登录请求必须返回 401；对应后端契约测试覆盖。
- 账号 A 不能读取、更新或删除账号 B 的地址；对应隔离测试覆盖。
- 第一个地址即使未显式设置默认也应成为默认地址；默认切换保持单一；对应 CRUD 测试覆盖。
- 删除默认地址后应选择该账号最近更新的剩余地址；无剩余地址时允许无默认；对应删除测试覆盖。
- 页面地区校验、`tag` 类型和接口失败状态必须与后端真实契约一致；对应小程序类型/页面测试或静态契约检查覆盖。

### Task 1: 后端地址契约测试

**Files:**
- Create: `backend/tests/addresses.contract.test.ts`
- Reference: `backend/tests/setup.ts`, existing authenticated contract-test patterns

**Interfaces:**
- Consumes: current `buildApp`, JWT test helpers, Prisma test database.
- Produces: executable assertions for all `/v1/addresses` behaviors before implementation.

- [x] **Step 1: Write failing tests** for 401, account isolation, create validation, list/detail, update, delete, default switching and fallback.
- [x] **Step 2: Run the focused test** and verify failure is caused by the missing route/model, not test setup.

### Task 2: Prisma model and migration

**Files:**
- Modify: `backend/prisma/schema.prisma` (`Account` relation and new `AccountAddress` model)
- Create: `backend/prisma/migrations/<timestamp>_add_account_addresses/migration.sql`

**Interfaces:**
- Consumes: fields `name`, `phone`, `province`, `city`, `district`, `detail`, `tag`, `isDefault`.
- Produces: `AccountAddress` CRUD delegate, account foreign key, account/time indexes and partial unique default index.

- [x] **Step 1: Add the model** with `id`, `accountId`, address fields, `tag`, `isDefault`, `createdAt`, `updatedAt`.
- [x] **Step 2: Generate and inspect the migration**; ensure no historical migration or unrelated table is edited.
- [x] **Step 3: Deploy only to the isolated test database** and verify the table, foreign key and unique-default index.

### Task 3: Authenticated address routes

**Files:**
- Create: `backend/src/routes/v1/addresses.ts`
- Modify: `backend/src/app.ts`

**Interfaces:**
- Consumes: `AccountAddress`, `app.authenticate`, `success`, existing Zod/error conventions.
- Produces: `GET /v1/addresses`, `GET /v1/addresses/:id`, `POST /v1/addresses`, `PUT /v1/addresses/:id`, `DELETE /v1/addresses/:id`.

- [x] **Step 1: Add schemas** with trimmed required fields, Chinese mobile validation, bounded lengths and optional `tag`/`isDefault`.
- [x] **Step 2: Implement account-scoped list/detail/create/update/delete** with transactions for default changes and fallback.
- [x] **Step 3: Register the routes** in the existing V1 registration path.
- [x] **Step 4: Re-run focused contract tests** and verify all pass.

### Task 4: Mini-program contract convergence

**Files:**
- Modify: `miniprogram/types/address.ts`
- Modify: `miniprogram/pages/profile-sub/address.vue`
- Modify: `miniprogram/pages/profile-sub/address-edit.vue`
- Modify: `miniprogram/docs/小程序端API.md`

**Interfaces:**
- Consumes: backend address response fields and current API helper.
- Produces: explicit `tag`, typed address list/form, correct region validation and documented CRUD contract.

- [x] **Step 1: Add `tag` and timestamps to the shared address types** and remove the type escape that hides the field mismatch where safe.
- [x] **Step 2: Fix region validation and distinguish request failure from an empty list.**
- [x] **Step 3: Add focused static/unit contract assertions** for paths and payload fields.
- [x] **Step 4: Run mini-program type/build checks available in the repository.** 源码测试已通过；2026-10-13 `npm run verify:acceptance:wechat -- miniprogram` 隔离 HBuilderX CLI 构建及入口检查通过。微信开发者工具交互和真机验收尚未执行。

### Task 5: Documentation and verification

**Files:**
- Modify: `docs/modules/<module>/CHANGELOG.md`
- Modify: `docs/项目治理基线与清理计划.md`
- Modify: `docs/文档索引.md` or the existing API index entry if needed

- [x] **Step 1: Record the retained address feature, exact files, schema/API changes, verification evidence and rollback notes.**
- [x] **Step 2: Refresh and recheck the codebase index.**
- [x] **Step 3: Run focused backend tests, backend typecheck/lint, relevant mini-program checks and `git diff --check`.**
- [x] **Step 4: Report unverified HBuilderX/device and production boundaries explicitly.**
