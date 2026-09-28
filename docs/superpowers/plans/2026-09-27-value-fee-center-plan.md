# 统一增值费用中心实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将所有客户可收取的增值费用迁移到 PC 唯一的“费用与增值 → 增值费用中心”，删除原分散编辑入口，并保持订单收费快照和四端契约一致。

**Architecture:** 后端新增统一费用目录与版本化快照，统一中心通过分页 API 管理费用；租赁、营地、旅游、合作服务和托管业务只引用目录并在业务创建时冻结快照。系统配置、产品编辑页和门店页不再提供费用编辑，优惠券、分润、售后成本、静态停放和会员套餐保持独立。

**Tech Stack:** Fastify、Prisma/PostgreSQL、Vue 3、TypeScript、Vitest/Node test、uni-app、小程序 API 契约测试、Codebase Index。

**Spec:** `docs/superpowers/specs/2026-09-27-value-fee-center-design.md`

## Global Constraints

- 原分散页面的费用管理入口全部取消；不保留旧地址跳转、别名、双写或隐式回退。
- 项目尚未正式运营；旧契约通过一次性迁移后删除，历史订单金额不回算。
- 金额存储为分；订单/预订只读取冻结快照，不回查当前费用目录。
- 所有操作和界面中文；服务端生成唯一收费编码，已有编码迁移后保留。
- 不把优惠券、分润规则、售后成本、静态停放套餐或会员套餐放入费用目录。
- 不覆盖当前工作区已有无关脏改动；每个代码批次完成后刷新 Codebase Index。

## Review Focus

- 被订单/已发布产品引用的费用停用保护：删除必须返回停用或新建版本提示。
- 门店范围为空、跨门店权限和平台全选：禁止保存出现在任何门店可用范围之外的费用。
- 计费单位与规则参数不匹配：按单/按天/按公里/按人/固定分别校验最大天数、距离和数量。
- 并发编辑版本冲突：旧版本更新必须返回 409，不覆盖他人修改。
- 迁移无法映射的旧记录：生成核对报告，不自动发布或静默丢弃。

---

### Task 1: 建立统一费用目录后端契约

**Files:**
- Create: `backend/prisma/migrations/<timestamp>_unified_value_fee_catalog/migration.sql`
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/src/services/value-fee-service.ts`
- Create: `backend/src/routes/admin-value-fees.ts`
- Modify: `backend/src/app.ts`, `backend/src/routes/admin-action-permissions.ts`
- Test: `backend/tests/admin-value-fees.contract.test.ts`, `backend/tests/console-contract-inventory.test.ts`

**Interfaces:**
- Consumes: `Store`, `Vehicle`, `TourFeeCatalogItem`, system `store_fee` JSON and existing PC admin authorization.
- Produces: `GET/POST /admin/v1/value-fees`, `GET/PATCH /admin/v1/value-fees/:id`, `POST /admin/v1/value-fees/:id/disable`, each returning `ValueFeeItem` with `version`, `scope`, `pricingUnit` and `source`.

- [ ] **Step 1: Write failing contract tests** for list pagination, generated unique code, strict create/update validation, scope selection, version conflict (409), referenced disable protection, and permission denial.
- [ ] **Step 2: Run the focused backend test** and confirm failure against missing route/model.
- [ ] **Step 3: Add Prisma model and migration** with unique code, version, cents amount, scope JSON, source metadata, active state and audit timestamps; do not add compatibility writes.
- [ ] **Step 4: Implement `value-fee-service.ts`** with `listValueFees`, `getValueFee`, `createValueFee`, `updateValueFee`, `disableValueFee`, `countValueFeeReferences`; enforce units and scope server-side.
- [ ] **Step 5: Register `admin-value-fees.ts`** under existing PC auth/data-scope helpers and add `value-fees.view/create/update/disable` permissions.
- [ ] **Step 6: Run the focused tests** and verify all contract assertions pass.

### Task 2: 统一中心 PC 页面与菜单

**Files:**
- Create: `admin-console/src/api/value-fees.ts`
- Create: `admin-console/src/modules/value-fees/value-fee-page-logic.ts`
- Create: `admin-console/src/modules/value-fees/pages/ValueFeeCenterPage.vue`
- Modify: `admin-console/src/layouts/app-shell-navigation.ts`, `admin-console/src/router/routes.ts`
- Test: `admin-console/tests/value-fee-center.spec.ts`, `admin-console/tests/app-shell-navigation.spec.ts`, `admin-console/tests/router.spec.ts`

**Interfaces:**
- Consumes: Task 1 `ValueFeeItem` API and existing store/vehicle/resource option APIs.
- Produces: route `/value-fees`, menu group `value-fees`, structured create/edit/disable flow and Chinese labels for all pricing units.

- [ ] **Step 1: Write failing page-flow tests** for filters, pagination, add/edit drawer, platform/all-store and multi-store scopes, generated code read-only behavior, unit-specific fields and disable confirmation.
- [ ] **Step 2: Implement API/types and pure page logic** with normalized payloads, unit labels and draft preservation.
- [ ] **Step 3: Implement the Vue page** using existing Element Plus table/drawer patterns; keep fee editing only in this page.
- [ ] **Step 4: Add the route and menu group** with the new permission codes and remove any fee-management menu item added by old modules.
- [ ] **Step 5: Run focused admin tests** and verify the route renders against mocked API responses.

### Task 3: Migrate system store fees and remove their old editor

**Files:**
- Modify: `backend/src/services/system-settings-service.ts`, `backend/src/routes/admin-system.ts`
- Modify: `admin-console/src/modules/system/pages/SystemSettingsPage.vue`, `admin-console/src/modules/system/system-settings-page-logic.ts`
- Modify: `admin-console/src/modules/stores/pages/StoreListPage.vue`, `admin-console/src/modules/stores/store-list-page-logic.ts`
- Create: `backend/prisma/migrations/<timestamp>_migrate_store_fees_to_value_catalog/migration.sql`
- Test: `backend/tests/admin-system.contract.test.ts`, `admin-console/tests/system.api.spec.ts`, `admin-console/tests/store-list-page-flow.spec.ts`

**Interfaces:**
- Consumes: `store_fee.serviceFeeRules` and `crossStoreReturnRules`.
- Produces: migrated value-fee rows and a read-only store summary that links to `/value-fees`.

- [ ] **Step 1: Add migration tests** for deterministic service-fee and cross-store-return conversion, preserved codes, and unresolved-rule report.
- [ ] **Step 2: Implement one-time migration/report** and seed only the unified catalog; stop writing `store_fee` fee rules.
- [ ] **Step 3: Remove the `store_fee` editing tab and write payload** from system settings while retaining unrelated system settings.
- [ ] **Step 4: Replace store-page fee editing/refresh behavior** with a read-only summary and unified-center link.
- [ ] **Step 5: Run focused backend/admin tests** and search for old fee write calls.

### Task 4: Migrate rental, campsite, tour and cooperation fee editors

**Files:**
- Modify: `admin-console/src/modules/special-offers/pages/AdminSpecialOffersPage.vue`
- Modify: `admin-console/src/modules/campsite/pages/CampsiteResourcesPage.vue`
- Modify: `admin-console/src/modules/tour/pages/TourResourcesPage.vue`
- Modify: `admin-console/src/modules/cooperation/CooperationRulesPage.vue`, `CooperationServicesPage.vue`
- Modify: `backend/src/routes/admin-special-offers.ts`, `backend/src/routes/campsites.ts`, `backend/src/routes/tours.ts`, `backend/src/routes/cooperation-management.ts`
- Modify: `backend/src/services/special-offer-service.ts`, `campsite-service.ts`, `tour-service.ts`, `cooperation-rules.ts`
- Test: matching backend contract tests and admin page-flow tests

**Interfaces:**
- Consumes: Task 1 value-fee list/options and existing product/resource references.
- Produces: product/resource forms that select active value-fee IDs and persist only references; booking creation resolves and freezes snapshots.

- [ ] **Step 1: Add failing tests** proving each business page no longer writes an inline fee catalog and that booking payloads contain frozen fee snapshots.
- [ ] **Step 2: Add fee-option loading and reference validation** to each backend create/update path.
- [ ] **Step 3: Replace inline fee editors** with read-only selected-fee summaries and a link to the unified center.
- [ ] **Step 4: Update booking/order snapshot builders** for rental, campsite, tour and cooperation flows; preserve historical fields for reads only.
- [ ] **Step 5: Run focused four-domain tests** and verify current products can still be opened without losing unrelated drafts.

### Task 5: Migrate hosting self-use and special-offer snapshots

**Files:**
- Modify: `backend/src/services/hosting-self-use-service.ts`, `backend/src/routes/hosting-self-use-requests.ts`
- Modify: `admin-console/src/modules/hosting/pages/HostingSelfUseReviewPage.vue`, related logic/API types
- Modify: `backend/src/services/special-offer-service.ts`, `admin-console/src/modules/special-offers/special-offer-page-logic.ts`
- Test: hosting self-use and special-offer contract/page-flow tests

**Interfaces:**
- Consumes: active value-fee IDs and Task 1 snapshot contract.
- Produces: service/insurance/cross-city charges resolved from the unified catalog and frozen in application/order results.

- [ ] **Step 1: Write failing tests** for missing/disabled fee references, cross-city applicability and immutable snapshot amounts.
- [ ] **Step 2: Implement server-side fee resolution** and remove client-calculated fee writes.
- [ ] **Step 3: Replace special-offer inline fee fields** with unified references while retaining package price as the product base price.
- [ ] **Step 4: Run focused hosting and special-offer tests** and verify historical result display.

### Task 6: Cross-end contracts, documentation and deletion sweep

**Files:**
- Modify: `admin-console/src/api/types.ts`, relevant API clients
- Modify: `miniprogram` and `mobile-admin` shared types/API docs that describe fee configuration or snapshots
- Modify: `docs/contract-sync.md`, `跨端共享业务定义.md`, `miniprogram/docs/小程序端API.md`
- Modify: `docs/modules/system/CHANGELOG.md`, `docs/modules/tour/CHANGELOG.md`, `docs/modules/cooperation/CHANGELOG.md`; add `docs/modules/value-fees/CHANGELOG.md`
- Test: `backend/tests/console-contract-inventory.test.ts`, source-hygiene tests across four ends

**Interfaces:**
- Consumes: final Task 1–5 routes, types and permissions.
- Produces: current-only documentation and no old fee editor route/API/permission/write path.

- [ ] **Step 1: Remove old fee-management endpoints, route entries, permission codes, seed writes and client calls** after confirming no current caller remains.
- [ ] **Step 2: Add shared `ValueFeeSnapshot` documentation/types** without changing historical order field semantics.
- [ ] **Step 3: Add module changelog entry** naming version, date, code/schema/API changes, verification, compatibility boundaries and rollback notes.
- [ ] **Step 4: Run exhaustive source-hygiene searches** for old store-fee writes, inline tour/campsite fee writes and duplicate menu entries.
- [ ] **Step 5: Run focused cross-end tests** and confirm docs match the final routes.

### Task 7: Full verification and index refresh

**Files:**
- Modify only files required by preceding tasks.

**Interfaces:**
- Consumes: complete unified fee center implementation.
- Produces: repository-level evidence for completion.

- [ ] **Step 1: Run `npm run lint`** and fix only fee-center regressions.
- [ ] **Step 2: Run `npm run typecheck`** and fix only fee-center type errors.
- [ ] **Step 3: Run `npm test`** and inspect every failure rather than narrowing the command.
- [ ] **Step 4: Run `git diff --check` and final old-contract searches**.
- [ ] **Step 5: Refresh Codebase Index with `index_codebase`**, then call `index_status` and confirm branch `main`, status `ready`, and updated chunks.
- [ ] **Step 6: Review the final diff against the spec** and report any external boundaries (real device, production data, payment/OSS/map integrations) separately.
