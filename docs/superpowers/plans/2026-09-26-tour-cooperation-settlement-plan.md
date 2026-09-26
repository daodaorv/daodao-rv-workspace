# 旅游产品、合作方供应目录与结算中心 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将合作方、供应产品、旅游产品、订单费用、分润、供应商应付、媒体和结算账户收敛到一条可验证的业务链路，并兼容旧导游/路线目录数据。

**Architecture:** 以 `CooperationPartner` 为主体，新增合作方供应产品和旅游产品供应明细；订单创建时生成不可变费用/成本/归因快照，支付后分别进入分润与供应商应付台账。旧目录停止写入但保留读取，媒体统一通过 `FileAsset` 与 OSS 适配层管理。

**Tech Stack:** Fastify、Prisma/PostgreSQL、Vue 3、Element Plus、Vitest、Playwright、现有 OSS SDK。

**Spec:** `docs/superpowers/specs/2026-09-26-tour-cooperation-settlement-design.md`

## Global Constraints

- 保留历史订单和旧目录数据，不做破坏性删除。
- 金额以分存储、元返回；比例以整数基点存储。
- 后端、PC 管理端、移动管理端、小程序和文档契约必须同步。
- 每批更新对应 `docs/modules/<module>/CHANGELOG.md`。
- 完成前运行 `npm run lint`、`npm run typecheck`、`npm test`。

## Review Focus

- 一个旅游产品关联多个供应方，订单冻结后修改目录不得改变历史订单。
- 成人费、儿童费、保险费、附加服务费的分润排除规则与供应成本必须分别计算。
- 旧导游/路线目录迁移失败时必须可报告、可重试，不能静默丢失。
- 媒体资产被业务引用时不得删除；OSS 不可用时本地上传仍可审计。
- 合作方可覆盖全部门店或指定门店，结算付款必须引用有效默认账户。

### Task 1: 合作方供应产品与旅游供应明细模型

**Files:**
- Create: `backend/prisma/migrations/<timestamp>_tour_supplier_catalog/migration.sql`
- Modify: `backend/prisma/schema.prisma`
- Modify: `backend/src/routes/cooperation-management.ts`
- Modify: `backend/src/routes/tours.ts`
- Modify: `backend/src/services/tour-service.ts`
- Test: `backend/tests/cooperation-supplier-products.contract.test.ts`
- Test: `backend/tests/admin-tours-suppliers.contract.test.ts`

**Interfaces:**
- `CooperationSupplierProduct`：`partnerId`, `code`, `name`, `serviceType`, `businessType`, `pricingUnit`, `adultCostCents`, `childCostCents`, `fixedCostCents`, `status`, `effectiveFrom`, `effectiveTo`, `assetIds`。
- `TourSupplierLine`：`tourId`, `supplierProductId`, `role`, `costRule`, `basisPoints`, `effectiveFrom`, `effectiveTo`, `status`。
- `GET/POST/PATCH /admin/v1/cooperation/partners/:id/supplier-products`。
- `GET/POST/PATCH/DELETE /admin/v1/tours/:id/suppliers`。
- `POST /admin/v1/tours` 创建旅游产品，创建和编辑使用同一校验函数。

- [ ] 写失败契约测试：创建供应产品、同一合作方编码唯一、关联多个旅游供应明细、停用供应产品阻止新订单读取。
- [ ] 添加 Prisma 模型、索引、唯一约束和迁移报告表。
- [ ] 添加合作方供应产品 CRUD 与生效期校验。
- [ ] 添加旅游产品创建接口和供应明细接口；禁止新接口写入旧单值供应字段作为唯一事实源。
- [ ] 在旅游订单创建服务中解析有效供应明细并写入 `supplierCostSnapshot`。
- [ ] 运行两个后端专项测试并刷新 codebase index。

### Task 2: PC 旅游产品与合作方档案

**Files:**
- Modify: `admin-console/src/api/cooperation.ts`
- Modify: `admin-console/src/api/tour.ts`
- Modify: `admin-console/src/modules/tour/pages/TourResourcesPage.vue`
- Modify: `admin-console/src/modules/tour/tour-resources-page-logic.ts`
- Modify: `admin-console/src/modules/cooperation/CooperationPartnersPage.vue`
- Modify: `admin-console/src/modules/cooperation/CooperationDirectoriesPage.vue`
- Test: `admin-console/tests/tour-resources-page-flow.spec.ts`
- Test: `admin-console/tests/cooperation.api.spec.ts`

- [ ] 先写 UI/API 失败测试：显示“新增旅游产品”、供应方远程筛选、多供应明细、旧目录只读提示。
- [ ] 实现新增旅游产品和共用编辑表单。
- [ ] 将供应商和供应产品改为下拉搜索，禁止手填名称/编码。
- [ ] 在合作方详情增加供应产品目录、角色和供应关系管理。
- [ ] 隐藏旧目录新增操作，保留历史读取和迁移提示。
- [ ] 运行 PC 专项测试并刷新索引。

### Task 3: 保险、附加服务与费用分润快照

**Files:**
- Create: `backend/prisma/migrations/<timestamp>_tour_fee_catalog/migration.sql`
- Modify: `backend/prisma/schema.prisma`
- Modify: `backend/src/services/tour-service.ts`
- Modify: `backend/src/routes/v1/tours.ts`
- Modify: `miniprogram/api/tour.ts`
- Modify: `miniprogram/pages/business/tour/booking.vue`
- Test: `backend/tests/tour-fee-catalog.contract.test.ts`
- Test: `miniprogram/tests/contract/p2-tourism-contract.test.mjs`

- [ ] 写失败测试：后台维护保险/附加服务、试算与创建金额一致、排除项不进入分润、订单保存可读名称。
- [ ] 建立费用目录和适用旅游产品关系。
- [ ] 将小程序硬编码费用改为读取后端目录，保留旧订单兼容字段。
- [ ] 在订单创建事务中冻结费用、供应成本和分润排除规则。
- [ ] 验证退款按快照幂等调整。

### Task 4: 媒体中心与 OSS 镜像

**Files:**
- Create: `backend/src/services/media-library-service.ts`
- Modify: `backend/prisma/schema.prisma`
- Modify: `backend/src/lib/upload-asset.ts`
- Create: `backend/src/routes/admin-media-library.ts`
- Modify: `backend/src/app.ts`
- Create: `admin-console/src/modules/media/MediaLibraryPage.vue`
- Create: `admin-console/src/api/media-library.ts`
- Modify: `admin-console/src/modules/tour/pages/TourResourcesPage.vue`
- Test: `backend/tests/media-library.contract.test.ts`
- Test: `admin-console/tests/media-library.spec.ts`

- [ ] 写失败测试：本地上传、OSS 镜像状态、列表筛选、被引用资产不可删除。
- [ ] 扩展 `FileAsset` 元数据并实现媒体库服务。
- [ ] 添加上传、OSS 浏览/同步、引用和删除保护接口。
- [ ] 增加 PC 媒体中心和旅游图片选择器。
- [ ] 在 OSS 不可用时返回可审计的 pending 状态，不阻塞本地资产保存。

### Task 5: 渠道码、门店范围、结算账户与车辆入口

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Modify: `backend/src/routes/cooperation-management.ts`
- Modify: `admin-console/src/modules/cooperation/CooperationPartnersPage.vue`
- Modify: `admin-console/src/modules/cooperation/DistributionChannelCodesPage.vue`
- Modify: `admin-console/src/modules/vehicles/pages/AdminVehiclesPage.vue`
- Modify: `admin-console/src/router/routes.ts`
- Test: `backend/tests/cooperation-channel-attribution.contract.test.ts`
- Test: `admin-console/tests/admin-vehicles-page-flow.spec.ts`

- [ ] 写失败测试：全部门店/指定门店互斥、合作方创建生成渠道码、默认结算账户可被付款引用、车辆新增入口可提交。
- [ ] 将渠道码操作并入合作方详情，旧页面改为跳转兼容。
- [ ] 增加结构化门店范围和校验。
- [ ] 补齐合作方结算账户必填检查和付款引用检查。
- [ ] 接入车辆创建页面、权限和保存后刷新。

### Task 6: 结算中心审计与兼容收口

**Files:**
- Modify: `admin-console/src/modules/finance/pages/SettlementCenterPage.vue`
- Modify: `admin-console/src/api/commission.ts`
- Modify: `admin-console/src/api/supplier-settlements.ts`
- Modify: `backend/src/routes/admin-commission.ts`
- Modify: `backend/src/routes/admin-supplier-settlements.ts`
- Create: `backend/prisma/migrations/<timestamp>_retire_legacy_tour_directories/migration.sql`
- Modify: `docs/modules/cooperation/CHANGELOG.md`
- Modify: `docs/contract-sync.md`
- Modify: `跨端共享业务定义.md`
- Test: `backend/tests/tour-settlement-reconciliation.contract.test.ts`
- Test: `admin-console/tests/settlement-query.spec.ts`

- [ ] 写失败测试：分润、供应商应付、应收不能混账；退款调整幂等；结算账户和付款凭证校验。
- [ ] 补齐结算中心筛选、来源、快照和调整展示。
- [ ] 执行旧目录迁移报告，停止旧 POST 写入，保留 GET 兼容窗口。
- [ ] 更新模块 changelog、跨端契约和回滚说明。
- [ ] 运行全套 lint/typecheck/test、数据库迁移检查和必要的浏览器回归。

## Execution Notes

实现顺序严格按 Task 1 到 Task 6。每个任务完成后先跑任务级测试，再刷新 `codebase-index` 并确认索引就绪；不得在旧目录迁移未完成前删除其表或历史字段。生产 OSS、真实支付、银行付款、微信开发者工具、真机和生产迁移另列为外部验收，不以本地自动化替代。
