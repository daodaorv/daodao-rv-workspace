# 运营控制台业务治理与旧契约删除实施计划

> 历史实施快照：静态停放公式价格任务已由 2026-10-13 独立整价与用户确认金额契约取代，不再作为待实施任务；当前规则与验收边界见 `docs/contract-sync.md`、`docs/modules/static-parking/CHANGELOG.md`。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 按已确认设计删除 33 条批注涉及的无效旧契约，并重做必要的资源、合作、财务、内容和权限流程。

**Architecture:** 以车辆库、合作方档案、媒体资产、合同协议中心和统一权限为单一事实源。后端先收敛 schema、路由和服务，再同步 admin-console、mobile-admin、miniprogram；历史数据只通过一次性迁移转换，运行时不保留兼容层。

**Tech Stack:** Fastify、Prisma/PostgreSQL、Vue 3、TypeScript、uni-app、小程序 API 契约测试、Vitest/Node test、Codebase Index。

**Spec:** `docs/superpowers/specs/2026-09-27-console-governance-redesign-design.md`

## Global Constraints

- 项目尚未正式运营；没有真实依赖的旧接口、字段、路由和迁移逻辑直接删除。
- 不新增兼容别名、旧地址跳转、双写、隐式回退或长期废弃层。
- 车辆库是车辆实体唯一事实源；合作方档案是供应商、服务主体和结算账号事实源。
- 收入、供应商应付、合作方分润和内部服务成本必须分账。
- 用户、运营和现场人员界面使用中文。
- 每批完成后更新对应 `docs/modules/<module>/CHANGELOG.md`，并刷新 Codebase Index。
- 不覆盖现有无关脏改动和未跟踪文件。

## Review Focus

- 删除路由后仍有四端 API 调用或权限映射残留：每批加入 route/API/permission/source-hygiene 搜索测试。
- 一次性迁移误把历史金额或比例解释错误：迁移生成报告，无法推断的记录不得自动发布。
- 服务成本进入分润收入：用订单分录和供应商应付契约测试验证分账。
- 账号状态与角色菜单不一致：用 PC/mobile 菜单矩阵测试验证。
- 生产环境暴露测试数据操作：用环境门禁测试验证生产路由和构建不包含测试操作。

---

### Task 1: 建立 33 条批注的代码影响基线

**Files:**
- Create: `docs/superpowers/specs/2026-09-27-console-governance-redesign-design.md`
- Create: `docs/superpowers/plans/2026-09-27-console-governance-redesign-plan.md`
- Modify: `docs/contract-sync.md`
- Test: `backend/tests/console-contract-inventory.test.ts`

**Interfaces:**
- Consumes: 当前路由、权限解析器、Prisma schema、四端 API 文件。
- Produces: 删除清单和模块映射；后续任务必须以清单为删除依据。

- [ ] Step 1: 为 33 条批注建立菜单、路由、API、权限、schema、四端调用的快照测试。
- [ ] Step 2: 对每个待删除符号运行 `codebase_edit_context`/`call_graph`，记录直接调用方和被调用方。
- [ ] Step 3: 更新 `docs/contract-sync.md`，增加新事实源和删除边界。
- [ ] Step 4: 运行 `npm --prefix backend test -- console-contract-inventory`，确认基线可复现。

### Task 2: 主数据与资源配置重做

**Files:**
- Modify: `admin-console/src/router/routes.ts`, `admin-console/src/layouts/app-shell-navigation.ts`
- Modify: `admin-console/src/modules/special-offers/pages/AdminSpecialOffersPage.vue`
- Modify: `admin-console/src/modules/campsite/*`, `admin-console/src/modules/tour/*`, `admin-console/src/modules/vehicles/*`
- Modify: `admin-console/src/api/special-offers.ts`, `campsite.ts`, `tour.ts`, `vehicles.ts`
- Modify: `backend/src/routes/admin-special-offers.ts`, `campsites.ts`, `tours.ts`, `admin-vehicles.ts`
- Modify: `backend/src/services/special-offer-service.ts`, `campsite-service.ts`, `tour-service.ts`
- Modify: `backend/prisma/schema.prisma` and new focused migrations
- Test: `backend/tests/admin-special-offers.contract.test.ts`, campsite/tour/vehicle contract tests; matching admin tests

**Interfaces:**
- Consumes: `Vehicle`, `Store`, `CooperationPartner`, media asset IDs and existing booking snapshots.
- Produces: create/update APIs for special offers, campsites, tour products and vehicles; published payloads contain asset IDs and supplier references.

- [ ] Step 1: Write failing tests for create endpoints and required validation for special offers, campsites, tours and vehicles.
- [ ] Step 2: Implement backend create/update schemas, services, audit logging and migrations.
- [ ] Step 3: Add admin pages and structured selectors; remove manual supplier text and URL inputs.
- [ ] Step 4: Wire media asset picker, date/time controls, cost/fee fields and availability controls.
- [ ] Step 5: Run focused backend/admin tests and type checks.

### Task 3: 删除导游目录和独立供应商底价契约

**Files:**
- Delete/modify: `admin-console/src/modules/cooperation/CooperationDirectoriesPage.vue`, related API/types/router entries
- Delete/modify: `admin-console/src/modules/cooperation/SupplierCostRulesPage.vue`, related API/router entries
- Modify: `admin-console/src/layouts/app-shell-navigation.ts`, `backend/src/routes/admin-action-permissions.ts`
- Modify/delete: related backend routes/services, Prisma models and migrations, seed/fixtures
- Create: one-time migration/report for directory and bottom-price data
- Test: deletion/source-hygiene and migration report tests

**Interfaces:**
- Consumes: legacy directory rows, supplier cost rows, partner and tour supplier tables.
- Produces: migrated partner/product relations and no runtime legacy routes.

- [ ] Step 1: Add migration tests for deterministic conversion and unresolved-record report.
- [ ] Step 2: Implement one-time data conversion and verify row counts/report output.
- [ ] Step 3: Remove routes, pages, permissions, schema fields and all callers in one change.
- [ ] Step 4: Run exhaustive `rg`/index checks proving old route names and action codes are absent.

### Task 4: 合作方、服务工单与分润/应付重构

**Files:**
- Modify: `admin-console/src/modules/cooperation/CooperationPartnersPage.vue`, `ServiceWorkOrdersPage.vue`, `ServiceExecutorsPage.vue`, commission pages
- Modify: `admin-console/src/api/cooperation.ts`, `service-work-orders.ts`, `service-executors.ts`, `commission.ts`, `types.ts`
- Modify: `backend/src/routes/cooperation-management.ts`, `cooperation-service-orders.ts`, `admin-service-executors.ts`, `admin-commission.ts`, `admin-supplier-settlements.ts`
- Modify: `backend/src/services/cooperation-rules.ts`, `supplier-cost-settlement-service.ts`
- Modify: `backend/prisma/schema.prisma` and migrations
- Test: cooperation, service-work-order, commission and settlement contract tests

**Interfaces:**
- Consumes: stores, vehicles, partner store scope, account status and supplier products.
- Produces: structured settlement accounts, store/executor selectors, percent/fixed commission rules and cost-only service orders.

- [ ] Step 1: Write failing tests for payment account validation, all/specified store scope and automatic executor IDs.
- [ ] Step 2: Remove executor number/effective dates/expiry and service-order commission flags from schema and API.
- [ ] Step 3: Add store selector and authorized executor selector; validate account/partner status at order creation.
- [ ] Step 4: Replace basis points and source commission with percentage/fixed amount主体 rules.
- [ ] Step 5: Verify service costs never enter revenue commission entries and supplier payable remains separate.

### Task 5: 商城、静态托管与众筹统一车辆事实源

**Files:**
- Modify: `admin-console/src/modules/mall/*`, `hosting/*`, `crowdfunding/*`, `vehicles/*`
- Modify: `backend/src/routes/admin-sales-orders.ts`, `hosting-operations.ts`, `crowdfunding-projects.ts`, `admin-vehicles.ts`
- Modify: `backend/src/services/hosting-service.ts` and crowdfunding services
- Modify: `miniprogram/api/hosting.ts`, `crowdfunding.ts`, related pages and shared types
- Test: sales, static-parking and crowdfunding contract tests across backend/admin/miniprogram

**Interfaces:**
- Consumes: vehicle business-use flags, store pricing configuration, order/payment snapshot contracts.
- Produces: formula-based static-parking price payload and vehicle-driven crowdfunding project payload.

- [ ] Step 1: Add failing tests for base price × vehicle multiplier × period discount and vehicle-only crowdfunding listing.
- [ ] Step 2: Remove static-parking package-row editing and crowdfunding manual model form.
- [ ] Step 3: Add vehicle flags and admin configuration; compute and freeze prices server-side.
- [ ] Step 4: Separate mall capability phases and delete UI/API for unimplemented product types.
- [ ] Step 5: Run focused four-end contract tests.

### Task 6: 售后、企业用车与地图位置

**Files:**
- Modify: `admin-console/src/modules/orders/*`, `enterprise/*`
- Modify: `admin-console/src/api/aftersale.ts`, `enterprise.ts`
- Modify: `backend/src/routes/admin-order-aftersale.ts`, `admin-enterprise-bookings.ts`
- Modify: `backend/prisma/schema.prisma` and API docs
- Test: aftersale and enterprise booking contract/UI tests

**Interfaces:**
- Produces: order ID search, address/latitude/longitude/reverse-geocode fields, and rental-valid date-time payloads.

- [ ] Step 1: Add tests for exact order ID/number filtering and date-time boundary validation.
- [ ] Step 2: Implement map selection and reverse-geocode adapter boundary with manual correction support.
- [ ] Step 3: Replace free-form enterprise start time with date-time picker and shared rental validation.
- [ ] Step 4: Run focused tests; mark external map provider and device acceptance as unverified.

### Task 7: 内容、媒体、优惠券和会员配置

**Files:**
- Modify: `admin-console/src/modules/media/MediaLibraryPage.vue`, content/help/community/coupons/membership pages
- Modify: `admin-console/src/api/media-library.ts`, `content.ts`, `help.ts`, `coupons.ts`, `membership.ts`
- Modify: `backend/src/routes/admin-media-library.ts`, `admin-content.ts`, `admin-help.ts`, `admin-coupons.ts`, `admin-membership.ts`, `admin-community.ts`
- Modify: `backend/src/services/media-library-service.ts`, related Prisma models/migrations
- Test: media, help, coupon, membership and community API/UI tests

**Interfaces:**
- Produces: asset ID/folder APIs, single rich-text rental notice, article/category/tag CRUD, coupon template CRUD and membership package/benefit CRUD.

- [ ] Step 1: Add failing tests for asset folder/list/preview selection and CRUD validation for content/marketing resources.
- [ ] Step 2: Remove URL input, historical URL queue, paragraph-array rental notice and protocol duplication.
- [ ] Step 3: Implement thumbnail/preview/folder UI and asset picker integration.
- [ ] Step 4: Add new article/tag, coupon and membership forms with publish/status validation.
- [ ] Step 5: Remove debug API text and run focused tests.

### Task 8: 权限、账号、审核和测试数据隔离

**Files:**
- Modify: `admin-console/src/modules/system/SystemAccountsPage.vue`, `RolesPage.vue`, `SettingsPage.vue`
- Modify: `admin-console/src/api/system.ts`, auth and permission types
- Modify: `backend/src/routes/admin-system.ts`, `admin-action-permissions.ts`, auth routes
- Modify: `backend/prisma/schema.prisma` and migrations
- Delete/modify: approval-flow/SLA and duplicate registration review models/routes/components
- Test: `backend/tests/admin-system.contract.test.ts`, RBAC tests, production test-data guard tests, admin/mobile menu matrix tests

**Interfaces:**
- Produces: unified account review, role/menu/action/data-scope matrix, account disable/restore audit, environment-gated test-data operations.

- [ ] Step 1: Write failing tests for role permission groups and PC/mobile menu visibility by role.
- [ ] Step 2: Remove approval flow, node sign-off, SLA and standalone mobile registration review contracts.
- [ ] Step 3: Add unified account review, disable/restore and immutable audit records.
- [ ] Step 4: Gate test-data routes and UI to development/test only; remove production build exposure.
- [ ] Step 5: Remove duplicate electronic-contract and protocol routes/menus; verify contract-center is the only entry.
- [ ] Step 6: Run system, RBAC and environment guard tests.

### Task 9: 跨端文档、模块 changelog 与最终验收

**Files:**
- Modify: `docs/contract-sync.md`, `跨端共享业务定义.md`, `miniprogram/docs/小程序端API.md`
- Modify: `docs/modules/{tour,cooperation,system,content,media,finance}/CHANGELOG.md`
- Test: full repository test suite and source-hygiene checks

**Interfaces:**
- Consumes: final backend routes, schema, four-end API clients and permissions.
- Produces: current-only contracts and rollback/migration notes.

- [ ] Step 1: Remove deleted endpoints, fields and menus from all documentation and generated/shared types.
- [ ] Step 2: Add versioned changelog entries naming code/schema/API changes, verification, compatibility and rollback notes.
- [ ] Step 3: Run `npm.cmd run lint`.
- [ ] Step 4: Run `npm.cmd run typecheck`.
- [ ] Step 5: Run `npm.cmd test`.
- [ ] Step 6: Run `git diff --check` and exhaustive old-contract search.
- [ ] Step 7: Refresh Codebase Index with `index_codebase`, then confirm `index_status` is `ready`.

## Execution Notes

- Do not stage or modify unrelated existing dirty files: `.codebase-index/`, `MEMORY.md`, `artifacts/`, `outputs/`, `scripts/21rv/`, `yolo11n-seg.pt` and any unrelated changes.
- Do not publish, deploy, alter production data, or run external payment/OSS/map integrations as part of this plan.
- If a deletion reveals a real current caller, stop that task, update the design/spec and add the caller to the same current contract rather than adding a compatibility layer.
