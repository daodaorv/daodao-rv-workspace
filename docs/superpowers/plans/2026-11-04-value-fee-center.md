# 费用中心字段重构实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将费用中心统一为 `feeType` 主板块模型，并让“不参与分润”统一排除所有分润和优惠。

**Architecture:** 以后端 Prisma 与共享契约为单一数据模型，四端消费同一字段；费用配置变更通过一次迁移直接重写当前未运营数据结构，订单费用继续保存创建时快照。

**Tech Stack:** Prisma、MySQL、Fastify/TypeScript、Vue、uni-app、Vitest/契约测试。

**Spec:** `docs/superpowers/specs/2026-11-04-value-fee-center-design.md`

## Global Constraints

- 费用类型只使用 `feeType`；不得保留 `group` 或独立费用板块。
- 删除 `commissionExclusionReason`。
- “不参与分润”同时表示不参与所有分润和所有优惠。
- 不增加历史兼容层、双写或旧接口别名。
- 不覆盖当前工作区其他未提交修改。

## Review Focus

- API 请求/响应不再出现旧字段：由后端契约测试覆盖。
- 费用类型枚举在四端一致：由共享契约和前端运行时测试覆盖。
- 不参与分润费用不进入任何优惠计算：由定价服务测试覆盖。
- 迁移后索引和字段一致：由 Prisma 校验和迁移检查覆盖。
- 历史订单费用快照不被配置改写：由订单费用测试覆盖。

### Task 1: 后端数据模型与费用服务

**Files:** `backend/prisma/schema.prisma`、新迁移、`backend/src/services/value-fee-service.ts`、相关路由和测试。

- [ ] 删除 ValueFee 的 `group`、`commissionExclusionReason`，统一不参与字段命名和语义。
- [ ] 将费用类型校验固定为门店服务、保障服务、增值服务、其他服务对应的内部值。
- [ ] 更新查询、创建、更新、费用快照和优惠/分润计算。
- [ ] 更新后端契约、HTTP 和服务测试。

### Task 2: 共享契约与小程序

**Files:** `miniprogram/utils/value-fee-contract.ts`、订单详情费用组件和类型、契约测试。

- [ ] 删除旧字段类型和费用板块展示。
- [ ] 按费用类型分组展示费用名称、金额及不参与分润/优惠标识。
- [ ] 验证订单费用计算和快照字段。

### Task 3: PC 与移动管理端

**Files:** PC 费用中心页面/逻辑/API/测试，移动管理端费用中心/API/类型。

- [ ] 表单只展示最终字段，费用类型使用统一枚举。
- [ ] 删除费用板块、参与车主分润和剔除原因旧文案及逻辑。
- [ ] 增加“不参与分润”说明并同步校验。

### Task 4: 文档与模块变更记录

**Files:** `docs/modules/rental/CHANGELOG.md`、跨端契约或费用中心文档。

- [ ] 记录字段、API、迁移和四端行为变化、验证证据与回滚边界。

### Task 5: 验证

- [ ] 运行后端定向测试、前端定向测试、lint、typecheck、相关构建。
- [ ] 检查工作区差异，确认没有覆盖无关未提交修改。
