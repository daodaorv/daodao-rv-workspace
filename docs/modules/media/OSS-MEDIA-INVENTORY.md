# 新媒体对象存储盘点

## 盘点边界

本清单只描述本版本以后新产生的图片、视频和附件。项目尚未正式运营，历史本地文件、历史 OSS 对象、历史 URL 和旧目录不迁移、不兼容、不双写，也不作为本次验收对象。

## 按业务对象的媒体清单

| 业务域 | 媒体内容 | 入口/载体 | 可见性 | 目标目录 |
| --- | --- | --- | --- | --- |
| 媒体中心 | 图片、视频、普通素材 | PC 媒体资源中心 | 按素材设置 | `public/media-library/{assetId}/{purpose}` 或 `private/media-library/{assetId}/{purpose}` |
| 车辆主数据 | 品牌图、车型封面、车型相册、详情图、详情视频 | PC 品牌/车型、车辆资料 | 公共 | `public/vehicle-models/{modelId}/{cover|gallery|detail|video}` |
| 车辆运营 | 车辆照片、车况图、运营资料、运营/退役附件 | PC 车辆、移动管理端 | 按用途 | `public/vehicles/{vehicleId}/{purpose}` 或 `private/vehicles/{vehicleId}/attachment`；私有附件只传 `assetIds` |
| 营地 | 封面、相册、设施和详情图片 | PC 营地资源、小程序营地详情 | 公共 | `public/campsites/{campsiteId}/{cover|gallery|detail}` |
| 旅游 | 线路封面、行程图、相册、详情图片 | PC 旅游资源、小程序旅游详情 | 公共 | `public/tours/{tourId}/{cover|gallery|detail}` |
| 门店 | 门店封面、环境图、位置辅助图 | PC 门店、门店详情 | 公共 | `public/stores/{storeId}/{cover|gallery|location}` |
| 社区 | 帖子图片、帖子视频、草稿媒体 | 小程序社区发布、社区管理 | 公共或审核中 | `public/community/{postId}/{images|videos}`；当前仅启用图片入口，草稿会话在发帖事务中迁移并绑定帖子引用 |
| 评价 | 评价图片、评价视频（如启用） | 订单评价、管理审核 | 公共或审核中 | `public/ratings/{ratingId}/{images|videos}` |
| 内容装修 | 页面 Banner、栏目图、装修视频、富文本媒体 | PC 内容装修 | 公共 | `public/content-pages/{pageKey}/{versionNo}/{purpose}` |
| 帮助/租车须知 | 文章封面、正文图片、正文视频 | PC 帮助和规则 | 公共 | `public/help/{articleId}/{cover|content}`、`public/rental-rules/{ruleId}/{content}` |
| 众筹/特惠 | 活动封面、商品图、活动详情媒体 | PC 活动管理、小程序活动页 | 公共 | `public/crowdfunding/{id}/{purpose}`、`public/special-offers/{id}/{purpose}` |
| 商城与销售 | 商品图、寄售资料、过户凭证、销售附件 | PC 商城、订单和小程序 | 公共或私有 | `public/mall/{productId}/{gallery}`、`private/mall/{applicationId}/{documents}` |
| 用户资料 | 头像 | 小程序个人资料、管理端用户资料 | 公共 | `public/users/{userId}/avatar`；业务字段只保存 `avatarAssetId` |
| 用户证件 | 身份证、驾驶证、营业执照等 | 小程序资料、审核端 | 私有 | `private/users/{userId}/{id-card|driver-license|business-license}` |
| 支付/财务 | 转账凭证、结算凭证、退回证据、合作账单 | PC 财务和支付 | 私有 | `private/finance/{recordId}/{transfer-proof|settlement|evidence}` |
| 履约 | 服务证据、任务附件、交付照片 | 小程序、移动管理端、PC 履约 | 私有 | `private/fulfillment/{taskId}/{evidence|attachments}` |
| 车辆验收 | 验收照片、纸签、交接证据 | 移动管理端验收 | 私有 | `private/vehicle-acceptance/{acceptanceId}/{photos|signatures}` |
| 静态停放 | 入场照片、保管证据、出场照片 | PC/移动管理端静态停放 | 私有 | `private/static-parking/{custodyId}/{check-in|custody|check-out}` |
| 售后/工单 | 故障照片、维修附件、服务证据 | PC 售后和服务工单 | 私有 | `private/aftersale/{caseId}/{evidence}`、`private/service-work-orders/{workOrderId}/{attachments}` |
| 合同 | 合同模板附件、签署归档、补充材料 | PC 合同管理、电子合同 | 私有 | `private/contracts/{contractId}/{template|signed|attachments}` |

## 统一规则

1. 目录使用稳定业务实体 ID；名称只用于页面展示，不作为唯一目录键。
2. 新建实体尚无 ID 时使用 `draft/{uploadSessionId}/{purpose}`，保存成功后绑定正式实体引用；未绑定草稿过期清理。
3. `FileAsset` 保存 OSS 元数据，`FileAssetReference` 保存业务实体、字段、用途、排序和可见性。
4. 私有媒体不返回永久公开 URL，读取必须通过后端归属和权限校验；公共媒体使用资产服务生成的 URL。
5. 新上传必须校验 MIME、扩展名和文件魔数；图片、视频、普通附件分开声明用途。SVG、HTML、JS、XML 等主动内容禁止进入公共媒体目录。
6. OSS 上传成功而数据库或业务事务失败时，删除对象并清理未引用资产；补偿失败必须记录对象 key，便于人工处理。

## 盘点结论

本清单以当前代码为准记录新上传链路；旧资源不迁移、不兼容、不双写。代码和自动化测试完成不等于真实 OSS 桶、浏览器、HBuilderX、真机或生产签约验收完成。专用真实 OSS 测试桶已确认，基础对象操作和 PC 媒体中心隔离 Chrome 流程已完成；草稿/临时对象生命周期规则已写入并回读（2 天，未完成 multipart 1 天），正式私有业务目录不自动过期。2026-10-10 私有业务目录 CDN 隔离已完成 ESA 拒绝、不缓存、强制域名刷新和 173 项常规/编码复测；结果见[验收报告](OSS-MEDIA-ACCEPTANCE-2026-10-09.md)。其他业务页面、IDE/真机和生产边界继续单独记录。

## 代码入口与执行状态矩阵（2026-10-09）

以下矩阵以当前四端源码中的真实入口为准。状态只描述新上传链路，不代表历史 URL 或旧文件已经处理；历史资源按本版本规则全部排除。第四列区分代码/自动化完成项与尚未执行的真实环境验收。

| 业务域 | 后端实际入口 | 当前新上传状态 | 仍需完成的工作 |
| --- | --- | --- | --- |
| 媒体中心 | `admin-media-library.ts:/v1/media-library/assets/upload` | 新上传已强制进入 OSS；支持按域、实体、用途、可见性和引用归属筛选，并返回引用详情；已引用资产删除受保护；cleanup/audit API 与 PC 结果视图已补齐；非平台管理员不能操作私有资产或查看清理审计；隔离 Chrome 已完成上传、刷新、预览、目录和 UI 删除 | CDN 私有业务 key 匿名泄露已于 2026-10-10 修复并完成编码复测；其他业务页面的浏览器回归待单独验收 |
| 车辆/车型 | `admin-vehicles.ts:/v1/vehicles/assets/upload`、品牌车型页面、车辆创建/编辑 | 已保存实体后按 `vehicle-models/{modelId}`、`vehicles/{vehicleId}` 接入公共 OSS；未保存车型不再接受通用 URL 写入；自动化覆盖实体保存、上传和回显 | 真实桶和浏览器上传/刷新回归待执行 |
| 营地 | `campsites.ts:/v1/campsites/:id/images/upload`、PC 营地资源页 | 已接入实体 OSS 上传和 `FileAssetReference`；入口要求稳定营地 ID，先保存实体再上传 | 无实体 ID 的草稿不在本批；真实桶、删除/排序和浏览器回归待执行 |
| 旅游 | `tours.ts:/v1/tours/:id/images/upload`、PC 旅游资源页 | 已接入实体 OSS 上传和稳定实体引用；入口要求稳定旅游 ID | 无实体 ID 的草稿不在本批；真实桶、用途和页面刷新回归待执行 |
| 门店 | `admin-stores.ts` 门店保存；PC 门店页 | 已按门店 ID 使用实体 OSS 上传并创建公共引用；自动化覆盖保存后上传、预览和刷新 | 历史 URL 数组不迁移；真实桶和浏览器删除/排序回归待执行 |
| 社区 | `v1/community.ts:/v1/community/upload/image`、小程序发布页 | 图片上传使用 OSS 公共 descriptor；草稿会话发布时迁移到 `public/community/{postId}` 并在帖子事务创建引用；拒绝 URL-only 图片 | 当前只覆盖图片，未启用视频入口；历史 URL 不迁移 |
| 评价 | `v1/ratings.ts:/v1/ratings/upload-image`、小程序评价页 | 上传返回 `assetId`；创建和更新都要求 `images` 与 `imageAssetIds` 成对提交，并按评价 ID 创建/替换引用 | 当前只覆盖图片，未启用视频入口；历史 URL 不迁移 |
| 内容装修 | `admin-content.ts:/v1/content/assets/upload`、PC 内容页和富文本编辑器 | 按 `pageKey` 和内容实体使用公共 OSS descriptor，富文本媒体节点保存 `assetId` | 历史页面版本不迁移；真实桶和页面刷新继续回归 |
| 帮助/租车须知 | `admin-help.ts`、`v1/rules.ts`、PC 帮助和规则页 | 正文上传按文章/规则实体写入 OSS 并保存 `assetId`；新媒体入口拒绝任意 URL | 历史封面和图片数组不迁移；真实桶和页面刷新继续回归 |
| 众筹/特惠 | 众筹项目页、特惠服务及其图片字段 | 众筹管理端保存 `thumbnailAssetId/imageAssetIds` 并通过活动资产入口上传；特惠按活动 ID 上传并创建引用 | 历史图片数组不迁移；真实桶仍需环境验收 |
| 商城/卖车/寄售 | `v1/mall.ts` 卖车图片、`admin-mall.ts` 授权/结算凭证、`admin-sales-orders.ts` 过户凭证、`ops-mall.ts` 交付凭证 | 新上传按申请、委托或订单 ID 写入私有 OSS；业务保存使用 `assetId` 并创建引用 | 旧 URL 数组只作为历史读模型，不接受新写入；统一私有读取持续回归 |
| 用户资料 | `v1/upload.ts` avatar、driver-license、identity-document、business-license | 头像改为 `avatarAssetId` 关联公共资产；证件为私有并返回 `assetId`，读取核对联系人/账号归属；自动化覆盖越权拒绝 | 真实桶私有 ACL、浏览器和真机验收仍待执行 |
| 支付/财务 | `v1/payments.ts` 转账凭证、`admin-commission.ts`、`admin-supplier-settlements.ts`、`admin-supplier-recoveries.ts`、合作财务 | 转账、分润、供应商和合作账单凭证写入私有 OSS，按财务实体创建引用并走鉴权读取；事务补偿测试已覆盖 | 历史本地凭证不迁移；真实私有目录和财务页面回归待执行 |
| 履约/服务工单 | `fulfillment.ts`、`ops-service-work-orders.ts`、移动管理端任务/工单页 | 按任务/工单 ID 绑定私有资产，完成接口只接受 `assetIds`，客户端预览走带登录态读取 | 历史附件不迁移；真实移动端和私有桶回归待执行 |
| 车辆验收 | `vehicle-acceptance.ts`、移动管理端验收组件、PC 纸签组件 | 已按验收任务 descriptor 写私有 OSS，业务 JSON 保存资产 ID 并建立引用，读取走鉴权 | 真实移动端操作和私有桶 ACL 待执行 |
| 静态停放 | `static-parking-custody.ts`、移动管理端静态停放页 | 已使用托管记录 ID 的私有 descriptor、引用和鉴权读取；页面流程自动化已覆盖 | 真实移动端、私有桶和删除保护现场回归待执行 |
| 售后 | `aftersale/*` 路由、PC 售后页 | 事件、解决、费用、税务、供应商结算及工单操作记录绑定 `private/aftersale/` 并受鉴权预览和引用保护；费用凭证专用入口只收 PDF 并校验魔数；`invoice`、`settlement`、`transfer-proof` 用途已纳入 aftersale 白名单并有绑定回归 | 历史附件不迁移；真实桶和浏览器上传回归待执行 |
| 合同 | `contract-template-management.ts`、电子合同服务、PC 合同中心 | 模板、签署归档和证据包均写入 `private/contracts/{contractId}/{purpose}`，保存资产 ID、哈希和私有引用；读取通过鉴权 OSS 流 | 历史本地归档不迁移；真实签约回调、浏览器和私有桶回归待执行 |
| 生成类媒体 | `v1/share.ts` 海报等生成接口 | 当前生成文件写入本地 `UPLOAD_BASE_DIR/generated`，不是 OSS 业务媒体 | 若迁移 OSS，使用独立 `tmp/generated/` 前缀并沿用 2 天生命周期；不与业务媒体混存 |

### 不纳入本次 OSS 改造的内容

- `miniprogram/static`、`mobile-admin/static` 中随版本发布的图标、占位图和内置图片：它们是前端发布资源，不是业务上传对象。
- 浏览器本地预览产生的 Blob URL、拍照临时路径和上传失败临时文件：不得写入业务字段，也不得作为 OSS key。
- 旧本地文件、旧 OSS 对象、旧 URL 和历史目录：不迁移、不兼容、不双写；仅保证本版本之后的新上传遵循矩阵规则。

## 四端源码入口复核补充

对四端源码再次按 `uploadFile`、`chooseImage`、`chooseVideo`、`imageUrls`、`attachments` 和媒体字段做了入口复核，确认以下内容也属于本次新媒体边界：

- 小程序：个人头像、身份证/驾驶证/营业执照、订单转账凭证、订单问题上报、评价图片、社区图片、卖车资料、营地详情媒体、帮助/租车须知富文本媒体。
- 移动管理端：履约任务完成照片与异常照片、服务工单证据、车辆验收照片和纸签、静态停放入场/保管/出场图片与视频、商城交付凭证。
- PC 管理端：营地、旅游、门店、品牌/车型和车辆资料；内容装修 Banner/富文本；帮助文章与租车须知；订单和财务凭证；售后事件、解决记录、费用、税务验证和供应商结算附件；媒体资源中心。
- 生成类资源：海报等运行时生成文件必须单独采用临时 OSS 前缀和过期清理策略，不能混入业务实体媒体目录。

源码复核仍能看到 `attachments`、`imageUrls` 等历史存储字段、读模型和专门的 legacy-normalizer/测试夹具；例如异常单历史字段继续承载资产 ID，转账凭证响应保留空的历史 `imageUrls` 形状。这些不代表新写入口仍接受 URL。当前业务新写入统一使用 `assetId`/`assetIds`，URL-only 和本地临时路径由新契约拒绝；若后续新增真实写入口重新提交 URL，应作为阻断项单独修复。

## 2026-10-09 验收分层记录

- **代码与自动化**：Task 1-9 的媒体域、稳定 key、OSS 事务补偿、草稿绑定、业务引用、私有读取、四端资产契约和媒体中心清理已按当前源码与专项测试记录；媒体库私有元数据/exact key 与非平台管理门禁已完成专项复核，未把早期 RED 过程重新表述为本轮新测试。
- **真实 OSS 测试桶**：专用桶已确认；用户驾驶证和支付转账凭证业务目录上传、应用鉴权读取、跨账号拒绝、OSS endpoint 匿名拒绝、ACL 和对象清理均已验证。唯一测试对象的 CDN 响应内容、长度和 SHA-256 与上传私有对象一致，随机不存在 key 返回 404，已确认 `media.daodaorv.com` 公开暴露私有对象；必须修复 CDN/源站访问控制后复测。生命周期已按 `public/draft/`、`private/draft/`、`tmp/generated/` 2 天和 multipart 1 天写入并回读，正式私有业务目录不自动过期；自动删除需等待策略窗口后复测。
- **临时隔离后端与小程序合约**：3012 的 P0/P1/P2 证据为 7/1/1/2/1/1/1；该结果属于隔离环境和测试凭据，不替代生产渠道验收。
- **自动化编排边界**：根 `npm test` 未形成一次性全绿证据；第一次受全局 `VITE_API_BASE_URL` 影响，分段重跑得到 backend 152/749、PC 102/701、mobile unit 197、miniprogram UI 133；P0 在 backend 测试清空 OSS SystemConfig 后曾返回 503，重新 seed 并复制测试 OSS 配置后 P0/P1/P2 全通过。
- **2026-10-10 更新与仍未执行**：CDN 私有访问修复及复测已完成（拒绝/不缓存/域名刷新、173 项矩阵、后端和公开读取及对象清理）；媒体中心以外业务页面的浏览器回归、HBuilderX/微信开发者工具、真机和生产支付/电子签回调仍未执行。PC 媒体中心隔离 Chrome 已完成上传、刷新、预览、目录、UI 删除和 OSS 对象清理；`daodao_test` 已在停止测试进程并核对连接后删除，删除后不得对 `daodao_dev` 执行写测试。
