# 统一接待模块版本变动记录

本文只记录统一接待模块已经进入代码、迁移、契约或正式项目文档的变动。规划中的微信、支付宝渠道接入和 PC Inbox 不提前记为已交付。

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
