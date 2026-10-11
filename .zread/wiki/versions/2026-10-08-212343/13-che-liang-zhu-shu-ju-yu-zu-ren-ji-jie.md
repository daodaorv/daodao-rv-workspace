本页讲解「叨叨房车」平台中车辆资产的核心领域：**车辆主数据（Vehicle）**、**品牌型号资料（BrandModelProfile）**、**车辆成本（VehicleCostRecord）** 以及以车辆为中心的 **租赁计价（VehicleRentalPriceRule + 报价服务）**。整个领域的架构原则在一次性切换设计中已经定死——车辆是租赁、销售、寄售、托管、维修、调拨、订单与财务记录的唯一业务主体；品牌库只是"可复用资料模板"，车辆自身保存快照，绝不依赖品牌库实时回填。理解这条边界，是读懂后续所有接口与快照机制的前提。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1066-L1126), [2026-09-24-vehicle-master-data-pricing-design.md](docs/superpowers/specs/2026-09-24-vehicle-master-data-pricing-design.md#L1-L40)

## 领域概念模型

三张主表构成核心三角：`Vehicle`（真实车辆，业务关联主体）、`BrandModelProfile`（品牌型号资料，录入辅助）、`VehicleRentalPriceRule`（车辆级调价规则）。它们分别从"实体快照""资料模板""价格规则"三个方向收敛到"具体车辆"这一中心。

```mermaid
erDiagram
    City ||--o{ Store : "包含门店"
    Store ||--o{ Vehicle : "归属门店"
    BrandModelProfile |o--o{ Vehicle : "资料关联(可空)"
    Vehicle ||--o{ VehicleCostRecord : "成本有效期"
    Vehicle ||--o{ VehicleOperationRecord : "运营记录"
    Vehicle ||--o{ VehicleTransferRecord : "门店调拨"
    Vehicle ||--o{ VehicleLock : "库存锁定"
    Vehicle ||--o{ Order : "租赁订单"
    VehicleRentalPriceRule }o--o| City : "城市系数"
    VehicleRentalPriceRule }o--o{ Vehicle : "自定义系数(vehicleIds)"
```

`Vehicle.brandModelProfileId` 是**可空**外键，`onDelete: SetNull`——删除品牌资料不会波及实车。`VehicleRentalPriceRule` 与车辆之间没有硬外键，`custom` 类型通过 `vehicleIds: String[]` 数组软引用具体车辆；`city` 类型通过 `cityId` 关联城市。这种"软引用"设计让调价规则可以跨门店、跨城市维护，代价是由应用层负责校验车辆存在性。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1066-L1126), [schema.prisma](backend/prisma/schema.prisma#L4065-L4085), [admin-rental-pricing.ts](backend/src/routes/admin-rental-pricing.ts#L31-L34)

## 车辆主数据模型

`Vehicle` 表是领域内字段最密集的实体，可拆成四组关注点：**身份与分类**（`id`、`vehicleType`、`businessForms`、`brandModelProfileId`）、**门店与归属**（`storeId`、`sourceType`）、**规格快照**（`seats`、`beds`、`transmission`、`fuelType`、`parameters`、`features`、`dimensions`、`richContent`）、**运营与合规**（`operationCertificateNo`、`insuranceExpireAt`、`inspectionExpireAt`、`nextMaintenanceAt`、`telematics*`）。其中 `rentalBasePriceCents` 是租赁计价的唯一基础价来源。

| 模型 | 角色 | 关键约束 | 位置 |
|---|---|---|---|
| `Vehicle` | 真实车辆主数据与业务快照 | `licensePlate`/`vin`/`telematicsDeviceId` 唯一；`rentalBasePriceCents` 非空 | [schema.prisma](backend/prisma/schema.prisma#L1066-L1112) |
| `BrandModelProfile` | 品牌型号可复用资料 | `status` 默认 `active`；`brand+model` 索引 | [schema.prisma](backend/prisma/schema.prisma#L1127-L1150) |
| `VehicleCostRecord` | 车辆分业务类型成本（带有效期） | `costType` + `effectiveFrom` 复合索引 | [schema.prisma](backend/prisma/schema.prisma#L1152-L1168) |
| `VehicleMasterDataArchive` | 一次性迁移的不可变留档 | `source+sourceId` 唯一 | [schema.prisma](backend/prisma/schema.prisma#L1170-L1178) |
| `VehicleOperationRecord` | 维保/清洁/事故/年检/退役记录 | `recordType+occurredAt` 索引 | [schema.prisma](backend/prisma/schema.prisma#L1180-L1202) |
| `VehicleTransferRecord` | 门店调拨流水 | 关联 `fromStore`/`toStore` | [schema.prisma](backend/prisma/schema.prisma#L1204-L1225) |
| `VehicleRentalPriceRule` | 车辆级调价规则 | `endDate >= startDate`、`version > 0` CHECK | [schema.prisma](backend/prisma/schema.prisma#L4065-L4085) |

**业务形态（businessForms）** 是车辆参与业务的标签，与物理车型分类解耦：`rental`、`new_vehicle_sale`、`used_vehicle_sale`、`consignment_sale`、`hosting`、`static_hosting`。它决定了车辆能否进入具体业务——例如租赁报价服务会硬性检查 `businessForms` 是否包含 `rental`，否则抛 409。

Sources: [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L26), [vehicle-rental-pricing-service.ts](backend/src/services/vehicle-rental-pricing-service.ts#L19-L23), [2026-09-24-vehicle-master-data-pricing-design.md](docs/superpowers/specs/2026-09-24-vehicle-master-data-pricing-design.md#L140-L150)

## 车辆主数据管理接口

PC 管理端的车辆接口全部注册在 `registerAdminVehicleRoutes`，统一走 `/api/admin/v1/vehicles` 命名空间（命名空间规则参见 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian)）。除 `POST /v1/vehicles` 与 `GET /v1/vehicles` 外，所有针对单车的操作都先经 `ensureAdminStoreScope` 按 `vehicles.manage` 动作码校验门店/城市数据范围，再写入审计日志。

| 方法 | 路径 | 作用 | 权限边界 |
|---|---|---|---|
| GET | `/v1/vehicles` | 分页列表，支持业务形态/关键字/门店/城市/状态筛选 | 门店数据范围 |
| GET | `/v1/vehicles/:id` | 单车详情（含锁、最近订单、运营记录、调拨记录） | `vehicles.manage` |
| GET | `/v1/vehicles/inventory-calendar` | 库存日历（≤62 天，日维度状态聚合） | 门店数据范围 |
| POST | `/v1/vehicles` | 新增车辆（可关联品牌资料并继承规格） | 门店数据范围 |
| PATCH | `/v1/vehicles/:id/profile` | 更新车辆资料快照 | `vehicles.manage` |
| PATCH | `/v1/vehicles/:id/status` | 更新运营状态 | `vehicles.manage` |
| POST | `/v1/vehicles/:id/locks` | 创建人工锁定（`manual_unavailable`/`maintenance`/`reserved`） | 校验区间无重叠 |
| PATCH | `/v1/vehicles/:id/locks/:lockId/release` | 释放锁定（幂等） | `vehicles.manage` |
| POST | `/v1/vehicles/:id/operation-records` | 新增运营记录（可挂私有附件） | `vehicles.manage` |
| POST | `/v1/vehicles/:id/transfers` | 门店调拨（事务内同时改 `storeId`） | 目标门店校验 |
| POST | `/v1/vehicles/:id/retire` | 退役/下线（同时落运营记录） | `vehicles.manage` |
| POST | `/v1/vehicles/:id/assets/upload` | 车辆媒体上传（`cover/gallery/detail/video`） | 公开 OSS 目录 |
| POST | `/v1/vehicles/:id/operation-assets/upload` | 运营附件上传 | 私有 OSS 目录 |

列表序列化 `toVehicleListItem` 会把 JSON 字段安全归一化（`normalizeJsonArray`、`normalizeRichContent`），并把 `parameters`/`dimensions` 兜底为 `{}`，避免前端拿到 `null`。`sourceType` 限定在 `self_operated`/`hosting`/`agency`/`partner`，用于区分自营与托管车辆资产。

Sources: [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L29-L160), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L748-L797), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L1819-L2416)

**门店调拨**是一次典型的复合事务：`vehicleTransferRecord.create` 与 `vehicle.update({ storeId })` 在同一个 `$transaction` 数组中执行，保证流水与当前归属同步；退役则在事务内先写运营记录（`recordType: 'retire'`），再把车辆 `status` 改为 `retired`/`offline`。两者都把快照写入车辆审计日志，便于追溯。

Sources: [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L2260-L2312), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L2313-L2380)

### 车辆详情风险与车联网就绪度

单车详情不是简单的字段回显，而是派生了两组运维信号：`buildVehicleProfileRiskAlerts` 根据运营证、保险到期、年检到期、下次保养计算风险告警（未录入 = `info`，过期 = `warning`，临期 = `warning`）；`buildVehicleTelematicsReadiness` 汇总车联网设备四要素（服务商、设备号、绑定状态、真实事件）是否齐备，任一缺失即 `ready: false`。这两组信号是 PC 车辆运营工作台的数据基础。

Sources: [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L383-L447), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L449-L579)

## 品牌型号资料与规格继承

品牌型号库（`BrandModelProfile`）刻意**不参与**库存、价格、成本、订单与结算计算，它只保存可复用的展示性资料。当新增车辆时，有两种资料来源：显式传 `brandModelProfileId`，或让 `resolveBrandModel` 按品牌+型号自动匹配/沉淀。

```mermaid
flowchart TD
    A[新增车辆请求] --> B{是否传入 brandModelProfileId?}
    B -- 是 --> C[按 ID 读取资料, 校验 status=active]
    B -- 否 --> D[resolveBrandModel 规范化品牌+型号]
    D --> E{存在同名 active 资料?}
    E -- 0 条 --> F[事务内创建新 BrandModelProfile]
    E -- 1 条 --> G[返回既有资料]
    E -- 2 条以上 --> H[409 存在多个同名品牌型号]
    C --> I[校验品牌型号一致性]
    F --> J[inheritVehicleSpecification]
    G --> J
    I --> J
    J --> K[生成车辆快照并落库]
    K --> L[审计日志 vehicles.create]
```

`resolveBrandModel` 用 PostgreSQL 事务级咨询锁 `pg_advisory_xact_lock(hashtextextended(...))` 序列化"首建"，避免并发录入产生重复资料；匹配到多条时抛 409 要求人工明确选择，绝不擅自合并。显式关联时还会做 NFKC 归一化的大小写无关比对，若车辆品牌型号与所选资料不一致，直接拒绝。

Sources: [brand-model-service.ts](backend/src/services/brand-model-service.ts#L1-L41), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L1975-L1998)

**规格继承**遵循"实车优先、缺失才继承、值原样保留"的规则：`inheritVehicleSpecification` 对 `seats`/`beds`/`fuelType`/`transmission`/`features`/`parameters`/`dimensions` 逐个判断——车辆显式传入（包括空数组、空对象、零值）则保留，未传才用资料值。这意味着车辆一旦保存即成为独立快照，**后续品牌资料修改不会回写已存在车辆**。

Sources: [vehicle-spec-schema.ts](backend/src/lib/vehicle-spec-schema.ts#L22-L30), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L1989-L1998)

### 结构化规格参数校验

车辆与品牌型号共用 `vehicleParametersSchema` 做结构化校验。数值型维度（`freshWaterL`、`batteryKWh`、`displacementL` 等）必须为非负数字；`layouts`/`equipment` 必须为字符串数组；`licenseTypes` 限定为 `C1/C2/C6/A1/A2/B1/B2`；坐便器与空调类型使用固定枚举；`berths`（铺位）要求 `name`+`lengthMm`+`widthMm` 的严格结构。这些约束保证了四端展示时规格格式化器 `formatVehicleSpecification` 能可靠输出"标签 + 数值 + 单位"的行。

Sources: [vehicle-spec-schema.ts](backend/src/lib/vehicle-spec-schema.ts#L3-L20), [vehicle-spec.ts](backend/src/lib/vehicle-spec.ts#L1-L21)

车型分类则是独立字典：`vehicleType` 使用稳定编码（`motorhome_a`…`trailer_d`），`normalizeVehicleType` 把旧中文名（如"自行式C型房车"）归一化，`getVehicleTypeLabel` 输出展示名。该文件顶部注明"自动同步自 miniprogram，请勿手工修改"，由 `npm run sync:vehicle-types` 保持四端一致。

Sources: [vehicle-types.ts](backend/src/lib/vehicle-types.ts#L1-L59)

## 租赁计价的单日叠加模型

租赁计价的**唯一基础价**是 `Vehicle.rentalBasePriceCents`（整数分）。报价由 `quoteVehicleRental` 纯函数完成，`loadVehicleRentalQuote` 负责把车辆、门店城市与生效规则装配后交给它。核心公式：

```
当日最终价 = 车辆基础价 + 城市调整 + 季节调整 + 自定义调整
租赁总价   = Σ 每个计费日的当日最终价
```

计价按"**已开始的 24 小时为一个计费周期**"计算，`count = Math.ceil((return - pickup) / 86400000)`——不足整天也按一整段计费。每个计费日以其**在中国时区（UTC+8）的起始日期**作为计价日，这正是跨越"季节边界"时能逐日取不同规则的关键。

Sources: [vehicle-rental-pricing-service.ts](backend/src/services/vehicle-rental-pricing-service.ts#L19-L63), [vehicle-rental-pricing.test.ts](backend/tests/vehicle-rental-pricing.test.ts#L1-L20)

```mermaid
flowchart TD
    A[loadVehicleRentalQuote] --> B{车辆存在? businessForms 含 rental?}
    B -- 否 --> E1[404 车辆不存在 / 409 未开放租赁运营]
    B -- 是 --> C{rentalBasePriceCents 非空?}
    C -- 否 --> E2[409 请先维护基础租赁价]
    C -- 是 --> D[加载 active 且 cityId 为空或匹配门店城市的规则]
    D --> F[quoteVehicleRental 逐日计算]
    F --> G[过滤: 日期区间 ∧ 城市匹配 ∧ 车辆匹配]
    G --> H[按 city/season/custom 三类各自取最高 priority]
    H --> I{同类存在并列最高优先?}
    I -- 是 --> E3[409 相同优先级冲突]
    I -- 否 --> J[求和得当日最终价, 校验 0..MAX_CENTS]
    J --> K[累加得 rentalFeeCents]
    K --> L{> MAX_CENTS?}
    L -- 是 --> E4[409 总额越界]
    L -- 否 --> M[返回 version+days 明细快照]
```

三条不可妥协的规则：**同日同类只取最高优先级**；**并列最高优先级直接报错**而非静默择一；**返回的明细复制规则数值**，因此报价生成后即便调整规则对象，既有报价不受影响。金额一律以分为单位的整数参与运算，拒绝浮点。

Sources: [vehicle-rental-pricing-service.ts](backend/src/services/vehicle-rental-pricing-service.ts#L43-L79), [vehicle-rental-pricing.test.ts](backend/tests/vehicle-rental-pricing.test.ts#L21-L38)

## 调价规则的维护与校验

调价规则由平台管理员维护（跨门店规则**仅允许 platform 数据范围**，门店范围运营者会被 403 拒绝）。`rentalPriceRuleSchema` 用 Zod 严格校验：日期必须真实合法（拒绝 `2026-02-30`）、`endDate >= startDate`、`city` 类型必选城市、`custom` 类型必选车辆、`vehicleIds` 去重、金额为整数分、禁止未知字段。更新时走**乐观锁**——请求须带 `version`，`updateMany({ where: { id, version } })` 命中 0 行即抛 409 要求刷新。

Sources: [admin-rental-pricing.ts](backend/src/routes/admin-rental-pricing.ts#L9-L65), [rental-price-rule-validation.test.ts](backend/tests/rental-price-rule-validation.test.ts#L1-L21)

| 规则类别 kind | 作用对象 | 校验要求 | 优先级语义 |
|---|---|---|---|
| `city` | 车辆所在城市 | 必须提供 `cityId` | 同城同类取最高 |
| `season` | 日期区间 | `cityId` 可为空（全局季节） | 同日同类取最高 |
| `custom` | 具体车辆集合 | `vehicleIds` 非空 | 同车同类取最高 |

所有 `/v1/rental-price-rules` 的读写路径都映射到 `vehicles.manage` 动作码，规则变更会即时影响**未来**的新报价——但不会改动已冻结的订单快照。

Sources: [rental-price-rule-validation.test.ts](backend/tests/rental-price-rule-validation.test.ts#L17-L21), [admin-rental-pricing.ts](backend/src/routes/admin-rental-pricing.ts#L24-L56)

## 车辆成本与生效区间

成本是租赁之外的另一条独立账目，`VehicleCostRecord` 按 `costType` 分四类（`new_vehicle_sale`/`used_vehicle_sale`/`consignment_settlement`/`rental_daily`），每条带 `effectiveFrom`/`effectiveTo` 的**半开区间**。三种操作构成完整生命周期：新建（`createVehicleCost`）、续版（`reviseVehicleCost`）、时点快照（`snapshotVehicleCosts`）。

半开区间 `[effectiveFrom, effectiveTo)` 的设计让上一版本的结束时刻恰好等于下一版本的开始，`costPeriodsOverlap` 据此判定重叠。并发安全通过 `SELECT ... FOR UPDATE` 行锁实现——同一车辆的多次成本变更被序列化，杜绝重叠记录。续版规则严格：仅允许从"当前未结束版本"派生出后续版本，`costType` 不得改变、`effectiveFrom` 必须严格更晚。

Sources: [vehicle-cost-service.ts](backend/src/services/vehicle-cost-service.ts#L5-L55), [vehicle-cost-history.contract.test.ts](backend/tests/vehicle-cost-history.contract.test.ts#L1-L31)

| 服务函数 | 输入 | 行为 | 冲突处理 |
|---|---|---|---|
| `createVehicleCost` | 车辆 + 成本输入 | 校验无区间重叠后创建 | 重叠 → 409 |
| `reviseVehicleCost` | 记录 + 新版本 | 收尾旧版本 `effectiveTo`，创建新版本 | 非末版/逆序 → 409 |
| `snapshotVehicleCosts` | 车辆 + 时点 | 返回该时点全部生效成本快照 | 重复类型 → 409 |

车辆成本维护接口位于 `/api/admin/v1/vehicles/:vehicleId/costs`（列表、创建、续版），走 `finance.view` 动作码而非 `vehicles.manage`——成本属于财务视图权限。

Sources: [admin-vehicle-costs.ts](backend/src/routes/admin-vehicle-costs.ts#L6-L35)

## 订单价格冻结与续租重报价

计价服务的最终消费者是订单链路。订单创建时调用 `loadVehicleRentalQuote` 得到报价，再把报价整体写入 `pricingSnapshot`，同时 `snapshotVehicleCosts` 冻结成本到 `vehicleCostSnapshot`。这两个快照一旦落库，后续任何规则、价格、成本、品牌资料的变动都无法回改历史订单——这是整个设计的硬承诺。

```mermaid
sequenceDiagram
    participant U as 下单请求
    participant S as loadVehicleRentalQuote
    participant T as 事务
    U->>S: vehicleId + pickupTime + returnTime
    S-->>U: 报价明细 (version/days/rentalFeeCents)
    U->>T: 开启事务
    T->>S: 事务内二次报价 (frozenQuote)
    S-->>T: 结果
    T->>T: 比对 frozenQuote !== rentalQuote ?
    T->>T: snapshotVehicleCosts(车辆, now)
    T->>T: 写入 pricingSnapshot + vehicleCostSnapshot
    T-->>U: 订单创建成功
```

事务内的**二次报价比对**是防并发脏读的护栏：如果事务内外报价不一致（说明期间规则被改动），直接抛错阻止下单，而不是用旧价格成交。续租逻辑同样如此——以原订单归还时间为新起点重新报价，价格变化时提示"续租价格已变化，请重新确认"，而原始租赁区间继续沿用原订单快照。

Sources: [orders.ts](backend/src/routes/v1/orders.ts#L1596-L1639), [orders.ts](backend/src/routes/v1/orders.ts#L1782-L1817), [orders.ts](backend/src/routes/v1/orders.ts#L2144-L2182)

## 公开端展示与库存锁定

小程序端的车辆列表/详情（`/api/v1/vehicles`）只暴露 `status=available` 且 `businessForms` 含 `rental` 的车辆，并按 `storeId → rentalBasePriceCents → createdAt` 排序。列表序列化输出的 `price`/`basePrice` 即基础价（元），`rentalPricing` 字段为占位结构（调整项默认 0）；**真正的逐日报价要在下单前通过报价服务获取**，详情页因此附带一条公告说明"库存锁定 15 分钟，支持订单创建前价格确认"。

Sources: [vehicles.ts](backend/src/routes/v1/vehicles.ts#L57-L119), [vehicles.ts](backend/src/routes/v1/vehicles.ts#L207-L236), [vehicles.ts](backend/src/routes/v1/vehicles.ts#L274-L292)

库存锁定走 `VehicleLock`：小程序调用 `POST /api/v1/vehicles/lock` 时，`ensureVehicleLockable` 依次校验车辆存在、开放租赁、状态为 `available`、区间内无生效锁；锁定有效期写为 `now + 15 分钟`，`expiresAt` 过期后自动失效。PC 端的人工锁定则走 `vehicleLock` 并强制 `orderNo: 'ADMIN_MANUAL_UNAVAILABLE'`，且创建前 `ensureNoActiveLockOverlap` 校验同车区间不重叠。收藏（favorite）与锁定一样，只对 `businessForms` 含 `rental` 的车辆开放。

Sources: [vehicles.ts](backend/src/routes/v1/vehicles.ts#L121-L203), [vehicles.ts](backend/src/routes/v1/vehicles.ts#L337-L370), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L2119-L2157)

## 迁移与字段演进

车辆领域经历过一次激进的一次性架构切换（2026-09-24），核心迁移脚本按序执行：`20260921000800_unified_vehicle_library` 先建立统一车辆库基础（`businessUses`、静态托管车辆关联）；`20260924090000_vehicle_master_data_pricing` 新增 `vehicleType`/`brandModelProfileId`/`rentalBasePriceCents`，把 `businessUses` 重命名为 `businessForms`，并新建 `BrandModelProfile`、`VehicleCostRecord`、`VehicleRentalPriceRule` 三张表；随后 `...110000` 把 `dailyPrice` 值搬迁到 `rentalBasePriceCents` 并删除旧字段、设置非空；`...120000` 存档后删除旧 `type` 列。

Sources: [20260921000800_unified_vehicle_library/migration.sql](backend/prisma/migrations/20260921000800_unified_vehicle_library/migration.sql#L1-L28), [20260924090000_vehicle_master_data_pricing/migration.sql](backend/prisma/migrations/20260924090000_vehicle_master_data_pricing/migration.sql#L1-L74), [20260924110000_vehicle_base_price_single_source/migration.sql](backend/prisma/migrations/20260924110000_vehicle_base_price_single_source/migration.sql#L1-L7), [20260924120000_remove_vehicle_type_field/migration.sql](backend/prisma/migrations/20260924120000_remove_vehicle_type_field/migration.sql#L1-L5)

迁移遵循"**不双写、不兜底、不伪造**"原则：旧字段值先存入不可变的 `VehicleMasterDataArchive`（`source` 分别为 `vehicle_before_price_cutover`、`vehicle_before_type_removal`），再删除；无法可靠推导的数据进入人工补录或财务复核清单，绝不在运行时代码里保留旧语义。后续的 V0.63～V0.66 系列（见模块 CHANGELOG）继续叠加了 `dimensions` 字段、`richContent` 富文本统一、品牌型号结构化编辑器与车辆媒体上传入口。

Sources: [2026-09-24-vehicle-master-data-pricing-design.md](docs/superpowers/specs/2026-09-24-vehicle-master-data-pricing-design.md#L241-L268), [CHANGELOG.md](docs/modules/vehicles/CHANGELOG.md#L1-L30)

## 验证基线

该领域的关键不变量都落在契约测试上。纯函数层由 `vehicle-rental-pricing.test.ts` 覆盖（逐日叠加、跨季节、优先级冲突、快照隔离、负价拒绝）；规则校验层由 `rental-price-rule-validation.test.ts` 覆盖（日期合法性、权限动作码映射）；成本层由 `vehicle-cost-history.contract.test.ts` 覆盖（半开区间边界、并发续版仅一个成功、时点快照）。这些测试与 `vehicles.contract`、`admin-vehicles.contract`、`admin-vehicle-costs`、`admin-vehicle-inventory-calendar` 等契约测试共同构成领域验收门槛，执行策略详见 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)。

Sources: [vehicle-rental-pricing.test.ts](backend/tests/vehicle-rental-pricing.test.ts#L1-L38), [rental-price-rule-validation.test.ts](backend/tests/rental-price-rule-validation.test.ts#L1-L21), [vehicle-cost-history.contract.test.ts](backend/tests/vehicle-cost-history.contract.test.ts#L1-L31)

---

**延伸阅读**：数据表与迁移机制的完整图景见 [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi)；订单如何消费报价快照并驱动资金流转见 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan) 与 [分润与结算体系](12-fen-run-yu-jie-suan-ti-xi)；车辆参与销售/寄售、托管、静态停放的业务入口分别见 [房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou) 与 [托管与静态停放](16-tuo-guan-yu-jing-tai-ting-fang)；车辆媒体写入 OSS 与富文本规范见 [媒体资产与 OSS 存储](17-mei-ti-zi-chan-yu-oss-cun-chu)。