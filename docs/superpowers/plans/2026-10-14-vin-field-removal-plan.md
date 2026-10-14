# VIN 全域字段与历史数据清除实施计划

> 当前执行覆盖（2026-10-14）：核心代码、schema、数据库迁移和四端契约已完成；固定 `daodao_test` 已删除，仓内含 VIN 的合同交付包、私有合同归档和迁移前数据库转储已按用户确认范围清除。历史 migration/changelog 不改写；外部 OSS/第三方归档仍需逐对象核验。微信开发者工具交互、真机/生产验收及最新 structural index 刷新仍未完成。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 在当前未正式运营阶段，彻底移除四端业务运行代码、数据库模型、快照数据和历史数据中的 VIN 字段及 VIN 识别流程；车辆 ID、车牌和已核验的门店/业务形态成为车辆关联依据。

**Architecture:** 保留 `vehicleId` 作为车辆实体唯一关联，保留 `licensePlate` 作为运营展示和现场核对信息；删除 Vehicle、托管申请、静态停放车辆等结构化 VIN 列及相关索引，并通过一次新 migration 清除历史列值/快照键后删除列。历史 migration 文件只保留为不可改写的演进记录，不在业务运行代码中继续引用 VIN。

**Tech Stack:** Prisma/PostgreSQL、Fastify、Vue 3、UniApp/HBuilderX、Vitest、Node.js。

**Spec:** 用户于 2026-10-14 确认“删除所有业务 VIN 字段与历史数据”；此前已确认托管核验和托管电子合同均不以 VIN 为前置条件。

## Global Constraints

- 不修改或删除已应用历史 migration；通过新 migration 完成结构清除。
- 固定 `daodao_test` 已删除，不得恢复或作为测试目标；写入型测试只能使用新建的 `daodao_test_run_*` 临时库。
- `daodao_dev` 迁移前必须完成当前备份、目标库核对、迁移预演和回滚演练；本计划本身不授权执行开发库迁移。
- 不修改静态停放、销售和合同以外无关字段；车牌、车辆 ID、业务形态和审计资产保留。
- 不通过运行时兼容层、双写、别名或隐式回退保留 VIN。
- 历史 migration 和历史审计 changelog 只能按“历史说明”保留，不回写旧 migration；仓内含 VIN 的合同/PDF/备份已清除，外部法律材料须按对象平台权限核验后处理。

## Review Focus

- 静态停放入场必须从提交 VIN 改为已选 `vehicleId`，并继续校验门店、车牌、业务形态和车辆状态。
- 销售现车交付不得再要求 VIN，订单快照不能继续生成或读取 VIN。
- 托管申请、资产快照和电子合同不得继续生成或显示 VIN。
- 既有 JSON 快照中的 VIN 键必须在迁移中清除，不能只删除 Prisma 列。
- 四端类型、页面、测试夹具、seed 和 API 文档不得继续把 VIN 当作当前业务字段。

## Task 1: 建立全域引用与数据清除清单

**Files:**
- Modify: `docs/项目分域盘点-2026-10-11.md`
- Modify: `docs/contract-sync.md`
- Create: `docs/superpowers/plans/2026-10-14-vin-field-removal-plan.md`

- [x] 按 structural index（索引刷新前的可用版本）和精确检索确认结构化列、JSON 快照键、接口参数、展示字段、测试夹具和历史文档引用；最新索引刷新仍需补做。
- [x] 将 `Vehicle.vin`、`HostingOwnerCarApplication.vin`、`StaticParkingVehicle.vin`、销售/托管/合同快照 VIN 键分别标为清除项。
- [x] 明确历史 migration 不改写，新增 migration 负责数据清除和列删除。

## Task 2: 后端契约改为 vehicleId/车牌

**Files:**
- Modify: `backend/src/routes/static-parking-custody.ts`
- Modify: `backend/src/routes/admin-sales-orders.ts`
- Modify: `backend/src/routes/hosting-operations.ts`
- Modify: `backend/src/routes/electronic-contracts.ts`
- Modify: `backend/src/routes/admin-vehicles.ts`
- Modify: `backend/src/services/hosting-service.ts`
- Test: `backend/tests/static-parking-custody.contract.test.ts`
- Test: `backend/tests/admin-sales-orders.contract.test.ts`
- Test: `backend/tests/electronic-contracts.test.ts`
- Test: `backend/tests/hosting.contract.test.ts`

- [x] 静态停放入场请求接收 `vehicleId`，删除按 VIN 查询车辆和写入 VIN 的路径。
- [x] 销售交付按车辆 ID、车型资料、门店、业务形态和占用状态校验，不再要求 VIN。
- [x] 托管运营搜索和响应删除 VIN 条件/字段；合同车辆标识仅使用名称和车牌。
- [x] 销售订单资源快照、托管申请快照和合同固定字段不再生成 VIN。
- [x] 为无 VIN 车辆的静态停放和销售交付补充回归测试。

## Task 3: Prisma schema 与一次性数据迁移

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_remove_vin_fields_and_history/migration.sql`
- Modify: `backend/prisma/seed.ts`
- Modify: `backend/prisma/manual-verification-seed.ts`
- Test: `backend/tests/vin-field-removal.contract.test.ts`

- [x] 删除 Vehicle、HostingOwnerCarApplication、StaticParkingVehicle 的 VIN 列和索引。
- [x] 在删除列前清除业务 JSON 中的 `vin`、`vehicleIdentification` 中的 VIN 拼接内容及历史资产快照 VIN 键。
- [x] 迁移中先删除/改写依赖 VIN 的静态停放唯一索引，再删除列；未以保留库重置或 seed 作为测试准备。
- [x] 更新 seed、手工验收 seed 和所有测试 fixture，使其不再创建 VIN 字段。
- [x] 在临时测试库应用全量 190 条迁移，核对 schema、迁移记录、关键表和 JSON 快照无 VIN。

## Task 4: PC、移动端、小程序和共享类型收口

**Files:**
- Modify: `admin-console/src/api/static-parking.ts`
- Modify: `admin-console/src/api/types/vehicles.ts`
- Modify: `admin-console/src/api/types/hosting.ts`
- Modify: `admin-console/src/modules/vehicles/**`
- Modify: `admin-console/src/modules/hosting/**`
- Modify: `mobile-admin/pages/hosting/static-parking.vue`
- Modify: `mobile-admin/pages/tasks/index.vue`
- Modify: `mobile-admin/utils/api-logic.mjs`
- Modify: `mobile-admin/utils/task-action-logic.mjs`
- Modify: `miniprogram/api/**`
- Modify: `跨端共享业务定义.md`
- Test: corresponding PC/mobile/mini-program contract and unit tests

- [x] 删除所有 VIN 输入、展示、搜索和类型字段；保留车牌和车辆 ID 选择。
- [x] 静态停放 PC/移动端改为车辆选择器或候选车辆接口，不再构造 `intake.vin`。
- [x] 普通租赁取还车现场结果改为车辆 ID/车牌/资产证据，不保留 VIN 参数。
- [x] 小程序公开接口和订单详情不返回 VIN；已清理现行文档中的 VIN 契约描述。
- [x] HBuilderX 生成产物不作为源码修改目标，源码和隔离微信构建已完成；开发者工具交互仍待授权。

## Task 5: 文档、迁移前备份与分批验证

**Files:**
- Modify: `docs/modules/hosting/CHANGELOG.md`
- Modify: `docs/modules/static-parking/CHANGELOG.md`
- Modify: `docs/modules/mall/CHANGELOG.md`
- Modify: `docs/modules/vehicles/CHANGELOG.md`
- Modify: `docs/项目现状总览.md`
- Modify: `docs/文档索引.md`

- [x] 更新核心现行契约、车辆/托管/静态停放 CHANGELOG，删除“当前仍依赖 VIN”的现行结论并保留历史语义。
- [x] 继续清理剩余运行时测试夹具和现行文档中的 VIN 证据；仓内合同/PDF、私有归档和迁移前备份已按用户确认范围清除，历史 migration/changelog 不改写。
- [x] 在开发库迁移前生成备份并记录文件校验值、目标库身份和恢复演练结果。
- [x] 在隔离临时库执行 migration、后端契约、PC、移动端和小程序测试；确认没有临时库残留。
- [x] 核对 `daodao_dev` 迁移前后状态并确认固定 `daodao_test` 已删除；本次执行基于用户已批准的迁移和回滚边界。
- [ ] 修改完成后刷新 structural index 并确认当前分支索引 `ready`。

## Explicitly out of scope until separately authorized

- 生产 Docker 发布、`docker prune` 及其他项目资源清理。
- 未经单独确认的生产数据库 migration、数据删除和 schema 变更。
- 真实微信/支付宝、HBuilderX GUI、真机、生产合同和生产数据库验收。
