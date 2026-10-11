**统一接待（Unified Reception）** 是叨叨房车平台把"客户从哪里来、说了什么、需要什么"汇聚到同一个后台工作台的业务域。它不追求做一个功能齐全的客服系统，而是用**最小的领域模型**打通三类边界：渠道入口、后台坐席操作、运营提醒。理解这一域的关键，是分清"核心会话事务"与"渠道适配器"、"运营提醒"三者之间的解耦关系——这是整个模块架构设计的核心取舍。

本页面向已了解平台整体架构的中级开发者，聚焦四个层面：领域数据模型、入站事务管线、运营提醒链路、PC 接待工作台。渠道真实的微信/支付宝接入涉及平台配置与真机验收，本页只描述**代码已落地的边界**，不宣称未验收的能力。

> 阅读定位：本页属于"核心业务域"章节。若尚未了解后台路由命名空间与权限模型，建议先阅读 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) 与 [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing)。数据模型的组织方式参见 [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi)。

## 设计取舍：为什么是"核心事务 + 适配器 + 提醒"三层

统一接待在版本演进中经历了一次关键重构。早期版本（V0.3）把"微信入站落库"和"企微通知"写在同一个渠道文件里，导致任何新增渠道都必须复制这段通知逻辑。V0.4.1 把入站事务抽离为与渠道无关的 `conversation-inbound.ts`，渠道适配器只负责**校验与解析**，事务成功后生成一个中性的 `ReceptionInboundNotice`，再交给独立的 `operator-attention.ts` 与 `wecom-reception-notifier.ts` 处理提醒。

这次重构的核心目的是**让"入站事实"与"通知副作用"彻底分离**：渠道适配器不知道企微存在，企微通知也不依赖微信适配器。代码依赖链被明确定义为 `wechat-customer-channel.ts` → `conversation-inbound.ts` → `operator-attention.ts` → `wecom-reception-notifier.ts`，任何一环都不向上反向引用。

Sources: [CHANGELOG.md](docs/modules/unified-reception/CHANGELOG.md#L5-L12), [V0.4-AMBIENT-RECEPTION.md](docs/modules/unified-reception/V0.4-AMBIENT-RECEPTION.md#L19-L28)

下面的流程图展示了三层如何协作。注意核心路径（返回微信 `success`）与 Attention 路径（异步通知企微）在事务提交点分叉——回调不等待通知。

```mermaid
flowchart TD
  A["渠道适配器<br/>wechat-customer-channel.ts"] -->|"校验签名 / 解析文本"| B["入站核心<br/>conversation-inbound.ts"]
  B -->|"事务提交"| C{"duplicate?"}
  C -->|"否"| D["返回 success<br/>（核心路径，立即）"]
  C -->|"是"| D
  B -.->|"提交后异步、not awaited"| E["运营提醒边界<br/>operator-attention.ts"]
  E --> F["企微通知<br/>wecom-reception-notifier.ts"]
  F -.->|"失败只记录，不抛错"| E
  D --> G["PC 回复 API<br/>admin-conversations.ts"]
  G --> H["回代微信客服接口<br/>sendWechatText"]
```

Sources: [conversation-inbound.ts](backend/src/services/conversation-inbound.ts#L14-L47), [operator-attention.ts](backend/src/services/operator-attention.ts#L5-L13), [wecom-reception-notifier.ts](backend/src/services/wecom-reception-notifier.ts#L34-L61)

## 领域数据模型

统一接待复用了四个模型，没有引入独立的"客服"领域。这个选择的依据是：客户身份、会话、消息这三者是通用概念，可被后台履约、商城线索等场景复用，因此不与应用层强绑定。

| 模型 | 职责 | 关键约束 | 关键关系 |
| --- | --- | --- | --- |
| `CustomerIdentity` | 标识"某个渠道内的某个客户" | `@@unique([channel, externalId])`；可空关联 `Account` | 一对多 `Conversation`，并被 `SalesLead` 复用 |
| `Conversation` | 一次咨询会话 | `status` 默认 `open`，仅 `open/closed` 两态 | 属于 `CustomerIdentity`；可空关联 `Order`；一对多 `Message`；一对一 `Inquiry` |
| `ConversationMessage` | 会话内的单条消息 | `externalMessageId` 唯一（幂等键）；`sendStatus` 可空 | 属于 `Conversation`；可空关联 `Account` 作者 |
| `Inquiry` | 一次会话的需求摘要 | `conversationId` 唯一（一会话最多一条）；`status` 默认 `collecting` | 属于 `Conversation`；被 `SalesLead` 复用 |

`CustomerIdentity` 用 `channel + externalId` 作为渠道内客户的唯一标识，并通过可空 `accountId` 与平台 `Account` 建立"弱关联"——这样同一客户既可以是游客（无账号），也可以是已注册用户。`Conversation` 通过可空 `linkedOrderId` 把订单作为**只读上下文**挂载，这一关系纯粹用于后台查看，不参与订单状态机。

Sources: [schema.prisma](backend/prisma/schema.prisma#L163-L239)

下图呈现这四个模型与既有 `Account`、`Order` 的关系。注意 `Conversation` 与 `Order` 之间是"可选只读"，`Inquiry` 与 `Conversation` 之间是"最多一条"。

```mermaid
erDiagram
  Account ||--o{ CustomerIdentity : "可选绑定（onDelete SetNull）"
  CustomerIdentity ||--o{ Conversation : "发起"
  Conversation ||--o{ ConversationMessage : "包含（Cascade）"
  Account ||--o{ ConversationMessage : "可选后台作者"
  Conversation ||--o| Inquiry : "最多一条（Cascade）"
  Order ||--o{ Conversation : "可选只读上下文"
  Account ||--o{ Conversation : "可选关闭人"
  SalesLead }o--|| CustomerIdentity : "商城线索复用"
  SalesLead }o--|| Inquiry : "商城线索复用"
```

Sources: [schema.prisma](backend/prisma/schema.prisma#L174-L235)

## 入站核心事务：幂等、锁与提交后分叉

所有真实渠道文本消息最终都汇入 `receiveConversationInbound`。这个函数是整个域最关键、也最需要精确理解的代码，它在一个事务内完成了六步：**顾问锁 → 去重 → 身份 upsert → 开放会话复用/新建 → 写入消息 → 更新 `lastMessageAt`**，最后在事务提交成功且非重复时触发提醒。

```mermaid
sequenceDiagram
  participant CH as 渠道适配器
  participant CO as receiveConversationInbound
  participant DB as PostgreSQL
  participant AT as notifyInboundAttention
  CH->>CO: {channel, externalCustomerId,<br/>externalMessageId, subject, content}
  CO->>DB: BEGIN + pg_advisory_xact_lock(hashtext(channel:customer))
  CO->>DB: findUnique(externalMessageId)
  alt 已存在（重复投递）
    CO-->>CH: {duplicate:true}
  else 首次
    CO->>DB: customerIdentity.upsert(channel_externalId)
    CO->>DB: findFirst(open conversation) ?? create
    CO->>DB: conversationMessage.create
    CO->>DB: conversation.update(lastMessageAt)
    CO-->>CH: {duplicate:false, notice}
    CO-)AT: void notify（不 await）
  end
```

三处设计细节值得单独说明：

**外部消息 ID 命名空间**：核心收到的是渠道本地的 `externalMessageId`，落库前统一加上 `channel:` 前缀，因此 `wechat:12345678` 与未来 `alipay:12345678` 不会碰撞。这是让"渠道本地 ID"成为全局幂等键的关键一步。

Sources: [conversation-inbound.ts](backend/src/services/conversation-inbound.ts#L14-L18)

**顾问锁与去重的顺序**：事务先取 `pg_advisory_xact_lock`，其 key 是 `channel:externalCustomerId` 的哈希，用于串行化同一客户的并发入站；随后才查询 `externalMessageId` 是否已存在。这样即使同一平台事件被并发重放，也只有一个事务能写入，另一个因唯一索引 `externalMessageId` 而命中重复分支。

Sources: [conversation-inbound.ts](backend/src/services/conversation-inbound.ts#L16-L19), [schema.prisma](backend/prisma/schema.prisma#L212)

**提交后分叉，永不等待提醒**：核心代码明确注释了"Commit first; never wait for an operator notification in the channel callback"。`notifyInboundAttention` 使用 `void` 调用，不进入 `await` 链。同时，只有 `duplicate=false` 才触发提醒——重复事件不会因首次通知失败而重试通知。这决定了平台的**语义边界：提醒是尽力而为（best-effort），不是可靠消息队列**。

Sources: [conversation-inbound.ts](backend/src/services/conversation-inbound.ts#L42-L46)

## 渠道适配器：只做校验与解析

渠道适配器 `wechat-customer-channel.ts` 承担三件事：验证回调签名、解析文本事件、调用核心事务。它**不引用**企微 notifier、企微环境变量或企微错误处理——这是重构后必须守护的边界。

签名校验要求 `signature` 是 40 位十六进制、`timestamp` 是 10 位数字，且时间戳与当前时间相差不超过 300 秒；再用 `token + timestamp + nonce` 排序拼接后的 SHA1 与签名做**定时安全比较**（`timingSafeEqual`），避免时序侧信道。文本解析有一个平台特性需要特别处理：微信把 `MsgId` 作为 64 位 JSON 数字下发，直接 `JSON.parse` 会丢失精度，因此代码先用正则把 `MsgId` 的数字**加引号**再解析。

| 校验项 | 规则 | 失败行为 |
| --- | --- | --- |
| `signature` | 40 位十六进制 | 401 |
| `timestamp` | 10 位数字，且与当前相差 ≤ 300s | 401（过期） |
| 加密模式 | 存在 `Encrypt` 字段即拒绝 | 415（探针不支持） |
| `MsgType` | 非 `text` 返回 `null`（不写入） | 回调仍返回 `success` |
| `MsgId` | 1–20 位十进制，保留为字符串 | 400 |
| `Content` | 去除首尾空白后非空、长度 ≤ 5000 | 400 |

Sources: [wechat-customer-channel.ts](backend/src/services/wechat-customer-channel.ts#L19-L57)

调用核心时，适配器把渠道语义翻译为中性输入：`channel: 'wechat'`、`externalCustomerId: openId`、`externalMessageId: MsgId`。核心从此不再关心这是微信还是别的渠道。

Sources: [wechat-customer-channel.ts](backend/src/services/wechat-customer-channel.ts#L59-L64)

出站方向则在后台回复 API 中处理：当来源渠道为 `wechat` 时，先写 `sendStatus: 'pending'`，再调用微信客服文本接口，接口返回 `errcode=0` 则标为 `sent`（含义是"微信接口已受理"，不等于真机送达），明确拒绝标为 `failed`，网络结果不明保留 `pending`，**不自动重发**。这一区分在 V0.3 探针文档中有明确说明。

Sources: [admin-conversations.ts](backend/src/routes/admin-conversations.ts#L152-L165), [V0.3-WECHAT-PROBE.md](docs/modules/unified-reception/V0.3-WECHAT-PROBE.md#L27-L31)

## 运营提醒链路：渠道无关的企微通知

`operator-attention.ts` 是一层很薄却很关键的边界：它只做一件事——调用当前 WeCom 适配器，并把任何意外失败**隔离**，转为一条只含诊断标识符的日志。它明确不是事件总线、不是队列，也不依赖数据库表。

Sources: [operator-attention.ts](backend/src/services/operator-attention.ts#L4-L13)

`ReceptionInboundNotice` 是这条链路的**运营侧数据契约**，只包含 `channel / messageId / conversationId / customerIdentityId / content / createdAt`，不含任何渠道传输细节或通知凭据。这一类型定义就是"入站事实"与"通知副作用"之间的接口。

Sources: [reception-inbound-notice.ts](backend/src/services/reception-inbound-notice.ts#L1-L11)

通知器 `wecom-reception-notifier.ts` 负责：环境校验、Markdown 渲染、超时与错误隔离。以下要点在实现中体现为具体的安全约束：

- **渠道名称集中映射**：`wechat→微信/W`、`alipay→支付宝/A`、`douyin→抖音/D`、`web→网页/B`，未知渠道（含 `__proto__` 这类攻击性输入）统一映射为 `其他渠道/C`，**不直接回显未知渠道字符串**，避免 Markdown 注入。
- **稳定展示标识**：由 `customerIdentityId` 的 SHA256 前 10 位十六进制大写生成，形如 `微信 #W1A2B3C4D5`，**不暴露原始渠道用户 ID**。
- **文本清洗**：先移除控制字符，再剔除 Markdown/提及/链接特殊字符，最后按 Unicode 字符截断至 240 个，防止客户文本撬动机器人的 Markdown 结构或 `@所有人`。
- **目标地址白名单**：只接受 `https://qyapi.weixin.qq.com` 且路径为 `/cgi-bin/webhook/send`、禁止重定向、用户名密码与 hash；`PUBLIC_BASE_URL` 必须为 HTTPS origin。
- **失败只记录数字错误码与固定原因**，绝不输出 webhook、key、响应原文或消息摘要。

Sources: [wecom-reception-notifier.ts](backend/src/services/wecom-reception-notifier.ts#L5-L61)

通知的渲染内容包含渠道名称、稳定标识、摘要、北京时间与会话直达链接。链接使用 `PUBLIC_BASE_URL` 的 origin 拼固定路径 `/customer-service/reception?conversation=<id>`，**不根据请求 Host 构造链接**。

Sources: [wecom-reception-notifier.ts](backend/src/services/wecom-reception-notifier.ts#L21-L31)

> **重要边界提示**：企微提醒是"尽力送达"。提交后进程崩溃可能漏提醒，通知失败不回滚、不让微信回调失败，也不会借微信重试补发，平台频控拒绝只记录错误不排队。这是本轮明确不引入持久化 outbox 的取舍。

Sources: [V0.4-AMBIENT-RECEPTION.md](docs/modules/unified-reception/V0.4-AMBIENT-RECEPTION.md#L36)

## 后台 API 与权限边界

统一接待的六个后台 API 挂在 `/api/admin/v1/conversations` 命名空间下。路由在 `app.ts` 中通过 `registerAdminConversationRoutes` 注册到 `/api/admin` 前缀的插件内，与其它后台路由并列。

Sources: [app.ts](backend/src/app.ts#L209-L240)

| 方法 | 路径 | 用途 | 关键行为 |
| --- | --- | --- | --- |
| GET | `/v1/conversations` | 开放会话列表 | 支持 `status/channel/keyword/page/pageSize`（pageSize ≤ 50），按 `lastMessageAt` 降序 |
| GET | `/v1/conversations/:id` | 会话详情 | 返回会话聚合 + 按 `createdAt` 升序的全部消息 |
| GET | `/v1/conversations/:id/context` | 上下文 | 仅返回 `customerIdentity / linkedOrder / inquiry` |
| POST | `/v1/conversations/:id/replies` | 人工回复 | 已关闭会话返回 409；`wechat` 来源触发真实发送 |
| POST | `/v1/conversations/:id/close` | 关闭会话 | 幂等：已关闭直接返回，不重复写入审计 |
| PATCH | `/v1/conversations/:id/inquiry` | 更新需求 | `upsert` Inquiry，写审计日志 |

Sources: [admin-conversations.ts](backend/src/routes/admin-conversations.ts#L68-L212)

**权限复用**：所有会话接口复用既有权限码 `content.customer_service.manage`。这一映射定义在 `admin-action-permissions.ts` 的动作规则表中，通过正则 `/^\/v1\/conversations(?:\/.*)?$/` 匹配全部会话路径。后台路由插件的 `preHandler` 钩子会先鉴权、解析动作码、再校验权限，因此三个写操作（回复、关闭、需求更新）都复用 `AdminAuditLog` 记录：回复记 `conversation.reply`，关闭记 `conversation.close`，需求更新记 `inquiry.update`。

Sources: [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L112-L113), [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L143-L154), [admin-conversations.ts](backend/src/routes/admin-conversations.ts#L144-L148)

**微信回调路由**则完全独立于后台命名空间。`registerWechatCustomerMessageRoutes` 同时注册两个路径：`/api/integrations/wechat/customer-message` 与代理去前缀后的 `/integrations/wechat/customer-message`，以兼容现网 `/api/` 代理。GET 用于签名挑战并回显 `echostr`，POST 限定 `bodyLimit: 16384` 且以字符串方式解析 JSON（保留原始报文以便保真处理 64 位 `MsgId`）。

Sources: [wechat-customer-message.ts](backend/src/routes/wechat-customer-message.ts#L5-L47)

## PC 接待工作台

前端工作台 `UnifiedReceptionPage.vue` 是一个三栏布局：左侧开放会话列表、中间消息流与回复框、右侧上下文面板（客户来源 / Inquiry / 关联订单）。路由 `/customer-service/reception` 挂载在 `内容与社区` 分组下，权限码同样是 `content.customer_service.manage`。

Sources: [routes.ts](admin-console/src/router/routes.ts#L364-L374), [app-shell-navigation.ts](admin-console/src/layouts/app-shell-navigation.ts#L82)

页面 API 客户端 `conversations.ts` 对六个接口做了类型化封装，并在发送前做空值校验（空 ID、空回复内容抛错，不发网络请求）。它的基础 URL 由 `request` 统一注入 `/api`，因此测试中完整 URL 形如 `http://127.0.0.1:3001/api/admin/v1/conversations?...`。

Sources: [conversations.ts](admin-console/src/api/conversations.ts#L10-L47), [unified-reception.api.spec.ts](admin-console/tests/unified-reception.api.spec.ts#L25-L36)

页面逻辑被抽到 `unified-reception-page-logic.ts` 便于单测：`createInquiryDraft` 把 API 的 `inquiry.details` 映射为可编辑草稿，`buildInquiryPayload` 反向构造提交负载（摘要为空则抛错），`canReply` 判断会话是否可回复，`channelLabel` 区分真实渠道与演示渠道（`wechat_demo` 显示为"微信模拟进线"）。

Sources: [unified-reception-page-logic.ts](admin-console/src/modules/customer-service/unified-reception-page-logic.ts#L16-L58)

### 自动同步与直达：轮询而非增量

V0.4 为页面引入了"自动更新 + 会话直达"，但实现方式有明确的边界声明：**复用现有列表/详情 API 做小规模快照轮询、局部应用更新，而不是伪称已有增量服务**。后端没有新增同步 API。

轮询调度封装在 `startReceptionPolling` 中，受多条约束保护：

| 约束 | 实现 |
| --- | --- |
| 串行不重叠 | `tick` 中若 `active` 已存在则直接返回 |
| 前台间隔 | 3 秒 |
| 后台间隔 | 10 秒（`document.hidden`） |
| 指数退避 | 失败次数 `failures` 最多 4，间隔 `min(30s, base * 2^failures)` |
| 单轮超时 | 12 秒后 `AbortController.abort()` |
| 卸载取消 | 返回的 stop 函数关闭定时器并 abort 进行中请求 |
| 恢复补拉 | `visibilitychange` 与 `online` 事件触发立即重试 |

Sources: [reception-polling.ts](admin-console/src/modules/customer-service/reception-polling.ts#L1-L34)

页面在 `pollReception` 中并行拉取列表与当前详情，并用**请求版本号**（`listRevision`/`detailRevision`）与 `selectedId` 比对，丢弃过期响应，避免切换会话时的竞态。它遵守两条对操作者友好的规则：**不调用 `syncInquiry()`**（保留操作者未保存的 Inquiry 字段与回复草稿）、**只有滚动接近底部才跟随新消息**（`scrollHeight - scrollTop - clientHeight < 60`），从而保护阅读位置。

Sources: [UnifiedReceptionPage.vue](admin-console/src/modules/customer-service/pages/UnifiedReceptionPage.vue#L129-L152), [V0.4-AMBIENT-RECEPTION.md](docs/modules/unified-reception/V0.4-AMBIENT-RECEPTION.md#L46-L54)

**会话直达**：页面读取 `?conversation=<id>` 查询参数，独立于开放列表的搜索/分页/状态去加载详情；若目标无权访问或不存在则显示错误，**不静默切换**到别人的会话。切换会话后同步把 id 写回 URL（`router.replace`）。这不是免登录分享链接，鉴权仍走既有登录守卫。

Sources: [UnifiedReceptionPage.vue](admin-console/src/modules/customer-service/pages/UnifiedReceptionPage.vue#L190-L197), [V0.4-AMBIENT-RECEPTION.md](docs/modules/unified-reception/V0.4-AMBIENT-RECEPTION.md#L52-L53)

## 演示数据与验证基线

统一接待的演示数据由 `development/test` 专用 seed 提供，在 `NODE_ENV` 非 `development|test` 时直接 `return`。seed 创建 3 个模拟身份、3 个开放会话、5 条初始消息、1 条 Inquiry 与 1 个关联演示订单。所有模拟消息带 `metadata.simulated: true`，渠道标记为 `wechat_demo`/`alipay_demo`，**页面与文档都明确声明这是模拟进线**。

一个值得注意的历史修正：演示订单最初金额会污染托管经营收入汇总，V0.2.1 将演示订单改为 `status: 'pending_payment', actualAmount: 0`，并在再次 seed 时修正旧演示订单。

Sources: [seed.ts](backend/prisma/seed.ts#L1200-L1263), [CHANGELOG.md](docs/modules/unified-reception/CHANGELOG.md#L73-L76)

本模块有独立的 CI 工作流 `unified-reception-test.yml`，使用隔离的 PostgreSQL 16 服务容器，运行 `npm run check:reception`，该脚本覆盖两端类型检查与指定测试文件集合：

| 层 | 测试文件 | 覆盖点 |
| --- | --- | --- |
| 后端契约 | `admin-conversations.contract.test.ts` | 鉴权/权限、列表/详情/上下文、回复、Inquiry、审计、幂等关闭 |
| 后端契约 | `wechat-customer-message.contract.test.ts` | 签名挑战、64 位 `MsgId` 保真、去重、会话复用 |
| 后端契约 | `unified-reception-seed.contract.test.ts` | seed 仅 dev/test、模拟标记 |
| 后端单元 | `operator-attention.test.ts` | 渠道无关渲染、异常隔离 |
| 后端单元 | `wecom-reception-notifier.test.ts` | 开关、格式/链接、安全过滤、超时/失败隔离、提交后发送与重复跳过 |
| 前端单测 | `unified-reception.api.spec.ts` / `-page-flow.spec.ts` / `-polling.spec.ts` / `-live.spec.ts` / `router.spec.ts` | API 映射、页面逻辑、轮询生命周期、Vue 真实挂载、路由 |

Sources: [unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L40-L80), [package.json](package.json#L8)

## 当前边界与后续方向

清晰地理解本域"已交付"与"未交付"的界线，是正确使用它的前提：

- **已交付**：领域模型与迁移、六个后台 API、微信文本探针入站与出站接口、渠道解耦的企微提醒、PC 三栏工作台与轮询同步。
- **开发已交付、真实验收待完成**：微信真机双向收发、企微手机提醒的真实闭环——需完成受控部署与私有 webhook 配置后按文档六步/两场景验收。
- **明确未交付**：AI 自动回复、WebSocket/SSE、SLA、坐席分派/队列、Insight 转订单、支付宝/抖音真实接入、附件/图片/语音、未读数、桌面通知与音效。

Sources: [V0.4-AMBIENT-RECEPTION.md](docs/modules/unified-reception/V0.4-AMBIENT-RECEPTION.md#L5-L7), [V0.2-PC-INBOX.md](docs/modules/unified-reception/V0.2-PC-INBOX.md#L119-L126)

若要把新的真实渠道接进来（例如支付宝），正确的扩展路径是**复用入站核心**：新适配器只负责验签与解析，规范化后调用 `receiveConversationInbound`，渠道原始字段不扩散到核心模型。企微提醒无需任何改动，因为它消费的是渠道无关的 `ReceptionInboundNotice`。这一扩展性正是 V0.4.1 重构的收益。

Sources: [V0.4-AMBIENT-RECEPTION.md](docs/modules/unified-reception/V0.4-AMBIENT-RECEPTION.md#L26-L27), [V0.2-PC-INBOX.md](docs/modules/unified-reception/V0.2-PC-INBOX.md#L127-L133)

**建议的延伸阅读**：
- 出站消息最终如何影响资金与订单，参见 [支付与资金流转](11-zhi-fu-yu-zi-jin-liu-zhuan)；
- 会话关联的商城线索路径，参见 [房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou)；
- 本模块使用的统一响应与错误信封，参见 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian)；
- 契约测试的组织方式，参见 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)。