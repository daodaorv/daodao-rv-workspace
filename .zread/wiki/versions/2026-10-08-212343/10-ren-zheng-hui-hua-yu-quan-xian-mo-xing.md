本页聚焦后端 `Account` 身份体系、JWT 访问令牌 + 不透明刷新令牌的会话模型、基于 `actionCode` 的 RBAC 权限目录，以及管理端"路由规则匹配 → 权限校验 → 数据范围裁剪 → 高风险二次确认 → 审计落库"的完整授权执行链，并说明四个端（PC 管理端、移动管理端、小程序、H5）如何在前端投影这套模型。所有结论均以仓库内可验证的实现为依据。

## 运行装配：插件链与安全基线

认证能力的装配发生在 `buildApp` 中：先注册 CORS、全局限流、multipart、静态资源，再依次注册 `prismaPlugin`、`responsePlugin`、`authPlugin`。`authPlugin` 通过 `@fastify/jwt` 注入密钥，并在实例上装饰出 `app.authenticate`，其实现仅是对 `request.jwtVerify()` 的薄封装，因此它只负责"票据有效性"，不承担权限判定。随后 `registerPaymentNotifications`、`registerWechatCustomerMessageRoutes`、`registerHealthRoutes`、`registerElectronicContractCallback` 属于无鉴权的回调/公开面。
Sources: [auth.ts](backend/src/plugins/auth.ts#L1-L11), [app.ts](backend/src/app.ts#L120-L190)

路由被拆成三个前缀域装配：无前缀的 `registerV1Routes(app)`、`/api` 前缀的 `registerV1RoutesPlugin`、`/api/admin` 前缀的 `registerAdminRoutesPlugin`（其首行即调用 `registerAdminActionPermissionHook`），以及 `/api/ops` 前缀的 `registerOpsRoutesPlugin`。这一分层意味着"认证"是全站共享能力，而"逐操作授权"只挂在 `/api/admin` 子树，`/api/ops` 与 C 端 `/api` 各自走自身的 `preHandler`。
Sources: [app.ts](backend/src/app.ts#L200-L275)

全局限流以 `global: false` 注册，仅在显式声明 `config.rateLimit` 或路由级钩子处生效；其 `keyGenerator` 优先使用契约测试头 `x-contract-test`（非生产环境），其次按已登录账号 `account:<id>` 聚合，最后回退到 `ip:<ip>`——因此**限流键的粒度会随 JWT 存在与否而改变**。安全基线由 `validateSecurityConfig` 强制：生产环境下 `JWT_SECRET` 必须 ≥32 位且不能是内置默认值，`CORS_ALLOWED_ORIGINS` 必须是完整来源（禁止通配符、路径、凭证），生产环境未配置来源直接抛错。
Sources: [app.ts](backend/src/app.ts#L132-L166), [security.ts](backend/src/config/security.ts#L1-L16)

## 凭据与令牌原语

口令采用 `bcryptjs`，代价因子固定为 10，`hashPassword` / `verifyPassword`（以及 `lib/password.ts` 中重复的 `hashPassword` / `comparePassword`）是唯一入口。
Sources: [auth.ts](backend/src/lib/auth.ts#L15-L21), [password.ts](backend/src/lib/password.ts#L1-L10)

访问令牌是标准 JWT，由 `signAccessToken` 以 `expiresIn: '15m'` 签发，载荷为 `{ sub, phone, userType, roles }`；刷新令牌是**不透明随机串**，`createRefreshToken` 生成 `randomUUID()`，落库前经 `hashRefreshToken`（SHA-256）摘要，数据库仅存 `refreshTokenHash`，明文只在签发瞬间返回客户端。这一设计使刷新令牌具备"可吊销、不可反推"的属性。
Sources: [auth.ts](backend/src/lib/auth.ts#L6-L32), [tokens.ts](backend/src/utils/tokens.ts#L1-L6)

`expiresIn` 的实际取值存在两套来源：`config/env.ts` 定义了 `JWT_EXPIRES_IN`（默认 `'1h'`）与 `REFRESH_TOKEN_TTL_DAYS`（默认 30），但 `AppConfig` 只透传 `refreshTokenTtlDays`，而 `signAccessToken` 硬编码了 `15m`。因此运行时访问令牌有效期以代码内的 `15m` 为准，刷新令牌有效期以配置为准。
Sources: [env.ts](backend/src/config/env.ts#L8-L12), [config.ts](backend/src/config.ts#L13-L28)

## 账号、外部身份与数据模型

`Account` 是身份根：`phone` 唯一、`passwordHash`、`userType`（`customer` / `pc_admin` / `mobile_admin`）、`status`（默认 `active`，另有 `disabled` / `frozen`）、`roles` 为 `Json` 数组、`adminStoreId` 与 `adminOrganizationId` 承载门店/组织绑定、`inviteCode` 唯一、`referredById` 自关联构成邀请关系，另有 `riskLevel` / `riskTags` / `riskRemark` 风险画像与会员字段。
Sources: [schema.prisma](backend/prisma/schema.prisma#L10-L133)

`CustomerIdentity` 用 `[channel, externalId]` 复合唯一键把微信/支付宝等外部身份映射到 `Account`，并冗余 `displayName`、`phone`、`metadata`；`DriverLicense` 以 `accountId` 唯一一对一关联账号，`status` 默认 `pending`，为订单风控的驾照校验提供输入。
Sources: [schema.prisma](backend/prisma/schema.prisma#L163-L181), [schema.prisma](backend/prisma/schema.prisma#L592-L603)

`Session` 表即会话记录：`refreshTokenHash` 唯一、`expiresAt`、可空 `revokedAt`（为空表示有效）、级联删除于账号。
Sources: [schema.prisma](backend/prisma/schema.prisma#L581-L591)

`account-service.ts` 是账号读写的服务层，提供 `findAccountByPhone/ById/ByInviteCode`、`createCustomerAccount`（默认写入 `roles = [{ id:1, code:'normal', type:'customer' }]`、`userType:'customer'`）、`updateProfile`（头像经 `FileAssetReference` 归属校验，要求 `storageProvider:'oss'` 且 objectKey 匹配 `users/{accountId}/avatar`）。`toUserPayload` 是权限投影的关键：它归一化 `roles`，调用 `resolveRolePermissions` 得到 `permissions`，并在合作方激活时追加 `commission.earnings.self`，同时输出 `userType`、`status`、`balance`、`adminStoreId`、`adminOrganizationId` 与驾照资料——这正是前端 `permissionSet` 的数据来源。
Sources: [account-service.ts](backend/src/services/account-service.ts#L1-L122)

## 会话生命周期

会话服务 `session-service.ts` 定义了三个原语：`createSession` 生成刷新令牌并哈希入库（`expiresAt = now + ttlDays`），再签发访问令牌；`rotateSession` 以哈希查会话，校验未吊销且未过期，随后**吊销旧会话并签发全新会话**（令牌轮换）；`revokeSession` 按哈希吊销。轮换语义决定了同一刷新令牌只能使用一次，重放会因 `revokedAt` 非空而失败。
Sources: [session-service.ts](backend/src/services/session-service.ts#L1-L76)

```mermaid
sequenceDiagram
  participant C as 客户端
  participant A as /v1/auth/*
  participant S as session-service
  participant D as DB(Session)
  C->>A: login(phone,password)
  A->>A: findAccountByPhone + verifyPassword(bcrypt)
  A->>A: 校验 status === 'active'
  A->>S: createSession(account, ttl)
  S->>S: createRefreshToken() + hashRefreshToken(sha256)
  S->>D: insert Session{refreshTokenHash, expiresAt}
  S->>S: signAccessToken(sub,phone,userType,roles, 15m)
  S-->>C: { token, refreshToken, user }
  Note over C,A: 访问令牌过期后
  C->>A: refresh-token(refreshToken)  [限流 30/min]
  A->>S: rotateSession(refreshToken, ttl)
  S->>D: 查 hash 且 revokedAt=null 且未过期
  S->>D: 吊销旧会话
  S->>D: 建新会话
  S-->>C: { token, refreshToken }
```

## 登录入口与验证码挑战

活跃的登录路由由 `registerAuthRoutes(app, { refreshTokenTtlDays })` 实现。角色上，`issueSession` 会把 `account.roles` 原样转成会话令牌载荷中的 `roles`。密码登录对无效凭据返回 401、对非 `active` 账号返回 403；`login-with-code` 与 `reset-password` 都要求先消费对应的验证码；`username-login` 复用了手机号查询路径。
Sources: [auth.ts](backend/src/routes/v1/auth.ts#L31-L200)

验证码是**进程内内存态**挑战：`issueVerificationCode` 以 `` `${phone}:${type}` `` 为键写入 `Map`，存 `sha256(code)`、`expiresAt = now + 300000`、`attempts`，返回 `codeId` 且仅在 `NODE_ENV === 'test'` 时回显明文码；`consumeVerificationCode` 校验过期、累加尝试次数（上限 5），成功后或达上限即删除。类型名 `reset_password` 被规范化为 `reset-password`。
Sources: [auth.ts](backend/src/routes/v1/auth.ts#L118-L131)

第三方平台登录统一走 `platformIdentityLogin`：以 `channel + externalId` 在事务内 upsert `CustomerIdentity`，必要时创建账号，外层以 3 次重试兜底 `P2034`/`P2002`，最后校验 `status === 'active' && userType === 'customer'` 才签发会话。绑定类接口 `wechat-phone`、`bind-wechat-identity`、`bind-phone` 均要求 `preHandler: app.authenticate`，并在手机号/微信身份冲突时返回 409。`logout` 通过批量把该账号下未吊销会话的 `revokedAt` 置为当前时间实现"全端登出"。
Sources: [auth.ts](backend/src/routes/v1/auth.ts#L200-L410)

`modules/auth/` 下存在一套并行的旧实现（`routes.ts` / `service.ts` / `schemas.ts`），其使用 `app.prisma.refreshSession` 与默认 JWT 过期，路由同样声明为 `/v1/auth/*`，包含一套 `refresh-token` / `logout`。该目录未被 `app.ts` 装配，属于历史遗留；活跃实现以 `routes/v1/auth.ts` 为准。迁移到 `Session` 模型与 `signAccessToken(15m)` 的新实现是当前唯一生效路径。
Sources: [service.ts](backend/src/modules/auth/service.ts#L1-L140), [routes.ts](backend/src/modules/auth/routes.ts#L1-L153)

## RBAC 权限目录与角色定义

权限的"事实源"是 `system-role-service.ts`。`permissionCatalog` 为每条授权项声明 `actionCode`（如 `orders.amount.adjust`）、`moduleCode`、`label`、`dataScopeType`、可选 `riskLevel: 'high'` 与 `requiresSecondConfirm`。`dataScopeType` 取值涵盖 `platform`、`store_or_above`、`store`、`self_or_store`、`self`，它把"能不能做这个动作"与"能看到哪些数据"绑定在同一份元数据里；`pc_admin` 之外的角色集合由 `pcAdminRoleCodes` 显式枚举。
Sources: [system-role-service.ts](backend/src/services/system-role-service.ts#L1-L200)

`roleDefinitions` 定义了内置角色与其默认权限：`pc_admin` 拥有目录全集，`store_operator` 默认 `['stores.view','fulfillment.dispatch','orders.view']`，`finance_admin` 默认财务域动作集，`content_admin` 默认内容与社区动作集，另有 `mobile_admin`、`service_cleaning_executor`、`service_repair_executor`，以及 C 端 `normal`（空权限）。`resolveAccountUserTypeForRole` 把角色码映射为账号 `userType`，`isStaffApplicationRoleAllowed` 约束"员工邀请"的目标类型与角色码必须匹配。
Sources: [system-role-service.ts](backend/src/services/system-role-service.ts#L200-L260)

权限解析的核心是 `resolveRolePermissionSources` 与 `resolveRolePermissions`：先查 `AdminRolePermission` 表，若某角色存在存储记录则以记录为准（来源 `stored_role_permission`），否则回退到角色定义的默认权限（来源 `default_role_definition`）；再按 `roleCode:actionCode` 去重，未知动作码会以模块前缀兜底生成目录项。最终 `resolveRolePermissions` 返回扁平的 `actionCode[]`，即 `toUserPayload` 与授权上下文使用的 `permissions` 数组。
Sources: [system-role-service.ts](backend/src/services/system-role-service.ts#L330-L454)

| 维度 | 角色定义（代码内置） | 角色权限记录（DB） |
|---|---|---|
| 载体 | `roleDefinitions[]` | `AdminRolePermission` 表 |
| 权限来源 | `defaultPermissions` | `permissions` Json |
| 解析优先级 | 无记录时生效 | 有记录时覆盖 |
| 记录来源标记 | `default_role_definition` | `stored_role_permission` |
Sources: [system-role-service.ts](backend/src/services/system-role-service.ts#L330-L454), [schema.prisma](backend/prisma/schema.prisma#L134-L142)

## 管理端授权执行链

`/api/admin` 子树通过一个全局 `preHandler` 钩子做逐操作授权。`adminActionRules` 是一组 `{ methods?, pattern: RegExp, actionCode }` 的**有序**规则表，`resolveAdminActionCode` 先规范化路径（去查询串、去尾斜杠、剥离 `/api/admin` 前缀），再取首个"方法匹配且正则命中"的规则；对少数按 body 分流的路由（如寄售状态改为 `authorized` 时切到 `mall.consignments.review`）有前置特判，并强制把电子合同路由绑定到 `system.settings.manage`。若最终无法解析出 `actionCode`，钩子直接抛 403 `admin action permission required`——即**未登记的管理端路由默认拒绝**。
Sources: [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L1-L155)

钩子注册后，每个管理请求都要经过 `ensureAdminActionPermission` → `getAdminAuthorizationContext`。后者先执行 `ensurePcAdminUser`（要求 `request.user.userType === 'pc_admin'`），再按 `request.user.sub` 读账号、比对数据库中的 `userType`（不一致则审计并拒绝），随后用 `normalizeRoleValues` + `resolveRolePermissions` 求出权限集，最后判断 `actionCode` 是否命中；任何一步失败都会写 `AdminAuditLog`（action 固定为 `system.permission.denied`，`metadata` 携带 `actionCode`、`permissions`、角色码）后再抛 403。
Sources: [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L1-L120)

```mermaid
flowchart TD
  R[管理端请求 /api/admin/*] --> H[preHandler: app.authenticate]
  H -->|JWT 无效| E401[401 登录失效]
  H --> M[resolveAdminActionCode 规则匹配]
  M -->|无匹配| E403A[403 admin action permission required]
  M -->|命中 actionCode| C[getAdminAuthorizationContext]
  C --> U{userType === pc_admin?}
  U -->|否| AUD1[写 denied 审计] --> E403B[403]
  U -->|是| P{permissions 含 actionCode?}
  P -->|否| AUD2[写 denied 审计] --> E403C[403]
  P -->|是| D[resolveDataScope 计算数据范围]
  D --> AUTHZ[业务处理器 + ensureAdminStoreScope]
  AUTHZ -->|越权| AUD3[写 data scope denied 审计] --> E403D[403]
  AUTHZ -->|通过| OK[执行业务并写业务审计]
Sources: [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L120-L155), [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L70-L214)

## 数据范围（Data Scope）

数据范围由 `resolveDataScope` 从角色与绑定推导：含 `pc_admin` → `{ type:'platform', storeId:null }`；含 `store_operator` 或账号带 `adminStoreId` → `{ type:'store', storeId, organizationId }`；否则回退平台级。两个执行器把范围施加到查询与写入：`applyAdminStoreScopeToWhere` 在 `store` 作用域下把 `where.storeId` 强制改为受控门店，若请求显式指定了其它门店则改写为哨兵值 `__admin_scope_denied__`（查询必然空集）；`ensureAdminStoreScope` 对单条目标校验门店与组织同时匹配，不匹配即审计 `admin data scope denied` 并抛 403。
Sources: [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L34-L73), [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L140-L214)

门店运营的绑定在账号创建时确定：`resolveAdminAccountBinding` 仅对 `store_operator` 要求 `storeId`，并以门店的 `cityId` 作为 `adminOrganizationId`，非门店角色则绑定置空。
Sources: [admin-system.ts](backend/src/routes/admin-system.ts#L456-L499)

`GET /v1/system/accounts/:id/permissions` 会把上述推导完整外化为"权限解释"载荷：逐 `actionCode` 汇总 `sourceRoles` 与 `sources`（标记 `stored_role_permission` / `default_role_definition`）、`menuVisibility`（是否可见及来源角色码）、`dataScope`，以及 `highRiskMissingPermissions`（目录中标 `high` 但当前账号缺失的动作）。这既服务于前端菜单裁剪，也是权限审计的对照面。
Sources: [admin-system.ts](backend/src/routes/admin-system.ts#L395-L455)

## 高风险操作的二次确认

`permissionCatalog` 中带 `riskLevel:'high'` 与 `requiresSecondConfirm:true` 的动作，在执行层通过**服务端硬编码确认短语比对**落地，而非仅依赖前端交互。`admin-users.ts` 中把账号风险级别改为 `blocked` 时，必须先通过 `users.risk.block` 权限校验，且 `body.secondConfirmText` 必须严格等于 `'确认阻断用户下单'`。财务域同理：保证金、退款、渠道对账调整、提现审核各自在路由处以常量定义确认短语并逐字比对。
Sources: [admin-users.ts](backend/src/routes/admin-users.ts#L95-L96), [admin-users.ts](backend/src/routes/admin-users.ts#L1170-L1210)

| 动作 | 权限码 | 二次确认短语常量 |
|---|---|---|
| 阻断用户下单 | `users.risk.block` | `确认阻断用户下单` |
| 冻结/扣减/释放保证金 | `finance.guarantees.manage` | `确认冻结保证金` / `确认扣减保证金` / `确认释放保证金` |
| 创建/通过/驳回退款 | `finance.refunds.create` / `.review` | `确认创建退款单` / `确认通过退款审核` / `确认驳回退款审核` |
| 渠道对账调整凭证 | `finance.reconciliation.adjust` | `确认生成渠道对账调整凭证` |
| 提现审核 | `wallet.withdrawals.review` | `确认通过提现审核` / `确认驳回提现审核` |
Sources: [admin-users.ts](backend/src/routes/admin-users.ts#L1178), [guarantees.ts](backend/src/routes/finance/guarantees.ts#L15-L19), [refunds.ts](backend/src/routes/finance/refunds.ts#L20-L24), [reconciliation.ts](backend/src/routes/finance/reconciliation.ts#L15), [wallet-withdrawals.ts](backend/src/routes/wallet-withdrawals.ts#L13-L14)

## 审计日志与敏感字段脱敏

`AdminAuditLog` 是所有权限与状态变更的统一落点，字段包括 `module`、`action`、`actorId/actorPhone/actorName`、`targetType/targetId`、`reason`、`before/after` 与 `metadata`。写入统一走 `createAdminAuditLog`；权限拒绝路径在 `admin-helpers.ts` 内则带 `.catch(() => undefined)` 的容错写入，确保审计失败不阻断主流程判定。
Sources: [schema.prisma](backend/prisma/schema.prisma#L143-L162), [admin-system.ts](backend/src/routes/admin-system.ts#L508-L542)

脱敏策略由 `SENSITIVE_AUDIT_KEY_NAMES`（显式枚举如 `idcard`、`driverlicense`、`password`、`token`、`bankaccountno` 等）与 `SENSITIVE_AUDIT_KEY_PARTS`（`password` / `token` / `secret`）双规则驱动，命中即以 `[REDACTED]` 替换；账号邀请、密码重置等动作在写审计时对 `issuedPassword`、`password` 明确使用 `AUDIT_REDACTED_TEXT`。密码重置还会一次性吊销该账号全部有效会话，并在审计的 `after.sessionInvalidatedCount` 记录吊销数量。
Sources: [admin-system.ts](backend/src/routes/admin-system.ts#L33-L70), [admin-system.ts](backend/src/routes/admin-system.ts#L543-L640)

## 前端会话与权限投影

PC 管理端把会话固化在 `localStorage['daodao-admin-auth']`，结构为 `{ token, refreshToken, profile }`；`useAuthStore` 暴露 `permissionSet`（来自 `profile.permissions`）、`hasPermission`、`hydrate/restoreSession/login/logout`。`restoreSession` 会在 `hydrate` 后调用 `refreshProfile`，并在失败时清理本地会话。`refreshProfile` 特意在写回前重读持久化会话，以规避"刷新令牌轮换后再写回旧令牌对"的竞态。
Sources: [auth.ts](admin-console/src/stores/auth.ts#L1-L150)

请求层 `http.ts` 是前端令牌生命周期的执行者：`getAuthToken` 从本地会话取 `token` 注入 `Authorization: Bearer`；遇 401 时，若存在 `refreshToken` 则调用 `/v1/auth/refresh-token` 轮换（以 `refreshInFlight` 单飞去并发），成功后重放原请求，失败或仍 401 则清理本地会话并派发 `daodao-admin-auth-expired` 事件。
Sources: [http.ts](admin-console/src/api/http.ts#L1-L107)

路由级授权由 `router/index.ts` 的 `beforeEach` 与 `permission.ts` 协作：`canAccessRoute` 依据路由 `meta.requiresAuth`、`meta.actionCode` 或 `meta.anyActionCodes` 判定；守卫在无权限时重定向到 `getFirstAccessibleRouteLocation` 计算出的首个可访问子路由。`routes.ts` 中每条受保护路由的 `meta` 都声明了 `moduleCode`、`actionCode`（部分含 `anyActionCodes`）与 `dataScopeType`，与后端 `permissionCatalog` 一一对应。
Sources: [index.ts](admin-console/src/router/index.ts#L1-L31), [permission.ts](admin-console/src/router/permission.ts#L1-L29), [routes.ts](admin-console/src/router/routes.ts#L16-L32)

小程序端不持久化 `profile.permissions`，而以 `token` + `userInfo` 判定登录态：`request.ts` 在每请求注入 `Authorization`，401 或业务码 401 时调用 `emitAuthExpired('unauthorized')`，遇到 `404 账号不存在` 则 `emitAuthExpired('account-missing')`；`auth-session.ts` 负责清理 `token/refreshToken/userInfo/userRoles` 并广播 `auth-expired` 事件；`api/auth.ts` 的 `refreshToken` 在成功后写回新的 `token`/`refreshToken`。页面上，`usePageAuth` 组合式函数在 `onLoad` 触发 `requireLogin` 拦截并构造 `redirect`，在 `onShow` 复检以支持"登录后返回"。
Sources: [request.ts](miniprogram/utils/request.ts#L1-L182), [auth-session.ts](miniprogram/utils/auth-session.ts#L1-L14), [usePageAuth.ts](miniprogram/composables/usePageAuth.ts#L1-L121), [auth.ts](miniprogram/api/auth.ts#L203-L215)

移动管理端以 `SESSION_STORAGE_KEY = 'mobileAdminSession'` 管理会话，`session-core.mjs` 提供 `normalizeSession`（强制 `token` 为非空字符串，否则视为无效会话）、`getAccessTokenFromStorage` 等纯函数，便于在无 UI 环境下测试会话归一化逻辑。
Sources: [session-core.mjs](mobile-admin/utils/session-core.mjs#L1-L69)

## 概念关系总览

```mermaid
graph LR
  subgraph 凭据层
    P[phone + password] -->|bcrypt| PW[passwordHash]
    JWT[JWT access token 15m] 
    RT[不透明 refresh token] -->|sha256| RTH[refreshTokenHash]
  end
  subgraph 身份层
    ACC[Account: userType/status/roles]
    CI[CustomerIdentity channel+externalId]
    DL[DriverLicense status]
    ACC --- CI
    ACC --- DL
  end
  subgraph 会话层
    RTH --> SES[Session expiresAt/revokedAt]
    SES --> ACC
    JWT --> ACC
  end
  subgraph 授权层
    ACC --> ROLES[Account.roles Json]
    ROLES --> RPS[resolveRolePermissions]
    ARP[AdminRolePermission] --> RPS
    PC[permissionCatalog actionCode/dataScopeType/risk]
    RPS --> PERMS[permissions array]
    PC --> PERMS
    PERMS --> HOOK[admin-action-permissions hook]
    PC --> HOOK
    HOOK --> DS[resolveDataScope]
    HOOK --> SC[secondConfirmText]
    HOOK --> AUD[AdminAuditLog]
  end
Sources: [schema.prisma](backend/prisma/schema.prisma#L10-L181), [system-role-service.ts](backend/src/services/system-role-service.ts#L1-L454), [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L1-L155)

## 关键设计要点

会话模型是"短时效 JWT + 单次轮换不透明刷新令牌 + 数据库吊销"的组合：JWT 由 `@fastify/jwt` 做无状态校验，刷新令牌哈希化入库以支持吊销（登出、改密、账号状态变更均可批量失效）。授权模型则是"代码内置角色目录 + 数据库覆盖"+ "有序正则路由规则表"的混合体：规则表未命中即默认拒绝，天然对新增管理端路由形成"白名单"约束。数据范围与高风险二次确认都嵌在同一份 `permissionCatalog` 元数据中，使得"权限解释"接口能够精确回答"为什么这个账号能/不能做某动作、能看哪些门店数据"。
Sources: [session-service.ts](backend/src/services/session-service.ts#L1-L76), [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L120-L155), [admin-system.ts](backend/src/routes/admin-system.ts#L395-L455)

**下一步阅读**：授权链路依赖的数据源与命名空间详见 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian)；账号与权限相关的模型演进详见 [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi)；围绕这套鉴权的契约测试组织方式见 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)。