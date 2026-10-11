本页只回答一个问题：后端对外暴露的接口契约是如何被**统一约束**的。它不讲具体业务字段（那属于各业务域页面），而是聚焦三条主线——**响应外壳的单一形状**、**按受众切分的路由命名空间**、以及**以动作码为中心的权限与限流约束**。理解这三条，就能在四端任意一处读到接口调用时，立刻说出它落在哪个命名空间、需要哪种身份、会走哪条权限规则。

后端基于 Fastify 构建，所有路由在 `buildApp()` 内完成装配，并统一挂载 `cors`、`rate-limit`、`multipart`、`@fastify/static` 与三个自定义插件（`prisma`、`response`、`auth`）。契约的“外壳”与“命名空间”由这些注册顺序叠加而成，而非分散在各路由文件里。
Sources: [backend/src/app.ts](backend/src/app.ts#L103-L163)

## 契约总览：命名空间切分模型

契约体系的核心决策是**按客户端受众切分命名空间**，而不是按业务域切分。同一个业务能力（例如订单、车辆、财务）会因调用方不同而落在不同前缀下，从而复用同一份业务服务层，却在权限、数据作用域与限流上被区别对待。

下图展示四个客户端如何经由各自基址与前缀抵达三类命名空间：

```mermaid
flowchart TB
  subgraph Clients["四端客户端"]
    MP["小程序 miniprogram<br/>base = .../api"]
    AC["PC 管理端 admin-console<br/>base = .../api"]
    MA["移动管理端 mobile-admin<br/>base = .../api"]
    H5["H5 站点<br/>经 nginx /api/ 反代"]
  end

  subgraph NS["Fastify 路由命名空间"]
    V1["/api/v1/*<br/>客户与共享契约"]
    ADMIN["/api/admin/v1/*<br/>PC 管理契约"]
    OPS["/api/ops/v1/*<br/>现场履约契约"]
    ROOT["根级无前缀<br/>/health · /ready · 回调与集成"]
  end

  MP -->|"/v1/..."| V1
  AC -->|"/v1/... 与 /admin/v1/..."| V1
  AC -->|"/admin/v1/..."| ADMIN
  MA -->|"/ops/v1/..."| OPS
  H5 -->|"/api/..."| V1
  H5 --> ADMIN
  H5 --> OPS
```

这套模型的直接证据是 `buildApp()` 末尾的四行挂载：`registerV1Routes(app)` 将客户路由同时注册到根路径，随后 `registerV1RoutesPlugin` 加 `/api` 前缀、`registerAdminRoutesPlugin` 加 `/api/admin` 前缀、`registerOpsRoutesPlugin` 加 `/api/ops` 前缀。也就是说，**同一批客户路由既响应 `/v1/...`，也响应 `/api/v1/...`**；三端前端统一使用 `/api` 作为基址并按需拼接各自前缀。
Sources: [backend/src/app.ts](backend/src/app.ts#L165-L270)

## 统一响应外壳：code / message / data

所有成功响应都由 `success()` 生成固定三段式结构：`code: 0`、`message: 'success'`、`data` 承载实际业务负载。四端前端的请求层都以 `code === 0` 作为唯一成功判据，任何非 0 的 `code` 一律进入错误分支。这是跨端约定中最硬的一条——前端不需要知道 HTTP 状态码的细分语义，只需要读取这个外壳。
Sources: [backend/src/lib/response.ts](backend/src/lib/response.ts#L1-L8)

失败路径由 `responsePlugin` 的 `setErrorHandler` 统一收敛。它把 Zod 校验错误与 Fastify schema 校验错误归并为 `400`，把 `429` 映射为固定文案并追加 `Retry-After: 60`，其余状态码只在 `400–599` 之间才被采信（越界值回退为 `500`）。关键的安全约束是：**只有业务代码显式构造的 `BusinessHttpError` 才允许把原始 message 透传给客户端**，来自第三方或数据库的异常一律替换为按状态码预置的公开文案。响应体永远保持 `{ code, message, data: null }` 的形状，从不泄露 SQL、凭证或原始堆栈。
Sources: [backend/src/plugins/response.ts](backend/src/plugins/response.ts#L12-L46)

预置的公开文案集中于 `http-error.ts` 的 `publicErrorMessage()`：`400` 请求参数不符合要求、`401` 登录状态已失效、`403` 无权执行此操作、`404` 请求的资源不存在、`409` 状态冲突、`429` 请求过于频繁、`503` 服务暂不可用。每个响应还会带上 `X-Request-Id` 头，用于把客户端报错与服务端日志对齐。
Sources: [backend/src/lib/http-error.ts](backend/src/lib/http-error.ts#L13-L22)

| 场景 | HTTP 状态码 | `code` | `message` 来源 |
|---|---|---|---|
| 业务成功 | 200 | 0 | `success` 固定值 |
| 参数校验失败（Zod / schema） | 400 | 400 | 固定“请求参数不符合要求” |
| 显式业务异常（`BusinessHttpError`） | 400–599 | 同状态码 | 业务构造的明文 message |
| 非受信异常（4xx/5xx 伪造） | 原状态码 | 同状态码 | 按状态码预置公开文案 |
| 未知内部错误 | 500 | 500 | “服务器处理请求失败” |
| 限流触发 | 429 | 429 | “请求过于频繁，请稍后再试” + `Retry-After: 60` |

上述映射由 `error-response.test.ts` 逐条锁定，包括“伪造 4xx 不泄露原消息”“日志不包含查询串、请求头、请求体与原始异常”等断言。
Sources: [backend/tests/error-response.test.ts](backend/tests/error-response.test.ts#L9-L87)

## 路由内部路径约定：文件写 /v1，前缀在挂载层叠加

一个容易误读的细节：**每个路由文件内部书写的路径字符串始终以 `/v1/...` 开头**，而不是把 `/admin` 或 `/ops` 写进文件。命名空间前缀完全由 `app.register(plugin, { prefix })` 在挂载层叠加。例如 `admin-users.ts` 内部声明的是 `'/v1/users/:id/status'`，经 `/api/admin` 前缀后，最终地址才是 `/api/admin/v1/users/:id/status`；`ops-mall.ts` 内部声明 `'/v1/mall/deliveries'`，经 `/api/ops` 前缀后为 `/api/ops/v1/mall/deliveries`。
Sources: [backend/src/routes/admin-users.ts](backend/src/routes/admin-users.ts#L1090-L1131), [backend/src/routes/ops-mall.ts](backend/src/routes/ops-mall.ts#L15-L21)

这种“文件内路径统一、前缀后置”的设计带来两个直接收益：其一，`admin-action-permissions.ts` 的权限规则表只需匹配 `/v1/...` 形态的路径，无需感知前缀；其二，`registerV1Routes` 能被复用两次（根路径一次、`/api` 前缀一次）而无需改动任何路由定义。前端侧的路径拼接与此严格对齐——`admin-console` 调用管理接口时书写 `/admin/v1/users/...`，`mobile-admin` 调用现场接口时书写 `/ops/v1/...`，`miniprogram` 则写 `/v1/...`。
Sources: [admin-console/src/api/users.ts](admin-console/src/api/users.ts#L193-L233), [mobile-admin/utils/api.js](mobile-admin/utils/api.js#L73-L97), [backend/src/app.ts](backend/src/app.ts#L204-L270)

## 根级无前缀路由与集成回调

并非所有接口都在三个命名空间内。有四类路由在 `registerV1Routes` **之前**直接注册到应用根，且**自带完整前缀**：

- 健康探针 `/health` 与就绪探针 `/ready`（后者执行 `SELECT 1` 探活数据库）。
- 支付渠道通知 `/api/v1/payments/notify/wechat` 与 `/api/v1/payments/notify/alipay`，它们需要独立的原始报文解析器（`parseAs: 'string'`）以校验签名，因此放在加密封装的插件作用域内，并使用独立 IP 桶限流（`callback-ip:${ip}`、上限 300/分钟）。
- 微信客服消息回调 `/api/integrations/wechat/customer-message`。
- 君子签电子合同回调 `/api/integrations/junziqian/callback`，同样需要原始 form-urlencoded 报文做验签。

这些路由**故意绕过前缀挂载**，因为它们是第三方系统按固定地址调用的，路径本身就是契约的一部分，不能随命名空间调整而漂移。
Sources: [backend/src/routes/health.ts](backend/src/routes/health.ts#L5-L12), [backend/src/routes/payment-notifications.ts](backend/src/routes/payment-notifications.ts#L17-L50), [backend/src/routes/electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L175-L195)

微信客服回调存在一个值得注意的**双路径兼容**：文件同时注册 `/api/integrations/wechat/customer-message` 与 `/integrations/wechat/customer-message`。原因是生产环境的既有 `/api/` 代理可能会剥掉前缀再转发，因此服务端对“带前缀”和“已剥前缀”两种到达形态都做兜底，避免回调因代理行为差异而 404。
Sources: [backend/src/routes/wechat-customer-message.ts](backend/src/routes/wechat-customer-message.ts#L5-L21)

## 管理端动作权限矩阵：前缀内的全局 fail-closed 钩子

`/api/admin` 命名空间最独特的机制，是在插件作用域内**最先**注册一个全局 `preHandler` 钩子（`registerAdminActionPermissionHook`）。由于它在所有 admin 路由之前加入同一封装上下文，随后注册的每一条 admin 路由都会先经过它。钩子先执行 JWT 认证，再把 `method + url` 归一化后查表得到一个 `actionCode`；**如果没有任何规则匹配，直接抛 `403`**。这是典型的 fail-closed 设计——新增一条 admin 路由却忘记登记权限码，它会立刻被拒绝，而不是悄悄开放。
Sources: [backend/src/routes/admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L143-L154), [backend/src/app.ts](backend/src/app.ts#L209-L210)

路径归一化发生在 `normalizeAdminPath()`：先剥离查询串与尾斜杠，再用正则去掉开头的 `/api/admin` 段，使路径回到 `/v1/...` 形态，从而与规则表的正则一一对应。规则表以“方法 + 正则 + 动作码”三元组表达，覆盖从 `users.manage`、`orders.view` 到 `mall.settlements.review` 的一百多条精细动作；顺序敏感——更具体的 `POST /v1/orders/:id/decision` 排在更宽泛的 `/v1/orders/...` 之前，先匹配者胜出。
Sources: [backend/src/routes/admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L10-L141)

```mermaid
flowchart TD
  A["请求进入 /api/admin/*"] --> B["JWT 认证 app.authenticate"]
  B --> C["normalizeAdminPath：剥离 /api/admin 前缀"]
  C --> D{"匹配动作规则表？"}
  D -->|否| E["403 admin action permission required"]
  D -->|是| F["resolveAdminActionCode → actionCode"]
  F --> G["getAdminAuthorizationContext"]
  G --> H{"账号 userType = pc_admin 且持有该权限？"}
  H -->|否| I["写审计日志 + 403"]
  H -->|是| J["放行至业务处理器"]
```

动作码的落地校验在 `getAdminAuthorizationContext()` 内：强制 `ensurePcAdminUser()`，读取账号角色并经 `resolveRolePermissions()` 展开为权限集合，若 `actionCode` 不在集合内则记录一条 `system.permission.denied` 审计日志并返回 `403`。这使“路由命名空间 → 动作码 → 角色权限”三者在同一条链路上被强制串接。
Sources: [backend/src/routes/admin-helpers.ts](backend/src/routes/admin-helpers.ts#L80-L139)

## 数据作用域：平台视角与门店视角

权限通过之后，admin 契约还要回答“能看多少数据”。`resolveDataScope()` 依据角色码派生作用域：`pc_admin` 得到 `platform`（不限定门店），`store_operator` 或绑定了 `adminStoreId` 的账号得到 `store`（携带 `storeId` 与 `organizationId`）。这个作用域随后用于裁剪查询条件或校验目标归属。
Sources: [backend/src/routes/admin-helpers.ts](backend/src/routes/admin-helpers.ts#L32-L53)

两种消费方式互为补充：`applyAdminStoreScopeToWhere()` 在查询层注入约束——门店视角下若请求的门店与该账号门店不符，强行改写为一个不存在的哨兵值 `__admin_scope_denied__` 使查询返回空；`ensureAdminStoreScope()` 则在写操作前校验目标记录的 `storeId` / `organizationId` 是否落在作用域内，越权时写入审计日志并抛 `403`。这种“读靠 where 裁剪、写靠显式校验”的组合，是 admin 契约数据隔离的统一范式。
Sources: [backend/src/routes/admin-helpers.ts](backend/src/routes/admin-helpers.ts#L146-L199)

## 限流契约与契约测试隔离

限流被拆成两层。全局层在 `buildApp()` 注册 `@fastify/rate-limit`，但设 `global: false`，即不自动拦截，各路由通过 `config: { rateLimit: { max, timeWindow } }` **按需声明**。key 生成器优先取 `request.user.sub`（登录态按账号），否则退回 `request.ip`。
Sources: [backend/src/app.ts](backend/src/app.ts#L121-L141)

这里嵌入了契约测试的关键开关：在**非生产**环境下，若请求头带 `x-contract-test`，key 会变为 `contract:<值>`。这让并行执行的契约测试可以用独立命名空间隔离各自的限流计数，避免互相干扰，同时生产环境完全不读取该头。高风险接口的限流额度由 `rate-limit-route-matrix.test.ts` 以“源码包含断言”的方式锁定，例如发送验证码 `max: 10`、刷新令牌 `max: 30`、下单与支付 `max: 60`。
Sources: [backend/tests/rate-limit-route-matrix.test.ts](backend/tests/rate-limit-route-matrix.test.ts#L7-L35), [backend/src/routes/v1/auth.ts](backend/src/routes/v1/auth.ts#L181-L186)

## 契约测试体系：以真实应用实例锁定边界

后端契约测试的统一样式是：在 `beforeAll` 中 `createApp()` 并 `app.ready()`，然后用 `app.inject()` 直接以 HTTP 语义调用**完整路径**（如 `/api/v1/auth/login`、`/api/admin/v1/users`），断言 `code`、状态码与响应形状。这意味着测试覆盖的是“前缀 + 内部路径 + 权限钩子 + 响应外壳”的**端到端契约**，任何一环改动都会导致测试失败，从而阻止命名空间漂移。
Sources: [backend/tests/admin-users.contract.test.ts](backend/tests/admin-users.contract.test.ts#L11-L103), [backend/tests/helpers/test-app.ts](backend/tests/helpers/test-app.ts#L4-L8)

除业务契约外，还有几类专门守护“命名空间与外壳”的测试：`cors.contract.test.ts` 验证管理端 `PUT` 预检、登录限流以及生产环境只对配置来源授予 CORS；`console-contract-inventory.test.ts` 以源码文本断言防止已废弃的旧契约路径（如 `/v1/cooperation/directories`、`/system/approval-flows`）在任何一层复活。
Sources: [backend/tests/cors.contract.test.ts](backend/tests/cors.contract.test.ts#L16-L70), [backend/tests/console-contract-inventory.test.ts](backend/tests/console-contract-inventory.test.ts#L8-L32)

| 契约守护维度 | 测试文件 | 断言对象 |
|---|---|---|
| 响应外壳与错误收敛 | `error-response.test.ts` | `{code,message,data}`、状态码映射、日志脱敏 |
| 命名空间端到端 | `*.contract.test.ts`（各业务域） | 完整路径下的成功/权限/状态流转 |
| 跨域与预检 | `cors.contract.test.ts` | `OPTIONS` 预检、允许来源、凭证 |
| 限流额度矩阵 | `rate-limit-route-matrix.test.ts` | 高风险路由的 `max` 声明 |
| 旧契约清理 | `console-contract-inventory.test.ts` | 已废弃路径/页面的源码级消失 |

## 前端如何消费契约

四端共享同一份请求层语义，差异只在基址与路径前缀。`admin-console` 的 `http.ts` 把基址默认设为 `http://127.0.0.1:3001/api`，`request(path)` 统一拼接 `${API_BASE_URL}${path}`，并内建 401 自动刷新令牌（调用 `/v1/auth/refresh-token`）与失败重试；因此管理端在调用共享接口时写 `/v1/...`，调用管理专属接口时写 `/admin/v1/...`。
Sources: [admin-console/src/api/http.ts](admin-console/src/api/http.ts#L2-L95), [admin-console/src/api/system.ts](admin-console/src/api/system.ts#L12-L14)

`miniprogram` 的 `request.ts` 采用相同基址约定，并在解析响应时对 `data` 做 camelCase 归一化，只有 `statusCode ∈ [200,300)` 且 `code === 0` 才 resolve；`401` 或“账号不存在”会派发会话失效事件。
Sources: [miniprogram/config/api.ts](miniprogram/config/api.ts#L1-L18), [miniprogram/utils/request.ts](miniprogram/utils/request.ts#L104-L136)

`mobile-admin` 的 `request-core.mjs` 同样以 `.../api` 为基址，而 `api.js` 进一步固化了命名空间：通用查询走 `/v1/...`，现场履约走 `/ops/v1/...`（如 `/ops/v1/mall/deliveries`、`/ops/v1/static-parking`）。这三份请求层共同证明——**基址统一、前缀分化**是跨端契约定型的落点。
Sources: [mobile-admin/utils/request-core.mjs](mobile-admin/utils/request-core.mjs#L1-L33), [mobile-admin/utils/api.js](mobile-admin/utils/api.js#L37-L106)

## 反向代理与路径契约

命名空间的最后一段在 nginx 层闭合。主站配置把 `/api/`、`/api/ops/`、`/uploads/` 均以 `proxy_pass http://127.0.0.1:3101` 转发（不带尾斜杠，**保留完整路径**），并为两个集成回调与健康探针设置精确匹配 location；H5 站点配置则把 `/api/` 整体反代并在 `/api/ready` 上做探活转发。因此从浏览器到后端，`/api/v1/...`、`/api/admin/v1/...`、`/api/ops/v1/...` 的路径在整条链路上保持不变，命名空间契约不因代理而变形。
Sources: [deploy/nginx-routes.conf](deploy/nginx-routes.conf#L3-L39), [deploy/h5-nginx-routes.conf](deploy/h5-nginx-routes.conf#L4-L14)

## 阅读延伸

本页只刻画契约“外壳 + 命名空间 + 约束”的框架。若要继续深入：权限码如何映射到角色、会话如何签发与轮换，见 [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing)；契约测试的组织方式与覆盖率约定，见 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)；命名空间为何按受众而非业务切分，属于 [整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji) 的讨论范围；四端各自应调用哪些空间，见 [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie)。