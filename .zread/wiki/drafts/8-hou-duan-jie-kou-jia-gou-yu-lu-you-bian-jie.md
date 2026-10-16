本页只讨论后端接口的装配方式、路径前缀、鉴权与权限边界，以及路由层如何调用服务层。它不展开各业务域的字段与状态机细节；那些内容由后续核心业务域页面分别承接。

**阅读前你需要知道**：后端是基于 Fastify 的单一 Node.js 服务，所有接口都通过 `buildApp()` 一次性装配。理解本页的关键，是先分清“业务路由文件里写的路径”“`app.ts` 叠加的插件前缀”和“客户端实际请求的绝对路径”这三层，否则很容易把 `/v1/...` 与 `/api/v1/...` 误判为两套接口。

## 应用装配：一个 Fastify 实例，六个装配阶段

`buildApp(config)` 是后端唯一的应用构建入口。它先校验安全配置，再创建 Fastify 实例，然后按固定顺序注册横切能力：CORS、限流、multipart、静态上传目录、Prisma、统一响应、JWT 认证。完成后才注册根级回调与健康检查，最后分三组挂载业务路由。

装配顺序本身构成了边界：认证插件在业务路由之前注册，因此 `app.authenticate` 对所有后续路由可用；错误处理与统一响应插件也先于路由，保证异常不会漏出原始堆栈。创建实例时传入 `safeLoggerOptions`，生产环境的日志级别被压低为 `warn`，避免高流量下的日志噪声。

Sources: [app.ts](backend/src/app.ts#L105-L164)

根级路由不进入 `/api` 命名空间，它们直接挂在应用根上：支付与退款渠道回调、微信客服消息回调、健康检查、电子合同回调。这些接口的共同点是调用方为第三方平台或基础设施探针，而不是业务客户端；它们的鉴权方式也各不相同，例如渠道回调依赖签名验签，微信客服回调依赖平台签名校验，健康探针则公开可访问。

Sources: [app.ts](backend/src/app.ts#L162-L165)

## 路径前缀的三层叠加关系

后端路径由三段拼接而成：**业务代码中的 `/v1/...`** + **插件注册时的 `prefix`** + **子应用内部可能自带的 `/api`**。三组业务路由插件分别以 `/api`、`/api/admin`、`/api/ops` 注册，而每个路由文件内部统一写成 `/v1/...`，因此最终形成 `/api/v1/...`、`/api/admin/v1/...`、`/api/ops/v1/...` 三种用户可见前缀。

需要注意的是，`registerV1Routes` 既被直接调用一次，也被包进 `registerV1RoutesPlugin` 以 `/api` 前缀注册一次。前者保留 `/v1/...` 这一历史入口，后者提供当前规范的 `/api/v1/...`。这就是仓库中同时存在 `/v1/stores/cities` 与 `/api/v1/stores/cities` 的原因，而不是两套独立实现。

Sources: [app.ts](backend/src/app.ts#L167-L211), [app.ts](backend/src/app.ts#L273-L276)

管理员路由插件在注册任何具体路由之前，先调用 `registerAdminActionPermissionHook(instance)`，使该钩子成为整个 `/api/admin` 子应用的 `preHandler`。运营与现场路由插件只注册具体路由，不安装同类全局钩子，现场接口的权限控制下放到各路由或服务函数内部。

Sources: [app.ts](backend/src/app.ts#L213-L271)

| 用户可见前缀 | 注册方式 | 典型调用方 | 身份模型 | 权限判定位置 |
| --- | --- | --- | --- | --- |
| `/api/v1/...` | `registerV1RoutesPlugin`，前缀 `/api` | 小程序端、H5 用户端 | `customer` 为主 | 各路由 `preHandler: [app.authenticate]` 或公开 |
| `/api/admin/v1/...` | `registerAdminRoutesPlugin`，前缀 `/api/admin` | PC 管理端 | `pc_admin` 或门店运营 | 全局 `preHandler` 钩子 + 动作码 |
| `/api/ops/v1/...` | `registerOpsRoutesPlugin`，前缀 `/api/ops` | 移动管理端 | `mobile_admin` | 各路由或服务函数内部 |
| `/api/integrations/...` | 根级 `registerWechatCustomerMessageRoutes` | 微信平台 | 平台签名校验 | 回调验签 |
| `/api/v1/payments/notify/...` | 根级 `registerPaymentNotifications` | 微信/支付宝 | 渠道验签与原始报文 | 网关验签 |
| `/v1/...` | `registerV1Routes(app)` 直接注册 | 历史入口、部分契约测试 | 同客户身份 | 同客户路由 |

Sources: [app.ts](backend/src/app.ts#L167-L211), [app.ts](backend/src/app.ts#L273-L276), [wechat-customer-message.ts](backend/src/routes/wechat-customer-message.ts#L5-L7)

## 客户端如何消费这些前缀

小程序端的默认基址是 `http://127.0.0.1:3001/api`，请求函数以 `${API_BASE_URL}${options.url}` 拼接，因此页面调用 `/v1/orders` 时实际命中 `/api/v1/orders`。移动管理端同样以 `/api` 为默认基址，在 `createRequest` 内统一拼接。PC 管理端的基址同样是 `.../api`，请求函数拼接后调用 `/v1/...`，实际命中 `/api/v1/...`；管理端专属接口则在调用处写 `/admin/v1/...`。

这解释了为什么路由文件里看不到 `/api`：**`/api` 是插件边界，不是业务路由路径的一部分**。当你在后端新增接口时，只应写 `/v1/...`；前缀由 `app.ts` 统一叠加，避免在路由文件中硬编码部署前缀。

Sources: [api.ts](miniprogram/config/api.ts#L1-L20), [request.ts](miniprogram/utils/request.ts#L104-L106), [request-core.mjs](mobile-admin/utils/request-core.mjs#L1-L31), [http.ts](admin-console/src/api/http.ts#L1-L3)

## 统一响应、错误处理与请求标识

所有业务响应统一采用 `{ code, message, data }` 结构，成功时 `code` 为 `0`。`success()` 与 `ok()` 是两个等价的封装函数，分布在 `lib/response.ts` 和 `lib/api-response.ts`，路由文件按导入习惯使用其中之一。

Sources: [response.ts](backend/src/lib/response.ts#L1-L8), [api-response.ts](backend/src/lib/api-response.ts#L1-L8)

统一错误处理器把异常收敛为三类：Zod 校验失败映射为 400，限流映射为 429，其余按 `statusCode` 映射；无法识别的一律为 500。它只记录诊断信息（请求 ID、状态码、类别、路由），不把异常 `message`、堆栈或 `cause` 写入日志，防止 SQL、凭证或第三方响应进入日志系统。业务代码若要返回可读错误，必须抛出 `BusinessHttpError`，其 `message` 才会在 4xx 场景下透出。

Sources: [response.ts](backend/src/plugins/response.ts#L12-L46), [http-error.ts](backend/src/lib/http-error.ts#L1-L22)

统一响应插件还通过 `onSend` 钩子为每个响应写入 `X-Request-Id`，值与 Fastify 的 `request.id` 一致。CORS 配置中也显式暴露该响应头，便于前端把请求标识回传给后端排查。

Sources: [response.ts](backend/src/plugins/response.ts#L7-L10), [app.ts](backend/src/app.ts#L114-L121)

## 鉴权插件与请求身份模型

JWT 认证被封装为一个 Fastify 插件，注册 `@fastify/jwt` 后向实例装饰 `app.authenticate`。该函数只做 `request.jwtVerify()`，不判断角色与数据范围，因此它是**身份认证**而非**权限授权**。

Sources: [auth.ts](backend/src/plugins/auth.ts#L1-L11)

解析后的 JWT 载荷被声明为固定结构：`sub`、`phone`、`userType` 和 `roles` 数组。`userType` 是权限分层的第一判断依据，例如 `pc_admin` 与 `mobile_admin` 在多个服务函数中被区别对待。Prisma 插件则把 `app.prisma` 装饰到实例上，并在应用关闭时断开连接，使路由与服务层共享同一个数据库客户端。

Sources: [fastify.d.ts](backend/src/types/fastify.d.ts#L5-L27), [prisma.ts](backend/src/plugins/prisma.ts#L1-L12)

## 管理员路由边界：钩子、动作码与数据范围

`/api/admin` 下的所有路由共享一个全局 `preHandler`。该钩子先执行 `app.authenticate`，再根据请求方法与 URL 解析出**动作码**，最后调用 `ensureAdminActionPermission` 校验。若某个管理端路径没有匹配到任何动作码规则，钩子直接抛出 403，而不是默认放行。

Sources: [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L154-L165)

动作码解析前会先归一化路径，把 `/api/admin` 前缀剥离，并去掉查询串与末尾斜杠，使规则表可以按业务路径书写。规则表采用“方法 + 正则 + 动作码”的数组结构，匹配顺序就是数组顺序，因此更具体的路径规则必须放在更宽泛的规则之前。个别接口还在解析时读取请求体，例如寄售委托状态改为 `authorized` 需要独立的复核权限。

Sources: [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L137-L152)

真正的权限校验发生在 `admin-helpers.ts`。它先要求 `request.user.userType === 'pc_admin'`，再从数据库读取账号的角色与门店归属，解析出权限集合和数据范围。若权限集合不包含目标动作码，会写入一条 `system.permission.denied` 审计日志后再抛出 403。

Sources: [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L14-L131)

数据范围分为 `platform` 与 `store` 两类。平台范围不附加门店过滤；门店范围会把查询条件中的 `storeId` 强制替换为当前账号所属门店，或替换为一个不可能命中的占位值。对单个资源的操作则通过 `ensureAdminStoreScope` 校验门店与组织归属，不匹配时同样先落审计再拒绝。

Sources: [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L32-L53), [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L146-L200)

```mermaid
flowchart TD
  A["请求 /api/admin/v1/..."] --> B["全局 preHandler: app.authenticate"]
  B --> C["normalizeAdminPath: 去除 /api/admin"]
  C --> D["resolveAdminActionCode: 方法 + 正则匹配动作码"]
  D -->|未匹配| E["403 admin action permission required"]
  D -->|命中动作码| F["getAdminAuthorizationContext"]
  F --> G["校验 userType = pc_admin"]
  G --> H["解析角色权限与数据范围"]
  H -->|无动作权限| I["写 system.permission.denied 审计 + 403"]
  H -->|有权限| J["进入具体路由处理器"]
  J --> K["门店范围资源操作再校验 ensureAdminStoreScope"]
```

Sources: [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L137-L165), [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L80-L200)

## 路由文件的组织方式与命名约定

后端并非按 `modules/` 装配；`backend/src/modules` 下的 `auth`、`health`、`stores` 目录当前为空，实际代码全部位于 `routes/` 与 `services/`。路由文件按“业务域 + 端别”命名：`routes/v1/*.ts` 是客户侧，`routes/admin-*.ts` 是 PC 管理端，`routes/ops-*.ts` 是移动管理端与现场执行，`routes/*.ts` 的根文件则承载公开回调或跨端共用聚合。

Sources: [app.ts](backend/src/app.ts#L16-L100), [backend/src/routes](backend/src/routes)

每个路由文件导出一个 `registerXxxRoutes(app, ...)` 风格的注册函数，内部用 `app.get/post/patch/delete('/v1/...')` 声明路径。以品牌型号为例，列表、删除、创建、更新和媒体上传都写 `/v1/brand-models...`，鉴权通过每个路由的 `preHandler: [app.authenticate]` 声明，管理员身份再由 `ensurePcAdminUser` 二次确认。

Sources: [admin-brand-models.ts](backend/src/routes/admin-brand-models.ts#L46-L120)

部分域在文件内部把路径前缀提取为常量，再拼接具体子路径，避免重复字符串。静态停放 custody 路由以 `const base = '/v1/hosting/static-parking'` 为基准，公开列表、用户车辆、管理端交付与门店配置都基于该常量展开。

Sources: [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L12-L16), [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L81-L120)

## 根级回调与安全边界例外

根级回调是最容易被忽视的路由边界。支付通知路由在一个独立封装作用域内注册，先移除默认 JSON 解析器，再以字符串形式接收原始报文——这是因为微信与支付宝的验签必须基于原始 UTF-8 请求体，任何 JSON 反序列化后的重新序列化都可能破坏签名。该作用域内的所有回调都使用独立的 IP 限流桶，而不是账号或全局桶。

Sources: [payment-notifications.ts](backend/src/routes/payment-notifications.ts#L17-L33)

微信客服消息回调同时注册了带前缀与不带前缀两条路径，因为现有生产环境的 `/api/` 反向代理会在转发前剥离该前缀。代码注释明确记录了这一点，说明这是一处**部署拓扑驱动的路由别名**，而不是业务重复。

Sources: [wechat-customer-message.ts](backend/src/routes/wechat-customer-message.ts#L5-L7)

健康检查路由中，`/health` 与 `/ready` 是公开探针，分别返回进程存活和数据库连通性；`/ready/identity` 只有在请求头携带匹配的隔离测试令牌时才暴露当前数据库名，否则返回 404 而非 403，以避免泄露该端点的存在。

Sources: [health.ts](backend/src/routes/health.ts#L9-L24)

## 跨端权限边界：以静态停放与电子合同为例

静态停放路由展示了同一路径在不同插件前缀下如何产生不同能力。`registerPublicStaticParkingCustody`、`registerAdminStaticParkingCustody`、`registerStaffStaticParkingCustody` 三个函数共用 `base` 常量，但分别在 `/api/v1`、`/api/admin`、`/api/ops` 下注册。现场人员的数据范围由 `parkingStaffScope` 解析：PC 管理员走动作权限与数据范围，移动管理员则按 `assigneeId` 与 `adminStoreId` 限定。

Sources: [static-parking-custody.ts](backend/src/routes/static-parking-custody.ts#L23-L39), [app.ts](backend/src/app.ts#L203-L270)

电子合同路由进一步说明“权限判定必须回到资源归属”。管理端创建合同前会重新读取订单、托管绑定、寄售委托或销售订单，校验业务类型、签署人身份与门店范围；用户侧读取合同时，若 `record.accountId` 与当前 `request.user.sub` 不一致，直接返回 404，而不是 403，从而不暴露其他用户合同的存在。

Sources: [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L18-L27), [electronic-contracts.ts](backend/src/routes/electronic-contracts.ts#L40-L92)

## 路由层与服务层的边界

路由层的职责是解析请求、调用服务、封装响应；服务层负责事务、状态机、幂等与跨表规则。例如认证路由把密码校验、账号查找与验证码消费留在路由内，但把会话签发、邀请奖励结算和账号创建委托给 `session-service`、`invite-reward-service` 与 `account-service`。订单路由则从定价、优惠券、风控、佣金方案、渠道归因等服务导入计算函数，路由本身不实现定价算法。

Sources: [auth.ts](backend/src/routes/v1/auth.ts#L1-L17), [auth.ts](backend/src/routes/v1/auth.ts#L181-L228), [orders.ts](backend/src/routes/v1/orders.ts#L1-L22)

但也必须承认：路由层中仍存在直接使用 `app.prisma` 的查询与写入，尤其在列表、详情和部分管理端更新中。这意味着“路由只做参数校验”是一个方向而非当前严格事实。判断某个接口的边界时，应以该路由文件实际引用的服务与事务为准，而不是以目录或命名推断。

Sources: [mall.ts](backend/src/routes/v1/mall.ts#L57-L93), [admin-users.ts](backend/src/routes/admin-users.ts#L159-L180)

```mermaid
flowchart LR
  A["客户端请求 /api/v1 或 /api/admin"] --> B["Fastify 插件前缀"]
  B --> C["路由文件 registerXxxRoutes"]
  C --> D["Zod 参数校验"]
  D --> E{"是否管理端?"}
  E -->|是| F["admin 全局 preHandler: 认证 + 动作码 + 数据范围"]
  E -->|否| G["路由级 preHandler: app.authenticate"]
  F --> H["路由处理器"]
  G --> H
  H --> I["services/* 事务与业务规则"]
  H --> J["app.prisma 直接查询"]
  I --> K["统一 success 响应"]
  J --> K
  K --> L["response 插件: X-Request-Id + 错误收敛"]
```

Sources: [app.ts](backend/src/app.ts#L213-L276), [response.ts](backend/src/plugins/response.ts#L7-L46), [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L154-L165)

## 历史路径与当前规范路径并存的事实

仓库中的静态路由盘点文件记录的管理端路由 URL 均写作 `/v1/...`，这正是因为盘点工具读取的是业务路由文件内部的声明，而不是叠加前缀后的绝对路径。因此当你在盘点或文档中看到 `/v1/finance/refunds` 时，其真实可访问地址应为 `/api/admin/v1/finance/refunds`。

Sources: [route-domain-baseline.json](outputs/codebase-assessment-20261001/route-domain-baseline.json#L1-L30)

跨端契约文档普遍以 `/api/v1/...`、`/api/admin/v1/...`、`/api/ops/v1/...` 作为正式接口地址书写，说明当前团队约定以带 `/api` 前缀的路径为对外契约。`/v1/...` 的历史直挂入口仍然存在，部分契约测试直接使用 `/v1/stores/cities`，因此短期内不能删除；但新增客户端调用应统一走 `/api` 前缀。

Sources: [contract-sync.md](docs/contract-sync.md#L7-L9), [contracts.spec.ts](backend/tests/contracts.spec.ts#L16-L26)

## 限流边界是路由声明的一部分

限流不是全局默认开启的，`@fastify/rate-limit` 注册时设置了 `global: false`，只在路由显式声明 `config.rateLimit` 时生效。键生成器优先使用隔离测试命名空间，其次使用登录账号 `sub`，最后回退到 IP。这意味着限流边界与路由边界是逐条绑定的，不是插件级统一策略。

Sources: [app.ts](backend/src/app.ts#L123-L143)

仓库用静态测试锁定高风险接口的限额，覆盖发验证码、刷新令牌、下单、支付、转账凭证上传、营地与旅游预订、社区图片上传、评价图片上传和品牌库导入。测试通过读取路由源码并检查指定路径后 260 个字符内是否包含预期限额声明，把“限流是路由契约的一部分”固化成了门禁。

Sources: [rate-limit-route-matrix.test.ts](backend/tests/rate-limit-route-matrix.test.ts#L7-L35)

| 路由类别 | 限额示例 | 边界含义 |
| --- | --- | --- |
| 发送验证码 | 每 IP 每分钟 10 次 | 防止短信或验证码接口被滥用 |
| 刷新令牌 | 每分钟 30 次 | 支持多端并发的刷新，同时限制爆破 |
| 下单 | 每分钟 60 次 | 覆盖正常下单与价格试算 |
| 转账凭证 | 每分钟 20 次 | 私有凭证上传的独立额度 |
| 支付渠道回调 | 每 IP 每分钟 300 次 | 为渠道重试保留高配额 |

Sources: [rate-limit-route-matrix.test.ts](backend/tests/rate-limit-route-matrix.test.ts#L8-L35)

## 扩展新接口时的边界检查清单

新增接口时，首先确定它属于哪个插件前缀：客户侧写入 `routes/v1/` 并在 `registerV1Routes` 中注册；管理端写入 `routes/admin-*.ts` 并在 `registerAdminRoutesPlugin` 中注册；现场端写入 `routes/ops-*.ts` 并在 `registerOpsRoutesPlugin` 中注册。路径字符串一律以 `/v1/` 开头，不要把 `/api` 或 `/api/admin` 写进路由文件。

Sources: [app.ts](backend/src/app.ts#L167-L271)

其次确定鉴权层级：公开接口不声明 `preHandler`；用户接口声明 `preHandler: [app.authenticate]` 并在处理器内校验资源归属；管理端接口依赖全局钩子，但仍需在处理器内调用 `ensurePcAdminUser` 或 `getAdminAuthorizationContext`。如果新路径未被 `admin-action-permissions.ts` 的规则表覆盖，全局钩子会直接拒绝，因此必须同步新增动作码规则。

Sources: [admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L10-L135), [admin-helpers.ts](backend/src/routes/admin-helpers.ts#L133-L139)

最后确定服务边界：涉及多表写入、状态机、幂等键或第三方回调的接口，应把逻辑放入 `services/`；纯读取与简单更新可以保留在路由层，但需要清楚这会扩大路由文件的职责。

Sources: [mall.ts](backend/src/routes/v1/mall.ts#L100-L120), [auth.ts](backend/src/routes/v1/auth.ts#L209-L228)

## 与其它页面的衔接

路由前缀、响应结构与鉴权钩子属于后端接口的装配层；具体业务域的路径清单与字段契约由各业务域页面展开。建议继续阅读 [数据库模型与共享业务对象](9-shu-ju-ku-mo-xing-yu-gong-xiang-ye-wu-dui-xiang) 理解路由背后的数据对象，再通过 [跨端契约与单一事实源](10-kua-duan-qi-yue-yu-dan-shi-shi-yuan) 查看端侧如何消费这些接口。若要验证路由与契约，参考 [测试体系与验收门禁](24-ce-shi-ti-xi-yu-yan-shou-men-jin)；若要了解部署时 Nginx 如何转发 `/api`，参考 [部署、运维与备份恢复](25-bu-shu-yun-wei-yu-bei-fen-hui-fu)。