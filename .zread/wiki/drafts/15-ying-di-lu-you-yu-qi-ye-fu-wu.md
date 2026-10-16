本页解释房车场景里的三条独立业务线：营地预订、旅游线路报名、企业用车申请。它们都遵循同一套“公开端下单、管理端维护资源与订单、服务端保存金额与履约快照”的模式，但资源粒度、客户信息要求和后续状态机不同。阅读时可以先把三条线拆开，再通过数据模型和路由边界理解它们如何共享账号、门店、支付、佣金与供应商结算能力。

## 域定位与端侧分工

营地是“资源型预订”：管理端维护营地、营位类型与日历库存，用户选择日期、营位和入住人数生成待支付订单。旅游是“产品型报名”：管理端维护线路、团期和团期库存，用户选择团期、成人与儿童人数报名。企业服务是“询单型申请”：用户提交公司、联系人、车辆数、起止时间和结算偏好，管理端推进审批、合同、发票、授信与结算就绪状态。

```mermaid
graph TD
    Mini["小程序 / 用户端"]
    PC["PC 管理端"]
    PublicCampsite["/api/v1/campsites"]
    PublicTour["/api/v1/tours"]
    PublicEnterprise["/api/v1/enterprise-bookings"]
    AdminCampsite["/api/admin/v1/campsites"]
    AdminTour["/api/admin/v1/tours"]
    AdminEnterprise["/api/admin/v1/enterprise-bookings"]
    CampsiteDomain["营地资源 / 营位 / 日历 / 预订 / 支付 / 退款"]
    TourDomain["线路 / 团期 / 日历 / 报名 / 支付 / 退款 / 费用目录 / 供应商关系"]
    EnterpriseDomain["企业用车申请 / 门店 / 合同 / 发票 / 授信 / 结算"]

    Mini --> PublicCampsite
    Mini --> PublicTour
    Mini --> PublicEnterprise
    PC --> AdminCampsite
    PC --> AdminTour
    PC --> AdminEnterprise
    PublicCampsite --> CampsiteDomain
    PublicTour --> TourDomain
    PublicEnterprise --> EnterpriseDomain
    AdminCampsite --> CampsiteDomain
    AdminTour --> TourDomain
    AdminEnterprise --> EnterpriseDomain
```

公开端路由注册在 [app.ts](backend/src/app.ts#L186-L188)，管理端分别注册企业申请、营地和旅游路由，见 [app.ts](backend/src/app.ts#L226-L254)。公开营地列表只暴露 `status === 'active'`，旅游列表只暴露 `active` 且存在未取消团期的线路，企业申请则必须认证后按当前账号查询。

Sources: [campsites.ts](backend/src/routes/v1/campsites.ts#L147-L198), [tours.ts](backend/src/routes/v1/tours.ts#L205-L260), [enterprise-bookings.ts](backend/src/routes/v1/enterprise-bookings.ts#L59-L147), [app.ts](backend/src/app.ts#L186-L254)

| 路由命名空间 | 主要职责 | 访问边界 |
|---|---|---|
| `GET/POST /api/v1/campsites` | 营地列表、详情、预订、订单查询、支付 | 列表公开，写操作需认证；支付金额必须等于服务端应付金额 |
| `/api/admin/v1/campsites` | 营地、营位类型、日历、预订、退款 | 仅 `pc_admin`，创建和图片变更写入审计日志 |
| `GET/POST /api/v1/tours` | 线路列表、热门、推荐、团期、试算、报名 | 列表公开，试算公开，报名需认证 |
| `/api/admin/v1/tours` | 线路、团期、日历、供应商关系、退款 | 仅 `pc_admin`，创建和图片变更写入审计日志 |
| `GET/POST /api/v1/enterprise-bookings` | 我的企业用车申请、新建申请 | 需认证，创建前执行账号下单风险门禁 |
| `/api/admin/v1/enterprise-bookings` | 申请列表、汇总、代建、状态与就绪推进 | 仅 `pc_admin`，可按状态、场景、结算状态检索 |

Sources: [campsites.ts](backend/src/routes/campsites.ts#L240-L395), [tours.ts](backend/src/routes/tours.ts#L245-L394), [admin-enterprise-bookings.ts](backend/src/routes/admin-enterprise-bookings.ts#L121-L200)

## 核心数据模型

三条业务线的持久化对象都包含“资源主数据、可售单元、订单、支付单、退款单”五层结构。营地以营位类型和日期为可售单元，旅游以团期和团期日历为可售单元，企业服务没有标准订单，而是以 `EnterpriseBookingRequest` 作为申请主对象，并把合同、发票、授信、结算建模为四个就绪状态。

```mermaid
graph TD
    Campsite["Campsite 营地"] --> SiteType["CampsiteSiteType 营位类型"]
    SiteType --> SiteCalendar["CampsiteSiteCalendar 日库存"]
    SiteType --> Booking["CampsiteBooking 预订"]
    Booking --> Payment["CampsiteBookingPayment 支付"]
    Payment --> Refund["CampsiteBookingRefund 退款"]

    Tour["Tour 线路"] --> Batch["TourBatch 团期"]
    Batch --> TourCalendar["TourBatchCalendar 日库存"]
    Batch --> TourBooking["TourBooking 报名"]
    TourBooking --> TourPayment["TourBookingPayment 支付"]
    TourPayment --> TourRefund["TourBookingRefund 退款"]
    Tour --> FeeItem["TourFeeCatalogItem 费用目录"]
    Tour --> TourSupplier["TourSupplierLine 供应商关系"]
    Campsite --> CampsiteSupplier["CampsiteSupplierLine 供应商关系"]

    Enterprise["EnterpriseBookingRequest 企业申请"] --> PickupStore["Store 取车门店"]
    Enterprise --> ReturnStore["Store 还车门店"]
    Enterprise --> Readiness["合同 / 发票 / 授信 / 结算就绪"]
```

营地模型把订单价格拆成营位费、清洁费、保险、增值服务、优惠券折扣、总额与实际应付，并保存佣金计划、归因和供应商成本快照，见 [schema.prisma](backend/prisma/schema.prisma#L615-L781)。旅游模型在成人费、儿童费之外同样保存保险、增值服务、优惠券和各类快照，见 [schema.prisma](backend/prisma/schema.prisma#L783-L945)。企业申请模型记录公司、联系人、业务场景、车辆数、人数、时间范围、预算、门店与就绪状态，见 [schema.prisma](backend/prisma/schema.prisma#L1006-L1053)。

Sources: [schema.prisma](backend/prisma/schema.prisma#L615-L781), [schema.prisma](backend/prisma/schema.prisma#L783-L945), [schema.prisma](backend/prisma/schema.prisma#L1006-L1053)

| 维度 | 营地 | 旅游 | 企业服务 |
|---|---|---|---|
| 资源粒度 | 营地 + 营位类型 + 日库存 | 线路 + 团期 + 团期日库存 | 企业申请 + 取还车门店 |
| 下单粒度 | 入离日期、营位、人数 | 团期、成人与儿童人数 | 车辆数、人数、起止时间 |
| 强客户信息 | 联系人、手机号 | 身份证号、紧急联系人 | 公司、联系人、手机号 |
| 主要状态 | 待支付、已支付、已确认、入住、离营、完成 | 待支付、已支付、已确认、出发、完成 | 待处理、审核、通过、转化、取消 |
| 后续履约 | 管理端确认、入住、离营 | 管理端成团、出发、完成 | 合同、发票、授信、结算就绪 |

Sources: [schema.prisma](backend/prisma/schema.prisma#L676-L720), [schema.prisma](backend/prisma/schema.prisma#L854-L900), [schema.prisma](backend/prisma/schema.prisma#L1006-L1053)

## 营地资源与预订

公开端营地列表按热度、最低价和创建时间排序，并支持关键词、类型、价格区间、距离区间过滤；详情只返回 `active` 营地及 `active` 营位类型。创建预订在数据库事务内调用服务端下单逻辑，服务端先生成订单号、支付截止时间，并记录服务端重新计算的营位费、清洁费、保险、增值服务和优惠券金额，客户端不能直接提交应付金额。

```mermaid
stateDiagram-v2
    [*] --> pending_payment
    pending_payment --> cancelled: 用户取消
    pending_payment --> paid: 钱包或在线支付
    paid --> confirmed: 管理端确认
    confirmed --> checked_in: 已入住
    checked_in --> checked_out: 已离营
    checked_out --> completed: 完成
    paid --> refund_pending: 退款申请
```

支付接口要求支付方式归一化到 `wechat`、`alipay` 或 `balance`，并强制 `amount` 与订单 `actualAmount` 一致；钱包支付会先锁定业务单，再检查是否已有处理中的支付单，避免重复支付。取消接口只允许 `pending_payment` 状态取消，已支付订单只能进入退款流程，而不是直接取消。

Sources: [campsites.ts](backend/src/routes/v1/campsites.ts#L147-L198), [campsites.ts](backend/src/routes/v1/campsites.ts#L230-L282), [campsites.ts](backend/src/routes/v1/campsites.ts#L285-L399)

管理端维护营地时，创建默认落为 `inactive`，之后可以补充供应商类型、供应商产品、公告、富文本、设施、取消政策、图片和营位类型。营位类型保存面积、容量、价格和总库存，日历接口按日期维护 `available/closed` 与库存，并按日价格覆盖营位价格。营地和图片操作会同步 `FileAssetReference`，为媒体资产留下可追溯引用。

Sources: [campsites.ts](backend/src/routes/campsites.ts#L240-L395), [campsites.ts](backend/src/routes/campsites.ts#L677-L699), [schema.prisma](backend/prisma/schema.prisma#L656-L754)

## 旅游线路与报名

旅游公开端提供普通列表、热门列表、推荐列表、线路详情和团期列表。列表会过滤掉没有未取消团期的线路，详情只返回 `active` 线路、未取消团期和 `active` 费用目录项。试算接口根据团期成人价、儿童价、保险和增值服务重新计算成人费用、儿童费用、保险、服务费和总额，并返回费用明细，避免前端自行拼价。

```mermaid
stateDiagram-v2
    [*] --> recruiting: 创建团期
    recruiting --> confirmed: 达到成团条件
    confirmed --> departed: 出发
    departed --> completed: 行程完成
    recruiting --> cancelled: 取消
```

报名接口要求成人和儿童人数、联系人、身份证号、紧急联系人及紧急电话，生成 `pending_payment` 报名单。后端订单保存团期、费用拆分、优惠券、支付截止时间和佣金/供应商快照，后续状态由管理端确认、出发和完成，不能由公开端直接改写。旅游费用目录已迁移到增值费用中心，旧 `/fees` 路由返回 410，避免继续使用过期接口。

Sources: [tours.ts](backend/src/routes/v1/tours.ts#L205-L399), [tours.ts](backend/src/routes/v1/tours.ts#L287-L291), [schema.prisma](backend/prisma/schema.prisma#L854-L900)

管理端创建线路时校验 `maxPeople >= minPeople`，默认 `inactive`，保存标题、目的地、天数、成人价、儿童价、行程 JSON、价格包含/不包含、报名须知和取消政策。供应商关系只允许绑定 `businessType === 'tour'` 且 `active` 的供应商产品，并按 `(tourId, supplierProductId, role)` 唯一关系维护成本规则与有效时间。团期日历库存不能低于当前已报名人数。

Sources: [tours.ts](backend/src/routes/tours.ts#L245-L307), [tours.ts](backend/src/routes/tours.ts#L701-L719), [schema.prisma](backend/prisma/schema.prisma#L2667-L2705)

## 企业用车申请

企业服务不先创建订单，而是创建 `EnterpriseBookingRequest`。公开端支持查询“我的申请”和新建申请，申请包含公司、联系人、手机号、业务场景、车辆数、人数、起止时间、取还车城市或门店、行程、预算、合同/发票/授信要求与结算方式。创建前先执行账号下单风险门禁，并在 `metadata` 中记录 `source: 'miniprogram'`、风险等级和风险标签。

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> reviewing: 管理端受理
    reviewing --> approved: 审批通过
    reviewing --> rejected: 驳回
    approved --> converted: 转化正式订单/方案
    approved --> cancelled: 取消
```

业务场景固定为 `enterprise_rental`、`team_building`、`event_support`、`long_term_contract`，结算方式固定为线下银行转账、平台余额或月结。管理端列表返回申请数据、分页、状态计数、预算汇总和 blocked 就绪数量，可按状态、业务场景、结算状态和关键词筛选；代建申请时如果未传账号，会回退到最早的可用客户账号，并校验取还车门店存在。

Sources: [enterprise-bookings.ts](backend/src/routes/v1/enterprise-bookings.ts#L12-L31), [enterprise-bookings.ts](backend/src/routes/v1/enterprise-bookings.ts#L59-L147), [admin-enterprise-bookings.ts](backend/src/routes/admin-enterprise-bookings.ts#L12-L54), [admin-enterprise-bookings.ts](backend/src/routes/admin-enterprise-bookings.ts#L121-L200)

## 共享支撑与边界

营地预订和旅游报名在订单层都保存 `commissionPlanId`、`commissionPlanVersion`、`commissionFeeSnapshot`、`attributionSnapshot`、`supplierCostSnapshot`，因此后续分润、渠道归因、供应商结算和退款调整可以依赖订单创建时的快照，而不是重新读取当前配置。营地退款还通过管理端路由调用佣金退款调整和邀请奖励恢复，说明这三条线会与财务、营销域共享资金事实。

Sources: [schema.prisma](backend/prisma/schema.prisma#L676-L720), [schema.prisma](backend/prisma/schema.prisma#L854-L900), [campsites.ts](backend/src/routes/campsites.ts#L14-L15), [tours.ts](backend/src/routes/tours.ts#L13-L14)

本页不展开支付网关、财务分润、供应商结算和增值费用中心实现。继续阅读时可从 [租赁订单、库存与支付退款](12-zu-ren-ding-dan-ku-cun-yu-zhi-fu-tui-kuan) 看通用支付与退款边界，从 [财务分润与供应商结算](18-cai-wu-fen-run-yu-gong-ying-shang-jie-suan) 看订单快照如何进入分润与结算，从 [统一接待与客户服务](20-tong-jie-dai-yu-ke-hu-fu-wu) 看企业询单后的客服跟进链路。