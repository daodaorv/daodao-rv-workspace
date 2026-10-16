本页把“商城、销售与众筹”作为一个销售增长域解释：商城车源负责展示、报价与获客，销售订单负责成交锁车与交付，寄售委托负责二手车源授权与结算前提，众筹则覆盖车型项目、认购、份额转让与收益记录。阅读时重点关注四个不变量：版本化内容、真实资源绑定、状态机驱动、交易快照与审计留痕。

Sources: [mall.ts](backend/src/routes/v1/mall.ts#L18-L83), [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L16-L127), [crowdfunding-service.ts](backend/src/services/crowdfunding-service.ts#L755-L901)

## 域边界与核心模型

商城与销售在主后端拆成面向客户、平台管理、门店现场三类路由：`v1/mall` 提供公开车源浏览、线索、看车预约、卖车申请；`admin-mall` 提供车源、线索、预约、寄售委托和结算复核；`ops-mall` 提供交付任务和到店结果登记；`admin-sales-orders` 提供销售交易订单。众筹则在 `v1/crowdfunding` 与 `admin/v1/crowdfunding` 分别服务 C 端参与和 PC 审核、台账。

| 路由命名空间 | 主要职责 | 关键边界 |
|---|---|---|
| `v1/mall` | 公开车源列表/详情、咨询线索、看车预约、卖车申请 | 列表只返回 `published`，写操作需认证 |
| `admin-mall` | 车源/线索/预约管理、寄售委托、评估、结算复核 | 平台或门店数据范围，重要动作写审计日志 |
| `ops-mall` | 交付任务、交付凭证、到店结果 | 现场人员需绑定门店，`mobile_admin` 只看到本人任务 |
| `v1/sales-orders` | 创建销售订单、锁车、预售关联车辆、状态推进 | 平台授权，成交时对车源 `FOR UPDATE` 并锁定 |
| `v1/crowdfunding` | 车型列表、项目创建/浏览、认购、份额市场、收益提现 | 认购需风险确认，份额购买仅支持钱包 |
| `admin/v1/crowdfunding` | 车型维护、项目审核、认购订单、份额台账 | 仅 `pc_admin`，操作写入审计日志 |

Sources: [admin-mall.ts](backend/src/routes/admin-mall.ts#L10-L30), [ops-mall.ts](backend/src/routes/ops-mall.ts#L7-L75), [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L35-L127), [crowdfunding-projects.ts](backend/src/routes/crowdfunding-projects.ts#L113-L133)

```mermaid
graph TD
    Vehicle["Vehicle 真实车辆档案"]
    Listing["SalesListing 商城车源"]
    Quote["SalesListingQuote 报价版本"]
    Revision["SalesListingRevision 展示版本"]
    Lead["SalesLead 销售线索"]
    Appointment["VehicleViewingAppointment 看车预约"]
    Mandate["ConsignmentMandate 寄售委托"]
    Order["SalesTransactionOrder 销售订单"]
    CFModel["CrowdfundingModel 众筹车型"]
    CFProject["CrowdfundingProject 众筹项目"]
    Subscription["CrowdfundingSubscription 认购份额"]
    ShareListing["CrowdfundingShareListing 份额挂单"]

    Vehicle --> Listing
    Listing --> Quote
    Listing --> Revision
    Listing --> Lead
    Lead --> Appointment
    Vehicle --> Mandate
    Mandate --> Listing
    Listing --> Order
    Order -->|锁定/成交| Vehicle
    CFModel --> CFProject
    CFProject --> Subscription
    Subscription --> ShareListing
    ShareListing -->|成交| Subscription
```

Sources: [mall.ts](backend/src/routes/v1/mall.ts#L100-L131), [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L65-L91), [crowdfunding-service.ts](backend/src/services/crowdfunding-service.ts#L987-L1052)

## 商城车源、报价与展示版本

商城车源类型固定为 `new_stock`、`new_preorder`、`used`，状态集合为 `draft → pending_review → approved → published → reserved → sold/delivered/off_shelf`。公开接口只暴露 `published` 车源，并通过 `publicListing` 选择已发布展示版本、公开快照和已发布报价，避免把内部版本与审核字段直接发给客户。

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> pending_review: 提交审核
    pending_review --> approved: 审核通过
    pending_review --> draft: 驳回
    approved --> published: 发布
    approved --> draft: 撤回
    published --> reserved: 成交锁定
    published --> off_shelf: 下架
    reserved --> off_shelf: 取消/超时释放
    reserved --> delivered: 交付完成
```

车源内容采用“展示版本 + 报价版本”双版本流：展示编辑先落为待审核版本，审核通过后由发布动作提升为线上版本；报价独立版本化，发布成交时要求报价为 `published` 且未过期。这里的核心价值是内容修改和上线生效解耦，避免运营审核尚未完成前污染公开页面。

Sources: [admin-mall.ts](backend/src/routes/admin-mall.ts#L10-L11), [mall.ts](backend/src/routes/v1/mall.ts#L45-L83), [15-fang-che-shang-cheng-yu-ji-shou.md](.zread/wiki/versions/2026-10-08-212343/15-fang-che-shang-cheng-yu-ji-shou.md#L59-L94)

## 客户销售入口：线索、看车预约与卖车申请

客户侧写入口集中在 `v1/mall`。销售线索 `SalesLead` 是咨询转化载体，客户可从车源详情发起咨询，也可在看车预约流程中自动创建线索。看车预约使用 `(accountId, idempotencyKey)` 幂等键加 `requestDigest` 防篡改，再通过账号级和门店级 advisory lock 串行化容量占用检查，防止同一时段超卖。

卖车申请要求 `vehicleId` 与 `brandModelText` 至少提供一个，且 schema 使用 `.strict()` 拒绝客户端伪造额外字段；同一账号同一车辆只允许存在一条 `submitted/reviewing` 申请。申请图片走受控 OSS 私密资产引用，客户端不能直接提交 URL，只能通过上传接口写入资产引用。

Sources: [mall.ts](backend/src/routes/v1/mall.ts#L85-L93), [mall.ts](backend/src/routes/v1/mall.ts#L100-L131), [mall.ts](backend/src/routes/v1/mall.ts#L147-L166)

## 寄售委托与销售成交

寄售委托是二手车源进入商城的授权前提，状态机覆盖 `submitted → evaluating → pending_authorization → authorized → vehicle_linked → listed → sold → settlement_pending → settled`。授权复核支持电子合同和纸质凭证两条路径：电子合同必须业务类型、业务 ID、车主账号、门店全部匹配，且合同经办人与复核人分离；纸质凭证必须落到当前人员上传的受控资产。

创建销售订单时，平台先对车源行加锁，再校验车源 `published`、报价已发布且未过期、成交金额与当前报价一致、寄售授权有效；通过条件更新把车源从 `published` 原子改为 `reserved`，防止并发重复成交。订单同时保存 `resourceSnapshot`、`listingSnapshot`、`consignmentSnapshot` 和费用快照，使后续车源或委托变更不影响成交事实追溯。

Sources: [admin-mall.ts](backend/src/routes/admin-mall.ts#L118-L152), [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L50-L127), [15-fang-che-shang-cheng-yu-ji-shou.md](.zread/wiki/versions/2026-10-08-212343/15-fang-che-shang-cheng-yu-ji-shou.md#L96-L139)

## 销售订单状态与资源锁定

销售订单状态为 `draft → pending_payment → paid → delivered → completed`，另有 `cancelled/refunded`。通用状态接口只允许 `draft → pending_payment/cancelled` 和 `pending_payment → cancelled`；`paid/delivered/completed/refunded` 必须由支付、交付、退款业务事件产生，不能通过后台手工登记。取消订单会释放 `VehicleSalesReservation`，并把仍处于 `reserved` 的车源退回 `off_shelf`。

预售订单与实车销售分开处理：预售不能填写车辆编号，只能绑定 `brandModelProfileId`；后期通过 `/vehicle` 接口关联真实交付车辆时，要求车型资料一致且订单仍处于可交付状态。商城现场交付任务则要求人员、门店、任务、订单四者一致，交付凭证必须是当前人员上传的受控资产。

Sources: [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L128-L162), [admin-sales-orders.ts](backend/src/routes/admin-sales-orders.ts#L163-L200), [ops-mall.ts](backend/src/routes/ops-mall.ts#L22-L46)

## 众筹车型与项目审核

众筹域以 `CrowdfundingModel` 为资产主数据，PC 端维护车型采购价、建议份数、每份金额、预计月收益、年化、推荐位和媒体资产；公开端只读取 `status === 'active'` 的车型。项目创建时固定在 `pending`，PC 审核通过后才进入 `funding` 并生成 `startTime/endTime`，驳回则写入 `reviewRemark`。项目本身不直接收付款，认购记录维护份额和募集进度。

```mermaid
stateDiagram-v2
    [*] --> pending: 发起项目
    pending --> funding: PC 审核通过
    pending --> rejected: PC 驳回
    funding --> funding: 继续认购
    funding --> success: soldShares 达到 totalShares
    success --> [*]
```

参与认购前必须提交最新风险揭示版本、精确风险确认文本和三项适当性回答；服务端用固定版本号 `crowdfunding-risk-v1` 校验，避免客户端绕过风险流程。项目详情响应内置 `riskDisclosure`，前端因此无法只展示金额而忽略风险说明。

Sources: [crowdfunding-service.ts](backend/src/services/crowdfunding-service.ts#L17-L37), [crowdfunding-service.ts](backend/src/services/crowdfunding-service.ts#L251-L283), [crowdfunding-service.ts](backend/src/services/crowdfunding-service.ts#L755-L901)

## 份额挂牌、转让与收益

份额转让采用挂单模型：持有份额可按原项目参考价或自定义价挂牌，`createCrowdfundingShareListing` 会冻结该认购单下未挂牌份额，避免重复挂牌；挂单只能由卖方取消，成交后不可撤销。购买挂单仅支持钱包余额支付，服务端先原子更新挂单为 `completed`，再校验买方可用余额，随后在同一事务内完成买方扣减、卖方增加、双方钱包流水、原认购份额扣减、买方新认购记录和卖方 `share_transfer` 收入记录。

收益记录区分 `available/pending_withdrawal/withdrawn`，提现创建时会按时间顺序冻结 `CrowdfundingIncomeRecord` 的可用金额，防止并发提现重复占用。挂单成交金额直接进入卖方钱包余额，同时生成独立收益记录；提现只影响收益可用额度，不直接改动钱包余额。

Sources: [crowdfunding-service.ts](backend/src/services/crowdfunding-service.ts#L987-L1052), [crowdfunding-service.ts](backend/src/services/crowdfunding-service.ts#L1054-L1211), [crowdfunding-service.ts](backend/src/services/crowdfunding-service.ts#L1277-L1345)

## 前后端与测试闭环

小程序端通过 `miniprogram/api/crowdfunding.ts` 和 `miniprogram/api/mall.ts` 封装全部公开能力，并在 `utils/crowdfunding` 做字段归一化，避免后端分页/金额结构与页面组件耦合。PC 管理端由 `CrowdfundingProjectReviewPage.vue` 承担项目审核、车型维护、认购订单与份额台账，操作逻辑集中在 `crowdfunding-project-page-logic.ts`。

后端测试覆盖了项目创建、PC 审核、认购、风险确认、份额挂牌/购买/取消、收益提现以及管理端台账；`crowdfunding.contract.test.ts` 和 `admin-crowdfunding-operations.contract.test.ts` 都验证了权限边界与资金/资产流水。商城侧也有 `mall-evidence.api.spec.ts`、`mall-permission-navigation.spec.ts` 与 `ops-mall` 相关契约测试兜底。

Sources: [miniprogram/api/crowdfunding.ts](miniprogram/api/crowdfunding.ts#L33-L150), [miniprogram/api/mall.ts](miniprogram/api/mall.ts#L14-L29), [crowdfunding-project-page-logic.ts](admin-console/src/modules/crowdfunding/crowdfunding-project-page-logic.ts#L32-L97), [CrowdfundingProjectReviewPage.vue](admin-console/src/modules/crowdfunding/pages/CrowdfundingProjectReviewPage.vue#L22-L110)

## 相邻页面边界

本页不展开支付网关、退款、财务分润和钱包审核细节，但销售订单的 `paid/refunded` 事件、寄售结算和众筹钱包流转会与那些域共享资金事实。继续阅读时可从 [租赁订单、库存与支付退款](12-zu-ren-ding-dan-ku-cun-yu-zhi-fu-tui-kuan)、[财务分润与供应商结算](18-cai-wu-fen-run-yu-gong-ying-shang-jie-suan) 和 [账号权限、审计与安全基线](23-zhang-hao-quan-xian-shen-ji-yu-an-quan-ji-xian) 进入相邻链路。