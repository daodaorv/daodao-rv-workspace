# 统一动态增值费用目录实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让现有客户收费入口从统一增值费用目录动态读取选项和价格，支持目录项自由修改/删除，并冻结新订单费用快照。

**Architecture:** 保留各业务的基础产品价格、订单状态机、合作结算和托管套餐；新增同源客户费用选项解析器，按业务上下文过滤 ValueFee，服务端计算并在订单/预订快照中保存完整费用明细。feeId+version 是选择契约，code 只作可编辑标识。

**Tech Stack:** Node.js、Fastify、Prisma/MySQL、Zod、Vue/Element Plus、uni-app/Vue、Vitest、Playwright。

**Spec:** `docs/modules/value-fees/DESIGN.md`

## Global Constraints

- 只统一现有客户收费入口：租车普通/特惠、营地、旅游。
- 合作方报价/采购成本/应收应付、托管申请/购车预算/静态停放套餐保持原逻辑。
- 删除后新报价不含该费用；已创建订单读取快照，不重算。
- 所有可写测试使用一次性 `daodao_test_run_*`，不得写入 `daodao_dev`。
- 修改后刷新 codebase-index 并复核 ready；保留无关脏改。

## Review Focus

- 任意新增名称和可修改 code 能进入订单选项：后端目录选项合同测试。
- 费用删除/停用/改价与报价创建并发：409 版本测试。
- 空目录和新增必选项：业务线报价测试。
- 每日、每晚、每人、儿童、公里及数量封顶：统一计价器测试。
- 历史订单改名/改价/删除后展示不变：三类订单快照测试。

### Task 1: 统一目录解析与可删除语义

**Files:**
- Modify: `backend/src/services/value-fee-service.ts`
- Modify: `backend/src/routes/admin-value-fees.ts`
- Create: `backend/src/services/customer-value-fee-service.ts`
- Modify: `backend/prisma/schema.prisma` and a new MySQL migration if snapshot/revision fields require it
- Test: `backend/tests/admin-value-fees.contract.test.ts`, new `backend/tests/customer-value-fee-service.test.ts`

**Interfaces:**
- `listCustomerValueFeeOptions(input: CustomerValueFeeContext): Promise<CustomerValueFeeOption[]>`
- `quoteCustomerValueFees(input: CustomerValueFeeQuoteInput): CustomerValueFeeQuote`
- `CustomerValueFeeSelection = { feeId: string; version: number; quantity?: number }`

- [ ] 删除固定命名空间保护；保留权限、版本条件、审计事务。
- [ ] 让 scope、businessLine、scene、status、生效期、required/defaultSelected 和 sort 真正参与解析。
- [ ] 将按日、按晚、按人、按儿童、按公里、按单/件的计量输入结构化校验；删除任意费用后返回空目录或无该项报价。
- [ ] 快照项目冻结 feeId、version、code、name、feeType、pricingUnit、规则、计量、数量和金额。
- [ ] 运行目录和计价专项测试。

### Task 2: 租车普通与特惠订单

**Files:**
- Modify: `backend/src/routes/v1/orders.ts`
- Modify: `backend/src/routes/v1/special-offers.ts`
- Modify: `backend/src/services/special-offer-service.ts`
- Modify: `backend/src/services/rental-value-fee-pricing.ts`
- Modify: `miniprogram/pages/order/confirm.vue`, `miniprogram/api/order.ts`
- Test: backend order/special-offer contracts and miniprogram quote/contract tests.

- [ ] 移除固定保险枚举、固定服务 code 和客户端价格字段作为事实源。
- [ ] 普通/特惠统一接受 `feeSelections`，服务端按上下文重算并校验报价版本。
- [ ] 保险/服务选项从目录加载；加载失败禁止提交，空目录允许零增值费用。
- [ ] 订单详情、支付、退款继续读取冻结快照。
- [ ] 运行租车专项、隔离 HTTP 和浏览器流程。

### Task 3: 营地和旅游订单

**Files:**
- Modify: `backend/src/services/campsite-service.ts`, `backend/src/routes/v1/campsites.ts`
- Modify: `backend/src/services/tour-service.ts`, `backend/src/routes/v1/tours.ts`
- Add migration/one-time conversion for `TourFeeCatalogItem` only after temporary-library verification.
- Modify: `miniprogram/pages/business/campsite/booking.vue`, `miniprogram/pages/business/tour/booking.vue`, related APIs/types.
- Test: campsite/tour contracts and unit quote tests.

- [ ] 将固定营地整理费/保险映射改为 ValueFee 解析；营位基础价保留。
- [ ] 将旅游活动费用按来源主键映射到 ValueFee，保留成人/儿童和有效期/分佣属性。
- [ ] 新增营地/旅游客户价格快照字段或确定现有 JSON 容器，历史订单不回算。
- [ ] 前端提交 feeId/version/quantity，移除本地价格兜底。

### Task 4: PC 与跨端契约、文档

**Files:**
- Modify: `admin-console/src/modules/value-fees/pages/ValueFeeCenterPage.vue`
- Modify: `admin-console/src/api/value-fees.ts`
- Modify: `docs/contract-sync.md`, `跨端共享业务定义.md`, `miniprogram/docs/小程序端API.md`
- Modify: `docs/modules/value-fees/CHANGELOG.md`

- [ ] 补齐资源选择、排序、启用和结构化计量编辑，保留现有字段和中文文案。
- [ ] 新增客户可用目录接口及 feeSelections/quoteVersion 契约。
- [ ] 标明合作/托管本轮保留原逻辑；独立 Next 体系已于 2026-11-01 退役，不再作为费用转换或后端切换目标。

### Task 5: 集成验证与回滚证据

- [ ] 运行 `npm.cmd run lint`、`npm.cmd run typecheck` 和 PC build。
- [ ] 运行后端、PC、营地/旅游、小程序相关单测和合同测试。
- [ ] 使用 `npm.cmd run test:isolated-http` 验证普通/特惠/营地/旅游动态新增、修改、删除和快照。
- [ ] 复核 `dev:status`、临时库清理、`git diff --check` 与索引状态。
- [ ] 在 CHANGELOG 记录实际通过数量、失败修正和未覆盖的 HBuilderX/真机/生产边界。
