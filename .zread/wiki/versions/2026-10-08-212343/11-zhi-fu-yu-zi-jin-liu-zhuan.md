本页聚焦叨叨房车系统中"钱怎么进来、怎么记账、怎么退回去、怎么出去"的完整链路。范围覆盖后端支付网关适配、三类支付单据模型、回调验签与幂等入账、退款与原路/钱包回退、钱包余额与冻结台账、提现与微信商家转账、复式记账与渠道对账，以及密钥与系统配置。不涉及分润与结算的收益分配算法（见 [分润与结算体系](12-fen-run-yu-jie-suan-ti-xi)），也不涉及前端页面级实现（见 [小程序端前端架构](21-xiao-cheng-xu-duan-qian-duan-jia-gou)）。

整个资金域的读法是：**先理解 3 张支付单据表 + 1 张记账总账表的数据模型，再看两张回调入口如何把渠道事实落库，最后看退款/提现两条出账链路如何与总账对齐**。

Sources: [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L1-L9), [online-payment-service.ts](backend/src/services/online-payment-service.ts#L10-L15), [financial-posting-service.ts](backend/src/services/financial-posting-service.ts#L1-L14)

## 资金流转的分层架构

系统把"支付"拆成三层：**渠道网关层**只负责与微信/支付宝签名加解密；**业务支付服务层**负责把渠道事实落到具体业务表并驱动业务状态机；**记账与对账层**负责生成不可变的复式记账凭证并支持渠道账单核对。三层之间的粘合剂是 `FinancialPostingLedger`——每一笔进账、退款、出账都以 `idempotencyKey` 唯一约束写入，重复回调不会重复记账。

```mermaid
flowchart TB
  subgraph Channel["渠道网关层 online-payment-gateway.ts"]
    WX["微信支付 v3 RSA-SHA256"]
    ALI["支付宝 RSA2 表单签名"]
  end
  subgraph Business["业务支付服务层"]
    OPS["online-payment-service.ts<br/>order / campsite / tour"]
    UBP["unified-business-payment-service.ts<br/>membership / wallet / static_parking"]
    WT["wechat-transfer-service.ts<br/>提现商家转账"]
  end
  subgraph Ledger["记账与对账层"]
    FP["financial-posting-service.ts"]
    REC["channel-reconciliation-diff-service.ts"]
    CBJ["channel-callback-job-service.ts"]
  end
  WX --> OPS
  WX --> UBP
  WX --> WT
  ALI --> OPS
  ALI --> UBP
  OPS --> FP
  UBP --> FP
  FP --> REC
  CBJ --> FP
```

网关层通过 `prepareOnlinePayment` 统一暴露"身份授权 + 下单"能力，返回一个带 `create(paymentNo, amount)` 闭包的适配器，业务层无需感知底层是微信 JSAPI 还是支付宝 `alipay.trade.create`。回调侧则由 `decodeWechatNotification` / `decodeAlipayNotification` 把原始报文解析为统一的 `PaymentNotice` 结构，签名校验、AppID/商户号比对、金额解析全部在这一层完成。

Sources: [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L93-L135), [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L207-L236), [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L248-L262)

| 层级 | 主要文件 | 职责边界 |
|---|---|---|
| 渠道网关 | `online-payment-gateway.ts` | 签名/验签、下单、退款提交、查单、商家转账 |
| 业务支付 | `online-payment-service.ts` | 租赁/营地/旅游三类支付单据的创建与入账 |
| 业务支付 | `unified-business-payment-service.ts` | 会员/钱包/静停等非订单业务支付 |
| 出账 | `wechat-transfer-service.ts` | 提现到微信零钱的商家转账 |
| 记账 | `financial-posting-service.ts` | 复式记账凭证、借贷科目映射 |
| 对账 | `channel-reconciliation-diff-service.ts` | 内部流水与渠道账单 CSV 差异比对 |

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L1-L9), [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L1-L10), [wechat-transfer-service.ts](backend/src/services/wechat-transfer-service.ts#L1-L7), [financial-posting-service.ts](backend/src/services/financial-posting-service.ts#L102-L140)

## 三类支付单据：订单、营地/旅游、统一业务支付

历史演进上，系统存在**两套并行的在线支付落库方案**。租赁订单（`Order`）、营地预订（`CampsiteBooking`）、旅游报名（`TourBooking`）各自有独立的支付表；而会员、钱包充值、静态停放这类"非订单业务"走统一的 `BusinessOnlinePayment`。`online-payment-service.ts` 用一张 `businessTables` 映射表把三者抽象成 `PaymentBusiness` 枚举，并用原生 SQL `FOR UPDATE` 行锁串行化同一业务对象的并发支付。

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L10-L31), [schema.prisma](backend/prisma/schema.prisma#L1971-L1989)

统一业务支付同样在事务内用 `pg_advisory_xact_lock` 按 `business_payment:{businessType}:{businessId}` 加锁，避免同一会员订单/充值单被重复创建支付。`businessType` 与 `businessId` 被设计为不可变的领域引用，这也是它在注释里被特别强调的原因。

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L9-L45), [schema.prisma](backend/prisma/schema.prisma#L2174-L2194)

```mermaid
erDiagram
  Order ||--o{ Payment : "orderId"
  CampsiteBooking ||--o{ CampsiteBookingPayment : "bookingId"
  TourBooking ||--o{ TourBookingPayment : "bookingId"
  Payment ||--o{ PaymentRefund : "paymentId"
  Account ||--o{ BusinessOnlinePayment : "accountId"
  BusinessOnlinePayment ||--o{ BusinessOnlineRefund : "paymentId"
  Payment ||--o{ FinancialPostingLedger : "relatedId(多态)"
  BusinessOnlinePayment ||--o{ FinancialPostingLedger : "relatedId(多态)"
```

| 单据 | 表 | 业务类型 | 退款表 | 记账关联 |
|---|---|---|---|---|
| 租赁订单支付 | `Payment` | `order` | `PaymentRefund` | `relatedType=order_payment` |
| 营地预订支付 | `CampsiteBookingPayment` | `campsite` | — | `relatedType=campsite_payment` |
| 旅游报名支付 | `TourBookingPayment` | `tour` | — | `relatedType=tour_payment` |
| 统一业务支付 | `BusinessOnlinePayment` | `membership`/`wallet`/`static_parking` | `BusinessOnlineRefund` | `relatedType={businessType}_payment` |

Sources: [schema.prisma](backend/prisma/schema.prisma#L2133-L2170), [schema.prisma](backend/prisma/schema.prisma#L2196-L2225), [online-payment-service.ts](backend/src/services/online-payment-service.ts#L137-L170)

## 在线支付下单：网关适配与会话保持

下单流程的核心不变量是：**同一个业务对象在存在 `pending`/`success` 支付单时，绝不允许切换渠道或重复创建**。`createOnlinePayment` 先在事务内锁业务行、校验账号归属与订单状态、检查是否已有活跃支付单，再写入一条 `pending` 支付单；出事务后调用渠道 `create()`，拿到用户在客户端唤起支付所需的参数再回写。若渠道调用超时，支付单号保持不变——**超时不代表未支付**，回调或主动查单仍可把它推进到 `success`。

```mermaid
sequenceDiagram
  participant MP as 小程序
  participant API as POST /v1/payments
  participant SVC as online-payment-service
  participant GW as 渠道网关
  MP->>API: authCode + orderId + paymentMethod
  API->>SVC: createOnlinePayment()
  SVC->>SVC: 事务内 FOR UPDATE 锁订单
  SVC->>SVC: 校验归属/状态/已有支付单
  SVC->>GW: prepareOnlinePayment(provider, authCode)
  GW-->>SVC: {appId, merchantId, payerId, create()}
  SVC->>SVC: 创建 pending 支付单
  SVC->>GW: create(paymentNo, amount)
  GW-->>SVC: 客户端唤起参数(client)
  SVC-->>API: 回写 paymentParams.client
  API-->>MP: paymentParams(签名包/交易号)
```

下单前的授权是一次性的：微信通过 `js_code` 换 `openid`，支付宝通过 `alipay.system.oauth.token` 换 `openId`。这些身份字段（`appId`/`merchantId`/`payerId`）会连同 `mode:'online'` 一起写入 `paymentParams`，并在回调入账时逐字段比对，防止"别人的回调"落进你的单。

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L67-L135), [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L93-L135)

客户端唤起参数通过 `clientPaymentParams` 过滤：`mode==='online'` 时只对外暴露 `client` 子对象，避免把内部记账字段（`merchantId`、`payerId`、`transactionId`）泄露给前端。统一业务支付（充值/会员）复用同一套下单范式，只是把单据写进 `BusinessOnlinePayment`。

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L49-L55), [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L30-L57)

## 支付回调与幂等入账

所有渠道回调集中在 `payment-notifications.ts`。这里有两个关键工程决策：其一是**为回调单独注册字符串解析器**——`removeContentTypeParser('application/json')` 后用 `parseAs:'string'` 重装，因为微信/支付宝验签必须基于原始 UTF-8 报文，JSON 反序列化会破坏签名字节；其二是**按 IP 限流 300 次/分钟**，与业务接口的账号级限流隔离。

Sources: [payment-notifications.ts](backend/src/routes/payment-notifications.ts#L18-L33), [payment-notifications.ts](backend/src/routes/payment-notifications.ts#L36-L56)

回调路由分为四类地址：支付 `/api/v1/payments/notify/{provider}`、退款 `/api/v1/refunds/notify/{provider}`、提现转账 `/api/v1/wallet/transfers/notify/wechat`，加上支付宝退款复用支付异步通知地址的兼容分支。`httpsCallback()` 在启动下单前就强校验回调 URL 必须是无 query/hash 的正式 HTTPS 地址，并把路径锁定为约定的 notify 路径，从源头杜绝"回调打不进来"。

Sources: [payment-notifications.ts](backend/src/routes/payment-notifications.ts#L57-L86), [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L20-L27)

入账分发采用**先统一业务、后订单业务**的顺序：`settlePaymentNotice` 先尝试 `settleUnifiedBusinessPayment`，返回 `false` 再走 `settleOnlinePayment`。退款同理。这样在单条回调处理函数里同时兼容两套单据模型，而无需在网关层区分业务类型。

Sources: [payment-notifications.ts](backend/src/routes/payment-notifications.ts#L8-L16), [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L64-L68)

入账事务用多把锁保证串行：先用 `pg_advisory_xact_lock(hashtextextended('{provider}:{transactionId}', 0))` 把**同一渠道交易号**全局互斥，再 `FOR UPDATE` 锁住业务对象行。校验通过后比对 `paymentParams` 中记录的 `appId`/`merchantId`/`payerId` 与回调是否一致，不一致直接抛"支付通知与原支付单不匹配"。已 `success` 且交易号相同的重复回调直接静默返回，交易号不同的则抛冲突。

```mermaid
flowchart TD
  A[收到回调] --> B{验签通过?}
  B -- 否 --> C[返回 500 等待渠道重试]
  B -- 是 --> D[advisory lock: provider:transactionId]
  D --> E{本地支付单存在?}
  E -- 否 --> F[抛 404]
  E -- 是 --> G{provider/金额/主体匹配?}
  G -- 否 --> H[抛 409 不匹配]
  G -- 是 --> I{status?}
  I -- success 且同交易号 --> J[静默返回]
  I -- 非 pending --> K[抛 409 状态不可入账]
  I -- pending --> L[写 FinancialPostingLedger]
  L --> M[更新业务状态 + 分润 + 邀请奖励]
```

订单类支付入账时会计算 `reviewRequired`：如果入账时订单状态已不是可支付态（如被取消），或渠道金额与 `actualAmount` 不符，则把 `status` 保持 `posted=pending_review` 并把 `reviewRequired=true` 写回支付单，**绝不复活一个已取消订单**，留待财务核查退款。这是防止"迟到的成功回调"造成业务错配的核心防线。

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L137-L172)

## 退款：审核、原路与钱包回退

退款有两条完全不同的实现路径，区别在单据表与审批范式。

**订单类退款**走 `finance/refunds.ts`：管理员创建退款单时必须提交二次确认文案 `确认创建退款单`，审核通过/驳回各有独立的二次确认文案。创建时校验"可退余额"= `payment.amount - 已占用的 pending/succeeded 退款金额`，并对退款收费项做合计校验与"是否参与分润"标记。审核通过时，若支付方式是 wechat/alipay 则调 `submitOnlineRefund` 走渠道原路退款；否则调 `applyWalletPaymentRefund` 退回用户钱包余额，并生成对应总账凭证。

Sources: [refunds.ts](backend/src/routes/finance/refunds.ts#L145-L200), [refunds.ts](backend/src/routes/finance/refunds.ts#L268-L300), [refunds.ts](backend/src/routes/finance/refunds.ts#L371-L399)

退款成功后会联动三件事：按可提成分润金额执行 `applyCommissionRefundAdjustment` 冲减分润、执行 `recoverInviteRewardForRefund` 追回邀请奖励、按是否全额退款把订单置为 `refunded` 或 `paid`。若订单已产生分润分配却没有收费项明细，退款会被拒绝（`退款缺少收费项明细，需财务补录后才能冲减分润`），强制人工补录后再冲账。

Sources: [refunds.ts](backend/src/routes/finance/refunds.ts#L300-L360)

**统一业务退款**走 `unified-business-payment-service.ts`，范式是申请→审核→提交渠道三段式。创建申请时对钱包充值退款会先冻结等额余额（`wallet_refund` 类型冻结台账），对会员退款会把关联权益批量置为 `frozen`；审核驳回则释放冻结/解冻权益。提交渠道失败时状态停在 `PROCESSING`，提示"查询原退款单，禁止重复退款"。

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L126-L165), [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L166-L200)

退款回调 `settleOnlineRefund` / `settleUnifiedBusinessRefund` 同样以 `refund:{provider}:{refundNo}` 加锁，校验退款单与原支付单的 provider/金额/原支付金额一致，终态 `SUCCESS` 才推进；`CLOSED` 释放预留冻结，非终态只更新渠道状态。审核流程的差异可总结为下表。

| 维度 | 订单类退款 | 统一业务退款 |
|---|---|---|
| 单据表 | `PaymentRefund` | `BusinessOnlineRefund` |
| 审批 | PC 管理员二次确认文案 | `approved` 布尔 + 审核人 |
| 幂等键 | `payment_refund:{id}:posted` | 请求头 `idempotency-key` |
| 钱包回退 | `applyWalletPaymentRefund` | 预留冻结 + 渠道退款后扣减余额 |
| 终态 | `succeeded` | `SUCCEEDED` |

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L174-L194), [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L201-L225)

## 超时取消与自动退款

租赁订单有独立的超时巡检 worker：每 60 秒扫描 `paymentDeadline <= now` 且状态处于可取消态的订单，事务内锁订单行后计算 `netPaid = 已成功支付 - 已成功退款`；若仍不足以覆盖应付金额，则取消订单、释放车辆锁、把 `pending` 支付单置为 `failed`，并对已成功支付但未退款的部分创建原路退款单。

Sources: [order-timeout-worker.ts](backend/src/services/order-timeout-worker.ts#L7-L51), [order-timeout-worker.ts](backend/src/services/order-timeout-worker.ts#L53-L63)

注意 `netPaid` 用 `payments.reduce(...) - completedRefunds` 计算，且退款占用判定把 `pending`/`approved`/`succeeded` 都算作已占用，避免对同一笔款项重复生成退款。worker 由 `index.ts` 在启动时统一挂载。

Sources: [order-timeout-worker.ts](backend/src/services/order-timeout-worker.ts#L24-L40), [index.ts](backend/src/index.ts#L6-L15)

## 钱包账户与资金可用性

钱包的核心账本字段是 `Account.balance`（分为单位整数），所有变动都通过 `createWalletTransaction` 写一条带 `balanceAfter` 快照的流水。可用余额不是单一字段，而是由 `getWalletAvailability` 动态推导：`availableBalance = balance - 活跃冻结额`，`frozenAmount = 挂起提现额 + 活跃冻结额`。这道公式是"余额够不够花"的唯一判据，订单支付、营地/旅游支付、提现申请全部走它。

Sources: [wallet-service.ts](backend/src/services/wallet-service.ts#L146-L218), [wallet-service.ts](backend/src/services/wallet-service.ts#L262-L300)

订单、营地、旅游三处余额支付逻辑几乎对称：查可用余额→不足抛"钱包余额不足"→扣减 `balance`→写 `EXPENSE/ORDER_PAYMENT` 流水。提现申请则在扣减余额后创建 `pending` 提现单，流水 `status='pending'`；审核通过把流水置 `success`，驳回则回冲余额并写一条 `REFUND` 收入流水。

Sources: [wallet-service.ts](backend/src/services/wallet-service.ts#L262-L420), [wallet-service.ts](backend/src/services/wallet-service.ts#L421-L520)

冻结台账 `WalletFreezeLedger` 支持 `active→deducted/released` 的终态流转，字段 `remainingAmount`/`deductedAmount`/`releasedAmount` 记录冻结额的消耗与释放，`freezeType` 区分场景（如 `recharge_refund`）。活跃冻结额通过 `status in ('active')` 聚合 `remainingAmount` 得出。

Sources: [schema.prisma](backend/prisma/schema.prisma#L2105-L2131), [wallet-service.ts](backend/src/services/wallet-service.ts#L146-L160)

## 提现与微信商家转账

提现是"审核 → 出账"两段式。申请落 `WalletWithdrawal`（`pending`），PC 管理员审核通过（`approved`）后，若提现账户类型为 `wechat` 才可提交商家转账。提交时通过 `CustomerIdentity` 找到当前支付小程序 AppID 对应的 `openid`，没有绑定身份直接拒绝。

Sources: [wallet-service.ts](backend/src/services/wallet-service.ts#L421-L475), [wallet-withdrawals.ts](backend/src/routes/wallet-withdrawals.ts#L163-L194)

商家转账状态机由 `settleWalletWechatTransfer` 收敛。它有一个重要护栏：**一旦进入终态（SUCCESS/CLOSED/FAILED）就永不回退**，迟到的通知不会反转既成财务事实；且状态更新使用带原状态条件的 `updateMany` 做乐观并发控制，`claimed.count !== 1` 说明已被其他请求处理。转账最终失败（`CLOSED`/`FAILED`）时才把金额加回余额并写"提现失败退回余额"流水。

Sources: [wechat-transfer-service.ts](backend/src/services/wechat-transfer-service.ts#L41-L67), [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L176-L205)

| 提现状态 | 触发点 | 资金动作 |
|---|---|---|
| `pending` | 用户申请 | 余额即扣，流水挂起 |
| `approved` | 管理员审核通过 | 流水转成功，可发起转账 |
| `paid` | 转账 `SUCCESS` | 无（资金已出账） |
| `transfer_failed` | 转账 `CLOSED`/`FAILED` | 余额加回，写 REFUND 流水 |
| `rejected` | 管理员驳回 | 余额加回，写 REFUND 流水 |

Sources: [wallet-withdrawals.ts](backend/src/routes/wallet-withdrawals.ts#L108-L160), [wechat-transfer-service.ts](backend/src/services/wechat-transfer-service.ts#L47-L63)

## 复式记账、资金对账与回调补偿

所有资金动作最终汇入 `FinancialPostingLedger`。`createFinancialPosting` 用原生 SQL `INSERT ... ON CONFLICT ("idempotencyKey") DO NOTHING RETURNING`，冲突时回查已存在记录返回，天然幂等。凭证的借贷科目由 `postingType` 通过 `generalLedgerAccountMappings` 映射表解析，调用方也可显式覆盖。

Sources: [financial-posting-service.ts](backend/src/services/financial-posting-service.ts#L102-L160), [schema.prisma](backend/prisma/schema.prisma#L251-L279)

| postingType | 借方科目 | 贷方科目 |
|---|---|---|
| `refund_wallet` | 2203.01 用户退款应付 | 2241.02 用户钱包余额 |
| `refund_channel` | 2203.01 用户退款应付 | 1002.01 渠道结算账户 |
| `guarantee_freeze` | 1122.01 客户保证金应收 | 2241.01 客户保证金负债 |
| `guarantee_deduct` | 2241.01 客户保证金负债 | 6001.02 保证金扣款收入 |
| `incident_wallet_compensation` | 6602.02 售后赔付成本 | 2241.02 用户钱包余额 |
| `vendor_payment` | 6602.03 维修供应商成本 | 1002.01 银行存款 |
| `invite_reward_settlement` | 6601.03 邀请奖励成本 | 2241.02 用户钱包余额 |
| `channel_reconciliation_adjustment` | 6602.04 渠道对账调整损益 | 1122.02 渠道对账应收调整 |

Sources: [financial-posting-service.ts](backend/src/services/financial-posting-service.ts#L35-L90)

渠道对账由 `channel-reconciliation-diff-service.ts` 实现，把内部导出的 CSV 与渠道账单 CSV 分别归一化后比对，产出四类差异：`amount_mismatch`（金额不符）、`internal_missing`（内部缺失）、`channel_missing`（渠道缺失）、`duplicate_channel_transaction`（渠道重复）。每类差异都带固定 `reviewAction` 指引，便于财务逐项处理。金额解析支持 `¥￥$` 前缀与千分位，交易号/状态字段通过别名列表兼容不同渠道表头。

Sources: [channel-reconciliation-diff-service.ts](backend/src/services/channel-reconciliation-diff-service.ts#L1-L31), [channel-reconciliation-diff-service.ts](backend/src/services/channel-reconciliation-diff-service.ts#L37-L45)

对于无法即时成交的渠道回调（如供应商付款回调），系统用 `ChannelCallbackJob` 落一份带 `signatureStatus`/`processingStatus`/`retryCount`/`nextRetryAt` 的作业记录，回调用 HMAC-SHA256 对规范化 payload 签名校验；失败时按 `min(retryCount*5, 60)` 分钟退避重试，重试成功再补写总账凭证。`channel-callback-service.ts` 的 `normalizeValue` 会排序对象键并剔除 `signature` 字段后做规范化，保证签名可复现。

Sources: [channel-callback-service.ts](backend/src/services/channel-callback-service.ts#L18-L113), [channel-callback-job-service.ts](backend/src/services/channel-callback-job-service.ts#L50-L66), [schema.prisma](backend/prisma/schema.prisma#L281-L301)

## 支付配置、密钥与就绪检查

在线支付的开关是**两段式**：系统设置里的支付总开关 `payment.enabled` 与通道模式 `channelMode`（`manual_review`/`direct`），加上各渠道自己的 `enabled`。`prepareOnlinePayment` 只有在 `payment.enabled && channelMode==='direct'` 时才放行，否则提示"在线支付尚未开通"。商户号/AppID/回调 URL 存在系统配置中，**私钥与公钥文件只存服务器文件系统**，通过 `*_PATH` 环境变量读取。

Sources: [system-settings-service.ts](backend/src/services/system-settings-service.ts#L15-L57), [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L28-L60), [online-payment-gateway.ts](backend/src/services/online-payment-gateway.ts#L95-L99)

微信需要 `WECHAT_PAY_API_V3_KEY`（32 字节）、私钥/公钥文件与公钥 ID；支付宝强制 `RSA2`，支持证书模式（`ALIPAY_APP_CERT_PATH` 三件套）或公钥模式，另需 `ALIPAY_SELLER_ID`。容器化场景用 `docker-compose.payment.yml` 覆盖，把宿主机密钥目录以只读方式挂载到 `/run/payment-keys`，密钥永不进镜像。

Sources: [backend/.env.example](backend/.env.example#L45-L52), [docker-compose.payment.yml](docker-compose.payment.yml#L1-L18)

`online-payment-readiness.ts` 提供上线前自检：读取系统配置、验证回调 URL 为规定 HTTPS 路径、校验 APIv3 密钥长度与密钥可解析性，任一不通过则退出码为 2。脚本明确声明"不发起付款，不证明商户权限、回调公网连通或真机支付成功"，只做本地配置就绪度判断。

Sources: [online-payment-readiness.ts](backend/scripts/online-payment-readiness.ts#L1-L38)

## 关键不变量一览

| 不变量 | 实现位置 | 破坏后的后果 |
|---|---|---|
| 同一业务对象不可并存多张活跃支付单 | `lockPaymentBusiness` + 事务内 `FOR UPDATE` | 重复扣款/渠道冲突 |
| 同一渠道交易号全局只入账一次 | `pg_advisory_xact_lock` + `FinancialPostingLedger.idempotencyKey` | 重复记账、重复发货 |
| 迟到的成功回调不复活已取消订单 | `reviewRequired` → `pending_review` | 业务状态错配 |
| 渠道主体必须与下单时一致 | `paymentParams` 比对 `appId/merchantId/payerId` | 错单入账 |
| 提现/转账终态不可回退 | `settleWalletWechatTransfer` 终态短路 | 资金事实被反转 |
| 退款不得超过可退余额 | `getRemainingRefundableAmount` / 预留聚合 | 超退 |
| 退款缺少收费项不得冲减分润 | `refunds.ts` 校验 `refundFeeSnapshot` | 分润账务错乱 |

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L56-L66), [refunds.ts](backend/src/routes/finance/refunds.ts#L112-L136), [wechat-transfer-service.ts](backend/src/services/wechat-transfer-service.ts#L41-L48), [refunds.ts](backend/src/routes/finance/refunds.ts#L337-L342)

## 下一步阅读

资金进来之后需要按规则分给平台、门店与服务商，收益分配与结算快照的完整逻辑见 [分润与结算体系](12-fen-run-yu-jie-suan-ti-xi)；钱包余额的消费场景、会员权益发放与优惠券核销见 [钱包、会员与优惠券](19-qian-bao-hui-yuan-yu-you-hui-quan)；支付相关表结构与迁移约定见 [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi)；支付接口的命名空间与契约测试见 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian)。