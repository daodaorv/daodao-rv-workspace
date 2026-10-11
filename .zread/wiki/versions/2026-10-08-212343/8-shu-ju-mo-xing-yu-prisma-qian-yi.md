后端数据层由**单一 Prisma Schema + 原生 SQL 迁移**驱动，落库于 PostgreSQL 16。全库共 **176 个数据模型**、**183 个迁移目录**，承载了四端（PC 管理端、小程序、移动管理端、后端）共享的全部业务事实。本页聚焦数据模型的组织方式、字段与命名约定、状态与约束的建模策略、迁移的演化节奏与 SQL 编写规范，以及 seed 与部署链路上的迁移执行点位。业务语义（如资金流转、分润算法、计价公式）分别落在对应业务域页面，本页只描述其**数据结构的形状与演进规矩**。

## Schema 基线与全局约定

数据源定义为 `postgresql`，连接串来自环境变量 `DATABASE_URL`，客户端生成器为 `prisma-client-js`。整个 schema 仅有两处配置块，其余全部是模型声明，结构上刻意保持扁平。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1-L8), [migration_lock.toml](backend/prisma/migrations/migration_lock.toml#L1-L4)

围绕这个基线，项目形成了四条**强制约定**，理解它们才能读懂后续所有迁移：

| 约定 | 表现 | 影响 |
|---|---|---|
| 无 Prisma `enum` | 全库 0 个 `enum` 声明，状态/类型一律用 `String` | 状态机由路由校验与服务层承担，DB 层仅对新域补 CHECK |
| 无 `@@map` / `@db.*` | 0 处表名重映射、0 处原生类型修饰 | 表名 = 模型名（PascalCase，SQL 中需引号），字符串一律落 `text` |
| 字段 camelCase | `accountId`、`pricingSnapshot`、`archivedAt` | 与 TypeScript 客户端类型无缝对齐，减少映射层 |
| 金额用整数分 | `priceCents`、`amountCents`、`balance Int` | 避免浮点误差，单位为分 |

Sources: [schema.prisma](backend/prisma/schema.prisma#L2635-L2657), [schema.prisma](backend/prisma/schema.prisma#L4065-L4084), [schema.prisma](backend/prisma/schema.prisma#L1542-L1601)

主键统一为 `String @id @default(cuid())`，时间戳统一为 `createdAt DateTime @default(now())` 与 `updatedAt DateTime @updatedAt` 成对出现，软状态通过 `status` 字符串字段表达，软删除/归档通过可空时间戳字段（如 `archivedAt`、`customerHiddenAt`、`revokedAt`）表达而非物理删除。数组数据使用 Prisma 的 `String[]` 原生 PostgreSQL 数组类型（如 `VehicleRentalPriceRule.vehicleIds`），复合结构则用 `Json`。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1542-L1601), [schema.prisma](backend/prisma/schema.prisma#L4065-L4084)

## 领域模型分组

176 个模型并非平铺，而是按业务域自然聚类。下表给出主要聚类与代表模型，帮助定位任一实体应归属哪个业务页面：

| 领域聚类 | 代表模型 | 关联页面 |
|---|---|---|
| 账号与身份 | `Account`、`Session`、`DriverLicense`、`CustomerIdentity` | [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing) |
| 车辆与主数据 | `Vehicle`、`BrandModelProfile`、`VehicleCostRecord`、`VehicleMasterDataArchive`、`VehicleRentalPriceRule` | [车辆主数据与租赁计价](13-che-liang-zhu-shu-ju-yu-zu-ren-ji-jie) |
| 资金与订单 | `Order`、`SalesTransactionOrder`、`Payment`、`PaymentRefund`、`WalletTransaction`、`OrderGuaranteeLedger` | [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan) |
| 分润与结算 | `CommissionPlan`、`CommissionAllocation`、`SettlementBatch`、`SupplierSettlement` | [分润与结算体系](12-fen-run-yu-jie-suan-ti-xi) |
| 商城与寄售 | `SalesListing`、`SalesListingRevision`、`ConsignmentMandate`、`SalesLead`、`VehicleViewingAppointment` | [房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou) |
| 托管与静态停放 | `HostingPurchaseApplication`、`HostingVehicleBinding`、`StaticParkingPlan`、`StaticParkingRecord` | [托管与静态停放](16-tuo-guan-yu-jing-tai-ting-fang) |
| 合作与服务单 | `CooperationPartner`、`CooperationServiceOrder`、`ServiceWorkOrder`、`ServiceCatalogItem` | [分润与结算体系](12-fen-run-yu-jie-suan-ti-xi) |
| 内容与社区 | `ContentPage`、`CommunityPost`、`HelpArticle`、`NotificationMessage` | — |
| 媒体资产 | `FileAsset`、`FileAssetReference`、`MediaUploadSession`、`MediaAssetFolder` | [媒体资产与 OSS 存储](17-mei-ti-zi-chan-yu-oss-cun-chu) |
| 合同与合规 | `ElectronicContract`、`ElectronicContractEvent`、`AgreementVersion`、`RentalRuleDocument` | [电子合同与电子签](18-dian-zi-he-tong-yu-dian-zi-qian) |
| 会员与钱包 | `MembershipPackage`、`MembershipEntitlement`、`UserCoupon`、`Coupon` | [钱包、会员与优惠券](19-qian-bao-hui-yuan-yu-you-hui-quan) |
| 统一接待 | `Conversation`、`ConversationMessage`、`Inquiry`、`CustomerIdentity` | [统一接待与咨询会话](14-tong-jie-dai-yu-zi-xun-hui-hua) |

Sources: [schema.prisma](backend/prisma/schema.prisma#L10-L134), [schema.prisma](backend/prisma/schema.prisma#L1066-L1310), [schema.prisma](backend/prisma/schema.prisma#L1542-L2330), [schema.prisma](backend/prisma/schema.prisma#L2700-L2843), [schema.prisma](backend/prisma/schema.prisma#L2920-L3000), [schema.prisma](backend/prisma/schema.prisma#L3530-L3760)

`Account` 是唯一的**强中心模型**，被约 70 条关系引用，且大量引用通过显式命名关系（`@relation("...")`）区分角色，例如同一模型既作为「申请人」又作为「审核人」被引用两次。这种双角色引用在审核类实体上普遍存在，建模时需要关系名字符串来消歧。

Sources: [schema.prisma](backend/prisma/schema.prisma#L83-L114)

```mermaid
graph TD
  Account["Account 中心实体"] --> Order["Order 租赁订单"]
  Account --> SalesTransactionOrder["SalesTransactionOrder 交易单"]
  Account --> WalletTransaction["WalletTransaction 钱包流水"]
  Account --> CommunityPost["CommunityPost 社区内容"]
  Account --> Conversation["Conversation 接待会话"]
  Vehicle["Vehicle 车辆主数据"] --> Order
  Vehicle --> SalesListing["SalesListing 商城挂牌"]
  Order --> Payment["Payment 支付"]
  Order --> OrderStatusLog["OrderStatusLog 状态日志"]
  Order --> FulfillmentTask["FulfillmentTask 履约任务"]
  Order --> CommissionAllocation["CommissionAllocation 分润分配"]
  FileAsset["FileAsset 统一媒体资产"] --> Vehicle
  FileAsset --> Account
  FileAsset --> ElectronicContract["ElectronicContract 电子合同"]
  classDef core fill:#1f2937,color:#fff,stroke:#111;
  class Account core;
```

上图刻画的是**引用方向而非业务流**：`Account` 与 `FileAsset` 是两个被几乎所有域共享的基础实体，`Order`/`SalesTransactionOrder` 是业务汇聚点，分润与结算实体一律挂在订单之下。

Sources: [schema.prisma](backend/prisma/schema.prisma#L83-L114), [schema.prisma](backend/prisma/schema.prisma#L1583-L1597), [schema.prisma](backend/prisma/schema.prisma#L2920-L2990)

## 状态字段与约束建模策略

项目明确选择**「Schema 用 String、约束下沉到迁移 SQL 与服务状态机」**的路线。根因在于：Prisma `enum` 的每次增删值都需要迁移且会触发类型重生成，而业务状态机在快速迭代期频繁调整，因此把状态表达为 `String` + `@default("...")`，把合法性交给路由校验、服务层状态机与契约测试。

Sources: [状态字段与CHECK约束盘点-20261002.md](outputs/codebase-assessment-20261001/状态字段与CHECK约束盘点-20261002.md#L9-L11)

盘点文件记录了该策略的量化现状：schema 中存在 **115 个名为 `status` 的字段**（其中仅 1 个可空），而包含 CHECK 约束的迁移目录共 **20 个**。这两个数字的落差正是「schema 不表达约束、迁移 SQL 才表达约束」的直接证据。

Sources: [状态字段与CHECK约束盘点-20261002.md](outputs/codebase-assessment-20261001/状态字段与CHECK约束盘点-20261002.md#L9-L11)

CHECK 约束并非无处不在，而是**集中在新近的、规则明确的高风险域**：静态停放、车辆验收、合作服务、供应商结算、商城挂牌。以静态停放套餐为例，约束把枚举合法值（`parkingType IN ('indoor','outdoor')`）、离散档位（`months IN (1,3,12)`）与数值下界（`packageFee >= 0`）一次性写进数据库，并在同一迁移里完成历史数据回填。

Sources: [20260914040000_static_parking_packages/migration.sql](backend/prisma/migrations/20260914040000_static_parking_packages/migration.sql#L1-L8)

```mermaid
graph LR
  A["String 状态字段<br/>schema.prisma"] --> B["路由 / Zod 校验<br/>入参合法性"]
  B --> C["服务层状态机<br/>流转规则"]
  C --> D["CHECK 约束<br/>仅新域补强"]
  A --> E["契约测试<br/>行为断言"]
  style D stroke-dasharray: 5 5
```

实线表示通用路径，虚线表示仅在部分高价值域补上的数据库级兜底。新增状态流转时应先检查对应迁移是否已有 CHECK，避免 schema 与 DB 约束表达不一致。

Sources: [状态字段与CHECK约束盘点-20261002.md](outputs/codebase-assessment-20261001/状态字段与CHECK约束盘点-20261002.md#L5-L11), [static_parking_packages](backend/prisma/migrations/20260914040000_static_parking_packages/migration.sql#L7)

## 迁移历史与演化节奏

183 个迁移按目录名前缀的 14 位时间戳排序执行，命名为 `<timestamp>_<snake_case_name>`。目录名承载了**意图分类**，可直接读出该迁移属于哪个建设阶段：

| 阶段 | 命名前缀/特征 | 时间区间 | 说明 |
|---|---|---|---|
| 基线 | `init`、`sync_current_schema` | 20260414–20260415 | 建库 + 首轮 schema 对齐 |
| MVP 建设 | `p1_*`、`p2_*`、`*_mvp`、`*_minimal` | 20260417–20260504 | 按业务线并行铺栈 |
| 后台治理 | `admin_*` | 20260505–20260516 | PC 管理端 RBAC、财务、审计台账 |
| 渠道与对账 | `channel_reconciliation_*`、`production_channel_*` | 20260509–20260529 | 对账批次、差异与调整 |
| 重构与收敛 | `remove_*`、`*_legacy_*`、`*_single_source` | 20260924–20261004 | 删除旧实体、统一单一数据源 |
| 快照与冻结 | `*_snapshot`、`*_fee_rules` | 20260919–20260920 | 为分润/成本引入不可变快照 |
| 商城与媒体 | `mall_*`、`*_media_assets`、`*_oss_*` | 20261001–20261008 | 挂牌、寄售、统一媒体资产 |

Sources: [migrations 目录](backend/prisma/migrations#L1-L183), [20260414120000_init/migration.sql](backend/prisma/migrations/20260414120000_init/migration.sql#L1-L10), [20260924100000_remove_vehicle_model_catalog/migration.sql](backend/prisma/migrations/20260924100000_remove_vehicle_model_catalog/migration.sql#L1-L26)

驱动「删除而非堆叠」的关键项目规则是：当前项目尚未正式运营，对尚无真实线上数据、外部调用方或运营依赖的旧接口、旧字段、旧表结构，一旦需求确定就应**直接删除或改写，不得为了兼容堆叠补丁与别名**；且数据库修改不得只改 schema 而遗留旧迁移、旧字段。

Sources: [AGENTS.md](AGENTS.md#L38-L44)

这条规则解释了两类高频迁移形态：以 `remove_` 命名的清理迁移，以及「先归档再删除」的数据保全模式。后者在 `remove_vehicle_model_catalog` 中是范本——先把原目录与当时的车辆行整体写入 `VehicleMasterDataArchive`（用 `to_jsonb` 保留全部原始字段作为不可变证据），再执行数据搬迁、外键断开、索引删除、列删除、表删除。

Sources: [20260924100000_remove_vehicle_model_catalog/migration.sql](backend/prisma/migrations/20260924100000_remove_vehicle_model_catalog/migration.sql#L1-L26), [schema.prisma](backend/prisma/schema.prisma#L1170-L1179)

需要注意一个**命名陷阱**：多个迁移共享同一时间戳（如 `20260503090000_coupon_lane_minimal` 与 `20260503090000_share_invite_backend_minimal`；`20261003120000_order_inventory_payment_decoupling` 与 `20261003120000_unified_business_online_payments`）。Prisma 按目录名全序排列应用，时间戳相同者依赖名称的字典序，人工新增迁移时必须核对 Prisma 的 `migrate status`，不能凭时间戳先后臆断执行顺序。

Sources: [migrations 目录](backend/prisma/migrations#L15-L16), [migrations 目录](backend/prisma/migrations#L170-L171)

## 迁移 SQL 编写规范

早期迁移（`init`、`sync_current_schema`、`p2_*`）是典型的 Prisma 生成风格：`-- CreateTable` / `-- AddForeignKey` 注释、4 空格缩进、无显式事务。这是 `prisma migrate dev` 的标准输出，用于快速建表。

Sources: [20260415062852_sync_current_schema/migration.sql](backend/prisma/migrations/20260415062852_sync_current_schema/migration.sql#L1-L45), [20260419091105_p2_wallet_withdrawals/migration.sql](backend/prisma/migrations/20260419091105_p2_wallet_withdrawals/migration.sql#L1-L60)

从 `order_immutability` 系列起，迁移风格转为**手写、带注释、显式控制事务与锁**的运维级 SQL。四大模式值得掌握：

| 模式 | 写法 | 目的 |
|---|---|---|
| 显式短事务 | `BEGIN;` + `SET LOCAL lock_timeout = '5s';` + `COMMIT;` | 限制 DDL 锁等待，避免长事务阻塞线上读写 |
| 外键两段式加固 | 先 `ADD CONSTRAINT ... NOT VALID`，再独立迁移 `VALIDATE CONSTRAINT` | 新写入立即受约束，存量行扫描延后并原子化 |
| 并发建索引 | `CREATE INDEX CONCURRENTLY`（文件内无 `BEGIN`） | 不阻塞写入地创建大表索引 |
| 数据回填 + 约束 | 先 `UPDATE ... SET` 回填，再 `ADD CONSTRAINT ... CHECK` | 让新约束在既有数据上可成立 |

Sources: [20260713010000_order_immutability/migration.sql](backend/prisma/migrations/20260713010000_order_immutability/migration.sql#L1-L18), [20260713010500_validate_order_immutability_foreign_keys/migration.sql](backend/prisma/migrations/20260713010500_validate_order_immutability_foreign_keys/migration.sql#L1-L9), [20260713011000_order_immutability_indexes/migration.sql](backend/prisma/migrations/20260713011000_order_immutability_indexes/migration.sql#L1-L3)

订单不可变性系列把「加生命周期字段 → 12 张关联表外键改 `RESTRICT` → 验证 → 建索引」拆成 4 个可独立重试的迁移，正是上述模式的组合运用。逻辑表 `Order` 本身不重写存量行（只添加可空列），把重锁操作限制在短事务内。

Sources: [20260713010000_order_immutability/migration.sql](backend/prisma/migrations/20260713010000_order_immutability/migration.sql#L1-L75), [20260713012000_order_archive_index/migration.sql](backend/prisma/migrations/20260713012000_order_archive_index/migration.sql#L1-L3)

```mermaid
sequenceDiagram
  participant Dev as 开发者
  participant P1 as 迁移A: 加列+改FK
  participant P2 as 迁移B: 验证约束
  participant P3 as 迁移C: 并发建索引
  Dev->>P1: BEGIN + lock_timeout 5s
  P1->>P1: ADD COLUMN / ADD FK NOT VALID
  P1-->>Dev: COMMIT
  Dev->>P2: BEGIN + lock_timeout 5s
  P2->>P2: VALIDATE CONSTRAINT
  P2-->>Dev: COMMIT
  Dev->>P3: CREATE INDEX CONCURRENTLY
  P3-->>Dev: 完成(无外层事务)
```

数据回填型迁移还有两种常见写法：`seed_legacy_value_fees` 用 `INSERT ... ON CONFLICT ("code") DO NOTHING` 幂等地写入历史费用目录；`legacy_tour_directory_migration` 则是**空操作标记文件**，正文仅一段注释说明该目录迁移已由后续迁移完成——这是为保持迁移链连续、避免 `migrate status` 漂移而保留的占位约定。

Sources: [20260928120000_seed_legacy_value_fees/migration.sql](backend/prisma/migrations/20260928120000_seed_legacy_value_fees/migration.sql#L1-L14), [20260926140000_legacy_tour_directory_migration/migration.sql](backend/prisma/migrations/20260926140000_legacy_tour_directory_migration/migration.sql#L1-L3)

## 快照冻结与数据可追溯

数据层一条贯穿性设计是**用 `Json` 快照字段冻结「计算当时的输入」**，从而把「可重算的派生值」与「不可变的历史事实」分离。全库带有 `Snapshot` 语义的字段超过 30 处，分布在订单、交易单、分润、结算、服务单等实体上。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1542-L1597), [schema.prisma](backend/prisma/schema.prisma#L3599-L3610), [schema.prisma](backend/prisma/schema.prisma#L3750-L3790)

典型形态是同一实体上成组出现多个快照：`Order` 携带 `pricingSnapshot`、`vehicleCostSnapshot`、`commissionFeeSnapshot`、`attributionSnapshot`；`SalesTransactionOrder` 除上述外还有 `resourceSnapshot`、`feeSnapshot`、`supplierSettlementSnapshot`。分润分配 `CommissionAllocation` 则以 `feeSnapshot` + `planSnapshot` + `attributionSnapshot` 固化「按哪版规则、哪些费用、归因到谁」三个维度。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1543-L1597), [schema.prisma](backend/prisma/schema.prisma#L1612-L1615), [schema.prisma](backend/prisma/schema.prisma#L3586-L3614)

这形成了**双层数据模型**：规范化表负责当前有效状态与关系完整性，快照字段负责历史可追溯与对账复算。对应地，迁移历史中出现了一整批以 `*_snapshot` 命名的迁移（`commission_order_snapshot`、`order_product_attribution_snapshots`、`campsite_tour_commission_snapshots`、`supplier_cost_order_snapshot`、`service_work_order_fee_snapshot` 等），它们是「规则快照化」这一架构决策在 schema 上留下的时间线。

Sources: [migrations 目录](backend/prisma/migrations#L89-L107)

```mermaid
graph TD
  Input["规则/目录服务<br/>ValueFee / CommissionFeeRule"] -->|计算并冻结| Snap["订单快照 Json<br/>pricingSnapshot / feeSnapshot"]
  Snap --> Hist["历史账务与对账<br/>CommissionAllocation / SettlementBatch"]
  Input -.->|后续修改| NewVer["新版本规则"]
  NewVer -.-> Hist
  style Snap fill:#1f2937,color:#fff
  style Input stroke-dasharray: 4 4
```

规则可变（虚线回写新版本），但一旦订单结算，快照即固化，后续规则变更不再影响已冻结的历史账务。

Sources: [schema.prisma](backend/prisma/schema.prisma#L2635-L2662), [schema.prisma](backend/prisma/schema.prisma#L3599-L3614)

配套的，`ValueFeeMigrationIssue` 表专门记录数据迁移无法自动归类的源记录（`sourceType`、`sourceId`、`reason`、`payload`），使数据搬迁的失败项可审计、可追补，而不是静默丢弃。

Sources: [schema.prisma](backend/prisma/schema.prisma#L2664-L2671)

## Seed 体系与数据变更防护

seed 分两层：`seed.ts`（约 2586 行）负责基础数据——服务目录、角色默认权限、账号、门店、车辆等；`manual-verification-seed.ts`（约 6105 行）负责人工验收所需的成套数据，所有人工数据统一带 `[TEST]`、`TEST-`、`test_` 标记以便识别与清理。

Sources: [seed.ts](backend/prisma/seed.ts#L1-L49), [manual-verification-seed.ts](backend/prisma/manual-verification-seed.ts#L1-L22), [development-environment.md](docs/development-environment.md#L180-L185)

`seed.ts` 内含一个 `resetPublicSchema()`：从 `pg_tables` 读取 `public` schema 下除 `_prisma_migrations` 外的全部表，用单条 `TRUNCATE ... RESTART IDENTITY CASCADE` 清空。这是破坏性操作，因此被 `assertTestDataMutationAllowed()` 硬性拦截。

Sources: [seed.ts](backend/prisma/seed.ts#L31-L49)

该防护是数据层最重要的安全闸门，要求**三个条件同时满足**：`NODE_ENV` 必须为 `development` 或 `test`；`ALLOW_TEST_DATA_MUTATION` 必须显式为 `true`；`DATABASE_URL` 解析出的库名必须以 `_test` 结尾。任一不满足即抛错终止。Prisma 客户端在测试环境初始化时也会触发该校验。

Sources: [test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29), [prisma.ts](backend/src/lib/prisma.ts#L1-L8)

```mermaid
graph TD
  Start["seed / 数据重置调用"] --> N1{"NODE_ENV ∈ dev/test?"}
  N1 -- 否 --> Fail["抛错终止"]
  N1 -- 是 --> N2{"ALLOW_TEST_DATA_MUTATION = true?"}
  N2 -- 否 --> Fail
  N2 -- 是 --> N3{"库名以 _test 结尾?"}
  N3 -- 否 --> Fail
  N3 -- 是 --> Pass["允许执行"]
  style Fail fill:#7f1d1d,color:#fff
  style Pass fill:#14532d,color:#fff
```

## 应用链路中的 Prisma 执行点位

Prisma 客户端是进程级单例，直接 `new PrismaClient()` 导出，测试环境会先过数据变更防护。数据库连接串由 `config/env.ts` 用 Zod 校验（`DATABASE_URL` 为 `min(1)` 必填），再经 `config.ts` 暴露为应用配置。

Sources: [prisma.ts](backend/src/lib/prisma.ts#L1-L8), [env.ts](backend/src/config/env.ts#L6-L27), [config.ts](backend/src/config.ts#L15-L28)

本地与容器由 Docker Compose 提供 PostgreSQL 16，`DATABASE_URL` 指向容器内 `postgres:5432` 的 `daodao_dev` 库，并带 `?schema=public`。跨端环境变量（`POSTGRES_DB`、`POSTGRES_USER` 等）由根 `.env` 统一维护。

Sources: [docker-compose.yml](docker-compose.yml#L1-L40), [development-environment.md](docs/development-environment.md#L123-L142)

后端 `package.json` 定义了四条 Prisma 命令：`prisma:generate`、`prisma:migrate`（对应 `migrate dev`）、`prisma:deploy`（对应 `migrate deploy`）、`prisma:seed`；`prisma` 配置块把 `seed` 指向 `seed.ts`，使 `migrate reset` 能自动种子。

Sources: [package.json](backend/package.json#L15-L23)

三个执行点位决定了迁移何时落到数据库：

| 场景 | 触发方式 | 命令 |
|---|---|---|
| 本地一键刷新 | `npm run dev:refresh` / 重置测试库 | `migrate reset --force --skip-seed` + 双 seed |
| 容器启动 | `docker-backend-entrypoint.mjs` | `npx prisma migrate deploy` 后再启动服务 |
| 生产发布 | `deploy/server-release.sh` | `docker compose run ... npx prisma migrate deploy` 后 `migrate status` 校验 |

Sources: [reset-test-database.mjs](scripts/reset-test-database.mjs#L11-L23), [docker-backend-entrypoint.mjs](backend/docker-backend-entrypoint.mjs#L11-L21), [server-release.sh](deploy/server-release.sh#L104-L126)

容器入口脚本在迁移失败时**阻塞启动**并提示检查 `migrate status`、先修失败/漂移的迁移再重试，即「迁移未成功则不对外提供流量」。生产发布脚本则在应用重启前先对数据库与媒体卷做快照，`migrate deploy` 后以 `/api/ready` 探活并以 `migrate status` 复核，失败时回滚应用镜像但**不自动回滚数据库**——这要求任何迁移都必须具备前向可重试性。

Sources: [docker-backend-entrypoint.mjs](backend/docker-backend-entrypoint.mjs#L11-L21), [server-release.sh](deploy/server-release.sh#L100-L126)

```mermaid
graph TD
  subgraph 本地
    A1["dev:refresh / db:reset:test-data"] --> A2["migrate reset + seed"]
  end
  subgraph 容器
    B1["容器启动"] --> B2["migrate deploy"]
    B2 --> B3["启动 dist/src/index.js"]
  end
  subgraph 生产
    C1["发布: 停后端 + pg_dump 快照"] --> C2["migrate deploy"]
    C2 --> C3["重启后端 + /api/ready 探活"]
    C3 --> C4["migrate status 复核"]
  end
```

## 延伸阅读

本页只覆盖数据结构的形状与迁移规矩。要理解这些表在运行时如何被使用，建议按序阅读：[后端服务基础设施与运行时](7-hou-duan-fu-wu-ji-chu-she-shi-yu-yun-xing-shi) 了解 Prisma 之上服务层的组织方式，[API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) 了解入参校验如何补足 String 状态的合法性，随后进入各业务域页面查看具体模型的使用。迁移与 seed 的验证边界可结合 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)、[Docker 化与本地可复现性](24-docker-hua-yu-ben-di-ke-fu-xian-xing) 与 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng) 一起理解；涉及结构调整的变更应同步更新 `docs/modules/<module>/CHANGELOG.md` 的版本记录。