钱包、会员与优惠券是叨叨房车平台中三个紧密耦合的**用户资产域**：钱包承载可提现的现金余额，会员通过套餐购买授予带时效的权益额度，优惠券则提供订单级的营销抵扣。三者共享同一条“业务 → 支付 → 资产入账”的结算主干，且在数据模型、服务分层、路由命名空间三个层面上都遵循统一模式。本页聚焦这三者的数据结构、余额/额度/抵扣计算逻辑、核心服务与接口契约，帮助中级开发者理解资产如何在四端之间安全流转。

## 域定位与整体架构

这三个域在 `backend/prisma/schema.prisma` 中拥有独立的数据表群组，在 `backend/src/services/` 中拥有专属服务文件，并在路由层同时暴露 C 端（`/api/v1/*`）与管理端（`/api/admin/v1/*`）两套入口。它们与支付基础设施的边界是清晰的：**钱包余额与会员权益只在“订单支付成功”或“管理员审核通过”这两个确定时刻发生变更**，而非在用户发起时。

Sources: [schema.prisma](backend/prisma/schema.prisma#L3018-L3073)

```mermaid
flowchart LR
  subgraph Client["四端消费方"]
    MP["小程序<br/>profile-sub/wallet.vue<br/>profile-sub/coupons.vue"]
    ADM["PC 管理端<br/>modules/wallet<br/>modules/membership<br/>modules/coupons"]
  end

  subgraph API["Fastify 路由命名空间"]
    V1["/api/v1/*<br/>用户自助"]
    ADMNS["/api/admin/v1/*<br/>后台治理"]
  end

  subgraph SVC["领域服务层"]
    WS["wallet-service<br/>余额/冻结/提现"]
    MS["membership-service<br/>套餐/权益/成长值"]
    CS["coupon-service<br/>领券/抵扣/可用性"]
  end

  subgraph PAY["统一支付干线"]
    UBPS["unified-business-payment-service<br/>membership / wallet"]
  end

  MP --> V1
  ADM --> ADMNS
  V1 --> WS
  V1 --> MS
  V1 --> CS
  ADMNS --> WS
  ADMNS --> MS
  UBPS --> MS
  UBPS --> WS
```

三条路由模块的注册位置确认了这一分层：用户侧通过 `registerWalletRoutes`、`registerMembershipRoutes`、`registerCouponRoutes` 挂载于 `registerV1Routes` 阶段；管理侧通过 `registerAdminWalletWithdrawalRoutes`、`registerAdminMembershipRoutes`、`registerAdminCouponRoutes` 挂载于 `registerAdminRoutesPlugin` 阶段，最终由 `/api`、`/api/admin`、`/api/ops` 三个前缀分别装载。

Sources: [app.ts](backend/src/app.ts#L176-L180)

Sources: [app.ts](backend/src/app.ts#L238-L255)

Sources: [app.ts](backend/src/app.ts#L165-L270)

## 钱包域：余额、冻结与提现

钱包的核心语义是**“余额（balance）是可以提现的现金”**。账户余额字段 `balance` 以“分”为单位的整数存储于 `Account` 模型上，而所有余额变动都必须通过 `WalletTransaction` 流水记录留痕，其中 `balanceAfter` 字段快照了变动后的余额，`type`（`INCOME`/`EXPENSE`）、`source`（如 `ORDER_PAYMENT`、`WITHDRAWAL`、`RECHARGE`）、`status`（`pending`/`success`/`rejected`）三者共同构成审计维度。

Sources: [schema.prisma](backend/prisma/schema.prisma#L2084-L2103)

钱包的**可用余额**并非直接等于 `balance`，而是经过两层冻结剥离后的结果。`getWalletAvailability` 函数并行查询账户原始余额、所有 `pending` 状态的提现总额，以及 `WalletFreezeLedger` 中 `active` 状态的手工冻结金额，最终返回四个派生值：`availableBalance = max(balance - manualFrozenAmount, 0)`、`frozenAmount = pendingWithdrawalAmount + manualFrozenAmount`。这意味着用户申请提现的瞬间，资金虽未真正扣除渠道，但已从可用余额中被冻结。

Sources: [wallet-service.ts](backend/src/services/wallet-service.ts#L137-L188)

```mermaid
flowchart TD
  A["Account.balance<br/>原始余额"] --> B["getWalletAvailability"]
  C["WalletWithdrawal<br/>status=pending<br/>合计金额"] --> B
  D["WalletFreezeLedger<br/>status=active<br/>remainingAmount"] --> B
  B --> E["availableBalance<br/>= max(balance - 手工冻结, 0)"]
  B --> F["frozenAmount<br/>= 待审提现 + 手工冻结"]
  B --> G["balance<br/>原样返回"]
```

提现流程采用**“申请即冻结、审核定生死”**的两阶段设计。`createWalletWithdrawalRequest` 首先校验单笔金额不低于 `MIN_WALLET_WITHDRAW_CENTS`（即 10000 分 = 100 元，对应常量 `MIN_WALLET_WITHDRAW_CENTS`）以及可用余额充足，随后立即 `decrement` 账户余额、创建 `pending` 状态的 `WalletWithdrawal`、并写入一条 `pending` 的 `EXPENSE` 流水。审核阶段则由两个互斥函数收口：`approveWalletWithdrawal` 仅将提现单置为 `approved` 并将原流水状态更新为 `success`（余额不返还，视为真正扣除）；`rejectWalletWithdrawal` 则 `increment` 回账户余额、创建一条 `INCOME`/`REFUND` 的“提现驳回退回余额”流水，并将原流水置为 `rejected`。

Sources: [wallet-service.ts](backend/src/services/wallet-service.ts#L425-L489)

Sources: [wallet-service.ts](backend/src/services/wallet-service.ts#L491-L616)

管理端的提现审核引入了**双重确认（second confirm）**机制作为高风险操作的护栏。审核请求体必须携带 `action`（`approve`/`reject`）与 `secondConfirmText`，其值必须严格等于 `确认通过提现审核` 或 `确认驳回提现审核`，否则返回 400。通过后，整个审核过程包裹在数据库事务中，并写入一条 `module: 'wallet'` 的 `AdminAuditLog`，其 `before`/`after` 快照与 `metadata`（含 `highRiskSecondConfirm: true`）保证了资金操作的完整可追溯性。

Sources: [wallet-withdrawals.ts](backend/src/routes/wallet-withdrawals.ts#L98-L183)

钱包的**在线充值**通过统一支付服务走微信/支付宝渠道，而不是同步加钱。充值接口要求请求头携带 `idempotency-key`（长度不超过 120），并以 `wallet-recharge-{accountId}-{idempotencyKey}` 作为业务幂等键调用 `createUnifiedBusinessPayment`；只有支付渠道回调成功（`settleUnifiedBusinessPayment` 中 `businessType === 'wallet'` 分支）才真正 `increment` 余额并写入一条 `RECHARGE` 流水。此外，充值退款受特殊约束：`createUnifiedBusinessRefundRequest` 会在 `WalletFreezeLedger` 中创建一条 `recharge_refund` 冻结记录，且仅当 `availableBalance` 足以覆盖退款额时才允许，防止“充值后已消费却原路退款”的资金穿透。

Sources: [wallet-service.ts](backend/src/services/wallet-service.ts#L618-L655)

Sources: [v1/wallet.ts](backend/src/routes/v1/wallet.ts#L45-L59)

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L89-L96)

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L130-L134)

## 会员域：套餐、权益与额度账本

会员域的数据模型分为**模板层**与**实例层**两个平面。模板层由 `MembershipBenefit`（权益定义）、`MembershipPackage`（套餐）与 `MembershipPackageBenefit`（多对多关联，带 `sort` 排序）组成；实例层由 `MembershipEntitlement`（用户持有的权益额度）、`MembershipEntitlementEvent`（权益变动事件流）、`MembershipOrder`（购买订单）与 `MembershipRefund`（退款单）组成。权益模板的 `type` 枚举在管理端校验中被限定为 `DISCOUNT`、`COUPON`、`FREE_SERVICE`、`PRIORITY_BOOKING`、`DEPOSIT_WAIVER`、`DEDICATED_SUPPORT` 六类。

Sources: [schema.prisma](backend/prisma/schema.prisma#L380-L474)

Sources: [admin-membership.ts](backend/src/routes/admin-membership.ts#L144-L155)

会员的**活跃状态**由三个账户字段联合判定：`buildMembershipInfo` 计算 `active = Boolean(memberTagName && memberEndsAt > now)`，并在非活跃时把展示标签降级为 `普通会员`、把 `status` 置为 `EXPIRED`。值得注意的是，账户上的 `memberEndsAt` 才是权威时效来源，权益的 `expiresAt` 与之解耦——`issueMembershipEntitlementsForPackage` 在发放时为每条权益单独计算过期时间：若权益模板配置了 `validityDays`，则以 `validFrom + validityDays` 天为准，否则回退到套餐时长 `durationMonths` 个月。

Sources: [membership-service.ts](backend/src/services/membership-service.ts#L192-L212)

Sources: [membership-service.ts](backend/src/services/membership-service.ts#L379-L434)

`MembershipEntitlement` 是标准的**额度账本**：`totalQuantity`、`remainingQuantity`、`usedQuantity` 三字段追踪数量，`status` 在 `active`、`consumed`、`expired`、`frozen`、`revoked` 之间流转。每次数量或状态变更都会在同一事务内追加一条 `MembershipEntitlementEvent`，其 `action` 记录了 `issue`、`consume`、`expire`、`freeze`、`revoke` 等语义，并附带 `beforeRemaining`/`afterRemaining` 快照。核销函数 `consumeMembershipEntitlement` 在剩余量扣减至 0 时自动把状态迁移为 `consumed`；`revokeMembershipEntitlement` 则强制清零剩余量并置为 `revoked`。

Sources: [membership-service.ts](backend/src/services/membership-service.ts#L545-L586)

Sources: [membership-service.ts](backend/src/services/membership-service.ts#L621-L651)

**过期处理是惰性触发的**。`expireActiveMembershipEntitlements` 并不会由定时任务主动扫描，而是在管理端查询用户权益（`getAdminMembershipUserEntitlements`）时先行调用，将 `expiresAt < now` 且 `status = 'active'` 的权益批量置为 `expired` 并清零剩余量，随后才返回权益列表。这种"读时惰性迁移"的策略避免了额外的后台 worker，但要求所有依赖权益可用性的入口都先经过该函数。

Sources: [membership-service.ts](backend/src/services/membership-service.ts#L436-L470)

Sources: [membership-service.ts](backend/src/services/membership-service.ts#L472-L543)

会员**购买的三条支付路径**在 `POST /v1/membership/purchase` 与 `POST /v1/membership/renew` 中体现。`balance` 路径同步生效：直接更新账户会员字段并立即调用 `issueMembershipEntitlementsForPackage` 发放权益，订单 `activated: true`；`wechat`/`alipay` 路径则先以 `activated: false` 记录 `MembershipOrder`，再调用统一支付服务，等待渠道回调。续费路径的时效计算遵循**顺延规则**：`base = memberEndsAt > now ? memberEndsAt : now`，即在原到期日基础上叠加套餐时长，不会因提前续费而丢失剩余时长。

Sources: [v1/membership.ts](backend/src/routes/v1/membership.ts#L91-L153)

Sources: [v1/membership.ts](backend/src/routes/v1/membership.ts#L155-L200)

支付成功后的入账逻辑集中在 `settleUnifiedBusinessPayment` 的 `membership` 分支中，它首先校验订单 `status === 'pending'` 且金额一致（防篡改），然后按顺延规则更新账户会员时效、将订单置为 `active`、最后发放权益。同一分支还实现了**退款时的权益冻结**：`createUnifiedBusinessRefundRequest` 在会员退款场景下检查所有关联权益是否 `usedQuantity > 0`，只要存在已使用权益即拒绝直接退款，并提示"请按已使用权益规则人工核算"；纯未使用权益则被批量置为 `frozen`，待退款成功或关闭时再释放回 `active`。

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L78-L88)

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L135-L142)

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L162-L165)

## 优惠券域：券定义、领取与可用性判定

优惠券采用**"券模板 + 用户持有"**的两表结构。`Coupon` 定义券规则：`couponKind` 区分 `amount_discount`（金额满减）与 `daily_rental_day`（日租抵扣），`unit` 对应 `amount`/`day`，`stock` 与 `claimedCount` 构成库存，`limitPerUser` 限制领取数，`applicableProducts` 为 JSON 数组限定适用商品类型（`vehicle`、`campsite`、`tour`、`special-offer`），`validFrom`/`validTo` 限定有效期。`UserCoupon` 是用户持有的券实例，通过 `@@unique([accountId, couponId])` 保证**同一用户对同一张券只能持有一份**，其 `remainingUnits`/`reservedUnits` 字段专为日租抵扣券的"按天分批占用"设计。

Sources: [schema.prisma](backend/prisma/schema.prisma#L3018-L3073)

券的生命周期状态是**动态解析**的，而非存储在 `UserCoupon.status` 的静态值中。`resolveCouponStatus` 按优先级判定：若用户券 `status === 'used'` 或 `usedAt` 有值则返回 `used`；否则若过期（`status === 'expired'` 或券 `validTo < now`）返回 `expired`；否则返回 `available`。原始记录中状态字段默认值为 `available`，真正的语义由 `toCouponPayload` 在读取时实时计算，这避免了为大量券实例批量刷状态。

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L49-L105)

**领券是并发安全的关键点**。`claimCoupon` 在事务中执行三重校验：券存在且 `status === 'active'`、券未过期、`claimedCount < stock`；随后检查该用户是否已领取。真正的原子操作是 `tx.coupon.updateMany`，它在 `WHERE` 条件中同时约束 `claimedCount: { lt: tx.coupon.fields.stock }`，只有成功 `increment` 一行时才继续创建 `UserCoupon`——这一"条件更新 + 影响行数校验"模式在高并发领券下防止了超卖。错误信息 `优惠券已领完`、`您已领取过该优惠券`、`优惠券已过期` 在路由层被映射为 400，`优惠券不存在` 映射为 404。

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L216-L277)

Sources: [v1/coupons.ts](backend/src/routes/v1/coupons.ts#L148-L191)

**日租抵扣券**是三域中最特殊的券种，它不与金额挂钩而是按"天"占用。`reserveDailyRentalCoupon` 在订单创建时预占：要求 `couponKind === 'daily_rental_day'`、`unit === 'day'` 且 `remainingUnits >= days`，成功后 `decrement` 剩余天数、`increment` 预留天数并绑定 `orderId`。订单完成走 `finalizeDailyRentalCoupon` 核销，订单取消走 `releaseDailyRentalCoupon` 返还。与之配套的纯函数 `calculateDailyRentalRedemption` 定义了抵扣算法：将可用券天数与按时间顺序排列的每日租金数组取较短者，抵扣顺序上"从前往后"覆盖每日租金。

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L280-L320)

Sources: [daily-rental-coupon.ts](backend/src/services/daily-rental-coupon.ts#L1-L12)

**可用性判定**通过 `getCouponAvailability` 收敛为单一真值来源，返回 `{ available, reason }`。判定链条依次检查：券存在且 active → 用户是否已领取（未领取则提示"请先领取该优惠券"）→ 状态是否为 used/expired → 日租券剩余天数是否充足 → 订单金额是否达到 `minAmount` → 商品类型是否在 `applicableProducts` 内。C 端的 `POST /v1/coupons/check-availability` 与管理端的 `previewAdminCoupon` 都复用这套逻辑，保证前后端判定一致。

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L322-L403)

管理端的券列表引入了 **8 态生命周期与状态机**：`draft`、`pending`、`active`、`inactive`、`paused`、`expired`、`archived`、`voided`，并通过 `getCouponNextActions` 为每个状态声明合法的后继动作（如 `active` 可 `pause`/`archive`/`void`，`archived`/`voided` 为终态）。运营概览 `buildCouponOperationSummary` 计算领取率与使用率，`buildRiskHints` 则汇总限领数、库存余量、叠加规则等风险提示。

Sources: [admin-coupons.ts](backend/src/routes/admin-coupons.ts#L86-L184)

## 数据模型速查

下表汇总三域的核心模型及其关键字段语义，便于定位代码。

| 域 | 数据模型 | 关键字段 | 语义 |
| --- | --- | --- | --- |
| 钱包 | `Account.balance` | `Int` | 以分为单位的可提现余额 |
| 钱包 | `WalletTransaction` | `type`/`source`/`status`/`balanceAfter` | 收支流水与余额快照 |
| 钱包 | `WalletFreezeLedger` | `remainingAmount`/`status` | 手工冻结/退款预留的可用余额占用 |
| 钱包 | `WalletWithdrawal` | `status`/`reviewRemark`/`transfer` | 提现单，关联微信转账单 |
| 会员 | `MembershipPackage` | `price`/`durationMonths`/`autoRenewEnabled` | 套餐模板 |
| 会员 | `MembershipBenefit` | `type`/`grantQuantity`/`validityDays` | 权益模板 |
| 会员 | `MembershipEntitlement` | `totalQuantity`/`remainingQuantity`/`status` | 用户权益额度账本 |
| 会员 | `MembershipEntitlementEvent` | `action`/`beforeRemaining`/`afterRemaining` | 权益变动事件流 |
| 会员 | `MembershipOrder` / `MembershipRefund` | `orderType`/`status` | 购买订单与退款单 |
| 优惠券 | `Coupon` | `couponKind`/`stock`/`claimedCount`/`applicableProducts` | 券模板与库存 |
| 优惠券 | `UserCoupon` | `remainingUnits`/`reservedUnits` | 用户持券实例（唯一约束） |

Sources: [schema.prisma](backend/prisma/schema.prisma#L380-L525)

Sources: [schema.prisma](backend/prisma/schema.prisma#L2084-L2299)

Sources: [schema.prisma](backend/prisma/schema.prisma#L3018-L3073)

## API 契约速查

三域在 C 端与管理端暴露的接口遵循统一的响应包裹（`success(payload)`），金额在传输层一律以"元"暴露，落库则以"分"存储，转换由 `centsToYuan`/`yuanToCents` 承担。

| 端 | 方法 & 路径 | 作用 |
| --- | --- | --- |
| C 端 | `GET /v1/wallet/transactions` | 分页查询钱包流水（可筛 `type`） |
| C 端 | `POST /v1/wallet/recharge` | 发起在线充值（需幂等键） |
| C 端 | `POST /v1/wallet/withdraw` | 申请提现（≥100 元） |
| C 端 | `GET /v1/wallet/withdrawals/:no/transfer` | 查询微信转账状态 |
| C 端 | `GET /v1/membership/info` | 当前会员信息与权益 |
| C 端 | `GET /v1/membership/packages` / `benefits` | 公开套餐与权益列表 |
| C 端 | `POST /v1/membership/purchase` / `renew` | 购买/续费（微信/支付宝/余额） |
| C 端 | `GET /v1/coupons` / `/available` / `/my` | 券商城/可用券/我的券 |
| C 端 | `POST /v1/coupons/:id/claim` | 领取优惠券 |
| C 端 | `POST /v1/coupons/check-availability` | 校验券可用性 |
| 管理端 | `GET /v1/wallet/withdrawals` / `POST .../review` / `.../transfer` | 提现审核与转账提交 |
| 管理端 | `GET /v1/membership/orders` / `refunds` / `POST .../review` | 会员订单/退款治理 |
| 管理端 | `GET/POST/PATCH /admin/v1/coupons/*` | 券 CRUD、状态流转、复制、预览 |

Sources: [v1/wallet.ts](backend/src/routes/v1/wallet.ts#L32-L108)

Sources: [v1/membership.ts](backend/src/routes/v1/membership.ts#L41-L65)

Sources: [v1/coupons.ts](backend/src/routes/v1/coupons.ts#L113-L273)

Sources: [wallet-withdrawals.ts](backend/src/routes/wallet-withdrawals.ts#L49-L195)

Sources: [admin-coupons.ts](backend/src/routes/admin-coupons.ts#L10-L76)

## 四端消费视图

小程序端通过薄 API 层消费：`miniprogram/api/wallet.ts` 暴露 `getWalletSummary`（注意其实际请求路径为 `/v1/users/wallet`）、`getWalletTransactions`、`withdrawWallet`、`rechargeWallet`；`miniprogram/api/membership.ts` 暴露会员信息、套餐、购买、续费与自动续费开关；`miniprogram/api/coupon.ts` 通过 `utils/coupon` 中的归一化函数处理列表与详情。页面侧对应 `miniprogram/pages/profile-sub/wallet.vue`（充值走 `rechargeWallet({ amount, paymentMethod: 'wechat' })`）与 `profile-sub/coupons.vue`。

Sources: [api/wallet.ts](miniprogram/api/wallet.ts#L65-L123)

Sources: [api/membership.ts](miniprogram/api/membership.ts#L82-L149)

Sources: [api/coupon.ts](miniprogram/api/coupon.ts#L60-L122)

Sources: [wallet.vue](miniprogram/pages/profile-sub/wallet.vue#L156-L244)

PC 管理端通过 `admin-console/src/api/wallet.ts`、`membership.ts`、`coupons.ts` 三个模块对接后台。其中提现审核的页面逻辑 `withdrawal-review-page-logic.ts` 独立定义了权限码 `wallet.withdrawals.review` 与二次确认文案常量，并在 `buildWalletWithdrawalReviewPlan` 中集中校验"是否正在处理中、权限、ID 存在性、可审核状态、二次确认文本"，把 UI 层的交互前置条件收拢为可测试的纯函数。

Sources: [api/wallet.ts](admin-console/src/api/wallet.ts#L26-L56)

Sources: [api/membership.ts](admin-console/src/api/membership.ts#L12-L112)

Sources: [api/coupons.ts](admin-console/src/api/coupons.ts#L12-L111)

Sources: [withdrawal-review-page-logic.ts](admin-console/src/modules/wallet/withdrawal-review-page-logic.ts#L137-L202)

## 关键设计模式小结

下表提炼三域共享或各自突出的工程模式，便于横向理解。

| 模式 | 适用域 | 实现要点 | 价值 |
| --- | --- | --- | --- |
| 金额单位分离 | 全部 | 传输用元、落库用分 | 避免浮点误差 |
| 可用余额派生 | 钱包 | `balance − 待审提现 − 手工冻结` | 资金不可重复占用 |
| 条件更新防超卖 | 优惠券 | `updateMany` 带 `claimedCount < stock` | 高并发领券一致性 |
| 事件流账本 | 会员 | `Entitlement` + `Event` 双写 | 权益可追溯 |
| 惰性过期 | 会员 | 读时批量置 `expired` | 免后台任务 |
| 高风险二次确认 | 钱包 | `secondConfirmText` + 审计日志 | 资金操作护栏 |
| 支付幂等键 | 钱包/会员 | `businessType+businessId` 幂等 | 防重复入账 |
| 授权冻结预留 | 钱包/会员 | `WalletFreezeLedger`/权益 `frozen` | 退款前先锁资源 |

Sources: [wallet-service.ts](backend/src/services/wallet-service.ts#L41-L188)

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L216-L277)

Sources: [membership-service.ts](backend/src/services/membership-service.ts#L379-L470)

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L25-L56)

## 与其他域的衔接

理解本页后，建议继续阅读与之强耦合的相邻页面。**资金结算**方向的细节（分润、佣金、供应商结算）见 [分润与结算体系](12-fen-run-yu-jie-suan-ti-xi)；**支付干线**中渠道下单、回调验签与统一支付单的完整实现见 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)；**数据模型与迁移**的全局视图见 [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi)；本域接口所属的命名空间约定见 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian)；前端消费页面的架构见 [小程序端前端架构](21-xiao-cheng-xu-duan-qian-duan-jia-gou) 与 [PC 管理端前端架构](20-pc-guan-li-duan-qian-duan-jia-gou)。若需了解验证方式，可参考 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi) 中的 `wallet.contract.test.ts`、`coupon.contract.test.ts`、`admin-membership.contract.test.ts` 等契约测试。

Sources: [app.ts](backend/src/app.ts#L96-L97)