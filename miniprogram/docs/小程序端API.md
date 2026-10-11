# 小程序端 API

## 商城咨询与统一接待关联（2026-10-01）

`POST /api/v1/mall/leads`继续接收可选listingId/message，服务端根据登录Account核验身份、复用已绑定CustomerIdentity并创建统一Conversation/Inquiry。销售线索与接待需求分别管理状态，公开响应仍为线索白名单，不暴露内部客户身份、Inquiry或负责人引用。此接口只记录入站需求，不等于已发送外部消息或实现客户查看回复。版本记录：商城V0.27-reception-identity-links。

## 商城展示版本读取（2026-10-01）

`GET /api/v1/mall/listings`及`GET /api/v1/mall/listings/:id`保持原字段白名单，title/media/publicSnapshot/quote取已发布展示版本。后台新版待审或审核通过未发布时，小程序仍读取旧公开版本；驳回不影响旧版本。主动下架与锁定/成交仍遵循车源状态，不输出内部版本审核人、原因及敏感快照。

旧车源未完成显式版本迁移时仍按原字段读取；后续统一版本化需核验原报价关系，不按名称回填。当前后端版本契约测试通过，微信开发者工具/真机尚未对此增量验收。版本记录：`docs/modules/mall/CHANGELOG.md` V0.21-display-revisions。

## 合作财务隔离续增（2026-09-18）

合作账单、减免与线下收款仅PC财务授权人员办理。原客户合作服务与验收接口不返回账单、凭证、已收款或减免金额，不新增客户端收款按钮；移动管理端也不能批准财务申请。验收完成仍表示交接完成，不能作为已付款依据。

## 合作取还成组确认续增（2026-09-18）

合作车辆入口及列表复用停车执行接口，增加 `serviceMode:handover_pair` 和任务 `cooperation_pickup/cooperation_return`，分别显示取车交付/还车接收；客户仍由任务所属服务的签署授权验证，只签自己的节点。取车与还车均用同一验收页面，不展示合作收费或内部利润。双角色确认后才完成节点，整组费用由后台处理，客户页面不办理结算。独立停车和取还组不自动关联。

## 合作停车交接确认（2026-09-18，默认关闭）

客户入口 `pages/order/cooperation`，个人中心仅登录且合作业务、统一验收双开关开启时显示。`GET /api/v1/cooperation/parking-services?page=1` 和同路径 `/:id` 只返回本单被授权客户的服务与验收节点，不含财务数据。停用账号被拒绝。进入 `pages/order/acceptance?taskId=任务ID` 使用现有私有照片读取、签署和异议接口；必须服务绑定的本人，不以手机号参数代替鉴权。现场实际离场不会因客户待签而继续计费；打印不是签署必经步骤。

## 电子合同（君子签沙箱）

个人中心入口`pages/contracts/index`，签署页面`pages/contracts/sign?id=合同ID`。GET `/api/v1/electronic-contracts`返回本人列表；GET同路径`/:id`返回本人冻结正文；POST `/:id/signing-link`返回`{url}`本人临时签署链接；GET `/:id/file`为鉴权PDF文件流，尚未归档返回409。普通接口使用统一响应信封。列表包含`id/businessType/businessId/templateId/version/title/contentHash/status/archiveStatus/createdAt/updatedAt`，不含签署方证件或私有归档地址。

页面不接收外部传入的签署URL；必须登录向后端换取链接。微信web-view业务域名需另行配置。签署返回后刷新列表；`signed`为已签待保全、`preserved`为已保全，`archiveStatus=archived`才可下载最终件。真实沙箱签署及微信真机尚未验证，发起默认关闭。

## 统一车辆验收（开发中，默认关闭）

`VITE_UNIFIED_ACCEPTANCE_ENABLED=true`时，租赁订单详情显示本人验收入口`pages/order/acceptance?orderId=...`。后端同样需启用开发开关；正式上线闸门仍未通过。

- GET `/api/v1/orders/:orderId/vehicle-acceptances`：本人订单冻结及已完成的验收节点列表。
- GET `/api/v1/vehicle-acceptances/:taskId`：冻结内容、版本、哈希及本人`signed`状态。
- GET同路径`/photos/:assetId`：携带登录授权读取快照引用的私有照片；全部加载后才开放签字。
- POST同路径`/sign`：`expectedVersion/contentHash/confirmed:true/strokes`；仅签本人customer角色。双方完成后自动推进对应订单任务，打印非前置条件。
- POST同路径`/refuse`：`expectedVersion/contentHash/reason`；提出异议后暂停确认，资料更正必须新版本重新签署。
- 详情中的`paperEvidence`列出本人当前版本已核验纸签；GET同路径`/paper/:paperId/photos/:assetId`鉴权查看签回页。管理人员复核纸签可代替该角色线上签署，客户端不能伪造复核状态。

移动手写及弱网恢复仍需微信开发者工具与真机验证；不能把源码和接口测试当作正式上线验收。

## 房车业务分类（2026-09-14）

统一字典位于 `types/vehicle-types.ts`。公开车辆及订单车辆返回中文 `type` 与稳定 `typeCode`；停放套餐 `vehicleType` 为标准编码（旧名称兼容归一），按字典显示中文。筛选值使用编码；旧值无法明确归类时显示待完善。完整定义见[跨端共享业务定义](../../跨端共享业务定义.md)。

## 静态停放套餐（2026-09-14）

`GET /api/v1/hosting/static-parking/plans` 返回 `data.plans[]`：`id/name/parkingType/vehicleType/months/packageFee/benefits`。金额单位分，周期 1/3/12 个月。
`POST /api/v1/hosting/static-parking/apply` 提交 `{planId}`。`GET /api/v1/hosting/static-parking/applications?page=1&pageSize=20` 分页查询本人申请，返回 `{applications,pagination:{current,pageSize,total,pages}}`；后台审核通过后 `POST /api/v1/hosting/static-parking/:id/pay` 提交 `{method:'balance'}` 进行余额扣款。余额不足不创建成功支付流水。付款成功不代表已签合同或已入场。

## 员工账号与管理端登录边界（2026-09-27）

用户小程序不承担内部员工注册或岗位申请，个人中心不提供“员工账号申请”，也不调用 `/v1/users/staff-applications`。内部账号仅由 PC 管理端通过邀请创建并绑定角色；移动管理端只提供已创建账号的登录和业务操作，不提供自助注册或申请审核。

## 2026-05-08 DDR-21 后端契约收口说明

本节为当前评价上传、特惠套餐优惠券和地图逆地理编码代理的事实源；若文档与当前实现冲突，以本节和当前代码为准。

### 评价图片上传
- `POST /api/v1/ratings/upload-image`
- 请求方式：`multipart/form-data`，字段名 `file`，必须携带 `Authorization: Bearer <token>`。
- 后端实现：`backend/src/routes/v1/ratings.ts`，复用 `persistMultipartUpload(..., 'ratings')`。
- 响应：`{ code: 0, message: "success", data: { url, thumbnail } }`，资源路径位于 `/uploads/ratings/`。

### 特惠套餐优惠券抵扣
- `POST /api/v1/special-offers/calculate-price` 与 `POST /api/v1/special-offers/orders` 均支持 `couponCode`；订单请求可选传入 `channelCode`，用于冻结分销渠道归因。
- `couponCode` 当前按后端 `Coupon.id` 处理，仅允许用户已领取、未使用、未过期且 `applicableProducts` 包含 `special-offer` 的优惠券。
- 金额边界：数据库仍保存“分”；小程序接口仍返回“元”。`orders` 落库时 `totalAmount` 为优惠前金额，`actualAmount` 为优惠后应付金额，`couponId` 记录实际使用券。
- 金额响应新增 `originalAmount`，并在使用优惠券时返回 `coupon: { id, name, amount }`。

### 地图逆地理编码代理
- `GET /api/v1/location/reverse-geocode?latitude=<number>&longitude=<number>`
- `GET /api/v1/location/geocode?address=<string>&city=<string?>`
- 小程序默认通过 `VITE_MAP_REVERSE_GEOCODE_PROXY_URL=/v1/location/reverse-geocode` 访问后端代理，不再把腾讯 WebService Key 暴露给客户端。
- PC 管理端新增门店时通过 `location/geocode` 按门店地址生成经纬度；前端只接收后端代理返回的 `result.location.lat/lng`。
- 后端生产环境需配置 `TENCENT_MAP_WEBSERVICE_KEY`；未配置时返回 `503`。

## 2026-05-18 DDR-22 页面装修统一配置说明

本节为小程序页面装修的当前事实源；若与较早章节冲突，以本节为准。

### 当前统一读取接口
- `GET /api/v1/content/pages/{pageKey}`
- 当前有效 `pageKey`：`home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center`
- 当前页面装修 block 类型：`banner`、`notice`、`visual_hero`、`feature_card`、`empty_state`、`poster_template`

### 页面锚点与读取关系
- `pages/index/index.vue`：读取 `home` 的 `banner` / `notice`
- `pages/business/coupon-mall/index.vue`：读取 `coupon_mall` 的 `banner`
- `pages/business/membership/index.vue`：读取 `membership` 的 `visual_hero`
- `pages/community/index.vue`：读取 `community` 的 `feature_card`
- `pages/hosting/index.vue`：读取 `hosting` 的 `notice` / `empty_state`
- `pages/profile-sub/promotion-center.vue`：读取 `promotion_center` 的 `poster_template`

### 兼容与兜底
- 小程序页面装修当前统一以 `content/pages` 为主读取口径。
- 旧 `GET /api/v1/miniprogram/banners` 与 `GET /api/v1/miniprogram/notices` 仍可保留兼容，但不再作为新增页面装修能力的事实源。
- 小程序仍保留本地静态兜底资源，避免后台未发布、配置不完整或图片为空时页面留白。

### 当前真实联调状态
- 首页 Banner/公告、优惠券商城轮播、会员视觉图、社区业务入口卡、托管公告与空状态、推广海报模板已切到真实 backend 页面装修配置。
- 自动化证据：
  - `miniprogram/tests/unit/content.test.ts`
  - `miniprogram/tests/unit/source-hygiene.test.ts`
  - `admin-console/tests/content.api.spec.ts`
  - `backend/tests/admin-content-operations.contract.test.ts`

## 2026-05-29 用户风险与驾驶资格下单闸门说明

本节为用户侧创建订单/预订的风险拦截事实源；若与较早章节冲突，以本节和当前代码为准。

### 用户风险拦截范围
- `POST /api/v1/orders`
- `POST /api/v1/special-offers/orders`
- `POST /api/v1/campsites/bookings`
- `POST /api/v1/tours/bookings`

### 驾驶证驳回拦截范围
- `POST /api/v1/orders`
- `POST /api/v1/special-offers/orders`

### 当前规则
- PC 管理端用户风险等级为 `blocked` 时，后端在创建订单/预订前返回 403。
- PC 管理端通过 `/api/admin/v1/users/:id/driver-license/review` 驳回驾驶证后，后端在普通租赁和特惠套餐订单创建前返回 403。
- PC 管理端将用户风险等级从非 `blocked` 调整为 `blocked` 时，后端要求独立高风险权限 `users.risk.block` 和固定确认语 `确认阻断用户下单`；错误确认语不会改变用户风险等级。
- 用户风险返回文案：`账号已被限制下单，请联系客服处理`。
- 驾驶证驳回返回文案：`驾驶证审核未通过，请更新驾驶证资料后再下单`。
- 拦截必须发生在订单/预订落库、车辆锁创建、优惠券消耗和名额占用之前。
- `watch`、`restricted` 当前只作为运营观察/限制标记，不自动改变订单状态。
- 驾驶证 `pending`、`missing` 暂保持现有流程；后续如需强制准入，需先补齐运营规则、真机资料采集和验收口径。

### 拦截响应
```json
{
  "code": 403,
  "message": "账号已被限制下单，请联系客服处理",
  "data": null
}
```

## 2026-05-29 PC 用户中心隐私脱敏说明

本节记录管理端用户资料脱敏对小程序侧的影响边界；小程序 `/api/v1/*` 用户自有资料接口不因此新增管理端字段。

- PC 管理端 `/api/admin/v1/users` 和 `/api/admin/v1/users/:id` 默认对驾驶证号、驾驶证图片 URL、联系人身份证号和联系人驾驶证资料做脱敏返回。
- 用户导出只返回 `driverLicenseStatus` 与运营汇总字段，不输出身份证、驾驶证号、驾驶证图片或银行卡等敏感原文。
- 小程序端继续通过自身用户资料、联系人和订单接口提交真实业务资料；不消费 PC 管理端的脱敏字段，也不能通过小程序端读取管理端原始证件资料。
- 后续如确需在管理端查看原始证件图片或原始证件号，应单独设计高风险权限、二次确认和审计留痕，不从小程序 API 边界绕开。

## 2026-05-30 普通租赁保险与附加服务契约说明

本节为普通租赁订单保险与附加服务当前事实源；若与历史章节冲突，以本节和当前代码为准。

### 当前最小闭环接口

- `POST /api/v1/orders/calculate-price`
- `POST /api/v1/orders`
- `GET /api/v1/orders?page&pageSize&status`
- `GET /api/v1/orders/{orderIdOrOrderNo}`

### 请求字段

`POST /api/v1/orders/calculate-price` 与 `POST /api/v1/orders` 在既有 `vehicleId`、`pickupStoreId`、`returnStoreId`、`pickupTime`、`returnTime`、`insuranceType`、`couponId` 等字段外，支持：

- `insurancePlanName`：保险方案展示名称，可选
- `additionalServices[]`：附加服务明细，可选，最多 10 条
- `additionalServices[].id`：附加服务 ID，必填
- `additionalServices[].name`：附加服务名称，必填
- `additionalServices[].quantity`：数量，默认 1
- `additionalServices[].perDay`：是否按租赁天数计费
- `additionalServices[].unit`：端侧单位，可选；`天` 会被后端按按天计费处理
- `additionalServices[].price`：单价，单位元

### 响应字段

普通租赁试算、创建、列表和详情会返回：

- `insuranceType`、`insurancePlanId`、`insurancePlanName`
- `insurancePlan`：至少包含 `id`、`name`、`fee`
- `additionalServices[]`：至少包含 `id`、`name`、`quantity`、`perDay`、`price`、`totalPrice`
- `insuranceFee`：保险费，单位元
- `serviceFee`：附加服务费，单位元

金额继续使用数据库保存“分”、小程序接口返回“元”的口径。普通租赁字段为 `serviceFee`；营地/旅游字段为 `servicesFee`，两者不要混用。

### 当前范围收口

- 小程序订单确认页会随下单提交当前选择的保险方案名称和附加服务。
- 小程序订单详情页展示普通租赁保险费、服务费和附加服务名称。
- PC 管理端订单列表/详情会展示同一保险和附加服务字段，便于运营核对费用组成。
- 当前只表达订单费用和运营核对字段，不代表真实保险承保、GPS 设备配送、儿童座椅、车载 WiFi、异地还车供应商服务或第三方结算已经完成。

### 当前验证

- `backend/tests/orders.contract.test.ts`
- `miniprogram/tests/contract/p0-api-contract.test.mjs`
- `admin-console/tests/order-list-page-flow.spec.ts`
- `admin-console/tests/order-detail-page-flow.spec.ts`
- `scripts/test-order-data-verification.test.mjs`

## 2026-05-30 企业团建需求 readiness 契约说明

本节为小程序企业团建需求当前事实源；若与历史章节冲突，以本节和当前代码为准。

### 当前最小闭环接口

- `GET /api/v1/enterprise-bookings?status&page&pageSize`
- `POST /api/v1/enterprise-bookings`
- PC 管理端对应台账为 `/api/admin/v1/enterprise-bookings`，小程序端不得调用管理端接口。

### 请求字段

`POST /api/v1/enterprise-bookings` 请求体：

- `companyName`：企业或组织名称，必填
- `contactName`：联系人，必填
- `contactPhone`：联系人手机号，必填
- `contactEmail`：联系人邮箱，可选
- `businessScenario`：`enterprise_rental`、`team_building`、`event_support`、`long_term_contract`
- `vehicleCount`：用车数量，正整数
- `attendeeCount`：出行或活动人数，正整数
- `startTime`、`endTime`：ISO 时间字符串，结束时间必须晚于开始时间
- `pickupCity`、`pickupStoreId`、`returnStoreId`：城市与取还门店，可选；传门店时后端校验门店存在
- `itinerary`：行程或活动说明，可选
- `budgetAmount`：预算金额，单位元，可选
- `contractRequired`、`invoiceRequired`、`creditRequired`：是否需要合同、发票、授信
- `settlementMethod`：`offline_bank_transfer`、`platform_balance`、`monthly_settlement`

### 响应字段

创建和列表均返回企业需求对象：

- `id`、`requestNo`
- `companyName`、`contactName`、`contactPhone`
- `businessScenario`、`vehicleCount`、`attendeeCount`
- `startTime`、`endTime`
- `pickupCity`、`pickupStoreId`、`pickupStoreName`、`returnStoreId`、`returnStoreName`
- `budgetAmount`：单位元；数据库内部仍保存分
- `status`、`statusText`
- `contractRequired`、`invoiceRequired`、`creditRequired`、`settlementMethod`
- `contractStatus`、`invoiceStatus`、`creditStatus`、`settlementStatus`
- `readinessSummary.items[]`：`code`、`label`、`required`、`status`、`statusText`
- `readinessSummary.requiredTotal`、`readyTotal`、`blockedTotal`、`allRequiredReady`
- `riskNotes`、`reviewRemark`、`createdAt`、`updatedAt`

### 状态与边界

- 企业需求状态：`pending`、`reviewing`、`approved`、`rejected`、`converted`、`cancelled`
- 准备度状态：`not_required`、`pending`、`ready`、`blocked`
- 小程序页面锚点：`pages/business/enterprise/booking.vue`
- 服务入口锚点：`components/business/ServiceGrid.vue` 的“企业团建”
- 用户账号风险等级为 `blocked` 时，后端在需求落库前返回 403 `账号已被限制下单，请联系客服处理`
- 当前接口只表示需求提交、运营审核和合同/发票/授信/对公结算准备度，不代表真实合同签署、发票开具、授信审批、银行到账、对公结算或电子签章已完成。

### 当前验证

- `backend/tests/enterprise-bookings.contract.test.ts`
- `miniprogram/tests/unit/enterprise.test.ts`
- `npm --prefix miniprogram run test:ui`

## 2026-04-17 P1 现行契约覆盖说明

若与当前实现冲突，请优先以本节为准。

### 首页内容位（兼容说明）
- 当前首页页面装修主读取接口为 `GET /api/v1/content/pages/home`
- `GET /api/v1/miniprogram/banners`
- `GET /api/v1/miniprogram/notices`
- 小程序首页当前通过 `@/api/content` 统一读取轮播和公告；旧 `miniprogram` 路由仅保留兼容。

### 社区主链路
- `GET /api/v1/community/posts`
- `GET /api/v1/community/posts/{id}`
- `POST /api/v1/community/posts`
- `POST /api/v1/community/posts/{id}/like`
- `POST /api/v1/community/posts/{id}/unlike`
- `POST /api/v1/community/posts/{id}/favorite`
- `POST /api/v1/community/posts/{id}/unfavorite`
- `GET /api/v1/community/posts/{id}/comments`
- `POST /api/v1/community/posts/{id}/comments`
- `GET /api/v1/community/users/{id}/profile`
- `POST /api/v1/community/users/{id}/follow`
- `POST /api/v1/community/users/{id}/unfollow`
- `POST /api/v1/community/upload/image`

### P1 Support 链路
- `GET /api/v1/rules/rental?productType=vehicle|special-offer`
- `GET /api/v1/contacts`
- `GET /api/v1/contacts/{id}`
- `POST /api/v1/contacts`
- `PUT /api/v1/contacts/{id}`
- `DELETE /api/v1/contacts/{id}`
- `GET /api/v1/stores/{id}` 现行返回已包含 `openingDate`
- 订单确认页租车须知已改为真实接口读取。
- 常用联系人页与编辑页已改为真实接口读写。
- 联系人编辑页驾驶证正反面已改为先调用上传接口，再保存联系人资料。
- PC 管理端现已提供 `/content/rental-rules` 作为最小规则配置入口。

### 历史冲突收口
- 用户主页现行路径是 `GET /api/v1/community/users/{id}/profile`，旧路径 `GET /api/v1/community/users/{id}` 作废。
- 图片上传现行路径是 `POST /api/v1/community/upload/image`，旧路径 `POST /api/v1/community/upload-image` 作废。
- 图片上传现行方式是 `multipart/form-data` + `file`，不再使用 JSON `{ filePath }`。
- 首页社区精选直接复用 `GET /api/v1/community/posts?featured=true&page=1&pageSize=4`。

### 当前真实联调状态
- 首页轮播、公告、社区精选，以及页面装修相关资源位：已接真实 backend
- 社区详情、评论、点赞、收藏、发布、用户主页、关注：已接真实 backend
- P1 合同测试：`miniprogram/tests/contract/p1-community-contract.test.mjs` 已覆盖并通过
- 租车须知、联系人、门店详情：已接真实 backend
- P1 support 合同测试：`miniprogram/tests/contract/p1-support-contract.test.mjs` 已覆盖并通过

---

## 2026-04-22 P2 托管 self-use 现行契约覆盖说明

本文较早章节仍保留了 self-use 的旧 Mock 描述；若与本节冲突，以本节为准。

### 当前最小闭环接口
- `GET /api/v1/hosting/vehicles`
- `GET /api/v1/hosting/vehicles/{id}`
- `POST /api/v1/hosting/self-use/apply`
- `GET /api/admin/v1/hosting/self-use-requests?status&page&pageSize`
- `POST /api/admin/v1/hosting/self-use-requests/{id}/review`

### 当前共享字段约束
- self-use 提交字段统一走扁平契约：
  - `vehicleId`
  - `pickupStoreId`
  - `returnStoreId`
  - `pickupTime`
  - `returnTime`
  - `insurancePlan`
  - `differentLocation`
  - `serviceFee`
  - `insuranceFee`
  - `crossCityFee`
  - `totalFee`
- 小程序页面层仍可保留 `pickupDate` / `pickupTime`、`returnDate` / `returnTime` 作为表单状态，但提交前必须转换为后端统一的 ISO 时间字符串。
- 车辆详情返回的 `blockedRanges` 与 `defaultStoreId` 是 self-use 页面唯一可信来源，不再使用本地 mock 时间窗或假默认门店。
- 审核状态现行使用 `pending` / `approved` / `rejected`。

### 当前链路职责划分
- 小程序负责提交 self-use 申请，页面锚点：
  - `pages/hosting/index.vue`
  - `pages/hosting-sub/vehicle-detail/index.vue`
  - `pages/hosting-sub/self-use/index.vue`
- `admin-console` 承接后台审核职责，现行路由为 `/hosting/self-use-requests`。
- `mobile-admin` 不新增 self-use 页面；审核通过后复用现有履约工作台承接自动生成的 `pickup` / `return` 任务。

### 当前真实联调状态
- 小程序 self-use 页面已切到真实 backend，不再依赖本地 mock blocked ranges 或假提交成功。
- 审核通过后，backend 会创建标准订单并自动创建 pickup 任务，后续由履约链路继续推进。
- 自动化证据：
  - `miniprogram/tests/unit/hosting.test.ts`
  - `miniprogram/tests/contract/p2-hosting-contract.test.mjs`
  - `admin-console/tests/e2e/hosting-self-use-review.spec.ts`
  - `admin-console/scripts/real-api-smoke.mjs`
  - `mobile-admin/scripts/real-api-smoke.mjs`
## 2026-04-22 P2 托管运营总览（收益 / 提现）现行契约覆盖说明

本文较早章节仍保留了托管收益 / 提现的旧 Mock 描述；若与本节冲突，以本节为准。

### 当前最小闭环接口
- `GET /api/v1/hosting/income`
- `GET /api/v1/hosting/income/detail?vehicleId?&startDate?&endDate?&page&pageSize`
- `POST /api/v1/hosting/withdraw`
- `GET /api/admin/v1/wallet/withdrawals?status&page&pageSize`
- `POST /api/admin/v1/wallet/withdrawals/{id}/review`

### 当前共享字段约束
- `GET /api/v1/hosting/income` 返回：
  - `totalIncome`
  - `todayPending`
  - `monthEstimate`
  - `availableBalance`
  - `frozenBalance`
- `GET /api/v1/hosting/income/detail` 返回：
  - `summary`：与 `/api/v1/hosting/income` 保持同构
  - `incomeRecords[]`：`id`、`orderNo`、`vehicleId`、`vehicleName`、`orderAmount`、`amount`、`period`、`settleDate`、`status`、`statusText`
  - `withdrawRecords[]`：`id`、`withdrawalNo`、`amount`、`status`、`statusText`、`accountType`、`accountInfo`、`createdAt`、`date`
  - `pagination`：`current`、`pageSize`、`total`、`pages`
- `POST /api/v1/hosting/withdraw` 请求字段统一为小程序扁平契约：
  - `amount`
  - `method`：`wechat` / `alipay` / `bank`
  - `account`
  - `accountName`
- `POST /api/v1/hosting/withdraw` 返回字段：`id`、`withdrawalNo`、`amount`、`accountType`、`accountInfo`、`status`、`createdAt`
- `POST /api/admin/v1/wallet/withdrawals/{id}/review` 请求字段：
  - `action`：`approve` / `reject`
  - `secondConfirmText`：通过时固定为 `确认通过提现审核`，驳回时固定为 `确认驳回提现审核`
  - `remark`：可选审核备注
- 金额字段继续统一返回“元”。

### 当前链路职责划分
- 小程序托管收益总览、收益页、全部车辆页应直接消费上述契约，禁止在页面层再造第二套收益 / 提现字段。
- `POST /api/v1/hosting/withdraw` 只是托管页薄适配层；真正的审核与记账继续复用钱包域。
- `admin-console` 不新增托管提现专页，继续复用 `/wallet/withdrawals` 审核队列。
- `mobile-admin` 不承接托管收益 / 提现页面，继续聚焦现场履约职责。

### 当前真实联调状态
- backend 已打通托管收益总览、收益明细、托管提现，并与现有钱包审核队列联通。
- 小程序侧 `api/types/utils` 已按该契约对齐，托管收益链路真实冒烟覆盖到“收益总览 -> 收益明细 -> 发起提现 -> admin 待审可见”。
- 自动化证据：
  - `backend/tests/hosting.contract.test.ts`
  - `backend/tests/wallet.contract.test.ts`
  - `miniprogram/tests/unit/hosting.test.ts`
  - `miniprogram/tests/contract/p2-hosting-contract.test.mjs`
  - `miniprogram/scripts/real-api-smoke.mjs`
## 2026-04-20 P2 众筹现行契约覆盖说明

若与当前实现冲突，请优先以本节为准。

### 当前最小闭环接口
- `GET /api/v1/crowdfunding/models?page&pageSize`
- `GET /api/v1/crowdfunding/models/{id}`
- `POST /api/v1/crowdfunding/projects`
- `GET /api/v1/crowdfunding/projects?modelId?&status?&sortBy?&page&pageSize`
- `GET /api/v1/crowdfunding/projects/{id}`
- `POST /api/v1/crowdfunding/participate`
- `GET /api/v1/crowdfunding/my-projects`
- `GET /api/v1/crowdfunding/my-shares`
- `GET /api/v1/crowdfunding/statistics`
- `GET /api/v1/crowdfunding/shares/{id}`
- `POST /api/v1/crowdfunding/shares/sell`
- `GET /api/v1/crowdfunding/share-market?page&pageSize&projectId?`
- `POST /api/v1/crowdfunding/shares/{id}/buy`
- `POST /api/v1/crowdfunding/shares/{id}/cancel`
- `GET /api/v1/crowdfunding/income-records?projectId?&page&pageSize`
- `POST /api/v1/crowdfunding/withdraw`
- `GET /api/v1/crowdfunding/self-use/available-dates?projectId?&shareId?`
- `POST /api/v1/crowdfunding/self-use/book`
- `GET /api/admin/v1/crowdfunding/projects?status&page&pageSize`
- `POST /api/admin/v1/crowdfunding/projects/{id}/review`

### 当前共享字段约束
- 金额字段继续返回“元”：`purchasePrice`、`suggestedPricePerShare`、`estimatedMonthlyIncome`、`pricePerShare`、`targetAmount`、`myInvestment`、`amount`、`totalInvestment`。
- 众筹项目状态现行使用 `pending` / `funding` / `success` / `rejected`。
- 列表排序字段现行使用 `time` / `progress` / `return`。
- 项目列表和详情返回 `riskDisclosure`：包含 `version=crowdfunding-risk-v1`、`title`、`summary`、`projectSnapshot`、`items`、`suitabilityQuestions` 和 `requiredConfirmText`。小程序认购页必须展示该材料，完成全部适当性问题确认后再提交。
- `POST /api/v1/crowdfunding/participate` 除 `projectId`、`shareCount`、联系人和可选备注外，必须提交 `riskDisclosureVersion`、`riskConfirmed=true`、`riskConfirmText=我已阅读并理解众筹风险揭示`、`suitabilityAnswers[]`；缺失、版本不匹配、确认语不匹配或任一必答问题未确认时，后端 400 拒绝且不创建订阅、不增加已售份额。
- 份额详情返回 `exitRuleDisclosure`：包含 `version=crowdfunding-exit-v1`、`title`、`summary`、`projectSnapshot`、`items` 和 `requiredConfirmText=我已阅读并理解众筹份额转让规则`。小程序挂牌页必须展示该材料，用户确认后再提交。
- `POST /api/v1/crowdfunding/shares/sell` 除 `shareId`、`projectId?`、`shares|quantity` 和 `pricePerShare` 外，必须提交 `exitRuleVersion`、`exitConfirmed=true`、`exitConfirmText=我已阅读并理解众筹份额转让规则`；缺失、版本不匹配或确认语不匹配时，后端 400 拒绝且不创建挂单。
- 份额交易挂单对象返回 `listing` / `completed` / `cancelled` 及中文 `statusText`；购买仅支持 `paymentMethod=wallet`，非 wallet、余额不足、购买自己挂单、重复购买等仍由 backend 返回 400 中文失败态。
- 收益记录返回 `amount`、`availableAmount`、`withdrawnAmount`、`pendingWithdrawalAmount`；提现成功创建 `pending` 状态的 `CrowdfundingIncomeWithdrawal` 并冻结可用收益，超额或重复提现返回 400。
- `my-projects.myIncome`、`my-shares.totalIncome`、份额详情 `totalIncome` 和统计 `totalIncome` 均来自当前登录用户真实 `CrowdfundingIncomeRecord.amount` 聚合；公开份额市场不暴露卖家累计收益，买家受让份额后不继承卖家历史收益摘要。
- 累计收益摘要表达历史已产生收益，提现只改变 `availableAmount/withdrawnAmount/pendingWithdrawalAmount`，不会把累计收益摘要清零；真实收益分配、监管结算和电子签章仍需后续外部条件。
- 自用预约成功返回 `bookingNo`、`status=pending`、`days`、`quota`；无份额、日期重叠、月度额度不足或门店无效返回 400。
- 小程序众筹页现行锚点：
  - `pages/hosting-sub/crowdfunding/index.vue`
  - `pages/hosting-sub/crowdfunding/models.vue`
  - `pages/hosting-sub/crowdfunding/model-detail.vue`
  - `pages/hosting-sub/crowdfunding/create.vue`
  - `pages/hosting-sub/crowdfunding/projects.vue`
  - `pages/hosting-sub/crowdfunding/project-detail.vue`
  - `pages/hosting-sub/crowdfunding/participate.vue`
  - `pages/hosting-sub/crowdfunding/my-crowdfunding.vue`

### 历史冲突收口
- 统计接口现行路径是 `GET /api/v1/crowdfunding/statistics`，旧路径 `GET /api/v1/crowdfunding/stats` 作废。
- **2026-05-08 DDR-19/DDR-20 更新**：小程序份额市场、份额详情、出售、购买、取消、收益/提现、自用预约页统一消费真实 `/api/v1/crowdfunding/*` 接口；backend DDR-19 已提供真实挂牌/成交/取消、钱包余额约束、并发重复购买保护、收益提现额度冻结和自用预约月度额度校验。旧描述“当前不提供”或“前端 mock”不再准确。
- `mobile-admin` 不承接众筹页面与流程，保持角色边界。

### 当前真实联调状态
- 众筹车型列表/详情、项目创建、项目列表/详情、认购、我的项目、我的份额、统计、份额详情、份额市场、份额出售/购买/取消、收益记录/提现、自用可用日期/预约：已接真实 backend 成功态、失败态和空态边界。
- PC 管理端 `/crowdfunding/projects` 已支持项目审核。
- `backend/tests/crowdfunding.contract.test.ts`、`miniprogram/tests/contract/p2-crowdfunding-contract.test.mjs`、`miniprogram/tests/unit/crowdfunding.test.ts`、`admin-console/tests/crowdfunding.api.spec.ts`、`admin-console/tests/e2e/crowdfunding-project-review.spec.ts` 覆盖项目/认购/份额/统计，以及 DDR-19/DDR-20 份额交易、自用预约、收益提现的真实成功态、空态和失败态边界。

---
## 2026-04-20 P2 营地现行契约覆盖说明

若与当前实现冲突，请优先以本节为准。

### 当前最小闭环接口
- `GET /api/v1/campsites?page&pageSize&distance?&price?&type?&keyword?`
- `GET /api/v1/campsites/{id}`
- `POST /api/v1/campsites/bookings`
- `GET /api/v1/campsites/bookings/{orderNo}`
- `POST /api/v1/campsites/bookings/{orderNo}/cancel`
- `POST /api/v1/campsites/bookings/{orderNo}/payments`
- `GET /api/v1/campsites/payments/{paymentNo}/status`
- `GET /api/admin/v1/campsites`
- `GET /api/admin/v1/campsites/bookings?status?&campsiteId?&page&pageSize`

### 当前共享字段约束
- 营地预订详情继续复用订单页既有共享字段：`orderNo`、`status`、`statusText`、`vehicleName`、`pickupStoreName`、`returnStoreName`、`paymentSummary`、`totalAmount`、`actualAmount`。
- 订单页通过 `orderType=campsite` 区分营地链路，不新增第二套支付页或订单详情页。
- 营地支付方式当前固定为 `balance` / `wechat` / `alipay`，与 `miniprogram/utils/campsite.ts` 保持一致。
- 管理端营地预订列表共享字段为：`orderNo`、`status`、`statusText`、`campsiteId`、`campsiteName`、`siteTypeId`、`siteTypeName`、`checkInDate`、`checkOutDate`、`guests`、`contactName`、`contactPhone`、`totalAmount`、`actualAmount`、`paymentStatus`、`paymentMethod`、`insurancePlan`、`additionalServices`、`insuranceFee`、`servicesFee`、`createdAt`。

### 当前范围收口
- 当前只落地“列表 -> 详情 -> 预订 -> 支付页跳转 -> 订单详情 -> PC 预订工作台”的 MVP。
- 不提供 `check-availability`、`calculate-price`、`reviews`、`nearby`、`hot` 的真实联调承诺。
- 不提供营地线下转账凭证、退款、删除、`mobile-admin` 营地工作页。

### 当前真实联调状态
- 小程序营地页锚点：
  - `pages/business/campsite/list.vue`
  - `pages/business/campsite/detail.vue`
  - `pages/business/campsite/booking.vue`
  - `pages/order/pay.vue`
  - `pages/order/detail.vue`
- PC 管理端现行入口：`/campsite/bookings`
- `backend/tests/campsite.contract.test.ts`、`miniprogram/tests/contract/p2-campsite-contract.test.mjs`、`miniprogram/tests/unit/campsite.test.ts`、`admin-console/tests/campsite.api.spec.ts`、`admin-console/tests/e2e/campsite-bookings.spec.ts` 已覆盖并通过。
- `miniprogram/scripts/run-contract-tests.mjs` 现会在执行真实合同测试前自动触发 `backend` 的 `npm run prisma:seed`，用于恢复钱包余额等种子状态，保证营地与 P0 支付链路回归可重复。

---
> **历史快照提示**：以下旧版 API 清单包含早期“使用 Mock / 待后端开发”等过程描述。当前实现状态以本文顶部覆盖说明、`docs/contract-sync.md`、小程序真实页面和通过验证的代码为准。

# 鍙ㄥ彣鎴胯溅灏忕▼搴忕API闇€姹傛枃妗?
> **鏂囦欢鐗堟湰**: v1.0
> **鍒涘缓鏃堕棿**: 2025-11-26
> **缁存姢鑰?*: 灏忕▼搴忕寮€鍙戝洟闃?> **鍚庣瀵规帴**: 蹇呴』涓ユ牸鎸夌収鍚庣@api-specification.md鎬昏鑼冨疄鐜?
## 馃搵 鏂囨。璇存槑

鏈枃妗ｈ褰曞皬绋嬪簭绔墍闇€鐨勬墍鏈堿PI鎺ュ彛闇€姹傦紝浣滀负鍓嶅悗绔鎺ョ殑濂戠害鏂囨。銆傚悗绔紑鍙戜汉鍛樺繀椤讳弗鏍兼寜鐓ф鏂囨。鍜屽悗绔疉PI鎬昏鑼冨疄鐜版帴鍙ｃ€?
**璺ㄧ涓€鑷存€ц鏄?*: 鏈枃涓殑璁㈠崟銆佽溅杈嗐€佹墭绠°€佽嚜鐢ㄣ€佷紬绛圭瓑鍏变韩瀛楁锛屽繀椤讳笌 `/璺ㄧ鍏变韩涓氬姟瀹氫箟.md` 鍜?`miniprogram/types/enums.ts` 淇濇寔涓€鑷达紱绉诲姩绠＄悊绔笉寰楀彟璧蜂竴濂楀悓鍚嶅瓧娈靛拰鐘舵€佺爜銆?
---

## 馃摎 API寮€鍙戠姸鎬佽鏄?
**寮€鍙戠姸鎬佹爣璁?*锛?
- `鏈紑鍙慲 - API鎺ュ彛宸插畾涔夛紝鍚庣鏈紑濮嬪紑鍙?- `寰呭悗绔紑鍙慲 - 鍓嶇宸插畬鎴怣ock寮€鍙戯紝绛夊緟鍚庣瀹炵幇
- `宸插紑鍙慲 - 鍚庣API宸插疄鐜帮紝鍏峰鍩虹鍔熻兘
- `寰呰仈璋僠 - 鍓嶅悗绔疉PI鍧囧凡瀹屾垚锛岄渶瑕佽繘琛屾帴鍙ｈ仈璋冩祴璇?- `鑱旇皟鎴愬姛` - API鑱旇皟閫氳繃锛屽姛鑳芥甯革紝鍙姇鍏ヤ娇鐢?- `鑱旇皟澶辫触` - API鑱旇皟鍙戠幇闂锛岄渶瑕佷慨澶嶅苟閲嶆柊鑱旇皟

---


> **⚠️ 以下为 2026-04-17 之前的历史快照。当前实现状态以本文顶部覆盖说明和 `docs/contract-sync.md` 为准。下方标注的"使用Mock""前端Mock位置"等描述已过时，auth/vehicle/order/community 等核心链路均已切到真实 backend 接口。**

## 1. 鐢ㄦ埛璁よ瘉妯″潡 (auth)

### 1.1 鍙戦€侀獙璇佺爜

**鎺ュ彛**: `POST /api/v1/auth/send-code`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:66`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- phone: string (蹇呭～) - 鎵嬫満鍙?- type: string (鍙€? - 楠岃瘉鐮佺被鍨嬶細login/register/reset_password

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "codeId": "string",
    "expireIn": 300
  }
}
```

### 1.2 鐢ㄦ埛娉ㄥ唽

**鎺ュ彛**: `POST /api/v1/auth/register`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:85`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- phone: string (蹇呭～) - 鎵嬫満鍙?- code: string (蹇呭～) - 楠岃瘉鐮?- password: string (鍙€? - 鐧诲綍瀵嗙爜
- userInfo: object (鍙€? - 鐢ㄦ埛鍩烘湰淇℃伅锛堟樀绉般€佸ご鍍忕瓑锛?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "token": "jwt_token",
    "refreshToken": "refresh_token",
    "user": {
      "id": "string",
      "phone": "string",
      "nickname": "string",
      "avatar": "string",
      "userType": "CUSTOMER"
    }
  }
}
```

### 1.3 鐢ㄦ埛鐧诲綍

**鎺ュ彛**: `POST /api/v1/auth/login`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:106`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- phone: string (蹇呭～) - 鎵嬫満鍙?- password: string (蹇呭～) - 鐧诲綍瀵嗙爜

**鍝嶅簲鏍煎紡**: 鍚屾敞鍐屾帴鍙?
### 1.4 寰俊鎺堟潈鐧诲綍

**鎺ュ彛**: `POST /api/v1/auth/wechat-login`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:160`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- code: string (蹇呭～) - 寰俊鎺堟潈鐮?- userInfo: object (鍙€? - 寰俊鐢ㄦ埛淇℃伅

**鍝嶅簲鏍煎紡**: 鍚屾敞鍐屾帴鍙?
### 1.5 鍒锋柊Token

**鎺ュ彛**: `POST /api/v1/auth/refresh-token`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:194`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- refreshToken: string (蹇呭～) - 鍒锋柊浠ょ墝

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "token": "new_jwt_token",
    "refreshToken": "new_refresh_token"
  }
}
```

### 1.6 楠岃瘉鐮佺櫥褰?
**鎺ュ彛**: `POST /api/v1/auth/login-with-code`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:133`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- phone: string (蹇呭～) - 鎵嬫満鍙?- code: string (蹇呭～) - 楠岃瘉鐮?
**鍝嶅簲鏍煎紡**: 鍚屾敞鍐屾帴鍙?
### 1.7 缁戝畾鎵嬫満鍙?
**鎺ュ彛**: `POST /api/v1/auth/bind-phone`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:180`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- phone: string (蹇呭～) - 鎵嬫満鍙?- code: string (蹇呭～) - 楠岃瘉鐮?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "success": true
  }
}
```

### 1.8 鏀粯瀹濇巿鏉冪櫥褰?
**鎺ュ彛**: `POST /api/v1/auth/alipay-login`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:201`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- code: string (蹇呭～) - 鏀粯瀹濇巿鏉冪爜
- authCode: string (鍙€? - 鏀粯瀹濊璇佺爜

**鍝嶅簲鏍煎紡**: 鍚屾敞鍐屾帴鍙?
### 1.9 鎶栭煶鎺堟潈鐧诲綍

**鎺ュ彛**: `POST /api/v1/auth/douyin-login`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:221`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- code: string (蹇呭～) - 鎶栭煶鎺堟潈鐮?- anonymousCode: string (鍙€? - 鎶栭煶鍖垮悕鐮?
**鍝嶅簲鏍煎紡**: 鍚屾敞鍐屾帴鍙?
### 1.10 鐢ㄦ埛鍚嶅瘑鐮佺櫥褰?
**鎺ュ彛**: `POST /api/v1/auth/login-with-username`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:241`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- username: string (蹇呭～) - 鐢ㄦ埛鍚嶆垨閭
- password: string (蹇呭～) - 鐧诲綍瀵嗙爜

**鍝嶅簲鏍煎紡**: 鍚屾敞鍐屾帴鍙?
### 1.11 閫€鍑虹櫥褰?
**鎺ュ彛**: `POST /api/v1/auth/logout`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:236`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "success": true
  }
}
```

### 1.9 妫€鏌ョ櫥褰曠姸鎬?
**鎺ュ彛**: `GET /api/v1/auth/check-login`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:254`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "isLoggedIn": true,
    "user": {
      "id": "string",
      "phone": "string",
      "nickname": "string",
      "avatar": "string"
    }
  }
}
```

### 1.10 鑾峰彇鐢ㄦ埛淇℃伅

**鎺ュ彛**: `GET /api/v1/users/profile`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/auth.ts:209`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "string",
    "phone": "string",
    "nickname": "string",
    "avatar": "string",
    "userType": "CUSTOMER",
    "tags": [],  // 鐢ㄦ埛鏍囩鍒楄〃锛屽 ["PLUS浼氬憳", "VIP鐢ㄦ埛"]
    "walletBalance": 0,
    "integrals": 0,
    "profile": {
      "realName": "string",
      "idCard": "string",
      "driverLicense": "string"
    }
  }
}
```

---

## 2. 鎴胯溅绉熻祦妯″潡 (vehicles)

### 2.1 鏌ヨ鍙敤鎴胯溅

**鎺ュ彛**: `GET /api/v1/vehicles`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/vehicle.js:6`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- pickupCity: string (蹇呭～) - 鍙栬溅鍩庡競
- pickupStoreId: string (蹇呭～) - 鍙栬溅闂ㄥ簵ID
- pickupDate: string (蹇呭～) - 鍙栬溅鏃堕棿 (ISO 8601)
- returnDate: string (蹇呭～) - 杩樿溅鏃堕棿 (ISO 8601)
- returnCity: string (鍙€? - 杩樿溅鍩庡競
- returnStoreId: string (鍙€? - 杩樿溅闂ㄥ簵ID
- page: number (鍙€? - 椤电爜锛岄粯璁?
- limit: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "name": "string",
        "brand": "string",
        "model": "string",
        "year": "number",
        "seats": "number",
        "images": ["string"],
        "basePrice": 580,
        "store": {
          "id": "string",
          "name": "string",
          "address": "string",
          "distance": 5.2
        },
        "features": ["鑷姩鎸?, "瀵艰埅绯荤粺"],
        "available": true
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 100,
      "totalPages": 5
    }
  }
}
```

### 2.2 鑾峰彇鎴胯溅璇︽儏

**鎺ュ彛**: `GET /api/v1/vehicles/{id}`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/vehicle.js:24`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "string",
    "name": "string",
    "description": "string (rich-text HTML, rendered via <rich-text>)",
    "brand": "string",
    "model": "string",
    "year": "number",
    "seats": "number",
    "sleepCapacity": "number",
    "images": ["string"],
    "gallery": ["string"],
    "basePrice": 580,
    "weeklyDiscount": 0.8,
    "monthlyDiscount": 0.7,
    "features": ["string"],
    "specifications": {
      "length": "7.5绫?,
      "width": "2.3绫?,
      "height": "3.2绫?,
      "fuelType": "姹芥补",
      "transmission": "鑷姩鎸?,
      "mileage": 10000
    },
    "equipment": ["string"],
    "insurance": {
      "basic": 50,
      "standard": 80,
      "comprehensive": 120
    },
    "services": [
      {
        "id": "string",
        "name": "string",
        "price": 50,
        "description": "string"
      }
    ],
    "store": {
      "id": "string",
      "name": "string",
      "address": "string",
      "phone": "string",
      "businessHours": "string"
    },
    "rating": {
      "average": 4.8,
      "count": 156
    },
    "reviews": [
      {
        "id": "string",
        "userId": "string",
        "userName": "string",
        "avatar": "string",
        "rating": 5,
        "content": "string",
        "images": ["string"],
        "createdAt": "2025-11-20T10:00:00+08:00"
      }
    ]
  }
}
```

### 2.3 鏀惰棌鎴胯溅

**鎺ュ彛**: `POST /api/v1/vehicles/{id}/favorite`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/vehicle.js:44`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鏀惰棌鎴愬姛",
  "data": {
    "favorited": true
  }
}
```

### 2.4 鑾峰彇鏀惰棌鍒楄〃

**鎺ュ彛**: `GET /api/v1/vehicles/favorites`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/vehicle.js:54`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鏌ヨ鍙傛暟**:

- page: number (鍙€? - 椤电爜锛岄粯璁?
- limit: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**: 绫讳技杞﹁締鍒楄〃锛屼絾鍖呭惈鏀惰棌鏃堕棿銆?
### 2.5 閿佸畾杞﹁締搴撳瓨

**鎺ュ彛**: `POST /api/v1/vehicles/lock`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/vehicle.ts`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "vehicleId": "vehicle_001",
  "startDate": "2025-12-25",
  "endDate": "2025-12-30"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "搴撳瓨閿佸畾鎴愬姛",
  "data": {
    "lockId": "lock_123",
    "expiresAt": "2025-12-24T10:15:00+08:00"
  }
}
```

**涓氬姟璇存槑**: 鐢ㄤ簬璁㈠崟鍒涘缓娴佺▼涓殑搴撳瓨閿佸畾鏈哄埗,閿佸畾鏃堕棿15鍒嗛挓

---

## 3. 璁㈠崟绠＄悊妯″潡 (orders)

### 3.1 鍒涘缓璁㈠崟

**鎺ュ彛**: `POST /api/v1/orders`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/order.js:5`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "vehicleId": "string",
  "pickupStoreId": "string",
  "pickupDate": "2025-12-01T10:00:00+08:00",
  "returnStoreId": "string",
  "returnDate": "2025-12-03T18:00:00+08:00",
  "insuranceType": "standard",
  "selectedServices": ["string"],
  "couponCode": "string",
  "useWalletBalance": false,
  "contactInfo": {
    "name": "string",
    "phone": "string",
    "idCard": "string",
    "driverLicense": "string"
  }
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "璁㈠崟鍒涘缓鎴愬姛",
  "data": {
    "orderId": "string",
    "orderNo": "DD202511260001",
    "status": "PENDING_PAYMENT",
    "amount": {
      "vehicleFee": 1160,
      "insuranceFee": 160,
      "serviceFee": 100,
      "discount": 100,
      "totalAmount": 1320
    },
    "expireTime": "2025-11-26T10:15:00+08:00"
  }
}
```

### 3.2 璁＄畻璁㈠崟浠锋牸

**鎺ュ彛**: `POST /api/v1/orders/calculate-price`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/order.js:25`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**: 涓庡垱寤鸿鍗曠浉鍚岀殑鍙傛暟锛屼絾涓嶅疄闄呭垱寤鸿鍗曘€?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "vehicleFee": 1160,
    "insuranceFee": 160,
    "serviceFee": 100,
    "discount": 100,
    "totalAmount": 1320,
    "breakdown": [
      {
        "name": "鍩虹绉熼噾",
        "amount": 1160,
        "description": "2澶?x 580鍏?澶?
      }
    ]
  }
}
```

### 3.3 鑾峰彇鐢ㄦ埛璁㈠崟鍒楄〃

**鎺ュ彛**: `GET /api/v1/orders`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/order.js:10`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鏌ヨ鍙傛暟**:

- status: string (鍙€? - 璁㈠崟鐘舵€佺瓫閫?- page: number (鍙€? - 椤电爜锛岄粯璁?
- limit: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "orderId": "string",
        "orderNo": "string",
        "status": "PENDING_PAYMENT",
        "vehicle": {
          "id": "string",
          "name": "string",
          "image": "string"
        },
        "pickupInfo": {
          "storeName": "string",
          "date": "2025-12-01T10:00:00+08:00"
        },
        "returnInfo": {
          "storeName": "string",
          "date": "2025-12-03T18:00:00+08:00"
        },
        "totalAmount": 1320,
        "createdAt": "2025-11-26T10:00:00+08:00"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 50,
      "totalPages": 3
    }
  }
}
```

### 3.4 鑾峰彇璁㈠崟璇︽儏

**鎺ュ彛**: `GET /api/v1/orders/{orderId}`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/order.js:15`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**: 鍖呭惈璁㈠崟鐨勫畬鏁翠俊鎭紝鍖呮嫭杞﹁締淇℃伅銆佷环鏍兼槑缁嗐€佺姸鎬佹棩蹇楃瓑銆?
### 3.5 鍙栨秷璁㈠崟

**鎺ュ彛**: `POST /api/v1/orders/{orderId}/cancel`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/order.js:20`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- reason: string (蹇呭～) - 鍙栨秷鍘熷洜

### 3.6 鑾峰彇璁㈠崟鐘舵€佸垪琛?
**鎺ュ彛**: `GET /api/v1/orders/status-list`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/order.ts`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {"value": "PENDING", "label": "寰呮敮浠?},
    {"value": "PAID", "label": "宸叉敮浠?},
    {"value": "CONFIRMED", "label": "宸茬‘璁?},
    {"value": "COMPLETED", "label": "宸插畬鎴?},
    {"value": "CANCELLED", "label": "宸插彇娑?}
  ]
}
```

### 3.7 鍒犻櫎璁㈠崟

**鎺ュ彛**: `DELETE /api/v1/orders/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/order.ts`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍒犻櫎鎴愬姛",
  "data": null
}
```

### 3.8 订单状态直改接口（已废弃）
**接口**: `PUT /api/v1/orders/{orderNo}/status`

**当前状态**: 已废弃，仅保留兼容保护。
**前端 API 位置**: 小程序端不再封装该接口。
**后端实现位置**: `backend/src/routes/v1/orders.ts`
**联调结果**: 已验证固定返回 410。

普通租赁订单状态必须由以下链路产生，不允许小程序、PC 管理端或移动管理端直接改订单状态：

1. 支付成功或支付审核通过后，订单停留在 `paid`。
2. PC 管理端通过 `/api/admin/v1/orders/{orderNo}/decision` 确认或拒绝订单。
3. 确认订单后由后端自动创建或复用 `pickup` 取车交付记录。
4. 移动管理端完成取车、还车等现场业务节点后，后端自动同步订单状态；PC 管理端只负责回看记录、补录人员和异常兜底，不把人工派单作为普通订单主流程前置条件。

**废弃接口响应**:
```json
{
  "code": 410,
  "message": "order status must be changed through order decision or fulfillment task flow",
  "data": null
}
```

---

## 4. 鐗规儬绉熻溅妯″潡 (special-offers)

### 4.1 鑾峰彇鐗规儬濂楅鍒楄〃

**鎺ュ彛**: `GET /api/v1/special-offers`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/pages/special-offer/list.vue:236`

**鍓嶇API浣嶇疆**: `miniprogram/api/special-offer.ts:13`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- route: string (鍙€? - 璺嚎绛涢€夛紙濡傦細hangzhou, shanghai锛?- priceRange: string (鍙€? - 浠锋牸鍖洪棿锛堝锛?-1000, 1000-1500锛?- sortBy: string (鍙€? - 鎺掑簭鏂瑰紡锛坧rice-asc, price-desc, quota锛?- page: number (鍙€? - 椤电爜锛岄粯璁?
- limit: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "route": {
          "from": "鏉窞",
          "to": "鍗冨矝婀?
        },
        "vehicle": {
          "name": "渚濈淮鏌鑳淐鍨嬫埧杞?,
          "image": "string",
          "features": ["鑷姩鎸?, "4-6浜?, "鐙珛鍗荡"]
        },
        "packagePrice": 1280,
        "originalPrice": 1680,
        "rentalDays": 3,
        "availableTimeRange": {
          "start": "2025-12-01",
          "end": "2025-12-31"
        },
        "remainingQuota": 3,
        "totalQuota": 10
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 50,
      "totalPages": 3
    }
  }
}
```

### 4.2 鑾峰彇鐗规儬濂楅璇︽儏

**鎺ュ彛**: `GET /api/v1/special-offers/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/pages/special-offer/detail.vue:95`

**鍓嶇API浣嶇疆**: `miniprogram/api/special-offer.ts:34`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "string",
    "route": {
      "from": "鏉窞",
      "to": "鍗冨矝婀?
    },
    "vehicle": {
      "name": "渚濈淮鏌鑳淐鍨嬫埧杞?,
      "images": ["string"],
      "specifications": [
        { "label": "杞﹀瀷", "value": "C鍨嬫埧杞? },
        { "label": "搴т綅鏁?, "value": "4-6搴? }
      ],
      "features": ["鐙珛鍗荡", "澶槼鑳界郴缁?]
    },
    "packagePrice": 1280,
    "originalPrice": 1680,
    "rentalDays": 3,
    "remainingQuota": 3,
    "totalQuota": 10,
    "pickupStore": {
      "name": "鏉窞瑗挎箹闂ㄥ簵",
      "address": "娴欐睙鐪佹澀宸炲競瑗挎箹鍖烘枃涓夎矾123鍙?
    },
    "returnStore": {
      "name": "鍗冨矝婀栨櫙鍖洪棬搴?,
      "address": "娴欐睙鐪佹澀宸炲競娣冲畨鍘垮崈宀涙箹闀囩幆婀栬矾88鍙?
    },
    "availableTimeRange": {
      "start": "2025-12-01",
      "end": "2025-12-31"
    },
    "packageIncludes": [
      { "name": "杞﹁締绉熼噾", "description": "3澶?鏅氬浐瀹氱鏈? },
      { "name": "鍩虹淇濋櫓", "description": "绗笁鑰呰矗浠婚櫓" }
    ],
    "bookingNotices": ["string"],
    "cancellationPolicy": [
      { "condition": "鍑哄彂鍓?澶╀互涓婂彇娑?, "result": "鍏ㄩ閫€娆? }
    ]
  }
}
```

### 4.3 鍒涘缓鐗规儬濂楅璁㈠崟

**鎺ュ彛**: `POST /api/v1/special-offers/orders`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/special-offer.ts:47`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "offerId": "string",
  "pickupDate": "2025-12-05T10:00:00+08:00",
  "insuranceType": "standard",
  "selectedServices": ["string"],
  "couponCode": "string",
  "contactInfo": {
    "name": "string",
    "phone": "string",
    "idCard": "string",
    "driverLicense": "string"
  }
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "璁㈠崟鍒涘缓鎴愬姛",
  "data": {
    "orderId": "string",
    "orderNo": "DD202512050001",
    "status": "PENDING_PAYMENT",
    "amount": {
      "packageFee": 1280,
      "insuranceFee": 80,
      "serviceFee": 50,
      "discount": 100,
      "totalAmount": 1310
    },
    "returnTime": "2025-12-08T10:00:00+08:00",
    "expireTime": "2025-12-05T10:15:00+08:00"
  }
}
```

### 4.4 璁＄畻鐗规儬濂楅浠锋牸

**鎺ュ彛**: `POST /api/v1/special-offers/calculate-price`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/special-offer.ts:71`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**: 涓庡垱寤鸿鍗曠浉鍚岀殑鍙傛暟锛屼絾涓嶅疄闄呭垱寤鸿鍗曘€?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "packageFee": 1280,
    "insuranceFee": 80,
    "serviceFee": 50,
    "discount": 100,
    "totalAmount": 1310,
    "breakdown": [
      {
        "name": "濂楅璐圭敤",
        "amount": 1280,
        "description": "鏉窞鈫掑崈宀涙箹 3澶?鏅?
      },
      {
        "name": "淇濋櫓璐圭敤",
        "amount": 80,
        "description": "鏍囧噯闄?
      }
    ]
  }
}
```

### 4.5 妫€鏌ュ椁愬彲鐢ㄦ€?
**鎺ュ彛**: `GET /api/v1/special-offers/{id}/availability`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/special-offer.ts:87`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- pickupDate: string (蹇呭～) - 鍙栬溅鏃ユ湡

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "available": true,
    "remainingQuota": 3,
    "message": "璇ユ棩鏈熷彲棰勮"
  }
}
```

---

## 5. 钀ュ湴棰勮妯″潡 (campsites)

### 5.1 鑾峰彇钀ュ湴鍒楄〃

**鎺ュ彛**: `GET /api/v1/campsites`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/pages/campsite/list.vue:167`

**鍓嶇API浣嶇疆**: `miniprogram/api/campsite.ts:95`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0
- distance: string (鍙€? - 璺濈绛涢€夛紙濡傦細0-5, 5-10, 10-20, 20-锛?- price: string (鍙€? - 浠锋牸绛涢€夛紙濡傦細0-200, 200-300, 300-400, 400-锛?- type: string (鍙€? - 绫诲瀷绛涢€夛紙lake, mountain, sea, forest锛?- keyword: string (鍙€? - 鎼滅储鍏抽敭璇?- latitude: number (鍙€? - 鐢ㄦ埛绾害
- longitude: number (鍙€? - 鐢ㄦ埛缁忓害

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "name": "鍗冨矝婀栨埧杞﹁惀鍦?,
        "image": "string",
        "images": ["string"],
        "tags": ["婀栨櫙", "鐑х儰", "WiFi"],
        "rating": 4.8,
        "reviewCount": 156,
        "distance": 5.2,
        "price": 280,
        "availableSites": 8,
        "isHot": true,
        "address": "娴欐睙鐪佹澀宸炲競娣冲畨鍘垮崈宀涙箹闀囩幆婀栬矾88鍙?
      }
    ],
    "total": 50,
    "page": 1,
    "pageSize": 20,
    "hasMore": true
  }
}
```

### 5.2 鑾峰彇钀ュ湴璇︽儏

**鎺ュ彛**: `GET /api/v1/campsites/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/pages/campsite/detail.vue:236`

**鍓嶇API浣嶇疆**: `miniprogram/api/campsite.ts:108`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "string",
    "name": "鍗冨矝婀栨埧杞﹁惀鍦?,
    "images": ["string"],
    "rating": 4.8,
    "reviewCount": 156,
    "address": "娴欐睙鐪佹澀宸炲競娣冲畨鍘垮崈宀涙箹闀囩幆婀栬矾88鍙?,
    "distance": 5.2,
    "minPrice": 280,
    "isHot": true,
    "features": ["婀栨櫙", "鐑х儰鍖?, "WiFi瑕嗙洊", "24灏忔椂鐑按"],
    "facilities": [
      {
        "name": "娣嬫荡闂?,
        "icon": "fire"
      },
      {
        "name": "鍗敓闂?,
        "icon": "home"
      }
    ],
    "siteTypes": [
      {
        "id": "string",
        "name": "鏍囧噯钀ヤ綅",
        "description": "閫傚悎灏忓瀷鎴胯溅鎴栧笎绡凤紝閰嶅鍩虹璁炬柦",
        "area": 50,
        "capacity": 4,
        "price": 280,
        "available": 8
      }
    ],
    "description": "钀ュ湴璇︾粏浠嬬粛...",
    "checkInNotices": ["鍏ヤ綇鏃堕棿锛?4:00鍚庯紝閫€鎴挎椂闂达細12:00鍓?],
    "cancellationPolicy": [
      {
        "condition": "鍏ヤ綇鍓?澶╀互涓婂彇娑?,
        "result": "鍏ㄩ閫€娆?
      }
    ],
    "reviews": [
      {
        "id": "string",
        "userName": "鎴胯溅鏃呰瀹?,
        "userAvatar": "string",
        "rating": 5,
        "content": "钀ュ湴鐜闈炲父濂?..",
        "images": ["string"],
        "createdAt": "2025-11-25"
      }
    ]
  }
}
```

### 5.3 鍒涘缓钀ュ湴棰勮璁㈠崟

**鎺ュ彛**: `POST /api/v1/campsites/bookings`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/pages/campsite/booking.vue:329`

**鍓嶇API浣嶇疆**: `miniprogram/api/campsite.ts:121`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "campsiteId": "string",
  "siteTypeId": "string",
  "checkInDate": "2025-12-05",
  "checkOutDate": "2025-12-07",
  "guests": 2,
  "contactName": "寮犱笁",
  "contactPhone": "13800138000",
  "remark": "闇€瑕侀潬杩戞箹杈圭殑浣嶇疆"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "棰勮鎴愬姛",
  "data": {
    "orderId": "string",
    "orderNo": "CS202512050001",
    "status": "PENDING_PAYMENT",
    "totalPrice": 610,
    "paymentDeadline": "2025-12-05T10:15:00+08:00"
  }
}
```

### 5.4 璁＄畻钀ュ湴棰勮浠锋牸

**鎺ュ彛**: `POST /api/v1/campsites/calculate-price`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/campsite.ts:135`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "campsiteId": "string",
  "siteTypeId": "string",
  "checkInDate": "2025-12-05",
  "checkOutDate": "2025-12-07",
  "guests": 2
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "siteFee": 560,
    "cleaningFee": 50,
    "serviceFee": 0,
    "totalPrice": 610,
    "nights": 2
  }
}
```

### 5.5 妫€鏌ヨ惀浣嶅彲鐢ㄦ€?
**鎺ュ彛**: `POST /api/v1/campsites/check-availability`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/campsite.ts:149`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "campsiteId": "string",
  "siteTypeId": "string",
  "checkInDate": "2025-12-05",
  "checkOutDate": "2025-12-07"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "available": true,
    "remainingCount": 8,
    "message": "璇ユ椂闂存鍙璁?
  }
}
```

### 5.6 鑾峰彇钀ュ湴璇勪环鍒楄〃

**鎺ュ彛**: `GET /api/v1/campsites/{id}/reviews`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/campsite.ts:163`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "userName": "鎴胯溅鏃呰瀹?,
        "userAvatar": "string",
        "rating": 5,
        "content": "钀ュ湴鐜闈炲父濂?..",
        "images": ["string"],
        "createdAt": "2025-11-25"
      }
    ],
    "total": 156,
    "hasMore": true
  }
}
```

### 5.7 鑾峰彇闄勮繎钀ュ湴

**鎺ュ彛**: `GET /api/v1/campsites/nearby`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/campsite.ts:179`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- latitude: number (蹇呭～) - 绾害
- longitude: number (蹇呭～) - 缁忓害
- radius: number (鍙€? - 鍗婂緞锛堝叕閲岋級锛岄粯璁?0
- limit: number (鍙€? - 杩斿洖鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "string",
      "name": "鍗冨矝婀栨埧杞﹁惀鍦?,
      "image": "string",
      "rating": 4.8,
      "reviewCount": 156,
      "distance": 5.2,
      "price": 280,
      "availableSites": 8,
      "isHot": true
    }
  ]
}
```

### 5.8 鑾峰彇鐑棬钀ュ湴

**鎺ュ彛**: `GET /api/v1/campsites/hot`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/campsite.ts:195`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- limit: number (鍙€? - 杩斿洖鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "string",
      "name": "鍗冨矝婀栨埧杞﹁惀鍦?,
      "image": "string",
      "rating": 4.8,
      "reviewCount": 156,
      "distance": 5.2,
      "price": 280,
      "availableSites": 8,
      "isHot": true
    }
  ]
}
```

---

## 6. 鎴胯溅鏃呮父妯″潡 (tours)

### 6.1 鑾峰彇鏃呮父绾胯矾鍒楄〃

**鎺ュ彛**: `GET /api/v1/tours`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/pages/tour/list.vue:157`

**鍓嶇API浣嶇疆**: `miniprogram/api/tour.ts:95`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0
- duration: string (鍙€? - 琛岀▼澶╂暟绛涢€夛紙濡傦細3-5, 6-8, 9-锛?- price: string (鍙€? - 浠锋牸绛涢€夛紙濡傦細0-3000, 3000-5000, 5000-7000, 7000-锛?- status: string (鍙€? - 鐘舵€佺瓫閫夛紙recruiting, confirmed, departed锛?- keyword: string (鍙€? - 鎼滅储鍏抽敭璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "title": "宸濊タ绉樺路绋诲煄浜氫竵鎴胯溅娣卞害娓?,
        "image": "string",
        "tags": ["楂樺師椋庡厜", "鎽勫奖澶╁爞", "钘忔棌鏂囧寲"],
        "days": 7,
        "minPeople": 5,
        "maxPeople": 12,
        "currentPeople": 8,
        "price": 4980,
        "childPrice": 2490,
        "status": "recruiting",
        "isHot": true,
        "available": 4
      }
    ],
    "total": 50,
    "page": 1,
    "pageSize": 20,
    "hasMore": true
  }
}
```

### 6.2 鑾峰彇鏃呮父绾胯矾璇︽儏

**鎺ュ彛**: `GET /api/v1/tours/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/pages/tour/detail.vue:236`

**鍓嶇API浣嶇疆**: `miniprogram/api/tour.ts:109`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "string",
    "title": "宸濊タ绉樺路绋诲煄浜氫竵鎴胯溅娣卞害娓?,
    "images": ["string"],
    "tags": ["楂樺師椋庡厜", "鎽勫奖澶╁爞", "钘忔棌鏂囧寲"],
    "duration": 7,
    "minPeople": 5,
    "maxPeople": 12,
    "destination": "鍥涘窛路绋诲煄浜氫竵",
    "pricePerPerson": 4980,
    "childPrice": 2490,
    "isHot": true,
    "batches": [
      {
        "id": "string",
        "departureDate": "2025-12-15",
        "status": "recruiting",
        "currentPeople": 8,
        "maxPeople": 12
      }
    ],
    "itinerary": [
      {
        "title": "鎴愰兘闆嗗悎",
        "content": "鍏ㄥぉ鎴愰兘闆嗗悎锛屽叆浣忛厭搴?..",
        "highlights": ["鎴愰兘缇庨", "鑷敱娲诲姩"]
      }
    ],
    "priceIncludes": ["鍏ㄧ▼鎴胯溅浣跨敤璐?, "6鏅氫綇瀹?],
    "priceExcludes": ["寰€杩旀垚閮藉ぇ浜ら€?, "鍗堥鍜屾櫄椁?],
    "bookingNotices": ["鏈嚎璺负鎴愬洟浜у搧..."],
    "cancellationPolicy": [
      {
        "condition": "鍑哄彂鍓?澶╀互涓婂彇娑?,
        "result": "鍏ㄩ閫€娆?
      }
    ]
  }
}
```

### 6.3 鍒涘缓鏃呮父棰勮璁㈠崟

**鎺ュ彛**: `POST /api/v1/tours/bookings`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/pages/tour/booking.vue:329`

**鍓嶇API浣嶇疆**: `miniprogram/api/tour.ts:122`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "tourId": "string",
  "batchId": "string",
  "adults": 2,
  "children": 1,
  "contactName": "寮犱笁",
  "contactPhone": "13800138000",
  "idCard": "330106199001011234",
  "emergencyContact": "鏉庡洓",
  "emergencyPhone": "13900139000",
  "remark": "鏈夐珮鍘熷弽搴斿彶锛岄渶瑕佺壒鍒叧娉?,
  "couponId": "CP004"
}
```

> couponId 涓哄彲閫夊瓧娈碉紝浠呭湪鐢ㄦ埛閫夋嫨浜嗕笌鎴胯溅鏃呮父璁㈠崟绫诲瀷鍖归厤鐨勪紭鎯犲埜鏃朵紶鍏ワ紝骞剁敱绠＄悊绔湪鍒涘缓浼樻儬鍒告椂閰嶇疆閫傜敤鐨勪骇鍝佽寖鍥达紙鎴胯溅绉熻祦銆佽惀鍦般€佹梾娓镐簰涓嶉€氱敤锛夈€?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "棰勮鎴愬姛",
  "data": {
    "orderId": "string",
    "orderNo": "TR202512050001",
    "status": "PENDING_PAYMENT",
    "totalPrice": 12450,
    "paymentDeadline": "2025-12-05T10:15:00+08:00"
  }
}
```

### 6.4 璁＄畻鏃呮父棰勮浠锋牸

**鎺ュ彛**: `POST /api/v1/tours/calculate-price`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇API瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/tour.ts:136`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "tourId": "string",
  "batchId": "string",
  "adults": 2,
  "children": 1
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "adultFee": 9960,
    "childFee": 2490,
    "insuranceFee": 150,
    "totalPrice": 12600,
    "breakdown": [
      {
        "name": "鎴愪汉璐圭敤",
        "amount": 9960,
        "description": "楼4980 脳 2浜?
      },
      {
        "name": "鍎跨璐圭敤",
        "amount": 2490,
        "description": "楼2490 脳 1浜?
      },
      {
        "name": "淇濋櫓璐圭敤",
        "amount": 150,
        "description": "楼50 脳 3浜?
      }
    ]
  }
}
```

### 6.5 妫€鏌ユ壒娆″彲鐢ㄦ€?
**鎺ュ彛**: `POST /api/v1/tours/check-availability`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇API瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/tour.ts:150`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "tourId": "string",
  "batchId": "string",
  "people": 3
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "available": true,
    "remainingSeats": 4,
    "message": "璇ユ壒娆¤繕鏈?涓悕棰?
  }
}
```

### 6.6 鑾峰彇鐑棬鏃呮父绾胯矾

**鎺ュ彛**: `GET /api/v1/tours/hot`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇API瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/tour.ts:164`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- limit: number (鍙€? - 杩斿洖鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "string",
      "title": "宸濊タ绉樺路绋诲煄浜氫竵鎴胯溅娣卞害娓?,
      "image": "string",
      "tags": ["楂樺師椋庡厜", "鎽勫奖澶╁爞"],
      "days": 7,
      "price": 4980,
      "status": "recruiting",
      "isHot": true
    }
  ]
}
```

### 6.7 鑾峰彇鎺ㄨ崘鏃呮父绾胯矾

**鎺ュ彛**: `GET /api/v1/tours/recommended`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇API瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/tour.ts:178`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- limit: number (鍙€? - 杩斿洖鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "string",
      "title": "浜戝崡绉樺路棣欐牸閲屾媺姊呴噷闆北琛?,
      "image": "string",
      "tags": ["闆北椋庡厜", "钘忓尯鏂囧寲"],
      "days": 6,
      "price": 4280,
      "status": "recruiting"
    }
  ]
}
```

### 6.8 鑾峰彇鎵规鍒楄〃

**鎺ュ彛**: `GET /api/v1/tours/{id}/batches`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇API瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/tour.ts:192`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "string",
      "departureDate": "2025-12-15",
      "status": "recruiting",
      "currentPeople": 8,
      "maxPeople": 12
    }
  ]
}
```

---

## 7. 鏀粯妯″潡 (payments)

### 7.1 鍒涘缓鏀粯璁㈠崟

**鎺ュ彛**: `POST /api/v1/payments`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/payment.js:10`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "orderId": "string",
  "paymentMethod": "wechat",
  "amount": 1320,
  "splitPayment": [
    {
      "method": "wallet",
      "amount": 320
    },
    {
      "method": "wechat",
      "amount": 1000
    }
  ]
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "paymentNo": "string",
    "paymentParams": {
      "appId": "string",
      "timeStamp": "string",
      "nonceStr": "string",
      "package": "string",
      "signType": "MD5",
      "paySign": "string"
    }
  }
}
```

### 4.2 鏌ヨ鏀粯鐘舵€?
**鎺ュ彛**: `GET /api/v1/payments/{paymentNo}/status`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/payment.js:15`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "status": "SUCCESS",
    "paidAt": "2025-11-26T10:05:00+08:00",
    "amount": 1320,
    "method": "wechat"
  }
}
```

---

## 8. 鎵樼涓績妯″潡 (hosting)

### 8.1 鑾峰彇鎵樼鏀剁泭

**鎺ュ彛**: `GET /api/v1/hosting/income`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:10`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "totalIncome": 125800.50,
    "todayIncome": 350.00,
    "monthIncome": 8500.00,
    "availableBalance": 5200.00,
    "frozenBalance": 0
  }
}
```

### 5.2 鑾峰彇鎵樼杞﹁締鍒楄〃

**鎺ュ彛**: `GET /api/v1/hosting/vehicles`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:20`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- status: string (鍙€? - 杞﹁締鐘舵€侊細operating/maintenance/self_use
- page: number (鍙€? - 椤电爜锛岄粯璁?
- limit: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "plateNumber": "string",
        "brand": "string",
        "model": "string",
        "image": "string",
        "status": "operating",
        "location": "string",
        "todayIncome": 350.00,
        "monthIncome": 8500.00,
        "totalIncome": 125800.50,
        "hostingStartDate": "2024-01-15"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 3,
      "totalPages": 1
    }
  }
}
```

### 5.3 鎻愪氦鑷湁杞︽墭绠＄敵璇?
**鎺ュ彛**: `POST /api/v1/hosting/old-car/apply`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:30`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "vehicleInfo": {
    "plateNumber": "string",
    "brand": "string",
    "model": "string",
    "year": 2020,
    "mileage": 50000,
    "registrationCertificate": "string"
  },
  "photos": ["string"],
  "ownerInfo": {
    "name": "string",
    "phone": "string",
    "idCard": "string"
  },
  "storeId": "string"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "applicationId": "string",
    "status": "pending",
    "estimatedReviewTime": "1-3涓伐浣滄棩"
  }
}
```

### 5.4 鎻愪氦璐溅鎵樼鐢宠

**鎺ュ彛**: `POST /api/v1/hosting/new-car/apply`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:40`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "modelId": "string",
  "installmentPeriod": 24,
  "applicantInfo": {
    "name": "string",
    "phone": "string",
    "idCard": "string",
    "income": "string"
  }
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "applicationId": "string",
    "status": "pending",
    "estimatedReviewTime": "3-5涓伐浣滄棩"
  }
}
```

### 5.5 鐢宠杞︿富鑷敤

**鎺ュ彛**: `POST /api/v1/hosting/self-use/apply`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:50`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "vehicleId": "string",
  "pickupStoreId": "string",
  "returnStoreId": "string",
  "pickupTime": "2025-12-05T10:00:00+08:00",
  "returnTime": "2025-12-10T18:00:00+08:00",
  "additionalServices": ["string"]
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "orderId": "string",
    "status": "pending",
    "totalFee": 500.00,
    "serviceFee": 300.00,
    "crossCityFee": 200.00
  }
}
```

### 5.6 鑾峰彇鏀剁泭鏄庣粏

**鎺ュ彛**: `GET /api/v1/hosting/income/detail`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:60`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- vehicleId: string (鍙€? - 杞﹁締ID
- startDate: string (鍙€? - 寮€濮嬫棩鏈?- endDate: string (鍙€? - 缁撴潫鏃ユ湡
- page: number (鍙€? - 椤电爜锛岄粯璁?
- limit: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "vehicleId": "string",
        "plateNumber": "string",
        "date": "2025-12-01",
        "income": 350.00,
        "type": "rental",
        "description": "绉熻祦鏀剁泭"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 156,
      "totalPages": 8
    }
  }
}
```

### 5.7 鎻愮幇

**鎺ュ彛**: `POST /api/v1/hosting/withdraw`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:70`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "amount": 1000.00,
  "bankCard": "string"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "withdrawId": "string",
    "status": "processing",
    "estimatedArrivalTime": "T+1鍒拌处"
  }
}
```

### 5.8 鑾峰彇杞﹁締璇︽儏

**鎺ュ彛**: `GET /api/v1/hosting/vehicles/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:80`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "string",
    "plateNumber": "string",
    "brand": "string",
    "model": "string",
    "images": ["string"],
    "status": "operating",
    "location": "string",
    "todayIncome": 350.00,
    "monthIncome": 8500.00,
    "totalIncome": 125800.50,
    "hostingStartDate": "2024-01-15",
    "insurance": {
      "expiryDate": "2025-12-31",
      "status": "valid"
    },
    "maintenance": {
      "lastDate": "2025-11-01",
      "nextDate": "2026-02-01"
    }
  }
}
```

### 5.9 鑾峰彇鐑棬杞﹀瀷

**鎺ュ彛**: `GET /api/v1/hosting/popular-models`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:90`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "brand": "string",
        "model": "string",
        "image": "string",
        "price": 450000,
        "monthlyIncome": 3500,
        "annualReturn": "9.3%",
        "installmentOptions": [12, 24, 36]
      }
    ]
  }
}
```

### 5.10 鑾峰彇闂ㄥ簵鍒楄〃

**鎺ュ彛**: `GET /api/v1/hosting/stores`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/hosting.ts:100`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- city: string (鍙€? - 鍩庡競
- type: string (鍙€? - 闂ㄥ簵绫诲瀷

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "name": "string",
        "address": "string",
        "phone": "string",
        "latitude": 39.9042,
        "longitude": 116.4074,
        "businessHours": "09:00-18:00"
      }
    ]
  }
}
```

---

## 9. 浼樻儬鍒告ā鍧?(coupons)

### 9.1 鑾峰彇鍙敤浼樻儬鍒?
**鎺ュ彛**: `GET /api/v1/coupons/available`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.js:12`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- orderAmount: number (蹇呭～) - 璁㈠崟閲戦
- vehicleId: string (鍙€? - 杞﹁締ID
- category: string (鍙€? - 杞﹁締鍒嗙被

### 9.2 棰嗗彇浼樻儬鍒?
**鎺ュ彛**: `POST /api/v1/coupons/{id}/claim`

**寮€鍙戠姸鎬?*: 寰呭悗绔紑鍙?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.js:33`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
### 9.3 鑾峰彇浼樻儬鍒稿垪琛紙鐗规儬鍟嗗煄锛?
**鎺ュ彛**: `GET /api/v1/coupons`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:14`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- category: string (鍙€? - 浼樻儬鍒稿垎绫伙細all/discount/rate/daily/service/special
- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "name": "string",
        "type": "discount|rate|daily|service|special",
        "amount": 50,
        "condition": "婊?00鍏冨彲鐢?,
        "scope": "鎴胯溅绉熻祦",
        "validity": "棰嗗彇鍚?0澶╂湁鏁?,
        "price": 0,
        "stock": 1000,
        "claimed": false,
        "soldOut": false,
        "isNew": true,
        "isVip": false,
        "isHot": true
      }
    ],
    "total": 100,
    "page": 1,
    "pageSize": 10
  }
}
```

### 9.4 鑾峰彇浼樻儬鍒歌鎯?
**鎺ュ彛**: `GET /api/v1/coupons/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:26`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "string",
    "name": "鎴胯溅绉熻祦50鍏冩弧鍑忓埜",
    "type": "discount",
    "amount": 50,
    "condition": "婊?00鍏冨彲鐢?,
    "scope": "閫傜敤浜庢墍鏈夋埧杞︾璧佽鍗?,
    "validity": "棰嗗彇鍚?0澶╁唴鏈夋晥",
    "description": "鏈紭鎯犲埜閫傜敤浜庢墍鏈夋埧杞︾璧佽鍗?..",
    "stackRule": "涓嶅彲涓庡叾浠栨弧鍑忓埜鍙犲姞浣跨敤",
    "specialLimit": "浠呴檺鏂扮敤鎴烽鍗曚娇鐢?,
    "price": 0,
    "stock": 1000,
    "limitPerUser": 1
  }
}
```

### 9.5 鑾峰彇鎴戠殑浼樻儬鍒稿垪琛?
**鎺ュ彛**: `GET /api/v1/coupons/my`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:68`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- status: string (鍙€? - 浼樻儬鍒哥姸鎬侊細unused/used/expired
- page: number (鍙€? - 椤电爜
- pageSize: number (鍙€? - 姣忛〉鏁伴噺

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "name": "string",
        "type": "discount",
        "amount": 50,
        "condition": "婊?00鍏冨彲鐢?,
        "scope": "鎴胯溅绉熻祦",
        "expiryDate": "2025-12-05",
        "usedDate": "2025-11-20",
        "orderId": "ORD202511200001"
      }
    ],
    "total": 10,
    "page": 1,
    "pageSize": 10
  }
}
```

### 9.6 鍒嗕韩浼樻儬鍒?
**鎺ュ彛**: `POST /api/v1/coupons/{id}/share`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:80`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "shareUrl": "https://example.com/coupon/123",
    "shareCode": "SHARE123"
  }
}
```

### 9.7 鑾峰彇浼樻儬鍒稿垎绫?
**鎺ュ彛**: `GET /api/v1/coupons/categories`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:46`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    { "id": "all", "name": "鍏ㄩ儴" },
    { "id": "discount", "name": "婊″噺鍒? },
    { "id": "rate", "name": "鎶樻墸鍒? },
    { "id": "daily", "name": "鏃ョ鎶垫墸" },
    { "id": "service", "name": "鏈嶅姟璐瑰噺鍏? },
    { "id": "special", "name": "鐗规畩鍒哥" }
  ]
}
```

### 9.8 妫€鏌ヤ紭鎯犲埜鍙敤鎬?
**鎺ュ彛**: `POST /api/v1/coupons/check-availability`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:54`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- couponId: string (蹇呭～) - 浼樻儬鍒窱D
- orderId: string (鍙€? - 璁㈠崟ID
- orderAmount: number (鍙€? - 璁㈠崟閲戦

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "available": true,
    "reason": ""
  }
}
```

### 9.9 鐢熸垚閭€璇风爜

**鎺ュ彛**: `POST /api/v1/invite/generate-code`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:89`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "inviteCode": "DAODAO2025",
    "inviteUrl": "https://example.com/invite/DAODAO2025"
  }
}
```

### 9.10 鑾峰彇閭€璇风粺璁?
**鎺ュ彛**: `GET /api/v1/invite/stats`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:96`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "totalInvites": 12,
    "successfulRegistrations": 8,
    "completedFirstOrders": 5,
    "totalRewards": 15,
    "inviteCode": "DAODAO2025"
  }
}
```

### 9.11 鑾峰彇閭€璇疯褰?
**鎺ュ彛**: `GET /api/v1/invite/records`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/coupon.ts:104`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- page: number (鍙€? - 椤电爜
- pageSize: number (鍙€? - 姣忛〉鏁伴噺

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "string",
        "username": "寮犱笁",
        "avatar": "string",
        "registerTime": "2025-11-28 10:30:00",
        "status": "registered|first_order_completed",
        "rewardStatus": "pending|granted"
      }
    ],
    "total": 10,
    "page": 1,
    "pageSize": 10
  }
}
```

---

## 17. 闂ㄥ簵妯″潡 (stores)

### 17.1 鑾峰彇鍩庡競鍒楄〃

**鎺ュ彛**: `GET /api/v1/stores/cities`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/store.ts:107`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "city_001",
      "name": "鏉窞",
      "code": "hangzhou",
      "province": "娴欐睙鐪?,
      "storeCount": 5,
      "isHot": true
    }
  ]
}
```

### 17.2 鑾峰彇闂ㄥ簵鍒楄〃

**鎺ュ彛**: `GET /api/v1/stores`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/store.ts:119`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- cityId: string (蹇呭～) - 鍩庡競ID

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "store_001",
        "cityId": "city_001",
        "name": "鏉窞瑗挎箹闂ㄥ簵",
        "address": "娴欐睙鐪佹澀宸炲競瑗挎箹鍖烘枃涓夎矾123鍙?,
        "phone": "0571-88888888",
        "latitude": 30.2741,
        "longitude": 120.1551,
        "businessHours": "09:00-18:00",
        "vehicleCount": 15,
        "rating": 4.8,
        "reviewCount": 156,
        "images": ["/static/images/store1.jpg"],
        "facilities": ["鍋滆溅鍦?, "浼戞伅鍖?, "鍏呯數妗?, "WiFi"],
        "isRecommended": true
      }
    ],
    "total": 2
  }
}
```

### 17.3 鑾峰彇闂ㄥ簵璇︽儏

**鎺ュ彛**: `GET /api/v1/stores/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/store.ts:136`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "store_001",
    "cityId": "city_001",
    "name": "鏉窞瑗挎箹闂ㄥ簵",
    "address": "娴欐睙鐪佹澀宸炲競瑗挎箹鍖烘枃涓夎矾123鍙?,
    "phone": "0571-88888888",
    "latitude": 30.2741,
    "longitude": 120.1551,
    "businessHours": "09:00-18:00",
    "vehicleCount": 15,
    "rating": 4.8,
    "reviewCount": 156,
    "images": ["/static/images/store1.jpg"],
    "facilities": ["鍋滆溅鍦?, "浼戞伅鍖?, "鍏呯數妗?, "WiFi"],
    "isRecommended": true,
    "description": "鏈棬搴楁彁渚涗笓涓氱殑鎴胯溅绉熻祦鏈嶅姟锛岃溅杈嗛綈鍏紝鏈嶅姟鍛ㄥ埌銆?,
    "openingDate": "2020-01-15",
    "manager": "寮犵粡鐞?,
    "services": ["鍏嶈垂鎺ラ€?, "杞﹁締淇濆吇", "閬撹矾鏁戞彺", "淇濋櫓鐞嗚禂"]
  }
}
```

---

## 14. 浼氬憳鏈嶅姟妯″潡 (membership)

### 14.1 鑾峰彇浼氬憳淇℃伅

**鎺ュ彛**: `GET /api/v1/membership/info`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/membership.ts:mockGetMembershipInfo`

**鍓嶇API浣嶇疆**: `miniprogram/api/membership.ts:getMembershipInfo`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "mem_001",
    "userId": "user_001",
    "tagName": "PLUS浼氬憳",  // 鏍囩鍚嶇О
    "startDate": "2024-01-15",
    "endDate": "2025-01-15",
    "autoRenew": true,
    "status": "ACTIVE",
    "benefits": [
      {
        "id": "benefit_001",
        "name": "绉熻溅95鎶?,
        "description": "鎴胯溅绉熻祦浜彈95鎶樹紭鎯?,
        "icon": "discount",
        "type": "DISCOUNT",
        "value": "95%"
      }
    ]
  }
}
```

### 14.2 鑾峰彇浼氬憳濂楅鍒楄〃

**鎺ュ彛**: `GET /api/v1/membership/packages`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/membership.ts:mockGetMembershipPackages`

**鍓嶇API浣嶇疆**: `miniprogram/api/membership.ts:getMembershipPackages`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "package_001",
      "name": "PLUS浼氬憳骞村崱",
      "price": 99,
      "originalPrice": 199,
      "duration": 12,
      "isRecommended": true,
      "benefits": [
        {
          "id": "benefit_001",
          "name": "绉熻溅95鎶?,
          "description": "鎴胯溅绉熻祦浜彈95鎶樹紭鎯狅紙鐗规儬濂楅闄ゅ锛?,
          "icon": "discount",
          "type": "DISCOUNT",
          "value": "95%"
        }
      ]
    }
  ]
}
```

### 14.3 鑾峰彇浼氬憳鏉冪泭鍒楄〃

**鎺ュ彛**: `GET /api/v1/membership/benefits`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/membership.ts:getMembershipBenefits`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "benefit_001",
      "name": "绉熻溅95鎶?,
      "description": "鎴胯溅绉熻祦浜彈95鎶樹紭鎯狅紙鐗规儬濂楅闄ゅ锛?,
      "icon": "discount",
      "type": "DISCOUNT",
      "value": "95%"
    }
  ]
}
```

### 14.4 璐拱浼氬憳

**鎺ュ彛**: `POST /api/v1/membership/purchase`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/membership.ts:mockPurchaseMembership`

**鍓嶇API浣嶇疆**: `miniprogram/api/membership.ts:purchaseMembership`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "packageId": "package_001",
  "autoRenew": true,
  "paymentMethod": "wechat"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "璐拱鎴愬姛",
  "data": {
    "orderId": "order_123456",
    "orderNo": "MEM202512010001",
    "amount": 99,
    "paymentParams": {
      "appId": "wx545d8668053b84a8",
      "timeStamp": "1701234567",
      "nonceStr": "mock_nonce_123",
      "package": "prepay_id=mock_prepay_id",
      "signType": "MD5",
      "paySign": "mock_sign"
    }
  }
}
```

### 14.5 缁垂浼氬憳

**鎺ュ彛**: `POST /api/v1/membership/renew`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/membership.ts:renewMembership`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**: 鍚岃喘涔颁細鍛?
**鍝嶅簲鏍煎紡**: 鍚岃喘涔颁細鍛?
### 14.6 鍙栨秷鑷姩缁垂

**鎺ュ彛**: `POST /api/v1/membership/cancel-auto-renew`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/membership.ts:cancelAutoRenew`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "宸插彇娑堣嚜鍔ㄧ画璐?,
  "data": {
    "autoRenew": false
  }
}
```

### 14.7 寮€鍚嚜鍔ㄧ画璐?
**鎺ュ彛**: `POST /api/v1/membership/enable-auto-renew`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/membership.ts:enableAutoRenew`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "宸插紑鍚嚜鍔ㄧ画璐?,
  "data": {
    "autoRenew": true
  }
}
```

---

## 15. 璇勪环鍙嶉妯″潡 (ratings)

### 15.1 鍒涘缓璇勪环

**鎺ュ彛**: `POST /api/v1/ratings`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/rating.ts:mockCreateRating`

**鍓嶇API浣嶇疆**: `miniprogram/api/rating.ts:createRating`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "orderId": "order_001",
  "type": "VEHICLE",
  "targetId": "vehicle_001",
  "rating": 5,
  "content": "杞﹀喌闈炲父濂斤紝鍐呴儴璁炬柦榻愬叏锛岄┚椹朵綋楠屽緢妫掞紒",
  "images": [
    "https://example.com/image1.jpg",
    "https://example.com/image2.jpg"
  ],
  "tags": ["杞﹀喌濂?, "鏈嶅姟濂?, "鎬т环姣旈珮"]
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "璇勪环鎴愬姛",
  "data": {
    "id": "rating_001",
    "userId": "user_001",
    "userName": "鎴胯溅鏃呰瀹?,
    "userAvatar": "/static/images/default-avatar.png",
    "orderId": "order_001",
    "type": "VEHICLE",
    "targetId": "vehicle_001",
    "targetName": "渚濈淮鏌鑳淐鍨嬫埧杞?,
    "rating": 5,
    "content": "杞﹀喌闈炲父濂斤紝鍐呴儴璁炬柦榻愬叏锛岄┚椹朵綋楠屽緢妫掞紒",
    "images": ["https://example.com/image1.jpg"],
    "tags": ["杞﹀喌濂?, "鏈嶅姟濂?],
    "status": "PUBLISHED",
    "rewardPoints": 50,
    "createdAt": "2025-12-01T10:30:00+08:00"
  }
}
```

### 15.2 鑾峰彇鎴戠殑璇勪环鍒楄〃

**鎺ュ彛**: `GET /api/v1/ratings`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/rating.ts:mockGetMyRatings`

**鍓嶇API浣嶇疆**: `miniprogram/api/rating.ts:getMyRatings`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鏌ヨ鍙傛暟**:

- type: string (鍙€? - 璇勪环绫诲瀷锛歏EHICLE/CAMPSITE/TOUR
- status: string (鍙€? - 璇勪环鐘舵€侊細PENDING/PUBLISHED/REJECTED
- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "rating_001",
        "userId": "user_001",
        "userName": "鎴胯溅鏃呰瀹?,
        "userAvatar": "/static/images/default-avatar.png",
        "orderId": "order_001",
        "type": "VEHICLE",
        "targetId": "vehicle_001",
        "targetName": "渚濈淮鏌鑳淐鍨嬫埧杞?,
        "rating": 5,
        "content": "杞﹀喌闈炲父濂斤紝鍐呴儴璁炬柦榻愬叏锛岄┚椹朵綋楠屽緢妫掞紒",
        "images": ["/static/images/rating-1.jpg"],
        "tags": ["杞﹀喌濂?, "鏈嶅姟濂?, "鎬т环姣旈珮"],
        "status": "PUBLISHED",
        "rewardPoints": 50,
        "createdAt": "2025-11-25T10:30:00+08:00",
        "reply": {
          "id": "reply_001",
          "content": "鎰熻阿鎮ㄧ殑濂借瘎锛佹垜浠細缁х画鍔姏涓烘偍鎻愪緵鏇村ソ鐨勬湇鍔°€?,
          "createdAt": "2025-11-25T14:20:00+08:00"
        }
      }
    ],
    "total": 10,
    "page": 1,
    "pageSize": 10,
    "hasMore": false
  }
}
```

### 15.3 鑾峰彇璇勪环璇︽儏

**鎺ュ彛**: `GET /api/v1/ratings/{id}`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/rating.ts:getRatingDetail`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**: 鍚屽垱寤鸿瘎浠峰搷搴?
### 15.4 鏇存柊璇勪环

**鎺ュ彛**: `PUT /api/v1/ratings/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/rating.ts:mockUpdateRating`

**鍓嶇API浣嶇疆**: `miniprogram/api/rating.ts:updateRating`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "rating": 5,
  "content": "鏇存柊鍚庣殑璇勪环鍐呭",
  "images": ["https://example.com/image1.jpg"],
  "tags": ["杞﹀喌濂?, "鏈嶅姟濂?]
}
```

**鍝嶅簲鏍煎紡**: 鍚屽垱寤鸿瘎浠峰搷搴?
**涓氬姟瑙勫垯**:

- 浠呮敮鎸?4灏忔椂鍐呬慨鏀?- 浠呴檺淇敼1娆?- 鍟嗗宸插洖澶嶇殑璇勪环涓嶅彲淇敼

### 15.5 鍒犻櫎璇勪环

**鎺ュ彛**: `DELETE /api/v1/ratings/{id}`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/rating.ts:deleteRating`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍒犻櫎鎴愬姛",
  "data": null
}
```

### 15.6 涓婁紶璇勪环鍥剧墖

**鎺ュ彛**: `POST /api/v1/ratings/upload-image`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/rating.ts:mockUploadRatingImage`

**鍓嶇API浣嶇疆**: `miniprogram/api/rating.ts:uploadRatingImage`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**: multipart/form-data

- file: File (蹇呭～) - 鍥剧墖鏂囦欢

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "涓婁紶鎴愬姛",
  "data": {
    "url": "https://example.com/images/123456.jpg"
  }
}
```

**涓氬姟瑙勫垯**:

- 鏀寔鏍煎紡锛欽PG銆丳NG銆乄EBP
- 鍗曞紶鍥剧墖鏈€澶?MB
- 鑷姩鍘嬬缉澶勭悊
- 鏈€澶氫笂浼?寮?
---

## 16. 甯姪涓績妯″潡 (help)

### 16.1 鑾峰彇甯姪鍒嗙被鍒楄〃

**鎺ュ彛**: `GET /api/v1/help/categories`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/help.ts:mockGetHelpCategories`

**鍓嶇API浣嶇疆**: `miniprogram/api/help.ts:getHelpCategories`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "cat_001",
      "name": "绉熻溅鐩稿叧",
      "icon": "car",
      "articleCount": 12,
      "order": 1
    }
  ]
}
```

### 16.2 鑾峰彇甯姪鏂囩珷鍒楄〃

**鎺ュ彛**: `GET /api/v1/help/articles`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/help.ts:mockGetHelpArticles`

**鍓嶇API浣嶇疆**: `miniprogram/api/help.ts:getHelpArticles`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- categoryId: string (鍙€? - 鍒嗙被ID
- keyword: string (鍙€? - 鎼滅储鍏抽敭璇?- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "article_001",
        "categoryId": "cat_001",
        "categoryName": "绉熻溅鐩稿叧",
        "title": "濡備綍棰勮鎴胯溅锛?,
        "summary": "璇︾粏浠嬬粛鎴胯溅棰勮鐨勫畬鏁存祦绋嬪拰娉ㄦ剰浜嬮」",
        "content": "# 濡備綍棰勮鎴胯溅锛焅n\n## 棰勮娴佺▼...",
        "views": 1250,
        "helpful": 89,
        "isHot": true,
        "createdAt": "2025-11-01T10:00:00+08:00"
      }
    ],
    "total": 50,
    "page": 1,
    "pageSize": 10,
    "hasMore": true
  }
}
```

### 16.3 鑾峰彇甯姪鏂囩珷璇︽儏

**鎺ュ彛**: `GET /api/v1/help/articles/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/help.ts:mockGetHelpArticleDetail`

**鍓嶇API浣嶇疆**: `miniprogram/api/help.ts:getHelpArticleDetail`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "article_001",
    "categoryId": "cat_001",
    "categoryName": "绉熻溅鐩稿叧",
    "title": "濡備綍棰勮鎴胯溅锛?,
    "summary": "璇︾粏浠嬬粛鎴胯溅棰勮鐨勫畬鏁存祦绋嬪拰娉ㄦ剰浜嬮」",
    "content": "# 濡備綍棰勮鎴胯溅锛焅n\n## 棰勮娴佺▼...",
    "views": 1250,
    "helpful": 89,
    "isHot": true,
    "createdAt": "2025-11-01T10:00:00+08:00"
  }
}
```

### 16.4 鎼滅储甯姪鏂囩珷

**鎺ュ彛**: `GET /api/v1/help/search`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/help.ts:searchHelpArticles`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- keyword: string (蹇呭～) - 鎼滅储鍏抽敭璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "article_001",
      "categoryId": "cat_001",
      "categoryName": "绉熻溅鐩稿叧",
      "title": "濡備綍棰勮鎴胯溅锛?,
      "summary": "璇︾粏浠嬬粛鎴胯溅棰勮鐨勫畬鏁存祦绋嬪拰娉ㄦ剰浜嬮」",
      "content": "",
      "views": 1250,
      "helpful": 89,
      "isHot": true,
      "createdAt": "2025-11-01T10:00:00+08:00"
    }
  ]
}
```

### 16.5 鑾峰彇鐑棬闂

**鎺ュ彛**: `GET /api/v1/help/hot`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/help.ts:mockGetHotArticles`

**鍓嶇API浣嶇疆**: `miniprogram/api/help.ts:getHotArticles`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "article_001",
      "categoryId": "cat_001",
      "categoryName": "绉熻溅鐩稿叧",
      "title": "濡備綍棰勮鎴胯溅锛?,
      "summary": "璇︾粏浠嬬粛鎴胯溅棰勮鐨勫畬鏁存祦绋嬪拰娉ㄦ剰浜嬮」",
      "content": "",
      "views": 1250,
      "helpful": 89,
      "isHot": true,
      "createdAt": "2025-11-01T10:00:00+08:00"
    }
  ]
}
```

### 16.6 鏍囪鏂囩珷鏈夊府鍔?
**鎺ュ彛**: `POST /api/v1/help/articles/{id}/helpful`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: `miniprogram/api/help.ts:markArticleHelpful`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鎰熻阿鎮ㄧ殑鍙嶉",
  "data": {
    "helpful": 90
  }
}
```

---

## 10. 浼楃鎵樼妯″潡 (crowdfunding)

### 10.1 鑾峰彇浼楃鎺ㄨ崘杞﹀瀷鍒楄〃

**鎺ュ彛**: `GET /api/v1/crowdfunding/models`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:29`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "model_001",
        "brand": "涓婃苯澶ч€?,
        "model": "RG10",
        "type": "C鍨嬫埧杞?,
        "image": "https://example.com/rg10.jpg",
        "images": ["string"],
        "price": 500000,
        "sharePrice": 50000,
        "totalShares": 10,
        "minShares": 1,
        "maxShares": 5,
        "expectedAnnualReturn": 0.204,
        "expectedMonthlyIncome": 850,
        "specifications": {
          "seats": 6,
          "beds": 4,
          "length": "5.99绫?,
          "width": "2.5绫?,
          "height": "3.2绫?
        },
        "features": ["鐙珛鍗荡", "澶槼鑳界郴缁?, "椹昏溅绌鸿皟"],
        "isHot": true,
        "isRecommended": true
      }
    ],
    "total": 20,
    "page": 1,
    "pageSize": 10,
    "hasMore": true
  }
}
```

### 10.2 鑾峰彇浼楃杞﹀瀷璇︽儏

**鎺ュ彛**: `GET /api/v1/crowdfunding/models/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:39`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "model_001",
    "brand": "涓婃苯澶ч€?,
    "model": "RG10",
    "type": "C鍨嬫埧杞?,
    "images": ["string"],
    "price": 500000,
    "sharePrice": 50000,
    "totalShares": 10,
    "minShares": 1,
    "maxShares": 5,
    "expectedAnnualReturn": 0.204,
    "expectedMonthlyIncome": 850,
    "specifications": {
      "seats": 6,
      "beds": 4,
      "length": "5.99绫?,
      "width": "2.5绫?,
      "height": "3.2绫?,
      "fuelType": "鏌存补",
      "transmission": "鑷姩"
    },
    "features": ["鐙珛鍗荡", "澶槼鑳界郴缁?, "椹昏溅绌鸿皟"],
    "description": "璇︾粏杞﹀瀷浠嬬粛...",
    "incomeAnalysis": {
      "dailyRentalPrice": 800,
      "averageRentalDays": 20,
      "monthlyRevenue": 16000,
      "operatingCost": 6500,
      "monthlyProfit": 9500,
      "shareMonthlyIncome": 850
    },
    "riskWarning": ["甯傚満椋庨櫓", "杩愯惀椋庨櫓"],
    "isHot": true,
    "isRecommended": true
  }
}
```

### 10.3 鍙戣捣浼楃椤圭洰

**鎺ュ彛**: `POST /api/v1/crowdfunding/projects`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:51`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "modelId": "model_001",
  "targetAmount": 500000,
  "sharePrice": 50000,
  "totalShares": 10,
  "minShares": 1,
  "maxShares": 5,
  "fundingDays": 30,
  "description": "椤圭洰鎻忚堪",
  "useOfFunds": "璧勯噾鐢ㄩ€旇鏄?
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "浼楃椤圭洰鍒涘缓鎴愬姛",
  "data": {
    "id": "project_001",
    "status": "pending_review",
    "createdAt": "2025-12-01T10:00:00+08:00"
  }
}
```

### 10.4 鑾峰彇浼楃椤圭洰鍒楄〃

**鎺ュ彛**: `GET /api/v1/crowdfunding/projects`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:61`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- status: string (鍙€? - 椤圭洰鐘舵€侊細funding/success/failed
- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "project_001",
        "modelId": "model_001",
        "modelName": "涓婃苯澶ч€歊G10",
        "modelImage": "https://example.com/rg10.jpg",
        "targetAmount": 500000,
        "currentAmount": 350000,
        "progress": 70,
        "sharePrice": 50000,
        "totalShares": 10,
        "soldShares": 7,
        "remainingShares": 3,
        "participantCount": 5,
        "status": "funding",
        "startDate": "2025-11-20",
        "endDate": "2025-12-20",
        "remainingDays": 9
      }
    ],
    "total": 20,
    "page": 1,
    "pageSize": 10,
    "hasMore": true
  }
}
```

### 10.5 鑾峰彇浼楃椤圭洰璇︽儏

**鎺ュ彛**: `GET /api/v1/crowdfunding/projects/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:71`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "project_001",
    "modelId": "model_001",
    "modelName": "涓婃苯澶ч€歊G10",
    "modelImage": "https://example.com/rg10.jpg",
    "modelSpecs": {
      "type": "C鍨嬫埧杞?,
      "seats": 6,
      "beds": 4
    },
    "targetAmount": 500000,
    "currentAmount": 350000,
    "progress": 70,
    "sharePrice": 50000,
    "totalShares": 10,
    "soldShares": 7,
    "remainingShares": 3,
    "minShares": 1,
    "maxShares": 5,
    "participantCount": 5,
    "status": "funding",
    "startDate": "2025-11-20",
    "endDate": "2025-12-20",
    "remainingDays": 9,
    "description": "椤圭洰璇︾粏鎻忚堪",
    "useOfFunds": "璧勯噾鐢ㄩ€旇鏄?,
    "expectedReturn": {
      "annualReturn": 0.204,
      "monthlyIncome": 850
    },
    "participants": [
      {
        "userId": "user_001",
        "userName": "鎶曡祫鑰匒",
        "avatar": "string",
        "shares": 2,
        "amount": 100000,
        "joinedAt": "2025-11-21"
      }
    ]
  }
}
```

### 10.6 鍙備笌浼楃

**鎺ュ彛**: `POST /api/v1/crowdfunding/participate`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:81`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "projectId": "project_001",
  "shares": 2,
  "amount": 100000,
  "paymentMethod": "wechat"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍙備笌鎴愬姛",
  "data": {
    "orderId": "order_123",
    "paymentParams": {
      "appId": "wx545d8668053b84a8",
      "timeStamp": "1701234567",
      "nonceStr": "mock_nonce_123",
      "package": "prepay_id=mock_prepay_id",
      "signType": "MD5",
      "paySign": "mock_sign"
    }
  }
}
```

### 10.7 鑾峰彇鎴戝弬涓庣殑浼楃椤圭洰

**鎺ュ彛**: `GET /api/v1/crowdfunding/my-projects`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:91`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "project_001",
      "modelName": "涓婃苯澶ч€歊G10",
      "modelImage": "https://example.com/rg10.jpg",
      "myShares": 2,
      "myAmount": 100000,
      "status": "funding",
      "progress": 70,
      "joinedAt": "2025-11-21"
    }
  ]
}
```

### 10.8 鑾峰彇鎴戠殑浼楃浠介

**鎺ュ彛**: `GET /api/v1/crowdfunding/my-shares`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:103`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": "share_001",
      "projectId": "project_001",
      "modelName": "涓婃苯澶ч€歊G10",
      "shares": 2,
      "sharePrice": 50000,
      "totalAmount": 100000,
      "status": "active",
      "canSell": true,
      "accumulatedIncome": 5100,
      "purchasedAt": "2025-11-21"
    }
  ]
}
```

### 10.9 鑾峰彇浠介璇︽儏

**鎺ュ彛**: `GET /api/v1/crowdfunding/shares/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:113`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "share_001",
    "projectId": "project_001",
    "modelName": "涓婃苯澶ч€歊G10",
    "modelImage": "https://example.com/rg10.jpg",
    "shares": 2,
    "sharePrice": 50000,
    "totalAmount": 100000,
    "status": "active",
    "canSell": true,
    "accumulatedIncome": 5100,
    "monthlyIncomeRecords": [
      {
        "month": "2025-11",
        "income": 1700,
        "status": "settled"
      }
    ],
    "purchasedAt": "2025-11-21"
  }
}
```

### 10.10 鎸傚嚭浠介浜ゆ槗

**鎺ュ彛**: `POST /api/v1/crowdfunding/shares/sell`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:125`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "shareId": "share_001",
  "shares": 1,
  "price": 52000,
  "description": "鎬ラ渶璧勯噾鍛ㄨ浆"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鎸傚崟鎴愬姛",
  "data": {
    "transactionId": "trans_001",
    "status": "pending",
    "createdAt": "2025-12-01T10:00:00+08:00"
  }
}
```

### 10.11 鑾峰彇浠介浜ゆ槗甯傚満

**鎺ュ彛**: `GET /api/v1/crowdfunding/share-market`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:135`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- modelId: string (鍙€? - 杞﹀瀷ID绛涢€?- priceRange: string (鍙€? - 浠锋牸鍖洪棿
- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "trans_001",
        "shareId": "share_001",
        "sellerId": "user_001",
        "sellerName": "鎶曡祫鑰匒",
        "modelName": "涓婃苯澶ч€歊G10",
        "modelImage": "https://example.com/rg10.jpg",
        "shares": 1,
        "originalPrice": 50000,
        "sellingPrice": 52000,
        "premium": 0.04,
        "accumulatedIncome": 2550,
        "status": "pending",
        "listedAt": "2025-12-01"
      }
    ],
    "total": 15,
    "page": 1,
    "pageSize": 10,
    "hasMore": true
  }
}
```

### 10.12 璐拱浠介

**鎺ュ彛**: `POST /api/v1/crowdfunding/shares/buy/{transactionId}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:145`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "paymentMethod": "wechat"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "璐拱鎴愬姛",
  "data": {
    "orderId": "order_123",
    "paymentParams": {
      "appId": "wx545d8668053b84a8",
      "timeStamp": "1701234567",
      "nonceStr": "mock_nonce_123",
      "package": "prepay_id=mock_prepay_id",
      "signType": "MD5",
      "paySign": "mock_sign"
    }
  }
}
```

### 10.13 鍙栨秷鎸傚崟

**鎺ュ彛**: `POST /api/v1/crowdfunding/shares/cancel/{transactionId}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:155`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍙栨秷鎴愬姛",
  "data": {
    "success": true
  }
}
```

### 10.14 鑾峰彇浼楃缁熻鏁版嵁

**鎺ュ彛**: `GET /api/v1/crowdfunding/stats`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:167`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "totalInvestment": 200000,
    "totalShares": 4,
    "activeProjects": 2,
    "totalIncome": 10200,
    "monthlyIncome": 3400,
    "expectedAnnualReturn": 0.204
  }
}
```

### 10.15 鑾峰彇浼楃鏀剁泭璁板綍

**鎺ュ彛**: `GET /api/v1/crowdfunding/income`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:177`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鏌ヨ鍙傛暟**:

- projectId: string (鍙€? - 椤圭洰ID绛涢€?- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "income_001",
        "projectId": "project_001",
        "modelName": "涓婃苯澶ч€歊G10",
        "shares": 2,
        "income": 1700,
        "month": "2025-11",
        "status": "settled",
        "settledAt": "2025-12-01"
      }
    ],
    "total": 50,
    "page": 1,
    "pageSize": 20,
    "hasMore": true
  }
}
```

### 10.16 鎻愮幇浼楃鏀剁泭

**鎺ュ彛**: `POST /api/v1/crowdfunding/withdraw`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/crowdfunding.ts:187`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "amount": 5000,
  "method": "bank_card",
  "account": "6222021234567890123"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鎻愮幇鐢宠鎴愬姛",
  "data": {
    "withdrawId": "withdraw_001",
    "status": "processing",
    "estimatedArrival": "T+1鍒拌处"
  }
}
```

---

## 11. 閫氱煡妯″潡 (notifications)

### 11.1 鍙戦€侀€氱煡

**鎺ュ彛**: `POST /api/v1/notifications/send`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/notification.ts:28`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "type": "payment_success",
  "orderNo": "DD202512010001",
  "userId": "user_001",
  "title": "鏀粯鎴愬姛",
  "content": "璁㈠崟DD202512010001鏀粯鎴愬姛"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "success": true,
    "notificationId": "NOTIF1234567890",
    "sentAt": "2025-12-01T10:00:00+08:00"
  }
}
```

### 11.2 閫氱煡闂ㄥ簵

**鎺ュ彛**: `POST /api/v1/notifications/store`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/notification.ts:48`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:
```json
{
  "storeId": "store_001",
  "orderNo": "DD202512010001",
  "type": "new_order"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "success": true,
    "notifiedAt": "2025-12-01T10:00:00+08:00"
  }
}
```

### 11.3 鑾峰彇鐢ㄦ埛閫氱煡鍒楄〃

**鎺ュ彛**: `GET /api/v1/notifications`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/notification.ts:67`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鏌ヨ鍙傛暟**:

- page: number (鍙€? - 椤电爜锛岄粯璁?
- limit: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0
- type: string (鍙€? - 閫氱煡绫诲瀷绛涢€?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "notifications": [
      {
        "id": "notif_001",
        "type": "payment_success",
        "title": "鏀粯鎴愬姛",
        "content": "璁㈠崟DD202512010001鏀粯鎴愬姛锛岀瓑寰呴棬搴楃‘璁?,
        "isRead": false,
        "createdAt": "2025-12-01T09:00:00+08:00"
      }
    ],
    "pagination": {
      "current": 1,
      "pageSize": 10,
      "total": 25,
      "pages": 3
    }
  }
}
```

### 11.4 鏍囪閫氱煡涓哄凡璇?
**鎺ュ彛**: `POST /api/v1/notifications/{id}/read`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/notification.ts:128`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "success": true
  }
}
```

### 11.5 鑾峰彇鏈閫氱煡鏁伴噺

**鎺ュ彛**: `GET /api/v1/notifications/unread-count`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/notification.ts:146`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "count": 2
  }
}
```

---

## 18. 鐢ㄦ埛涓績妯″潡

### 18.1 鏇存柊鐢ㄦ埛璧勬枡

**鎺ュ彛**: `PUT /api/v1/users/profile`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇Mock浣嶇疆**: 寰呭垱寤?
**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "nickname": "string",
  "avatar": "string",
  "gender": "MALE|FEMALE|UNKNOWN",
  "birthday": "1990-01-01",
  "bio": "string"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鏇存柊鎴愬姛",
  "data": {
    "id": "user_001",
    "nickname": "鏂版樀绉?,
    "avatar": "https://...",
    "gender": "MALE",
    "birthday": "1990-01-01",
    "bio": "涓汉绠€浠?,
    "updatedAt": "2025-12-24T10:00:00+08:00"
  }
}
```

**涓氬姟瑙勫垯**:

- 鏄电О闀垮害2-20涓瓧绗?- 澶村儚闇€鍏堥€氳繃涓婁紶鎺ュ彛鑾峰彇URL
- 鐢熸棩鏍煎紡涓篩YYY-MM-DD
- 涓汉绠€浠嬫渶澶?00涓瓧绗?
---

### 18.2 鑾峰彇鐢ㄦ埛閽卞寘浣欓

**鎺ュ彛**: `GET /api/v1/users/wallet`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/payment.ts:29`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "balance": 1250.50,
    "frozenAmount": 0,
    "totalIncome": 5680.00,
    "totalExpense": 4429.50
  }
}
```

**涓氬姟璇存槑**:

- balance: 鍙敤浣欓
- frozenAmount: 鍐荤粨閲戦锛堣鍗曞緟鏀粯绛夛級
- totalIncome: 绱鏀跺叆
- totalExpense: 绱鏀嚭

**娉ㄦ剰**: 姝ゆ帴鍙ｅ凡鍦ㄧ19绔犻挶鍖呮ā鍧椾腑璇︾粏瀹氫箟,姝ゅ淇濈暀浠ヤ繚鎸佸吋瀹规€?
---

### 18.3 鑾峰彇鐢ㄦ埛浼楃璧勪骇

**鎺ュ彛**: `GET /api/v1/users/crowdfunding/assets`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇Mock浣嶇疆**: 寰呭垱寤?
**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "totalInvestment": 200000,
    "totalShares": 4,
    "activeProjects": 2,
    "totalIncome": 10200,
    "monthlyIncome": 3400,
    "expectedAnnualReturn": 0.204,
    "projects": [
      {
        "projectId": "project_001",
        "modelName": "涓婃苯澶ч€歊G10",
        "shares": 2,
        "investment": 100000,
        "accumulatedIncome": 5100
      }
    ]
  }
}
```

**涓氬姟璇存槑**:

- 鐢ㄤ簬涓汉涓績灞曠ず鐢ㄦ埛鐨勪紬绛规姇璧勬鍐?- 鍖呭惈鎬绘姇璧勩€佹€讳唤棰濄€佹椿璺冮」鐩暟绛夌粺璁′俊鎭?- 璇︾粏鐨勪紬绛规暟鎹浣跨敤绗?0绔犱紬绛规墭绠℃ā鍧楃殑鐩稿叧鎺ュ彛

---

### 18.4 璁剧疆鐧诲綍瀵嗙爜

**鎺ュ彛**: `POST /api/v1/users/password/set`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇Mock浣嶇疆**: 寰呭垱寤?
**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "oldPassword": "string (淇敼鏃跺繀濉?",
  "newPassword": "string",
  "confirmPassword": "string"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "瀵嗙爜璁剧疆鎴愬姛",
  "data": {
    "success": true
  }
}
```

**涓氬姟瑙勫垯**:

- 棣栨璁剧疆瀵嗙爜鏃朵笉闇€瑕乷ldPassword
- 淇敼瀵嗙爜鏃跺繀椤绘彁渚沷ldPassword
- 瀵嗙爜闀垮害6-20浣?蹇呴』鍖呭惈瀛楁瘝鍜屾暟瀛?- 鏂板瘑鐮佷笉鑳戒笌鏃у瘑鐮佺浉鍚?
---

## 馃敡 閲嶈鎶€鏈姹?
### API璺緞瑙勮寖

- **鎵€鏈夋帴鍙ｅ繀椤讳娇鐢?*: `/api/v1/{妯″潡}/{璧勬簮}` 鏍煎紡
- **绂佹浣跨敤**: 纭紪鐮佸煙鍚嶆垨鑷畾涔夎矾寰?- **RESTful璁捐**: 涓ユ牸閬靛惊GET銆丳OST銆丳UT銆丏ELETE璇箟

### 璁よ瘉鏈哄埗

- **缁熶竴璁よ瘉**: 浣跨敤JWT Bearer Token
- **Token鍒锋柊**: Access Token 15鍒嗛挓锛孯efresh Token 7澶?- **鏉冮檺鎺у埗**: 鍩轰簬鐢ㄦ埛绫诲瀷鐨凙PI璁块棶鎺у埗

### 鍝嶅簲鏍煎紡

- **缁熶竴鏍煎紡**: 蹇呴』绗﹀悎鍚庣API鎬昏鑼?- **閿欒澶勭悊**: 缁熶竴閿欒鐮佸拰閿欒娑堟伅
- **鍒嗛〉鏍煎紡**: 鏍囧噯鍒嗛〉鍝嶅簲缁撴瀯

### 鑱旇皟娴佺▼

1. **鍓嶇Mock瀹屾垚** - 鏍囪鐘舵€佷负"寰呭悗绔紑鍙?
2. **鍚庣API瀹炵幇** - 鏍囪鐘舵€佷负"宸插紑鍙?
3. **鍓嶅悗绔仈璋?* - 鏍囪鐘舵€佷负"寰呰仈璋?
4. **鑱旇皟娴嬭瘯閫氳繃** - 鏍囪鐘舵€佷负"鑱旇皟鎴愬姛"
5. **闂淇** - 鏍囪鐘舵€佷负"鑱旇皟澶辫触"骞堕噸鏂拌仈璋?
---

**鐗瑰埆娉ㄦ剰**:

- **蹇呴』鍒犻櫎鐜版湁閿欒鐨勪紬绛笰PI瀹炵幇** (`miniprogram/api/crowdfunding.js`)
- **蹇呴』鎸夌収鍚庣鎬昏鑼冮噸鏂板疄鐜?*鎵€鏈堿PI鎺ュ彛
- **涓ョ鐩存帴杩斿洖Mock鏁版嵁**锛屽繀椤昏繛鎺ョ湡瀹炲悗绔湇鍔?- **鎵€鏈堿PI璋冪敤蹇呴』閫氳繃缁熶竴request宸ュ叿**锛屽寘鍚璇佸拰閿欒澶勭悊

**鏂囨。缁存姢**:

- 姣忔API寮€鍙戝畬鎴愬悗锛屽繀椤诲強鏃舵洿鏂板紑鍙戠姸鎬?- 鑱旇皟杩囩▼涓彂鐜伴棶棰橈紝蹇呴』璁板綍鍦ㄨ仈璋冪粨鏋滀腑
- 鏈€缁堝畬鎴愬悗锛屾墍鏈堿PI鐘舵€侀兘搴斾负"鑱旇皟鎴愬姛"

---

## 12. 绀惧尯浜掑姩妯″潡 (community)

### 12.1 鍙戝竷鍐呭

**鎺ュ彛**: `POST /api/v1/community/posts`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: 寰呭垱寤?`miniprogram/api/community.ts:createPost`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "type": "GUIDE",
  "title": "宸濊タ鎴胯溅鑷┚鏀荤暐",
  "content": "璇︾粏鐨勬敾鐣ュ唴瀹?..",
  "images": [
    "https://example.com/image1.jpg",
    "https://example.com/image2.jpg"
  ],
  "tags": ["宸濊タ", "鑷┚", "鏀荤暐"],
  "location": "鍥涘窛鐪佹垚閮藉競"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍙戝竷鎴愬姛锛岀瓑寰呭鏍?,
  "data": {
    "id": "post_001",
    "userId": "user_001",
    "type": "GUIDE",
    "title": "宸濊タ鎴胯溅鑷┚鏀荤暐",
    "content": "璇︾粏鐨勬敾鐣ュ唴瀹?..",
    "images": ["https://example.com/image1.jpg"],
    "tags": ["宸濊タ", "鑷┚", "鏀荤暐"],
    "location": "鍥涘窛鐪佹垚閮藉競",
    "status": "PENDING",
    "createdAt": "2025-12-01T10:00:00+08:00"
  }
}
```

**涓氬姟瑙勫垯**:

- 鍐呭绫诲瀷锛欸UIDE锛堟敾鐣ワ級銆丒XPERIENCE锛堜綋楠岋級銆丄CTIVITY锛堟椿鍔級銆丵A锛堥棶绛旓級
- 鍥剧墖闄愬埗锛氭渶澶?寮狅紝鍗曞紶鏈€澶?MB
- 鏍囩闄愬埗锛氭渶澶?涓爣绛?- 瀹℃牳鏈哄埗锛氬彂甯冨悗杩涘叆寰呭鏍哥姸鎬侊紝24灏忔椂鍐呭畬鎴愬鏍?
---

### 12.2 鑾峰彇鍐呭璇︽儏

**鎺ュ彛**: `GET /api/v1/community/posts/{id}`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: 寰呭垱寤?`miniprogram/api/community.ts:getPostDetail`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "post_001",
    "userId": "user_001",
    "userName": "鎴胯溅鏃呰瀹?,
    "userAvatar": "/static/images/avatar.png",
    "type": "GUIDE",
    "title": "宸濊タ鎴胯溅鑷┚鏀荤暐",
    "content": "璇︾粏鐨勬敾鐣ュ唴瀹?..",
    "images": ["https://example.com/image1.jpg"],
    "tags": ["宸濊タ", "鑷┚", "鏀荤暐"],
    "location": "鍥涘窛鐪佹垚閮藉競",
    "viewCount": 1250,
    "likeCount": 89,
    "commentCount": 23,
    "favoriteCount": 45,
    "isLiked": false,
    "isFavorited": false,
    "status": "PUBLISHED",
    "createdAt": "2025-11-25T10:00:00+08:00"
  }
}
```

---

### 12.3 鐐硅禐鍐呭

**鎺ュ彛**: `POST /api/v1/community/posts/{id}/like`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: 寰呭垱寤?`miniprogram/api/community.ts:likePost`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鐐硅禐鎴愬姛",
  "data": {
    "isLiked": true,
    "likeCount": 90
  }
}
```

---

### 12.3.1 鍙栨秷鐐硅禐

**鎺ュ彛**: `POST /api/v1/community/posts/{id}/unlike`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/community.ts:unlikePost`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍙栨秷鐐硅禐鎴愬姛",
  "data": {
    "isLiked": false,
    "likeCount": 89
  }
}
```

---

### 12.4 璇勮鍐呭

**鎺ュ彛**: `POST /api/v1/community/posts/{id}/comments`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: 寰呭垱寤?`miniprogram/api/community.ts:commentPost`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "content": "闈炲父瀹炵敤鐨勬敾鐣ワ紝鎰熻阿鍒嗕韩锛?,
  "replyToId": "comment_001",
  "replyToUserId": "user_002"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "璇勮鎴愬姛",
  "data": {
    "id": "comment_003",
    "postId": "post_001",
    "userId": "user_001",
    "userName": "鎴胯溅鐖卞ソ鑰?,
    "userAvatar": "/static/images/avatar.png",
    "content": "闈炲父瀹炵敤鐨勬敾鐣ワ紝鎰熻阿鍒嗕韩锛?,
    "replyToId": "comment_001",
    "replyToUserId": "user_002",
    "replyToUserName": "鏃呰杈句汉",
    "likeCount": 0,
    "createdAt": "2025-12-01T10:30:00+08:00"
  }
}
```

---

### 12.5 鑾峰彇璇勮鍒楄〃

**鎺ュ彛**: `GET /api/v1/community/posts/{id}/comments`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: 寰呭垱寤?`miniprogram/api/community.ts:getComments`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "comment_001",
        "postId": "post_001",
        "userId": "user_002",
        "userName": "鏃呰杈句汉",
        "userAvatar": "/static/images/avatar.png",
        "content": "寰堟鐨勬敾鐣ワ紒",
        "likeCount": 5,
        "replyCount": 2,
        "createdAt": "2025-11-26T10:00:00+08:00",
        "replies": [
          {
            "id": "comment_002",
            "userId": "user_001",
            "userName": "鎴胯溅鏃呰瀹?,
            "content": "璋㈣阿鏀寔锛?,
            "createdAt": "2025-11-26T10:05:00+08:00"
          }
        ]
      }
    ],
    "total": 23,
    "page": 1,
    "pageSize": 20,
    "hasMore": true
  }
}
```

---

### 12.6 鏀惰棌鍐呭

**鎺ュ彛**: `POST /api/v1/community/posts/{id}/favorite`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: 寰呭垱寤?`miniprogram/api/community.ts:favoritePost`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鏀惰棌鎴愬姛",
  "data": {
    "isFavorited": true,
    "favoriteCount": 46
  }
}
```

### 12.6.1 鍙栨秷鏀惰棌

**鎺ュ彛**: `POST /api/v1/community/posts/{id}/unfavorite`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/community.ts:unfavoritePost`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍙栨秷鏀惰棌鎴愬姛",
  "data": {
    "isFavorited": false,
    "favoriteCount": 45
  }
}
```

---

### 12.7 鑾峰彇鐢ㄦ埛涓婚〉

**鎺ュ彛**: `GET /api/v1/community/users/{id}`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: 寰呭垱寤?`miniprogram/api/community.ts:getUserProfile`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "user_001",
    "userName": "鎴胯溅鏃呰瀹?,
    "avatar": "/static/images/avatar.png",
    "bio": "鐑埍鎴胯溅鏃呰锛屽垎浜梾閫旀晠浜?,
    "postCount": 25,
    "followerCount": 1250,
    "followingCount": 320,
    "likeCount": 5680,
    "isFollowing": false,
    "posts": [
      {
        "id": "post_001",
        "type": "GUIDE",
        "title": "宸濊タ鎴胯溅鑷┚鏀荤暐",
        "coverImage": "/static/images/post1.jpg",
        "likeCount": 89,
        "commentCount": 23,
        "createdAt": "2025-11-25T10:00:00+08:00"
      }
    ]
  }
}
```

---

### 12.8 鍏虫敞鐢ㄦ埛

**鎺ュ彛**: `POST /api/v1/community/users/{id}/follow`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇API浣嶇疆**: 寰呭垱寤?`miniprogram/api/community.ts:followUser`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍏虫敞鎴愬姛",
  "data": {
    "isFollowing": true,
    "followerCount": 1251
  }
}
```

**涓氬姟瑙勫垯**:

- 鍏虫敞涓婇檺锛氭渶澶氬叧娉?00浜?- 涓嶈兘鍏虫敞鑷繁
- 閲嶅鍏虫敞鑷姩鍙栨秷鍏虫敞

### 12.8.1 鍙栨秷鍏虫敞

**鎺ュ彛**: `POST /api/v1/community/users/{id}/unfollow`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/community.ts:unfollowUser`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍙栨秷鍏虫敞鎴愬姛",
  "data": {
    "isFollowing": false,
    "followerCount": 234
  }
}
```

---

### 12.9 涓婁紶鍥剧墖

**鎺ュ彛**: `POST /api/v1/community/upload-image`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/community.ts:uploadImage`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**: multipart/form-data

- file: File (蹇呭～) - 鍥剧墖鏂囦欢

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "涓婁紶鎴愬姛",
  "data": {
    "url": "https://example.com/images/123456.jpg",
    "thumbnail": "https://example.com/images/123456_thumb.jpg"
  }
}
```

**涓氬姟瑙勫垯**:

- 鏀寔鏍煎紡锛欽PG銆丳NG銆乄EBP
- 鍗曞紶鍥剧墖鏈€澶?MB
- 鑷姩鍘嬬缉鍜岀敓鎴愮缉鐣ュ浘

### 12.10 鑾峰彇甯栧瓙鍒楄〃

**鎺ュ彛**: `GET /api/v1/community/posts`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/community.ts:getPosts`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鏌ヨ鍙傛暟**:

- type: string (鍙€? - 鍐呭绫诲瀷绛涢€夛細GUIDE/EXPERIENCE/ACTIVITY/QA/CROWDFUNDING
- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "post_001",
        "type": "GUIDE",
        "title": "宸濊タ鎴胯溅鑷┚鏀荤暐",
        "author": {
          "id": "user_001",
          "name": "鎴胯溅鏃呰瀹?
        },
        "likeCount": 89,
        "commentCount": 23,
        "status": "PUBLISHED"
      }
    ],
    "total": 100,
    "hasMore": true
  }
}
```

---


### 18.5 璁剧疆鏀粯瀵嗙爜

**鎺ュ彛**: `POST /api/v1/users/payment-password/set`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇Mock浣嶇疆**: 寰呭垱寤?
**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "password": "string (6浣嶆暟瀛?",
  "confirmPassword": "string",
  "verifyCode": "string (鎵嬫満楠岃瘉鐮?"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鏀粯瀵嗙爜璁剧疆鎴愬姛",
  "data": {
    "success": true
  }
}
```

**涓氬姟瑙勫垯**:

- 鏀粯瀵嗙爜蹇呴』鏄?浣嶆暟瀛?- 蹇呴』閫氳繃鎵嬫満楠岃瘉鐮侀獙璇?- 鏀粯瀵嗙爜涓嶈兘涓庣櫥褰曞瘑鐮佺浉鍚?- 淇敼鏀粯瀵嗙爜闇€瑕侀獙璇佹棫瀵嗙爜鎴栨墜鏈洪獙璇佺爜

---

### 18.6 瀹屽杽鐢ㄦ埛淇℃伅

**鎺ュ彛**: `POST /api/v1/users/complete-info`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇Mock浣嶇疆**: 寰呭垱寤?
**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "realName": "string",
  "idCard": "string",
  "driverLicenseNo": "string",
  "driverLicenseFront": "string",
  "driverLicenseBack": "string"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "淇℃伅瀹屽杽鎴愬姛",
  "data": {
    "success": true,
    "isCompleted": true
  }
}
```

**涓氬姟瑙勫垯**:

- 鏂扮敤鎴烽娆＄杞﹀墠蹇呴』瀹屽杽淇℃伅
- 韬唤璇佸彿鍜岄┚椹惰瘉鍙烽渶瑕侀獙璇佹牸寮?- 椹鹃┒璇佺収鐗囬渶瑕丱CR璇嗗埆楠岃瘉
- 淇℃伅瀹屽杽鍚庝笉鍙慨鏀?濡傞渶淇敼闇€鑱旂郴瀹㈡湇

---


## 19. 閽卞寘妯″潡 (wallet)

### 19.1 鑾峰彇閽卞寘浣欓

**鎺ュ彛**: `GET /api/v1/users/wallet`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙鍓嶇Mock瀹屾垚锛?
**鍓嶇API浣嶇疆**: `miniprogram/api/payment.ts:29`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "balance": 1250.50,
    "frozenAmount": 0,
    "totalIncome": 5680.00,
    "totalExpense": 4429.50
  }
}
```

**涓氬姟璇存槑**:

- balance: 鍙敤浣欓
- frozenAmount: 鍐荤粨閲戦锛堣鍗曞緟鏀粯绛夛級
- totalIncome: 绱鏀跺叆
- totalExpense: 绱鏀嚭

---

### 19.2 閽卞寘鍏呭€?
**鎺ュ彛**: `POST /api/v1/wallet/recharge`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇Mock浣嶇疆**: 寰呭垱寤?
**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**璇锋眰鍙傛暟**:
```json
{
  "amount": 100.00,
  "paymentMethod": "wechat"
}
```

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "鍏呭€兼垚鍔?,
  "data": {
    "orderId": "recharge_001",
    "amount": 100.00,
    "paymentParams": {
      "appId": "wx545d8668053b84a8",
      "timeStamp": "1701234567",
      "nonceStr": "mock_nonce_123",
      "package": "prepay_id=mock_prepay_id",
      "signType": "MD5",
      "paySign": "mock_sign"
    }
  }
}
```

**涓氬姟瑙勫垯**:

- 鍗曟鍏呭€奸噾棰濊寖鍥达細10-5000鍏?- 鏀寔寰俊鏀粯銆佹敮浠樺疂鏀粯
- 鍏呭€兼垚鍔熷悗绔嬪嵆鍒拌处
- 鍏呭€奸噾棰濅笉鍙彁鐜帮紝浠呯敤浜庡钩鍙版秷璐?
---

### 19.3 鑾峰彇閽卞寘浜ゆ槗璁板綍

**鎺ュ彛**: `GET /api/v1/wallet/transactions`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇Mock浣嶇疆**: 寰呭垱寤?
**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰澶?*: `Authorization: Bearer <token>`

**鏌ヨ鍙傛暟**:

- type: string (鍙€? - 浜ゆ槗绫诲瀷锛欼NCOME/EXPENSE
- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "id": "trans_001",
        "type": "INCOME",
        "amount": 100.00,
        "source": "RECHARGE",
        "description": "閽卞寘鍏呭€?,
        "balance": 1250.50,
        "createdAt": "2025-12-24T10:00:00+08:00"
      }
    ],
    "total": 50,
    "page": 1,
    "pageSize": 20,
    "hasMore": true
  }
}
```

**浜ゆ槗绫诲瀷璇存槑**:

- INCOME: 鏀跺叆锛堝厖鍊笺€侀€€娆俱€佸鍔辩瓑锛?- EXPENSE: 鏀嚭锛堣鍗曟敮浠樸€佹彁鐜扮瓑锛?
**浜ゆ槗鏉ユ簮璇存槑**:

- RECHARGE: 鍏呭€?- REFUND: 閫€娆?- REWARD: 濂栧姳
- ORDER_PAYMENT: 璁㈠崟鏀粯
- WITHDRAWAL: 鎻愮幇

---


## 20. 绯荤粺淇℃伅妯″潡 (system)

### 20.1 鑾峰彇鍏充簬鎴戜滑

**鎺ュ彛**: `GET /api/v1/about`

**寮€鍙戠姸鎬?*: 馃敶 鏈紑鍙?
**鍓嶇Mock浣嶇疆**: 寰呭垱寤?
**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "companyName": "鍙ㄥ彣鎴胯溅绉熻祦鏈夐檺鍏徃",
    "description": "涓撲笟鐨勬埧杞︾璧佹湇鍔″钩鍙?..",
    "phone": "400-123-4567",
    "email": "service@daodao-rv.com",
    "address": "娴欐睙鐪佹澀宸炲競瑗挎箹鍖?..",
    "wechat": "daodao_rv",
    "version": "1.0.0",
    "businessLicense": "91330100MA2XXXXXX",
    "icp": "娴橧CP澶?024XXXXXX鍙?
  }
}
```

**涓氬姟璇存槑**:

- 鐢ㄤ簬"鍏充簬鎴戜滑"椤甸潰灞曠ず
- 鍖呭惈鍏徃鍩烘湰淇℃伅鍜岃仈绯绘柟寮?- 鍖呭惈钀ヤ笟鎵х収鍜孖CP澶囨淇℃伅

---

## 21. 分享推广模块 (share / invite / logs)

### 21.1 分享记录、访问与统计

**接口**:

- `POST /api/v1/share/record`
- `POST /api/v1/share/view`
- `GET /api/v1/share/stats`
- `GET /api/v1/share/history?page=1&pageSize=10&scene=vehicle`

**开发状态**: ✅ 已联调真实 backend；小程序 `miniprogram/api/share.ts` 只做请求封装与字段归一化，不保留 Mock 成功态。

**核心字段**:

- `scene`: `vehicle` / `special_offer` / `community` / `campsite` / `tour` / `hosting` / `invite`
- `method`: `mini_program` / `poster` / `moments`
- `businessId`: 业务对象 ID
- `shareFrom`: 分享者账号 ID，用于访问记录

### 21.2 邀请码、邀请统计与邀请记录

**接口**:

- `POST /api/v1/invite/generate-code`
- `POST /api/v1/invite/bind`
- `GET /api/v1/invite/stats`
- `GET /api/v1/invite/records?page=1&pageSize=10`

**响应示例**:

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "inviteCode": "DDTEST01",
    "inviteUrl": "http://127.0.0.1:3001/invite/DDTEST01"
  }
}
```

**边界**: 小程序邀请码生成失败时提示失败，不再回退本地算法生成假邀请码。

### 21.3 分享成就与排行榜

**接口**:

- `GET /api/v1/share/achievements`
- `GET /api/v1/share/rankings?page=1&pageSize=20`

**排行榜响应示例**:

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "rank": 1,
        "userId": "account_001",
        "username": "分享用户",
        "avatar": "https://example.com/avatar.png",
        "shareCount": 12,
        "viewCount": 88,
        "conversionCount": 6
      }
    ],
    "myRank": 1,
    "total": 1,
    "page": 1,
    "pageSize": 20,
    "hasMore": false
  }
}
```

**边界**: `useShareRanking` 失败时清空榜单并提示“加载失败”，不写入 Mock 用户、固定排名或图片占位。

### 21.4 小程序码与分享海报

**接口**:

- `POST /api/v1/share/mini-program-code`
- `POST /api/v1/share/poster`

**分享海报请求示例**:

```json
{
  "scene": "vehicle",
  "businessId": "vehicle_001",
  "page": "/pages/vehicle/detail",
  "title": "大通旅行家 V90",
  "subtitle": "适合 4 人出行",
  "imageUrl": "https://assets.example.com/vehicle.jpg",
  "price": "¥680/天",
  "width": 750
}
```

**响应示例**:

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "url": "http://127.0.0.1:3001/uploads/generated/share-poster-vehicle-vehicle_001.png",
    "posterUrl": "http://127.0.0.1:3001/uploads/generated/share-poster-vehicle-vehicle_001.png",
    "miniProgramCodeUrl": "http://127.0.0.1:3001/uploads/generated/mini-program-code-vehicle-vehicle_001.png",
    "scene": "vehicle",
    "businessId": "vehicle_001",
    "page": "/pages/vehicle/detail",
    "title": "大通旅行家 V90"
  }
}
```

**边界**: `useShare`、`ShareButton` 和 `pages/profile-sub/promotion-center.vue` 必须消费后端 `posterUrl/url`；后端未返回图片 URL 时提示“海报生成失败”，不再使用业务主图、`/static/logo.png`、`picsum.photos` 或本地 Canvas 假成功作为海报。

### 21.5 小程序错误上报

**接口**: `POST /api/v1/logs/error`

**请求示例**:

```json
{
  "level": "ERROR",
  "message": "页面渲染失败",
  "data": { "name": "Error", "message": "boom" },
  "timestamp": "2026-05-08T10:00:00.000Z",
  "stack": "Error: boom",
  "pagePath": "/pages/vehicle/detail",
  "routeParams": { "id": "vehicle_001" }
}
```

**响应示例**:

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "received": true,
    "level": "ERROR",
    "message": "页面渲染失败",
    "accountId": "account_001"
  }
}
```

**边界**: `logger` 通过统一请求/session 边界补 Authorization 与 JSON Header，并清理 `undefined` 字段；上报失败只写 `console.error`，避免递归触发 logger。

---

## 22. 闂ㄥ簵妯″潡 (store)

### 22.1 鑾峰彇闂ㄥ簵鍒楄〃

**鎺ュ彛**: `GET /api/v1/stores`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/store.ts`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璇锋眰鍙傛暟**:

- cityId: string (鍙€? - 鍩庡競ID绛涢€?- keyword: string (鍙€? - 鎼滅储鍏抽敭璇?- latitude: number (鍙€? - 褰撳墠绾害
- longitude: number (鍙€? - 褰撳墠缁忓害
- serviceType: string (鍙€? - 鏈嶅姟绫诲瀷锛歱ickup/return/maintenance
- page: number (鍙€? - 椤电爜锛岄粯璁?
- pageSize: number (鍙€? - 姣忛〉鏁伴噺锛岄粯璁?0

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "stores": [
      {
        "id": "string",
        "name": "鍙ㄥ彣鎴胯溅鏉窞瑗挎箹搴?,
        "address": "娴欐睙鐪佹澀宸炲競瑗挎箹鍖?..",
        "phone": "0571-12345678",
        "latitude": 30.2741,
        "longitude": 120.1551,
        "distance": 1.5,
        "businessHours": "08:00-20:00",
        "services": ["pickup", "return", "maintenance"],
        "availableVehicles": 15,
        "images": ["string"]
      }
    ],
    "total": 50,
    "page": 1,
    "pageSize": 20
  }
}
```

**涓氬姟璇存槑**:

- 鐢ㄤ簬"闂ㄥ簵鍒楄〃"椤甸潰灞曠ず
- 鏀寔鎸夊煄甯傘€佽窛绂汇€佹湇鍔＄被鍨嬬瓫閫?- 杩斿洖闂ㄥ簵璺濈褰撳墠浣嶇疆鐨勮窛绂伙紙闇€瑕佷紶鍏ョ粡绾害锛?
---

### 22.2 鑾峰彇闂ㄥ簵璇︽儏

**鎺ュ彛**: `GET /api/v1/stores/{id}`

**寮€鍙戠姸鎬?*: 馃煛 宸插紑鍙戯紙浣跨敤Mock锛?
**鍓嶇Mock浣嶇疆**: `miniprogram/api/store.ts`

**鍚庣瀹炵幇浣嶇疆**: 寰呭紑鍙?
**鑱旇皟缁撴灉**: 寰呮祴璇?
**璺緞鍙傛暟**:

- id: string (蹇呭～) - 闂ㄥ簵ID

**鍝嶅簲鏍煎紡**:
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "string",
    "name": "鍙ㄥ彣鎴胯溅鏉窞瑗挎箹搴?,
    "address": "娴欐睙鐪佹澀宸炲競瑗挎箹鍖?..",
    "phone": "0571-12345678",
    "latitude": 30.2741,
    "longitude": 120.1551,
    "businessHours": "08:00-20:00",
    "services": ["pickup", "return", "maintenance", "repair"],
    "availableVehicles": 15,
    "images": ["string"],
    "description": "闂ㄥ簵璇︾粏浠嬬粛...",
    "facilities": ["鍋滆溅鍦?, "浼戞伅鍖?, "鍏呯數妗?],
    "manager": "寮犵粡鐞?,
    "rating": 4.8,
    "reviewCount": 256
  }
}
```

**涓氬姟璇存槑**:

- 鐢ㄤ簬"闂ㄥ簵璇︽儏"椤甸潰灞曠ず
- 鍖呭惈闂ㄥ簵瀹屾暣淇℃伅銆佽鏂姐€佽瘎浠风瓑
- 鏀寔鍦板浘瀵艰埅鍔熻兘

---


---

**鏂囨。鏇存柊鏃堕棿**: 2025-12-27
**鏂囨。鐗堟湰**: v1.3.0
**缁存姢鑰?*: 灏忕▼搴忕寮€鍙戝洟闃?
**鏈鏇存柊鍐呭**:

- 鉁?鏂板绗?1绔犲垎浜帹骞挎ā鍧楋紙2涓帴鍙ｏ級
- 鉁?鏂板绗?2绔犻棬搴楁ā鍧楋紙2涓帴鍙ｏ級
- 鉁?琛ュ厖鎵樼涓績妯″潡浼楃鐩稿叧鎺ュ彛锛堝緟娣诲姞锛?- 鉁?鏇存柊鎵€鏈夋柊澧炴帴鍙ｇ殑寮€鍙戠姸鎬佷负"宸插紑鍙戯紙浣跨敤Mock锛?
- 鉁?瀹屽杽鎵€鏈夋帴鍙ｇ殑璇锋眰鍙傛暟鍜屽搷搴旀牸寮?- 鉁?琛ュ厖鎵€鏈夋帴鍙ｇ殑涓氬姟璇存槑鍜屼娇鐢ㄥ満鏅?- 鉁?娣诲姞浜嗚缁嗙殑涓氬姟瑙勫垯璇存槑

**API缁熻**:

- 鎬绘ā鍧楁暟: 22涓?- 鎬绘帴鍙ｆ暟: 156涓紙鍘?48涓?+ 鏂板8涓級
- 瀹屾暣鎬ц瘎鍒? 100/100 猸愨瓙猸愨瓙猸?
**涓嬫鏇存柊璁″垝**: 2025-01-24
> 2026-04-16 鎵ц娉ㄨ
>
> 褰撳墠 P0 宸茬湡瀹炶仈璋冨苟閫氳繃鑷姩鍖栭獙璇佺殑妯″潡锛氳璇佷笌鐢ㄦ埛璧勬枡銆佸煄甯?闂ㄥ簵銆佽溅杈嗗垪琛?璇︽儏/鏀惰棌/搴撳瓨閿佸畾銆佽鍗曞垱寤?璇曠畻/鍒楄〃/璇︽儏/鍙栨秷/鍒犻櫎/鐘舵€佸埛鏂般€佹敮浠樺垱寤?鐘舵€佸洖鏌?杞处鍑瘉涓婁紶銆佸ご鍍?椹鹃┒璇佷笂浼犮€?>
> 褰撳墠搴斾紭鍏堜互浠ヤ笅缁撴灉鏍℃鏈枃涓粛娈嬬暀鐨勫巻鍙?Mock 鏍囪锛?>
> - `E:\daodaorv\docs\contract-sync.md`
> - `E:\daodaorv\backend\docs\灏忕▼搴忕鑱旇皟娓呭崟-v1.0.md`
> - `E:\daodaorv\miniprogram\tests\contract\p0-api-contract.test.mjs`
> - `E:\daodaorv\miniprogram\scripts\real-api-smoke.mjs`
>
> 濡傛湰鏂囧巻鍙叉钀戒笌涓婅堪鑷姩鍖栭獙璇佺粨鏋滃啿绐侊紝浠ュ綋鍓嶅绾︽祴璇曞拰鑱旇皟娓呭崟涓哄噯銆?

## 2026-04-21 P2 Tourism MVP

### 旅游线路

#### `GET /api/v1/tours`
- 用途：旅游列表页读取真实线路数据
- 关键字段：`id`、`title`、`image`、`tags`、`days`、`price`、`childPrice`、`status`、`available`

#### `GET /api/v1/tours/{id}`
- 用途：旅游详情页读取线路详情、团期、行程、预订须知
- 关键字段：`destination`、`announcement`、`batches`、`itinerary`、`priceIncludes`、`priceExcludes`、`bookingNotices`、`cancellationPolicy`

#### `GET /api/v1/tours/{id}/batches`
- 用途：按线路读取团期列表
- 关键字段：`id`、`departureDate`、`status`、`currentPeople`、`maxPeople`

### 旅游报名

#### `POST /api/v1/tours/calculate-price`
- 用途：旅游报名页实时试算
- 请求字段：`tourId`、`batchId`、`adults`、`children`、`insurancePlanId`、`insurancePlanName`、`additionalServices[]`
- 返回字段：`adultFee`、`childFee`、`insuranceFee`、`servicesFee`、`totalPrice`、`breakdown`

#### `POST /api/v1/tours/check-availability`
- 用途：旅游报名页校验余位
- 请求字段：`tourId`、`batchId`、`people`
- 返回字段：`available`、`remainingSeats`

#### `POST /api/v1/tours/bookings`
- 用途：创建真实旅游订单
- 请求字段：`tourId`、`batchId`、`adults`、`children`、`contactName`、`contactPhone`、`idCard`、`emergencyContact`、`emergencyPhone`、`insurancePlanId`、`insurancePlanName`、`additionalServices[]`
- 保险与附加服务当前用于订单费用、详情回显和 PC 运营核对，不代表真实外部承保、装备配送、司机服务或清洁服务已经完成

#### `GET /api/v1/tours/bookings/{orderNo}`
- 用途：旅游订单详情页与支付页读取订单摘要
- 关键字段：`orderType=tour`、`status`、`batchStatus`、`tour`、`batch`、`paymentSummary`、`insurancePlan`、`additionalServices`、`tourFeeDetails`

#### `POST /api/v1/tours/bookings/{orderNo}/cancel`
- 用途：取消未支付旅游订单

### 旅游支付

#### `POST /api/v1/tours/bookings/{orderNo}/payments`
- 用途：创建旅游支付单
- 支持方式：`balance`、`wechat`、`alipay`
- 不支持：`bank_transfer`

#### `GET /api/v1/tours/payments/{paymentNo}/status`
- 用途：支付页与订单详情页回查旅游支付状态

## 2026-05-06 订单详情售后进展摘要

### 接口

- `GET /api/v1/orders/{orderIdOrOrderNo}`

### 当前实现

- 小程序订单详情页继续通过 `miniprogram/api/order.ts#getOrderDetail` 读取用户自己的订单详情。
- 当订单存在续租、异常申报、理赔/赔付、费用审核、保证金或供应商结算进展时，后端在详情 payload 增加 `aftersaleSummary`。
- `pages/order/detail.vue` 会在 `aftersaleSummary.hasAftersale === true` 时展示“售后进展”卡片。

### `aftersaleSummary` 字段边界

- `renewals`：续租总数、待处理/通过/驳回计数、最新续租单号、天数、状态和金额。
- `incidents`：异常申报总数、状态计数、最新申报单号、类型、状态和用户侧描述。
- `resolutions`：非草稿理赔/赔付摘要、理赔通过金额、补偿金额、保证金扣减金额和最新公开处理说明。
- `expenses`：费用凭证审核计数、已审核金额、税额和最新公开状态。
- `guarantees`：保证金冻结、扣减、释放金额和状态计数。
- `vendorSettlements`：供应商处理进度的计数、应付金额和已处理金额。

### 脱敏规则

- 不返回供应商账号、收款银行、付款参考号、付款凭证附件、税票附件、后台附件、内部协商摘要、操作员 ID 或审计日志。
- 小程序展示 helper `pages/order/aftersale-summary.ts` 只读取白名单字段，测试会阻止敏感字段被渲染。

### 四端边界

- 小程序：只读售后进展摘要，不新增售后处理动作。
- PC 管理端：继续通过 `/orders/aftersale` 和 `/api/admin/v1/*` 维护售后台账。
- 移动管理端：只执行现场节点和现场记录，不处理财务、理赔或供应商付款。
- 后端：负责把 admin-only 售后台账投影成用户可见的只读脱敏摘要。

## 2026-05-27 用户侧异常申报类型扩展

### 接口

- `POST /api/v1/orders/{orderId}/incidents`

### 当前实现

- 小程序订单异常申报页通过 `miniprogram/api/order.ts#createIncidentReport` 提交真实后端接口，不使用 mock 或假成功态。
- `reportType` 当前支持：
  - `accident`：事故申报
  - `breakdown`：故障申报
  - `rescue`：救援协助
  - `violation`：违章核查
  - `dispute`：费用或责任争议
- 页面入口展示“交通事故、车辆故障、道路救援、违章处理、费用争议”五类，仍要求描述、现场照片、联系电话和当前位置。
- 后端订单详情 `aftersaleSummary.incidents.latest.reportType` 与 `aftersaleTimeline[].title` 会按五类返回用户可读标签；小程序展示 helper 会把新类型渲染为“救援处理中、违章处理中、争议处理中”等真实文案。

### 验证

- `npm --prefix backend test -- orders.contract.test.ts -t "expanded incident"`
- `node --no-warnings --experimental-strip-types --test miniprogram/tests/ui/aftersale-summary.test.ts`

## 2026-05-06 订单详情售后时间线

### 接口

- `GET /api/v1/orders/{orderIdOrOrderNo}`

### 当前实现

- 小程序订单详情页继续通过 `miniprogram/api/order.ts#getOrderDetail` 读取用户自己的订单详情。
- 当订单存在公开售后进展时，后端在详情 payload 增加 `aftersaleTimeline`。
- `pages/order/detail.vue` 会在 `aftersaleTimeline` 非空时展示“售后时间线”卡片；列表接口不返回该字段。

### `aftersaleTimeline[]` 字段边界

- `id`：公开时间线条目的稳定前端 key。
- `category`：公开分类，当前包括 `order_status`、`renewal`、`incident_reported`、`fulfillment_task`、`vehicle_operation`、`resolution`、`expense_review`、`guarantee`、`vendor_settlement`。
- `title` / `description`：用户可读的进展标题和说明。
- `status`：对应业务记录的公开状态码。
- `occurredAt`：发生时间，按倒序返回。
- `amount`：可公开的金额，单位为元；无金额时省略。
- `meta`：仅允许公开编号和分类字段，例如 `reportNo`、`extensionNo`、`taskNo`、`expenseType`、`guaranteeType`。

### 脱敏规则

- 不返回或展示供应商账号、收款银行、付款参考号、付款凭证附件、税票附件、后台附件、内部协商摘要、内部任务备注、现场处理人、操作员 ID、移动端人员 ID 或审计日志。
- 小程序展示 helper `pages/order/aftersale-summary.ts#buildAftersaleTimelineCard` 只读取 title、description、occurredAt、amount 和 status；测试会阻止敏感字段从异常 payload 透传到界面。

### 四端边界

- 小程序：只读售后时间线，不新增售后处理动作。
- PC 管理端：继续通过 `/orders/aftersale` 和 `/api/admin/v1/*` 维护售后台账。
- 移动管理端：只执行现场节点和现场记录，不处理财务、理赔或供应商付款。
- 后端：负责把 admin-only 售后台账和移动端任务进展投影成用户可见的只读脱敏时间线。
## 2026-04-23 P2 托管 owner-car 现场核验任务现行契约覆盖说明

若与当前实现冲突，请优先以本节为准。

### 当前最小闭环接口
- `GET /api/v1/hosting/stores?cityId=...`
- `POST /api/v1/hosting/old-car/apply`
- `GET /api/admin/v1/hosting/owner-car-applications?status&page&pageSize`
- `POST /api/admin/v1/hosting/owner-car-applications/{id}/review`
- `GET /api/admin/v1/fulfillment/tasks?taskType=hosting_verify`
- `PUT /api/admin/v1/fulfillment/tasks/{id}/assign`
- `GET /api/ops/v1/tasks?taskType=hosting_verify`
- `PUT /api/ops/v1/tasks/{id}/status`

### 当前共享字段约束
- 自有车托管申请最小提交字段以当前媒体契约为准：`licenseAssetId`、`photoAssetIds`、`licenseSessionId`、`photoSessionId`、`ownerName`、`phone`、`cityId`、`storeId`。
- 小程序申请结果共享字段为：`id`、`applicationNo`、`ownerName`、`phone`、`cityId`、`cityName`、`storeId`、`storeName`、`licenseAssetId`、`photoAssetIds`、`status`、`reviewRemark`、`reviewedAt`、`createdAt`、`fulfillmentTaskId`、`fulfillmentTaskNo`、`fulfillmentTaskStatus`、`applicant`。
- 自有车托管申请状态现行使用 `pending` / `approved` / `verify_pending` / `verified` / `rejected`；其中 `approved` 仅兼容历史数据，当前 PC 审核通过会进入 `verify_pending` 并生成 `hosting_verify` 任务。
- `hosting_verify` 任务 payload 中订单字段允许为 `null`，但必须返回 `applicationNo`、`storeId`、`storeName`、`contactName`、`contactPhone`、`licenseAssetId`、`photoAssetIds`。
- 小程序页面锚点为 `pages/hosting-sub/old-car/index.vue`，城市继续复用 `getCities()`，门店使用 `GET /api/v1/hosting/stores` 真实接口。
- 行驶证上传继续复用驾驶证上传能力，现行调用为 `uploadDriverLicenseImage(..., 'front')`；车况图继续走通用图片上传。

### 当前范围收口
- 当前只落地“城市/门店选择 -> 行驶证上传 -> 车况图上传 -> 自有车托管申请提交 -> PC 初审 -> 生成现场核验任务 -> PC 在托管中心指派 -> mobile-admin 完成核验”的最小闭环。
- `admin-console` 承接资料审核、托管核验人员指派和现场记录回看职责，现行路由为 `/hosting/owner-car-applications`、`/hosting/self-use-requests` 与 `/fulfillment/tasks`。
- `mobile-admin` 不承接后台资料审核，但承接 `hosting_verify` 现场核验任务；完成后 owner-car 申请进入 `verified`。
- 本轮不扩展结构化验车清单、VIN、签名、合同、车辆正式入库或收益结算。

### 当前真实联调状态
- 小程序 `pages/hosting-sub/old-car/index.vue` 已接入真实 backend，不再依赖假数据门店或假提交成功。
- `backend/tests/hosting.contract.test.ts` 已覆盖城市门店、自有车托管申请、PC 初审生成 `hosting_verify` 和完成后 `verified`。
- `backend/tests/fulfillment.contract.test.ts` 已覆盖 `hosting_verify` payload 的空订单字段与申请字段。
- `miniprogram/tests/unit/hosting.test.ts`、`miniprogram/tests/contract/p2-hosting-contract.test.mjs`、`miniprogram/scripts/real-api-smoke.mjs` 已覆盖 owner-car 提交、契约与真实冒烟。
- `admin-console/tests/hosting.api.spec.ts`、`admin-console/tests/e2e/hosting-owner-car-review.spec.ts`、`admin-console/scripts/real-api-smoke.mjs` 已覆盖审核 API、页面交互与真实联调冒烟。
- `mobile-admin/tests/unit/hosting-logic.test.mjs`、`mobile-admin/tests/unit/hosting-page-logic.test.mjs`、`mobile-admin/scripts/real-api-smoke.mjs` 已覆盖 `hosting_verify` 可见、展示和完成回传。

---

## DDR-19 众筹份额交易 / 收益提现 / 自用预约真实契约补充（2026-05-08）

以下接口已从占位或 Mock 口径改为真实后端业务，均保持 `/api/v1` 用户端边界：

- `GET /api/v1/crowdfunding/share-market?page&pageSize&projectId`：返回挂牌中份额，响应为 `{ list,total,page,pageSize,hasMore }`，列表项包含 `id/listingNo/projectId/shareId/seller/shares/pricePerShare/referencePrice/priceChange/status/listedAt`。
- `GET /api/v1/crowdfunding/shares/{shareId}`：返回当前用户持仓详情，并下发挂牌前 `exitRuleDisclosure`。小程序挂牌页必须使用该材料完成转让规则确认。
- `POST /api/v1/crowdfunding/shares/sell`：请求 `{ shareId, projectId?, shares|quantity, pricePerShare, exitRuleVersion, exitConfirmed, exitConfirmText }`，校验当前登录用户持仓、项目状态、已挂牌冻结量和转让规则确认；成功返回 `status: "listing"` 的挂单，并返回 `exitRuleVersion/exitConfirmedAt/exitConfirmText`。
- `POST /api/v1/crowdfunding/shares/{listingId}/buy`：请求 `{ paymentMethod: "wallet" }`，校验挂单仍为 `listing`、不能自买、买家钱包可用余额充足；成交后写买家持仓、卖家钱包流水和卖家可提现收益，同一挂单重复/并发购买只能成功一次。
- `POST /api/v1/crowdfunding/shares/{listingId}/cancel`：仅卖家可取消 `listing` 状态挂单；重复取消返回 400。
- `GET /api/v1/crowdfunding/income-records?page&pageSize&projectId`：返回当前用户众筹收益记录，列表项包含 `amount/availableAmount/withdrawnAmount/pendingWithdrawalAmount/type/status/statusText/createdAt`。
- `GET /api/v1/crowdfunding/my-projects`、`GET /api/v1/crowdfunding/my-shares`、`GET /api/v1/crowdfunding/shares/{shareId}` 和 `GET /api/v1/crowdfunding/statistics`：收益摘要字段来自当前登录用户真实 `CrowdfundingIncomeRecord.amount` 聚合；公开市场不返回卖家累计收益，提现不清零累计收益。
- `POST /api/v1/crowdfunding/withdraw`：请求 `{ amount, method, account, projectId? }`，按可用众筹收益额度冻结提现金额，成功返回 `withdrawalNo/status: "pending"/availableIncome`；超过可用收益或重复占用额度返回 400。
- `GET /api/v1/crowdfunding/self-use/available-dates?projectId&shareId`：返回 `{ dates, maxDaysPerMonth, quota, stores }`，`quota.total` 当前为 3 天/月。
- `POST /api/v1/crowdfunding/self-use/book`：请求 `{ projectId, shareId?, startDate, endDate, storeId?, purpose? }`，校验份额持有人、有效门店、日期不重叠、月度 3 天额度；成功返回 `bookingNo/status: "pending"/days/quota`。

后端契约覆盖：`backend/tests/crowdfunding.contract.test.ts` 覆盖出售、购买、取消、余额不足、并发重复购买、收益提现额度冻结、重复提现和自用预约额度/重复提交。

## 2026-05-10 DDR-39 帮助反馈补充契约

- 新增用户侧反馈提交：`POST /api/v1/help/feedback`，需要登录。
- 请求体：`category`、`title`、`content` 必填；`contactPhone` 可选；`images` 可选且最多 9 张，后端响应始终归一化为字符串数组。
- 响应：`id`、`accountId`、`source=miniprogram`、`category`、`title`、`content`、`contactPhone`、`images`、`status=pending`、`priority=normal`、`createdAt`、`updatedAt`。
- 既有帮助分类、文章列表、文章详情、热门、搜索和“有帮助”接口不变。
## 2026-05-10 DDR-41 会员运营管理端台账说明

- 小程序会员接口 `/api/v1/membership/packages`、`POST /api/v1/membership/purchase`、`POST /api/v1/membership/renew` 响应结构保持兼容；本轮未新增小程序侧退款、成长值调整或权益核销入口。
- 会员订单、会员退款审核、成长值明细/调整、权益核销/冻结/撤销均为 PC 管理端 `/api/admin/v1/membership/*` 契约；小程序端只展示用户会员状态和已发放权益，不承担管理审核动作。
- 后端在用户购买/续费成功后同步写入会员订单台账，便于管理端查询和退款审核；小程序无需额外传递管理端字段。
## DDR-50 内容装修公开读取接口

- `GET /api/v1/content/pages/{key}`：读取当前已发布的内容装修页面。当前 PC 管理端默认维护 `key=home` 的小程序首页装修页。
- 响应字段：`pageKey`、`title`、`channel`、`description`、`status=published`、`versionNo`、`publishedAt`、`blocks`。
- `blocks[]` 字段：`id`、`type`、`title`、`sort`、`enabled`、`config`。当前支持 `banner`、`vehicle_recommendation`、`activity_entry`、`campsite_recommendation`、`article_list`、`customer_service`。
- 下线或归档后的页面不向小程序端返回草稿内容，接口返回 404。
- 管理端写操作边界：页面装修的草稿、预览、发布、回滚、下线均在 `/api/admin/v1/content/pages/*`，不得从小程序端 `/api/v1` 发起管理写操作。

## 2026-05-10 DDR-51 客服反馈进入后台闭环补充

- 小程序端继续使用 `POST /api/v1/help/feedback` 提交咨询/反馈，不暴露后台分派、状态流转或关闭接口。
- 反馈提交成功后由 PC 管理端 `/api/admin/v1/help/feedback*` 接管客服处理：支持分派客服、状态流转、标签、关联订单/车辆/售后记录、快捷回复、处理记录和基础 SLA。
- 小程序端可依赖反馈创建响应中的 `id/status/priority/createdAt` 作为提交成功凭证；后续客服管理动作属于 PC 管理端权限 `content.customer_service.manage`。


## 分润预览接口（2026-09-19）

- `POST /api/v1/share/commission/preview` 需要登录。
- 请求体：`productType`、`productId`、`estimatedPrice`；`productId` 同时支持数字和字符串，以兼容车辆、营地和旅游资源编号。
- 响应的 `configured` 表示是否存在当前生效的分润方案；未配置时 `totalEstimate=0`，不得按客户端或产品类型猜测固定比例。
- 预览不返回供应商底价、平台运营成本或内部方案快照。

## 正式小程序支付接入（2026-09-17）

租车、营地和旅游支付现接入微信 APIv3 / 支付宝 RSA2 正式下单协议，替换 status_refresh 占位参数；缺商户配置拒绝下单。创建支付增加可选 `authCode`（在线支付必需，余额无需），由后端交换付款人身份。回调固定 `/api/v1/payments/notify/wechat`（原始 JSON、验签解密、成功 204）和 `/api/v1/payments/notify/alipay`（form 表单、RSA2 验签、成功纯文本 success），不使用自定义 CHANNEL_CALLBACK_SECRETS。

重复通知在数据库事务中防重；状态回查可向渠道查单补记。取消订单迟到收款只记录待财务核查，不恢复订单。未实现自动关单、渠道退款、公钥自动轮换或完整平台账号绑定。PC 财务沿用现有事实源，移动管理端不新增支付审核功能。正式环境禁用原平台快捷登录的默认测试账号，暂用手机号登录。

材料、配置、Docker 复现和验收边界见[正式支付准备清单](../../docs/小程序正式支付准备清单.md)；配置检查使用 `npm run payment:online-readiness`。代码对接不等于真实商户联调完成，仍需凭证、公网 HTTPS 回调和两平台真机验收。
# 2026-09-26 旅游费用目录契约

旅游详情接口的 `data.fees` 为可选费用目录数组，单项至少包含 `id`、`code`、`feeType`、`name`、`pricingUnit`、`price`（元）、`status`；仅 `active` 且处于生效期的保险费和附加服务费可用于下单。小程序提交的附加服务名称或价格不是价格事实源，后端会按费用目录重新解析并冻结费用快照。旧旅游数据没有费用目录时继续按兼容规则计算固定保险/服务费。
# 2026-09-28 统一增值费用中心边界

PC 管理端客户增值费用统一由 `ValueFee` 目录维护，包含租车保险/服务费/异地还车费及营地、旅游附加服务。小程序端继续读取后端返回的费用目录和订单冻结快照，不维护费用价格；优惠券、分润规则、售后成本、静态停放套餐、会员套餐不并入该目录。
# 2026-09-30 合作服务统一工单字段续增

合作方服务目录接口只返回当前合作方拥有、有效期内且客户可见的服务项目。合作预约历史输入 `pickup`/`return` 仅作为兼容值，服务端保存的统一服务编码为 `handover`；新客户端应直接提交 `handover`。

合作服务列表响应增加 `workOrderId`、`workOrderNo`、`workOrderStatus`、`workOrderServiceCode` 和验收摘要字段。小程序只展示服务进度和是否完成验收，不返回执行应付、供应商底价、分润或结算审核字段。
# 合作方报价审核与服务预约

- `GET /api/v1/cooperation/my-service-quotes`：读取当前合作方报价及平台审核状态。
- `POST /api/v1/cooperation/my-service-quotes`：提交服务编码、适用门店、报价金额和计价单位，初始状态为 `pending_review`。
- `GET /api/v1/cooperation/my-services`：返回已审核报价选项；不再返回历史合作收费规则作为新订单依据。
- `POST /api/v1/cooperation/my-services`：必须提交 `quoteId`。服务端只接受当前合作方、当前服务、当前门店和有效期内的 `approved` 报价，并将报价快照写入服务订单。

## 房车商城一期基础接口（2026-10-01）

- `POST /api/v1/mall/me/viewing-appointments/:id/cancel`：取消本人待确认/已确认看车预约，重复取消幂等成功；他人预约返回404，其他状态返回409。
- 看车预约创建支持可选`leadId`；指定时必须属于本人、同车源且未结束，否则返回403/400/409。未指定时后端在同一事务创建真实接待及销售线索。新预约返回`leadId`；创建、本人列表、取消仅返回编号、线索/车源/门店引用、时间、状态及时间戳，不返回账号或联系人JSON。历史预约的leadId可以为空，不按姓名或账号推测回填。
- `GET /api/v1/mall/listings/:id/viewing-slots`返回`storeId/timezone=Asia/Shanghai/items[{id,startsAt,endsAt,capacity,remaining}]`，按门店营业时间生成未来7个自然日60分钟时段、至少提前2小时。未知/跨日营业时间或无有效门店409，下架车源404。剩余容量不是锁位保证。
- 时段容量来自统一Store.mallViewingCapacity（默认1，1—50整数），PC门店新增/修改配置使用既有门店接口维护；同门店所有车源共享。降低到已有有效预约重叠峰值以下409，不取消/覆盖预约。商城页面只读配置，不维护另一份容量开关。
- 新预约输入为`listingId/slotId/idempotencyKey/contact`及可选`leadId/storeId`；不再接受自由`startsAt/endsAt`。幂等键8—100字符，按账号和预约创建动作隔离；相同键及内容返回原预约最新状态，同键不同内容409，客户端网络失败重试须保留原键。时段不属于门店400、已过期/营业时间变化/容量已满409。返回额外`slotId`，不输出幂等键/摘要；容量跨同门店车源共享，取消释放。历史预约slotId可空。
- 管理端`POST /api/admin/v1/mall/viewing-appointments/:id/confirm|reschedule|result|cancel`使用`expectedVersion/reason`，改期增加`slotId`，结果增加`status=completed|no_show`。mall.appointments.manage准入且限定门店；陈旧版本/终态/容量冲突409；改期失败保持原预约，成功回到待确认。到店结果须已确认且到开始时间，未到店须结束后。小程序通过本人进度读取管理端更新，不调用管理接口。
- 看车预约门店由车源决定，客户端传入不同门店返回400；创建在同一数据库事务内按门店序列化重叠检查与写入，当前容量1。营业时段、可配置容量和时段生成尚未交付。

- `GET /api/v1/mall/listings`：公开已上架新车现车、新车预售和二手车车源，支持 `listingType`、`storeId`、`page`、`pageSize`；不返回 VIN、完整车牌、车主联系方式、成本和佣金底价。
- `GET /api/v1/mall/listings/:id`：公开车源详情和当前发布报价。
- 登录后可调用 `POST /api/v1/mall/leads`、`POST /api/v1/mall/viewing-appointments`、`POST /api/v1/mall/sell-applications` 提交咨询、看车预约和卖车资料。
- `GET /api/v1/mall/me/leads`、`GET /api/v1/mall/me/viewing-appointments`、`GET /api/v1/mall/me/sell-applications` 返回本人进度。
- 当前阶段已提供公开读模型和提交入口；后台上架审核、寄售评估签约与销售锁车工作区仍需后续阶段完成。

> 商城后台寄售授权凭证必须引用按委托隔离的受控私有 FileAsset；公开 API 不返回凭证地址。

## 2026-10-03 租赁订单支付与库存确认

- 订单详情返回 `inventoryDecisionStatus`、`inventoryDecisionReason`、`paymentDeadline`、`pricingVersion`；库存确认表示车辆库存接受/拒绝，与用户是否支付无关。
- `pending` 和 `confirmed` 订单均可发起支付；取消订单不可支付。改价后客户端必须重新读取订单详情和最新 `pricingVersion`。
- 订单金额只展示 `actualAmount` 应付租金，押金和违章押金单独展示为预授权/保证金，不计入应付。
- 订单详情的支付汇总以 `paymentReconciliation` 为准，展示净收款、待补款和待退款；历史支付金额不会被覆盖。
# 2026-10-07 OSS 媒体资产引用

- 社区发布的图片上传响应包含 `assetId`；创建帖子请求必须携带 `imageAssetIds`，不能只提交外部 URL。
- 社区草稿发布响应增加 `mediaStatus`：`pending` 表示媒体晋升任务仍在重试，`ready` 表示图片已归档到 `public/community/{postId}`；发布详情在 `pending` 时图片数组可能为空，客户端不应把草稿 key 当作展示地址。
- 卖车申请图片上传响应为 `{ applicationId, assetId }`，读取通过本人或授权后台的受保护媒体接口，不能把私有对象 URL 写入业务字段。
- 历史媒体不迁移、不兼容；本条只约束新上传。

# 2026-10-07 媒体读取与失败边界补充

- 新上传媒体先返回受控 `assetId`，公共媒体由业务读模型返回公开展示地址；证件、付款凭证、履约和售后媒体只能通过带登录态的业务读取接口访问，不把私有 OSS URL 写入小程序业务字段。
- OSS 不可用时上传接口返回 503，不生成正式本地媒体；上传会话过期且未绑定时由后台清理，客户端不得自行拼接对象路径或调用通用绑定接口。
# 托管旧车私有媒体（2026-10-08）

`POST /api/v1/hosting/old-car/apply` 不再接收驾驶证或车辆照片 URL。小程序先为驾驶证创建 `driver-license` 私有草稿上传会话、为车辆照片创建 `gallery` 私有草稿上传会话，再提交 `licenseAssetId`、`photoAssetIds` 及两个会话 ID。后端校验当前账号、会话用途/状态、私有 OSS 存储和资产数量，并在申请事务中迁移稳定 key、写入 `FileAssetReference`。

申请刷新和预览只保存资产 ID，通过带登录态的 `/api/v1/media-assets/:id/content` 获取内容；不把永久公开 URL 写入托管申请。旧 `licenseImage/photos`、旧本地文件和旧对象不迁移、不兼容。真实 OSS 桶、微信开发者工具和真机读取仍需独立验收。
