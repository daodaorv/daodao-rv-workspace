本页解析叨叨房车平台中"托管"与"静态停放"两类车辆资产运营模式的完整实现。**托管（Hosting）** 指车主将车辆交由平台进行出租运营并按比例分享收益，平台侧以 `HostingVehicleModel`（托管车型）、`HostingPurchaseApplication`（购车托管申请）、`HostingOwnerCarApplication`（车主带车托管申请）、`HostingVehicleBinding`（托管车辆绑定与合同台账）等模型承载；**静态停放（Static Parking）** 则指"只停不运营"的纯保管服务，以 `StaticParkingPlan`（停放套餐）、`StaticParkingApplication`（停放申请）、`StaticParkingVehicle`（入场车辆）与 `StaticParkingRecord`（维护与事件记录）为核心。

两者共享"线上申请 → 审核 → 支付 → 线下交付/验车 → 持续台账"的业务骨架，但在资产归属、收益核算与现场履约上存在本质差异。本页聚焦这两条业务域的**数据模型、服务状态机、接口命名空间与现场履约契约**，不涉及支付网关实现细节（参见 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)）与合同签署底层机制（参见 [电子合同与电子签](18-dian-zi-he-tong-yu-dian-zi-qian)）。

## 业务域划分与整体架构

托管与静态停放被统一注册在 `/v1/hosting/*` 命名空间之下，但通过不同的前缀区分业务语义。后端在应用组装阶段将三类静态停放路由分别挂载到不同权限域：**公开域 `registerPublicStaticParkingCustody`**（随 `/api` 前缀注册）、**PC 管理域 `registerAdminStaticParkingCustody`**（挂载于 `/api/admin`）、**现场域 `registerStaffStaticParkingCustody`**（挂载于 `/api/ops`）。这种"同一业务、三套挂载"的设计使公开查询、后台治理、现场履约各自拥有独立的鉴权与错误处理边界。

```mermaid
graph TD
    subgraph 小程序端["小程序端 (customer)"]
        A1["/v1/hosting/*<br/>托管/停放申请与查询"]
    end
    subgraph PC管理端["PC 管理端 (pc_admin)"]
        A2["/admin/v1/hosting/*<br/>治理、审核、台账"]
    end
    subgraph 移动管理端["移动管理端 (mobile_admin)"]
        A3["/ops/v1/hosting/static-parking/*<br/>验车入场、维护记录"]
    end

    A1 --> S1["hosting-service.ts<br/>hosting-income-service.ts"]
    A2 --> S2["hosting-operations.ts<br/>static-parking-custody.ts(admin)"]
    A3 --> S3["static-parking-custody.ts(staff)"]

    S1 --> DB[(Prisma / PostgreSQL)]
    S2 --> DB
    S3 --> DB
    DB --> M1["Hosting* 模型族"]
    DB --> M2["StaticParking* 模型族"]
```

从模块归属看，托管业务的读写逻辑集中在 `backend/src/services/hosting-service.ts` 与 `hosting-income-service.ts`，后台治理集中在 `backend/src/routes/hosting-operations.ts`；静态停放的现场履约逻辑则集中在 `backend/src/routes/static-parking-custody.ts`。二者共享 `Store` 的门店能力开关、`Vehicle` 车辆库与 `FileAsset` 媒体资产体系。

Sources: [app.ts](backend/src/app.ts#L60-L64), [app.ts](backend/src/app.ts#L201-L270), [hosting-service.ts](backend/src/services/hosting-service.ts#L1-L25)

## 托管业务的数据模型与三种接入路径

托管域存在三条互相独立的"车主接入路径"，分别对应不同的业务意图：**购车托管**（车主购买平台车型后进入托管运营）、**带车托管**（车主使用自有车辆申请）以及**车型预约**（先预约后转化）。这些路径共享 `HostingVehicleBinding` 作为"车辆已正式进入托管运营"的台账锚点。

`HostingVehicleModel` 承载托管车型的商品化信息，包含 `price`（指导价，分为单位）、`minMonthlyIncome`（最低月收益）、`profitShare`（分成比例）、`estimatedYearlyIncome`（预估年收益）以及 `subsidyPolicy`/`insurance` 等运营承诺字段，经 `toHostingModelSummaryPayload` 与 `toHostingModelDetailPayload` 转换为前端载荷。`toHostingPurchaseApplicationPayload` 则将申请单转换为含车型快照（`modelName`、`modelBrand`、`modelImage`）的展示结构，避免申请人查看历史单据时因车型下架而丢失信息。

带车托管申请 `HostingOwnerCarApplication` 采用"先提交资料、后补录入场资产"的两阶段模型。初期仅要求 `ownerName`、`phone`、`cityId`、`storeId` 与证照/照片资产，后续通过 `20260509150000_hosting_asset_intake` 迁移补充了 `assetStatus`、`vin`、`vehicleId`、`bindingId`、`contractNo`、`signatureAssetUrl` 与 `assetSnapshot` 字段，使申请单能够从"资料审核"平滑过渡到"资产已入库、合同已归档"的终态。

| 接入路径 | 核心模型 | 触发接口 | 终态锚点 |
| --- | --- | --- | --- |
| 购车托管 | `HostingPurchaseApplication` + `HostingVehicleModel` | `new_car_apply` / `model_booking` | `HostingVehicleBinding` |
| 带车托管 | `HostingOwnerCarApplication` | 提交证照与车辆照片 | `HostingVehicleBinding` + `Vehicle` |
| 车型预约 | `HostingPurchaseApplication`（source=`model_booking`） | 车型详情页预约 | 转化后进入购车托管 |

Sources: [hosting-service.ts](backend/src/services/hosting-service.ts#L139-L200), [20260419135022_p2_hosting_purchase_mvp/migration.sql](backend/prisma/migrations/20260419135022_p2_hosting_purchase_mvp/migration.sql#L1-L77), [20260421083824_p2_hosting_owner_car_mvp/migration.sql](backend/prisma/migrations/20260421083824_p2_hosting_owner_car_mvp/migration.sql#L1-L48), [20260509150000_hosting_asset_intake/migration.sql](backend/prisma/migrations/20260509150000_hosting_asset_intake/migration.sql#L1-L58)

## 托管车辆绑定台账与合同治理

`HostingVehicleBinding` 是托管运营的"事实源"，它把 `Account`（车主）、`Vehicle`（车辆库记录）与运营元数据绑定在一起。该模型在 `20260505230000_admin_hosting_operations_ledger` 迁移中扩展出完整的合同字段族：`contractNo`、`contractStatus`、`contractSignedAt`、`contractStartDate`、`contractEndDate`、`contractFileUrl` 与 `revenueSharePercent`，后端据此建立 `contractStatus_createdAt` 复合索引以支撑按合同状态筛选。

后台治理接口 `hosting-operations.ts` 提供了绑定的完整生命周期管理：`/v1/hosting/vehicle-bindings` 的创建与 `/v1/hosting/vehicle-bindings/:id` 的 `PATCH` 更新均要求 `pc_admin` 身份，并在事务内写入 `writeHostingBindingAudit` 审计记录（携带 `before`/`after` 快照与 `reason`）。`bindingBodySchema` 通过 `bindingStatusSchema`（`active`/`paused`/`terminated`/`pending`）与 `contractStatusSchema`（`active`/`draft`/`paused`/`terminated`/`expired`）对状态值做了严格枚举约束，并在 `validateBindingRefs` 中校验车主与车辆引用的一致性。

`hosting-operations.ts` 还实现了**资产风险巡检**逻辑。`collectAssetRiskRecords` 根据绑定记录生成风险条目：合同编号、合同文件或签名资产任一缺失即产生 `contract_missing`（warning 级）风险；`contractEndDate` 已过期产生 `contract_expired`（danger 级）风险，临近（`HOSTING_ASSET_RISK_LOOKAHEAD_DAYS` = 30 天内）则产生到期预警。这使平台能在合同失效前主动介入，避免无合同托管的法律风险。

Sources: [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L32-L53), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L291-L319), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L442-L487), [20260505230000_admin_hosting_operations_ledger/migration.sql](backend/prisma/migrations/20260505230000_admin_hosting_operations_ledger/migration.sql#L1-L13)

## 托管收益核算与结算口径

托管收益并非独立账本，而是**从订单流水实时聚合**而得。`hosting-income-service.ts` 与 `hosting-operations.ts` 定义了一致的口径常量：`EXCLUDED_HOSTING_INCOME_ORDER_STATUSES`（`pending_payment`、`cancelled`、`deleted`）被排除在收益统计之外，`OPEN_LOCKABLE_ORDER_STATUSES`（`pending`、`paid`、`confirmed`、`ready`、`in_use`）被视为"待结算"开放订单。

收益指标由 `buildIncomeMetrics` 计算，输出 `totalIncome`（累计实收）、`todayPending`（今日在租订单金额）、`monthEstimate`（本月取车订单金额）三个维度，并同时按 `vehicleId` 维度聚合，供车主端"我的托管车辆"卡片展示。`isTodayPendingOrder` 以 `pickupTime <= 今日结束` 且 `returnTime >= 今日开始` 判定订单是否落在当天，`isCurrentMonth` 则按 `pickupTime` 判定本月口径。

后台 `/v1/hosting/income-ledger` 接口支持按 `accountId`、`vehicleId`、`startDate`、`endDate` 过滤，返回 `summary`（汇总）、`incomeRecords`（逐单明细，含 `orderAmount`、`amount`、`period`、`settleDate`、`statusText`）与分页信息。车主端 `/v1/hosting/income` 与 `/v1/hosting/vehicles` 则复用 `getHostingIncomeSummary` 与 `getHostingVehicleIncomeMap`，将同一套聚合逻辑暴露给 C 端；`toHostingVehicleSummaryPayload` 还会结合 `hasActiveReservation` 将车辆状态覆盖为"使用中"。

| 指标 | 计算口径 | 数据来源 |
| --- | --- | --- |
| `totalIncome` | 所有非排除状态订单 `actualAmount` 之和 | `Order.actualAmount` |
| `todayPending` | 取还车区间覆盖当日的开放订单金额 | `Order.pickupTime`/`returnTime`/`status` |
| `monthEstimate` | `pickupTime` 落在本月的订单金额 | `Order.pickupTime` |
| 车辆状态覆盖 | 存在开放订单则显示"使用中" | `Order` 与 `HostingVehicleBinding` 联查 |

Sources: [hosting-income-service.ts](backend/src/services/hosting-income-service.ts#L16-L17), [hosting-income-service.ts](backend/src/services/hosting-income-service.ts#L92-L173), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L11-L14), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L209-L257), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L970-L1027)

## 静态停放的产品模型：套餐与场地能力

静态停放的商业载体是 `StaticParkingPlan`。该模型最初仅有 `code`、`name`、`monthlyFee`、`benefits` 等字段，在 `20260914040000_static_parking_packages` 迁移中扩展为按 **场地类型 × 车型 × 周期** 三维组合的套餐：新增 `parkingType`（`indoor`/`outdoor`）、`vehicleType`、`months`（限定 `1`/`3`/`12`）与 `packageFee`，并以 CHECK 约束 `StaticParkingPlan_package_valid` 强制合法组合。随后 `20260927060000_static_parking_pricing_formula` 又引入 `baseMonthlyFee`、`vehicleMultiplierBps`、`periodDiscountBps` 三个定价因子（均以万分比 BPS 表示），使套餐价格可由基础价、车型系数与周期折扣公式化推导。

场地能力开关落在 `Store` 模型上：迁移为门店添加 `staticParkingOutdoor` 与 `staticParkingIndoor` 两个布尔位。申请与入场时系统会**双重校验**——申请接口按 `plan.parkingType` 匹配门店对应开关（`app.get('/v1/hosting/static-parking/plans')` 仅返回 `active=true` 且 `packageFee > 0` 的套餐），入场接口再次校验门店状态与场地能力，防止门店能力在流程中途变更导致数据不一致。

公开的 `/v1/hosting/static-parking/stores` 接口按 `parkingType` 与可选的城市/经纬度筛选可服务门店。当传入经纬度时，`distanceKm`（Haversine 球面距离，保留一位小数）会被计算并用于"推荐附近门店"，返回结果需同时提供 `latitude` 与 `longitude`，否则走校验拒绝路径。

Sources: [hosting.ts](backend/src/routes/v1/hosting.ts#L156-L171), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L68-L87), [20260914040000_static_parking_packages/migration.sql](backend/prisma/migrations/20260914040000_static_parking_packages/migration.sql#L1-L8), [20260914060000_static_parking_custody/migration.sql](backend/prisma/migrations/20260914060000_static_parking_custody/migration.sql#L1-L3), [20260927060000_static_parking_pricing_formula/migration.sql](backend/prisma/migrations/20260927060000_static_parking_pricing_formula/migration.sql#L1-L4)

## 静态停放申请的状态机：审核、支付、续费与退款

`StaticParkingApplication` 是静态停放的主单据，其状态由 `status`（`PENDING_REVIEW`/`APPROVED`/`REJECTED`/`ACTIVE`）与 `paymentStatus`（`UNPAID`/`PAID`）两个正交维度共同描述。申请提交后默认为 `PENDING_REVIEW` + `UNPAID`；PC 管理端审核通过转入 `APPROVED`；支付完成后方可由现场人员验车入场，入场成功转为 `ACTIVE` 并写入 `startAt`/`endAt`。

支付路径分两种模式。**余额支付**走本地事务：在 `Serializable` 隔离级别下先以条件更新（`updateMany where status='APPROVED' AND paymentStatus='UNPAID'`）抢占单据，再扣减账户余额，写入 `StaticParkingPayment` 与 `WalletTransaction`。**微信/支付宝支付**则转交 `createUnifiedBusinessPayment`（`businessType: 'static_parking'`）走渠道支付，异步回调完成扣款——显式的 `/payments/:paymentId/callback` 接口被硬编码拒绝（返回 403），防止伪造回调。

**续费**与**退款**均要求请求头携带 `idempotency-key`（长度 ≤ 120），并以 `Serializable` 事务 + `unique(idempotencyKey)` 约束保证幂等。续费的金额按 `plan.monthlyFee × months` 计算（注意此处使用月度费而非 `packageFee`），续费前要求申请已 `APPROVED` + `PAID`。退款先检查是否存在成功的渠道支付（`businessOnlinePayment`），若有则走 `createUnifiedBusinessRefundRequest` 原路退回；否则在本地核对"已支付总额 − 已退金额"以确保不超退。

```mermaid
stateDiagram-v2
    [*] --> PENDING_REVIEW: 提交(/apply)
    PENDING_REVIEW --> APPROVED: PC审核通过
    PENDING_REVIEW --> REJECTED: PC审核驳回
    APPROVED --> APPROVED: 支付成功(paymentStatus=PAID)
    APPROVED --> ACTIVE: 现场验车入场(/intake)
    ACTIVE --> ACTIVE: 续费/维护记录
    REJECTED --> [*]
```

Sources: [hosting.ts](backend/src/routes/v1/hosting.ts#L164-L266), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L155-L186), [20260914060000_static_parking_custody/migration.sql](backend/prisma/migrations/20260914060000_static_parking_custody/migration.sql#L4-L11), [20261002090000_static_parking_safety/migration.sql](backend/prisma/migrations/20261002090000_static_parking_safety/migration.sql#L1-L5)

## 现场履约：验车入场的并发安全与车辆库联动

静态停放的现场履约由 `mobile_admin` 人员在 `/api/ops/v1/hosting/static-parking/*` 下完成。**验车入场（intake）** 是最关键的事务：`static-parking-custody.ts` 通过条件更新 `updateMany({ where: { id, status: 'APPROVED', paymentStatus: 'PAID', storeId, assigneeId }, data: { status: 'ACTIVE' } })` 抢占单据，将"PC 端与移动端同时发起入场"序列化——只有一方能成功，另一方因 `count === 0` 抛出 409。这是防止同一车辆被重复入场的第一道防线。

第二道防线是数据库层的**部分唯一索引**。`20260914060000_static_parking_custody` 迁移为 `StaticParkingVehicle` 建立了两个只在 `status = 'parked'` 时生效的唯一索引：`StaticParkingVehicle_parked_vin` 与 `StaticParkingVehicle_parked_plate`，确保同一 VIN 或车牌的车辆在"在场"状态下全局唯一。入场时若违反约束，`registerCustodyRoutes` 注册的 `P2002` 错误处理器会将其统一映射为 409 与"该车辆已入场或车牌、VIN 已被占用"。

入场流程还强制与**统一车辆库**联动：系统要求 `vin` 对应的 `Vehicle` 已存在（否则报"请先在车辆库完成入库"），并校验其 `storeId`/`licensePlate` 与交付资料一致，随后把车辆 `businessForms` 追加 `'static_hosting'` 标记。入场完成后计算 `startAt`/`endAt`——`endAt` 由 `startAt` 加 `a.months` 月得出，并对月末做钳制（`Math.min(day, lastDay)`），避免 1 月 31 日 + 1 月导致日期溢出。整个入场过程**不会创建出租用途的车辆**，与托管运营严格隔离。

| 防线 | 机制 | 失败表现 |
| --- | --- | --- |
| 应用层 | 条件更新抢占单据（校验 status/paymentStatus/storeId/assigneeId） | 409「需审核通过并支付后才能验车入场，或任务已变更」 |
| 数据库层 | 部分唯一索引（`WHERE status='parked'`） | P2002 → 409「该车辆已入场或车牌、VIN已被占用」 |
| 业务层 | 车辆库门店/车牌一致性校验 | 409「车辆库中的门店或车牌与交付资料不一致」 |

Sources: [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L155-L186), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L222-L233), [20260914060000_static_parking_custody/migration.sql](backend/prisma/migrations/20260914060000_static_parking_custody/migration.sql#L4-L23), [static-parking-custody.contract.test.ts](backend/tests/static-parking-custody.contract.test.ts#L83-L105)

## 维护记录、事件处理与私有媒体证据链

`StaticParkingRecord` 记录入場后的一切服务动作，分为 `maintenance`（日常维护）与 `incident`（特殊事件）两类 `kind`，配合 `category`（`cleaning`/`battery`/`utilities`/`inspection`/`repair`/`damage`/`accident`/`weather`/`theft`/`other`）细分。维护记录直接以 `status='completed'` 落库；事件记录则以 `status='open'` 开启，通过 `StaticParkingRecordUpdate` 追加"处理中/已解决"的处理历史，形成不可篡改的时间线（`updates` 按 `createdAt` 升序返回）。

记录接口对时间与状态做了严格约束：新记录要求车辆处于 `parked` 状态，且 `occurredAt` 必须晚于 `checkedInAt` 且不晚于当前时刻；事件更新只允许作用于 `kind='incident'` 且状态处于 `open`/`processing` 的记录，防止对已解决事件重复操作。

**媒体证据链**是现场履约的核心安全设计。所有附件通过 `resolveMedia` 校验三个条件后方可使用：`kind` 必须为 `static-parking-${applicationId}`、`uploadedBy` 必须为当前人员、`storageProvider` 必须为 `oss` 且 `objectKey` 非空。这确保一条记录只能引用"本次托管、本次上传、已进入 OSS"的资产。媒体以 `FileAssetReference` 建立引用（`visibility: 'private'`），读取时通过 `/:id/media/:assetId` 接口从 OSS 流式返回，并附加 `Cache-Control: private, no-store` 与 `X-Content-Type-Options: nosniff` 响应头。车主可通过公开接口 `/v1/hosting/static-parking/vehicles/:id/records` 查看自己车辆的完整时间线，但现场人员无权限访问该公开接口。

Sources: [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L38-L66), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L138-L219), [static-parking-custody.contract.test.ts](backend/tests/static-parking-custody.contract.test.ts#L106-L123)

## 多端权限边界与数据范围收敛

静态停放的现场操作权限由 `parkingStaffScope` 统一收敛，区分两种身份：`pc_admin` 需通过 `ensureAdminActionPermission(app, request, 'hosting.operations.manage')` 校验并受 `getAdminDataScope` 数据范围限制（门店级账号只能看到本门店单据）；`mobile_admin` 则仅能访问"指派给自己（`assigneeId`）且属于自己门店（`adminStoreId`）"的单据。任何不属于范围的访问都会得到 404（而非 403），避免泄露单据存在性。

交付过程中的门店绑定由 PC 端 `/admin/v1/hosting/static-parking/:id/assign` 完成：指派前要求申请已 `APPROVED` 且已完善交付门店，被指派人员必须为 `mobile_admin` 且门店匹配。门店场地能力配置接口 `/admin/v1/hosting/static-parking/stores/:id` 允许 PC 管理员开关某门店的室内/露天停放能力，且门店级账号不能配置其他门店。所有写操作均通过 `audit` 写入 `adminAuditLog`（`module: 'hosting'`，`action: 'static_parking.${action}'`），以保证运营行为可追溯。

| 角色 | 挂载前缀 | 访问范围 | 典型操作 |
| --- | --- | --- | --- |
| 车主 (`customer`) | `/api/v1` | 仅本人单据 | 申请、支付、续费、退款、查看记录 |
| PC 管理员 (`pc_admin`) | `/api/admin` | 全量或门店范围 | 审核、指派、门店能力配置、异常处理 |
| 现场人员 (`mobile_admin`) | `/api/ops` | 指派给自己且本门店 | 验车入场、维护/事件记录、媒体上传 |

Sources: [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L16-L36), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L90-L130), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L120-L124)

## 前端实现与端到端消费路径

小程序端在 `hosting-sub` 分包中实现完整消费闭环：`static-parking/index.vue` 以"场地类型 → 车型 → 套餐周期"三级联动选择套餐（`matches` 计算属性按 `parkingType`/`vehicleType`/`months` 三重过滤），支持 `uni.getLocation` 定位后调用门店推荐接口按距离排序，并展示申请列表与"余额支付"入口；`static-parking/records.vue` 则展示车辆的维护与事件时间线。托管主线页面位于 `hosting-sub/vehicle-list`、`vehicle-detail`、`income`、`model-list`、`model-detail`、`old-car`、`new-car` 等。

移动管理端 `mobile-admin/pages/hosting/static-parking.vue` 面向现场人员，通过 `/ops/v1/hosting/static-parking/workbench` 拉取指派任务，支持 `intake`（验车入场）、`records`（维护/事件记录）、`resolve`（事件处理）三种模式，并借助 `static-parking-media.mjs` 处理媒体上传与私有预览。PC 管理端 `admin-console` 在 `modules/hosting` 下提供 `HostingOperationsPage`、`HostingOwnerCarReviewPage`、`HostingPurchaseReviewPage` 三个治理页面，以及 `StaticParkingConsole`、`StaticParkingPackages` 两个静态停放管理页面，API 客户端分别位于 `api/hosting.ts` 与 `api/static-parking.ts`。

三端通过统一的契约测试保障一致性：`static-parking.contract.test.ts` 验证申请与财务/审核证据的事务原子性，`static-parking-custody.contract.test.ts` 覆盖门店推荐、指派、验车入场、并发防护与媒体证据链，`static-parking-packages.contract.test.ts` 与 `static-parking-custody.contract.test.ts` 共同构成静态停放的端到端契约基线（详参 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)）。

```mermaid
graph LR
    subgraph 小程序
        M1["套餐选择+定位推荐"] --> M2["提交申请"]
        M2 --> M3["余额/渠道支付"]
        M3 --> M4["查看维护记录"]
    end
    subgraph PC管理端
        P1["审核申请"] --> P2["指派现场人员"]
        P3["门店场地能力配置"]
        P4["托管台账与收益/风险"]
    end
    subgraph 移动管理端
        W1["验车入场"] --> W2["维护/事件记录"]
        W2 --> W3["媒体证据上传"]
    end
    M2 -.-> P1
    M3 -.-> W1
    P2 -.-> W1
```

Sources: [miniprogram/pages/hosting-sub/static-parking/index.vue](miniprogram/pages/hosting-sub/static-parking/index.vue#L1-L70), [mobile-admin/pages/hosting/static-parking.vue](mobile-admin/pages/hosting/static-parking.vue#L1-L70), [admin-console/src/api/static-parking.ts](admin-console/src/api/static-parking.ts#L1-L17), [admin-console/src/api/hosting.ts](admin-console/src/api/hosting.ts#L1-L58), [static-parking.contract.test.ts](backend/tests/static-parking.contract.test.ts#L1-L39), [static-parking-custody.contract.test.ts](backend/tests/static-parking-custody.contract.test.ts#L1-L129)

## 演进脉络与设计要点回顾

从迁移历史可以清晰看出两条业务域的设计演进。静态停放经历了"基础模型（`20260914023734`）→ 套餐化（`20260914040000`）→ 现场托管扩展（`20260914060000`）→ 公式化定价（`20260927060000`）→ 幂等安全加固（`20261002090000`）"的迭代路径，每一步都在数据层留下明确的结构约束（CHECK、部分唯一索引、幂等键唯一索引）。托管域则通过"购车托管 MVP → 带车托管 MVP → 审核任务 → 治理台账 → 资产入场"逐步补齐合同与资产治理能力，且 `remove_hosting_self_use`、`remove_crowdfunding_self_use` 等迁移表明平台曾收敛掉"自用"这一早期形态。

贯穿始终的三条设计主线是：**状态机正交化**（`status` × `paymentStatus` 双维度）、**并发安全的双重保障**（应用层条件更新 + 数据库层唯一约束）、**证据链的私有化与归属校验**（媒体必须属于本次托管、本次上传者、且已入 OSS）。理解这三点，即可把握托管与静态停放领域在正确性与安全性上的核心取舍。

**延伸阅读建议**：若需了解支付与退款在渠道层的实现，请参阅 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)；若需了解托管/停放合同如何进入电子签流程，请参阅 [电子合同与电子签](18-dian-zi-he-tong-yu-dian-zi-qian)；若需了解私有媒体与 OSS 的底层存储机制，请参阅 [媒体资产与 OSS 存储](17-mei-ti-zi-chan-yu-oss-cun-chu)；若需了解车辆主数据如何被静态停放入场流程复用，请参阅 [车辆主数据与租赁计价](13-che-liang-zhu-shu-ju-yu-zu-ren-ji-jie)。