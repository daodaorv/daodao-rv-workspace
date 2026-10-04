# 租赁订单库存确认、支付解耦与改价补退 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让租赁订单的库存确认、用户支付、支付前后改价、补款/退款和超时取消各自独立运行，覆盖用户先支付、先下单不支付、已支付后改价、未支付后改价四种场景。

**Architecture:** 后端以订单为唯一业务主单，新增独立的库存确认状态、价格版本和支付差额结算状态；支付流水保持不可变，价格变化通过补款或原路退款流水解决。PC 管理端负责库存确认、改价、通知和补退处理；小程序只展示最新价格、支付状态和补退结果；移动管理端只消费确认后的现场履约状态。

**Tech Stack:** Fastify、Prisma/PostgreSQL、Vue 3/Vite、uni-app/微信小程序、Vitest/Node contract tests、现有支付服务与审计日志。

**Spec:** 本计划依据 2026-10-03 用户确认的租赁订单业务规则，以及 `docs/Codex项目协作手册.md`、`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`。

## Global Constraints

- 用户支付与后台库存确认互不作为前置条件；任何一方都可以先发生。
- 后台确认只表示库存核实并接受/拒绝订单，不表示收到款项。
- 无库存取消订单：已支付金额原路退款，未支付订单直接关闭。
- 改价只影响当前应付金额；历史成功支付流水不可改写。
- 改价后按最新应付金额与净成功收款计算追加付款或原路退款。
- 押金、违章押金属于预授权/保证金，不计入租赁应付金额、支付单金额、佣金和供应商结算。
- 金额内部使用分，对外接口使用元；所有补款、退款和审计金额必须使用分保存。
- 所有状态变化、价格变化、补款、退款和自动取消必须有审计日志及订单时间线。
- 未正式运营阶段不保留无真实依赖的旧确认接口语义、旧字段或隐式兼容分支。
- 完成实现后必须同步后端、PC 管理端、小程序、移动管理端契约、测试、Docker/本地复现和模块 CHANGELOG。

## Review Focus

- 用户先支付、后台后确认库存：无库存时不得恢复订单，必须进入退款处理。
- 后台先确认库存、用户不支付：截止时间到达后必须取消并释放车辆锁。
- 已支付订单改价：不得修改旧支付单，必须生成补款或退款差额。
- 未支付订单改价：支付页面必须拿到最新价格，旧价格不能成功入账。
- 支付回调与取消/改价并发：金额或状态不匹配时不得自动推进订单，必须进入待核查路径。

---

### Task 1: 固化订单状态与金额领域契约

**Files:**
- Modify: `backend/prisma/schema.prisma` 的 `Order`、支付与审计相关模型
- Modify: `backend/src/routes/v1/orders.ts` 的订单状态定义、详情金额映射和创建逻辑
- Modify: `backend/src/routes/admin-orders.ts` 的订单决策和详情返回逻辑
- Modify: `admin-console/src/api/types/orders.ts`
- Modify: `miniprogram/api/order.ts`、订单状态/金额类型文件
- Modify: `跨端共享业务定义.md`、`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`
- Create: 对应 Prisma migration
- Test: `backend/tests/orders.contract.test.ts`、`backend/tests/online-payments.contract.test.ts`、前端订单类型/逻辑测试

**Interfaces:**
- Produces `InventoryDecisionStatus = pending | confirmed | rejected`。
- Produces价格快照字段：当前价格版本、费用明细快照、调整原因、调整人和调整时间。
- Produces支付汇总字段：成功支付、成功退款、净收款、待补款、待退款。
- Produces明确的订单截止时间字段；截止时间不与支付成功状态混为一谈。

- [ ] **Step 1: 写失败测试**：断言订单详情同时返回库存确认状态、支付汇总、最新应付金额和押金说明；断言 `totalAmount/actualAmount` 不含押金和违章押金。
- [ ] **Step 2: 运行测试确认失败**：`npm --prefix backend test -- orders.contract.test.ts online-payments.contract.test.ts`。
- [ ] **Step 3: 实现 schema、迁移和跨端类型**：使用分字段保存确认状态和价格/支付结算事实，禁止用支付状态替代库存确认状态。
- [ ] **Step 4: 运行后端类型与定向测试**：`npm --prefix backend run typecheck` 及上述测试。
- [ ] **Step 5: 更新契约文档和 `docs/modules/finance/CHANGELOG.md`**：记录字段、迁移、兼容边界和回滚方式。

### Task 2: 实现库存确认、取消和车辆锁定事务

**Files:**
- Modify: `backend/src/routes/admin-orders.ts`
- Modify: `backend/src/services/order-fulfillment-service.ts` 或现有车辆锁服务
- Modify: `backend/src/routes/v1/orders.ts` 的取消/超时相关逻辑
- Create/Modify: 订单超时取消 worker 或现有定时任务入口
- Test: `backend/tests/admin-orders.contract.test.ts`、`backend/tests/orders.contract.test.ts`

**Interfaces:**
- `POST /api/admin/v1/orders/:id/decision` 接收库存决策，不检查支付成功记录。
- 确认库存必须在事务中检查时间窗、有效车辆锁和订单状态，并原子创建/保留车辆锁。
- 拒绝/取消事务释放车辆锁；已支付订单创建退款待处理事实，未支付订单直接关闭。
- 超时任务按订单截止时间取消仍有效的订单，并写入系统审计日志。

- [ ] **Step 1: 写失败测试**：覆盖先支付后确认、未支付确认、无库存拒绝、超时取消、重复确认和并发确认。
- [ ] **Step 2: 运行定向测试确认失败**：`npm --prefix backend test -- admin-orders.contract.test.ts orders.contract.test.ts`。
- [ ] **Step 3: 修改决策事务**：删除“仅 paid 可确认”和“必须成功支付”的前置判断，改为库存核验与确认状态校验。
- [ ] **Step 4: 实现超时取消**：覆盖未支付订单；已支付且被取消的订单进入退款处理，不自动恢复或吞掉付款事实。
- [ ] **Step 5: 运行定向测试并检查迁移**：确认车辆锁、优惠券释放、退款待处理和审计日志均具备。

### Task 3: 实现支付解耦、支付回调和迟到款处理

**Files:**
- Modify: `backend/src/services/online-payment-service.ts`
- Modify: `backend/src/routes/v1/payments.ts` 及支付创建入口
- Modify: `backend/src/routes/payment-review.ts`、财务支付映射
- Test: `backend/tests/online-payments.contract.test.ts`、`backend/tests/payments.contract.test.ts`

**Interfaces:**
- 支付创建不读取库存确认状态作为通用前置条件；只校验订单仍有效、未被取消、金额版本一致。
- 支付回调只记录支付成功和支付金额，不代替库存确认。
- 订单取消后收到迟到付款：保留渠道流水，进入财务待核查/退款路径，不能恢复取消订单。
- 支付金额与当前价格版本不一致：不得自动推进，生成待补款/待退款或财务核查事项。

- [ ] **Step 1: 写失败测试**：支付先于库存确认可成功记录；取消订单迟到付款不恢复；金额版本不匹配不推进。
- [ ] **Step 2: 运行测试确认失败**：`npm --prefix backend test -- online-payments.contract.test.ts payments.contract.test.ts`。
- [ ] **Step 3: 修改支付创建和回调事务**：保留支付流水不可变，独立更新支付汇总和差额状态。
- [ ] **Step 4: 运行定向测试并检查幂等**：验证重复回调、渠道交易号冲突、原路退款引用和财务核查。

### Task 4: 实现后台改价与补款/退款差额结算

**Files:**
- Modify: `backend/src/routes/admin-orders.ts`
- Create/Modify: 订单价格调整服务与支付差额服务
- Modify: `admin-console/src/api/order.ts`、`admin-console/src/api/types/orders.ts`
- Test: `backend/tests/admin-orders.contract.test.ts`、`backend/tests/online-payments.contract.test.ts`、`admin-console/tests/order.api.spec.ts`

**Interfaces:**
- `PATCH /api/admin/v1/orders/:id/pricing`：接收费用明细、人工调整原因和客户端价格版本。
- 允许未支付和已支付订单改价，但已取消/已完成/已进入不可变履约节点的订单拒绝改价。
- 事务内写入新价格版本和审计快照；不修改历史支付金额。
- 差额计算：`待补款 = max(最新应付金额 - 成功支付金额 + 成功退款金额, 0)`；`待退款 = max(成功支付金额 - 成功退款金额 - 最新应付金额, 0)`。
- 补款和退款必须有独立支付/退款流水，支持幂等和原路渠道约束。

- [ ] **Step 1: 写失败测试**：覆盖四种业务场景、金额上调/下调、重复改价、旧版本并发改价、押金不计入差额。
- [ ] **Step 2: 运行测试确认失败**：后端和 PC API 定向测试。
- [ ] **Step 3: 实现价格版本与差额接口**：所有金额以分处理，返回最新应付、净收款、待补款、待退款。
- [ ] **Step 4: 实现 PC API 封装和错误提示**：版本冲突、已取消、已完成、退款待核查均显示中文明确原因。
- [ ] **Step 5: 运行定向测试并核对审计日志**。

### Task 5: 更新 PC 订单详情、列表和操作流程

**Files:**
- Modify: `admin-console/src/modules/orders/pages/OrderDetailPage.vue`
- Modify: `admin-console/src/modules/orders/order-detail-page-logic.ts`
- Modify: `admin-console/src/modules/orders/order-list-page-logic.ts`
- Modify: `admin-console/tests/order-detail-page-flow.spec.ts`、`order-list-page-flow.spec.ts`、相关逻辑测试

**Interfaces:**
- 页面展示库存确认、支付状态、最新应付、净收款、待补款、待退款、押金/违章押金隔离说明。
- 操作支持：修改费用明细/总价、确认有库存、拒绝/取消、发起补款、查看退款状态、通知客户支付。
- 确认按钮不依赖支付成功；取消按钮根据库存和资金事实展示不同后续处理。

- [ ] **Step 1: 写页面流程失败测试**：四种场景均能显示正确按钮和金额。
- [ ] **Step 2: 运行 PC 定向测试确认失败**。
- [ ] **Step 3: 实现页面状态和改价表单**：结构化编辑租金、保险、附加服务、优惠与人工调整原因。
- [ ] **Step 4: 实现确认/取消/补退款交互**：所有高风险操作二次确认，并在完成后重新拉取详情。
- [ ] **Step 5: 运行 `npm --prefix admin-console test -- ...` 和 typecheck。

### Task 6: 更新小程序订单详情、支付和补款/退款展示

**Files:**
- Modify: `miniprogram/api/order.ts`、订单详情/支付页面和共享请求类型
- Modify: `miniprogram/utils/orderStatus.ts`
- Test: `miniprogram/tests/unit/payment-review.test.ts`、订单支付/金额相关 UI 与 contract tests
- Modify: `miniprogram/docs/小程序端API.md`

**Interfaces:**
- 小程序显示最新应付金额、库存确认结果、支付状态、待补款/待退款和支付截止时间。
- 未确认库存也允许支付；支付按钮只受订单有效性、取消状态、价格版本和支付渠道状态约束。
- 改价后旧支付金额不被静默覆盖；用户看到补款或退款状态和明确中文说明。

- [ ] **Step 1: 写失败测试**：未确认可支付、改价后金额刷新、补款金额正确、无库存取消及退款状态展示。
- [ ] **Step 2: 运行小程序定向 contract/UI tests 确认失败**。
- [ ] **Step 3: 更新 API 类型、页面展示和支付参数**。
- [ ] **Step 4: 运行小程序测试与 HBuilderX 微信构建验证**。

### Task 7: 移动管理端履约边界与跨端同步

**Files:**
- Modify: `mobile-admin` 订单/取车任务类型和页面（仅在现有契约需要时）
- Modify: `跨端共享业务定义.md`、`docs/contract-sync.md`
- Test: `mobile-admin/tests/unit` 相关订单/任务测试、端到端 API smoke

**Interfaces:**
- 移动管理端只消费“库存已确认且具备履约条件”的订单/取车任务。
- 不新增移动端支付审核或价格编辑职责。
- 被取消、退款待核查或待补款订单不得生成/继续执行取车任务。

- [ ] **Step 1: 写失败测试**：未确认、待补款、退款待核查订单不会进入现场取车任务。
- [ ] **Step 2: 更新必要类型和任务过滤条件**。
- [ ] **Step 3: 运行移动端 typecheck/test 和真实 API smoke**。

### Task 8: 端到端验证、文档和交付门禁

**Files:**
- Modify: `docs/modules/finance/CHANGELOG.md`
- Modify: `docs/项目现状总览.md`、`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`
- Test/Run: backend contract tests、PC tests、mobile-admin tests、miniprogram tests、Docker/local verification scripts

- [ ] **Step 1: 在隔离测试库准备四类订单 fixture**：先支付后确认、先确认后支付、未支付改价、已支付改价。
- [ ] **Step 2: 运行后端、PC、小程序、移动端定向测试。
- [ ] **Step 3: 运行完整门禁：`npm run lint`、`npm run typecheck`、`npm test`。
- [ ] **Step 4: 执行 Docker/local reproducibility：启动 PostgreSQL/backend，验证 `/api/ready`、支付回调、超时 worker 和各端真实接口。
- [ ] **Step 5: 执行 HBuilderX 微信构建和 PC 浏览器流程验收；区分代码测试、浏览器、开发者工具、真机和真实支付渠道边界。
- [ ] **Step 6: 刷新 codebase-index，确认当前分支、索引就绪、变更已收录；检查 Git diff、迁移回滚说明和未提交无关文件。
- [ ] **Step 7: 只有全部验证证据齐全后，由 Codex 独立给出 `APPROVED`、`CHANGES_REQUIRED` 或 `BLOCKED`；不自动合并、发布或操作真实支付。

## Self-review checklist

- [x] 用户可在库存确认前或确认后支付，支付不作为确认前置条件。
- [x] 无库存取消同时覆盖已支付退款和未支付关闭。
- [x] 已支付和未支付订单都覆盖改价，分别产生补款或退款/新支付。
- [x] 押金与违章押金从订单应付和差额结算中分离。
- [x] 四端职责、API、schema、测试、文档和验证均有对应任务。
- [x] 处理了并发支付、取消、改价、重复回调和迟到支付。


