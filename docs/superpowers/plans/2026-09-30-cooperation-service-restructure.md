# 合作与服务业务重整实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将合作方资料与报价、平台分润、服务申请与执行、订单售后重新划界，并在四端实现合作商报价审核通过后才能用于新订单。

**Architecture:** `ServiceCatalogItem` 继续作为平台标准服务字典；合作方档案新增版本化服务报价与审核状态；服务申请和服务工单统一为“服务中心”操作入口，但保留不同数据职责；订单确认冻结报价、收费、执行应付和分润快照。旧 `CooperationBusinessRule` 不再作为新订单收费入口，完成引用迁移后下线菜单和写入路径。

**Tech Stack:** PostgreSQL、Prisma、Fastify、Vue 3、Element Plus、移动管理端 UniApp、小程序 API/页面、Vitest。

**Spec:** 本次对话中用户确认的四项整改方向及“合作商报价必须经平台审核后才能用于新订单”。

## Global Constraints

- 合作商报价只能提交草稿，平台审核通过并在有效期内才可用于新订单。
- 已确认订单必须保存报价版本和金额快照，后续改价不能回写历史订单。
- 不合并应收、执行应付、售后费用和分润台账。
- 用户界面和运营文档统一使用中文；内部稳定编码只在必要的技术字段显示。
- 保留真实历史业务记录；删除旧实现前检查四端调用、权限、测试、seed/fixture 和迁移。
- 不发布、不修改生产数据；正式环境迁移前必须生成迁移报告并人工复核。

## Review Focus

- 待审核、驳回、停用、过期报价不能创建新订单。
- 已审核报价被新版本替换时，旧订单仍保持原快照。
- 合作商只能维护自己的服务和门店范围，不能批准自己的报价。
- 服务订单重复提交和服务工单重复创建必须幂等。
- 售后异常、人工发布和合作商预约都能进入服务中心且来源可追溯。

---

### Task 1: 报价版本与审核数据模型

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_partner_service_quotes/migration.sql`
- Test: `backend/tests/cooperation-service-capabilities.contract.test.ts`
- Modify: `scripts/service-migration-report.mjs`

**Interfaces:**
- Produces `CooperationPartnerServiceQuote`，字段包含 `partnerId`、`serviceCatalogItemId`、`storeScopeMode`、`storeIdsSnapshot`、`priceCents`、`pricingUnit`、`status`、`validFrom`、`validTo`、审核人和版本号。
- `status` 使用 `draft|pending_review|approved|rejected|inactive`；只有 `approved` 且在有效期内可被订单查询。

- [ ] 增加报价表、唯一版本约束和审核审计字段。
- [ ] 添加服务端查询“当前可用报价”的唯一函数和数据库索引。
- [ ] 添加迁移报告中的报价异常计数。
- [ ] 编写并运行报价状态和版本快照失败测试。

### Task 2: 后端合作方自助报价 API 与订单校验

**Files:**
- Modify: `backend/src/routes/v1/cooperation-partner-services.ts`
- Modify: `backend/src/routes/cooperation-management.ts`
- Modify: `backend/src/routes/cooperation-service-orders.ts`
- Create/Modify: `backend/src/services/cooperation-service-quotes.ts`
- Test: `backend/tests/cooperation-service-capabilities.contract.test.ts`
- Test: `backend/tests/cooperation-service-orders.contract.test.ts`

**Interfaces:**
- 合作商：`GET/POST/PATCH /api/v1/cooperation/my-service-quotes`，只能访问自己的报价。
- 平台：`GET /api/admin/v1/cooperation/partners/:id/service-quotes`、`POST .../:quoteId/review`。
- 新订单创建必须校验 `quoteId` 指向已审核、有效、门店匹配的报价，并写入 `quoteSnapshot`。

- [ ] 先写待审核报价拒绝下单、审核后允许下单、改价不影响旧订单的失败测试。
- [ ] 实现合作商草稿/提交接口和平台审核接口。
- [ ] 将订单创建从旧 `ruleId` 收费入口迁移到报价快照与平台分润方案。
- [ ] 保留旧订单读取所需的 `ruleSnapshot`，新订单不再创建新 `CooperationBusinessRule` 引用。

### Task 3: 服务订单与统一服务工单合并为服务中心

**Files:**
- Modify: `backend/src/routes/cooperation-service-orders.ts`
- Modify: `backend/src/routes/admin-service-work-orders.ts`
- Modify: `backend/src/services/service-work-order-service.ts`
- Modify: `admin-console/src/layouts/app-shell-navigation.ts`
- Modify: `admin-console/src/router/routes.ts`
- Create/Modify: `admin-console/src/modules/cooperation/ServiceCenterPage.vue`
- Test: `backend/tests/service-work-orders.contract.test.ts`

**Interfaces:**
- 服务中心详情统一展示申请、价格、来源、派工、执行、验收和结算阶段。
- `CooperationServiceOrder` 继续保存交易申请；`ServiceWorkOrder` 继续保存执行过程；通过 `workOrderId` 和来源快照关联。

- [ ] 写服务预约自动生成工单、人工工单、售后回链和重复请求幂等测试。
- [ ] 合并 PC 菜单和路由入口；旧路由在确认无外部依赖后重定向到服务中心。
- [ ] 删除重复的“发布服务订单/发布服务工单”入口，改为按来源和当前阶段操作。
- [ ] 将内部服务编码、来源类型、状态、执行主体统一转换为中文展示。

### Task 4: 合作方档案内嵌服务目录与报价

**Files:**
- Modify: `admin-console/src/modules/cooperation/CooperationPartnersPage.vue`
- Modify: `admin-console/src/api/cooperation.ts`
- Modify: `mobile-admin/pages/partner-services/index.vue` or existing partner module
- Modify: `miniprogram/api/cooperation.ts`
- Create/Modify: `miniprogram/pages/profile-sub/cooperation-services.vue`
- Test: PC/mobile/miniprogram contract tests

- [ ] PC 合作方详情增加服务能力、报价版本、门店范围和审核状态。
- [ ] 小程序增加合作商自己的报价提交、版本列表和审核结果。
- [ ] 移动管理端只显示所属合作方可操作数据；执行人员继续使用服务中心执行工单。
- [ ] 所有下拉使用合作方档案、门店和标准服务目录真实数据，不允许手填内部 ID。

### Task 5: 分润方案独立与旧收费规则下线

**Files:**
- Modify: `admin-console/src/modules/cooperation/CooperationRulesPage.vue`
- Modify: `admin-console/src/modules/cooperation/CommissionSettlementPage.vue`
- Modify: `backend/src/routes/cooperation-management.ts`
- Modify: `backend/src/services/cooperation-rules.ts`
- Modify: `admin-console/src/layouts/app-shell-navigation.ts`
- Modify: `docs/contract-sync.md`
- Modify: `docs/modules/cooperation/CHANGELOG.md`

- [ ] 将入口重命名为“分润方案”，只维护平台分润参与方、比例、版本和审批。
- [ ] 新订单不再依赖“历史合作收费规则”页面的写入接口。
- [ ] 迁移仍被引用的规则内容到报价/定价快照，保留历史快照读取。
- [ ] 下线旧菜单、旧新增入口和权限声明；迁移后无新写入路径。

### Task 6: 四端契约、权限、迁移和全量验证

**Files:**
- Modify: `docs/contract-sync.md`
- Modify: `docs/项目现状总览.md`
- Modify: `跨端共享业务定义.md`
- Modify: `miniprogram/docs/小程序端API.md`
- Modify: `docs/modules/cooperation/CHANGELOG.md`

- [ ] 更新四端 API、状态机、权限和菜单职责。
- [ ] 串行执行 Prisma 迁移、后端合同测试、PC/mobile typecheck/lint、小程序 UI/契约测试。
- [ ] 刷新 codebase index 并确认分支、索引状态和工作树。
- [ ] 只在本地 Docker/开发库验证；单独列出真机、微信工具和生产迁移边界。
