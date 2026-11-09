# 租赁订单取消退款与优惠权益返还实施方案

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立“押金全额退款、优惠权益原路返还、租金及其他非押金费用按统一退款比例结算”的完整租赁取消退款闭环。

**Architecture:** 订单创建时冻结完整费用分类和优惠快照；取消时由统一取消结算服务在一个事务内生成结算快照、全额退押金、幂等返还优惠券/会员权益，并对租金及其他非押金费用按同一退款比例创建现金退款单。原订单取消后立即停止业务履约，现金退款和权益返还分别跟踪资金状态，但不得产生负退款、追加补款或新旧订单关联。

**Tech Stack:** Node.js、TypeScript、Fastify、Prisma、MySQL、Vitest、Vue、小程序 H5。

**Spec:** 本方案；配套现行租赁合同 `docs/contracts/叨叨房车租赁合同模板.md` 与租赁文档 `docs/modules/rental/业务全景与交付基线.md`。

## Global Constraints

- 押金始终全额退款，不参与取消损失比例计算。
- 租金、计费租金、附加服务费、门店服务费、保险等非押金费用统一按取消标准的退款比例结算。
- 取消损失比例保持：提前 120 小时以上 30%，72–120 小时 40%，24–72 小时 70%，24 小时以内或未提车 100%；对应退款比例分别为 70%、60%、30%、0%。
- 优惠券、会员折扣和其他可返还权益按订单冻结快照原路返还，不折算为现金。
- 取消结算不得产生负数退款，不得要求用户补交优惠差额。
- 原订单取消后终止；后续同车、同租期租赁始终创建独立新订单。
- 不执行真实支付、真实退款、生产数据操作、提交、推送或部署。
- 写入型测试只能使用 `daodao_test_run_*` 临时 MySQL 数据库。

## Review Focus

- 优惠金额大于现金支付金额时：权益返还成功，非押金现金退款按比例计算且不低于 0，不得产生补款。
- 24 小时内取消：押金全额退款、优惠权益原路返还，租金及其他非押金费用退款为 0。
- 同一取消请求重复提交或退款回调重复到达：优惠权益和现金退款均不得重复。
- 优惠券已过期、已再次使用或会员权益不可恢复：进入异常待处理，不得静默丢失或转成现金。
- 取消后创建同车同租期新订单：新订单不读取、不修改、不引用原订单结算数据。

---

### Task 1: 冻结完整优惠结算快照

**Files:**
- Modify: `backend/prisma/schema.prisma` 的 `Order.pricingSnapshot` 使用约定及 `OrderCancellationSettlement`
- Modify: `backend/src/routes/v1/orders.ts`、`backend/src/routes/admin-orders.ts` 下单定价与订单快照写入
- Modify: `backend/src/services/daily-rental-coupon.ts`
- Test: `backend/tests/rental-order-rules.test.ts`、订单创建契约测试

**Interfaces:**
- Produces `pricingSnapshot.discountSettlement`: `feeItems`（每项标记 `deposit` 或 `refundableByCancellationRate`）、`originalVehicleRentalCents`、`discountedVehicleRentalCents`、`coupon`、`membershipBenefits`、`otherBenefits`、`refundableBenefitItems`。
- 每项权益必须记录权益类型、来源 ID、原抵扣金额、数量/单位、消耗前状态和可返还规则。

- [ ] 写入优惠券、会员折扣、日租券和特惠订单的冻结快照测试。
- [ ] 验证订单创建后修改优惠券/会员配置不会改变已冻结快照。
- [ ] 将当前仅保存 `couponId` 的路径改为同时保存可审计的优惠明细；保留 `couponId` 仅作索引引用。

### Task 2: 设计并迁移取消结算与权益返还台账

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: Prisma migration under `backend/prisma/migrations/`
- Modify: `backend/src/services/` 新增统一取消结算/权益返还服务
- Test: `backend/tests/rental-cancellation-settlement.test.ts`

**Interfaces:**
- `OrderCancellationSettlement` 增加：`depositAmount`、`rateRefundableFeeAmount`、`discountAmount`、`cashPaidAmount`、`lossRateBasisPoints`、`lossAmount`、`cashRefundAmount`、`benefitRefundAmount`、`benefitRefundStatus`、`cashRefundStatus`、`settlementStatus`、`idempotencyKey`。
- 新增权益返还台账，至少包含：`orderId`、`settlementId`、权益类型、来源 ID、返还数量/金额、状态、幂等键、失败原因、完成时间。
- 删除或迁移旧的 `rerentalCreditedAmount`、`rerentalAdjustmentStatus`、`rerentalReviewedAt` 字段及其业务引用；未正式运营且无真实依赖时不保留兼容层。

- [ ] 编写迁移后唯一约束和重复返还拒绝测试。
- [ ] 验证历史已签合同和已完成订单数据不被重算；仅新增取消结算使用新字段。

### Task 3: 实现取消结算计算器

**Files:**
- Modify: `backend/src/services/rental-order-rules.ts`
- Test: `backend/tests/rental-order-rules.test.ts`

**Interfaces:**
- `calculateRentalCancellationSettlement(input)` 返回：损失比例、非押金费用退款比例、押金全额退款金额、优惠权益返还明细、各费用项退款金额、现金退款总额、不可退/异常权益清单。
- 输入必须使用订单冻结快照和成功支付金额，不重新查询当前优惠配置计算历史订单。

- [ ] 覆盖四个时间边界。
- [ ] 覆盖优惠券 0 元、部分抵扣、全额抵扣、会员折扣叠加。
- [ ] 覆盖押金全额退款，以及计费租金、附加服务费、门店服务费、保险按统一比例退款。
- [ ] 覆盖优惠后车辆租金为 0、现金已支付为 0、押金与非押金费用独立存在。
- [ ] 断言现金退款始终为非负整数，且不超过成功支付金额。

### Task 4: 接入用户端和管理端取消路由

**Files:**
- Modify: `backend/src/routes/v1/orders.ts`
- Modify: `backend/src/routes/admin-orders.ts`
- Test: `backend/tests/orders.contract.test.ts`、新增取消退款契约测试

**Interfaces:**
- 用户端和管理端均调用同一个取消结算服务，禁止各自复制计算逻辑。
- 事务内顺序：锁定订单取消结算幂等键 → 写入费用分类与结算快照 → 全额计算押金应退款额 → 返还权益台账/权益状态 → 按退款比例创建非押金 `PaymentRefund` → 释放车辆锁和订单优惠占用 → 写状态日志。
- 任何权益返还失败必须回滚本次事务，或进入明确的 `needs_manual_review`，不得标记为已完成且无台账。

- [ ] 已支付订单取消创建权益返还和现金退款记录。
- [ ] 24 小时内优惠订单取消时现金退款为 0，不创建负数退款，也不要求补款。
- [ ] 重复取消请求只返回原结算结果，不重复返还。
- [ ] 库存拒绝全额退款路径与用户主动取消阶梯路径保持独立。

### Task 5: 完成现金退款回调与权益返还状态机

**Files:**
- Modify: `backend/src/services/online-payment-service.ts` 及相关退款回调
- Modify: `backend/src/services/daily-rental-coupon.ts`、会员权益服务
- Test: `backend/tests/online-refund-lifecycle.contract.test.ts`、权益返还契约测试

**Interfaces:**
- 现金退款状态与权益返还状态分别幂等推进；两者均完成后 `settlementStatus=completed`。
- 回调重复、乱序、金额不一致必须拒绝或安全忽略并记录审计。
- 不因退款回调把已完成履约订单错误改回 `paid` 或其他运营状态。

- [ ] 验证钱包、微信、支付宝退款结果映射不重复记账。
- [ ] 验证权益返还失败可重试且不重复增加权益。

### Task 6: 同步 API、四端展示和合同文档

**Files:**
- Modify: `miniprogram/types/order.ts`、`miniprogram/pages/order/detail.vue`
- Modify: `admin-console/src/api/types/orders.ts`、`admin-console/src/modules/orders/pages/OrderDetailPage.vue`
- Modify: `docs/contracts/叨叨房车租赁合同模板.md`
- Modify: `docs/modules/rental/业务全景与交付基线.md`、`docs/modules/rental/微信支付后订单流转核验.md`
- Modify: `docs/modules/rental/CHANGELOG.md`

**合同条款拟修改为：**

> 订单取消时，押金全额退还；订单使用的优惠券、会员折扣或其他平台优惠权益，按照订单冻结的优惠快照原路返还，不折算为现金。计费租金、附加服务费、门店服务费、保险及其他非押金费用，均按照取消时间对应的退款标准等比例退款。用户无需因优惠金额与现金退款之间的差额另行补款。

并补充：权益已过期、已再次使用或不符合返还条件时的处理、异常状态和人工复核规则。

- [ ] API 返回现金退款、优惠权益返还、损失金和结算状态的分项结果。
- [ ] 小程序与 PC 展示“现金退款”和“优惠权益返还”，不只展示一个退款总额。
- [ ] 文档删除重新出租冲抵/重组字段和表述，并新增模块版本记录。

### Task 7: 全量验证与交付审查

**Files:**
- Test/Verify: 上述测试、类型检查、lint、H5 构建、`git diff --check`

- [ ] `npm.cmd --prefix backend test -- tests/rental-order-rules.test.ts`
- [ ] `npm.cmd --prefix backend test -- tests/rental-cancellation-settlement.contract.test.ts`
- [ ] `npm.cmd --prefix backend test -- tests/online-refund-lifecycle.contract.test.ts`
- [ ] `npm.cmd --prefix backend run typecheck`
- [ ] `npm.cmd --prefix admin-console run typecheck`
- [ ] `npm.cmd run lint:code`
- [ ] `npm.cmd --prefix miniprogram run build:h5`
- [ ] 汇总真实支付渠道、真机、生产数据和历史合同回填等未覆盖边界。

## 回滚边界

- 代码回滚以本批文件为边界，不覆盖其他未提交改动。
- 数据库迁移必须提供反向处理说明；不得删除真实线上退款、权益或审计记录。
- 未正式运营阶段可删除旧的重新出租结算字段和代码；若实施前发现真实外部依赖，必须暂停迁移并重新确认兼容策略。

