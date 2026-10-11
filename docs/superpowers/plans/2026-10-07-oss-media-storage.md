# 全项目 OSS 媒体存储实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将四端所有新图片、视频和附件统一写入 OSS，按稳定业务实体 ID 归档，并以统一资产引用和私有读取保障可追踪、可调用、可清理。

## 2026-10-10 外部收口结果

- 生命周期已写入并回读：`public/draft/`、`private/draft/`、`tmp/generated/` 2 天删除，未完成 multipart 1 天中止；正式私有业务对象不自动过期。测试 marker 已完成 put/get/hash/清理，自动删除仍需等待 2 天窗口后补充复测。
- 阿里云 CLI 3.5.1 已安装到当前用户目录；两份 CSV 写入受保护 profiles，身份有效且为同一 RAM 用户。此前 CDN 产品 not-belong 与 ESA 权限拒绝不能证明 ESA 账号归属。用户更新权限后已在站点 `180138363707608` 新增私有 URI/编码拒绝和首位不缓存规则，两次强制媒体域名刷新 Complete；33+140 项矩阵、真实 OSS 与隔离项目路由的鉴权读取、公开读取、随机 key 和对象清理通过。CDN 本次闭环完成，详见[验收报告](../../modules/media/OSS-MEDIA-ACCEPTANCE-2026-10-09.md)。

**Architecture:** 后端提供统一媒体分类、OSS key、上传事务和资产引用服务；业务上传入口只声明业务域、实体 ID、用途和可见性。公共媒体由公开 URL 读取，私有媒体由鉴权接口流式读取。新建对象先使用草稿上传会话，业务保存后绑定正式实体。

**Tech Stack:** Fastify、TypeScript、Prisma、PostgreSQL、OSS SDK、Vue 3/TypeScript、uni-app、小程序 API、移动管理端 API、Node test、Playwright 页面测试。

**Spec:** `docs/superpowers/specs/2026-10-07-oss-media-storage-design.md`

## 当前执行状态（2026-10-10，应用闭环已收口，外部验收分层）

以下状态以源码、专项测试和索引复核为准，不把方案文档本身视为完成证据：

- Task 1：媒体域、用途、稳定 key、`FileAssetReference`、对象 key 白名单和引用删除保护已实现；媒体库私有枚举与 exact key/私有读取安全复核已完成，新增非平台私有资产管理门禁。
- Task 2：已完成 OSS descriptor 上传、数据库失败补偿、草稿会话绑定/迁移和过期清理 worker；通用任意绑定入口保持 404，清理失败按周期重试。
- Task 3：订单、财务、履约、验收、工单、静态停放和合作财务已按当前业务入口接入私有资产或鉴权读取；电子合同归档已迁移到私有 OSS。
- Task 4：营地、旅游、门店、车辆/车型入口已有实体 OSS 上传或引用；PC 新建车型已先保存实体再通过文件控件上传并按稳定车型 ID 归档。
- Task 5：帮助、租车须知、内容装修、社区和评价已使用 `assetId`/引用契约；社区草稿按帖子 ID 归档，评价创建/更新拒绝 URL-only；众筹/特惠已收口后端字段和特惠上传入口。
- Task 6：用户证件、转账凭证、履约媒体、静态停放和托管旧车私有预览已接入；小程序 P0/P1/P2 真实 API 契约已在临时隔离后端（3012）和可写测试配置下通过，证据为 7/1/1/2/1/1/1（P0、P1 社区、P1 支持、P2 托管、P2 众筹、P2 营地、P2 旅游）。
- Task 7：商城、转账凭证、PC 售后文件控件、售后业务引用、工单操作记录、费用凭证 PDF 专用上传和电子合同归档均已接入私有 OSS。
- Task 8：媒体中心已支持组合筛选、引用查询和引用删除保护；草稿清理 worker、管理员 dry-run/执行接口、审计查询和 PC 结果视图已补齐。非平台管理员的私有元数据、folder/sync/delete 和审计访问已拒绝；孤立但未关联上传会话的历史资产扫描仍不在本批范围。
- Task 8 补充：PC 媒体中心已交付 promotion 状态/分页查询、失败任务单条人工重试、reason 校验、stale guard、`media.promotion.retry` 审计写入和 `pc_admin`/动作权限门禁；独立 promotion 审计列表、死信批量处置、lastError 诊断展示和 reconciliation 指标不在本批范围。
- Task 9：四端新上传契约和文档已同步；新写入口使用 `assetId`/`assetIds`，历史 URL 仅保留读模型或迁移边界。
- Task 10：全量回归采用分段证据而非一次性 `npm test` 通过：交接证据为 backend 158 个测试文件 798/798、PC 媒体专项 5/5、mobile unit 197、miniprogram UI 133；本次新增 promotion 管理路由契约直接运行 5/5，并通过 backend/admin-console lint、typecheck 和 PC build。专用真实 OSS 测试桶业务探针已验证上传、应用鉴权读取、跨账号拒绝、OSS endpoint 匿名拒绝、ACL 和对象清理；临时隔离 Chrome 媒体中心流程也已验证上传、刷新、PNG 字节、目录、UI 删除和 OSS 对象消失。此前 CDN 私有 key 匿名 200 已于 2026-10-10 完成 ESA 拒绝/不缓存/强制刷新及 173 项复测关闭。HBuilderX/微信开发者工具、真机、生产支付、君子签生产回调和生产数据库迁移仍未宣称完成。

本轮自动化可写验收曾使用健康的 `daodao-postgres`、临时隔离的 `daodao_test` 和本地 OSS 协议模拟端；验收结束后已停止连接、保留备份并删除 `daodao_test`。当前只保留项目数据库 `daodao_dev`，后续不得对它运行 seed/reset 或可写测试，新的测试隔离实例必须单独设计并可销毁。专用真实 OSS 测试桶已由用户确认；此前唯一测试对象的 CDN 内容/hash 一致证明了私有暴露，2026-10-10 已完成修复、编码复测及清理。生命周期规则已写入并回读，其延迟自动删除和生产迁移仍未核实。

### 2026-10-08 续接验收记录（历史，当前结果见顶部）

- 已完成：用户头像 `avatarAssetId` 闭环（Account 关联、公共 OSS 目录校验、引用替换、小程序上传/资料保存）；车辆运营/退役附件严格使用 `assetIds`；订单异常、转账凭证、联系人证件和私有媒体读取按稳定目录与实际业务归属校验；PC 车辆附件 API/页面契约同步。
- 已验证：backend typecheck、admin-console typecheck、mobile-admin typecheck；PC 车辆运营 API/页面 26 项；后端订单 21 项、支付 12 项、车辆运营/退役 9 项、车辆资料 5 项、媒体引用安全 4 项、头像契约 2 项、支持 3 项；小程序媒体上传 4 项和 source-hygiene 21 项。上述可写验收使用隔离测试库，当前 `daodao_test` 已删除，后续不得写入 `daodao_dev`。
- 未完成/未宣称：根 `npm test` 按当前数据库政策有意不运行（它会创建、迁移并 seed 已删除的 `daodao_test`）；根 lint/typecheck 有通过证据，但四端完整回归仍采用分段记录。真实 OSS 的 CDN 私有隔离、生命周期、媒体中心以外业务页面浏览器、HBuilderX、微信开发者工具、真机、生产支付/君子签回调和生产数据库迁移仍需外部验收。历史 URL、文件和 OSS 对象不迁移、不双写、不保留长期兼容入口。

### 2026-10-09 验收续接记录（历史，当前结果见顶部）

- 真实 OSS：专用测试桶已确认；临时隔离后端 3012 的小程序 P0/P1/P2 合约已通过（7/1/1/2/1/1/1），并已完成用户驾驶证和支付转账凭证业务目录上传、鉴权读取、跨账号拒绝、OSS endpoint 匿名 403、ACL private、delete 及测试对象清理。两个私有业务 key 经 `media.daodaorv.com` 匿名请求返回 200，CDN 源站私有访问策略尚未收口，不能宣称生产级隔离完成。
- 自动化：根 `npm test` 未形成一次性全绿证据；第一次受全局 `VITE_API_BASE_URL` 影响，分段重跑得到 backend 152/749、PC 102/701、mobile unit 197、miniprogram UI 133；P0 在 backend 测试清空 OSS SystemConfig 后曾返回 503，重新 seed 并复制测试 OSS 配置后 P0/P1/P2 全通过。`daodao_test` 的删除需在停止所有测试进程并核对连接后执行。
- 安全复核：媒体库私有元数据、folder/sync/delete、cleanup audit 和 exact key 校验已由安全复核及 12 项专项回归关闭；CDN 匿名 200 属外部 CDN 配置阻断，不由应用路由授权替代。
- 未宣称：媒体中心以外业务页面的浏览器上传/刷新、HBuilderX/微信开发者工具、真机、真实支付/君子签生产回调和生产迁移仍不属于本轮已完成证据；隔离 Chrome 媒体中心上传、刷新、预览、目录和删除已完成。

### 分阶段验收门槛

| 阶段 | 完成判定 | 必须留存的证据 |
| --- | --- | --- |
| A 基础能力 | key 白名单、MIME/魔数、OSS/数据库补偿、草稿会话和私有读取可用 | media-contract、media-key、media-asset-service、session-security、memory-oss 定向测试 |
| B 公共内容 | 车辆/车型、营地、旅游、门店、媒体中心、社区、评价、内容装修、帮助/规则均按业务实体归档 | 后端契约、PC/小程序页面测试；数据库中的 `FileAssetReference` 和 OSS key 断言 |
| C 私有业务 | 用户证件、支付/财务、履约、工单、验收、静态停放、售后、商城、合同均仅通过鉴权读取 | 越权 403/404、私有响应头、OSS 失败无本地回退、业务事务补偿测试 |
| D 四端契约 | PC、小程序、移动管理端不再提交新 URL 或临时路径，统一使用 `assetId`/引用 | 四端 typecheck、API 契约、页面刷新后重新读取验证 |
| E 运维治理 | 媒体中心可查询引用、保护已引用删除、清理过期草稿和孤立资产 | API/页面测试、清理任务 dry-run 和审计记录 |
| F 本地验收 | 使用独立可销毁测试配置完成真实 OSS 上传、刷新、私有读取、失败回滚和无残留检查 | 隔离测试实例数据、测试桶对象清单、浏览器截图/录屏、readiness 日志 |

本阶段每个完成节点必须同时更新模块 changelog、运行定向测试，并在源码编辑后刷新 `codebase-index`、确认状态为 `ready`。旧文件、旧 URL、旧 OSS 对象继续明确不迁移、不兼容、不双写。

## 续接执行阶段与退出条件

按以下顺序推进；每个阶段先补失败测试，再实现并通过该阶段的定向测试。阶段 3、4 只有在阶段 1、2 固定共享资产与读取契约后，才可按明确文件归属并行。

### 阶段 1：授权与引用安全（阻断）

- 后端媒体库列表默认不得向内容编辑权限暴露私有文件元数据或完整 OSS key；OSS 对象枚举限定在授权的业务前缀。
- 移除通用任意 `ownerType/ownerId/visibility` 引用写入口；正式引用只能由对应业务保存事务创建。通用私有读取必须校验具体业务归属、角色和数据范围，不能只凭上传者身份或可伪造的 `users` 引用放行。
- 禁止私有或可见性未知的旧资产同步成公开 URL；本地路径删除采用规范化目录边界校验。
- 将分润、供应商结算和追回凭证等 JSON/标量 `assetId` 关系纳入 `FileAssetReference`，或纳入统一的不可删校验。新增删除 claim/锁：绑定与删除互斥；OSS 删除失败可恢复，DB 删除失败可重试。
- 文件范围：`backend/src/routes/admin-media-library.ts`、`backend/src/routes/v1/media-assets.ts`、`backend/src/services/media-library-service.ts`、相关财务上传/绑定路由、`backend/prisma/schema.prisma` 及必要迁移。
- 验收：`media-library.contract.test.ts`、`media-library-service.test.ts`、`media-session-security.test.ts` 覆盖私有资产枚举、任意引用伪造、跨业务读取、私有同步拒绝、财务凭证删除保护及并发绑定/删除；授权成功路径和响应头也必须通过。

### 阶段 2：草稿会话绑定与过期清理

- 在 `backend/src/routes/v1/media-upload-sessions.ts` 和媒体资产服务中完成会话创建者、业务域、用途、可见性、实体归属、过期时间和额度校验；业务保存事务写入引用并推进 `status/boundAt`，对象从 draft key 迁移到稳定实体 key，补偿失败可重试。
- 增加幂等清理 worker：只清理过期、未绑定且无引用的草稿；先核对引用，再删 OSS 和资产记录；失败留痕后可重试。worker 注册在 `backend/src/index.ts` 并具备退出清理。
- 托管旧车和社区草稿已在数据库事务内写入持久化 `MediaPromotionJob`，worker 在事务外执行 move，短事务 finalize 稳定 key、引用、会话和业务媒体状态；job 具备 request hash、lease、重试和 failed 状态。媒体清理会跳过仍由有效 job 持有的 promoting 会话。平台管理员失败任务查询和单任务人工重试已交付，并写入 `media.promotion.retry` 审计；独立死信批量处置、promotion 审计浏览和 reconciliation 指标仍未交付。
- 验收：会话跨用户/跨域绑定、过期绑定、重复绑定、quota、OSS/DB 中途失败补偿、清理 dry-run、清理失败重试，以及社区 draft key 到 `community/{postId}` 的端到端引用测试。

### 阶段 3：公共业务媒体

- 社区保留发帖事务中的 `imageAssetIds` 引用，但将新对象归档到帖子实体目录；移除待发布图片时由会话过期清理回收对象。
- 评价上传 helper 必须保留独立 `assetId` 和预览 URL，保存后按 rating ID 建引用；只实现当前已定义的图片媒体能力，不新增未经产品确认的视频入口。
- 众筹项目与特惠活动分别按各自稳定实体 ID 上传、保存 asset ID 和引用；车辆主图继续引用车辆/车型资源，不复制成活动附件。PC 新建车型及车辆运营页接入现有实体上传 API。
- 验收：更新 `p1-community-contract.test.mjs`、`p0-api-contract.test.mjs`、`backend/tests/ratings.contract.test.ts`，以及众筹/特惠和车辆页面测试；断言稳定 key、引用、移除/刷新状态和旧 URL 请求拒绝。

### 阶段 4：私有媒体与四端调用

- PC 售后用真实文件控件替代手填 ID，串通 incident、resolution、expense、vendor settlement/payment-proof 的实体上传、绑定和鉴权预览。
- 小程序转账凭证、证件和评价统一传 `assetId`；私有图片通过带登录态的后端读取接口预览，刷新时从后端资产引用恢复，不把 URL 放入 `assetIds`。
- 移动管理端静态停放刷新后把 `{assetId,type}` 映射为鉴权下载预览；履约/异常附件移除 URL 和手填 ID 契约，并修复旧 URL fixtures。
- 验收覆盖 `admin-aftersale-page-flow.spec.ts`、`admin-aftersale.api.spec.ts`、小程序支付/资料/评价页面与契约测试、移动端 `task-action-logic`、`task-page-flow`、`hosting-page-flow` 及私有跨账号拒绝。

### 阶段 5：媒体中心与文档收口

- 修正媒体中心 domain、entity、purpose、visibility 单项和组合筛选；PC 增加业务筛选、引用详情、删除保护提示以及清理 dry-run/审计结果视图。
- 更新 `docs/modules/media/OSS-MEDIA-INVENTORY.md`，以现行代码修正四端入口矩阵；同步 `docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`，删除与本计划冲突的“OSS 失败保留本地 pending”旧规则。
- 更新每个完成模块的 changelog，列明代码/schema/API 变化、验证证据、兼容边界和回滚方法。
- 验收：媒体库 API 与页面测试覆盖每个筛选维度、引用显示、引用资产不可删、过期清理 dry-run 与审计记录；四端契约不再用旧本地 URL fixture 证明新上传路径。

### 阶段 6：全量本地验收

- 可写自动化验收曾使用与 `daodao_dev` 隔离的 `daodao_test`，不得清空或写入 `daodao_dev`；验收结束后已停止全部连接、保留备份并删除 `daodao_test`。后续新的测试隔离实例必须单独设计并可销毁。
- 真实 OSS 验收只使用已确认的专用测试桶，不记录密钥；已完成基础 put/get、匿名 OSS 403、公共对象 CDN 200、delete、对象清理和私有业务目录 ACL/应用隔离探针；2026-10-10 补齐 CDN 私有 URI/编码拒绝、不缓存、强制刷新和复测证据。测试仅使用合成唯一对象，桶名称虽含 prod，仍按用户此前确认的专用测试桶授权范围执行。
- 串行运行后端、PC、小程序、移动端定向测试，记录 lint/typecheck 的实际结果；根 `npm test` 在只保留 `daodao_dev` 的政策下有意不运行。浏览器与 HBuilderX/微信开发者工具、真机步骤独立记录，不能用 API 契约替代；PC 媒体中心隔离 Chrome 流程已经单独留存证据。
- 交付记录区分代码/自动化、真实测试桶、浏览器/IDE/真机和生产/第三方范围；不得将本地测试结果表述为生产验收。

## Global Constraints

- 只处理新上传资源；旧文件、旧 URL、旧 OSS key 不迁移、不兼容、不双写。
- 稳定实体 ID 是 OSS 目录主键，标题不能作为唯一目录名。
- 正式媒体 OSS 不可用时直接失败，不回退本地。
- 私有媒体不返回永久公开 URL，读取必须经过后端归属校验。
- 所有用户可见文案保持简体中文。
- 不覆盖当前工作区无关未提交修改。
- 每个完成模块更新对应 `docs/modules/<module>/CHANGELOG.md`。
- 每次代码修改后刷新 codebase-index 并复核 `index_status`。

## Review Focus

- OSS 上传成功但数据库事务失败时是否清理对象：由任务 2 的事务测试覆盖。
- 分润凭证和其他私有媒体是否仍按本地路径读取：由任务 3 的私有读取测试覆盖。
- 营地、旅游和社区新建对象无 ID 时是否丢失目录归属：由任务 4 的草稿会话测试覆盖。
- 社区图片接口是否接收视频或主动内容：由任务 5 的 MIME/魔数测试覆盖。
- 四端是否继续保存未经校验的 URL：由任务 6-8 的接口契约测试覆盖。

---

### Task 1: 媒体契约、路径和数据库引用模型

**Files:**
- Create: `backend/src/lib/media-contract.ts`
- Create: `backend/src/lib/media-key.ts`
- Create: `backend/prisma/migrations/<timestamp>_media_asset_references/migration.sql`
- Modify: `backend/prisma/schema.prisma`（新增 `FileAssetReference` 及必要索引）
- Test: `backend/tests/media-contract.test.ts`、`backend/tests/media-key.test.ts`
- Update: `docs/modules/media/CHANGELOG.md`

**Interfaces:**
- Produces `MediaDomain`, `MediaPurpose`, `MediaVisibility`、`buildMediaObjectKey(input)` 和 `FileAssetReference` 数据模型。

- [x] 写失败测试：验证车辆、营地、旅游、社区、用户身份、财务和合同的 key；验证标题变化不改变 key；验证 public/private 前缀。
- [x] 保留定向测试 RED 证据（来自 SDD ledger 的历史记录；本轮未把它重新运行或重新宣称）。
- [x] 实现枚举、路径规范化、禁止 `..` 和主动内容后缀的校验。
- [x] 写 Prisma 迁移、唯一索引和引用删除保护。
- [x] 运行 `npm --prefix backend test -- tests/media-contract.test.ts tests/media-key.test.ts tests/media-library-service.test.ts`、Prisma generate 和迁移验证。
- [x] 更新媒体模块 changelog，记录 schema、兼容边界和回滚方式。
- [x] 完成媒体库默认私有元数据暴露和 exact key 校验的最终安全复核，并补充非平台私有资产管理回归。

### Task 2: 统一 OSS 上传事务和草稿会话

**Files:**
- Modify: `backend/src/lib/upload-asset.ts`
- Modify: `backend/src/services/oss-config-service.ts`
- Create: `backend/src/services/media-asset-service.ts`
- Create: `backend/src/routes/media-assets.ts`
- Test: `backend/tests/media-asset-service.test.ts`、`backend/tests/media-upload.contract.test.ts`

**Interfaces:**
- Consumes Task 1 `buildMediaObjectKey` and `FileAssetReference`.
- Produces `createUploadSession()`、`persistBusinessUpload()`、`bindDraftAssets()`、`readPrivateAsset()` and `deleteAssetIfUnreferenced()`。

- [x] 写失败测试：OSS 不可用直接失败；数据库失败删除 OSS 对象；草稿 key 和草稿上传会话入口要求认证。
- [x] 保留早期 RED 记录：当时的失败由缺失媒体服务/入口触发；本轮不重复伪称该历史过程。
- [x] 正式媒体不再本地回退，成功顺序固定为 OSS、数据库、业务引用；数据库失败会补偿删除 OSS 对象。
- [x] 增加 `MediaUploadSession`、草稿 key、上传会话上传入口、正式实体绑定接口和过期清理 worker；失败项按周期重试。
- [x] 增加私有媒体鉴权流式读取，不暴露永久 URL。
- [x] 运行后端媒体服务、OSS mock 和路由契约测试；媒体服务/会话/媒体库定向证据为 24 项通过。

### Task 3: 修复既有私有媒体读取链路

**Files:**
- Modify: `backend/src/routes/admin-commission.ts`
- Modify: `backend/src/routes/admin-supplier-settlements.ts`
- Modify: `backend/src/routes/admin-supplier-recoveries.ts`
- Modify: `backend/src/routes/cooperation-finance.ts`
- Modify: `backend/src/routes/vehicle-acceptance.ts`
- Modify: `backend/src/routes/ops-service-work-orders.ts`
- Modify: `backend/src/routes/fulfillment.ts`
- Test: 对应后端契约测试和 `backend/tests/private-media-access.contract.test.ts`

- [x] 通过 OSS object key 读取、无权限 403、错误归属 404/403 和本地路径不再使用的安全测试；历史 RED 过程保留在 SDD ledger，不在本条重新宣称。
- [x] 将分润、供应商、合作财务、履约、工单、验收和静态停放读取统一到受业务归属校验的私有读取路径。
- [x] 修正响应模型，仅返回资产 ID 或经后端鉴权的读取结果，不返回永久公开 URL。
- [x] 运行财务、履约、验收、静态停放专项测试；当前自动化结果与真实 OSS/设备验收分开记录。

### Task 4: 车辆、营地、旅游和门店公共媒体

**Files:**
- Modify: `backend/src/routes/admin-vehicles.ts`、`backend/src/routes/admin-brand-models.ts`
- Modify: `backend/src/routes/campsites.ts`
- Modify: 实际旅游路由和服务文件（以 `rg --files backend/src/routes` 结果为准）
- Modify: `backend/src/routes/admin-stores.ts` 及门店服务
- Modify: `admin-console/src/modules/vehicles/**`
- Modify: `admin-console/src/modules/campsite/**`
- Modify: `admin-console/src/modules/tour/**`
- Modify: `admin-console/src/modules/stores/**`
- Test: 车辆、营地、旅游、门店后端契约测试和 PC 页面流程测试

- [x] 覆盖实体上传失败补偿、MIME/用途和 OSS 失败路径；需要稳定实体 ID 的入口统一先保存实体再上传，不把无 ID 草稿误记为已支持。
- [x] 上传完成后绑定 `vehicle-models/{id}`、`campsites/{id}`、`tours/{id}`、`stores/{id}`。
- [x] 将封面、相册、详情图、详情视频改为资产引用，并保留排序和用途。
- [x] 页面刷新后从后端资产引用读取，不再依赖任意 URL 数组；真实浏览器刷新仍属于外部验收。
- [x] 运行四类后端契约测试、PC typecheck 和页面测试；营地/旅游、门店及车辆相关定向证据已记录。

### Task 5: 社区、评价、内容装修、帮助和租车须知

**Files:**
- Modify: `backend/src/routes/v1/community.ts`
- Modify: `backend/src/routes/v1/ratings.ts`
- Modify: `backend/src/routes/admin-content.ts`、`backend/src/routes/admin-help.ts`、`backend/src/routes/v1/rules.ts`
- Modify: `miniprogram/api/community.ts`、评价 API 和发布页面
- Modify: `admin-console/src/modules/content/**`、社区和帮助页面
- Test: 社区、评价、内容和富文本媒体契约/页面测试

- [x] 写并通过社区图片接口拒绝视频和主动内容的测试；当前只启用图片入口，不把未启用视频当作已完成能力。
- [x] 实现社区草稿上传会话，帖子创建后迁移到 `public/community/{postId}` 并绑定 `postId` 引用。
- [x] 社区草稿发布已改为持久化 `MediaPromotionJob`；相同 operation key 幂等，参数漂移返回 409，`mediaStatus=pending/failed` 时禁止后台审核发布，worker finalize 后才写稳定图片地址。
- [x] 将帮助文章和租车须知富文本中的媒体节点保存真实 `assetId`，禁止编辑器继续调用车辆媒体上传器；评价创建/更新同步维护实体引用。
- [x] 内容装修按 `pageKey`/内容实体归档，帮助和租车须知按实体 ID 归档。
- [x] 运行小程序 API 契约、PC 页面测试和富文本单元测试；小程序 P0/P1/P2 真实 API 合约另按 Task 10 记录。

### Task 6: 用户资料、支付、履约、验收和静态停放私有媒体

**Files:**
- Modify: `backend/src/routes/v1/upload.ts`
- Modify: `backend/src/routes/v1/payments.ts` 及转账凭证路由
- Modify: `backend/src/routes/fulfillment.ts`、`backend/src/routes/vehicle-acceptance.ts`、`backend/src/routes/static-parking-custody.ts`
- Modify: `miniprogram/api/upload.ts`
- Modify: `mobile-admin/components/AcceptancePaperPanel.vue`、履约和静态停放页面
- Test: 私有上传、归属、读取、越权和页面流程测试

- [x] 覆盖头像、身份证、驾驶证、营业执照、付款凭证、履约证据和验收照片的失败、归属和媒体类型测试。
- [x] 私有媒体统一使用 `private/...` key 和鉴权读取；OSS 不可用时不回退本地正式媒体。
- [x] 更新小程序、移动管理端为资产 ID/鉴权读取模型，托管旧车使用 `licenseAssetId/photoAssetIds`。
- [x] 验证无权限账号不能读取其他账号、订单或任务的媒体；真实 OSS 私有目录 ACL/隔离仍按 Task 10 单独验收。

### Task 7: 财务、商城、售后和合同附件

**Files:**
- Modify: `backend/src/routes/admin-commission.ts`
- Modify: `backend/src/routes/admin-supplier-settlements.ts`、`admin-supplier-recoveries.ts`
- Modify: `backend/src/routes/admin-mall.ts`、`admin-sales-orders.ts`、`ops-mall.ts`、`v1/mall.ts`
- Modify: `backend/src/routes/aftersale/**`
- Modify: `backend/src/routes/contract-template-management.ts` 和电子合同相关服务
- Modify: `admin-console/src/modules/aftersale/**`、商城、订单和财务页面
- Test: 财务、商城、售后和合同附件专项测试

- [x] 写并通过财务与合同附件不能被公开 URL 读取、业务 ID 不匹配时拒绝绑定的测试。
- [x] 改造分润、供应商、合作账单、商城寄售、过户、售后和合同上传为私有 OSS。
  - [x] 商城寄售授权/结算、过户凭证、交付证据和卖车申请新上传已改为私有 OSS；卖车申请新增 `imageAssetIds` 和业务引用。
- [x] 统一返回 `assetId`/`assetIds` 和鉴权读取入口。
- [x] 修复合同模板版本和合同归档的 key 及删除保护；签署归档和证据包使用私有资产引用。
- [x] 运行财务、商城、售后、合同契约测试；当前定向证据为 10 个文件 71/71，具体最终回归以 Task 10 为准。

### Task 8: 媒体中心、引用查询和清理

**Files:**
- Modify: `backend/src/routes/admin-media-library.ts`
- Modify: `backend/src/services/media-library-service.ts`
- Modify: `admin-console/src/modules/media/**`
- Test: 媒体中心 API、引用保护和 PC 页面测试

- [x] 写并通过媒体中心显示业务引用、已引用资产不可直接删除、未绑定草稿可清理的测试。
- [x] 媒体中心支持按业务域、实体 ID、用途和可见性筛选，并支持组合筛选。
- [x] 删除操作检查 `FileAssetReference`，先解绑或拒绝删除；清理失败保留待重试项。
- [x] 增加过期草稿清理任务、dry-run 和审计结果视图；不扫描或迁移旧资源。
- [x] 关闭媒体库默认私有元数据和 exact key 安全复核门槛（与 Task 1 共用）；CDN 外部策略已按 Task 10 独立完成修复和真实复测。

**当前进度补充（2026-10-07）：**资产列表已支持按业务域、实体 ID、用途、可见性和引用归属筛选，并返回引用；已新增单资产引用查询接口。已引用删除保护已有实现。过期草稿清理任务、管理员 dry-run/执行接口、审计查询和页面结果视图均已完成；清理仅处理过期上传会话，不扫描历史孤立资产。

### Task 9: 四端契约收口与文档

**Files:**
- Modify: `miniprogram/docs/小程序端API.md`
- Modify: `docs/contract-sync.md`、`docs/项目现状总览.md`
- Modify: `docs/modules/media/CHANGELOG.md` 及受影响模块 changelog
- Modify: 四端 API 类型和共享业务定义

- [x] 删除新契约中任意 URL 直写入口，统一记录资产 ID/引用；历史字段只保留读模型或迁移边界。
- [x] 更新公共/私有读取、草稿绑定、删除和错误码契约。
- [x] 记录本次版本、变更文件、schema/API 变化、验证证据、兼容边界和回滚方式；真实环境证据按 Task 10 分层。
- [x] 检查涉及媒体入口的用户可见文案为中文。

### Task 10: 全量验证和本地验收

**Files:**
- Test: 全部后端、PC、小程序和移动管理端相关测试
- Verify: 本地 PostgreSQL、OSS 测试桶、PC 浏览器和 API readiness

- [x] 可写自动化验收使用过与 `daodao_dev` 隔离的 `daodao_test`，未向 `daodao_dev` 写测试 seed；验收结束后已停止全部连接、保留备份并删除 `daodao_test`。后续测试不得把 `daodao_dev` 当作可写测试库。
- [x] 已运行后端定向测试、PC 流程测试、移动端和小程序契约测试；小程序临时隔离后端 3012 的 P0/P1/P2 证据为 7/1/1/2/1/1/1。
- [x] `npm run lint`、`npm run typecheck` 已有通过证据；全量回归按分段结果记录为 backend 152/749、PC 102/701、mobile unit 197、miniprogram UI 133；未宣称根 orchestration 一次性通过。
- [x] 已用专用真实 OSS 测试桶验证用户驾驶证和支付转账凭证业务目录上传、应用鉴权读取、跨账号拒绝、OSS endpoint 匿名 403、ACL private、delete 和测试对象清理。
- [x] CDN 私有访问控制修复及复测完成：ESA 拒绝与不缓存规则实际生效、两次强制域名刷新 Complete、33+140 项常规/编码检查无私有正文；后端鉴权、公开对象、随机不存在 key 和测试对象清理通过。生命周期规则已写入并回读，其延迟自动删除及其他业务页面浏览器验收继续单独记录。
- [x] 已在随机临时 `_test` 数据库、独立后端/PC 端口和专用 OSS 测试桶完成 Chrome 媒体中心上传、刷新、公开字节核验、目录查看、UI 删除及 OSS 对象消失验收；临时容器、端口和对象已清理。
- [x] 已验证 OSS 失败路径返回错误且正式媒体不回退本地；相关 memory OSS/事务补偿测试通过。
- [ ] HBuilderX/微信开发者工具、真机及生产/第三方回调验收尚未执行；浏览器媒体中心流程和私有媒体 CDN 隔离复测均已完成。
- [x] 停止所有测试/服务进程，保留 `daodao_test` 备份并删除本地 `daodao_test`；只读核验数据库仅保留项目库 `daodao_dev`、`postgres`、`template0`、`template1`，且无 `daodao_test` 连接。
- [x] 已形成最终验收报告：[OSS 媒体全域收口验收报告](../../modules/media/OSS-MEDIA-ACCEPTANCE-2026-10-09.md)；报告分开列出代码/分段自动化、真实 OSS、浏览器/IDE/真机、生产第三方、安全复核和数据库收口证据，2026-10-10 补充已关闭的 CDN 阻断项与脱敏 JSON 证据。

## 执行顺序和提交边界

任务必须按 1 → 2 → 3 → 4/5/6/7 → 8 → 9 → 10 执行。任务 4、5、6、7 可以在任务 3 完成后按文件归属并行，但不能让多个执行者同时修改同一个路由或共享类型文件。每个任务完成后单独运行其测试并提交一个聚焦提交；不得提交当前工作区的无关修改。

## 回滚

回滚以任务提交为单位。数据库迁移只允许增加可回滚的引用表和索引；业务代码回滚前不得删除新表。OSS 对象删除不自动回滚，必须保留对象 key 和审计记录。旧资源不迁移，因此回滚不会触碰历史本地文件或历史 OSS 对象。
