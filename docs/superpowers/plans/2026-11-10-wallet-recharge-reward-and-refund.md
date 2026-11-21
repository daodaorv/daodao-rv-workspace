# 钱包充值奖励、分润提现与充值退款 Implementation Plan（方案 A 修订版）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在方案 A 下完成钱包充值奖励、资金分类、分润可提现、充值退款和四端展示闭环。

**Architecture:** 将钱包资金从单一 `Account.balance` 扩展为可追溯的本金、充值奖励、可提现分润三类余额；所有消费、退款、提现通过资金来源台账计算，不允许用负充值抵销。充值退款只对未消费本金执行原路退款，剩余充值奖励全部回收；分润余额独立进入提现可用额。

**Tech Stack:** Node.js/Fastify、Prisma/MySQL、Vue 3/Element Plus、微信/支付宝支付退款接口、Vitest/隔离 MySQL `daodao_test_run_*`。

**Spec:** 本计划依据已确认的方案 A：本金优先消费、充值奖励后消费；充值本金不可提现；充值奖励不可提现且充值退款时回收；分润余额可提现；所有文案统一使用“充值退款”。

**Execution status (2026-11-10):** 数据模型、统一资金服务、部分支付/消费/提现接入、基础奖励方案页和钱包分类展示已完成并已推送；本计划剩余任务必须以真实 API、隔离数据库和四端可见行为验收，不得仅以代码存在视为完成。

## Global Constraints

- 小程序端是业务锚点，后端、PC 管理端、移动管理端和共享契约必须同步。
- 充值本金只能通过微信/支付宝充值退款原路退回，不能通过提现接口提现。
- 充值奖励不可提现，不得当作现金退款；分润奖励进入可提现余额。
- 采用本金优先消费：本金余额扣完后才扣充值奖励余额。
- 已消费金额不得在充值退款中重复退回；订单退款与充值退款是两条独立链路。
- 当前开发阶段不保留无依据旧兼容入口；旧“充值退出”文案和语义直接替换为“充值退款”。
- 写入型测试必须使用按次创建并清理的 `daodao_test_run_*`，不得写入 `daodao_dev`。
- 每批文档变更必须更新对应模块 `CHANGELOG.md`。

## Review Focus

- 充值奖励规则命中、重复命中和方案版本冻结：同一充值只能绑定一个生效方案，历史充值不随方案修改变化。
- 本金优先扣款：消费金额分别记录本金扣款和奖励扣款，余额不足时不得产生负余额。
- 分润提现隔离：提现只能扣可提现分润，不得扣充值本金或充值奖励。
- 充值退款边界：只退剩余本金、回收全部剩余充值奖励，已消费金额不得重复退款；余额不足进入人工核查而不是负余额。
- 订单退款回钱包：退款资金必须按明确来源归属，不得把订单退款伪装成充值退款或可提现分润。

## 当前代码基线审计（2026-11-10）

以下是实施前必须承认的事实，不视为已完成能力：

- `Account.balance` 仍是当前唯一实际余额源；`WalletTransaction` 尚未记录资金分类或 funding lot 关联。
- 充值成功结算、后台充值、邀请/分润奖励、订单/营地/旅游/保证金扣款、提现失败退回等仍有多处直接 `increment/decrement Account.balance`。
- 当前钱包支付创建和充值路由没有接入充值奖励方案；成功结算只按 `payment.amount` 入账，没有生成本金 lot、奖励 lot 和方案快照。
- 当前充值退款接口允许客户端传入退款金额，钱包退款按全局可用余额冻结/扣减，未绑定原充值资金来源，也未回收充值奖励。
- 新迁移只创建资金台账和奖励方案表；历史流水回填、`Account.balance` 对账、统一资金服务和调用方替换尚未完成。
- 所有金额字段在实现和契约中统一使用整数分（`amountCents`、`thresholdCents`、`rewardCents` 等）；客户端不得自行计算或提交最终退款金额。

### 强制依赖图

```text
schema + 历史回填/对账
        ↓
统一 funding service（credit / consume / reserve / release / reclaim / withdraw / summary）
        ↓
支付结算、后台充值、分润入账
        ↓
订单/营地/旅游/保证金/提现等所有余额写入替换
        ↓
充值退款预览、预留、渠道成功结算、奖励回收
        ↓
API 契约与小程序/PC/移动管理端页面
        ↓
隔离数据库测试、四端验收、迁移与回滚审查
```

不得跳过统一 funding service 直接先做页面；不得保留“客户端传退款金额后服务端照扣”的旧契约。

### Task 1: 领域模型、术语和合同文案

**Files:**
- Create: `docs/modules/finance/钱包充值奖励与充值退款规则.md`
- Modify: `docs/contract-sync.md`
- Modify: `docs/modules/finance/CHANGELOG.md`
- Modify: `docs/modules/users/用户中心会员中心落地核对.md`

**Interfaces:**
- Produces canonical terms: `充值本金余额`、`充值奖励余额`、`可提现分润余额`、`充值退款`、`订单退款`、`后台充值冲正`。
- Produces fixed copy for recharge, reward, wallet, withdrawal and refund pages.

- [x] **Step 1: Write the rule document** with examples: 1000+300 no consumption; 1000+300 consumes 900; principal exhausted; all balance consumed.
- [ ] **Step 2: Replace every user-facing “充值退出” occurrence** with “充值退款”, including docs, API descriptions, UI labels, audit text and error messages.
- [ ] **Step 3: Record the contract boundary** that post-consumption refund is allowed only for remaining eligible principal; consumed amount is excluded and bonus is reclaimed.
- [ ] **Step 4: Update finance/users changelogs** with version, schema/API/UI impact, verification and rollback notes.

### Task 2: 数据库资金分类与充值奖励方案

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_wallet_funding_sources_and_recharge_campaigns/migration.sql`
- Modify: `backend/src/services/wallet-service.ts`
- Create/modify: `backend/src/services/wallet-funding-service.ts`
- Create/modify: `backend/src/services/wallet-recharge-campaign-service.ts`

**Interfaces:**
- Produces `WalletFundingLot`/equivalent source ledger with `fundingType` (`recharge_principal`, `recharge_bonus`, `commission`), original amount, remaining amount, consumed amount, refundable amount, withdrawable amount, source reference and frozen campaign snapshot.
- Produces campaign model with threshold, fixed/percentage bonus, cap, active window, stacking policy and refund/consumption policy.
- Produces `calculateWalletFundingSummary(accountId)` returning total, principal, bonus, commission, refundablePrincipal and withdrawableCommission in cents.

- [x] **Step 1: Add schema models and indexes** for recharge campaigns, recharge campaign snapshots/claims, funding lots and funding movements; retain `Account.balance` only as derived total during migration.
- [x] **Step 2: Add migration/backfill** that classifies existing wallet income as principal unless it is a known commission source; do not infer historical bonus amounts.
- [x] **Step 2a: Add a one-time backfill/reconciliation command** that creates historical principal lots and movements, maps only explicitly known commission sources to `commission`, and fails closed on unexplained totals; verify `Account.balance = principal + bonus + commission` before enabling new writes.
- [x] **Step 3: Implement campaign matching** with one campaign per recharge, fixed or percentage reward, maximum reward cap, validity window and immutable snapshot.
- [x] **Step 4: Implement funding summary and reconciliation assertions** so total balance equals remaining principal + remaining bonus + remaining commission.
- [ ] **Step 4a: Inventory and replace every direct `Account.balance` write** in payment settlement, admin recharge, commission/reward, rental/campsite/tour/hosting/guarantee flows, withdrawal reservation and transfer-failure return.
- [ ] **Step 5: Add service-level tests** for campaign selection, duplicate idempotency, expired campaigns, caps and historical rows without bonus metadata.

### Task 3: 充值支付与奖励发放

**Files:**
- Modify: `backend/src/services/unified-business-payment-service.ts`
- Modify: `backend/src/routes/v1/wallet.ts`
- Modify: `backend/src/routes/payment-notifications.ts`
- Modify: `miniprogram/api/wallet.ts`
- Modify: `miniprogram/pages/profile-sub/wallet.vue`
- Modify: `admin-console/src/api/finance.ts`

**Interfaces:**
- `createUnifiedBusinessPayment` accepts a frozen recharge campaign ID/snapshot when creating a wallet payment.
- Successful settlement writes principal lot, bonus lot and wallet movements exactly once.
- Recharge status response includes principal amount, bonus amount, total credited amount and campaign snapshot.

- [ ] **Step 1: Add failing tests** for WeChat/Alipay success, callback retry, status polling retry and campaign snapshot immutability.
- [x] **Step 2: Implement settlement** so channel payment amount is principal only; bonus is platform-issued ledger credit, never channel refund cash.
- [ ] **Step 3: Keep unified reconciliation worker coverage** for pending wallet payments and ensure repeated callbacks do not duplicate either lot.
- [ ] **Step 4: Update mini-program recharge UI** to show “实付本金 / 充值奖励 / 到账总额 / 规则详情” before payment confirmation.
- [ ] **Step 5: Verify** payment success writes balance, wallet transaction, funding lots, campaign snapshot and financial posting atomically.

### Task 4: 钱包消费按本金优先扣款

**Files:**
- Modify: `backend/src/services/wallet-service.ts`
- Modify: `backend/src/routes/v1/orders.ts`
- Modify: `backend/src/routes/v1/campsites.ts`
- Modify: `backend/src/routes/v1/tours.ts`
- Modify: `backend/src/services/fulfillment-service.ts`
- Modify: affected shared contracts and client types.

**Interfaces:**
- `consumeWalletFunds(tx, { accountId, amount, relatedType, relatedId })` returns `{ principalConsumed, bonusConsumed, commissionConsumed, balanceAfter }`.
- For ordinary customer order payments, consume principal first, then recharge bonus; commission is reserved for the user’s eligible wallet spending policy and must not be silently mixed into refundable principal.

- [ ] **Step 1: Write failing tests** for 900/1200/1300 consumption against 1000 principal + 300 bonus.
- [ ] **Step 2: Replace direct `Account.balance` decrements** in rental, campsite, tour and other wallet payment paths with source-aware consumption.
- [ ] **Step 3: Persist movement split** and attach source breakdown to payment/order snapshots.
- [ ] **Step 4: Add idempotency/concurrency tests** for two concurrent payments and insufficient total balance.
- [ ] **Step 5: Verify all direct wallet debit callers** are migrated; no new code may decrement `Account.balance` without funding movements.

### Task 5: 分润入账与可提现余额

**Files:**
- Modify: commission settlement services/routes and `backend/src/services/wallet-service.ts`
- Modify: `backend/src/routes/v1/wallet.ts`
- Modify: `backend/src/routes/wallet-withdrawals.ts`
- Modify: `admin-console/src/modules/wallet/pages/WithdrawalReviewPage.vue`
- Modify: `miniprogram/pages/profile-sub/wallet.vue` and wallet APIs/types.

**Interfaces:**
- Commission settlement creates `fundingType=commission` and increases only withdrawable commission.
- Wallet summary returns `withdrawableCommission`, `nonWithdrawablePrincipal`, `nonWithdrawableBonus`, and source breakdown.
- Withdrawal validation uses only withdrawable commission lots and returns source details.

- [ ] **Step 1: Add failing tests** proving recharge principal/bonus cannot be withdrawn and commission can be withdrawn.
- [x] **Step 2: Route existing invite/commission wallet credits through commission funding lots** without duplicating existing wallet transactions.
- [ ] **Step 3: Update withdrawal availability, reservation, approval, rejection and transfer failure refund** to operate on commission lots.
- [ ] **Step 4: Add user-facing explanation** of withdrawable amount and source.
- [ ] **Step 5: Add PC withdrawal table columns** for user, amount, available source and source detail; preserve audit trail.

### Task 6: 用户端充值退款申请

**Files:**
- Modify: `backend/src/routes/v1/business-payments.ts`
- Modify: `backend/src/services/unified-business-payment-service.ts`
- Modify: `backend/src/routes/admin-membership.ts` or create finance refund admin route for wallet refunds
- Modify: `miniprogram/api/wallet.ts`
- Modify: `miniprogram/pages/profile-sub/wallet.vue`
- Modify: relevant shared API types.

**Interfaces:**
- `GET /api/v1/wallet/recharges` lists recharge records with principal, bonus, consumed, refundable principal and refund status.
- `POST /api/v1/business-payments/refunds` remains the submission contract, but for wallet recharge refunds the server identifies the original payment and computes the amount; the client cannot choose an arbitrary refund amount.
- `previewWalletRechargeRefund(paymentNo)` returns `{ refundablePrincipal, bonusToReclaim, walletDeduction, channelRefundAmount, blockedReason }`.

- [ ] **Step 1: Add failing tests** for unused recharge, partially consumed recharge, fully consumed recharge, insufficient balance, duplicate request and pending refund.
- [ ] **Step 2: Implement preview calculation** using funding lots and source movements; never infer from total `Account.balance`.
- [ ] **Step 3: Implement refund reservation** that freezes remaining principal and marks bonus for reclaim; reject only when no refundable principal/bonus remains or another refund is processing.
- [ ] **Step 4: On channel success**, deduct reserved principal and reclaim bonus, write wallet movements and financial posting; on rejection/closed refund, release reservations.
- [ ] **Step 5: Add mini-program pages** for recharge history, refund preview, confirmation, status and failure explanations.
- [ ] **Step 6: Ensure all visible copy says “充值退款”, never “充值退出”.

### Task 7: 充值奖励运营台与 PC 钱包台账

**Files:**
- Create/modify: `admin-console/src/modules/finance/pages/RechargeCampaignPage.vue`
- Modify: `admin-console/src/modules/finance/pages/AdminFinancePage.vue`
- Modify: `admin-console/src/api/finance.ts`, finance types and router/navigation.
- Modify: `backend/src/routes/admin-finance.ts` and create campaign/refund admin routes.

**Interfaces:**
- Campaign CRUD: draft, publish, pause, end; published historical snapshots immutable.
- Wallet ledger table filters by funding type, source, user, date and refund status.
- Refund review shows original principal, consumed principal, refundable principal, bonus reclaim and channel refund amount.

- [ ] **Step 1: Add API contract tests** for campaign lifecycle, overlap rejection and published snapshot immutability.
- [x] **Step 2: Add PC campaign configuration page** with fixed/percentage reward, caps, validity, consumption and refund policy fields.
- [ ] **Step 3: Add wallet funding classification columns** to finance/user wallet tables.
- [ ] **Step 4: Add wallet refund review table** with approve/reject and channel status.
- [ ] **Step 5: Add audit logging and permission codes** for campaign management and wallet refund review; do not grant them to mobile admin.

### Task 8: 合同、帮助文档和四端文案同步

**Files:**
- Modify: `docs/modules/finance/钱包充值奖励与充值退款规则.md`
- Modify: `docs/modules/finance/CHANGELOG.md`
- Modify: `docs/modules/users/CHANGELOG.md`
- Modify: `docs/contract-sync.md`
- Modify: miniprogram/admin/mobile API docs and help content where wallet rules are described.

- [ ] **Step 1: Replace “充值退出” globally** and add canonical glossary terms.
- [ ] **Step 2: Document principal-first consumption, non-withdrawable principal/bonus, withdrawable commission and refund examples.
- [ ] **Step 3: Add user confirmation copy** that remaining bonus is reclaimed during recharge refund and consumed amount is not refunded twice.
- [ ] **Step 4: Record legal/industry boundary**: if no clear agreement exists, proportional treatment may be argued; the product must show and version the selected rule before recharge.

### Task 9: Integrated verification and rollout gate

**Files:**
- Modify/add isolated backend contract tests under `backend/tests/`
- Modify/add admin tests under `admin-console/tests/`
- Modify/add mini-program source-hygiene/API tests.

- [ ] **Step 1: Run targeted wallet/recharge/refund/withdrawal contracts** on a fresh `daodao_test_run_*` database and verify `/ready/identity`.
- [ ] **Step 2: Run `npm.cmd run lint` and `npm.cmd run typecheck` from repository root.
- [ ] **Step 3: Run relevant admin/miniprogram tests and real API acceptance for recharge → consume → refund and commission → withdraw.
- [ ] **Step 4: Run `npm.cmd run dev:status` and verify backend/admin 200 plus migration synchronized.
- [ ] **Step 5: Run `git diff --check`, review changed contracts and prepare one delivery changelog entry.
- [ ] **Step 6: Only after acceptance, commit and push; production migration/payment-channel testing remains separately authorized.

## 实施顺序与确认边界

1. 先完成剩余后端直接余额写入审计和支付合同测试修正；没有通过前，不继续扩展页面。
2. 再完成充值退款申请、退款预览、重复提交和渠道成功/失败释放；这是方案 A 的核心闭环。
3. 再完成 PC 充值奖励运营台的重叠校验、快照锁定、权限和退款审核台账。
4. 最后同步小程序充值退款页面、合同/规则文案、四端 API 类型，并执行真实入口验收。
5. 提交/推送属于实施完成后的交付动作，必须以用户已授权为前提；生产迁移和真实支付渠道退款仍不包含在本计划授权内。

## Acceptance Scenarios

1. Recharge 1000 under “满1000送300”: principal 1000, bonus 300, total 1300; no withdrawal available.
2. Consume 900: principal remaining 100, bonus remaining 300; previewed recharge refund is channel 100 plus bonus reclaim 300.
3. Consume 1200: principal remaining 0, bonus remaining 100; recharge refund has no channel cash refund and reclaims 100 bonus.
4. Consume 1300: recharge refund is rejected as fully consumed.
5. Receive 200 commission: withdrawable amount is 200; recharge principal/bonus remain non-withdrawable.
6. Duplicate callback, duplicate refund request, duplicate withdrawal submission and concurrent consumption are idempotent.
7. Order refund is not treated as recharge refund and cannot accidentally create withdrawable commission.

## Rollback Boundary

- Before enabling campaigns, disable new campaign publication and refund entry while preserving existing principal-only recharge refunds.
- Database rollback must be an explicit reviewed migration; never delete funding movements, refund records or audit logs.
- Real WeChat/Alipay refund verification and production migration require separate authorization and merchant test evidence.
