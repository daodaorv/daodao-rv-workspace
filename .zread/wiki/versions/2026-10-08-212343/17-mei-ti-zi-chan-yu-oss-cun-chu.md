本章说明叨叨房车平台如何把四端产生的图片、视频与附件统一收敛到阿里云 OSS 对象存储，并在数据库侧用资产记录 + 业务引用两层结构表达"文件属于谁、用于什么、谁能看"。它是媒体域的核心架构契约：业务代码不再直接拼接 URL，而是通过**稳定对象键（stable object key）**写入对象存储、通过 **`assetId` / `assetIds`** 保存业务字段、通过后端鉴权接口读取私有媒体。理解本章是阅读 [电子合同与电子签](18-dian-zi-he-tong-yu-dian-zi-qian)、[支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan) 以及各业务域"证据/凭证"落地逻辑的基础。

Sources: [OSS-MEDIA-INVENTORY.md](docs/modules/media/OSS-MEDIA-INVENTORY.md#L1-L20)

## 设计边界与新上传原则

媒体子系统有一条贯穿全项目的硬边界：**只处理本版本之后的新上传**。历史本地文件、旧 OSS 对象、旧 URL 和旧目录不做迁移、不做兼容、不做双写，也不作为验收对象。这条原则让系统放弃了为过去兜底的复杂度，换来一套干净的、可被自动化测试锁定的新契约。

在此之上有六条统一规则：目录使用稳定业务实体 ID（名称只用于展示，不作为唯一目录键）；实体尚未落库时使用 `draft/{uploadSessionId}/{purpose}` 草稿目录，保存成功后绑定正式实体引用；`FileAsset` 保存 OSS 元数据而 `FileAssetReference` 保存业务实体、字段、用途、排序和可见性；私有媒体不返回永久公开 URL，读取必须经过后端归属与权限校验；新上传必须校验 MIME、扩展名和文件魔数，且 SVG/HTML/JS/XML 等主动内容禁止进入公共媒体目录；OSS 上传成功而数据库事务失败时删除对象并清理未引用资产，补偿失败必须记录对象 key 以便人工处理。

Sources: [OSS-MEDIA-INVENTORY.md](docs/modules/media/OSS-MEDIA-INVENTORY.md#L19-L26)

存储介质本身由 `storageProvider`（`oss` / `local`）与 `mirrorStatus`（`synced` / `pending` / `not_configured`）两个字段表述。当 OSS 短暂不可用时，旧版上传分支会保留本地文件并置 `pending` 待同步，而带 `mediaDescriptor` 的正式媒体链路则直接依赖 OSS，不可用时抛 503，不回退本地。

Sources: [upload-asset.ts](backend/src/lib/upload-asset.ts#L100-L140), [README.md](README.md#L1-L1)

## 媒体契约：业务域、用途与可见性

媒体契约层定义在 `media-contract.ts`，是整个域的类型基石。它把媒体抽象成三个正交维度：**业务域 `domain`**（25 个取值，如 `vehicles`、`campsites`、`users`、`payments`、`contracts`、`fulfillment`）、**用途 `purpose`**（23 个取值，如 `gallery`、`cover`、`transfer-proof`、`driver-license`、`evidence`、`signed`）、**可见性 `visibility`**（`public` / `private`）。三者组合成一个 `MediaDescriptor`。

Sources: [media-contract.ts](backend/src/lib/media-contract.ts#L1-L21), [media-contract.ts](backend/src/lib/media-contract.ts#L54-L59)

关键约束是 `MEDIA_PURPOSE_POLICY` 这张白名单表：每个业务域只允许一组特定用途。例如 `users` 域只接受 `avatar`、`identity`、`driver-license`、`business-license`，`finance` 域只接受 `evidence`、`settlement`、`invoice`、`transfer-proof`、`attachment`。`isMediaPurposeAllowed` 在键生成和键匹配两侧都执行这一校验，任何"业务域 × 用途"的非法组合都会被拒绝。

Sources: [media-contract.ts](backend/src/lib/media-contract.ts#L22-L52)

| 维度 | 取值来源 | 作用 |
| --- | --- | --- |
| `domain` | `MEDIA_DOMAINS`（25 项） | 决定 OSS 目录段与用途白名单 |
| `purpose` | `MEDIA_PURPOSES`（23 项） | 决定同一实体下不同媒体角色的子目录 |
| `visibility` | `MEDIA_VISIBILITIES`（`public`/`private`） | 决定是否返回公开 URL、是否强制鉴权读取 |

## 稳定对象键与草稿目录

`media-key.ts` 的 `buildMediaObjectKey` 把描述符编译成 OSS 对象键。正式媒体的格式是 `{visibility}/{domain}/{entityId}/{purpose}/{filename}`，草稿媒体则替换为 `{visibility}/draft/{draftSessionId}/{purpose}/{filename}`。每一段都经过 `assertSegment` 校验，拒绝空值、`.`/`..`、斜杠、反斜杠、控制字符等目录穿越输入；文件名经 `normalizeFilename` 归一化，保留 Unicode 字母数字、`._-`，其余替换为 `-`。

Sources: [media-key.ts](backend/src/lib/media-key.ts#L1-L31), [media-key.test.ts](backend/tests/media-key.test.ts#L5-L29)

`matchesMediaObjectKey` 是读取侧的对称函数：它把已持久化的对象键与一个精确描述符比对，可选的 `pathPrefix`（桶命名空间）只按整段剥离，绝不做子串匹配。这样 `vehicles/v1` 与 `vehicles/v11`、`attachment` 与 `evidence`、嵌套子目录、目录穿越等都会被判为不匹配，避免前缀绕过。这一"精确键"约束是私有媒体授权的前置条件。

Sources: [media-key.ts](backend/src/lib/media-key.ts#L33-L57), [media-key.test.ts](backend/tests/media-key.test.ts#L30-L37)

```mermaid
flowchart LR
  D[MediaDescriptor<br/>domain/purpose/visibility] --> B[buildMediaObjectKey]
  F[filename] --> B
  B --> K["public/campsites/cmp_123/gallery/front-photo.jpg"]
  B2[草稿] --> K2["public/draft/sess_123/gallery/front.jpg"]
  K -.读取侧核对.-> M[matchesMediaObjectKey]
  M -->|精确匹配| OK[授权通过]
  M -->|前缀绕过/错用途/穿越| NO[拒绝]
```

## 数据模型

数据模型围绕五张表组织，定义在 `schema.prisma`。`FileAsset` 是文件记录本身：`url`、`path`、`filename`、`relativePath`、`mimeType`、`size`、`storageProvider`、`mirrorStatus`、`objectKey`、`uploadSessionId` 等；`objectKey` 是 OSS 侧的唯一真身，`url` 对私有资产为空。`FileAssetReference` 是业务引用表，用 `(assetId, ownerType, ownerId, field, purpose)` 复合唯一键描述"哪个业务实体、哪个字段、什么用途、什么排序、什么可见性"。

Sources: [schema.prisma](backend/prisma/schema.prisma#L2946-L2971), [schema.prisma](backend/prisma/schema.prisma#L3000-L3015)

`MediaUploadSession` 表达草稿上传会话：`domain`、`purpose`、`visibility`、`createdBy`、可选 `ownerType`/`ownerId`、`status`（`draft`/`promoting`/`bound`/`expired`）、`expiresAt`、`boundAt`。`MediaAssetFolder` 是媒体中心的人工归档文件夹。`MediaPromotionJob` 是持久化晋升任务表：`operationKey` 唯一、`plan`（JSON 计划）、`status`、`attempts`、`nextAttemptAt`、`leaseUntil`、`leaseToken`、`lastError`。

Sources: [schema.prisma](backend/prisma/schema.prisma#L2973-L2990), [schema.prisma](backend/prisma/schema.prisma#L2992-L2998), [schema.prisma](backend/prisma/schema.prisma#L1328-L1348)

```mermaid
erDiagram
  FileAsset ||--o{ FileAssetReference : "references"
  MediaUploadSession ||--o{ FileAsset : "assets"
  MediaAssetFolder ||--o{ FileAsset : "folder"
  MediaPromotionJob }o--|| FileAsset : "plan 中的 assetId"
  FileAsset {
    string id
    string objectKey
    string storageProvider
    string mirrorStatus
    string uploadSessionId
  }
  FileAssetReference {
    string assetId
    string ownerType
    string ownerId
    string field
    string purpose
    int sort
    string visibility
  }
```

## OSS 客户端与运行时配置

`oss-config-service.ts` 把 OSS 运行时配置解析成 `OssRuntimeConfig`。配置来源有两层：优先读数据库 `SystemConfig(category='oss')` 的 JSON，缺失字段再回退到环境变量。环境变量定义在 `env.ts`：`OSS_ENDPOINT`、`OSS_REGION`（默认 `cn-shenzhen`）、`OSS_BUCKET`（默认 `daodaorv-media-prod`）、`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`、`OSS_MEDIA_BASE_URL`（默认 `https://media.daodaorv.com`）。

Sources: [oss-config-service.ts](backend/src/services/oss-config-service.ts#L12-L40), [env.ts](backend/src/config/env.ts#L16-L21)

`isOssConfigUsable` 要求 `enabled` 且 endpoint/region/bucket/凭据齐全；`createOssClient` 用 `ali-oss` 构造启用 `secure` 的客户端，配置不全时返回 `null`。`ossObjectKey` 把桶命名空间 `pathPrefix` 与业务键拼接。这意味着同一套代码既能连真实测试桶，也能通过 `pathPrefix` 在共享桶里隔离命名空间。

Sources: [oss-config-service.ts](backend/src/services/oss-config-service.ts#L29-L40)

## 上传链路

统一入口是 `upload-asset.ts` 的 `persistMultipartUpload`。它按顺序做：读取 multipart 文件 → 用 `isActiveUpload` 拒绝 HTML/SVG/JS/XML 等主动内容 → 校验允许的 MIME → `imageOnly` 时限制为 JPG/PNG/WebP → `mediaOnly` 时按魔数校验（JPEG `FF D8 FF`、PNG 8 字节头、WebP `RIFF...WEBP`、视频 `ftyp`）。

Sources: [upload-asset.ts](backend/src/lib/upload-asset.ts#L30-L70), [public-upload-policy.ts](backend/src/lib/public-upload-policy.ts#L14-L24)

当传入 `mediaDescriptor` 时（正式媒体链路），函数调用 `persistOssAsset` 直接写 OSS：生成 `{uuid}-{filename}` 后缀键、私有对象附加 `x-oss-object-acl: private`、统一带 `x-oss-forbid-overwrite: true` 防覆盖，写入成功后再落库 `FileAsset`。若数据库写入失败，则删除刚上传的对象；若删除也失败，抛出携带对象 key 的 `AggregateError` 以便人工清理。私有资产的 `url` 被置空，公共资产才生成基于 `mediaBaseUrl` 的 URL。

Sources: [upload-asset.ts](backend/src/lib/upload-asset.ts#L72-L98), [media-asset-service.ts](backend/src/services/media-asset-service.ts#L477-L521)

未带描述符的旧链路是本地落盘 + 可选 OSS 镜像：公共路径且 OSS 可用时才上传并置 `synced`，否则保留本地文件并置 `pending`。`isPublicUploadPath` 会拦截 `supplier-settlement-*`、`supplier-recovery-*`、`mall-consignment-*`、`mall-transfer-*` 等财务目录，确保它们永远不会被当作公共媒体。

Sources: [upload-asset.ts](backend/src/lib/upload-asset.ts#L100-L140), [public-upload-policy.ts](backend/src/lib/public-upload-policy.ts#L1-L7)

```mermaid
flowchart TD
  A[multipart 文件] --> B{主动内容?}
  B -->|是| R1[400 拒绝]
  B -->|否| C{MIME/魔数校验}
  C -->|失败| R2[400 拒绝]
  C -->|通过| D{有 mediaDescriptor?}
  D -->|是| E[persistOssAsset 写 OSS]
  E --> F{数据库写入}
  F -->|失败| G[删除对象 / 记录 key]
  F -->|成功| H[返回 assetId]
  D -->|否| I[本地落盘 + 可选 OSS 镜像]
```

## 草稿上传会话与晋升事务

对于"实体还没有 ID"的场景（社区发帖、评价、托管旧车申请），前端先创建上传会话（`POST /v1/media-upload-sessions`），带 `domain`、`purpose`、`visibility` 和 TTL。路由层用三张名单做准入：私有直连域（`users`/`finance`/`payments`/`fulfillment`/`contracts` 等）必须走具体业务接口创建，客户草稿域仅限 `community`/`ratings`/`hosting`，管理端草稿域为 `vehicle-models`/`campsites`/`tours`/`stores`/`content-pages`/`help`/`rental-rules`。同一账号最多 20 个活跃会话，每个会话最多 9 个资产、总量 100MB。

Sources: [media-upload-sessions.ts](backend/src/routes/v1/media-upload-sessions.ts#L16-L92)

草稿资产写入 `draft-{sessionId}` 目录。业务保存时调用 `promoteDraftAssets`（别名 `bindDraftAssets` / `bindMediaUploadSession`）把草稿键晋升为稳定键。晋升流程分三段：先在事务内用 `SELECT ... FOR UPDATE` 锁定会话行、校验状态与归属、置为 `promoting` 认领；再在事务外逐个执行 OSS `move`；最后在事务内把 `FileAsset.objectKey/path/url` 改写为稳定键、创建 `FileAssetReference`、把会话置为 `bound`。

Sources: [media-asset-service.ts](backend/src/services/media-asset-service.ts#L249-L334)

稳定性由 `getStableObjectKey` 保证：它剥离草稿前缀 `{visibility}/draft/{sessionId}/`，并把源对象叶子名（含 `{uuid}` 前缀）带入稳定键，避免两个同名 `photo.jpg` 晋升后互相覆盖。整个晋升是"先认领后迁移"，任意环节失败都会逆序回滚已移动对象并把会话恢复为 `draft`，回滚失败则抛可重试的 `AggregateError`。

Sources: [media-asset-service.ts](backend/src/services/media-asset-service.ts#L192-L211), [media-asset-service.ts](backend/src/services/media-asset-service.ts#L335-L360)

```mermaid
sequenceDiagram
  participant C as 客户端
  participant R as 业务路由
  participant DB as PostgreSQL
  participant OSS as OSS
  C->>R: 保存实体 + sessionId + assetIds
  R->>DB: 事务1 认领会话 → promoting
  R->>OSS: move 各草稿对象 → 稳定键
  R->>DB: 事务2 改写对象键 + 建引用 + bound
  alt 失败
    R->>OSS: 逆序 move 回滚
    R->>DB: 会话恢复 draft
  end
```

## 持久化晋升队列（MediaPromotionJob）

对于跨事务边界的场景（托管旧车申请、社区草稿发布），纯粹的"事务内晋升"不够——进程崩溃会丢失迁移意图。`media-promotion-service.ts` 因此引入持久化 outbox：`enqueueMediaPromotionJob` 在同一数据库事务内创建业务记录、占用上传会话、写入 `MediaPromotionJob`（含完整 `plan`），OSS `move` 留给 worker 在事务外执行。

Sources: [media-promotion-service.ts](backend/src/services/media-promotion-service.ts#L124-L178)

幂等性是这套机制的灵魂。`operationKey` 唯一，重复入队会比对 `ownerType`、`ownerId`、`actorId`、`requestHash` 和会话/资产计划，任一不符即拒绝；完全一致则返回既有 job。worker 侧 `processMediaPromotionJob` 用 `leaseToken` + `leaseUntil` 租约认领：`updateMany` 只在 `pending`（到期）或 `processing`（租约过期）时抢占，成功者拿到租约 token；finalize 事务再次校验 token 未失效才落地稳定键、引用、会话状态与业务 `mediaStatus`。失败按 `attempts` 指数退避重试，8 次后置 `failed` 并把托管/社区业务的 `mediaStatus` 从 `pending` 改为 `failed`。

Sources: [media-promotion-service.ts](backend/src/services/media-promotion-service.ts#L202-L260), [media-promotion-service.ts](backend/src/services/media-promotion-service.ts#L180-L200)

`media-promotion-worker.ts` 与 `media-upload-session-worker.ts` 是常驻进程钩子：前者每 15 秒跑一轮 `runMediaPromotionCycle`（默认每次取 5 个 job），后者每 60 秒跑一轮过期会话清理，均用 `busy` 标志防重入、`timer.unref()` 避免阻塞退出、并在 Fastify `onClose` 清理定时器。`createOssMoveJournal` 则为同进程内的多次移动提供逆序补偿日志。

Sources: [media-promotion-worker.ts](backend/src/services/media-promotion-worker.ts#L10-L31), [media-upload-session-worker.ts](backend/src/services/media-upload-session-worker.ts#L18-L35), [media-asset-service.ts](backend/src/services/media-asset-service.ts#L18-L42)

## OSS 移动的幂等与补偿

`moveOssObject` 处理 OSS 网络响应丢失这一经典难点。PUT 响应丢失时，它读目标并逐字节比对源内容：一致则视为成功，不一致则清理目标并抛错；源 DELETE 响应丢失时，用 GET 探针确认对象是否已消失（`NoSuchKey`/404 视为已删）。源本身缺失时，探测目标存在即视为移动已完成，可安全重试。所有判定都以"内容或 404"为证据，而非盲目重试，从而保证移动操作幂等且不丢对象。

Sources: [media-asset-service.ts](backend/src/services/media-asset-service.ts#L100-L159)

`createOssAssetMover` 从运行时配置构造 `move`/`delete`，配置不可用时抛 503 `MediaUploadSessionError`。私有对象在移动时通过 `x-oss-object-acl: private` 保持私有 ACL，公共对象则不加该头。

Sources: [media-asset-service.ts](backend/src/services/media-asset-service.ts#L368-L376)

## 私有媒体读取与鉴权

私有媒体绝不返回永久公开 URL，读取统一走 `GET /v1/media-assets/:id/content`。路由先加载 `FileAsset` 及其引用与会话，交给 `authorizePrivateMediaAssetRead` 做授权。该函数对每条私有引用独立判定访问：护照/证件核对 `users` 引用字段与账号实值、订单异常核对 `order_incident_report`、车辆运营核对 `vehicle_operation_record`、售后结算核对三种 ledger、托管核对 `hosting_owner_car_application`、履约核对 `fulfillment_task`、联系人驾照核对 `contact`。每条路径都同时满足"字段实值包含该 assetId"与"`matchesMediaObjectKey` 精确键匹配"，并对管理端追加 `ensureAdminActionPermission` + `ensureAdminStoreScope` 数据范围校验。任何单条引用鉴权失败不会阻断其它有效引用授权。

Sources: [media-assets.ts](backend/src/routes/v1/media-assets.ts#L110-L259)

授权通过后，路由校验资产已进入 OSS、构造客户端、用 `readOssAssetContent` 读出字节流，并统一设置响应头 `Content-Type`、`Content-Length`、`Cache-Control: private, no-store`、`X-Content-Type-Options: nosniff`。另有 `GET /v1/payments/transfer-proof-assets/:id/content` 专用路由，要求 `payment.review` 权限、按对象键正则解析订单、核对 `transferProof.assetIds` 绑定后才返回内容。

Sources: [media-assets.ts](backend/src/routes/v1/media-assets.ts#L262-L305), [media-asset-service.ts](backend/src/services/media-asset-service.ts#L523-L527)

```mermaid
flowchart TD
  A[GET /v1/media-assets/:id/content] --> B[加载 FileAsset + references]
  B --> C[authorizePrivateMediaAssetRead]
  C --> D{逐条私有引用判定}
  D -->|字段实值含 assetId 且 exact key 匹配| E{管理端?}
  E -->|否 且 是本人| G[授权]
  E -->|是| F[权限 + 数据范围校验]
  F --> G
  D -->|全部失败| X[403]
  G --> H[读 OSS 字节流 私有缓存头]
```

## 媒体资源中心管理

PC 管理端的媒体中心由 `admin-media-library.ts` 暴露接口，全部要求 `content.page_decoration.manage` 权限。核心能力包括：文件夹的增查、资产分页查询（支持 `domain`/`entityId`/`purpose`/`visibility`/`keyword` 筛选并按 `objectKey` 前缀构造可见性范围）、目录浏览（按 `relativePath` 聚合子文件夹与面包屑）、OSS 对象枚举、连接测试、本地资产 OSS 同步、引用详情查询、过期草稿清理的 dry-run 与执行及其审计。

Sources: [admin-media-library.ts](backend/src/routes/admin-media-library.ts#L30-L160)

私有媒体在这里有独立的权限边界：只有平台管理员（`pc_admin` 角色）可查看/枚举/修改/同步私有资产，非平台管理员查询私有可见性或非公共域会被 403 拒绝。`buildMediaLibraryAssetVisibilityScope` 为非平台角色强制加 `objectKey startsWith {prefix}/public/` 范围；`normalizeOssListPrefix` 要求空前缀默认只列 `public/`，枚举私有需 `allowPrivate` 且前缀必须是合法的 `private/{合法域}`。

Sources: [media-library-service.ts](backend/src/services/media-library-service.ts#L27-L64), [media-library-security.test.ts](backend/tests/media-library-security.test.ts#L5-L39)

删除遵循"锁定 + 引用保护 + 先存储后数据库"：`deleteAssetAndStorage` 在事务内 `FOR UPDATE` 锁定资产行，`assertAssetDeletable` 先查 `FileAssetReference` 再回退到结构化财务字段扫描（`supplierSettlement`、`transferProof`、`commissionSettlementBatch` 等多张表的 `assetIds`/`attachments` 集合），被引用则拒绝删除。

Sources: [media-library-service.ts](backend/src/services/media-library-service.ts#L117-L152)

`syncAssetToOss` 只允许公共媒体同步：若 `objectKey` 不在 `public/` 命名空间、或 `kind` 不在公共同步种类白名单，直接拒绝，避免把私有媒体意外镜像成公开对象。

Sources: [media-library-service.ts](backend/src/services/media-library-service.ts#L74-L88)

| 接口 | 方法 | 权限要点 |
| --- | --- | --- |
| `/v1/media-library/assets` | GET | `content.page_decoration.manage`；私有可见性限 `pc_admin` |
| `/v1/media-library/assets/upload` | POST | 强制 OSS 描述符，`media-library` 域公共用途 |
| `/v1/media-library/oss/objects` | GET | `allowPrivate` 仅 `pc_admin` |
| `/v1/media-library/oss/test-connection` | POST | 用当前配置做一次 `list` |
| `/v1/media-library/cleanup` | POST | 非 dry-run 仅 `pc_admin`，写审计 |
| `/v1/media-library/assets/:id` | DELETE | 引用保护（含结构化财务字段） |

## 过期清理与一致性补偿

`cleanupExpiredMediaUploadSessions` 清理过期的 `draft`/`promoting` 会话：对每个会话加行锁、读取其资产、跳过已有引用的资产、删除 OSS 对象（草稿键与晋升中的稳定键都算）与数据库记录，全部成功且无被引用资产时才把会话置 `expired`。`promoting` 会话只有在超过 15 分钟晋升租约、且没有活跃的 `MediaPromotionJob` 引用它时才允许清理，避免与进行中的晋升竞态。失败项进入 `failed` 列表标记 `retryable`，留待下轮重试。

Sources: [media-asset-service.ts](backend/src/services/media-asset-service.ts#L387-L453)

在验收报告中，媒体子系统的真实 OSS 证据已确认用户证件与转账凭证业务目录的私有上传、鉴权读取、跨账号拒绝、OSS endpoint 匿名拒绝、ACL `private` 与对象清理均通过。但仍存在一项外部阻断：CDN `https://media.daodaorv.com` 对刚创建的私有对象仍返回匿名 `200` 且字节与 SHA-256 一致，属 CDN/源站访问控制问题，需运维修复后复测，因此本批**不能**标记为生产级私有媒体隔离完成。

Sources: [OSS-MEDIA-ACCEPTANCE-2026-10-09.md](docs/modules/media/OSS-MEDIA-ACCEPTANCE-2026-10-09.md#L6-L20), [OSS-MEDIA-ACCEPTANCE-2026-10-09.md](docs/modules/media/OSS-MEDIA-ACCEPTANCE-2026-10-09.md#L62-L82)

## 前端契约

四端都不再拼 URL，而是保存 `assetId`。PC 管理端的 `api/media-library.ts` 定义了 `MediaAsset`、`MediaAssetReference`、`MediaAssetFilters` 等类型与全套接口方法（列表、目录、上传、OSS 对象、连接测试、同步、清理、审计、删除），媒体中心页面 `MediaLibraryPage.vue` 据此渲染筛选、目录、引用、清理与审计视图。

Sources: [media-library.ts](admin-console/src/api/media-library.ts#L1-L31), [MediaLibraryPage.vue](admin-console/src/modules/media/MediaLibraryPage.vue#L1-L54)

小程序端 `api/upload.ts` 区分公共与私有上传：`uploadAvatarImage` 返回 `assetId`（头像走公共 `users/{userId}/avatar`），`uploadDriverLicenseImage`/`uploadIdentityDocument`/`uploadBusinessLicenseImage` 走 `uploadPrivateAsset` 只返回 `assetId`。读取私有媒体用 `private-media.ts` 的 `downloadPrivateAsset`：通过 `uni.downloadFile` 携带 `Authorization: Bearer` 访问 `/v1/media-assets/{assetId}/content`，得到本地临时路径用于预览。

Sources: [upload.ts](miniprogram/api/upload.ts#L59-L82), [private-media.ts](miniprogram/utils/private-media.ts#L1-L22)

## 生成类媒体

海报、小程序码等运行时生成文件不属于用户上传媒体，在验收矩阵中被单列为"生成类媒体"，要求采用临时前缀与过期清理策略，不与业务实体媒体混存。实现上 `writeGeneratedPng` 把生成文件写到 `generated/` 目录并返回 `PUBLIC_BASE_URL/uploads/generated/...`，`/v1/share/poster` 组合小程序码与海报两张 PNG 返回 `posterUrl`/`miniProgramCodeUrl`。

Sources: [share.ts](backend/src/routes/v1/share.ts#L199-L204), [share.ts](backend/src/routes/v1/share.ts#L647-L674), [OSS-MEDIA-INVENTORY.md](docs/modules/media/OSS-MEDIA-INVENTORY.md#L78-L80)

## 运维与验收边界

媒体子系统已按代码与自动化收口的范围包括：基础能力（域/用途/键、MIME 与魔数、补偿、私有读取与引用安全）、公共内容域（车辆、车型、营地、旅游、门店、社区、评价、内容装修、帮助/规则）、私有业务域（证件、财务、履约、工单、验收、静态停放、售后、商城、合同）、四端契约（`assetId`/`assetIds`）与运维治理（筛选、引用查询、删除保护、清理 dry-run 与审计）。持久化 promotion 隔离契约 15/15、媒体服务单元 24/24、promotion 单元 6/6 通过。

Sources: [OSS-MEDIA-ACCEPTANCE-2026-10-09.md](docs/modules/media/OSS-MEDIA-ACCEPTANCE-2026-10-09.md#L22-L56)

尚未完成的边界必须在文档中如实标注：CDN/源站访问控制需外部修复后复测（私有对象匿名 `200`）；媒体 reconciliation 的人工重放、死信处理与运营查询界面尚未交付（当前由后台 worker 重试）；HBuilderX、微信开发者工具、真机、微信/支付宝生产支付、君子签生产回调与生产数据库迁移均未验收。回滚方面，应用代码可按媒体服务、路由、测试与文档批次回退，补偿失败时保留可重试错误、不自动删除历史资源；CDN/源站配置与生产凭据必须由有权限的运维人员独立变更。

Sources: [OSS-MEDIA-ACCEPTANCE-2026-10-09.md](docs/modules/media/OSS-MEDIA-ACCEPTANCE-2026-10-09.md#L62-L82)

下一步建议阅读：媒体写入与业务实体引用的具体落地见 [电子合同与电子签](18-dian-zi-he-tong-yu-dian-zi-qian) 与 [房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou)；私有凭证的读取鉴权与 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)、[统一接待与咨询会话](14-tong-jie-dai-yu-zi-xun-hui-hua) 紧密相关；存储层的路由组织与契约治理参见 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian)。