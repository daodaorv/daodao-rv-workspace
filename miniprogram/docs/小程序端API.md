## 2026-12-21 企业主单

- GET /api/v1/enterprise-master-orders?page=1&pageSize=20 返回本人全部状态的 items、total、page、pageSize，每页最多 50 条。列表项含 id、masterOrderNo、status、paymentStatus、actualAmount、paidAmount、createdAt、enterpriseRequest（可空，含 companyName 和 requestNo）、subOrderCount（子单数）。保留原始 _count.subOrders，客户端转换后为 Count.subOrders，页面使用 subOrderCount。
- GET /api/v1/enterprise-master-orders/:id 返回本人主单及子单、保证金记录和最近发票，查询金额均为分。POST 同一路径下的 /pay-wallet 提交 paymentPassword 和 confirmedAmount（顾客确认时主单 actualAmount，正安全整数分），返回 masterOrderNo、status、amount（元）。非本人详情返回 404，零金额或重复支付返回 409。
- 钱包支付和正式送审缺少确认金额或金额格式错误返回 400。锁内主单总额改变返回 409 和 errorCode=ENTERPRISE_QUOTE_CHANGED，不扣款、不建凭证。必须重新确认，禁止自动按新金额重试。钱包弹窗打开前固定本人主单编号和金额，切换主单后不得继续支付。钱包收到 raw.errorCode=ENTERPRISE_QUOTE_CHANGED 后撤下旧报价，刷新同一主单。刷新失败可点击“重试刷新报价”，成功后须主动点击余额支付并重新确认。换单后丢弃旧响应。
- POST 同一路径下的 /transfer-proof/upload 使用 multipart 的 file 字段上传不超过 10 MiB 的私有图片，仅返回 assetId。上传人经 GET /api/v1/media-assets/:id/content 鉴权读取。仅 offline_bank_transfer 可上传和送审。上传不代表款项到账。
- 主单详情返回 canPay、canSubmitProof、settlementMethod、transferProofs，子单 isFree 为 true 才视为明确免费。有效子单全部报价且合计正数方可支付。POST /api/v1/enterprise-master-orders/:id/transfer-proofs 提交 confirmedAmount（正安全整数分）、assetIds（1 至 9 张）及可选 remark。送审后 paymentStatus=proof_pending，禁止余额支付。凭证 reviewStatus 为 pending、approved 或 rejected，驳回后可重提，通过后主单已付。

# 小程序端 API

## 2026-12-03 合作商服务结算摘要和租赁分润明细

- 合作与统一验收开关同时启用时，已绑定合作档案的账号可以调用 `GET /api/v1/cooperation/my-handover`。服务单按已绑定档案及当前门店范围过滤，平台租赁收益摘要按档案隔离。分润关闭时 `rental` 为空。开启时 `rental[].posted` 仅在订单为 `completed` 或 `settled` 且存在原 `rentalCommissionPostedAt` 标记时为真，金额及冲减不变。
- 小程序只提供只读摘要。请在电脑端或移动管理端发起合作商服务申请。
- 分润开关启用时，`GET /api/v1/commission/my-earnings?rentalPromotion=true` 只查本人分享归因的租赁分润。用 `postedAt` 显示入账，用 `settledAt` 显示已结算。托管收入明细按履约合同快照返回 `revenueSharePercent`。
- 上述页面和接口已按隔离分支确认结构接入，生产开关保持关闭。

## 2026-11-23 分享、访问和租赁下单归因

| 接口 | 输入和用途 |
| --- | --- |
| `GET /api/v1/share/capabilities` | 返回 `poster` 和 `link` 两个可用状态。仅微信构建显示已启用的操作。 |
| `POST /api/v1/share/record` | 登录后在原生卡片分享动作中提交 `scene`、`businessId` 和 `method=mini_program`。返回服务端签发的记录 ID，作为票据。 |
| `POST /api/v1/share/link` | 登录后提交 `scene` 和 `businessId`，返回微信签发的 `url`。未开通返回 503。 |
| `POST /api/v1/share/poster` | 登录后提交业务场景、业务标识、标题和尺寸，后台校验公开资源并生成海报，返回 `posterUrl` 与小程序码地址。 |
| `POST /api/v1/share/view` | 提交服务端票据 `ticket` 和设备访客标记 `visitor`。有效票据返回 `page`、`scene`、`businessId`，按账号或访客标记去重。分享人以本人账号打开时不写观看日志，也不增加观看数。票据过期或不存在时返回 410「分享链接已失效」。车辆已下架时提示重新选择车辆。 |
| `POST /api/v1/orders` | 普通租赁订单可附 `shareTicket`。相同车辆、非本人且有效的票据随订单入事务，保存来源并增加创建订单转化。支付及完成仍按各自的订单业务状态统计。 |

## 2026-11-29 邀请绑定与注册奖励

- `POST /api/v1/invite/bind` 使用邀请码绑定当前登录账号。已绑定、邀请码无效或绑定本人均返回 400，错误消息依次为 `invite already bound`、`invite code invalid`、`cannot bind self invite code`。
- 邀请绑定和通过邀请码完成注册时，有效的「完成注册」奖励规则决定注册奖励入账金额。未匹配有效规则时，邀请关系照常建立，且不创建注册奖励台账。


## 租赁驾驶证 OCR（2026-11-08）

- 驾驶证识别：`POST /api/v1/driver-license/ocr` 接收 `{ frontAssetId, backAssetId }`，返回 `{ ocrToken, name, maskedNumber, carClass, validTo }`。由后端读取当前账号私有图片并调用微信接口；正反面均须小于 2 MB。`validTo` 为 `YYYY-MM-DD` 或 `长期`。该接口识别实体证件照片；12123 电子驾驶证截图不能凭 OCR 证明证件实时有效，当前页面尚无电子证照核验入口。
- 普通租赁和特惠租赁订单创建须在 `contactInfo` 传入本次 `ocrToken`，不传手填证号或常用租车人 ID。凭据 15 分钟内单次有效；姓名、租期有效期和已配置车辆准驾车型由后端复核。OCR 失败可重拍，接口不可用或额度耗尽通知管理员。

## 车辆逐日价格（2026-11-08）

`GET /api/v1/vehicles` 的 `startDate` 和 `GET /api/v1/vehicles/:id?startDate=YYYY-MM-DD` 决定展示日价；未传日期时使用中国时区当天。返回的 `price` 为元或 `null`，`priceUnavailable=true` 表示该日缺少已启用的必要价格规则，小程序不展示 0 元或品牌基础价，并阻止提交该日期订单。`GET /api/v1/vehicles/:id/pricing-calendar?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` 返回逐日 `days[]`，含 `date`、`price` 与 `priceUnavailable`。订单最终价格始终由后端重新计算并冻结。

聚美节假日同步仅提供日期提示，不自动修改时段系数 T 或客户报价；管理员保存并启用 T 策略后，新报价即时使用该策略。未来 18 个月覆盖检查只提示缺口。

## 节假日日历（2026-11-07）

`GET /api/v1/holidays?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` 返回 `data.days[]`，每项包含 `date`、`kind`（`holiday`、`makeup_workday`、`weekend`、`workday`、`unknown`）、可选 `holidayName`、`remark`；`data.yearStatuses[]` 表示年度是否已同步。租车及营地选日、旅游团期仅用于日期提示，不据此前端改价。`unknown` 表示该年节假日数据尚未取得，不能视作普通工作日。聚美凭据只由后端使用。

租车与营地共用选日历展示当前月起 18 个月；前端将所需日期按自然年拆成多个查询，再合并逐日展示，避免单次请求超过后端日期范围上限。未取得节假日数据的年份只显示普通日期，不显示“待公布”等占位提示，也不以其他年份的数据填充。

本文只记录当前端侧契约和已核实的业务补充。2026-04-17 以前的 Mock/待开发 API 快照已于 2026-10-11 移除；历史变更可从 Git 记录查询。遇到差异时，以后端实际注册路由、小程序调用方和契约测试为准，并同步修正文档。

## 合作方登录成员与个人资金边界（2026-10-17）

合作方登录成员仅由 PC 管理端授权，不新增小程序成员管理入口。合作方身份接口在每次请求时校验有效成员、有效合作方及有效账号；停用/解绑后旧 token 不再访问该合作方资料。合作方分润向合作方银行账户线下转账，不转入登录成员的个人钱包；普通个人用户既有钱包、订单与个人分润契约不因此改变。成员改造与验证边界见合作模块 CHANGELOG。

## 租赁订单组合支付（2026-12-21）

订单本人调用 POST /api/v1/payments，amount 为总额（元），paymentMethod 为微信或支付宝渠道，splitPayment 包含余额及该渠道余款。组合支付从 data.balanceAmount 和 data.channelPayment 读取余额与渠道单，使用渠道单的 paymentParams 调起原生支付，按其 paymentNo 查单。同一待支付订单重试时须重新验密及获取渠道授权，保持原金额拆分、渠道和付款人，复用原渠道单号。例：199.95 元订单扣余额 120.03 元，渠道支付 79.92 元，重试不重复扣余额。单独支付仍读取原顶层支付单。

租赁订单详情仅向本人返回 bankTransferAllowed。订单须待支付、应付金额为正、库存待定或已确认，且未到支付期限、没有待取消申请、处理中退款、成功支付或其他渠道待支付记录，才允许转账。提交凭证时服务端在锁定订单后再次核验。支付页在订单未核实或刷新失败时关闭付款入口，支持原地重载。转账页独立核实订单标识、状态、bankTransferAllowed 为 true 且 pendingSplitPayment 为 null 后再读取收款配置，按服务端 actualAmount 展示金额，忽略路由金额。到达 paymentDeadline 时关闭收款账户、金额与上传入口。微信和支付宝调起原生支付前须核对当前订单、付款就绪状态及请求是否仍属于当前刷新批次。

租赁订单详情仅向本人提供可空的 pendingSplitPayment，包含 paymentNo、paymentMethod、balanceCents、channelCents。重进页面或回到前台后按该记录恢复原渠道和金额，钱包可用余额已为零也可续付。恢复请求携带 retryPaymentNo，原单已失效、订单归属或拆分不符时拒绝重建。

## 租赁订单转账凭证（当前契约）

`POST /api/v1/payments/transfer-proof/upload?orderNo=...` 上传本人订单的私有图片，订单不存在或不属于当前账号均返回 404，成功响应 `data.assetId`；`POST /api/v1/payments/transfer-proof` 仅提交 `{ orderNo, assetIds, remark? }`。`orderType`、`projectId` 是转账页显示与返回导航的本地路由状态，不属于凭证提交参数；后端按订单号判断归属。旧 `imageUrls` 和额外导航参数由严格请求校验拒绝。此处不扩展营地或旅游线下转账业务。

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

个人中心入口`pages/contracts/index`，签署页面`pages/contracts/sign?id=合同ID`。GET `/api/v1/electronic-contracts`仅列出本人 `rental`、`rental_incident`、`hosting` 合同。GET 同路径 `/:id` 返回本人合同摘要和格式。签署页按详情的 `businessType` 核验，忽略路由传入类型。POST `/:id/signing-link` 仅为开放业务的本人签署角色返回 `{url}`，`new_vehicle_sale`、`used_vehicle_sale`、`consignment` 及未开放类型返回 403，非本人返回 404。寄售入场验收签署、异议和完结规则不变。GET `/:id/file`为鉴权PDF文件流，尚未归档返回409。普通接口使用统一响应信封。列表包含`id/businessType/businessId/templateId/version/title/contentHash/status/archiveStatus/createdAt/updatedAt`，不含签署方证件或私有归档地址。

页面不接收外部传入的签署URL；必须登录向后端换取链接。微信web-view业务域名需另行配置。签署返回后刷新列表；`signed`为已签待保全、`preserved`为已保全，`archiveStatus=archived`才可下载最终件。真实沙箱签署及微信真机尚未验证，发起默认关闭。

## 统一车辆验收（开发中，默认关闭）

`VITE_UNIFIED_ACCEPTANCE_ENABLED=true`时，租赁订单详情显示本人验收入口`pages/order/acceptance?orderId=...`。后端同样需启用开发开关；正式上线闸门仍未通过。

- GET `/api/v1/orders/:orderId/vehicle-acceptances`：本人订单冻结及已完成的验收节点列表。
- GET `/api/v1/vehicle-acceptances/:taskId`：冻结内容、版本、哈希及本人`signed`状态。
- GET同路径`/photos/:assetId`：携带登录授权读取快照引用的私有照片；全部加载后才开放签字。
- POST同路径`/sign`：`expectedVersion/contentHash/confirmed:true/strokes`；仅签本人customer角色。双方完成后自动推进对应订单任务，打印非前置条件。
- POST同路径`/refuse`：`expectedVersion/contentHash/reason`；提出异议后暂停确认，资料更正必须新版本重新签署。
- 详情返回当前电子验收版本、验收状态和客户本人的 `signed` 标记。客户与员工分别完成线上签署后，验收状态才进入 `completed`。

移动手写及弱网恢复仍需微信开发者工具与真机验证；不能把源码和接口测试当作正式上线验收。

## 房车业务分类（2026-09-14）

统一字典位于 `types/vehicle-types.ts`。公开车辆及订单车辆返回中文 `type` 与稳定 `typeCode`；停放套餐 `vehicleType` 为标准编码（旧名称兼容归一），按字典显示中文。筛选值使用编码；旧值无法明确归类时显示待完善。完整定义见[跨端共享业务定义](../../跨端共享业务定义.md)。

## 公开车辆列表与库存动作（2026-10-19）

车辆列表和详情通过当前 `VITE_API_BASE_URL` 调用 `/v1/vehicles` 与 `/v1/vehicles/:id`；车辆编号使用当前后端返回值，不依赖已退役 Next 体系的编号转换。

- `GET /api/v1/vehicles?storeId=<门店ID>&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&page=1&pageSize=20`：只返回已发布、资产有效、运营可用且日期区间无运营日历冲突的车辆；响应 `data.list[]` 包含 `id/name/image/images/gallery/equipment/features/services/richContent/specifications/insurance/storeId/storeName/brandName/modelName/rentalPricing`，并返回 `total/page/pageSize`。
- `GET /api/v1/vehicles/{publicCode}`：读取同一公开档案的详情；未发布、下线、资产停用或运营不可用的车辆按不存在处理。
- `GET /api/v1/vehicles/{vehicleId}/favorite` 按登录账号读取 `data.vehicleId` 和 `data.favorited`。
- `PUT /api/v1/vehicles/{vehicleId}/favorite` 提交布尔值 `favorited`，重复提交同一值返回同一状态。添加时校验车辆可租、开放租赁且车型启用，取消时可清理已下架车辆。
- `GET /api/v1/vehicles/favorites?page=1&pageSize=20` 按收藏时间倒序列出本人记录，已不可预订的车辆返回 `vehicle: null`，保留 `vehicleId` 供取消。
- `POST /api/v1/vehicles/lock`：提交 `{vehicleId:'vehicle-5',orderNo,startDate,endDate}`，按运营日历和有效库存锁定检查后创建 15 分钟库存锁；响应 `data.lockId/expiresAt`。`vehicleId` 同时接受公开编号和数字 ID，但小程序必须优先传公开编号。
- `POST /api/v1/vehicles/unlock`：提交 `{lockId}`，仅锁定所属客户可以释放仍有效的锁；响应 `data.unlocked/unlockedAt`。

以上接口要求客户登录，统一成功响应 `code=0`；失败不代表可以绕过库存、订单或支付规则。后端随机临时库 HTTP 闭环已验证列表、详情、收藏切换和库存锁定/释放；微信开发者工具、真实客户登录和真机页面仍需单独验收。

## 托管客户契约（2026-11-29，W3 后续）

- 自有车托管协议 V1.2 以甲方车主的分成百分比计。`GET /api/v1/hosting/old-car/plans` 返回 `data` 数组，A 方案为乙方维保（`maintenanceBy=platform`，`revenueSharePercent=30`），B 方案为车主维保（`maintenanceBy=owner`，`revenueSharePercent=40`），方案标识为 `code`。`POST /api/v1/hosting/old-car/apply` 必填所选方案的数字 `revenueSharePercent`，缺失、空值或其他比例返回 HTTP 400。未签旧申请比例为空、60 或 70 时，退回后由车主重新选方案并提交新申请，重新审核、核验，原单和原任务不得继续签约。登录后 `GET /api/v1/hosting/applications/progress` 仅返回本人的购车 `data.purchase` 和自有车 `data.ownerCar` 进度，`rejectionReason` 仅在 `rejected` 时提供适用原因，自有车另含 `assetStatus`、`fulfillmentTaskStatus` 和原 `revenueSharePercent`。已终止的同一车主、同一辆车须在现有验车、签约流程生成新绑定，已入账订单仍按原始分录与流水追溯。
- `GET /api/v1/hosting/cost-charges` 查询本人的车主确认成本单。`POST /api/v1/hosting/cost-charges/:id/pay` 按后端存储金额支付，余额提交支付密码，微信及支付宝提交对应登录授权码。付款验证完成后门店才可安排服务。
- `PUT /api/v1/hosting/static-parking/:id/delivery` 提交交车资料和 `expectedUpdatedAt`，首期付款前可修改。`POST /api/v1/hosting/static-parking/:id/cancel` 提交空对象，入场前取消并按实际付款原路全额退款，渠道结果以系统退款状态为准。
- `GET /api/v1/hosting/static-parking/addons` 返回 `{items:[{id,version,name,priceCents}]}`。申请及现有续费支持 `feeSelections:[{feeId,version}]` 与正整数分 `confirmedAmount`，后端复核上架状态、版本和总额后冻结 `feeSnapshot`。无可选项目时页面隐藏可选区。

## 托管客户契约（2026-11-29，W3）

- `GET /api/v1/hosting/income` 和 `GET /api/v1/hosting/income/detail` 按本人订单交车合同快照与钱包流水查询。统一基数方案在整单记账后返回可分配金额 distributableAmount、车主原始分润 grossOwnerAmount、退款累计冲减 refundAdjustment、净应得金额 amount 及合同编号 contractNo（金额单位为元）。成功流水决定入账状态及日期；历史已入账原始记录可追溯。
- `GET /api/v1/hosting/models/:id` 中 `hostingInfo` 仅提供 `insurance`。购车托管申请与车型预约只接受当前有效客户，成功响应表示待审核。
- 静态停放公开报价、新申请和续费使用在售的 1、3、12 个月套餐配置，价格为正整数分。新申请和续费冻结服务端确认的价格明细。
- 本人保管记录及进度的 `media[]` 项为 `{assetId,type}`。使用登录态调用 `GET /api/v1/media-assets/:id/content` 读取本人记录附件，响应不提供永久公开地址。

## 静态停放套餐（2026-09-14）

`GET /api/v1/hosting/static-parking/plans` 返回 `data.plans[]`：`id/name/parkingType/vehicleType/months/packageFee/benefits`。金额单位分，周期 1/3/12 个月。
套餐是场地（`outdoor/indoor`）× 标准车型 × 周期的独立整价；公开列表只含当前上架且 `packageFee>0` 的套餐，不提供月价、倍率或折扣计价字段。`POST /api/v1/hosting/static-parking/apply` 提交 `{planId,storeId,ownerName,contactPhone,licensePlate,vehicleName}`；后端校验套餐和所选保管增值后冻结 `months/totalFee/feeSnapshot`，客户端确认金额仅用于一致性检查。`GET /api/v1/hosting/static-parking/applications?page=1&pageSize=20` 分页查询本人申请，返回 `{applications,pagination:{current,pageSize,total,pages}}`；后台审核通过后 `POST /api/v1/hosting/static-parking/:id/pay` 提交 `{method:'balance'|'wechat'|'alipay'}`，按申请冻结的 `totalFee` 支付。余额不足不创建成功支付流水。付款成功不代表已签合同或已入场。

`POST /api/v1/hosting/static-parking/:id/renew` 要求登录及 `idempotency-key` 请求头（非空，最多 120 字符），请求体为 `{months:1|3|12,confirmedAmount:正整数分,method?:'balance'|'wechat'|'alipay',authCode?:string}`，省略 `method` 按余额处理。仅本人已审核、已支付的申请可续费。新续费按原申请套餐的场地、车型及请求周期读取当前上架整价，加上已选保管增值后须与 `confirmedAmount` 一致才会继续；不一致返回 409，且不创建续费、不扣余额、不创建支付单。没有对应上架套餐时同样返回 409。余额成功返回续费记录，渠道路径返回 `{renewal,paymentNo,paymentParams}`；幂等重放保持原续费金额，申请、支付、续费金额不随套餐调价重算；同幂等键的申请、周期或确认金额不一致也返回 409。小程序在发起续费前展示并重新确认公开套餐价格，后端再次校验确认金额；若期间调价、下架或缺失，应按 409 提示用户重新选择。

续费状态的最新收口：上段“已审核、已支付”包括尚未入场的 `APPROVED` 和已入场的 `ACTIVE`。入场前已付续费计入首次入场期限；入场后余额扣款或渠道回调成功时延长到期日，幂等重放和重复回调不重复延长。日期按 UTC 截月底加月，1 月 31 日续 1 个月在闰年落到 2 月 29 日。

当前工作区已有上述路由和小程序选择/确认代码；本次文档同步已在新建临时库完成静态停放专项合同测试，但未完成 HBuilderX、微信开发者工具、真机或真实支付验收，不将源码存在视为全链路已验收。

## 员工账号与管理端登录边界（2026-09-27）

用户小程序不承担内部员工注册或岗位申请，个人中心不提供“员工账号申请”，也不调用 `/v1/users/staff-applications`。内部账号仅由 PC 管理端通过邀请创建并绑定角色；移动管理端只提供已创建账号的登录和业务操作，不提供自助注册或申请审核。

## 2026-05-08 DDR-21 后端契约收口说明

本节为当前评价上传、特惠套餐优惠券和地图逆地理编码代理的事实源；若文档与当前实现冲突，以本节和当前代码为准。

### 评价图片上传

修改评价时 PUT /api/v1/ratings/:id 必须把详情的 updatedAt 原样作为 expectedUpdatedAt 传入。未换图时省略 images 和 imageAssetIds，换图时同步提交两者。版本冲突返回 409，请重新打开评价后再修改。

- `GET /api/v1/vehicles/:id/ratings` 支持 `page` 和 `pageSize`，返回 `list`、`total`、`averageRating` 和分页字段，只统计对应车辆的已发布评价，条目与车辆详情使用相同公开字段。
- 租赁订单列表和详情返回 `hasRated` 与可空 `ratingId`。个人评价列表支持 `HIDDEN` 筛选，评价详情返回 `imageAssetIds` 供编辑保留图片。

- `POST /api/v1/ratings/upload-image`
- 请求方式：`multipart/form-data`，字段名 `file`，必须携带 `Authorization: Bearer <token>`。
- 后端实现：`backend/src/routes/v1/ratings.ts`，复用 `persistMultipartUpload(..., 'ratings')`。
- 响应：`{ code: 0, message: "success", data: { url, thumbnail } }`，资源路径位于 `/uploads/ratings/`。

### 特惠套餐优惠券抵扣

- `GET /api/v1/special-offers` 按 `cityId` 筛选取车城市，综合排序依次按运营排序、创建时间、编号。列表和详情的 `packagePrice` 是特惠套餐售价，`originalPrice` 是可取车日期区间内的普通租赁日均价乘以固定租期，均以元计。两者差额为正时展示优惠金额。选择取还车方案后的报价另返回该方案的 `ordinaryReferencePrice`。整包租金只计一次。
- `GET /api/v1/special-offers/:id/availability` 接收 `pickupDate`、`pickupTime`、`returnStoreId`。`remainingQuota` 为活动余量，`returnOptions` 为候选门店的排期结果。`sold_out`、`pickup_closed`、`return_closed` 分别代表满额、取车店或还车店不营业。单日冲突可换时间。

- 特惠详情返回 `returnStores` 候选门店列表。`POST /api/v1/special-offers/calculate-price` 与 `POST /api/v1/special-offers/orders` 均提交选中的 `returnStoreId`。建单提交已展示的 `quoteVersion`，以响应 `orderId`、`orderNo` 和 `amount.totalAmount` 进入收银台。支付截止以订单 `paymentDeadline` 为准。提交的 `remarks` 按普通备注保存。
- 报价和建单支持 `couponCode`，订单请求可选传入 `channelCode`，用于冻结分销渠道归因。
- 创建特惠订单前读取 `GET /api/v1/rules/rental?productType=special-offer`，用户同意后传入当前 `rentalNoticeVersion` 和 `rentalNoticeAccepted: true`。须知不可用或版本变化时，下单返回 `409`；成功时订单记录同意版本、时间及用户。
- `couponCode` 当前按后端 `Coupon.id` 处理，仅允许用户已领取、未使用、未过期且 `applicableProducts` 包含 `special-offer` 的优惠券。
- 金额边界：数据库仍保存“分”；小程序接口仍返回“元”。`orders` 落库时 `totalAmount` 为优惠前金额，`actualAmount` 为优惠后应付金额，`couponId` 记录实际使用券。
- 金额响应新增 `originalAmount`，并在使用优惠券时返回 `coupon: { id, name, amount }`。

### 地图逆地理编码代理

- `GET /api/v1/location/reverse-geocode?latitude=<number>&longitude=<number>`
- `GET /api/v1/location/geocode?address=<string>&city=<string?>`
- 小程序默认通过 `VITE_MAP_REVERSE_GEOCODE_PROXY_URL=/v1/location/reverse-geocode` 访问后端代理，不再把腾讯 WebService Key 暴露给客户端。
- PC 管理端新增门店时通过 `location/geocode` 按门店地址生成经纬度；前端只接收后端代理返回的 `result.location.lat/lng`。
- 地图 Key 由 PC「系统配置 → 地图服务」录入同一 Key 池；没有可用 Key 时后端返回 `503`。首页取车城市识别和异常上报地址解析都使用后端代理。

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
- 首页 Banner 与公告仅通过 `GET /api/v1/content/pages/home` 的 `banner`、`notice` blocks 读取，不保留旧兼容接口。
- 小程序仍保留本地静态兜底资源，避免后台未发布、配置不完整或图片为空时页面留白。

### 当前真实联调状态

- 首页 Banner/公告、优惠券商城轮播、会员视觉图、社区业务入口卡、托管公告与空状态、推广海报模板已切到真实 backend 页面装修配置。
- 自动化证据：
  - `miniprogram/tests/unit/content.test.ts`
  - `miniprogram/tests/unit/source-hygiene.test.ts`
  - `admin-console/tests/content.api.spec.ts`
  - `backend/tests/admin-content-operations.contract.test.ts`

## 2026-05-29 驾驶资格下单闸门说明

本节为用户侧创建订单/预订的风险拦截事实源；若与较早章节冲突，以本节和当前代码为准。


- `POST /api/v1/orders`
- `POST /api/v1/special-offers/orders` 必传 `attemptId`，16 至 64 位小写字母、数字或连字符。每次从套餐详情进入确认页生成独立的 `bookingSession`，登录跳转保留该参数。首次提交前按账户、套餐与会话保存尝试编号，结果未知时沿用该编号。再次打开同一套餐独立预订时使用新编号。
- `GET /api/v1/special-offers/orders/attempts/:attemptId` 只查本人提交，返回 `orderId` 或 null。
- 同套餐重试命中本人原单时返回 `orderId` 和 `recovered: true`。结果未决时，查空或普通 409 均保留原尝试编号并重新查验。
- 若重试收到租车须知版本更新的 409 且查不到原单，确认页刷新须知、清除同意。重新确认后使用新须知版本与原尝试编号提交。
- 特惠可用性与报价成功响应包含 `vehicleId`。报价可携带 `expectedVehicleId`，车辆变化时返回 409 和 `data.reason=vehicle_changed`，确认页须重取车辆和费用并重新确认条款。
- `POST /api/v1/campsites/bookings`
- `POST /api/v1/tours/bookings`

### 当前规则

- 拦截必须发生在订单/预订落库、车辆锁创建、优惠券消耗和名额占用之前。
- `watch`、`restricted` 当前只作为运营观察/限制标记，不自动改变订单状态。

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

- 用户导出不输出身份证、驾驶证号、驾驶证图片或银行卡等敏感原文。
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

- `insurancePlanId`：保险费用目录 ID，可选；必须对应当前生效的 `rental_insurance` 目录
- `insurancePlanName`：保险方案展示名称，可选；服务端以费用目录名称为准，客户端名称不会覆盖目录事实
- `additionalServices[]`：附加服务明细，可选，最多 10 条
- `additionalServices[].id`：附加服务 ID，必填
- `additionalServices[].name`：附加服务名称，可选，仅用于端侧展示；服务端以费用目录名称为准
- `additionalServices[].quantity`：数量，默认 1
- `additionalServices[].perDay`：是否按租赁天数计费
- `additionalServices[].unit`：端侧单位，可选；`天` 会被后端按按天计费处理
- 取还车日期可以继续作为页面表单状态保存，但提交价格试算和订单时必须转换为 `pickupTime`、`returnTime`，后端不再接受单独的 `pickupDate`、`returnDate` 价格试算参数。
- 订单创建联系人统一使用 `contactInfo: { name, phone, idCard?, ocrToken }`；不再提交扁平联系人参数。订单详情中的联系人字段是已冻结的订单快照，继续返回。
- 标准租赁订单详情联系人字段统一为 `contactName`、`contactPhone`，不再返回或读取 `pickupContactName`、`pickupContactPhone`。
- `additionalServices[].price`：历史客户端字段，服务端不作为价格事实；实际单价由 `value_fee` 中当前生效的 `rental_service` 目录决定
- 附加服务目录停用、过期或不存在时，试算和创建均拒绝；服务端会重新计算单价、总价、保险费、服务费和订单总额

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
- 当前接口只表示需求提交、运营审核和合同/发票/授信/对公结算准备度，不代表真实合同签署、发票开具、授信审批、银行到账、对公结算或电子签章已完成。

### 当前验证

- `backend/tests/enterprise-bookings.contract.test.ts`
- `miniprogram/tests/unit/enterprise.test.ts`
- `npm --prefix miniprogram run test:ui`

## 2026-04-17 P1 现行契约覆盖说明

若与当前实现冲突，请优先以本节为准。

### 首页内容位

- 当前首页页面装修主读取接口为 `GET /api/v1/content/pages/home`
- 小程序首页通过 `@/api/content` 统一读取轮播和公告；旧 `miniprogram` Banner/公告路由已删除。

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
- `POST /api/v1/community/posts/{id}/comments/{commentId}/like`
- `POST /api/v1/community/posts/{id}/comments/{commentId}/unlike`
- `GET /api/v1/community/users/{id}/profile`
- `POST /api/v1/community/users/{id}/follow`
- `POST /api/v1/community/users/{id}/unfollow`
- 社区图片先 POST `/api/v1/media-upload-sessions`，传 `domain=community`、`purpose=gallery`、`visibility=private`，再 POST `/api/v1/media-upload-sessions/{sessionId}/assets` 上传 `file`。

`likeComment(postId, commentId)`、`unlikeComment(postId, commentId)` 使用目标顶评或二级回复自身 ID，登录后发送，无需请求体。重复请求返回当前 `{ isLiked, likeCount }`，仅按服务端成功结果更新该项。游客列表两层 `isLiked` 均为 `false`。写入未登录返回 401，目标不可见或跨帖返回 404。创建回复的 `replyToId` 只能是本帖已发布顶评 ID，跨帖或回复二级返回 400。换号重载，忽略旧会话、旧页面和已被新操作取代的列表响应，失败保留原状态。

### P1 Support 链路

- `GET /api/v1/rules/rental?productType=vehicle|special-offer`
- `GET /api/v1/contacts`
- `GET /api/v1/contacts/{id}`
- `POST /api/v1/contacts`
- `PUT /api/v1/contacts/{id}`
- `DELETE /api/v1/contacts/{id}`
- `GET /api/v1/stores/{id}` 现行返回已包含 `openingDate`
- 公开门店列表和详情实时返回 `vehicleCount`、`reviewCount` 和 `rating`。车辆库存排除退役资产，评价统计只计这些车辆的已发布车辆评价。均分保留一位小数，无评价时为 `0`。
- 订单确认页租车须知已改为真实接口读取。
- 常用联系人页与编辑页已改为真实接口读写。
- 通用联系人供营地等预订使用，不保存驾驶证资料；租赁订单不再使用常用联系人。
- PC 管理端现已提供 `/content/rental-rules` 作为最小规则配置入口。

### 历史冲突收口

- 用户主页现行路径是 `GET /api/v1/community/users/{id}/profile`，旧路径 `GET /api/v1/community/users/{id}` 作废。
- 帖子、评论、回复创建要求绑定同一微信小程序 AppID 的 openid，缺失返回 403 并提示绑定。内容与本版检测任务在同一事务入库，初始状态为 PENDING。只有当前版本文本与逐图检测全部通过、媒体 ready 且上级可见才自动公开。受理、配置缺失、关闭、异常、复核、超时、撤下及历史未检内容均不公开。
- 社区正文仍支持 5000 字。服务端按标题、正文纯文本、地点、各标签和关联商品的顺序用换行拼接非空内容，每段最多 2500 个 UTF-16 代码单元，保留分隔符且不拆分代理对。当前版本所有文本段与每张图片均通过且媒体就绪后才能公开。任一段拒绝、复核、异常或超时均停止放行。
- 带图发帖提交 `uploadSessionId` 和有序的 `imageAssetIds`，禁止提交 `images` 或外部地址。服务端校验归属并派生私有对象，响应 `images` 为 `/v1/community/images/{postId}/{version}/{assetId}` 路径。客户端拼接 API 基址，私有预览携带登录凭据，公开读取仍逐次校验状态，禁止缓存。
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

## 众筹契约（已下线，2026-12-04）

- 众筹业务已整体下线：`/api/v1/crowdfunding/*` 与 `/api/admin/v1/crowdfunding/*` 一律返回 404，小程序 12 个众筹页面与导航入口已移除。
- 历史路径与字段约束仅作演进留档，不再作为现行契约；不得据此恢复入口或新增实现。
- `miniprogram/tests/contract/p2-crowdfunding-contract.test.mjs` 保留作为"入口不可访问"的回归证据。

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
- `miniprogram/scripts/run-contract-tests.mjs` 在各组真实契约测试前调用后端 seed；应从仓库根目录通过 `npm.cmd run test:isolated-http` 执行，由编排器注入本次 `daodao_test_run_*` 连接和独立后端地址，并在写入前核对 `/ready/identity`。不得将固定测试库或开发库写入 `TEST_DATABASE_URL`，也不得以开发后端作为契约测试目标。纯单元测试无需创建数据库。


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
- `mobile-admin/tests/unit/hosting-logic.test.mjs`、`mobile-admin/tests/unit/hosting-page-logic.test.mjs` 覆盖 `hosting_verify` 可见、展示和提交逻辑；现行 `mobile-admin/scripts/real-api-smoke.mjs` 只在临时库编排器中验证后端就绪与数据库身份，不覆盖现场完成回传。HBuilderX/真机业务流仍需单独验收。

---

## DDR-19 众筹份额交易 / 收益提现 / 自用预约契约（已下线，2026-12-04）

- 该节历史契约已整体失效。众筹后端路由与小程序页面均已移除，`/api/v1/crowdfunding/*` 返回 404。
- 接口路径与字段仅作演进留档，不作为现行契约；不得据此恢复入口或新增实现。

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
- `blocks[]` 字段：`id`、`type`、`title`、`sort`、`enabled`、`config`。当前管理端允许的类型为 `banner`、`notice`、`visual_hero`、`feature_card`、`empty_state`、`poster_template`、`vehicle_recommendation`、`activity_entry`、`campsite_recommendation`、`article_list`、`customer_service`；小程序当前六个页面实际读取的类型和页面映射以上文“2026-05-18 DDR-22 页面装修统一配置说明”为准，允许配置不等于已有页面消费。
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

小程序在线支付创建请求按现行契约携带 `authCode` 供后端交换付款人身份；余额支付不需要该值。渠道回调、幂等和缺失能力属于后端契约，见[跨端契约现状](../../docs/contract-sync.md#正式小程序支付接入2026-09-17)；商户配置与真机验收见[正式支付准备清单](../../docs/小程序正式支付准备清单.md)。代码接入不等于真实商户联调完成。

# 2026-09-26 旅游费用目录契约

旅游详情接口的 `data.fees` 为可选费用目录数组，单项至少包含 `id`、`code`、`feeType`、`name`、`pricingUnit`、`price`（元）、`status`；仅 `active` 且处于生效期的保险费和附加服务费可用于下单。小程序提交的附加服务名称或价格不是价格事实源，后端会按费用目录重新解析并冻结费用快照。旧旅游数据没有费用目录时继续按兼容规则计算固定保险/服务费。

# 2026-09-28 统一增值费用中心边界

PC 管理端客户增值费用统一由 `ValueFee` 目录维护，包含租车保险/服务费/异地还车费及营地、旅游附加服务。小程序端继续读取后端返回的费用目录和订单冻结快照，不维护费用价格；优惠券、分润规则、售后成本、静态停放套餐、会员套餐不并入该目录。

2026-10-22：普通租赁附加服务及普通/特惠保险支持按日收费封顶，`maxDays=null` 表示不封顶，正整数表示最多收费天数；50 元/日、5 日封顶，超过 5 日仍为 250 元。以服务端报价和新订单冻结金额为准，不能用客户端固定日价乘全部天数覆盖报价。旧订单不追溯修改，续租不新增保险或附加服务收费项。

# 2026-09-30 合作服务统一工单字段续增

合作方服务目录接口只返回当前合作方拥有、有效期内且客户可见的服务项目。合作预约历史输入 `pickup`/`return` 仅作为兼容值，服务端保存的统一服务编码为 `handover`；新客户端应直接提交 `handover`。

合作服务列表响应增加 `workOrderId`、`workOrderNo`、`workOrderStatus`、`workOrderServiceCode` 和验收摘要字段。小程序只展示服务进度和是否完成验收，不返回执行应付、供应商底价、分润或结算审核字段。

# 合作方报价审核与服务预约

- `GET /api/v1/cooperation/my-service-quotes`：读取当前合作方报价及平台审核状态。
- `POST /api/v1/cooperation/my-service-quotes`：提交服务编码、适用门店、报价金额和计价单位，初始状态为 `pending_review`。
- `GET /api/v1/cooperation/my-services`：返回已审核报价选项；不再返回历史合作收费规则作为新订单依据。
- 原 `POST /api/v1/cooperation/my-services` 已移除。合作商服务申请使用电脑端或移动管理端的合作商自助入口。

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

## 2026-12-24 · v2026.12.24-mall-progress.2 · 取消后重约与卖车图片回执

- `POST /api/v1/mall/me/viewing-appointments/:id/cancel` 的 `data.id`、`listingId`、`slotId` 须与本人记录一致且 `status` 为 `cancelled`，才通知原详情刷新余量。已知预约编号匹配时释放旧键，返回详情后须手动重选。失败、迟到、切号或其他预约不释放已知键。
- 创建结果未知时，取消通知只提供核对依据。用户手动重选并确认后先用原键提交，回执须有有效编号、匹配的车源与时段，且状态为 `requested` 或 `confirmed` 才能提示预约成功。若原键重放 `cancelled`，仅在编号、车源、时段与取消证据完全匹配且页面和会话仍有效时，追加一次新键提交。新键结果不明时保留新键。错配、无效或已取消的回执均不能作为成功凭据。
- `POST /api/v1/mall/sell-applications/:id/images` 使用 `multipart/form-data` 的 `file` 字段。小程序按每个图片位置生成独立的 `Idempotency-Key` 请求头，重传沿用原值。键为 8 至 100 个英文字母、数字、下划线或连字符，区分大小写。单图限 10 MiB，支持 JPEG、PNG、WebP，每份申请最多 20 张。
- 仅本人可上传。成功响应 `data` 含 `applicationId` 和 `assetId`。同一申请同键同内容返回原编号，即使已满 20 张也能重放。同键异图返回 409，键格式错误或新增图片超限返回 400，申请不存在或非本人返回 404。响应丢失、申请编号不符或资产编号无效时不前移上传队列，用户可在原页面按原键重试。旧客户端不带键时仍逐次新增，不提供去重保证。

## 2026-12-24 · v2026.12.24-mall-progress · 商城本人进度

商城首页暂时隐藏房车配件和维修保养，保留配置及操作。商城首页「我的咨询进度」和提交后的进度入口共用 `/pages/mall-sub/progress`。以下 GET 均须登录，服务端按认证账号查询，成功时 `data` 为数组。

| 路径 | 每项返回字段 | 排序 |
| --- | --- | --- |
| `/api/v1/mall/me/leads` | `id`、`listingId`、`message`、`status`、`createdAt`、`updatedAt` | 创建时间倒序 |
| `/api/v1/mall/me/viewing-appointments` | `id`、`slotId`、`leadId`、`listingId`、`storeId`、`startsAt`、`endsAt`、`status`、`createdAt`、`updatedAt` | 看车开始时间倒序 |
| `/api/v1/mall/me/sell-applications` | 仅 `id`、`status`、`createdAt` | 创建时间倒序 |

- 页面只保留编号、中文状态、北京时间和是否可取消。咨询及卖车取创建时间，预约取开始时间。未知状态显示「处理中」。本人预约仅 `requested`、`confirmed` 可确认取消，调用 `POST /api/v1/mall/me/viewing-appointments/:id/cancel` 后刷新。已取消可重复请求，非本人或不存在返回 404，其他不可取消状态返回 409。
- 详情咨询提交 `listingId`，预约提交 `listingId`、`slotId`、`idempotencyKey` 和 `contact: { source: 'miniprogram' }`。成功响应的 `data` 必须是对象，且 `id` 为非空、不含空白字符的字符串。截断、空值或无效编号均提示先查本人进度。同一详情实例和会话中，未知结果的同车咨询不再发送，预约同车同时段重试复用原键。
- 卖车提交仍传 `brandModelText`、`contact.phone`、`vehicleInfo.description`，创建响应仍为原申请对象。收到申请编号后按顺序上传最多 20 张图片。图片缺少 `assetId` 或上传失败时保留原申请，从失败图片继续上传剩余图片，不重复创建。创建结果未知时先查进度。

> 商城后台寄售授权凭证必须引用按委托隔离的受控私有 FileAsset；公开 API 不返回凭证地址。

## 2026-10-03 租赁订单支付与库存确认

- 订单详情返回 `inventoryDecisionStatus`、`inventoryDecisionReason`、`paymentDeadline`、`pricingVersion`；库存确认表示车辆库存接受/拒绝，与用户是否支付无关。
- `pending` 和 `confirmed` 订单均可发起支付；取消订单不可支付。改价后客户端必须重新读取订单详情和最新 `pricingVersion`。
- 订单金额只展示 `actualAmount` 应付租金，押金和违章押金单独展示为预授权/保证金，不计入应付。
- 订单详情的支付汇总以 `paymentReconciliation` 为准，展示净收款、待补款和待退款；历史支付金额不会被覆盖。

# 2026-10-07 OSS 媒体资产引用

- 社区图片上传返回 `assetId`，删除的草稿图片不得提交。
- 媒体状态 `pending`、`ready`、`failed` 分别表示归档中、就绪、失败。仅 `PUBLISHED` 且 `checkStatus=PASSED` 的就绪帖子可以公开展示。
- 卖车申请图片上传响应为 `{ applicationId, assetId }`，读取通过本人或授权后台的受保护媒体接口，不能把私有对象 URL 写入业务字段。
- 历史媒体不迁移、不兼容；本条只约束新上传。

# 2026-10-07 媒体读取与失败边界补充

- 新上传媒体先返回受控 `assetId`，公共媒体由业务读模型返回公开展示地址；证件、付款凭证、履约和售后媒体只能通过带登录态的业务读取接口访问，不把私有 OSS URL 写入小程序业务字段。
- OSS 不可用时上传接口返回 503，不生成正式本地媒体；上传会话过期且未绑定时由后台清理，客户端不得自行拼接对象路径或调用通用绑定接口。

# 托管旧车私有媒体（2026-10-08）

`POST /api/v1/hosting/old-car/apply` 不再接收驾驶证或车辆照片 URL。小程序先为驾驶证创建 `driver-license` 私有草稿上传会话、为车辆照片创建 `gallery` 私有草稿上传会话，再提交 `licenseAssetId`、`photoAssetIds` 及两个会话 ID。后端校验当前账号、会话用途/状态、私有 OSS 存储和资产数量，并在申请事务中迁移稳定 key、写入 `FileAssetReference`。

申请刷新和预览只保存资产 ID，通过带登录态的 `/api/v1/media-assets/:id/content` 获取内容；不把永久公开 URL 写入托管申请。旧 `licenseImage/photos`、旧本地文件和旧对象不迁移、不兼容。真实 OSS 桶、微信开发者工具和真机读取仍需独立验收。

# 2026-11-01 独立 Next 迁移通道退役

按用户选择删除独立 Next 后端、PC 管理端及小程序专属适配。小程序统一使用 `VITE_API_BASE_URL` 和现有四端接口，不再配置 `VITE_NEXT_API_BASE_URL`，不再按编号、费用字段或请求完整度切换独立后端。租赁、营地、旅游、托管及静态停放等现有业务能力以当前后端契约为准；本批不因此新增支付或业务能力，也不删除数据库。

原 2026-10-19 迁移通道、续费意向及若依响应适配的历史证据见 [Next 模块历史记录](../../docs/modules/platform-next/CHANGELOG.md)，不作为现行操作说明。

## 异常补款支付与核验

- `GET /api/v1/orders/:id/incident-top-ups`：仅订单本人可读。每项返回 `pendingPaymentNo`（暂无待核验支付时为 `null`）；存在待核验单时不可改用余额重复付款。
- `POST /api/v1/orders/incident-top-ups/:id/pay-online`：`:id` 为补款单 ID。提交 `provider`（`wechat` 或 `alipay`）和 `authCode`；返回 `paymentNo`、`provider`、`amount`（元）和 `paymentParams`。在线渠道不提交平台支付密码。
- `GET /api/v1/orders/incident-top-ups/:id/payment-status`：仅补款单本人可查；服务端核验既有在线支付，返回补款单 `status`。仅 `paid` 表示补款已确认，客户端支付窗口的回调不代表到账。
- `POST /api/v1/orders/incident-top-ups/:id/pay-wallet`：仅无待核验在线付款且尚未到期时可用，提交六位 `paymentPassword`。

### 旅游订单退款记录（2026-11-26）

`GET /api/v1/tours/bookings/:orderNo` 限订单本人读取。`refunds` 按创建时间倒序，每项提供 `refundNo`、`amount`（元）、`status`、`statusText`、`reason` 和 `reviewRemark`。详情展示原始订单状态和每笔退款进度；部分退款可以有多条。`processing` 表示渠道处理中，`succeeded` 表示退款已成功，`needs_review` 表示待财务核查。

### 营地预订退款记录（2026-11-26）

客户通过 `GET /api/v1/campsites/bookings/:orderNo` 查询本人订单。`refunds` 按申请时间倒序提供退款号、金额（元）、状态及中文状态说明。部分退款保留原预订履约状态。支付状态查询不向客户端返回钱包支出凭证或资金批次编号。

## 2026-12-04 增值费用说明

租车与特惠费用选项（`GET /v1/value-fees/options`）及静态停放增值服务（`GET /v1/hosting/static-parking/addons`）的说明由 `description` 纯文字和可选的 `descriptionContent`（`daodaorv.rich-content` v1）组成。说明仅用于展示。选中项目仍按原有的费用标识及版本提交。

小程序在有可显示说明的费用旁提供信息图标。点击后按文档顺序显示文字、图片与视频，图片支持预览，视频由用户手动播放。纯文字费用保留原说明；空说明隐藏图标。营地和旅游预订沿用各自的费用选项来源，查看说明不会改变保险或服务选择。

## 车辆验收 V2 · 2026-12-05

客户通过本人身份查询 `GET /api/v1/vehicle-intakes` 获取关联的入场签署任务。租赁还车手工收费须先完成管理端审核，客户仅在费用进入待确认状态后办理确认。

车辆验收详情的 `content.custodyContact`（车辆保管人）和 `content.followupContact`（整改跟进人）用于展示附问题入场接收的责任约定，历史版本可能无值。客户入场详情不返回内部门店库位。签署后重新读取本人列表及对应任务版本。

## v2026.12.06-handover-review · 2026-12-06

客户验收页从冻结单的 `content.inventory[].state` 读取实物状态，与对应交车基准对照。`fees` 为本版本费用依据，仅将 `pending_confirmation` 纳入冻结时待客户确认合计。

## 2026-12-09 托管租赁推广收益

本人分享的托管租赁订单采用统一可分配金额方案时，收益明细返回 `distributableBasisCents`（分）和 `shareBasisPoints`（万分比），与原分润金额、累计退款冲减、净应付一并展示。历史方案可以缺少这两个字段。订单分享奖励取创建订单时的营销规则快照，首单邀请奖励沿用独立事件。

## 本人协议确认（2026-12-22）

通过 api/consents.ts 的 getPublishedAgreements() 匿名读取 GET /api/v1/agreements/published，返回 consentRecordingEnabled（布尔值）和 documents，仅前者为 true 时调用本人接口。documents 每项含 businessType、title、version、pdfPath。路径相对 /api，未发布版本和路径为空。阅读 PDF 不产生确认。

登录后 getMyConsents() 查询 GET /api/v1/agreements/me，confirmMyConsent({businessType, version, confirmed: true}) 向同路径 POST。user_agreement 和 privacy_policy 分别主动选择、分别提交。同版幂等，失败重查，版本变化重新选择，换号清空。两者返回 documents 和 records。状态 unpublished、required、confirmed、updated、reconfirm 分别表示未发布、首次待确认、当前版已确认、普通更新提示、重大更新待重确认。本人接口仅在已核验并加载草案的一次性隔离测试库显式启用。普通开发默认关闭，生产强制关闭，关闭时已登录请求返回 503，公共浏览保留。完整字段及错误见《跨端契约同步》本人协议确认章节。
