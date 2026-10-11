本页聚焦 `backend/` 工程从进程启动到对外提供接口的**运行时骨架**：技术栈选型、配置与环境校验、Fastify 插件装配、路由命名空间挂载顺序、统一响应与错误契约、限流、日志脱敏、静态上传策略、Prisma 客户端与运行期守卫、后台任务工作者，以及 Docker 化的启动链路。业务域的具体接口语义与数据模型不在本页范围内，分别见 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) 与 [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi)。

Sources: [backend/src/index.ts](backend/src/index.ts#L1-L23), [backend/src/app.ts](backend/src/app.ts#L103-L277)

## 运行时技术栈与进程启动链路

后端是一个 **Node.js ESM 单进程 Fastify 服务**，通过 TypeScript 的 `NodeNext` 模块解析直接运行编译产物。开发态用 `tsx watch src/index.ts` 热重启，生产态先 `tsc -p tsconfig.json` 产出 `dist/`，再由 `node dist/src/index.js` 启动；编译目标为 ES2022，`type: module` 决定了所有内部导入必须显式带 `.js` 后缀。核心依赖为 Fastify 5、`@prisma/client` 6、`zod`、`nanoid`、`bcryptjs`，以及配套的 `@fastify/cors`、`@fastify/jwt`、`@fastify/multipart`、`@fastify/rate-limit`、`@fastify/static`。

Sources: [backend/package.json](backend/package.json#L6-L20), [backend/package.json](backend/package.json#L24-L39), [backend/tsconfig.json](backend/tsconfig.json#L1-L19)

进程入口有两条，职责刻意分开：`server.ts` 只做 `createApp()` + `listen`，不带任何后台任务，适合纯 HTTP 场景与测试；`index.ts` 则在 `buildApp` 之后**追加启动五个后台工作者**再监听端口。也就是说“worker 只在真正的服务进程里跑”，测试或脚本引用 `buildApp` 不会意外拉起定时任务。`createApp()` 本身只是 `buildApp(getConfig())` 的一层语法糖，配置在构建 App 时一次性读取并做安全校验。

Sources: [backend/src/server.ts](backend/src/server.ts#L1-L11), [backend/src/index.ts](backend/src/index.ts#L9-L22), [backend/src/app.ts](backend/src/app.ts#L275-L277)

启动链路可用下图概括：

```mermaid
flowchart TD
  A["env.ts: zod 解析 process.env"] --> B["getConfig(): 组装 AppConfig"]
  B --> C["validateSecurityConfig(): 生产环境强校验"]
  C --> D["Fastify 实例 + safeLoggerOptions"]
  D --> E["注册插件: cors / rate-limit / multipart / static"]
  E --> F["注册 prisma / response / auth 插件"]
  F --> G["注册回调路由与健康检查"]
  G --> H["挂载 /api、/api/admin、/api/ops 三个命名空间"]
  H --> I["index.ts: 启动 5 个后台 worker"]
  I --> J["listen 0.0.0.0:PORT"]
```

Sources: [backend/src/index.ts](backend/src/index.ts#L9-L22), [backend/src/app.ts](backend/src/app.ts#L157-L272)

## 配置加载与环境安全校验

配置分三层：`config/env.ts` 是**唯一**读取 `process.env` 的地方，用 `zod` 定义 schema 并给出默认值——没有默认值的只有 `DATABASE_URL`（`min(1)`）；`config.ts` 的 `getConfig()` 把解析结果折叠成不可变风格的 `AppConfig`；`config/security.ts` 的 `validateSecurityConfig()` 承担启动前的安全闸门。

Sources: [backend/src/config/env.ts](backend/src/config/env.ts#L1-L27), [backend/src/config.ts](backend/src/config.ts#L4-L28)

安全校验有两条硬规则在**生产环境**强制生效：`JWT_SECRET` 必须至少 32 位且不能是 `dev_access_secret_replace_me`、`daodao-dev-jwt-secret` 这类内置口令；`CORS_ALLOWED_ORIGINS` 必须非空，且每个来源都必须是完整的 `http/https` 来源——禁止通配符、禁止携带路径、凭证或查询参数。该校验同时出现在 `getConfig()` 和 `buildApp()` 中，因此即使测试代码直接调用 `buildApp` 传入伪造配置，也会在构建阶段抛错。开发环境则允许空白名单，此时 CORS 放行依据退化为环境判断。

Sources: [backend/src/config/security.ts](backend/src/config/security.ts#L1-L15), [backend/src/app.ts](backend/src/app.ts#L104-L119), [backend/tests/security-config.test.ts](backend/tests/security-config.test.ts#L4-L17), [backend/tests/cors.contract.test.ts](backend/tests/cors.contract.test.ts#L67-L70)

环境变量字段及其运行时语义汇总如下，全部定义在冻结的 schema 中：

| 变量 | 默认值 | 运行时作用 |
|---|---|---|
| `NODE_ENV` | `development` | 决定日志级别、CORS 策略与限流 key 生成 |
| `PORT` | `3001` | HTTP 监听端口 |
| `DATABASE_URL` | 必填 | Prisma 连接串 |
| `JWT_SECRET` | `dev_access_secret_replace_me` | JWT 签名密钥，生产强校验 |
| `CORS_ALLOWED_ORIGINS` | 空 | 生产必填的白名单来源 |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | 刷新令牌有效期 |
| `UPLOAD_BASE_DIR` | `./storage/uploads` | 本地上传根目录与静态托管根 |
| `PUBLIC_BASE_URL` | `http://127.0.0.1:3001` | 拼接公开资源 URL |
| `OSS_*` | 见 schema | 对象存储接入参数 |

Sources: [backend/src/config/env.ts](backend/src/config/env.ts#L6-L24)

根级 `.env.example` 还并列了跨工程公共变量与敏感项（支付密钥路径、微信/君子签凭证、回调密钥等），这些敏感值只落服务器或忽略的环境文件，不进版本库。

Sources: [backend/.env.example](backend/.env.example#L1-L55), [backend/.env.example](backend/.env.example#L31-L51)

## Fastify 插件基础设施

`buildApp()` 内注册的插件决定了所有路由共享的横切能力，注册顺序有实际意义——CORS 与限流先于业务插件，静态托管先于响应插件，认证插件最后装配以便装饰 `app.jwt` 与 `app.authenticate`。

Sources: [backend/src/app.ts](backend/src/app.ts#L112-L163)

**CORS** 以白名单模式注册：有配置来源时严格回显白名单，无配置且非生产时退化为放行；`credentials: true` 允许携带凭证，并通过 `exposedHeaders: ['X-Request-Id']` 让前端能读到请求追踪 ID，方法集合覆盖到 `PATCH` 与 `DELETE`。

Sources: [backend/src/app.ts](backend/src/app.ts#L112-L119), [backend/tests/cors.contract.test.ts](backend/tests/cors.contract.test.ts#L16-L34)

**速率限制**采用 `global: false` + `hook: 'preHandler'`，即全局默认不限流，只有显式声明 `config.rateLimit` 的路由才受管。默认 key 生成器按“契约测试租户 → 账号 → IP”优先级取键：非生产环境下若请求头带 `x-contract-test`，则以该命名空间作桶名（隔离契约测试互不干扰）；否则用已认证账号 `account:<sub>`，匿名则退化为 `ip:<ip>`。超限统一返回 429 并附带 `Retry-After`。

Sources: [backend/src/app.ts](backend/src/app.ts#L121-L141), [backend/tests/rate-limit-account.test.ts](backend/tests/rate-limit-account.test.ts#L6-L33)

**multipart** 限制单文件、单请求，`fileSize` 上限 10MB；**静态托管**将 `UPLOAD_BASE_DIR` 挂到 `/uploads/` 前缀，并通过 `allowedPath: isPublicUploadPath` 在静态层就拦截私有凭证目录，`decorateReply: false` 避免污染 reply。本地目录在注册前用 `mkdirSync(..., { recursive: true })` 预建。

Sources: [backend/src/app.ts](backend/src/app.ts#L143-L156), [backend/src/lib/public-upload-policy.ts](backend/src/lib/public-upload-policy.ts#L1-L7)

核心插件职责对照表：

| 插件 | 文件 | 装饰/钩子 | 职责 |
|---|---|---|---|
| `prismaPlugin` | `plugins/prisma.ts` | `app.decorate('prisma')` + `onClose` | 启动连接、关闭断开 |
| `responsePlugin` | `plugins/response.ts` | `onSend` + `setErrorHandler` | 注入 `X-Request-Id`、统一错误体 |
| `authPlugin` | `plugins/auth.ts` | `app.authenticate` | 注册 JWT 并暴露鉴权 preHandler |

Sources: [backend/src/plugins/prisma.ts](backend/src/plugins/prisma.ts#L1-L11), [backend/src/plugins/response.ts](backend/src/plugins/response.ts#L1-L47), [backend/src/plugins/auth.ts](backend/src/plugins/auth.ts#L1-L11)

`authPlugin` 仅负责注册 `@fastify/jwt` 并暴露一个调用 `request.jwtVerify()` 的 `authenticate`；真正把用户读写到 `request.user` 的是 JWT 插件本身。Fastify 的类型增强集中在 `types/fastify.d.ts`，为 `FastifyInstance` 补上 `authenticate`、`prisma`，并为 `@fastify/jwt` 声明 payload/user 形状（含 `sub`、`phone`、`userType`、`roles`）。

Sources: [backend/src/plugins/auth.ts](backend/src/plugins/auth.ts#L4-L10), [backend/src/types/fastify.d.ts](backend/src/types/fastify.d.ts#L1-L27)

## 路由命名空间与挂载顺序

路由注册分三个命名空间，全部以 `/api` 为共同前缀。v1 客户端路由**同时**挂在根路径和 `/api` 前缀下，用于兼容既有客户端；`/api/admin` 与 `/api/ops` 各自作为独立 Fastify plugin 注册，隔离管理端与运营端的权限钩子。

Sources: [backend/src/app.ts](backend/src/app.ts#L267-L272)

```mermaid
flowchart LR
  Root["Fastify 实例"] --> V1["registerV1Routes (无前缀, 兼容)"]
  Root --> API["/api plugin"]
  Root --> ADMIN["/api/admin plugin"]
  Root --> OPS["/api/ops plugin"]
  API --> V1b["v1 客户端路由 + 合作方服务"]
  ADMIN --> AP["registerAdminActionPermissionHook"]
  AP --> AR["全部 admin 路由"]
  OPS --> OR["ops 履约/工单/商城/静态停放"]
```

Sources: [backend/src/app.ts](backend/src/app.ts#L165-L265)

管理端命名空间在挂载任何路由前先 `registerAdminActionPermissionHook(instance)`，该钩子对每个请求先 `authenticate`，再把 `方法 + 归一化路径 + 请求体` 映射为动作码（如 `orders.amount.adjust`、`finance.refunds.review`），查不到动作码直接 403。这是一种**默认拒绝**的集中式鉴权模型：路由只要落在 `/api/admin` 下，就必须在规则表中有对应条目才可访问。权限动作码清单以规则数组形式内联维护。

Sources: [backend/src/routes/admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L10-L141), [backend/src/routes/admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L143-L154)

回调类路由（支付通知、微信客服消息、电子签回调、健康检查）在三个命名空间之外、以根路径直接注册，因为它们必须暴露在无鉴权前缀下接受第三方回调。支付与退款通知被包进一个独立 `scope`，在 scope 内**移除默认 JSON 解析器**，改用 `parseAs: 'string'` 的原始体解析器，确保验签基于原始 UTF-8 报文；每条回调路由再单独声明 `keyGenerator: callback-ip:<ip>` 与 `max: 300` 的独立 IP 桶，保留渠道重试的较高额度。

Sources: [backend/src/app.ts](backend/src/app.ts#L160-L163), [backend/src/routes/payment-notifications.ts](backend/src/routes/payment-notifications.ts#L17-L33), [backend/tests/rate-limit-route-matrix.test.ts](backend/tests/rate-limit-route-matrix.test.ts#L31-L35)

高风险写接口采用“路由级限流声明”，并由契约测试以源码断言形式锁定矩阵，防止后续改动悄悄移除限额：

| 路由 | 限额 |
|---|---|
| `POST /v1/auth/send-code` | max 10 / 分钟 |
| `POST /v1/auth/refresh-token` | max 30 / 分钟 |
| `POST /v1/orders` | max 60 / 分钟 |
| `POST /v1/payments` | max 60 / 分钟 |
| `POST /v1/payments/transfer-proof` | max 20 / 分钟 |
| `POST /v1/upload/identity-document` | max 10 / 分钟 |
| `POST /v1/campsites/bookings` | max 60 / 分钟 |
| `POST /v1/community/upload/image` | max 20 / 分钟 |
| 支付/退款回调 | max 300 / 分钟（独立 IP 桶） |

Sources: [backend/tests/rate-limit-route-matrix.test.ts](backend/tests/rate-limit-route-matrix.test.ts#L7-L35), [backend/src/routes/v1/auth.ts](backend/src/routes/v1/auth.ts#L182-L186)

## 统一响应信封与错误处理契约

后端对外只有两种响应形状：成功通过 `lib/response.ts` 的 `success()` 统一封装为 `{ code: 0, message, data }`（`lib/api-response.ts` 的 `ok()` 是等价实现的遗留副本）。错误则完全交给 `responsePlugin` 的 `setErrorHandler` 集中处理，业务代码只需 `throw`。

Sources: [backend/src/lib/response.ts](backend/src/lib/response.ts#L1-L7), [backend/src/lib/api-response.ts](backend/src/lib/api-response.ts#L1-L8), [backend/src/plugins/response.ts](backend/src/plugins/response.ts#L12-L46)

错误处理的三个设计要点：**状态码归一化**——`ZodError` 或 Fastify 校验错误一律 400，携带合法整数 `statusCode` 的透传，`code === '429'` 归一为 429，其余全部落到 500；**消息脱敏**——非业务异常永不回显原始 `message`，改用 `publicErrorMessage(statusCode)` 的固定文案，只有显式构造的 `BusinessHttpError` 且状态码 < 500 时才回显业务消息；**诊断不外泄**——日志里只记录 `requestId/statusCode/category/route`，注释明确说明异常 message、stack、cause 可能含 SQL、凭证或第三方响应，因此不进入日志。

Sources: [backend/src/plugins/response.ts](backend/src/plugins/response.ts#L14-L46), [backend/src/lib/http-error.ts](backend/src/lib/http-error.ts#L1-L22), [backend/tests/error-response.test.ts](backend/tests/error-response.test.ts#L54-L87)

`X-Request-Id` 通过 `onSend` 钩子写入每个响应（含成功响应），且每个请求的 ID 唯一，测试验证了成功与失败响应的 ID 不相同。业务代码抛出 4xx 若只是伪造 `statusCode` 的普通 `Error`，其原始消息仍不会外泄，只有 `createBusinessHttpError()` 构造的异常才被视为“可信业务异常”。

Sources: [backend/src/plugins/response.ts](backend/src/plugins/response.ts#L6-L10), [backend/tests/error-response.test.ts](backend/tests/error-response.test.ts#L27-L34), [backend/tests/error-response.test.ts](backend/tests/error-response.test.ts#L70-L87)

## 安全日志与请求追踪

日志安全由 `safeLoggerOptions` 集中定义，随 Fastify 实例注入。请求序列化器 `serializeRequestForLog` 只输出 `method` 与**路由模板**（`routeOptions.url`，未匹配时为 `[未匹配路由]`），刻意丢弃原始 URL、查询串、请求体与请求头；`redact` 列表覆盖 `authorization`、`cookie`、`password`、`token`、`accessToken`、`refreshToken`、`phone`、`identityNumber`、`licenseNumber`，并同时以无前缀、`*.` 通配前缀与 `req.headers.*` 三种路径形态屏蔽，命中处用 `[已脱敏]` 替换。

Sources: [backend/src/lib/safe-logger.ts](backend/src/lib/safe-logger.ts#L1-L24), [backend/src/app.ts](backend/src/app.ts#L105-L110)

日志级别随环境切换：`development` 为 `info`，其余为 `warn`。这套脱敏在有专门契约测试兜底——测试注入含 SQL/密码/路径/查询/头/体敏感值的请求，断言日志中**不出现任何明文秘密**，但仍能定位到 `X-Request-Id`。

Sources: [backend/src/app.ts](backend/src/app.ts#L106-L109), [backend/tests/error-response.test.ts](backend/tests/error-response.test.ts#L38-L52)

## 静态资源与公开上传策略

本地文件托管与“哪些路径可公开读取”由 `lib/public-upload-policy.ts` 统一裁决。`isPublicUploadPath()` 先把路径解码并归一化分隔符与大小写，再逐段检查是否以财务/寄售前缀开头（`supplier-settlement-`、`supplier-recovery-`、`mall-consignment-`、`mall-transfer-`），命中任一即判定为**私有**，静态托管层直接拒绝，历史公开地址同样被拦。

Sources: [backend/src/lib/public-upload-policy.ts](backend/src/lib/public-upload-policy.ts#L1-L7)

上传侧还有一道主动内容拦截：`isActiveUpload()` 依据扩展名黑名单（`.html/.svg/.js/.xml/.php` 等）、MIME 黑名单（`text/html`、`image/svg+xml`、`application/javascript` 等）以及**前 512 字节魔数/前缀探测**（`<!doctype html`、`<html`、`<?xml`、`<svg`）三重判定，命中即在上传阶段拒绝，避免主动内容落入公开路径。

Sources: [backend/src/lib/public-upload-policy.ts](backend/src/lib/public-upload-policy.ts#L9-L24)

`persistMultipartUpload()` 是统一的上传落盘入口：先做主动内容与白名单 MIME 校验，再对图片/视频做魔数校验；媒体类走 OSS 优先存储，OSS 短暂不可用时回退本地并写入 `mirrorStatus = 'pending'`；公开路径在 OSS 可用时使用 OSS 直链，否则拼本地的 `PUBLIC_BASE_URL`；最后统一写 `FileAsset` 记录。私有路径不返回公开 URL。

Sources: [backend/src/lib/upload-asset.ts](backend/src/lib/upload-asset.ts#L25-L151)

## Prisma 客户端与运行期数据守卫

Prisma 客户端是 `lib/prisma.ts` 导出的**模块级单例**，在模块求值时即实例化。关键守卫在于：当检测到 `VITEST` 或 `NODE_ENV === 'test'` 时，会调用 `assertTestDataMutationAllowed()`。该守卫要求环境变量同时满足三条件才放行——`NODE_ENV` 属于 `development/test`、`ALLOW_TEST_DATA_MUTATION === 'true'`、且 `DATABASE_URL` 指向的库名以 `_test` 结尾；任一不满足即抛错。这样把“测试数据写入”限制在隔离测试库上，避免误改开发/生产库。

Sources: [backend/src/lib/prisma.ts](backend/src/lib/prisma.ts#L1-L9), [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29)

`prismaPlugin` 负责生命周期：启动时 `await prisma.$connect()` 并将单例装饰为 `app.prisma`，`onClose` 钩子中 `$disconnect()`。健康检查路由 `/ready` 也直接复用同一连接做 `SELECT 1` 探活。

Sources: [backend/src/plugins/prisma.ts](backend/src/plugins/prisma.ts#L4-L11), [backend/src/routes/health.ts](backend/src/routes/health.ts#L5-L11)

## 后台任务工作者运行时

所有后台任务都遵循同一套**轮询式 worker 模式**：`setInterval` 定时触发、`busy` 布尔量做重入保护（上一轮未结束则跳过本轮）、`timer.unref()` 避免阻塞进程退出、`app.addHook('onClose')` 清理定时器、异常仅告警不中断（下一周期自然重试）。任务状态一律持久化到数据库而非内存队列，因此单进程重启后意图可恢复——这也是为什么没有引入 Redis 或消息队列。

Sources: [backend/src/services/notification-worker.ts](backend/src/services/notification-worker.ts#L9-L27), [backend/src/services/order-timeout-worker.ts](backend/src/services/order-timeout-worker.ts#L51-L62)

| 工作者 | 周期 | 触发条件 | 核心职责 |
|---|---|---|---|
| `startNotificationWorker` | 5s | 始终 | 投递 `NotificationMessage` 队列（状态即队列） |
| `startOrderTimeoutWorker` | 60s | 始终 | 支付超时订单自动取消并生成原路退款 |
| `startMallReservationWorker` | 60s | 始终 | 释放过期销售占用；有资金/履约义务时转人工复核 |
| `startMediaUploadSessionCleanupWorker` | 60s | 始终 | 清理过期上传会话对象（先查引用再删除） |
| `startContractWorker` | 30s | `JUNZIQIAN_APP_KEY` 存在 | 同步君子签合同状态、修复粘滞记录 |

Sources: [backend/src/services/notification-worker.ts](backend/src/services/notification-worker.ts#L9-L27), [backend/src/services/order-timeout-worker.ts](backend/src/services/order-timeout-worker.ts#L51-L62), [backend/src/services/mall-reservation-worker.ts](backend/src/services/mall-reservation-worker.ts#L27-L40), [backend/src/services/media-upload-session-worker.ts](backend/src/services/media-upload-session-worker.ts#L16-L35), [backend/src/services/electronic-contract-worker.ts](backend/src/services/electronic-contract-worker.ts#L4-L25)

几个工作者体现了明确的**并发安全**取向。订单超时取消对每个候选订单开启 `$transaction`，先 `SELECT ... FOR UPDATE` 行锁再复检条件（防止并发下重复取消），随后同步释放车辆锁、置超时支付为失败、按净已付额生成退款、写订单状态日志与系统审计日志，`actorId` 记为 `system`。商城占用释放同样先锁销售订单行，并在检测到已收款/已退款/非草稿状态时**不自动释放**而是标记 `requiresReview` 转人工。

Sources: [backend/src/services/order-timeout-worker.ts](backend/src/services/order-timeout-worker.ts#L7-L48), [backend/src/services/mall-reservation-worker.ts](backend/src/services/mall-reservation-worker.ts#L4-L25)

电子合同工作者有一条针对“进程在发送与记录结果之间宕机”的显式处理：把超过 180 秒仍处于 `sending` 的记录标记为 `uncertain` 并写入 `SEND_REQUIRES_RECONCILIATION` 错误码，注释说明**绝不静默重试**未知结果的发送，必须人工对账；随后按优先级取最多 5 条待同步记录推进。媒体清理工作者则先检查业务引用，失败项进入 `retryable` 列表等待下轮重试。

Sources: [backend/src/services/electronic-contract-worker.ts](backend/src/services/electronic-contract-worker.ts#L10-L21), [backend/src/services/media-upload-session-worker.ts](backend/src/services/media-upload-session-worker.ts#L4-L14)

## 健康检查与就绪探针

健康检查分两级：`/health` 是无依赖的存活探针，直接返回 `{ status: 'ok' }`；`/ready` 是就绪探针，先执行 `SELECT 1` 确认数据库可达，成功再返回 `{ status: 'ready' }`。生产发布脚本正是轮询 `/ready`（在宿主机侧经由反代到 `127.0.0.1:3101`），并解析 `data.status` 是否等于 `ready` 来判断新版本是否真正可用。

Sources: [backend/src/routes/health.ts](backend/src/routes/health.ts#L5-L11), [deploy/server-release.sh](deploy/server-release.sh#L117-L124), [docs/development-environment.md](docs/development-environment.md#L78-L80)

本地与 CI 都依赖同一探针：`scripts/wait-for-backend.mjs` 默认请求 `http://127.0.0.1:3001/ready`，2 秒一次轮询直到成功或超时（默认 120 秒），用于容器/进程启动后等待后端就绪。

Sources: [scripts/wait-for-backend.mjs](scripts/wait-for-backend.mjs#L1-L19)

## Docker 运行时与启动顺序

后端镜像分两层构建：`Dockerfile.base` 基于 `node:24-alpine` 仅安装 `openssl`、`libc6-compat` 运行时依赖，得到 `daodao-backend-base:24-alpine`；业务 `Dockerfile` 从该 base 出发，`npm ci` 安装依赖、`prisma generate`、拷贝源码与测试后用 `tsc -p tsconfig.build.json` 编译，`CMD` 执行入口脚本。base 由 `scripts/docker-prepare-backend-base.mjs` 幂等准备（已存在则跳过）。

Sources: [backend/Dockerfile.base](backend/Dockerfile.base#L1-L5), [backend/Dockerfile](backend/Dockerfile#L1-L27), [scripts/docker-prepare-backend-base.mjs](scripts/docker-prepare-backend-base.mjs#L4-L24)

容器启动入口 `docker-backend-entrypoint.mjs` 的语义是**先迁移再开服**：同步执行 `npx prisma migrate deploy`，成功后 `node dist/src/index.js`；任一步失败则打印对账提示并以非零码退出。这样保证“迁移失败不对外提供流量”，与发布脚本里“迁移后再 recreate 容器”的顺序一致。

Sources: [backend/docker-backend-entrypoint.mjs](backend/docker-backend-entrypoint.mjs#L11-L21)

`docker-compose.yml` 定义 `postgres` 与 `backend` 两个服务：Postgres 16-alpine 带 `pg_isready` 健康检查（5s 间隔、20 次重试），backend 通过 `depends_on: condition: service_healthy` 等待数据库就绪再启动；后端容器内固定监听 3001，并把四类私有媒体目录挂到命名卷（uploads、private-contracts、private-vehicle-acceptance、private-cooperation-finance），数据库数据单独落卷。

Sources: [docker-compose.yml](docker-compose.yml#L1-L78)

生产反代侧，只有回调、运营、上传与版本探测等特定前缀被 `nginx-routes.conf` 转发到 `127.0.0.1:3101`（生产后端仅绑定回环），并针对回调限制请求体大小。

Sources: [deploy/nginx-routes.conf](deploy/nginx-routes.conf#L1-L40)

## 构建与代码组织约束

有两处工程约束值得中级开发者留意。其一，`src/modules/**`（含 `auth/health/stores` 三处较早实现）被 **tsconfig 与 tsconfig.build 排除**在编译之外，属于历史遗留目录，运行时不会进入产物；项目现状文档也把 `modules/auth` 旧实现列为清理项。真正的认证路由在 `routes/v1/auth.ts`。

Sources: [backend/tsconfig.json](backend/tsconfig.json#L17-L19), [backend/tsconfig.build.json](backend/tsconfig.build.json#L1-L5), [docs/项目现状总览.md](docs/项目现状总览.md#L13-L13)

其二，后端测试经 `scripts/run-backend-tests.mjs` 统一入口执行，Vitest 配置强制 `fileParallelism: false` 且 `singleFork: true`——因为契约测试共享同一个 seeded 数据库，不能并行跑文件；另有一份 `vitest.daily-unit.config.ts` 专门隔离不依赖数据库的纯计价单元测试。

Sources: [backend/package.json](backend/package.json#L12-L14), [backend/vitest.config.ts](backend/vitest.config.ts#L1-L18), [backend/vitest.daily-unit.config.ts](backend/vitest.daily-unit.config.ts#L1-L4)

CI 的 `quality-gate` 工作流复用了本页描述的运行时契约：起一个临时 Postgres，`prisma:deploy` + `prisma:seed` 后跑后端测试，再用 `tsx` 启动真实后端并等待 `/ready`，随后跑移动端/小程序真实 API 检查与 H5 构建。发布流程与宝塔部署细节见 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng)，本地可复现性见 [Docker 化与本地可复现性](24-docker-hua-yu-ben-di-ke-fu-xian-xing)。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L33-L101)

## 小结与阅读衔接

后端运行时是一套**约定重于配置**的单进程骨架：环境变量经 zod 收敛为 `AppConfig` 并过安全闸门，Fastify 通过插件组合出 CORS/限流/上传/静态/鉴权/Prisma/响应七类横切能力，三个命名空间各自挂载并复用集中式鉴权钩子，横向的错误、日志、请求追踪由少数几个 lib 文件统一收口，后台任务用“数据库即队列 + setInterval 轮询 + 持久化重试”替代外部中间件，最后用 Docker 入口脚本强制“先迁移后开服”。理解这条链路后，建议继续阅读 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) 了解路由如何映射到业务契约，[认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing) 了解 `authenticate` 与权限动作码的完整判定，以及 [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi) 了解 `app.prisma` 背后的数据层。