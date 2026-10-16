本页面向高级开发者，聚焦“钱从哪里来、按什么比例拆、拆完如何审核、如何形成对外付款凭证”这条资金后链路。它不讨论订单创建、库存锁定或支付渠道接入本身，而是分析支付成功之后平台如何**冻结分润依据**、如何生成**分润分录**、如何按主体生成**结算单**，以及供应商成本如何从业务快照变成**应付明细、结算批次、付款凭证与追回款**。整个体系的核心设计取向是：规则先冻结、金额用整数分、比例用整数基点、状态机显式推进、幂等键兜底。

## 一、分润与结算在系统中的位置

先建立边界感。支付到账回调进入 `settleOnlinePayment` 后，会在同一事务里完成三件事：写入总账分录、推进业务单据状态、触发分润冻结与供应商应付生成。对租赁订单（`order`）只触发 `settleOrderCommission`；对营地与旅游业务，则同时触发 `settleOrderCommission` 与 `createProductSupplierSettlements`。这意味着“分润”和“供应商成本结算”是两条并行但共享支付事务的链路：前者是平台对合作方的**应付分润**，后者是平台对供应商的**应付成本**。

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L157-L173)

```mermaid
flowchart TD
  A[渠道支付回调 settleOnlinePayment] --> B[校验支付单与渠道参数]
  B --> C[写 FinancialPostingLedger 总账分录]
  C --> D{业务类型}
  D -->|order 租赁| E[settleOrderCommission 生成分润分录]
  D -->|campsite 营地| F[settleOrderCommission + createProductSupplierSettlements]
  D -->|tour 旅游| G[settleOrderCommission + createProductSupplierSettlements]
  E --> H[CommissionAllocation pending_review]
  F --> I[CommissionAllocation + SupplierSettlement pending]
  G --> I
  H --> J[审核 approved]
  J --> K[分润结算单 CommissionSettlementBatch]
  I --> L[供应商应付审核 approved]
  L --> M[供应商结算批次 SettlementBatch]
  K --> N[付款凭证 + 钱包入账]
  M --> O[付款凭证 + 应付核销]
```

分润与供应商应付分别由平台侧路由承载：分润由 `/v1/commission/*` 管理，供应商应付由 `/v1/supplier-settlements`、`/v1/settlement-batches` 管理。二者都做了平台级权限收口：分润要求 `getAdminDataScope` 返回 `platform`，供应商应付额外要求 `request.user.userType === 'pc_admin'`。这是一个明确的“财务域只由平台财务/授权角色操作”的边界。

Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L86-L91), [admin-supplier-settlements.ts](backend/src/routes/admin-supplier-settlements.ts#L23-L27)

## 二、分润的计算模型：整数分 + 整数基点 + 最大余数分配

分润计算层是纯函数，不读数据库、不读平台成本，只接收已经冻结的收费项目与协议快照。这个约束非常重要：一旦订单生成，比例依据就被固化，后续方案改版不会反向影响历史订单。计算层有两个强约束：金额必须是安全非负整数分，比例合计必须恰好为 10000 个基点（即 100%）。

Sources: [commission-calculation.ts](backend/src/services/commission-calculation.ts#L1-L4), [commission-calculation.ts](backend/src/services/commission-calculation.ts#L35-L48), [commission-calculation.ts](backend/src/services/commission-calculation.ts#L65-L77)

可分润基数并非订单总额，而是先扣掉标记了 `excludeFromCommission` 的收费项。`calculateExcludedFeeSummary` 会返回 `orderTotalCents`、`excludedCents`、`distributableCents` 与排除项明细；随后 `calculateCommissionAllocations` 在 `distributableCents` 上按基点拆分。为避免整数除法产生尾差，它使用 BigInt 计算加权金额并保留余数，按余数降序、`partyId`、`role` 排序后把差额逐个补 1 分，保证“分出去的钱加起来恰好等于可分润基数”。

Sources: [commission-calculation.ts](backend/src/services/commission-calculation.ts#L50-L58), [commission-calculation.ts](backend/src/services/commission-calculation.ts#L79-L93)

| 概念 | 类型 | 约束 | 作用 |
| --- | --- | --- | --- |
| `CommissionFeeItem` | 冻结收费项 | `amountCents` 非负整数，`id` 不可重复，最多 200 项 | 决定可分润基数 |
| `CommissionParticipant` | 分润参与方 | `basisPoints` 0–10000，主体+角色不可重复，最多 100 方 | 决定拆分比例 |
| `distributableCents` | 可分润金额 | 订单总额减 `excludeFromCommission` 项 | 分配的唯一基数 |
| `allocations` | 分润结果 | 补分后合计精确等于基数 | 生成 `CommissionAllocation` |

## 三、分润方案：草稿、审批、版本与范围互斥

分润方案由 `CommissionPlan` + `CommissionPlanScope` 表达。方案包含 `planNo`、`version`、`businessType`、参与方 JSON、`settlementTrigger`、`settlementCycle`、`refundAdjustmentRule` 与冻结快照 `snapshot`，唯一键为 `[planNo, version]`。它同时支持按业务线、车辆、营地、旅游等资源类型设定适用范围。

Sources: [schema.prisma](backend/prisma/schema.prisma#L3648-L3673)

方案校验有四个关键点。第一，参与方中必须且只能有一个 `role === 'platform'` 且 `partyId === 'platform'` 的平台主体。第二，除平台和用户外的参与方，必须在合作方档案中存在对应的有效角色（如 `supplier`、`vehicle_source`、`distributor`、`operator`）。第三，用户参与方必须是 `status: active` 的有效账号。第四，方案适用范围在提交时不允许重复。

Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L34-L51), [admin-commission.ts](backend/src/routes/admin-commission.ts#L61-L77)

审批流程采用事务 + 咨询锁（`pg_advisory_xact_lock`）序列化同一业务线的方案生效。审批时会找出同 `businessType` 下已生效的方案，用 `planScopesOverlap` 判断范围是否重叠；若与不相关的已生效方案冲突则直接 409；若只是同一 `planNo` 的历史版本，则把旧版本 `effectiveTo` 置为当前时间，再将当前草稿置为 `approved` 并写入生效时间。这样实现“同号方案版本替换、异号方案范围互斥”。

Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L53-L60), [admin-commission.ts](backend/src/routes/admin-commission.ts#L164-L183)

## 四、分润分录的两种生成路径

路径一：订单支付成功。`settleOrderCommission` 读取订单已冻结的 `commissionPlanId`，若没有方案则返回 `commission_plan_missing` 保持草稿，绝不猜测比例。它会从 `attributionSnapshot.partners` 中选取 `distributor`、`vehicle_source`、`operator` 且基点数大于 0 的来源方，作为“额外参与方”叠加到方案基础分配上。额外金额同样用 BigInt 计算并按余数补分，且必须满足“来源或渠道分润不超过平台可让渡余额”这一硬性约束，否则整个入账失败。

Sources: [commission-settlement-service.ts](backend/src/services/commission-settlement-service.ts#L94-L127)

路径二：服务工单验收完成。`settleServiceWorkOrderCommission` 优先读取工单上冻结的 `commissionSnapshot`；旧快照版本会抛错，缺少方案的快照返回 `commission_plan_missing`。它从 `sourcePartners` 取车辆来源方分润，先校验平台主体存在，再校验“主体+角色”不重复，最后校验来源方总额不超过平台余额。两条路径最终都通过 `tx.commissionAllocation.upsert` 按 `[orderId, partyId, partyRole]` 幂等写入，初始状态为 `pending_review`。

Sources: [commission-settlement-service.ts](backend/src/services/commission-settlement-service.ts#L29-L68), [commission-settlement-service.ts](backend/src/services/commission-settlement-service.ts#L69-L91), [schema.prisma](backend/prisma/schema.prisma#L3704-L3731)

## 五、退款对分润的冲减

退款冲减不是简单地把分录置零，而是按比例计算并落一条 `CommissionAdjustment`。`applyCommissionRefundAdjustment` 先用 `SELECT ... FOR UPDATE` 对订单下的分润分录加行锁，避免与结算并发；然后按 `allocation.amountCents * commissionableRefundCents / allocation.basisCents` 计算比例冲减额，并用 `refundableAllocationCents` 与已冲减额做上限裁剪。每条分录用 `[allocationId, sourceReference]` 唯一键保证同一退款只冲减一次。冲减后分录状态变为 `adjusted`。

Sources: [commission-settlement-service.ts](backend/src/services/commission-settlement-service.ts#L147-L167), [schema.prisma](backend/prisma/schema.prisma#L3757-L3775)

租赁线上退款在 `settleOnlineRefund` 中直接调用该服务，并传入 `refund.commissionableAmount`，从而支持“退款金额中含不可分润项”的场景。营地与旅游退款则在各自路由中根据 `commissionFeeSnapshot` 重算 `commissionableRefundCents`。服务工单另有专门入口，要求工单状态为 `completed`，并按 `feeSnapshot` 里未排除项之和限制可分润退款额。

Sources: [online-payment-service.ts](backend/src/services/online-payment-service.ts#L183-L191), [campsites.ts](backend/src/routes/campsites.ts#L889), [tours.ts](backend/src/routes/tours.ts#L910), [admin-service-work-orders.ts](backend/src/routes/admin-service-work-orders.ts#L204-L233)

## 六、分润结算单：从分录到钱包入账

分润分录要变成真正的钱，需要经过“审核 → 组单 → 复核 → 付款”四步。组单接口 `POST /v1/commission/settlement-batches` 会锁住选中的分录，校验它们状态为 `approved`、未加入其它批次、属于同一主体与同一角色，且 `amountCents > adjustmentCents`。平台主体分录被明确禁止生成结算单，因为平台分录只用于内部核算。组单时同样要求合作方已配置有效的默认结算账户。

Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L250-L268)

`CommissionSettlementBatch` 记录 `statementNo`、`partyId`、`partyRole`、`periodFrom/To`、`totalCents`、`status`、`paymentReference`、`settlementAccountId` 与 `paymentProofAssetIds`。付款接口 `POST /:id/pay` 再次加锁，校验批次 `approved`、所有分录 `approved` 且未结算、金额与组单时一致；若绑定了结算账户则必须仍为 `active` 且属于当前合作方。随后按分录逐笔给合作方绑定账号或主体账号增加余额，写 `WalletTransaction`（`source: 'commission'`），并把分录置为 `settled`。

Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L307-L343), [schema.prisma](backend/prisma/schema.prisma#L3733-L3755)

单笔分录也支持“直接结算入钱包”（`POST /v1/commission/allocations/:id/settle`），同样禁止平台分录、禁止已组单分录，并通过 `walletTransaction` 的 `relatedType/relatedId` 做重复结算保护。付款凭证通过 `transfer-proof` 目的上传，读取时校验 OSS 对像键必须匹配 `finance` 域下对应结算单的私有目录。

Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L374-L398), [admin-commission.ts](backend/src/routes/admin-commission.ts#L278-L305)

## 七、平台分佣后余额：区分“经营留存”与“额外分润”

`loadPlatformCommissionBalances` 为平台分录计算一个派生视图。`calculatePlatformCommissionBalance` 从 `attributionSnapshot` 中取出 `partners`（筛选 `vehicle_source`、`distributor`）与 `sourcePartners`（车辆来源方），在同订单下逐项匹配对应的分润分录，计算 `extraCommissionCents`，最终得到 `operatingCents`（平台分佣后余额）、`extraCommissionCents`、`retainedCents = operatingCents - extraCommissionCents`。若快照缺失或匹配数不为 1，则返回 `null` 而不是猜测。

Sources: [platform-commission-balance.ts](backend/src/services/platform-commission-balance.ts#L10-L45)

这个视图被分润分录列表与 CSV 导出复用，导出行里专门有一列“平台分佣后余额（元，未扣供应商应付）”。文档层面需要强调：该余额**不含供应商应付、不含不可分润收费、不含其它运营成本**，它是核算口径而非可支配现金口径。

Sources: [admin-commission.ts](backend/src/routes/admin-commission.ts#L202-L228)

## 八、供应商应付的来源：预订时冻结成本规则

供应商应付不是支付成功后才临时算的，而是在营地/旅游预订创建时就通过 `snapshotSupplierCostRules` 冻结。该函数会先校验供应商绑定关系是否有效：`CooperationResourceBinding` 中 `relationRole: 'supplier'`、`status: 'active'`，合作方与供应商角色均有效，且 `effectiveFrom/To` 覆盖当前时间；若已配置绑定但全部失效，则直接阻止预订。随后读取有效的 `TourSupplierLine` 或 `CampsiteSupplierLine`，要求供应产品有效、合作方有效且在有效期内。

Sources: [supplier-cost-settlement-service.ts](backend/src/services/supplier-cost-settlement-service.ts#L3-L92)

成本金额的优先级为：`costRule.quotedCents` 优先；否则按 `pricingUnit` 取 `adultCostCents` 或 `fixedCostCents`（回退到 `adultCostCents`）。费用类型优先取 `costRule.feeType`，否则回退为 `supplier_${role}`。最终快照结构为 `{ supplierId, feeType, quotedCents, ruleVersion }`，被写入预订记录的 `supplierCostSnapshot` 字段。营地与旅游分别在 `campsite-service.ts`、`tour-service.ts` 的预订创建流程中调用它。

Sources: [supplier-cost-settlement-service.ts](backend/src/services/supplier-cost-settlement-service.ts#L78-L91), [campsite-service.ts](backend/src/services/campsite-service.ts#L660-L701), [tour-service.ts](backend/src/services/tour-service.ts#L658-L701)

支付成功后，`createProductSupplierSettlements` 消费这份快照，用 `createMany({ skipDuplicates: true })` 批量写入 `SupplierSettlement`。每条应付的 `sourceId` 以 `${sourceId}:${feeType}` 拼接，配合唯一键 `[subjectId, sourceType, sourceId]`，保证同一供应商、同一业务来源、同一费用类型不会重复生成。应付初始 `approvedCents = quotedCents`，状态默认为 `pending`。

Sources: [supplier-cost-settlement-service.ts](backend/src/services/supplier-cost-settlement-service.ts#L94-L113), [schema.prisma](backend/prisma/schema.prisma#L3777-L3806)

| 字段 | 含义 | 设计要点 |
| --- | --- | --- |
| `subjectId` / `subjectType` | 供应商主体 | 统一指向合作方档案 |
| `sourceType` / `sourceId` | 业务来源 | 营地、旅游、维修、保养 |
| `quotedCents` | 报价金额 | 预订时冻结 |
| `approvedCents` | 核准应付 | 可被调整单递减 |
| `paidCents` | 已付金额 | 付款后回填，用于计算追回余额 |
| `privateCostSnapshot` | 私有成本快照 | 含资源、费用类型、版本 |
| `batchId` | 所属结算批次 | 可置空以支持撤回 |

## 九、供应商应付的调整、批次与付款状态机

应付明细的支持操作包括审核（`pending → approved`）与调整单（`SupplierSettlementCredit`）。调整单同样有 `[settlementId, reference]` 唯一键与幂等保护：相同 reference 内容不一致返回 409。审核通过时若应付已进入未付款批次会拒绝，避免“批次总额已生成后又被偷偷改小”；通过时对 `approvedCents` 执行递减。

Sources: [admin-supplier-settlements.ts](backend/src/routes/admin-supplier-settlements.ts#L160-L199), [admin-supplier-settlements.ts](backend/src/routes/admin-supplier-settlements.ts#L210-L216)

批次由 `SettlementBatch`（`batchType: 'supplier'`）承载，状态为 `draft → approved → paid`，另有 `cancelled` 分支。创建批次时会锁住选中的应付记录，要求全部 `approved`、`batchId: null` 且 `approvedCents > 0`；同时强制“一个批次只能包含同一供应商的应付明细”，并要求供应商已配置有效默认结算账户。

Sources: [admin-supplier-settlements.ts](backend/src/routes/admin-supplier-settlements.ts#L49-L67), [schema.prisma](backend/prisma/schema.prisma#L3846-L3866)

付款时再次加锁并做三重校验：批次仍为 `approved`；明细状态为 `approved` 且 `paidCents === 0`；批次总额与明细致和一致。随后逐条写 `paidCents`、`status: 'paid'`、付款流水与凭证，并把批次推进到 `paid`。撤回只允许发生在尚未付款的 `draft/approved` 批次，撤回时把明细 `batchId` 置空、批次置 `cancelled`，并在审计日志中保留完整明细快照以便追溯。

Sources: [admin-supplier-settlements.ts](backend/src/routes/admin-supplier-settlements.ts#L75-L118)

## 十、供应商追回款：多付、退款与冲正

供应商追回款是供应商结算里的“逆向资金流”。`remainingRecovery` 定义为 `max(0, paidCents - approvedCents - 已核销追回额)`，即只有在实际付款多于核准应付时才产生待追回余额。登记追回款要求提供流水号、金额、到账时间、凭证资产 ID 与备注；到账时间不得晚于当前时间；金额不得超过待追回余额；凭证必须属于当前应付；并且全局校验同一流水号不能登记到其它应付上，防止跨供应商重复分配。

Sources: [admin-supplier-recoveries.ts](backend/src/routes/admin-supplier-recoveries.ts#L13-L18), [admin-supplier-recoveries.ts](backend/src/routes/admin-supplier-recoveries.ts#L55-L80)

追回款同样走“登记 → 复核 → 冲正”流程。复核通过时会重新计算待追回余额，防止并发导致超额核销；冲正只允许针对 `approved` 状态记录，冲正本身不删除数据，而是把状态置为 `reversed` 并写审计日志保留前后快照。凭证读取同样做私有目录校验，OSS 与非 OSS 两条路径分别校验对像键与本地路径前缀。

Sources: [admin-supplier-recoveries.ts](backend/src/routes/admin-supplier-recoveries.ts#L81-L107), [admin-supplier-recoveries.ts](backend/src/routes/admin-supplier-recoveries.ts#L38-L54), [schema.prisma](backend/prisma/schema.prisma#L3826-L3844)

## 十一、合作方账单：另一条结算口径

除供应商应付外，合作服务还有一套面向门店的账单结算：`CooperationBill` 记录 `grossCents`、`waivedCents`、`paidCents`、`refundedCents`、`reversedReceiptCents`、`reversedWaiverCents` 与 `disputed`；`cooperationBillTotals` 由此推导 `netPaidCents`、`netWaivedCents`、`outstandingCents` 及状态（`disputed`、`unpaid`、`partial`、`paid`、`no_payment_due`）。`CooperationBillRequest` 承载收款、减免与调整请求，并用 `sourceRequestId` 关联被调整的原始请求，形成可追溯的调整链。

Sources: [cooperation-finance.ts](backend/src/services/cooperation-finance.ts#L1-L7), [schema.prisma](backend/prisma/schema.prisma#L2937-L2984)

## 十二、总账分录与对账基础设施

财务域所有关键动作都会落 `FinancialPostingLedger`。它以 `idempotencyKey` 唯一约束实现插入幂等（`ON CONFLICT DO NOTHING` 后回读已有记录），并预置了不同业务类型的借贷科目映射，例如 `refund_wallet`、`guarantee_freeze`、`vendor_payment`、`invite_reward_settlement`、`channel_reconciliation_adjustment` 等。分录还关联 `channel` 与 `channelTransactionNo`，用于渠道对账时的交叉匹配。

Sources: [financial-posting-service.ts](backend/src/services/financial-posting-service.ts#L47-L123), [financial-posting-service.ts](backend/src/services/financial-posting-service.ts#L125-L179), [schema.prisma](backend/prisma/schema.prisma#L252-L283)

对账侧由 `finance/reconciliation.ts` 承担：它支持把 `FinancialPostingLedger` 导出为对账 CSV，也支持导入渠道对账单生成差异批次与差异记录，并可在二次确认文本校验后生成渠道对账调整分录。`FinancialPostingLedger` 上的 `[postingType, status, createdAt]`、`[channel, channelTransactionNo]` 等索引正是为这类查询与匹配服务。

Sources: [reconciliation.ts](backend/src/routes/finance/reconciliation.ts#L119-L182), [reconciliation.ts](backend/src/routes/finance/reconciliation.ts#L184-L200)

## 十三、退款、售后与供应商结算的另一条支线

售后维修类供应商付款走 `OrderIncidentVendorSettlementLedger`，模型字段包含 `settlementNo`、`expenseId/expenseNo`、`vendorName`、`invoiceNo`、`payableAmount`、`taxAmount`、收款账户信息、计划付款时间、付款金额与方式、付款凭证附件与状态。它与业务侧 `vendor-settlements.ts` 路由、`financial-posting-service` 中的 `vendor_payment` 科目共同构成“售后维修供应商付款”闭环。这一支线与主营地/旅游供应商应付在数据模型上是分开的，文档里需要避免把二者混为一张表。

Sources: [schema.prisma](backend/prisma/schema.prisma#L2062-L2105), [financial-posting-service.ts](backend/src/services/financial-posting-service.ts#L95-L100)

## 十四、控制点小结与阅读衔接

| 控制点 | 分润链路 | 供应商结算链路 |
| --- | --- | --- |
| 规则冻结时机 | 预订/工单生成时冻结方案与收费快照 | 预订时冻结 `supplierCostSnapshot` |
| 计算方式 | 整数分 + 整数基点 + 最大余数补分 | 按报价或产品单价直接落应付 |
| 幂等键 | `[orderId, partyId, partyRole]`、`[allocationId, sourceReference]` | `[subjectId, sourceType, sourceId]`、`[settlementId, reference]`、凭证全局唯一 |
| 审核状态 | `pending_review → approved → adjusted/settled` | `pending → approved → paid`，另有 `cancelled/reversed` |
| 对外付款 | 结算单复核后入钱包，可上传付款凭证 | 结算批次付款登记流水与凭证 |
| 逆向处理 | 退款按比例生成调整单 | 调整单递减应付、追回款核销与冲正 |

分润与供应商结算的完整链路依赖支付、退款与合同等上游模块。支付到账与退款回调的细节可回到 [租赁订单、库存与支付退款](12-zu-ren-ding-dan-ku-cun-yu-zhi-fu-tui-kuan) 与 [后端接口架构与路由边界](8-hou-duan-jie-kou-jia-gou-yu-lu-you-bian-jie)；结算账户、合作方角色与供应商产品配置属于合作方体系，可参见 [营地、旅游与企业服务](15-ying-di-lu-you-yu-qi-ye-fu-wu)；凭证私有化存储与 OSS 目录校验可参见 [媒体资源与 OSS 闭环](22-mei-ti-zi-yuan-yu-oss-bi-huan)；财务相关的权限与审计日志可参见 [账号权限、审计与安全基线](23-zhang-hao-quan-xian-shen-ji-yu-an-quan-ji-xian)。契约测试对以上状态机与幂等行为的覆盖，集中在 [测试体系与验收门禁](24-ce-shi-ti-xi-yu-yan-shou-men-jin)。