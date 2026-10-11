本页回答三个问题：**四个端各自负责什么**、**它们通过哪些接口与后端交互**、**共享契约存放在哪里**。目标读者是已经能在本地把四端跑起来的开发者，需要的是"哪一端该改哪个文件、哪一端绝对不能碰什么"这种可执行的边界，而不是概念科普。

叨叨房车是四端同步仓库：`miniprogram`、`backend`、`admin-console`、`mobile-admin`。仓库里只保留当前有效的结果文档，历史过程文档不再作为实现依据。 [README.md](README.md#L1-L6)

## 一、四端定位：一条业务主线，三种视角

一句话概括：**小程序端是业务锚点，后端是唯一契约中心，PC 管理端负责治理，移动管理端负责现场**。仓库根部的核心规则明确要求"微信小程序是业务锚点"，并要求后端、PC 管理端、移动管理端与小程序端的契约保持同步；任何完成节点都必须同时落地真实后端集成、对应前端集成、自动化测试、Docker/本地可复现性与文档更新。 [AGENTS.md](AGENTS.md#L28-L36)

四端的工程实现与职责边界如下表，其中"消费命名空间"是判断改动影响面的第一依据（命名空间含义见第二节）。

| 端 | 工程目录 | 技术栈 | 主要用户 | 核心职责 | 消费命名空间 |
| --- | --- | --- | --- | --- | --- |
| 后端 | `backend/` | Fastify + Prisma + PostgreSQL | 全部端 | 唯一契约中心、状态机、幂等、数据库约束 | 定义方 |
| 小程序端 | `miniprogram/` | uni-app（Vue 3） | C 端客户 | 用户发起与用户可见结果 | `/api/v1/*` |
| PC 管理端 | `admin-console/` | Vue 3 + Vite | 平台运营、审核、财务 | 审核、配置、结算、风控 | `/api/admin/v1/*` |
| 移动管理端 | `mobile-admin/` | uni-app（Vue 3） | 现场执行员 | 现场执行与证据回传 | `/api/ops/v1/*`（+ `/api/v1/*` 读登录/资料/订单） |
Sources: [docs/development-environment.md](docs/development-environment.md#L330-L336), [AGENTS.md](AGENTS.md#L28-L36)

端的**职责切分**在共享定义里有明确口径：移动管理端服务于小程序端履约，不重复发明新的业务实体、状态码和字段命名；小程序端负责用户发起与用户可见结果，移动管理端负责现场执行，PC 管理端负责审核、配置、结算与风控。跨端共享对象一旦变更，必须同步更新三端文档、接口契约与枚举定义。 [跨端共享业务定义.md](跨端共享业务定义.md#L60-L75)

**命名与文案也有硬约束**：项目用语统一为"小程序端""移动管理端""PC 管理端""后端"，界面上不得混用 `mobile-admin`、`admin-console` 等工程名；所有面向用户、运营人员、现场执行员可见的界面文案必须是中文，英文只允许出现在代码标识、接口路径、枚举 code、脚本命令、测试名称和第三方专有名词上。 [跨端共享业务定义.md](跨端共享业务定义.md#L60-L66)

## 二、命名空间就是职责边界

后端在 `buildApp` 中按前缀把路由分成三组，外加一组第三方回调与一组静态上传目录。这套前缀不是随意分组，而是**与端一一对应**：哪一端登录后用哪个 token、带哪套权限、能访问哪些资源，全部由所注册的命名空间决定。

```mermaid
graph TD
    MP["小程序端<br/>miniprogram"] -->|"Bearer customer token"| V1["/api/v1/*<br/>客户与公开资源"]
    PC["PC 管理端<br/>admin-console"] -->|"Bearer pc_admin token"| ADV["/api/admin/v1/*<br/>后台治理"]
    MA["移动管理端<br/>mobile-admin"] -->|"Bearer mobile_admin token"| OPS["/api/ops/v1/*<br/>现场执行"]
    MA -.->|"登录/资料/订单只读"| V1
    CB["第三方平台<br/>微信/支付宝/君子签"] -->|"签名 + 幂等"| INT["/api/integrations/*<br/>回调"]
    V1 --> BE["Fastify 应用<br/>backend/src/app.ts"]
    ADV --> BE
    OPS --> BE
    INT --> BE
    BE --> PG[("PostgreSQL<br/>Prisma")]
    BE --> UP["/uploads/*<br/>公开静态 (白名单)"]
```

注册入口集中在 `app.ts`：`registerV1RoutesPlugin` 挂 `/api`，`registerAdminRoutesPlugin` 挂 `/api/admin`，`registerOpsRoutesPlugin` 挂 `/api/ops`；三个回调与健康检查路由（`registerPaymentNotifications`、`registerWechatCustomerMessageRoutes`、`registerElectronicContractCallback`、`registerHealthRoutes`）直接注册在根实例上。 [backend/src/app.ts](backend/src/app.ts#L160-L272)

各路由文件内部使用**相对路径**（如 `/v1/auth/login`、`/v1/users`、`/v1/mall/deliveries`），前缀由外层插件补齐。因此 `registerAuthRoutes` 中的 `/v1/auth/login` 最终对外是 `/api/v1/auth/login`；PC 的 `admin-users.ts` 注册 `/v1/users` 最终是 `/api/admin/v1/users`；移动端的 `ops-mall.ts` 注册 `/v1/mall/deliveries` 最终是 `/api/ops/v1/mall/deliveries`。契约测试也是按完整路径调用的，例如登录统一走 `/api/v1/auth/login`。 [backend/src/routes/v1/auth.ts](backend/src/routes/v1/auth.ts#L341-L410), [backend/src/routes/ops-mall.ts](backend/src/routes/ops-mall.ts#L13-L40), [backend/tests/admin-users.contract.test.ts](backend/tests/admin-users.contract.test.ts#L12-L26)

| 命名空间 | 前缀 | 注册入口 | 消费端 | 典型资源 |
| --- | --- | --- | --- | --- |
| 客户/公开 | `/api/v1` | `registerV1RoutesPlugin` | 小程序端、移动管理端（读） | `auth`、`users`、`orders`、`payments`、`vehicles`、`hosting`、`crowdfunding`、`mall`、`wallet` |
| 后台治理 | `/api/admin/v1` | `registerAdminRoutesPlugin` | PC 管理端 | `users`、`orders`、`finance`、`commission`、`vehicles`、`system`、`fulfillment`、`supplier-settlements` |
| 现场执行 | `/api/ops/v1` | `registerOpsRoutesPlugin` | 移动管理端（+ `pc_admin` 兜底） | `workbench`、`tasks`、`service-work-orders`、`mall`、`static-parking`、`cooperation/parking` |
| 第三方回调 | `/api/integrations/*` | 根实例直接注册 | 微信/支付宝/君子签 | `wechat/customer-message`、`junziqian/callback`、支付通知 |
| 公开静态 | `/uploads/*` | `fastifyStatic` + `isPublicUploadPath` | 全部端 | 白名单上传资源，私有资源走鉴权接口 |
Sources: [backend/src/app.ts](backend/src/app.ts#L160-L272), [backend/src/app.ts](backend/src/app.ts#L139-L158)

`/uploads/` 目录不是无条件公开的：静态服务通过 `allowedPath: isPublicUploadPath` 过滤，只有白名单路径可被匿名读取，供应商财务凭证、合同私有目录等一律走鉴权接口，这属于后端"契约中心"职责的一部分。 [backend/src/app.ts](backend/src/app.ts#L151-L158)

## 三、各端接入方式：base URL、请求封装、鉴权 header

四端都把 API 基址收敛为 `/api` 结尾的单值，各自用自己的请求封装注入 token。默认本地基址均为 `http://127.0.0.1:3001/api`，可通过环境变量覆盖；根级 `.env` 维护 `ADMIN_CONSOLE_API_BASE_URL`、`MOBILE_ADMIN_API_BASE_URL`、`MINIPROGRAM_API_BASE_URL` 三个公共变量。 [docs/development-environment.md](docs/development-environment.md#L366-L396)

| 端 | 请求层文件 | token 存储 | 401 处理 | 数据转换 |
| --- | --- | --- | --- | --- |
| 小程序端 | `miniprogram/utils/request.ts` | `uni.getStorageSync('token')` | 触发 `emitAuthExpired` | 成功响应自动 `convertKeysToCamel` |
| PC 管理端 | `admin-console/src/api/http.ts` | `localStorage['daodao-admin-auth']` | 自动 `refresh-token`，失败派发 `daodao-admin-auth-expired` | 原样返回 `data` |
| 移动管理端 | `mobile-admin/utils/request.js` + `request-core.mjs` | `getAccessToken()`（session） | 拒绝并抛出错误 | 原样返回 `data` |

小程序的请求封装在发请求前读取本地 token 注入 `Authorization: Bearer <token>`，对非 GET 且带 body 的请求补 `Content-Type: application/json`；成功响应在 `code === 0` 时把 `data` 做 camelCase 转换再返回，`401` 或"账号不存在"响应会触发会话失效事件。 [miniprogram/utils/request.ts](miniprogram/utils/request.ts#L60-L116)

PC 管理端的请求层更"重"，因为后台会话需要无缝续期：每次请求先用本地 token 调 `fetchWithAuth`，遇 `401` 且有 refreshToken 时自动调用 `/v1/auth/refresh-token` 换新 token 重试，仍失败才清空会话并派发过期事件。它同时导出 `request`、`requestText`、`requestBlob` 三种返回形态，分别用于 JSON、文本流和文件下载。 [admin-console/src/api/http.ts](admin-console/src/api/http.ts#L37-L107)

移动管理端的请求封装是基于 `request-core.mjs` 的可注入工厂 `createRequest`，`success` 里统一判定 `statusCode >= 400 || payload.code !== 0` 为失败，成功直接 resolve `payload.data`。 [mobile-admin/utils/request-core.mjs](mobile-admin/utils/request-core.mjs#L8-L53)

值得注意的是**移动管理端横跨两个命名空间**：它用 `/ops/v1/*` 做现场执行，但登录、个人资料、城市/门店和订单只读仍然复用客户侧 `/api/v1/*`。这是刻意的——现场端不重新发明登录和订单模型，只新增"执行"能力。 [mobile-admin/utils/api.js](mobile-admin/utils/api.js#L60-L88)

## 四、请求响应契约与数据口径

所有端共享同一个响应信封：`{ code, message, data }`，`code === 0` 表示业务成功，HTTP 非 2xx 或 `code !== 0` 一律视为失败。小程序端把成功 `data` 递归转 camelCase，后端对外则统一使用 camelCase，数据库内部使用 snake_case，两者由各端的请求/序列化层负责边界转换。 [miniprogram/utils/request.ts](miniprogram/utils/request.ts#L104-L116)

金额口径是全仓统一约定：**数据库保存"分"，对外接口返回"元"**。这条规则在跨端共享定义里被反复强调，覆盖特惠套餐订单（`totalAmount` 为优惠前、`actualAmount` 为优惠后应付）、营地/旅游试算（`adultFee`、`childFee`、`insuranceFee`、`servicesFee`、`totalPrice`）、企业团建需求与企业服务等多条产品线。 [跨端共享业务定义.md](跨端共享业务定义.md#L150-L160)

金额与状态的边界也写进了共享定义，例如普通租赁订单 `totalAmount/actualAmount` **不包含**押金和违章押金（两者属于预授权/保证金），`paymentDeadline` 只表示支付截止时间，`inventoryDecisionStatus`（`pending/confirmed/rejected`）独立表示后台库存决策、不能用支付状态替代。 [docs/contract-sync.md](docs/contract-sync.md#L8-L14)

## 五、身份与权限边界

四端共用一套账号体系，`userType` 是区分端能力的关键字段。后端同时校验**登录身份（userType）**和**动作权限（actionCode）**，再叠加**数据范围（dataScope）**，三者缺一不可。

```mermaid
flowchart TD
    A["请求携带 Bearer token"] --> B{"jwtVerify 通过?"}
    B -- 否 --> E401["401"]
    B -- 是 --> C{"userType 匹配端?"}
    C -- "pc_admin" --> D1["PC 后台路由放行"]
    C -- "mobile_admin / pc_admin" --> D2["ops 现场路由放行"]
    C -- "customer" --> D3["v1 客户路由放行"]
    C -- 否 --> E403["403"]
    D1 --> F{"拥有 actionCode?"}
    F -- 否 --> E403b["403 + 审计 system.permission.denied"]
    F -- 是 --> G{"数据范围 store/organization 匹配?"}
    G -- 否 --> E403c["403 + 审计"]
    G -- 是 --> OK["执行并写审计"]
```

`ensurePcAdminUser` 只允许 `userType === 'pc_admin'` 访问后台路由；`ensureOpsUser` 允许 `mobile_admin` 与 `pc_admin`（后者用于后台兜底），其余一律 403。移动端的门店级校验更严：`ops-mall.ts` 的 `staff` 辅助函数要求账号 `status === 'active'`、`userType ∈ {mobile_admin, pc_admin}` 且必须配置 `adminStoreId`，否则返回"请配置有效现场人员及所属门店"。 [backend/src/routes/fulfillment.ts](backend/src/routes/fulfillment.ts#L229-L243), [backend/src/routes/ops-mall.ts](backend/src/routes/ops-mall.ts#L7-L12)

PC 后台的权限判定集中在 `getAdminAuthorizationContext`：先确认 `pc_admin`，再解析角色与 `resolveRolePermissions` 得到权限码集合，`actionCode` 不在集合内就写一条 `system.permission.denied` 审计再抛 403；数据范围由 `resolveDataScope` 计算，带 `store_operator` 角色或 `adminStoreId` 的账号被收敛为 `store` 范围，平台账号为 `platform` 范围。 [backend/src/routes/admin-helpers.ts](backend/src/routes/admin-helpers.ts#L80-L160)

数据范围落到查询上的方式在 `applyAdminStoreScopeToWhere` 与 `ensureAdminStoreScope` 里：门店范围账号请求别家门店时，where 会被改写为不可能的哨兵值 `__admin_scope_denied__`，或在明细校验失败时写审计并 403。这意味着**门店运营者即使知道其它门店的资源 ID，也拿不到数据**。 [backend/src/routes/admin-helpers.ts](backend/src/routes/admin-helpers.ts#L162-L213)

现场端的审计粒度与 PC 后台**刻意分层**：PC 兜底推进任务状态时除写 `FulfillmentTaskLog` 外还会写全局 `AdminAuditLog(module=fulfillment)`；移动端推进现场任务只写 `FulfillmentTaskLog(operatorSource=mobile_admin)`，不写 PC 全局审计。移动现场证据与 PC 敏感操作审计保持分离，是明确的跨端边界。 [跨端共享业务定义.md](跨端共享业务定义.md#L245-L255)

## 六、共享契约的单一事实来源与变更控制

跨端对象一旦涉及共享状态或字段，就必须"一处定义、多处消费"。当前事实源分布如下：

| 契约内容 | 单一事实来源 | 同步/校验方式 |
| --- | --- | --- |
| 共享状态码与枚举 | `miniprogram/types/enums.ts` | 三端引用；改动需同步文档与枚举 |
| 房车类型字典 | `miniprogram/types/vehicle-types.ts` | `npm run sync:vehicle-types` 生成，`check:vehicle-types` 校验并接入 lint |
| 共享 API 字段 | `miniprogram/docs/小程序端API.md` + 后端规范 | 作为对接基线 |
| 移动端产品范围 | `docs/项目现状总览.md`、`docs/contract-sync.md` | 以真实页面为准 |
Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L78-L88), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L1-L11)

`enums.ts` 文件头就写明它是"当前代码源"，并强调移动管理端和 PC 管理端必须与本文件完全一致、修改共享枚举值时必须同步更新跨端文档与接口契约。订单、车辆、托管、众筹等状态字典都以它为准，例如订单状态固定为 `pending/paid/confirmed/ready/in_use/completed/cancelled/refunded` 八个值。 [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L1-L46)

房车类型字典走的是"生成 + 校验"的强同步路径：唯一代码源是 `miniprogram/types/vehicle-types.ts`，执行 `npm run sync:vehicle-types` 生成后端、PC 管理端和移动管理端副本，`npm run check:vehicle-types` 校验一致性并已接入根级 lint。 [跨端共享业务定义.md](跨端共享业务定义.md#L32-L35)

变更控制规则要求：任何共享状态码或共享字段命名变更，必须同步更新 `miniprogram/types/enums.ts`、`miniprogram/docs/小程序端API.md` 与 `docs/项目现状总览.md`；仅影响移动端执行链路的变更优先更新移动端主文档，只有影响共享对象时才更新跨端定义文件。 [跨端共享业务定义.md](跨端共享业务定义.md#L395-L402)

## 七、跨端流程对齐：状态机谁推进

接口边界解决"谁能调"，流程边界解决"谁在什么时候推进状态"。共享定义给出四条硬规则：取车执行前订单必须已进入 `ready`，移动端完成交付后由后端更新为 `in_use`；还车执行前订单通常处于 `in_use`，移动端提交验收结果后由后端决定是否完结或转入整备；异常可由小程序端、客服或 PC 触发，移动端只负责现场执行与证据回传；车主自用审核通过后必须生成标准订单并进入与普通订单一致的履约链路。 [跨端共享业务定义.md](跨端共享业务定义.md#L300-L308)

```mermaid
sequenceDiagram
    participant MP as 小程序端
    participant BE as 后端
    participant PC as PC 管理端
    participant MA as 移动管理端
    MP->>BE: 创建订单 (pending → paid)
    PC->>BE: 库存决策 / 订单确认 (confirmed → ready)
    MA->>BE: 现场取车完成 (ready → in_use)
    MA->>BE: 现场还车验收 (in_use → completed / 整备)
    MP->>BE: 提交异常申报 (只产生异常标记)
    PC->>BE: 派发异常单 (dispatched)
    MA->>BE: 现场执行 + 证据回传
```

订单状态被当成共享契约来保护：移动管理端**不得**自行新增"挂起""处理中"之类的共享订单状态码；现场处理进度只能表达在**任务状态**或**异常单状态**上，不得污染共享订单状态。同时，任何端都不允许直接调用订单状态直改接口推进普通租赁订单，旧的 `PUT /api/v1/orders/{orderNo}/status` 只作为废弃兼容保护返回 410，状态变化必须来自支付结果、PC 订单决策、现场节点完成或售后单据。 [跨端共享业务定义.md](跨端共享业务定义.md#L210-L220)

任务（Task）与异常单（Incident）是移动管理端新增但**不得污染共享定义**的对象：已落地任务类型为 `pickup`、`return`、`hosting_verify`（以及异常跟进相关的 `incident_followup/repair/cleaning/maintenance/inspection`），任务状态为 `pending/accepted/in_progress/completed/cancelled`，仅用于现场执行链路和 PC 记录回看，不替代共享订单状态。 [backend/src/routes/fulfillment.ts](backend/src/routes/fulfillment.ts#L72-L82), [跨端共享业务定义.md](跨端共享业务定义.md#L227-L240)

托管核验是跨端协作的典型样例：自有车托管申请资料审核通过后进入 `verify_pending`，由后端生成 `hosting_verify` 现场核验任务；移动管理端负责现场核验与结果回传，完成后面端把申请推进到 `verified`，当前最小闭环**不生成订单也不触发车辆正式入库**——车辆上架、合同、收益结算仍由后续 PC 运营流程承接。 [跨端共享业务定义.md](跨端共享业务定义.md#L98-L104)

## 八、部署与运行边界

本地开发时为四端分配了固定端口：后端固定 `http://127.0.0.1:3001`，用户 H5 固定 `http://localhost:5174`，移动管理端 H5 固定 `http://localhost:5173`，PC 管理端固定 `http://localhost:5175`。 [docs/development-environment.md](docs/development-environment.md#L14-L18)

小程序端与移动管理端的 H5、微信、支付宝产物由 HBuilderX 根据源码直接生成，**本地自动刷新范围只包括 PC 管理端、后端和本地数据库**；两端不能用同一个 AppID（移动管理端当前使用独立 AppID `wx22adb9162e896132`，清空为 `touristappid` 会导致开发者工具拒绝加载）。 [AGENTS.md](AGENTS.md#L58-L62), [docs/development-environment.md](docs/development-environment.md#L406-L414)

生产侧，H5 站点使用 `ydadmin.daodaorv.com`（移动管理端）与 `h5.daodaorv.com`（用户端），后端域名由 Nginx 按命名空间分流：`location ^~ /api/ops/`、`/api/`、`/api/admin/` 分别代理到后端，第三方回调单独 `location =` 精确匹配并限制 `client_max_body_size`，`/uploads/` 直连后端静态服务。 [deploy/nginx-routes.conf](deploy/nginx-routes.conf#L1-L31)

## 下一步阅读

四端的职责与命名空间边界理解清楚后，建议按目录顺序继续：先看 [整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji) 建立全局契约视图，再用 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) 下钻到具体路由约定，随后用 [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing) 补齐本节第五部分的权限细节；需要动手跑通时回到 [本地开发环境与四端启动](3-ben-di-kai-fa-huan-jing-yu-si-duan-qi-dong) 与 [验证基线与质量门禁](4-yan-zheng-ji-xian-yu-zhi-liang-men-jin)。