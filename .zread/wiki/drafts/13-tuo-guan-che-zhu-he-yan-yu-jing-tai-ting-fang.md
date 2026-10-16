本页只覆盖房车托管购买申请、自有车托管申请与现场核验、托管车辆绑定和收入、静态停放套餐/申请/支付/续费/现场托管四条链路的实现边界。相关租车履约、电子合同签署、财务结算内容由其他页面承载，不在本页展开。

## 业务定位与边界

这一业务域共用 `hosting` 这个模块前缀，但内部实际上由两类互相独立的主流程组成。一类是“送车进入平台运营”，包括用户提交托管购车申请、车主提交自有车托管申请、后台审核、现场核验、建立车辆绑定和收入台账；另一类是“只停不运营的静态托管”，从静态停放套餐购买开始，经过申请、审核、支付、派员、验车入场、在库记录和续费。后端将这两类流程都挂在 `/v1/hosting/**` 路由下，并用 `HostingOwnerCarApplication`、`HostingVehicleBinding`、`StaticParkingApplication` 等独立模型保存状态，避免把车辆运营归属和停车托管状态耦合在同一张表中。

用户端唯一的入口文件是 [hosting.ts](backend/src/routes/v1/hosting.ts#L1-L30)，它同时承载托管购车、自有车申请、托管收入、提现和静态停放申请/支付/续费接口。后台端则拆成 [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L1-L200) 与 [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L1-L50)，前者做托管绑定、收入台账、静态停放审核和套餐配置，后者负责门店能力、派员、现场媒体、入场、记录与事件处理。也就是说，文档里的“托管”不是单一个功能，而是“车辆委托运营”和“静态停放托管”两个高内聚流程的共同命名空间。

Sources: [hosting.ts](backend/src/routes/v1/hosting.ts#L1-L30), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L1-L200), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L1-L50)

## 三种申请入口与状态机

```mermaid
flowchart LR
    A[用户端] --> B[托管购车申请]
    A --> C[自有车托管申请]
    A --> D[静态停放申请]
    B --> E[后台审核 pending -> approved/rejected]
    C --> F[后台审核 pending -> verify_pending/rejected]
    F --> G[自动创建 hosting_verify 履约任务]
    G --> H[现场核验 verified/onboarded]
    D --> I[后台审核 PENDING_REVIEW -> APPROVED/REJECTED]
    I --> J[渠道/余额支付]
    J --> K[派员验车入场 ACTIVE]
```

托管购车申请以 `HostingVehicleModel` 为目标，用户可以走“购新车”或“车型预约”两个来源提交，后台只能一次从 `pending` 审核到 `approved` 或 `rejected`。[hosting-service.ts](backend/src/services/hosting-service.ts#L395-L490) 在创建申请时校验账号和上架车型，审核时写入 `reviewedAt`、审核人、备注和最终状态，不接受重复审核。

自有车托管申请则更强调媒体完整性和审核后的履约承接。创建申请必须提交驾驶证资产、2 至 9 张车辆照片，以及对应两个私有 OSS 上传会话，申请记录以 `mediaOperationKey` 做幂等键，并异步把草稿媒体晋升为申请私有资产。[hosting-service.ts](backend/src/services/hosting-service.ts#L399-L496) 中，只有媒体晋升完成且 `mediaStatus === 'ready'` 的申请才允许审核通过；审核通过后不是直接完成，而是把状态改为 `verify_pending`，同时自动创建 `hosting_verify` 履约任务。

静态停放申请则直接绑定一个 `StaticParkingPlan`，按套餐的场地类型、车型和月数冻结 `totalFee`，申请时只登记车主、联系人和车辆名称，门店能力由 `Store.staticParkingOutdoor/staticParkingIndoor` 布尔字段决定，未绑定车主账号与车辆库记录。后续交付、审核、派员和入场再逐步补齐信息。

Sources: [hosting-service.ts](backend/src/services/hosting-service.ts#L395-L496), [hosting-owner-car-applications.ts](backend/src/routes/hosting-owner-car-applications.ts#L39-L164), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L96-L137), [hosting.ts](backend/src/routes/v1/hosting.ts#L100-L135)

## 自有车核验的车辆候选规则

自有车申请通过后，系统不会要求现场人员猜测应该核验哪辆车，而是通过任务接口给出严格限定的候选集。实现位于 [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L128-L168)：候选车辆必须属于申请门店、未退役、已有车牌，且 `businessForms` 包含 `hosting`；同时排除已经被其他车主有效绑定的车辆，避免一个帐号核验、另一个车主收钱的数据错配。

移动管理端在任务打开期间调用 `/v1/tasks/:id/hosting-vehicles` 获取候选，接口会再次校验当前执行人就是任务指派人、任务类型是 `hosting_verify` 且任务尚未完成。[fulfillment.ts](backend/src/routes/fulfillment.ts#L1147-L1176) 只返回车辆 ID、名称、品牌、车型、车牌、状态、门店和门店名，不返回 VIN 或其他车辆敏感字段。这与近期 VIN 收口一致：自有车核验的关联键是车辆库 `vehicleId`，车牌仅用于现场核对车辆一致。

Sources: [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L128-L168), [fulfillment.ts](backend/src/routes/fulfillment.ts#L1147-L1176)

## 车辆核验完成的资产固化

```mermaid
sequenceDiagram
    participant M as 移动管理员
    participant F as 履约服务
    participant V as Vehicle 车辆库
    participant B as HostingVehicleBinding
    participant A as HostingOwnerCarApplication

    M->>F: 提交完成状态 + vehicleId + 车牌 + 合同/签名/资料
    F->>F: 校验任务状态与归属
    F->>V: 锁车辆并核对门店、车牌、业务形态、退役状态
    F->>B: 处理其他有效绑定冲突
    F->>V: 更新车主、来源、保险/年检/保养资料
    F->>B: upsert active 托管绑定
    F->>A: 写入 verified/onboarded 快照
    F->>F: 关联合同与签名私有资产
    F-->>M: 返回完成后的任务快照
```

完成 `hosting_verify` 是少有的、在履约任务完成时直接修改车辆主数据和业务归属的节点。`syncHostingAssetIntake` 先对车辆行加锁并逐项校验：车辆不能属于其他门店、车牌必须与核验提交一致、不能退役、`businessForms` 必须已勾选 `hosting`，且该车不能存在另外一位车主的 active 绑定。[fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L496-L634) 随后把 `assetOwner`、`sourceType` 和保险/年检/保养字段回写到车辆库，并 upsert `HostingVehicleBinding`，最后把申请状态推进到 `verified`、`assetStatus=onboarded`，同时把合同号、合同资产、签名资产、分润比例和上车时间写入 `assetSnapshot`。

这里的合同不要求来自外部电子合同库，现场核验可以直接提交合同文件资产与签名资产编号作为完成证据；合同时间需要满足开始日期早于结束日期。车辆绑定表 `HostingVehicleBinding` 承担后续收入归属和运营关系的持久化，`accountId_vehicleId` 组合唯一，`status` 用 `active/paused/terminated/pending` 表达绑定生命周期。[schema.prisma](backend/prisma/schema.prisma#L1354-L1384)

Sources: [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L496-L634), [schema.prisma](backend/prisma/schema.prisma#L1354-L1384)

## 静态停放套餐与支付续费

静态停放套餐已经收敛为“整价套餐”，不再用月价、倍率或折扣计算。`StaticParkingPlan` 只保留统一的 `packageFee` 正整数分，并声明 `parkingType + vehicleType + months` 组合唯一，避免同一场地车型周期出现两个可售价格。用户端套餐列表只返回 `active=true` 且 `packageFee > 0` 的套餐；后台新增或更新时，禁止修改已有套餐的场地、车型和周期，只能调整价格或上下架。[schema.prisma](backend/prisma/schema.prisma#L3990-L4005), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L764-L785)

支付链路分余额和渠道两类。余额支付在事务内校验申请归属、审核状态和未支付状态后直接扣款；微信/支付宝通过统一业务支付单创建，申请必须处于 `APPROVED` 且未支付。续费接口要求用户在弹窗确认当前上架整价并提交正整数分 `confirmedAmount`，后端在冻结金额、创建支付单或余额扣款前比对当前套餐价，金额过期返回 409，幂等键重放也必须和原冻结金额一致。静态停放变更记录明确说明，历史成交金额和续费金额不回写，旧客户端不传确认金额会被 400 拒绝。

入场时，`endAt` 不是简单按申请月数加月，而是把已支付续费按购买顺序追加到首次月份列表中，再通过 `addStaticParkingPeriods` 逐笔加月，支持闰年月底等边界。[hosting.ts](backend/src/routes/v1/hosting.ts#L186-L260), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L183-L197)

Sources: [schema.prisma](backend/prisma/schema.prisma#L3990-L4005), [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L764-L785), [hosting.ts](backend/src/routes/v1/hosting.ts#L186-L260), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L183-L197)

## 静态停放现场托管闭环

静态停放的现场环节由 [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L140-L231) 独立实现，和租车履约任务不共享同一套任务状态机。工作台按当前移动管理员的账号与门店范围拉取申请，只允许 pc_admin 或 mobile_admin 进入；pc_admin 还需要 `hosting.operations.manage` 权限，并可能被数据范围限制到单店。

现场操作的核心顺序是：完善交付信息、审核、派员、上传私有 OSS 媒体、验车入场、记录保养或事件、事件更新。入场接口用条件更新把 `APPROVED + PAID + storeId + assigneeId` 一次性抢占为 `ACTIVE`，随后从车辆库校验所选车辆的门店和车牌是否一致，再把 `static_hosting` 追加到车辆 `businessForms`，创建 `StaticParkingVehicle` 与第一条 `intake/inspection` 记录。现场照片、视频必须由当前人员上传到本次托管记录，`resolveMedia` 和 OSS key 匹配共同阻止跨任务或本地路径附件混入证据。

在库管理分维护类与事件类记录：维护记录默认 `completed`，事件记录进入 `open -> processing -> resolved`，所有更新都以追加 `StaticParkingRecordUpdate` 的方式保留操作者、时间、描述和媒体，不允许直接改写历史现场记录。这样静态停放证据链与自有车核验完成证据一样，都遵守“媒体先上传、业务再落地、引用不可漂浮”的原则。

Sources: [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L140-L231), [schema.prisma](backend/prisma/schema.prisma#L4084-L4129)

## 托管收入与绑定后台

托管车辆一旦完成绑定，后台就以 `HostingVehicleBinding` 为起点提供运营视图：列表筛选、状态变更、合同信息、保险、保养、分润比例，以及收入和风险台账。收入展示来自订单和收入台账服务，而不是直接从静态停放申请统计，避免把“停车托管”混入“车辆运营收益”。

`HostingIncomeOrder` 类型把有效订单的取还时间、金额、订单状态和车辆一起纳入视图；风险清单向前看 30 天，用绑定上的保险、年检和保养时间推导 warning/danger 级别，帮助后台在车辆实际故障前处理到期项。[hosting-operations.ts](backend/src/routes/hosting-operations.ts#L1-L120), [hosting-income-service.ts](backend/src/services/hosting-income-service.ts#L1-L80)。收入明细按账号、车辆和日期范围过滤，移动端/用户在 [hosting.ts](backend/src/routes/v1/hosting.ts#L140-L180) 下还可以查询车辆收入地图、预约占用区间和提现请求；提现走通用钱包通道，不在托管表内重复记账。

Sources: [hosting-operations.ts](backend/src/routes/hosting-operations.ts#L1-L120), [hosting-income-service.ts](backend/src/services/hosting-income-service.ts#L1-L80), [hosting.ts](backend/src/routes/v1/hosting.ts#L140-L180)

## 校验、审计与故障定位

这条业务域的写路径普遍采用“事务内条件更新 + 行锁 + 唯一约束”的组合，防止并发重复入场、重复绑定或重复支付。例如托管申请用 `mediaOperationKey` 唯一键做幂等，核验完成用车辆行锁和 active 绑定冲突检查，静态停放入场用 `updateMany` 条件抢占，支付单用幂等键对账。后台写操作会写入 `AdminAuditLog`，静态停放字段记录到 `static_parking.*`，核验完成则记录 `fulfillment.task.status.update`，两种审计入口都保留操作者、操作源和前后快照。

故障时应先区分流程入口：自有车核验问题看 `FulfillmentTask` 的 `status/completedAt/assetIntake` 和 `HostingOwnerCarApplication.assetSnapshot`；静态停放问题看 `StaticParkingApplication.status/paymentStatus/startAt/endAt` 与 `StaticParkingVehicle.status/checkedInAt`。如果出现“车辆已入场但找不到绑定”，优先检查是否走错业务形态；如果出现“已完成核验但合同资产缺失”，应检查 `HostingOwnerCarApplication.licenseAssetId/photoAssetIds` 与 `assetSnapshot.contractFileAssetId/signatureAssetId` 是否在同一演示图片会话中完成晋升。

Sources: [hosting-service.ts](backend/src/services/hosting-service.ts#L498-L562), [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L496-L634), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L40-L50), [fulfillment.ts](backend/src/routes/fulfillment.ts#L720-L837)

## 当前契约风险

自有车托管与静态停放都在 2026-10-14 的变更中完成 VIN 收口：托管核验不再接受或展示 VIN，静态停放入场接口也从 VIN 改为 `vehicleId`。提交给履约服务的 JSON 会经过 `assertVinFreeJson` 递归拦截，任何名为 `vin` 或 `vehicle_vin` 的字段都会直接返回 400；这意味着历史接口文档和旧客户端如果仍提交 VIN，会被视为不兼容而非兼容降级。

静态停放整价套餐 migration 已按两条保留库的完成状态记录在案，但移动端续费仍依赖小程序显式确认价格。后续如果要调整套餐规则，必须先过契约决议，不能只改价格公式；而自有车核验若要开放非车辆库车辆入场，则必须同时改写车辆入库、履约核验、合同标识和绑定归属四个契约，否则会出现“核验成功但无法绑定运营”的半成品状态。