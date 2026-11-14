# 房车租赁全链路整改实施计划2026-11-11-rental-lifecycle-remediation.md

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将房车租赁从下单、支付、保证金、合同、取车、续租、还车异常、补款、退款到归档的全链路统一为可执行、可审计、可测试的闭环。

**Architecture:** 后端统一状态机和资金/履约事务服务，四端只调用共享契约；保证金、合同、异常结算、补款、退款均以订单快照和独立台账为事实来源。小程序是用户业务锚点，移动管理端负责现场合同和履约动作，PC 负责审核、配置和异常结算。

**Tech Stack:** Node.js、TypeScript、Prisma、MySQL 8.4、Vue 3、Element Plus、微信小程序、HBuilderX 产物、现有共享租赁契约与测试隔离机制。

**Spec:** 本计划基于用户已确认的保证金、续租、异常结算、支付密码、电子合同、改价规则，以及 `output/pdf/房车租赁主合同模板.pdf`、`output/pdf/房车租赁异常处理及补款协议模板.pdf`。

## Global Constraints

- 车辆保证金统一为 10,000 元，违章保证金统一为 5,000 元，两项同时收取。
- 保证金不允许钱包余额支付，只允许微信支付或支付宝支付。
- 保证金配置修改只影响新订单，订单保存创建时的保证金快照。
- 当前不支持会员减免押金，不实现支付宝免押。
- 续租由小程序申请、管理端人工确认，确认后用户才可支付；续租按最新页面价；确认后 30 分钟未支付自动作废；不得更换车辆。
- 异常协议超过 24 小时未签时只生成系统建议并提醒管理员；管理员可修改金额，确认后立即执行且不可撤销。
- 保证金可抵扣异常补款；补款允许钱包余额支付。
- 支付密码为 6 位数字，连续输错 3 次锁定，支持短信重置；微信/支付宝支付不叠加平台支付密码。
- 租赁合同必须签署；移动管理端发起，小程序签署；取车前必须签署；拒签则取消订单并按退款规则处理。
- 所有用户可见 UI 文案必须中文；内部枚举值不得裸露到界面。
- 不为旧接口增加长期兼容层；开发阶段直接删除或改写无真实依赖的旧逻辑。
- 自动化写入测试只能使用精确创建和清理的 `daodao_test_run_*` 数据库。
- 小程序、移动管理端改动后必须在 HBuilderX 中人工编译验证。

## Review Focus

- 支付成功但订单仍为 `paid`：必须推进、建锁和建取车任务，或进入明确的待确认状态。
- 保证金冻结不能记成普通钱包支出，释放和扣减必须可对账。
- 异常自动结算不能绕过管理员确认，也不能伪造“已签署”。
- 续租确认前不可支付，确认后 30 分钟超时必须只作废续租申请而不取消原订单。
- 合同签署失败阻断交车并允许重试；用户明确拒签才执行统一取消退款流程。

## 页面线框确认基线

### 系统配置 / 租赁费用配置

```text
系统配置 > 租赁费用配置
├─ 异地还车费
├─ 车辆保证金：10,000 元
└─ 违章保证金：5,000 元
提示：配置修改只对新建订单生效
```

### PC 订单详情 / 异常结算

```text
订单状态：还车异常处理中
关联异常单 | 应承担金额 | 车辆保证金抵扣 | 违章保证金抵扣 | 钱包补款
系统建议：待管理员确认
[修改建议金额] [确认并执行结算]
```

### 移动管理端 / 合同发起

```text
到店验车 → 发起租赁合同 → 用户小程序签署 → 签署成功 → 完成交车
                                  ├→ 签署失败 → 阻止交车，可重试
                                  └→ 明确拒签 → 取消订单并按规则退款
```

### 小程序 / 续租

```text
申请续租 → 管理端核查后续订单和档期 → 人工确认 → 用户支付
                                      └→ 30分钟未支付 → 续租申请作废
```

## Task 1: 统一租赁状态与状态机

**Files:**
- Modify: `miniprogram/types/rental-contract.ts`
- Modify: `admin-console/src/shared/rental-contract.ts`
- Modify: `backend/src/lib/rental-contract.ts`
- Modify: `backend/src/routes/admin-orders.ts`, `backend/src/routes/v1/orders.ts`
- Modify: `admin-console/src/modules/orders/*`
- Modify: `miniprogram/utils/orderStatus.ts`, `miniprogram/pages/order/detail.vue`, `miniprogram/pages/order/list.vue`
- Test: 现有租赁契约、订单状态和页面流测试

- [ ] 补齐真实状态并统一中文映射；未知状态不得回退为待支付。
- [ ] 明确 `paid → ready → in_use → suspended/settled_pending_payment → completed` 转换条件。
- [ ] 为每个危险操作增加状态门禁。
- [ ] 运行契约同步、相关单测和四端 typecheck。

## Task 2: 统一付款成功推进与幂等补偿

**Files:**
- Modify: `backend/src/routes/v1/payments.ts`
- Modify: `backend/src/services/online-payment-service.ts`
- Modify: `backend/src/routes/payment-review.ts`
- Modify: `backend/src/services/order-timeout-worker.ts`
- Test: 三种支付方式的后端集成测试和重复回调测试

- [ ] 抽取统一付款后推进服务。
- [ ] 已确认库存时推进 `ready`，创建车辆锁和取车任务；未确认时保留 `paid`。
- [ ] 处理重复支付回调、重复审核和迟到回调。
- [ ] 修复超时任务跳过已确认 `paid` 订单的问题。
- [ ] 转账收款账户改为后端配置，未配置时不展示转账方式。

## Task 3: 保证金配置、支付与台账

**Files:**
- Modify: `backend/prisma/schema.prisma` and MySQL migration
- Modify: `backend/src/routes/admin-settings.ts`, `backend/src/routes/v1/orders.ts`, `backend/src/routes/v1/guarantees.ts`
- Modify: `admin-console/src/modules/system/pages/SystemSettingsPage.vue`
- Modify: `admin-console/src/modules/finance/pages/AdminFinancePage.vue`
- Modify: `miniprogram/pages/order/confirm.vue`, `miniprogram/pages/order/detail.vue`, `miniprogram/profile-sub/wallet.vue`
- Test: 保证金金额快照、微信/支付宝支付、冻结/释放/扣减测试

- [ ] 在系统配置中新增车辆保证金和违章保证金统一金额字段，默认值为 10000 元和 5000 元。
- [ ] 新订单创建时保存保证金快照；配置变更不影响已创建订单。
- [ ] 禁止钱包余额支付保证金；只允许微信/支付宝。
- [ ] 把冻结、释放、扣减、补缴改为独立保证金台账和中文流水。
- [ ] PC 订单详情显示应缴、已缴、冻结中、已释放、已扣减、待补缴。

## Task 4: 电子合同与交车门禁

**Files:**
- Modify: `backend/src/routes/electronic-contracts.ts`, `backend/src/routes/fulfillment.ts`
- Modify: `miniprogram/pages/contracts/index.vue`, `miniprogram/pages/contracts/sign.vue`
- Modify: `miniprogram/pages/order/detail.vue`
- Modify: mobile-admin 履约订单页面（HBuilderX 工程）
- Modify: `admin-console/src/modules/system/pages/ElectronicContractsPage.vue`, `OrderDetailPage.vue`
- Use: `output/pdf/房车租赁主合同模板.pdf`, `output/pdf/房车租赁异常处理及补款协议模板.pdf`
- Test: 合同发起、签署成功、拒签、签署失败阻断交车测试

- [ ] 移动管理端发起租赁合同和异常合同。
- [ ] 小程序订单详情显示待签署/已签署/拒签/失败状态。
- [ ] 取车接口强制合同已签署。
- [ ] 拒签统一取消订单并执行退款、券恢复、锁和任务释放。
- [ ] 合同模板发布前保留法务审定门禁。

## Task 5: 续租闭环

**Files:**
- Modify: `backend/src/routes/v1/orders.ts`, `backend/src/routes/aftersale/renewals.ts`
- Modify: `backend/src/services/order-timeout-worker.ts`
- Modify: `admin-console/src/modules/aftersale/pages/AdminAftersalePage.vue`
- Modify: `miniprogram/pages/order/renewal.vue`
- Test: 人工确认前不可支付、实时价格、30分钟超时、档期冲突、不可换车测试

- [ ] 申请阶段只创建续租申请，不创建付款成功记录。
- [ ] 管理端确认时检查后续订单和档期，并生成最新页面价。
- [ ] 确认后才开放支付；支付密码按 Task 6 校验。
- [ ] 超时只作废续租申请，不取消原租赁订单。
- [ ] 支付成功后事务内延长订单、车辆锁和还车任务。

## Task 6: 支付密码与资金敏感操作

**Files:**
- Modify: Prisma schema/migration for password hash, failure count and lock time
- Add/Modify: backend payment-password routes/service
- Modify: `miniprogram/pages/profile-sub/password-pay.vue`
- Modify: wallet recharge refund, withdrawal, wallet payment, renewal and incident top-up callers
- Test: 设置、修改、短信重置、错误三次锁定、敏感操作拒绝/通过测试

- [ ] 使用哈希存储 6 位支付密码。
- [ ] 连续输错 3 次锁定。
- [ ] 支持短信重置并要求重新设置。
- [ ] 钱包支付、充值退款、提现、异常补款、续租付款必须校验。
- [ ] 微信/支付宝支付不调用平台支付密码。

## Task 7: 异常结算、保证金抵扣与补款

**Files:**
- Modify: `backend/src/services/fulfillment-service.ts`, `order-timeout-worker.ts`
- Modify: `backend/src/routes/admin-orders.ts`
- Modify: `admin-console/src/modules/orders/pages/OrderDetailPage.vue`
- Modify: `miniprogram/pages/order/detail.vue`
- Test: 自动建议、管理员修改、确认不可撤销、保证金抵扣、钱包补款、完成门禁测试

- [ ] 24 小时未签只生成系统建议和提醒。
- [ ] 管理员可在已确认责任金额上限内修改建议金额并填写原因，不得超过责任金额。
- [ ] 管理员确认后立即扣保证金、生成补款、通知用户并推进状态。
- [ ] 确认执行后禁止撤销，只允许新增更正单/退款单。
- [ ] 补款未付清时订单保持待补款，不得完成或归档。

## Task 8: 改价与差额单

**Files:**
- Modify: `backend/src/routes/admin-orders.ts`
- Modify: `admin-console/src/modules/orders/pages/OrderDetailPage.vue`
- Modify: `miniprogram/pages/order/detail.vue`
- Test: 各订单阶段改价、补款、原路退款、审计记录测试

- [ ] 待支付和已支付阶段允许改价。
- [ ] “已确认，待取车”阶段禁止改价；该阶段不存在涨价或降价流程。
- [ ] “使用中”阶段禁止修改原租金，只允许新增真实附加费用。
- [ ] 使用中新增费用必须用户确认后支付。
- [ ] 已完成/已取消不得改价。

## Task 9: 取消、退款、优惠券、锁与任务统一

**Files:**
- Modify: `backend/src/routes/v1/orders.ts`, `admin-orders.ts`, `order-timeout-worker.ts`
- Modify: `backend/src/services/coupon-service.ts`
- Test: 用户取消、PC取消、系统超时、拒签取消、重复取消、按日券恢复测试

- [ ] 所有取消入口调用同一幂等取消服务。
- [ ] 统一处理退款、优惠券恢复、会员权益恢复、车辆锁释放和取车任务关闭。
- [ ] 保证金独立按其支付渠道退款。
- [ ] 处理中退款不得重复创建。

## Task 10: 须知留痕、优惠券展示和租赁 UI

**Files:**
- Modify: `miniprogram/pages/order/confirm.vue`, `select-coupon.vue`
- Modify: `backend/src/routes/v1/orders.ts`, `rules.ts`
- Modify: PC 订单、财务、售后页面和共享映射
- Test: 须知加载失败禁止下单、版本留痕、按日券展示、320/375/768/1280 响应式验收

- [ ] 须知加载失败或为空时禁止勾选和提交。
- [ ] 订单保存须知版本、同意时间和用户。
- [ ] 按日券显示可抵扣天数，不显示误导金额门槛。
- [ ] 所有租赁状态、来源、退款原因和结算状态中文化。
- [ ] 表格仅自身横向滚动，页面、抽屉和弹窗不超边界。

## Task 11: 全链路验证与文档交付

**Files:**
- Modify: `docs/modules/rental/CHANGELOG.md`
- Modify: `docs/modules/contracts/CHANGELOG.md`
- Test: 根级 lint、typecheck、admin-console build、相关 npm test/check:full

- [ ] 创建隔离 `daodao_test_run_*` 数据库并执行迁移。
- [ ] 跑租赁状态、支付、退款、保证金、合同、续租、异常结算、支付密码和 UI 页面测试。
- [ ] 执行 `npm run lint`。
- [ ] 执行 `npm run typecheck`。
- [ ] 执行 `npm run build --prefix admin-console`。
- [ ] 涉及后端/契约/数据库时执行 `npm test` 或 `npm run check:full`。
- [ ] 小程序、移动管理端在 HBuilderX 中人工编译验证。
- [ ] 完成浏览器 320/375/768/1280 和键盘操作验收。

## Implementation Order

1. Task 1 状态契约。
2. Task 2 支付推进和幂等。
3. Task 3 保证金。
4. Task 4 合同和交车门禁。
5. Task 5 续租。
6. Task 6 支付密码。
7. Task 7 异常结算。
8. Task 8 改价。
9. Task 9 取消退款统一。
10. Task 10 须知、优惠券和 UI。
11. Task 11 全量验收和文档。

## Confirmed Decisions Before Coding

以下规则已由用户确认，实施时不得偏离：

1. “已确认，待取车”阶段不允许改价，不存在待取车后的涨价或降价流程。
2. “使用中”阶段禁止修改原租金，只允许新增真实发生的附加费用，且必须经过用户确认后支付。
3. 异常结算金额必须受已确认责任金额上限约束；管理员只能在上限内调整系统建议金额。
4. 合同模板已生成草案，但正式发布到电子签署平台前仍需法务审定。

