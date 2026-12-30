## 2026-12-30 · 事项 294 媒体库对象存储连接测试

`POST /api/admin/v1/media-library/oss/test-connection` 与 `POST /api/ops/v1/media-library/oss/test-connection` 均要求在用总部员工在平台范围具备 `system.settings.manage`。无需装修权限。仅有 `content.page_decoration.manage` 或处于门店范围的员工返回 HTTP 403，记录一条 `system.permission.denied`，含操作人、动作码、方法和去查询串路径。顾客返回 403（请使用员工账号），未登录返回 401。其他媒体库操作与选择器权限不变。

请求无需参数。仅使用服务端已保存的配置，请求体和查询串不能覆盖。两端均使用 `{ code: number, message: string, data: { ok: boolean, code: string, traceId: string } | null }`。鉴权拒绝时 `data` 为 `null`。连接结果的追踪号由服务端生成，关联仅含结果和追踪号的日志。不得回传配置、密钥标识或上游错误。以下依次为 HTTP 200、403、409、502 示例。

```json
{"code":0,"message":"连接成功","data":{"ok":true,"code":"OSS_CONNECTED","traceId":"dCRPXTzCunC4C8jtKsJ1e"}}
{"code":403,"message":"没有系统设置管理权限","data":null}
{"code":409,"message":"存储配置不可用，请检查系统设置","data":{"ok":false,"code":"OSS_NOT_CONFIGURED","traceId":"epnPqyI7WAmrZQZW67JrK"}}
{"code":502,"message":"连接失败，请稍后重试","data":{"ok":false,"code":"OSS_CONNECTION_FAILED","traceId":"bAJUMmRpfza-O03c1EqRf"}}
```

配置读取、客户端初始化或连接异常统一返回 502。两端应按状态显示固定中文提示，移除 `connected`、`bucket`、`endpoint` 的读取。不要将该权限扩大到其他媒体操作。

## 2026-12-29 · 事项 281 管理端附件、还车审核与入场来源范围

以下相对路径同时适用于 `/api/admin/v1` 和 `/api/ops/v1`。缺少对应动作权的有效员工请求返回 403，并写一条 `system.permission.denied`，记录操作人、动作码、请求方法及不含查询串的路径。

- POST `orders/incidents/resolutions/:id/assets/upload` 仅允许总部工作区具备 `orders.aftersale.resolutions.manage` 的总部员工上传私有方案附件。异常单自身的证据上传不变。
- POST `orders/:id/return-charges/:chargeId/review` 要求 `orders.aftersale.expenses.review`。总部或当前还车门店的独立审核人可提交 `approve` 和 `reason`。异店返回 404，多角色本人仍返回 403，非待审返回 409。门店须显式获权，不给经理默认补权，售后费用凭证审核仍限总部。
- GET `vehicles/intake-source-owners` 要求 `vehicles.manage`，复用 `type/keyword/page`。总部全局查询，门店仅查当前店车辆的有效、未终止托管绑定及明确绑定该店的启用合作方。托管须完整手机号匹配在用客户，代理商还须同时具有有效代理及供车角色。返回 `owners: [{ id, label }], hasMore`，托管不返回昵称，合作方仅展示名称首字及编号尾号。范围过滤先于分页。

## 2026-12-29 · 事项 265 钱包充值奖励方案

`/api/admin/v1/finance/wallet-recharge-campaigns` 与 `/api/ops/v1/finance/wallet-recharge-campaigns` 均限平台员工。GET 仍需 `finance.view`，POST 创建草稿和 PATCH `/:id/status` 均需高风险专权 `finance.wallet_campaigns.manage`。仅 `pc_admin` 默认拥有，已保存的角色权限优先，不自动补权。创建、发布、暂停和结束与操作人及前后状态审计同事务提交。重复设置当前状态不重复写入，非法流转返回 409，方案不存在返回 404。

## 2026-12-27 · 事项 189 企业钱包保证金

所有金额均为整数分。所有写请求使用 POST，带 8 至 100 字符 `idempotencyKey`。同一操作人、动作和键重放相同业务参数，返回首次成功快照，异参返回 409。支付密码每次验证且不入事件。超时先用原键原参数重试，再刷新详情。金额或版本变更必须重新确认并换键。建池、门店登记以外的操作必传池 `version`，每次成功变更后递增。未明确允许的操作默认关闭。

- 本人和 PC 主单详情沿用 `GET /api/v1/enterprise-master-orders/:id` 和 `/api/admin/v1/enterprise-master-orders/:id`。`guaranteeLedgers[]` 返回 `id、guaranteeNo、guaranteeType、amount、version、status、paidAmount、deductedAmount、releasedAmount、remainingAmount、manualReview、authorizationId、authorizationStatus、allowedActions、settlementBlockers、reviewBlockedReason`。旧记录 `manualReview=true`，余额为 null，无操作权限，不依据 `frozenAmount` 推算可退。新池状态 `pending、held、partially_deducted、settled`。操作和阻断原因均为字符串数组，复核提示可空。授权状态可空或 `authorized、pending_review、revoked、rejected、used、expired`。写响应为操作快照，操作资格以刷新详情为准。
- 本人 `/api/v1/enterprise-guarantees/:id/` 下 `pay-wallet、authorize` 传 `confirmedAmount、paymentPassword`，`revoke` 传 `authorizationId`。本人直接付款无复核门槛。代付授权只限该账号、主单、池、版本和金额，可撤销、一次使用。本人付款同步作废有效授权。待复核时未关闭主单的本人仍可撤销或自付，复核、撤销、自付竞争同一版本，仅首次成功，后续异键请求返回 409。
- PC 详情 `canCreateGuarantees` 为真才可向 `/api/admin/v1/enterprise-master-orders/:id/guarantees` 提交 `vehicleAmount、trafficAmount`，非负且合计为正，零金额不建池。已有任何池禁止重建。`/api/admin/v1/enterprise-guarantees/:id/` 下 `pay-wallet` 和 `review` 均传 `authorizationId、confirmedAmount`，复核另传 `approved`。超过 150000 分先进入 `pending_review`，不扣款。经办人无 `review` 动作，同人提交返回 403。异人通过后复验并扣款。`deduct` 传 `subOrderId、amount、reason`，`settle` 仅传版本和请求键。总部权限依次为 `enterprise.guarantees.create、pay、review、deduct、settle`（均使用同一前缀）。具有扣罚或结清权限的 PC 人员可从详情 `guaranteeManualCases[]` 查看人工事件。在管池 `allowedActions` 以 `deduct` 允许扣罚或超池上报，已结清的新池仅向有扣罚权限者提供 `report`，仍走 `deduct` 接口。超池及结清后迟报记录人工事件，HTTP 200 返回 `data.manualReview=true` 及 `data.message`，不变更资金或版本。原按子单跨池扣罚和企业保证金在线建单不开放。
- 门店 `GET /api/ops/v1/enterprise-master-orders/:id` 的 `subOrders[]` 返回 `canRecordGuaranteeEvidence`、`evidenceTypes` 和 `actualReturnedAt`，缺省按 false、空数组和 null 处理。仅还车门店具有 `ops.fulfillment.update` 的员工可对本店已履约子单向 `/api/ops/v1/enterprise-sub-orders/:id/guarantee-evidence` 传 `guaranteeType`（vehicle 或 traffic）、`recordNo、checkedAt、disputesClosed` 和首次登记必填的 `returnedAt`。时间采用含时区的 ISO 格式。`evidenceTypes` 仅含已交未结清的新池，已打开页面在结清后补交仅记录人工事件，返回 `data.manualReview=true` 及 `data.message`。实际还车时间一经登记不可改写。登记和结清均校验还车不得早于子单及关联订单创建、取车任务完成、平台交车完成和进入用车中的最晚可信时间。相同子单同类凭证的 `checkedAt` 必须严格递增，异键倒序或等时返回 409，同键同参仍返回原快照。车辆填验车记录号，违章填实际还车满 30 日后的官方交管终查记录号，门店留存原件。未结案阻断对应池，缺证禁止放款。

## 2026-12-27 · 事项 186 S5 · PC 登录、配置存储与提现出金

- PC 在同站点部署，前后端可使用不同端口。将前端完整来源加入 `CORS_ALLOWED_ORIGINS`，开发环境未配置时允许 http://127.0.0.1:5183 和 http://localhost:5183。浏览器和 API 应使用同一主机名，避免混用 localhost 与 127.0.0.1。生产使用 HTTPS。
- PC 对 `POST /api/v1/auth/login`、`POST /api/v1/auth/refresh-token`、`POST /api/v1/auth/pc-logout` 使用 `credentials: include` 和 `X-PC-Session: 1`，后端校验 Origin。登录及刷新响应不含 refreshToken。刷新凭据随 pc_refresh Cookie 轮换，限定 /api/v1/auth、HttpOnly、SameSite=Strict，生产加 Secure。退出撤销 Cookie 对应会话并过期 Cookie。PC 清理旧存储，访问令牌与资料仅存在内存，旧用户需重新登录。
- 启动恢复额外发送 `X-PC-Restore: 1`，无 Cookie 时返回成功且 data 为 null。已登录请求续期时用 `X-PC-Account` 绑定原账号，换号或已撤销时返回 401。移动端不传 PC 标记，保持原 JSON 登录、刷新和退出契约。
- SystemConfig 使用独立的 `SYSTEM_CONFIG_KEY`，为 32 字节随机值的标准 Base64 编码。支付收款账号、微信、支付宝、电子合同、OSS 和车联网敏感字段以 AES-256-GCM 分字段保存，版本、类别及字段名参与认证。地图密钥仍属于 MapKey。管理端已有脱敏契约不变。读取拒绝旧明文、错误密钥及损坏密文。一次性转换函数 `migrateSystemConfig` 在事务中校验并转换，重复运行跳过已加密字段，启动时不执行。非隔离环境需另行授权并在切换前完成备份、密钥托管和转换。
- 提现沿用 `wallet.withdrawals.review` 权限。已通过的微信提现单必须由另一名具备该权限的员工提交，无审核人或本人提交返回 403。重复提交返回 409，渠道结果不确定时按原转账号查询。转账占位和 `wallet.withdrawal.transfer` 审计同事务提交，记录审核人、出金人、金额（分）及转账号。

## 2026-12-26 · v2026.12.26-security.1 · 富文本、企业履约与账户操作安全校验

- 富文本 v1 的段落、标题、列表和引用节点只保留基本排版、受限样式和 HTTP、HTTPS 或安全相对链接。媒体继续使用资产节点。费用说明仍拒绝内嵌媒体。已有记录不批量重写。段落内嵌图片和视频会被清除，不自动转成媒体节点。独立媒体节点可直接展示，但在 PC 重新编辑并保存时，段落包裹的媒体可能丢失。
- 移动管理端企业履约列表、详情要求当前门店的 `ops.fulfillment.view`，完成子单要求 `ops.fulfillment.update`。仅有取还车权限的门店运营和客服不再能办理企业履约，工作台入口与角色配置不变。
- 转账凭证上传对非本人订单和无记录统一返回 404。主会话和合作方入口限定 HS256。邀请绑定只允许首次条件写入成功者结算奖励，重复请求仍返回 400。
- 租车、营地和旅游余额支付统一在账户锁内核对活跃冻结余额及资金批次。支付请求字段和成功响应不变。

## 2026-12-24 · v2026.12.24-mall-progress.2 · 取消后重约与卖车图片回执

- 本人取消看车预约后，进度页核对本人列表和取消回执，仅向详情页传递 `id`、`listingId`、`slotId`、`status=cancelled`。已知预约按编号、车源、时段和会话精确释放成功记录。创建回执丢失时只记录取消证据并刷新余量，不凭同车同时段换键。用户手动重选后按原键核实，只有精确重放已确认取消的预约才可在该次操作内追加一次新键请求。预约接口和服务端幂等规则不变。
- 卖车图片上传接受可选 `Idempotency-Key`，详见 `miniprogram/docs/小程序端API.md`。新增 `MallSellImageReceipt`，以申请编号和单图键为联合主键，资产编号唯一，记录服务端按文件字节计算的 SHA-256 摘要。删除申请时级联删除回执，禁止删除仍有回执的资产。无历史回填，本人进度列表字段不变。
- 后端在原申请行锁内核对本人，先核回执再核数量，绑定、私有资产引用和回执在同一事务写入。并发同键只保留一次绑定。事务结果不明时先复核绑定，无法核实则保留资产待查。仅清理本次未绑定的临时资产。未改共享存储清理流程。
- 启用前须先部署迁移与支持单图键的服务端，再启用新客户端。旧端无键请求仍可用。旧服务端无法保证按键去重。跨重启、换设备或页面销毁后的队列恢复不在本版范围内。

## 2026-12-24 · v2026.12.24-mall-progress · 商城本人进度

- 小程序商城复用 `/api/v1/mall/me/` 下的 `leads`、`viewing-appointments`、`sell-applications`。后端按当前认证账号隔离。仅卖车列表改为逐项选择 `id`、`status`、`createdAt`，不再返回电话、车辆资料、图片标识或内部字段。创建响应未收窄。咨询列表仍含自由留言，进度页面不展示留言。各列表字段见 `miniprogram/docs/小程序端API.md` 同版记录。
- 小程序 `utils/request.ts` 对以 `/v1/mall/` 开头的相对路径使用固定操作名。请求日志仅记操作名，响应和失败日志附状态码，无可用状态码时为 0。控制台和错误上报不传请求或响应正文、动态路径、查询参数及原始异常。卖车图片走原生 `uni.uploadFile`，调用方只接收 `assetId` 或统一的「图片上传失败」。此范围不涵盖服务端日志、网络调试工具或非商城请求。
- 咨询和预约需有效回执才提示成功。预约按账号和幂等键校验请求摘要，同键不同内容拒绝。咨询没有新增服务端幂等机制。现有路由与认证方式不变，PC、移动管理端、数据库结构及线下交易规则无改动。依赖卖车列表旧字段的调用方需移除依赖。

## 2026-12-24 · 工单客户银行退款回单

仅电脑管理端，沿用分润开关。平台权限 finance.service_refunds.record 负责录入，finance.service_refunds.verify 负责核验，任一可读。均需显式授予，必须由另一名有核验专权的财务核验，双权也禁止自核（403）。相对路径 /api/admin/v1/finance/service-refund-receipts 下提供下列操作。

- GET ?workOrderNo= 按完整工单号读取已完成工单的已有冲减，返回 workOrderId、workOrderNo、refundId、refundCents 和可空 receipt。回单含 id、bankReference、status、recordedByMe、recordedAt、verifiedAt、pendingRecoveryCents。recordedByMe 由服务端按当前认证账号和录入账号逐笔计算，仅有核验权、待核验且该值为 false 时可核验。空表示未录入，pending 待核验，verified 已核验。
- POST /:workOrderId 以 multipart 同时提交内部退款号 refundId、客户退款总分 refundCents、银行退款流水 bankReference 和 file。仅 JPEG 或 PNG 原图，最大 5 MiB。回单与私有资产一次绑定。GET /:id/content 鉴权读取，不缓存。
- POST /:id/verify 提交 workOrderId、refundId、refundCents、bankReference 确认所见快照。两次写入均返回回单。相同核验重放返回原结果。参数不匹配 400，无专权 403，工单或回单不存在 404，重复录入、核验快照冲突或时序不明 409，暂停并刷新核对。禁止自动重试。
- 分润原批明细 refundId 保留内部号，refundNo 显示银行退款流水，amountCents 是该分录实际冲减分值。按原筛选范围在分页前汇总。人工调整和仅上传均不登记待追偿。

## 2026-12-24 · 销售退款和服务工单冲减

- 销售成功退款有原批银行付款凭证及付款审计时，逐分录、逐退款号仅登记本次正额实际冲减为待追偿。保留已付原批，财务总计按筛选结果在分页前计算，不扣款、不记已追回。
- 工单按不同退款号累计限额，按各方累计应冲金额扣除已冲金额，向下取整，退完可分润基数时补齐尾差。零分冲减仍占用编号和退款额度。人工登记不证明退款成功，不产生追偿。成功依据须为独立渠道成功记录或经财务核验且匹配工单、退款号及金额的银行回单，本次未新增核验入口。
- 两类未付批次变额时保留原批及历史审计，正额退回草稿按净额重新复核，零额转为无需付款，不标已付、不追偿。旧金额复核或旧审批付款返回 409，须刷新核对。

## 2026-12-23 · 分润结算单写入校验

- 平台 `POST /api/admin/v1/commission/settlement-batches/:id/review` 的 JSON 必传 `expectedTotalCents`，取操作人看到的正整数分值 `totalCents`。仅原批仍为草稿且金额相同时原子复核。
- 同路径的 `/pay` 在原流水与凭证字段之外必传 `expectedTotalCents` 和 `expectedReviewedAt`。后者取操作人看到的已审批详情 `reviewedAt` 原始 UTC ISO 字符串，精确到毫秒。锁定分录和批次后核对状态、金额、审批版本，再执行原付款校验。
- 同路径的 `/payment-proofs` 沿用原上传表单，仅已审批正额批次可上传。写资产前锁批核对同一次审批和净额，失效回收本次上传对象，不删除既有凭证。
- 上述快照缺失、失效或不匹配均返回 HTTP 409「结算单状态或金额已变化，请刷新后核对」。客户端保留所见快照，冲突后须刷新并由操作人重新确认，不自动重试。旧写请求直接拒绝，读接口、权限、表结构不变。

## 2026-12-23 · 外付分润时间和未付租赁批次重审

- 新销售收齐、服务工单验收后生成的外付分录，计提、审核、建批、复核及付款失败时 `settledAt` 均为空。批次付款成功后，正额分录的 `settledAt` 与批次 `paidAt` 一致。平台内部核算和既有禁付规则不变。
- 普通及特惠租赁成功退款改变未付批次净额且仍有余额时，原单号和分录关联保留，`totalCents` 按全批净额更新，状态回到 `draft`。当前 `reviewedAt`、`reviewedById` 清空，原复核记录、退款引用及变更前后金额留在审计中。原批须重新复核，复核前付款及成功后重复付款均返回 409。已全退的同批分录不记付款时间或钱包流水。
- 整批净额降至 0 时原批自动关闭为 `no_payment_required`（无需付款），不再属于草稿或待付款。保留原单号、复核审计和退款明细，当前复核人、复核时间、付款时间及付款流水号为空。复核和付款均返回 409，不记已付、不生成追偿。
- 平台 `GET /api/admin/v1/commission/settlement-batches` 和本人 `GET /api/v1/commission/my-settlement-batches` 均按 `status` 精确筛选 `draft`、`approved`、`paid` 或 `no_payment_required`，不传则含全部状态。原路径追加 `/:id` 查询详情。本人仍仅能查已启用绑定范围，列表和详情不返回平台追偿、账户及审计字段。原开关、权限和分页规则不变。
- 重复通知、净额未变化、已付及历史回放均不触发重审。已付银行追偿和钱包冲回规则不变，无历史回填。

## 2026-12-23 · 租赁合作方银行分润待追偿

- 普通、特惠租赁退款成功时，已结分录须匹配原已付批次的主体和身份，并有付款时间、流水、凭证及银行转账付款审计。按分录与退款 ID 去重，取本次正数净冲减额，与退款同事务登记。零额、未付、钱包、计提回放均不登记。无追溯、扣款、核销或已追回入账。
- 平台数据范围、`commission.manage`、分润开关不变。`GET /api/admin/v1/commission/settlement-batches` 沿用 `partyId`、`partyRole`、`status`、`from`、`to`（批次创建日，UTC，含首尾），`page` 默认 1、`pageSize` 默认 50 且最多 100。`total` 为筛选批次数，`pendingRecoveryTotalCents` 为筛选后分页前的待追偿总分数，`items[].pendingRecoveryCents` 为本批待追偿金额。翻至空页仍保留筛选合计。
- 同路径 `GET /:id` 返回 `pendingRecoveryCents` 和按创建时间、ID 倒序的 `pendingRecoveries`。每项含调整 `id`、`allocationId`、`orderId`、`orderNo`（空时展示订单 ID）、`partyId`、`partyRole`、`refundId`、业务退款号 `refundNo`、原付款批次 `settlementBatchId`、登记时间 `createdAt` 和 `amountCents`。金额均为整数分，无记录时金额为 0、明细为 `[]`。原付款金额与状态保留，合计不抵扣原付款额。
- 参数错误 400、未登录 401、无平台权限 403、详情不存在 404、分润关闭 503。个人及合作方查询不新增上述字段。无新增写接口。

## 2026-12-23 · 纯租赁对账与合作摘要

- 分润开关开启时，持 `commission.manage` 且数据范围为平台的人员可访问 `/finance/rental-settlements/reconciliation`。合作关闭时不注册方案、订单分账和默认面板。分润关闭时不注册对账路由，已授权人员直调总表、导出和专用批次详情返回 503。独立取还车服务不依赖此入口。
- `GET /api/admin/v1/commission/rental-reconciliation` 的 `keyword` 查询订单、车辆和可见批次，`subject` 只过滤列表，`total` 在范围与科目过滤后、分页前计算。`page` 默认 1，`pageSize` 默认 50、最大 100。`/export` 按关键词导出全部可见科目。范围由服务端开关和权限确定，不接受客户端扩权。
- 合作关闭时仅展示托管、个人推广、平台、冻结门店快照中同 ID 且 `storeType=direct` 的门店分润，以及订单原费用对照。科目为 `hosting`、`promotion`、`platform`、`store_commission` 和 `excluded_*`。不返回合作分录、服务应收和专属导出列。合作开启时保留原合作分润，取还与停车服务另需统一验收开启。
- `GET /api/admin/v1/commission/rental-reconciliation/batches/:id` 为平台只读详情。整批非空、无合作结算账户，每条分录与批次同一 `user` 收款主体、对应已完成或已结算且有入账标记的租赁订单及其冻结租赁方案。无法证明或混批返回 404。纯租赁列表与导出对该类不可见批次保留原可见分录金额，以订单号代替批次号，`settlementBatchId` 为空，按隐藏批次号不能命中。详情返回批次原金额和完整分录，不重算、不返回合作账户或内部快照。通用批次和账务写入不变。

## 2026-12-21 · 企业主单确认金额

- POST /api/v1/enterprise-master-orders/:id/pay-wallet 提交 paymentPassword（字符串）和 confirmedAmount（正安全整数，分）。POST 同一路径下的 /transfer-proofs 提交 assetIds（1 至 9 个字符串）、confirmedAmount 及可选 remark（字符串）。缺少金额、字符串金额、非正数或小数返回 400。单纯上传图片无需金额。
- 页面应保存顾客确认时的主单 id 和 actualAmount，提交原值。服务端锁定本人主单后比对当前 actualAmount，金额变化返回 HTTP 409，响应为 `{"code":409,"errorCode":"ENTERPRISE_QUOTE_CHANGED","message":"企业主订单报价已变更，请刷新后重新确认金额","data":null}`。不扣款、不建凭证、不改变支付状态。小程序通过请求错误的 raw.errorCode 识别，刷新详情并重新确认，禁止自动使用新价重试。仅绑定总额，同总额调整不触发该错误。
- 钱包封装第三参 confirmedAmount 必填。主单详情在密码弹窗打开前固定主单编号和金额，切换订单则取消本次支付。旧版缺少金额的请求返回 400。支付成功响应的 amount 仍为元。

## 2026-12-21 · 企业主单查询、审核与报价

- 批量凭证送审与媒体删除并发时，任一图片先被删除则整批送审返回 404，不新增凭证或送审审计。送审先提交则删除结果为 blocked。数据库死锁或事务冲突最多尝试三次，仍冲突返回 409，外部文件删除仅在数据库提交后执行。

- 企业主单列表新增 subOrderCount，保留 _count.subOrders。小程序字段转换后使用 subOrderCount。凭证送审先锁主单，再按主键顺序锁定全部图片并核对上传人、同步状态及主单私有路径。媒体删除先锁素材再检查引用，已删除的图片送审返回 404，已送审的图片禁止删除。
- 仅正式送审进入 proof_pending 后，门店主单列表和详情仍可查询，子单 canFulfill=false，不向门店新增资金字段。还车门店员工 POST /api/ops/v1/enterprise-sub-orders/:id/fulfill 在主单锁内拒绝状态变更（409），PC 管理员仍受原权限限制（403），不写子单、主单或履约审计。单纯上传不暂停履约。财务仍可审核，审核完成按原库存、门店和子单状态规则恢复履约。履约先完成则主单不再是 quoted，后到的送审返回 409。
- 客户 GET /api/v1/enterprise-master-orders 按登录账号返回全部状态，按创建时间、主键倒序分页。详情及支付均按主单 id 校验本人归属。
- 总部持有 enterprise.bookings.manage 的员工通过 /api/admin/v1 或 /api/ops/v1 操作。PATCH /enterprise-bookings/:id 可将适用合同确认为 signed、适用授信确认为 approved，必须填写 reviewRemark，移动端同时提交 expectedUpdatedAt。审核人、时间和变更前后值进入审计。ready 仅表示资料就绪。
- 已批准且适用条件满足后 POST /enterprise-bookings/:id/convert 返回 masterOrderId、masterOrderNo、status。重复转单返回原主单。POST /enterprise-sub-orders/:id/requote 提交 amount（元，最多两位小数）和 enterpriseConfirmed=true。isFree 默认 false，明确免费时金额必须为零，其他情况必须大于零，返回子单 id、subOrderNo、quoteAmount、actualAmount（元）及确认标志。报价、余额支付在事务内锁定主单。主单查询金额为分。
- 三端主单详情增加 canPay、canSubmitProof、settlementMethod、transferProofs 和子单 isFree。排除已取消和已退款子单后，所有子单必须已报价或明确免费，且合计大于零并等于主单应付。quoted、unpaid、无已收款时可余额付款。只有 offline_bank_transfer 支持私有上传及送审。
- 客户 POST /api/v1/enterprise-master-orders/:id/transfer-proofs 传 confirmedAmount（分）、assetIds（1 至 9 个本人该单私有图片编号）及可选 remark。上传不锁价，正式送审将 paymentStatus 设为 proof_pending，暂停报价和余额支付。主单合同快照保存 freeSubOrderIds 与按凭证编号索引的 transferAmounts（分）。TransferProof 使用 enterprise: 加主单 id 区分普通租赁凭证。
- PC 和移动平台的全域 payment.review 可 GET /enterprise-transfer-proofs，按 reviewStatus、page、pageSize 查询 items、total、page、pageSize。每项含 id、masterOrderId、masterOrderNo、amount（锁定分）、assetIds、reviewStatus、remark、reviewRemark、createdAt、reviewedAt。GET /enterprise-transfer-proofs/:id/assets/:assetId/content 受控读取。
- POST /enterprise-transfer-proofs/:id/review 传 action、remark，通过时 action=approve 并提供 receivedAmount（实收分，须等于锁定应付及当前报价），驳回时 action=reject。凭证 pending 转 approved 或 rejected，主单分别变 paid 或恢复 unpaid。驳回不入账，可改价、重提或余额支付。重复、差额或状态冲突返回 409，权限不足 403。后台在线收款、保证金和开票权限保持原有限制。

## 2026-12-15 · 企业用车、合作方与员工手机号

- 账号手机号符合大陆手机号规则 `^1[3-9]\d{9}$` 才能新增或恢复合作方登录绑定、访问合作方自助服务或办理授权的车辆交接。新增或恢复绑定遇到占位号码时返回 400，自助与交接入口返回 403，提示「该账号未绑定手机号，请先让对方绑定手机号」。服务原有归属与授权检查继续生效。
- `POST /api/v1/enterprise-bookings`、PC 和移动管理端代建检查已关联客户账号的手机号。账号无有效手机号时返回 400，提示「请先绑定手机号后再申请企业用车」。联系电话仍按申请资料处理，移动管理端继续按联系电话匹配在用客户。
- 员工新增、短信绑定及员工微信手机号授权使用相同规则。无效手机号返回中文 400，手机号冲突返回中文 409。小程序企业和合作方入口提供绑定引导，回跳后刷新账号缓存和业务数据。

## 2026-12-17 · 特惠重试、车辆报价与迟到退款恢复

- 迟到退款提交结果未知或提交认领超过一分钟时，平台财务可用同一恢复动作核查。微信查原商户、原退款号并验签确认 `404 RESOURCE_NOT_EXISTS` 后，以原参数和原商户退款号重提并记录 `finance.refund.resubmit_channel`。支付宝未返回成功退款、查询不可用或未能验证结果时继续核查。恢复后渠道新报 `ABNORMAL` 会更新渠道状态，内部继续轮询。
- 同账户、同套餐的特惠重试在库存等校验失败前复查 `attemptId`。查到原单返回 `orderId` 和 `recovered: true`。查空和普通 409 均不能确认原单未创建，待确认客户端保留同一编号并继续查本人原单。
- 特惠可用性和成功报价返回 `vehicleId`。报价可提交 `expectedVehicleId`，车辆不一致返回 409 和 `data.reason=vehicle_changed`。客户端刷新车辆与费用目录并重新确认条款。建单继续按绑定车辆的 `quoteVersion` 校验。
- 平台财务账号持 `finance.refunds.review`，可从 PC 财务中心对迟到退款提交 `PATCH /api/admin/v1/finance/refunds/:id/review`，传 `action=recover` 和 `secondConfirmText=确认核查并恢复迟到退款`。渠道成功则补记流水，仍异常或处理中则核对原退款号，确认关闭才生成待重新审核的替代单。恢复审计记录操作人、原退款号、渠道状态和替代单号。

## 2026-12-16 · 特惠预订与排期

- 特惠订单新增必填 `attemptId`，小程序按账户、套餐和本次预订会话保存。订单按账户和尝试编号唯一，即使两个套餐并发抢用同一编号也只会创建一张订单，冲突返回 409。客户使用 `GET /api/v1/special-offers/orders/attempts/:attemptId` 查询本人订单，响应为 `{ orderId: string | null }`。
- 管理端特惠素材上传返回新建关联的 `referenceId`，复用已有引用时返回 null。移动管理端调用 `POST /api/ops/v1/special-offers/:id/discard`，PC 对应前缀为 `/api/admin`。请求携带 `expectedUpdatedAt` 和本次新建的 `referenceIds`，仅在停用且版本一致时原子解绑该套餐媒体并推进版本，返回移除数量 `removed`。停用草稿重复解绑已移除的关联返回零，已启用或仍有关联但版本过期时返回 409。
- 排期调拨起止时间取计划和实际时间的较早、较晚值。未完工清洁的 `end` 为 null，`dueAt` 单独表示截止时间。PC 订单异常结算保留逐日租金分值。

## 2026-12-15 · 现行业务与退役入口

- 合作方、租赁分润、供应商应付和取还车继续维护。工单验收、销售完成与退款冲减分润沿用现行写入路径。众筹已于 2026-12-04 下线。
- 客户及 PC 订单物理删除、PC 旧文本协议新增和修改、PC/移动微信分类通用设置写入、PC 旅游产品旧费用入口已退役。订单可见性与归档、旧协议读取、合同与协议 PDF、微信支付连接配置及检查、增值费用目录和旅游算价仍使用现行入口。
- 对应的 `DELETE /api/v1/orders/:id`、`DELETE /api/admin/v1/orders/:id`、`POST /api/admin/v1/help/agreements`、`PATCH /api/admin/v1/help/agreements/:id`、`PUT /api/{admin,ops}/v1/system/settings/wechat` 和 PC 的 `/api/admin/v1/tours/:id/fees[/:feeId]` 返回 404。
- 旧服务项目目录管理、服务人员目录管理、采购询价及采购履约、车辆经营分配、供应商结算批次及退费和追回路由已移除。下文相关路径和历史验收结果仅作追溯。现行 PC 合作方档案、租赁分润、合作服务单、工单及取还车依照本文件 12 月契约和实际注册路由使用。

## 2026-12-15 · 停用与冻结账号会话

- PC 和移动管理端的 `PATCH /v1/users/:id/status`，以及 PC 的 `PATCH /v1/system/accounts/:id/status`，在同一事务中更新账号、吊销全部未吊销会话并写入操作审计。恢复历史停用或冻结账号时，遗留会话也会吊销。
- 受保护请求及 `POST /v1/auth/refresh-token` 在账号停用或冻结后返回 HTTP 401，分别提示「账号已停用，请联系管理员」或「账号已冻结，请联系管理员」。恢复后必须重新登录才能得到有效凭据。带有有效会话的既有统一登录令牌继续使用。
- 合作方和服务商门户独立令牌也绑定会话。上线前签发且没有会话标识的门户令牌统一返回 401，用户需重新登录一次。

## 2026-11-29 · W3 托管口径

- 自有车新签按托管协议 V1.2 执行。甲方为车主，A 方案由乙方维保、车主分成 30%，B 方案由车主维保、车主分成 40%。以 `GET /api/v1/hosting/old-car/plans` 为方案来源，申请和新增绑定必填数字 `revenueSharePercent`（30 或 40），审核、核验和签约须与原申请一致。未签且比例为空、60 或 70 的旧申请可退回重申，保留原单、原比例和退回原因，原任务不得继续签约。新申请重新审核、核验。已签合同、交车快照和已结算金额不回填、不覆写。已终止合同不能通过绑定编辑、收益付款恢复或核验操作重启。
- 客户收益以完成时本人合同快照和成功的钱包入账流水为依据。待结算记录按当时车主分成比例计算，流水生成后按实记金额和时间展示。进行中的租赁订单及缺少可核实归属的旧订单不计入车主收益。
- 静态停放 1、3、12 个月套餐按运营配置的正整数分价格上架。公开报价、新申请和续费使用当前在售配置，既有申请金额按快照。入场要求有效派单、已审核实付、门店能力及已核实的非租赁车辆。车主下载记录附件需要当前有效账号、记录引用和对应申请的私有对象键。
- 热门车型与购车托管申请属展示和线索管理，车型详情只返回保险作为托管信息。申请只接受有效客户，审核只改变申请状态。

## 2026-11-29 · 短信渠道与租赁还车

- PC 管理接口 `/api/admin/v1/system/settings/notification` 与移动管理接口 `/api/ops/v1/system/settings/notification` 的 GET 和 PUT 共用通知配置。八个模板键为 `smsTemplateOrderCreated`、`smsTemplatePickupReminder`、`smsTemplatePaymentSuccess`、`smsTemplateRefundProgress`、`smsTemplateReturnReminder`、`smsTemplateReturnNoticeReminder`、`smsTemplateRefundSuccess`、`smsTemplateRefundFailed`。两个新增还车键缺省为空字符串。
- 订单进入使用中或续租付款改期时，按最新约定还车时间预约。到期前 24 小时提醒，到期时通知。取车已处于 24 小时窗口则立即排队，已到期则仅排队到期通知。通知投递 worker 按 `nextAttemptAt` 处理，订单超时 worker 不扫描使用中订单来调度还车短信。既有使用中订单在下一次适用业务事件时建立预约。
- 还车提醒、还车通知提醒仅面向承租人。短信使用独立模板，到期前变量为 `order_sn`、`end_date`（北京时间，精确到分钟），到期时仅 `order_sn`。短信未启用或缺模板时，管理端通知中心记录跳过。到期的站内提醒独立可见，进入客户通知列表、未读计数和已读接口，小程序可在「我的 → 站内通知」查看。

## 2026-11-29 · W2 租赁主闭环

- 租赁取车和还车任务通过同一冻结验收版本的员工、客户双签完成。工作台状态接口拒绝绕过双签，即使统一验收功能开关关闭也返回 409。
- 还车结清在订单锁内核对当前租赁主合同签署状态、有效的待确认或待支付附加费用、未付异常补款及仍在处理的异常。门禁失败时第二签与还车推进一并回滚。符合现有特惠规则的当次重算补款仍进入待补款状态。
- 普通创单在事务内复核车辆、临时库存锁、须知及普通券占用。暂停下线或退役车辆不接受普通及特惠创单。续租报价、申请及钱包支付检查续租窗口冲突，申请限订单本人。客户异常申报及附件上传限本人订单。
- 租赁评价的 `orderId` 使用订单主键，`targetId` 必须对应订单车辆。仅本人已完成的租赁订单可提交，每笔订单限一条。

## 2026-11-29 · W1 资金鉴权

- 同号所有用途共用 60 秒冷却，按北京时间自然日最多预留 10 次，跨日不免冷却。短信渠道失败也占额度。新码替换旧码，5 分钟有效，最多尝试 5 次，成功即失效。退出撤销当前会话及随附的同账号刷新会话，密码重置撤销全账号会话。限流返回 429，匿名错误日志 data 序列化后最多 8192 字节，超限返回 400。
- 账号验证码通过已配置的短信渠道发送，渠道失败返回 503，未成功发送的验证码不能消费。支付密码修改与付款共用失败计数及锁定，短信重置或修改遇到过期写入返回 409。
- PC 和移动管理端通过 `PUT /v1/vehicle-price-strategy/markers/:id` 编辑标记时，传入读取该标记时返回的 `updatedAt` 作为 `expectedUpdatedAt`。标记已变更时返回 409，请重新读取列表后再编辑。
- 人工冲正只接受成功的人工充值及其原资金批次。钱包提现提示以实际到账为准。
- 静态停放没有可核验的在线原支付时，退款申请返回 409 并提示联系客服核对，避免生成无法审核的记录。已有在线退款继续沿原渠道核验。

## 2026-11-28 托管终止后的已完成收益

- 托管订单在完成事务内记录 HostingOrderCompletionSnapshot.capturedAt、车主和分成比例。绑定终止事务记录 HostingVehicleBinding.terminatedAt 并暂停付款。
- 结算核对比较两个时间点。完成快照早于或等于终止时间的订单仍可按快照向原车主钱包入账，终止后不再形成新的收益。缺少快照或快照晚于终止时间时拒绝入账。
- 合作车辆现场服务继续关闭，企业主单签署、授信、保证金和子单调配本阶段不新增，供应商应付入口在 PC 与微信暂时关闭。

# 跨端契约现状

### 门店租赁订单来源筛选

`GET /api/ops/v1/rental-orders` 接受可选的 `rentalSource`，与 PC 租赁订单查询共用条件。`ordinary` 为普通租赁，`special-offer` 包含全部特惠订单，`special-offer-return-exception` 从特惠订单中筛出已有错店还车记录、已按逾期结算或使用中已超过约定还车时间的订单。省略参数时查询所有来源。查询结果和分页总数均受当前门店、职责、日期、状态和关键词限制。

### 社区评论与回复点赞（2026-12-25）

- 登录后调用 `POST /api/v1/community/posts/{id}/comments/{commentId}/like` 或 `POST /api/v1/community/posts/{id}/comments/{commentId}/unlike`。顶层评论与二级回复均用自身 ID，无需请求体。返回 `data.isLiked` 和 `data.likeCount`，重复相同动作不重复计数。
- 帖子、顶层评论、目标回复必须同帖且全部为 `PUBLISHED`。未登录写入返回 401，不存在、不可见、串帖或超出两层的点赞目标返回 404。创建回复只接受本帖已发布顶层评论的 `replyToId`，非法目标返回 400，回复对象由服务端推导。
- 评论列表按顶层分页，在同一快照内批量读取本页两层的本人点赞关系。游客 `isLiked` 恒为 `false`。媒体、审核、管理权限、帖子点赞接口保持原契约。
- 先部署 MySQL 迁移 `20261225000100_community_comment_like`，再发布后端与小程序。旧计数保留，不推断历史点赞人。回滚先撤入口再撤后端，保留新表和已有关系，禁止直接删表或重算旧计数。

### 微信社区运营

管理端 `/community/topics` 和 `/community/recommendations` 沿用 `community.operations.manage`，推荐起止时间按 ISO UTC 传输。仅 `community.posts.review` 可 PATCH 管理端 `/community/posts/{id}/featured`，以布尔 `isFeatured` 切换已公开、全检通过且媒体就绪帖的社区排序。运营推荐独立维护，首页 `featured=true` 只选取 `community_featured` 生效排期内的公开帖，双方不互写。
- 社区正文仍支持 5000 字。服务端按标题、正文纯文本、地点、各标签和关联商品的顺序用换行拼接非空内容，每段最多 2500 个 UTF-16 代码单元，保留分隔符且不拆分代理对。当前版本所有文本段与每张图片均通过且媒体就绪后才能公开。任一段拒绝、复核、异常或超时均停止放行。
- 精选响应 `data.post` 不含未查询的 `comments`，客户端保留同一帖已加载的详情评论。评论列表、帖子详情评论和举报 `target.comment` 返回 `status`、`checkStatus` 和 `checkVersion`。隐藏须有 `community.reports.handle`，评论为 `PUBLISHED`、`PASSED` 且版本为正整数。举报隐藏另须举报待处理、目标为评论且编号一致。其他举报处置不受检测版本限制。

### 托管成本事先授权

车主在小程序托管车辆详情设置可扣款的费用类型、累计额度与有效期，并以本人支付密码确认。授权可以早于成本单。客户在 `/api/v1/hosting/vehicles/:id/cost-authorizations` 使用 GET 查询授权、POST 创建授权；同一申请编号重试返回原凭证。POST 到该路径下的 `/:grantId/revoke` 可撤销未用额度。客户在 `GET /api/v1/hosting/cost-charges` 查询本人的成本单及收款结果。

PC 和微信平台财务分别使用 `/api/admin` 与 `/api/ops` 下的 `/v1/hosting/cost-charges` 查询，确认后向该列表下的 `/:id/pay-wallet` 提交空请求体。权限为 `finance.hosting_cost.collect`。服务端核对有效授权的车主、车辆绑定、费用类型和剩余额度，同一事务扣减授权额度、写钱包流水、标记收款并审计授权凭证和操作人。多张成本单共享同一累计额度。重复确认已收款单返回原结果。

### 平台员工内容管理

微信管理端使用 `/api/ops/v1` 下的帮助中心、社区帖子、评论、举报与评价接口。帮助文章和分类与 PC 共用处理逻辑，协议版本只读。后端读取当前员工账号的启用状态、平台角色和对应动作权限。内容发布和审核结果沿用已有数据表。

## 微信平台通知中心

`/api/ops/v1/notifications` 下的模板、预览、消息分页、测试发送、发送与失败重试接口复用 PC 处理函数。服务端逐次校验启用的员工账号、平台角色及 `notifications.manage`。重试依据失败状态与原更新时间进行条件更新，冲突返回 409。

## 微信旅游产品与订单

微信员工端 `/api/ops/v1/tours` 提供产品列表、创建、详情、资料维护、相册、团期调整与日历读写，复用 PC 租旅管理服务。平台角色须具有 `tour.resources.manage`。创建时的公开封面候选另需 `content.page_decoration.manage`。订单列表 `/api/ops/v1/tours/bookings` 需要 `tour.bookings.view`，推进成团、出发、完成另需 `tour.resources.manage`。后端按请求核对启用账号及当前角色，按所属团期与原状态推进订单并记录实际操作人。

## 微信优惠券中心

`/api/ops/v1/coupons` 复用 PC 模板列表、详情、运营统计、试算、新建、复制及状态变更。新增 `GET /:id/claims` 分页返回领用昵称、时间、使用状态和剩余数量。微信各请求实时校验启用的平台员工账号；查询要求 `coupon.templates.view`，写入要求 `coupon.templates.manage`。PC 新建和复制同步使用管理权限。状态写入支持 `previousStatus`，状态冲突或流程不允许时返回 409。成功的状态变更与审计在同一事务内保存。复制保留抵扣类型、单位与数量。

## 微信会员目录

`GET /api/ops/v1/membership/packages` 和 `GET /api/ops/v1/membership/benefits` 复用 PC 目录查询。后端按请求核对启用的微信员工账号、平台角色及 `membership.view` 权限。两接口接受 `keyword` 和 `status`，权益接口另接受 `type`。套餐和权益各自的 `POST`、`PATCH` 使用对应管理权限。员工端会员订单、退款、成长值流水、会员持有权益及其办理接口沿用 PC 路径后缀和业务服务。员工必须具有平台角色，各动作按当前权限逐次校验。微信平台员工可凭 `membership.refunds.create`、`membership.refunds.review` 申请或审核退款。申请及列表金额使用元，渠道内部以分结算。余额退款按已核验支出与原资金批次回账；无扣款凭证的历史订单无法批准。权益办理携带目标账号、原版本号及幂等键。

## 微信接待渠道设置

`/api/ops/v1/reception-channels` 对平台员工开放。查看应用、编辑与验证、启停分别使用 `content.reception_channels.view`、`.edit`、`.activate`。写入沿用 PC 版本校验和审计；已保存的密钥仅返回配置状态。登记真机收件须提供该应用已受理回复的消息编号。

## 微信车辆资料与租车须知

员工车辆详情 `/api/ops/v1/vehicles/:id` 下的 `registration`、`specification`、`basic-profile`、`description`、`gallery` 按授权门店处理登记资料、独立规格、基本资料、图文与图片。写入带原版本或原值。车牌冲突、来源绑定和修改授权由后端校验。微信租车须知 `/api/ops/v1/rules/rental` 对普通租车和特惠租车复用 PC 保存和附件处理；员工查询、保存及上传均重新核对 `content.rental_rules`。

## 微信城市门店

`GET /api/ops/v1/stores` 接受与 PC 相同的城市、关键词、启停状态及分页参数。有 `stores.view` 的门店员工可查看所属门店，已绑定组织的员工还须匹配门店所在城市。平台员工可查询全平台门店。`PATCH /api/ops/v1/stores/:id/status` 提交 `previousStatus`、`status` 与 `reason`。成功后更新门店并写入操作日志，重复或并发办理返回 409。

门店列表的每条记录包含最近 20 条门店操作记录。门店员工可在授权范围内通过 `PATCH /api/ops/v1/stores/:id/profile` 修改资料、服务范围和已有图片排序，通过 `PATCH /api/ops/v1/stores/:id/configuration` 修改接待容量、服务能力、通知接收人及默认执行人，并可使用 `POST /api/ops/v1/stores/:id/images/upload` 上传门店图片。平台员工通过 `/api/ops/v1/stores/cities` 管理城市，通过 `POST /api/ops/v1/stores` 新建门店。资料与配置保存均要求原版本时间和修改原因。

## 微信订单售后队列

`GET /api/ops/v1/orders/renewals` 与 `GET /api/ops/v1/orders/incidents` 需要在职员工、有效门店绑定和 `orders.aftersale.view`，已配置的组织须匹配门店所在城市。续租只查询本店取车订单，异常查询本店取车或还车订单。两者支持状态与分页，异常另支持类型。响应提供跳转订单所需的编号和售后摘要，客户联系方式、现场地址和附件不进入队列响应。原办理动作继续使用各自的门店和动作权限。

## 微信托管购车审核

`GET /api/ops/v1/hosting/purchase-applications` 按待审核、已通过或已驳回状态分页。`POST /api/ops/v1/hosting/purchase-applications/:id/review` 接受 `action` 与选填的 `remark`。两端共用申请数据和审核事务，事务锁定该申请后检查当前状态并登记审核人，重复办理返回 409。微信逐次检查员工是否在职并具有平台角色和 `hosting.purchase.review`。

## 微信自有车托管审核

`GET /api/ops/v1/hosting/owner-car-applications` 支持按申请状态分页。`POST /api/ops/v1/hosting/owner-car-applications/:id/review` 接受 `approve` 或 `reject` 及选填备注。后端逐次校验有效的平台员工与 `hosting.owner_car.review`。PC 与微信共用申请行锁和审核事务，状态变更、审核人、审计和通过后生成的现场核验任务一并提交。重复办理返回 409，附件未就绪时提交通过也返回 409。审核页使用 `GET /api/v1/media-assets/:id/content` 预览驾驶证、车辆照片、归档合同和签名。附件须与当前申请字段及私有对象路径一致，归档合同和签名同时核对已完成的核验任务。响应禁止缓存。

自有车核验指派使用 `/api/ops/v1/hosting/owner-car-applications/:applicationId/verification-task/:id` 下的 `GET /assignees` 和 `PUT /assign`。平台员工须同时具有审核与 `fulfillment.dispatch` 权限。候选为现行 PC 规则下的在职移动员工。提交携带候选查询返回的 `updatedAt` 作为 `expectedUpdatedAt`，可选 `dueAt` 须含时区偏移。任务须属于该申请并处于开放状态。两端共用条件更新和指派日志，旧版本返回 409。指派只更新人员与期限，现场接单状态由受派人办理。

## 微信系统账号与角色权限

微信员工接口位于 `/api/ops/v1/system`。平台员工凭 `system.accounts.manage` 查询账号、查询账号权限来源、邀请员工、重置密码、修改状态与分配角色。`GET /account-role-options` 提供允许邀请的目标端及可分配角色。`system.roles.manage` 独立控制角色列表及角色权限更新。两端共用账号与角色处理函数。员工端逐次校验当前账号状态和角色权限，写入记录操作者与原因。

## 微信平台审计日志

`GET /api/ops/v1/system/audit-logs` 与 `/export` 共用 PC 查询、脱敏和导出审计逻辑。员工须使用启用的微信员工账号，具有平台角色和 `system.audit.view`。筛选支持模块、动作、操作人、目标类型、目标编号与日期范围。微信导出按钮按当前筛选请求最多 1000 条，生成 CSV 后由员工选择接收位置。

## 微信员工车辆保险、年检与维保资料

车辆入库可使用 `/api/v1/media-upload-sessions` 创建 `vehicles` 域的公开 `detail` 或 `video` 草稿，创建时省略实体，保存时随 `richContent` 提交 `mediaUploadSessionIds`。员工创建会话和上传文件均须具有当前车辆管理权限。已入库车辆通过 `POST /api/ops/v1/vehicles/:id/assets/upload?purpose=cover` 或 `purpose=gallery` 上传公开照片。服务端在保存时再次核对车辆归属。详情单独返回 `image`、`images` 和 `richContent`，列表保留摘要。

员工可通过 `GET /api/ops/v1/vehicles/intake-stores` 选择有权入库的门店，包括尚无车辆的门店。`GET /api/ops/v1/vehicles/intake-source-owners` 根据 `type`、`keyword`、`page` 查询来源方。托管使用完整手机号，代理商和合作商按名称或编号检索。`POST /api/ops/v1/vehicles` 使用 PC 入库请求结构，返回 `id`、`storeId` 和 `status`。服务端核对门店归属，按启用的品牌型号继承规格，并在保存车辆的事务中绑定来源方和登记审计。

`POST /api/ops/v1/vehicles/:id/retire` 在 PC 的 `retireType`、`reason`、`description`、`occurredAt`、`assetIds` 之外要求 `previousStatus`。暂停下线使用 `offline`，正式退役使用 `retired`。车辆状态、运营记录、附件绑定和审计一并提交。原状态有变或已经办结返回 409，超出车辆范围返回 404。

`PATCH /api/ops/v1/vehicles/:id/compliance` 接受 `previous` 与 `changes`，两者须包含相同的非空字段集合。可修改 `insuranceStatus`（`insured`、`uninsured`）、`insuranceExpireAt`、`inspectionExpireAt`、`nextMaintenanceAt`。日期格式为 YYYY-MM-DD，显式传 null 清空。车辆超出管理范围返回 404，所改字段原值发生变化返回 409。成功返回车辆 id 并写入档案审计。

## 2026-11-26 微信车辆运营记录

员工可通过 PATCH `/api/ops/v1/vehicles/:id/status` 调整车辆状态。提交原状态、目标状态及可选原因；车辆行锁内检查归属与原状态，变更与审计同时提交。员工从车辆档案进入维保与运营记录，使用 GET、POST `/api/ops/v1/vehicles/:id/operation-records` 分页或登记。费用按元提交，按分存储。POST `/api/ops/v1/vehicles/:id/operation-assets/upload` 接收私有附件，登记时核对上传人、车辆和 OSS 用途。门店员工的查询、上传和登记均检查当前车辆归属。已绑定照片和视频经 GET `/api/v1/media-assets/:id/content` 读取；服务端同时核对附件引用、车辆私有路径和最新门店权限。

## 2026-11-26 微信车辆调拨

员工端 GET、POST `/api/ops/v1/vehicles/:id/transfers` 支持车辆调拨查询及登记。车辆管理员只能办理当前范围内的车辆。门店查看本店参与的记录，登记须提交页面显示的调出门店；服务端锁定车辆行，在同一事务内变更门店、写入调拨记录与审计。计划时间仅作记录，登记成功即生效。

## 2026-11-26 微信车辆人工锁定

员工车辆档案支持 GET、POST `/api/ops/v1/vehicles/:id/locks` 和 PATCH `/api/ops/v1/vehicles/:id/locks/:lockId/release`。服务端逐次检查车辆管理权限和门店组织范围，在车辆行锁内检查重叠时段并记录审计。列表仅返回尚未过期的人工锁定，释放按人工记录及车辆编号匹配。

## 2026-11-26 微信品牌库

员工端使用 `/api/ops/v1/brand-models`，列表按品牌或型号关键字、车型分页，并返回当前账号的 `canManage`。写入复用 PC 品牌资料、引用检查和媒体关联逻辑，服务端逐次核对平台范围和车辆管理权限。表格导入可通过 `filename` 查询参数传入微信所选文件的原名，按行返回新增、更新数量与错误。

## 2026-11-26 微信车辆使用日历

- `GET /api/ops/v1/vehicles/inventory-calendar` 使用员工车辆档案相同的 `vehicles.manage` 权限和当前归属门店范围。请求传 `startDate`、`endDate`，含首尾最多 62 天；可按 `cityId`、`storeId` 缩小结果。
- `summary` 提供车日统计及利用率，`days` 提供各日状态数量，`vehicles[].days` 提供每辆车逐日的状态和来源。日历复用 PC 对订单、锁定、调拨、维修及车辆本身状态的计算。微信仅展示办理日历所需字段，联系人和订单财务明细仍通过原业务入口查询。

## 2026-11-26 微信员工车辆档案查询

- 在职员工凭 `vehicles.manage` 通过 `GET /api/ops/v1/vehicles` 查询车辆，通过 `GET /api/ops/v1/vehicles/:id` 打开档案。列表和详情按当前车辆归属限定门店，设置了组织的门店员工同时受组织约束。车辆调走后，旧门店再次打开详情返回 404。门店范围的账号未绑定门店时返回 403。
- 列表支持关键字、车辆状态、业务形态、门店、城市和分页，返回 `vehicles` 和 `pagination`。档案展示车辆基本参数、归属、保险、年检和保养日期。车主联系方式及关联订单的客户资料仍由各自业务入口授权。

## 2026-12-04 增值费用说明

费用目录的 `description` 提供纯文字，`descriptionContent` 提供可选的结构化富文本。客户可按原有费用选择流程查看说明，点击说明图标独立于勾选、数量和报价。移动管理端编辑含富文本的费用时省略两个说明字段，服务端保留原内容。

## 2026-11-26 增值费用配置维护

- PC 和微信费用列表返回当前 `scopeType`、`storeId`、费用权限 `permissions` 以及每条记录可执行的 `actions`。服务端对每次操作重新校验权限、当前范围和版本。门店人员仅可维护独属于本店的收费配置，创建和编辑时同样检查提交的目标范围。
- 微信使用 `/api/ops/v1/value-fees` 新建费用，使用 `/:id` 读取详情、编辑及删除，使用 `/:id/enable` 和 `/:id/disable` 启停。启用使用 `value-fees.update` 权限。读取最新配置后须重新确认编辑，数据库沿用现有费用、版本和审计记录。

## 2026-11-26 员工工作台节点查询

- `GET /api/ops/v1/tasks?view=workbench` 接受 `taskType` 条件，用于查询交车、收车或待处理异常。服务端先限定员工可见任务、业务日期和办理状态，再按节点统计和分页。本店订单列表的 `handoffs` 同时返回状态编码和中文 `statusName`。

## 2026-11-26 微信订单车牌补录

- 订单详情返回 `vehicle.id` 和 `canRegisterVehiclePlate`。绑定取车门店、具有 `orders.decision.review` 的在职员工可在交车前通过 `PATCH /api/ops/v1/rental-orders/:id/vehicle-license-plate` 提交 `vehicleId` 和 `licensePlate`。服务端重新核对订单状态、当前车辆及其所属门店。重复提交同一车牌返回原结果，换车或车牌占用返回 409。

## 2026-11-26 企业租赁员工查询

- 在职且已绑定门店的微信管理员可通过 `GET /api/ops/v1/enterprise-master-orders` 和 `GET /api/ops/v1/enterprise-master-orders/:id` 读取企业主单基本信息及本店相关子单。子单以关联租赁订单的取还车门店为准，无关联订单时使用企业预约的取还门店。无关主单详情返回 404。
- 平台微信主单列表和详情使用 `GET /api/ops/v1/enterprise-bookings/master-orders` 和 `GET /api/ops/v1/enterprise-bookings/master-orders/:id`，实时核验平台身份及 `enterprise.bookings.manage`。按主订单号前缀查询，列表返回应收、已收和共享保证金总额（`actualAmount`、`paidAmount`、`guaranteeAmount`），详情返回子单、保证金及最近十条发票记录的字段白名单，金额以分计。PC 既有主单列表和详情读取使用相同动作权限。
- 微信商城车源管理复用 `/api/ops/v1/mall/listings` 及其 `status`、`revisions/:revisionId/review`、`publish` 动作。双端按原车源权限和门店范围校验，待审展示版本的管理列表补充 `quote` 的版本、金额、定金及有效期。当前对外发布内容继续使用已发布版本。

**平台销售订单权限（2026-12-30）**

仅总部在用员工的总部工作台可办。两端实时读取实际角色权限，精确匹配，不接受通配。门店及其他内置角色默认均无五权。`finance.view` 单独不能读写销售订单。

|权限码|中文名|默认角色|
|---|---|---|
|`sales_orders.view`|平台销售订单查看|`pc_admin`|
|`sales_orders.manage`|平台销售订单跟进履约|`pc_admin`|
|`sales_orders.payment`|平台销售订单收款|`finance_admin`|
|`sales_orders.refund`|平台销售订单退款|`finance_admin`|
|`sales_orders.complete`|平台销售订单完结|`finance_admin`|

`pc_admin` 从权限全集显式排除后三项。`finance_admin` 保留 `finance.view`。五权任一可读，只有流水额外要求 `finance.view`。前缀为 PC `/api/admin/v1/sales-orders`、移动管理端 `/api/ops/v1/sales-orders`。表中“跟进”等对应上表同名权限。

|方法及相对路径|所需权限|PC `/mall` 的 `SalesOrdersPage.vue`（`/finance/sales-orders` 重定向）|移动 `pages/mall/sales.vue` 及组件|
|---|---|---|---|
|GET 根路径|任一|销售交易、查询、分页|查询、加载更多订单|
|GET `/:id`|任一|详情接口|查看详情|
|POST 根路径|跟进|新建订单|新建销售订单、`SalesOrderSetup` 确认建单|
|POST `/:id/status`|跟进|进入待支付、取消|转待支付、取消订单，传 `expectedUpdatedAt`|
|POST `/:id/reserve`|跟进|锁定车辆|锁定车辆|
|POST `/:id/vehicle`|跟进|关联交付车辆|关联预售实车、`SalesOrderSetup` 确认关联|
|POST `/:id/transfer-evidence/upload`|跟进|`MallSalesFulfillmentActions` 上传过户凭证|`SalesOrderFulfillment` 上传过户凭证|
|POST `/:id/transfer-evidence`|跟进|`MallSalesFulfillmentActions` 上传后提交登记|`SalesOrderFulfillment` 登记过户凭证|
|POST `/:id/delivery`|跟进|`MallSalesFulfillmentActions` 登记交付|`SalesOrderFulfillment` 登记已交付|
|POST `/:id/payment`|收款|登记支付|`SalesOrderReceipts` 登记已收款|
|POST `/:id/refund`|退款|登记退款|`SalesOrderReceipts` 登记已退款|
|POST `/:id/complete`|完结|完成销售订单|`SalesOrderFulfillment` 完成销售订单|
|POST `/buyer`|跟进|无|`SalesOrderSetup` 核对买方|
|GET `/options`|跟进|无|`SalesOrderSetup` 搜索车源、实车、车型|
|GET `/:id/financial-events`|任一且有 `finance.view`|无|`SalesOrderReceipts` 刷新流水、加载更多流水|

`buyer` 请求 `{ phone: string }` 使用完整手机号，成功 `data` 仅 `{ id: string, nickname: string, maskedPhone: string }`。手机号示例 `138****0000`，昵称内连续的手机号也脱敏。`SalesOrderSetup.vue` 展示 `nickname`、提交 `id` 为 `buyerAccountId`，可直接读取，后续页面可增加 `maskedPhone`。查询命中写 `sales_order.buyer.lookup`，上传写 `sales_order.transfer_evidence.upload`，不写原始买方手机号或文件内容。

HTTP 403 的 `errorCode` 和 `message` 如下。

- `SALES_ORDER_PERMISSION_DENIED` 通常为“当前账号没有平台操作权限”，非员工或工作台不符沿用总部身份校验的中文提示。
- `SALES_ORDER_OPERATOR_CONFLICT` 为“建单人或销售履约经办人不能办理本单收款、退款或完结”。依据订单建单人、状态、锁车及释放、关联实车、过户上传及登记、交付审计和事件、过户文件引用判断，多角色同样受限。
- `SALES_ORDER_SELF_REFUND` 为“收款人不能办理本单退款”。按本单任一收款事件的经办人判断。未参与销售履约的收款人可完结。

拒绝写一条 `system.permission.denied`，记录操作人、权限、方法和去查询串路径。资金操作锁单后核验，冲突回滚后记录拒绝。

- 微信平台销售交易提供 `GET /api/ops/v1/sales-orders`、`GET /api/ops/v1/sales-orders/:id` 及 `POST` 的 `:id/status`、`:id/reserve` 动作，实时校验上述总部身份与对应销售权限。读取及状态响应使用字段白名单，金额以分计。微信状态办理传 `expectedUpdatedAt`，由同一事务复核订单版本并写审计。PC 与微信共享锁车事务。
- 微信平台销售建单使用 `POST /api/ops/v1/sales-orders`，按完整手机号通过 `POST /api/ops/v1/sales-orders/buyer` 核对在用客户，并用 `GET /api/ops/v1/sales-orders/options` 搜索已发布车源、实车或在用车型。上架成交锁定车源并按当前报价版本校验金额和资源关系。`POST /api/ops/v1/sales-orders/:id/vehicle` 仅允许为在办预售关联匹配车型的交付车辆，和 PC 共用事务。重复关联同一车辆返回同一结果。建单和车辆关联均写审计。
- 销售收退款登记使用 `POST /api/ops/v1/sales-orders/:id/payment` 和 `:id/refund`，分别核验总部收款和退款专权。沿用 PC 的已发生渠道流水号、金额分值、实收余额、寄售结算和分润处理规则。两端按订单、事件类型与流水号去重，重复流水返回 409。`GET :id/financial-events` 分页展示收退款流水号、类型、金额及登记时间，财务证据原文及账户标识不在微信响应中。登记仅写内部销售账务。
- 微信平台过户和交付复用 `POST /api/ops/v1/sales-orders/:id/transfer-evidence/upload`、`:id/transfer-evidence`、`:id/delivery` 及 `:id/complete`。过户文件必须由当前员工上传且具有该订单的私有过户引用。现场交付凭证须关联受派任务，完成时按原门店、受派人、状态和版本条件更新。两端平台交付依序锁定寄售委托和订单，与退款锁顺序一致。供应商应付沿用共享销售完成事务。
- 列表接受 `page`、`pageSize`，默认每页 20 条，最大 50 条，返回 `items`、`page`、`pageSize` 和 `total`。列表和详情的子单均返回 `canFulfill: false`。实际完成操作须待还车门店内的员工授权规则确认。

## 2026-11-26 员工交接通知

- 工作台取最近 5 条。员工通过 `GET /api/ops/v1/handoff-notifications` 查询历史，按创建时间、通知 ID 倒序排列。两处均按员工当前绑定门店筛选已发送的异地交车通知。未绑定门店返回空列表。
- `page` 从 1 开始，`pageSize` 默认 20、最大 50。返回 `items` 和 `pagination`（`current`、`pageSize`、`total`、`pages`）。通知返回 `type`。租赁通知的 `metadata.orderId` 指向租赁订单。取还车服务通知（`handoff_service_due`、`handoff_schedule_changed`、`handoff_return_rescheduled`、`handoff_return_store_changed`、`handoff_order_cancelled`）的同一字段指向服务单，平台单和外部单均通过 `GET /api/ops/v1/handoff-services/orders/:id` 打开。服务未启用或缺少查看权限时隐藏入口，详情接口另行校验当前门店的访问范围。

## 2026-11-24 特惠租车

- 2026-12-15 更新。PC `/api/admin/v1/special-offers` 与移动 `/api/ops/v1/special-offers` 共用 `GET /template`、`GET /options`、`POST /estimate`、`GET /:id/schedule`。只有 PC 可 `PUT /template` 带当前 `version` 发布新版本。
- `GET /options?kind=stores` 独立读取启用门店。`kind=vehicles` 要求 `pickupStoreId`，根据在库门店和后续还车排期筛选候选车辆。两个分支均支持 `keyword`、`page`、`pageSize`，返回 `items` 和 `pagination`（`current`、`pageSize`、`total`、`pages`）。上架时核对所选日期及候选路线至少有一条可履约档期。
- `POST /estimate` 接收 `vehicleId`、`pickupStoreId`、`availableStartDate`、`availableEndDate`、`rentalDays`，返回以元为单位的 `averageDailyPrice` 和 `originalPrice`。取车日期区间含首尾，按车辆在取车店的普通日租规则取均值后乘固定租期。套餐保存时由后端计算展示原价。历史套餐原价为空，重新保存后按当前配置生成。小程序所选实际租期的普通参考价仍用于报价展示。
- 编辑带 `expectedUpdatedAt`，版本冲突返回 409。移除 `routeKey`、`routeFrom`、`routeTo`、`originalPrice`、`announcement`、`packageIncludes`、`bookingNotices` 的逐套餐写入。四端同步切换，升级前导出旧文案核对差异。

- PC 套餐配置使用 `returnStoreIds`，公开详情返回 `returnStores`。报价和下单使用所选的 `returnStoreId`，订单保存实际门店、`specialOfferId` 及成交快照。公共订单仍走租赁支付与履约，返回 `isSpecialOffer` 和适用的 `specialOfferReturnSettlement`。
- PC 订单可按 `rentalSource` 筛选特惠和还车异常。错还登记和调拨完成分别通过 `POST /api/admin/v1/orders/:id/special-offer/wrong-return` 和 `POST /api/admin/v1/orders/:id/special-offer/transfer-complete` 办理，费用仍由原订单补款流程收取。
- 套餐、取消、原路线费用和错还费用的计算边界见 `docs/modules/rental/特惠租车业务规则.md`。

## 2026-11-24 租赁换车结算与车牌补录

- PC 订单详情读取 `vehicle.licensePlate`。取车门店可在交车前通过 `PATCH /api/admin/v1/orders/:id/vehicle-license-plate` 为当前交付车辆补录缺失车牌。
- `POST /api/admin/v1/orders/:id/fulfillment-vehicle/quote` 接收 `vehicleId`，返回原租金、新租金、沿用费用、优惠、原应付、新应付、待补或待退金额及 `quoteVersion`。随后 `PUT /api/admin/v1/orders/:id/fulfillment-vehicle` 携带报价版本确认。确认时重验库存和金额，保留原支付流水，双店订单读取同一车辆及订单价格版本。
- 高价车差额在客户原订单收银台支付，支持全额余额或对应小程序的平台支付。低价车使用匹配原支付单的退款记录，财务按原渠道确认处理；差额退款处理中可交车。交车校验差额到账、已登记车牌及当前车辆和应付对应的租赁合同。

## 2026-11-24 租赁订单按门店办理

- 订单详情仍只返回脱敏手机号。具备 `orders.contact.call` 的取车或还车门店员工可在办理中的订单通过 `GET /api/ops/v1/rental-orders/:id/customer-contact` 获取拨号号码。接口重新校验员工状态、门店、动作权限及订单状态，响应禁止缓存。

- 新版微信管理端的订单列表支持 `status`、`storeRole`、`pickupDate`、`returnDate`、`keyword`。日期以北京时间自然日计算。关键词匹配订单号和车牌，恰为四位数字时也匹配客户联系号码后四位。搜索、筛选及分页均受本店订单范围约束。
- `GET /api/ops/v1/rental-orders/:id` 按取车或还车门店范围返回订单及交接摘要，联系电话仅返回 `contactPhoneMasked`。交接项的 `canOpen` 表示当前门店可打开该节点详情。取车门店打开交车节点，还车门店打开收车节点，两店仍可查看两个节点的状态。其他门店订单返回 404。异地交车通知使用 `metadata.orderId` 跳转该详情。
- 微信订单详情对取车门店授权员工返回续租摘要 `renewals` 和操作标志 `canReviewRenewals`。`POST /api/ops/v1/orders/renewals/:id/review` 校验取车门店与 `orders.aftersale.renewals.review` 后复用 PC 审批事务。PC 门店角色的续租列表和审核也按取车门店限定，平台角色继续使用现有平台范围。
- 微信异常金额方案通过 `POST /api/ops/v1/orders/incidents/:id/resolution` 建立，经 `PATCH /api/ops/v1/orders/incidents/resolutions/:id/status` 确认和结算。服务端校验取车门店及 `orders.aftersale.resolutions.manage`，复用 PC 金额上限、保证金抵扣、补款和审计。含赔付的方案通过 PC 完成结算。
- 微信平台退款入口使用 `/api/ops/v1/finance/refunds`，并通过 `GET .../capabilities` 获取查看、创建和审核能力及二次确认文字。创建、审核及查询渠道分别复用 PC 退款处理和既有动作权限，门店账号无权办理。退款列表及动作响应仅返回办理需要的退款摘要。

- 租赁订单以同一订单号和记录向取车门店及还车门店展示。两店从下单起均可查看取还门店、预计时间、订单状态和实际交接进度。移动管理端通过 `GET /api/ops/v1/rental-orders?page=1&pageSize=20` 读取本店租赁订单。订单项的 `storeRole` 为 `pickup`、`return` 或 `both`，`handoffs[]` 包含取还车记录的当前状态和完成时间。
- 取车门店负责库存确认和交车，还车门店负责收车。移动端员工归属从后端账号读取。取还车现场记录按节点门店授权，待办理记录可直接开始，实际操作账号随现有验收及状态记录保存。
- 异地订单实际完成交车后生成站内通知。还车门店员工在移动工作台读取 `GET /api/ops/v1/workbench` 的 `notifications[]`。通知时机与订单可见时间分开。库存、支付、合同、验收及收车前的订单状态校验继续独立执行。
- 有权限的取车门店人员仍可通过 `PUT /api/admin/v1/orders/:id/fulfillment-vehicle` 更新待取车订单的执行车辆，提交 `vehicleId` 和可选的 `reason`，沿用库存锁校验。

## 2026-11-23 支付密码设置状态

- `GET /api/v1/auth/payment-password/status` 需要登录，仅返回本人是否已设置支付密码，响应 `data` 为 `{ configured: boolean }`。小程序在余额支付前检查该状态，在钱包展示设置提醒，并允许用户稍后设置后继续充值。设置成功返回原页面，用户重新发起支付。

## 2026-11-23 租赁取消与用户订单交易

- 客户 `POST /api/v1/orders/:id/cancel` 返回 `status` 和 `cancellationRequestStatus`。已付款或已缴保证金的订单返回 `pending` 申请并暂停交付，未付款订单按现有规则取消。
- 管理员 `POST /api/admin/v1/orders/:id/cancel` 确认取消，返回取消请求状态、`cashRefundStatus` 及租金退款明细。`POST /api/admin/v1/orders/:id/cancellation/reject` 需要驳回原因。银行原路退款确认使用 `bankRefundReference`，其余原路状态以渠道结果为准。
- `GET /api/v1/wallet/order-transactions` 返回本人租赁交易和 `nextCursor`。订单详情回传 `paymentItems`、`refundItems` 和取消申请状态。交易金额使用元与分双字段，款项方向由 `kind` 判断，原始支付方式由 `method` 标识。余额流水保留原有接口。

## 2026-11-19 租赁异常结算更正退款

- PC 售后对已执行的异常结算单独登记更正，不撤销或改写原结算。`GET /api/admin/v1/orders/incidents/resolutions/:id/corrections` 支持 `page`、`pageSize`；同路径 `POST` 接收 `amountCents`、`reason`、`idempotencyKey`。同键同内容返回原单，超出原来源可退余额或同键不同内容返回 409。
- 更正单返回 `lines[]`，逐笔标明 `sourceType`（保证金扣款或已付异常补款）、`method`、`amountCents`、`status`。余额退回原钱包资金类型；微信／支付宝按各自原支付单登记待审核退款，不显示为已到账。创建及查询要求售后管理权限和取车门店范围。
- 财务权限用户可在更正单 `/:correctionId/lines/:lineId/review` 使用 `PATCH` 审核（`action` 为 `approve` 或 `reject`，拒绝须备注），并在同层 `refresh` 使用 `POST` 查询渠道状态。后端再校验退款归属及门店范围；回调只记录一次实际渠道出款，不回写原结算或给钱包重复入账。

## 2026-11-08 租赁订单驾驶证 OCR

- 微信 `valid_to` 支持单日、日期区间及“长期”格式；对实际遇到的“长期”后混入 1–3 位数字仅作有限归一化。长期在 OCR 临时会话内部使用 `9999-12-31` 哨兵日期，页面显示“长期”。无法识别有效期时仅记录字段存在与长度等非证件内容诊断信息。当前接口面向实体驾驶证照片；交管 12123 电子驾驶证截图不能作为实时真伪核验结果。
- 小程序 `POST /api/v1/driver-license/ocr` 仅提交当前账号的驾驶证正反面私有资产 ID；后端调用微信驾驶证 OCR，返回 `ocrToken`、姓名、脱敏证号、准驾车型和有效期。图片须为小于 2 MB 的 JPG/PNG。
- 普通租赁与特惠租赁创建的 `contactInfo` 必须包含本次识别的 `ocrToken`；后端校验账号、姓名、租期内有效期，以及车辆已配置的 `licenseTypes`，并在订单事务中一次性消费 15 分钟有效凭据。缺少准驾配置或不匹配时拒绝创建；准驾覆盖关系使用明确的代码表，不将车辆业务分类推断为法定准驾资格。
- 订单冻结本次证号、姓名、准驾车型、有效期及双面图片资产快照。普通管理页面仅显示脱敏证号；证件图片按订单查看权限、门店范围和订单归属授权访问。用户中心不再保存账号级驾驶证资料，不再提供人工审核与审核状态；租车确认页不再手填证号或使用常用租车人。营地等场景的通用联系人保留，但不保存驾驶证字段。
- 微信 OCR 接口暂不可用或额度耗尽时通知具有系统配置权限的管理员；识别失败允许重拍，缺少有效识别结果不得提交订单。旧版驾驶证审核门禁及本文件中的历史说明已由本节取代。

## 2026-11-08 车辆价格启用即生效

- 车辆日租报价直接读取已启用的综合策略并展开为逐对象规则；新增、编辑、启停和删除在保存成功后影响新报价。PC 不再提供价格发布操作，未来 18 个月覆盖检查仅用于发现缺口，不阻断已覆盖日期报价。
- 小程序公开车辆价格、订单报价与订单创建使用同一套已启用规则。任一日期缺少必要规则时，该日期不报价，订单不能提交；已创建订单的逐日价格快照不重算。聚美同步和人工日期标记仍不直接改变价格。
- 管理端覆盖缺口返回车辆业务编号和名称供识别，内部 vehicleId 继续用于精确关联。

## 2026-11-08 车辆价格综合策略

- 价格策略草稿改为一条主记录保存共同参数，关联多个明确的适用对象。C 的目标是城市，V 是车辆，A 是明确的城市＋品牌型号配对，R 是明确的门店＋品牌型号配对；T 为全国日期段，无目标列表。PC 按综合策略分页，一条策略显示一行，可展开查询适用对象。
- 管理端 `/api/admin/v1/vehicle-price-strategy/rules` 的创建、编辑、列表与批量操作均以综合策略及 `targets[]` 为单位；编辑使用策略版本校验。报价时将已启用策略展开为逐对象规则，按目标和日期校验冲突。小程序公开价格与订单直接读取已启用策略；聚美同步不自动改价。
- 开发库旧逐对象草稿按完整公共字段和同毫秒创建、修改时间的批次指纹合并；其他记录保留为单目标综合策略。迁移前后逐对象适用范围、日期与参数值须一致。

## 2026-11-08 车辆价格策略批量维护

- PC 管理端将聚美连续且同名的放假日合并为区间行，补班日单独展示。管理员点击「添加到 T 系数」会创建默认 `1.00` 的 T 规则；遇到已有活动 T 时段时，经确认在同一批量事务中拆分旧规则。节假日同步本身不创建规则；T 规则保存并启用后才影响新报价。
- 人工日期标记采用 `startDate/endDate`，单日两者相同；仅供运营参考。C 可批量选城市，A 可批量选品牌型号，V 可批量选车辆，R 可批量选门店和品牌型号。R 的匹配范围改为具体门店 `storeId`，同城其他门店不受该 R 规则影响。
- `POST /api/admin/v1/vehicle-price-strategy/rules/batch` 接收 `create[]`、`update[{id,version,rule}]`、`delete[{id,version}]`；后端按最终规则集合校验重叠，整批成功或回滚。批量编辑保存后影响新报价；旧城市级 R 记录不推断门店，需按门店重新录入。

## 2026-11-08 车辆逐日价格策略

- 品牌型号维护基础日租价 B；平台管理员在「车辆资源 → 车辆价格策略」维护城市系数 C、全国时段系数 T、城市车型调整 A、车辆差额 V、特殊替换价 R。已启用规则保存后直接参与新报价；未来 18 个月覆盖检查用于提示尚未配置的日期。
- 普通日价按 `B + 1000 × (C × T − 1) + A + V` 计算，再按百元四舍五入并减 1 元；特殊替换规则使用 `R + V`。缺少必要规则时不按 B 或其他日期回退：公开车辆价格为 `null` 并标记 `priceUnavailable`，订单报价与创建拒绝缺价日期。
- 聚美节假日和人工日期标记只供管理员参考；同步或修改日期标记都不会创建 T 或直接调价。T 必须由管理员单独录入并启用。订单创建时冻结逐日价格，后续调价不回写历史订单。

## 2026-11-07 节假日日历统一数据

- 小程序、PC 管理端通过 `GET /api/v1/holidays?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` 读取同一份按年保存的日期数据；响应 `data.days[]` 含 `date`、`kind`（`holiday`、`makeup_workday`、`weekend`、`workday`、`unknown`）、可选 `holidayName` 与 `remark`，`data.yearStatuses[]` 标明每年是否已同步。
- 后端从聚美年度接口同步假期区间与 `inverse_days` 补班日；未成功同步的年份返回 `unknown`，不得用普通周末/工作日推断。仅后端保管聚美凭据，客户端不直连供应商。
- 平台管理员可通过 `POST /api/admin/v1/holidays/sync?year=YYYY` 刷新指定年份；后端启动及每日检查当年和次年，供应商未公布时保持该年 `unknown`。同期数据按完整年度替换，供应商失败时保留已确认数据。
- 本批只在业务选日及逐日运营日历标注日期性质，租赁价格规则和报价计算不变；移动管理端当前没有对应业务日历入口。

## 2026-10-22 动态客户增值费用目录实施批次

- 现有客户收费入口统一使用同源 `GET /api/v1/value-fees/options`，订单选择契约为 `feeSelections: [{ feeId, version, quantity }]`；客户端不提交价格作为事实源。
- 普通租车与特惠租车报价、创建已接入服务端目录解析和 `quoteVersion` 复核，按日项目使用 `maxDays` 封顶，创建时冻结费用明细，目录后续修改/删除不影响历史订单。
- 小程序目录封装解包 `{ items }` 并将 `priceCents` 转为展示元；请求统一使用当前配置的 API 基址，不再提供独立 Next 链路切换。
- 本批尚未完成营地/旅游订单接入、完整小程序选择 UI 与全量隔离 HTTP/浏览器验收；合作方结算和托管套餐保持原逻辑。

## 2026-10-16 合作与服务信息架构调整（历史记录）

- PC 入口收敛为合作方档案、平台服务项目目录、服务履约中心。原独立车辆经营、采购询价、服务预约及工单页面路由移除，能力由档案或履约中心面板承接，不新增旧路由兼容别名。平台询价入口为 `/cooperation/service-center?tab=inquiries`，采购履约为 `tab=procurements`，工单为 `tab=work-orders`；合作方本人询价仍为 `/partner/service-inquiries`。
- 档案车辆以 `Vehicle.sourceType in [partner,agency]` 与 `sourceOwnerId` 为准，不再由通用资源绑定反推来源。profile 支持 `vehiclesPage/vehiclesPageSize` 并返回对应分页字段及 `vehiclesTotal`。经营及历史使用现有 assignments 分页接口；通用 operator 车辆绑定不再提供分配旁路。
- 本人车辆仍按车辆去重，以 `relationTypes: ('source'|'operating')[]` 同时表达来源和经营，不保留会覆盖双关系的单值字段。PC 消费者同步；小程序及移动端未发现此接口消费者。
- PC 合作域开关统一显式 true，缺失默认关闭；共享目录和授权工单不随合作开关整体关闭。菜单及页面权限不代替后端身份、门店范围、开关校验。
- 合作方档案生命周期由平台管理：`DELETE /api/admin/v1/cooperation/partners/:id` 仅允许 `draft`、`rejected` 档案使用，页面必须二次确认；存在角色、结算账户、资源/车辆来源、经营关系、门店归属、询价/采购/服务单、分润或结算等业务引用时返回 409，禁止级联删除。默认自动渠道码可随无业务关联草稿一并删除，非默认渠道码视为业务关联。`active` 使用“停用”进入 `paused`，`paused` 使用“恢复合作”回到 `active`，`active/paused` 可使用“终止合作”进入 `terminated`；暂停和终止均保留历史，不提供物理删除入口。
- 服务目录提供只读支持流程信息，标准编码保持稳定，修改内容递增版本；`customerVisible=false` 按真实布尔解析。整备按启用套餐冻结执行价，不询价、不在发布时临时附加金额；采购验收和工单验收不得重复生成同项供应商应付。
- 本节是本批实施目标与契约调整记录，完成证据、未通过门禁及外部边界以 `docs/modules/cooperation/CHANGELOG.md` 本批最终记录为准，不能据此提前认定运行实例已更新。

> 当前数据库与历史数据边界（2026-10-14）：固定 `daodao_test` 已删除，写入型测试仅使用按次创建的 `daodao_test_run_*` 临时库；当前合同模板、业务 schema 和运行代码不再使用 VIN。历史 migration/changelog 作为演进证据保留，仓内可写归档和备份按用户确认范围清理，外部 OSS/第三方签署归档需在对应平台逐对象核验。

## 2026-10-15 供应商采购询价契约（历史记录，旧入口已退役）

- 平台接口：`GET/POST /api/admin/v1/cooperation/service-inquiries`；`GET .../options?serviceType=repair|maintenance|campsite|tour&storeIds=门店ID逗号分隔`；`POST .../:id/select`（`responseId/reason`）；`POST .../:id/cancel`（`reason`）。平台范围与 `cooperation.services.manage` 权限同时校验，沿用合作业务开关。
- 新建请求包含 `businessType`（`service|campsite|tour`）、`serviceType`、`serviceName`、非空 `storeIds/partnerIds`、`requirement.description` 和可选 `responseDueAt`；维修/维保使用 `service` 业务类型。整备 `cleaning` 明确拒绝。供应商须启用、覆盖全部询价门店，维修/维保具有有效服务能力，营地/旅游具有有效对应供应产品。
- 供应商接口：`GET /api/v1/cooperation/my-service-inquiries`、`POST .../:id/responses`（非负整数分 `priceCents`、`pricingUnit`、`note`）。由登录账号关联合作方，不接受请求自填其他主体。仅返回本人邀请及报价，不返回其他供应商响应、选定快照或内部采购理由。
- 平台发起维修/维保询价时必须选择有效的平台服务项目；营地/旅游询价必须选择有效的合作方供应产品，产品会绑定其供应商并自动收敛邀请对象。服务端再次校验服务目录/供应产品、供应商、业务类型和有效状态，并以规范项目/产品名称写入询价快照；旧请求未携带关联 ID 时仅允许服务端按业务类型解析现有标准/供应产品，不接受任意手填名称作为业务事实。
- 邀请即预建唯一响应，未报价金额为空；截止、取消、选定后禁止修改报价。回复、选定与取消锁定同一询价行串行处理；同一选定操作可幂等重试，不重复生成选定审计。选定冻结金额、单位、说明、回复时间及操作依据，不直接生成付款或供应商应付。
- PC 平台页面为 `/cooperation/service-inquiries`；合作方本人回复页面为 `/partner/service-inquiries`。有效合作方登录资料自动提供 `cooperation.inquiries.self`，不因此获得平台采购或档案管理权限；本人接口仍以实时有效账号绑定为准，主体停用后拒绝访问。页面展示本人受邀需求及报价、分页和状态筛选，元金额严格转换为整数分；截止、取消或选定后禁止编辑及提交，提交失败保留草稿并刷新服务端状态。选定报价后自动创建采购履约单，供应商可查看本人履约单、上传私有完工证据并提交完工，平台验收通过后才生成 `SupplierSettlement.sourceType=supplier_procurement` 应付；整备不进入此询价链路，继续使用固定价套餐任务。
- 维修/维保服务能力 `selected_stores` 未配置 `configSnapshot.storeIds` 时沿用合作方主体门店范围；显式数组是进一步限制，空数组、非数组或包含非法成员均不放行。无论能力是否配置全部门店，均不能超出主体覆盖范围。候选、发布、回复、选定使用相同判定。PC 档案保留整备服务能力登记，但报价候选和保存动作拒绝 `cleaning`，整备转固定套餐任务。

## 2026-10-15 门店归属与异地还车资格契约

- 门店唯一归属使用 `Store.ownerPartnerId`：直营店为空，代理商门店绑定 active 且具备 `distributor` 身份的合作方，合作商门店绑定 active 且具备 `store` 身份的合作方。既有 `CooperationPartnerStore` 继续表示服务覆盖/资源关联，不等同于门店唯一归属。
- `Store.supportsCrossStoreReturn` 表示门店是否进入异地还车候选范围；公共门店接口可按该字段筛选，并要求门店启用且坐标有效。最终订单创建仍必须由后端重新校验，不能只信任前端列表。
- 门店服务费与异地还车费属于增值费用中心维护的全国统一平台规则，门店页面只展示摘要和候选资格，不保存门店级费用例外。订单费用规则版本、距离和金额快照仍是下一阶段订单链路的必做项。
- `GET /api/admin/v1/stores/owner-partners` 支持 `storeType`、`keyword`、`page`、`pageSize`，用于主体候选的搜索分页；合作方档案的 `ownedStores` 与服务覆盖 `storeIds` 分开返回。

## 2026-10-15 合作车辆来源与固定整备任务契约

- 车辆来源继续由 `Vehicle.sourceType/sourceOwnerId` 表达：合作商、代理商、托管车主均可作为车辆来源主体；不增加产权方概念，代理商可以供车或经营平台分配车辆。平台统一录入车辆，合作方不自主新增车辆；跨城市、跨门店经营不自动改变来源，需保留调拨/关系历史。
- 车辆来源绑定的 `relationRole` 统一为 `vehicle_source`；代理商使用独立 `agency` 身份，代理商供车须同时具备有效 `agency` 与 `vehicle_source`，候选及保存均使用全部满足校验。`distributor` 只表示分销渠道，不能替代代理商或车辆来源资格。合作商供车仍要求有效 `vehicle_source`；托管来源绑定有效车主账号，不新增产权方。
- 车辆来源唯一权威为 `Vehicle.sourceType/sourceOwnerId`。通用合作资源接口禁止新增或停用车辆 `vehicle_source` 关系，统一从车辆库变更并同步关系；新订单来源归因须与权威字段匹配、主体和所有所需身份有效，遗留错误关系不能额外获得来源分润。停用主体/身份不改写既有订单快照。
- PC 与微信车辆档案约束托管来源变更。车主须为在用客户。存在未终止托管绑定时，改用其他来源或车主返回 409，应先在托管台账办理。选择相同车主可同步车牌，并保留合同、运营与付款状态。档案动作不能恢复已终止的历史绑定。档案与来源更新同一事务保存。
- 来源分成条款由 `PATCH /api/admin/v1/cooperation/partners/:id/resources/:bindingId/source-terms` 维护，需平台范围及合作档案管理权限；请求仅含 `basisPoints`（0–10000 或 null）、`effectiveFrom/effectiveTo`（带时区 ISO 时间或 null）、2–200 字 `reason`。仅更新当前权威来源对应的有效既有关系，车辆行锁后重新核验来源和资格，不允许新建、换绑或通过请求改写资源主体；与车辆来源变更竞争后不匹配返回 409。条款与变更前后审计同事务保存，不重算既有订单收益。
- 来源、经营分配和渠道推广是独立关系；代理商自供车记录为 `agency + 来源主体ID`，代理商经营平台分配车不改变原来源。平台通过 `POST /api/admin/v1/cooperation/vehicle-operating-assignments` 首次分配，通过 `POST /api/admin/v1/cooperation/vehicle-operating-assignments/:id/transfer` 显式转配，通过 `POST /api/admin/v1/cooperation/vehicle-operating-assignments/:id/end` 收回；同一车辆同一时刻最多一个有效经营分配，分配变更保留历史，且不改写 `Vehicle.sourceType/sourceOwnerId`。合作方账号通过 `GET /api/v1/cooperation/my-vehicles` 只读查看自己作为来源方或经营方的车辆，不能录入、修改或分配车辆。经营方需同时具备有效 `agency` 与 `operator` 身份；经营分配归因使用 `relationRole=operator`，订单结算可与 `vehicle_source`、`distributor` 同单生成独立分录并分别快照，不把所有分销主体批量迁为代理商。门店代理身份仍有另一批 `distributor` 契约，需明确交接同步，不能宣称身份全域迁移已完成。
- 平台经营分配查询接口为 `GET /api/admin/v1/cooperation/vehicle-operating-assignments`，仅需 `cooperation.partners.manage`，支持 `status`、`vehicleId`、`partnerId` 和分页；平台 PC 页面支持按车辆名称/车牌、代理商名称/编号搜索，候选请求遵守车辆列表分页上限。合作方本人工作台仍只使用 `cooperation.vehicles.self`。
- 整备使用 `ServicePackage` 固定套餐：套餐由平台配置服务项目、版本、适用门店、固定执行价和完工证据规则。发布 `cleaning` 工单必须指定门店和有效 `packageId`；禁止自填顶层 `packageSnapshot`，需求中内嵌快照会被服务端权威套餐覆盖；执行价必须等于数据库套餐固定执行价，验收后应付按独立的 `cleaning` 来源类型登记，不与维修/维保应付混账。工单发布后将套餐内容和版本写入 `requirementSnapshot`，不进入询价/报价流程。原平台及合作方服务报价写入口也拒绝 `cleaning`。
- 整备执行复用统一服务工单状态：发布、接单、上传私有证据、提交完工、验收通过或退回整改；维修工单仍可使用原有维修费用和供应商结算流程。整备完成后的外部合作执行应付与订单分润保持独立。
- PC 合作方档案、平台服务项目目录和服务履约中心的表格均提供明确的横向滚动边界，筛选工具栏允许换行，详情弹窗限制视口内纵向滚动；合作方详情按资料区域使用 Tab，避免所有关联表格同时撑开页面。
- 整备工单发布时不绑定 `executorDirectoryId`；移动管理端按门店、服务目录和执行主体范围展示所有可接整备任务，首位接单者在事务中写入执行主体和执行人。整备套餐明细从 `requirementSnapshot.packageSnapshot` 读取，移动端不得自行改写固定金额或服务项目。

## 2026-10-14 自有车托管核验车辆关联与合同 VIN 收口（已被全域清除决议取代）

- 自有车托管核验全流程以已选 `vehicleId` 关联车辆，不要求输入 VIN。PC 与移动管理端不显示或提交托管核验 VIN；后端继续校验申请门店、车牌、托管业务形态、可用状态及车主绑定。
- 本节早期收口记录曾保留车辆库 VIN、历史申请 VIN 和历史快照；该边界已被本文末的“VIN 全域清除契约”取代。当前以全域清除契约为准。
- 验证：后端电子合同测试 6/6、移动管理端完整单元/工具链/smoke 通过；均使用隔离临时测试库或隔离后端身份。HBuilderX/微信/支付宝产物、真机和君子签真实签署未在本轮验证。

## 2026-10-13 自有车托管核验车辆关联收口（源码已收口，端侧待验）

- 【历史快照，已被本文末“VIN 全域清除契约”取代】PC 与移动管理端核验不再要求录入 VIN；核验任务提交 `assetIntake.vehicleId`，后端按所选车辆校验申请门店、车牌、托管业务形态、可用状态及车主绑定。旧 `assetIntake.vin` 输入由严格校验拒绝。该历史记录中的“车辆库已有 VIN 可保留”不再适用于当前 schema、数据或运行契约。
- 移动管理端通过 /api/ops/v1/tasks/:id/hosting-vehicles 按任务加载候选车辆，仅当前指派的移动管理员能读取；非指派人 404，PC 管理员与普通用户 403。候选只含申请门店、车牌非空、已勾选托管、非退役且未被其他车主有效绑定的车辆，不返回 VIN、成本或私有资料。提交时后端仍在事务中重新校验。
- 核验照片、签名与合同附件须属于当前核验任务和操作员，不能直接复用车主申请上传的资产 ID。PC 浏览器 E2E、小程序真实 API 合同及移动端就绪/数据库身份 smoke 已通过临时库隔离编排；移动端 smoke 不执行现场核验业务流，HBuilderX/微信/支付宝产物和真机仍待验，因此不宣称四端全流程验收完成。
- 版本、证据及回滚边界见 `docs/modules/hosting/CHANGELOG.md`。

## 2026-10-10 品牌库图片与删除契约

- 品牌型号的 `images` 最多 5 张，`images[0]` 为主图。PC 列表展示主图缩略图并支持全部图片预览；编辑时“设为主图”将所选图片移到第一位，沿用 `PATCH /api/admin/v1/brand-models/:id` 保存完整顺序，不增加独立主图字段。取消固定角度标签，图片顺序不代表拍摄角度。
- 新建车辆必须选择品牌型号，复制其当前图片顺序，车辆 `image` 沿用第一张图片；品牌资料更新不覆盖已录入车辆的独立图片与详情。品牌型号新增与编辑维护 `rentalBasePriceCents`（分/日）；日租基础价是品牌型号的共享字段，车辆只读展示关联型号的当前价格，车辆创建和资料编辑不接受独立价格写入。车辆品牌、型号、车型须与关联型号一致；订单报价按当次型号价格生成并冻结，续租沿用原订单快照中的基础单价。
- `DELETE /api/admin/v1/brand-models/:id` 沿用 PC 管理员及 `vehicles.manage` 门禁。型号不存在返回中文 404；被 `Vehicle`、`SalesListing` 或 `SalesTransactionOrder` 引用时返回中文 409；无引用时删除型号和该型号自身的媒体引用，保留媒体资产及 OSS 对象。托管不直接引用 `BrandModelProfile`。
- 删除与商城车源、销售订单的型号引用创建使用同一型号行的互斥/共享锁，引用创建在锁内验证型号仍存在。上传 `gallery` 追加到末尾，达到 5 张时返回中文 409，保留既有主图及全部图片；`cover` 明确指定新上传图片为主图，放在首位并最多保留 5 张。
- PC 上传或保存期间禁止主图重排、移除图片和离开编辑器；删除前显示中文确认，取消不发送请求，拒绝删除保留列表记录，删除末页最后一条后回到有效页。
- 本批不改变数据库 schema 或小程序、移动管理端的 API 字段。验证及回滚记录见 `docs/modules/vehicles/CHANGELOG.md` 的 `v2026.10.10-brand-library-images-delete`。

## 2026-10-10 车辆详情富文本媒体上传契约

- PC 管理端车辆详情富文本只提交 `Vehicle.richContent`（RichContentDocument JSON）；图片和视频节点必须带 `assetId`，并在保存前完成上传。
- 已有车辆/品牌型号使用 `POST /api/admin/v1/vehicles/:id/assets/upload?purpose=detail|video` 或对应品牌型号接口；`detail/video` 只建立 `FileAssetReference(field=richContent)`，不更新主轮播 `images/image`。
- 新建车辆/品牌型号使用 `POST /api/v1/media-upload-sessions` 创建公开 `detail`、`video` 会话，再向 `.../:sessionId/assets` 上传；保存请求透传 `mediaUploadSessionIds`，后端校验当前 PC 管理员、用途和业务域后晋升稳定对象，并同步改写 `richContent.assets[].url` 及节点 HTML 地址。
- 车辆与品牌型号的 `detail` 草稿上传会话最多 50 张图片；其他业务域及其他用途的草稿会话仍最多 9 个媒体。上传入口和保存晋升使用同一额度策略，每个会话累计大小仍最多 100 MB。详情图片与视频使用独立会话，主轮播图仍最多 5 张。
- 本额度约束新建资料的草稿上传会话，不将已有车辆/品牌型号的实体直传或整篇详情改为总共最多 50 张；响应字段、数据库 schema 与各端资料结构均不变。2026-10-11 额度修正的验证记录见车辆及媒体模块的 `v2026.10.11-vehicle-detail-session-quota`。
- 草稿会话、资产引用和最终业务资料共用数据库事务；任一媒体晋升或资料保存失败时，逆序还原已移动 OSS 对象，数据库撤销全部绑定与资料写入。缺少会话的草稿地址（含无引号 HTML、实体转义或百分号编码）拒绝保存；同实体重试可重写已绑定媒体地址。新建 POST 响应丢失后的请求级幂等恢复尚未提供，应先查询已保存资料。
- 三处车辆编辑器在保存期间禁止编辑和新增媒体；新增车辆清空选填品牌关联会保留当前媒体会话，真正切换品牌资料则隔离旧草稿。保存前须等媒体上传结束。
- 车辆主图仍使用 `cover/gallery` 用途并更新主轮播；运营归档详情不开放公开内嵌媒体，私有附件继续走运营附件接口。取消未保存草稿由媒体会话过期清理回收。

## 2026-10-10 媒体晋升管理契约收口

- `GET /api/admin/v1/media-library/promotions` 支持 `status=pending|processing|failed|completed`、`page` 和 `pageSize` 查询，必须同时具备 `content.page_decoration.manage` 与 `pc_admin` 角色；返回任务状态、尝试次数、租约和分页信息，不返回独立的 promotion 审计明细或 `lastError` 诊断字段。
- `POST /api/admin/v1/media-library/promotions/:id/retry` 仅允许 `failed` 任务，body 必须为严格对象 `{ reason }`，reason 去空格后长度为 2–300；同样要求动作权限和 `pc_admin`。服务层锁定 job、业务记录、上传会话和资产，校验 operation key、操作者、归属、有效期、OSS key 和引用状态，发现业务已变更时返回 stale/冲突错误，不恢复旧任务。
- 成功重试将任务恢复为 `pending`，清除租约/错误并更新业务媒体状态；同时写入 `AdminAuditLog`，`action=media.promotion.retry`，保存操作者、原因和前后状态。后台 worker 继续消费 pending job。
- PC 媒体资源中心已接通状态筛选、刷新、失败任务单条重试和审计提示。独立 promotion audit list、死信批量处置、reconciliation 指标、CDN 私有源访问及外部客户端/生产第三方验收仍是后续边界；生命周期规则已在专用测试桶配置并回读，自动删除需等待策略窗口复测。

## 2026-10-09 持久化媒体晋升任务与社区/托管状态

- 托管旧车申请和社区草稿发帖在创建业务记录的同一数据库事务中写入 `MediaPromotionJob`，上传会话进入 `promoting`；OSS move 在事务外由请求首次尝试和后台 worker 执行，短事务 finalize 同时写入稳定 `objectKey/path/url`、全部 `FileAssetReference`、上传会话 `bound` 和业务媒体状态。
- `MediaPromotionJob` 保存 `operationKey`、`requestHash`、计划、尝试次数、`nextAttemptAt`、租约和错误；租约到期可接管，旧租约不能覆盖新租约。相同操作键且参数一致返回原业务记录，参数、操作人、实体或资产计划漂移返回 409。
- 媒体晋升重试期间 `mediaStatus=pending`，失败为 `failed`，归档完成为 `ready`。社区归档始终私有，仅存资产标识。
- 过期媒体清理会跳过仍由 `pending/processing` promotion job 持有的 `promoting` 会话，避免清理正在重试的草稿或稳定对象。此机制已在隔离 `_test` 数据库契约和单元测试中验证，不代表 CDN 私有访问控制已经修复。

## 2026-10-09 OSS 浏览器媒体验收与事务补偿

- OSS move 对目标 `PUT`/源对象 `DELETE` 的响应丢失采用内容核对、404 探测和可重试语义；托管旧车申请在外层 Prisma 事务异常回滚时按 move journal 逆序补偿已完成的对象迁移。该机制覆盖已观察到的业务异常回滚，不代表进程崩溃后的完整 after-commit/outbox 对账。
- PC 媒体资源中心在临时隔离 `_test` 数据库和专用测试桶完成 Chrome 流程：登录、OSS 连接测试、1px PNG 上传、刷新后 `storageProvider=oss`/`mirrorStatus=synced`、公开 URL 字节和 PNG 签名、OSS 目录查看、UI 删除以及刷新后对象 key 消失；结果为 `upload/refresh/publicBytes/ossListed/uiDelete/ossDeleted=true`。
- 验收只从 `daodao_dev` 读取 OSS `SystemConfig`，未向项目库写入；临时数据库、容器、端口和测试对象均已清理。当前 CDN 对私有对象匿名返回 200/hash 一致仍是外部配置阻断。

## 2026-10-09 OSS 媒体全域收口验收续增

- 媒体私有读取按真实业务外键和稳定对象目录匹配：订单异常分别使用订单 ID/异常报告 ID，车辆运营使用车辆 ID，托管签署资料使用已完成 `hosting_verify` 履约任务 ID；旧目录、错实体、错用途和错误 intake 均拒绝。媒体库 folder、sync、delete 及清理审计对非平台管理员的私有资产和审计记录返回 403；删除事务使用锁定事务客户端；promotion/cleanup 通过 `promoting` 状态和锁后复核避免孤儿草稿对象。
- 自动化证据：后端媒体/上传/引用/售后/财务 8 个文件 65 项通过；媒体库/履约/服务工单 3 个文件 13 项通过；媒体引用安全 11 项、媒体库私有权限 1 项、后端 typecheck 通过。该历史批次曾使用 `daodao_test`；当前必须使用每次新建的 `daodao_test_run_*` 临时库，不能写入 `daodao_dev` 或既有 `daodao_test`。
- 真实 OSS 专用桶业务探针：用户驾驶证和支付转账凭证上传 2/2 成功，应用归属读取 2/2 返回 200，跨账号 2/2 返回 403，匿名应用请求 2/2 返回 401，OSS endpoint 匿名请求 2/2 返回 403，ACL 均为 `private`，对象清理 2/2 成功。随后对唯一测试对象补做了响应内容核验：`media.daodaorv.com` 匿名请求返回 200、`text/plain`、23 字节，SHA-256 与刚上传的私有对象完全一致；随机不存在 key 返回 404 XML。因此已确认 CDN/源站公开暴露私有对象，必须修复访问控制并复测，不能宣称私有媒体生产级隔离完成。
- PostgreSQL 本地运行时由 `daodao_dev` 提供开发服务；固定测试库已删除。自动化不得写入 `daodao_dev`；后端契约和真实 HTTP 测试须每次创建 `daodao_test_run_*` 临时库，核验后端身份并仅清理本次库。
- 浏览器上传/刷新、HBuilderX、微信开发者工具、真机、微信/支付宝生产支付、君子签生产回调和生产数据库迁移仍是独立验收边界。

## 2026-10-08 OSS 媒体全域收口续接

- 用户资料更新使用 `avatarAssetId`；头像上传响应中的 `assetId` 是唯一业务写入值，`avatar` 仅是由关联公共资产派生的展示字段。用户证件、订单异常、转账凭证和车辆运营附件的新写入均使用 `assetIds`，私有读取必须经过后端业务归属、账号和数据范围校验。
- PC 车辆运营/退役表单和 API 不再提交 `attachments` URL；小程序完善资料与编辑资料不再提交本地临时头像路径。旧记录的 URL/数组只作为历史读模型，不作为新写入口。
- 本历史节点曾使用固定的 `daodao_test`；当前后端契约测试已改用一次性临时库，保留库不得自动改写。真实 OSS 桶、浏览器/HBuilderX/真机和生产第三方回调仍未验收。

## 2026-10-03 租赁订单库存确认、支付和改价契约

- `Order.inventoryDecisionStatus`（`pending/confirmed/rejected`）独立表示后台库存决策，不能用支付状态替代。
- `paymentDeadline` 只表示支付截止时间；用户可在库存确认前或确认后支付。超时取消释放车辆锁，已支付订单生成原路退款待处理记录。
- `pricingVersion` 与最新 `actualAmount` 共同表示当前价格；历史支付流水不可变，差额使用补款或退款流水。
- `totalAmount/actualAmount` 不包含押金和违章押金；两者属于预授权/保证金。
- PC 负责库存决策和改价；小程序展示最新金额、库存结果、补款/退款状态；移动管理端只消费可履约订单。

## 2026-10-02 车辆描述字段统一为 description（删除 detailHtml）

- `GET /api/v1/vehicles/:id`：响应只返回 `description`（富文本 HTML），不再返回 `detailHtml`。后端删除 `buildVehicleDetailHtml` 伪生成函数。
- `Vehicle.richContent`（RichContentDocument JSON）为车辆详情的唯一可信来源；PC 仅在编辑器边界转换 HTML，小程序按结构化节点渲染。
- 小程序 `detail.vue` 修复空详情时保留旧缓存的问题：`applyVehiclePayload` 中 description 不再回退到 `vehicle.value.description`，payload 为空即为空。
- PC 管理端新增车辆表单（`VehicleCreateDrawer.vue`）和品牌库编辑表单（`BrandModelLibraryPage.vue`）的说明字段从纯 `textarea` 升级为富文本编辑器（B/I/列表/图片/视频/清空），提取 `composables/use-rich-text-editor.ts` 消除重复；上传中禁止保存。
- 品牌型号资料修改不影响已创建车辆的 description（车辆 description 来自创建请求体，不是 profile 复制）。
- 无 schema 变更；无兼容层（项目未正式运营）。

## 2026-10-02 商城卖车申请与寄售委托关联

- `POST /api/v1/mall/sell-applications`：同一账号、同一真实车辆存在 `submitted/reviewing` 申请时返回中文 409；事务按账号和车辆串行检查，防止同时提交产生重复申请。
- `POST /api/admin/v1/mall/sell-applications/:id/consignment-mandate`：输入可选 `storeId/evaluation` 和必填 `reason`；仅待处理申请可建立委托。委托以 `applicationId` 唯一外键回溯申请，事务锁定申请并将其置为 `reviewing`，重复或并发请求返回 409。
- PC 寄售工作区消费上述接口。文本车辆申请的幂等、完整选择器和签署链仍需继续核验；此节点不代表商城一期交付完成。

### 寄售 PDF 授权协议

`pending_authorization` 委托允许创建匹配的已发布 PDF 模板合同，创建草稿不改变委托状态。授权复核接口可提交 `authorization:{method:'electronic_contract',signedContractId,validUntil,scope}`；后端仅消费当前委托、车主及门店匹配且状态为 `signed/preserved` 的合同，合同经办人不能自行复核。草稿、未签署、其他委托合同和过期授权均拒绝；供应商真实签署仍需独立验收。

PC寄售工作区提供本委托已签协议选择、纸质协议上传、授权范围/有效期和付款凭证文件上传；准备协议时带入委托及车主关系进入合同中心。合同中心按模板真实业务类型提交，销售为买方/卖方，寄售为委托人/运营方。

权限分离：申请/委托读取用 `mall.consignments.view`，建立委托、评估及普通状态动作用 `mall.consignments.manage`，`status=authorized` 用 `mall.consignments.review`；结算及付款保留独立财务动作权限。上述权限当前仅支持平台数据范围，门店委托范围仍待完善，不宣称四端权限全部完成。

销售建单现在要求真实买方账号；后端校验账号存在，寄售车主不能同时作为买方。PC建单以客户账号选择器提交 `buyerAccountId`，预售仍使用车型选择器且不创建车辆。

移动管理端交付任务不再要求现场人员手填凭证 ID：`POST /ops/v1/mall/deliveries/:id/evidence/upload` 按本人/门店任务范围上传受控凭证，返回 `assetId`；完成交付接口只接受该任务、该人员上传的凭证。看车结果仍要求本人分配、门店范围和 `expectedVersion`。

PC销售交易页已接入过户凭证上传/登记和交付登记：二手车、寄售成交可上传受控过户文件后调用 `transfer-evidence`；已支付订单可调用 `delivery`。后端仍按订单、车辆锁定、寄售状态和幂等财务事件校验；交付登记不代表银行付款或外部过户已完成。

卖车申请图片使用 `POST /api/v1/mall/sell-applications/:id/images`，仅允许申请所属账号上传 JPG/PNG/WebP，服务端把受控图片追加到申请的 `imageUrls`，最多20张。小程序卖车页先提交申请，再逐张上传车辆图片；不接受任意外链作为已核验凭证。

## 2026-10-01 PC API 类型按业务域拆分

原 `admin-console/src/api/types.ts` 的612个接口/类型声明迁至 `src/api/types/` 下27个域文件，120处源码/测试调用方同步改为直接域导入；旧聚合文件已移除，无长期兼容转发。声明逐项对比612个全部保留且内容无变化，PC类型检查、全量测试、覆盖门禁和构建通过。

本批不改变后台API、金额单位、状态、权限和小程序共享车辆类型事实源；拆分文件只使用type导入，不引入运行时循环依赖。后端业务大路由和车辆大页面尚未完成拆分，第三方/真机/生产验收不由类型检查替代。

## 2026-09-30 合作服务、履约与售后统一服务工单实施续增

- 合作预约输入中的历史 `pickup`/`return` 只在来源快照中保留；统一服务事实、服务能力和工单编码统一为 `handover`，不创建新的 `pickup`/`return` 目录项。
- 合作方小程序服务目录只返回当前合作方具备且在有效期内的可见能力；预约列表补充统一工单号、工单状态和验收摘要。
- 统一工单指派、取消、退回、PC验收、移动端接单、整改重接和提交完成均写入 `AdminAuditLog`；PC验收冻结 `acceptanceSnapshot`。
- 新增移动管理端 `POST /api/ops/v1/service-work-orders/:id/rework-accept`；接单和完成的状态更新与审计在同一事务内完成。
- 本轮专项后端服务目录/合作能力/合作预约/统一工单测试 13 项通过；小程序 UI 单元测试 137 项通过。微信开发者工具、真机、Docker 最新构建和生产迁移仍需独立验收。

## 2026-09-29 合作服务、履约与售后统一服务工单

- 统一服务目录 `ServiceCatalogItem` 是服务编码、名称、业务线、客户可见性和版本的唯一来源；合作方档案通过 `CooperationPartnerServiceCapability` 维护“能提供什么服务”，不再在合作服务预约、执行主体或售后页面重复录入服务定义。
- `CooperationServiceOrder` 继续保存预约、付款责任方、授权确认、停车/取还车事实和合作账单；确认后通过 `workOrderId` 关联统一 `ServiceWorkOrder`。它们不是同一张表，也不合并合作收费与执行应付。
- `ServiceWorkOrder` 是维修、清洁、维护、检查、救援和异常跟进的统一执行工单。`sourceType/sourceId/sourceNo` 冻结来源并唯一幂等；来源可为合作服务预约、订单售后异常或人工运营。`FulfillmentTask.serviceWorkOrderId` 回链现场动作与验收。
- 执行链路统一为“来源对象 → 服务工单 → 现场任务/执行主体 → 验收 → 对应结算”。合作服务收费、执行应付、售后费用和分润仍分别记账，不合并台账。
- 小程序预约响应增加 `serviceCode/serviceCatalogVersion/workOrderId/workOrderStatus`；移动管理端工单响应增加服务编码、来源类型和来源编号。旧历史工单只读保留，迁移不改写已冻结金额和主体快照。
- 验证边界：后端与 PC 类型检查已通过；数据库迁移、四端构建、真实浏览器、微信开发者工具、真机和生产迁移仍需后续验收。

## 微信原生客服文本回调

- 微信 `GET/POST /api/integrations/wechat/customer-message/:channelAccountId` 沿用渠道 Token 和 GET 验证。`WECHAT_SECURE_APP_IDS` 中的应用由服务端注入 `WECHAT_ENCODING_AES_KEY_<AppID>`，POST 仅接受 JSON 安全模式，验签、解密、核对应用和五分钟时效后按 MsgId 分派客服文本或按 trace_id 分派图片检测结果。其他账号保持明文客服模式。
- 管理端通过 `POST /api/admin/v1/conversations/{id}/replies` 使用该会话绑定渠道的凭据发送原生微信回复。`sendStatus` 可为 `pending / sent / failed`，其中 `sent` 表示微信 API 受理。缺少渠道配置时，小程序公开入口返回 `available: false`。

## 2026-09-25 统一接待 V0.2 PC 消费契约

- PC 页面入口：`内容与社区 → 统一接待`，路由 `/customer-service/reception`。
- 页面继续消费下方 V0.1 的 6 个后台接口；没有新增渠道侧接口，也没有修改响应契约。
- 列表固定查询 `status=open`；回复写入 `ConversationMessage(direction=outbound, authorType=admin)`，界面明确标记为本地模拟回复。
- Inquiry 表单把城市、日期、人数、车型偏好写入既有 `details` JSON；确认时把状态更新为 `confirmed`。
- 关联订单仅跳转现有 `/orders/{orderNo}` 详情页；不触发订单创建、状态变更或支付行为。
- development/test seed 使用 `manual`、`wechat_demo`、`alipay_demo` 三种演示来源；`wechat_demo` 和 `alipay_demo` 不是正式渠道枚举或渠道已接入的证明。

## 2026-09-25 统一接待 MVP 后台契约

- `GET /api/admin/v1/conversations`：按 `status/channel/keyword/page/pageSize` 查询会话。
- `GET /api/admin/v1/conversations/{id}`：读取会话、客户身份、可空订单上下文、咨询信息和消息时间线。
- `GET /api/admin/v1/conversations/{id}/context`：读取客户、订单和咨询上下文。
- `POST /api/admin/v1/conversations/{id}/replies`：写入后台人工回复；已关闭会话返回 409。
- `POST /api/admin/v1/conversations/{id}/close`：关闭会话，重复关闭幂等成功。
- `PATCH /api/admin/v1/conversations/{id}/inquiry`：创建或更新最小咨询需求。
- 上述接口只对 PC 管理员开放，并复用 `content.customer_service.manage`；写操作进入 `AdminAuditLog`。
- 本节点不新增小程序或渠道侧接口，不接收微信/支付宝回调，不改变订单、支付、履约和既有 `UserFeedbackTicket` 契约。

## 2026-09-28 内容录入简化

PC 管理端的“租车须知”和“帮助文章”录入统一采用列表加抽屉编辑：租车须知日常只录标题和正文，帮助文章日常只录分类、标题、正文和发布状态。排序、热门、摘要、步骤、图片等字段继续由既有接口和数据结构承载，编辑器不主动清空历史值。小程序仍读取原规则和帮助文章接口，本次不改变客户端展示契约。

## 2026-09-23 租车须知三页内容

用户端新增 `/pages/business/rental-rules/index`，复用 `/api/v1/rules/rental?productType=vehicle` 的真实规则数据，按“房车指南 / 流程手续 / 预订须知”三页展示；首页租车表单下方提供“租车须知”入口。规则区块支持 `images` 图文资源数组，PC 内容配置页“内容与社区 → 租车须知”沿用原有权限和接口，并可通过内容资源上传接口上传图片后保存。现有订单确认页弹窗继续读取同一数据源，避免重复维护。

## 2026-09-22 合同与协议中心（当前口径）

PC唯一入口为“系统管理 → 合同与协议中心” `/system/contract-center`，按 `tab=templates|records|connection` 展示模板与协议、签署记录、电子签对接。旧 `/system/contracts` 与 `/system/contract-templates` 分别跳转签署记录和模板页签。系统配置中的电子合同页仅保留跳转；帮助与反馈中的旧文本协议仅供历史查询，其 POST/PATCH 写入入口已移除。

模板资产与签署实例职责分开，但使用同一模板登记源。模板上传要求已登记业务、整数版本和15MB以内的PDF文件（检查文件头，内容、表单域与签署位置仍需人工核对），保存在合同私有目录的templates子目录。同一版本不能覆盖；发布须确认核对，电子签模板必须绑定君子签PDF模板编号，阅读协议无需供应商编号。发布后不可改绑，修改需新版本。模板保存使用事务锁防止并发更新丢失；新车/二手车/寄售可维护模板，但签约业务创建仍只开放租赁和托管。

合同创建必须传templateVersion，引用已发布且绑定供应商的模板；冻结本地资产ID、PDF摘要、模板版本、供应商编号与必要业务参数。普通租赁仅从订单及车辆生成orderNo、tenantName、tenantIdentity、vehicleId、vehicleName、vehiclePlateNumber六个字段，不采信客户端覆盖值，不加入油量、里程及金额。发起前再次检查冻结PDF文件摘要；未绑定资产的旧草稿不能继续发送，需准备新版本；已签历史合同查询与归档不变。

小程序登录、注册和设置中的用户协议/隐私政策旧阅读地址现打开统一发布PDF，公共读取只允许user_agreement和privacy_policy。未发布时明确提示，不回退旧帮助文本。打开 PDF 不产生同意或电子签记录。本人主动确认按以下契约独立留痕。

#### 2026-12-22 本人协议确认（仅限隔离契约测试）

- 匿名 `GET /api/v1/agreements/published` 返回 `data.consentRecordingEnabled: boolean` 和 `data.documents[]`。布尔值与三端本人路由共用同一启用判定，不暴露账号、环境或判定细节。仅为 true 时调用本人接口，关闭时保留公开阅读。文档每项为 `{businessType,title,version,pdfPath}`。文种限服务协议 `user_agreement` 和隐私政策 `privacy_policy`。未发布时版本和路径均为 null，已发布取该文种最高发布版本。路径相对 /api，PDF 响应头 X-Agreement-Version 标明实际版本。生产仍可公开阅读。
- 小程序客户、PC 员工、移动员工分别在 `/api`、`/api/admin`、`/api/ops` 下使用 `GET /v1/agreements/me` 查询、`POST /v1/agreements/me` 确认。仅使用当前会话本人，员工跨管理端共享本人记录，无组织代签或他人查询。普通开发和常规测试默认关闭本人读写，生产强制关闭。有效会话访问关闭的本人接口返回 503，匿名目录和已发布 PDF 仍可读。
- 登录后先查。每次仅提交 `{businessType,version,confirmed:true}`，版本为当前已发布整数。相同账号、文种和版本重试保留首次动作、来源与时间。400 表示输入无效，401/403 表示会话或身份无效，409 表示未发布或版本已变。部分成功不回滚，失败后重查，版本变化清空选择并重新展示，禁止自动替换版本提交。切换账号清空选择和记录并丢弃前一账号在途响应。PC 请求仅允许同一发起会话共享刷新和重试。若切换账号，旧请求的 401 不得触发新账号续期或重发，旧刷新结果不得改写或清除新会话。
- 两个本人接口均返回 `data.documents[]`（businessType、version、status）和 `data.records[]`（businessType、version、action 固定 confirm、confirmedAt 为服务端 ISO 时间、source 为 miniprogram/admin/ops）。未发布为 unpublished 且 version 为 null，首次为 required，当前版已确认才为 confirmed。若上次确认后存在任一重大版本，为 reconfirm，即使其后还有普通版也须主动确认当前版。其余新版本为 updated，仅提示，保留真实历史版本。
- 管理端沿用 `POST /v1/system/contract-templates/publish` 的原权限。仅上述两文种可逐版本传布尔 requiresReconfirmation，缺省为 false。已发布版本标记不可更改，禁止补发低版本，冲突返回 409。三端封装为 getPublishedAgreements、getMyConsents、confirmMyConsent。
- 不补历史，不新增站内撤回接口。留存期限、注销后的删除时点和备份清理策略待确定。`docs/modules/contracts/drafts/20261222000100_agreement_consent/` 下的 `model.prisma` 和 `migration.sql` 仅供隔离验证，常规 schema 和 88 项正式迁移不含该模型或表。`npm test --prefix backend -- tests/agreement-consents.contract.test.ts` 先核对本机一次性库名与测试连接，单独加载 SQL 草案，再将已核对的库名作为 `buildApp` 的 `consentDraftDatabase` 选项显式传入。仅测试环境、允许测试写入、隔离标识有效、连接与实际库名匹配且草案表存在时启用。普通启动不传该选项。`node scripts/verify-w0-migrations.mjs` 使用另一个一次性库验证正式迁移与常规 schema。

供应商凭证与开关仍由后端环境配置，界面只展示准备情况并提供已有沙箱检查。PDF不会自动上传到君子签，供应商模板内容、表单域和签署位置需人工核对；生产签署、企业认证、公网回调与小程序真机PDF打开尚需独立验收。本条优先于此前“上传模板已全面用于签约”的过度表述。


## 2026-09-21 PC菜单归位与结算聚合入口

仅改变PC导航及查询编码，不改变后端表、金额、权限动作或小程序/移动管理端业务接口。

- `/finance/settlements`统一入口：`tab=receivables`使用`cooperation.finance.view`；`tab=commission`使用`commission.manage`；`tab=suppliers`使用`finance.view`。入口允许其中任一原权限，页签分别校验且只挂载选中内容；合作/分润页签继续受既有开关约束。本人收益权限不会获得平台结算权限。
- 旧`/finance/cooperation`、`/finance/commission`、`/finance/commission-statements`跳转至对应页签；结算单定位使用`tab=commission&panel=statements`。后台API不更名。
- `/mall`为商城销售分类管理；旧`/finance/sales-orders`跳转兼容。销售订单接口按上述五项平台专权校验。已有角色存储行需另行审批增量授权，禁止覆盖已有权限。
- 查询统一使用可选字符串参数编码，省略undefined、null及空字符串。车辆选择器每页50，继续加载至pagination.total；销售/结算单每页20。
- 分润列表增加已审核且未入批分录选择，生成调用原`POST /admin/v1/commission/settlement-batches`；同主体、同身份、金额正数以及未入批条件仍由服务端强制核验。已入批分录不再显示单笔入钱包按钮。付款统一从明细抽屉填写流水与上传凭证，实际银行能力不变。
- 当前商城页面只消费已有SalesTransactionOrder，不把租赁车辆上下架当作商城商品发布，也不将成交金额等同平台收入或车主结清。


## 2026-09-21 销售类分润契约边界

寄售规则接口只保存版本化合作规则和主体快照，不生成销售收入、分润分录或供应商应付；购车托管申请接口只处理申请与审核，不等同销售订单。新车成交、二手成交、寄售成交和配件交易必须先建立独立订单、支付/退款、交付和结算契约，才能接入统一分润接口。申请、展示或规则配置页面本身不代表产品线已具备可结算能力。

## 2026-09-21 冲正流水不可复用

同一应付下，已冲正的退回款记录不能再按原流水号幂等返回；再次登记必须使用新的可追溯编号。未冲正记录仍保持原有幂等语义。该规则避免冲正后旧记录被误当作新到账，专项测试通过。

## 2026-09-21 退回款全局流水防重

退回款登记现在同时按同一应付和全局银行流水号防重；同一流水已登记到任何供应商应付后，再分配到其他应付返回409。该校验防止一笔到账被拆分伪造成多笔回收，仍不等于银行渠道自动核验；跨应付真实部分收款若业务确实存在，必须由财务先拆分并使用不同可追溯分配编号，当前接口不支持自动拆分。

## 2026-09-21 退回款核销错误冲正

新增 `POST /api/admin/v1/supplier-settlements/:id/recoveries/:recoveryId/reverse`。只有已核销记录可冲正，冲正锁定应付、保留原到账凭证/流水/复核记录并写入审计，状态改为`reversed`；同一记录不能重复冲正。列表只累计approved记录，冲正后恢复`recoveryDueCents`，不改原付款金额、不触发资金退回。PC支持冲正并展示原因。专项与Edge验证通过；冲正后的重新登记和银行流水对账仍需正式流程。

## 2026-09-21 供应商退回款登记与核销（历史记录，旧入口已退役）

新增平台财务接口：`GET/POST /api/admin/v1/supplier-settlements/:id/recoveries`、`POST .../recoveries/:recoveryId/review`及该应付的`recovery-proofs`上传/鉴权下载。登记必须提供到账流水号、金额、时间、当前应付所属凭证和说明。相同应付的相同流水号幂等，内容变化拒绝；同一凭证不能重复登记。提交仅为pending，复核通过才计入已核销金额，驳回不改变余额；复核时重新检查余额并锁定应付，防止并发超额。

供应商应付列表新增`recoveredCents`，`recoveryDueCents=max(0,paidCents-approvedCents-recoveredCents)`。原付款与报价不改写；核销是人工到账确认，不调用银行收款接口。凭证只能通过财务鉴权且属于当前应付、已关联登记的接口读取，公开目录禁止访问。PC应付行新增退回款核销对话框，支持上传、登记、复核/驳回及下载凭证。流水防重范围为同一应付，跨应付合并收款分配与银行对账尚未实现，不以此宣称银行自动核验完成。

## 2026-09-21 财务凭证公开地址封闭

供应商付款凭证原有鉴权接口不能阻止直接访问公开上传目录。本轮静态文件策略禁止公开读取`supplier-settlement-*`及预留`supplier-recovery-*`目录，包括编码和大小写变体；原文件及数据库记录保留。上传响应不再返回公开地址，改为受保护的批次凭证接口地址；只有已绑定该批次的凭证可通过财务权限读取，响应为private/no-store。实际上传测试验证公开404、未登录401、未绑定404、绑定后文件内容一致。普通产品媒体不受此规则影响。退回款登记与核销现已接入该受保护目录，当前接口与边界见本页最新节点。

## 2026-09-21 未付款供应商批次撤回（历史记录，旧入口已退役）

新增 `POST /api/admin/v1/settlement-batches/:id/cancel`，平台财务填写撤回原因。仅draft/approved且全部明细未付款时可撤回；批次保留为cancelled，应付明细解除批次关联，金额不变，可退费调整后重新组批。审计保存撤回前状态、总额与明细快照；批次详情通过cancellation字段展示原因和历史明细，不以已释放的当前关系伪造历史。

付款登记与撤回先锁相同批次，避免并发同时成功；已付款和已撤回均拒绝再次撤回。PC批次行新增撤回按钮和历史详情。实际资金退回、收款凭证及核销仍不属于撤回操作。

## 2026-09-21 供应商退费调整复核（历史记录，旧入口已退役）

新增财务权限下 `GET/POST /api/admin/v1/supplier-settlements/:id/credits` 与 `POST .../:creditId/review`。提交供应商确认的退费金额、编号与依据；同应付同编号幂等，内容不同拒绝。提交不改金额；通过复核才减少当前应付，驳回保留原金额。保留原报价、实际付款与批次付款记录，以及申请人、复核人、意见和时间。已付大于调整后应付时返回 `recoveryDueCents` 待追回，未付返回 `remainingPayableCents`，不登记虚假收款。PC供应商结算行新增退费调整入口和待追回列。

金额上限在复核时重新核验，行锁防止并发重复调整。未付款批次内的应付禁止通过调整以免改变已复核付款金额；批次撤回重组与退回款人工登记已由后续节点实现，正式银行核验仍待完成。零应付不能新建付款批次。客户退款不自动变成供应商退费，亦不自动触发该调整。数据库迁移新增独立调整记录表，不回写历史数据。

## 2026-09-21 底价与余额页面操作验证

Edge隔离回归已验证营地/旅游供应商搜索、绑定产品底价新增及编辑，实际调用底价保存接口并核对数据库金额和版本；平台分佣后余额及禁止入钱包按钮展示亦通过。该验证使用隔离分录，不冒充真实支付创建分录；供应商退款核销、正式对账、真机及生产仍待验收。

## 2026-09-21 平台分佣后余额

平台分润列表新增仅供平台管理员的 `platformBalance`，包含经营分录扣退款后的 `operatingCents`、额外来源/渠道分佣扣调整后的 `extraCommissionCents`、两者之差 `retainedCents`。方案B以归因快照确定额外分佣主体，同订单分录完整读取，不受列表分页/主体/状态筛选影响；方案A已在平台分录扣减，不再次扣除。服务工单来源快照同样支持。缺少明确方案语义或必要分录时为null，PC/CSV提示待核对；负余额不截断。CSV新增平台余额列，原有列顺序保留。

该余额不包含不可分润收费、供应商应付和其他运营成本，不称为最终利润；用户本人收益接口不返回该字段。原始分录与钱包结算规则不变。专项22项通过，覆盖退款调整、方案A/B、服务来源、缺失快照、筛选分页及CSV。

## 2026-09-21 分润排除项快照读取修复

PC分润列表和用户本人收益接口统一通过收费项白名单读取排除项，兼容原始数组、`feeItems`包装和实际结算结果的`excludedItems`汇总。此前实际结算结果未携带原始数组，两个接口可能把排除金额误报0。修复只影响展示，不改变订单分润基数或历史分录；任何成本字段不随排除项返回。测试覆盖真实计算器输出、旧格式、无效金额、PC和用户接口结算快照。

## 2026-09-21 平台经营分录不可入钱包

分润列表及CSV的 `payableCents`/可结算金额对平台主体或平台角色统一为0；保留原始经营金额用于内部核算。结算接口明确返回409，PC隐藏平台分录的入钱包按钮。该调整不修改原始分润金额，不重算历史记录；方案B的毛收入、额外支出与净收益汇总仍待补齐，不应把所有分录金额相加当成可支付金额。契约覆盖列表、CSV、结算拒绝及无新增钱包流水。

## 2026-09-21 供应商资源有效期与新订单准入

营地/旅游底价保存要求当前产品存在有效的供应商资源关联，主体和供应商身份均有效，且关联处于生效区间。新订单冻结底价时再次核验全部有效底价对应的供应商关系；任一失效则拒绝下单并返回通用产品配置提示，不暴露供应商或底价。没有底价规则的产品仍按原行为下单。已创建订单支付继续使用冻结快照，不因后来停用身份而抹去供应商应付。

供应商应付改用数据库唯一约束下批量插入并跳过重复记录，新增计数直接取数据库结果；并发重试不重复计提、不覆盖历史金额。专项26项通过，覆盖两个产品线停用后阻止新单且旧单可结算、关联未生效/过期拒绝保存，以及多供应商多收费项并发防重。

## 2026-09-21 供应商成本目录迁移记录

供应商成本不再通过独立底价规则入口维护；旅游产品和营地资源统一引用合作方供应产品目录，并在订单创建时冻结成本快照。旧的目录、独立底价页面及其路由已删除，不能继续新增兼容入口。

## 2026-09-21 身份停用与渠道归因

资源归因读取进一步核对关系角色对应的合作方身份仍为 active；停用身份后旧关系保留但不进入新归因，恢复身份后再按关系有效期判断。渠道码创建和解析均要求主体 active 且具有有效 distributor 或 store 身份。PC渠道主体下拉改为按名称搜索有效主体并过滤上述身份。已有订单和服务工单仍按冻结快照结算，本次不删除关系、不回填历史快照，也不自动重算历史分润。

## 2026-09-21 合作资源身份校验

`POST /api/admin/v1/cooperation/partners/:id/resources` 要求本次 `relationRole` 对应合作方已登记的有效身份，且该身份支持所选资源类型；不能借用其他身份权限建立来源方关系。未知身份、未登记身份和身份/资源错配返回400。PC关联身份改为已保存身份下拉，新增门店资源选项加载；切换合作方先清空旧详情，避免加载失败时继续操作旧主体。历史自由文本关系不自动迁移，须逐条核对后重新保存为正式身份。

## 2026-09-21 合作资源有效期与主体状态

资源关联接口的 `effectiveFrom/effectiveTo` 接受 UTC 及带时区偏移量的 ISO 时间，起始晚于结束返回400。新归因同时要求关系 active、当前在有效期内、合作方主体 active；暂停主体不再进入新归因，恢复后重新按有效期判断。租赁、特惠、营地、旅游以及服务工单发布共用归因服务，不改写历史订单快照。

服务工单增加内部 `commissionSnapshot`：发布事务冻结方案编号、版本、参与方比例、来源方另行支付配置和来源关系，收费项另存冻结后的排除标记。验收使用冻结内容，不重新读取新方案或来源关系；明确冻结为无方案时，不因后续配置而自动计提。迁移前快照为空的旧工单兼容验收时匹配，历史回填须单独审核。移动端工单响应使用既有字段白名单，不暴露内部方案。收费项已勾选“不参与分润”时，方案匹配不能把该标记覆盖为参与。

## 2026-09-20 分润方案版本与范围契约

`GET /api/admin/v1/commission/plans` 的每条方案现包含 `scopes[]`；PC “复制新版本”使用原 `planNo` 重新提交完整比例、口径、结算条款和范围，由 `POST /api/admin/v1/commission/plans` 自动分配下一版本。复制不修改旧方案，主体仍按当前有效合作方角色校验，失效关联不得沿用。

`POST /api/admin/v1/commission/plans/:id/approve` 按业务线取得事务级锁。同一 `planNo` 的新版本批准后，旧批准版本写入 `effectiveTo`；不同 `planNo` 在同一业务线且适用资源、主体身份范围重叠时返回409。空范围代表该业务线全局范围，空角色代表该资源的身份通配。拒绝审批不改变草稿状态。PC 表单可增删多条业务线/车辆/营地/旅游/服务范围；完全重复范围和业务线错配由前后端共同拒绝。审批前金额试算调用正式 `POST /api/admin/v1/commission/preview`，不在浏览器自行计算，也不返回供应商底价或平台成本。

## 2026-09-20 分润台账导出契约

新增 `GET /api/admin/v1/commission/allocations/export`。请求参数与 `GET /api/admin/v1/commission/allocations` 的筛选参数一致（业务线、身份、状态、订单、主体和方案），响应为 UTF-8 CSV 下载，字段为订单号、业务线、分润主体、主体身份、分润基数、分润金额、退款调整、可结算金额、状态及时间。接口仅向平台授权人员开放，不输出供应商底价、平台运营成本或完整方案快照。PC 分润页的“导出当前筛选”直接调用该接口。

## 2026-09-21 订单退款追回邀请奖励契约

租赁财务退款审核、销售订单退款登记、营地退款审核和旅游退款审核在真实退款事务成功后调用统一 `recoverInviteRewardForRefund`。服务只匹配已结算的 `first_order_completed`、`cash` 奖励；以订单已支付金额为比例基数，按累计退款额计算追回额，退款流水与奖励台账组合唯一，原奖励记录和原始钱包收入流水保持不变。钱包余额不足记录为 `pending_recovery`，`POST /api/admin/v1/finance/invite-reward-recoveries/:id/recover` 可在余额充足后重试；服务工单的纯分润冲减接口不调用该服务。

## 2026-09-20 营地与旅游余额支付分润接入

营地 `POST /api/v1/campsites/bookings/:orderNo/pay` 和旅游 `POST /api/v1/tours/bookings/:orderNo/pay` 的余额支付事务，在成功写入业务支付单并将订单置为 `paid` 后，现统一调用 `settleOrderCommission`；在线支付回调继续使用同一服务。没有冻结分润方案时保持不生成分录，不猜测比例。该修正只补齐余额支付的计提入口，退款真实冲减和外部支付验收仍按既有边界执行。

营地、旅游后台退款审核通过时，现锁定退款记录并调用 `applyCommissionRefundAdjustment`，按订单冻结收费项计算可分润退款金额，使用退款编号幂等写入调整记录；驳回不产生调整。该入口已完成类型及现有营地/旅游契约回归，但全量产品线部分退款、真实支付退款和已结算追补仍未完成。

## 2026-09-20 服务工单退款冲减边界补齐

`POST /api/admin/v1/service-work-orders/:id/commission-refund-adjustment` 现在要求工单已验收完成、退款编号幂等、退款总额不超过工单发布金额，且可分润退款部分不超过冻结收费项中的可分润金额。专项测试覆盖超额退款拒绝、部分退款冲减和重复退款编号幂等。该接口只处理服务工单的分润调整，不代表租赁、营地和旅游真实支付退款已全部接入分润冲减。

## 2026-09-20 服务工单收费快照与分润台账

服务工单发布接口新增 `feeSnapshot`，收费项只使用反向 `excludeFromCommission` 标记，未勾选默认参与；验收分润优先读取工单冻结快照，旧工单在快照为空时兼容读取当前规则。分润台账接口继续只向平台授权人员开放，并返回主体名称、业务线、分润基数、排除金额、退款调整和可结算金额，不返回供应商底价或平台成本。服务工单、旅游产品供应关系统一作为合作资源绑定对象并校验真实资源存在；导游/路线目录已具备独立模型、迁移、管理接口和PC维护入口。

服务工单验收时会按工单车辆的有效 `vehicle_source` 关系读取来源方及自定义比例，生成额外来源分润并从平台可让渡余额扣减；不再把任意手填 `sourceId` 直接视为分润主体。没有车辆来源绑定时不生成来源方分录。

## 2026-09-20 分润配置入口与工单权限补验

历史供应商底价编辑曾改为事务内按ID及 `expectedVersion` 条件更新，冲突返回409；并发新建唯一键冲突也转换为409，不使用upsert覆盖胜出的价格。真实接口测试验证同一版本两笔不同报价仅一笔成功，数据库版本只增加一次，保存价格与成功响应一致。并发新建分支尚未单独压测。

历史供应商底价保存曾新增营地/旅游产品存在性与合作方active状态校验，拒绝无效关联且不写入规则；新建持久化不再包含请求专用字段 `expectedVersion`。无效产品、无效合作方真实接口测试通过。有效身份、当前产品关联有效期与并发版本冲突已由后续节点补齐，当前验证边界见本页最新记录。

历史历史供应商底价规则GET/PUT曾补齐 `finance.view` 动作映射和平台财务数据范围校验；客户及未登录请求分别拒绝403/401。真实接口测试验证客户不能写入规则，平台授权账号可读取；门店财务拒绝路径仍待专项验证。供应商与产品存在性、有效角色和并发版本校验仍未全部完成，不因此宣称底价维护完整交付。

供应商组批在事务内按ID顺序锁定所选应付，归批更新再次限定已批准且未入批次并核对更新条数，避免并发提交覆盖批次归属。真实接口测试并发提交同两笔应付，验证一次200、一次409，随后确认两笔均属于唯一成功批次并完成逐笔付款登记。付款凭证归属、独立复核及真实银行付款仍未完整验收。

供应商批次付款登记修复逐明细实付金额：不再把批次总额写入每一条应付，而按各自 `approvedCents` 登记，并在任一明细状态变化时回滚整笔事务。真实数据库测试使用1234分和5678分两条应付，核对逐条实付及合计6912分、重复登记拒绝。PC现已支持批次明细、合作方名称、付款流水号和付款凭证上传/读取；本接口仍仅登记付款事实，不执行银行转账。

方案匹配移除“先取最高版本100条再筛选”的截断，按资源专属、产品线、无范围通用三层依次查询有效已审批方案；同层按版本、创建时间和ID稳定排序。真实数据库回归构造101条较新通用方案，验证旧版本车辆专属方案仍优先，其他车辆回退通用方案。审批现已拒绝不同方案编号的重叠有效范围，同一方案新版本会结束旧版本；历史既有重叠数据仍需上线前专项清理。

来源基础分成结算服务新增真实数据库验证：1000元可分润租金加50元不参与分润清洁费，经营方案供应方70%、平台30%，来源方额外10%。无推广时分别入账700/100/200元；渠道10%时供应方700、来源方100、渠道100、平台100元。重复调用不重复计提；来源与渠道合计超过平台份额时整笔事务拒绝、不留部分分录。这是冻结快照到分录的服务层验证，尚不证明所有产品线创建订单、来源关系选择、真实支付回调及最终付款均已贯通。

退款分润调整查询现包含 `adjusted` 状态，避免第一次退款后后续退款漏冲减；事务内按ID排序锁定该订单分润行，再读取余额和退款幂等记录。真实数据库测试覆盖连续部分退款、同退款编号并发重试、不同退款并发冲减、剩余额度耗尽，验证调整明细合计等于累计冲减且不超原分润。此验证不覆盖收费项目级退款归属、支付与退款同时发生或真实渠道退款，不能等同于完整退款结算验收。

分润方案保存及审批新增比例总和与主体角色去重校验，复用正式计算器；总和不是100%或同主体同角色重复时返回400，不保存新方案、不批准历史错误草稿。真实数据库测试验证拒绝后审批人、审批时间、生效时间仍为空，并验证70%供应方、10%来源方、20%平台的自定义方案可审批。此处验证方案合法性，不等同于车辆来源关系自动匹配或分润结算全链完成。

非固定价格联调发现数据库旧约束同样限定37500分。新增迁移 `20260920001000_configurable_handover_charge` 改为非负整数金额，保留费用形成时间、完成状态及取还项目约束，未改写历史迁移。完整财务回归改用350元取还费，以保留两笔200元并发收款超额的测试条件；覆盖履约、出账、减免、退款登记、冲销及汇总。迁移仅通过测试流程应用到测试库，未部署生产。

合作取还出账移除“必须等于37500分”的固定判断，改为核对已形成费用与服务订单冻结规则的 `handoverPairCents` 一致；仍要求完成业务及验收节点、存在费用形成时间。允许冻结规则为零元，不伪造收款；规则缺失或金额不一致拒绝出账。新金额匹配单测覆盖0、37500、42000分及不一致/无效快照；非375元完整履约到出账场景仍待补验。

PC分润结算页现在同时检查合作业务与分润两个前端开关，任一关闭时不加载业务数据；开放后按现有权限提供合作方档案、分销渠道码和供应商成本目录入口。不修改后端开关或账号授权。此项不代表服务收费继承、来源分润、退款结算已完整交付。

现场工单接单的原子更新条件与列表范围对齐：绑定门店账号只能接取本店未分配且已发布的工单，本人整改工单仍可重新接单。未绑定门店现场账号仍沿用原范围，本次未重新定义该类账号权限。真实数据库专项已验证跨店拒绝后状态、执行人及接单时间不变；现有正常执行、整改与验收应付流程通过。发布接口新增门店存在性校验，门店管理账号省略门店时自动使用授权门店，跨店提交拒绝；非平台管理账号缺少门店绑定时拒绝操作。发布范围新增模拟权限单测，尚未完成真实门店管理员发布及页面验收，不能宣称全部工单权限闭环。

## 2026-09-19 分润/分销契约状态校正

移动管理端整备/维修执行链路已覆盖：按 `service_cleaning_executor` 与 `service_repair_executor` 角色及所属门店过滤工单，支持接单、本人证据上传、提交完成和整改后重新接单；维修执行人员不能看到整备工单，整备执行人员不能看到或接取维修工单。专项数据库测试和移动端198项单元测试通过。该项不等同合作方自助提交服务订单或真实供应商付款完成。

合作方 `GET /api/v1/cooperation/my-services` 保留本人服务单和已批准报价选项。原同路径 POST 已移除，申请从电脑端或移动管理端办理。

本节用于校正下方早期合作服务记录中的历史状态。早期记录中的 `37500` 分和 `1000` 分仍是合作服务规则的历史示例，不是统一分润系统的固定值；当前取还车服务费、停车费和各方分润比例均应读取已批准的版本化规则或收费项配置。

- 合作方、供应商、分销商、车辆来源方、合作门店、导游、路线方和服务执行方统一先录入合作方档案，再通过角色、结算账户、门店和资源绑定建立业务关系。
- 产品线关联由三层快照组成：分润方案的 `product_line`/资源范围、资源归属关系、订单收费项的 `excludeFromCommission`。订单创建时冻结方案、主体、比例、收费项标记和渠道归因，后续修改不影响历史订单。
- `GET /api/admin/v1/commission/allocations` 已注册，未登录请求应返回 `401`；开启分润管理开关后才允许平台权限账号查询。曾出现 `Route GET ... not found` 时，应先确认请求命中了当前运行实例并重启/重建后端，不能据此判断源码缺少路由。
- `POST /api/admin/v1/commission/allocations/:id/adjustment-review` 用于退款后 `adjusted` 分润复核；请求体为 `{ approved, reason }`，通过后恢复 `approved` 才能入钱包，驳回则保持 `adjusted`，两种结果均写入调整记录和管理审计日志。`adjusted` 不允许直接结算。
- 小程序 `GET /api/v1/commission/my-earnings` 在本人分润明细之外返回最近20条分润入钱包流水 `settlements[]` 和本人提现记录 `withdrawals[]`；查询按当前登录账号隔离，不返回平台成本、供应商底价或内部方案快照。
- 营地/旅游供应商成本走合作方供应产品目录和订单成本快照，不进入客户或公开分润详情；旅游产品直接引用供应产品目录，不再维护“导游与线路合作目录”。分销渠道码用于外部推广来源归因，服务端按有效分销商/合作门店解析渠道主体与比例，并在订单创建时冻结，不允许支付后改归因。渠道码不是供应商编号或支付渠道。
- 当前仍未完成的是：各产品线编辑页原生维护收费项的入口、真实支付/退款/供应商付款联调、历史订单抽查、真机/微信开发者工具验收及正式商业参数确认。不得把这些边界写成已生产启用。

## 2026-09-18 合作财务子账单（默认关闭）

后端复用`COOPERATION_MANAGEMENT_ENABLED`，PC复用对应VITE开关。仅PC接口，基础路径`/api/admin/v1/finance/cooperation`；权限分`cooperation.finance.view/manage/review`，逐请求检查有效PC账号及门店范围，现场/客户拒绝访问。新权限仅加入目录，不主动授予既有账号。全部金额字段以`Cents`明确为整数分。

- `GET /unbilled`、`GET /bills`：page/keyword分页，前者为完成且未出账服务，后者账单列表。`GET /bills/:id`含原始snapshot、余额、收款/减免申请及经办/复核资料。
- `POST /bills`：`{serviceId,expectedVersion,checkedReconciliation:true}`，服务完成且两个验收节点完成才可出账；后端复算停车费，同服务重试返回原账单，拒绝前端金额。snapshot冻结付款主体、规则、停车区间/日明细、验收版本与哈希，不随后续档案变化。
- `POST /bills/:id/proofs`：multipart私有图片，每张≤5MB，JPG/PNG/WebP，类型头核验；`GET /bills/:id/proofs/:assetId`鉴权读取、不缓存，不暴露公有链接。未提交凭证仅上传人可读，提交后仅有账单权限人员可读。
- `POST /bills/:id/requests`：共同字段`requestId/expectedVersion/amountCents/reason/assetIds`；kind为waiver或receipt，后者必须有`receiptReference/receivedAt`。流水编号为渠道前缀+唯一流水的字母数字、冒号、下划线或连字符，统一大写；待复核/批准记录间唯一，不支持一笔流水多账分摊。凭证需本人上传且归属账单。申请重试比对完整内容，不改余额。
- `POST /bills/:id/requests/:requestId/review`：`expectedVersion/approved/note/checkedEvidence:true`，复核人与申请人必须不同。事务锁及余额约束防重复、并发超额；批准才累加paidCents或waivedCents，驳回不改余额。批准记录不能覆盖，无删除或退款冒充接口。
- `POST /bills/:id/dispute`：`expectedVersion/disputed/reason`，财务复核权限登记或解决异议，异议中不允许批准收款或减免，允许驳回待审申请，历史原因保留审计。

调整续增（2026-09-18）：

- `GET /statements?from=&to=&partnerId=`：按账单创建时间、门店权限及可选合作方汇总账单数、原始费用、净收款、有效减免、待收和异议数；仅聚合已出账服务，不改变账单余额，不支持跨账抵扣。

- `POST /bills/:id/adjustments`：共同字段沿用requestId/expectedVersion/amountCents/reason/assetIds，另必须sourceRequestId。kind为`refund/receipt_reversal/waiver_reversal`；refund额外receiptReference/receivedAt，含义为实际退款流水/时间，时间不得早于原收款或晚于当前。其余调整不得传流水时间。必须关联本账单已批准的receipt或waiver；批准调整总额不得超过原额。待复核和批准退款流水方向内唯一，和收款分别防重，退款接口不执行资金转账。
- `POST /bills/:id/adjustments/proofs`：同一私有凭证存储和读接口，上传权限为`cooperation.finance.adjustment.manage`，不需要收款管理权限。
- `POST /bills/:id/adjustments/:requestId/review`：参数与普通复核相同，权限`cooperation.finance.adjustment.review`。批准前锁单重算原记录剩余额；禁止自审、跨单或用普通复核接口绕过。异议中禁止批准，允许驳回。准确重试不重入账；原记录不改写。新增权限仅入目录，不自动给既有业务角色授权。

账单新增累计整数分`refundedCents/reversedReceiptCents/reversedWaiverCents`及派生`netPaidCents=paidCents-refundedCents-reversedReceiptCents`、`netWaivedCents=waivedCents-reversedWaiverCents`；outstandingCents为grossCents减两个净额。各申请返回sourceRequestId，原收款和减免为null。退款或冲销恢复应收，取消费用另走减免。原paidCents/waivedCents保留累计历史，可高于原费用；数据库约束净额非负及不超费用，累计值上限2147483647分，超限审批明确拒绝。

账单派生状态`unpaid/partial/paid/no_payment_due/disputed`按净额计算。原有PC执行页billingStatus同步这五种状态，出账前仍pending_reconciliation；客户/现场接口不返回bill及金额。无需收款可由短停免费或全额批准减免形成，不等同收款。子账单不创建租赁Payment/钱包交易，不自动并入全平台收入统计；跨账汇总、银行退款执行和分润结算未接入。

## 2026-09-18 独立取还一组执行（双开关默认关闭）

新增 `POST /api/admin/v1/cooperation/services/:id/confirm-handover`，参数和确认停车一致，但严格要求服务项目恰为pickup+return。PC/移动 `POST {prefix}/v1/cooperation/parking-services/:id/handover-actions` 参数 `{requestId,expectedVersion,action:pickup|return,confirmedOnSite:true}`，prefix为`/api/admin`或`/api/ops`；路径复用原执行资源，不表示创建停车记录。服务器只允许顺序动作，取车双边验收完成才能开始还车，相同请求重试返回原节点。

原三端执行列表/详情增加 `serviceMode:parking|handover_pair`，PC成组记录包含 `handover:{amountCents,chargedAt,unit:pickup_return_pair,billingStatus}`；未完成金额与时间均null，整组完成37500分且`pending_reconciliation`，现场和客户不返回handover财务对象。任务新增`cooperation_pickup/cooperation_return`，复用统一验收、照片、双方线上签署、打印。单据完成事务同时保存唯一服务费用，重复签署不重计；不生成财务收款。混合项目、单边服务、不同签署人转授权尚未开放。停车动作拒绝取还服务单，避免错误生成停车账本。

## 2026-09-18 独立合作停车执行（开发中，双开关默认关闭）

管理侧统一验收读取增加 `disputeReason:string|null`，只返回当前异议版本的原因并沿用任务权限，供PC/移动在订单节点内核查；历史异议不会错误显示为新版本异议。

同时要求合作业务与统一验收开关。PC `POST /api/admin/v1/cooperation/services/:id/confirm-parking` 核验已有客户签署账号、现场员工、委托档案引用及版本，只接受单独停车项目，不修改账号角色。归档引用由经办人核对，不等于电子协议系统已实现。

三端 `GET {prefix}/v1/cooperation/parking-services[/:id]`，prefix 分别为 `/api/admin`、`/api/ops`、`/api`；PC按门店权限、员工按指派、客户按本单签署授权隔离。现场和客户响应不含金额、分润、付款主体。PC管理权限为 `cooperation.services.manage`，嵌入验收仍要求既有履约验收权限。

PC与现场 `POST {prefix}/v1/cooperation/parking-services/:id/movements` 严格接收 `{requestId,expectedVersion,action:entry|exit,confirmedPhysicalMovement:true}`，不接收前端时间和金额。实际操作以服务器当前时间记录；同一请求重试不重复生成区间和任务。入场开始计时且最终金额为空；离场关闭区间、按冻结规则计算逐自然日明细，即使验收有异议也不延后截止。没有补录、更正、多次进出或正式账单接口。

任务类型 `cooperation_intake/cooperation_exit` 使用同一验收接口、车况照片、冻结版本、双方线上签署和打印。通用任务完成入口拒绝绕过该流程。两个任务均完成且实际离场后服务才变为 `completed`，不代表收款。开放区间为 `accruing`，离场待签为 `awaiting_acceptance`，完成后为 `pending_reconciliation`。车牌唯一在场约束用于冲突核验，不替代永久车辆身份。

## 2026-09-18 合作服务预约（开发中，默认关闭）

- 复用合作业务开关；PC `/cooperation/services` 与后端 `cooperation.services.manage` 权限配套。授权门店账号只读取、录入和处理本店预约；合作方、付款方均须在该店有效。
- `GET /api/admin/v1/cooperation/service-options?keyword=`：有效合作方搜索与适用门店、已批准临时合作规则；不要求获得合作方资料编辑或财务规则编辑权限。
- `GET /api/admin/v1/cooperation/services`：分页、服务单号/车牌/外部订单号检索；`POST` 创建，必需固定UUID `requestId`。同请求同内容重试返回原单，不同内容复用编号返回409；合作方+来源+外部订单号唯一。仅接受标准车型，不接受手动车架号、金额或实际入离场字段。
- 付款方是严格联合结构：`{kind:'partner',partnerId}` 或 `{kind:'other',name}`；选择合作方时由服务端保存结算主体名称快照，其他名称不创建账号或档案。下单时冻结合作方和费率版本（含分润主体快照）。
- `POST /api/admin/v1/cooperation/services/:id/status`：当前仅允许待确认预约撤回/驳回，需 `expectedVersion`、`status` 与至少5字 `reason`，事务加锁、版本保护和审计。协议审核、调度、执行和结算接口尚未实现，不提供虚假确认或完成按钮。
- `expectedStartAt/expectedEndAt` 为带时区的预约信息，结束可空，不作为停车起止、不生成应收。停车计算模块新增 `dateDetails`（日期、实际占用毫秒、计费天数、原因）；未离场仍返回最终数量/金额为空。逐日计算不是停车账本。
- 迁移 `20260918000100_cooperation_service_orders` 只应用 `daodao_test`。本批没有移动端或客户侧提交入口，合作方自助提交和全端实际履约仍待开发；不得按完整服务订单验收。

## 2026-09-18 合作方与版本化规则（开发中，默认关闭）

2026-09-20 本地验收补充：合作与分润入口由 `COOPERATION_MANAGEMENT_ENABLED`、`COMMISSION_MANAGEMENT_ENABLED` 及对应 PC `VITE_*` 开关共同控制；分润接口统一使用 `commission.manage`，服务执行目录使用 `cooperation.partners.manage`。PC 管理端的渠道码使用合作方子资源接口；供应商成本统一从供应产品目录读取。生产环境仍需在正式验收后单独启用开关。

- 后端`COOPERATION_MANAGEMENT_ENABLED=true`及PC`VITE_COOPERATION_MANAGEMENT_ENABLED=true`控制开发入口；正式服务单、停车账本与财务结算尚未接入，不在生产启用。
- PC合作业务新增合作方档案与收费分润规则两个页面；后端分别使用`cooperation.partners.manage`、`cooperation.rules.manage`独立权限且限定平台范围。未自动修改现有账号角色或授权。
- 2026-09-19分润核心骨架已接入：合作方、角色、结算账户、车辆/营地/旅游资源绑定、版本化分润方案、收费项反向排除和车辆/营地/旅游订单归属快照已接入；PC 支持合作方录入及关联管理。资源选择器、完整产品线方案配置、推广归因、正式订单核算和供应商应付全链路仍未完成，正式比例、适用收费项、争议期和付款周期确认前不得启用。
- `/api/admin/v1/cooperation/partners` GET分页查询、POST创建。创建需固定UUID `requestId`，同请求同资料重试返回原档案，不同资料复用编号报冲突。`storeScopeMode=all_stores` 时 `storeIds` 可省略或为空数组；`selected_stores` 时必须至少提供一个门店。PUT `/:id`仅编辑草稿/驳回，需`expectedVersion`；POST `/:id/status`须版本和原因，按草稿→待审核→有效、驳回、暂停、终止的允许转换执行，状态变化均审计。有效档案不代表协议已激活或车辆可租。
- 合作方保存结算主体类型/名称、联系人/电话、多门店适用范围、备注与状态。没有删除接口；门店外键Restrict保护引用。
- `/api/admin/v1/cooperation/rules` GET按业务分页、POST新增草稿版本；`/:id/approve` POST批准，已批准版本不可覆盖。临时合作固定取还整组37500分、日价1000分和首尾8小时口径；代运营须多主体分润合计10000基点；寄售佣金可固定额或比例，停车减免条件必填，付款责任方固定寄售方，拒收合作车辆收费字段。
- 分润主体仅平台或有效合作方，保存主体名称快照，批准时再次验证主体有效性。版本分配事务串行，重复最新同内容草稿不增加版本。规则配置不直接产生账单、付款、核销或收益计提。
- 第五项迁移`20260917000500_cooperation_partners_rules`只应用隔离测试库。合作方自助工作台、协议、车辆关联、实际进出场及服务订单仍未完成；不能将本批后台配置视为合作业务上线。

## 2026-09-17 统一验收基础接口（开发中，默认关闭）

- 后端 `UNIFIED_ACCEPTANCE_ENABLED=true` 才开放新接口；PC、移动端及客户小程序需 `VITE_UNIFIED_ACCEPTANCE_ENABLED=true` 才显示入口。不得在生产启用，完整PDF归档及真机验收尚未交付。
- PC路径 `/api/admin/v1/fulfillment/tasks/:id/acceptance`，移动路径 `/api/ops/v1/tasks/:id/acceptance`：GET读取当前节点身份、草稿、模板和缺项；PUT提交 `{expectedVersion,content}`。订单、车辆和动作由任务推导，客户端不得提交换绑字段。版本0为首次保存，后续乐观版本校验；同操作者同内容原请求重试不重复写入版本。
- `content`固定模板 `vehicle-acceptance-v1`，包含里程、油电水、五项检查、按部位照片、局部损坏、结论及说明；未检查不等于正常。媒体引用为受控 `assetId`，不是公开URL。
- 同路径 `/photos` POST上传JPG/PNG/WebP，5MB/张、100张/节点；`/photos/:assetId` GET鉴权读取。媒体保存到上传目录同级 `private-vehicle-acceptance`，不可由 `/uploads/` 获取；备份需要覆盖该私有目录。PC按数据范围办理。租赁取还车由对应门店员工办理，托管核验按指派。客户只能读取本人冻结验收快照引用的照片。
- `/freeze` POST冻结已完整资料，参数 `expectedVersion`；`/sign` POST提交 `{expectedVersion,contentHash,confirmed:true,strokes}`，管理端只代表staff角色。客户接口 `/api/v1/vehicle-acceptances/:taskId` GET及 `/sign` POST只允许订单本人代表customer角色。签署角色和账号后端确定，不能覆盖已签笔迹。
- 双方签署在同一事务内完成验收、任务及原订单推进：取车进入使用中并生成还车任务；还车完成订单并进入整备。相同笔迹重试不重复推进。未结束的租赁取还车节点必须完成统一验收，旧完成接口不能绕过；历史已完成任务不补造签字。托管适配仍待实施。待处理异常或拒签不能冻结为正常签署流程。
- 客户GET `/api/v1/orders/:orderId/vehicle-acceptances`仅返回本人冻结/完成单据；详情返回本人`signed`，员工详情返回`record.staffSigned`，客户端不重复展示已签角色的签字板。客户页面为`pages/order/acceptance`，签字前先加载全部私有照片。
- 员工GET同路径`/print?format=a4|thermal80&version=N`返回冻结快照的HTML；PC提供隔离预览及浏览器打印。A4嵌入照片和已有笔迹，80mm明确为不含完整照片的交接摘要。禁止草稿、错版本或缺图输出；A4照片总量暂限30MB，超限明确失败。尚不是持久化PDF归档或实体打印验收通过。
- 客户POST `/api/v1/vehicle-acceptances/:taskId/refuse`提交`expectedVersion/contentHash/reason`，暂停为`disputed`且不推进订单；管理端POST同节点`/reopen`提交`expectedVersion/reason`，仅PC管理员可建立新草稿版本，原签字保留但不计入新版本。已完成节点不能通过该接口回退。
- 验收签署仅接受员工与客户对同一冻结版本分别在线签字。A4 和 80mm 打印用于查阅。PDF 分页及不可变归档待验证。
- 合作方车辆订单没有履约段时，仅在归属快照的车辆资源编号与现车一致、现车仍属于该合作方时展示车辆名称与车牌。缺少车辆标识或同一合作方内换车时，显示“归属期间车辆”且车牌为空。
- 外部委托按所选项目版本判断收车义务。没有收车项目时，建单省略 `plannedReturnAt`，改期传 `null`，填写时间返回 400。库存车用 `inventoryEndAt` 指定占用结束。全部服务结束且停车退出后释放普通和特惠库存。有收车项目仍须实际完成收车。
- 历史误填的未开工单可正常改期清空计划还车。已完工单由原创建人核实车辆可租后，持 `handoff.orders.create` 在原授权范围内逐单调用 `POST /api/admin/v1/handoff-services/orders/:id/correct-return`，传当前 `version` 和 1 至 300 字的 `reason`。仅限外部单、全部项目已完成或取消、至少一项发车或整备查验已完成、没有任何收车行和未退出停车、计划还车与唯一同车本人委托锁均已到期。事务清空计划还车、递增版本并释放该锁，`handoff.orders.correct_return` 记录人员、原因、原时间、车辆、锁和版本。相同版本与原因重试返回首次结果。条件不符返回 409，越权或非本人单不可操作。没有批量修复或自动到期解锁。
- 总部代办由他人复核。申请人在 PC 订单详情通过 `GET /admin/v1/handoff-delegations/:taskId/mine` 查询本人申请。获批后通过 `GET /admin/v1/fulfillment/tasks/:taskId/acceptance/delegations/:delegationId` 核对冻结版本、正文及照片，费用、交车对照、检查及物品定义和合同号与同版本普通打印一致，再向同一路径下的 `/sign` 提交版本、内容哈希及本人签字。订单、车辆或门店变更后须重新申请。原申请人停用、失去总部范围或总部代办申请权限时，获批记录重新进入复核队列，`/pending` 返回 `revokeOnly: true`。另一名总部复核员通过 `POST /admin/v1/handoff-delegations/:taskId/:id/review` 提交 `decision: revoke` 和必填意见 `note`，作废后由接手人重新上传凭证、申请并经他人复核。同一复核员重复作废返回原审计记录。移动端对可作废的失权申请仅提供“作废申请”，响应丢失后可保留意见重试。临时切换门店不会使总部授权失效。
- 合作计价及分润仅实现纯计算基础和测试，尚未接入正式账单。金额整数分；整组37500分；短停不超过8小时免费、超过8小时不足24小时1000分。长停按北京时间自然日，中间整日各1天，首尾各自超过8小时计1天；实际离场前不生成最终金额。分润使用万分比及稳定尾差分配。

## 2026-11-29 V1.0 协议填实稿与 V1.2 原件入库

- 资产和模板编号见[君子签合同准备包](contracts/君子签合同准备包.md)。协议 Markdown 与 PDF 作为版本化资产入库。PC 上传、版本发布和各端读取已发布模板的流程沿用现行 PDF 契约。
- 君子签服务商为重庆易保全网络科技有限公司，当前为沙盒测试，尚未在生产环境正式启用。沙盒签署与出证不视为完成生产签约。必要字段有空缺时禁止生成可签版本。正式发起仍需企业认证、生产凭证、HTTPS 回调和真实联调。本批仅入库，不视为已发布可生产签署。

## 君子签沙箱对接准备（2026-09-17，历史实现口径已由下方 PDF 规则校正）

- `POST /api/admin/v1/system/settings/contract/junziqian-check`：管理员登录及`system.settings.manage`权限；只读调用君子签PING和企业审核状态，同一后端实例30秒缓存，拒绝并发重复检查。返回`connectivity/organization/signingEnabled=false/errorCode/environment/checkedAt`，不返回密钥、企业邮箱和供应商原文错误。
- PC系统设置→电子合同新增“检查君子签沙箱”；凭证仅取后端环境，不由浏览器发送。`enabled/autoSign`旧配置不代表接入闭环，不触发真实签署。
- `backend/src/services/junziqian-client.ts`只允许沙箱；SHA256请求鉴权、SHA1原文回调验签。旧`lib/junziqian.ts`的15分钟窗口不用于实际回调。
- 管理员`/api/admin/v1/electronic-contracts`：GET列表、POST冻结创建；`/templates` GET模板元数据；`/:id` GET模板参数与实例信息；`/:id/send`和`/:id/sync` POST发起及同步；`/:id/signing-link` POST本人链接；`/:id/file` GET鉴权PDF。须`system.settings.manage`和门店范围。创建仅允许已发布的`rental-pdf-v1`、`hosting-pdf-v1`及其他已登记 PDF 模板，验证真实业务及签署角色；相同业务/模板/版本不可改写。
- 客户 GET `/api/v1/electronic-contracts` 按本人及实际业务类型过滤后取最新 100 条，支持 rental、rental_incident、hosting。订单筛选仍限本单租赁及关联事故协议。本人详情和归档文件读取不变，非本人返回 404。POST `/:id/signing-link` 对本人新车销售、二手车销售、寄售交易及未开放类型返回 403，不调用签署渠道。管理端权限和寄售车辆入场双签不变。商城首页隐藏房车配件及维修保养，保留配置和操作。
- 现场`GET /api/ops/v1/tasks/:id/electronic-contracts`仅指派员工读取所关联租赁订单的合同摘要，不返回正文、证件及代签链接。
- `POST /api/integrations/junziqian/callback`接收原始六字段表单，验签后持久化去重才返回`{"success":true}`；不按单方回调直接标记整单完成。后台每30秒查询整单状态；PDF与证据ZIP归档到非公开目录并计算哈希；下载重新校验哈希。归档失败可同步重试。
- 发起通过数据库条件更新防重；结果不确定进入`uncertain`，禁止自动重发。签约不自动推进付款、交车、过户或结算。状态`draft/sending/uncertain/pending/signed/preserved/refused/voided`；归档状态`pending/archived/failed`独立。
- 实测：沙箱鉴权通过，企业状态0（审核中）；隔离本地后端3012完成管理员登录及真实供应商诊断接口检查。未真实发起/签署/回调/归档，未部署生产。
- 本轮验证：君子签专项26项通过，包含真实业务创建、同版冻结、防重发、回调去重、私有PDF/证据包归档及鉴权下载（供应商响应为模拟）。根lint通过；后端全量403项通过、2项失败（支付宝回调500、特惠订单车辆锁计数），不据此宣称全仓测试通过。PC77文件623项通过，移动管理端及小程序测试分别通过。
- 隔离3012后端使用测试库，健康检查200，真实管理员登录后模板返回5份/可创建2份，合同台账读取正常；临时进程已停止，未升级3001既有容器。浏览器视觉及新入口端到端操作尚未验证。
- 分端补验：移动管理端`npm test`通过（含真实API冒烟），小程序`npm test`通过（含真实契约检查）。浏览器视觉、微信开发者工具及真机签署未验证。
- 方案及合同：[统一需求9.19节](后续开发目标与执行计划.md#919-君子签电子合同接入)、[已批准模板](contracts/君子签合同准备包.md)。租赁及托管流程代码已接入；新车、二手车及寄售交易关联仍未完成，真实签署尚未验证，发起默认关闭。本节早期出现的`rental-v1`、`hosting-operation-v1`及“HTML正文”均为已废弃历史口径，不得作为实现依据。

## 房车类型接口（2026-09-14）

类型编码、展示字段、旧数据处理以[跨端共享业务定义](../跨端共享业务定义.md#房车类型统一契约2026-09-14)为准。新增车型和停放套餐必须提交标准类型。

## 2026-09-14 分享海报登录拦截

- `POST /api/v1/share/poster` 继续要求用户登录。小程序选择“生成海报”时先复用登录检查，未登录不发送海报请求，登录返回地址保留分享配置中的页面和查询参数。
- 已有令牌失效导致 401 时，由请求层清理会话，海报入口引导重新登录，不再显示误导性的“海报生成失败”；其他生成错误仍正常提示。后端资源响应及两管理端契约不变。

## 2026-09-14 静态停放套餐与余额收费

- 场地为 `outdoor/indoor`；车型为统一房车业务分类编码，由管理端下拉选择；周期为 1、3、12 个月。`packageFee` 为整套餐总价，单位分，不根据月价推导折扣。
- 2026-10-13 价格契约：每个场地 × 标准车型 × 1/3/12 个月组合只有一个套餐，管理端分别提交正整数分 `packageFee`；写入接口拒绝旧月价、倍率和折扣字段，重复组合返回 409，已有套餐的场地、车型和周期不可改。临时测试库已应用新增 migration，后端定向测试和 PC 静态停放浏览器专项已通过；保留库与生产迁移未执行，完整隔离 HTTP 批次仍有其他失败，详见模块 CHANGELOG。
- 申请创建时后端只从上架套餐读取周期和整价，写入 `StaticParkingApplication.months/totalFee`；客户端附带的金额或周期不参与计价。已有申请以 `totalFee` 为成交快照，调价不回写；已有支付金额也不重算。
- `POST /api/v1/hosting/static-parking/:id/renew` 需本人已审核且已支付的申请、有效 `idempotency-key`，请求周期只允许 1/3/12，`confirmedAmount` 为用户确认的正整数分，`method` 为 `balance/wechat/alipay`（省略时默认余额）。新续费按原申请套餐的场地、车型和请求周期查找当前 `active=true` 且 `packageFee>0` 的套餐，仅在 `confirmedAmount` 与当前整价一致时写入 `StaticParkingRenewal.amount`；调价、缺失或下架返回 409，且不创建续费、不扣余额、不创建支付单。余额路径同事务扣款并记已支付，渠道路径以同一冻结金额创建待支付续费及支付单；同一幂等键的重放沿用原续费金额，确认金额不一致返回 409。旧续费的 `amount` 保留，不用新价格回算。
- 上述续费状态包括 `APPROVED`（审核付款后尚未入场）和 `ACTIVE`（已入场）。入场前已付续费计入首次入场期限；入场后余额或渠道付款成功时延长 `endAt/nextRenewalAt`，按 UTC 截月底加月，重复回调不重复延长。原申请首次付款仍限定 `APPROVED`。
- 小程序依据公开上架套餐筛选同场地、同车型的可续费周期，确认前重新读取价格，后端执行最终计价。微信移动管理端的静态停放管理对具备 `hosting.operations.manage` 的平台员工开放，复用 PC 的套餐、申请、交付资料、门店场地、指派及退款审核规则。交付、申请审核和指派要求微信提交当前 `expectedUpdatedAt`。微信退款还需 `finance.refunds.review` 及文字二次确认。退款只允许 `static_parking` 和 `static_parking_renewal`。现场验车与记录继续按受派员工及门店限制。
- “我的停放申请”使用现有分页查询，前端每页请求 20 条并提供加载更多；旧申请须能通过后续页展示、支付或续费，不把默认第一页视为完整列表。
- PC 管理端 `GET/POST /api/admin/v1/hosting/static-parking/plans` 查询、创建、修改和上下架套餐，要求 `hosting.operations.manage`。
- 小程序 `GET /api/v1/hosting/static-parking/plans` 仅返回上架且价格有效的套餐；申请提交 `planId`，服务端固定 `months/totalFee`，不接受客户端计价。
- 用户及管理端分别通过各自前缀的 `/v1/hosting/static-parking/applications` 查询申请。管理端 `POST /:id/review` 审核；用户 `POST /:id/pay` 可选 `balance/wechat/alipay`，只有本人审核通过的申请可以支付。渠道是否可用仍取决于商户配置和真实联调。
- 余额扣减、支付记录、钱包支出流水在同一事务提交；重复付款不重复扣款。支付不自动伪造合同签署或现场入场。未经验证的旧支付回调固定拒绝。真实微信/支付宝支付、合同与现场履约尚未验收，不能视为生产闭环。

更新日期：2026-07-24

本文件不再保留滚动过程记录，只保留当前仍然生效的跨端事实、验证基线和已知边界。

## 2026-09-27 当前账号与媒体事实源

- 系统账号只由 PC 管理端 `POST /api/admin/v1/system/account-invitations` 创建；移动管理端仅提供登录，不提供自助注册或申请审核。
- 审批流、账号申请、节点签署和 SLA 持久化契约已删除，相关历史表由一次性迁移清除。
- 媒体资源由 `GET/POST /api/admin/v1/media-library/folders`、资产列表、上传、移动和引用接口管理；旅游产品等业务只保存媒体资产引用，不再维护历史 URL 整理队列。

## 1. 当前权威文档

当前仓库内保留的结果文档如下：

1. `README.md`
2. `docs/项目现状总览.md`
3. `docs/development-environment.md`
4. `docs/测试数据初始化与验收清单.md`
5. `docs/小程序图片资产清单与提示词.md`
6. `docs/四端用户培训FAQ.md`
7. `跨端共享业务定义.md`
8. `miniprogram/docs/小程序端API.md`
9. `docs/GitNexus代码图谱使用指南.md`
10. 本文件

若这些文档之间出现冲突，以小程序真实页面、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md` 和当前通过验证的代码实现为准。`docs/GitNexus代码图谱使用指南.md` 只用于修改范围和关系图谱维护，不替代业务契约事实源。

## 2. 当前跨端规则

### 2.1 业务锚点

- 小程序端是当前真实业务锚点
- PC 管理端负责审核、配置、调度、财务、运营，也必须具备取车、还车、自有车托管核验等履约节点的桌面兜底执行能力
- 移动管理端负责现场移动执行，发挥拍照、定位、签名和现场快速提交优势，但不是唯一履约执行入口；当前契约不提供扫码填入或 VIN 现场识别字段
- 后端负责统一状态机、接口、上传、seed 和合同测试

### 2.2 接口边界

- `/api/v1/*`：用户侧和小程序端
- `/api/admin/v1/*`：PC 管理端
- `/api/ops/v1/*`：移动管理端
- PC 与移动管理端推进同一履约任务时必须复用同一后端状态机；PC 正式入口优先使用 `/api/admin/v1/fulfillment/*`，移动端入口使用 `/api/ops/v1/*`

### 2.3 共享状态口径

#### 订单状态

`pending`、`paid`、`confirmed`、`ready`、`in_use`、`completed`、`cancelled`、`refunded`

#### 现场执行记录状态

`pending`、`accepted`、`in_progress`、`completed`、`cancelled`

#### 托管申请状态

`pending`、`approved`、`verify_pending`、`verified`、`rejected`

#### 车辆来源类型

`self_operated`、`hosting`、`agency`、`partner`

#### 门店类型

`direct`、`agency`、`partner`

#### 营地/旅游供应商类型

`direct`、`agency`、`partner`、`other`

### 2.4 金额口径

- 数据库存储以“分”为内部单位
- 对外接口统一返回“元”

### 2.5 历史快照边界

- 用户主页现行路径是 `GET /api/v1/community/users/{id}/profile`，不是旧文档中的 `GET /api/v1/community/users/{id}`。
- 社区图片先 POST `/api/v1/media-upload-sessions`，传 `domain=community`、`purpose=gallery`、`visibility=private`，再 POST `/api/v1/media-upload-sessions/{sessionId}/assets` 上传 `file`。
- 帖子、评论、回复创建要求绑定同一微信小程序 AppID 的 openid，缺失返回 403 并提示绑定。内容与本版检测任务在同一事务入库，初始状态为 PENDING。只有当前版本文本与逐图检测全部通过、媒体 ready 且上级可见才自动公开。受理、配置缺失、关闭、异常、复核、超时、撤下及历史未检内容均不公开。
- 首页社区精选直接复用 `GET /api/v1/community/posts?featured=true&page=1&pageSize=4`，不再单造首页精选接口。
- 众筹业务已于 2026-12-04 整体下线：`/api/v1/crowdfunding/*` 及 `GET /api/v1/users/crowdfunding/assets` 一律返回 404，不得按旧草案补入口。历史路径（`statistics`、`shares`、`share-market`、`income-records`、`withdraw` 等）仅作演进留档，不作为现行契约。`p2-crowdfunding-contract.test.mjs` 保留作为 404 回归证据。

### 2.6 UI 约束

- PC 管理端桌面宽度必须保持左右布局，不允许在桌面场景回退成上下堆叠主布局
- 支付审核归入“财务资金”语义，不再与单一订单页概念混淆
- 订单列表中的托管自用单不再进入通用履约台，统一回到托管中心链路处理
- 三端新增和调整页面需遵守 `docs/ui-design-standards.md`：PC 管理端以高密度运营后台为基调，移动端最小触控目标和卡片半径按端侧 token 执行，所有可见文案保持中文化。

### 2.7 页面装修口径

- 小程序页面装修统一由 PC 管理端 `/content/home` 的“页面装修”承载，不再拆成多个分散内容入口
- 用户侧页面装修统一读取 `GET /api/v1/content/pages/{key}`，当前有效 `pageKey` 为 `home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center`
- 首页 Banner/公告、优惠券商城轮播、会员视觉图、社区业务入口卡、托管公告与空状态、推广海报模板均纳入同一装修域
- 区块启停唯一使用 `blocks[].enabled` 外层字段；`blocks[].config` 只保存具体展示配置，`config.enabled` 为无效影子字段，保存时会被丢弃，不参与发布校验、公开过滤或回显
- 旧 `/api/v1/miniprogram/banners`、`/api/v1/miniprogram/notices` 及其写入接口已删除；首页 Banner/公告统一通过 `content/pages/home` 读取和管理，不得恢复旧兼容入口

## 3. 当前已闭环业务域

以下业务域已经具备“真实 backend + 相关前端接入 + 自动化验证”闭环：

| 业务域 | 当前结论 |
| --- | --- |
| 认证与用户资料 | 已闭环，PC 用户中心列表/详情默认对驾驶证号、驾驶证图片 URL、联系人身份证和联系人驾驶证资料脱敏 |
| 城市、门店、地址解析 | 已闭环 |
| 车辆列表、详情、收藏、库存锁 | 已闭环 |
| 订单创建、详情、取消、删除、状态回流 | 已闭环，普通租赁保险方案、附加服务、保险费和服务费已在试算、下单、用户侧详情、PC 订单列表/详情和人工验收数据中可追溯；`blocked` 风险账号创建普通租赁、特惠套餐、营地预订和旅游报名会被后端 403 拦截且不产生落库、锁车或用券副作用；PC 管理端从非 `blocked` 设为 `blocked` 需高风险权限和二次确认 |
| 余额/渠道支付、线下转账凭证上传与审核 | 已闭环 |
| 现场执行记录、移动端接单/完成、订单联动 | 已闭环 |
| 钱包与提现审核 | 已闭环，提现审核已接入高风险二次确认、后端固定确认语校验和审计 metadata 留痕 |
| 托管购车、自有车托管、车主自用 | 已闭环 |
| PC 托管资产运营摘要 | 已闭环，基于真实托管绑定、合同字段、车辆档案和收益订单返回只读运营摘要与合同/保险/维保提示 |
| 众筹项目、认购、份额交易、收益提现、自用预约 | 已于 2026-12-04 整体下线，四端入口与后端路由均已移除，404 回归测试保留 |
| 企业团建需求 | 已闭环为 readiness 台账，用户侧可提交和查询企业租车、团建活动、活动保障、长期用车需求，PC 管理端可创建、筛选、审核并维护合同、发票、授信和对公结算准备度 |
| 营地与旅游预订工作台 | 已闭环，保险方案、附加服务、保险费和服务费已在用户侧详情、PC 管理端列表和人工验收数据中可追溯 |
| 页面装修（首页、优惠券商城、会员、社区、托管、推广中心）、租车须知、社区、帮助、评价、分享推广 | 已闭环 |
| 会员、优惠券、特惠、通知模板、系统账号/角色/设置 | 已闭环 |
| 第三方渠道 readiness | 已闭环为准备度闸门，`npm run third-party:readiness` 可检查地图、短信、微信订阅消息、客服通知和电子合同配置；真实发送、签署、回调和配额仍需外部环境 |

## 4. 2026-05-18 基线收口

本轮围绕“是否还有未完成任务”和“各端是否还存在交互断裂”做了完整复核，新增收口如下：

### 4.1 自有车托管联调污染清理

- 新增 `scripts/hosting-owner-car-test-cleanup.mjs`
- PC 管理端 `tests/e2e/hosting-owner-car-review.spec.ts` 接入共享清理
- 移动管理端 `scripts/real-api-smoke.mjs` 接入共享清理
- 目的：防止真实联调创建的自有车申请、绑定和车辆资产污染后续四端测试

### 4.2 小程序 P0 车辆契约健壮性修复

- `miniprogram/tests/contract/p0-api-contract.test.mjs` 新增分页扫描逻辑
- 不再假定 `vehicle_001` 永远位于第一页
- 目的：避免真实托管联调数据增加后把种子车辆挤出第一页，导致小程序 P0 契约误报

### 4.3 仓库级闸门已通过

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run lint
npm run typecheck
npm test
```

当前结论：截至 2026-05-18，本仓库没有新的跨端阻断性失败留在主验证闸门内。

### 4.4 历史本地测试库与 `[TEST]` 验收数据基线

本小节记录当时的命令与实现，不是当前可直接照做的写库步骤。`db:reset:test-data` 和管理端测试数据 seed/clear 入口不得对 `daodao_dev` 或既有 `daodao_test` 执行；重新验收须先完成本次 `daodao_test_run_*` 临时库、测试后端身份核验与结束清理。

- 新增根命令：`npm run db:reset:test-data`
- 新增重置脚本：`scripts/reset-test-database.mjs`
- 新增人工验收 seed：`backend/prisma/manual-verification-seed.ts`
- 当时本地重置链路采用“基础 seed + 人工验收 seed”双层策略：
  1. `backend/prisma/seed.ts` 保持自动化测试所需基线
  2. `backend/prisma/manual-verification-seed.ts` 只负责四端手工验收数据
- 所有人工验收数据统一使用 `[TEST]`、`TEST-`、`test_` 标记，避免与正式业务概念混淆
- PC 管理端系统配置页新增测试数据管理入口：
  - `POST /api/admin/v1/system/test-data/seed` 一键补齐人工验收测试数据
  - `POST /api/admin/v1/system/test-data/clear` 只按 `[TEST]`、`TEST-`、`test_`、`manual_verification_seed` 标记清除人工验收数据
  - 两个动作均要求 `system.settings.manage` 权限，并写入 `system.test_data.seed` / `system.test_data.clear` 审计日志
- 2026-05-31 起，一键补齐响应的 `summary` 保留 `orders`、`payments`、`fulfillmentTasks`、`accounts` 兼容字段，并新增 `domainsReady`、`domainsTotal`、`totalRecords`、`domains[]` 业务域 readiness 摘要；`domains[]` 当前覆盖系统配置、账号、门店车辆与库存资源、车联网准备度、会员、租赁订单、财务资金、现场履约、售后异常、托管、众筹、营地与旅游、企业团建、内容社区与营销、运营分析摘要、审批权限与审计。
- 根命令 `npm run test-data:verify` 会通过真实 API 检查订单、履约、托管、企业团建、车联网测试设备绑定、财务、经营报表税务准备度、售后、内容、通知、系统账号、车辆库存日历运营摘要、分享邀请增长摘要和移动管理端现场任务代表性样例，并通过数据库计数检查 16 个业务域达到人工验收 seed 的最低覆盖数量；同步校验 `TEST-ORDER-001`、`TEST-CAMP-ORDER-001` 与 `TEST-TOUR-ORDER-001` 带可展示保险方案和附加服务，且移动管理员账号可从 `/api/ops/v1/workbench` 与 `/api/ops/v1/tasks` 看到 `TEST-TASK-001`、`TEST-TASK-014`；旧命令 `npm run test-data:verify:orders` 保留为兼容入口。
- PC 管理端一键添加测试数据响应的 `domains[]` 当前包含 `checks`、`required` 和 `missing`，系统配置页会展示逐业务域“就绪 / 待补”状态；清除测试数据仍不删除 `SystemConfig`。
- 测试数据清除动作不删除 `SystemConfig`，避免误删本地真实联调参数；系统配置 readiness 由一键添加和完整重置命令补齐。

### 4.5 小程序页面装修统一收口

- 后端新增用户侧读取接口：`GET /api/v1/content/pages/{key}`
- PC 管理端 `/content/home` 已升级为统一“页面装修”入口，集中管理 `home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center`
- 后端新增装修图片上传接口：`POST /api/admin/v1/content/assets/upload`
- 小程序已切换到真实装修配置的页面包括：
  - `pages/index/index.vue`
  - `pages/business/coupon-mall/index.vue`
  - `pages/business/membership/index.vue`
  - `pages/community/index.vue`
  - `pages/hosting/index.vue`
  - `pages/profile-sub/promotion-center.vue`
- 小程序页面仍保留本地静态兜底资源，避免后台未发布、配置不完整或图片为空时页面直接留白
- 自动化证据：
  - `miniprogram/tests/unit/content.test.ts`
  - `miniprogram/tests/unit/source-hygiene.test.ts`
  - `admin-console/tests/content.api.spec.ts`
  - `backend/tests/admin-content-operations.contract.test.ts`

### 4.6 订单流转与托管分流补强

本仓库的订单主流程口径统一改为“业务节点完成后自动触发下一步工作”。PC 管理端可以回看、补录人员和处理异常兜底，但不把普通订单主链路设计成先人工指派任务再推进状态。

2026-05-21 已登录真实后台只读核验：订单管理菜单按“全部订单、待付款、已付款、待取车、待还车、已完成、售后订单”分状态页；列表动作模板以“确认付款、确认取车、确认还车”等业务节点推进订单，不存在普通租赁订单先进入人工指派任务再推进状态的主链路。

- `admin-console` 的订单列表、订单详情与现场执行记录已经区分普通租赁订单和托管自用订单
- 普通租赁订单主流程：
  - 用户下单后进入 `pending`，完成余额/渠道支付或线下转账审核通过后进入 `paid`
  - 线下转账审核只确认资金，不替代订单确认；订单仍保持 `paid`，PC 管理端跳转订单详情等待确认或拒单
  - PC 管理端调用 `/api/admin/v1/orders/{orderNo}/decision` 确认订单后推进到 `confirmed`
  - 后端在订单确认事务内自动创建或复用 `pickup` 取车交付记录；该记录是现场执行记录，不是普通订单主流程的人工派单前置条件
  - 取车交付记录进入 `accepted` 或 `in_progress` 时，订单可联动到 `ready`；取车完成后订单进入 `in_use`
  - 还车回收记录完成后订单进入 `completed`，车辆锁定释放，并由后端自动发布 `cleaning` 整备记录；整备验收完成后车辆回到 `available`，维修、巡检、异常跟进仍作为现场或售后补充记录，不直接污染订单状态
  - `PUT /api/v1/orders/{orderNo}/status` 与 PC 管理端旧状态直改路由已删除且不再注册；订单状态必须由支付、订单确认、现场节点完成或售后单据产生
  - `/fulfillment/tasks` 更名为“现场执行记录”，保留为自动生成记录回看、人员补录和异常兜底入口，不再表达为普通订单唯一调度主流程
- 营地预订主流程：
  - `pending_payment` 用户提交预订并待支付
  - `paid` 支付完成，等待运营确认预订
  - `confirmed` 完成确认预订，等待现场入住
  - `checked_in` 办理入住完成
  - `checked_out` 办理离营完成
  - `completed` 完成归档；退款走退款单审核，不通过“状态推进”替代业务节点
- 旅游订单主流程：
  - `pending_payment` 用户报名并待支付
  - `paid` 支付完成，等待确认成团订单
  - `confirmed` 完成成团确认
  - `departed` 登记出发完成
  - `completed` 完成行程归档；退款走退款单审核
- 托管自用订单在 PC 管理端统一回到托管中心审核与处理，不再与日常租赁混排
- 自有车托管审核通过后，PC 管理端留在托管中心页面内完成“生成核验任务 -> 指派现场核验人 -> 必要时 PC 录入核验结果并入库”，不跳普通租赁现场执行记录页
- 托管中心列表已回写核验任务执行人字段 `fulfillmentAssigneeId`、`fulfillmentAssigneeName`、`fulfillmentAssigneePhone`
- 2026-05-25 起，PC 管理端可通过 `PUT /api/admin/v1/fulfillment/tasks/:id/status` 完成自有车托管核验，提交 `assetIntake` 后仍由后端统一完成车辆资产、托管绑定和申请状态回写；移动端继续使用 `/api/ops/v1/tasks/:id/status` 处理现场核验。
- 2026-05-26 起，PC 自有车托管核验的浏览器 E2E 已覆盖真实页面点击“PC 录入核验”、提交关键 assetIntake 字段、完成入库回写；移动端账号访问 `/api/admin/v1/fulfillment/tasks/:id/status` 会被 403 拦截，后端合同测试同步固定该权限边界。
- 2026-05-25 起，PC 管理端现场执行记录可提交结构化取车/还车 `completionResult`：取车支持里程、油/电/水、设备、照片/签收 URL、费用和异常说明；还车额外支持损伤、超时和清洁状态。后端仍通过同一履约任务状态入口落库 `metrics`、`checklist`、`attachments` 和 `issueReports`，并保持订单状态联动。
- 2026-05-25 起，PC 管理端和移动管理端推进同一履约任务时，状态流转审计统一写入 `FulfillmentTaskLog.operatorSource`、`previousStatus`、`nextStatus`、`completionSummary`、`attachmentCount`、`sensitiveOverride` 和 `metadata`；状态校验与审计构造集中在 `backend/src/services/fulfillment-service.ts`。
- 2026-05-31 起，PC 管理端通过 `/api/admin/v1/fulfillment/tasks/:id/status` 推进履约状态时，还会在同一事务写入 `AdminAuditLog(module=fulfillment, action=fulfillment.task.status.update)`，记录状态前后快照、状态流、订单号、托管申请号、完成结果类型、附件计数和 assetIntake 标记；移动管理端 `/api/ops/v1/tasks/:id/status` 仍只写 `FulfillmentTaskLog`，不写 PC 全局审计。

### 4.7 2026-05-20 针对性验证

以下验证基于 2026-05-20 当前代码与重建后的本地 Docker 后端完成：

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm --prefix admin-console run typecheck
npm --prefix admin-console test -- order-detail-page-flow.spec.ts order-review-flow.spec.ts order-list-page-flow.spec.ts fulfillment-page-flow.spec.ts hosting-owner-car-page-flow.spec.ts fulfillment.api.spec.ts fulfillment-task-focus.spec.ts
npm --prefix backend test -- fulfillment.contract.test.ts hosting.contract.test.ts hosting-owner-car-guards.contract.test.ts
npm --prefix admin-console run test:e2e -- payment-review-handoff.spec.ts hosting-owner-car-review.spec.ts
```

当前结论：

- 支付审核 -> 订单详情待确认 -> 订单确认 -> 自动生成或衔接取车交付记录：已通过 E2E
- 自有车托管审核 -> 托管中心内指派核验人 -> 移动端可见：已通过 E2E
- 后端列表接口与前端页面状态已在 Docker 重建后对齐，托管列表会正确回写核验执行人信息

### 4.8 2026-05-20 小程序运行时错误处理补强

本轮针对微信开发者工具日志中的小程序端运行时错误完成以下收口：

- `GET /api/v1/content/pages/hosting` 不应因为默认装修数据处于缺失或未发布状态导致页面崩溃；小程序 `getHostingDecoration()` 对 404 返回空装修并继续使用本地托管公告/空状态兜底。
- 当前本地 Docker 后端已按最新代码重建，`/api/v1/content/pages/hosting` 返回 200；默认托管装修 block 由后端统一初始化。
- 页面装修、社区、营地、旅游、门店和托管车辆等用户可见图片若来自 `example.com` 占位域名，小程序 API/数据归一化边界统一替换为本地静态图，避免渲染层 404 图片噪声。
- 社区、营地、旅游、门店等列表/详情数据在进入页面渲染前统一把 `null` 或非数组列表归一化为空数组，避免 `object null is not iterable` 从 `v-for`、列表追加或展开语法处冒出。
- 优惠券用户侧列表遵守后端分页上限，`/api/v1/coupons/my` 的 `pageSize` 最大为 50；小程序“我的优惠券”不再发送 `pageSize=100`，旧客户端超限请求由后端返回 400 而不是 500。
- `closeSocket:fail ... code must be 1000 or between 3000 and 4999` 属于开发模式日志通道 WebSocket 连接失败噪声；业务处理优先关注真实 `/api/v1/*` 接口错误、空值归一化和本地后端状态。
- HBuilderX 重新生成 `miniprogram/unpackage/dist/dev/mp-weixin` 后，生成目录只作为可再生构建产物使用，不执行已移除的产物补丁脚本；出现运行时异常时回到源码、依赖版本和 HBuilderX 编译日志定位，再用微信开发者工具或真机复核。

### 4.9 2026-05-25 PC 履约结构化执行验证

本轮围绕调研报告修正后的“PC 管理端也必须完整执行履约与托管核验”完成第一批代码和验证：

- PC 管理端现场执行记录补齐取车/还车结构化完成表单，并通过 `PUT /api/admin/v1/fulfillment/tasks/:id/status` 提交。
- 后端履约合同覆盖 PC 取车结构化 `completionResult` 的 `metrics`、`checklist`、`attachments` 和 `issueReports` 回显，订单状态仍由后端统一联动。
- 后端新增履约服务 helper，admin/ops 两端状态推进共享同一状态流转校验和审计日志构造；合同断言覆盖移动端 `mobile_admin` 与 PC 端 `admin_console` 的审计来源、前后状态、完成摘要和附件计数。
- PC 管理端真实 API smoke 已覆盖自有车托管从申请审核、核验任务生成到 PC 直接完成核验，验证 `assetIntake` 入库、托管绑定、申请状态回写为 `verified/onboarded`，并复用 `scripts/hosting-owner-car-test-cleanup.mjs` 清理验证资产。
- PC 管理端 Playwright E2E 已从真实页面完成“通过并生成核验任务 -> 指派核验人 -> PC 录入核验 -> verified/onboarded 回写”链路，并断言移动端账号不能绕过 `/api/admin/v1/*` 权限边界。
- 2026-05-26 起，`backend/src/services/fulfillment-service.ts` 继续承接 `completionResult` 写入、托管 `assetIntake` 入库、订单状态联动和还车车辆锁释放；`backend/src/routes/fulfillment.ts` 保留鉴权、请求解析、事务入口和响应转换。
- 当前已通过验证：
  - `npm --prefix admin-console test -- fulfillment-page-flow.spec.ts fulfillment-task-page-flow.spec.ts fulfillment.api.spec.ts`
  - `npm --prefix admin-console run typecheck`
  - `npm run docker:up`
  - `npm --prefix admin-console run test:smoke`
  - `npm --prefix backend run prisma:generate`
  - `npm --prefix backend run prisma:deploy`
  - `npm --prefix backend run typecheck`
  - `npm --prefix backend test -- fulfillment-service.test.ts`
  - `npm --prefix backend test -- fulfillment.contract.test.ts hosting.contract.test.ts`
  - `npm --prefix admin-console run typecheck`
  - `npm --prefix admin-console test -- hosting-owner-car-page-flow.spec.ts hosting.api.spec.ts fulfillment.api.spec.ts`
  - `npm --prefix admin-console run test:e2e -- tests/e2e/hosting-owner-car-review.spec.ts --grep "approval creates"`
  - `npm --prefix backend test -- hosting-owner-car-guards.contract.test.ts`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.10 2026-05-26 移动端验车证据链第一版

本轮继续围绕移动管理端现场执行职责收口，先补齐可自动验证的证据结构和后端合同边界：

- 移动端取车、还车和托管核验任务在完成时统一构造 `mobile_onsite_inspection` 类型 `completionResult`，将照片、签名、定位、扫码、离线草稿和现场异常上报归入同一 payload。
- 微信现场上报 `POST /api/ops/v1/orders/incidents` 可带 `requestId`。同一员工对同一订单重复提交相同请求，返回已有异常单。同一编号提交不同内容返回 409。服务端每次校验门店办理权限。异常单、状态日志和审计在一个事务提交，证据继续关联返回的异常单 ID。
- `mobile-admin/utils/task-action-logic.mjs` 负责从页面输入归一化 `attachments`、`metrics.signature`、`metrics.location`、`metrics.scan`、`metrics.offlineDraft` 和 `issueReports`，并对照片 URL 做去重。
- `mobile-admin/utils/api-logic.mjs` 在提交 `/api/ops/v1/tasks/:id/status` 前保留并清洗 `metrics` 与 `issueReports`，避免端侧证据在 API 边界被丢弃。
- `mobile-admin/pages/tasks/index.vue` 已补现场完成表单字段，可录入签收人、签名图、定位、扫码来源、离线草稿和异常照片 URL；后续真机阶段再接入原生拍照水印、扫码、定位和离线队列能力。
- 后端合同测试已固定移动端账号通过 `/api/ops/v1/tasks/:id/status` 完成取车时，`metrics`、`attachments`、`issueReports` 会写入 `FulfillmentTaskCompletionResult`，并在 `FulfillmentTaskLog` 中记录 `operatorSource=mobile_admin`、完成摘要和附件计数。
- 当前已通过验证：
  - `node --test mobile-admin\tests\unit\task-action-logic.test.mjs mobile-admin\tests\unit\api-logic.test.mjs`
  - `npm --prefix mobile-admin run test:unit`
  - `npm --prefix mobile-admin run lint`
  - `npm --prefix mobile-admin run typecheck`
  - `npm --prefix backend test -- fulfillment.contract.test.ts -t "persists mobile onsite inspection evidence"`
  - `npm --prefix backend test -- fulfillment.contract.test.ts`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.11 2026-05-26 移动端真机工具链代码侧准备

本轮在 4.10 的结构化验车结果基础上，补齐移动端调用真机能力前必须具备的真实后端和端侧工具边界：

- 后端新增 `POST /api/ops/v1/tasks/:id/evidence/upload`，现场执行员只能为自己可访问且仍处于开放状态的履约任务上传证据文件；文件通过既有 `persistMultipartUpload` 落入 `FileAsset`，kind 为 `fulfillment-evidence`，返回后端 URL。
- 移动端新增 `mobile-admin/utils/onsite-tooling.mjs`，封装 `uni.chooseImage`、`uni.uploadFile`、`uni.scanCode`、`uni.getLocation` 和本地离线草稿存取，确保照片先上传成后端 URL，再写入 `completionResult.attachments`。
- 移动端任务页已接入“拍照上传、扫码填入、读取定位、保存草稿、读取草稿”动作，仍复用 `/api/ops/v1/tasks/:id/status` 完成任务。
- 照片水印当前先以 `metrics.photoWatermark.text` 保存水印文案元数据，便于审计追溯；把水印真正写入图片像素需要在 HBuilderX/真机环境下继续实现和验证。
- 当前已通过验证：
  - `node --test mobile-admin\tests\unit\onsite-tooling.test.mjs mobile-admin\tests\unit\task-action-logic.test.mjs mobile-admin\tests\unit\api-logic.test.mjs`
  - `npm --prefix backend test -- fulfillment.contract.test.ts -t "lets assigned mobile admin upload onsite evidence"`
  - `npm --prefix mobile-admin run test:unit`
  - `npm --prefix mobile-admin run lint`
  - `npm --prefix mobile-admin run typecheck`
  - `npm --prefix backend test -- fulfillment.contract.test.ts`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.12 2026-05-26 支付真实联调 readiness 体检

本轮将“真实支付联调计划落地”先收口为仓库内可自动验证的 readiness 体检入口，避免把缺商户参数的开发环境误判为已完成真实渠道联调：

- 新增 `scripts/payment-integration-readiness.lib.mjs` 和 `scripts/payment-integration-readiness.mjs`，并在根 `package.json` 暴露 `npm run payment:readiness`。
- readiness 覆盖线下转账与财务审核、微信支付商户参数、支付宝应用签名、供应商付款通道、回调签名与重放、退款审核与资金流水、押金/预授权、支付/退款/钱包对账。
- 工具将结果分为 `ready`、`manual`、`blocked`：代码与合同已覆盖的退款/对账可以 ready，押金/预授权因需要真实第三方环境标为 manual，缺微信/支付宝商户参数或 HTTPS notifyUrl 时标为 blocked。
- 当前开发环境执行 `npm run payment:readiness` 会因真实商户参数缺失返回 blocked，这是预期体检结果；预发/生产联调时应传入真实系统配置和环境变量后再以该脚本作为入口复核。
- 当前已通过验证：
  - `node --test scripts\payment-integration-readiness.test.mjs`

### 4.13 2026-05-26 车辆库存日历与利用率第一版/调拨在途增强

本轮继续推进第二阶段“车辆库存日历上线”，先完成 PC 管理端可用、后端合同可验证的库存日历闭环：

- 新增 PC 管理端接口 `GET /api/admin/v1/vehicles/inventory-calendar`，仍属于 `/api/admin/v1/*` 边界，并复用 PC 管理端数据权限。
- 查询参数为 `startDate`、`endDate`、`cityId?`、`storeId?`；日期范围按自然日返回，单次最多 62 天。
- 后端逐车逐日计算库存状态：真实订单占用优先，其次按 `VehicleTransferRecord.scheduledAt`/`transferredAt` 计入 `in_transit` 调拨在途，再按车辆锁定记录计入维修整备或运营锁定，最后回落到车辆当前运营状态。
- 响应包含 `summary`、`days` 和 `vehicles`：可统计车辆数、车日数、可租车日、订单占用、调拨在途、维修整备、运营锁定、不可用、使用中和利用率；`summary.utilizationBreakdown` 进一步按上述状态返回车日数和占比，`summary.storeBreakdown` 按门店返回车辆数、总车日、各状态车日、门店利用率和门店内部车日构成，`summary.storeRiskAlerts` 基于低可租车日、非订单占用过高和暂无订单占用生成只读运营提示；利用率本身仍按订单占用车日 / 总车日计算；车日明细返回 `transferIds`、`transferRouteLabels` 和调拨原因，便于 PC 端定位跨店调拨。
- PC 管理端车辆中心新增“车辆库存日历”区域，展示门店/日期筛选、汇总指标、车日构成占比、门店库存提示、门店利用率表和逐车日历格；当前摘要已显示“调拨在途”，前端 API 与页面逻辑已补归一化测试。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-vehicle-inventory-calendar.contract.test.ts`
  - `npm --prefix admin-console test -- admin-vehicles.api.spec.ts admin-vehicles-page-flow.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.13.1 2026-05-30 车辆档案健康提示与车联网 readiness 第一版

本轮在车辆库存分析之后继续推进车辆运营健康度，并补齐车联网接入前的配置、车辆绑定和验收闸门；当前仍不伪造 IoT 设备事件：

- PC 管理端车辆列表和详情仍使用既有 `GET /api/admin/v1/vehicles` 与 `GET /api/admin/v1/vehicles/:id`。
- 车辆 `summary` 包含 `latestMileage`、`latestMileageAt`、`latestOperationAt`、`riskAlerts` 和 `telematicsReadiness`。
- `riskAlerts` 基于运营证号缺失、保险到期/缺失、年检到期/缺失、计划保养到期/缺失和运营记录里程缺失生成中文只读提示。
- `Vehicle` 新增 `telematicsProvider`、`telematicsDeviceId`、`telematicsBindingStatus`、`telematicsActivatedAt`、`telematicsLastEventAt`，PC 管理端可在车辆档案维护服务商、设备编号、绑定状态和真实事件时间。
- PC 系统设置新增 `telematics` 分类，可保存服务商、API 地址、访问凭证、HTTPS 回调、签名密钥和 GPS/围栏/里程/电量/碰撞/拖车/异常移动能力开关；敏感凭证在审计中脱敏。
- 根命令 `npm run telematics:readiness` 基于系统配置、环境变量和车辆样例检查服务商凭证、HTTPS 回调、能力开关和至少一台真实事件样例。开发环境缺真实服务商、设备或回调时应返回 blocked/manual，而不是假成功。
- 提示和 readiness 只用于运营复核与联调前验收，不自动改变车辆状态、库存日历、订单、锁定、调拨或履约状态。
- 当前节点不新增 GPS、围栏、轨迹、电量、碰撞、拖车或异常移动告警事件落库接口；真实设备事件模型仍需后续独立接入。
- 当前已通过验证：
  - `npm --prefix backend run prisma:generate`
  - `npm --prefix backend run prisma:deploy`
  - `node --test scripts\telematics-readiness.test.mjs`
  - `npm --prefix backend test -- admin-vehicles.contract.test.ts admin-system.contract.test.ts`
  - `npm --prefix admin-console test -- admin-vehicles-page-flow.spec.ts admin-vehicles.api.spec.ts system-settings-page-flow.spec.ts system.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.14 2026-05-26 财务经营报表第一版

本轮继续推进第二阶段“生产财务与风险闭环”，先完成 PC 财务中心可用、后端合同可验证的经营报表闭环：

- 新增 PC 管理端接口 `GET /api/admin/v1/finance/operating-report`，仍属于 `/api/admin/v1/*` 边界。
- 查询参数为 `from`、`to`、`cityId?`、`storeId?`；账期按支付成功时间和退款审核时间归集。
- 后端基于真实 `Payment`、`PaymentRefund`、`Order`、`Store` 与 `HostingVehicleBinding.revenueSharePercent` 聚合，不新增假账期或模拟分账数据。
- 响应包含 `summary`、`stores` 和 `ownerIncomeRecords`：可统计门店数、订单数、支付收入、退款金额、净收入、车主收益估算、平台毛利和毛利率。
- 车主收益第一版按托管车辆绑定的分成比例，对账期内支付收入扣除同账期退款后的净额估算；渠道账期摘要第一版见 4.21，正式分账付款、真实渠道账单核验和税务口径仍留给后续增强。
- PC 财务中心新增“经营报表”页签，展示账期筛选、汇总指标、门店账期表和车主收益明细；前端 API 与页面逻辑已补归一化测试。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-finance.contract.test.ts -t "store accounting"`
  - `npm --prefix admin-console test -- admin-finance.api.spec.ts admin-finance-page-flow.spec.ts`

### 4.15 2026-05-27 异常工单现场任务来源回链第一版

本轮继续推进“异常单、事故、维修、清洁闭环”，先补齐从现场执行记录回到结构化售后异常处理的真实来源边界：

- PC 售后异常单通过 `PATCH /api/admin/v1/orders/incidents/:id/status` 创建 `incident_followup`、`repair`、`cleaning`、`maintenance`、`inspection` 现场任务后，`GET /api/admin/v1/fulfillment/tasks` 与 `GET /api/ops/v1/tasks` 返回的任务 payload 会保留 `sourceType=order_incident_task`。
- 对已绑定 `OrderIncidentReport.followUpTaskId` 的现场任务，`sourceId` 现在指向异常单 ID，而不是订单 ID；同时返回 `incidentReportId`、`incidentReportNo`、`incidentStatus` 和 `incidentOperationRecordId`，便于 PC/移动端从履约节点回到售后异常上下文。
- PC 管理端现场执行记录页对异常来源任务新增“异常处理”入口，跳转 `/orders/aftersale?incidentId=...`；售后异常列表支持 `incidentId` 查询参数，相关理赔、费用和供应商结算列表也沿用同一 `incidentId` 聚焦。
- 当前已通过验证：
  - `npm --prefix backend test -- fulfillment.contract.test.ts -t "lists incident repair tasks"`
  - `npm --prefix backend test -- admin-order-aftersale.contract.test.ts -t "lists incident reports"`
  - `npm --prefix admin-console test -- admin-aftersale.api.spec.ts fulfillment-task-page-flow.spec.ts`

### 4.16 2026-05-27 异常处置模板第一版

本轮继续补齐事故、故障、救援、违章和争议异常单的细分处置模板，使 PC 售后处理可以直接生成带有推荐任务类型、车辆状态和车辆操作记录的真实工单：

- PC 管理端 `GET /api/admin/v1/orders/incidents` 返回的异常单新增 `handlingTemplates`，按 `reportType` 提供处置建议：
  - `accident`：事故勘察、事故维修
  - `breakdown`/`fault`：故障维修
  - `rescue`：救援跟进
  - `violation`：违章核查
  - `dispute`：争议协商
- 每个模板包含 `code`、`label`、`taskType`、`vehicleStatus`、`remark` 和 `operationRecord` 预填信息；仍通过既有 `PATCH /api/admin/v1/orders/incidents/:id/status` 创建真实现场任务和车辆操作记录，不新增 mock 或占位接口。
- PC 售后异常页打开“维修工单/清洁工单/整备工单”等抽屉时，优先使用后端模板预填任务类型、车辆状态、备注、操作记录标题、记录类型和处理描述；没有匹配模板时回落到原有安全默认值。
- 该阶段落地时小程序用户侧仍只开放 `accident`、`breakdown`；后续 4.17 已把 `rescue`、`violation`、`dispute` 补成用户侧真实入口。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-order-aftersale.contract.test.ts -t "lists incident reports"`
  - `npm --prefix admin-console test -- admin-aftersale-page-flow.spec.ts -t "handling templates"`
  - `npm --prefix backend test -- admin-order-aftersale.contract.test.ts`
  - `npm --prefix admin-console test -- admin-aftersale-page-flow.spec.ts admin-aftersale.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.17 2026-05-27 用户侧异常申报类型扩展第一版

本轮把上一阶段已进入 PC 售后模板的 `rescue`、`violation`、`dispute` 提升为小程序用户侧真实申报入口，并保持 `/api/v1/*` 用户端边界：

- 后端 `POST /api/v1/orders/:id/incidents` 的 `reportType` 支持 `accident`、`breakdown`、`rescue`、`violation`、`dispute`，订单状态日志和用户侧售后时间线按事故、故障、救援、违章、争议返回中文标题。
- 小程序 `miniprogram/api/order.ts` 的 `OrderIncidentReportType` 与提交 payload 已同步五类类型；`pages/order/report.vue` 展示“交通事故、车辆故障、道路救援、违章处理、费用争议”五个真实入口，不新增 mock 或假成功态。
- 小程序售后进展摘要 `pages/order/aftersale-summary.ts` 对新类型展示“救援处理中、违章处理中、争议处理中”等用户可读文案，不再回落为泛化“异常”。
- PC 管理端主动发起五类异常单的第一版已在 4.18 落地；移动管理端仍只承接现场任务和证据回传，更完整理赔/供应商协同继续留给后续增强。
- 当前已通过验证：
  - `npm --prefix backend test -- orders.contract.test.ts -t "expanded incident"`
  - `node --no-warnings --experimental-strip-types --test miniprogram/tests/ui/aftersale-summary.test.ts`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.18 2026-05-27 PC 管理端主动新建异常单第一版

本轮把运营侧主动发起异常单补成真实 PC 管理端入口，并保持 `/api/admin/v1/*` 管理端边界：

- 后端 `POST /api/admin/v1/orders/incidents` 当前请求体包含 `orderIdOrOrderNo`、`reportType`、`description`、`imageAssetIds?`、`contactPhone?`、`location?` 和 `status?`，可为 `paid`、`confirmed`、`ready`、`in_use`、`completed` 订单创建五类异常单；旧版 URL 字段 `images` 已失效。
- 新建接口真实写入 `OrderIncidentReport`，同时写入订单状态日志“运营新建{类型}异常单”和 `AdminAuditLog`，动作权限归属 `orders.aftersale.incidents.handle`。
- PC 管理端 `/orders/aftersale` 的“新建异常单”抽屉支持事故、故障、救援、违章和争议五类类型；前端 API 清洗订单号、描述、联系电话、位置和附件资产 ID 后提交。
- 新建后的异常单继续复用 `GET /api/admin/v1/orders/incidents` 的 `handlingTemplates`、既有工单派发、理赔/赔付、费用凭证和供应商结算链路，不新增 mock、页面壳或假成功态。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-order-aftersale.contract.test.ts -t "pc admin create"`
  - `npm --prefix admin-console test -- admin-aftersale.api.spec.ts -t "creates admin incident reports"`
  - `npm --prefix admin-console test -- admin-aftersale-page-flow.spec.ts -t "admin incident create"`
  - `npm --prefix backend test -- admin-order-aftersale.contract.test.ts`
  - `npm --prefix admin-console test -- admin-aftersale.api.spec.ts admin-aftersale-page-flow.spec.ts`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.19 2026-05-27 异常单理赔/供应商协同摘要第一版

本轮继续补齐“更完整理赔/供应商协同”的列表侧总览能力，并保持 `/api/admin/v1/*` 管理端边界：

- 后端 `GET /api/admin/v1/orders/incidents` 现在会按当前页异常单 ID 聚合真实 `OrderIncidentResolutionLedger`、`OrderIncidentExpenseReview` 和 `OrderIncidentVendorSettlementLedger`，避免 PC 操作员必须切换三个台账页才能判断协同进度。
- 异常单 payload 新增：
  - `resolutionSummary`：理赔/赔付台账总数、状态计数、理赔状态计数、理赔金额、核赔金额、赔付金额和保证金扣减金额。
  - `expenseSummary`：费用凭证总数、状态计数、费用金额、已审核金额和税额。
  - `vendorSettlementSummary`：供应商结算总数、状态计数、应付金额、实付金额和税额。
- 所有金额继续以元为单位返回；状态仍沿用既有台账状态，不新增跨端订单状态。
- PC 管理端 `/orders/aftersale` 的异常单列表新增“理赔/供应商”列，显示理赔、费用凭证和供应商结算摘要；明细创建、审核、回调和付款仍走既有真实台账接口。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-order-aftersale.contract.test.ts -t "lists incident reports"`
  - `npm --prefix admin-console test -- admin-aftersale-page-flow.spec.ts -t "normalizes incident collaboration summaries"`
  - `npm --prefix backend test -- admin-order-aftersale.contract.test.ts`
  - `npm --prefix admin-console test -- admin-aftersale-page-flow.spec.ts`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.20 2026-05-27 供应商付款联调 readiness 增强第一版

本轮继续推进“真实供应商付款联调和生产财务口径”，先把不可本地伪造的供应商付款环境要求固化进 readiness 体检：

- `scripts/payment-integration-readiness.lib.mjs` 新增 `supplier_payout_runtime` 检查项，读取 `settings.supplierPayout` 与环境变量。
- `supplierPayout` 当前要求：`enabled`、`provider`、`merchantId`、`apiEndpoint(https)`、`notifyUrl(https)`、`reconciliationStatementSamplePath`。
- 环境变量当前要求：`SUPPLIER_PAYOUT_PRIVATE_KEY_PATH` 或 `SUPPLIER_PAYOUT_PRIVATE_KEY`，并且 `CHANNEL_CALLBACK_SECRETS.{provider}` 必须存在且不能是占位值。
- `.env.example` 与 `backend/.env.example` 已补充供应商付款和回调签名相关变量；真实私钥、商户号和对账样例仍必须由预发/生产环境提供，不能写入仓库。
- 该节点不新增假付款接口；供应商付款的真实成功仍必须通过既有 `OrderIncidentVendorSettlementLedger`、生产回调签名、幂等处理和对账文件在真实通道中验证。
- 当前已通过验证：
  - `node --test scripts\payment-integration-readiness.test.mjs`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.21 2026-05-27 经营报表渠道账期摘要第一版

本轮继续推进“生产财务与风险闭环”，把经营报表从门店账期扩展到支付渠道维度摘要：

- `GET /api/admin/v1/finance/operating-report` 继续使用 `/api/admin/v1/*` 边界，基于真实 `Payment` 与 `PaymentRefund` 数据按 `paymentMethod` 聚合。
- 响应新增 `summary.channelCount`、顶层 `channelSettlementRecords` 和门店级 `stores[].channelSettlementRecords`。
- 渠道摘要字段包含 `channel`、`paymentCount`、`refundCount`、`grossRevenue`、`refundAmount` 和 `netRevenue`，金额继续以元为单位返回。
- PC 财务中心“经营报表”页签新增渠道账期表，展示渠道、支付笔数、退款笔数、支付收入、退款金额和渠道净额。
- 当前节点不伪造第三方渠道账单下载、正式分账付款或税务口径，只固定仓库内真实支付/退款数据的渠道聚合口径。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-finance.contract.test.ts -t "store accounting"`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts -t "operating report"`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.22 2026-05-27 真实渠道账单样例 readiness 第一版

本轮继续推进“真实渠道账单核验”，先把微信/支付宝账单样例文件纳入 `payment:readiness` 自动检查，避免只填路径或占位值就误判为可联调：

- `scripts/payment-integration-readiness.lib.mjs` 的 `reconciliation_export` 检查项仍确认 PC 财务 reconciliation 导出覆盖 payment、refund、wallet_transaction 行。
- 当 `settings.wechat.enabled=true` 时，必须提供 `wechat.reconciliationStatementSamplePath`；当 `settings.alipay.enabled=true` 时，必须提供 `alipay.reconciliationStatementSamplePath`。
- 账单样例文件必须非占位、可读取、非空，扩展名限定为 `.csv`、`.txt`、`.xls` 或 `.xlsx`。
- 当前节点不伪造微信/支付宝账单下载，不生成差异台账；后续仍需接入真实渠道账单下载、差异入库和人工差异处理规则。
- 当前已通过验证：
  - `node --test scripts\payment-integration-readiness.test.mjs`

### 4.23 2026-05-27 真实渠道账单样例字段 readiness 第一版

本轮继续把“真实渠道账单核验”向可对账材料推进一层：样例文件不只要求存在，还要具备对账必需字段，避免空壳表头或非账单文件被误判为可联调。

- `scripts/payment-integration-readiness.lib.mjs` 对 `.csv` / `.txt` / `.xlsx` 账单样例读取首个非空表头；`.xls` 支持文本/HTML 表格导出样例，老式二进制 `.xls` 需先转为 `.xlsx`、`.csv` 或 `.txt`。
- 微信/支付宝启用时，表头至少覆盖交易号、金额和状态三类字段；当前支持 `trade_no`、`transaction_id`、`channel_transaction_no`、`amount`、`total_amount`、`order_amount`、`status`、`trade_state`、`trade_status` 等常见别名。
- 当前节点不伪造微信/支付宝账单下载，不生成差异台账；后续仍需接入真实渠道账单下载、差异入库和人工差异处理规则。
- 当前已通过验证：
  - `node --test scripts\payment-integration-readiness.test.mjs`

### 4.24 2026-05-27 渠道账单差异识别工具第一版

本轮在已有 PC 财务 reconciliation 导出和渠道账单样例字段检查基础上，新增本地差异识别入口，用于预发/生产拿到真实账单后先做可重复的离线对比：

- 新增 `scripts/channel-reconciliation-diff.lib.mjs` 和 `scripts/channel-reconciliation-diff.mjs`，根脚本为 `npm run payment:reconciliation-diff`。
- 使用方式：`npm run payment:reconciliation-diff -- --internal <finance.csv> --channel-statement <statement.csv> --provider wechat`。
- 内部侧读取 `/api/admin/v1/finance/reconciliation/export` 导出的 CSV，当前只对 `payment` / `refund` 行做渠道对比，避免把钱包流水和总账分录误判为渠道流水。
- 渠道侧支持 CSV/TXT/XLSX 表头别名，文本/HTML 形式的 `.xls` 也可读取；按交易号和金额识别已匹配、金额不一致、内部缺失、渠道缺失和渠道交易号重复。
- 当前节点不伪造微信/支付宝账单下载，不写入差异台账；后续仍需接入真实渠道账单下载、差异入库和人工差异处理规则。
- 当前已通过验证：
  - `node --test scripts\channel-reconciliation-diff.test.mjs scripts\run-workspace-tests.test.mjs`

### 4.25 2026-05-27 渠道账单差异处理建议第一版

本轮在差异识别工具基础上补齐人工复核动作提示，先把差异类型和处理口径稳定到脚本输出，不提前伪造真实渠道下载或差异台账：

- `scripts/channel-reconciliation-diff.lib.mjs` 为每条 `differences[]` 增加 `reviewAction`。
- 当前四类处理建议：
  - `duplicate_channel_transaction`：检查渠道账单是否重复导出或存在重复行。
  - `amount_mismatch`：核对渠道实收/实退金额、手续费和退款拆分。
  - `internal_missing`：检查支付回调、退款回调或财务入账是否漏入库。
  - `channel_missing`：检查渠道账单下载范围、交易状态或内部交易是否未成功。
- `scripts/channel-reconciliation-diff.mjs` 的普通文本输出会随差异打印中文处理建议；`--json` 输出保留结构化字段，便于后续差异台账或人工工单消费。
- 当前节点仍不下载真实渠道账单，不写入数据库，也不自动改动支付、退款或财务记录。
- 当前已通过验证：
  - `node --test scripts\channel-reconciliation-diff.test.mjs`

### 4.26 2026-05-28 渠道账单差异入库第一版

本轮把离线差异识别推进到 PC 财务中心和后端持久化，但仍不伪造第三方渠道自动下载：

- 后端新增 `ChannelReconciliationBatch` 与 `ChannelReconciliationDifference`，保存渠道对账批次、差异类型、交易号、内部/渠道金额、状态和中文复核建议。
- PC 管理端新增 `POST /api/admin/v1/finance/reconciliation/channel-diffs`，可使用已生成的内部 `ReconciliationFile` 或直接传入内部 CSV，再提交渠道账单 CSV 生成差异批次。
- 差异计算沿用同一口径：内部侧只对 `payment` / `refund` 行做渠道对比，渠道侧按交易号、金额、状态表头别名识别金额不一致、内部缺失、渠道缺失和重复交易号。
- PC 财务中心“对账导出”页签可在生成内部对账文件后粘贴渠道账单 CSV 并触发“差异入库”，页面展示差异总数、匹配数和差异明细。
- 当前节点不下载真实微信/支付宝账单，不自动改动支付、退款或财务记录；差异状态先固定为 `pending_review`，后续再接审核处理流、渠道自动下载和差异关闭口径。
- 当前已通过验证：
  - `npm --prefix backend run prisma:generate`
  - `npm --prefix backend run prisma:deploy`
  - `npm --prefix backend test -- admin-finance.contract.test.ts`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts admin-finance.api.spec.ts`

### 4.27 2026-05-28 渠道账单差异处理审核流第一版

本轮在差异入库基础上补齐逐条人工处理闭环，避免差异只能入库不能收口：

- `ChannelReconciliationDifference` 新增 `reviewRemark`、`reviewedById` 和 `reviewedAt`，保存处理备注、处理人和处理时间。
- PC 管理端新增 `PATCH /api/admin/v1/finance/reconciliation/channel-differences/:id/review`，支持 `resolve`（确认处理）与 `ignore`（确认无需调整）。
- 后端会在事务内更新差异行状态，并按剩余 `pending_review` 差异数量把批次状态更新为 `partially_resolved` 或 `resolved`。
- 每次处理写入 `AdminAuditLog`，动作码为 `finance.reconciliation.channel_diff.review`，目标类型为 `channel_reconciliation_difference`。
- PC 财务中心渠道差异表新增处理状态和“确认处理 / 忽略”按钮，导入和复核现统一要求 `finance.reconciliation.channel_diff.manage`，详见下文双端对账契约。
- 当前节点不自动改动支付、退款、钱包或总账记录；差异处理只是财务人工复核闭环，正式账务调整凭证见 4.28，审批口径仍需后续增强。
- 当前已通过验证：
  - `npm --prefix backend run prisma:generate`
  - `npm --prefix backend run prisma:deploy`
  - `npm --prefix backend test -- admin-finance.contract.test.ts`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts admin-finance.api.spec.ts`

### 4.28 2026-05-29 渠道账单差异调整凭证第一版

本轮在差异审核流之后补齐第一版正式账务调整凭证，但不反写原始支付、退款或钱包记录：

- `ChannelReconciliationDifference` 新增 `adjustmentPostingId`、`adjustmentPostingNo`、`adjustmentRemark`、`adjustedById` 和 `adjustedAt`，保存差异行对应调整凭证和操作痕迹。
- PC 管理端新增 `POST /api/admin/v1/finance/reconciliation/channel-differences/:id/adjustment`，仅允许 `resolved` 差异生成调整凭证；`pending_review`、`ignored` 和已生成凭证的差异会被拒绝。
- 后端通过既有 `FinancialPostingLedger` 写入 `channel_reconciliation_adjustment`，方向为 `adjustment`，金额按内部金额与渠道金额差额或单侧缺失金额计算，幂等键为 `channel_reconciliation_difference:{id}:adjustment`。
- 调整凭证默认科目为借记 `6602.04 渠道对账调整损益`、贷记 `1122.02 渠道对账应收调整`，并保留批次号、渠道、差异类型、交易号和复核备注等元数据。
- 新增独立高风险动作权限 `finance.reconciliation.adjust`，PC 财务中心只有具备该权限时才显示可用的“生成调整凭证”动作；财务管理员默认具备该权限。
- 每次成功生成凭证写入 `AdminAuditLog`，动作码为 `finance.reconciliation.channel_diff.adjustment`，目标类型为 `channel_reconciliation_difference`。
- 2026-05-29 起，生成调整凭证必须完成二次确认：PC 页面先弹出确认框，请求体必须包含固定 `secondConfirmText=确认生成渠道对账调整凭证`；后端不接受缺失或不匹配的确认语，并把 `highRiskSecondConfirm` 与确认语写入审计 metadata。
- 当前节点仍不下载真实微信/支付宝账单，不修改原始支付、退款、钱包流水；真实渠道账单自动下载、更完整审批流和生产税务口径继续后续增强。
- 当前已通过验证：
  - `npm --prefix backend run prisma:generate`
  - `npm --prefix backend run prisma:deploy`
  - `npm --prefix backend test -- admin-finance.contract.test.ts`
  - `npm --prefix backend test -- admin-rbac-action-enforcement.contract.test.ts`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts admin-finance.api.spec.ts`

### 4.29 2026-05-29 保证金高风险二次确认

本轮继续推进“生产财务与风险闭环”，把 `finance.guarantees.manage` 对应的保证金冻结、扣减和释放补齐为后端强约束的高风险操作：

- `POST /api/admin/v1/finance/guarantees` 请求体新增必填 `secondConfirmText`，值必须为 `确认冻结保证金`。
- `PATCH /api/admin/v1/finance/guarantees/:id/action` 请求体新增必填 `secondConfirmText`；`action=deduct` 时必须为 `确认扣减保证金`，`action=release` 时必须为 `确认释放保证金`。
- 后端在查询订单、检查钱包余额、写入 `OrderGuaranteeLedger`、`WalletFreezeLedger`、`WalletTransaction` 和 `FinancialPostingLedger` 前校验确认语；缺失或不匹配返回 400，不产生任何资金侧突变。
- PC 财务中心在新增保证金、扣减保证金和释放保证金前弹出中文二次确认框，确认后由前端 API 把固定确认语写入请求体。
- 成功操作会把 `highRiskSecondConfirm` 与确认语写入 `AdminAuditLog.metadata`；对应保证金冻结、扣减和释放财务凭证 metadata 也保留确认痕迹。
- 当前节点不改变保证金金额口径、台账状态或接口边界，仍使用 `/api/admin/v1/*`，金额对外为元、数据库内部为分。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-finance.contract.test.ts`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts admin-finance.api.spec.ts`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.30 2026-05-29 退款高风险二次确认

本轮继续推进“生产财务与风险闭环”，把 `finance.refunds.create` 和 `finance.refunds.review` 对应的退款创建、通过审核和驳回审核补齐为后端强约束的高风险操作：

- `POST /api/admin/v1/finance/refunds` 请求体新增必填 `secondConfirmText`，值必须为 `确认创建退款单`。
- `PATCH /api/admin/v1/finance/refunds/:id/review` 请求体新增必填 `secondConfirmText`；`action=approve` 时必须为 `确认通过退款审核`，`action=reject` 时必须为 `确认驳回退款审核`。
- 后端在查询支付单、校验可退余额、创建退款单、写入钱包退款、更新订单状态和生成 `FinancialPostingLedger` 前校验确认语；缺失或不匹配返回 400，不产生任何资金侧突变。
- PC 财务中心在创建退款单、通过退款和驳回退款前弹出中文二次确认框，确认后由前端 API 把固定确认语写入请求体。
- 成功创建和审核会把 `highRiskSecondConfirm` 与确认语写入 `AdminAuditLog.metadata`；通过退款生成的退款财务凭证 metadata 也保留确认痕迹。
- 当前节点不改变退款金额口径、退款状态或接口边界，仍使用 `/api/admin/v1/*`，金额对外为元、数据库内部为分。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-finance.contract.test.ts`
  - `npm --prefix backend test -- admin-rbac-action-enforcement.contract.test.ts`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts admin-finance.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.31 2026-05-29 钱包提现审核高风险二次确认

本轮继续推进“生产财务与风险闭环”，把 `wallet.withdrawals.review` 对应的提现审核通过和驳回补齐为后端强约束的高风险操作：

- `POST /api/admin/v1/wallet/withdrawals/:id/review` 请求体新增必填 `secondConfirmText`。
- `action=approve` 时固定确认语为 `确认通过提现审核`，`action=reject` 时固定确认语为 `确认驳回提现审核`。
- 后端在更新提现单、钱包提现流水状态和驳回退回余额前校验确认语；缺失或不匹配返回 400，不产生任何资金侧突变。
- PC 钱包提现审核页在通过前弹出中文确认框，驳回前要求填写驳回原因，确认后由前端 API 把固定确认语写入请求体。
- 成功审核会把 `highRiskSecondConfirm` 与确认语写入 `AdminAuditLog.metadata`；系统权限目录同步把 `wallet.withdrawals.review` 标记为 `riskLevel=high` 且 `requiresSecondConfirm=true`。
- 小程序 P0 合同、真实 API smoke、PC 管理端真实 API smoke 和钱包审核 E2E 清理入口也必须发送固定确认语，避免残留 pending 提现或跨端验收使用旧 payload。
- 当前节点不改变提现金额口径、提现状态或接口边界，仍使用 `/api/admin/v1/*`，金额对外为元、数据库内部为分。
- 当前已通过验证：
  - `npm --prefix backend test -- wallet.contract.test.ts`
  - `npm --prefix backend test -- admin-rbac-action-enforcement.contract.test.ts admin-system.contract.test.ts`
  - `npm --prefix admin-console test -- wallet.api.spec.ts wallet-withdrawal-page-flow.spec.ts`
  - `npm --prefix miniprogram run test:contract`
  - `npm --prefix admin-console run test:smoke`
  - `npm test`
  - `npm run lint`
  - `npm run typecheck`

### 4.32 2026-05-29 用户风险下单闸门第一版

> 历史记录：2026-11-10 已按开发阶段直接调整原则删除本节所述用户账号风险字段、服务和下单闸门。当前账号限制统一使用 `Account.status`；本历史记录仅用于追溯，不构成现行契约。

本轮继续推进“生产财务与风险闭环”，把 PC 管理端已有用户风险等级接入用户侧创建订单/预订入口：

- 后端新增 `evaluateAccountOrderCreationRisk`，统一读取 `Account.status`、`riskLevel` 和 `riskTags`。
- `riskLevel=blocked` 是用户侧创建入口硬拦截，返回 403：`账号已被限制下单，请联系客服处理`。
- 当前接入入口：
  - `POST /api/v1/orders`
  - `POST /api/v1/special-offers/orders`
  - `POST /api/v1/campsites/bookings`
  - `POST /api/v1/tours/bookings`
- 拦截发生在订单/预订创建、车辆锁创建、优惠券消耗和名额占用之前；后端合同测试固定无副作用。
- `watch`、`restricted` 当前保持为运营观察/限制标记，不在本轮自动改写订单状态或伪造人工审核通过。
- 当前已通过验证：
  - `npm --prefix backend test -- orders.contract.test.ts`
  - `npm --prefix backend test -- special-offers.contract.test.ts`
  - `npm --prefix backend test -- campsite.contract.test.ts`
  - `npm --prefix backend test -- tour.contract.test.ts`
  - `npm --prefix backend run typecheck`

### 4.33 2026-05-29 驾驶证驳回下单闸门第一版

本轮继续推进“驾驶资格、黑名单、隐私脱敏、敏感操作二次确认和数据权限”生产加固，先把 PC 管理端驾驶证审核结果接入车辆租赁类用户侧创建入口：

- `evaluateAccountOrderCreationRisk` 新增驾驶证状态读取，可按入口选择是否启用 `rejected` 驾驶证硬拦截。
- 当前启用入口：
  - `POST /api/v1/orders`
  - `POST /api/v1/special-offers/orders`
- PC 管理端通过 `/api/admin/v1/users/:id/driver-license/review` 驳回驾驶证后，上述创建入口返回 403：`驾驶证审核未通过，请更新驾驶证资料后再下单`。
- 拦截发生在订单落库、车辆锁创建和优惠券消耗之前；后端合同测试固定无副作用。
- 营地预订和旅游报名不绑定驾驶资格，本轮继续只受账号状态与 `blocked` 风险等级闸门约束。
- `pending`、`missing` 暂保持现有流程，后续如需强制准入需先补齐运营规则、真机资料采集和验收口径。
- 当前已通过验证：
  - `npm --prefix backend test -- orders.contract.test.ts`
  - `npm --prefix backend test -- special-offers.contract.test.ts`
  - `npm --prefix backend run typecheck`

### 4.34 2026-05-29 PC 用户中心隐私脱敏第一版

本轮继续推进“驾驶资格、黑名单、隐私脱敏、敏感操作二次确认和数据权限”生产加固，把 PC 用户中心默认响应中的证件类敏感字段收口为脱敏摘要：

- `GET /api/admin/v1/users` 返回的 `driverLicense` 只保留状态与脱敏后的驾驶证号，驾驶证正反面图片 URL 统一返回 `已隐藏`。
- `GET /api/admin/v1/users/:id` 中的驾驶证资料同样默认脱敏；联系人 `idCard`、`driverLicenseNo` 返回掩码，联系人驾驶证正反面图片 URL 返回 `已隐藏`。
- 用户导出继续只输出 `driverLicenseStatus` 等运营汇总字段，不输出身份证、驾驶证号、驾驶证图片或银行卡等敏感原文。
- PC 前端类型与用户中心页面逻辑兼容 `sensitiveMasked` 标记，页面当前仍按状态驱动审核动作。
- 当前不新增“查看原始证件图片/原始证件号”的绕过接口；如后续确需查看原文，应单独设计高风险权限、二次确认和审计留痕。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-users.contract.test.ts`
  - `npm --prefix admin-console test -- admin-users-page-flow.spec.ts`

### 4.35 2026-05-29 用户风险阻断高风险二次确认

本轮继续推进“驾驶资格、黑名单、隐私脱敏、敏感操作二次确认和数据权限”生产加固，把会触发用户侧下单硬拦截的 `blocked` 风险更新从普通用户中心管理动作拆成高风险操作：

- 新增独立高风险动作权限 `users.risk.block`，系统权限目录标记为 `high` 且 `requiresSecondConfirm=true`。
- PC 管理端将用户风险等级从非 `blocked` 调整为 `blocked` 时，后端先校验 `users.risk.block`，再校验固定确认语 `确认阻断用户下单`。
- 缺失或错误确认语返回 400：`user risk block second confirmation mismatch`，且不改变账号风险等级、风险标签或备注。
- PC 用户中心选择“阻断”时弹出中文高风险确认框，确认后请求体携带固定 `secondConfirmText`。
- 成功阻断会在 `AdminAuditLog.metadata` 中记录 `highRiskSecondConfirm=true` 和确认语；`watch`、`restricted` 仍保持普通风险标记流程。
- RBAC 合同测试固定只有 `users.manage` 时可访问用户中心但不能阻断用户；补齐 `users.risk.block` 后才允许进入业务更新。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-users.contract.test.ts`
  - `npm --prefix backend test -- admin-rbac-action-enforcement.contract.test.ts`
  - `npm --prefix admin-console test -- admin-users-page-flow.spec.ts admin-users.api.spec.ts`

### 4.36 2026-05-29 分享邀请增长归因摘要

本轮继续推进“渠道归因、达人分销、经营驾驶舱”中可在仓库内真实闭环的站内分享邀请部分：

- `GET /api/admin/v1/marketing/share-invite/summary` 响应新增 `attributionSummary`、`shareSceneFunnels` 和 `topInviters`。
- `attributionSummary` 基于被邀请账号的成功支付与成功退款返回归因支付收入、归因退款、归因净收入、奖励池金额、奖励池 ROI 和奖励池成本率。
- `shareSceneFunnels` 基于真实分享记录按 `scene` 聚合分享次数、浏览次数、转化次数、点击转化率和分享转化率。
- `topInviters` 基于真实邀请关系、订单状态、支付、退款和奖励台账返回邀请人注册数、支付账号数、完成账号数、净收入、奖励池金额、ROI 和成本率。
- PC 管理端“分享推广与邀请奖励”页新增场景漏斗、归因净收入、奖励池 ROI 和邀请人 ROI 排名展示。
- 当前节点只覆盖站内分享邀请链路，不伪造外部广告平台归因、真实渠道码投放、达人结算或第三方投放 ROI。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-share-invite.contract.test.ts`
  - `npm --prefix admin-console test -- admin-share-invite-page-flow.spec.ts admin-share-invite.api.spec.ts`

### 4.37 2026-05-30 经营报表经营质量摘要

本轮继续推进“经营效率与资产运营”中可在仓库内真实闭环的经营质量部分，扩展 PC 财务中心经营报表：

- `GET /api/admin/v1/finance/operating-report` 响应的 `summary` 和 `stores[]` 新增 `totalOrderCount`、`cancelledOrderCount`、`cancellationRate`、`incidentCount`、`incidentOrderCount`、`incidentRate`、`accidentIncidentCount`、`accidentOrderCount` 和 `accidentRate`。
- 响应顶层新增 `incidentTypeRecords[]`，每项包含 `reportType`、`incidentCount` 和 `incidentOrderCount`，用于按异常类型展示事故、故障、救援、违章、争议等分布。
- 经营质量账期以符合城市/门店筛选的 `Order.createdAt` 落入 `from/to` 为准；异常统计只读取这些订单关联的真实 `OrderIncidentReport`。
- 异常率和事故率按去重订单数 / 账期订单数计算，异常单数和事故单数仍保留原始单据数量，避免一笔订单多张异常单被误读为多笔订单风险。
- PC 财务中心“经营报表”页签已展示取消订单、取消率、异常订单、异常率、事故订单、事故率和异常类型表。
- 当前节点不新增预测模型、车联网事故自动识别、外部投放归因或第三方渠道数据，只基于仓库已有订单和异常单事实源。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-finance.contract.test.ts`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts admin-finance.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.38 2026-05-30 经营报表城市经营摘要

本轮继续推进“城市经营”中可在仓库内真实闭环的部分，不新增并行接口，继续扩展 PC 财务中心经营报表：

- `GET /api/admin/v1/finance/operating-report` 响应顶层新增 `cityRecords[]`。
- `cityRecords[]` 每项包含 `cityId`、`cityName`、`storeCount`、`orderCount`、`paymentCount`、`refundCount`、`grossRevenue`、`refundAmount`、`netRevenue`、`ownerIncome`、`platformGrossMargin`、`grossMarginRate`、经营质量字段和城市级 `channelSettlementRecords[]`。
- 城市记录由同一批符合 `from/to`、`cityId`、`storeId` 筛选的订单、支付、退款、托管车辆绑定和异常单聚合而来；金额口径仍为元，数据库内部仍为分。
- `storeId` 筛选存在时，`cityRecords[]` 只统计被筛选门店所在城市内的该门店数据，不把同城其它门店混入结果。
- PC 财务中心“经营报表”页签新增城市经营表，展示城市、门店数、支付订单、净收入、平台毛利、毛利率、取消率、异常率和事故率。
- 当前节点不新增外部广告归因、预测模型、真实渠道账单自动下载或生产运营策略结论，只做仓库已有事实源的城市维度只读摘要。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-finance.contract.test.ts`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts admin-finance.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.39 2026-05-30 分享邀请站内转化质量摘要

本轮继续推进“渠道归因、达人分销、经营驾驶舱”中可由仓库已有事实源真实闭环的站内转化质量部分：

- `GET /api/admin/v1/marketing/share-invite/summary` 响应新增 `conversionQualitySummary`。
- `conversionQualitySummary` 包含 `viewToRegistrationRate`、`registrationToPaidRate`、`paidToCompletedRate`、`rewardCostPerRegistration`、`rewardCostPerPaidAccount`、`rewardCostPerCompletedAccount`、`netRevenuePerRegistration`、`netRevenuePerPaidAccount` 和 `netRevenuePerCompletedAccount`。
- 转化率基于同一接口已有真实分享浏览、邀请注册和被邀请账号订单状态计算；金额字段以真实成功支付、成功退款和待确认/可发放/已发放奖励台账计算，接口仍统一返回元。
- PC 管理端“分享推广与邀请奖励”页新增站内转化质量摘要，展示浏览转注册、注册转支付、支付转完成、单注册奖励成本、单支付奖励成本和单完成归因净收入。
- 当前节点只覆盖站内分享邀请链路质量摘要，不伪造外部广告平台归因、达人渠道码、第三方投放 ROI 或生产增长策略结论。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-share-invite.contract.test.ts`
  - `npm --prefix admin-console test -- admin-share-invite-page-flow.spec.ts admin-share-invite.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.40 2026-05-30 托管资产运营摘要

本轮继续推进“经营效率与资产运营”中可由仓库现有事实源真实闭环的托管运营部分：

- `GET /api/admin/v1/hosting/vehicle-bindings` 响应新增 `assetOperationSummary`。
- `assetOperationSummary` 包含托管绑定总数、运营中/暂停/终止/待完善数量、有效合同数、30 天内合同临期数、合同归档缺失数、资产就绪数、资产风险数、累计收益、今日待结、本月预估和运营中单车均收。
- `assetRiskRecords[]` 基于合同编号、合同文件、签名资产、合同到期日、保险状态/保险到期日和下次维保时间生成只读提示；提示不改变车辆、订单、托管绑定、合同或履约状态。
- 收益字段继续复用托管收益台账的真实订单口径，排除待支付、取消、删除和 `hosting-self-use:` 自用备注订单，金额对外仍为元。
- PC 管理端“托管运营台账”页顶部展示资产运营摘要和风险提示条，并继续保留车辆绑定、合同、收益、维保和运营状态操作。
- 2026-11-27 微信托管运营台账使用 `GET /api/ops/v1/hosting/vehicle-bindings` 和 `GET /api/ops/v1/hosting/income-ledger`，逐次验证平台员工 `hosting.operations.manage`。查询复用 PC 的风险、收益、筛选和分页计算。微信响应省略完整手机号、合同原件及签名地址，车辆搜索也排除手机号。此条契约覆盖查询，绑定维护及划款另行办理接入。
- 托管逐单收益的 PC 和微信接口分别使用 `/api/admin/v1/hosting/income-ledger/:orderId` 与 `/api/ops/v1/hosting/income-ledger/:orderId`。`GET /settlement-review` 返回订单完成时记录的分成比例和完成时间、可分成费用、车主应得金额、阻止原因及既有入账结果。`POST /settle` 根据服务端订单和合同快照入账，重复办理返回既有结果。两端都校验 `hosting.operations.manage`，微信入账结果省略车主账号 ID。
- 合同快照在租赁订单完成事务中记录车主和比例。历史订单缺少快照或合同无法唯一确定时，保留核对结果并阻止入账。原绑定的暂停付款状态、未结异常费用及退款也参与入账复核。资金流水、钱包入账和审计在同一事务写入。
- PC 与微信通过各自前缀下的 `POST /v1/hosting/bindings/:id/income-payout-pause` 暂停或恢复有效绑定的收益付款。接口校验 `hosting.operations.manage`、变更原因和绑定版本，微信必须提供 `expectedUpdatedAt`。状态更新与审计同事务。现有 PC 结算持有订单锁后核对流水，并用绑定锁复核暂停及唯一归属。
- 双端通过 `POST /v1/hosting/bindings/:id/terminate` 办理终止，沿用 `hosting.operations.manage`，微信必须提交绑定版本及原因。终止前核对未结束订单及未结成本，逾期未归还、异常挂起及待补款均会阻断。通过后同事务结束托管合同、暂停付款和写审计，保留原车辆位置。通用绑定编辑不能直接进入终止状态，已终止绑定不能新开成本单。
- 微信托管台账新增 `POST /api/ops/v1/hosting/vehicle-bindings` 与 `PATCH /api/ops/v1/hosting/vehicle-bindings/:id`。平台员工可按完整手机号核对在用客户账号，并按车辆名称或车牌选车。写入需要原因，微信编辑必须提供版本。双端锁定车辆后核对唯一生效绑定，对已有未结束订单、历史成本、授权或已入账收益的绑定限制更换归属。微信维护合同编号、状态和日期，合同原件及签名地址沿用既有 PC 归档入口。
- PC 和微信通过各自前缀下的 `GET /v1/hosting/income-ledger/:orderId/settlement-review` 核对托管收益。展示已入账流水或参加分成的费用、登记比例及待处理项。登记比例是否适用仍需核对合同时间口径。核对接口只读。现有 PC 入账接口防止待补款、有退款待核对、待结订单成本或零分成费用的订单入账。
- 当前节点不新增资产估值、真实资产评级模型、IoT 设备事件、外部维保系统或生产运营策略结论。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-hosting-operations.contract.test.ts`
  - `npm --prefix admin-console test -- hosting-operations-page-flow.spec.ts hosting.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.41 2026-05-30 众筹风险揭示与适当性确认

本轮继续推进“经营效率与资产运营”中可由仓库现有事实源真实闭环的众筹合规前置材料：

- `GET /api/v1/crowdfunding/projects` 和 `GET /api/v1/crowdfunding/projects/:id` 响应新增 `riskDisclosure`。
- `riskDisclosure` 包含 `version=crowdfunding-risk-v1`、`title`、`summary`、`projectSnapshot`、`items`、`suitabilityQuestions` 和 `requiredConfirmText=我已阅读并理解众筹风险揭示`。
- `POST /api/v1/crowdfunding/participate` 请求体新增强制字段：`riskDisclosureVersion`、`riskConfirmed=true`、`riskConfirmText`、`suitabilityAnswers[]`。缺失、版本不匹配、固定确认语不匹配或任一必答问题未确认时，后端返回 400，且不创建订阅、不增加项目已售份额或参与人数。
- `CrowdfundingSubscription` 新增结构化留痕字段 `riskDisclosureVersion`、`riskConfirmedAt`、`riskConfirmText` 和 `suitabilityAnswers`。
- 小程序 `pages/hosting-sub/crowdfunding/participate.vue` 展示风险揭示、适当性问题和最终确认；`miniprogram/api/crowdfunding.ts` 统一通过 payload builder 提交新契约。
- 当前节点不新增监管备案、电子签章、真实法务审查或收益保证；完整合规审查仍需要后续业务/法务材料。
- 当前已通过验证：
  - `npm --prefix backend run prisma:generate`
  - `npm --prefix backend run prisma:deploy`
  - `npm --prefix backend test -- crowdfunding.contract.test.ts`
  - `node --no-warnings --experimental-strip-types --test miniprogram/tests/unit/crowdfunding.test.ts`
  - `npm --prefix backend run typecheck`

### 4.42 2026-05-30 众筹份额转让规则确认

本轮继续推进“经营效率与资产运营”中可由仓库现有事实源真实闭环的众筹退出/转让规则：

- `GET /api/v1/crowdfunding/shares/:id` 响应新增 `exitRuleDisclosure`。
- `exitRuleDisclosure` 包含 `version=crowdfunding-exit-v1`、`title`、`summary`、`projectSnapshot`、`items` 和 `requiredConfirmText=我已阅读并理解众筹份额转让规则`。
- `POST /api/v1/crowdfunding/shares/sell` 请求体新增强制字段：`exitRuleVersion`、`exitConfirmed=true`、`exitConfirmText`。缺失、版本不匹配或固定确认语不匹配时，后端返回 400，且不创建 `CrowdfundingShareListing`。
- `CrowdfundingShareListing` 新增结构化留痕字段 `exitRuleVersion`、`exitConfirmedAt` 和 `exitConfirmText`。
- 小程序 `pages/hosting-sub/crowdfunding/sell-share.vue` 从真实份额详情加载转让规则，完成确认后才调用 `listShareForSale`；`miniprogram/utils/crowdfunding.ts` 统一构造新版挂牌 payload。
- 当前节点不新增监管备案、电子签章、真实法务审查、平台回购或保本退出承诺。
- 当前已通过验证：
  - `npm --prefix backend run prisma:generate`
  - `npm --prefix backend run prisma:deploy`
  - `npm --prefix backend test -- crowdfunding.contract.test.ts`
  - `node --no-warnings --experimental-strip-types --test miniprogram/tests/unit/crowdfunding.test.ts`
  - `npm run docker:up`
  - `npm --prefix miniprogram run test:contract`
  - `npm --prefix miniprogram run test:ui`
  - `npm --prefix backend run typecheck`

### 4.43 2026-05-30 众筹收益摘要真实回显

本轮继续推进“经营效率与资产运营”中可由仓库现有事实源真实闭环的众筹收益摘要：

- 后端新增当前登录用户维度的 `CrowdfundingIncomeRecord.amount` 按项目聚合能力，金额仍按“数据库分、接口元”口径返回。
- `GET /api/v1/crowdfunding/my-projects` 的 `myIncome` 使用该用户在对应项目的真实累计收益。
- `GET /api/v1/crowdfunding/my-shares` 的 `totalIncome` 和 `GET /api/v1/crowdfunding/shares/:id` 的 `totalIncome` 使用当前登录用户在对应项目的真实累计收益。
- `GET /api/v1/crowdfunding/statistics` 的 `totalIncome` 使用当前登录用户全部众筹收益记录累计值；提现只影响 `availableAmount`、`withdrawnAmount` 和 `pendingWithdrawalAmount`，不抹掉历史累计收益。
- 公开 `GET /api/v1/crowdfunding/share-market` 不暴露卖家累计收益；买家受让份额后不会继承卖家的历史 `share_transfer` 收益摘要。
- 当前节点不新增收益分配、监管结算、电子签章、真实法务审查或收益承诺，只把已有真实收益明细回显到用户侧摘要字段。
- 当前已通过验证：
  - `npm --prefix backend test -- crowdfunding.contract.test.ts`
  - `node --no-warnings --experimental-strip-types --test miniprogram/tests/unit/crowdfunding.test.ts`

### 4.44 2026-05-30 第三方渠道 readiness 闸门第一版

本轮继续推进“第三方渠道真实联调”中可由仓库内自动化闭环的准备度部分，不把缺少外部凭证的本地环境伪装为已联调：

- 新增根命令 `npm run third-party:readiness`，脚本为 `scripts/third-party-channel-readiness.mjs`。
- readiness 检查项覆盖地图地址解析、短信发送与状态回调、微信订阅消息模板、客服通知 Webhook、电子合同签署与回调。
- 后端系统配置新增 `notification` 分类；PC 系统配置页新增“通知渠道”页签，保存短信服务商、短信签名、短信模板、短信 HTTPS 回调、微信订阅消息模板和客服通知 Webhook。
- 脚本可读取 PC 系统配置导出的 `settings[]` 或 `{ map, notification, wechat, contract }`，并结合真实环境变量与 `CHANNEL_CALLBACK_SECRETS` 判断 `ready`、`manual`、`blocked`。
- 当前节点只固定配置、准备度和验收闸门，不新增短信真实发送器、微信订阅消息真实到达、客服工单回执、电子合同签署成功或地图生产配额结论。
- 当前已通过验证：
  - `node --test scripts\third-party-channel-readiness.test.mjs`
  - `npm --prefix backend test -- admin-system.contract.test.ts`
  - `npm --prefix admin-console test -- system-settings-page-flow.spec.ts system.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.45 2026-05-30 真机工具链 readiness 闸门第一版

本轮继续推进“真机与工具链复核”中可由仓库内自动化闭环的准备度部分，不把缺少真实设备的环境伪装为已验收：

- 根命令 `npm run toolchain:readiness` 当前由 `scripts/toolchain-readiness.mjs` 提供。
- readiness 检查项以当前 `scripts/toolchain-readiness.mjs` 为准，覆盖 Docker CLI、Docker Compose、HBuilderX 路径和微信开发者工具 CLI 路径；不再检查或执行已移除的 `mp-weixin` 产物补丁。
- 本地 `127.0.0.1` / `localhost` API 基址会返回 `manual`，提醒真机前必须切到同网段可访问地址或 HTTPS 预发域名。
- 当前节点只固定工具链路径准备度，不代表拍照权限、图片像素水印、原生扫码、原生定位、离线队列或微信基础库行为已经在真实设备上验收。
- 当前已通过验证：
  - `npm run toolchain:readiness`
  - `npm run toolchain:readiness -- --no-wechat-cli-probe --no-backend-probe`

### 4.46 2026-05-30 企业团建需求 readiness 台账

本轮继续推进“企业/团建订单、合同、发票、授信和对公结算”中可由仓库真实闭环的需求台账与准备度部分，不把外部签约、开票、授信或银行结算伪装为已完成：

- 用户侧新增 `GET /api/v1/enterprise-bookings` 和 `POST /api/v1/enterprise-bookings`，小程序页面锚点为 `pages/business/enterprise/booking.vue`。
- `POST /api/v1/enterprise-bookings` 请求字段包含企业名称、联系人、手机号、场景、车辆数、人数、用车时间、取还门店、行程、预算、合同/发票/授信需求和结算方式；后端会先复用账号风险下单闸门，`blocked` 风险账号返回 403 且不落库。
- 用户侧响应返回 `requestNo`、企业与联系人、场景、时间、门店、预算、`status/statusText`、合同/发票/授信/对公结算状态和 `readinessSummary`；金额继续按数据库“分”、接口“元”口径返回。
- PC 管理端新增 `GET/POST/PATCH /api/admin/v1/enterprise-bookings`，页面锚点为 `/enterprise/bookings`，用于需求创建、筛选、审核和准备度更新。
- 企业需求状态使用 `pending`、`reviewing`、`approved`、`rejected`、`converted`、`cancelled`；readiness 状态使用 `not_required`、`pending`、`ready`、`blocked`。
- 微信平台管理通过 `/api/ops/v1/enterprise-bookings` 查询、录入、审核需求并转单，实时校验 `enterprise.bookings.manage`。微信按联系人手机号精确关联在用客户，PC 可明确提供客户账号。微信审核携带需求版本。审核、转单和审计受同一需求行锁保护，重复转单回读原主单。需要合同或授信的需求转单仍要求正式签署或批准状态，准备度 `ready` 只表示已准备。门店履约入口和范围沿用原规则。
- PC 审核会写入 `AdminAuditLog`，`enterprise.bookings.manage` 作为动作权限边界；当前不生成真实订单、不调用合同签署、不开票、不授信审批、不确认银行到账或对公结算完成。
- 人工验收 seed 新增 `TEST-ENT-001~003`，一键添加测试数据与 `npm run test-data:verify` 当前覆盖 16 个业务域。
- 当前已通过验证：
  - `npm --prefix backend test -- enterprise-bookings.contract.test.ts`
  - `npm --prefix backend test -- admin-rbac-action-enforcement.contract.test.ts`
  - `npm --prefix backend test -- admin-system.contract.test.ts`
  - `npm --prefix admin-console test -- enterprise.api.spec.ts enterprise-booking-page-flow.spec.ts app-shell-navigation.spec.ts system.api.spec.ts system-settings-page-flow.spec.ts`
  - `npm --prefix miniprogram run test:ui`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`
  - `npm run test-data:verify`

### 4.47 2026-05-30 营地/旅游保险与附加服务可追溯

本轮继续推进“营地、旅游、租车一体化套餐，支持附加购、保险、装备、司机、清洁包”中可由仓库真实闭环的订单费用和运营可视化部分，不把外部承保或供应商履约伪装为已完成：

- 旅游报名 `POST /api/v1/tours/calculate-price` 已支持 `insurancePlanId`、`insurancePlanName` 和 `additionalServices[]`，响应返回 `insuranceFee`、`servicesFee`、`totalPrice` 与包含保险/附加服务的费用明细。
- 旅游报名创建、用户侧订单详情和 PC 管理端旅游订单列表会保留并回显 `insurancePlan`、`insurancePlanId`、`insurancePlanName`、`additionalServices`、`insuranceFee`、`servicesFee`。
- 营地预订详情和 PC 管理端营地预订列表同样回显保险方案、附加服务、保险费和服务费；营地当前只做已入库订单字段追溯，不新增用户侧试算接口承诺。
- 人工验收 seed 中 `TEST-CAMP-ORDER-001` 使用 `test-campsite-basic / 测试营地基础险` 与 `bbq / 营地BBQ套餐`，`TEST-TOUR-ORDER-001` 使用 `test-tour-basic / 测试旅游基础险` 与 `equipment_pack / 随车装备包`。
- `npm run test-data:verify` 的 API 覆盖检查新增 `campsite-tour-extras-api`，要求真实管理端接口返回可展示保险与附加服务，避免测试数据退回只有旧 `code/price` 的不可读结构。
- 当前节点只完成订单费用、详情回显、PC 列表展示和人工验收数据准备；不代表真实保险承保、装备配送、司机服务、清洁服务或第三方供应商结算已完成。
- 当前已通过验证：
  - `npm --prefix backend test -- campsite.contract.test.ts tour.contract.test.ts`
  - `npm --prefix admin-console test -- campsite-bookings-page-flow.spec.ts tour-bookings-page-flow.spec.ts campsite.api.spec.ts tour.api.spec.ts`
  - `npm --prefix miniprogram run test:contract`
  - `npm --prefix miniprogram run test:ui`
  - `node --test scripts/test-order-data-verification.test.mjs`
  - `npm --prefix backend test -- manual-verification-seed.contract.test.ts`
  - `npm --prefix backend run prisma:seed:manual`
  - `npm run test-data:verify`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.48 2026-05-30 普通租赁保险与附加服务可追溯

本轮继续推进“营地、旅游、租车一体化套餐，支持附加购、保险、装备、司机、清洁包”中的普通租赁订单费用追溯部分，仍不把外部承保、设备配送或供应商服务伪装为已完成：

- 普通租赁 `POST /api/v1/orders/calculate-price` 和 `POST /api/v1/orders` 支持 `insurancePlanName` 与 `additionalServices[]`；保险类型继续使用 `insuranceType`，`comprehensive` 会归一为 `full`，兼容旧 `premium`。
- 普通租赁价格试算和订单创建统一使用 `pickupTime`、`returnTime` 可解析时间字符串；`pickupDate`、`returnDate` 仅保留为小程序页面表单状态，不再作为后端价格试算参数。
- 普通租赁订单创建统一要求嵌套 `contactInfo`；扁平 `contactName`、`contactPhone`、`contactIdCard`、`contactDriverLicense` 输入参数已删除。订单表中的同名字段仍作为历史快照和运营读取字段保留。
- 标准租赁订单响应统一返回 `contactName/contactPhone`；历史 `pickupContactName/pickupContactPhone` 响应别名已删除，小程序订单详情不再回退读取别名。
- 后端 `Order` 已持久化 `insurancePlanName`、`additionalServices` 和 `serviceFee`；对外金额仍为元，数据库内部仍为分。
- 用户侧订单列表/详情返回 `insurancePlanId`、`insurancePlanName`、`insurancePlan`、`additionalServices`、`insuranceFee` 和 `serviceFee`；普通租赁使用 `serviceFee`，区别于营地/旅游的 `servicesFee`。
- 小程序订单确认页会随下单提交保险方案名称和附加服务明细；订单详情页展示保险费用、服务费用和服务名称。
- PC 管理端订单列表新增“保险 / 附加服务”列，订单详情展示保险方案和附加服务明细。
- 人工验收 seed 中 `TEST-ORDER-001` 使用 `basic / 测试租赁基础险` 与 `gps_navigation / GPS导航`；`npm run test-data:verify` 的 API 覆盖检查新增 `rental-extras-api`，要求真实 `/api/v1/orders` 返回可展示保险与附加服务。
- 当前节点只完成订单费用、详情回显、PC 运营核对和人工验收数据准备；不代表真实保险承保、GPS 设备配送、儿童座椅、车载 WiFi、异地还车供应商服务或第三方结算已完成。
- 当前已通过验证：
  - `npm --prefix backend test -- orders.contract.test.ts`
  - `npm --prefix admin-console test -- order-list-page-flow.spec.ts order-detail-page-flow.spec.ts`
  - `npm --prefix miniprogram run test:contract`
  - `node --test scripts/test-order-data-verification.test.mjs`
  - `npm --prefix backend test -- manual-verification-seed.contract.test.ts`

### 4.49 2026-05-31 车辆级利用率明细

本轮继续推进“运营规则与报表数据治理”中可由仓库真实数据闭环的库存日历部分，不把生产调度策略或预测模型伪装为已完成：

- `GET /api/admin/v1/vehicles/inventory-calendar` 响应的 `summary` 新增 `vehicleUtilization[]`。
- `vehicleUtilization[]` 每项包含车辆、门店、城市、来源类型、总车日、可租车日、订单占用、调拨在途、维修整备、运营锁定、不可用、使用中、非订单占用天数、订单占用率、可租率和非订单占用率。
- 车辆级明细与 `utilizationBreakdown`、`storeBreakdown`、`storeRiskAlerts` 共用同一次真实订单、车辆锁定、车辆调拨和车辆状态计算结果，不新增平行状态或单独统计口径。
- PC 管理端“车辆库存日历”新增“车辆利用率明细”表，展示订单占用率、可租率、非订单占用率和订单 / 可租 / 非订单占用车日构成。
- 当前节点只提供只读运营分析指标，不自动改变车辆、订单、锁定或调拨状态，也不代表生产需求预测、自动调拨或正式运营策略已经完成。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-vehicle-inventory-calendar.contract.test.ts`
  - `npm --prefix admin-console test -- admin-vehicles-page-flow.spec.ts admin-vehicles.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.50 2026-05-31 调拨流程状态摘要

本轮继续补齐车辆库存日历中可由仓库真实调拨记录闭环的调拨分析，不把自动调度、预测模型或生产运营策略伪装为已完成：

- `GET /api/admin/v1/vehicles/inventory-calendar` 响应的 `summary` 新增 `transferFlowSummary`。
- `transferFlowSummary` 顶层返回调拨次数、涉及车辆数、路线数、在途车日、计划调拨数、缺计划时间数、当日完成数、提前完成数、跨日调拨数、状态构成和路线明细。
- 路线明细 `routeRecords[]` 按 `fromStoreId -> toStoreId` 聚合，返回起止门店、调拨次数、车辆数、在途车日、最近计划时间、最近完成时间、调拨后车辆状态计数、调拨原因和该路线的流程状态构成。
- 后端流程状态仅由已有 `VehicleTransferRecord.scheduledAt`、`transferredAt`、`statusAfterTransfer` 和 `reason` 计算；同一次库存日历循环统计在途车日，不新增平行状态或写入副作用。
- PC 管理端“车辆库存日历”新增“调拨流程状态”只读面板，展示调拨 KPI、状态标签和路线表，帮助运营识别跨日调拨、缺计划时间和高频路线。
- 当前节点不自动改变车辆、订单、锁定或调拨状态，也不代表生产预测模型、自动调拨、真实渠道需求调度或正式运营策略已经完成。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-vehicle-inventory-calendar.contract.test.ts`
  - `npm --prefix admin-console test -- admin-vehicles-page-flow.spec.ts admin-vehicles.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.51 2026-05-31 PC 履约状态推进全局审计

本轮继续补齐履约生产化中的审计追踪，不把移动现场执行和 PC 后台敏感操作混成同一审计层：

- PC 管理端 `PUT /api/admin/v1/fulfillment/tasks/:id/status` 推进现场执行记录状态时，后端在同一事务写入 `AdminAuditLog`。
- 全局审计固定使用 `module=fulfillment`、`action=fulfillment.task.status.update`、`targetType=fulfillment_task`，`targetId` 为对应履约任务 ID。
- `before` / `after` 保存任务状态、备注、接单/开始/完成/取消时间和执行人快照；`metadata` 保存任务号、任务类型、订单 ID/订单号、自有车托管申请 ID/申请号、操作来源、状态流、完成结果类型、附件计数和 assetIntake 标记。
- 移动管理端 `PUT /api/ops/v1/tasks/:id/status` 继续写入 `FulfillmentTaskLog(operatorSource=mobile_admin)` 和任务完成结果，不写 PC 全局 `AdminAuditLog`。
- PC 系统审计页新增模块筛选，支持“全部模块”“系统权限”“履约协同”“订单售后”“财务资金”“托管运营”“车辆库存”“内容运营”“营销增长”；查询和导出都会保留所选模块参数。
- 当前已通过验证：
  - `npm --prefix backend test -- fulfillment.contract.test.ts`
  - `npm --prefix admin-console test -- system-audit-logs-page-flow.spec.ts system.api.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.52 2026-05-31 渠道账单 XLSX 样例字段 readiness

本轮继续推进“真实渠道账单核验”的仓库内准备度，不下载或伪造第三方账单，只把真实样例文件的可读性和对账字段校验向表格文件扩展：

- 新增 `scripts/channel-statement-parser.lib.mjs`，用仓库内解析能力读取 CSV/TXT/XLSX 账单样例，并复用给 readiness 与本地差异识别工具。
- `npm run payment:readiness` 在微信/支付宝启用且配置 `reconciliationStatementSamplePath` 时，会对 `.xlsx` 样例读取第一张表的表头，并要求交易号、金额和状态三类字段齐全。
- `npm run payment:reconciliation-diff` 的 `--channel-statement` 支持 `.xlsx` 渠道账单样例，可与 PC 财务 reconciliation CSV 导出做离线差异识别。
- `.xls` 支持文本/HTML 表格导出样例；老式二进制 `.xls` 当前会明确阻断并要求先转为 `.xlsx`、`.csv` 或 `.txt`，避免把不可解析文件误判为可对账。
- 当前节点仍不下载真实微信/支付宝账单，不写入数据库，也不自动改动支付、退款、钱包或财务记录。
- 当前已通过验证：
  - `node --test scripts\payment-integration-readiness.test.mjs scripts\channel-reconciliation-diff.test.mjs`
  - `git diff --check`

### 4.53 2026-05-31 经营报表税务准备度摘要

本轮继续推进“生产财务与风险闭环”中可在仓库内真实闭环的税务准备度，不伪造开票、报税或正式分账付款完成：

- `GET /api/admin/v1/finance/operating-report` 响应新增 `taxReadiness`，并同步出现在顶层、`summary`、`stores[]` 和 `cityRecords[]`。
- `taxReadiness` 基于真实 `OrderIncidentExpenseReview` 和 `OrderIncidentVendorSettlementLedger` 聚合：费用数量、已审核费用、费用金额、费用税额、税票有效/异常/待校验/不适用数量、缺少发票号数量、供应商结算数量、待供应商结算数量、供应商应付金额和供应商税额。
- 发票号缺口只统计已审核通过且税务状态不是 `not_applicable` 的费用；道路救援等税票不适用样例允许 `invoiceNo=null`，不应触发 `invoiceMissingCount`。
- `requiredTaxExpenseCount`、`readyExpenseCount`、`missingTaxValidationCount`、`ready` 与 `missingItems[]` 用于表达账期内准备度；税票缺口只对已审核通过费用形成要求，未审核费用只进入费用总额，不把报表误判为税务待补。
- 查询账期仍使用 `from/to` 和城市/门店筛选；税务准备度读取账期内已录入的费用与供应商结算，金额口径继续为数据库保存“分”、接口返回“元”。
- PC 财务中心“经营报表”页签新增“税务准备度”只读面板，展示就绪/待补、费用税额、供应商税额、供应商应付和待补标签。
- 当前节点不替代真实发票开具、税务申报、正式分账付款、渠道账单自动下载或财务/税务人工验收。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-finance.contract.test.ts`
  - `npm --prefix admin-console test -- admin-finance-page-flow.spec.ts admin-finance.api.spec.ts`

### 4.54 2026-07-27 Windows 迁移后验证链路恢复

- PC 订单契约新增保留 `archiveCapabilities.canArchive/canUnarchive` 明确布尔值；后端显式返回 `false` 时，页面不得用订单终态或 `archivedAt` 本地推导覆盖。
- PC 订单详情取消、归档和恢复动作使用不可变订单快照；路由切换会使旧异步动作失效，禁止旧订单请求回写新详情页状态。
- 仓库测试收集统一排除 Mac AppleDouble `._*` 文件；这些迁移元数据不是业务源码。
- 本段为历史验证记录，当时使用固定 `daodao_test`。当前写入型测试必须使用每次新建的 `daodao_test_run_*` 临时库；Docker、PC、移动端与小程序验收须分别核对实际后端数据库身份，不能沿用旧库假设。
- 历史 `npm run db:reset:test-data` 曾兼容 Windows npm 子进程启动并执行测试数据写入保护；这不授权对现有保留库重跑。当前写入型验收须走本次临时库编排并核对测试后端身份。
- 当前仓库级 `npm run lint`、`npm run typecheck`、`npm test` 已通过。

## 5. 当前已知边界

以下事项不是仓库代码基线失败，但仍需要单独认识：

1. 真机、小程序 IDE、HBuilderX 行为仍需人工复核；`npm run toolchain:readiness` 已能检查本机 Docker、HBuilderX 和微信工具路径，但不替代真实设备验收
2. 真实支付、供应商付款、短信、微信订阅消息、客服、电子合同、地图等第三方渠道仍需按环境继续联调；支付侧已具备 readiness 体检脚本、微信/支付宝账单样例文件字段检查、本地差异识别工具、PC 差异入库、差异处理审核流、调整凭证第一版和经营报表税务准备度摘要，其中账单样例字段检查和本地差异识别已支持 CSV/TXT/XLSX 以及文本/HTML 形式的 `.xls`；短信、订阅消息、客服、电子合同和地图已具备 `third-party:readiness` 准备度闸门，但这些都不替代真实商户渠道验证、真实发送/签署/回调、渠道账单自动下载、真实开票/报税或完整审批税务闭环
3. 生产数据、费率、审批策略、渠道配置属于环境与运营层问题，不由当前仓库基线自动完成
4. 车联网 GPS、电子围栏、轨迹、电量、碰撞、拖车和异常移动告警仍需真实设备事件、协议和部署环境；当前车辆档案健康提示只读取车辆档案和运营记录，不替代设备联调
5. 站内分享邀请归因摘要和转化质量摘要只统计当前仓库已有分享、邀请、订单、支付、退款和奖励台账，不替代外部广告平台、真实达人渠道码或第三方投放数据联调
6. 经营报表经营质量、城市经营摘要、税务准备度摘要、车辆级利用率明细和调拨流程状态摘要只统计当前仓库真实订单、支付、退款、托管绑定、异常单、费用税票、供应商结算、车辆锁定和车辆调拨，不替代预测模型、车联网事故识别、外部渠道归因、真实渠道账单自动下载、真实开票/报税、自动调拨或生产运营人工复核
7. 众筹风险揭示、投资者适当性确认、份额转让规则和收益摘要真实回显只完成仓库内材料、后端闸门、结构化留痕和已有收入明细聚合，不替代监管备案、电子签章、法务审查、线下适当性尽调或监管结算
8. 托管资产运营摘要只统计当前仓库真实托管绑定、合同字段、车辆档案和托管收益订单，不替代真实资产估值、资产评级模型、外部维保系统或 IoT 设备告警
9. 企业团建需求只完成用户提交、PC 台账、准备度审核、权限边界和审计留痕，不替代真实合同签署、发票开具、授信审批、银行到账或生产对公结算

## 6. 当前建议

如果继续推进，优先顺序建议为：

1. 移动端真机工具链复核：先运行 `npm run toolchain:readiness` 检查本机工具路径，再把拍照权限、图片像素水印、扫码、定位和离线队列放到 HBuilderX/真机环境下冒烟
2. 第三方渠道真实联调：优先用 `npm run payment:readiness` 补齐支付商户参数、供应商付款通道、HTTPS 回调和对账样例；用 `npm run third-party:readiness` 补齐短信、微信订阅消息、客服、电子合同和地图配置后再做真实环境冒烟
3. 运营规则与报表数据治理：库存日历、车辆级利用率明细、调拨流程状态摘要、经营报表和站内分享邀请归因摘要已上线，渠道账期摘要、渠道账单 CSV/TXT/XLSX 样例字段 readiness、本地差异识别工具、PC 差异入库、差异处理审核流第一版和经营报表税务准备度摘要已接入，后续继续接入真实渠道账单自动下载、正式账务调整凭证、正式分账付款、真实开票/报税、外部渠道码和生产级运营策略校准
4. 履约服务继续按复杂度拆分更细领域服务


## 正式小程序支付接入（2026-09-17）

本节为当前支付接口与能力边界；后续渠道退款代码接入已并入本节，不以标题中的首次接入日期判断现行能力。

租车、营地和旅游支付现接入微信 APIv3 / 支付宝 RSA2 正式下单协议，替换 status_refresh 占位参数；缺商户配置拒绝下单。创建支付增加可选 `authCode`（在线支付必需，余额无需），由后端交换付款人身份。回调固定 `/api/v1/payments/notify/wechat`（原始 JSON、验签解密、成功 204）和 `/api/v1/payments/notify/alipay`（form 表单、RSA2 验签、成功纯文本 success），不使用自定义 CHANNEL_CALLBACK_SECRETS。

重复通知在数据库事务中防重；状态回查可向渠道查单补记。取消订单迟到收款只记录待财务核查，不恢复订单。微信/支付宝渠道退款申请、结果通知和查询代码已接入，财务审核通过时按原渠道提交；真实商户退款仍未验收。自动关单、公钥自动轮换和完整平台账号绑定尚未完成。PC 财务沿用现有事实源，移动管理端不新增支付审核功能。正式环境禁用原平台快捷登录的默认测试账号，暂用手机号登录。

材料、配置、Docker 复现和验收边界见[正式支付准备清单](小程序正式支付准备清单.md)；配置检查使用 `npm run payment:online-readiness`。代码对接不等于真实商户联调完成，仍需凭证、公网 HTTPS 回调和两平台真机验收。
## 2026-09-19 合同与协议统一 PDF 模板

普通租赁及其他电子签业务统一使用 PDF 标准模板。模板正文、格式条款和签署位置由 PDF 模板资产维护，业务系统只自动填充订单号、当事人和执行车辆等必要字段；燃油、里程、车况、照片、损伤和现场签名属于独立车辆验收单，不重复进入合同字段。旧的动态文本模板已废弃，不再作为新合同来源。

PC 管理端在“系统管理→合同与协议模板”统一上传和管理租赁、托管、销售、寄售、用户协议、隐私政策等 PDF 模板。电子合同发起、线上协议展示和后续业务调用必须读取已发布模板版本，并保存模板资产引用和版本信息；模板未配置时不得伪造合同已完成。君子签官方 PDF 模板支持表单域、关键字或坐标定位和 `templateParams` 填充，正式发起仍需企业认证、生产凭证、HTTPS 回调和真实联调。

### 后续对话硬规则

- 禁止新增或恢复 HTML 动态合同正文、HTML 合同模板或 `createHtmlContract`、`renderContract` 适配。
- 禁止使用旧模板编号`rental-v1`、`hosting-operation-v1`及同类动态文本编号；当前实现以`*-pdf-v1`和系统模板管理页中已发布版本为准。
- 合同只填充订单号、租客/当事人信息、执行车辆信息等模板声明的必要字段；燃油、里程、车况、照片、损伤、现场签名等事实只进入验收单。
- 任何新增电子签合同、用户协议或隐私协议，必须先在“系统管理→合同与协议模板”上传并发布 PDF，再由业务代码引用模板编号和版本。未发布模板不得发起签署。
## 2026-09-20 合作服务车辆来源快照

合作服务预约创建时，后端按标准化车牌查找车辆档案，并读取该车辆当前有效的合作资源绑定；车辆存在时将车辆ID及来源/分销归因快照写入服务规则快照。合作服务出账使用该冻结快照追加来源或分销奖励，奖励在经营分润之外支付并从平台可让渡余额扣除；不存在平台主体、重复主体或超过平台余额时拒绝出账。后续修改车辆绑定不影响历史服务单。当前仅已通过合作服务与停车契约回归，完整“绑定车辆→完成服务→出账→分润”真实端到端场景仍需补验。

额外来源/分销奖励使用整数分最大余数法分配，多个奖励主体的尾差不会因逐项向下取整丢失。

## 2026-09-20 分润交付审计结论

当前资料录入顺序已确定为：合作方档案 → 角色/账号/结算账户 → 门店与资源绑定 → 版本化分润方案 → 收费项“不参与分润”规则 → 渠道码或用户邀请归因 → 订单/工单冻结快照 → 分润或供应商应付 → 结算批次。PC入口分别位于合作方档案、合作方供应产品目录、分销渠道码和分润与供应商结算页面；这套入口已写入统一开发计划。

## 2026-09-26 本批次契约修正

- 旅游费用目录是旅游产品的保险费和附加服务费事实源；公开 `TourDetail` 返回 `fees`，下单时按目录价格和生效状态生成费用快照，历史快照不回算。
- 旅游产品供应方只能引用合作方供应产品目录；旧单值供应字段仅为历史兼容读取，不再作为新配置入口。旧导游/路线目录停止新增，迁移接口负责将历史资料转为合作方、角色和供应产品。
- `FileAssetReference` 是业务引用保护事实源；旅游图片引用会随图片新增、排序、删除同步，媒体中心删除被引用资产返回冲突。
- `CommissionSettlementBatch` 和 `SettlementBatch` 可选保存 `settlementAccountId`。若批次主体是合作方，创建批次必须绑定有效默认结算账户，付款再次校验账户状态；直接用户钱包分润及无主体历史数据保留兼容路径。

2026-09-20补充：整备/维修执行人员不是仅靠旧角色码授权。必须先在PC“服务执行目录”建立账号主体或合作方主体，配置服务类型、门店范围、有效期和状态，再由发布工单选择目录；移动端每次列表、接单、证据上传和完成提交都重新校验目录，防止停用、过期、跨服务类型、跨门店和未指定目录的账号越权。已有工单引用的目录不得直接更换正式应付主体，应停用旧目录后新建。

本次审计确认：车辆、营地、旅游、合作服务和整备维修已有核心模型或局部链路，但并非所有产品线都已完成统一收费目录、登录后运营配置、真实订单冻结、退款冲减、受限收益对账和外部付款闭环。合作服务出账已在账单事务内按冻结收费项、分润方案和车辆来源额外分成生成分润分录；小程序收益接口支持业务线/账期筛选。分销商/合作门店独立PC工作台、正式对账单导出、销售/商城/寄售/配件统一分润契约仍未完成。任何产品线在补齐上述链路前，不得标记为生产分润已启用。

本次后续修复：PC分润方案新增具体车辆、营地、旅游产品和服务工单范围选择，并可限定供应商、服务执行方等主体角色；后端方案匹配已同时校验资源范围和 `scope.role`，不会再把角色不匹配的方案用于订单。服务收费项规则入口已能加载真实服务工单。管理端类型检查、方案优先级/角色匹配测试和 Docker 运行实例 `/ready` 均已通过。

PC财务退款入口现已读取订单冻结收费项快照。退款创建时可逐项填写本次退款金额，系统校验收费项合计等于退款金额，并把原收费项的“不参与分润”标记带入 `feeItems`；退款审核后的分润冲减继续由后端统一幂等处理。PC财务页面测试21项、后端财务合同测试19项通过。真实微信/支付宝退款渠道仍需外部联调。

微信财务员工使用 `GET /api/ops/v1/finance/refunds/preview?paymentNo=...` 核对原支付单。接口要求平台退款创建权限，返回支付单和订单号码、剩余可退金额及收费项白名单。PC 财务支付列表返回同一冻结快照白名单。两端创建按分项退款时，服务端在订单事务内校验合计和分项余额，从余额扣除有收费项记录的在途及成功退款，并从原订单读取项目名称及分润标记。未提供分项的历史调用继续进入原财务复核路径。

PC分润台账和小程序当前用户收益接口同时返回 `excludedItems`，展示每笔分润中被勾选“不参与分润”的收费项名称、类型和金额，不再只展示排除金额汇总；读取分润快照时兼容历史的收费项数组结构，以及当前计算结果对象中的 `feeItems` 结构；服务工单验收计提也使用同一兼容读取规则；后台主体仍不返回供应商底价或平台成本。

小程序当前用户收益接口支持按 `businessType` 和 `from`/`to` 创建时间筛选账期，汇总、分润明细、退款调整和入账记录仍只限定在当前登录账号或其已绑定合作方主体范围内；日期非法或起止倒置时拒绝请求。
## 2026-09-20 合作方受限 PC 收益工作台

- 有效合作方绑定账号的 `/api/v1/users/profile` 增加 `commission.earnings.self` 权限；未绑定或暂停主体不授予。
- PC 路由 `/partner/earnings` 只在该权限下展示，读取 `/api/v1/commission/my-earnings`，不复用平台 `/api/admin/v1/commission/allocations`。
- 新增 `GET /api/v1/commission/my-earnings/export`。主体范围由令牌账号反查合作方，不接受 `partyId`；导出只含订单、业务线、身份、分润、调整、可结算金额和状态，不含分润基数、供应商底价、平台成本或内部快照。
- 后端专项 4 项、PC 菜单/API/页面专项 47 项及四端类型检查通过。真实付款、生产账号浏览器联调及全产品线归因验收不在本节点完成范围。
# 2026-09-20 供应商结算凭证接口增量

PC 供应商应付结算接口新增：

- `GET /api/admin/v1/settlement-batches/:id`：仅平台财务可用，返回批次及明细，并补充合作方名称。
- `POST /api/admin/v1/settlement-batches/:id/payment-proofs`：仅平台财务可用，上传图片付款凭证；凭证按批次专属类型保存。
- `GET /api/admin/v1/settlement-batches/:id/payment-proofs/:assetId`：仅平台财务可用，校验批次与凭证关联后读取私有文件。

PC 页面已接入批次详情、凭证上传、凭证查看和付款登记。该链路代表平台内部付款凭证留痕，不代表真实银行付款或供应商自助对账已完成。
2026-09-27：删除分润方案的来源方额外支付开关。来源方/渠道方分润统一从平台可让渡余额中扣减并执行余额校验；结算快照不再写入该旧字段。供应商底价与服务执行成本仍通过独立应付链路处理，不进入收入分润。
2026-09-20：`GET /api/admin/v1/cooperation/rules/parties` 返回有效合作方的 `roles[]`；PC 分润方案参与方按角色过滤合作方，方案范围 `role` 使用固定身份枚举下拉。该能力只解决配置入口和错配防护，不代表销售、商城、寄售、配件等产品线已完成统一分润闭环。
2026-09-20：`POST /api/admin/v1/commission/plans` 与 `POST /api/admin/v1/commission/plans/:id/approve` 均执行分润主体身份校验。平台主体唯一；非用户主体必须是有效合作方且登记对应有效角色；用户主体必须是有效账号。审批会重新检查角色状态，防止角色停用后激活旧草稿。专项契约测试覆盖错误分销身份拒绝且不落库。
## 2026-09-21 营地、旅游余额支付供应商应付

`POST /api/v1/campsites/bookings/:orderNo/payments` 与 `POST /api/v1/tours/bookings/:orderNo/payments` 的余额分支现与在线支付使用同一供应商应付服务。成功事务包含余额扣款、支付记录、订单状态、分润与应付；金额使用订单 `supplierCostSnapshot`，不读取后来修改的底价。空快照不补计提。供应商成本仍是内部应付，不改变对外分润基数，也不进入用户创建/支付/详情响应。新增真实数据库契约覆盖两条产品线的有/无初始底价、后改价、重复支付和响应隔离。退款对应供应商退费核销仍待实现。
### 标准收费项目录与分润排除规则

`GET /api/admin/v1/commission/fee-catalog?resourceType=vehicle|campsite|tour|service` 返回当前业务线允许使用的收费项编码、名称和说明。PC收费规则、供应商底价和服务工单发布均使用该目录；分润规则保存与服务工单发布共用后端目录校验函数，必须拒绝目录外编码。收费项勾选语义保持为唯一反向选项：勾选“不参与分润”才排除，未勾选默认参与；订单或工单生成后使用冻结快照，不回算历史记录。

## 2026-09-21 特惠套餐配置选项分页修复

PC 特惠套餐页初始化时，车辆和门店下拉选项原先以 `pageSize=100` 请求，超过对应管理接口的最大值 50，导致页面显示分页校验错误。现改为每页 50 条，按响应 `pagination.pages` 顺序加载全部页；车辆与门店两组加载并行，完整加载后再更新选项。后端及其他端接口契约保持不变。

回归覆盖 101 辆车与 51 个门店的多页加载、空列表、后续页失败传播。实际本地 PC 页面（5174）连接后端（3001）验证：三个首屏接口均返回 200，页面无错误提示，编辑抽屉正常打开；未执行套餐保存或启停写入。
`npm run lint`、`npm run typecheck`、`npm test` 仓库级检查全部通过（后端 523 项、PC 647 项，移动管理端和小程序后续检查亦通过）；新增分页回归 3 项通过。

## 2026-09-22 门店表单时间与标签

PC 门店新增、编辑统一使用营业时间范围选择器，按 `HH:mm-HH:mm` 写入现有 `businessHours` 字符串。不可解析的历史营业时间原样展示并保留，重新选择后才替换。

设施配置、服务项目采用勾选标签，支持自定义添加、取消勾选和历史自定义值回显；每类最多 20 项，与后端数组上限一致，继续使用 `facilities` / `services` 字符串数组，不新增字典接口。自定义标签随门店保存，不作为全局字典。空设施、空服务重新编辑后保持为空。

页面移除服务半径和服务范围说明；新增及编辑请求省略 `serviceArea`，后端保留既有可选契约与历史数据，其他端无需迁移。

验证：仓库级 lint、typecheck 通过；PC 653 项测试、小程序测试通过；后端门店契约测试通过。Edge 浏览器已检查新增和编辑抽屉、时间范围选择、自定义标签添加及勾选切换，未在浏览器提交门店保存。全仓 test 未全绿：后端 hosting.contract.test.ts 的入库车辆名称/sourceType 预期不一致（522 通过、1 失败）；移动管理端 198 项单测通过，但 real-api-smoke 被有效车型前置校验阻挡。未修改这些范围外流程。

## 2026-09-22 托管测试与统一车型库契约对齐

此前门店表单验证记录中的两处失败，根因均为车型库统一后测试未同步：托管车辆名称与基础规格以所选车型为准，车辆来源使用 `hosting`，业务用途包含 `hosting`、`rental`；旧测试仍期待手填车辆名称和 `owner_hosted`，移动端冒烟未传 `modelCatalogId`。

后端托管契约测试改为按固定车型编码 `maxus-v90-living` 选择有效种子车型，校验入库后的车型关联、名称、规格、来源、用途和车辆单独设置的租金。增加缺少车型及不存在车型的拒绝用例，确认返回 409、车辆未创建、任务仍待执行。移动端真实接口冒烟通过车型目录 API 读取该有效车型并提交 ID，随后查询车辆详情验证入库结果；沿用隔离测试库及已有清理流程。业务接口和有效车型校验未放宽。

验证：后端托管 10 项专项测试、移动端真实接口冒烟通过；仓库级 `npm run lint`、`npm run typecheck`、`npm test` 全部通过（后端 523 项、PC 653 项、移动端 198 项单测及真实接口冒烟、小程序 UI/单测及契约检查）。此前记录的两处失败已解决。本轮验证为自动化接口及代码检查，未进行微信开发者工具或移动真机操作。

## 2026-09-22 门店新增与编辑统一、异地还车配置入口

新增和编辑共用原门店编辑抽屉的表单结构：基础资料、设施/服务标签、运营能力、系统费用摘要、通知接收人和默认指派。新增额外填写所属城市和门店名称，操作审计仅在已有门店显示。`POST /api/admin/v1/stores` 新增可选 `serviceCapabilities`、`notificationReceivers`、`defaultAssignees`，复用编辑运营配置的校验，在创建事务中一并落库，避免先创建再保存运营配置导致部分成功。旧调用方不传时保持兼容。

编辑继续区分基础资料和运营配置保存，但保存一部分不再覆盖另一部分未提交的草稿。新增/编辑统一使用同一套字段规范化与账号选项。

异地还车由增值费用中心的 active 平台级 `ValueFee` 统一管理。旧 `store_fee.crossStoreReturnRules` 只通过一次性迁移转换为 `rental-cross-store-return`；可识别规则写入基础费、免费距离、每公里费用和进位单位，无法识别的规则写入 `ValueFeeMigrationIssue`，不再作为订单运行时事实源。门店页只展示统一费用摘要，不提供门店级例外费率。

验证：后端创建配置契约回归通过；本地 Docker 后端已重建并通过 `/ready`。`node --env-file=.env --import ./backend/node_modules/tsx/dist/loader.mjs scripts/verify-store-editor.mts` 在本地隔离测试库使用 Edge 实际完成创建、重新编辑、双向草稿保留、异地还车开关保存与门店摘要回显，最终清理测试门店、恢复原费用。仅外部地图定位响应使用固定测试坐标，业务保存/查询均连接运行中的后端；不代表真实地图服务或移动真机验收。全仓检查结果待本轮结束记录。
# 2026-09-28 统一增值费用中心契约

- PC 管理端客户增值费用统一进入 `/value-fees`：租车保险/服务费/异地还车费、营地客户附加服务、旅游保险与附加服务、合作业务客户附加费均使用 `ValueFee` 目录；费用按 `businessLine`、作用域、计价单位、适用门店和版本管理。
- 优惠券、分润规则、售后成本、静态停放套餐、会员套餐明确排除在客户增值费用目录之外，继续由各自业务模块维护。
- 原门店费用编辑页、旅游费用编辑器全部取消；`store_fee` 仅返回运行时摘要，写入返回 410；旅游旧费用管理接口已移除。订单下单和详情继续使用冻结费用快照，不改变历史订单金额。
- 后台接口为 `GET/POST /api/admin/v1/value-fees`、`GET/PATCH/DELETE /api/admin/v1/value-fees/:id` 与 `POST /api/admin/v1/value-fees/:id/disable`，权限为 `value-fees.view/create/update/delete/disable`。删除请求提交 `{ version }`，校验权限、版本与运行时引用，删除和审计同事务；被现有计费链路引用的费用不允许删除。金额数据库保存分，PC 表单展示元；删除、停用均不修改历史快照。
- 2026-10-22：PC 费用类型使用中文选项，内部编码不变，未知类型明确标为待确认；计价单位为元/单、元/日、元/公里、元/人、元/次。`maxDays` 是可选的收费封顶天数（1～365 的整数），仅 `per_day` 可设置，空值不封顶；50 元/日、5 日封顶时按 `5000 × min(实际计费天数, 5)` 分计算，3 日 150 元、5 日及以上 250 元。规则由服务端用于普通租赁附加服务及普通/特惠保险计费，新订单冻结规则与金额，不追溯修改已有订单；现有续租不收保险和附加服务，本次不新增续租收费。
- 迁移无法识别的旧费用写入 `ValueFeeMigrationIssue`，禁止静默丢弃；发布前必须核对台账和隔离库迁移结果。
- 租车普通订单和特惠套餐创建/报价会按保险编码读取活动 `ValueFee`，托管自用申请会优先读取统一目录中的保险、服务费和异地费并冻结到申请结果；目录缺失时拒绝报价，不再静默采用客户端金额。

### 商城过户凭证（2026-10-01）
销售二手/寄售订单的过户资料通过 /api/admin/v1/sales-orders/:id/transfer-evidence/upload 上传为订单隔离的私有 FileAsset，再由 /transfer-evidence 登记；接口校验订单状态、业务类型、凭证 kind 与上传者，不接受任意外链或客户端伪造凭证。该登记仅表示资料已登记，不等于过户已审核或银行付款完成。

### 商城寄售结算（2026-10-01）
寄售委托结算使用 /api/admin/v1/mall/consignment-mandates/:id/settlement 计算冻结明细，/settlement/review 独立复核，/settlement/payment-evidence/upload 与 /settlement/payment-record 登记受控付款凭证和付款事实。接口校验状态、职责分离、凭证归属及幂等边界；不新增商城钱包或银行自动出款。

### PC寄售结算工作区（2026-10-01）
/mall寄售委托页签显示结算状态，并按权限提供申请结算、独立复核和付款事实登记动作。页面不接受任意公开凭证 URL，付款登记使用受控凭证 ID。


### 商城寄售评估（2026-10-02）

管理端使用 POST /api/admin/v1/mall/consignment-mandates/:id/assessment 保存结构化评估：里程、车况等级、预估售价、评估发现和评估说明。接口要求 mall.consignments.manage，仅允许提交或评估中的委托，事务锁定委托并记录评估人、时间和审计日志，保存后状态为 valuating。评估记录不等同授权、车辆过户或成交价格；授权仍须消费已签电子协议或受控人工凭证。

# 2026-10-06 富文本与车辆资料统一契约

- 四端富文本统一使用 `RichContentDocument` JSON（`schema=daodaorv.rich-content`、`version=1`、`nodes`、`assets`）；PC 仅在编辑器边界使用 HTML，接口与数据库只接收 JSON。
- Vehicle、BrandModelProfile、HelpArticle、CommunityPost 使用 `richContent`；Campsite 使用普通摘要 `description` 加结构化 `richContent`；RentalRule sections 使用 `richContent`。
- 旧富文本字段及租车须知 section `content` 已删除，不保留双写或 HTML 回退。FlexSearch 实际索引和 CDN 版本治理留待后续节点。
- 驾驶资质固定为 C1、C2、C6、A1、A2、B1、B2，监控统一为“监控”，选装包字段已删除。
# 2026-10-07 OSS 媒体引用补充

- 带图发帖提交 `uploadSessionId` 和有序的 `imageAssetIds`，禁止提交 `images` 或外部地址。服务端校验归属并派生私有对象，响应 `images` 为 `/v1/community/images/{postId}/{version}/{assetId}` 路径。客户端拼接 API 基址，私有预览携带登录凭据，公开读取仍逐次校验状态，禁止缓存。
- 卖车申请创建不再接受 `imageUrls`。卖车图片上传返回 `assetId`，服务端将其写入 `imageAssetIds` 并通过 `/api/v1/mall/sell-applications/:applicationId/images/:assetId/content` 做私有鉴权读取。
- 帮助文章、租车须知正文媒体使用业务实体上传接口，富文本节点保存 `assetId`，私有商城附件不返回永久 URL。

# 2026-10-07 OSS 媒体全域收口续接

- 正式新媒体上传统一先写 OSS，再写 `FileAsset` 和业务 `FileAssetReference`；OSS 不可用时返回 503，不落本地正式文件，不把外部 URL 或临时路径写入新业务字段。
- 社区新对象只允许私有会话，历史对象及缓存另案处理。评价仍按评价 ID 维护成对的 `images` 与 `imageAssetIds`。
- 媒体中心支持业务域、实体 ID、用途、可见性、引用归属筛选和单资产引用查询；存在有效引用的资产删除会被拒绝。过期未绑定草稿由后台清理 worker 重试，当前只做数据库/OSS 补偿，不迁移历史对象。
- PC 售后、移动端静态停放和履约附件统一以 `assetId` 保存；私有媒体通过带登录态的后端读取并校验业务权限，响应使用 `private, no-store` 和 `nosniff`。特惠媒体上传按特惠活动 ID 绑定，众筹管理字段改为 `thumbnailAssetId/imageAssetIds`。
- 兼容边界：只覆盖本版本新上传，历史本地文件、旧 URL、旧 OSS key 和已有附件不迁移、不双写；售后费用凭证 PDF 专用上传、合同媒体和真实 OSS 测试桶验收仍需独立阶段完成。
- 验证：后端媒体服务/会话/媒体库 24 项、社区/媒体库/评价 10 项、特惠 4 项、PC 售后 28 项、移动端静态停放 31 项、众筹页面 10 项及小程序媒体单测 5 项已在 `daodao_test` 或隔离前端测试中通过；真实 OSS 桶、浏览器/HBuilderX 和真机范围未宣称完成。

# 2026-10-07 媒体草稿清理与审计

> 2026-10-14 契约收口：`POST /api/admin/v1/media-library/assets/:id/references` 原为固定 410 的旧入口，现已取消注册，请求返回 404；`GET` 同路径仍用于查询业务引用。媒体清理与审计接口保持不变。

- PC 媒体中心可调用 `POST /api/admin/v1/media-library/cleanup` 执行过期草稿检查；`dryRun=true` 只返回检查结果，平台管理员才可执行实际 OSS/数据库清理。
- 清理只针对状态为 `draft`、已过期、无业务引用的 `MediaUploadSession`；OSS 删除或数据库删除失败会在结果中保留待重试项。`GET /api/admin/v1/media-library/cleanup/audit` 返回实际清理审计记录。
- 该运维接口不迁移、不扫描、不删除历史本地文件和历史 OSS 对象；真实测试桶、浏览器上传刷新和真机私有预览仍按阶段 6 单独验收。
# 2026-10-08 托管旧车媒体资产契约收口

- `POST /api/v1/hosting/old-car/apply` 只接受 `licenseAssetId`、`photoAssetIds`、`licenseUploadSessionId`、`photoUploadSessionId` 以及车主和门店字段；不再接受 `licenseImage`、`photos` URL。
- 驾驶证和车辆照片必须来自当前账号创建的私有草稿会话，后端校验用途、数量、OSS 存储和会话状态；申请保存后迁移到稳定业务 key 并写入 `FileAssetReference`。
- 托管审核、履约核验和四端页面只传递/消费资产 ID。私有媒体通过带登录态的 `/api/v1/media-assets/:id/content` 读取，并按 PC 权限、城市/门店范围和申请关联校验；不返回永久公开 URL。
- `hosting_verify` 完成结果统一使用 `completionResult.assetIds`、检查项 `assetIds` 和 `assetIntake.photoAssetIds/signatureAssetId/contractFileAssetId`。移动管理端保留非托管历史任务的旧字段归一化，托管任务不再读取旧 URL。
- 迁移 `20261008100000_hosting_owner_car_media_assets` 直接清理预运营旧申请和旧 URL 字段，不保留兼容层。车辆绑定运营模块的独立历史合同 URL 契约不在本批范围。
# OSS 媒体外部边界（2026-10-10）

- 应用私有读取继续使用 `/api/v1/media-assets/:id/content` 的登录态、业务归属和 exact object key 校验；私有响应使用 `Cache-Control: private, no-store` 和 `nosniff`。
- `media.daodaorv.com` 是阿里云 ESA/CDN 入口。桶 ACL `private` 与 `BlockPublicAccess=true` 已核验；2026-10-10 已关闭此前私有对象匿名 200 问题：媒体 host 使用首位 WAF 拒绝 URI 的 `/pr`、`/p%72`、`/%70r`、`/%70%72` 编码前缀，首位私有缓存 bypass/no_cache、POST/stale 关闭，强制域名刷新完成。33+140 项复测无私有正文，公开 `public/*`（含编码前缀）仍可读；未来 `pr*` 公开根目录需重新审查，私有文件仍必须经过后端鉴权读取。
- OSS 生命周期已配置：`public/draft/`、`private/draft/`、`tmp/generated/` 2 天删除，未完成 multipart 1 天中止；正式 `private/{domain}/{entity}/{purpose}/` 不自动过期。生成类资源当前仍写本地 `UPLOAD_BASE_DIR/generated`，迁 OSS 时必须使用 `tmp/generated/`。

# 2026-10-17 合作方成员、服务能力与银行分润契约

- 合作方服务能力以 `POST /api/admin/v1/cooperation/partners/:id/service-capabilities/batch` 接收 `{items:[{serviceCode,storeScopeMode,...}]}`，响应 `{items:[...]}`；同一批原子新增/更新，不删除未提交项。单项 POST 已移除。`PATCH /service-capabilities/:capabilityId` 接收 `{status:"active"|"inactive"}`，DELETE 真正删除能力关联，不删除服务目录及历史快照。
- 登录成员管理独立于结算账户。合作方管理权限下查询专用 `GET /account-options?keyword=&page=&pageSize=`，查询绑定 `GET /account-bindings`，批量绑定 `POST /account-bindings/batch {accountIds:[...]}`，绑定级 PATCH 启停、DELETE 解绑。路径均位于上述合作方 `:id` 下；旧单账号 `/account` 移除。
- `profile.accountBindings` 返回绑定及最小账号摘要，回显不依赖用户列表第一页；一个账号最多归属一个合作方。成员状态、合作方状态与账号状态在每次业务请求时复核，停用后旧 token 不再获得合作方业务访问权。
- 合作方登录成员只提供 PC 授权，不作为钱包收款账号。合作方分润要求有效银行结算账户，经结算单复核后登记线下银行转账流水和付款凭证；不写用户余额或钱包流水。单条合作方分润不得走 `/allocations/:id/settle` 钱包路径；个人用户既有钱包分润不受影响。
- 本批不执行真实银行付款，不迁改历史已结算资金。旧单账号数据一次性迁移到成员绑定表，开发库迁移前备份，不通过 reset/seed 验收。自动测试必须使用临时 `daodao_test_run_*` 库；实现和验证状态以合作模块 CHANGELOG 为准。

# 2026-10-14 VIN 全域清除契约

- 车辆主档、托管申请、静态停放车辆不再保存 VIN；托管核验、静态停放入场和销售预售交付统一使用已核验的 `vehicleId`，业务展示使用车辆名称、门店和车牌。
- 四端不得录入、提交、返回或搜索 VIN；普通现场任务完成结果、托管资产快照、销售资源快照和审计 JSON 中的 `vin` 键一并清除。历史 migration 只作为演进证据保留，不回写或删除。
- 新 migration `20261014100000_remove_business_vin_fields` 负责清理已知 JSON 快照和现场任务指标中的 `vin`、`vehicleVin`、`vehicle_vin` 键，删除三张业务表列及相关索引；仓内可写合同归档和备份已按用户确认范围清理，历史 migration/changelog 不改写；外部 OSS/第三方签署归档须在对应平台逐对象核验。
- 静态停放现场入场必须提交 `vehicleId`、车牌和验车资料；后端继续校验门店、车牌、状态、业务形态和在场唯一性。旧 VIN 请求不提供兼容别名。

# 2026-11-06 腾讯地图统一 Key 池契约

- PC「系统配置 → 地图服务」维护腾讯地图 Key 名称、Key 和启用状态。PC 浏览器地图与后端 WebService 共用健康 Key 池；浏览器按后端返回的随机健康 Key 顺序逐个加载，地址解析、逆地理编码、驾车路线统一由后端代理调用。微信小程序不保存地图 Key，也不按坐标范围猜测城市。
- `GET /api/admin/v1/system/settings/map/health` 返回脱敏 Key 状态和健康数量，权限为 `system.settings.manage`；`GET /api/admin/v1/system/settings/map/client-config` 向具备 `stores.view` 的 PC 门店地图页面返回随机排列的健康 Key；`POST /api/admin/v1/system/settings/map/client-failure` 与 `/client-success` 在 `stores.view` 权限下将浏览器可捕获的结果上报后端。
- 新 Key 保存时执行实际地址解析检测；每次请求随机选择健康 Key，失败后每个健康 Key 最多重试一次。连续失败 5 次转异常，明确失效、权限或限流首次出现即通知，全部 Key 异常时通知。异常 Key 每 30 分钟真实检测并在成功后自动恢复。当前 `system.settings.manage` 同时控制系统配置读取与管理，告警接收范围沿用该权限。
- 腾讯控制台选择 WebService 域名白名单且留空，表示不限制 WebService 调用来源。PC 浏览器使用的 Key 可见；多 Key 随机调度不代表免费额度增加。真实 Key 产品权限、额度与 PC SDK 换 Key 仍须在腾讯环境验证。
## 微信支付 APIv3 公钥配置（2026-11-07）

- PC「系统配置 → 微信配置」通过 `POST /api/admin/v1/system/settings/wechat/connection` 一次提交 `enabled`、`mchId`、`appId`、`appSecret`、`apiV3Key`、`callbackOrigin`、`publicKeyId`、`reason` 及 multipart 文件 `merchantCert`、`merchantKey`、`wechatPublicKey`。商户证书与私钥成对替换，证书序列号由 X.509 解析；文件保存在后端私有目录。
- `GET /api/admin/v1/system/settings/wechat` 只返回敏感字段掩码及文件元数据，不返回 PEM 内容。支付、退款和转账回调路径由同一个 HTTPS `callbackOrigin` 派生。微信支付应答和通知须按配置的公钥 ID 验签，再使用 APIv3 密钥解密通知。
- `POST /api/admin/v1/system/settings/wechat/connection/check` 使用微信支付官方 `/v3/security/echo` 做无扣款连接测试；不传 `notify_url`，不创建订单。仅系统管理员可执行。
- 支付宝配置保存后可调用 `POST /api/admin/v1/system/settings/alipay/connection/check`。返回 `available`、`checkedAt`，失败附中文 `message`。普通公钥模式与实际支付共用系统配置。测试查询随机单号，校验网关响应签名和交易不存在业务码。

## 租赁订单独立附加费用

微信取车门店订单详情的 `additionalCharges[].canCancel` 表示当前员工可撤销该笔费用，同时校验 `orders.amount.adjust`、待客户确认或待支付状态，并排除特惠还车结算关联的费用。PC 使用结算记录的 `additionalChargeId` 识别同一笔费用。提交时后端继续核对实时权限和费用状态。

- 待取车时，PC 和微信管理端分别通过 `/api/admin/v1` 与 `/api/ops/v1` 下的 `GET /orders/:id/additional-charge-options` 查询费用增值中心适用的可选增值服务与附属产品包，通过 `POST /orders/:id/delivery-additional-charges` 提交项目 ID、配置版本和数量。后端重新报价，保存费用快照，原订单应付金额保持原值。
- 交车附加费用从创建起 30 分钟内可确认及支付，截止后拒绝确认与支付，定时任务将未付款单标记为已撤销。

- PC 和微信管理端分别通过 `/api/admin/v1` 与 `/api/ops/v1` 下的 `POST /orders/:id/additional-charges/:chargeId/cancel` 撤销待客户确认或待支付的费用，使用 `orders.amount.adjust` 与相应数据范围。微信管理端限取车门店。已撤销的费用重复提交返回原结果，已付款和特惠还车结算费用拒绝撤销。客户侧显示「已撤销」。

- PC 有 `orders.amount.adjust` 权限且拥有对应门店数据范围时，通过 `POST /api/admin/v1/orders/:id/additional-charges` 提交 `amountCents` 和 `reason`。订单必须处于 `in_use`。订单详情的 `additionalCharges` 显示费用与状态。
- 客户通过 `GET /api/v1/orders/:id/additional-charges` 查看本人订单费用。金额字段 `amount` 的单位为分。客户确认 `POST /api/v1/orders/additional-charges/:id/confirm` 后，才能用 `pay-wallet` 及支付密码付款。
- 费用单依次进入 `pending_confirmation`、`pending_payment` 和 `paid`。付款与钱包流水在同一事务写入。原订单租金及应付金额保持原值。还有待确认或待支付费用时拒绝归档。

## 2026-11-23 三渠道接待配置与客户会话

PC 使用 `/api/admin/v1/reception-channels` 登记独立的渠道应用，并验证、启停配置。完整的运营参数、凭据要求和回退边界见 `docs/modules/unified-reception/CHANGELOG.md` 中的 `v2026.11.23-reception-channels`。同一应用测试、生产各自配置。

小程序按平台、AppID、环境查询 `GET /api/v1/reception/entry`，按公开模式展示原生客服、站内咨询、平台工作台入口或拨号。启用支付宝工作台时返回 `alipayContact`（`tntInstId` 和 `scene`），启用抖音 IM 工作台时返回 `publicImId`；停用后不发布这些入口参数。站内历史使用 `GET /api/v1/reception/conversations` 与 `GET /api/v1/reception/conversations/:id`；创建或继续咨询使用相应 POST 接口并提供 `requestId`。后端按登录身份校验访问、订单归属和会话状态。PC 回复同样使用 `requestId` 防止重发，`source`、`replyMode`、`channelAccountId` 共同标明本次会话的来源和去向。
- 微信管理端订单详情的 `incidentReports[]` 返回本订单的异常编号、类型、状态和更新时间。收车页返回时重新读取同一订单的异常进度。上报和证据上传需通过 `orders.aftersale.incidents.handle` 权限及取还门店范围校验。

### 2026-11-26 营地责任门店与运营

PC 与微信分别使用 `/api/admin/v1/campsites`、`/api/ops/v1/campsites`。营地详情和列表增加 `responsibleStoreId`，资源管理员通过 `GET /store-options` 读取可绑定门店，新增营地须绑定有效门店，`POST /:id/site-types` 新增营位类型。微信订单列表按员工角色和责任门店过滤。订单办理需要 `campsite.bookings.operate` 并校验在职账号与责任门店，重复操作返回 409。微信仅办理确认、入住、离营。PC 退款沿用 `campsite.resources.manage`。

### 2026-11-26 旅游原路退款

PC 和员工端分别使用 `/api/admin/v1/tours` 与 `/api/ops/v1/tours`。订单列表需要 `tour.bookings.view`，退款办理需要 `tour.resources.manage`。`POST /bookings/:orderNo/refunds` 接收 `requestKey`、以元计的 `amount` 和 `reason`，同订单同键重试返回原申请，改金额或原因返回 409。申请按成功支付单累计预占可退额度。`PATCH /refunds/:refundNo/review` 支持 `approve`、`reject`。渠道受理后可用 `POST /refunds/:refundNo/query` 核对，补偿任务按原商户退款单号处理未终结申请。签名回调或渠道查单与原支付编号、退款编号、金额相符后才记成功、出账与追回奖励。余额支付仅凭原支出及退款权、提现权批次快照退回，审核、账务、奖励与余额在同一事务内生效。

客户小程序订单详情与管理端订单列表的 `refunds[]` 返回 `refundNo`、`amount`、`status`、`statusText`、`reason`、`reviewRemark`。状态包括待审核、渠道处理中、已退款、已驳回、失败、待财务核查。公共旅游订单和支付回读限定订单所有人。

### 2026-11-26 微信员工用户中心

`GET /api/ops/v1/users`、`GET /api/ops/v1/users/:id`、`GET /api/ops/v1/users/export`、`PATCH /api/ops/v1/users/:id/status` 和 `PATCH /api/ops/v1/users/:id/invite-relation` 与 PC 用户中心复用处理函数。微信每次核对在职平台员工的 `users.manage` 权限，并把列表、详情、导出及办理目标限定为客户账号。导出与办理保留审计，账号状态、邀请关系变更和各自的审计在同一事务内提交。页面支持筛选、翻页、详情及导出，联系人身份证只显示掩码。

### 2026-11-26 微信媒体资源中心

微信员工通过 `/api/ops/v1/media-library` 使用与 PC 相同的资源、文件夹、目录、OSS、引用、任务和清理接口。每次请求读取员工在职状态和 `content.page_decoration.manage`。普通获权员工限公开媒体，平台角色另可查看私有元数据、重试任务及清理草稿。媒体内容预览继续执行原业务读取权限。上传每个文件时在同一 multipart 请求提交 `relativePath` 与 `file`，OSS 正式对象键由服务端构造，数据库保存独立的上传目录索引。具备 `system.settings.manage` 的平台员工可经 `GET/PUT /api/ops/v1/system/settings/oss` 查看和保存对象存储配置。读取与响应遮蔽访问密钥，保存时校验版本与变更原因，并记录变更字段。

### 2026-11-26 微信员工页面装修

微信平台员工以 `/api/ops/v1/content` 为前缀查询页面、详情和版本、保存草稿、预览、发布、回滚、下线、归档及上传图片。每次调用校验在职平台身份和 `content.page_decoration.manage`。发布读取当前草稿或随 `PUT /pages/:key/draft` 提交的区块，回滚产生新版本。运营记录复用 PC 审计，客户小程序从原公开接口读取发布结果。

### 2026-11-26 平台员工财务中心和渠道对账

`/api/ops/v1/finance` 的 `payments`、`guarantees`、`wallet-transactions`、`operating-report`、`invite-rewards` 与 `invite-reward-recoveries` 共用 PC 服务与金额单位。服务端每次校验启用的移动员工账号、实时权限、无绑定门店及无门店操作员角色。平台钱包调整要求 `finance.wallet.adjust`，保证金退款要求 `finance.guarantees.manage`，邀请结算和追回要求 `finance.invite_rewards.settle`。

`reconciliation/export` 生成文件及操作审计，返回员工端专用下载地址。文件生成及下载要求 `finance.reconciliation.export`。钱包沿用幂等键和原交易冲正规则。

**双端对账契约（2026-12-29）**

导入与复核路径相对于 `/api/admin/v1/finance/reconciliation` 和 `/api/ops/v1/finance/reconciliation`。两端均实时核验总部员工及平台权限，门店无权访问。

- `POST /channel-diffs` 和 `PATCH /channel-differences/:id/review` 只接受 `finance.reconciliation.channel_diff.manage`。仅 `pc_admin` 和 `finance_admin` 默认具备，已有角色权限清单优先，不自动补授。允许本人复核，保存创建和复核人员、时间及审计。事务锁定批次和差异，只处理 `pending_review`，重复复核返回 409，按剩余待复核数重算批次状态。导入与复核均不记账、不结算。
- 仅员工端 `GET /api/ops/v1/finance/reconciliation/batches` 和 `GET /api/ops/v1/finance/reconciliation/batches/:id/differences` 提供历史查询。总部员工持差异管理权或 `finance.reconciliation.export` 任一即可读取。页码 `page` 默认 1，`pageSize` 默认 20，范围 1 至 50，均为正整数。返回 `data.items` 和 `data.total`，批次按创建时间和编号字段 `id` 降序，差异按同一顺序键升序。
- 仅导出权导入或复核均返回 403，业务数据不变，每次拒绝写入一条 `system.permission.denied`，记录操作人、请求方法、不含查询参数的路径和所需动作码。单持 `finance.view`、`finance.reconciliation.adjust` 或 `finance.commission.manage` 均无上述读写权限。调整凭证仍单独要求 `finance.reconciliation.adjust` 和固定确认文案。

### 营地原路退款（2026-11-26）

PC 与微信平台资源管理员按原收款记录申请营地退款，提交金额（元）、原因和申请幂等键。重复申请复用原单，金额及原因不一致时拒绝。审核通过后，余额支付退回原批次，在线支付进入渠道处理；员工可按退款号查单。客户订单详情及两端员工预订列表显示退款状态。退款完成后按成功金额处理邀请奖励追回。迁移将缺少结算记录的旧成功退款标记为历史待核对，并保留占用额度。

### 2026-11-27 微信商城车源建档及报价改版

员工在 `GET /api/ops/v1/mall/listings/options` 以车源编辑权限查询实车或车型；门店账号仅能选择本店实车。员工选择资料后通过既有建档接口保存草稿。两端提交展示版本时可传 `newQuote.amountCents` 和 `newQuote.depositCents`。后端锁定车源、核对原始版本、登记新报价和待审核展示版本；审核发布前继续展示原公开版本。

### 2026-11-27 微信商城寄售与结算

平台员工按现有商城动作权限办理申请转委托、评估、授权及关联车辆、结算和实际付款登记。新增 `GET /api/ops/v1/mall/consignment-mandates/:id/signed-contracts`，以授权复核权限查询本委托已签署的匹配协议。纸质协议凭证上传也使用授权复核权限。结算申请与复核、复核与付款登记分别由不同人员办理。PC 和微信的结算复核与付款登记均须提交打开表单时的 expectedVersion，版本不符返回 409。

### 微信售后费用对账导出

门店员工可从本店异常单登记费用并上传票据 PDF。授权平台员工可审核费用、核验税票、生成应付、确认或取消应付，以及凭私有附件登记已发生的付款。微信工作台的「售后费用与应付」仅处理订单异常单产生的费用。两端按异常单、动作权限和当前办理状态校验。

微信员工可从记录打开费用票据、税票核验附件、结算附件和付款凭证。`GET /api/v1/media-assets/:id/content` 按 `orders.aftersale.view` 重新核对员工状态、取还车门店范围、业务记录引用及私有 OSS 对象目录。

`GET /api/ops/v1/orders/incidents/reconciliation/export` 使用实时平台权限 `orders.aftersale.reconciliation.export`，排除门店身份。日期、订单与供应商筛选、费用和应付汇总、CSV 内容、每类最多 500 条以及按批次记录的审计与 PC 共用。

### 微信服务工单调度

具备 `fulfillment.dispatch` 的员工通过 `/api/ops/v1/service-work-orders` 发布和查询工单，从详情指派、验收、退回、取消及读取时间线和私有证据。门店范围由服务端实时核对。执行人员从本人任务接单、接收整改并提交凭证；固定整备套餐由具备权限的平台员工维护。

结算中心的供应商应付入口按用户确认暂时关闭。PC 页签及直达查询参数均不加载供应商应付面板，微信工作台不开放对应入口；订单售后异常供应商结算按独立契约办理。


## 2026-11-29 W3 后续托管规则

- PC 与移动管理端沿用托管绑定状态入口。下架阻断新租赁准入，结算仍读取原订单完成快照；终止历史与同车新合同并存。
- PC 与移动按车辆当前所属门店或平台管理身份开无租赁订单关联的成本单。客户按锁定金额确认与付款，门店已付列表和服务进度按车辆当前门店授权。
- 静态停放交车资料在付款前可改，付款后由交付门店或无门店平台员工验车入场并记实际操作人。入场前取消关闭订单，已付资金全额原路退回。
- 套餐整价与费用中心保管增值分别冻结。客户用目录版本确认套餐与增值合计；原有历史付款和快照继续按记录金额核对。具体请求见小程序端 API。

## 2026-11-30 特惠订单备注

特惠订单由 `specialOfferId` 或已冻结的特惠计价快照识别。创建订单时，`remarks` 仅保存提交的普通备注，未提交时为空。已有备注原文保持原样。订单 `returnStoreId` 继续表示还车门店。

## 2026-12-02 分润与合作服务合看线框

- PC 在车辆库录入合作供车并绑定已启用的车辆来源方档案。车辆资料的 `cooperationTerms` 为互斥对象，`points` 使用整数 `platformBasisPoints`，`floor` 使用整数 `dailyCents`。两者均须填 `startsAt`、`endsAt`，格式为 `YYYY-MM-DD`。`null` 清空。以车辆当前保存的值为准。按天底价与内部成本 `rental_daily` 分开存储。
- 合作供车结算条款在执行车辆的成本记录中按生效时间维护。方案管理不提供批量覆盖车辆成本的接口。
- 普通租赁和特惠的创单快照排除门店服务费、异地还车费和保险费。订单完成后才入账，退款按比例冲减。先按既有托管链路或车辆合作方式计算供车方锁定额，再从平台剩余分给获客及其他参与方。分享与渠道互斥。门店服务费和可选门店剩余分润分科目。
- `GET /api/admin/v1/commission/rental-reconciliation` 返回分页总表。科目筛选只作用于页面列表，`/export` 保留关键词范围内所有科目并在一个 CSV 文件中分列。合作服务应收、车主应付、合作商应付和租客费用对照分别显示。分润及结算总表使用 `commission.manage`，合作档案与 PC 服务使用 `cooperation.partners.manage`。合作服务的账单、调整和复核沿用各自的 `cooperation.finance.*` 权限。已有自定义角色的权限记录需单独配置。
- `GET /api/v1/commission/my-earnings?rentalPromotion=true` 按登录账号隔离，仅列本人分享所得的租赁订单分润。小程序托管收益复用既有入账链路并展示订单快照中的锁定比例。移动端现场交接经开关与门店范围校验。
- `GET /api/v1/cooperation/my-handover` 仅查询有效绑定档案的合作服务与租赁摘要。`rental[].posted` 要求订单状态为 `completed` 或 `settled`，且保留原 `rentalCommissionPostedAt` 入账标记。PC 通过 `POST /api/admin/v1/cooperation/services` 开单，外部订单号及平台订单 ID 两者只填一项。费用按批准规则快照计算。待确认的新服务单可按 `expectedVersion` 修改预计起止时间、联系人、电话和备注，费用快照及关联继续沿用开单记录。
- 现场端从 `/api/ops/v1/cooperation/parking-services` 办理双签、停车进出场和入库。入库请求的 `disposition` 取 `relist` 或 `standby`，同一事务更新服务单与车辆库状态。本店分账使用 `/api/ops/v1/cooperation/store-reconciliation`。
- 本记录对应未合入隔离分支的已确认页面结构。生产及示例开关默认关闭。小程序和移动管理端需在 HBuilderX 中人工编译验证。

### 2026-12-02 本机线框缺陷修正

- `GET /api/admin/v1/commission/rental-parties?purpose=plan|filter` 受分润开关、`commission.manage` 及平台范围约束。方案用途返回具有有效门店或经营方身份的有效合作方。筛选用途返回合作档案和现有车辆或完单快照关联的托管车主，仅提供标识、名称及选项展示字段。既有车辆来源和合作档案接口保留原权限。
- 订单分账按来源主体、托管车主或已入账租赁分录中的指定参与方筛选。结算总表及 CSV 优先读取完单分录的费用快照，缺少完单分录的历史订单仍读取原费用记录。
- 服务单列表的项目类型和关联方式取交集。取还包含 `handover`、`pickup` 和 `return`。
- 小程序代交接摘要的租赁分账区还需小程序分润开关。托管收益沿用既有收入响应，以入账日期和记录状态展示已入账，并可查看逐单只读详情。移动端交车完成后进入待回收列表，组合单保留停车办理。

### 2026-12-03 删除错误的服务单 H5 现场跳转

- 已删除电脑端服务单详情跳转移动管理端 H5 现场单的入口及其打开、登录回跳逻辑。现场办理继续由门店员工从移动管理端待办列表进入，普通登录回跳保持原行为。

### 2026-12-03 合作商服务申请的两种车辆情况

- PC 与移动管理端使用独立合作商会话。`POST /api/v1/cooperation/partner-portal/login` 验证现有账号密码和有效档案绑定。申请、列表、详情和门店车辆选项通过 `/api/v1/cooperation/partner-applications` 及其子路径办理，逐请求校验绑定及档案门店范围。合作商凭证与员工执行凭证隔离。
- 申请记录合作商订单号、执行门店、租赁起止日期、租客姓名、租客电话及服务项目，取还和停车可同选。库内车选择该门店车辆，无处置字段。库外车提交执行车牌和 `return_to_partner` 或 `intake_to_store`，不从车辆库选车。平台租赁主单独立履约。本申请只结算取还费与停车费。
- 现场完成服务和双边验收后，库内车完结并继续由车辆库管理。库外车返回合作商时进入待交接，员工实际交回后完结。库外车直接入库时进入待入库，页面显示执行中。执行门店车辆管理员从 `GET /api/ops/v1/vehicles/cooperation-intakes/:id` 获取锁定门店和车牌，在现有入库页补全档案。`POST /api/ops/v1/vehicles` 携带 `cooperationServiceId` 和 `cooperationServiceVersion`，车辆建档、服务单完结与审计同事务提交。
- MySQL 迁移 `20261203000100_cooperation_service_order_vehicle_cases` 保留原有六种服务单状态，并允许写入待交接 `pending_partner_handover` 和待入库 `pending_intake`。
- 取还费在完结时按冻结规则计入。停车费按实际离场计费。账单仍要求服务和双边验收完成。小程序 `GET /api/v1/cooperation/my-handover` 仅用于本人结算摘要，取消小程序代交接创建入口。

## 车辆验收 V2 · 2026-12-05

管理端在还车门店权限范围内通过 GET/POST `orders/:id/return-receipt` 查询或登记实物收车。通过 GET `return-charge-options` 查询适用收费项目，通过 POST `return-charges` 关联还车任务与差异项。目录外费用进入 `pending_review`，由其他具备审核权限的人员通过 `return-charges/:chargeId/review` 处理。以上费用路径均位于 `orders/:id/` 下。
门店入场支持按场景暂停新建。后端环境变量 `VEHICLE_INTAKE_PAUSED_SCENES` 使用英文逗号分隔 `partner_supply`、`cooperation_service`、`hosting_owner`、`showroom`、`consignment`。现有入场单可继续由原任务入口办理。

车辆入场验收 V2 的 `content.decision` 为 `conditional` 时，冻结前填写车辆保管人 `custodyContact` 和整改跟进人 `followupContact`。草稿和历史已冻结版本允许缺少这两个字段。双方查看、签署及打印使用本版记录。外部签署详情展示交货清单、配置和车况披露等交接事项，门店库位仅供管理端查看。

PC 车辆档案的 `GET /admin/v1/vehicles/:id/acceptance-history?page=1` 按冻结时间倒序，每页最多 10 个版本，返回 `items` 与 `hasMore`。前端使用任务编号及版本读取历史 A4 验收单。该列表按实车及门店权限查询，已换车的订单不能凭订单当前车辆推定历史归属。
还车损伤可在 `content.damages[].disposition` 记录 `repair`。原状旧伤不能转维修；新增、加重或待核实损伤可根据现场处置选择转维修。缺省时沿用核实流程。签署及打印保留当版本的处置选择。

## v2026.12.06-handover-review · 2026-12-06

V2 验收单的 `content.inventory[].state` 保存逐件现场状态。草稿允许缺项，冻结要求完成清点并填写状态。草稿返回本次办理的实时费用，客户确认和打印使用冻结版本的费用。管理端按当前版本的 `record.customerSigned`、`record.staffSigned` 展示签署进度。

员工端读取可编辑 V2 单据时取得 `contextToken`，保存草稿将其作为 `expectedContextToken` 一并提交。服务端在保存和冻结事务内核对实车、门店、授权人、合同、交车基线及本次费用，变化返回 409。原有未冻结草稿重新打开后可续填。
员工接口 GET 的 `draftContent` 仅在可编辑且从未冻结的 V1 草稿上提供 V2 编辑内容。`record.content` 保留原版。`legacyReview` 提供原五项检查和损伤等记录。继续保存时沿用乐观版本号及上下文核对，原冻结历史继续按原模板展示。

## 2026-12-08 · 运营素材选择及 PC 删除

PC 使用 `/admin/v1/media-library`，移动管理端使用 `/ops/v1/media-library`。编辑器通过 `GET /folders?selectable=true` 与 `GET /assets?selectable=true` 浏览公开运营素材。支持 `mediaType=image|video`、目录、关键字和分页。选库返回资产 ID 与地址，本地上传仍可使用。

PC 通过 `POST /deletions/preview` 提交 `assetIds` 或 `folderId`，返回各文件的引用位置。解除引用后重新预检。目录删除须将最近一次的 `previewToken` 提交至 `POST /deletions/execute`。执行端复查引用，任一项有引用即阻止整批删除。通过 `GET /deletions/pending` 查找未完成的对象删除。

## 2026-12-09 托管租赁订单推广与退款核算

托管租赁的订单分享事件为 `hosting_rental_shared_order`。管理端在「营销与通知 → 分享推广与邀请奖励」维护现金比例和生效期；注册邀请、首单邀请各自保留原事件。普通租赁和特惠订单校验分享票后，在订单归因快照的 `rentalShareReward` 保存分享人、规则 ID、规则更新时间、万分比。查询时有效规则缺失或重叠须保留核对原因；同一笔订单分享仅由租赁分润路径计提。生效比例为 0 与缺少配置含义不同。

新托管方案以 `rentalTerms.hostingBasis=order_distributable` 标记统一基数。车主、门店和推广各自按可分配金额计提，异地取还的两店仅拆分本单门店服务费。对该版本，退款分录的 `refundBasisCents` 记录本次退款中参与分润的金额，累计计算已退应冲金额后只记本次增量。因取整导致单次冲减为零时保留退款依据；纯排除费用退款不增加可分润退款累计值。
## 托管租赁与租期中换车分账（2026-12-09）

普通租赁在租期中实际交接车辆时，由 PC 或移动管理端调用 `PUT /v1/orders/:id/in-use-vehicle`，分别使用管理或运营 API 前缀。请求包含原车辆 `previousVehicleId`、替换车辆 `vehicleId` 和交接原因 `reason`。服务端在订单锁内登记交接时间，关闭上一履约段并锁定下一段车辆及供车条款。收车确认时关闭最后一段。托管段使用交接时的合同，直营段无供车应付，合作段使用合作协议约定的比例或每日底价。

订单的可分配金额按实际履约时长拆到各段，门店和推广按整单基数计算一次，平台取得余款。PC 分账明细的 `segments` 以及 CSV 履约分段列记录每段车辆、起止时间、合同或协议、基数和金额。每名托管车主有独立应付分录，托管结算事务按车主分别记入钱包。退款按原分录累计计算冲减，已入钱包的金额从原资金批次冲回，原批次不足时在调整原因中记录待追偿金额。

### 2026-12-09 直营与合作供车租赁分润

直营和合作供车的新版本使用 `rentalTerms.distributionBasis = order_distributable`。直营车辆供车收益归平台。合作车辆按每段实际开始时有效的车辆租赁成本结算，百分比表示供车商所得，日底价按实际时长折算。交车、换车和还车记录界定履约段。门店按发车门店类型选档，异地还车在一笔门店服务费内拆分。分享奖励按订单冻结的推广规则从整单可分配金额计提，平台取得最终余款。各方应付超过可分配金额时转人工核对并暂缓入账。

方案版本管理按业务引用决定操作。未引用的版本可删除，已引用的版本停用后退出新订单匹配，已冻结该版本的订单继续据此结算。
## 2026-12-09 · 门店工单代录与验收

- 移动工作台通过 `GET /api/ops/v1/service-work-orders/recordable` 分页读取当前会话门店可代录的工单。维修和合作服务分别使用 `fulfillment.repair.record`、`fulfillment.partner.record`。
- 按工单上传私有凭证后，调用 `POST /api/ops/v1/service-work-orders/:id/complete`，提交 `assetIds`、`proxy.actualWorker` 和 `proxy.result`。合作方代录另须提交 `proxy.serviceDocumentNo`。执行主体已有有效合作账号时，门店代录返回 409。
- 提交成功进入 `pending_acceptance`。每轮代录在工单时间线保留独立记录。验收通过后，`acceptanceSnapshot.completionRecordId` 指向最近一次完工登记。历史验收记录可能缺少该字段。

### 移动工作台：整备维修执行入口（2026-12-10）
- `GET /api/v1/users/profile` 对员工返回布尔字段 `canExecuteServiceWorkOrders`。仅在有效员工账号直接绑定启用的执行目录，或其有效合作方绑定启用目录时为真。工作台仅在字段为真时展示「整备维修工单」；缺省不展示。该字段用于展示，不代替 `/api/ops/v1/service-work-orders/mine` 的实时授权，与门店工单代录权限独立。
## 2026-12-11 · 取还车服务

- 员工服务单列表接受可选的 `storeName`（执行门店）和 `payerName`（合作方或临时付款方）部分名称筛选。门店范围先于筛选生效；按其他店名称查询不扩大可见服务明细。
- 总部「今日待办」按需读取 `GET /api/admin/v1/handoff-services/discount-requests/pending?page=1`。需总部工作范围及 `handoff.discount.review`，排除本人申请，只返回待审记录；按申请时间从早到晚排列，每页最多 20 项，`hasMore` 指示后页。批准或驳回仍走现有决议接口，不因查询待办改变折扣。

- 移动门店员工在服务单内登记停车，不另开工作台。读取 `orders/:id/parking` 核对实际出入时间及本店金额；收费入场从 `orders/:id/parking-projects` 选择项目版本，免费入场不传项目。出场原因 `pickup` 为实际发车、`departure` 为自行离场。门店端不展示对外价；时间展示为北京时间。
- 外部委托曾占用租赁库存且本单库存锁已全部释放时，`POST orders/:id/parking-entry` 对免费、计费新入场均返回 409，不追加停车段或计费行，也不重建库存锁。相同操作人重放原入场请求仍返回原区间。改期后仍有未释放锁、从未占用库存的委托和平台单沿用原入场规则。
- 外部委托的单次减免按服务明细申请。门店从 `lines/:id/discount-requests` 查询或提交，`discountBps: 0` 表示申请全免而非已经免单；申请人可从 `discount-requests/:id/decision` 提交 `withdraw` 并填写原因。两组路径均相对于 `/api/ops/v1/handoff-services`。审批仍与申请分离。

- 移动员工代录：从「工作台 → 取还车服务单 → 新建外部服务单」进入。`handoff.orders.create` 可调用 `GET /api/ops/v1/handoff-services/order-options` 与 `POST /api/ops/v1/handoff-services/orders`，不隐含列表查看权。选项仅返回可用项目版本、执行门店和付款合作方，不含报价。每行提交 `code`、`version`、`storeId`；只选收车时提交 `plannedReturnAt`，不要求 `plannedPickupAt`。临时付款方提交名称和联系方式，无需账号。同一表单因网络失败重试时沿用 `requestKey`，避免重复建单。合作方自助仍走独立门户，不使用此员工接口。

- 合作方服务单明细使用整数分。`revision.externalCents` 为项目标价，停车项目取对外日价。`parkingSubtotalCents` 为实际出场时按停放时长算出的折前小计。`estimatedPayableCents` 为预计应付，`postedPayableCents` 为计费与调整入账后的累计应付。客户端用 `null` 判断待计费或待入账，保留全免时的数值 `0`。
- 员工服务单的 `postedStoreCents` 为该项目入账后的门店应结，可与 `revision.storeCents` 的标准价对照。仅授权可看门店金额的工作范围返回此字段。财务只读账号使用 `GET /api/admin/v1/handoff-services/finance/orders` 查询授权范围内的服务单。

- 员工的 PC 和移动入口分别以 `/api/admin/v1/handoff-services` 和 `/api/ops/v1/handoff-services` 为前缀，读取 `orders` 时按当前门店裁剪服务明细与价格。系统按项目版本保存报价和验收依据。合作商由 `/api/v1/handoff-services/partner` 登录和查询本组织委托。
- 实际发生的特殊清洁由办理门店从 `GET orders/:id/extra-projects` 选择，`POST` 同一路径携带项目编码、版本和请求编号。明细进入待办理；员工通过 `lines/:id/start` 接单，通过 `lines/:id/evidence/upload` 上传凭证，最后通过 `lines/:id/complete` 提交结果和凭证编号。平台租赁交还车的签署与停车计时分别使用对应的交接和入出场操作。
- 对外单的合作商名单折扣按实际付款方在建单时锁定。单次减免在 `lines/:id/discount-requests` 申请，总部在 `discount-requests/:id/decision` 审核。财务在 `orders/:id/finance` 核对应收与门店应付，按实际发生的收款、退款、付款、收回分别登记凭据。

- 平台租赁订单在交车前或用车中换车后，服务单同步显示新车牌，后续停车入场采用该车牌。
- 移动员工调整独立查验时间时，以服务明细 ID 为键提交 `inspectionTimes`，保留空的 `plannedPickupAt`。设置约定交车时间后，服务端按交车时间计算查验档期。

## 2026-12-26 · 事项 186 S2 · 配置、凭证和文件响应

- PC 与移动管理端的系统配置列表、详情和保存响应均使用 private, no-store。以 /api/admin/v1/system/settings 为例，GET 列表、GET /:category 及 PUT /:category 的非空敏感字段统一返回 [REDACTED]，未配置的字符串返回空串。payment.bankAccountNo、alipay.merchantPrivateKey、contract.appSecret、oss.accessKeySecret 和 telematics 的 apiAccessKey、apiAccessSecret、eventCallbackSecret 回传占位保留旧值，空串或缺字段清空。变更车联网接入地址时不得沿用密钥占位。地图按 keys[].id 保留已有密钥，新行必须填写新值。微信 appSecret、apiV3Key 通过专用 POST /wechat/connection 保存，占位保留，缺失或空值拒绝。员工邀请和密码重置响应禁止缓存。
- notification.smsApiEndpoint 默认使用阿里云短信根地址。仅接受 HTTPS 的 dysmsapi.aliyuncs.com 或 dysmsapi.[a-z0-9-]+.aliyuncs.com，允许单个尾斜杠，拒绝凭据、端口、路径、查询、片段和重定向。维持 RPC V2 GET 签名。POST 需另行验证真实通道。
- 已移除无业务调用的车辆通用上传入口。车辆和车型在保存实体后按实体上传。商城委托授权、销售过户和移动交付附件只接受 JPEG、PNG、WebP、PDF，最大 15 MiB。售后供应商结算凭证沿用图片和 PDF，处置附件沿用图片和视频。后端按 MIME 与文件头校验，主动内容返回 400。静态 /uploads/ 文件响应设置 nosniff 和 CSP sandbox，私有非图片文件按附件下载。
