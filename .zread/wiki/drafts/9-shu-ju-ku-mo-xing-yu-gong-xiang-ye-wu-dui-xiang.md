本页聚焦两件事：后端 PostgreSQL 数据库如何通过 Prisma schema 定义业务事实，以及“共享业务对象”如何在跨端之间被约定为同一套字段与状态语义。前者是持久化层的结构事实，后者是契约层的语义事实；两者并非同一层，但在当前仓库中被刻意解耦，并由代码源、迁移与契约测试共同约束。

本页不展开具体业务域的状态机实现细节，那些内容归入各“核心业务域”页面；这里只回答三个问题：数据模型如何组织、共享对象由谁定义、二者之间靠什么维持一致。

## 一、总体架构：事实源分层

当前仓库的“数据库模型与共享业务对象”不是单一文件，而是三层结构。第一层是 Prisma schema 定义的**关系模型**，描述表、字段、索引、外键与删除策略；第二层是后端服务与路由中的**领域规则**，负责状态机、幂等和校验；第三层是小程序类型目录与根目录共享定义文档构成的**跨端契约**，描述三端必须一致的字段名与状态码。

这种分层的直接证据是：根目录 `跨端共享业务定义.md` 明确把共享状态码与枚举的当前代码源指向 `miniprogram/types/enums.ts`，把共享 API 字段基线指向小程序端 API 文档与后端规范，并声明历史过程文档不再作为依据。这等于把“数据库表结构”与“跨端共享语义”分开治理，避免把 Prisma 模型本身当作对外契约。

```mermaid
flowchart TB
  subgraph Contract["跨端契约层"]
    SharedDoc["跨端共享业务定义.md<br/>业务口径与状态字典"]
    EnumTS["miniprogram/types/enums.ts<br/>共享枚举代码源"]
    TypeTS["miniprogram/types/*.ts<br/>结构化对象形态"]
  end
  subgraph Persistence["持久化模型层"]
    Schema["backend/prisma/schema.prisma<br/>模型·字段·索引·外键"]
    Migrations["backend/prisma/migrations/*<br/>演进历史"]
  end
  subgraph Domain["领域规则层"]
    Services["backend/src/services/*<br/>状态机·幂等·金额解析"]
    Routes["backend/src/routes/*<br/>接口边界与权限"]
  end
  SharedDoc --> EnumTS
  EnumTS --> TypeTS
  Schema --> Services
  Migrations --> Schema
  Services --> Routes
  Routes -->|"返回字段与状态"| 前端三端
  Contract -->|"约束命名与状态码"| Routes
```

上一层是契约本体，下层是数据库实现；后端路由是二者交汇点。契约层不直接读数据库，持久化层也不反向定义契约。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L106-L112), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L1-L9)

## 二、数据库模型的组织方式

### 2.1 模型规模与集中式 schema

所有关系模型集中在单文件 `backend/prisma/schema.prisma`，当前约 4193 行，包含从 `Account` 到 `VehicleRentalPriceRule` 的完整模型声明。模型按业务主题顺序排列：账号与权限、统一接待、系统配置与渠道对账、会员、营地旅游、门店与车辆、众筹与订单、支付退款与钱包、履约与验收、合作方与服务、媒体资产、内容社区、分佣与结算、静态停放与电子合同。

这种“单文件集中定义”是刻意的：Prisma 要求数据源与模型在同一 schema 内，模型间外键必须显式声明，因此它天然成为数据库的单一事实源。注意 schema 顶部只有 `generator client` 与 `datasource db` 两个块，数据库类型是 `postgresql`，连接串来自 `DATABASE_URL` 环境变量。

Sources: [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1-L8), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L10-L10), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L4180-L4189)

### 2.2 无 Prisma 原生 enum：状态码用 String 承载

schema 中没有使用 Prisma `enum` 声明。我使用 `findstr /n enum` 扫描无任何匹配，说明状态码、类型码、渠道码等一律用 `String` 字段存储，默认值形如 `@default("pending")`、`@default("active")`、`@default("draft")`。与之对应，跨端语义上的枚举值定义在 TypeScript 文件 `miniprogram/types/enums.ts` 中，例如订单状态 `pending/paid/confirmed/ready/in_use/completed/cancelled/refunded`、车辆状态 `available/rented/maintenance/unavailable`、履约任务状态 `pending/accepted/in_progress/completed/cancelled`。

这种设计带来一个明确的架构后果：**数据库不提供状态码取值约束**。合法状态由后端服务层和契约测试保证，而不是由数据库 CHECK 或原生枚举保证。文档里描述的“共享状态字典”因此本质上是代码契约，而非 DDL 约束。

Sources: [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1572-L1584), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1070-L1079), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L18-L35), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L104-L113), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L199-L210)

### 2.3 主键、时间戳与索引约定

模型层存在若干稳定约定。主键统一使用 `String @id @default(cuid())`，例如 `Order.id`、`Payment.id`、`FileAsset.id`；少数目录型模型使用业务编码或外部给定 id 作为主键，如 `Store.id`、`Vehicle.id`、`Coupon.id`、`StaticParkingPlan.id` 均直接 `String @id`，表明这些对象的主键由业务侧生成或迁移导入。时间戳普遍包含 `createdAt @default(now())` 与 `updatedAt @updatedAt`，用于排序与审计。索引方面几乎每个模型都声明了复合 `@@index`，常见模式是“主体 + 状态 + 时间”或“类型 + 时间”，例如 `Order @@index([accountId, customerHiddenAt, createdAt])`、`FulfillmentTask @@index([assigneeId, status, updatedAt])`。

```mermaid
erDiagram
  Account ||--o{ Order : "下单"
  Account ||--o{ FulfillmentTask : "被指派"
  Store ||--o{ Vehicle : "归属"
  Vehicle ||--o{ Order : "被租用"
  Order ||--o{ Payment : "支付"
  Payment ||--o{ PaymentRefund : "退款"
  Order ||--o{ FulfillmentTask : "履约任务"
  FulfillmentTask ||--o| VehicleAcceptance : "验收"
  Account ||--o{ FileAsset : "上传"
  FileAsset ||--o{ FileAssetReference : "被引用"
```

Sources: [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1575-L1583), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L959-L986), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1071-L1111), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L3038-L3053), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1629-L1630), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2380-L2380)

### 2.4 金额单位：数据库“分”，接口“元”

金额字段存在两种命名风格，必须区分。较新的模型使用 `Cents` 后缀并明确语义，例如 `Vehicle.rentalBasePriceCents`、`ServiceWorkOrder.publishedAmountCents`、`CooperationPartnerServiceQuote.priceCents`、`SupplierSettlementCredit.amountCents`、`VehicleRentalPriceRule.amountCents`。较早或跨模块通用的支付模型则直接使用 `amount`、`totalAmount`、`actualAmount`，例如 `Order.totalAmount`、`Order.actualAmount`、`Payment.amount`、`PaymentRefund.amount`、`WalletTransaction.amount`。

业务口径明确规定“数据库保存分，对外接口返回元”，普通租赁订单 `totalAmount` 保存优惠前金额、`actualAmount` 保存优惠后应付金额；营地与旅游的 `servicesFee` 与普通租赁的单数 `serviceFee` 不可混用。因此阅读模型时不能仅凭字段名推断单位，必须以共享定义文档中的金额边界为准。

Sources: [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1080-L1080), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1590-L1600), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2007-L2007), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L3880-L3882), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L3812-L3812), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L4184-L4184), [跨端共享业务定义.md](跨端共享业务定义.md#L196-L205), [跨端共享业务定义.md](跨端共享业务定义.md#L207-L213)

### 2.5 快照字段：Json 承载历史冻结

schema 大量使用 `Json` 字段保存快照，典型如 `Order.pricingSnapshot`、`Order.vehicleCostSnapshot`、`Order.commissionFeeSnapshot`、`Order.attributionSnapshot`、`Order.additionalServices`、`ServiceWorkOrder.feeSnapshot`、`ServiceWorkOrder.commissionSnapshot`、`CooperationServiceOrder.partnerSnapshot/ruleSnapshot/payer/services`、`ElectronicContract.signers`。这些字段不是临时扩展位，而是“历史事实冻结”的载体：共享定义要求订单历史费用快照不可因目录编辑或停用而变化，合作服务订单要保存目录版本快照，电子合同正文与当事人创建后冻结。

同样属于弱结构化设计的还有 `Account.roles`、`Account.riskTags`、`SystemConfig.value`、`CustomerIdentity.metadata`、`AdminAuditLog.before/after/metadata`。这说明当前数据库在“强关系、弱枚举、快照 Json”三者之间选择了明确取向：关系强约束，状态与配置弱结构化，历史事实用 Json 固化。

Sources: [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1573-L1600), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L3884-L3892), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L242-L247), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L28-L34), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L4147-L4147), [跨端共享业务定义.md](跨端共享业务定义.md#L427-L431), [跨端共享业务定义.md](跨端共享业务定义.md#L96-L98)

### 2.6 删除策略与软删除

外键删除策略在 schema 中逐条显式声明，主要分为三类。第一类是 `Restrict`，用于不允许级联丢失的主数据，例如 `Order.vehicle` 与 `Order.pickupStore`；第二类是 `Cascade`，用于从属记录，例如 `ConversationMessage.conversation`、`UserCoupon.account`、`FileAssetReference.asset`；第三类是 `SetNull`，用于可空弱关联，例如 `Account.avatarAsset`、`Conversation.linkedOrder`、`FulfillmentTask.assignee`。

软删除方面，`Order` 同时具备 `customerHiddenAt` 与 `archivedAt/archivedById/archiveReason` 两组字段，分别表达用户隐藏与运营归档；`Store`、`Vehicle` 等主数据则使用 `status` 字段而非物理删除。这解释了为什么共享定义强调“车辆跨城市/跨门店经营不自动改变来源”“已引用品牌型号不能删除”等边界——删除与可见性在模型层是状态操作，不是行删除。

Sources: [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1613-L1616), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1607-L1610), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L217-L219), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L3204-L3205), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L24-L24), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L195-L195), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2370-L2370), [跨端共享业务定义.md](跨端共享业务定义.md#L10-L14)

### 2.7 迁移演进：从初始 schema 到分域扩展

演进历史保存在 `backend/prisma/migrations` 目录，第一个迁移是 `20260414120000_init`，紧随其后是 `20260415062852_sync_current_schema`，说明当前基线是“初始 + 同步”两步收敛而来。此后迁移呈明显的业务分域节奏：`20260914023734_static_parking` 引入静态停放，`20260919070959_commission_distribution` 与 `20260919072006_commission_order_snapshot` 引入分润与订单快照，`20261001090000_mall_foundation` 引入商城基础，`20261003120000_order_inventory_payment_decoupling` 把订单、库存与支付解耦，`20261014183000_vehicle_intake_at` 增加车辆入库时间，`20261015170000_vehicle_operating_assignments` 增加车辆经营分配。

```mermaid
timeline
  title 数据库模型关键演进节点
  2026-04 : 初始 schema 与同步收敛
  2026-09 : 静态停放 / 分润与订单快照 / 服务工单快照
  2026-10-01 : 商城基础与销售交易
  2026-10-03 : 订单·库存·支付解耦
  2026-10-14 : 车辆入库时间与 VIN 字段清理
  2026-10-15 : 车辆经营分配与服务包
```

迁移历史证明：模型是随业务域增量扩展的，不存在一次性大重构；阅读 schema 时应按业务域定位模型，而不是期待全局统一命名。

Sources: [backend/prisma/migrations/20260414120000_init](backend/prisma/migrations/20260414120000_init), [backend/prisma/migrations/20260415062852_sync_current_schema](backend/prisma/migrations/20260415062852_sync_current_schema), [backend/prisma/migrations/20260914023734_static_parking](backend/prisma/migrations/20260914023734_static_parking), [backend/prisma/migrations/20260919072006_commission_order_snapshot](backend/prisma/migrations/20260919072006_commission_order_snapshot), [backend/prisma/migrations/20261001090000_mall_foundation](backend/prisma/migrations/20261001090000_mall_foundation), [backend/prisma/migrations/20261003120000_order_inventory_payment_decoupling](backend/prisma/migrations/20261003120000_order_inventory_payment_decoupling), [backend/prisma/migrations/20261014183000_vehicle_intake_at](backend/prisma/migrations/20261014183000_vehicle_intake_at), [backend/prisma/migrations/20261015170000_vehicle_operating_assignments](backend/prisma/migrations/20261015170000_vehicle_operating_assignments)

## 三、共享业务对象的定义机制

### 3.1 契约文档：业务口径的单一事实源

根目录 `跨端共享业务定义.md` 是共享对象的业务口径源。它规定了共享对象的范围（订单、车辆、托管申请、车主自用、众筹项目与份额、分享推广、第三方渠道配置、企业团建需求、特惠套餐与优惠券、营地旅游保险与附加服务），并逐节给出共享主键与关键字段。例如订单共享主键是 `orderId` 与 `orderNo`，关键字段沿用小程序端命名 `pickupStoreId`、`returnStoreId`、`pickupTime`、`returnTime`、`vehicleId`；企业团建需求共享主键是 `id` 与 `requestNo`，基础字段包括 `companyName`、`contactName`、`contactPhone`、`businessScenario`、`vehicleCount`、`attendeeCount`、`startTime`、`endTime`、`pickupStoreId`、`returnStoreId`、`itinerary`、`budgetAmount`。

这些字段名与 schema 中的 `Order`、`EnterpriseBookingRequest` 模型列名一一对应，说明契约文档不是抽象描述，而是对实际列名的对外承诺。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L115-L125), [跨端共享业务定义.md](跨端共享业务定义.md#L187-L198), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1575-L1600), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1006-L1032)

### 3.2 代码源：TypeScript 枚举与结构化类型

共享状态码的代码源是 `miniprogram/types/enums.ts`。该文件头部明确声明“本文件定义跨端共享枚举类型，作为当前代码源”，并要求移动管理端与 PC 管理端保持一致，修改时必须同步更新跨端文档与接口契约。文件内按主题分组定义枚举：订单相关（`OrderStatus`、`OrderPaymentStatus`、`PaymentRecordStatus`、`PaymentMethod`）、车辆相关（`VehicleStatus`、`Transmission`、`FuelType`）、托管相关（`HostingType`、`HostingApplicationStatus`、`FulfillmentTaskType`、`FulfillmentTaskStatus`、`HostingVehicleStatus`、`WithdrawalStatus`）、用户相关（`UserType`、`UserStatus`、`MembershipTier`）、众筹、优惠券、社区、特惠租车。

结构化对象形态则分散在 `miniprogram/types` 目录，例如 `order.ts` 中定义 `OrderRecord`、`PaymentSummary`、`TransferProofRecord` 以及各类售后汇总结构；`order.ts` 头部也重申“共享状态码以 `miniprogram/types/enums.ts` 为准，字段形态以当前真实后端联调结果为准”。

Sources: [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L1-L9), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L11-L95), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L97-L152), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L154-L236), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L238-L381), [miniprogram/types/order.ts](miniprogram/types/order.ts#L1-L4), [miniprogram/types/order.ts](miniprogram/types/order.ts#L191-L200)

### 3.3 共享状态字典与数据库字段的映射

共享状态字典与数据库模型之间存在可验证的映射关系。下表选取三个代表对象，把契约文档的状态码列表与 schema 中承载状态的字段并列，说明“状态字典定义在代码层，存储在字符串列”。

| 对象 | 契约状态码（源） | 数据库承载字段 | 迁移/模型证据 |
| --- | --- | --- | --- |
| 租赁订单 | `pending/paid/confirmed/ready/in_use/completed/cancelled/refunded` | `Order.status`、`Order.inventoryDecisionStatus` | `status String`、`inventoryDecisionStatus String @default("pending")` |
| 履约任务 | `pending/accepted/in_progress/completed/cancelled` | `FulfillmentTask.status`、`FulfillmentTaskLog.previousStatus/nextStatus` | `status String @default("pending")`、日志记录前后状态 |
| 静态停放 | `PENDING_REVIEW/ACTIVE`、`UNPAID`、`NONE` 等 | `StaticParkingApplication.status/paymentStatus/refundStatus` | `status String @default("PENDING_REVIEW")`、`paymentStatus String @default("UNPAID")` |

这张表也暴露一个命名不一致：静态停放使用大写状态码，而订单与履约使用小写。共享定义文档对此没有统一强制，说明“字符串状态列 + 各业务域自行约定大小写”是当前事实。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L218-L257), [跨端共享业务定义.md](跨端共享业务定义.md#L331-L347), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1583-L1587), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2356-L2364), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2383-L2392), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L4023-L4030)

### 3.4 移动管理端新增对象不得污染共享定义

共享定义文档专门设置第 5 节，规定移动管理端可以新增但不得污染共享定义的对象：任务 `Task` 与异常单 `Incident`。任务推荐基础字段为 `taskId`、`taskType`、`sourceType`、`sourceId`、`orderId`、`vehicleId`、`storeId`、`priority`、`assigneeId`、`dueAt`；当前已落地任务类型为 `pickup`、`return`、`hosting_verify`。异常单推荐类型为 `accident`、`breakdown`、`rescue`、`violation`、`dispute`，状态为 `reported/dispatched/on_site/pending_decision/resolved/closed`。

在数据库层，`FulfillmentTask` 同时容纳 `orderId`、`cooperationServiceId`、`serviceWorkOrderId`、`hostingOwnerCarApplicationId` 等来源外键，并通过 `@@unique([cooperationServiceId, taskType])` 约束合作服务单的任务唯一性；`FulfillmentTaskLog` 记录 `operatorSource` 以区分 PC 与移动管理端操作来源。这样既支持多来源现场执行，又通过“任务状态不得替代共享订单状态”的显式规则，避免把任务状态写回 `Order.status`。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L312-L347), [跨端共享业务定义.md](跨端共享业务定义.md#L349-L380), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2345-L2380), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2383-L2398)

### 3.5 共享业务对象分组与数据库模型对应

把共享定义中的对象按数据库模型归组，可以得到下表。它既是阅读 schema 的导航，也是判断“新需求应落在哪张表”的依据。

| 共享对象组 | 契约锚点 | 数据库模型 |
| --- | --- | --- |
| 账号与权限 | 统一账号、角色、邀请 | `Account`、`AdminRolePermission`、`Session`、`DriverLicense` |
| 订单与支付 | 订单主键、金额口径、支付退款 | `Order`、`Payment`、`PaymentRefund`、`BusinessOnlinePayment`、`BusinessOnlineRefund` |
| 车辆与品牌 | 同一 `vehicleId`、车辆来源 | `Vehicle`、`BrandModelProfile`、`VehicleRentalPriceRule`、`VehicleOperatingAssignment` |
| 门店与经营 | 门店、跨店还车、经营分配 | `Store`、`StoreOperationLog`、`EnterpriseBookingRequest` |
| 托管与车主 | 托管申请、现场核验 | `HostingPurchaseApplication`、`HostingOwnerCarApplication`、`HostingVehicleBinding` |
| 履约与验收 | 任务、验收、电子签署 | `FulfillmentTask`、`FulfillmentTaskCompletionResult`、`VehicleAcceptance`、`VehicleAcceptanceSignature` |
| 服务与合作 | 服务目录、合作方、结算账户 | `ServiceCatalogItem`、`CooperationPartner`、`CooperationServiceOrder`、`CooperationSettlementAccount` |
| 媒体与内容 | 媒体引用、内容页、协议 | `FileAsset`、`FileAssetReference`、`ContentPage`、`AgreementVersion` |
| 营销与分佣 | 优惠券、邀请奖励、分佣 | `Coupon`、`UserCoupon`、`InviteRewardLedger`、`CommissionAllocation` |
| 静态停放与合同 | 套餐、申请、续费、合同 | `StaticParkingPlan`、`StaticParkingApplication`、`StaticParkingRenewal`、`ElectronicContract` |

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L115-L214), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L10-L10), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L135-L142), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1572-L1632), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2001-L2002), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2204-L2226), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1070-L1114), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1133-L1154), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L947-L1005), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2345-L2374), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2426-L2437), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2796-L2848), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L2850-L2868), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L3038-L3063), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L3155-L3189), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L3990-L4005), [backend/prisma/schema.prisma](backend/prisma/schema.prisma#L4134-L4166)

## 四、一致性维护机制

### 4.1 房车类型字典的四端同步

共享定义规定房车类型唯一代码源为 `miniprogram/types/vehicle-types.ts`，通过 `npm run sync:vehicle-types` 生成后端、PC 管理端和移动管理端副本，并用 `npm run check:vehicle-types` 校验一致性。该脚本读取小程序源文件，机械地写入 `backend/src/lib/vehicle-types.ts`、`admin-console/src/shared/vehicle-types.ts`，并把 TypeScript 转译为 `mobile-admin/utils/vehicle-types.mjs`；加 `--check` 时若生成内容不一致会抛出“房车类型未同步”错误。根 `package.json` 中确实存在 `sync:vehicle-types` 脚本定义。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L47-L54), [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L1-L28), [package.json](package.json#L38-L38)

### 4.2 当前可验证的一致性风险：字典表与代码源不一致

这里存在一个必须记录的风险。共享定义文档列出的标准房车类型包括 `motorhome_a/motorhome_b/motorhome_c/motorhome_t`、`travel_trailer`、`fifth_wheel`、`folding_trailer`、`truck_camper`、`campsite_trailer`、`mobile_home_wheeled`、`mobile_home_static`、`camping_vehicle`；但被声明为唯一代码源的 `miniprogram/types/vehicle-types.ts` 实际只导出 `motorhome_a/motorhome_b/motorhome_c` 与 `trailer_a/trailer_b/trailer_c/trailer_d` 七个值，标签为“A 型车/B 型车/C 型车/A 型拖挂/B 型拖挂/C 型拖挂/D 型拖挂”。同步生成的 `backend/src/lib/vehicle-types.ts` 与 `admin-console/src/shared/vehicle-types.ts` 与源文件完全一致，因此在代码层面四端是同步的，但**与共享定义文档的类型表不同步**。

这不是数据库问题，而是契约层内部的不一致：数据库 `Vehicle.vehicleType` 与 `BrandModelProfile.vehicleType` 只存字符串，不会阻止任何编码；真正的收口发生在 TypeScript 字典与后端校验。文档读者若按共享定义表理解类型，会与当前代码源产生偏差。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L28-L54), [miniprogram/types/vehicle-types.ts](miniprogram/types/vehicle-types.ts#L1-L16), [backend/src/lib/vehicle-types.ts](backend/src/lib/vehicle-types.ts#L1-L17), [admin-console/src/shared/vehicle-types.ts](admin-console/src/shared/vehicle-types.ts#L1-L17)

### 4.3 变更控制规则

共享定义的变更控制规则明确：任何共享状态码、共享字段命名变更，必须同步更新 `miniprogram/types/enums.ts`、`miniprogram/docs/小程序端API.md`、`docs/项目现状总览.md`；仅影响移动管理端执行链路的变更优先更新移动管理端主文档；历史文档不得再新增共享状态和字段定义。数据库 schema 的变更则通过 Prisma migration 落地，并由契约测试（如 `admin-data-scope.contract.test.ts`、`orders.contract.test.ts`、`commission-schema.contract.test.ts` 等）验证接口行为与模型约束。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L395-L402), [backend/prisma/migrations/20260415062852_sync_current_schema](backend/prisma/migrations/20260415062852_sync_current_schema), [backend/tests/orders.contract.test.ts](backend/tests/orders.contract.test.ts), [backend/tests/commission-schema.contract.test.ts](backend/tests/commission-schema.contract.test.ts)

## 五、阅读建议

若你关注“字段从哪里来、返回什么状态”，请继续阅读 [跨端契约与单一事实源](10-kua-duan-qi-yue-yu-dan-shi-shi-yuan)；若你关注“订单、库存与支付如何解耦”，请阅读 [租赁订单、库存与支付退款](12-zu-ren-ding-dan-ku-cun-yu-zhi-fu-tui-kuan)；若你关注“车辆来源与品牌车型库”，请阅读 [车辆主数据与品牌车型库](11-che-liang-zhu-shu-ju-yu-pin-pai-che-xing-ku)。

本页的核心结论是：**数据库模型是 PostgreSQL 关系事实源，共享业务对象是 TypeScript 与契约文档构成的语义事实源；二者通过后端路由与契约测试连接，而不是通过数据库枚举连接**。理解这一点，是阅读后续业务域页面的前提。