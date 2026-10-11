叨叨房车是一个"单仓四端 + 统一后端"的同步工程，不是一个纯文档仓库。四端（小程序端、移动管理端、PC 管理端、后端）共享同一套业务对象、状态枚举、路由命名空间和响应信封，任何一个共享对象发生变更，都必须同步推进三端文档、接口契约与枚举定义。本页从架构俯视图出发，讲清四端如何被一个后端和一组契约绑定成一个整体，以及这些契约以什么机制保持跨端一致——它不深入某个单端的实现细节，而是解释"为什么四端能像一个系统一样运转"。

Sources: [README.md](README.md#L1-L5), [跨端共享业务定义.md](跨端共享业务定义.md#L104-L108), [AGENTS.md](AGENTS.md#L13-L17)

## 一、仓库形态：单仓四端加统一后端

仓库根目录由四个并列的应用工程与一个根级工作区脚本层组成。根 `package.json` 通过 `--prefix` 聚合四端的 `lint`、`typecheck`、`test` 与构建，把四个独立工程暴露为单一验证入口。`backend` 承载唯一后端（Fastify + Prisma + PostgreSQL），`miniprogram` 与 `mobile-admin` 都是 uni-app 工程（Vue 3），`admin-console` 是 Vue 3 + Vite 的纯 Web PC 管理端。四端不是四个独立产品，而是同一业务事实的四种呈现面。

Sources: [package.json](package.json#L9-L40), [backend/package.json](backend/package.json#L1-L30), [admin-console/package.json](admin-console/package.json#L1-L30), [miniprogram/package.json](miniprogram/package.json#L1-L40)

```mermaid
graph TD
    subgraph Ends["四端呈现层"]
        MP["小程序端<br/>uni-app · 业务锚点"]
        MA["移动管理端<br/>uni-app · 现场履约"]
        PC["PC 管理端<br/>Vue3 + Vite · 审核/配置"]
    end

    subgraph Backend["统一后端 backend"]
        ROUTES["Fastify 路由层<br/>v1 / admin / ops 三命名空间"]
        SVC["服务与 Worker<br/>状态机 · 定时任务"]
        PRISMA["Prisma Client"]
    end

    DB[("PostgreSQL 16")]
    OSS["对象存储 OSS<br/>公共/私有媒体"]

    MP -->|/api/v1/*| ROUTES
    MA -->|/api/ops/v1/*| ROUTES
    PC -->|/api/admin/v1/*| ROUTES
    ROUTES --> SVC
    SVC --> PRISMA
    PRISMA --> DB
    SVC --> OSS

    DEF["跨端契约存储<br/>vehicle-types.ts · enums.ts · 跨端共享业务定义.md"]
    DEF -.同步生成.-> MP
    DEF -.同步生成.-> MA
    DEF -.同步生成.-> PC
    DEF -.同步生成.-> Backend
```

Sources: [backend/src/app.ts](backend/src/app.ts#L151-L269), [跨端共享业务定义.md](跨端共享业务定义.md#L103-L108)

## 二、四端职责与业务锚点

四端职责在协作手册中被硬性固定：**小程序端是用户侧的真实业务锚点**，后端负责统一状态机、接口、上传、seed 与契约测试，PC 管理端负责审核、配置、调度、财务、运营与权限，移动管理端只承接取车、还车、自有车现场核验等现场履约动作。这条职责边界不是建议，而是核心规则——移动管理端"不重复发明一套新的业务实体、状态码和字段命名"，只承接现场动作，不承接支付审核、提现审核、内容配置、众筹审核、会员运营等 PC 管理职责。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L10-L16), [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L36-L43), [跨端共享业务定义.md](跨端共享业务定义.md#L98-L102)

| 端 | 工程目录 | 技术栈 | 契约角色 |
| --- | --- | --- | --- |
| 小程序端 | `miniprogram` | uni-app + Vue 3 + uview-plus | 用户发起与用户可见结果；共享对象的事实锚点 |
| 移动管理端 | `mobile-admin` | uni-app + Vue 3 | 现场执行与证据，消费可履约对象 |
| PC 管理端 | `admin-console` | Vue 3 + Vite + Element Plus + Pinia | 审核、配置、结算、风控与权限 |
| 后端 | `backend` | Fastify 5 + Prisma + PostgreSQL | 统一状态机、接口、上传与数据库约束 |

Sources: [docs/项目现状总览.md](docs/项目现状总览.md#L103-L110), [admin-console/package.json](admin-console/package.json#L18-L25), [miniprogram/package.json](miniprogram/package.json#L28-L35)

## 三、契约的分层结构

跨端契约不是单一文件，而是自外向内叠了五层：最外层是**路由命名空间**，其内是**响应信封**，再内是**共享类型与字典**，然后是**业务语义状态**，最里层是**权限动作**。任一端要正确消费后端，必须在五层上同时对齐；这就是"跨端契约"这个概念的完整边界。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L33-L35), [跨端共享业务定义.md](跨端共享业务定义.md#L95-L102)

```mermaid
graph LR
    A["① 路由命名空间<br/>/api/v1 · /api/admin/v1 · /api/ops/v1"]
    B["② 响应信封<br/>{code,message,data} · code===0"]
    C["③ 共享类型与字典<br/>vehicle-types · enums"]
    D["④ 业务语义状态<br/>订单/库存/支付枚举"]
    E["⑤ 权限动作<br/>RBAC actionCode · 数据范围"]
    A --> B --> C --> D --> E
```

### 3.1 第一层：路由命名空间契约

后端把全部接口注册进三个命名空间前缀。`/api/v1/*` 是小程序与用户侧共享接口，`/api/admin/v1/*` 是 PC 管理端接口，`/api/ops/v1/*` 是移动管理端现场执行接口。这三个前缀在 `app.ts` 内通过 Fastify 的 `prefix` 挂载实现：同一批路由注册函数（各自声明 `/v1/...` 相对路径）被挂到 `/api`、`/api/admin`、`/api/ops` 三个前缀下。生产环境 nginx 也按 `/api/ops/` 单独代理到后端 `127.0.0.1:3101`，确保现场端流量可独立路由。

Sources: [backend/src/app.ts](backend/src/app.ts#L151-L269), [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L33-L35), [deploy/nginx-routes.conf](deploy/nginx-routes.conf#L18-L24)

### 3.2 第二层：响应信封契约

所有接口返回统一信封 `{ code, message, data }`。成功用 `success()` 助手返回 `code: 0`；错误由全局错误处理器兜底，返回 `code = HTTP 状态码` 且 `data: null`。四端请求层都以此为唯一判定条件：小程序端检查 `body.code === 0`，PC 端检查 `payload.code !== 0` 抛错，移动管理端同样以 `payload.code !== 0` 判失败。错误文案由 `publicErrorMessage()` 统一映射，业务异常通过 `BusinessHttpError` 携带可对外 message，异常堆栈、SQL 与第三方响应一律不进入日志。

Sources: [backend/src/plugins/response.ts](backend/src/plugins/response.ts#L1-L48), [backend/src/lib/response.ts](backend/src/lib/response.ts#L1-L7), [backend/src/lib/http-error.ts](backend/src/lib/http-error.ts#L1-L23), [miniprogram/utils/request.ts](miniprogram/utils/request.ts#L120-L137)

### 3.3 第三层：共享类型与字典契约

共享类型分两类。**稳定字典**以小程序端源码为唯一代码源——房车业务分类字典 `miniprogram/types/vehicle-types.ts` 被 `npm run sync:vehicle-types` 自动生成到后端、PC 管理端和移动管理端三个副本，`--check` 模式在根级 `lint` 中校验一致性。**共享枚举**以 `miniprogram/types/enums.ts` 为当前代码源，订单状态、支付状态、支付方式等枚举必须四端保持一致，修改时必须同步更新跨端文档与接口契约。这两个文件是跨端类型事实源，不允许任何一端私自定义同名编码。

Sources: [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L1-L28), [miniprogram/types/vehicle-types.ts](miniprogram/types/vehicle-types.ts#L1-L40), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L1-L20)

### 3.4 第四层：业务语义状态契约

枚举之上是业务语义口径。跨端共享对象（订单、车辆、会话、服务工单等）一旦定义，三端必须使用同一主键与同一状态含义。例如订单共享 `orderId`/`orderNo` 与小程序的 `pickupStoreId`、`returnStoreId`、`pickupTime`、`returnTime`、`vehicleId` 命名；库存决策状态 `inventoryDecisionStatus` 独立于支付状态，不能用支付状态替代库存结果。这些语义口径统一沉淀在 `跨端共享业务定义.md` 与 `docs/contract-sync.md`，并按变更日期逐条追加。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L110-L124), [docs/contract-sync.md](docs/contract-sync.md#L1-L10), [docs/contract-sync.md](docs/contract-sync.md#L3-L7)

### 3.5 第五层：权限动作契约

PC 管理端接口的写权限由一张动作码规则表集中声明，`admin-action-permissions.ts` 用正则匹配方法+路径，把每个后台路由映射到一个 `actionCode`（如 `orders.decision.review`、`finance.refunds.review`、`mall.consignments.review`），作为全局钩子挂载到 admin 路由插件上。前端 PC 路由的 `meta.actionCode` 与它同源，`canAccessRoute` 据此决定页面可见性。数据范围则在 `getAdminAuthorizationContext` 中按角色解析为 `platform` 或 `store` 两类，平台角色看全量、门店角色受 `storeId` 约束。

Sources: [backend/src/routes/admin-action-permissions.ts](backend/src/routes/admin-action-permissions.ts#L1-L25), [backend/src/app.ts](backend/src/app.ts#L207-L208), [admin-console/src/router/permission.ts](admin-console/src/router/permission.ts#L1-L29), [backend/src/routes/admin-helpers.ts](backend/src/routes/admin-helpers.ts#L14-L90)

## 四、跨端契约的同步机制

一致性不是靠人工记忆维护，而是靠三类机制固化。**其一是代码生成**：字典从单一源自动扩散到四端，并由 CI/lint 校验，防止某端私改。**其二是文档清单**：`跨端共享业务定义.md` 定义共享对象与用语，`docs/contract-sync.md` 按日期记录每次契约边界变动，`miniprogram/docs/小程序端API.md` 是面向小程序端的接口事实源。**其三是模块版本记录**：每次交付必须在 `docs/modules/<模块>/CHANGELOG.md` 追加一条具名版本记录，写清版本号、日期、改动文档、代码/schema/API 变更、验证证据与回滚边界。

Sources: [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L13-L26), [docs/文档索引.md](docs/文档索引.md#L13-L20), [docs/modules/vehicles/CHANGELOG.md](docs/modules/vehicles/CHANGELOG.md#L1-L8), [AGENTS.md](AGENTS.md#L17-L17)

```mermaid
flowchart LR
    SRC["单一事实源<br/>miniprogram/types/vehicle-types.ts"]
    GEN["sync-vehicle-types.mjs"]
    SRC --> GEN
    GEN --> B["backend/src/lib/vehicle-types.ts"]
    GEN --> PC["admin-console/src/shared/vehicle-types.ts"]
    GEN --> MA["mobile-admin/utils/vehicle-types.mjs"]
    CHK["npm run check:vehicle-types<br/>接入根级 lint"]
    GEN -.校验.-> CHK
```

Sources: [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L5-L27), [package.json](package.json#L42-L43)

## 五、各端请求层实现对比

四端各自封装了请求层，但共享同一信封判定与鉴权约定：都从环境变量 `VITE_API_BASE_URL` 取基址、都附带 `Authorization: Bearer <token>`。差异在于令牌存储与刷新策略——PC 端把会话放进 `localStorage` 并实现了 401 自动刷新令牌，小程序端把令牌放在 `uni.getStorageSync('token')` 并且在会话失效时派发 `emitAuthExpired` 事件，移动管理端通过可注入的 `getAccessToken` 回调与 session 模块解耦。小程序端额外做了一层 snake_case→camelCase 归一化，属于防御式处理。

Sources: [admin-console/src/api/http.ts](admin-console/src/api/http.ts#L1-L70), [miniprogram/utils/request.ts](miniprogram/utils/request.ts#L47-L68), [mobile-admin/utils/request-core.mjs](mobile-admin/utils/request-core.mjs#L1-L54), [miniprogram/utils/case-converter.ts](miniprogram/utils/case-converter.ts#L1-L38)

| 维度 | 小程序端 | 移动管理端 | PC 管理端 |
| --- | --- | --- | --- |
| 请求实现 | `uni.request` 包装 | 可注入 `requestImpl` 工厂 | 原生 `fetch` 包装 |
| 基址来源 | `VITE_API_BASE_URL` | `VITE_API_BASE_URL` | `VITE_API_BASE_URL` |
| 令牌存储 | `uni.getStorageSync('token')` | `getAccessToken` 回调 | `localStorage` 会话对象 |
| 401 处理 | `emitAuthExpired` 事件 | 由业务层处理 | 自动刷新 + 派发过期事件 |
| 返回解包 | 解包 `data` 并转驼峰 | 直接返回 `payload.data` | 直接返回 `payload.data` |

Sources: [miniprogram/utils/request.ts](miniprogram/utils/request.ts#L77-L137), [admin-console/src/api/http.ts](admin-console/src/api/http.ts#L19-L64), [mobile-admin/utils/request.js](mobile-admin/utils/request.js#L1-L31)

## 六、数据与命名约定

跨端契约里有几条不写在类型里但必须全体遵守的约定。**金额单位**：内部与数据库以"分"存储，对外接口统一展示为"元"，转换由后端的 `centsToYuan()` 完成。**命名风格**：对外字段使用 camelCase，与小程序端接口命名一致，各端类型定义对齐同一套字段名。**私有媒体**：证件、订单异常、转账凭证、车辆运营附件等新写入一律使用 `assetIds` 引用，私有读取必须经过后端鉴权，旧 URL 数组只作为历史读模型，不再作为新写入口。**菜单语言**：所有面向用户与运营的界面文案必须中文，英文只允许出现在代码标识、接口路径、枚举 code 与第三方专名中。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L33-L35), [backend/src/routes/admin-helpers.ts](backend/src/routes/admin-helpers.ts#L5-L7), [docs/contract-sync.md](docs/contract-sync.md#L1-L5), [跨端共享业务定义.md](跨端共享业务定义.md#L89-L94)

## 七、运行时与部署拓扑

后端在 `index.ts` 里启动时除建立应用外，还会拉起五个后台 Worker：电子合同、商城预订、通知投递、订单超时、媒体上传会话清理——它们把状态机的异步收敛从请求链路里剥离出来。本地开发通过 `npm run dev:refresh` 启动 Docker PostgreSQL、执行 Prisma migration，再拉起宿主机后端与 PC Vite；小程序端与移动管理端不由根启动器产出，而是用 HBuilderX 依据源码生成各平台产物。生产则走 GitHub Actions：`quality-gate.yml` 在 PR/push 时用临时 PostgreSQL 跑 lint、typecheck 与后端测试，`deploy-production.yml` 在 main 分支推送时构建并部署 PC 与后端。

Sources: [backend/src/index.ts](backend/src/index.ts#L1-L23), [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L1-L39), [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L1-L50), [.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L1-L30)

| 服务/端 | 本地端口 | 说明 |
| --- | --- | --- |
| 后端 | `127.0.0.1:3001` | Fastify 统一接口 |
| 用户 H5 | `localhost:5174` | 小程序端 H5 产物 |
| 移动管理端 H5 | `localhost:5173` | 移动管理端 H5 产物 |
| PC 管理端 | `localhost:5175` | Vite 开发服务器 |
| PostgreSQL | `5432` | Docker 容器 `daodao-postgres` |

Sources: [docs/development-environment.md](docs/development-environment.md#L27-L29), [docker-compose.yml](docker-compose.yml#L1-L15), [admin-console/vite.config.ts](admin-console/vite.config.ts#L11-L14)

## 八、契约治理规则与文档体系

契约的权威性由一条**证据优先级**保障：遇到字段、状态或字段争议时，先查当前代码（`pages.json`、后端路由、管理端路由、测试），再依次查 `docs/contract-sync.md`、`docs/项目现状总览.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`。已删除的历史 PRD、旧 README 与聊天记忆不得作为事实源。项目当前尚未正式运营，因此最新需求替换旧设计时，只要不存在真实线上数据或外部调用方，就应直接删除旧接口、旧字段、旧表结构，而不是叠加兼容别名——这一"未运营阶段直接调整"原则是跨端契约保持简洁的前提。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L18-L30), [AGENTS.md](AGENTS.md#L38-L44), [AGENTS.md](AGENTS.md#L46-L52)

## 九、延伸阅读

- 想了解后端如何组装运行时、Worker 与基础设施：[后端服务基础设施与运行时](7-hou-duan-fu-wu-ji-chu-she-shi-yu-yun-xing-shi)
- 想深入到三命名空间的逐条路由规范：[API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian)
- 想了解 `actionCode` 与数据范围的完整模型：[认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing)
- 想了解共享对象如何落到表结构：[数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi)
- 先从职责边界入手：[四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie)
- 各端前端如何消费契约：[PC 管理端前端架构](20-pc-guan-li-duan-qian-duan-jia-gou)