# Order Lifecycle Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 重建租赁、营地、旅游三条订单生命周期，让支付审核、订单执行、售后、跨订单调度、移动端现场执行和后台状态机形成一致闭环。

**Architecture:** 先修后端共享状态迁移，再同步 PC 管理端与移动管理端入口、文案、约束和测试。普通租赁主链路回收到订单详情页执行区，跨订单调度退回为批量调度与异常兜底台；托管核验与托管自用继续保留在托管中心独立闭环。

**Tech Stack:** Fastify、Prisma、Vue 3、Element Plus、Vitest、Playwright

---

## 文件边界

### 后端
- Modify: `backend/src/routes/payment-review.ts`
- Modify: `backend/src/routes/fulfillment.ts`
- Modify: `backend/src/services/campsite-service.ts`
- Modify: `backend/src/routes/v1/campsites.ts`
- Modify: `backend/src/routes/campsites.ts`
- Modify: `backend/src/services/tour-service.ts`
- Modify: `backend/src/routes/v1/tours.ts`
- Modify: `backend/src/routes/tours.ts`

### PC 管理端
- Modify: `admin-console/src/api/types.ts`
- Modify: `admin-console/src/modules/orders/review-follow-up.ts`
- Modify: `admin-console/src/modules/orders/order-utils.ts`
- Modify: `admin-console/src/modules/orders/order-review-page-logic.ts`
- Modify: `admin-console/src/modules/orders/pages/OrderReviewPage.vue`
- Modify: `admin-console/src/modules/orders/order-detail-page-logic.ts`
- Modify: `admin-console/src/modules/orders/pages/OrderDetailPage.vue`
- Modify: `admin-console/src/modules/fulfillment/task-page-logic.ts`
- Modify: `admin-console/src/modules/fulfillment/pages/FulfillmentTasksPage.vue`
- Modify: `admin-console/src/modules/campsite/campsite-bookings-page-logic.ts`
- Modify: `admin-console/src/modules/campsite/pages/CampsiteBookingsPage.vue`
- Modify: `admin-console/src/modules/tour/tour-bookings-page-logic.ts`
- Modify: `admin-console/src/modules/tour/pages/TourBookingsPage.vue`

### 移动管理端
- Modify: `mobile-admin/utils/task-page-logic.mjs`
- Modify: `mobile-admin/pages/tasks/index.vue`

### 测试与文档
- Modify: `backend/tests/payments.contract.test.ts`
- Modify: `backend/tests/fulfillment.contract.test.ts`
- Modify: `backend/tests/campsite.contract.test.ts`
- Modify: `backend/tests/tour.contract.test.ts`
- Modify: `backend/tests/admin-campsites.contract.test.ts`
- Modify: `backend/tests/admin-tours.contract.test.ts`
- Modify: `admin-console/tests/order-review-flow.spec.ts`
- Modify: `admin-console/tests/order.api.spec.ts`
- Modify: `admin-console/tests/order-detail-page-flow.spec.ts`
- Modify: `admin-console/tests/fulfillment-page-flow.spec.ts`
- Modify: `admin-console/tests/campsite-bookings-page-flow.spec.ts`
- Modify: `admin-console/tests/tour-bookings-page-flow.spec.ts`
- Modify: `docs/contract-sync.md`
- Modify: `docs/项目现状总览.md`
- Modify: `跨端共享业务定义.md`

## 目标业务口径

### 1. 普通租赁订单
- `pending`：待支付
- `paid`：已支付待运营确认
- `confirmed`：已确认，允许分配执行资源
- `ready`：车辆与门店执行准备完成，待现场交付
- `in_use`：已交付，租赁中
- `completed`：已还车，订单闭环完成
- `cancelled` / `refunded`：取消 / 退款

约束：
- 支付审核通过后，订单应从 `paid` 进入 `confirmed`，而不是直接进入 `ready`。
- `pickup` 任务创建时订单仍可保持 `confirmed`。
- `pickup` 任务被指派且进入 `accepted` 或 `in_progress` 后，订单应进入 `ready`。
- `pickup` 完成后订单进入 `in_use`。
- `return` 完成后订单进入 `completed`。
- 清洁、维修、保养、巡检继续作为履约任务或售后任务，不新增共享订单状态。

### 2. 履约职责分工
- `/orders` 与 `/orders/:id`：普通租赁主执行台。
- `/orders/aftersale`：续租、故障、事故、赔付、费用、供应商结算。
- `/fulfillment/tasks`：跨订单调度、批量派工、异常兜底、整备统筹。
- `托管核验` 与 `托管自用`：继续在托管中心处理，不混入普通租赁。

### 3. 营地订单
- `pending_payment`：待支付
- `paid`：已支付待营地确认
- `confirmed`：已确认待入住
- `checked_in`：已入住
- `checked_out`：已离营待收尾
- `completed`：已完成
- `cancelled`：已取消

约束：
- 支付成功进入 `paid`。
- 管理端确认后进入 `confirmed`。
- 入住/离营动作由管理端推进，不新增假页面。
- 已确认及已入住订单占用库存；取消与完成释放可售视角。

### 4. 旅游订单
- `pending_payment`：待支付
- `paid`：已支付待成团/待确认
- `confirmed`：已确认待出发
- `departed`：已出发 / 行程中
- `completed`：已完成
- `cancelled`：已取消

约束：
- 订单状态和团期状态并存。
- 团期 `confirmed` 后，订单可进入 `confirmed`。
- 团期 `departed` 后，订单可进入 `departed`。
- 团期 `completed` 后，订单可进入 `completed`。

## 实施任务

### Task 1: 修复普通租赁主状态机

**Files:**
- Modify: `backend/src/routes/payment-review.ts`
- Modify: `backend/src/routes/fulfillment.ts`
- Test: `backend/tests/payments.contract.test.ts`
- Test: `backend/tests/fulfillment.contract.test.ts`

- [ ] **Step 1: 调整支付审核通过状态迁移**

将 `/api/admin/v1/payments/review` 审核通过后的 `orderStatus` 从 `ready` 改为 `confirmed`，日志文案改成“进入订单执行待指派/待准备”，保留自动创建或复用 `pickup` 任务。

- [ ] **Step 2: 收紧 pickup 创建条件**

将 `pickup` 任务创建条件从 `paid|confirmed|ready` 收紧为 `confirmed|ready`，避免未确认订单直接进入取车执行。

- [ ] **Step 3: 在 pickup 派工推进时写回 ready**

在履约任务状态流转中补充规则：当 `pickup` 任务首次进入 `accepted` 或 `in_progress` 时，如订单仍为 `confirmed`，写回 `ready` 并写状态日志。

- [ ] **Step 4: 保持 pickup/return 完成规则**

保留 `pickup -> in_use`、`return -> completed` 的现有完成迁移，并确保 `vehicleLock` 释放逻辑不回退。

- [ ] **Step 5: 更新后端合同测试**

把支付审核和履约合同测试期望同步到：
- 审核通过返回 `confirmed`
- 创建的 pickup 任务初始关联订单状态为 `confirmed`
- pickup 接单或处理中后订单变为 `ready`
- pickup 完成后订单变为 `in_use`

### Task 2: 收口 PC 管理端普通租赁执行入口

**Files:**
- Modify: `admin-console/src/api/types.ts`
- Modify: `admin-console/src/modules/orders/review-follow-up.ts`
- Modify: `admin-console/src/modules/orders/order-utils.ts`
- Modify: `admin-console/src/modules/orders/order-review-page-logic.ts`
- Modify: `admin-console/src/modules/orders/pages/OrderReviewPage.vue`
- Modify: `admin-console/src/modules/orders/order-detail-page-logic.ts`
- Modify: `admin-console/src/modules/orders/pages/OrderDetailPage.vue`
- Modify: `admin-console/src/modules/fulfillment/task-page-logic.ts`
- Modify: `admin-console/src/modules/fulfillment/pages/FulfillmentTasksPage.vue`
- Test: `admin-console/tests/order-review-flow.spec.ts`
- Test: `admin-console/tests/order.api.spec.ts`
- Test: `admin-console/tests/order-detail-page-flow.spec.ts`
- Test: `admin-console/tests/fulfillment-page-flow.spec.ts`

- [ ] **Step 1: 同步支付审核回流结果模型**

把支付审核前端测试中的 `orderStatus` 期望从 `ready` 改为 `confirmed`，跟随后端真实返回。

- [ ] **Step 2: 调整支付审核页文案**

将支付审核页说明从“审核后直接进入待取车”改成“审核后回流订单执行”，强化财务确认到订单执行的交接语义。

- [ ] **Step 3: 调整审核通过后的跳转提示**

更新 `review-follow-up.ts` 文案为“已进入订单执行，待继续指派取车任务”之类的交接提示，不再暗示订单已到待取车。

- [ ] **Step 4: 强化订单详情执行区阶段提示**

在订单详情执行区按状态展示下一步提示：
- `paid`：待财务/运营确认
- `confirmed`：待指派执行人与车辆准备
- `ready`：待门店现场交付
- `in_use`：租赁中
- `completed`：已完成闭环

- [ ] **Step 5: 降级跨订单调度页为批量统筹台**

把 `/fulfillment/tasks` 页面文案改成“跨订单调度台”，说明其职责是：
- 批量派工
- 异常兜底
- 清洁/维修/保养/巡检统筹
- 普通订单主入口仍在订单详情执行区

### Task 3: 同步移动管理端任务语义

**Files:**
- Modify: `mobile-admin/utils/task-page-logic.mjs`
- Modify: `mobile-admin/pages/tasks/index.vue`
- Test: `mobile-admin/tests/unit/task-page-logic.test.mjs`
- Test: `mobile-admin/tests/unit/task-page-flow.test.mjs`

- [ ] **Step 1: 调整移动端任务文案**

将“普通租赁现场任务”相关提示改为“订单执行现场任务”，避免把财务确认和现场执行混为同一阶段。

- [ ] **Step 2: 同步状态展示含义**

移动端展示中的订单状态说明应与后台保持一致，尤其是：
- `confirmed`：待准备
- `ready`：待交付
- `in_use`：租赁中

### Task 4: 扩展营地订单生命周期

**Files:**
- Modify: `backend/src/services/campsite-service.ts`
- Modify: `backend/src/routes/v1/campsites.ts`
- Modify: `backend/src/routes/campsites.ts`
- Modify: `admin-console/src/api/types.ts`
- Modify: `admin-console/src/modules/campsite/campsite-bookings-page-logic.ts`
- Modify: `admin-console/src/modules/campsite/pages/CampsiteBookingsPage.vue`
- Test: `backend/tests/campsite.contract.test.ts`
- Test: `backend/tests/admin-campsites.contract.test.ts`
- Test: `admin-console/tests/campsite-bookings-page-flow.spec.ts`

- [ ] **Step 1: 扩展营地状态字典**

在 service 与前端类型中补齐 `confirmed`、`checked_in`、`checked_out`、`completed`。

- [ ] **Step 2: 支付后仍停留在待确认**

保留支付成功进入 `paid`，但管理端列表、筛选、文案改为“已支付待营地确认”。

- [ ] **Step 3: 新增管理端状态推进接口**

在管理端营地路由中新增订单状态推进能力，至少支持：
- `paid -> confirmed`
- `confirmed -> checked_in`
- `checked_in -> checked_out`
- `checked_out -> completed`

- [ ] **Step 4: 更新营地工作台操作与筛选**

营地预订工作台补充状态筛选、状态标签与按钮，让 PC 端可以实际推进入住链路，而不只看支付和退款。

### Task 5: 扩展旅游订单生命周期

**Files:**
- Modify: `backend/src/services/tour-service.ts`
- Modify: `backend/src/routes/v1/tours.ts`
- Modify: `backend/src/routes/tours.ts`
- Modify: `admin-console/src/api/types.ts`
- Modify: `admin-console/src/modules/tour/tour-bookings-page-logic.ts`
- Modify: `admin-console/src/modules/tour/pages/TourBookingsPage.vue`
- Test: `backend/tests/tour.contract.test.ts`
- Test: `backend/tests/admin-tours.contract.test.ts`
- Test: `admin-console/tests/tour-bookings-page-flow.spec.ts`

- [ ] **Step 1: 扩展旅游订单状态字典**

在 service 与前端类型中补齐 `confirmed`、`departed`、`completed`。

- [ ] **Step 2: 建立订单状态与团期状态联动规则**

在管理端旅游路由中新增订单状态推进能力，并约束：
- 只有团期已成团时可将订单推进到 `confirmed`
- 只有团期已出发时可将订单推进到 `departed`
- 只有团期已完成时可将订单推进到 `completed`

- [ ] **Step 3: 更新旅游工作台**

旅游订单工作台补齐状态筛选、状态标签、推进按钮和说明文案，让其从“看报名和支付”升级为“可管理出团流转”。

### Task 6: 文档与验收同步

**Files:**
- Modify: `docs/contract-sync.md`
- Modify: `docs/项目现状总览.md`
- Modify: `跨端共享业务定义.md`

- [ ] **Step 1: 更新共享状态口径**

把租赁、营地、旅游三条链的状态表和职责边界写回共享文档。

- [ ] **Step 2: 更新当前现状总览**

明确“订单执行”“跨订单调度”“营地预订工作台”“旅游订单工作台”的当前责任划分。

## 验证闸门

- [ ] `npm --prefix backend run typecheck`
- [ ] `npm --prefix backend test -- payments.contract.test.ts fulfillment.contract.test.ts campsite.contract.test.ts tour.contract.test.ts admin-campsites.contract.test.ts admin-tours.contract.test.ts`
- [ ] `npm --prefix admin-console run typecheck`
- [ ] `npm --prefix admin-console test -- order-review-flow.spec.ts order.api.spec.ts order-detail-page-flow.spec.ts fulfillment-page-flow.spec.ts campsite-bookings-page-flow.spec.ts tour-bookings-page-flow.spec.ts`
- [ ] 如后端路由修改影响运行时：`Invoke-RestMethod http://127.0.0.1:3001/ready`
- [ ] 如容器未同步：执行本仓库既有 Docker 重启流程后再次复验
