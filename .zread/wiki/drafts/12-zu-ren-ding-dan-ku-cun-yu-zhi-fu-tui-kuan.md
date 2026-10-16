本文围绕租赁订单、车辆库存锁、支付与退款这一条闭环链路展开：说明订单如何从报价快照进入待支付、待运营确认，再到已确认或取消；解释库存锁如何防止同一车辆时间窗被重复占用；最后说明在线支付、余额支付、转账凭证、退款审核与渠道回调如何保证资金状态和订单状态同步。售后履约、验收签署、财务分润明细属于相邻业务页，只在本页涉及边界联动时提及其事务钩子。

Sources: [orders.ts](backend/src/routes/v1/orders.ts#L1576-L1938) [schema.prisma](backend/prisma/schema.prisma#L1572-L1632)

## 核心业务关系

租赁订单不是单一状态机，而是三个相互约束又相对独立的领域对象共同协作：订单聚合、车辆库存锁、支付退款记录。订单保存价格快照、佣金快照、资源归属快照和运营库存决策字段；库存锁只表达某辆车在某时间段的占用窗口；支付与退款记录则通过订单号关联，并额外写入财务过账流水用于渠道对账。这样的拆分让“运营确认库存”和“渠道收退款”可以独立出现，也避免了把渠道参数、库存占用和业务状态全部耦合进订单表。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1551-L1570) [schema.prisma](backend/prisma/schema.prisma#L2163-L2202)

```mermaid
flowchart LR
  A[报价计算] --> B[Order 创建]
  B --> C[VehicleLock 预锁]
  B --> D[支付创建]
  D --> E[渠道回调/余额入账/转账凭证审核]
  E --> F[库存决策确认]
  F --> G[取车履约衔接]
  B --> H[支付超时/用户取消/运营拒绝]
  H --> I[释放库存锁]
  E --> J[退款审核]
  J --> I
  I --> K[订单取消或全额退款态]
```

库存锁和支付流程都可以提前终止订单，但只有运营库存决策确认后才进入取车履约衔接。支付超时、用户取消、运营拒绝库存三种路径都会释放未释放的库存锁，并视成功支付情况创建退款记录。

Sources: [order-timeout-worker.ts](backend/src/services/order-timeout-worker.ts#L1-L63) [orders.ts](backend/src/routes/v1/orders.ts#L2102-L2157)

## 数据模型与状态机

`Order` 的关键字段分为三组：业务时间与门店（`pickupTime`、`returnTime`、`pickupStoreId`、`returnStoreId`）；价格与运营快照（`pricingSnapshot`、`vehicleCostSnapshot`、`commissionFeeSnapshot`、`attributionSnapshot`、`pricingVersion`）；库存决策与资金截止（`inventoryDecisionStatus`、`inventoryDecisionAt`、`paymentDeadline`）。金额字段统一使用整数分，`totalAmount` 为优惠前总额，`actualAmount` 为实际应付，支付 SQL 侧不允许用浮点金额直接比较。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1572-L1632)

| 状态 | 含义 | 主要进入路径 |
|---|---|---|
| `pending` | 已创建、待支付 | 用户创建租赁订单 |
| `paid` | 已有到账/已提交转账凭证 | 在线或余额支付、转账凭证提交 |
| `confirmed` | 运营确认库存 | 管理员执行订单库存决策 |
| `ready` | 待取车 | 下游履约状态推进 |
| `in_use` | 使用中 | 下游履约状态推进 |
| `completed` | 已完成 | 下游履约状态推进 |
| `cancelled` | 已取消 | 用户取消、超时取消、运营拒绝 |
| `refunded` | 已全额退款 | 渠道/钱包退款到账 |

代码中订单状态常量和别名同时存在，兼容历史 `pending_payment`、`pending_confirmation`、`renting` 等写法；对外规范化到上述八种状态。订单删除接口直接返回 `410`，业务只能通过隐藏、归档、取消或进入退款态保留审计事实。

Sources: [orders.ts](backend/src/routes/v1/orders.ts#L1575-L1938) [orders.ts](backend/src/routes/v1/orders.ts#L2158-L2166)

## 报价与下单事务

报价计算采用“自然日 + 规则快照”模型：`quoteVehicleRental` 以中国时区日期把租期拆成多个 24 小时周期，取车辆基础租金，再叠加城市、季节、自定义三类调价规则；每类规则按 `priority` 取唯一规则，同优先级冲突会拒绝报价。`VehicleRentalPriceRule` 记录 `amountCents`、`version`、日期窗口、城市范围、车辆白名单和是否启用，规则更新通过 `version` 做乐观锁。

Sources: [vehicle-rental-pricing-service.ts](backend/src/services/vehicle-rental-pricing-service.ts#L19-L78) [schema.prisma](backend/prisma/schema.prisma#L4180-L4199)

下单时先调用 `/v1/orders/calculate-price` 给用户展示报价，真正创建订单时再在数据库事务内重新加载租金报价、车辆成本快照和异地还车费用，并比较 JSON 快照是否一致；任一价格规则或费用源变化都返回 `409`，要求前端重新确认报价。保险和附加服务不写死在前端，而是通过 `ValueFee` 中心解析每日保险价格和附加服务计费单位，下单后仍将明细写入 `additionalServices`。

Sources: [orders.ts](backend/src/routes/v1/orders.ts#L1485-L1540) [orders.ts](backend/src/routes/v1/orders.ts#L1576-L1938)

```mermaid
flowchart LR
  A[用户提交报价请求] --> B[按日计算租金]
  B --> C[保险/附加服务/异地还车]
  C --> D[外部报价响应]
  D --> E[创建订单引用同一车辆时段]
  E --> F[事务内二次冻结报价]
  F --> G{快照一致?}
  G -- 否 --> H[409 价格变化]
  G -- 是 --> I[创建 Order + VehicleLock + 状态日志]
  I --> J[支付截止时间 30 分钟]
```

事务内创建的库存锁 `expiresAt` 默认为订单创建后 24 小时，先作为临时预占锁；订单同时写入 `paymentDeadline`，默认 30 分钟支付截止。事务会一并生成状态日志、预留优惠券并写入佣金计划与分销归属快照，避免后续资金结算时缺少计价依据。

Sources: [orders.ts](backend/src/routes/v1/orders.ts#L1692-L1938)

## 库存检查与库存确认

车辆库存使用区间重叠判断，而不是简单日期相等：只要已有未释放锁满足 `startDate <= 新returnTime` 且 `endDate >= 新pickupTime`，并且锁未过期，就返回 `409 车辆库存已锁定`。创建订单、手动锁车和运营确认均使用同一重叠模型，避免“半小时级临时锁”和“租期锁”出现空白窗口。

Sources: [orders.ts](backend/src/routes/v1/orders.ts#L1361-L1397) [vehicles.ts](backend/src/routes/v1/vehicles.ts#L163-L200)

管理员库存决策是库存确认的权威动作：首先校验 `inventoryDecisionStatus` 必须为 `pending`，再锁定 `Vehicle` 行，重新检查是否存在其他订单冲突锁；无冲突则更新 `inventoryDecisionStatus=confirmed`、订单进入 `confirmed`，有成功支付时创建或复用取车履约任务。若选择拒绝，则订单进入 `cancelled`，释放本单库存锁，取消未完成的取车任务，并基于最近一笔成功支付自动创建待审核退款单。

Sources: [admin-orders.ts](backend/src/routes/admin-orders.ts#L1206-L1379)

后台库存日历通过订单、库存锁和调拨记录合并展示：车辆基础状态给出 `available/offline/in_use/locked/maintenance` 兜底，库存锁再叠加维护锁或普通客户订单锁，调拨记录按计划时间和完成时间投影为不可用窗口。查询范围限制为 62 天，避免一次返回超大日历数据。

Sources: [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L948-L979) [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L2050-L2056)

## 支付流程

`Payment` 模型挂在 `Order` 下，保存 `paymentNo`、`paymentMethod`、`amount`、`status` 和渠道参数 `paymentParams`；`TransferProof` 则保存线下转账凭证的私域 OSS 资产、备注和审核结果。租赁支付支持三种入口：在线支付、余额支付、线下转账凭证。MVP 明确拒绝组合支付，且支付金额必须等于订单 `actualAmount` 的整数分值。

Sources: [payments.ts](backend/src/routes/v1/payments.ts#L194-L301) [schema.prisma](backend/prisma/schema.prisma#L2001-L2016) [schema.prisma](backend/prisma/schema.prisma#L2331-L2343)

| 支付方式 | 创建后订单状态 | 资金确认动作 | 审核要求 |
|---|---|---|---|
| 在线支付 | 保持 `pending` | 渠道回调/主动轮询 | 渠道签名与金额校验 |
| 余额支付 | 直接 `paid` | 钱包扣款事务 | 无额外审核 |
| 转账凭证 | 先 `paid` | 管理员审核凭证后 `success` | PC 管理员复核 |

在线支付复用同一笔 pending 支付单：超时重试不换支付号，避免用户反复创建支付单；同时用渠道交易号和支付单做幂等关联。余额支付在事务内先锁订单行，确认无其他活跃支付单后扣钱包、创建成功支付单、推进订单为 `paid`、结算佣金和首单邀请奖励。转账凭证提交时会验证图片对象键属于当前订单的 `payments/transfer-proof` 私域路径，管理员批准后支付单才变为 `success`。

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L50-L114) [payments.ts](backend/src/routes/v1/payments.ts#L320-L437) [payment-review.ts](backend/src/routes/payment-review.ts#L15-L153)

渠道回调统一由支付通知路由接收，微信和支付宝均使用原始 UTF-8 正文验签；验签或入账失败时返回 `500` 让渠道重试，不能把查询失败解释为用户未支付。回调入账先通过 `pg_advisory_xact_lock` 串行化同一渠道交易，再校验支付单号、金额、应用号、商户号和付款人；若订单状态或金额已经变化，则仍记录成功支付但标记 `reviewRequired`，绝不复活已取消订单。

Sources: [payment-notifications.ts](backend/src/routes/payment-notifications.ts#L17-L87) [online-payment-service.ts](backend/src/services/online-payment-service.ts#L116-L175)

## 退款流程

退款以 `PaymentRefund` 为独立聚合，保存退款号、原支付单、订单、退款金额、渠道退款号、收费项快照、佣金可计提金额和审核结果。`refundFeeSnapshot` 和 `commissionableAmount` 是关键审计字段：退款审批时允许财务显式声明哪些收费项不计提佣金，后续佣金调整和邀请奖励回收都基于该快照，而不是重新猜测原始订单构成。

Sources: [schema.prisma](backend/prisma/schema.prisma#L2163-L2202)

退款先由 PC 管理员创建 pending 退款单，创建和审批都要求二次确认文案。审批通过时：微信/支付宝走渠道退款，余额支付走钱包退款；审批拒绝则回到订单原状态。渠道退款若返回 `PROCESSING`，退款单保持 `processing`，等待异步通知或主动查询。`settleOnlineRefund` 在事务内应用佣金退款调整、回收邀请奖励；只有当累计成功/处理中退款金额不小于原支付金额时，订单才进入 `refunded`，并释放日租优惠券。

Sources: [refunds.ts](backend/src/routes/finance/refunds.ts#L151-L203) [refunds.ts](backend/src/routes/finance/refunds.ts#L205-L457) [online-payment-service.ts](backend/src/services/online-payment-service.ts#L177-L193)

```mermaid
stateDiagram-v2
  [*] --> 已支付
  已支付 --> 客服创建退款单
  客服创建退款单 --> 退款审核
  退款审核 --> 渠道退款中: 在线渠道通过
  退款审核 --> 钱包退款: 余额支付通过
  退款审核 --> 已支付: 驳回
  渠道退款中 --> 已退款: 渠道成功且全额
  钱包退款 --> 已退款: 钱包成功且全额
  已退款 --> [*]
```

支付超时 worker 每分钟扫描支付截止已过且状态为 `pending/paid/confirmed` 的订单；只有净支付额小于 `actualAmount` 时才自动取消并释放锁。因此“已足额支付但运营尚未确认”的订单不会被超时取消，避免财务上已收款、业务上却静默失效。

Sources: [order-timeout-worker.ts](backend/src/services/order-timeout-worker.ts#L1-L63)

## 关键设计结论

这套架构的核心不变量是：订单价格变化必须在下单事务内被重新校验；车辆库存冲突必须按重叠区间判断并在决策时加行锁；支付与退款必须通过唯一支付号、渠道交易号、财务过账幂等键保持幂等；订单状态只由有权限的服务或回调推进，不在前端直接改写。工程上建议继续把“支付凭证审核”和“库存确认”作为两个独立的人工程序，避免把资金确认和车辆占用绑成一个事务。

Sources: [orders.ts](backend/src/routes/v1/orders.ts#L1815-L1938) [online-payment-service.ts](backend/src/services/online-payment-service.ts#L116-L175)

## 相邻阅读路径

继续阅读 [车辆主数据与品牌车型库](11-che-liang-zhu-shu-ju-yu-pin-pai-che-xing-ku) 可理解车辆租金、状态和库存日历的上游来源；进入 [售后、履约任务与验收签署](16-shou-hou-lu-yue-ren-wu-yu-yan-shou-qian-shu) 可查看确认订单后取车、事故和续租事务如何承接；[财务分润与供应商结算](18-cai-wu-fen-run-yu-gong-ying-shang-jie-suan) 则解释创建订单时冻结的佣金快照在支付与退款后如何调整。