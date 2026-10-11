本页聚焦叨叨房车平台的**房车商城（RV Mall）**与**寄售（Consignment）**业务域。商城承担"卖什么、怎么卖"的销售前端职责：车源上架、报价版本、展示版本审核、看车预约、销售线索转化；寄售则覆盖车主卖车意愿受理、二手车车况评估、授权凭证复核、车源上架、成交与车主结算的全生命周期。两者通过 `SalesListing`（车源）、`ConsignmentMandate`（寄售委托）、`SalesTransactionOrder`（销售交易订单）三个核心实体紧密咬合。

本页定位为**解释型文档**，面向具备中等后端/前端经验的开发者，说明该域的数据模型、跨端接口边界、状态机与并发控制策略。支付、结算的资金流转细节参见 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan) 与 [分润与结算体系](12-fen-run-yu-jie-suan-ti-xi)；车辆主数据的入库逻辑参见 [车辆主数据与租赁计价](13-che-liang-zhu-shu-ju-yu-zu-ren-ji-jie)；媒体资产的可控上传参见 [媒体资产与 OSS 存储](17-mei-ti-zi-chan-yu-oss-cun-chu)；电子合同签署参见 [电子合同与电子签](18-dian-zi-he-tong-yu-dian-zi-qian)。

## 域边界与三角关系概览

商城域代码在四端均有分布，但遵循"平台强管控、门店受限、客户只读"的权限分层。后端路由被拆分为三个命名空间：面向客户的 `v1/mall.ts`（公开浏览、报价、线索、看车预约、卖车申请），面向平台/门店后台的 `admin-mall.ts`（车源审核、寄售委托、结算复核），以及面向现场人员的 `ops-mall.ts`（交付任务、到店结果登记）。三者共享同一套 Prisma 模型，但在数据范围（data scope）与动作权限（action code）上严格隔离。

核心业务三角关系是理解本域的关键：一部真实车辆（`Vehicle`）通过 `SalesListing` 成为可售车源；若为寄售来源，则车源必须绑定一条处于有效授权状态的 `ConsignmentMandate`；当客户下单成交时，`SalesTransactionOrder` 会锁定车源（状态变为 `reserved`）并携带车源报价快照与寄售委托快照，为后续过户凭证登记与车主结算提供不可篡改的事实基线。

```mermaid
graph TD
    Vehicle["Vehicle<br/>真实车辆档案"]
    Listing["SalesListing<br/>商城车源"]
    Quote["SalesListingQuote<br/>报价版本"]
    Revision["SalesListingRevision<br/>展示版本"]
    Mandate["ConsignmentMandate<br/>寄售委托"]
    App["VehicleSaleApplication<br/>卖车申请"]
    Order["SalesTransactionOrder<br/>销售交易订单"]
    Reservation["VehicleSalesReservation<br/>车辆占用"]

    Vehicle -->|"new_stock / used 必须关联"| Listing
    App -->|"转化建立"| Mandate
    Mandate -->|"vehicle_linked 后上架"| Listing
    Listing -->|"currentQuoteId"| Quote
    Listing -->|"publishedRevisionId"| Revision
    Revision -->|"quoteId"| Quote
    Order -->|"寄售成交绑定"| Mandate
    Order -->|"锁定车源 published→reserved"| Listing
    Order -->|"1 天时效占用"| Reservation
    Listing -->|"被订单锁定后下架/交付"| Order
```

Sources: [schema.prisma](backend/prisma/schema.prisma#L1603-L1860), [admin-mall.ts](backend/src/routes/admin-mall.ts#L250-L282), [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L58-L84)

## 核心数据模型

商城域的数据模型围绕"版本化"与"不可变事实"两个原则构建。`SalesListing` 是车源的聚合根，通过 `currentQuoteId`（唯一）、`publishedRevisionId`（唯一）、`pendingRevisionId`（唯一）三个外键指针，区分"当前报价""已发布展示版本""待审核展示版本"。这种指针式设计使得展示内容的每次修改都产生新的 `SalesListingRevision` 版本记录，而不会就地覆盖历史。报价同样版本化：`SalesListingQuote` 记录 `version`、`amountCents`、`depositCents`、`validUntil` 与 `snapshot` JSON，并以 `[listingId, version]` 唯一约束保证版本递增。

寄售侧，`ConsignmentMandate` 用三个 JSON 字段——`evaluation`（评估）、`authorization`（授权）、`settlement`（结算）——承载状态机各阶段的证据快照，其历史通过 `ConsignmentSettlementRevision` 单独留痕。`VehicleSaleApplication`（卖车申请）与 `ConsignmentMandate` 通过 `applicationId` 唯一外键连接，确保一条卖车申请最多转化出一条寄售委托。

看车预约体系由 `MallViewingSlot`（门店看车时段）与 `VehicleViewingAppointment`（预约）构成。预约的 `@@unique([accountId, idempotencyKey])` 与 `requestDigest` 字段共同实现幂等与防篡改；`slot`、`lead`、`listing`、`store` 四条关系将预约锚定到具体车源与销售线索。

| 模型 | 角色 | 关键不变量 / 约束 |
|------|------|-------------------|
| `SalesListing` | 车源聚合根 | `currentQuoteId`/`publishedRevisionId`/`pendingRevisionId` 均唯一 |
| `SalesListingRevision` | 展示版本 | `[listingId, version]` 唯一，状态 `pending_review` → `approved`/`rejected` |
| `SalesListingQuote` | 报价版本 | `amountCents` 必须 > 0，`depositCents` ≤ `amountCents` |
| `ConsignmentMandate` | 寄售委托 | `applicationId` 唯一，`vehicleId + storeId` 必须与车源一致 |
| `ConsignmentSettlementRevision` | 结算版本 | `[mandateId, version]` 唯一，级联删除 |
| `VehicleSaleApplication` | 卖车申请 | 同账号+同车辆仅一条 `submitted`/`reviewing` |
| `MallViewingSlot` | 门店时段 | `[storeId, startsAt]` 唯一 |
| `VehicleViewingAppointment` | 看车预约 | `[accountId, idempotencyKey]` 唯一 + `requestDigest` |
| `SalesTransactionOrder` | 销售订单 | 车源锁定 `published` → `reserved` |
| `VehicleSalesReservation` | 车辆占用 | 未收款默认 24 小时时效，超时自动释放 |

Sources: [schema.prisma](backend/prisma/schema.prisma#L1678-L1842), [schema.prisma](backend/prisma/schema.prisma#L1751-L1784), [schema.prisma](backend/prisma/schema.prisma#L1603-L1658)

## 车源上架生命周期与状态机

商城车源的生命周期由字符串状态字段 `status` 驱动，其合法取值集合在 `admin-mall.ts` 中明确为：`draft`、`pending_review`、`approved`、`published`、`reserved`、`sold`、`delivered`、`off_shelf`。状态迁移在事务内通过 `allowed` 映射表强制校验，任何不在映射内的迁移都会被 `409` 拒绝。

上架采用了"草稿 → 提交审核 → 审核通过 → 发布"的多重门禁。关键约束包括：**职责分离**——`approved` 状态的提交人与审核人必须不同（`item.createdById === request.user.sub` 时报 `403`）；**车辆唯一性**——同一 `vehicleId` 不允许存在多个有效（`pending_review`/`approved`/`published`/`reserved`）车源，数据库层由迁移 `20261001131000_unique_effective_vehicle_listing` 的部分唯一索引兜底，应用层则由 `P2002` 错误映射为 `409`；**报价前置**——发布前 `currentQuote` 必须存在、`amountCents > 0` 且未过期。

车源类型 `listingType` 有三种取值，其资源绑定规则不同：`new_stock` 与 `used` 必须关联真实 `Vehicle`；`new_preorder`（车型预售）不允许填写车辆，只能关联 `brandModelProfileId`，且禁止虚构车辆。来源类型 `sourceType` 区分 `owned`（自有）与 `consignment`（寄售），后者必须为 `used` 且绑定 `consignmentMandateId`。

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> pending_review: 提交审核
    pending_review --> approved: 审核通过(职责分离)
    pending_review --> draft: 驳回退回
    approved --> published: 发布(校验报价+寄售授权)
    approved --> draft: 撤回
    published --> off_shelf: 下架
    off_shelf --> pending_review: 重新提交
    published --> reserved: 成交锁定
    reserved --> delivered: 交付登记
    reserved --> off_shelf: 超时释放
```

发布动作 `POST /v1/mall/listings/:id/publish` 会在事务中把 `pendingRevision` 的标题、媒体、公开快照写入聚合根，将 `publishedRevisionId` 指向该版本，把对应报价状态改为 `published`，并清空 `pendingRevisionId`。若为寄售车源，还会额外校验委托授权有效（`authorization.reviewedById` 存在、`validUntil` 未过期），并把委托推进到 `listed`。

Sources: [admin-mall.ts](backend/src/routes/admin-mall.ts#L284-L322), [admin-mall.ts](backend/src/routes/admin-mall.ts#L362-L387), [admin-mall.ts](backend/src/routes/admin-mall.ts#L242-L282)

## 展示版本与报价版本审核

展示内容采用**两阶段版本控制**：编辑动作先创建 `SalesListingRevision`（`pending_review`），审核动作再决定其命运，最后通过发布动作将已审核版本提升为线上可见内容。这一设计使"内容修改"与"上线生效"解耦，避免了运营在审核前就污染客户端可见数据。

创建版本时（`POST /v1/mall/listings/:id/revisions`）要求传入 `expectedVersion`（乐观锁时间戳），若与 `listing.updatedAt` 不符则拒绝，防止覆盖他人修改；同时要求当前无待处理版本（`pendingRevisionId` 必须为空）。审核动作（`.../revisions/:revisionId/review`）强制 `decision` 与操作人分离，且只有 `approved` 的版本才能被发布。被拒绝时，`pendingRevisionId` 会被清空允许重新提交。

报价采用独立的 `SalesListingQuote` 版本流。新增报价 `POST /v1/mall/listings/:id/quotes` 会校验 `depositCents ≤ amountCents`、`validUntil` 晚于当前时间，并分配递增的 `version`。若车源已 `published`，新报价只更新 `currentQuoteId`；若处于 `draft`/`off_shelf`，则同时把车源状态回退为 `draft`，确保未审报价不会意外上线。`publicListing` 序列化函数在对外输出时只暴露状态为 `published` 的报价，否则返回 `null`。

Sources: [admin-mall.ts](backend/src/routes/admin-mall.ts#L323-L361), [admin-mall.ts](backend/src/routes/admin-mall.ts#L404-L422), [mall.ts](backend/src/routes/v1/mall.ts#L40-L50)

## 寄售委托全生命周期

寄售委托 `ConsignmentMandate` 的状态机定义了从车主卖车意愿到资金结算的完整旅程，在 `admin-mall.ts` 的 `allowed` 映射中固化为：`submitted → evaluating → pending_authorization → authorized → vehicle_linked → listed → sold → settlement_pending → settled`，并允许在多个阶段 `rejected`/`cancelled` 终止。

委托有两个入口：一是平台直接创建（`POST /v1/mall/consignment-mandates`，需 `platformOnly`），二是从卖车申请转化（`POST /v1/mall/sell-applications/:id/consignment-mandate`）。转化路径会锁定申请行、校验 `status === 'submitted'`、确保 `applicationId` 唯一（防重复转化），并把申请推进到 `reviewing`。

**授权复核**（推进到 `authorized`）是本域最严密的一环，支持电子合同与纸质凭证两种来源。电子合同路径要求提供 `signedContractId`、`validUntil`、`scope`，并校验合同 `businessType === 'consignment'`、`businessId`、`accountId`、`storeId` 全部匹配，且合同状态为 `signed`/`preserved`；同时强制**经办人与复核人分离**（`contract.createdBy === request.user.sub` 时报 `403`）。纸质路径要求 `reference`、`evidenceAssetId`、`validUntil`、`scope`，且凭证资产必须由当前操作人上传、`kind` 匹配合规。

评估动作 `.../assessment` 可在 `submitted`/`evaluating` 状态下更新 `evaluation`，写入里程、车况等级、估值、核验结论及操作人审计字段。上架要求委托已到 `vehicle_linked` 状态且车辆真实存在。

```mermaid
stateDiagram-v2
    [*] --> submitted: 创建委托/卖车申请转化
    submitted --> evaluating: 开始评估
    submitted --> rejected: 驳回
    evaluating --> pending_authorization: 请求授权
    evaluating --> rejected: 驳回
    pending_authorization --> authorized: 授权复核(电子/纸质)
    pending_authorization --> rejected: 驳回
    authorized --> vehicle_linked: 核对已关联车辆
    authorized --> cancelled: 取消
    vehicle_linked --> listed: 车源发布触发
    listed --> sold: 成交订单
    sold --> settlement_pending: 提交结算
    settlement_pending --> settled: 复核通过+付款登记
```

Sources: [admin-mall.ts](backend/src/routes/admin-mall.ts#L58-L152), [admin-mall.ts](backend/src/routes/admin-mall.ts#L153-L168), [mall-mandate-actions.ts](admin-console/src/modules/finance/mall-mandate-actions.ts#L1-L10)

## 寄售结算的三级复核

寄售车主结算采用**提交 → 复核 → 付款登记**的三级职责分离流程，每一步骤的操作人不可复用，确保资金安全。这体现在 `ConsignmentSettlementRevision` 的三个独立字段：`createdById`、`reviewedById`、`paidRecordedById`。

提交结算（`POST .../settlement`，权限 `mall.settlements.submit`）要求委托处于 `sold`/`settlement_pending`，且不存在 `pending_review`/`approved`/`paid_recorded` 的既有结算。它会查找该委托下状态为 `delivered`/`completed` 的 `SalesTransactionOrder`，以 `paiedAmountCents - refundedAmountCents` 作为毛额，按固定佣金或比例佣金（`commissionPercentBps`，二选一）计算 `ownerCents = grossCents - commissionCents - expenseCents`，并校验车主应得金额满足 `minimumOwnerCents`。每次提交生成递增 `version` 的结算修订记录。

复核（`.../settlement/review`，权限 `mall.settlements.review`）要求 `settlement.calculatedById !== request.user.sub`，即**申请人与复核人必须不同**。付款登记（`.../settlement/payment-record`，权限 `mall.settlements.payment-record`）要求 `settlement.reviewedById !== request.user.sub`，即**复核人与付款登记人必须不同**，并要求付款凭证是当前操作人上传的受控私有资产。三级动作全部写入 `adminAuditLog`。

| 步骤 | 接口 | 权限码 | 职责分离约束 |
|------|------|--------|-------------|
| 提交结算 | `.../settlement` | `mall.settlements.submit` | 记录 `calculatedById` |
| 复核 | `.../settlement/review` | `mall.settlements.review` | `calculatedById ≠ operator` |
| 付款登记 | `.../settlement/payment-record` | `mall.settlements.payment-record` | `reviewedById ≠ operator` |

Sources: [admin-mall.ts](backend/src/routes/admin-mall.ts#L169-L241), [admin-permissions.ts](backend/src/routes/admin-action-permissions.ts#L88-L90), [schema.prisma](backend/prisma/schema.prisma#L1770-L1784)

## 客户侧公开接口与卖车申请

客户侧接口集中在 `v1/mall.ts`，其中浏览类接口（`GET /v1/mall/listings`、`GET /v1/mall/listings/:id`）**无需认证**，只返回 `status === 'published'` 的车源，并通过 `publicListing` 序列化函数严格控制暴露字段：标题优先取已发布版本，公开快照与媒体经过 `publicMedia` 清洗（过滤非法结构），报价仅在已发布时返回。这种"白名单式序列化"避免了内部字段（如 `createdById`、关联的车辆内部标识）泄露。

写操作均需 `app.authenticate`。卖车申请接口 `POST /v1/mall/sell-applications` 采用严格 schema（`.strict()`，拒绝任何额外字段，如客户端伪造的 `imageUrls`）。它要求至少提供 `vehicleId` 或 `brandModelText` 之一；若提供 `vehicleId`，则通过账号级 advisory lock 串行化，校验车辆真实存在、门店一致，并阻止同一账号对同一车辆的重复待处理申请（`409`）。图片上传走独立的受控接口，最多 20 张，资产以私有可见性写入 `private/mall/{applicationId}/attachment/` 路径，且在事务中原子上传并登记 `fileAssetReference`。

看车预约 `POST /v1/mall/viewing-appointments` 采用**双重幂等 + 两级锁**设计：先以 `(accountId, idempotencyKey)` 做幂等去重，再以 `requestDigest`（对关键字段的摘要）校验同一 key 下的内容一致性；锁层面先用账号级 advisory lock 串行化同一客户的并发提交，再用门店级 advisory lock（`mall-viewing:{storeId}`）串行化同一门店的时段抢占。预约还校验线索归属（不能预约他人线索）、线索状态（`won`/`lost` 不可用），并按门店 `mallViewingCapacity` 判断时段容量。

Sources: [mall.ts](backend/src/routes/v1/mall.ts#L40-L126), [mall.ts](backend/src/routes/v1/mall.ts#L142-L206), [mall-reception-service.ts](backend/src/services/mall-reception-service.ts#L4-L21)

## 看车时段生成与容量控制

看车时段并非人工维护，而是由 `MallViewingSlot` 服务根据门店 `businessHours`（格式 `HH:MM-HH:MM`）动态派生。`viewingIntervals` 函数解析营业时间，从当日午夜起滚动生成未来 7 天的整点小时段（每段 1 小时），且只保留距当前时间至少 2 小时以上的时段，避免客户预约已过去的时段。时区偏移硬编码为 UTC+8（`OFFSET = 8 * HOUR`），时区标识为 `Asia/Shanghai`。

`listViewingSlots` 在查询时以 `createMany({ skipDuplicates: true })` 幂等补齐时段记录，再统计各时段被 `requested`/`confirmed` 状态预约占用的数量，返回 `remaining = max(0, capacity - occupied)`。容量来源于门店的 `mallViewingCapacity`。校验函数 `validateViewingSlot` 会在预约时重新计算合法时段集合，确保所选时段未被营业时间变更所淘汰（过期时返回 `409`）。

并发场景下，预约创建与改期都会在门店级 advisory lock 内重新统计占用数，防止超卖；管理端登记到店结果（`ops-mall.ts` 与 `mall-appointment-actions.ts`）同样在该锁内执行，并额外对预约行 `FOR UPDATE` 加锁，配合 `expectedVersion` 乐观锁实现"先到先得 + 版本校验"的双重保护。

Sources: [mall-viewing-slot-service.ts](backend/src/services/mall-viewing-slot-service.ts#L9-L59), [mall-appointment-actions.ts](backend/src/services/mall-appointment-actions.ts#L16-L45)

## 销售线索与接待转派

销售线索 `SalesLead` 是商城咨询的转化载体。当客户发起商城咨询（`POST /v1/mall/leads` 或预约自动建线索）时，`createMallInquiryInTransaction` 会在账号级 advisory lock 下：校验账号有效、复位客户身份 `CustomerIdentity`（渠道为 `account`）、创建会话 `Conversation` 与咨询单 `Inquiry`（类型 `vehicle_sale`）、写入首条入站消息，最后生成 `SalesLead`。这一链路把商城流量无缝接入统一接待体系（详见 [统一接待与咨询会话](14-tong-jie-dai-yu-zi-xun-hui-hua)）。

线索状态机为 `new → contacted → viewing → negotiating → won/lost`，在 `mall-lead-service.ts` 的 `transitions` 映射中定义。关键约束包括：**成交不可通过线索状态直接登记**（`won: []` 无出边，注释强调"成交须关联真实交易"）；状态推进前必须已分配负责人（`assigneeId` 非空）。分配负责人（`assign`）会校验候选人是否活跃、是否为管理角色，且 `mobile_admin` 必须绑定线索所在门店。

门店数据范围（data scope）在此严格生效：`store` 范围的后台人员只能操作其门店（通过 `lead.listing.storeId` 判断）的线索；平台范围则可操作全部。线索分配与阶段变更均需 `expectedVersion` 乐观锁，并写入审计日志。

Sources: [mall-lead-service.ts](backend/src/services/mall-lead-service.ts#L6-L45), [mall-reception-service.ts](backend/src/services/mall-reception-service.ts#L8-L21)

## 成交锁车与超时释放

当平台从车源创建销售订单（`POST /v1/sales-orders`）时，`admin-sales-orders.ts` 会在事务内对车源加 `FOR UPDATE` 行锁，并校验车源 `status === 'published'`、报价已发布且未过期、成交金额与当前报价一致、销售业务类型与 `listingType` 匹配、寄售委托与车源一致。随后通过 `updateMany({ where: { id, status: 'published' } })` 将车源原子地锁为 `reserved`，若受影响行数为 0（说明被其他订单抢先锁定）则返回 `409`。寄售成交还额外校验车主不能同时作为买方、授权未失效。

销售订单通过快照机制保全成交事实：`resourceSnapshot` 中嵌入 `listingSnapshot`（车源类型、标题、报价版本与快照）与 `consignmentSnapshot`（委托、车主、门店、授权、结算），使交易在车源后续变更后仍可追溯。

若车辆被锁定为 `reserved` 但订单未收款，`mall-reservation-worker.ts` 会以 60 秒周期扫描超时占用（默认 24 小时）并释放：对资金已动或已进入履约状态的占用标记为 `requiresReview`（不自动释放，转人工复核），对纯未收款占用则释放预约、把车源从 `reserved` 回退为 `off_shelf`，并写入 `system` 身份的审计日志。这一"自动释放 + 人工兜底"策略在并发抢占与资金安全之间取得平衡。

```mermaid
flowchart LR
    A["平台创建销售订单"] --> B{"车源 published?"}
    B -->|否| E1["409 拒绝"]
    B -->|是| C["FOR UPDATE + updateMany<br/>published → reserved"]
    C --> D{"affectedRows == 1?"}
    D -->|否| E2["409 已被锁定"]
    D -->|是| F["创建 Order + 快照"]
    F --> G["Worker 扫描超时占用"]
    G --> H{"有资金/履约?"}
    H -->|是| I["requiresReview 人工复核"]
    H -->|否| J["释放 + reserved→off_shelf"]
```

Sources: [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L48-L117), [mall-reservation-worker.ts](backend/src/services/mall-reservation-worker.ts#L4-L40), [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L156-L172)

## 现场交付与到店结果登记

`ops-mall.ts` 面向 PC/移动管理端的现场人员（`mobile_admin`/`pc_admin`），处理两类现场任务：**交付任务**与**到店结果**。所有接口通过 `staff()` 守卫，要求账号活跃、角色为管理人员且绑定 `adminStoreId`；`mobile_admin` 进一步被限制为只能看到分配给自己（`assigneeId`）的任务。

交付任务（`MallDeliveryTask`）绑定到 `SalesTransactionOrder` 与门店。完成交付 `POST /v1/mall/deliveries/:id/complete` 要求 `expectedVersion` 匹配、订单处于 `paid`/`delivered`、任务处于 `pending`/`in_progress`，并要求交付凭证 `evidenceAssetId` 是当前人员上传、`kind` 为 `mall-transfer-{orderId}` 的受控资产。完成后写入结构化 `evidence`（接收人、备注、登记人、时间）与审计日志。凭证上传走独立的 multipart 接口，写入受控私有资产。

到店结果登记 `POST /v1/mall/appointments/:id/result` 支持 `completed`/`no_show` 两种结果，在门店级 advisory lock 与预约行锁内校验：只有 `confirmed` 状态、且已过预约开始时间（`no_show` 需过结束时间）的任务才能登记。管理端的 `mall-appointment-actions.ts` 则提供 `confirm`/`reschedule`/`result`/`cancel` 四个通用动作，改期会重新校验目标时段容量并保证不跨门店。

Sources: [ops-mall.ts](backend/src/routes/ops-mall.ts#L7-L75), [mall-appointment-actions.ts](backend/src/services/mall-appointment-actions.ts#L7-L49)

## 权限模型与跨端接口边界

商城域的权限通过 `admin-action-permissions.ts` 中的**动作码（action code）路由矩阵**统一管控。矩阵以正则匹配路径与方法，将每个后台接口映射到细粒度动作码，例如 `mall.listings.view`、`mall.listings.review`、`mall.listings.publish`、`mall.listings.edit`、`mall.leads.manage`、`mall.appointments.manage`、`mall.consignments.view`、`mall.consignments.manage`、`mall.settlements.submit`、`mall.settlements.review`、`mall.settlements.payment-record` 等，权限体系的整体设计参见 [认证、会话与权限模型](10-ren-hui-hua-yu-quan-xian-mo-xing)。

矩阵支持**按请求体动态提升权限**：对 `.../consignment-mandates/:id/status` 且 `body.status === 'authorized'` 的请求，会额外要求 `mall.consignments.review`，实现"普通状态流转与授权复核"的权限区分。此外，路由层还有两层互补守卫：`getAdminDataScope` 决定数据可见范围（`platform` 全量 / `store` 限本店），`platformOnly` 则把车源创建、寄售委托与结算等敏感操作限制给平台人员。

前端侧，`admin-console` 通过 `mall-mandate-actions.ts` 的 `nextMandateStatuses` 函数驱动寄售状态动作按钮，`SalesOrdersPage.vue` 承载销售交易与过户/交付凭证登记；小程序端通过 `api/mall.ts` 封装了浏览、线索、看车预约、卖车申请与图片上传的完整调用；`mobile-admin` 端则负责现场交付与到店。四端的职责边界参见 [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie)。

| 命名空间 | 典型接口 | 认证 | 数据范围 | 权限守卫 |
|----------|----------|------|----------|----------|
| `v1/mall`（公开） | `GET /v1/mall/listings` | 无 | 仅 `published` | 序列化白名单 |
| `v1/mall`（客户） | `POST /v1/mall/leads` | 需登录 | 本人 | `.strict()` schema |
| `admin-mall`（平台/门店） | `POST .../status` | 需登录 | `platform`/`store` | 动作码矩阵 |
| `ops-mall`（现场） | `POST /v1/mall/deliveries/:id/complete` | 需登录 | 绑定门店/本人 | `staff()` 守卫 |

Sources: [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L80-L134), [admin-mall.ts](backend/src/routes/admin-mall.ts#L13-L30), [ops-mall.ts](backend/src/routes/ops-mall.ts#L7-L12)

## 并发控制与一致性策略

商城域在高并发场景下综合运用了多种一致性技术。**事务级 advisory lock** 用于串行化"同一逻辑资源"的并发操作，粒度包括：账号级（`mall-customer:{accountId}`，防止重复建线索/重复申请）、门店级（`mall-viewing:{storeId}`，防止时段超卖）、账号+车辆级（`mall-sell:{accountId}:{vehicleId}`，防止重复卖车申请）。**行级 `FOR UPDATE`** 用于在事务内锁定具体业务行（车源、委托、订单、预约、车辆），配合 `expectedVersion`/`updatedAt` **乐观锁**实现版本校验，检测到陈旧写入即返回 `409`。这种"悲观锁保证串行、乐观锁保证版本"的组合，既避免了超卖又防止了丢失更新。

数据库层，多条迁移固化了关键不变量：`20261001131000_unique_effective_vehicle_listing` 为同一车辆的有效车源集合建立部分唯一索引；`20261001151000_viewing_appointment_idempotency` 支撑预约幂等；`20261002090000_mall_application_mandate_link` 落实 `applicationId` 唯一外键。契约测试（`mall.contract.test.ts`、`mall-leads.contract.test.ts`、`mall-viewing-slots.contract.test.ts`、`mall-reception.contract.test.ts`、`ops-mall.contract.test.ts` 等）以真实数据库验证并发提交仅一笔成功、直接重复写入被拒、职责分离被强制等场景，测试策略参见 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)。

数据迁移与回填保持保守原则：`docs/modules/mall/数据迁移核验报告.md` 明确回填白名单为空，缺失引用进入人工复核而非自动按名称/电话/VIN 绑定，审计工具以只读事务运行、不披露身份原值。该模块的完整演进（含卖车图片上传 V0.62、寄售授权复核 V0.56/V0.58、销售买方不变量 V0.59 等）记录于 `docs/modules/mall/CHANGELOG.md`。

Sources: [admin-mall.ts](backend/src/routes/admin-mall.ts#L288-L322), [mall.ts](backend/src/routes/v1/mall.ts#L100-L124), [数据迁移核验报告.md](docs/modules/mall/数据迁移核验报告.md#L1-L24), [CHANGELOG.md](docs/modules/mall/CHANGELOG.md#L11-L72)

## 延伸阅读

理解商城与寄售后，建议按业务依赖继续阅读：资金侧的 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan) 与 [分润与结算体系](12-fen-run-yu-jie-suan-ti-xi) 解释销售订单收款与佣金结算如何触发；[车辆主数据与租赁计价](13-che-liang-zhu-shu-ju-yu-zu-ren-ji-jie) 解释车源背后的车辆档案从何而来；[媒体资产与 OSS 存储](17-mei-ti-zi-chan-yu-oss-cun-chu) 解释卖车图片、授权凭证、付款凭证的受控上传链路；[电子合同与电子签](18-dian-zi-he-tong-yu-dian-zi-qian) 解释寄售授权中的电子合同来源；[统一接待与咨询会话](14-tong-jie-dai-yu-zi-xun-hui-hua) 解释销售线索如何接入客服会话。前端实现可参考 [PC 管理端前端架构](20-pc-guan-li-duan-qian-duan-jia-gou)、[小程序端前端架构](21-xiao-cheng-xu-duan-qian-duan-jia-gou) 与 [移动管理端现场履约](22-yi-dong-guan-li-duan-xian-chang-lu-yue)。