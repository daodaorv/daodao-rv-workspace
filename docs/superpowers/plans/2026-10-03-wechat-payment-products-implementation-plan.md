# 微信支付产品对接实施方案

> 2026-10-03 历史实施快照：下列“当前状态”和未勾选任务不是今天的开发待办。钱包、会员、静态停放统一业务支付及渠道退款代码已有后续实现；现行接口和完成边界以 `docs/contract-sync.md`、`docs/modules/finance/CHANGELOG.md` 为准。真实商户收款、退款、对账及手机端验收仍需独立证明。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有 API v3 支付、统一退款和四端契约基础上，完成钱包、会员、静态停放的微信小程序支付与退款闭环，并为钱包提现预留并实现可控的微信商家转账用户确认链路。

**Architecture:** 后端拥有支付、退款、转账状态机和金额事实源，业务模块只提交已核验的业务订单；小程序只负责拉起支付/收款确认，PC 负责配置、审核、补偿和对账，移动管理端不承接财务审核。微信回调先验签/解密、幂等落库并快速响应，再异步完成业务入账；主动查单是支付、退款、转账的必备兜底。

**Tech Stack:** Node.js/TypeScript、Fastify、Prisma/PostgreSQL、微信支付 API v3、小程序 `wx.requestPayment`、微信商家转账 JSAPI、现有通知队列、Vitest/Node contract tests、GitHub Actions/宝塔发布。

**Spec:** `docs/superpowers/plans/2026-10-03-wechat-payment-products-implementation-plan.md`

## Global Constraints

- 业务范围只包含钱包、会员、静态停放；新车、二手车寄售商城、众筹暂不接入，仅保留明确扩展接口。
- 微信支付使用 API v3；禁止恢复 API v2、客户端计算金额、客户端决定财务状态或 mock 成功态。
- 金额内部统一使用分；支付、退款、提现分别使用独立业务单据和流水，提现不得伪装成退款。
- 微信回调使用公网 HTTPS、原始请求体、API v3 验签/解密、幂等和快速响应；业务处理异步化并保留主动查单。
- 小程序是用户业务锚点；backend、admin-console、mobile-admin、miniprogram 的 API、状态、权限和文档同步更新。
- 商家转账真实出款在转账场景、运营账户、限额、实名要求确认前保持关闭；测试不得向真实用户出款。
- 不接入付款码、Native、刷脸、支付即服务、预充值立减、数据推送、行业券、自动提现和企业微信服务人员分配。
- 不提交密钥、私钥、证书、`.env`、真实用户数据或生产回调样本。

## Review Focus

- 同一支付/退款/转账通知重复到达：只能产生一次资金事实，仍需返回渠道要求的成功应答。
- 回调验签成功但业务处理超时：先落库并快速响应，后台重试，不让渠道重复风暴改变状态。
- 金额、业务类型、原支付单和账户归属不一致：拒绝入账并进入人工核查。
- 退款部分金额、退款异常、回调丢失：状态不能伪造成功，查单补偿必须可恢复。
- 提现用户取消、转账过期、撤销和失败：冻结金额必须可释放且流水可审计。

## 现状与目标边界

当前 `backend/src/services/online-payment-gateway.ts` 已有微信 API v3 小程序 JSAPI 下单、支付回调、退款提交/查询和 API v3 解密；`backend/src/routes/payment-notifications.ts` 已有支付与退款回调；统一业务退款服务已覆盖会员和静态停放。PC 已发布支付/退款回调地址配置。尚未把钱包充值、会员购买、静态停放购买逐一验收为真实微信链路，商家转账尚未形成完整接口、回调和补偿闭环。

目标是补齐业务接入、状态补偿、通知/对账和商家转账，不重写已验证的 API v3 基础层。

## Task 1: 统一支付订单与三条业务接入

**Files:**
- Modify: `backend/src/services/online-payment-service.ts`
- Modify: `backend/src/services/unified-business-payment-service.ts`
- Modify: `backend/src/routes/v1/business-payments.ts`
- Modify: `backend/src/routes/v1/payments.ts`
- Modify: wallet/member/static-parking business routes and services identified by existing call graph
- Modify: `miniprogram/api/payment.ts`, wallet/member/static-parking pages and payment result handling
- Test: `backend/tests/online-payments.contract.test.ts`, `backend/tests/payments.contract.test.ts`, related miniprogram tests

**Interfaces:**
- `createPayment({ businessType, businessId, provider, authCode, expectedAmount }) -> { paymentNo, status, providerPayload }`
- `queryPayment(paymentNo) -> normalized payment status`
- Existing API v3 gateway remains the only provider implementation.

- [ ] Map wallet recharge, membership purchase/renewal, and static-parking purchase to one payment order with immutable amount and business snapshot.
- [ ] Reject stale quotes, mismatched business ownership, disabled channels, duplicate active payments, and client-supplied amount changes.
- [ ] Return only provider payload required by the mini-program; never return private keys or API credentials.
- [ ] Add contract tests for success, cancel, duplicate submit, amount mismatch, and unsupported business type.
- [ ] Run the focused backend and mini-program tests.

## Task 2: Payment callback and query compensation

**Files:**
- Modify: `backend/src/routes/payment-notifications.ts`
- Modify: `backend/src/services/online-payment-service.ts`
- Modify: `backend/src/services/online-payment-gateway.ts` only where verification/decoding gaps are proven
- Create or modify: existing worker/scheduler module for pending payment reconciliation
- Test: `backend/tests/payment-refund-gateway.unit.test.ts`, payment notification contract tests

- [ ] Preserve raw body, verify timestamp/nonce/serial/signature, decrypt API v3 resource, validate app ID/mch ID/order/amount, and respond within the callback budget.
- [ ] Make notification settlement transactionally idempotent and enqueue user notifications after the financial fact is committed.
- [ ] Add bounded polling for pending payments with retry count, backoff, terminal failure and manual-review status.
- [ ] Add tests for duplicate callback, invalid signature, malformed encrypted resource, amount mismatch, and callback timeout recovery.

## Task 3: Unified refund for wallet, membership, and static parking

**Files:**
- Modify: `backend/src/services/unified-business-payment-service.ts`
- Modify: `backend/src/services/online-payment-service.ts`
- Modify: `backend/src/routes/finance/refunds.ts` and business refund routes
- Modify: `admin-console` refund review/detail pages and API types where fields are missing
- Modify: `miniprogram` refund status pages/API where fields are missing
- Test: refund contract, membership/static-parking/wallet refund tests
- Update: `docs/modules/system/CHANGELOG.md` or relevant module changelogs

- [ ] Enforce original payment linkage, account/business ownership, cumulative refund ceiling, partial refund rules, approval separation, idempotency and audit records.
- [ ] Submit approved refunds through the existing API v3 gateway and distinguish `SUBMITTED`, `PROCESSING`, `SUCCESS`, `CLOSED`, and `ABNORMAL`.
- [ ] Settle callback and query results exactly once; release wallet reservations or restore business entitlement only according to the business contract.
- [ ] Add tests for full/partial refund, duplicate request, missing original payment, abnormal refund, lost callback and retry.

## Task 4: Refund compensation, notification and reconciliation

**Files:**
- Modify: `backend/src/services/notification-service.ts`, `backend/src/services/notification-worker.ts`
- Modify: existing admin notifications and finance reconciliation routes
- Modify: `miniprogram/api/notification.ts` and user status display where required
- Test: `backend/tests/notification-delivery.unit.test.ts`, `backend/tests/notifications.contract.test.ts`, reconciliation tests
- Update: `docs/contract-sync.md`, `miniprogram/docs/小程序端API.md`

- [ ] Add scheduled refund query compensation and a manual retry/reconciliation action with permission and audit.
- [ ] Separate official WeChat payment callbacks, WeChat subscription messages, and Aliyun SMS delivery status; do not claim the project can send arbitrary official WeChat SMS.
- [ ] Notify payment success, refund progress/result, withdrawal progress/result and abnormal cases through configured channels, with durable retry and deduplication.
- [ ] Produce daily payment/refund discrepancy records from provider query/bill evidence; unresolved differences remain manual-review items.

## Task 5: Wallet merchant transfer, user confirmation mode

**Files:**
- Create/modify: `backend/src/services/wechat-transfer-service.ts` and transfer routes under `/api/v1/wallet`
- Modify: wallet withdrawal service/routes and wallet ledger schema/migration if required
- Modify: `miniprogram` withdrawal confirmation flow
- Modify: `admin-console` withdrawal review/detail pages
- Test: `backend/tests/wallet.contract.test.ts`, transfer gateway unit/contract tests, mini-program withdrawal tests

- [ ] Model transfer separately from payment/refund with `WAIT_USER_CONFIRM`, `TRANSFERING`, `SUCCESS`, `CANCELING`, `CLOSED`, `FAILED` and `ABNORMAL` states.
- [ ] Freeze wallet amount before creating a transfer; release on user cancel, expiration, revoke or failure; settle once on callback/query success.
- [ ] Add create, query, cancel/revoke, callback and retry interfaces. Use the actual mini-program AppID when creating the transfer and JSAPI package when confirmation is required.
- [ ] Gate real transfer by explicit runtime configuration for scene ID, operating account readiness, limits and identity requirements; absent gate returns a clear unavailable response.
- [ ] Add tests for user confirmation, cancellation, expiry, revoke, duplicate callback, query fallback and freeze release.

## Task 6: Configuration, permissions and operator UX

**Files:**
- Modify: `admin-console/src/modules/system/pages/SystemSettingsPage.vue`
- Modify: `admin-console/src/api/types/system.ts` and notification/payment types
- Modify: relevant permissions, audit log and finance pages
- Test: system settings, permission and withdrawal review page tests
- Update: `docs/小程序正式支付准备清单.md`, `docs/contract-sync.md`

- [ ] Keep API v3 fields: AppID, mch ID, certificate serial, API v3 key, payment callback URL, refund callback URL, public-key ID; sensitive fields remain masked and blank-save preserves the stored value.
- [ ] Add clear operator fields for transfer scene ID, transfer enable gate, notification channels and reconciliation status without accepting private keys as ordinary free text when environment-file configuration is required.
- [ ] Enforce finance review permissions and separate applicant, reviewer and operator; log every high-risk action.
- [ ] Add HTTPS/domain/path validation and show exact callback paths in Chinese.

## Task 7: Verification and release gate

**Files:**
- Update module changelogs and result documents only after implementation evidence exists.

- [ ] Run focused backend, PC, mobile-admin and mini-program tests after each task.
- [ ] Run `npm run lint`, `npm run typecheck`, `npm test`; if local database prerequisites are absent, record the exact blocker and rely on CI only for the checks it actually ran.
- [ ] Build all required clients and run browser/page checks for payment configuration, refund review, wallet withdrawal and user payment result.
- [ ] In a controlled real merchant/sandbox acceptance, verify payment, query, refund, lost callback, transfer confirmation, cancellation, notification and reconciliation. No real money test is run without explicit test-account and amount approval.
- [ ] Publish only through GitHub Actions after review; verify `version.txt`, `/api/ready`, callback routes and the public configuration page after deployment.

## Explicitly deferred products

The following retain extension seams but are not implemented in this delivery: 付款码支付、Native 支付、刷脸支付、支付即服务、预充值立减与折扣、数据推送、行业券、自动提现、运营账户和企业微信服务人员分配。 Each must receive a separate confirmed scope, provider permission check, schema/API contract, tests and real-device acceptance before activation.

## External prerequisites and unresolved decisions

- 微信商户号与小程序 AppID 绑定状态。
- 商家转账场景 ID、运营账户、实名要求、单笔/日限额和可提现用户范围。
- 生产 API v3 key、商户私钥、微信支付公钥/证书及轮换负责人。
- 阿里云短信签名、模板、AccessKey 运行时注入方式和发送主体。
- 微信订阅消息模板 ID、用户授权策略和失败补偿策略。
- 测试商户、测试用户、可接受金额和退款/转账人工验收窗口。

这些事项未确认前不应把对应产品标记为“已开通可用”，也不应开启真实出款开关。

## 当前实施状态（2026-10-03）

已完成并已落到当前分支的基础工作：

- API v3 商家转账数据模型、迁移、网关入口、路由入口和小程序查询 API 的第一版骨架。
- 转账回调地址格式校验测试，以及 Prisma Client 生成和后端 TypeScript 类型检查。
- 本方案、文档索引和系统模块变更记录已建立。

仍需开发后才能进入完整验收的工作：

- 钱包页面的 `wx.requestMerchantTransfer` 用户确认收款调用及取消/过期处理。
- 管理端提现审核页的提交转账入口、权限、状态展示和审计记录。
- 转账真实回调字段映射、重复结算保护、查单补偿和失败退回测试。
- 钱包、会员、静态停放三条支付链路的端到端契约测试、退款补偿、通知和对账验证。
- 合法测试数据库环境下的专项测试，以及全量 lint、typecheck、test 和 CI 验证。

因此，当前分支状态是“实施准备完成、部分基础代码已落到工作区”，不能标记为支付、退款或提现闭环已完成，也不能开启真实转账开关。后续开发应严格按本方案任务 1 至任务 7 逐项勾选，并在每项完成后补充实际测试证据。
