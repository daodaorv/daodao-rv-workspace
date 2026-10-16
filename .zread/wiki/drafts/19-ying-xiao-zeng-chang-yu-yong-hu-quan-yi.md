营销增长与用户权益是本项目中连接“拉新—转化—复购—退款回退”的完整业务闭环。它不是一个单一的营销模块，而是由**会员权益体系**、**优惠券中心**、**邀请返利**、**特惠套餐**与**分享增长**五条链路共同构成的增长引擎。本页聚焦于这五条链路的领域边界、数据模型、对外契约和可逆生命周期；涉及的财务分润、订单库存、支付通道等底层机制只在营销权益实际耦合处展开，详细内容请参阅 [财务分润与供应商结算](18-cai-wu-fen-run-yu-gong-ying-shang-jie-suan) 与 [租赁订单、库存与支付退款](12-zu-ren-ding-dan-ku-cun-yu-zhi-fu-tui-kuan)。

在开始阅读前，先建立整体认知：营销增长链路的核心特征不是“发出去多少”，而是**每一条发放都必须有对应的核销、过期或追回路径**。优惠券以库存事务加用户券唯一约束防止超发，会员权益以权益台账记录每次发放与核销，邀请返利以钱包流水承载现金奖励并在退款时按比例追回。理解这一点，就能理解为什么后端把优惠券领取、会员权益发放、邀请返利结算都设计成独立服务，并由路由层在事务中组合调用。

Sources: [schema.prisma](backend/prisma/schema.prisma#L3155-L3210)、[coupon-service.ts](backend/src/services/coupon-service.ts#L216-L277)、[membership-service.ts](backend/src/services/membership-service.ts#L379-L434)、[invite-reward-service.ts](backend/src/services/invite-reward-service.ts#L109-L183)

## 领域全景与模块划分

从代码结构看，营销增长与用户权益并不存在于 `backend/src/modules/` 下——该目录当前只有 `auth`、`health`、`stores` 三个模块。真正的实现分布在 `backend/src/routes/`（对外 HTTP 契约）、`backend/src/services/`（领域逻辑）和 `miniprogram/pages/`（用户触点）三处。`docs/modules/marketing`、`docs/modules/membership`、`docs/modules/coupons` 目前仅保留 `CHANGELOG.md`，作为模块变更记录而非设计文档。

下表给出五条链路的职责边界与主要证据位置：

| 链路 | 核心模型 | 领域服务 | 用户端页面 | 后台页面 |
| --- | --- | --- | --- | --- |
| 会员权益 | `MembershipBenefit` / `MembershipPackage` / `MembershipEntitlement` | `membership-service.ts` | `pages/business/membership/*` | `MembershipPackagesPage.vue` |
| 优惠券 | `Coupon` / `UserCoupon` | `coupon-service.ts`、`daily-rental-coupon.ts` | `pages/business/coupon-mall/*`、`pages/profile-sub/coupons.vue` | `AdminCouponsPage.vue` |
| 邀请返利 | `InviteRewardRule` / `InviteRewardLedger` / `InviteRewardRecovery` | `invite-reward-service.ts`、`invite-reward-recovery-service.ts` | `pages/profile-sub/promotion-center.vue` | `AdminShareInvitePage.vue` |
| 特惠套餐 | `SpecialOfferProduct` | `special-offer-service.ts` | `pages/business/special-offer/*` | `AdminSpecialOffersPage.vue` |
| 分享增长 | `ShareRecord` | `routes/v1/share.ts` | `pages/business/share/achievements.vue` | `AdminShareInvitePage.vue` |

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L1-L27)、[membership-service.ts](backend/src/services/membership-service.ts#L1-L35)、[invite-reward-service.ts](backend/src/services/invite-reward-service.ts#L1-L6)、[special-offer-service.ts](backend/src/services/special-offer-service.ts#L1-L5)、[share.ts](backend/src/routes/v1/share.ts#L14-L42)

## 核心架构与权益流转

下图展示五条链路如何共享“支付成功”与“退款审核”两个关键节点。营销权益的发放与追回不是由自身页面触发，而是由支付回调与退款审核流程驱动；这是理解本页最重要的架构前提。

```mermaid
flowchart TD
    subgraph 用户触点
        CP[优惠券中心<br/>coupon-mall]
        MP[会员中心<br/>membership]
        PC[推广中心<br/>promotion-center]
        SO[特惠套餐<br/>special-offer]
    end

    subgraph 后端契约层
        CR[/v1/coupons/]
        MR[/v1/membership/]
        SR[/v1/share/]
        SOR[/v1/special-offers/]
    end

    subgraph 领域服务
        CS[coupon-service]
        MS[membership-service]
        IRS[invite-reward-service]
        IRRS[invite-reward-recovery-service]
        SOS[special-offer-service]
    end

    支付回调[统一支付回调<br/>settleUnifiedBusinessPayment]
    退款审核[退款审核<br/>refunds / online-payment]

    CP --> CR --> CS
    MP --> MR --> MS
    PC --> SR --> IRS
    SO --> SOR --> SOS
    SOS --> CS

    支付回调 -->|会员支付成功| MS
    支付回调 -->|首单支付成功| IRS
    注册[用户注册] --> IRS
    退款审核 -->|订单退款| IRRS
    IRRS -->|钱包扣减| 钱包[(WalletTransaction)]
    IRS -->|现金奖励| 钱包
    IRS -->|优惠券奖励| CS
    退款审核 -->|租赁退款| CS
```

Sources: [unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L61-L114)、[online-payment-service.ts](backend/src/services/online-payment-service.ts#L162-L188)、[coupon-service.ts](backend/src/services/coupon-service.ts#L280-L320)、[invite-reward-service.ts](backend/src/services/invite-reward-service.ts#L185-L245)

## 会员权益体系

会员体系采用**三层模型**：`MembershipBenefit` 定义权益种类（折扣、优惠券、免费服务、优先预订、免押金、专属客服），`MembershipPackage` 定义可售套餐并按 `sort` 排序绑定权益，`MembershipEntitlement` 则是用户实际持有的权益实例，记录 `totalQuantity`、`remainingQuantity`、`usedQuantity`、`validFrom`、`expiresAt` 与 `status`。后端的 `type` 枚举在管理端严格校验为六种具名值。

会员套餐的 `durationMonths` 与权益的 `validityDays` 是两条独立的有效期路径：权益未配置 `validityDays` 时，到期时间按套餐月数顺延；配置了则按天数计算。这一规则在 `issueMembershipEntitlementsForPackage` 中实现，并通过 `events` 关系写入一条 `issue` 事件，形成可审计台账。

Sources: [schema.prisma](backend/prisma/schema.prisma#L381-L456)、[admin-membership.ts](backend/src/routes/admin-membership.ts#L144-L155)、[membership-service.ts](backend/src/services/membership-service.ts#L379-L434)

### 支付成功后才发放权益

会员购买与续费的核心约束是：**渠道支付方式下，权益不会在创建订单时发放**。`/v1/membership/purchase` 与 `/v1/membership/renew` 在 `paymentMethod` 为 `wechat` 或 `alipay` 时，仅调用 `recordMembershipOrder` 创建待支付订单并返回统一的业务支付单，`activated` 为 `false`；只有 `balance`（余额支付）分支才立即更新账户会员信息并发放权益。

真正的渠道支付成功处理集中在 `settleUnifiedBusinessPayment`：它先校验支付单金额、收款主体与渠道交易号，再更新 `MembershipOrder` 为 `active`，并调用 `issueMembershipEntitlementsForPackage` 发放权益。该函数通过 `pg_advisory_xact_lock` 与行锁保证回调可重复执行而不会重复发放。

Sources: [membership.ts](backend/src/routes/v1/membership.ts#L91-L153)、[membership.ts](backend/src/routes/v1/membership.ts#L155-L239)、[unified-business-payment-service.ts](backend/src/services/unified-business-payment-service.ts#L61-L89)

### 权益的核销、冻结与撤销

会员权益不是只增不减的计数器。`consumeMembershipEntitlement` 在核销时校验权益处于 `active` 且剩余次数充足，核销后剩余为 0 时状态转为 `consumed`；`freezeMembershipEntitlement` 将权益置为 `frozen` 但保留剩余数量；`revokeMembershipEntitlement` 则清零剩余数量并置为 `revoked`。三个动作都会写入对应的 `MembershipEntitlementEvent`，保证权益状态的每一次变化都可追溯。

需要特别注意的是，`expireActiveMembershipEntitlements` 只处理 `expiresAt` 早于当前时间的 `active` 权益，将其置为 `expired` 并清零剩余。会员到期与权益过期是两套并行机制，页面展示时以权益自身的 `status` 与 `expiresAt` 为准。

Sources: [membership-service.ts](backend/src/services/membership-service.ts#L436-L470)、[membership-service.ts](backend/src/services/membership-service.ts#L545-L586)、[membership-service.ts](backend/src/services/membership-service.ts#L588-L651)

### 管理端契约

管理端通过 `/v1/membership/*` 系列接口管理权益与套餐：`createBenefitSchema` 约束权益的 `type`、`grantQuantity`（1–999）、`validityDays`（1–3650）；`createPackageSchema` 强制 `benefitIds` 至少一项，因此**套餐创建时不允许无权益套餐**。用户权益查询接口 `/v1/membership/user-entitlements` 以 `keyword` 为必填参数，支持按账户 ID、手机号或昵称定位。

Sources: [admin-membership.ts](backend/src/routes/admin-membership.ts#L88-L155)、[admin-membership.ts](backend/src/routes/admin-membership.ts#L41-L43)、[membership-service.ts](backend/src/services/membership-service.ts#L472-L543)

## 优惠券中心

优惠券是营销链路中唯一同时服务“拉新（邀请奖励）”和“转化（下单抵扣）”的权益载体。`Coupon` 模型定义了模板层的库存与规则，`UserCoupon` 模型定义用户持有实例；两者的关键约束是 `UserCoupon @@unique([accountId, couponId])`，即同一用户对同一券模板只能持有一张。

优惠券存在两种券种：默认的 `amount_discount`（金额券）与日租专用的 `daily_rental_day`（日租抵用券）。日租券使用 `remainingUnits` / `reservedUnits` 双字段管理天数，而金额券沿用 `amount` 与 `minAmount` 的单次抵扣语义。`toCouponPayload` 统一将这两种券转换成前端载荷，并在日租券场景额外输出 `usableDays`。

Sources: [schema.prisma](backend/prisma/schema.prisma#L3155-L3210)、[coupon-service.ts](backend/src/services/coupon-service.ts#L107-L155)

### 原子领取与超发防护

优惠券领取的核心是 `claimCoupon` 的库存原子递增：它先校验券模板有效、未过期且未领完，再检查用户是否已领，随后使用 `updateMany` 在 `claimedCount < stock` 的条件下执行 `increment`，只有 `reserved.count === 1` 时才创建 `UserCoupon`。这个条件更新替代了先读后写，避免并发领取导致超发。`docs/modules/coupons/CHANGELOG.md` 记录了该修复的动因——末张券双人并发领取时旧实现两次都成功。

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L216-L277)、[CHANGELOG.md](docs/modules/coupons/CHANGELOG.md#L11-L17)

### 可用性校验与适用商品

`getCouponAvailability` 是优惠券在真实下单前的统一闸门，依次校验：券模板存在且 `active`、用户已领取、日租券剩余天数充足、未使用、未过期、订单金额满足 `minAmount`、适用商品包含当前 `productType`。支持的商品类型限定为 `vehicle`、`campsite`、`tour`、`special-offer` 四类，与前端 `APPLICABLE_PRODUCT_LABELS` 的展示映射保持一致。

特惠套餐下单前会调用同一个函数，并把 `productType` 设为 `special-offer`；这意味着特惠券的适用范围校验与普通优惠券完全复用同一套规则，而不是特惠模块自建判断。

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L20-L27)、[coupon-service.ts](backend/src/services/coupon-service.ts#L322-L402)、[special-offers.ts](backend/src/routes/v1/special-offers.ts#L124-L154)

### 日租券的预占、释放与核销

日租抵用券的生命周期比金额券复杂，因为它的核销发生在履约完成而非下单时刻。用户下单时调用 `reserveDailyRentalCoupon`，以事务条件更新把 `remainingUnits` 转入 `reservedUnits` 并写入订单关联；订单取消时调用 `releaseDailyRentalCoupon` 把预占天数归还；还车履约完成时调用 `finalizeDailyRentalCoupon` 扣减预占天数，当剩余与预占都为 0 时把用户券置为 `used`。

这三条路径分别挂载在订单创建、订单取消与履约完成节点上：`v1/orders.ts` 负责预占与取消释放，`finance/refunds.ts` 在退款审核通过时释放，`fulfillment-service.ts` 在还车完成时核销。这意味着**日租券的最终状态由订单履约决定**，而不是由支付或退款单独决定。

Sources: [coupon-service.ts](backend/src/services/coupon-service.ts#L280-L320)、[orders.ts](backend/src/routes/v1/orders.ts#L1888-L1888)、[refunds.ts](backend/src/routes/finance/refunds.ts#L347-L347)、[fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L714-L714)

### 管理端生命周期

后台优惠券采用八态生命周期：`draft`、`pending`、`active`、`inactive`、`paused`、`expired`、`archived`、`voided`。`getCouponNextActions` 为每个状态给出允许的下一步动作，例如 `draft` 可提交、发布或归档，`archived` 与 `voided` 不可再变更。`buildCouponOperationSummary` 额外输出库存摘要与领取核销统计，帮助运营判断券的健康度。创建接口 `createCouponSchema` 默认券种为 `amount_discount`，并支持日租券字段。

Sources: [admin-coupons.ts](backend/src/routes/admin-coupons.ts#L18-L124)、[admin-coupons.ts](backend/src/routes/admin-coupons.ts#L151-L184)、[admin-coupons.ts](backend/src/routes/admin-coupons.ts#L29-L54)

## 邀请返利与分享增长

邀请返利由**规则层**、**台账层**与**追回层**三张表构成。`InviteRewardRule` 定义触发事件（`register` 或 `first_order_completed`）、奖励类型（`cash` 或 `coupon`）、奖励金额、关联券模板、生效区间、受众与每人上限；`InviteRewardLedger` 记录每次结算；`InviteRewardRecovery` 记录每笔退款对应的追回明细。

`InviteRewardLedger` 上 `@@unique([invitedAccountId, rewardSource])` 是幂等性的基石——同一被邀请人同一触发事件只能有一条奖励记录，重复调用会返回既有记录而非重复发放。被邀请人关系通过 `Account.referredById` 与 `inviteRelationStatus` 维护，活跃关系之外不结算首单奖励。

Sources: [schema.prisma](backend/prisma/schema.prisma#L3573-L3646)、[schema.prisma](backend/prisma/schema.prisma#L51-L57)、[invite-reward-service.ts](backend/src/services/invite-reward-service.ts#L109-L124)

### 注册奖与首单奖

注册奖励在用户注册时通过 `settleRegistrationInviteReward` 结算，未匹配到活动规则时使用 `fallbackAmount: 500`（即 5 元）作为兜底；首单奖励在支付成功后通过 `settleFirstOrderInviteReward` 结算，且该函数会额外校验：被邀请人存在推荐人、推荐关系为 `active`、已支付订单数不超过 1。若规则类型为 `coupon`，则在同一事务中调用 `claimCoupon` 发放优惠券，券库存不足会导致奖励冻结而非失败。

规则的选取由 `findActiveInviteRewardRule` 完成，按 `sort` 升序、`updatedAt` 降序排序，且只选取当前时间落在 `startsAt` / `endsAt` 区间内的活跃规则。若规则配置了 `limitPerInviter`，结算前会统计该邀请人已结算数量并给出 `limit_exceeded` 风险状态。

Sources: [invite-reward-service.ts](backend/src/services/invite-reward-service.ts#L28-L47)、[invite-reward-service.ts](backend/src/services/invite-reward-service.ts#L49-L91)、[invite-reward-service.ts](backend/src/services/invite-reward-service.ts#L185-L245)

### 现金奖励与钱包耦合

现金奖励最终通过钱包账户承载。管理端 `/v1/finance/invite-rewards` 列表接口会同时查询 `InviteRewardLedger` 与关联的 `WalletTransaction`（`relatedType = 'invite_reward_ledger'`），把奖励与钱包流水一并返回，便于财务核对。这一设计让邀请返利在数据上既是营销记录，也是财务流水的一部分。

Sources: [invite-rewards.ts](backend/src/routes/finance/invite-rewards.ts#L114-L160)、[schema.prisma](backend/prisma/schema.prisma#L3595-L3617)

### 退款时的奖励追回

邀请返利的可逆性是本链路最有约束力的设计。`recoverInviteRewardForRefund` 只处理 `first_order_completed`、`cash` 且状态为 `granted` 的台账；它先对台账行加 `FOR UPDATE` 锁以串行化同一奖励的多笔退款，再以 `refundReference` 做幂等检查。追回金额采用**按累计退款比例摊销**的算法：`rewardAmount * 累计退款额 / 已支付金额`，并用 `recoverableAmountCents` 累加限制总额不超过奖励金额。

需要特别说明的是余额不足的处理：当邀请人钱包余额小于应追回金额时，函数**不会把余额扣成负数**，而是创建 `pending_recovery` 记录等待后续重试；`retryInviteRewardRecovery` 负责重试并在余额充足时完成扣减并写入一条 `INVITE_REWARD_RECOVERY` 类型的钱包流水。

Sources: [invite-reward-recovery-service.ts](backend/src/services/invite-reward-recovery-service.ts#L19-L101)、[invite-reward-recovery-service.ts](backend/src/services/invite-reward-recovery-service.ts#L103-L116)

该追回函数已被多个退款路径调用，覆盖了四种订单类型：租赁退款（`finance/refunds.ts` 与 `online-payment-service.ts`）、销售订单退款（`admin-sales-orders.ts`）、营地退款（`campsites.ts`）与旅游退款（`tours.ts`）。这印证了 `docs/modules/marketing/CHANGELOG.md` 中“退款追回服务被租赁、销售、营地、旅游退款路径调用”的记录。

Sources: [refunds.ts](backend/src/routes/finance/refunds.ts#L358-L358)、[online-payment-service.ts](backend/src/services/online-payment-service.ts#L188-L188)、[admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L262-L262)、[campsites.ts](backend/src/routes/campsites.ts#L890-L890)、[tours.ts](backend/src/routes/tours.ts#L911-L911)

### 分享记录与成就

分享链路独立于返利链路，通过 `ShareRecord` 记录分享行为。`routes/v1/share.ts` 定义了七个可分享场景（`vehicle`、`special_offer`、`community`、`campsite`、`tour`、`hosting`、`invite`）与三种分享方式（小程序、海报、朋友圈），并提供三档成就定义：分享新星（1 次）、分享达人（10 次）、邀请伯乐（3 次注册转化）。分享记录包含 `viewCount` 与 `conversionCount`，为增长漏斗提供曝光到转化的数据基础。

Sources: [share.ts](backend/src/routes/v1/share.ts#L14-L42)、[share.ts](backend/src/routes/v1/share.ts#L100-L120)

`docs/modules/marketing/CHANGELOG.md` 记录了一次重要的客户端清理：小程序 `api/share.ts` 中 `getShareHistory`、`bindInviteRelation`、`verifyShare`、`reportAbnormalShare` 四个方法因无调用方被删除，其中后两者指向后端未注册路径。这说明分享链路的客户端封装曾经超出后端实际契约，维护时应以已注册路由为准。

Sources: [CHANGELOG.md](docs/modules/marketing/CHANGELOG.md#L10-L16)

## 特惠套餐

特惠套餐是营销链路中唯一直接生成订单的权益产品。`SpecialOfferProduct` 绑定车辆、取还门店、套餐价与划线价、租赁天数、总名额、可用日期区间，以及公告、套餐内容、预订须知与取消政策等展示型 JSON 字段。它与普通租赁订单的区别在于：套餐价由运营预设，而不是由车辆实时报价计算。

Sources: [schema.prisma](backend/prisma/schema.prisma#L549-L580)、[special-offer-service.ts](backend/src/services/special-offer-service.ts#L7-L84)

### 下单流程与名额校验

特惠套餐下单是一个多阶段校验流程：先做账户下单风险研判（`evaluateAccountOrderCreationRisk`，含拒审驾照拦截），再校验套餐存在、取车时间有效、取车日期落在套餐范围内、当日名额可用，随后解析保险费用（来自增值费用中心，未配置则直接报错），计算基础价与优惠券抵扣，最后在事务内生成本订单、写入订单状态日志、核销用户券并创建车辆锁。

优惠券在特惠订单中的核销是强一致的：事务内以 `status = 'available'` 为条件更新 `UserCoupon` 为 `used`，若更新行数不等于 1 则抛错回滚，避免同一张券被两笔订单同时使用。

Sources: [special-offers.ts](backend/src/routes/v1/special-offers.ts#L116-L154)、[special-offers.ts](backend/src/routes/v1/special-offers.ts#L231-L361)

### 名额与有效订单状态

特惠套餐的已用名额不是简单累加，而是通过 `countSpecialOfferOrders` 统计处于活跃状态的订单。`SPECIAL_OFFER_ACTIVE_ORDER_STATUSES` 明确列出计入名额的订单状态为 `pending`、`paid`、`confirmed`、`ready`、`in_use`，即已取消或已完成的订单会释放名额。理解这一点有助于诊断“名额已满但实际可约”的运营问题。

Sources: [special-offer-service.ts](backend/src/services/special-offer-service.ts#L4-L5)、[special-offer-service.ts](backend/src/services/special-offer-service.ts#L262-L316)

### 管理端配置

管理端 `/v1/special-offers` 提供完整的增改查与媒体上传能力。`createSpecialOfferSchema` 要求 `routeKey`、`routeFrom`、`routeTo`、`vehicleId`、取还门店、价格、租赁天数（1–30）、总名额、可用起止日期与公告均为必填；`ensureSpecialOfferReferences` 会校验车辆与门店引用真实存在。媒体上传接口复用统一的文件资产与引用表，并将领域标记为 `special-offers`。

Sources: [admin-special-offers.ts](backend/src/routes/admin-special-offers.ts#L32-L92)、[admin-special-offers.ts](backend/src/routes/admin-special-offers.ts#L119-L175)

## 四端触点与后台治理

营销权益的四个触点面向不同角色，理解其分工可以避免把后台治理能力误判为用户端功能。

| 角色 | 端 | 主要入口 | 关键能力 |
| --- | --- | --- | --- |
| 车主/租车用户 | 小程序 | `business/coupon-mall`、`business/membership`、`profile-sub/coupons`、`profile-sub/promotion-center`、`business/special-offer` | 领券、查看我的优惠券、购买/续费会员、查看邀请进度、下单特惠套餐 |
| 运营人员 | PC 管理台 | `AdminCouponsPage.vue`、`MembershipPackagesPage.vue`、`AdminSpecialOffersPage.vue`、`AdminShareInvitePage.vue` | 券模板生命周期、会员套餐与权益、特惠套餐、邀请规则与返利台账 |
| 财务人员 | PC 管理台 | `AdminFinancePage.vue`、`SettlementCenterPage.vue` | 邀请返利流水核对、奖励追回重试 |
| 分享用户 | 小程序 | `business/share/achievements.vue` | 查看分享成就与转化数据 |

Sources: [coupons-page-logic.ts](admin-console/src/modules/coupons/coupons-page-logic.ts)、[membership-page-logic.ts](admin-console/src/modules/membership/membership-page-logic.ts)、[share-invite-page-logic.ts](admin-console/src/modules/share-invite/share-invite-page-logic.ts)、[special-offer-page-logic.ts](admin-console/src/modules/special-offers/special-offer-page-logic.ts)、[admin-coupons.ts](backend/src/routes/admin-coupons.ts#L1-L8)

在后台治理侧，营销操作的审计与权限是三条硬约束的共同落点：优惠券生命周期变更、会员套餐与权益变更、邀请奖励规则变更都通过 `createAdminAuditLog` 写入审计日志；`ensurePcAdminUser` 确保仅 PC 管理员可访问这些接口。`AdminCouponsPage.vue`、`MembershipPackagesPage.vue`、`AdminSpecialOffersPage.vue` 与 `AdminShareInvitePage.vue` 是运营配置权益与活动的实际界面。

Sources: [admin-coupons.ts](backend/src/routes/admin-coupons.ts#L6-L8)、[admin-membership.ts](backend/src/routes/admin-membership.ts#L6-L7)、[admin-marketing-share-invite.ts](backend/src/routes/admin-marketing-share-invite.ts#L4-L6)

## 验证与测试边界

营销链路的契约测试集中在后端 `backend/tests/` 目录：`coupon.contract.test.ts` 覆盖末张券并发领取、日租券与可用性；`admin-membership-entitlements.contract.test.ts` 覆盖权益核销与撤销；`admin-invite-reward-rule-settlement.contract.test.ts` 与 `invite-reward-recovery.contract.test.ts` 覆盖奖励结算与退款追回；`special-offers.contract.test.ts` 覆盖特惠套餐下单与名额。前端对应地存在 `admin-coupons.api.spec.ts`、`admin-membership.api.spec.ts`、`admin-share-invite.api.spec.ts`、`admin-special-offers.api.spec.ts` 等页面级测试。

Sources: [coupon.contract.test.ts](backend/tests/coupon.contract.test.ts)、[admin-membership-entitlements.contract.test.ts](backend/tests/admin-membership-entitlements.contract.test.ts)、[invite-reward-recovery.contract.test.ts](backend/tests/invite-reward-recovery.contract.test.ts)、[special-offers.contract.test.ts](backend/tests/special-offers.contract.test.ts)

需要明确的是**验证边界仍然存在缺口**。优惠券模块 CHANGELOG 多次记录“小程序展示、支付退款、改期/提前还车策略和四端专项验收仍未完成”；会员模块 CHANGELOG 指出微信/支付宝真机与宝塔公网回调尚未验证；营销模块 CHANGELOG 也说明追回服务“不能据此宣称真实渠道或生产对账已验收”。因此本页描述的是源码中可实现的生命周期，而非已通过生产环境验证的行为。

Sources: [CHANGELOG.md](docs/modules/coupons/CHANGELOG.md#L54-L67)、[CHANGELOG.md](docs/modules/membership/CHANGELOG.md#L3-L9)、[CHANGELOG.md](docs/modules/marketing/CHANGELOG.md#L3-L8)

## 小结

营销增长与用户权益在本项目中是一套**以支付和退款为生命周期锚点**的权益系统，而非孤立的营销页面集合。优惠券负责转化与拉新奖励发放，会员权益负责付费用户的持续权益，邀请返利负责现金激励并通过钱包完成追回，特惠套餐负责直接转化，分享增长负责曝光与转化数据。五条链路通过统一支付回调、退款审核和优惠券可用性服务相互耦合。

如果你需要继续深入，建议按以下顺序阅读：先看 [租赁订单、库存与支付退款](12-zu-ren-ding-dan-ku-cun-yu-zhi-fu-tui-kuan) 理解订单与支付主链，再看 [财务分润与供应商结算](18-cai-wu-fen-run-yu-gong-ying-shang-jie-suan) 理解钱包与追回的财务侧，然后回到本页对照权益生命周期；后台治理能力可参考 [账号权限、审计与安全基线](23-zhang-hao-quan-xian-shen-ji-yu-an-quan-ji-xian)，测试门禁可参考 [测试体系与验收门禁](24-ce-shi-ti-xi-yu-yan-shou-men-jin)。