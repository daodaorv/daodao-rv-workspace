本页聚焦"订单执行之后"的三条互相咬合的链路：**履约任务（FulfillmentTask）**用于驱动取车、还车、整备、托管核验等现场作业；**售后异常（OrderIncidentReport）**用于记录事故、故障、救援、违章与争议，并衍生出责任结案、费用复核与供应商结算；**统一车辆验收签署（VehicleAcceptance）**则将现场验车结果固化为可双方签署、可打印、可追溯的证据链。理解这三者，关键是理解它们共享同一套状态机、同一套私有 OSS 媒体绑定规则，以及同一套"行锁 + 版本号 + 内容哈希"的并发与防篡改约定。

## 领域全景与模块边界

后端把这一领域拆成三条相对独立的注册入口：`registerAdminFulfillmentRoutes` / `registerOpsFulfillmentRoutes` 负责履约任务，`registerAdminOrderAftersaleRoutes` 负责售后子域，`registerVehicleAcceptanceDraftRoutes` / `registerCustomerAcceptanceRoutes` 负责验收签署。售后子域自身由七个文件组成，各自导出"注册函数"而非直接注册路由，最终由 `admin-order-aftersale.ts` 统一装配，这种"一文件一注册器"的写法便于按权限与测试粒度拆分。

治理入口文件本身没有任何业务逻辑，只是一张路由装配清单，列出续租审核、异常单增删改查、责任结案、费用复核、税务核验、供应商结算与对账导出等全部端点，因此它是理解售后子域边界的最佳索引。

Sources: [admin-order-aftersale.ts](backend/src/routes/admin-order-aftersale.ts#L1-L31)

履约任务的路由层定义了四个核心枚举集合：任务类型（取车 `pickup`、还车 `return`、自有车现场核验 `hosting_verify`、异常跟进 `incident_followup` 等）、异常任务类型集合 `INCIDENT_TASK_TYPES`、任务状态（待接单 / 已接单 / 处理中 / 已完成 / 已取消）以及订单状态映射表。这些常量是后续所有校验、审计与前端展示的单一事实源。

Sources: [fulfillment.ts](backend/src/routes/fulfillment.ts#L27-L93)

验收内容模板同样以常量形式集中声明：五个必检项（车身外观与玻璃、轮胎与仪表、内饰及清洁、房车电器与水路、钥匙证件及随车物品）由 `ACCEPTANCE_CHECKS` 定义，并通过 Zod schema 强制"恰好五项且不重复"，从数据层杜绝了漏检与重复项。

Sources: [vehicle-acceptance-content.ts](backend/src/services/vehicle-acceptance-content.ts#L4-L39)

下面的关系图刻画了三个子域之间的依赖方向——履约任务是中心，售后异常会创建履约任务，验收签署则挂在履约任务的订单节点上。

```mermaid
graph TD
  A["OrderIncidentReport<br/>售后异常单"] -->|createTask 派生| B["FulfillmentTask<br/>履约任务"]
  B -->|pickup/return/hosting_verify| C["VehicleAcceptance<br/>统一验收单"]
  C -->|双方签署完成| D["FulfillmentTask.status = completed"]
  B -->|完成时回写| E["Order / Vehicle 状态"]
  A --> F["OrderIncidentResolutionLedger<br/>责任结案"]
  A --> G["OrderIncidentExpenseReview<br/>费用复核"]
  G --> H["OrderIncidentVendorSettlementLedger<br/>供应商结算"]
  F -->|settled 触发| I["Wallet / FinancialPosting"]
  H -->|paid 记录| J["转账凭证私有媒体"]
```

## 履约任务的生命周期与状态机

履约任务的状态迁移集合极小但严格：`accepted` 只能从 `pending`/`accepted` 进入，`in_progress`/`completed`/`cancelled` 则只能从 `pending`/`accepted`/`in_progress` 进入。`assertFulfillmentTaskStatusTransition` 通过查表实现这一约束，任何非法迁移都会被拒绝。

Sources: [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L13-L18), [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L459-L463)

任务创建时会对订单状态做类型匹配：`pickup` 只允许 `confirmed`/`ready` 订单，`return` 只允许 `in_use` 订单，异常与整备类任务则允许 `confirmed`/`ready`/`in_use`/`completed`。同时同一订单同一类型若已存在开放任务，将直接返回 409，避免重复建单。

Sources: [fulfillment.ts](backend/src/routes/fulfillment.ts#L576-L594), [fulfillment.ts](backend/src/routes/fulfillment.ts#L961-L973)

状态变更的核心写路径 `updateTaskStatusForActor` 体现了本领域最重要的并发约定：在事务内先对 `FulfillmentTask` 行加锁，再比对当前 `status` 与 `assigneeId` 是否与进入时一致，不一致即 409 要求刷新。这保证了"读—判—写"之间的原子性。

Sources: [fulfillment.ts](backend/src/routes/fulfillment.ts#L703-L743)

在完成态，任务会触发一串联动写入：绑定私有媒体资产、写入完成结果、同步订单与车辆状态，并在 `admin_console` 来源时补写 `AdminAuditLog`。完成结果的审计元数据包含状态流转串（如 `pending->completed`）、附件数量与是否含托管入库信息。

Sources: [fulfillment.ts](backend/src/routes/fulfillment.ts#L780-L826), [fulfillment.ts](backend/src/routes/fulfillment.ts#L680-L700)

任务的业务价值集中体现在 `syncFulfillmentOrderAfterTaskCompletion`：取车任务完成会把订单置为 `in_use`、车辆置为 `rented`，并自动生成一条还车任务；还车任务完成会把订单置为 `completed`、车辆置为 `maintenance`、释放车辆锁，并派生整备任务；整备任务完成则把车辆置回 `available` 并写入一条 `VehicleOperationRecord`。

Sources: [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L638-L750)

```mermaid
stateDiagram-v2
  [*] --> pending: 创建任务
  pending --> accepted: 接单
  accepted --> in_progress: 开始执行
  pending --> in_progress
  pending --> completed
  accepted --> completed: 现场完成（需验收/证据）
  in_progress --> completed
  pending --> cancelled
  accepted --> cancelled
  in_progress --> cancelled
  completed --> [*]
```

值得单独说明的是"派生任务复用"策略：`createOrReuseOrderTask` 在创建还车/整备任务前，会先查找同订单同类型的开放任务，若已存在则复用并在指定了新人时更新指派人，而不是无脑新建。

Sources: [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L330-L392)

## 履约证据与私有媒体绑定

完成取车、还车或整备任务时，后端会执行硬性证据校验：必须有验车说明、至少一个验车单条目、且至少一张现场照片附件，三者缺一即 400。这避免了"空完成"这类审计不可追溯的场景。

Sources: [fulfillment.ts](backend/src/routes/fulfillment.ts#L617-L666)

所有履约证据都必须来自当前任务的私有 OSS 上传：`bindFulfillmentPrivateAssets` 会校验资产的上传人、存储提供方（必须是 `oss`）与对象前缀，并进一步用 `matchesMediaObjectKey` 核验 `domain=fulfillment`、`entityId=taskId`、`purpose=evidence`、`visibility=private`。任何 URL 或本地临时路径都会被拒绝。

Sources: [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L222-L263)

证据上传入口同样受状态约束——只能在任务处于开放状态时上传，且后台与作业端分别提供了独立的路由前缀（`/v1/fulfillment/tasks/:id/evidence/upload` 与 `/v1/tasks/:id/evidence/upload`）。

Sources: [fulfillment.ts](backend/src/routes/fulfillment.ts#L1058-L1073), [fulfillment.ts](backend/src/routes/fulfillment.ts#L1171-L1187)

## 托管核验与入库快照

当 `hosting_verify` 类任务完成时，`assetIntake` 是必填项，系统会调用 `syncHostingAssetIntake` 完成一次"资产入库"事务：校验车辆存在、属于同一门店、车牌一致、未退役且已勾选托管业务形态，并确认没有其他车主的有效绑定，随后更新车辆、创建/复用 `HostingVehicleBinding`，并把申请置为 `verified`、写入 `assetSnapshot`。

Sources: [fulfillment.ts](backend/src/routes/fulfillment.ts#L784-L799), [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L496-L636)

托管核验任务还提供了"候选车辆"查询，其筛选条件同样严格：车辆状态非 `retired`、有车牌、`businessForms` 包含 `hosting`，且不存在归属其他账户的有效绑定。

Sources: [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L128-L163)

## 验收签署（VehicleAcceptance）的核心模型

验收内容 `acceptanceContentSchema` 是一套强约束的验车快照：模板版本锁定为 `vehicle-acceptance-v1`，包含里程、油量、电量、水量百分比、五项检查结果、照片数组、损坏数组与结论。照片位置限定为车头/车尾/左侧/右侧/内饰/仪表等八种，损坏记录包含"未核实/既有/新增或加重"三种对比状态。

Sources: [vehicle-acceptance-content.ts](backend/src/services/vehicle-acceptance-content.ts#L12-L39)

内容哈希由 `acceptanceContentHash` 通过对 schema 规范化后的 JSON 做 SHA-256 生成，注释明确指出其目的是拒绝客户端夹带订单、车辆、签署或费用字段。这个哈希是后续所有签署、打印、纸签复核一致性校验的锚点。

Sources: [vehicle-acceptance-content.ts](backend/src/services/vehicle-acceptance-content.ts#L53-L56)

`acceptanceReadiness` 定义了"可否冻结"的可读性规则：里程必填、五项检查不得为 `unchecked`、异常项必须填写说明、必须包含六个方位的车况照片、每处损坏必须有全景与特写照片、结论不能为 `pending`；若结论为 `refused` 或 `exception`，或结论为 `normal` 但存在异常项，都会形成阻断性问题。

Sources: [vehicle-acceptance-content.ts](backend/src/services/vehicle-acceptance-content.ts#L58-L77)

## 验收草稿、冻结、签署与完成

验收单的生命周期由一组版本化端点驱动。草稿保存（`PUT .../acceptance`）在事务内加任务行锁，禁止在节点结束后修改，且加入了"同一操作者丢响应后的重试不新增版本"的幂等策略；每次保存都会写入一条 `VehicleAcceptanceRevision` 与任务日志。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L205-L250)

冻结（`POST .../acceptance/freeze`）先跑 `acceptanceReadiness`，存在任何问题即 400 并返回逐条原因；通过后状态转为 `awaiting_signatures`，此时内容不可再改。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L252-L272)

双方签署分为员工与客户两个角色。签名 schema 要求 `confirmed=true` 且笔迹有效：`strokes` 至少一段、总点数在 12 到 10000 之间，且横纵跨度下限防止"直线式空签名"。签署时再次校验版本与哈希一致，已存在同角色签名时不允许覆盖。

Sources: [acceptance-signature.ts](backend/src/services/acceptance-signature.ts#L1-L15), [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L280-L303)

完成判定由 `completeAcceptanceIfReady` 统一承担：先校验订单节点仍开放，再统计当前版本与哈希下的签名数量，达到两个即置为 `completed`，并把任务置为完成、写入完成结果，最后分别走合作服务履约或订单履约同步。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L305-L330)

客户侧拥有独立的只读与操作端点：按订单查询验收单、查看单条验收单（含已通过的纸签证据）、签署与拒签。拒签会记录 `acceptance_refused` 日志并把状态置为 `disputed`，同时附带至少五字的异议原因。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L332-L389)

## 纸签回传、复核与版本更正

当现场采用纸质签署时，流程是"上传纸签照片 → PC 复核"。上传端点要求页面数、角色、签署时间完整，且每页恰好一张清晰照片、签署时间不得晚于当前；每张照片都绑定到 `acceptancePaperKind(taskId)` 这类归属任务的私有资产。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L84-L96)

纸签复核必须由 PC 管理员执行且"上传人与复核人必须不同"。通过前必须勾选四项核验：全部页面、签署身份、版本一致、无手工改写；通过时会把对应角色写为 `mode='paper'` 的签名，从而与线上签署共享同一套完成判定。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L97-L135)

版本更正（`reopen`）同样由 PC 管理员操作，要求提交当前版本与至少五字的更正原因；事务内会把验收版本号 +1、状态回退为 `draft`，并写入一条新 revision，但保留历史签名（元数据中标记 `priorSignaturesRetained: true`）。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L136-L154)

## 打印输出

打印端点支持 `a4` 与 `thermal80` 两种格式，并要求指定验收版本。只有当验收单处于 `awaiting_signatures` 或 `completed` 且版本匹配时才允许打印；A4 格式会加载全部照片并限制总量不超过 30MB，超过时提示改用线上签署。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L155-L175)

## 售后异常单与任务派生

售后异常单支持事故、故障、救援、违章、争议五种类型，可通过订单 ID 或订单号定位订单，且仅在订单处于 `paid`/`confirmed`/`ready`/`in_use`/`completed` 时才允许新建。创建时记录图片资产、联系电话、位置，并绑定私有媒体、写入订单状态日志与审计日志。

Sources: [incidents.ts](backend/src/routes/aftersale/incidents.ts#L26-L73), [incidents.ts](backend/src/routes/aftersale/incidents.ts#L503-L601)

异常单的列表接口会实时聚合三类台账的汇总：责任结案（按状态、理赔状态、金额维度）、费用复核（按状态、金额、税额）与供应商结算（按状态、应付、已付、税额），这套汇总由 `buildIncidentAftersaleSummaryMap` 并行查询后聚合生成。

Sources: [incidents.ts](backend/src/routes/aftersale/incidents.ts#L184-L271), [incidents.ts](backend/src/routes/aftersale/incidents.ts#L452-L500)

状态更新端点（`PATCH /v1/orders/incidents/:id/status`）是关键联动点：当 `createTask=true` 时，会在同一事务内创建履约任务，并通过 `ensureUnifiedServiceWorkOrder` 生成统一服务工单、回填 `serviceWorkOrderId`；同时可选创建车辆运营记录、更新车辆状态、写入订单日志与审计日志。

Sources: [incidents.ts](backend/src/routes/aftersale/incidents.ts#L631-L784)

系统还会按异常类型推荐处置模板：事故派生"勘察 + 维修"、故障派生维修、救援派生跟进、违章派生跟进，每个模板都带默认的任务类型、车辆状态与运营记录类型。

Sources: [incidents.ts](backend/src/routes/aftersale/incidents.ts#L309-L411)

## 责任结案与资金联动

责任结案台账覆盖责任主体（客户/平台/车主/第三方/共担/未知）、理赔状态、索赔金额、补偿类型（退款/优惠券/钱包余额/线下）与保证金扣减。当状态置为 `settled` 时，系统按补偿类型触发不同的资金动作。

Sources: [resolutions.ts](backend/src/routes/aftersale/resolutions.ts#L33-L60)

若补偿类型为 `wallet_credit` 且有金额，则在事务内增加账户余额、写入 `INCOME` 钱包流水并生成 `incident_wallet_compensation` 的财务凭证；若涉及保证金扣减，会查找有效的担保台账与钱包冻结记录，校验足额后扣减余额、更新担保与冻结状态，并生成 `guarantee_deduct` 凭证。两条路径都使用幂等键防止重复入账。

Sources: [resolutions.ts](backend/src/routes/aftersale/resolutions.ts#L335-L488)

理赔回调端点会校验"已核准金额不得超过索赔金额"，并通过 `findFinancialPostingByChannel` 做渠道去重，防止同一渠道交易号重复入账。

Sources: [resolutions.ts](backend/src/routes/aftersale/resolutions.ts#L529-L579)

## 费用复核、税务核验与供应商结算

费用复核支持维修发票/报价、清洁发票、检测报告与其他类型，新建后状态为 `pending`。审核端点只能处理 `pending` 记录，通过则置 `approved`、拒绝则置 `rejected`，均写入审计日志。税务核验只能在费用已核准后进行，且标记为"有效"时必须有发票号。

Sources: [expenses.ts](backend/src/routes/aftersale/expenses.ts#L25-L45), [expenses.ts](backend/src/routes/aftersale/expenses.ts#L300-L370)

费用凭证有独立的 PDF 强校验：必须是 `application/pdf` 且缓冲区以 `%PDF-` 开头，最大 20MB；资产描述符会用正则约束业务 ID 的合法字符集，防止路径穿越。

Sources: [expenses.ts](backend/src/routes/aftersale/expenses.ts#L49-L70)

供应商结算以"费用 → 结算"一对一关系建立：只有费用状态为 `approved` 才可创建结算，且同一费用已存在结算即 409。付款凭证端点要求结算处于 `confirmed`，并校验已付金额不得超过应付金额，通过后置为 `paid` 并记录付款方式、流水号与付款凭证资产。

Sources: [vendor-settlements.ts](backend/src/routes/aftersale/vendor-settlements.ts#L227-L302), [vendor-settlements.ts](backend/src/routes/aftersale/vendor-settlements.ts#L318-L393)

## 对账导出

售后对账导出端点将费用复核与供应商结算两类记录合并为一张 CSV，支持按时间区间、状态、费用类型、订单号与供应商名筛选，限定每次最多 500 条，并生成 `ASX` 前缀的导出编号。字段包含类别、单号、订单号、事故单号、费用类型、供应商、发票号、金额、应付与税额等。

Sources: [reconciliation.ts](backend/src/routes/aftersale/reconciliation.ts#L12-L123), [reconciliation.ts](backend/src/routes/aftersale/reconciliation.ts#L125-L180)

## 跨子域的公共约束

售后与验收共享同一套私有媒体绑定思想：`bindAftersalePrivateAssets` 要求资产为 `oss` 存储、对象键以私有 aftersale 前缀开头，并核验 `domain=aftersale` 与对应的 `entityId`/`purpose`/`visibility`。用途枚举涵盖 `evidence`、`attachment`、`invoice`、`settlement`、`transfer-proof`，源码注释明确说明"接受 URL 会绕过私有读取的归属与授权校验"。

Sources: [shared.ts](backend/src/routes/aftersale/shared.ts#L165-L202)

整个领域还有一条贯穿性的数据脱敏规则：`assertVinFreeJson` 会递归遍历提交的 JSON，一旦发现 `vin`/`vehicle_vin` 字段或 VIN 来源标记即返回 400，确保业务资料中不夹带 VIN。这一约束同时作用于履约完成结果与托管入库数据。

Sources: [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L169-L181), [fulfillment-service.ts](backend/src/services/fulfillment-service.ts#L401-L417)

验收功能整体受 `UNIFIED_ACCEPTANCE_ENABLED` 开关保护，未完成上线验收时所有相关端点返回 503；合作服务相关的验收还额外受 `COOPERATION_MANAGEMENT_ENABLED` 控制。访问控制则按角色区分：客户只能访问本人订单、PC 管理员受数据范围限制、移动端管理员只能操作分配给自己的任务。

Sources: [vehicle-acceptance.ts](backend/src/routes/vehicle-acceptance.ts#L35-L78)

## 前端呈现与测试锚点

后台控制台的履约与售后页面均配有 Playwright 流程与 API 契约测试（`fulfillment-page-flow`、`admin-aftersale-page-flow`、`admin-aftersale.api`、`fulfillment-task-focus`、`fulfillment-evidence-ui`），验收签署另有 `acceptance-signature-pad` 与 `acceptance-print` 专用用例。移动端管理侧由 `mobile-admin/pages/tasks` 与 `service-work-orders` 承担现场操作，并复用 `AcceptanceSignaturePad.vue`、`AcceptancePaperPanel.vue`、`VehicleAcceptanceDraft.vue` 三个组件。

Sources: [admin-console/tests/acceptance-signature-pad.spec.ts](admin-console/tests/acceptance-signature-pad.spec.ts), [mobile-admin/components/AcceptanceSignaturePad.vue](mobile-admin/components/AcceptanceSignaturePad.vue)

## 阅读建议

若你把本页作为起点，建议按以下顺序继续：先看 [租赁订单、库存与支付退款](12-zu-ren-ding-dan-ku-cun-yu-zhi-fu-tui-kuan)，理解履约任务所驱动的订单状态机上游；再看 [托管、车主核验与静态停放](13-tuo-guan-che-zhu-he-yan-yu-jing-tai-ting-fang)，补齐 `hosting_verify` 与资产入库的业务背景；随后阅读 [财务分润与供应商结算](18-cai-wu-fen-run-yu-gong-ying-shang-jie-suan)，理解售后费用与结算如何汇入财务体系；最后通过 [媒体资源与 OSS 闭环](22-mei-ti-zi-yuan-yu-oss-bi-huan) 深入本页反复引用的私有资产绑定与校验机制。