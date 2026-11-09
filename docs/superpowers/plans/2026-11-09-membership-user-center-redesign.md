# 会员中心与用户管理联动实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将用户中心与会员中心按方案 B 重构，使用户中心能够直接查看和操作会员权益，会员中心负责全局配置与运营，同时建立可接入租赁业务的权益冻结、核销、返还和退款闭环。

**Architecture:** 用户中心新增单用户会员摘要与权益操作区域，会员中心拆分配置和运营工作区；所有权益变更统一经过带业务来源、幂等键和版本校验的会员权益服务。租赁订单使用冻结的权益快照，取消时恢复原权益并按独立费用规则退款。

**Tech Stack:** Node.js、TypeScript、Fastify、Prisma、MySQL、Vue 3、Element Plus、Vitest、uni-app H5。

**Spec:** `docs/superpowers/specs/2026-11-09-membership-user-center-redesign-design.md`

## Global Constraints

- 用户中心允许直接查看、消耗、冻结、撤销当前用户的会员权益。
- 任何权益操作必须校验权益所属 `accountId` 与当前用户详情目标账号一致。
- 权益类型不能默认按现金处理，必须按类型定义消费者、数量单位、冻结方式和取消返还规则。
- 权益状态机使用 `active → reserved → consumed`，取消/失败可恢复为 `active`。
- 会员订单退款与租赁订单取消返还分开记账，不得互相覆盖。
- 取消返还失败进入 `needs_manual_review`，不得折算为现金或要求用户补款。
- 历史会员订单、历史权益事件和已签合同不重算。
- 写入型测试只使用 `daodao_test_run_*` 临时 MySQL 数据库。
- 不执行真实支付、生产数据、提交、推送或部署。

## Review Focus

- 用户中心跨用户操作必须被拒绝，不能仅依赖前端隐藏按钮。
- 并发消费同一权益时不能超扣，版本冲突必须明确失败。
- 重复冻结、消费、撤销、恢复和退款回调不能重复记账。
- 非金额权益（免费服务、优先预约、押金减免）不能被错误转换为现金折扣。
- 会员中心工作区只加载自身数据，不能因为打开页面触发所有高成本接口。
- 无权限、无数据、过期、错误和小屏布局必须有可验证状态。

---

### Task 1: 建立权益类型、状态和业务来源契约

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Modify: `backend/src/services/membership-service.ts`
- Create/Modify: `backend/src/services/membership-entitlement-service.ts`
- Test: `backend/tests/admin-membership-entitlements.contract.test.ts`

**Interfaces:**
- `reserveMembershipEntitlement(input: { entitlementId; quantity; businessType; businessId; idempotencyKey; expectedVersion })`
- `consumeMembershipEntitlement(input: { entitlementId; quantity; businessType; businessId; idempotencyKey; expectedVersion; operatorId })`
- `releaseMembershipEntitlement(input: { entitlementId; quantity; businessType; businessId; idempotencyKey; reason })`
- `restoreMembershipEntitlement(input: { entitlementId; quantity; businessType; businessId; idempotencyKey; reason })`

- [ ] 增加权益版本/业务来源/预占数量所需字段或等价的条件更新方案。
- [ ] 为 `DISCOUNT`、`COUPON`、`FREE_SERVICE`、`DEPOSIT_WAIVER`、`PRIORITY_BOOKING`、`DEDICATED_SUPPORT` 定义消费者和数量单位。
- [ ] 保留现有后台手工操作语义，但与业务预占/核销区分。
- [ ] 覆盖并发消费、版本冲突、重复幂等键和状态非法转换。

### Task 2: 拆分会员权限并接入后端鉴权

**Files:**
- Modify: `backend/src/routes/admin-action-permissions.ts`
- Modify: 权限注册、默认角色和角色迁移相关文件
- Modify: `backend/src/routes/admin-membership.ts`
- Modify: `admin-console/src/router/routes.ts`
- Modify: `admin-console/src/layouts/app-shell-navigation.ts`
- Test: `backend/tests/admin-membership-entitlements.contract.test.ts`、权限契约测试

**Interfaces:**
- `membership.view`
- `membership.packages.manage`
- `membership.benefits.manage`
- `membership.entitlements.view`
- `membership.entitlements.consume`
- `membership.entitlements.freeze`
- `membership.entitlements.revoke`
- `membership.refunds.create`
- `membership.refunds.review`
- `membership.growth.adjust`

- [ ] 后端每个会员路由使用对应 action 鉴权，不以 `ensurePcAdminUser` 作为唯一保护。
- [ ] 迁移现有管理员角色，避免既有合法管理员突然失权。
- [ ] 前端根据权限显示/禁用按钮，但不把前端状态作为安全边界。
- [ ] 覆盖查看权限与各项操作权限的正反向测试。

### Task 3: 新增用户中心会员摘要接口

**Files:**
- Modify: `backend/src/routes/admin-users.ts`
- Modify: `backend/src/services/membership-service.ts`
- Modify: `admin-console/src/api/users.ts`
- Modify: `admin-console/src/api/types/users.ts`
- Test: `backend/tests/admin-users.contract.test.ts`、会员权益契约测试

**Interface:**

```text
GET /api/admin/v1/users/:id/membership-summary
```

返回 `account`、`membership`、权益统计、权益列表和最近事件；用户不存在 404，非会员返回空套餐与空权益，过期权益读取时完成状态整理。

- [ ] 校验用户 ID 和数据权限范围。
- [ ] 权益默认最近事件 20 条，字段排序稳定。
- [ ] 支持摘要统计：有效、即将过期、已过期、冻结和异常。
- [ ] 覆盖用户不存在、非会员、过期权益、无权限和跨门店数据范围。

### Task 4: 用户中心页面增加会员与权益工作区

**Files:**
- Modify: `admin-console/src/modules/users/pages/UserDetailPage.vue` 或当前用户详情实际页面
- Modify: 用户详情页面逻辑与样式文件
- Modify: `admin-console/src/api/users.ts`、相关类型
- Test: `admin-console/tests/` 用户详情页面流和权限测试

- [ ] 增加会员概览卡片、有效权益表、最近事件和操作入口。
- [ ] 消耗、冻结、撤销使用抽屉/确认框，展示当前状态、影响和原因。
- [ ] 撤销必须二次确认；成功后局部刷新权益和事件。
- [ ] 覆盖加载骨架、空态、错误、无查看权限、无操作权限、过期和小屏布局。

### Task 5: 重构会员中心信息架构与 UI

**Files:**
- Modify: `admin-console/src/modules/membership/pages/MembershipPackagesPage.vue`
- Modify: `admin-console/src/modules/membership/membership-page-logic.ts`
- Modify: `admin-console/src/api/membership.ts`
- Modify: `admin-console/src/api/types/membership.ts`
- Test: `admin-console/tests/` 会员中心页面、API 和响应式布局测试

- [ ] 将现有长页面拆为配置中心、用户权益、会员订单、会员退款、成长值台账工作区。
- [ ] 每个工作区只在激活时加载对应接口；保留刷新、筛选、分页和错误重试。
- [ ] 统一卡片、表格、状态标签、空态、抽屉、危险操作确认和间距。
- [ ] 按设计线框实现桌面端和小屏响应式布局，避免横向溢出。
- [ ] 运营查询增加 `accountId`、状态、权益类型、即将过期和分页参数，页大小上限 50。

### Task 6: 接入租赁权益选择、冻结和支付核销

**Files:**
- Modify: `backend/src/routes/v1/orders.ts`、租赁报价相关路由
- Modify: `backend/src/services/vehicle-rental-pricing-service.ts` 或租赁定价边界服务
- Modify: `backend/src/services/membership-entitlement-service.ts`
- Modify: `miniprogram` 租赁确认/支付页面和 API 类型
- Test: 租赁报价、订单创建、支付成功契约测试

- [ ] 报价接口只返回当前用户可用且符合权益类型规则的权益。
- [ ] 创建订单时冻结 `membershipBenefits` 快照，包括 entitlementId、benefitId、类型、数量、折扣或服务影响和来源。
- [ ] 支付成功后从 reserved 转为 consumed；支付失败或超时释放预占。
- [ ] 非金额权益不得进入现金折扣字段。
- [ ] 覆盖重复支付、支付超时、权益过期、并发预占和库存冲突。

### Task 7: 接入取消退款与会员权益原路返还

**Files:**
- Modify: `backend/src/services/rental-order-rules.ts`
- Modify: `backend/src/routes/v1/orders.ts`、`backend/src/routes/admin-orders.ts`
- Modify: `backend/src/services/online-payment-service.ts`
- Modify: `backend/src/services/membership-entitlement-service.ts`
- Modify: `admin-console` 与 `miniprogram` 订单退款摘要展示
- Test: 取消退款、权益返还、重复回调和异常复核契约测试

- [ ] 押金全额退款。
- [ ] 优惠券和会员权益按冻结快照原路返还。
- [ ] 租金、附加服务费、门店服务费、保险等非押金费用按取消标准等比例退款。
- [ ] 会员订单退款与租赁订单取消返还使用不同业务来源和唯一幂等键。
- [ ] 权益已过期、已撤销或已被其他业务消耗时进入 `needs_manual_review`，不折算现金。
- [ ] 原订单终止，后续新订单不得读取或修改原订单结算。

### Task 8: 文档、版本记录与全量验收

**Files:**
- Modify: `docs/modules/membership/CHANGELOG.md` 或实际会员模块 CHANGELOG
- Modify: `docs/contract-sync.md`、会员 API 文档和租赁跨端文档
- Test/Verify: 后端、PC、小程序和数据库验证

- [ ] 更新会员模块调用链、权限、状态机和异常处理文档。
- [ ] 更新跨端契约和租赁权益退款规则。
- [ ] 运行：
  - `npm.cmd --prefix backend run typecheck`
  - `npm.cmd --prefix admin-console run typecheck`
  - `npm.cmd run lint:code`
  - 会员权益和权限契约测试
  - 租赁退款和在线退款生命周期测试
  - `npm.cmd --prefix miniprogram run build:h5`
  - `git diff --check`
- [ ] 记录真实支付、生产数据、真机和 HBuilderX 产物未覆盖边界。

## 回滚边界

- 每个任务保持文件和迁移边界，不覆盖其他未提交修改。
- 数据库迁移不得删除历史权益事件和历史会员订单。
- 权限迁移必须保留可审计的旧角色映射，失败时可恢复原授权。
- 不回滚或删除生产资金、权益和审计记录。

