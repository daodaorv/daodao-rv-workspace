# 车辆主数据与车辆级定价实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将车型库、品牌库、车辆业务形态、车辆成本和车辆级租赁定价切换到统一的新架构。

**Architecture:** 车型库为纯分类字典，品牌库为录入资料库，Vehicle 为唯一业务主体。成本和租赁报价均按 Vehicle 记录并以快照冻结到订单。

**Tech Stack:** Prisma/PostgreSQL、Fastify、Vue 3、UniApp、Vitest。

**Spec:** docs/superpowers/specs/2026-09-24-vehicle-master-data-pricing-design.md

## Global Constraints

- 历史数据只通过一次性迁移进入新结构。
- 业务代码不保留旧字段双读、双写或运行时兜底。
- 车型库和品牌库不得作为订单、库存、价格或成本主体。
- 用户界面文案使用中文。
- 每个节点补充后端契约测试和对应端测试。

## Review Focus

- 旧车辆记录无法推导成本时必须进入补录清单，不能伪造金额。
- 一台车辆可同时具有多个业务形态。
- 品牌库更新不得隐式覆盖车辆快照。
- 重叠季节规则必须按优先级确定唯一结果。
- 已生成订单不得因新价格或成本规则改变。

### Task 1: 新数据模型与历史迁移

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_vehicle_master_data_pricing/migration.sql`
- Create: `backend/prisma/migrate-vehicle-master-data.ts`
- Test: `backend/tests/vehicle-master-data-migration.contract.test.ts`

- [ ] 增加车型分类、品牌型号资料、车辆业务形态、车辆成本记录、价格规则和订单价格快照模型。
- [ ] 编写一次性迁移，将现有车辆资料转换到新字段并输出无法推导的成本补录清单。
- [ ] 删除业务运行对旧字段语义的依赖。
- [ ] 运行 Prisma 生成和迁移契约测试。

### Task 2: 后端车辆、品牌和成本接口

**Files:**
- Modify: `backend/src/routes/admin-vehicles.ts`
- Create: `backend/src/routes/admin-brand-models.ts`
- Create: `backend/src/services/vehicle-cost-service.ts`
- Modify: `backend/src/routes/fulfillment.ts`
- Modify: `backend/src/routes/static-parking-custody.ts`
- Test: `backend/tests/admin-vehicles.contract.test.ts`

- [ ] 将车型接口收敛为分类字典。
- [ ] 新增品牌资料 CRUD、复制填充和确认沉淀接口。
- [ ] 车辆接口改用 `vehicleType`、`businessForms` 和车辆快照。
- [ ] 新增四类成本维护及有效期校验。
- [ ] 托管、静态托管和销售选择全部按车辆 ID 工作。

### Task 3: 统一租赁报价和订单快照

**Files:**
- Create: `backend/src/services/vehicle-rental-pricing-service.ts`
- Modify: `backend/src/routes/v1/orders.ts`
- Modify: `backend/prisma/schema.prisma`
- Test: `backend/tests/vehicle-rental-pricing.contract.test.ts`
- Test: `backend/tests/orders.contract.test.ts`

- [ ] 实现基础价、城市调整、季节调整、自定义调整的确定性报价。
- [ ] 对重叠规则按优先级选择唯一规则。
- [ ] 下单时冻结价格、成本、车辆和业务形态快照。
- [ ] 续租按新日期区间重新报价。
- [ ] 删除直接读取当前车辆日租价计算已生成订单的路径。

### Task 4: PC 管理端

**Files:**
- Modify: `admin-console/src/modules/vehicles/pages/AdminVehiclesPage.vue`
- Modify: `admin-console/src/modules/vehicles/admin-vehicles-page-logic.ts`
- Modify: `admin-console/src/api/vehicles.ts`
- Create: `admin-console/src/modules/vehicles/pages/BrandModelLibraryPage.vue`
- Test: `admin-console/tests/admin-vehicles-page-flow.spec.ts`

- [ ] 车辆库作为默认入口。
- [ ] 车型库改为纯分类维护。
- [ ] 新增品牌库页面和资料填充流程。
- [ ] 车辆录入支持业务形态多选和四类成本。
- [ ] 增加车辆级价格预览和调价入口。

### Task 5: 移动端、小程序和契约同步

**Files:**
- Modify: `mobile-admin/src/**`（实际车辆和托管录入路径）
- Modify: `miniprogram/api/**`
- Modify: `miniprogram/pages/order/**`
- Modify: `miniprogram/types/**`
- Modify: `跨端共享业务定义.md`
- Modify: `docs/contract-sync.md`
- Test: `mobile-admin/tests/**`
- Test: `miniprogram/tests/contract/**`

- [ ] 移动端录入按车辆 ID、车型分类和业务形态工作。
- [ ] 小程序租赁详情和下单读取统一报价。
- [ ] 订单详情和续租读取冻结快照。
- [ ] 同步四端字段、枚举和接口文档。

### Task 6: 删除旧代码与全量验证

**Files:**
- Modify: all affected backend/admin/mobile/miniprogram files
- Test: existing repository suites

- [ ] 删除旧 `businessUses` 运行时读写、旧车型模板业务选择器和直接 `dailyPrice` 报价路径。
- [ ] 搜索确认无旧语义残留。
- [ ] 运行 `npm run lint`、`npm run typecheck`、`npm test`。
- [ ] 运行四端专项契约测试并记录未覆盖边界。
