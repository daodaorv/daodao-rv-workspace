本页面向需要改动分润计算、结算流程或财务入账逻辑的开发者，说明平台在"订单收款之后、资金真正入账之前"这一区间内的完整设计：分润方案如何被解析与冻结、纯计算层如何按基点分配金额、支付成功与退款如何驱动分录与冲减、结算单如何审批与付款、以及平台经营余额与供应商应付如何与分润分账。本页聚焦**佣金/分润（CommissionAllocation）与供应商结算（SupplierSettlement）两条主线**，以及连接它们的财务记账与钱包入账。支付渠道本身的收单与退款实现请参见 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)；合作方档案与资源绑定请参见 [房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou) 中对合作域的说明。

## 体系总览：三轮冻结、两类分账、一个入账闸门

分润与结算体系由三条相互隔离的金额流组成：**平台分润**（订单/营地/旅游/服务工单按方案在参与方之间分配）、**供应商应付**（供给成本，与分润基数无关）、以及**平台经营余额**（平台自身在分润后剩余的留存）。其核心设计原则是"**先冻结、后计算、再入账**"：方案与收费项在**业务创建时快照冻结**，分润金额在**支付成功时按冻结方案计算并生成分录**，真正的资金入账则被**审批与结算单两道闸门**拦截，确保任何比例调整或来源关系变更都无法追溯篡改已成交订单。

```mermaid
flowchart TD
    A["业务创建<br/>订单/营地/旅游"] --> B["resolveActiveCommissionPlan<br/>解析并冻结方案 + 收费项快照"]
    B --> C["resolveResourceAttribution<br/>冻结资源合作方关系"]
    C --> D["写入 Order.commissionPlanId<br/>+ commissionFeeSnapshot<br/>+ attributionSnapshot"]
    D --> E["在线支付成功<br/>settleOnlinePayment"]
    E --> F["settleOrderCommission<br/>calculateCommissionAllocations"]
    F --> G["CommissionAllocation<br/>status=pending_review"]
    G --> H["平台审批<br/>allocations/:id/approve"]
    H --> I{"结算路径"}
    I -->|单个分录| J["allocations/:id/settle<br/>直接入钱包"]
    I -->|批量| K["settlement-batches<br/>结算单审核 → 付款"]
    E --> L["createProductSupplierSettlements<br/>供应商应付（独立分账）"]
    E --> M["settleFirstOrderInviteReward<br/>邀请奖励"]
```

平台分佣后余额并非存储在单一账户字段中，而是由**分摊派生计算**：每条平台分录的 `attributionSnapshot` 记录了被让渡给来源方/渠道方的参与方，`calculatePlatformCommissionBalance` 据此把平台分录金额拆为"经营余额 = 平台金额 − 退款调整"与"额外分润 = 来源方/渠道方实际分录之和"，从而得到留存额。这一设计使得平台余额始终可从账本重算，不产生独立的一致性风险。Sources: [platform-commission-balance.ts](backend/src/services/platform-commission-balance.ts#L1-L46), [commission-settlement-service.ts](backend/src/services/commission-settlement-service.ts#L1-L125)

## 分润方案：业务线作用域与优先级解析

分润方案由 `CommissionPlan` 承载，配套两张辅助表：`CommissionPlanScope` 定义适用范围（`product_line` / `vehicle` / `campsite` / `tour` / `service`），`CommissionFeeRule` 定义单一资源上某个收费项是否参与分润。方案以 `planNo + version` 唯一，并带有 `businessType`、`participants`（参与方及其基点）、`effectiveFrom/To` 生效窗口与审批状态。Sources: [schema.prisma](backend/prisma/schema.prisma#L3558-L3597)

方案解析遵循**精确优先、逐级回退**的匹配顺序，`resolveActiveCommissionPlan` 依次尝试三类作用域，一旦命中即停止：

| 优先级 | 作用域条件 | 语义 |
| --- | --- | --- |
| 1 | `resourceType + resourceId` 精确匹配 | 针对具体车辆/营地/线路/工单的方案 |
| 2 | `resourceType = 'product_line'` 且 `resourceId = businessType` | 业务线级方案 |
| 3 | `scopes` 为空 | 兜底方案 |

候选方案按 `version desc, createdAt desc, id asc` 排序，取首个通过 `isCommissionPlanApplicable` 校验者。该校验还要求参与方角色与方案 scope 中的 `role` 相容。命中方案后，解析器把方案自身的 `excludedFeeTypes` 与资源级 `CommissionFeeRule`（仅 `status='active'`）合并：规则为 `excludeFromCommission=true` 时加入排除集合，否则从集合中移除——即**资源级规则可覆盖方案级排除**，但**不能清除收费项自身显式的不参与分润标记**（该不变量由 `service-commission-freeze.test.ts` 保证）。最终 `feeSnapshot` 中每个收费项都带有确定的 `excludeFromCommission` 布尔值，形成不可变审计快照。Sources: [commission-plan-service.ts](backend/src/services/commission-plan-service.ts#L1-L56), [service-commission-freeze.test.ts](backend/tests/service-commission-freeze.test.ts#L6-L19)

方案的创建、审批有严格约束。`POST /v1/commission/plans` 通过 `parsePlan` + `validateParticipantParties` 校验：**必须且只能包含一个 `partyId='platform'` 的平台主体**，非平台/非用户主体必须在 `CooperationPartner` 中登记对应的有效角色（`partner→operator`、`supplier→supplier`、`vehicle_source`、`distributor`、`store`、`service_provider` 的映射）。审批 `POST /v1/commission/plans/:id/approve` 在事务内取 `pg_advisory_xact_lock` 按业务线串行化，检查是否存在**作用域重叠**的已生效方案（`planScopesOverlap`），并把同 `planNo` 的旧版本 `effectiveTo` 收束为当前时间，实现"同族方案版本递进、异族方案不得重叠"。Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L61-L178)

## 纯计算层：基点分配与最大余数法

分润计算的唯一入口是 `calculateCommissionAllocations`，它是一个**无副作用、不读平台成本**的纯函数，金额单位为整数分、比例为整数基点（10000 = 100%）。其执行分两步：

第一步 `calculateExcludedFeeSummary` 汇总收费项，剔除 `excludeFromCommission=true` 的项目，得到 `orderTotalCents / excludedCents / distributableCents` 三元组——**分润基数只取可分润部分**，排除项会被 `readExcludedCommissionFees` 在白名单下单独回读用于对账展示。

第二步按参与方基点分配，并强制两组不变量：**参与方数量在 1..100 之间、基点合计必须恰好等于 10000**，否则抛错拒绝入账（绝不猜测比例）。分配用 `BigInt` 计算 `distributableCents × basisPoints / 10000` 的商与余数，然后按**最大余数法**排序（余数降序 → `partyId` → `role`）把无法整除的尾差逐一补给排在前的参与方，确保**分配金额之和精确等于可分润基数**，分文不差。Sources: [commission-calculation.ts](backend/src/services/commission-calculation.ts#L1-L95)

收费项本身受**业务线白名单**约束。`commission-fee-catalog.ts` 为 `vehicle / campsite / tour / service` 四条业务线各自定义稳定的合法 `feeType`（如车辆的 `rental_fee`、营地的 `site_fee`、旅游的 `adult_fee`、服务的 `executor_fee`），`isCommissionFeeTypeAllowed` 保证跨线不串用（例如 `vehicle` 不允许 `site_fee`，`service` 不允许 `private_cost`）。写入 `CommissionFeeRule` 时 `PUT /v1/commission/fee-rules` 还会二次校验费项在目录中，并支持 `expectedVersion` 乐观锁避免并发覆盖。Sources: [commission-fee-catalog.ts](backend/src/services/commission-fee-catalog.ts#L1-L45), [admin-commission.ts](backend/src/routes/admin-commission.ts#L96-L112), [commission-fee-catalog.test.ts](backend/tests/commission-fee-catalog.test.ts#L1-L23)

## 订单级入账：支付成功触发的分润生成

分润分录的生成时机是**在线支付成功的那一刻**。`settleOnlinePayment` 在事务内先按 `provider:transactionId` 取 `pg_advisory_xact_lock` 串行化，校验支付通知与原支付单匹配后写入 `FinancialPostingLedger` 幂等记账，再分派到具体业务：车辆租赁订单调用 `settleOrderCommission`，营地/旅游在调用它之后追加 `createProductSupplierSettlements`（供应商应付）与 `settleFirstOrderInviteReward`（首单邀请奖励）。若支付金额与订单状态在渠道到账前发生变化（`reviewRequired`），则**只记账不分润**，绝不复活已取消订单。Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L1-L194)

`settleOrderCommission` 是订单分润的核心。它读取订单上冻结的 `commissionPlanId` 与 `commissionFeeSnapshot`——**没有方案直接返回 `commission_plan_missing`，保持草稿，不猜测比例**。它先按方案 `participants` 做基础分配，再把 `attributionSnapshot.partners` 中角色为 `distributor` 或 `vehicle_source` 且基点 > 0 的**额外来源方**作为增量分配加入，并对增量同样施加最大余数法补齐。三条硬约束在入账前强制校验：**存在额外来源方但方案无平台主体则报错**、**同一主体同一角色不得重复**、**额外分润总额不得超过平台的 `amountCents`（平台可让渡余额）**——超出即抛错拒绝，防止把平台应得分润付到负数。最终为每个参与方 `upsert` 一条 `CommissionAllocation`，`status='pending_review'`，并完整保存 `feeSnapshot / planSnapshot / attributionSnapshot` 三份快照。Sources: [commission-settlement-service.ts](backend/src/services/commission-settlement-service.ts#L104-L152)

服务工单分润走独立入口 `settleServiceWorkOrderCommission`，其冻结快照结构为 `{ version, plan, sourcePartners }`，当前仅支持 `version=1`。它的分润基数只包含**平台服务费**（执行人员费用与材料/维修费不进入），且**验收时严格使用冻结的来源比例，忽略当前来源关系**——测试 `service-commission-freeze.test.ts` 明确验证：传入不同的 `replacement-source` 也不会影响结果，最终只按冻结快照中的 `original-source` 分配。这保证了工单在发布与验收之间发生的来源变更不会改写已承诺的分润。Sources: [commission-settlement-service.ts](backend/src/services/commission-settlement-service.ts#L22-L103), [service-commission-freeze.test.ts](backend/tests/service-commission-freeze.test.ts#L22-L47)

## 归因与渠道：分润参与方的来源解析

额外分润主体来自两个冻结来源。**资源归因**由 `resolveResourceAttribution` 在订单创建时解析：它读取该资源上 `status='active'` 且在生效窗口内的 `CooperationResourceBinding`，过滤出合作方确实持有该 `relationRole` 的绑定，产出 `{ partnerId, relationRole, basisPoints, config }` 列表。**分销渠道码**由 `resolveDistributionChannel` 解析 `code`，要求渠道码 `status='active'`、合作方 `status='active'` 且持有 `distributor` 或 `store` 角色，产出 `{ id, code, partnerId, basisPoints }`。Sources: [cooperation-attribution-service.ts](backend/src/services/cooperation-attribution-service.ts#L1-L8), [distribution-channel-service.ts](backend/src/services/distribution-channel-service.ts#L1-L8)

在车辆租赁订单创建流程中，两者被合并写入 `attributionSnapshot`：先调用 `resolveResourceAttribution(tx, 'vehicle', body.vehicleId)`，若存在有效渠道码再把 `distributor` 参与方 `push` 进 `attributionSnapshot.partners`。同时订单写入 `commissionPlanId`、`commissionPlanVersion`，以及**即使无方案也保留的** `commissionFeeSnapshot`（注释明确：缺失方案必须阻止分润，但不能让原始计价依据不可恢复）。这一设计使得后续任意时刻都能重算或审计该订单的分润结构，而无需依赖当前的合作方配置。Sources: [orders.ts](backend/src/routes/v1/orders.ts#L1794-L1842), [schema.prisma](backend/prisma/schema.prisma#L2550-L2566)

## 退款冲减：按比例反向调整与幂等保护

订单退款会触发分润的反向调整 `applyCommissionRefundAdjustment`。它首先用 `SELECT ... FOR UPDATE` **锁住该订单的全部分润分录**以串行化退款流程，然后取 `status IN (pending_review, estimated, approved, settled, adjusted)` 的分录逐一处理。冲减金额按**分润基数比例**计算：`floor(allocation.amountCents × commissionableRefundCents / max(basisCents, 1))`，并受**剩余可冲减额**（`amountCents − 已调整额`）封顶，防止重复退款项下超额冲减。每次冲减写入一条 `CommissionAdjustment`（`kind='refund'`）并把分录状态置为 `adjusted`、累加 `adjustmentCents`。幂等由 `CommissionAdjustment` 的 `@@unique([allocationId, sourceReference])` 保证——`sourceReference` 即退款单 ID，重复通知不会二次冲减。Sources: [commission-settlement-service.ts](backend/src/services/commission-settlement-service.ts#L143-L168), [schema.prisma](backend/prisma/schema.prisma#L3667-L3680)

退款冲减与结算之间存在**竞态防护**。`settleOnlineRefund` 在渠道退款成功通知后调用本方法，同时联动 `recoverInviteRewardForRefund`（邀请奖励追回）；而单条分润的结算入口 `allocations/:id/settle` 同样先对该记录 `FOR UPDATE` 加锁，并在校验阶段拒绝 `status !== 'approved'` 或 `settlementBatchId` 已存在的记录。注释"Serialize settlement with other settlements and refund adjustments"清晰表达了"结算与退款冲减必须互斥"的意图。可结算金额一律取 `max(0, amountCents − adjustmentCents)`，保证结果非负。Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L163-L194), [admin-commission.ts](backend/src/routes/admin-commission.ts#L364-L398)

## 结算闸门一：分录审批与单笔结算

`CommissionAllocation` 的状态机是入账闸门的第一道。分录由支付时生成，初始为 `pending_review`；平台通过 `POST /v1/commission/allocations/:id/approve` 将其置为 `approved`（仅允许 `pending_review→approved` 的原子 `updateMany`，命中 0 行即报"不存在或已处理"）。退款冲减产生的 `adjusted` 分录，则通过 `POST /v1/commission/allocations/:id/adjustment-review` 由平台复核：批准把 `CommissionAdjustment` 置 `approved`、分录置 `approved`；驳回则置回调 `adjusted`，两条路径都写审计日志 `commission.adjustment.approve/reject`。Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L352-L388)

单笔结算 `POST /v1/commission/allocations/:id/settle` 是让已审批分录**直接入合作方钱包**的路径，但有硬性拦截：**平台经营分录（`partyId='platform'` 且 `partyRole='platform'`）禁止结算入钱包**（它仅用于内部核算），已加入结算单的分录必须走结算单付款。它通过查询 `walletTransaction` 中是否已有 `relatedType='commission_allocation'` 且 `relatedId=该分录` 的记录实现**幂等**，命中即直接返回，避免重复入账。入账时对收款 `Account` 行加锁、以 `balance: { increment }` 更新余额，并写一条 `type='INCOME', source='commission'` 的钱包流水。Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L364-L398)

## 结算闸门二：结算单批次、审核与付款

批量结算通过 `CommissionSettlementBatch` 实现，是分润入账的第二道、也是更重的闸门。创建 `POST /v1/commission/settlement-batches` 时对所选分录 `FOR UPDATE` 加锁，并施加一组严格一致性校验：**所有分录必须属于同一主体和同一角色**、状态必须为 `approved`、不得已挂批次、且 `amountCents > adjustmentCents`；若主体是合作方，还必须有 `status='active'` 的默认结算账户，否则拒绝。批次金额取各分录可结算额之和，绑定默认 `settlementAccountId`。Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L242-L275), [schema.prisma](backend/prisma/schema.prisma#L3643-L3666)

批次随后经历 `draft → approved → paid`：`review` 把批次置 `approved` 并记录复核人；`pay` 在事务内锁定批次，重新校验明细状态、**重算可结算总额与批次 `totalCents` 一致**（不一致即要求重新生成，防止批次创建后分录被退款冲减导致金额漂移）、校验付款凭证归属与结算账户仍有效。付款成功后逐条把分录入钱包（累加余额、写钱包流水）、置分录 `settled`、置批次 `paid` 并记录 `paymentReference / paymentProofAssetIds / paidAt`。付款凭证通过私有媒体资产域名 `finance/{batchId}/transfer-proof` 存取，并用 `matchesCommissionSettlementProofKey` 校验对象键前缀。Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L274-L341)

| 状态 | 触发动作 | 允许的下一状态 |
| --- | --- | --- |
| `pending_review` | 支付成功/工单验收生成 | `approved`（审批） |
| `adjusted` | 退款冲减自动生成 | `approved`（复核批准）/ 保持 `adjusted`（驳回） |
| `approved` | 平台审批通过 | `settled`（单笔或批次付款） |
| `settled` | 入钱包成功 | 终态 |

## 供应商应付：与分润分离的成本分账

供应商应付由 `SupplierSettlement` 承载，**与订单分润分账**——分润基数是可分润收费项，供应商应付是供给成本（`quotedCents / approvedCents`），二者互不影响。成本规则由 `snapshotSupplierCostRules` 在预订时冻结：它校验合作方绑定仍有效（`hasActiveSupplierBinding`），按营地/旅游的 `SupplierLine` 生成 `{ supplierId, feeType, quotedCents, ruleVersion }` 规则列表；若产品原本配置过供应线但当前全部停用或过期，会**主动抛出"产品供应关系已停用或已过期"**而非静默返回空。Sources: [supplier-cost-settlement-service.ts](backend/src/services/supplier-cost-settlement-service.ts#L1-L114)

供应商结算同样走批次闸门 `SettlementBatch`（`batchType='supplier'`）：创建时要求**一个批次只能包含同一供应商**、明细必须 `approved` 且 `approvedCents > 0`、供应商须有有效默认结算账户。追回（供应商退款/冲正）由 `admin-supplier-recoveries.ts` 管理，`remainingRecovery` 基于 `paidCents − approvedCents − 已批准追回` 计算，登记到账时校验金额不超过待追回余额、凭证归属当前应付，并对 `reference` 做**全局唯一**校验防止同一流水被分配到多个应付。Sources: [admin-supplier-settlements.ts](backend/src/routes/admin-supplier-settlements.ts#L1-L80), [admin-supplier-recoveries.ts](backend/src/routes/admin-supplier-recoveries.ts#L18-L72), [schema.prisma](backend/prisma/schema.prisma#L3683-L3755)

## 财务记账底座：幂等总账与科目映射

所有资金动作最终落到 `FinancialPostingLedger`，由 `createFinancialPosting` 写入。它以 `ON CONFLICT (idempotencyKey) DO NOTHING` + `RETURNING` 实现**幂等插入**：新插入返回记录，冲突时回读既有记录返回——调用方无需自行判重。记账类型通过 `generalLedgerAccountMappings` 映射到借贷科目对（如 `refund_wallet` → 借 2203.01 用户退款应付 / 贷 2241.02 用户钱包余额；`guarantee_freeze`、`invite_reward_settlement` 等各有对应科目），调用方可显式覆盖，未配置类型则科目留空。`idempotencyKey` 在调用点由业务语义构造（如 `online_payment:{provider}:{transactionId}`），使渠道通知重放天然安全。Sources: [financial-posting-service.ts](backend/src/services/financial-posting-service.ts#L1-L198)

平台分润在财务视角下通过与钱包流水、总账分录共同构成可重算的账本：分润金额写入 `CommissionAllocation`，入钱包时写 `WalletTransaction`，渠道收付写 `FinancialPostingLedger`。三方以 `relatedType/relatedId` 相互引用，使得任一订单的分润可从"订单 → 分录 → 钱包流水 → 总账"逐层追溯。

## 对账、报表与前端入口

财务对账与运营报表在 `admin-finance.ts` 路由聚合下注册，涵盖支付、退款、保证金、邀请奖励、钱包流水、渠道对账与回调任务。运营报表 `operating-report` 按门店/城市统计毛收入、退款额与`ownerIncomeCents`等指标，是分润与结算结果的对外呈现层；具体支付/退款/渠道路径请参见 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)。Sources: [admin-finance.ts](backend/src/routes/admin-finance.ts#L1-L34), [operating-report.ts](backend/src/routes/finance/operating-report.ts#L1-L80)

PC 管理端把三块结算集中到"结算中心"标签页，由 `settlementTabs` 定义"合作应收 / 分润管理 / 供应商应付"，并通过 `authorizedSettlementTabs` 结合权限位与合作/分润开关做可见性裁剪——未开启 `commissionEnabled` 时"分润管理"标签隐藏。合作方自助侧的 `PartnerEarningsPage` 通过 `/v1/commission/my-earnings` 只展示**当前账号所属合作方**的分润、退款调整与结算状态，并支持按业务线与账期导出对账单。Sources: [settlement-navigation.ts](admin-console/src/modules/finance/settlement-navigation.ts#L1-L11), [PartnerEarningsPage.vue](admin-console/src/modules/cooperation/PartnerEarningsPage.vue#L1-L50), [commission-earnings.contract.test.ts](backend/tests/commission-earnings.contract.test.ts#L36-L80)

合作方自助接口（`v1/share.ts`）以 `request.user.sub` 与绑定的 `partner.id` 双重 `partyId in (...)` 过滤，`partyRole` 白名单排除 `platform`；导出接口限制 10000 行上限并对金额字段做元化（`/100`）处理，且**始终不暴露 `privateCostSnapshot`**——契约测试断言响应体既不包含 `platformBalance`，也不包含供应商私有成本，确保合作方只能看到自己应得的公开结算字段。Sources: [share.ts](backend/src/routes/v1/share.ts#L388-L523), [commission-earnings.contract.test.ts](backend/tests/commission-earnings.contract.test.ts#L37-L80)

## 上线开关与部署边界

分润管理默认**关闭**。后端以环境变量 `COMMISSION_MANAGEMENT_ENABLED=true` 与前端 `VITE_COMMISSION_MANAGEMENT_ENABLED=true`（配合 `VITE_COOPERATION_MANAGEMENT_ENABLED`）双重控制，前端 `isCommissionConfigurationEnabled` 要求两者同时开启。后端 `platformOnly` 守卫在开关未开时返回 503"分润管理尚未完成上线验收"，非平台数据范围访问返回 403——这意味着即使接口存在，未验收环境也无法生成或审批分润方案。Sources: [.env.example](backend/.env.example#L53), [admin-console/.env.example](admin-console/.env.example#L4), [commission-configuration.ts](admin-console/src/modules/cooperation/commission-configuration.ts#L1-L11), [admin-commission.ts](backend/src/routes/admin-commission.ts#L86-L91)

需要特别注意的是**历史快照不可改写**：已成交订单的 `feeSnapshot / planSnapshot / attributionSnapshot` 一经写入即固定，后续方案改版或来源关系变更都作用于新订单而不回溯旧订单。这一边界由财务模块变更记录明确声明（"历史订单和结算快照不改写"），也是理解本体系一致性的关键前提。Sources: [docs/modules/finance/CHANGELOG.md](docs/modules/finance/CHANGELOG.md#L1-L30)

## 下一步阅读

若你关注分润所依赖的资金到账与退款实现，请阅读 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)；若你关注分润参与方（合作方、供应商、渠道）的档案与资源绑定来源，请阅读 [房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou)；若你关注分润结算之后进入的钱包余额与提现，请阅读 [钱包、会员与优惠券](19-qian-bao-hui-yuan-yu-you-hui-quan)；若你关注承载这些分录的数据模型与迁移，请阅读 [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi)。