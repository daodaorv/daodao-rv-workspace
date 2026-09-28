# 统一接待模块版本变动记录

本文只记录统一接待模块已经进入代码、迁移、契约或正式项目文档的变动。规划中的微信、支付宝真实渠道接入不提前记为已交付。

## v0.5.0-ai-shadow-contract - 2026-09-28（开发分支，未发布）

- 追加非生产 Jev 对照实验：复用 18 条合成 Golden cases，单独标注意图/阶段/Truth/风险/下一动作。实验 adapter 只做闭集决策，A/B/C 评测脚本不会写数据库，也不进入客户入站、Attention 或 AI Shadow 生产链路。模型凭据未提供，真实对照结果未运行，不凭概念选择 Hybrid。
- 新增按需、只读的 Customer Understanding Contract v1；消息证据先以临时序号交模型，服务端验证后映射 `ConversationMessage.id`。显式事实必须有原文片段；推断、冲突、已取代值与缺失值明确区分。
- 增加 `AIShadowAnalysis` 及迁移，保存快照游标、Contract/Prompt 版本、状态、结果、模型、延迟、token 与固定失败码。旧快照不会被当作最新会话分析。Inquiry、客户消息与订单均不由 AI 修改。
- 增加仅 PC 管理员可访问的 GET `/api/admin/v1/conversations/:id/ai-shadow` 与 POST `/api/admin/v1/conversations/:id/ai-shadow/analyze`。未配置时返回 unavailable；不在入站事件或 Attention 链路自动调用模型。
- OpenAI-compatible Chat API 配置仅在 backend 私有环境。Golden Set 包含 18 个合成/脱敏场景；确定性契约与数据库隔离测试进 CI，真实模型评测需私有凭据后独立执行。评测未运行前不声称模型效果通过。
- 兼容/回滚：旧接待 API 与 V0.4 路径未改；关闭 `AI_SHADOW_ENABLED` 禁止新分析，历史记录保留。回退代码前先确认数据库迁移保留策略，不自动删除分析历史。未合并、未部署。

## v0.4.1-attention-decoupling - 2026-09-28

- 从微信 adapter 提取通用文本入站事务到 `conversation-inbound.ts`，提交后生成 `ReceptionInboundNotice` 并进入 `operator-attention.ts`；微信不再引用 WeCom notifier。
- WeCom 消费渠道无关 notice，集中映射微信/W、支付宝/A、抖音/D、网页/B，未知渠道使用通用名称/C；未来渠道无需复制通知逻辑。本轮不接入新的真实客户渠道。
- 保持微信锁、去重、落库、回调返回、best-effort 通知及环境变量不变；Web polling 没有修改。没有 API/schema/migration 变更。
- 更新 `V0.4-AMBIENT-RECEPTION.md`、定向测试入口和 CI 路径。增加非微信 Attention→WeCom 测试、异常隔离与微信 Attention 调用次数断言，保留真实 PostgreSQL 失败不回滚契约。
- 本地后端 17 项测试和 TypeScript 检查通过；真实 PostgreSQL 契约与前端回归由现有 PR #5 CI 执行，具体结果记录在 PR。未操作生产、未合并。
- 回滚：回退本次代码提交恢复 v0.4.0 直接通知结构；无需变动数据库、微信凭据和 Webhook 配置。手机双场景仍待授权部署后验收。

## v0.4.0-ambient - 2026-09-27

- 入站事务成功提交后，使用新增可选私有变量 `WECOM_RECEPTION_BOT_WEBHOOK_URL` 异步通知企微群机器人；失败不影响回调与落库，复用现有去重结果避免重放重复通知。
- PC 接待支持 `?conversation=<id>` 直达，复用现有列表/详情 API 自动轮询，后台降频、失败退避、卸载取消、保护草稿和阅读位置。不新增同步 API，不把快照读取称为后端增量查询。
- 更新 `backend/.env.example`、开发 Compose、接待 CI 测试入口；新增结果文档 `V0.4-AMBIENT-RECEPTION.md`，记录配置、平台依据、通知与轮询边界、部署和验收步骤。
- 不改 Prisma/schema/migration、订单、支付、小程序；不引入 AI、队列、SSE/WebSocket、浏览器通知或声音。
- 本地验证：PC 相关 17 项测试（含 5 项真实 Vue 挂载测试）、前后端 TypeScript 检查、PC Vite production build 通过；后端通知测试 11 项（含 4 秒超时、callback 不等待通知及去重/回滚隔离）。`git diff --check` 通过。构建仍提示既有大 chunk；依赖安装报告既有安全告警，未扩大范围升级。
- 本机无可用 PostgreSQL 测试服务，数据库契约通过 PR CI 的隔离 PostgreSQL 执行，结果随 PR 检查记录；不把 mock 事务测试当作真实数据库验收。首次借用旧分支依赖导致缺包/Prisma 类型不一致，已改为独立 backend `npm ci` 和 Prisma generate，随后类型检查通过。
- 真实企微手机 A/B 场景尚未验收。无生产变更，无合并。
- 回滚：私有 webhook 留空可关闭提醒（需按授权流程使环境生效）；回退本版前后端关闭自动同步。无数据库回滚。既有微信凭据与回调配置无需变动。

## v0.3.3-probe - 2026-09-25

- 后端回调同时注册完整 `/api/integrations/wechat/customer-message` 与现有公网代理去前缀后的 `/integrations/wechat/customer-message`，并测试两者的签名挑战及文本入站；可沿用现网 `/api/` 代理，不再把手工安装 Nginx 精确 location 作为上线前提。
- `deploy/nginx-routes.conf` 的精确 location 留作后续可选配置；未安装时现有代理仍可转发。实际公网挑战、平台提交和真机收发仍未验收。

## v0.3.2-probe - 2026-09-25

- 同一小程序 AppID 的出站客服消息优先使用专用 `WECHAT_CUSTOMER_APP_SECRET`，未设置时复用既有 `WECHAT_MINIPROGRAM_APP_SECRET`；不重置、不复制密钥到仓库。部署前仍须确认两处 AppID 对应同一小程序。
- 数据库契约测试改为只配置既有密钥变量，并断言获取 access token 时实际使用该变量。此测试不代表生产环境已有该密钥或真实发送成功。

## v0.3.1-probe - 2026-09-25

- 依据已登录小程序后台截图，确认 AppID 与仓库一致，消息推送配置表单可打开、尚未提交；页面默认 XML，当前探针要求 JSON 明文。只读观察不代表消息推送已启用。
- 为微信回调新增 Nginx 精确路由，保留 `/api/integrations/wechat/customer-message` 完整路径，并加入发布 CI 静态回归检查。
- 现有发布流程仅从 `main` 自动部署，且 Nginx include 不随应用发布包自动安装。分支代码与路由未部署，未配置微信后台，不得把计划地址当作已可填写地址。
- 真机验收仍需：受控部署后核验公网签名挑战、平台配置变更影响、微信小程序产物与双向真机消息。没有读取或重置 AppSecret。

## v0.3.0-probe - 2026-09-25

### 版本定位

单一微信小程序文本客服消息探针。代码与数据库契约进入 feature branch，真实微信真机闭环尚未验收，因此仍为 probe 状态。

### 变动

- 新增微信客服消息 GET 验证与 POST 文本接收，签名校验、OpenID 映射、开放会话复用及平台 `MsgId` 幂等。
- 现有后台回复 API 对 `wechat` 来源调用微信客服文本接口，记录 `pending / sent / failed`；接口受理不等同真机送达。
- `ConversationMessage` 新增可空 `externalMessageId`、`sendStatus`；migration 为 `20260925150000_wechat_customer_message_probe`。没有增加客服模型，也没有修改订单或支付。
- 微信小程序帮助页“在线客服”改为原生客服入口；PC 页面仅调整真实微信与模拟来源的回复提示和发送状态显示。
- 环境变量示例补充三个微信客服探针配置；密钥不进入仓库。

### 本版本同步文档

- `docs/modules/unified-reception/V0.3-WECHAT-PROBE.md`
- `docs/modules/unified-reception/CHANGELOG.md`
- `docs/contract-sync.md`

### 验证与边界

- 隔离 PostgreSQL 实际应用 121 个 migration，微信与原会话数据库契约 8 项通过，后端和 PC 类型检查、PC 构建通过；小程序既有 UI 测试 137 项通过。
- 本机 uni CLI 返回成功但只生成 H5 产物，未生成 `.wxml`，不能据此认定微信小程序构建通过；需 HBuilderX/微信开发者工具复验。
- 真机尚未验证。当前只确认小程序 AppID；缺 AppSecret、消息推送 Token/权限、公网回调与开发者工具配置。测试账号管理员需完成平台配置后执行真机六步验收。
- 仅支持 JSON 明文文本；XML 或加密模式、支付宝及其他消息类型不在本探针内。

### 回滚

- 停用微信消息推送回调并撤销本分支应用代码；可空新列可保留，不影响 V0.2 旧消息。若必须回滚 schema，先确认没有真实入站或发送状态记录，再删除唯一索引与两列。

## v0.2.1 - 2026-09-25

- 修正开发/测试专用关联订单：保持订单上下文可见，但演示订单改为待支付、实付 0；再次运行 seed 会修正旧演示订单。避免 `vehicle_001` 的 3400 元演示金额被现有托管经营收入汇总计入。
- 增加 seed 契约断言。V0.2 首次合并后的生产流水线在全量后端测试 543/544 时发现这一污染，部署步骤均未执行；本补丁以全量 CI 重新通过为发布门禁。

## v0.2.0 - 2026-09-25

### 版本定位

在现有 PC 管理后台交付可实际操作的统一接待单页，并以 development/test-only seed 跑通本地演示闭环。沿用 V0.1 模型，不扩展客服领域模型。

### 新增功能

- 新增 `内容与社区 → 统一接待` 入口和 `/customer-service/reception` 路由。
- 新增开放会话列表、消息时间线、模拟人工回复、Inquiry 编辑/确认、关联订单查看和关闭会话操作。
- 新增 PC 会话 API 客户端、页面数据类型和最小页面逻辑。
- 新增 3 个模拟来源的开发/测试 seed；所有微信、支付宝来源和回复均明确标记为模拟。

### 数据库与 API 变更

- 没有新增模型、表、字段或 migration；继续使用 V0.1 的 4 个模型和 6 个后台 API。
- seed 新增 3 个客户身份、3 个开放会话、5 条初始消息、1 条 Inquiry 和 1 个复用既有订单模型的演示订单。
- 不改变现有订单、支付、履约或退款行为。

### 本版本同步文档

- `docs/modules/unified-reception/V0.2-PC-INBOX.md`
- `docs/项目现状总览.md`
- `docs/contract-sync.md`
- `docs/modules/unified-reception/CHANGELOG.md`

### 验证证据

- PostgreSQL 16.15 隔离实例连接成功，120 个 migration 已应用且无待执行项。
- V0.1 migration 已在数据库确认；seed 落库数量为 3/3/5/1。
- 后端数据库契约 5 项、PC API 2 项、页面逻辑 3 项、路由 4 项、导航 47 项通过。
- 后端类型检查和 PC production build 通过。
- 本地浏览器实际完成登录、模拟回复、Inquiry 确认、订单跳转和会话关闭；开放会话由 3 变 2，控制台无 error。

### 兼容与未交付边界

- 不包含真实微信/支付宝进线或出站消息，不包含 AI、WebSocket、SLA、客服队列和 Inquiry 转订单。
- 模拟回复只写本地会话消息，不代表渠道发送成功。
- seed 仅允许在 development/test 环境执行。

### 回滚说明

- 删除 PC 路由、导航、页面、API 客户端和本版本 seed 调用即可回滚应用层。
- V0.2 没有数据库结构变更，不需要回滚 migration；隔离环境演示数据可通过重新 seed 重置。

## v0.1.0 - 2026-09-25

### 版本定位

统一接待 MVP 的领域骨架。建立可供后续 PC Inbox 和渠道适配器复用的数据与后台 API 边界，不包含真实渠道收发。

### 新增功能

- 新增 `CustomerIdentity`，使用 `channel + externalId` 唯一标识渠道内客户，可空关联现有 `Account`。
- 新增 `Conversation`，当前仅支持 `open / closed`，可空关联现有租赁 `Order` 作为只读上下文。
- 新增 `ConversationMessage`，区分 `inbound / outbound` 方向及客户、后台账号、系统作者。
- 新增 `Inquiry`，一个会话最多一条，支持 `collecting / confirmed / cancelled`。
- 新增后台会话列表、详情、上下文、人工回复、幂等关闭和 Inquiry 更新接口。
- 后台写操作复用 `AdminAuditLog`，接口复用 `content.customer_service.manage` 权限。

### 数据库变更

- Migration：`20260925090000_unified_reception_mvp`。
- 新增表：`CustomerIdentity`、`Conversation`、`ConversationMessage`、`Inquiry`。
- 仅向 `Account` 和 `Order` 增加反向 Prisma relation；未修改现有订单、支付、履约字段或状态机。

### API 变更

- `GET /api/admin/v1/conversations`
- `GET /api/admin/v1/conversations/{id}`
- `GET /api/admin/v1/conversations/{id}/context`
- `POST /api/admin/v1/conversations/{id}/replies`
- `POST /api/admin/v1/conversations/{id}/close`
- `PATCH /api/admin/v1/conversations/{id}/inquiry`

### 本版本同步文档

- `docs/项目现状总览.md`
- `docs/contract-sync.md`
- `跨端共享业务定义.md`
- `docs/文档索引.md`

### 验证证据

- Prisma Client 生成通过。
- Prisma schema 校验通过。
- 后端 TypeScript 类型检查通过。
- 后台权限映射单测 1 项通过。
- `git diff --check` 通过。
- 数据库运行态契约测试已编写，但当前开发机缺少有效 PostgreSQL 测试库且没有 Docker 命令，尚未执行；不得将其记为通过。

### 兼容与未交付边界

- 不包含 AI、WebSocket、SLA、分派队列、微信消息接入、支付宝消息接入或 PC Inbox 页面。
- 既有 `UserFeedbackTicket` 保持原契约，没有迁移、合并或自动同步。
- `Order` 仅提供可空上下文关系；本版本不实现 Inquiry 转订单。

### 回滚说明

- 回滚应用代码前，应先停止使用新会话接口。
- 数据库回滚需删除四个新增表及对应索引、外键；四个表不承载既有订单和支付事实。
- 不需要回滚或重算 `Order`、`Payment`、`UserFeedbackTicket` 数据。

### 代码版本

- Feature branch：`feature/unified-reception-mvp`
- 初始功能提交：`ddefe4e`
