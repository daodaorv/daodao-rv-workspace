# 门店归属、异地还车与统一费用规则实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成门店整页配置、合作方归属、异地还车资格和全国统一费用计算闭环。

**Architecture:** 在 `Store` 上建立单一归属主体和明确异地还车资格；合作方服务覆盖继续使用既有关联；门店服务费和异地还车费统一进入平台范围的 `ValueFee` 规则，订单创建时由后端计算并冻结快照。PC 端将新增/配置拆为应用壳内整页路由，门店页只显示费用只读摘要。

**Tech Stack:** Fastify、Prisma/PostgreSQL、Vue 3、TypeScript、Vitest、现有 PC 管理端认证/审计/数据范围。

**Spec:** `docs/superpowers/specs/2026-10-15-store-ownership-cross-return-design.md`

## Global Constraints

- 所有用户界面和错误信息使用简体中文。
- 门店服务费和异地还车费只允许平台范围，全国统一，不增加门店级例外。
- 不覆盖当前分支已有未提交改动；本批改动只处理门店/合作方/费用/订单相关文件。
- 写入型测试必须使用仓库隔离测试数据库，不得写入 `daodao_dev`。
- 每批代码修改后刷新并复核 Codebase Index；若索引服务无响应，记录工具边界并停止声称索引已刷新。

## Review Focus

- 门店类型切换后残留 `ownerPartnerId`：测试直营清空、代理商/合作商必选和主体角色校验。
- 合作方所有权与服务覆盖混淆：测试两个关系互不覆盖。
- 关闭异地还车能力后的既有订单：测试新订单阻断、历史快照保持。
- 统一费用规则迁移不完整：测试旧规则无法映射进入问题表，不静默发布。
- 异地距离边界和舍入：测试免费距离、刚好边界、超出距离和无坐标拒绝。

---

### Task 1: 门店归属主体与异地还车字段

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_store_owner_and_cross_return/migration.sql`
- Modify: `backend/src/routes/admin-stores.ts`
- Modify: `backend/src/routes/cooperation-management.ts`
- Modify: `admin-console/src/api/types/stores.ts`
- Modify: `admin-console/src/api/store.ts`
- Modify: `admin-console/src/api/cooperation.ts`
- Test: `backend/tests/admin-stores.contract.test.ts`

**Interfaces:**
- Produces `Store.ownerPartnerId`, `Store.supportsCrossStoreReturn` and owner-aware admin store payloads.
- Produces owner option query with keyword/page and server-side type validation.

- [ ] Write failing backend tests for ownership validation, owner clearing and cross-return field persistence.
- [ ] Run the focused tests and confirm failure before implementation.
- [ ] Add schema fields, migration, route validation, partner relation loading and owner option API.
- [ ] Update PC API/types and run focused backend tests.
- [ ] Refresh index and record the task result.

### Task 2: PC 门店整页流程

**Files:**
- Modify: `admin-console/src/router/routes.ts`
- Modify: `admin-console/src/modules/stores/pages/StoreListPage.vue`
- Modify: `admin-console/src/modules/stores/store-list-page-logic.ts`
- Modify: `admin-console/src/modules/stores/pages/StoreBusinessHoursField.vue`
- Test: `admin-console/tests/store-list-page-flow.spec.ts`

**Interfaces:**
- Consumes Task 1 owner options and store payloads.
- Produces `/stores/new` and `/stores/:id/config` flows with fixed app menu and no drawer overlay.

- [ ] Add failing page-flow tests for route entry, owner field visibility, cross-return toggle and save/cancel behavior.
- [ ] Replace create/config drawer with app-shell page modes while preserving existing map, media and audit behavior.
- [ ] Add owner selection and canonical cross-return capability control.
- [ ] Run focused PC tests and typecheck.
- [ ] Refresh index and record the task result.

### Task 3: 合作方档案反向门店视图

**Files:**
- Modify: `backend/src/routes/cooperation-management.ts`
- Modify: `admin-console/src/api/cooperation.ts`
- Modify: `admin-console/src/modules/cooperation/CooperationPartnersPage.vue`
- Test: `backend/tests/cooperation-management.contract.test.ts`
- Test: `admin-console/tests/cooperation-partners-page-flow.spec.ts`

- [ ] Add failing tests distinguishing owned stores from service-covered stores.
- [ ] Add owner store query and response mapping.
- [ ] Add read-only owned-store table to the partner profile.
- [ ] Run focused backend/PC tests.
- [ ] Refresh index and record the task result.

### Task 4: 全国统一费用规则与迁移

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_unify_store_fee_rules/migration.sql`
- Modify: `backend/src/services/value-fee-service.ts`
- Modify: `backend/src/routes/admin-value-fees.ts`
- Modify: `backend/src/routes/admin-stores.ts`
- Modify: `admin-console/src/modules/value-fees/pages/ValueFeeCenterPage.vue`
- Modify: `admin-console/src/modules/stores/pages/StoreListPage.vue`
- Modify: `admin-console/src/modules/system/pages/SystemSettingsPage.vue`
- Test: `backend/tests/admin-value-fees.contract.test.ts`
- Test: `backend/tests/admin-system.contract.test.ts`
- Test: `admin-console/tests/store-list-page-flow.spec.ts`

- [ ] Add failing tests for structured cross-return pricing, platform-only scope and old-setting read/write removal.
- [ ] Add validated pricing configuration and deterministic migration issue reporting.
- [ ] Make store page summary read active platform fees from the value-fee source.
- [ ] Remove old store-fee write controls after all current callers are covered.
- [ ] Run focused backend/PC tests and verify no new old write path remains.

### Task 5: 用户端异地还车筛选、计算与快照

**Files:**
- Modify: relevant public store/order routes and service helpers identified by call graph.
- Modify: shared API types and mini-program/mobile-admin consumers as required.
- Test: public store/order contract tests and cross-end contract tests.

- [ ] Add failing tests for eligible return-store filtering and server-side revalidation.
- [ ] Implement unified fee lookup, distance calculation and immutable order fee snapshot.
- [ ] Update user-facing store selection and error copy in Chinese.
- [ ] Run focused public/backend/mobile contract tests.

### Task 6: 文档、专项验收和索引

**Files:**
- Modify: `docs/contract-sync.md`
- Modify: `docs/项目现状总览.md`
- Modify: `docs/modules/stores/CHANGELOG.md`
- Modify: `docs/modules/value-fees/CHANGELOG.md`
- Modify: relevant API docs and shared business definitions.

- [ ] Record exact schema/API/UI changes, migration facts, compatibility and rollback.
- [ ] Run `git diff --check`, focused tests, `npm run lint`, `npm run typecheck` and the repository-required test gate as applicable.
- [ ] Refresh Codebase Index and verify ready/current branch, or record the service blocker with evidence.
- [ ] Perform final review against the spec and report unverified real-device/production boundaries.

