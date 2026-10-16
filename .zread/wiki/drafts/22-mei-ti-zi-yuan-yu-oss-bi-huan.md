本页描述媒体资源在四端中的统一闭环：上传校验、草稿暂存、业务实体绑定、稳定 OSS key 生成、公开 CDN/私有鉴权读取、媒体中心治理以及过期清理。页面不覆盖前端 `static` 发布资源、历史 URL 迁移和旧文件兼容，只描述当前代码可验证的新业务媒体链路。

## 闭环的第一性边界

媒体闭环首先要区分“物理文件”和“业务引用”：OSS 对象是物理存储，业务页面和业务记录只应引用 `FileAsset` 或通过 `FileAssetReference` 关联，而不是把任意用户 URL 写进业务字段。当前改造明确规定旧本地文件、旧 OSS 对象和旧 URL 不迁移、不兼容、不双写，只保证新上传链路遵循统一规则。

```mermaid
flowchart LR
    A[上传入口] --> B[类型/魔数/配额校验]
    B --> C[(OSS draft / 私有直接目录)]
    C --> D[业务保存与绑定]
    D --> E[稳定 OSS key]
    E --> F[FileAssetReference]
    E --> G[公开媒体: mediaBaseUrl + key]
    E --> H[私有媒体: 鉴权流式读取]
    G --> I[客户端图片/视频渲染]
    H --> I
    E --> J[媒体中心审计/清理/删除]
    J --> K[引用保护/对象删除]
```

该边界由 `OSS-MEDIA-INVENTORY.md` 的盘点矩阵和代码入口共同支撑：业务入口统一记录“业务域、主体、用途、可见性”，并禁止客户端直接声明业务绑定。来源可回溯到 [OSS-MEDIA-INVENTORY.md](docs/modules/media/OSS-MEDIA-INVENTORY.md#L56-L78) 与 [media-upload-sessions.ts](backend/src/routes/v1/media-upload-sessions.ts#L32-L64)。

## 核心模型：物理资产与业务引用分离

闭环的数据基础是四张表：`FileAsset` 保存 OSS 元数据、`FileAssetReference` 保存业务引用、`MediaUploadSession` 保存草稿会话、`MediaPromotionJob` 保存异步晋升任务。`FileAsset.url` 仍是展示字段，但业务字段不再作为唯一关联主键；核心关联由引用表或资产 ID 字段承载。

| 模型 | 职责 | 关键字段 |
| --- | --- | --- |
| `FileAsset` | OSS/local 物理对象元数据 | `objectKey`、`storageProvider`、`mirrorStatus`、`uploadSessionId` |
| `FileAssetReference` | 业务实体到资产的一对多/多对多绑定 | `ownerType`、`ownerId`、`field`、`purpose`、`sort`、`visibility` |
| `MediaUploadSession` | 草稿上传的域、用途、可见性、归属和过期 | `domain`、`purpose`、`visibility`、`createdBy`、`status`、`expiresAt` |
| `MediaPromotionJob` | 异步媒体晋升的幂等计划与重试状态 | `operationKey`、`plan`、`status`、`attempts`、`leaseUntil` |

`FileAssetReference` 的唯一键约束把“同一个资产、同一业务、同一字段、同一用途”限定为单一绑定，排序字段用于维护相册顺序。急停或回收时，删除必须先检查引用，避免业务页面出现悬空播放地址。以上结构可在 [schema.prisma](backend/prisma/schema.prisma#L3038-L3107) 与 [schema.prisma](backend/prisma/schema.prisma#L1332-L1352) 中直接验证。

## 稳定 key 契约

媒体 key 采用固定分段结构，核心公式为：

```text
[pathPrefix]/[visibility]/[domain]/[entityId]/[purpose]/[normalized-filename]
```

草稿阶段没有实体 ID 时使用：

```text
[pathPrefix]/[visibility]/draft/[uploadSessionId]/[purpose]/[uuid]-[filename]
```

`buildMediaObjectKey` 会拒绝空段、路径穿越、包含分隔符的标识和业务不支持的目的，并把文件名做统一清洗；`matchesMediaObjectKey` 则在读取前做 exact descriptor 校验，配置桶前缀只允许整段匹配，拒绝子串绕过。`media-key.test.ts` 覆盖了合法 key、非法 key、跨实体、跨用途和嵌套路径拒绝。来源见 [media-key.ts](backend/src/lib/media-key.ts#L19-L56) 与 [media-key.test.ts](backend/tests/media-key.test.ts#L25-L35)。

```mermaid
flowchart TD
    P[pathPrefix, görevision bucket namespace] --> K["visibility / domain / entityId / purpose / filename"]
    K --> A[草稿: 保持 sessionId + uuid filename]
    K --> B[实体: 保持稳定 businessId]
    B --> C[promote 后更新 objectKey/path/url]
    C --> D[读取时 exact key 校验]
```

这段设计把“文件不可变”和“业务 key 可预测”同时落地：草稿阶段对象不暴露实体上下文，业务保存后对象移动到稳定目录，同名文件也不坍缩。实现细节在 [media-asset-service.ts](backend/src/services/media-asset-service.ts#L198-L213) 可见。

## 上传与会话晋升流程

普通业务媒体先创建上传会话，再向该会话上传资产，最后在具体业务保存事务中完成绑定。绑定接口刻意返回 `404`，避免客户端自行伪造 owner 归属；绑定只发生在后端业务逻辑中。

```mermaid
sequenceDiagram
    participant C as 四端客户端
    participant B as Fastify 业务路由
    participant P as Prisma/DB
    participant O as 阿里云 OSS
    C->>B: POST /v1/media-upload-sessions
    B->>P: 创建 draft session
    C->>B: POST /v1/media-upload-sessions/:id/assets
    B->>B: 检查 MIME/魔数/配额/主动内容
    B->>O: PUT draft/{sessionId}/.../{uuid}-file
    B->>P: 创建 FileAsset(uploadSessionId)
    C->>B: POST 具体业务保存接口 + sessionId/assetIds
    B->>P: 行锁后 session -> promoting
    B->>O: move draft key -> stable key
    B->>P: 更新 FileAsset + 写 Reference + session -> bound
```

上传入口对图片、视频和普通附件分开校验：媒体会话只允许 JPG/PNG/WebP 图片及 MP4/MOV 视频，单文件上限 100MB；SVG、HTML、JS、XML 等主动内容在写入前被拒绝。`persistMultipartUpload` 还会对图片/视频魔数做二次比对，防止扩展名伪装。见 [upload-asset.ts](backend/src/lib/upload-asset.ts#L38-L99) 与 [media-upload-sessions.ts](backend/src/routes/v1/media-upload-sessions.ts#L67-L103)。

配额策略同时作用于上传阶段和业务绑定阶段，避免上传成功后保存阶段才发现超限：

| 策略 | 默认值 | 来源行为 |
| --- | --- | --- |
| 单会话资产数 | 9 张 | 车辆/车型 `detail` 放宽到 50 |
| 单会话总大小 | 100MB | 上传和晋升时双重检查 |
| 活跃草稿会话数 | 20 个/用户 | 创建新会话前计数 |
| TTL | 默认 60 分钟 | 允许 5 分钟到 24 小时 |

以上策略集中在 [media-session-quota.ts](backend/src/lib/media-session-quota.ts#L9-L36)，并在 [media-upload-sessions.ts](backend/src/routes/v1/media-upload-sessions.ts#L49-L77) 使用；晋升时再次校验可见于 [media-asset-service.ts](backend/src/services/media-asset-service.ts#L266-L292)。

绑定完成后对象从草稿目录迁移到稳定业务目录，`FileAssetReference.createMany` 与会话 `bound` 状态在同一事务提交。对于社区帖子和托管申请，还有基于 `MediaPromotionJob` 的异步晋升路径，以 `operationKey` 保证同一操作幂等，并支持人工重试；`MediaPromotionWorker` 每 15 秒扫描可执行任务。同步实现见 [media-asset-service.ts](backend/src/services/media-asset-service.ts#L294-L365)，异步实现见 [media-promotion-service.ts](backend/src/services/media-promotion-service.ts#L118-L166) 与 [media-promotion-worker.ts](backend/src/services/media-promotion-worker.ts#L10-L31)。

## 公私有读取与权限闭环

公开媒体直接使用 OSS `mediaBaseUrl` 拼接稳定 key，适合浏览器和 CDN 直接渲染；私有媒体不返回永久公开 URL，所有读取必须走带登录态的鉴权接口。当前小程序私有文件下载统一使用 `GET /v1/media-assets/:id/content`，并把 Bearer token 放入 `uni.downloadFile` 请求头。

| 维度 | 公开媒体 | 私有媒体 |
| --- | --- | --- |
| 展示地址 | `mediaBaseUrl/{objectKey}` | 不暴露永久 OSS URL |
| 读取入口 | 浏览器/CDN 直连 | `/v1/media-assets/:id/content` |
| 鉴权 | 无需登录 | 用户归属、任务指派、PC 权限和门店/城市范围 |
| 缓存 | 可用 OSS/CDN 缓存 | `private, no-store` |
| 内容头 | OSS 自带 MIME | 后端回写 MIME、Content-Length、nosniff |

私有读取先加载资产关联引用，再逐一检查真实业务凭证：用户证件要求 `entityId` 与当前用户一致；履约任务允许任务指派人读取；PC 后台读取需要动作权限并校验门店/城市范围；所有场景都要求 object key 与业务 descriptor 精确匹配。授权失败和 OSS 不存在统一不泄露对象细节。见 [media-assets.ts](backend/src/routes/v1/media-assets.ts#L89-L277) 与 [private-media.ts](miniprogram/utils/private-media.ts#L1-L21)。

私有读取的安全性也有专项测试覆盖：普通 PC 账号不能读取其他用户证件，伪造 ownerId 不能放行，门店运营不能读取其他门店履约媒体。测试证据在 [media-session-security.test.ts](backend/tests/media-session-security.test.ts#L55-L129)。

## 媒体中心与生命周期治理

PC 媒体中心把静态 `FileAsset` 查询、OSS 对象罗列、连接测试、公开同步、草稿清理和已引用资产删除放在同一权限边界下。非平台管理员只能看到 `public/` 前缀的公开媒体，私有媒体元数据、清理执行和清理审计仅平台管理员可见。

```mermaid
flowchart LR
    M[媒体中心] --> A[资产查询/引用详情]
    M --> B[OSS 对象枚举]
    M --> C[test-connection]
    M --> D[公开同步]
    M --> E[cleanup dry-run/执行]
    M --> F[删除保护]
    D --> G[syncAssetToOss]
    E --> H[expired draft worker]
    F --> I[Reference / 结构化金融凭证检查]
```

删除路径通过 `FOR UPDATE` 锁定资产行后检查引用；除了 `FileAssetReference`，还扫描供应商结算、转账凭证、验收纸签等结构化 JSON/JSON 数组字段中的资产 ID，防止“引用表已删但业务字段仍指向对象”。对象删除失败会保持数据库行不变，便于重试。见 [media-library-service.ts](backend/src/services/media-library-service.ts#L102-L178) 与 [admin-media-library.ts](backend/src/routes/admin-media-library.ts#L52-L89)。

过期的 `draft` 和 `promoting` 会话由 60 秒周期 worker 清理。清理前再次行锁并检查引用；`promoting` 会话只有在租约超时且无活跃 promotion job 时才允许回收。失败项留存在返回结果里，下一周期继续重试。见 [media-asset-service.ts](backend/src/services/media-asset-service.ts#L391-L457) 与 [media-upload-session-worker.ts](backend/src/services/media-upload-session-worker.ts#L9-L35)。

## 一致性、幂等与补偿策略

媒体对象不能放进关系型数据库事务里，因此系统用显式补偿和幂等操作补齐边界。`moveOssObject` 处理“PUT 响应丢失”和“DELETE 响应丢失”：目标对象字节与源一致时接受结果，源对象已经 404 时不再重复删除；`createOssMoveJournal` 逆序回滚所有已完成的 move，并避免重复补偿。

| 故障边界 | 当前处理 |
| --- | --- |
| 上传 OSS 成功、数据库创建失败 | 删除刚写入对象；删除失败保留 key 供人工清理 |
| 业务事务失败但对象已 move | 逆序移回草稿 key，重置会话状态 |
| PUT 响应丢失但目标已写入 | 读取目标并与源内容比对后视为成功 |
| DELETE 响应丢失但源已删除 | 404 探针后视为成功；否则清理目标并标记可重试 |
| promotion job 失败 | 每任务最多 8 次指数退避重试，失败后仅允许平台管理员人工重试 |
| 清理与 promotion 并发 | 会话行锁、`promoting` 租约和引用检查共同防重复回收 |

这些行为集中在 [media-asset-service.ts](backend/src/services/media-asset-service.ts#L21-L45)、[media-asset-service.ts](backend/src/services/media-asset-service.ts#L143-L196) 和 [media-promotion-service.ts](backend/src/services/media-promotion-service.ts#L234-L258)。对应自动化覆盖包括“响应丢失后幂等”、“逆序回滚不重复”、“并发 promotion 只执行一次”等场景。

## 运行配置与四端接入

OSS 配置既可以从 `SystemConfig.category='oss'` 读取，也可以回退到环境变量，字段包括 `enabled`、`endpoint`、`region`、`bucket`、`accessKeyId`、`accessKeySecret`、`mediaBaseUrl`、`pathPrefix`。`pathPrefix` 是桶内命名空间，统一作用于对象 key 的拼接和读取时的 exact key 校验。管理后台的“系统设置”已提供媒体访问基址配置项。来源见 [oss-config-service.ts](backend/src/services/oss-config-service.ts#L16-L48)、[admin-media-library.ts](backend/src/routes/admin-media-library.ts#L159-L170) 与 [SystemSettingsPage.vue](admin-console/src/modules/system/pages/SystemSettingsPage.vue#L295)。

服务启动时同时注册媒体上传会话清理 worker 和媒体晋升 worker，保证生产进程内自动治理闭环。当前四端约定为：小程序适合以 upload API 拿 `assetId`，私有文件通过 Bearer 接口下载；PC 媒体中心提供资源库、任务面板、OSS 连接测试和清理入口；移动管理端通过业务接口上传履约/验收/静态停放私有媒体。启动证据见 [index.ts](backend/src/index.ts#L16-L17)。

## 验收状态与下一步

当前代码和自动化测试已经覆盖媒体域策略、稳定 key、事务补偿、上传会话、私有读取、媒体中心删除保护和 quota 边界；专项记录还表明专用 OSS 桶已完成私有 ACL、跨账号拒绝、CDN 内容一致性等真实储存层验证。未完成项集中在浏览器/微信开发者工具/真机回归、生产回调和生产签约后的联动验收，这些更适合放到测试与部署页面继续追踪。

建议进一步阅读 [账号权限、审计与安全基线](23-zhang-hao-quan-xian-shen-ji-yu-an-quan-ji-xian) 以核对媒体鉴权与审计门禁的完整表达，再通过 [测试体系与验收门禁](24-ce-shi-ti-xi-yu-yan-shou-men-jin) 和 [部署、运维与备份恢复](25-bu-shu-yun-wei-yu-bei-fen-hui-fu) 安排真实环境闭环验收。当前页只负责媒体资源链路，不重复展开权限、测试和部署细节。