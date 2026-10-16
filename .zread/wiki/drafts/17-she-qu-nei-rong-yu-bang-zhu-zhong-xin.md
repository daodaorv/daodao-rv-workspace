本页描述“社区、内容与帮助中心”三个相互独立又共享富文本与媒体能力的领域：社区负责用户生成内容与运营治理，内容装修负责小程序页面的可配置展示，帮助中心负责知识库与用户反馈闭环。三者都以 JSONB `RichContentDocument` 作为正文契约，并以管理员审计日志保留关键操作痕迹。

## 领域边界与数据模型

社区、内容装修、帮助中心在数据层是三条独立主线。社区主数据包括 `CommunityPost`、`CommunityComment`、`CommunityReport`、`CommunityTopic`、`CommunityRecommendation`、`CommunityPostLike` 和 `CommunityPostFavorite`；帖子正文是 `richContent`，评论仍使用纯文本 `content`。内容装修使用 `ContentPage`、`ContentPageBlock`、`ContentPageVersion`、`ContentPagePublication` 完成页面、区块、草稿版本与发布快照。帮助中心则以 `HelpCategory`、`HelpArticle`、`UserFeedbackTicket` 承载分类、文章和客服工单。

```mermaid
erDiagram
    ACCOUNT ||--o{ COMMUNITY_POST : authors
    COMMUNITY_POST ||--o{ COMMUNITY_COMMENT : has
    COMMUNITY_POST ||--o{ COMMUNITY_POST_LIKE : gets
    COMMUNITY_POST ||--o{ COMMUNITY_POST_FAVORITE : gets
    COMMUNITY_POST ||--o{ COMMUNITY_REPORT : targeted
    COMMUNITY_RECOMMENDATION }o--|| COMMUNITY_POST : recommends
    CONTENT_PAGE ||--o{ CONTENT_PAGE_BLOCK : contains
    CONTENT_PAGE ||--o{ CONTENT_PAGE_VERSION : versions
    CONTENT_PAGE ||--o{ CONTENT_PAGE_PUBLICATION : publishes
    HELP_CATEGORY ||--o{ HELP_ARTICLE : classifies
    ACCOUNT ||--o{ USER_FEEDBACK_TICKET : submits
```

社区推荐的 `slot` 当前固定使用 `community_featured`，推荐是否生效取决于 `active`、`startsAt`、`endsAt` 与当前时间，公共精选列表会实时按该条件筛选。监管状态同样落在模型上：帖子有 `PENDING/PUBLISHED/REJECTED`，评论有 `PUBLISHED/HIDDEN`，举报有 `pending/handled/rejected`。

Sources: [schema.prisma](backend/prisma/schema.prisma#L3375-L3530), [schema.prisma](backend/prisma/schema.prisma#L3212-L3277), [community.ts](backend/src/routes/v1/community.ts#L15-L17), [admin-community.ts](backend/src/routes/admin-community.ts#L8-L11)

## 社区发布、互动与运营链路

小程序用户创建帖子时，帖子先进入 `PENDING`，必须携带符合 `daodaorv.rich-content` 的结构化正文；若使用图片，`imageAssetIds` 与 `images` 必须等长，系统会校验上传者、OSS 对象和数量。带 `uploadSessionId` 的发布使用 `pg_advisory_xact_lock` 与 `mediaPromotionJob.operationKey` 做幂等控制，媒体从会话晋升为公开资产后帖子才会进入可审核状态。

```mermaid
flowchart LR
    U[用户] -->|上传媒体| OSS[(OSS)]
    U -->|创建帖子| P[PENDING + richContent]
    P -->|media promotion| R[READY]
    R -->|Admin review| A[PUBLISHED]
    A -->|public list/detail| MP[小程序]
    R -->|Admin review| RJ[REJECTED]
```

审核通过后，帖子进入公开列表；未登录用户只看到已发布内容，作者或管理员可以查看自己的待审/驳回内容。计数器的刷新不是事务内的强一致聚合，而是在点赞、取消点赞、收藏、评论后重新统计 `likeCount`、`favoriteCount`、`commentCount`。评论支持一级评论和回复，回复必须先验证父评论属于当前帖子且为已发布状态；举报会做同一用户对同一目标 `pending` 已存在去重。

Sources: [community.ts](backend/src/routes/v1/community.ts#L37-L53), [community.ts](backend/src/routes/v1/community.ts#L440-L510), [community.ts](backend/src/routes/v1/community.ts#L616-L683), [community.ts](backend/src/routes/v1/community.ts#L685-L734)

管理端与用户端共享同一个接口前缀，但由独立的 `registerAdminCommunityRoutes` 提供管理能力。帖子管理支持列表、详情、审核与精选，评论管理支持隐藏/恢复，举报管理支持解决、驳回、隐藏评论、下架帖子，并额外维护话题和推荐位。所有审核与运营动作都会写入 `CommunityReport.handledAction`、`reviewedAt`、`reviewedById` 等字段，并同步写管理员审计日志。

Sources: [admin-community.ts](backend/src/routes/admin-community.ts#L636-L660), [admin-community.ts](backend/src/routes/admin-community.ts#L732-L797), [admin-community.ts](backend/src/routes/admin-community.ts#L941-L1012), [admin-community.ts](backend/src/routes/admin-community.ts#L1185-L1449)

| 能力 | 用户端 | 管理端 | 关键约束 |
| --- | --- | --- | --- |
| 帖子 | 发布、列表、详情、点赞、收藏 | 列表、详情、审核、精选 | 审核后公开，推荐位可设置有效时间 |
| 评论 | 评论、回复 | 隐藏、恢复 | 纯文本 `content`，回复必须归属同一帖子 |
| 举报 | 提交举报 | 处理、下架、隐藏 | 同一 pending 举报去重 |
| 运营位 | 查看精选 | 主题、推荐位管理 | `community_featured` 实时筛选 |
| 媒体 | 上传并引用 | 查看资产状态 | 必须引用已上传的 OSS 资产 |

Sources: [community.ts](backend/src/routes/v1/community.ts#L197-L218), [community.ts](backend/src/routes/v1/community.ts#L360-L412), [schema.prisma](backend/prisma/schema.prisma#L3414-L3476)

## 内容装修页面与版本生命周期

内容装修已经收敛为“统一内容页面”模型，不再提供历史 Banner/公告独立接口。当前托管页面包括 `home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center`，每页由最多 30 个区块组成。后端允许 11 种区块类型：`banner`、`notice`、`visual_hero`、`feature_card`、`empty_state`、`poster_template`、`vehicle_recommendation`、`activity_entry`、`campsite_recommendation`、`article_list`、`customer_service`。页面状态为 `draft/published/offline/archived`。

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> published: publish snapshot
    published --> published: rollback to older version
    published --> offline: offline
    published --> archived: archive
    archived --> [*]
```

保存草稿会先替换区块，再重置页面状态为 `draft`。发布会在同一事务内归档上一发布版本、写入新 `ContentPageVersion`、更新页面 `publishedVersionNo`、刷新 `ContentPagePublication`。公开读取只读已发布版本快照；状态为 `offline` 或 `archived` 的页面返回 404。草稿若尚未发布，现状也存在公开返回 `status=draft` 的快照路径，这是项目已记录的审计事实，而非推荐上线依赖。

Sources: [admin-content.ts](backend/src/routes/admin-content.ts#L11-L24), [admin-content.ts](backend/src/routes/admin-content.ts#L666-L732), [admin-content.ts](backend/src/routes/admin-content.ts#L766-L799), [CHANGELOG.md](docs/modules/content/CHANGELOG.md#L1-L20)

内容发布前会执行区块校验：至少需要一个启用区块；跳转只接受 `/`、`https://`、`http://`、`miniapp://`；非 `/static/` 图片必须携带 `assetId`；`banner`、`visual_hero`、`feature_card`、`empty_state`、`poster_template` 必须有图片。保存草稿时，区块 `config` 中无效的影子键 `config.enabled` 会被删除，外层 `enabled` 是唯一启停事实。内容媒体上传按 `pageKey+turpose` 写入 OSS，管理端上传、草稿、发布、回滚、下线、归档都留有 `content.*` 审计日志。

Sources: [admin-content.ts](backend/src/routes/admin-content.ts#L421-L433), [admin-content.ts](backend/src/routes/admin-content.ts#L464-L520), [admin-content.ts](backend/src/routes/admin-content.ts#L802-L821), [admin-content.ts](backend/src/routes/admin-content.ts#L943-L1045)

| 操作 | 接口 | 行为 |
| --- | --- | --- |
| 上传资产 | `POST /v1/content/assets/upload` | 校验 `content.page_decoration.manage`，写 OSS public 对象 |
| 保存草稿 | `PUT /v1/content/pages/:key/draft` | 替换区块、重置页面为 `draft` |
| 发布 | `POST /v1/content/pages/:key/publish` | 创建不可变版本快照并更新发布记录 |
| 回滚 | `POST /v1/content/pages/:key/rollback` | 从历史版本恢复并生成新发布版本 |
| 下线/归档 | `POST /v1/content/pages/:key/offline` | 关闭公开读取，保留历史 |
| 公开读取 | `GET /v1/content/pages/:key` | 只返回已发布快照 |

Sources: [admin-content.ts](backend/src/routes/admin-content.ts#L802-L1045), [content.ts](backend/src/routes/v1/content.ts#L5-L20)

## 帮助中心与客服工单

帮助中心包含分类、文章与反馈工单三类资源。公开 API 在首次被访问时会用内置默认分类和文章做兜底初始化；正式列表查询只返回 `status=published` 且分类 `active=true` 的文章，分类详情附带文章数，热门文章、搜索、文章详情、反馈提交和“有用”计数都集中在 `v1/help` 下。文章正文同样使用 `RichContentDocument`，帮助文章媒体上传绑定具体文章 `id`，避免未创建实体前的孤儿资产。

Sources: [help.ts](backend/src/routes/v1/help.ts#L6-L80), [help.ts](backend/src/routes/v1/help.ts#L151-L176), [help.ts](backend/src/routes/v1/help.ts#L178-L360), [admin-help.ts](backend/src/routes/admin-help.ts#L397-L414)

管理端覆盖分类、文章和工单。分类维护名称、图标、排序、启停；文章创建/编辑必须绑定已有分类，正文使用共享富文本编辑器提交 JSON；工单从用户反馈 `pending` 状态进入处理流程，支持优先级、指派人、标签、关联订单/车辆/售后、快捷回复和 `resolved/closed` 终结状态。工单响应记录了 4 小时首响 SLA 与逾期标记，处理记录读取 `AdminAuditLog` 中 `content.customer_service.*` 动作，因此“用户反馈到客服处理”可以被审计还原。

Sources: [admin-help.ts](backend/src/routes/admin-help.ts#L11-L85), [admin-help.ts](backend/src/routes/admin-help.ts#L151-L172), [admin-help.ts](backend/src/routes/admin-help.ts#L240-L361), [admin-help.ts](backend/src/routes/admin-help.ts#L396-L439)

```mermaid
flowchart LR
    A[小程序用户] -->|GET categories/articles/search| B[HelpArticle]
    A -->|POST feedback| C[UserFeedbackTicket]
    C --> D[Admin 工单处理]
    D --> E[assign / status / SLA]
    E --> F[AdminAuditLog records]
```

| 层面 | 社区 | 内容装修 | 帮助中心 |
| --- | --- | --- | --- |
| 正文契约 | 帖子 `richContent` JSONB | 区块 `config` JSONB | 文章 `richContent` JSONB |
| 用户内容 | 帖子、评论、举报 | 不直接产生 | 反馈工单 |
| 运营治理 | 审核、精选、话题、推荐 | 页面状态与版本管理 | 文章启停、工单处理 |
| 媒体方式 | OSS descriptor + `FileAssetReference` | OSS pageKey 资产 | 文章实体上传 |

Sources: [schema.prisma](backend/prisma/schema.prisma#L3375-L3508), [rich-content.ts](backend/src/lib/rich-content.ts#L1-L47), [CHANGELOG.md](docs/modules/community/CHANGELOG.md#L1-L80)

## 统一富文本与验证契约

`RichContentDocument` 是这四个领域的正文单一事实源，结构为 `schema`、`version`、`nodes`、`assets`。节点只允许 `text`、`paragraph`、`heading`、`blockquote`、`list`、`image`、`video`；图片和视频节点必须引用 `assets` 中已声明的 `assetId`，封面同理。后端在写入入口严格 `safeParse`，在响应出口用 `normalizeRichContent` 兜底，避免坏 JSON 破坏公开接口。

Sources: [rich-content.ts](backend/src/lib/rich-content.ts#L3-L35), [rich-content.ts](backend/src/lib/rich-content.ts#L37-L47), [community.ts](backend/src/routes/v1/community.ts#L1-L52)

## 测试与维护边界

社区、内容、帮助中心分别有后端契约测试与管理端页面测试，代码仓中可验证的测试文件包括 `backend/tests/community.contract.test.ts`、`backend/tests/admin-community.contract.test.ts`、`backend/tests/admin-content-operations.contract.test.ts`、`backend/tests/admin-help.contract.test.ts`，以及管理端 `admin-console/tests/community-posts-page-flow.spec.ts`、`admin-console/tests/community-reports-page-flow.spec.ts`、`admin-console/tests/content.api.spec.ts`、`admin-console/tests/help.api.spec.ts`。它们验证接口、字段和页面流转；媒体契约测试还要求使用 `*_test` 隔离库与可用 OSS，不能把静态核对等同于生产验收。

Sources: [community.api.spec.ts](admin-console/tests/community.api.spec.ts), [community-posts-page-flow.spec.ts](admin-console/tests/community-posts-page-flow.spec.ts), [admin-help.contract.test.ts](backend/tests/admin-help.contract.test.ts), [admin-content-operations.contract.test.ts](backend/tests/admin-content-operations.contract.test.ts)

下一步可按目录顺序继续理解运营治理的通用机制，建议先读 [账号权限、审计与安全基线](23-zhang-hao-quan-xian-shen-ji-yu-an-quan-ji-xian)，再读 [媒体资源与 OSS 闭环](22-mei-ti-zi-yuan-yu-oss-bi-huan) 与 [统一接待与客户服务](20-tong-jie-dai-yu-ke-hu-fu-wu)；前者解释本文频繁出现的审计日志与权限动作，后者覆盖客服工单与外部接待入口的衔接。