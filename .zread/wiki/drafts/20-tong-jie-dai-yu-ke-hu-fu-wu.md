统一接待与客户服务域以“渠道进线 → 会话 → 人工接待 → 需求确认/关闭”为主链路，将微信真实消息、商城购车咨询和后台客服工作台汇聚到同一个接待模型。当前能力以 `CustomerIdentity`、`Conversation`、`ConversationMessage`、`Inquiry` 四个核心对象承载，后台通过 `/api/admin/v1/conversations` 读取和操作开放会话，微信通过独立回调写入真实文本消息。本文只描述接待闭环、客服工作台、微信进线/回复、运营提醒与测试边界，不展开订单、支付、履约和商城销售规则。

## 领域模型与关系

统一接待的数据库骨架由 `CustomerIdentity`、`Conversation`、`ConversationMessage` 和 `Inquiry` 构成：每个客户身份以 `(channel, externalId)` 唯一标识，可关联现有 `Account`；会话只有 `open/closed` 两态，可关联租赁订单作为只读上下文；消息方向区分 `inbound/outbound`，发送状态独立记录在 `sendStatus`；一个会话最多一条 `Inquiry`，状态为 `collecting/confirmed/cancelled`，可承载城市、日期、人数、车型偏好等 JSON 明细。`SalesLead` 与 `Inquiry` 形成可选关联和 `VehicleViewingAppointment` 一对多关系，用于商城购车咨询的后续接待跟踪，但不改变订单领域状态机。

```mermaid
erDiagram
    CustomerIdentity ||--o{ Conversation : has
    CustomerIdentity }o--o| Account : links
    Conversation ||--o{ ConversationMessage : contains
    Conversation ||--o| Inquiry : summarizes
    Inquiry |o--o| SalesLead : follows
    SalesLead ||--o{ VehicleViewingAppointment : schedules
    Conversation }o--o| Order : context_only
```

Sources: [schema.prisma](backend/prisma/schema.prisma#L164-L240), [schema.prisma](backend/prisma/schema.prisma#L1816-L1861)

`ConversationMessage.externalMessageId` 是全局唯一键，入站事务把它写成 `channel:channelLocalId`，因此同一个微信 `MsgId` 不能被重复落库；`sendStatus` 只在真实渠道回复时建模，模拟来源不产生渠道发送状态。入站写操作通过 PostgreSQL advisory lock 串行同一渠道客户的处理，先复用开放会话，再新增消息，最后更新 `lastMessageAt`；提交成功后才生成 `ReceptionInboundNotice`，通知失败不滚回客户消息。

Sources: [conversation-inbound.ts](backend/src/services/conversation-inbound.ts#L14-L46), [reception-inbound-notice.ts](backend/src/services/reception-inbound-notice.ts#L1-L11)

## 后端接口边界

统一接待后台接口由 `registerAdminConversationRoutes` 注册，挂载在 `/api/admin` 下，外层统一鉴权与动作权限由 `app.ts` 的 admin plugin 提供。列表支持 `status/channel/keyword/page/pageSize` 筛选，详情返回完整消息时间线，上下文接口只返回客户身份、关联订单与 Inquiry，不把订单模型展开给客服接口。回复、关闭和 Inquiry 更新都写入 `AdminAuditLog`，所有会话端点复用 `content.customer_service.manage` 权限。

```mermaid
flowchart LR
    A[PC 客服] --> B[GET/POST /api/admin/v1/conversations*]
    B --> C{authenticate}
    C -->|非 PC 管理账号| D[401/403]
    C -->|合法 PC 账号| E[Prisma Conversation 查询与写入]
    E --> F[ConversationMessage / Inquiry / AuditLog]
    F --> G[微信真实会话?]
    G -->|是| H[调用微信客服消息接口]
    G -->|否| I[仅写本地消息]
```

Sources: [admin-conversations.ts](backend/src/routes/admin-conversations.ts#L68-L213), [app.ts](backend/src/app.ts#L213-L246), [admin-conversation-permissions.test.ts](backend/tests/admin-conversation-permissions.test.ts#L4-L16)

会话管理接口可以归纳为六类核心操作：列表、详情、上下文、人工回复、关闭、Inquiry 更新。列表按 `lastMessageAt` 倒序并把空值排到尾部，详情按 `createdAt` 正序返回消息；关闭已关闭会话是幂等成功，但关闭后回复一律返回 409；Inquiry 更新通过 `upsert` 实现“一个会话一条需求”，空更新会被拒绝。

| 操作 | 路由 | 行为 |
|---|---|---|
| 列表 | `GET /api/admin/v1/conversations` | 分页、状态/渠道/关键字过滤 |
| 详情 | `GET /api/admin/v1/conversations/:id` | 会话摘要 + 完整消息 |
| 上下文 | `GET /api/admin/v1/conversations/:id/context` | 身份、订单、Inquiry |
| 回复 | `POST /api/admin/v1/conversations/:id/replies` | 写入外发消息并触发渠道发送 |
| 关闭 | `POST /api/admin/v1/conversations/:id/close` | 幂等关闭，禁止后续回复 |
| 需求 | `PATCH /api/admin/v1/conversations/:id/inquiry` | 新建/更新单条 Inquiry |

Sources: [admin-conversations.ts](backend/src/routes/admin-conversations.ts#L8-L99), [admin-conversations.ts](backend/src/routes/admin-conversations.ts#L127-L213)

## 微信接口语义

微信客服探针以 `GET/POST /api/integrations/wechat/customer-message` 为完整回调路径，同时接受带 `/api` 代理去掉前缀后的 `/integrations/wechat/customer-message`。GET 必须通过签名校验后原样回显 `echostr`；POST 只处理 JSON 明文文本消息，校验 `signature/timestamp/nonce` 不大于 5 分钟时间窗口，并保留 `MsgId` 的十进制数字精度。当前不处理 XML、加密模式、图片、语音、文件或小程序卡片，非文本事件直接返回 `success` 不落库。

Sources: [wechat-customer-message.ts](backend/src/routes/wechat-customer-message.ts#L5-L48), [wechat-customer-channel.ts](backend/src/services/wechat-customer-channel.ts#L19-L57)

后台回复微信客户时先写入 `sendStatus=pending`，再调用微信客服文本发送接口；微信返回 `errcode=0` 后改为 `sent`，平台明确拒绝改为 `failed`，网络结果不明仍保持 `pending` 并记录失败元数据，不自动重发。代码把 `sent` 视为“微信接口已受理”，不等于手机端已收到；已关闭会话仍由后台 API 拒绝回复，避免越过会话边界外发。

| sendStatus | 含义 | 后续动作 |
|---|---|---|
| `pending` | 已入 DB，渠道发送未确认 | 人工查看状态 |
| `sent` | 微信接口返回受理 | 真机送达另行确认 |
| `failed` | 微信明确拒绝 | 不自动重发 |
| 无值 | 非真实渠道/模拟回复 | 仅写本地会话 |

Sources: [admin-conversations.ts](backend/src/routes/admin-conversations.ts#L127-L165), [V0.3-WECHAT-PROBE.md](docs/modules/unified-reception/V0.3-WECHAT-PROBE.md#L25-L31)

## 客服工作台与 Web 保底

PC 统一接待工作台是 `UnifiedReceptionPage.vue` 的三栏界面：左侧开放会话列表、中间消息时间线与回复框、右侧客户来源/需求/关联订单上下文。页面明确区分真实微信来源与 `manual/wechat_demo/alipay_demo` 模拟来源，模拟回复只写本地会话，不调用渠道接口。页面支持 `?conversation=<id>` 直达指定会话，独立加载详情，不等待开放列表命中；关闭后会清空选择并回到列表。

```mermaid
flowchart LR
    A[UnifiedReceptionPage] --> B[开放会话列表]
    A --> C[消息时间线 + 回复框]
    A --> D[Inquiry/订单上下文]
    A --> E[startReceptionPolling]
    E --> F[每 3s/后台 10s 快照轮询]
    F --> G[失败指数退避到 30s]
    G --> H[切回前台/网络恢复立即刷新]
```

Sources: [UnifiedReceptionPage.vue](admin-console/src/modules/customer-service/pages/UnifiedReceptionPage.vue#L1-L61), [unified-reception-page-logic.ts](admin-console/src/modules/customer-service/unified-reception-page-logic.ts#L52-L58)

轮询器采用串行快照轮询而非增量游标：每轮最多并发列表与当前详情两个请求，单轮 12 秒超时，失败按 3 秒到 30 秒指数退避，网络恢复或切回前台立即重试；页面卸载会取消定时器并 abort 活跃请求。Vue 侧用请求版本号丢弃过期详情，轮询不覆盖正在编辑的 Inquiry 草稿和回复框，阅读位置只在接近底部时跟随新消息。该策略定位是 Web 保底，不作为可靠实时通道。

Sources: [reception-polling.ts](admin-console/src/modules/customer-service/reception-polling.ts#L1-L35), [UnifiedReceptionPage.vue](admin-console/src/modules/customer-service/pages/UnifiedReceptionPage.vue#L102-L152), [V0.4-AMBIENT-RECEPTION.md](docs/modules/unified-reception/V0.4-AMBIENT-RECEPTION.md#L46-L54)

## 运营提醒与注意力边界

微信入站事务成功且不是重复消息后，`conversation-inbound` 先返回微信回调，再异步触发 `operator-attention`；WeCom notifier 是可取消的私有环境变量 `WECOM_RECEPTION_BOT_WEBHOOK_URL`。未配置时静默跳过，配置后只接受 `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...`，单次请求 4 秒超时，并禁止重定向、用户名密码和非官方地址。通知内容使用渠道名称、客户身份哈希的展示标识、去掉控制字符和 Markdown 语法的 240 字摘要，不暴露渠道原始用户 ID，也不输出 webhook/key/异常原文。

Sources: [operator-attention.ts](backend/src/services/operator-attention.ts#L4-L13), [wecom-reception-notifier.ts](backend/src/services/wecom-reception-notifier.ts#L13-L61)

该边界不引入事件总线、持久化 outbox 或可靠队列；进程在提交后崩溃可能漏提醒，微信回调成功确认后在通知失败时不会重试或回滚。重复的微信事件不会再次通知，事务失败不通知，出站、模拟消息和非文本事件不通知。企微提醒是“值班人员先发现”，Web 页面轮询是“工作台持续同步”，两者互补。

Sources: [V0.4-AMBIENT-RECEPTION.md](docs/modules/unified-reception/V0.4-AMBIENT-RECEPTION.md#L9-L38), [CHANGELOG.md](docs/modules/unified-reception/CHANGELOG.md#L28-L37)

## 商城咨询进入接待

已登录商城客户发起购车咨询时，`mall-reception-service` 在同一个事务内校验账号与在售车源，按账号上下文创建 `CustomerIdentity`、新 `Conversation`、Inquiry 和 `SalesLead`，并写入首条 inbound 消息。这条路径把商城线索从产生起就带入统一接待模型，同时保留 `SalesLead.status`（`new/contacted/viewing/negotiating/won/lost`）和门店接待负责人分配，方便后续销售跟进；但“线索阶段推进、看车任务和成交”本身属于商城/销售页面。

Sources: [mall-reception-service.ts](backend/src/services/mall-reception-service.ts#L4-L21), [mall-lead-service.ts](backend/src/services/mall-lead-service.ts#L7-L44)

## 模拟数据与验证门禁

统一接待的 seed 只在 `development/test` 环境执行，生成 `manual`、`wechat_demo`、`alipay_demo` 等模拟来源会话，并显式标记 `simulated: true`；演示订单固定为待支付、实付 0，避免污染经营收入。后端契约测试覆盖 PC 权限、列表/详情/上下文、回复、Inquiry、幂等关闭和关闭后禁回复；权限单测确认所有会话路由映射到 `content.customer_service.manage`；CI 使用隔离 PostgreSQL 运行 `check:reception`，变更范围命中接待相关源码或测试时触发。

Sources: [unified-reception-seed.contract.test.ts](backend/tests/unified-reception-seed.contract.test.ts#L7-L18), [admin-conversations.contract.test.ts](backend/tests/admin-conversations.contract.test.ts#L55-L120), [unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L40-L80)

## 当前边界与阅读路径

本页当前边界是渠道文本入站、客服会话、人工回复、微信真实出站受理状态、Inquiry 收集/确认、企微提醒、Web 轮询与商城咨询接入；未交付 AI 自动回复、坐席队列、SLA、WebSocket 增量推送、历史补拉、撤回、转接和自动重发。继续阅读时，先看 [跨端契约与单一事实源](10-kua-duan-qi-yue-yu-dan-shi-shi-yuan) 理解渠道命名空间与后台契约，再到 [商城、销售与众筹](14-shang-cheng-xiao-shou-yu-zhong-chou) 查看 SalesLead 后续阶段，最后用 [测试体系与验收门禁](24-ce-shi-ti-xi-yu-yan-shou-men-jin) 核对接待相关 CI 门禁。